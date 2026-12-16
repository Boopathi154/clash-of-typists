package com.clashoftypists.persistence;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.GhostRacer;
import com.clashoftypists.engine.racer.GhostStep;
import com.clashoftypists.engine.racer.HumanRacer;
import com.clashoftypists.engine.room.RaceRoom;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;

@Service
public class RacePersistenceService {

    public record LeaderboardEntry(
            Long id,
            String displayName,
            String avatarId,
            int passageId,
            String passageTitle,
            String mode,
            boolean sabotageEnabled,
            int wpm,
            double accuracy,
            long finishTimeMs,
            Instant createdAt
    ) {}

    public record PlayerProfile(
            String displayName,
            int totalRaces,
            int bestWpm,
            int avgWpm,
            double avgAccuracy,
            List<LeaderboardEntry> recentRuns
    ) {}

    private final RaceRunRepository repository;
    private final RedisRaceService redisRaceService;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public RacePersistenceService(RaceRunRepository repository, RedisRaceService redisRaceService) {
        this.repository = repository;
        this.redisRaceService = redisRaceService;
    }

    public void saveSingleHuman(RaceRoom room, HumanRacer human) {
        Passage passage = room.passage();
        if (passage.id() <= 0 || !human.isFinished() || human.finishTimeMs() == null || human.isFlagged()) {
            return;
        }
        if (!human.markPersistedIfFirst()) {
            return;
        }
        try {
            RaceRunEntity entity = new RaceRunEntity();
            entity.setUserId(human.userId());
            entity.setRoomCode(room.roomCode());
            entity.setDisplayName(human.displayName());
            entity.setAvatarId(human.avatarId());
            entity.setPassageId(passage.id());
            entity.setPassageTitle(passage.title());
            entity.setMode(passage.mode());
            entity.setSabotageEnabled(room.sabotageEnabled());
            entity.setWpm(human.currentWpm(human.finishTimeMs()));
            entity.setAccuracy(human.accuracy());
            entity.setFinishTimeMs(human.finishTimeMs());
            entity.setGhostTimelineJson(jsonMapper.writeValueAsString(human.ghostTimeline()));
            entity.setCreatedAt(Instant.now());
            repository.save(entity);

            redisRaceService.recordDailyScore(
                    entity.getDisplayName(),
                    entity.getAvatarId(),
                    entity.getWpm(),
                    entity.getPassageTitle(),
                    entity.getMode()
            );
        } catch (Exception e) {
            System.err.println("Failed to persist run for " + human.displayName() + ": " + e.getMessage());
        }
    }

    public Optional<GhostRacer> loadRecordGhost(Passage passage) {
        if (passage.id() <= 0) {
            return Optional.empty();
        }
        return repository.findFirstByPassageIdOrderByFinishTimeMsAsc(passage.id())
                .flatMap(entity -> toGhostRacer(entity, passage, "ghost_rec_" + entity.getId(), entity.getDisplayName() + " (Record)", "ghost"));
    }

    public Optional<GhostRacer> loadPersonalBestGhost(Passage passage, Long userId, String displayName) {
        if (passage.id() <= 0) {
            return Optional.empty();
        }
        Optional<RaceRunEntity> best = Optional.empty();
        if (userId != null) {
            best = repository.findFirstByPassageIdAndUserIdOrderByFinishTimeMsAsc(passage.id(), userId);
        }
        if (best.isEmpty() && displayName != null && !displayName.isBlank()) {
            best = repository.findFirstByPassageIdAndDisplayNameIgnoreCaseOrderByFinishTimeMsAsc(passage.id(), displayName.trim());
        }
        return best.flatMap(entity -> toGhostRacer(entity, passage, "ghost_pb_" + entity.getId(), entity.getDisplayName() + " (PB)", "ghost_pb"));
    }

    private Optional<GhostRacer> toGhostRacer(
            RaceRunEntity entity,
            Passage passage,
            String ghostId,
            String label,
            String avatarId
    ) {
        try {
            GhostStep[] steps = jsonMapper.readValue(entity.getGhostTimelineJson(), GhostStep[].class);
            return Optional.of(new GhostRacer(
                    ghostId,
                    label,
                    avatarId,
                    Arrays.asList(steps),
                    passage.words(),
                    entity.getWpm(),
                    entity.getAccuracy(),
                    entity.getFinishTimeMs()
            ));
        } catch (Exception e) {
            System.err.println("Failed to deserialize ghost timeline: " + e.getMessage());
            return Optional.empty();
        }
    }

    public List<LeaderboardEntry> getLeaderboard(String mode) {
        List<RaceRunEntity> runs = (mode == null || mode.isBlank() || mode.equalsIgnoreCase("ALL"))
                ? repository.findTop10ByOrderByWpmDescFinishTimeMsAsc()
                : repository.findTop10ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(mode.trim());
        return runs.stream().map(this::toEntry).toList();
    }

    public List<RedisRaceService.DailyLeaderboardEntry> getDailyLeaderboard() {
        List<RedisRaceService.DailyLeaderboardEntry> fromRedis = redisRaceService.getDailyTopWpm(10);
        if (fromRedis != null) {
            return fromRedis;
        }
        Instant startOfDay = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC);
        List<RaceRunEntity> dbRuns = repository.findTop10ByCreatedAtAfterOrderByWpmDescFinishTimeMsAsc(startOfDay);
        LinkedHashMap<String, RedisRaceService.DailyLeaderboardEntry> bestByPlayer = new LinkedHashMap<>();
        for (RaceRunEntity e : dbRuns) {
            bestByPlayer.putIfAbsent(
                    e.getDisplayName().toLowerCase(),
                    new RedisRaceService.DailyLeaderboardEntry(
                            e.getDisplayName(),
                            e.getAvatarId(),
                            e.getWpm(),
                            e.getPassageTitle(),
                            e.getMode(),
                            "DATABASE"
                    )
            );
        }
        return List.copyOf(bestByPlayer.values());
    }

    public PlayerProfile getPlayerProfile(String displayName) {
        List<RaceRunEntity> recent = repository.findTop10ByDisplayNameIgnoreCaseOrderByCreatedAtDesc(displayName);
        if (recent.isEmpty()) {
            return new PlayerProfile(displayName, 0, 0, 0, 0.0, List.of());
        }
        int bestWpm = recent.stream().mapToInt(RaceRunEntity::getWpm).max().orElse(0);
        int avgWpm = (int) Math.round(recent.stream().mapToInt(RaceRunEntity::getWpm).average().orElse(0));
        double avgAcc = Math.round(recent.stream().mapToDouble(RaceRunEntity::getAccuracy).average().orElse(0) * 10.0) / 10.0;
        return new PlayerProfile(
                displayName,
                recent.size(),
                bestWpm,
                avgWpm,
                avgAcc,
                recent.stream().map(this::toEntry).toList()
        );
    }

    private LeaderboardEntry toEntry(RaceRunEntity e) {
        return new LeaderboardEntry(
                e.getId(),
                e.getDisplayName(),
                e.getAvatarId(),
                e.getPassageId(),
                e.getPassageTitle(),
                e.getMode(),
                e.isSabotageEnabled(),
                e.getWpm(),
                e.getAccuracy(),
                e.getFinishTimeMs(),
                e.getCreatedAt()
        );
    }
}
