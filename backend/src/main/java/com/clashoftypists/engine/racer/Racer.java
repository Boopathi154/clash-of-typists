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
    RacerEffects effects();
    default boolean isFlagged() { return false; }
    default int clutchDodges() { return effects().clutchDodges(); }
    void onTick(long elapsedMs, int totalWords);
}