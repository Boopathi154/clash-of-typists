package com.clashoftypists.engine.passage;

import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

public class PassageBank {

    private final List<Passage> passages = List.of(
            Passage.of(
                    1,
                    "ENGLISH",
                    "Speed & Precision",
                    "Fast fingers win the first corner, but calm accuracy wins the race when the pressure climbs."
            ),
            Passage.of(
                    2,
                    "ENGLISH",
                    "Backend Flow",
                    "A clean server loop ticks steadily every hundred milliseconds, keeping every racer synced across the wire."
            ),
            Passage.of(
                    3,
                    "ENGLISH",
                    "Late Night Build",
                    "Great software is rarely written in one giant leap; it is built one working loop at a time."
            ),
            Passage.of(
                    4,
                    "CODE",
                    "Java Stream Filter",
                    "List<String> active = rooms.stream().filter(r -> r.isOpen()).map(r -> r.code()).toList();"
            )
    );

    public Passage randomForMode(String mode) {
        String targetMode = (mode == null || mode.isBlank()) ? "ENGLISH" : mode.toUpperCase();
        List<Passage> matching = passages.stream()
                .filter(p -> p.mode().equalsIgnoreCase(targetMode))
                .toList();

        List<Passage> pool = matching.isEmpty() ? passages : matching;
        return pool.get(ThreadLocalRandom.current().nextInt(pool.size()));
    }
}