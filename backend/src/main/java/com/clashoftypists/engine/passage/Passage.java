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