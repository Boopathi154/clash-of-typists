package com.clashoftypists.engine.passage;

import java.util.List;

public record Passage(
        int id,
        String mode,
        String title,
        String content,
        List<String> words
) {
    public static Passage of(int id, String mode, String title, String content) {
        List<String> splitWords = List.of(content.trim().split("\\s+"));
        return new Passage(id, mode, title, content.trim(), splitWords);
    }
}