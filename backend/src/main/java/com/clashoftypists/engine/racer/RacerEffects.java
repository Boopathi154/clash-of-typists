package com.clashoftypists.engine.racer;

import java.util.concurrent.ThreadLocalRandom;

public class RacerEffects {

    public static final int STREAK_REQUIRED = 12;

    private static final String[] DETOUR_WORDS = {
            "bypass", "reroute", "unblock", "detour", "override", "recover"
    };

    private int cleanStreak = 0;
    private PowerUpType heldPowerUp = null;

    private PendingTrap armedTrap = null;
    private PowerUpType activeDebuff = null;
    private long debuffUntilMs = 0L;
    private String detourWord = null;
    private int clutchDodges = 0;

    public synchronized void recordWordResult(int typos, boolean sabotageEnabled) {
        if (!sabotageEnabled) {
            return;
        }
        if (typos > 0) {
            cleanStreak = 0;
            return;
        }
        if (heldPowerUp != null) {
            return;
        }
        cleanStreak++;
        if (cleanStreak >= STREAK_REQUIRED) {
            cleanStreak = 0;
            PowerUpType[] types = PowerUpType.values();
            heldPowerUp = types[ThreadLocalRandom.current().nextInt(types.length)];
        }
    }

    public synchronized boolean armTrap(PendingTrap trap) {
        if (armedTrap != null) {
            return false;
        }
        this.armedTrap = trap;
        return true;
    }

    public synchronized PendingTrap armedTrap() {
        return armedTrap;
    }

    public synchronized PendingTrap clearArmedTrap() {
        PendingTrap existing = this.armedTrap;
        this.armedTrap = null;
        return existing;
    }

    public synchronized void recordClutchDodge() {
        this.clutchDodges++;
    }

    public synchronized String applyDebuff(PowerUpType debuff, long nowMs, long durationMs) {
        this.activeDebuff = debuff;
        this.debuffUntilMs = Math.max(this.debuffUntilMs, nowMs + durationMs);
        if (debuff == PowerUpType.DETOUR) {
            this.detourWord = DETOUR_WORDS[ThreadLocalRandom.current().nextInt(DETOUR_WORDS.length)];
            return this.detourWord;
        }
        this.detourWord = null;
        return null;
    }

    public synchronized boolean clearDetour(String typedWord) {
        if (activeDebuff != PowerUpType.DETOUR || detourWord == null) {
            return false;
        }
        if (typedWord != null && typedWord.trim().equals(detourWord)) {
            this.activeDebuff = null;
            this.debuffUntilMs = 0L;
            this.detourWord = null;
            return true;
        }
        return false;
    }

    public synchronized PowerUpType consumeHeldPowerUp() {
        PowerUpType used = heldPowerUp;
        heldPowerUp = null;
        return used;
    }

    public synchronized int cleanStreak() { return cleanStreak; }
    public synchronized PowerUpType heldPowerUp() { return heldPowerUp; }
    public synchronized int clutchDodges() { return clutchDodges; }

    public synchronized PowerUpType activeDebuff(long nowMs) {
        if (activeDebuff != null && nowMs < debuffUntilMs) {
            return activeDebuff;
        }
        activeDebuff = null;
        detourWord = null;
        return null;
    }

    public synchronized String activeDetourWord(long nowMs) {
        return activeDebuff(nowMs) == PowerUpType.DETOUR ? detourWord : null;
    }

    public synchronized long debuffRemainingMs(long nowMs) {
        return activeDebuff(nowMs) != null ? Math.max(0L, debuffUntilMs - nowMs) : 0L;
    }

    public synchronized long armedTrapRemainingMs(long nowMs) {
        return armedTrap != null ? Math.max(0L, armedTrap.detonateAtMs() - nowMs) : 0L;
    }
}