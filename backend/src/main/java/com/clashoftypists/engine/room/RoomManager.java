package com.clashoftypists.engine.room;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.passage.PassageBank;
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

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final Map<String, RaceRoom> rooms = new ConcurrentHashMap<>();
    private final PassageBank passageBank = new PassageBank();
    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(4);

    public RaceRoom createRoom(String mode, boolean sabotageEnabled, BiConsumer<String, WsEnvelope> broadcaster) {
        String normalizedMode = (mode == null || mode.isBlank()) ? "ENGLISH" : mode.trim().toUpperCase();
        String code = generateUniqueCode();
        Passage passage = passageBank.randomForMode(normalizedMode);
        int trackId = ThreadLocalRandom.current().nextInt(1, 6); // Random minimap track 1-5

        RaceRoom room = new RaceRoom(
                code,
                normalizedMode,
                sabotageEnabled,
                trackId,
                passage,
                scheduler,
                envelope -> broadcaster.accept(code, envelope)
        );
        rooms.put(code, room);
        return room;
    }

    public RaceRoom getRoom(String roomCode) {
        if (roomCode == null || roomCode.isBlank()) {
            return null;
        }
        return rooms.get(roomCode.trim().toUpperCase());
    }

    public void removeRoom(String roomCode) {
        if (roomCode != null) {
            rooms.remove(roomCode.trim().toUpperCase());
        }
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