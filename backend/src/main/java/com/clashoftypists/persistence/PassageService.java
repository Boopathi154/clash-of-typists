package com.clashoftypists.persistence;

import com.clashoftypists.engine.passage.Passage;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class PassageService {

    private static final int MIN_CUSTOM_TOKENS = 4;
    private static final int MAX_CUSTOM_CHARS = 1200;
    private static final int DYNAMIC_WORD_COUNT = 50;
    private static final int STANDALONE_QUOTE_MIN_WORDS = 45;
    private static final int STITCH_TARGET_MIN_WORDS = 52;
    private static final int STITCH_MAX_WORDS = 82;
    private static final int STITCH_MAX_QUOTES = 3;
    private static final DateTimeFormatter DAILY_ID_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");

    public record SeedPassage(String mode, String title, String content) {}

    public record PassageSummary(int id, String mode, String title, int tokenCount) {}

    public record WordBankFile(List<String> words) {}

    public record QuoteEntry(int id, String text, String source, int length) {}

    public record DailyPassageCache(String utcDate, int id, String title, String content) {}

    private final PassageRepository repository;
    private final RedisRaceService redisRaceService;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private List<String> wordPool = List.of();
    private List<QuoteEntry> quotePool = List.of();

    public PassageService(PassageRepository repository, RedisRaceService redisRaceService) {
        this.repository = repository;
        this.redisRaceService = redisRaceService;
    }

    @PostConstruct
    public void initializeDatasets() {
        seedPassagesIfMissing();
        loadWordPool();
        loadQuotePool();
    }

    private void seedPassagesIfMissing() {
        try {
            String raw = readClasspathUtf8("passages.json");
            SeedPassage[] seeds = jsonMapper.readValue(raw, SeedPassage[].class);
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
                System.out.println("Seeded " + inserted + " curated passages into database.");
            }
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load passages.json", e);
        }
    }

    private void loadWordPool() {
        try {
            ClassPathResource resource = new ClassPathResource("data/words.json");
            if (!resource.exists()) {
                System.err.println("Warning: data/words.json not found; Dynamic mode will use fallback words.");
                this.wordPool = List.of(
                        "speed", "focus", "rhythm", "sprint", "keyboard", "typing", "engine",
                        "server", "socket", "stream", "memory", "window", "signal", "planet",
                        "bridge", "future", "craft", "logic", "motion", "spark"
                );
                return;
            }
            String raw = readClasspathUtf8("data/words.json");
            WordBankFile file = jsonMapper.readValue(raw, WordBankFile.class);
            List<String> cleaned = file.words() == null
                    ? List.of()
                    : file.words().stream()
                    .filter(w -> w != null && !w.isBlank())
                    .map(String::trim)
                    .toList();
            this.wordPool = List.copyOf(cleaned);
            System.out.println("Loaded " + wordPool.size() + " words into in-memory Dynamic word pool.");
        } catch (Exception e) {
            throw new IllegalStateException("Failed to load data/words.json", e);
        }
    }

    private void loadQuotePool() {
        try {
            ClassPathResource resource = new ClassPathResource("data/quotes.json");
            if (!resource.exists()) {
                System.err.println("Warning: data/quotes.json not found; Quotes mode will fall back to DB passages.");
                this.quotePool = List.of();
                return;
            }
            String raw = readClasspathUtf8("data/quotes.json");
            QuoteEntry[] loaded = jsonMapper.readValue(raw, QuoteEntry[].class);
            List<QuoteEntry> cleaned = new ArrayList<>();
            for (QuoteEntry q : loaded) {
                if (q != null && q.text() != null && !q.text().isBlank()) {
                    cleaned.add(q);
                }
            }
            this.quotePool = List.copyOf(cleaned);
            System.out.println("Loaded " + quotePool.size() + " quotes into in-memory Quote bank.");
        } catch (Exception e) {
            throw new IllegalStateException("Failed to load data/quotes.json", e);
        }
    }

    private String readClasspathUtf8(String path) throws IOException {
        ClassPathResource resource = new ClassPathResource(path);
        String raw = new String(resource.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        return raw.startsWith("\uFEFF") ? raw.substring(1) : raw;
    }

    public Passage randomForMode(String mode) {
        String targetMode = normalizeMode(mode);
        return switch (targetMode) {
            case "DYNAMIC" -> generateDynamicPassage(ThreadLocalRandom.current());
            case "QUOTES" -> generateQuotePassage(ThreadLocalRandom.current());
            case "DAILY" -> getDailyChallengePassage();
            default -> randomFromDatabase(targetMode);
        };
    }

    public Passage generateDynamicPassage(Random rng) {
        if (wordPool.isEmpty()) {
            return randomFromDatabase("ENGLISH");
        }
        List<String> picked = new ArrayList<>(DYNAMIC_WORD_COUNT);
        String prev = "";
        for (int i = 0; i < DYNAMIC_WORD_COUNT; i++) {
            String candidate = wordPool.get(rng.nextInt(wordPool.size()));
            if (wordPool.size() > 1 && candidate.equals(prev)) {
                candidate = wordPool.get((rng.nextInt(wordPool.size() - 1) + 1 + wordPool.indexOf(prev)) % wordPool.size());
            }
            picked.add(candidate);
            prev = candidate;
        }
        return Passage.of(
                Passage.DYNAMIC_ID,
                "DYNAMIC",
                "Dynamic Sprint (" + DYNAMIC_WORD_COUNT + " words)",
                String.join(" ", picked)
        );
    }

    public Passage generateQuotePassage(Random rng) {
        if (quotePool.isEmpty()) {
            return randomFromDatabase("ENGLISH");
        }
        return buildQuotePassage(Passage.QUOTES_ID, "QUOTES", null, rng);
    }

    public Passage getDailyChallengePassage() {
        LocalDate todayUtc = LocalDate.now(ZoneOffset.UTC);
        String utcDate = todayUtc.toString();
        int dailyId = -Integer.parseInt(todayUtc.format(DAILY_ID_FMT));

        String cachedJson = redisRaceService.getDailyPassageJson(utcDate);
        if (cachedJson != null && !cachedJson.isBlank()) {
            try {
                DailyPassageCache cached = jsonMapper.readValue(cachedJson, DailyPassageCache.class);
                if (cached != null && cached.content() != null && !cached.content().isBlank()) {
                    return Passage.of(cached.id(), "DAILY", cached.title(), cached.content());
                }
            } catch (Exception e) {
                System.err.println("Invalid cached daily passage JSON, regenerating: " + e.getMessage());
            }
        }

        // Deterministic seed per UTC day so restarts or Redis misses produce the exact same challenge
        Random seededRng = new Random(todayUtc.toEpochDay() * 31_337L + 7_919L);
        Passage daily;
        if (!quotePool.isEmpty()) {
            daily = buildQuotePassage(dailyId, "DAILY", "Daily Challenge (" + utcDate + ") · ", seededRng);
        } else {
            Passage fallback = randomFromDatabase("ENGLISH");
            daily = Passage.of(dailyId, "DAILY", "Daily Challenge (" + utcDate + ") · " + fallback.title(), fallback.content());
        }

        try {
            DailyPassageCache payload = new DailyPassageCache(utcDate, daily.id(), daily.title(), daily.content());
            redisRaceService.cacheDailyPassageJson(utcDate, jsonMapper.writeValueAsString(payload));
        } catch (Exception e) {
            System.err.println("Could not serialize daily passage for Redis cache: " + e.getMessage());
        }

        return daily;
    }

    private Passage buildQuotePassage(int id, String mode, String titlePrefix, Random rng) {
        QuoteEntry first = quotePool.get(rng.nextInt(quotePool.size()));
        int totalWords = countWords(first.text());

        List<QuoteEntry> chosen = new ArrayList<>();
        Set<Integer> usedIds = new HashSet<>();
        chosen.add(first);
        usedIds.add(first.id());

        // If the first quote is already long (45+ words), keep it standalone; otherwise stitch 2-3 quotes
        if (totalWords < STANDALONE_QUOTE_MIN_WORDS) {
            int attempts = 0;
            while (chosen.size() < STITCH_MAX_QUOTES && totalWords < STITCH_TARGET_MIN_WORDS && attempts < 20) {
                attempts++;
                QuoteEntry next = quotePool.get(rng.nextInt(quotePool.size()));
                if (usedIds.contains(next.id())) continue;

                int nextWords = countWords(next.text());
                if (totalWords + nextWords > STITCH_MAX_WORDS && attempts < 14) {
                    continue;
                }
                chosen.add(next);
                usedIds.add(next.id());
                totalWords += nextWords;
            }
        }

        StringBuilder content = new StringBuilder();
        Set<String> shortSources = new LinkedHashSet<>();
        for (int i = 0; i < chosen.size(); i++) {
            QuoteEntry q = chosen.get(i);
            if (i > 0) content.append(' ');
            content.append(q.text().trim());
            shortSources.add(shortenSource(q.source()));
        }

        String sourceLabel = String.join(" · ", shortSources);
        String fullTitle = (titlePrefix != null ? titlePrefix : "") + sourceLabel;
        if (fullTitle.length() > 72) {
            fullTitle = fullTitle.substring(0, 69) + "...";
        }

        return Passage.of(id, mode, fullTitle, content.toString());
    }

    private String shortenSource(String rawSource) {
        if (rawSource == null || rawSource.isBlank()) return "Classic Quote";
        int dashIdx = rawSource.indexOf(" — ");
        return dashIdx > 0 ? rawSource.substring(0, dashIdx).trim() : rawSource.trim();
    }

    private int countWords(String text) {
        if (text == null || text.isBlank()) return 0;
        return text.trim().split("\\s+").length;
    }

    private Passage randomFromDatabase(String targetMode) {
        List<PassageEntity> pool = repository.findByModeIgnoreCaseOrderByIdAsc(targetMode);
        if (pool.isEmpty()) {
            pool = repository.findAllByOrderByIdAsc();
        }
        PassageEntity chosen = pool.get(ThreadLocalRandom.current().nextInt(pool.size()));
        return toPassage(chosen);
    }

    private String normalizeMode(String mode) {
        if (mode == null || mode.isBlank()) return "QUOTES";
        return mode.trim().toUpperCase();
    }

    public Passage findById(int id) {
        if (id <= -20000000) {
            Passage daily = getDailyChallengePassage();
            if (daily.id() == id) return daily;
        }
        if (id <= 0) return null;
        return repository.findById(id).map(this::toPassage).orElse(null);
    }

    public List<PassageSummary> listSummaries(String mode) {
        String target = (mode == null || mode.isBlank()) ? "ALL" : mode.trim().toUpperCase();
        if (target.equals("DYNAMIC") || target.equals("QUOTES") || target.equals("DAILY")) {
            return List.of();
        }
        List<PassageEntity> entities = target.equals("ALL")
                ? repository.findAllByOrderByIdAsc()
                : repository.findByModeIgnoreCaseOrderByIdAsc(target);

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

        String safeMode = normalizeMode(mode);
        if (!safeMode.equals("CODE")) {
            safeMode = "ENGLISH";
        }
        String safeTitle = (rawTitle == null || rawTitle.isBlank())
                ? "Custom " + (safeMode.equals("CODE") ? "Code" : "Passage")
                : rawTitle.trim();
        if (safeTitle.length() > 48) {
            safeTitle = safeTitle.substring(0, 48);
        }

        Passage custom = Passage.of(Passage.CUSTOM_ID, safeMode, safeTitle, normalized);
        if (custom.words().size() < MIN_CUSTOM_TOKENS) {
            throw new IllegalArgumentException("Custom passage needs at least " + MIN_CUSTOM_TOKENS + " words/tokens.");
        }
        return custom;
    }

    private Passage toPassage(PassageEntity entity) {
        return Passage.of(entity.getId(), entity.getMode(), entity.getTitle(), entity.getContent());
    }
}
