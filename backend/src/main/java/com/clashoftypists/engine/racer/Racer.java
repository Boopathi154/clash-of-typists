package com.clashoftypists.engine.racer;

public interface Racer {
    String id();
    String displayName();
    String avatarId();
    RacerType type();

    int currentWordIndex();
    int totalTypos();
    double progress(int totalWords);
    int currentWpm(long elapsedMs);
    double accuracy();
    boolean isFinished();
    Long finishTimeMs();

    // No-op for HumanRacer; advances Bots and Ghosts on every 150ms server tick
    void onTick(long elapsedMs, int totalWords);
}