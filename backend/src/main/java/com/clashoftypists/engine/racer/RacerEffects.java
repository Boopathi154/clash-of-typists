package com.clashoftypists.engine.racer;

public class RacerEffects {

    public static final int STREAK_TARGET = 4;

    private int cleanStreak = 0;
    private PowerUpType heldPowerUp = null;
    private PowerUpType activeDebuff = null;
    private long debuffUntilMs = 0L;
    private long shieldUntilMs = 0L;

    public synchronized PowerUpType recordWordResult(int typos, boolean sabotageEnabled) {
        if (!sabotageEnabled) {
            return null;
        }
        if (typos > 0) {
            cleanStreak = 0;
            return null;
        }

        cleanStreak = Math.min(STREAK_TARGET, cleanStreak + 1);
        if (cleanStreak >= STREAK_TARGET && heldPowerUp == null) {
            heldPowerUp = PowerUpType.random();
            cleanStreak = 0;
            return heldPowerUp;
        }
        return null;
    }

    public synchronized PowerUpType heldPowerUp() {
        return heldPowerUp;
    }

    public synchronized PowerUpType consumeHeldPowerUp() {
        PowerUpType current = heldPowerUp;
        heldPowerUp = null;
        return current;
    }

    public synchronized int cleanStreak() {
        return cleanStreak;
    }

    public synchronized void activateShield(long elapsedMs, long durationMs) {
        shieldUntilMs = Math.max(shieldUntilMs, elapsedMs + durationMs);
    }

    /**
     * Returns true if the debuff landed, or false if it was blocked by an active shield.
     */
    public synchronized boolean applyDebuff(PowerUpType debuff, long elapsedMs, long durationMs) {
        if (elapsedMs < shieldUntilMs) {
            shieldUntilMs = 0L; // Shield absorbs and breaks
            return false;
        }
        activeDebuff = debuff;
        debuffUntilMs = elapsedMs + durationMs;
        return true;
    }

    public synchronized PowerUpType activeDebuff(long elapsedMs) {
        if (activeDebuff != null && elapsedMs < debuffUntilMs) {
            return activeDebuff;
        }
        return null;
    }

    public synchronized long debuffRemainingMs(long elapsedMs) {
        return (activeDebuff != null && elapsedMs < debuffUntilMs)
                ? (debuffUntilMs - elapsedMs)
                : 0L;
    }

    public synchronized long shieldRemainingMs(long elapsedMs) {
        return (elapsedMs < shieldUntilMs) ? (shieldUntilMs - elapsedMs) : 0L;
    }
}