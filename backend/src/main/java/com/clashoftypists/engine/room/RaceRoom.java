package com.clashoftypists.engine.room;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.BotPersonality;
import com.clashoftypists.engine.racer.BotRacer;
import com.clashoftypists.engine.racer.GhostRacer;
import com.clashoftypists.engine.racer.HumanRacer;
import com.clashoftypists.engine.racer.PendingTrap;
import com.clashoftypists.engine.racer.PowerUpType;
import com.clashoftypists.engine.racer.Racer;
import com.clashoftypists.engine.racer.RacerEffects;
import com.clashoftypists.engine.racer.RacerType;
import com.clashoftypists.ws.dto.ServerEvents;
import com.clashoftypists.ws.dto.WsEnvelope;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

public class RaceRoom {

    public static final int MAX_PLAYERS = 6;
    public static final int QUICK_PLAY_TARGET = 4;
    private static final int QUICK_PLAY_SCAN_SECONDS = 5;
    private static final long TICK_INTERVAL_MS = 150L;
    private static final long MAX_RACE_DURATION_MS = 180_000L;
    private static final long POST_HUMAN_GRACE_MS = 25_000L;
    private static final long RECONNECT_GRACE_SECONDS = 10L;

    private static final long TRAP_FUSE_MS = 1_500L;
    private static final long FOG_DURATION_MS = 4_000L;
    private static final long MIRROR_DURATION_MS = 3_500L;
    private static final long DETOUR_BOT_DURATION_MS = 1_800L;
    private static final long DETOUR_HUMAN_MAX_MS = 6_000L;

    private final String roomCode;
    private final String mode;
    private final boolean sabotageEnabled;
    private final boolean publicRoom;
    private final int trackId;
    private final Passage passage;
    private final ScheduledExecutorService scheduler;
    private final Consumer<WsEnvelope> broadcaster;
    private final BiConsumer<RaceRoom, HumanRacer> onHumanFinished;
    private final Runnable onRoomAbandoned;

    private final Map<String, Racer> racers = new ConcurrentHashMap<>();
    private final Set<String> connectedHumans = ConcurrentHashMap.newKeySet();
    private final Map<String, ScheduledFuture<?>> disconnectTimers = new ConcurrentHashMap<>();
    private final AtomicInteger botCounter = new AtomicInteger(0);

    private volatile String hostId;
    private volatile RoomState state = RoomState.WAITING;
    private volatile long raceStartEpochMs = 0L;
    private volatile long allHumansFinishedAtMs = -1L;
    private ScheduledFuture<?> activeTask;

    public RaceRoom(
            String roomCode,
            String mode,
            boolean sabotageEnabled,
            boolean publicRoom,
            int trackId,
            Passage passage,
            ScheduledExecutorService scheduler,
            Consumer<WsEnvelope> broadcaster,
            BiConsumer<RaceRoom, HumanRacer> onHumanFinished,
            Runnable onRoomAbandoned
    ) {
        this.roomCode = roomCode;
        this.mode = mode;
        this.sabotageEnabled = sabotageEnabled;
        this.publicRoom = publicRoom;
        this.trackId = trackId;
        this.passage = passage;
        this.scheduler = scheduler;
        this.broadcaster = broadcaster;
        this.onHumanFinished = onHumanFinished;
        this.onRoomAbandoned = onRoomAbandoned;
    }

    public synchronized boolean canAcceptQuickPlay(String requestedMode, boolean requestedSabotage) {
        return publicRoom
                && state == RoomState.WAITING
                && mode.equalsIgnoreCase(requestedMode)
                && sabotageEnabled == requestedSabotage
                && racers.size() < QUICK_PLAY_TARGET;
    }

    public synchronized String addHuman(String playerId, Long userId, String displayName, String avatarId) {
        if (state != RoomState.WAITING) {
            return "Race has already started";
        }
        int limit = publicRoom ? QUICK_PLAY_TARGET : MAX_PLAYERS;
        if (racers.size() >= limit) {
            return "Room is full";
        }

        HumanRacer human = new HumanRacer(playerId, userId, displayName, avatarId);
        racers.put(playerId, human);
        connectedHumans.add(playerId);

        if (hostId == null) {
            hostId = playerId;
        }
        return null;
    }

