package com.clashoftypists.persistence;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.GhostRacer;
import com.clashoftypists.engine.racer.GhostStep;
import com.clashoftypists.engine.racer.HumanRacer;
import com.clashoftypists.engine.room.RaceRoom;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;


@Service
public class RacePersistenceService {

    private static final int MAX_GHOSTS_PER_MODE = 250;
    private static final DateTimeFormatter DAILY_ID_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");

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
            Instant createdAt,
            boolean hasGhost
    ) {}

    public record PlayerProfile(
            String displayName,
            int totalRaces,
            int bestWpm,
            int avgWpm,
            double avgAccuracy,
            List<LeaderboardEntry> recentRuns
    ) {}

    public record GhostChallengeBundle(Passage passage, GhostRacer ghost) {}

    private final RaceRunRepository repository;
    private final RedisRaceService redisRaceService;
    private final PassageService passageService;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public RacePersistenceService(
            RaceRunRepository repository,
            RedisRaceService redisRaceService,
            PassageService passageService
    ) {
        this.repository = repository;
        this.redisRaceService = redisRaceService;
        this.passageService = passageService;
    }

    public void saveSingleHuman(RaceRoom room, HumanRacer human) {
        Passage passage = room.passage();
        if (passage.isCustom() || passage.isPracticeGhost() || !human.isFinished() || human.finishTimeMs() == null || human.isFlagged()) {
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
            if (passage.isGenerated()) {
                entity.setSnapshotText(passage.content());
            }
            entity.setCreatedAt(Instant.now());
            RaceRunEntity saved = repository.save(entity);

            if (passage.isDaily() && passage.id() == todayDailyPassageId()) {
                redisRaceService.recordDailyScore(
                        saved.getId(),
                        saved.getDisplayName(),
                        saved.getAvatarId(),
                        saved.getWpm(),
                        saved.getPassageTitle(),
                        saved.getMode()
                );
            }

            pruneModeGhostsIfNeeded(saved.getMode());
        } catch (Exception e) {
            System.err.println("Failed to persist run for " + human.displayName() + ": " + e.getMessage());
        }
    }

    private void pruneModeGhostsIfNeeded(String mode) {
        if (mode == null || mode.isBlank()) return;
        try {
            long ghostCount = repository.countByModeIgnoreCaseAndGhostTimelineJsonIsNotNull(mode);
            if (ghostCount <= MAX_GHOSTS_PER_MODE) {
                return;
            }
            List<Long> keepIds = repository.findTopGhostIdsByMode(mode, PageRequest.of(0, MAX_GHOSTS_PER_MODE));
            if (!keepIds.isEmpty()) {
                int pruned = repository.pruneGhostsOutsideTop(mode, keepIds);
                if (pruned > 0) {
                    System.out.println("Pruned " + pruned + " ghost payloads outside Top " + MAX_GHOSTS_PER_MODE + " for mode " + mode);
                }
            }
        } catch (Exception e) {
            System.err.println("Ghost pruning skipped for mode " + mode + ": " + e.getMessage());
        }
    }

    public Optional<GhostChallengeBundle> loadGhostChallengeByRunId(Long runId) {
        if (runId == null) return Optional.empty();
        return repository.findById(runId).flatMap(entity -> {
            if (entity.getGhostTimelineJson() == null || entity.getGhostTimelineJson().isBlank()) {
                return Optional.empty();
            }

            Passage passage;
            if (entity.getSnapshotText() != null && !entity.getSnapshotText().isBlank()) {
                boolean unrankedMode = "DYNAMIC".equalsIgnoreCase(entity.getMode())
                        || "QUOTES".equalsIgnoreCase(entity.getMode());
                int effectiveId = unrankedMode ? Passage.GHOST_PRACTICE_ID : entity.getPassageId();
                passage = Passage.of(
                        effectiveId,
                        entity.getMode(),
                        entity.getPassageTitle(),
                        entity.getSnapshotText()
                );
            } else {
                passage = passageService.findById(entity.getPassageId());
            }

            if (passage == null) {
                return Optional.empty();
            }

            return toGhostRacer(
                    entity,
                    passage,
                    "ghost_rec_" + entity.getId(),
                    entity.getDisplayName() + " (" + entity.getWpm() + " WPM)",
                    "ghost"
            ).map(ghost -> new GhostChallengeBundle(passage, ghost));
        });
    }

    public Optional<GhostRacer> loadRecordGhost(Passage passage) {
        if (!supportsPassageIdGhost(passage)) {
            return Optional.empty();
        }
        return repository.findFirstByPassageIdAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(passage.id())
                .flatMap(entity -> toGhostRacer(entity, passage, "ghost_rec_" + entity.getId(), entity.getDisplayName() + " (Record)", "ghost"));
    }

    public Optional<GhostRacer> loadPersonalBestGhost(Passage passage, Long userId, String displayName) {
        if (!supportsPassageIdGhost(passage)) {
            return Optional.empty();
        }
        Optional<RaceRunEntity> best = Optional.empty();
        if (userId != null) {
            best = repository.findFirstByPassageIdAndUserIdAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(passage.id(), userId);
        }
        if (best.isEmpty() && displayName != null && !displayName.isBlank()) {
            best = repository.findFirstByPassageIdAndDisplayNameIgnoreCaseAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(passage.id(), displayName.trim());
        }
        return best.flatMap(entity -> toGhostRacer(entity, passage, "ghost_pb_" + entity.getId(), entity.getDisplayName() + " (PB)", "ghost_pb"));
    }

    private boolean supportsPassageIdGhost(Passage passage) {
        return passage != null && (passage.id() > 0 || passage.isDaily());
    }

    private Optional<GhostRacer> toGhostRacer(
            RaceRunEntity entity,
            Passage passage,
            String ghostId,
            String label,
            String avatarId
    ) {
        if (entity.getGhostTimelineJson() == null || entity.getGhostTimelineJson().isBlank()) {
            return Optional.empty();
        }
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
                ? repository.findTop100ByOrderByWpmDescFinishTimeMsAsc()
                : repository.findTop100ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(mode.trim());

        LinkedHashMap<String, LeaderboardEntry> bestByPlayer = new LinkedHashMap<>();
        for (RaceRunEntity run : runs) {
            if (run.getDisplayName() == null) continue;
            String key = run.getDisplayName().trim().toLowerCase();
            bestByPlayer.putIfAbsent(key, toEntry(run));
            if (bestByPlayer.size() >= 10) break;
        }
        return List.copyOf(bestByPlayer.values());
    }


    public List<RedisRaceService.DailyLeaderboardEntry> getDailyLeaderboard() {
        List<RedisRaceService.DailyLeaderboardEntry> fromRedis = redisRaceService.getDailyTopWpm(10);
        if (fromRedis != null) {
            return fromRedis;
        }
        int todayId = todayDailyPassageId();
        List<RaceRunEntity> dbRuns = repository.findTop10ByPassageIdOrderByWpmDescFinishTimeMsAsc(todayId);
        LinkedHashMap<String, RedisRaceService.DailyLeaderboardEntry> bestByPlayer = new LinkedHashMap<>();
        for (RaceRunEntity e : dbRuns) {
            boolean hasGhost = e.getGhostTimelineJson() != null && !e.getGhostTimelineJson().isBlank();
            bestByPlayer.putIfAbsent(
                    e.getDisplayName().toLowerCase(),
                    new RedisRaceService.DailyLeaderboardEntry(
                            e.getId(),
                            e.getDisplayName(),
                            e.getAvatarId(),
                            e.getWpm(),
                            e.getPassageTitle(),
                            e.getMode(),
                            "DATABASE",
                            hasGhost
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

    private int todayDailyPassageId() {
        return -Integer.parseInt(LocalDate.now(ZoneOffset.UTC).format(DAILY_ID_FMT));
    }

    private LeaderboardEntry toEntry(RaceRunEntity e) {
        boolean hasGhost = e.getGhostTimelineJson() != null && !e.getGhostTimelineJson().isBlank();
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
                e.getCreatedAt(),
                hasGhost
        );
    }
}
