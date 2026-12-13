package com.clashoftypists.engine.racer;

import java.util.concurrent.ThreadLocalRandom;

public enum PowerUpType {
    GLITCH, // Scrambles & slows the racer directly ahead of you
    FREEZE, // Freezes the #1 leader (or #2 if you are leading)
    SHIELD; // Blocks the next incoming sabotage attack

    public static PowerUpType random() {
        PowerUpType[] values = values();
        return values[ThreadLocalRandom.current().nextInt(values.length)];
    }
}