package com.clashoftypists.ws.dto;

import java.util.List;

public final class ClientEvents {
    private ClientEvents() {}

    public record CreateRoom(
            String displayName,
            String avatarId,
            String mode,
            boolean sabotageEnabled,
            Integer passageId,
            boolean spawnRecordGhost,
            String ghostType,
            String customTitle,
            String customContent,
            String authToken
    ) {}

    public record JoinRoom(
            String roomCode,
            String displayName,
            String avatarId,
            String authToken
    ) {}

    public record QuickPlay(
            String displayName,
            String avatarId,
            String mode,
            boolean sabotageEnabled,
            String authToken
    ) {}

    public record ReconnectRoom(
            String roomCode,
            String reconnectToken
    ) {}

    public record AddBot(String personality) {}

    public record AddGhost(String ghostType) {}

    public record ClearDetour(String word) {}

    public record StartRace(String roomCode) {}

    public record WordCheckpoint(
            int wordIndex,
            long elapsedMs,
            int typos,
            List<Integer> secondBuckets
    ) {}
}