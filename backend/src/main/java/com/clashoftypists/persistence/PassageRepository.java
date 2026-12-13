package com.clashoftypists.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PassageRepository extends JpaRepository<PassageEntity, Integer> {

    List<PassageEntity> findAllByOrderByIdAsc();

    List<PassageEntity> findByModeIgnoreCaseOrderByIdAsc(String mode);

    boolean existsByTitleIgnoreCase(String title);
}