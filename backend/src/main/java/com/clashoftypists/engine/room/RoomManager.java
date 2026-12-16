package com.clashoftypists.engine.room;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.persistence.PassageService;
import com.clashoftypists.persistence.RacePersistenceService;
import com.clashoftypists.persistence.RedisRaceService;
import com.clashoftypists.ws.dto.WsEnvelope;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.BiConsumer;

@Component
public class RoomManager {

    public record QuickPlayJoin(RaceRoom room, boolean newlyCreated) {}

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final Map<String, RaceRoom> rooms = new ConcurrentHashMap<>();
    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(4);
    private final Object quickPlayLock = new Object();
    private final PassageService passageService;
    private final RacePersistenceService persistenceService;
    private final RedisRaceService redisRaceService;

    public RoomManager(
            PassageService passageService,
            RacePersistenceService persistenceService,
            RedisRaceService redisRaceService
    ) {
        this.passageService = passageService;
        this.persistenceService = persistenceService;
        this.redisRaceService = redisRaceService;
    }

    public RaceRoom createRoom(
            String mode,
            boolean sabotageEnabled,
            boolean publicRoom,
            Integer requestedPassageId,
            Passage overridePassage,
            BiConsumer<String, WsEnvelope> broadcaster
    ) {
        Passage passage;
        if (overridePassage != null) {
            passage = overridePassage;
        } else if (requestedPassageId != null) {
            Passage found = passageService.findById(requestedPassageId);
            passage = (found != null) ? found : passageService.randomForMode(mode);
        } else {
            passage = passageService.randomForMode(mode);
        }

        String normalizedMode = passage.mode();
        String code = generateUniqueCode();
        int trackId = ThreadLocalRandom.current().nextInt(1, 6);

        RaceRoom room = new RaceRoom(
                code,
                normalizedMode,
                sabotageEnabled,
                publicRoom,
                trackId,
                passage,
                scheduler,
                envelope -> broadcaster.accept(code, envelope),
                persistenceService::saveSingleHuman,
                () -> removeRoom(code)
        );
        rooms.put(code, room);
        redisRaceService.upsertRoomTtl(code, normalizedMode, "WAITING", publicRoom, 1);
        return room;
    }

    public QuickPlayJoin joinOrCreateQuickPlay(
            String mode,
            boolean sabotageEnabled,
            String playerId,
            Long userId,
            String displayName,
            String avatarId,
            BiConsumer<String, WsEnvelope> broadcaster
    ) {
        String normalizedMode = normalizeMode(mode);
        synchronized (quickPlayLock) {
            for (RaceRoom candidate : rooms.values()) {
                if (candidate.canAcceptQuickPlay(normalizedMode, sabotageEnabled)) {
                    String err = candidate.addHuman(playerId, userId, displayName, avatarId);
                    if (err == null) {
                        return new QuickPlayJoin(candidate, false);
                    }
                }
            }

            RaceRoom created = createRoom(normalizedMode, sabotageEnabled, true, null, null, broadcaster);
            created.addHuman(playerId, userId, displayName, avatarId);
            return new QuickPlayJoin(created, true);
        }
    }

    public RaceRoom getRoom(String roomCode) {
        if (roomCode == null || roomCode.isBlank()) {
            return null;
        }
        return rooms.get(roomCode.trim().toUpperCase());
    }

    public void removeRoom(String roomCode) {
        if (roomCode != null) {
            String normalized = roomCode.trim().toUpperCase();
            rooms.remove(normalized);
            redisRaceService.deleteRoomKey(normalized);
        }
    }

    private String normalizeMode(String mode) {
        return (mode == null || mode.isBlank()) ? "QUOTES" : mode.trim().toUpperCase();
    }

    private String generateUniqueCode() {
        ThreadLocalRandom random = ThreadLocalRandom.current();
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder sb = new StringBuilder(6);
            for (int i = 0; i < 6; i++) {
                sb.append(CODE_CHARS.charAt(random.nextInt(CODE_CHARS.length())));
            }
            String candidate = sb.toString();
            if (!rooms.containsKey(candidate)) {
                return candidate;
            }
        }
        throw new IllegalStateException("Failed to generate unique room code");
    }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
    }
}
