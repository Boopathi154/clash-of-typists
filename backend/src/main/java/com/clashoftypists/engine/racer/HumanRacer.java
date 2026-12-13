package com.clashoftypists.engine.racer;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public class HumanRacer implements Racer {

    private static final long MIN_PLAUSIBLE_WORD_MS = 65L;
    private static final int MAX_PLAUSIBLE_WPM = 260;

    private final String id;
    private final Long userId;
    private final String displayName;
    private final String avatarId;
    private final String reconnectToken = UUID.randomUUID().toString();
    private final RacerEffects effects = new RacerEffects();
    private final List<GhostStep> ghostSteps = new ArrayList<>();

    private int currentWordIndex = 0;
    private int completedChars = 0;
    private int totalTypos = 0;
    private long lastCheckpointMs = 0L;
    private int suspiciousSpikes = 0;
    private boolean flagged = false;
    private Long finishTimeMs = null;

    public HumanRacer(String id, Long userId, String displayName, String avatarId) {
        this.id = id;
        this.userId = userId;
        this.displayName = displayName;
        this.avatarId = avatarId;
    }

    public synchronized boolean recordWordCheckpoint(int wordIndex, int wordLength, long serverElapsedMs, int typos, int totalWords) {
        if (finishTimeMs != null) {
            return false;
        }
        if (wordIndex != currentWordIndex) {
            return false;
        }

        long dtMs = serverElapsedMs - lastCheckpointMs;
        if (currentWordIndex > 0 && wordLength >= 4 && dtMs < MIN_PLAUSIBLE_WORD_MS) {
            suspiciousSpikes++;
            if (suspiciousSpikes >= 3) {
                flagged = true;
            }
        }
        lastCheckpointMs = serverElapsedMs;

        currentWordIndex++;
        completedChars += wordLength + 1;
        totalTypos += Math.max(0, typos);
        ghostSteps.add(new GhostStep(wordIndex, serverElapsedMs));

        if (currentWordIndex >= 6 && currentWpm(serverElapsedMs) > MAX_PLAUSIBLE_WPM) {
            flagged = true;
        }

        if (currentWordIndex >= totalWords) {
            finishTimeMs = Math.max(1L, serverElapsedMs);
            if (currentWpm(finishTimeMs) > MAX_PLAUSIBLE_WPM) {
                flagged = true;
            }
        }
        return true;
    }

    public Long userId() { return userId; }
    public String reconnectToken() { return reconnectToken; }

    public synchronized List<GhostStep> ghostTimeline() {
        return List.copyOf(ghostSteps);
    }

    @Override
    public synchronized boolean isFlagged() { return flagged; }

    @Override
    public String id() { return id; }

    @Override
    public String displayName() { return displayName; }

    @Override
    public String avatarId() { return avatarId; }

    @Override
    public RacerType type() { return RacerType.HUMAN; }

    @Override
    public synchronized int currentWordIndex() { return currentWordIndex; }

    @Override
    public synchronized int totalTypos() { return totalTypos; }

    @Override
    public synchronized double progress(int totalWords) {
        if (totalWords <= 0) return 0.0;
        return Math.min(1.0, (double) currentWordIndex / totalWords);
    }

    @Override
    public synchronized int currentWpm(long elapsedMs) {
        long effectiveTimeMs = (finishTimeMs != null) ? finishTimeMs : elapsedMs;
        if (effectiveTimeMs < 500 || completedChars == 0) {
            return 0;
        }
        double minutes = effectiveTimeMs / 60_000.0;
        return (int) Math.round((completedChars / 5.0) / minutes);
    }

    @Override
    public synchronized double accuracy() {
        int totalAttempts = completedChars + totalTypos;
        if (totalAttempts == 0) return 100.0;
        double raw = (completedChars * 100.0) / totalAttempts;
        return Math.round(raw * 10.0) / 10.0;
    }

    @Override
    public synchronized boolean isFinished() { return finishTimeMs != null; }

    @Override
    public synchronized Long finishTimeMs() { return finishTimeMs; }

    @Override
    public RacerEffects effects() { return effects; }

    @Override
    public void onTick(long elapsedMs, int totalWords) {}
}