package com.clashoftypists.engine.racer;

public record PendingTrap(
        String id,
        String attackerId,
        String attackerName,
        String targetId,
        String targetName,
        PowerUpType powerUp,
        int trapWordIndex,
        long placedAtMs,
        long detonateAtMs
) {}