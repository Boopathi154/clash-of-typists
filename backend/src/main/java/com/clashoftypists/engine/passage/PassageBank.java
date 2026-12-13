package com.clashoftypists.engine.passage;

import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

public class PassageBank {

    private final List<Passage> passages = List.of(
            Passage.of(
                    1,
                    "ENGLISH",
                    "Speed & Precision",
                    "Fast fingers win the first corner, but calm accuracy wins the race when the pressure climbs and rival typists start launching power-ups down the final straight."
            ),
            Passage.of(
                    2,
                    "ENGLISH",
                    "Backend Flow",
                    "A clean server loop ticks steadily every hundred milliseconds, keeping every racer synced across the wire while shields shatter and frozen keyboards thaw just in time."
            ),
            Passage.of(
                    3,
                    "ENGLISH",
                    "Late Night Build",
                    "Great software is rarely written in one giant leap; it is built one working loop at a time, tested under load, refined with patience, and shipped clean."
            ),
            Passage.of(
                    4,
                    "CODE",
                    "Java Even Sum",
                    """
                    public int sumEven(int[] nums) {
                        int total = 0;
                        for (int n : nums) {
                            if (n % 2 == 0) {
                                total += n;
                            }
                        }
                        return total;
                    }
                    """
            ),
            Passage.of(
                    5,
                    "CODE",
                    "Java Binary Search",
                    """
                    public int search(int[] arr, int target) {
                        int lo = 0, hi = arr.length - 1;
                        while (lo <= hi) {
                            int mid = lo + (hi - lo) / 2;
                            if (arr[mid] == target) return mid;
                            if (arr[mid] < target) lo = mid + 1;
                            else hi = mid - 1;
                        }
                        return -1;
                    }
                    """
            ),
            Passage.of(
                    6,
                    "CODE",
                    "JS Debounce Helper",
                    """
                    function debounce(fn, delay) {
                        let timer = null;
                        return (...args) => {
                            clearTimeout(timer);
                            timer = setTimeout(() => fn(...args), delay);
                        };
                    }
                    """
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
    public Passage findById(int id) {
        return passages.stream()
                .filter(p -> p.id() == id)
                .findFirst()
                .orElse(null);
    }
}