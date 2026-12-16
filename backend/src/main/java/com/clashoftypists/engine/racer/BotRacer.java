package com.clashoftypists.engine.racer;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

public class BotRacer implements Racer {

    private record CharSample(long ms, int chars) {}

    private static final double CODE_MODE_MULTIPLIER = 0.70;

    private final String id;
    private final String displayName;
    private final String avatarId;
    private final BotPersonality personality;
    private final List<String> passageWords;
    private final boolean sabotageEnabled;
    private final boolean codeMode;
    private final double baseTargetWpm;
    private final double phaseOffset;
    private final RacerEffects effects = new RacerEffects();
    private final Deque<CharSample> rollingSamples = new ArrayDeque<>();

    private int currentWordIndex = 0;
    private int completedChars = 0;
    private int totalTypos = 0;
    private double charBucket = 0.0;
    private long lastTickMs = 0L;
    private int peakWpm = 0;
    private Long finishTimeMs = null;

    public BotRacer(
            String id,
            String displayName,
            BotPersonality personality,
            List<String> passageWords,
            boolean sabotageEnabled,
            boolean codeMode
    ) {
        this.id = id;
        this.displayName = displayName;
        this.avatarId = personality.avatarId();
        this.personality = personality;
        this.passageWords = passageWords;
        this.sabotageEnabled = sabotageEnabled;
        this.codeMode = codeMode;
        this.baseTargetWpm = ThreadLocalRandom.current().nextInt(personality.minWpm(), personality.maxWpm() + 1);
        this.phaseOffset = ThreadLocalRandom.current().nextDouble(0, Math.PI * 2);
        this.rollingSamples.addLast(new CharSample(0L, 0));
    }

    @Override
    public synchronized void onTick(long elapsedMs, int totalWords) {
        if (finishTimeMs != null || totalWords <= 0 || currentWordIndex >= totalWords) {
            return;
        }

        long dtMs = Math.max(0L, elapsedMs - lastTickMs);
        lastTickMs = elapsedMs;
        if (dtMs == 0L) {
            return;
        }

        PowerUpType debuff = effects.activeDebuff(elapsedMs);
        if (debuff == PowerUpType.DETOUR) {
            return; // Simulates pausing to type the detour gate word
        }

        double stumbleChance = switch (personality) {
            case STEADY -> 0.09;
            case SPRINTER -> 0.16;
            case FINISHER -> 0.11;
        };
        if (ThreadLocalRandom.current().nextDouble() < stumbleChance) {
            totalTypos++;
            effects.recordWordResult(1, sabotageEnabled);
            return;
        }

        double progress = (double) currentWordIndex / totalWords;
        double paceMultiplier = switch (personality) {
            case STEADY -> 1.0 + 0.05 * Math.sin((elapsedMs / 1800.0) + phaseOffset);
            case SPRINTER -> progress < 0.45 ? 1.18 : (progress < 0.80 ? 0.84 : 0.98);
            case FINISHER -> progress < 0.55 ? 0.82 : 1.20;
        };

        if (codeMode) {
            paceMultiplier *= CODE_MODE_MULTIPLIER;
        }
        if (debuff == PowerUpType.FOG) {
            paceMultiplier *= 0.62;
        } else if (debuff == PowerUpType.MIRROR) {
            paceMultiplier *= 0.58;
        }

        double effectiveWpm = Math.max(12.0, baseTargetWpm * paceMultiplier);
        double charsPerMs = (effectiveWpm * 5.0) / 60_000.0;
        charBucket += charsPerMs * dtMs;

        while (currentWordIndex < totalWords) {
            int wordLen = passageWords.get(currentWordIndex).length() + 1;
            if (charBucket < wordLen) {
                break;
            }
            charBucket -= wordLen;
            completedChars += wordLen;
            currentWordIndex++;
            effects.recordWordResult(0, sabotageEnabled);

            if (currentWordIndex >= totalWords) {
                finishTimeMs = Math.max(1L, elapsedMs);
                break;
            }
        }

        rollingSamples.addLast(new CharSample(elapsedMs, completedChars));
        while (rollingSamples.size() > 1 && elapsedMs - rollingSamples.peekFirst().ms() > 3000L) {
            rollingSamples.removeFirst();
        }
        CharSample oldest = rollingSamples.peekFirst();
        if (oldest != null && elapsedMs - oldest.ms() >= 1000L) {
            int deltaChars = completedChars - oldest.chars();
            double mins = (elapsedMs - oldest.ms()) / 60_000.0;
            int rolling = (int) Math.round((deltaChars / 5.0) / mins);
            peakWpm = Math.max(peakWpm, Math.min(280, rolling));
        }
    }

    @Override
    public String id() { return id; }

    @Override
    public String displayName() { return displayName; }

    @Override
    public String avatarId() { return avatarId; }

    @Override
    public RacerType type() { return RacerType.BOT; }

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
    public synchronized int peakWpm() {
        return Math.max(peakWpm, currentWpm(lastTickMs));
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
}
