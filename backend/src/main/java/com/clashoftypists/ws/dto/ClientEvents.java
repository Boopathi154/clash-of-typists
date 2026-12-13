package com.clashoftypists.ws.dto;

public final class ClientEvents {
    private ClientEvents() {}

    public record CreateRoom(
            String displayName,
            String avatarId,
            String mode,
            boolean sabotageEnabled,
            Integer passageId,
            boolean spawnRecordGhost
    ) {}

    public record JoinRoom(
            String roomCode,
            String displayName,
            String avatarId
    ) {}

    public record QuickPlay(
            String displayName,
            String avatarId,
            String mode,
            boolean sabotageEnabled
    ) {}

    public record AddBot(String personality) {}

    public record StartRace(String roomCode) {}

    public record WordCheckpoint(
            int wordIndex,
            long elapsedMs,
            int typos
    ) {}
}