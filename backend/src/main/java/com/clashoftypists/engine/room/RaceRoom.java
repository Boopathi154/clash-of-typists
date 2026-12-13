package com.clashoftypists.engine.room;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.HumanRacer;
import com.clashoftypists.engine.racer.Racer;
import com.clashoftypists.engine.racer.RacerType;
import com.clashoftypists.ws.dto.ServerEvents;
import com.clashoftypists.ws.dto.WsEnvelope;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

public class RaceRoom {

    public static final int MAX_PLAYERS = 6;
    private static final long TICK_INTERVAL_MS = 150L;
    private static final long MAX_RACE_DURATION_MS = 180_000L; // 3-minute safety cap

    private final String roomCode;
    private final String mode;
    private final boolean sabotageEnabled;
    private final int trackId;
    private final Passage passage;
    private final ScheduledExecutorService scheduler;
    private final Consumer<WsEnvelope> broadcaster;

    private final Map<String, Racer> racers = new ConcurrentHashMap<>();
    private final Set<String> connectedHumans = ConcurrentHashMap.newKeySet();

    private volatile String hostId;
    private volatile RoomState state = RoomState.WAITING;
    private volatile long raceStartEpochMs = 0L;
    private ScheduledFuture<?> activeTask;

    public RaceRoom(
            String roomCode,
            String mode,
            boolean sabotageEnabled,
            int trackId,
            Passage passage,
            ScheduledExecutorService scheduler,
            Consumer<WsEnvelope> broadcaster
    ) {
        this.roomCode = roomCode;
        this.mode = mode;
        this.sabotageEnabled = sabotageEnabled;
        this.trackId = trackId;
        this.passage = passage;
        this.scheduler = scheduler;
        this.broadcaster = broadcaster;
    }

    public synchronized String addHuman(String playerId, String displayName, String avatarId) {
        if (state != RoomState.WAITING) {
            return "Race has already started";
        }
        if (racers.size() >= MAX_PLAYERS) {
            return "Room is full";
        }

        HumanRacer human = new HumanRacer(playerId, displayName, avatarId);
        racers.put(playerId, human);
        connectedHumans.add(playerId);

        if (hostId == null) {
            hostId = playerId;
        }
        return null; // null means success
    }

    public synchronized boolean handleDisconnect(String playerId) {
        connectedHumans.remove(playerId);

        if (state == RoomState.WAITING) {
            racers.remove(playerId);
            if (playerId.equals(hostId)) {
                hostId = connectedHumans.stream().findFirst().orElse(null);
            }
            if (!connectedHumans.isEmpty()) {
                broadcaster.accept(new WsEnvelope(
                        "ROSTER_UPDATED",
                        new ServerEvents.RosterUpdated(roomCode, hostId, buildSnapshots(0L))
                ));
            }
        }

        if (connectedHumans.isEmpty()) {
            cancelActiveTask();
            state = RoomState.FINISHED;
            return true; // room is now empty and can be deleted
        }
        return false;
    }

    public synchronized String startCountdown(String requesterId) {
        if (state != RoomState.WAITING) {
            return "Race already started or finished";
        }
        if (!requesterId.equals(hostId)) {
            return "Only the room host can start the race";
        }

        state = RoomState.COUNTDOWN;
        AtomicInteger secondsLeft = new AtomicInteger(3);

        activeTask = scheduler.scheduleAtFixedRate(() -> {
            try {
                int sec = secondsLeft.getAndDecrement();
                if (sec > 0) {
                    broadcaster.accept(new WsEnvelope("COUNTDOWN", new ServerEvents.Countdown(sec)));
                } else {
                    beginRace();
                }
            } catch (Exception e) {
                System.err.println("Countdown error in room " + roomCode + ": " + e.getMessage());
            }
        }, 0L, 1L, TimeUnit.SECONDS);

        return null;
    }

    private synchronized void beginRace() {
        if (state != RoomState.COUNTDOWN) {
            return;
        }
        cancelActiveTask();

        state = RoomState.RACING;
        raceStartEpochMs = System.currentTimeMillis();
        broadcaster.accept(new WsEnvelope("RACE_STARTED", new ServerEvents.RaceStarted(raceStartEpochMs)));

        activeTask = scheduler.scheduleAtFixedRate(
                this::onTick,
                TICK_INTERVAL_MS,
                TICK_INTERVAL_MS,
                TimeUnit.MILLISECONDS
        );
    }

