package com.clashoftypists.engine.racer;

import com.clashoftypists.ws.dto.ServerEvents;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public class HumanRacer implements Racer {

    public record WordTelemetry(int wordIndex, long durationMs, int typos) {}

    private static final long MIN_PLAUSIBLE_WORD_MS = 65L;
    private static final int MAX_PLAUSIBLE_WPM = 260;

    private final String id;
    private final Long userId;
    private final String displayName;
    private final String avatarId;
    private final String reconnectToken = UUID.randomUUID().toString();
    private final RacerEffects effects = new RacerEffects();
    private final List<GhostStep> ghostSteps = new ArrayList<>();
    private final List<WordTelemetry> wordStats = new ArrayList<>();

    private int currentWordIndex = 0;
    private int completedChars = 0;
    private int totalTypos = 0;
    private long lastCheckpointMs = 0L;
    private int suspiciousSpikes = 0;
    private boolean flagged = false;
    private boolean persisted = false;
    private Long finishTimeMs = null;
    private List<Integer> secondBuckets = List.of();
    private int peakWpm = 0;

    public HumanRacer(String id, Long userId, String displayName, String avatarId) {
        this.id = id;
        this.userId = userId;
        this.displayName = displayName;
        this.avatarId = avatarId;
    }

    public synchronized boolean recordWordCheckpoint(int wordIndex, int wordLength, long serverElapsedMs, int typos, int totalWords) {
        if (finishTimeMs != null || wordIndex != currentWordIndex) {
            return false;
        }

        long dtMs = Math.max(1L, serverElapsedMs - lastCheckpointMs);
        if (currentWordIndex > 0 && wordLength >= 4 && dtMs < MIN_PLAUSIBLE_WORD_MS) {
            suspiciousSpikes++;
            if (suspiciousSpikes >= 3) {
                flagged = true;
            }
        }
        lastCheckpointMs = serverElapsedMs;

        int safeTypos = Math.max(0, typos);
        currentWordIndex++;
        completedChars += wordLength + 1;
        totalTypos += safeTypos;
        ghostSteps.add(new GhostStep(wordIndex, serverElapsedMs));
        wordStats.add(new WordTelemetry(wordIndex, dtMs, safeTypos));

        if (serverElapsedMs >= 1000L) {
            peakWpm = Math.max(peakWpm, Math.min(280, currentWpm(serverElapsedMs)));
        }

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

    public synchronized void setSecondBuckets(List<Integer> buckets) {
        if (buckets == null || buckets.isEmpty()) {
            return;
        }
        int totalBucketChars = buckets.stream().mapToInt(v -> v == null ? 0 : Math.max(0, v)).sum();
        // Sanity check: ignore tampered/empty arrays that wildly exceed actual passage characters
        if (totalBucketChars > 0 && totalBucketChars <= completedChars + 40) {
            this.secondBuckets = List.copyOf(buckets);
        }
    }

    public synchronized void refreshPeakWpm(List<String> passageWords) {
        int seriesMax = buildRollingWpmSeries(passageWords).stream()
                .mapToInt(ServerEvents.WpmPoint::wpm)
                .max()
                .orElse(0);
        if (seriesMax > 0) {
            this.peakWpm = seriesMax;
        }
    }

    public synchronized boolean markPersistedIfFirst() {
        if (persisted) return false;
        persisted = true;
        return true;
    }

    public synchronized List<WordTelemetry> wordStats() {
        return List.copyOf(wordStats);
    }

    public synchronized List<ServerEvents.WpmPoint> buildRollingWpmSeries(List<String> passageWords) {
        if (!secondBuckets.isEmpty() && finishTimeMs != null) {
            return buildPerSecondSeries(finishTimeMs);
        }
        return buildCharWindowFallback(passageWords);
    }

    private List<ServerEvents.WpmPoint> buildPerSecondSeries(long totalMs) {
        double totalSec = Math.max(0.5, totalMs / 1000.0);
        int fullSeconds = (int) Math.floor(totalSec);
        double remainderSec = totalSec - fullSeconds;

        int lastIdx = Math.max(0, Math.min(secondBuckets.size() - 1, fullSeconds));
        List<ServerEvents.WpmPoint> points = new ArrayList<>();

        boolean foldTail = fullSeconds >= 1 && remainderSec > 0.0 && remainderSec < 0.4;
        int loopEnd = foldTail ? fullSeconds - 1 : lastIdx;

        for (int s = 0; s <= loopEnd; s++) {
            int chars = (s < secondBuckets.size() && secondBuckets.get(s) != null)
                    ? Math.max(0, secondBuckets.get(s))
                    : 0;

            double durationSec = 1.0;
            double plotTimeSec = s + 1.0;

            if (foldTail && s == loopEnd) {
                int tailChars = (fullSeconds < secondBuckets.size() && secondBuckets.get(fullSeconds) != null)
                        ? Math.max(0, secondBuckets.get(fullSeconds))
                        : 0;
                chars += tailChars;
                durationSec = 1.0 + remainderSec;
                plotTimeSec = Math.round(totalSec * 10.0) / 10.0;
            } else if (!foldTail && s == fullSeconds && remainderSec >= 0.4) {
                durationSec = remainderSec;
                plotTimeSec = Math.round(totalSec * 10.0) / 10.0;
            }

            int wpm = (int) Math.round((chars * 12.0) / durationSec);
            wpm = Math.min(280, Math.max(0, wpm));
            points.add(new ServerEvents.WpmPoint(plotTimeSec, wpm));
        }

        return points;
    }

    // Fallback when reconnecting mid-race: 25-char (5 standard words) sliding window
    private List<ServerEvents.WpmPoint> buildCharWindowFallback(List<String> passageWords) {
        List<ServerEvents.WpmPoint> points = new ArrayList<>();
        if (ghostSteps.isEmpty()) {
            return points;
        }
        for (int i = 0; i < ghostSteps.size(); i++) {
            int chars = 0;
            int startIdx = i;
            while (startIdx >= 0) {
                int wIdx = ghostSteps.get(startIdx).w();
                int len = (wIdx >= 0 && wIdx < passageWords.size()) ? passageWords.get(wIdx).length() : 5;
                chars += len + 1;
                if (chars >= 25 || startIdx == 0) {
                    break;
                }
                startIdx--;
            }
            long windowStartMs = (startIdx == 0) ? 0L : ghostSteps.get(startIdx - 1).t();
            long windowEndMs = ghostSteps.get(i).t();
            long spanMs = Math.max(400L, windowEndMs - windowStartMs);

            int wpm = (int) Math.round((chars / 5.0) / (spanMs / 60_000.0));
            wpm = Math.min(280, Math.max(0, wpm));
            double timeSec = Math.round((windowEndMs / 1000.0) * 10.0) / 10.0;
            points.add(new ServerEvents.WpmPoint(timeSec, wpm));
        }
        return points;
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
    public synchronized int peakWpm() {
        return peakWpm;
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
