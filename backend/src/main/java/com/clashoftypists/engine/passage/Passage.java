package com.clashoftypists.engine.passage;

import java.util.ArrayList;
import java.util.List;

public record Passage(
        int id,
        String mode,
        String title,
        String content,
        List<String> lines,
        List<String> words
) {
    public static final int CUSTOM_ID = 0;
    public static final int DYNAMIC_ID = -1;
    public static final int QUOTES_ID = -2;
    public static final int GHOST_PRACTICE_ID = -3;

    public boolean isCustom() {
        return id == CUSTOM_ID;
    }

    public boolean isPracticeGhost() {
        return id == GHOST_PRACTICE_ID;
    }




    public boolean isDaily() {
        return "DAILY".equalsIgnoreCase(mode) || id <= -20000000;
    }

    public boolean isGenerated() {
        return id < 0;
    }

    public static Passage of(int id, String mode, String title, String content) {
        String normalized = content.replace("\r\n", "\n").stripTrailing();
        String[] rawLines = normalized.split("\n");
        List<String> cleanLines = new ArrayList<>();
        List<String> splitWords = new ArrayList<>();

        for (String line : rawLines) {
            if (line.trim().isEmpty()) {
                continue;
            }
            cleanLines.add(line);
            for (String token : line.trim().split("\\s+")) {
                if (!token.isEmpty()) {
                    splitWords.add(token);
                }
            }
        }

        return new Passage(
                id,
                mode,
                title,
                String.join("\n", cleanLines),
                List.copyOf(cleanLines),
                List.copyOf(splitWords)
        );
    }
}
