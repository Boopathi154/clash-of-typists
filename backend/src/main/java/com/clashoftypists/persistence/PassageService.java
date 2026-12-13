package com.clashoftypists.persistence;

import com.clashoftypists.engine.passage.Passage;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class PassageService {

    private static final int MIN_CUSTOM_TOKENS = 4;
    private static final int MAX_CUSTOM_CHARS = 1200;

    public record SeedPassage(String mode, String title, String content) {}

    public record PassageSummary(int id, String mode, String title, int tokenCount) {}

    private final PassageRepository repository;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public PassageService(PassageRepository repository) {
        this.repository = repository;
    }

    @PostConstruct
    public void seedPassagesIfMissing() {
        try {
            ClassPathResource resource = new ClassPathResource("passages.json");
            SeedPassage[] seeds = jsonMapper.readValue(resource.getInputStream(), SeedPassage[].class);
            int inserted = 0;
            for (SeedPassage seed : seeds) {
                if (seed.title() == null || seed.content() == null) {
                    continue;
                }
                if (!repository.existsByTitleIgnoreCase(seed.title().trim())) {
                    String mode = (seed.mode() == null || seed.mode().isBlank())
                            ? "ENGLISH"
                            : seed.mode().trim().toUpperCase();
                    repository.save(new PassageEntity(mode, seed.title().trim(), seed.content()));
                    inserted++;
                }
            }
            if (inserted > 0) {
                System.out.println("Seeded " + inserted + " passages into H2 database.");
            }
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load passages.json", e);
        }
    }

    public Passage randomForMode(String mode) {
        String targetMode = (mode == null || mode.isBlank()) ? "ENGLISH" : mode.trim().toUpperCase();
        List<PassageEntity> pool = repository.findByModeIgnoreCaseOrderByIdAsc(targetMode);
        if (pool.isEmpty()) {
            pool = repository.findAllByOrderByIdAsc();
        }
        PassageEntity chosen = pool.get(ThreadLocalRandom.current().nextInt(pool.size()));
        return toPassage(chosen);
    }

    public Passage findById(int id) {
        return repository.findById(id).map(this::toPassage).orElse(null);
    }

    public List<PassageSummary> listSummaries(String mode) {
        List<PassageEntity> entities = (mode == null || mode.isBlank() || mode.equalsIgnoreCase("ALL"))
                ? repository.findAllByOrderByIdAsc()
                : repository.findByModeIgnoreCaseOrderByIdAsc(mode.trim());

        return entities.stream()
                .map(e -> {
                    Passage p = toPassage(e);
                    return new PassageSummary(p.id(), p.mode(), p.title(), p.words().size());
                })
                .toList();
    }

    public Passage buildCustomPassage(String mode, String rawTitle, String rawContent) {
        if (rawContent == null || rawContent.isBlank()) {
            throw new IllegalArgumentException("Custom passage content cannot be empty.");
        }
        String normalized = rawContent.replace("\r\n", "\n").stripTrailing();
        if (normalized.length() > MAX_CUSTOM_CHARS) {
            throw new IllegalArgumentException("Custom passage must be under " + MAX_CUSTOM_CHARS + " characters.");
        }

        String safeMode = (mode == null || mode.isBlank()) ? "ENGLISH" : mode.trim().toUpperCase();
        String safeTitle = (rawTitle == null || rawTitle.isBlank())
                ? "Custom " + (safeMode.equals("CODE") ? "Code" : "Passage")
                : rawTitle.trim();
        if (safeTitle.length() > 48) {
            safeTitle = safeTitle.substring(0, 48);
        }

        Passage custom = Passage.of(0, safeMode, safeTitle, normalized);
        if (custom.words().size() < MIN_CUSTOM_TOKENS) {
            throw new IllegalArgumentException("Custom passage needs at least " + MIN_CUSTOM_TOKENS + " words/tokens.");
        }
        return custom;
    }

    private Passage toPassage(PassageEntity entity) {
        return Passage.of(entity.getId(), entity.getMode(), entity.getTitle(), entity.getContent());
    }
}