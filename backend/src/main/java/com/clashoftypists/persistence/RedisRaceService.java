package com.clashoftypists.persistence;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ZSetOperations;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@Service
public class RedisRaceService {

    public record DailyLeaderboardEntry(
            String displayName,
            String avatarId,
            int wpm,
            String passageTitle,
            String mode,
            String source
    ) {}

    private static final Duration ROOM_TTL = Duration.ofMinutes(30);
    private static final Duration DAILY_TTL = Duration.ofHours(48);

    private final StringRedisTemplate redisTemplate;
    private final boolean enabled;

    public RedisRaceService(
            StringRedisTemplate redisTemplate,
            @Value("${app.redis.enabled:false}") boolean enabled
    ) {
        this.redisTemplate = redisTemplate;
        this.enabled = enabled;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void upsertRoomTtl(String roomCode, String mode, String state, boolean publicRoom, int racerCount) {
        if (!enabled || roomCode == null) return;
        try {
            String key = "room:" + roomCode.toUpperCase();
            String value = mode + "|" + state + "|" + (publicRoom ? "PUBLIC" : "PRIVATE") + "|" + racerCount;
            redisTemplate.opsForValue().set(key, value, ROOM_TTL);
        } catch (Exception e) {
            System.err.println("Redis upsertRoomTtl skipped: " + e.getMessage());
        }
    }

    public void deleteRoomKey(String roomCode) {
        if (!enabled || roomCode == null) return;
        try {
            redisTemplate.delete("room:" + roomCode.toUpperCase());
        } catch (Exception e) {
            System.err.println("Redis deleteRoomKey skipped: " + e.getMessage());
        }
    }

    public int countLiveRooms() {
        if (!enabled) return 0;
        try {
            Set<String> keys = redisTemplate.keys("room:*");
            return keys != null ? keys.size() : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    public void recordDailyScore(String displayName, String avatarId, int wpm, String passageTitle, String mode) {
        if (!enabled || displayName == null || displayName.isBlank() || wpm <= 0) return;
        try {
            String today = LocalDate.now(ZoneOffset.UTC).toString();
            String zsetKey = "leaderboard:daily:" + today;
            String metaKey = "leaderboard:daily:meta:" + today;
            String member = displayName.trim();

            Double existing = redisTemplate.opsForZSet().score(zsetKey, member);
            if (existing == null || wpm > existing) {
                redisTemplate.opsForZSet().add(zsetKey, member, wpm);
                redisTemplate.opsForHash().put(metaKey, member, avatarId + "|" + passageTitle + "|" + mode);
                redisTemplate.expire(zsetKey, DAILY_TTL);
                redisTemplate.expire(metaKey, DAILY_TTL);
            }
        } catch (Exception e) {
            System.err.println("Redis recordDailyScore skipped: " + e.getMessage());
        }
    }

    public List<DailyLeaderboardEntry> getDailyTopWpm(int limit) {
        if (!enabled) return null;
        try {
            String today = LocalDate.now(ZoneOffset.UTC).toString();
            String zsetKey = "leaderboard:daily:" + today;
            String metaKey = "leaderboard:daily:meta:" + today;

            Set<ZSetOperations.TypedTuple<String>> tuples =
                    redisTemplate.opsForZSet().reverseRangeWithScores(zsetKey, 0, Math.max(0, limit - 1));
            if (tuples == null) {
                return List.of();
            }

            List<DailyLeaderboardEntry> entries = new ArrayList<>();
            for (ZSetOperations.TypedTuple<String> tuple : tuples) {
                String name = tuple.getValue();
                Double score = tuple.getScore();
                if (name == null || score == null) continue;

                Object rawMeta = redisTemplate.opsForHash().get(metaKey, name);
                String avatarId = "avatar_01";
                String passageTitle = "Daily Best";
                String mode = "ENGLISH";

                if (rawMeta instanceof String metaStr) {
                    String[] parts = metaStr.split("\\|", 3);
                    if (parts.length >= 1 && !parts[0].isBlank()) avatarId = parts[0];
                    if (parts.length >= 2 && !parts[1].isBlank()) passageTitle = parts[1];
                    if (parts.length >= 3 && !parts[2].isBlank()) mode = parts[2];
                }

                entries.add(new DailyLeaderboardEntry(
                        name,
                        avatarId,
                        (int) Math.round(score),
                        passageTitle,
                        mode,
                        "REDIS_ZSET"
                ));
            }
            return entries;
        } catch (Exception e) {
            System.err.println("Redis getDailyTopWpm fallback to DB: " + e.getMessage());
            return null;
        }
    }
}
