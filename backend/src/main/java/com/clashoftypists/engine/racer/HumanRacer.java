package com.clashoftypists.engine.racer;

public class HumanRacer implements Racer {

    private final String id;
    private final String displayName;
    private final String avatarId;

    private int currentWordIndex = 0; // number of completed words
    private int completedChars = 0;   // used for standard 5-chars-per-word WPM
    private int totalTypos = 0;
    private Long finishTimeMs = null;

    public HumanRacer(String id, String displayName, String avatarId) {
        this.id = id;
        this.displayName = displayName;
        this.avatarId = avatarId;
    }

    public synchronized boolean recordWordCheckpoint(int wordIndex, int wordLength, long serverElapsedMs, int typos, int totalWords) {
        if (finishTimeMs != null) {
            return false; // already finished
        }
        // Only accept the exact next expected word (prevents skipping or duplicate packets)
        if (wordIndex != currentWordIndex) {
            return false;
        }

        currentWordIndex++;
        completedChars += wordLength + 1; // +1 accounts for the space between words
        totalTypos += Math.max(0, typos);

        if (currentWordIndex >= totalWords) {
            finishTimeMs = Math.max(1L, serverElapsedMs);
        }
        return true;
    }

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
    public void onTick(long elapsedMs, int totalWords) {
        // Human progress is driven by incoming WebSocket checkpoints
    }
}