    public synchronized HumanRacer reconnectHuman(String reconnectToken) {
        if (reconnectToken == null || reconnectToken.isBlank() || state == RoomState.FINISHED) {
            return null;
        }
        for (Racer r : racers.values()) {
            if (r instanceof HumanRacer human && reconnectToken.equals(human.reconnectToken())) {
                ScheduledFuture<?> pending = disconnectTimers.remove(human.id());
                if (pending != null) {
                    pending.cancel(false);
                }
                connectedHumans.add(human.id());
                return human;
            }
        }
        return null;
    }

    public HumanRacer getHuman(String playerId) {
        Racer r = racers.get(playerId);
        return (r instanceof HumanRacer h) ? h : null;
    }

    public synchronized String addBot(String requesterId, BotPersonality requestedPersonality) {
        if (state != RoomState.WAITING) {
            return "Cannot add bots after the race has started";
        }
        if (requesterId != null && !requesterId.equals(hostId)) {
            return "Only the room host can add bots";
        }
        if (racers.size() >= MAX_PLAYERS) {
            return "Room is full";
        }

        spawnBot(requestedPersonality);
        broadcaster.accept(new WsEnvelope(
                "ROSTER_UPDATED",
                new ServerEvents.RosterUpdated(roomCode, hostId, buildSnapshots(0L))
        ));
        return null;
    }

    public synchronized String addGhost(String requesterId, GhostRacer ghost, boolean broadcast) {
        if (state != RoomState.WAITING) {
            return "Cannot add a ghost after the race has started";
        }
        if (requesterId != null && !requesterId.equals(hostId)) {
            return "Only the room host can add a ghost";
        }
        if (racers.size() >= MAX_PLAYERS) {
            return "Room is full";
        }
        if (racers.containsKey(ghost.id())) {
            return "That ghost is already in this room";
        }

        racers.put(ghost.id(), ghost);
        if (broadcast) {
            broadcaster.accept(new WsEnvelope(
                    "ROSTER_UPDATED",
                    new ServerEvents.RosterUpdated(roomCode, hostId, buildSnapshots(0L))
            ));
        }
        return null;
    }

    private void spawnBot(BotPersonality requestedPersonality) {
        int index = botCounter.getAndIncrement();
        BotPersonality[] values = BotPersonality.values();
        BotPersonality personality = (requestedPersonality != null)
                ? requestedPersonality
                : values[index % values.length];

        String botId = "bot_" + UUID.randomUUID().toString().substring(0, 6);
        String botName = personality.baseName() + " #" + (index + 1);
        boolean isCodeMode = "CODE".equalsIgnoreCase(mode);
        BotRacer bot = new BotRacer(botId, botName, personality, passage.words(), sabotageEnabled, isCodeMode);
        racers.put(botId, bot);
    }

    public synchronized void startMatchmakingScan() {
        if (!publicRoom || state != RoomState.WAITING || activeTask != null) {
            return;
        }

        AtomicInteger secondsLeft = new AtomicInteger(QUICK_PLAY_SCAN_SECONDS);
        activeTask = scheduler.scheduleAtFixedRate(() -> {
            try {
                if (state != RoomState.WAITING || connectedHumans.isEmpty()) {
                    cancelActiveTask();
                    return;
                }
                int sec = secondsLeft.getAndDecrement();
                if (sec > 0) {
                    broadcaster.accept(new WsEnvelope(
                            "MATCHMAKING_STATUS",
                            new ServerEvents.MatchmakingStatus(roomCode, sec, connectedHumans.size(), QUICK_PLAY_TARGET)
                    ));
                } else {
                    fillBotsAndStartCountdown();
                }
            } catch (Exception e) {
                System.err.println("Matchmaking scan error in room " + roomCode + ": " + e.getMessage());
            }
        }, 0L, 1L, TimeUnit.SECONDS);
    }