    public void onWordCheckpoint(String playerId, int wordIndex, int typos) {
        if (state != RoomState.RACING) {
            return;
        }
        Racer racer = racers.get(playerId);
        if (!(racer instanceof HumanRacer human)) {
            return;
        }

        List<String> words = passage.words();
        if (wordIndex < 0 || wordIndex >= words.size()) {
            return;
        }

        long serverElapsedMs = Math.max(1L, System.currentTimeMillis() - raceStartEpochMs);
        int wordLength = words.get(wordIndex).length();

        boolean accepted = human.recordWordCheckpoint(wordIndex, wordLength, serverElapsedMs, typos, words.size());
        if (accepted && allConnectedHumansFinished()) {
            finishRace();
        }
    }

    private void onTick() {
        try {
            if (state != RoomState.RACING) {
                return;
            }

            long elapsedMs = System.currentTimeMillis() - raceStartEpochMs;
            int totalWords = passage.words().size();

            for (Racer racer : racers.values()) {
                racer.onTick(elapsedMs, totalWords);
            }

            List<ServerEvents.RacerSnapshot> snapshots = buildSnapshots(elapsedMs);
            broadcaster.accept(new WsEnvelope("TICK_SNAPSHOT", new ServerEvents.TickSnapshot(elapsedMs, snapshots)));

            if (allConnectedHumansFinished() || elapsedMs >= MAX_RACE_DURATION_MS) {
                finishRace();
            }
        } catch (Exception e) {
            System.err.println("Tick error in room " + roomCode + ": " + e.getMessage());
        }
    }

    private synchronized void finishRace() {
        if (state == RoomState.FINISHED) {
            return;
        }
        state = RoomState.FINISHED;
        cancelActiveTask();

        long elapsedMs = (raceStartEpochMs > 0) ? (System.currentTimeMillis() - raceStartEpochMs) : 0L;
        List<ServerEvents.RacerSnapshot> finalResults = buildSnapshots(elapsedMs);
        broadcaster.accept(new WsEnvelope("RACE_FINISHED", new ServerEvents.RaceFinished(roomCode, finalResults)));
    }

    private boolean allConnectedHumansFinished() {
        if (connectedHumans.isEmpty()) {
            return true;
        }
        for (String humanId : connectedHumans) {
            Racer racer = racers.get(humanId);
            if (racer != null && racer.type() == RacerType.HUMAN && !racer.isFinished()) {
                return false;
            }
        }
        return true;
    }

    public List<ServerEvents.RacerSnapshot> buildSnapshots(long elapsedMs) {
        int totalWords = passage.words().size();
        List<Racer> sorted = new ArrayList<>(racers.values());

        sorted.sort(Comparator
                .comparing(Racer::isFinished).reversed()
                .thenComparing(r -> r.isFinished() ? r.finishTimeMs() : Long.MAX_VALUE)
                .thenComparing(Comparator.comparingInt(Racer::currentWordIndex).reversed())
                .thenComparing(Comparator.comparingInt((Racer r) -> r.currentWpm(elapsedMs)).reversed())
                .thenComparing(Racer::id));

        List<ServerEvents.RacerSnapshot> snapshots = new ArrayList<>(sorted.size());
        for (int i = 0; i < sorted.size(); i++) {
            Racer r = sorted.get(i);
            snapshots.add(new ServerEvents.RacerSnapshot(
                    r.id(),
                    r.displayName(),
                    r.avatarId(),
                    r.type(),
                    r.currentWordIndex(),
                    r.progress(totalWords),
                    r.currentWpm(elapsedMs),
                    r.accuracy(),
                    r.isFinished(),
                    r.finishTimeMs(),
                    i + 1
            ));
        }
        return snapshots;
    }

    private void cancelActiveTask() {
        if (activeTask != null) {
            activeTask.cancel(false);
            activeTask = null;
        }
    }

    public String roomCode() { return roomCode; }
    public String hostId() { return hostId; }
    public String mode() { return mode; }
    public boolean sabotageEnabled() { return sabotageEnabled; }
    public int trackId() { return trackId; }
    public Passage passage() { return passage; }
    public RoomState state() { return state; }
}