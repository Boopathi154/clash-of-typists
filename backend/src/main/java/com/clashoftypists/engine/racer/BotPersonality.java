package com.clashoftypists.engine.racer;

public enum BotPersonality {
    STEADY("SteadyBot", 52, 68, "bot_steady"),
    SPRINTER("TurboBot", 64, 82, "bot_sprinter"),
    FINISHER("ClutchBot", 56, 74, "bot_finisher");

    private final String baseName;
    private final int minWpm;
    private final int maxWpm;
    private final String avatarId;

    BotPersonality(String baseName, int minWpm, int maxWpm, String avatarId) {
        this.baseName = baseName;
        this.minWpm = minWpm;
        this.maxWpm = maxWpm;
        this.avatarId = avatarId;
    }

    public String baseName() { return baseName; }
    public int minWpm() { return minWpm; }
    public int maxWpm() { return maxWpm; }
    public String avatarId() { return avatarId; }

    public static BotPersonality fromStringOrDefault(String raw, BotPersonality fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return BotPersonality.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return fallback;
        }
    }
}