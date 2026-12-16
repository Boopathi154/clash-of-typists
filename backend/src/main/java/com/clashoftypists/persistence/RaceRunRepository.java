package com.clashoftypists.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.time.Instant;

public interface RaceRunRepository extends JpaRepository<RaceRunEntity, Long> {

    List<RaceRunEntity> findTop10ByOrderByWpmDescFinishTimeMsAsc();

    List<RaceRunEntity> findTop10ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(String mode);

    Optional<RaceRunEntity> findFirstByPassageIdOrderByFinishTimeMsAsc(int passageId);

    Optional<RaceRunEntity> findFirstByPassageIdAndUserIdOrderByFinishTimeMsAsc(int passageId, Long userId);

    Optional<RaceRunEntity> findFirstByPassageIdAndDisplayNameIgnoreCaseOrderByFinishTimeMsAsc(int passageId, String displayName);

    List<RaceRunEntity> findTop10ByDisplayNameIgnoreCaseOrderByCreatedAtDesc(String displayName);

    List<RaceRunEntity> findTop10ByCreatedAtAfterOrderByWpmDescFinishTimeMsAsc(Instant since);

}