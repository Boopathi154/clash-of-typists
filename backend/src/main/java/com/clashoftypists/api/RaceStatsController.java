package com.clashoftypists.api;

import com.clashoftypists.persistence.RacePersistenceService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/stats")
@CrossOrigin(origins = "*")
public class RaceStatsController {

    private final RacePersistenceService persistenceService;

    public RaceStatsController(RacePersistenceService persistenceService) {
        this.persistenceService = persistenceService;
    }

    @GetMapping("/leaderboard")
    public List<RacePersistenceService.LeaderboardEntry> leaderboard(
            @RequestParam(required = false, defaultValue = "ALL") String mode
    ) {
        return persistenceService.getLeaderboard(mode);
    }

    @GetMapping("/player/{displayName}")
    public RacePersistenceService.PlayerProfile playerProfile(@PathVariable String displayName) {
        return persistenceService.getPlayerProfile(displayName);
    }
}