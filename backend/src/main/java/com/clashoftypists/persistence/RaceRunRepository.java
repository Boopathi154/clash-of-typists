package com.clashoftypists.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RaceRunRepository extends JpaRepository<RaceRunEntity, Long> {

    List<RaceRunEntity> findTop10ByOrderByWpmDescFinishTimeMsAsc();

    List<RaceRunEntity> findTop10ByModeIgnoreCaseOrderByWpmDescFinishTimeMsAsc(String mode);

    Optional<RaceRunEntity> findFirstByPassageIdOrderByFinishTimeMsAsc(int passageId);

    List<RaceRunEntity> findTop10ByDisplayNameIgnoreCaseOrderByCreatedAtDesc(String displayName);
}