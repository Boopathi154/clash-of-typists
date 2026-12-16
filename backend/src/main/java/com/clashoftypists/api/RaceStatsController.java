package com.clashoftypists.api;

import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.persistence.PassageService;
import com.clashoftypists.persistence.RacePersistenceService;
import com.clashoftypists.persistence.RedisRaceService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/stats")
@CrossOrigin(origins = "*")
public class RaceStatsController {

    private final RacePersistenceService persistenceService;
    private final RedisRaceService redisRaceService;
    private final PassageService passageService;
    private final String datasourceUrl;

    public RaceStatsController(
            RacePersistenceService persistenceService,
            RedisRaceService redisRaceService,
            PassageService passageService,
            @Value("${spring.datasource.url}") String datasourceUrl
    ) {
        this.persistenceService = persistenceService;
        this.redisRaceService = redisRaceService;
        this.passageService = passageService;
        this.datasourceUrl = datasourceUrl;
    }

    @GetMapping("/leaderboard")
    public List<RacePersistenceService.LeaderboardEntry> leaderboard(
            @RequestParam(required = false, defaultValue = "ALL") String mode
    ) {
        return persistenceService.getLeaderboard(mode);
    }

    @GetMapping("/leaderboard/daily")
    public List<RedisRaceService.DailyLeaderboardEntry> dailyLeaderboard() {
        return persistenceService.getDailyLeaderboard();
    }

    @GetMapping("/daily-challenge")
    public Map<String, Object> dailyChallengeInfo() {
        Passage daily = passageService.getDailyChallengePassage();
        return Map.of(
                "id", daily.id(),
                "utcDate", LocalDate.now(ZoneOffset.UTC).toString(),
                "title", daily.title(),
                "wordCount", daily.words().size()
        );
    }


    @GetMapping("/player/{displayName}")
    public RacePersistenceService.PlayerProfile playerProfile(@PathVariable String displayName) {
        return persistenceService.getPlayerProfile(displayName);
    }

    @GetMapping("/system")
    public Map<String, Object> systemStatus() {
        String dbEngine = datasourceUrl.startsWith("jdbc:postgresql") ? "PostgreSQL (Neon)" : "H2 (Local)";
        return Map.of(
                "database", dbEngine,
                "redisEnabled", redisRaceService.isEnabled(),
                "redisLiveRooms", redisRaceService.countLiveRooms()
        );
    }
}
