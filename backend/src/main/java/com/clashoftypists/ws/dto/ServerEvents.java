package com.clashoftypists.ws.dto;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.PowerUpType;
import com.clashoftypists.engine.racer.RacerType;

import java.util.List;

public final class ServerEvents {
    private ServerEvents() {}

    public record RacerSnapshot(
            String id,
            String displayName,
            String avatarId,
            RacerType type,
            int wordIndex,
            double progress,
            int wpm,
            int peakWpm,
            double accuracy,
            boolean finished,
            Long finishTimeMs,
            int rank,
            int cleanStreak,
            PowerUpType heldPowerUp,
            PowerUpType activeDebuff,
            long debuffRemainingMs,
            String detourWord,
            Integer armedTrapWordIndex,
            PowerUpType armedTrapType,
            long armedTrapFuseMs,
            int clutchDodges,
            boolean flagged
    ) {}


    public record WpmPoint(double timeSec, int wpm) {}

    public record ChokePoint(int wordIndex, String word, int totalTypos, long avgMs) {}

    public record RaceTelemetry(
            List<WpmPoint> rollingWpm,
            ChokePoint chokePoint,
            int peakWpm,
            int clutchDodges
    ) {}

    public record RoomJoined(
            String roomCode,
            String playerId,
            String hostId,
            String reconnectToken,
            String roomState,
            int currentWordIndex,
            long elapsedMs,
            int trackId,
            String mode,
            boolean sabotageEnabled,
            boolean publicRoom,
            Passage passage,
            List<RacerSnapshot> racers
    ) {}

    public record RosterUpdated(
            String roomCode,
            String hostId,
            List<RacerSnapshot> racers
    ) {}

    public record MatchmakingStatus(
            String roomCode,
            int secondsLeft,
            int humanCount,
            int targetPlayers
    ) {}

    public record Countdown(int secondsLeft) {}

    public record RaceStarted(long startEpochMs) {}

    public record TickSnapshot(
            long elapsedMs,
            List<RacerSnapshot> racers
    ) {}

    public record SabotageEvent(
            String status, // ARMED | HIT | DODGED
            String attackerId,
            String attackerName,
            String targetId,
            String targetName,
            PowerUpType powerUp,
            int trapWordIndex,
            long durationMs,
            String detourWord
    ) {}

    public record PlayerFinished(
            String roomCode,
            String playerId,
            RaceTelemetry telemetry,
            List<RacerSnapshot> racers
    ) {}

    public record RaceFinished(
            String roomCode,
            List<RacerSnapshot> results,
            ChokePoint lobbyChokePoint
    ) {}

    public record ErrorEvent(String code, String message) {}
}