    public synchronized void startImmediatelyIfFull() {
        if (publicRoom && state == RoomState.WAITING && racers.size() >= QUICK_PLAY_TARGET) {
            fillBotsAndStartCountdown();
        }
    }

    private synchronized void fillBotsAndStartCountdown() {
        if (state != RoomState.WAITING || connectedHumans.isEmpty()) {
            return;
        }
        cancelActiveTask();

        while (racers.size() < QUICK_PLAY_TARGET) {
            spawnBot(null);
        }

        broadcaster.accept(new WsEnvelope(
                "ROSTER_UPDATED",
                new ServerEvents.RosterUpdated(roomCode, hostId, buildSnapshots(0L))
        ));
        beginCountdownInternal();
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
            if (connectedHumans.isEmpty()) {
                cancelActiveTask();
                state = RoomState.FINISHED;
                return true;
            }
            return false;
        }

        if (state == RoomState.COUNTDOWN || state == RoomState.RACING) {
            // If every human has already finished and is just leaving the live results table, close immediately
            if (connectedHumans.isEmpty() && allHumansFinishedAtMs > 0) {
                cancelActiveTask();
                state = RoomState.FINISHED;
                return true;
            }

            ScheduledFuture<?> existing = disconnectTimers.remove(playerId);
            if (existing != null) {
                existing.cancel(false);
            }
            ScheduledFuture<?> graceTask = scheduler.schedule(() -> {
                synchronized (RaceRoom.this) {
                    disconnectTimers.remove(playerId);
                    if (connectedHumans.isEmpty() && disconnectTimers.isEmpty() && state != RoomState.FINISHED) {
                        cancelActiveTask();
                        state = RoomState.FINISHED;
                        if (onRoomAbandoned != null) {
                            onRoomAbandoned.run();
                        }
                    }
                }
            }, RECONNECT_GRACE_SECONDS, TimeUnit.SECONDS);
            disconnectTimers.put(playerId, graceTask);
            return false;
        }

