package com.clashoftypists.persistence;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface RaceRunRepository extends JpaRepository<RaceRunEntity, Long> {

    List<RaceRunEntity> findTop10ByOrderByWpmDescFinishTimeMsAsc();

    List<RaceRunEntity> findTop10ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(String mode);

    List<RaceRunEntity> findTop10ByPassageIdOrderByWpmDescFinishTimeMsAsc(int passageId);

    Optional<RaceRunEntity> findFirstByPassageIdAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(int passageId);

    Optional<RaceRunEntity> findFirstByPassageIdAndUserIdAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(
            int passageId,
            Long userId
    );

    Optional<RaceRunEntity> findFirstByPassageIdAndDisplayNameIgnoreCaseAndGhostTimelineJsonIsNotNullOrderByFinishTimeMsAsc(
            int passageId,
            String displayName
    );

    List<RaceRunEntity> findTop10ByDisplayNameIgnoreCaseOrderByCreatedAtDesc(String displayName);

    List<RaceRunEntity> findTop10ByCreatedAtAfterOrderByWpmDescFinishTimeMsAsc(Instant since);
    List<RaceRunEntity> findTop100ByOrderByWpmDescFinishTimeMsAsc();

    List<RaceRunEntity> findTop100ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(String mode);

    long countByModeIgnoreCaseAndGhostTimelineJsonIsNotNull(String mode);

    @Query("SELECT r.id FROM RaceRunEntity r WHERE UPPER(r.mode) = UPPER(:mode) AND r.ghostTimelineJson IS NOT NULL ORDER BY r.wpm DESC, r.finishTimeMs ASC")
    List<Long> findTopGhostIdsByMode(@Param("mode") String mode, Pageable pageable);

    @Modifying
    @Transactional
    @Query("UPDATE RaceRunEntity r SET r.ghostTimelineJson = null, r.snapshotText = null WHERE UPPER(r.mode) = UPPER(:mode) AND r.ghostTimelineJson IS NOT NULL AND r.id NOT IN :keepIds")
    int pruneGhostsOutsideTop(@Param("mode") String mode, @Param("keepIds") List<Long> keepIds);
}
