package com.clashoftypists.engine.racer;

import java.util.List;

public class GhostRacer implements Racer {

    private final String id;
    private final String displayName;
    private final String avatarId;
    private final List<GhostStep> timeline;
    private final List<String> passageWords;
    private final int recordedWpm;
    private final double recordedAccuracy;
    private final long recordedFinishTimeMs;
    private final RacerEffects effects = new RacerEffects();

    private int currentWordIndex = 0;
    private int completedChars = 0;
    private Long finishTimeMs = null;

    public GhostRacer(
            String id,
            String displayName,
            String avatarId,
            List<GhostStep> timeline,
            List<String> passageWords,
            int recordedWpm,
            double recordedAccuracy,
            long recordedFinishTimeMs
    ) {
        this.id = id;
        this.displayName = displayName;
        this.avatarId = avatarId;
        this.timeline = timeline;
        this.passageWords = passageWords;
        this.recordedWpm = recordedWpm;
        this.recordedAccuracy = recordedAccuracy;
        this.recordedFinishTimeMs = Math.max(1L, recordedFinishTimeMs);
    }

    @Override
    public synchronized void onTick(long elapsedMs, int totalWords) {
        if (finishTimeMs != null || totalWords <= 0) {
            return;
        }

        while (currentWordIndex < timeline.size()
                && currentWordIndex < totalWords
                && timeline.get(currentWordIndex).t() <= elapsedMs) {
            int wordLen = (currentWordIndex < passageWords.size())
                    ? passageWords.get(currentWordIndex).length()
                    : 5;
            completedChars += wordLen + 1;
            currentWordIndex++;
        }

        if (currentWordIndex >= totalWords || elapsedMs >= recordedFinishTimeMs) {
            while (currentWordIndex < totalWords) {
                int wordLen = (currentWordIndex < passageWords.size())
                        ? passageWords.get(currentWordIndex).length()
                        : 5;
                completedChars += wordLen + 1;
                currentWordIndex++;
            }
            finishTimeMs = recordedFinishTimeMs;
        }
    }

    @Override
    public String id() { return id; }

    @Override
    public String displayName() { return displayName; }

    @Override
    public String avatarId() { return avatarId; }

    @Override
    public RacerType type() { return RacerType.GHOST; }

    @Override
    public synchronized int currentWordIndex() { return currentWordIndex; }

    @Override
    public int totalTypos() { return 0; }

    @Override
    public synchronized double progress(int totalWords) {
        if (totalWords <= 0) return 0.0;
        return Math.min(1.0, (double) currentWordIndex / totalWords);
    }

    @Override
    public synchronized int currentWpm(long elapsedMs) {
        if (finishTimeMs != null) {
            return recordedWpm;
        }
        if (elapsedMs < 500 || completedChars == 0) {
            return 0;
        }
        double minutes = elapsedMs / 60_000.0;
        return (int) Math.round((completedChars / 5.0) / minutes);
    }

    @Override
    public double accuracy() { return recordedAccuracy; }

    @Override
    public synchronized boolean isFinished() { return finishTimeMs != null; }

    @Override
    public synchronized Long finishTimeMs() { return finishTimeMs; }

    @Override
    public RacerEffects effects() { return effects; }
}