        return connectedHumans.isEmpty();
    }

    public synchronized String startCountdown(String requesterId) {
        if (state != RoomState.WAITING) {
            return "Race already started or finished";
        }
        if (publicRoom) {
            return "Quick Play races start automatically after the scan";
        }
        if (!requesterId.equals(hostId)) {
            return "Only the room host can start the race";
        }
        beginCountdownInternal();
        return null;
    }

    private synchronized void beginCountdownInternal() {
        if (state != RoomState.WAITING) {
            return;
        }
        cancelActiveTask();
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
    }

    private synchronized void beginRace() {
        if (state != RoomState.COUNTDOWN) {
            return;
        }
        cancelActiveTask();

        state = RoomState.RACING;
        raceStartEpochMs = System.currentTimeMillis();
        allHumansFinishedAtMs = -1L;
        broadcaster.accept(new WsEnvelope("RACE_STARTED", new ServerEvents.RaceStarted(raceStartEpochMs)));

        activeTask = scheduler.scheduleAtFixedRate(
                this::onTick,
                TICK_INTERVAL_MS,
                TICK_INTERVAL_MS,
                TimeUnit.MILLISECONDS
        );
    }

    public void onWordCheckpoint(String playerId, int wordIndex, int typos, List<Integer> secondBuckets) {
        if (state != RoomState.RACING) {
            return;
        }
        Racer racer = racers.get(playerId);
        if (!(racer instanceof HumanRacer human)) {
            return;
        }

        long serverElapsedMs = Math.max(1L, System.currentTimeMillis() - raceStartEpochMs);
        if (human.effects().activeDebuff(serverElapsedMs) == PowerUpType.DETOUR) {
            return;
        }

        List<String> words = passage.words();
        if (wordIndex < 0 || wordIndex >= words.size()) {
            return;
        }

        int wordLength = words.get(wordIndex).length();
        boolean accepted = human.recordWordCheckpoint(wordIndex, wordLength, serverElapsedMs, typos, words.size());
        if (!accepted) {
            return;
        }

        if (secondBuckets != null && !secondBuckets.isEmpty()) {
            human.setSecondBuckets(secondBuckets);
        }

        human.effects().recordWordResult(typos, sabotageEnabled);
        evaluateTrapForRacer(human, serverElapsedMs);

        if (human.isFinished()) {
            human.refreshPeakWpm(words);

            if (onHumanFinished != null) {
                onHumanFinished.accept(this, human);
            }

            List<ServerEvents.RacerSnapshot> snapshots = buildSnapshots(serverElapsedMs);
            ServerEvents.RaceTelemetry telemetry = buildTelemetryForHuman(human);
            broadcaster.accept(new WsEnvelope(
                    "PLAYER_FINISHED",
                    new ServerEvents.PlayerFinished(roomCode, human.id(), telemetry, snapshots)
            ));

            if (allActiveHumansFinished() && allHumansFinishedAtMs < 0) {
                allHumansFinishedAtMs = serverElapsedMs;
            }
            if (allRacersFinished()) {
                finishRace();
            }
        }
    }

    public void onClearDetour(String playerId, String word) {
        if (state != RoomState.RACING) {
            return;
        }
        Racer racer = racers.get(playerId);
        if (racer == null) {
            return;
        }
        racer.effects().clearDetour(word);
    }

    public synchronized String usePowerUp(String requesterId) {
        if (!sabotageEnabled) {
            return "Sabotage mode is disabled in this room";
        }
        if (state != RoomState.RACING) {
            return "Power-ups can only be used during a race";
        }

        Racer attacker = racers.get(requesterId);
        if (attacker == null || attacker.isFinished() || attacker.type() == RacerType.GHOST) {
            return "Cannot use power-up right now";
        }

        PowerUpType held = attacker.effects().heldPowerUp();
        if (held == null) {
            return "No power-up ready yet";
        }

        long elapsedMs = Math.max(1L, System.currentTimeMillis() - raceStartEpochMs);
        Racer target = selectLeaderOrRunnerUp(attacker, elapsedMs);
        if (target == null) {
            return "No active opponent to target";
        }

        int totalWords = passage.words().size();
        int trapWordIndex = Math.min(totalWords - 1, target.currentWordIndex() + 2);
        PendingTrap trap = new PendingTrap(
                "trap_" + UUID.randomUUID().toString().substring(0, 6),
                attacker.id(),
                attacker.displayName(),
                target.id(),
                target.displayName(),
                held,
                trapWordIndex,
                elapsedMs,
                elapsedMs + TRAP_FUSE_MS
        );

        if (!target.effects().armTrap(trap)) {
            return target.displayName() + " already has a trap armed!";
        }

        attacker.effects().consumeHeldPowerUp();
        broadcaster.accept(new WsEnvelope(
                "SABOTAGE_EVENT",
                new ServerEvents.SabotageEvent(
                        "ARMED",
                        attacker.id(),
                        attacker.displayName(),
                        target.id(),
                        target.displayName(),
                        held,
                        trapWordIndex,
                        TRAP_FUSE_MS,
                        null
                )
        ));
        return null;
    }

    private Racer selectLeaderOrRunnerUp(Racer attacker, long elapsedMs) {
        List<Racer> activeSorted = sortRacers(elapsedMs).stream()
                .filter(r -> !r.isFinished() && r.type() != RacerType.GHOST)
                .toList();

        if (activeSorted.size() <= 1) {
            return null;
        }
        for (Racer candidate : activeSorted) {
            if (!candidate.id().equals(attacker.id())) {
                return candidate;
            }
        }
        return null;
    }

    private void evaluateTrapForRacer(Racer target, long elapsedMs) {
        PendingTrap trap = target.effects().armedTrap();
        if (trap == null) {
            return;
        }

        // Speed Dodge: racer passed the trapped word before the 1.5s fuse detonated!
        if (target.currentWordIndex() > trap.trapWordIndex()) {
            target.effects().clearArmedTrap();
            target.effects().recordClutchDodge();
            broadcaster.accept(new WsEnvelope(
                    "SABOTAGE_EVENT",
                    new ServerEvents.SabotageEvent(
                            "DODGED",
                            trap.attackerId(),
                            trap.attackerName(),
                            target.id(),
                            target.displayName(),
                            trap.powerUp(),
                            trap.trapWordIndex(),
                            0L,
                            null
                    )
            ));
            return;
        }

        // Fuse expired while racer is still at or before the trap word -> Detonate!
        if (elapsedMs >= trap.detonateAtMs()) {
            target.effects().clearArmedTrap();
            long duration = switch (trap.powerUp()) {
                case FOG -> FOG_DURATION_MS;
                case MIRROR -> MIRROR_DURATION_MS;
                case DETOUR -> target.type() == RacerType.BOT ? DETOUR_BOT_DURATION_MS : DETOUR_HUMAN_MAX_MS;
            };
            String detourWord = target.effects().applyDebuff(trap.powerUp(), elapsedMs, duration);
            broadcaster.accept(new WsEnvelope(
                    "SABOTAGE_EVENT",
                    new ServerEvents.SabotageEvent(
                            "HIT",
                            trap.attackerId(),
                            trap.attackerName(),
                            target.id(),
                            target.displayName(),
                            trap.powerUp(),
                            trap.trapWordIndex(),
                            duration,
                            detourWord
                    )
            ));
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
                evaluateTrapForRacer(racer, elapsedMs);
            }

            if (sabotageEnabled) {
                for (Racer racer : racers.values()) {
                    if (racer.type() == RacerType.BOT
                            && !racer.isFinished()
                            && racer.effects().heldPowerUp() != null
                            && ThreadLocalRandom.current().nextDouble() < 0.05) {
                        usePowerUp(racer.id());
                    }
                }
            }

            List<ServerEvents.RacerSnapshot> snapshots = buildSnapshots(elapsedMs);
            broadcaster.accept(new WsEnvelope("TICK_SNAPSHOT", new ServerEvents.TickSnapshot(elapsedMs, snapshots)));

            boolean graceExpired = allHumansFinishedAtMs > 0
                    && (elapsedMs - allHumansFinishedAtMs) >= POST_HUMAN_GRACE_MS;

            if (allRacersFinished() || graceExpired || elapsedMs >= MAX_RACE_DURATION_MS) {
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
        disconnectTimers.values().forEach(f -> f.cancel(false));
        disconnectTimers.clear();

        if (onHumanFinished != null) {
            racers.values().stream()
                    .filter(r -> r instanceof HumanRacer && r.isFinished())
                    .map(r -> (HumanRacer) r)
                    .forEach(h -> onHumanFinished.accept(this, h));
        }

        long elapsedMs = currentElapsedMs();
        List<ServerEvents.RacerSnapshot> finalResults = buildSnapshots(elapsedMs);
        broadcaster.accept(new WsEnvelope(
                "RACE_FINISHED",
                new ServerEvents.RaceFinished(roomCode, finalResults, computeLobbyChokePoint())
        ));
    }

    private ServerEvents.RaceTelemetry buildTelemetryForHuman(HumanRacer human) {
        List<ServerEvents.WpmPoint> series = human.buildRollingWpmSeries(passage.words());
        int peakWpm = series.stream().mapToInt(ServerEvents.WpmPoint::wpm).max().orElse(0);
        return new ServerEvents.RaceTelemetry(
                series,
                computeLobbyChokePoint(),
                peakWpm,
                human.clutchDodges()
        );
    }

    private ServerEvents.ChokePoint computeLobbyChokePoint() {
        List<String> words = passage.words();
        if (words.isEmpty()) {
            return null;
        }
        Map<Integer, Integer> typoSum = new HashMap<>();
        Map<Integer, Long> durationSum = new HashMap<>();
        Map<Integer, Integer> counts = new HashMap<>();

        for (Racer r : racers.values()) {
            if (r instanceof HumanRacer human) {
                for (HumanRacer.WordTelemetry wt : human.wordStats()) {
                    typoSum.merge(wt.wordIndex(), wt.typos(), Integer::sum);
                    durationSum.merge(wt.wordIndex(), wt.durationMs(), Long::sum);
                    counts.merge(wt.wordIndex(), 1, Integer::sum);
                }
            }
        }

        int worstIdx = -1;
        int worstTypos = -1;
        double worstMsPerChar = -1.0;

        for (Map.Entry<Integer, Integer> entry : counts.entrySet()) {
            int idx = entry.getKey();
            if (idx < 0 || idx >= words.size()) continue;

            int cnt = Math.max(1, entry.getValue());
            int typos = typoSum.getOrDefault(idx, 0);
            long avgMs = durationSum.getOrDefault(idx, 0L) / cnt;
            double msPerChar = (double) avgMs / Math.max(1, words.get(idx).length());

            if (typos > worstTypos || (typos == worstTypos && msPerChar > worstMsPerChar)) {
                worstTypos = typos;
                worstMsPerChar = msPerChar;
                worstIdx = idx;
            }
        }

        if (worstIdx < 0) {
            return null;
        }
        int cnt = Math.max(1, counts.getOrDefault(worstIdx, 1));
        return new ServerEvents.ChokePoint(
                worstIdx,
                words.get(worstIdx),
                typoSum.getOrDefault(worstIdx, 0),
                durationSum.getOrDefault(worstIdx, 0L) / cnt
        );
    }

    private boolean allActiveHumansFinished() {
        if (connectedHumans.isEmpty() && disconnectTimers.isEmpty()) {
            return true;
        }
        if (!disconnectTimers.isEmpty()) {
            return false;
        }
        for (String humanId : connectedHumans) {
            Racer racer = racers.get(humanId);
            if (racer != null && racer.type() == RacerType.HUMAN && !racer.isFinished()) {
                return false;
            }
        }
        return true;
    }

    private boolean allRacersFinished() {
        if (racers.isEmpty()) {
            return true;
        }
        for (Racer r : racers.values()) {
            if (!r.isFinished()) {
                return false;
            }
        }
        return true;
    }

    private List<Racer> sortRacers(long elapsedMs) {
        List<Racer> sorted = new ArrayList<>(racers.values());
        sorted.sort(Comparator
                .comparing(Racer::isFinished).reversed()
                .thenComparing(r -> r.isFinished() ? r.finishTimeMs() : Long.MAX_VALUE)
                .thenComparing(Comparator.comparingInt(Racer::currentWordIndex).reversed())
                .thenComparing(Comparator.comparingInt((Racer r) -> r.currentWpm(elapsedMs)).reversed())
                .thenComparing(Racer::id));
        return sorted;
    }

    public List<ServerEvents.RacerSnapshot> buildSnapshots(long elapsedMs) {
        int totalWords = passage.words().size();
        List<Racer> sorted = sortRacers(elapsedMs);

        List<ServerEvents.RacerSnapshot> snapshots = new ArrayList<>(sorted.size());
        for (int i = 0; i < sorted.size(); i++) {
            Racer r = sorted.get(i);
            RacerEffects fx = r.effects();
            PendingTrap trap = fx.armedTrap();
            snapshots.add(new ServerEvents.RacerSnapshot(
                    r.id(),
                    r.displayName(),
                    r.avatarId(),
                    r.type(),
                    r.currentWordIndex(),
                    r.progress(totalWords),
                    r.currentWpm(elapsedMs),
                    r.peakWpm(),
                    r.accuracy(),
                    r.isFinished(),
                    r.finishTimeMs(),
                    i + 1,
                    fx.cleanStreak(),
                    fx.heldPowerUp(),
                    fx.activeDebuff(elapsedMs),
                    fx.debuffRemainingMs(elapsedMs),
                    fx.activeDetourWord(elapsedMs),
                    trap != null ? trap.trapWordIndex() : null,
                    trap != null ? trap.powerUp() : null,
                    fx.armedTrapRemainingMs(elapsedMs),
                    r.clutchDodges(),
                    r.isFlagged()
            ));
        }
        return snapshots;
    }

    public long currentElapsedMs() {
        return (raceStartEpochMs > 0) ? Math.max(0L, System.currentTimeMillis() - raceStartEpochMs) : 0L;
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
    public boolean publicRoom() { return publicRoom; }
    public int trackId() { return trackId; }
    public Passage passage() { return passage; }
    public RoomState state() { return state; }
}
