package com.clashoftypists.ws;

import com.clashoftypists.auth.JwtService;
import com.clashoftypists.engine.passage.Passage;
import com.clashoftypists.engine.racer.BotPersonality;
import com.clashoftypists.engine.racer.GhostRacer;
import com.clashoftypists.engine.racer.HumanRacer;
import com.clashoftypists.engine.room.RaceRoom;
import com.clashoftypists.engine.room.RoomManager;
import com.clashoftypists.persistence.PassageService;
import com.clashoftypists.persistence.RacePersistenceService;
import com.clashoftypists.ws.dto.ClientEvents;
import com.clashoftypists.ws.dto.ServerEvents;
import com.clashoftypists.ws.dto.WsEnvelope;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Optional;
import java.util.UUID;

@Component
public class RaceWebSocketHandler extends TextWebSocketHandler {

    private record ResolvedIdentity(Long userId, String displayName, String avatarId) {}

    private final RoomManager roomManager;
    private final SessionRegistry sessionRegistry;
    private final PassageService passageService;
    private final RacePersistenceService persistenceService;
    private final JwtService jwtService;
    private final JsonMapper jsonMapper = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    public RaceWebSocketHandler(
            RoomManager roomManager,
            SessionRegistry sessionRegistry,
            PassageService passageService,
            RacePersistenceService persistenceService,
            JwtService jwtService
    ) {
        this.roomManager = roomManager;
        this.sessionRegistry = sessionRegistry;
        this.passageService = passageService;
        this.persistenceService = persistenceService;
        this.jwtService = jwtService;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        sessionRegistry.registerSession(session);
        System.out.println("WS Connected: " + session.getId());
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        try {
            JsonNode root = jsonMapper.readTree(message.getPayload());
            JsonNode typeNode = root.get("type");
            if (typeNode == null || !typeNode.isString()) {
                sendError(session, "BAD_REQUEST", "Missing event type");
                return;
            }

            String type = typeNode.asString().trim().toUpperCase();
            JsonNode payloadNode = root.get("payload");

            switch (type) {
                case "CREATE_ROOM" -> handleCreateRoom(session, payloadNode);
                case "JOIN_ROOM" -> handleJoinRoom(session, payloadNode);
                case "QUICK_PLAY" -> handleQuickPlay(session, payloadNode);
                case "RECONNECT_ROOM" -> handleReconnectRoom(session, payloadNode);
                case "ADD_BOT" -> handleAddBot(session, payloadNode);
                case "ADD_GHOST" -> handleAddGhost(session, payloadNode);
                case "CLEAR_DETOUR" -> handleClearDetour(session, payloadNode);
                case "LEAVE_ROOM" -> detachFromPreviousRoom(session.getId());
                case "START_RACE" -> handleStartRace(session);
                case "WORD_CHECKPOINT" -> handleWordCheckpoint(session, payloadNode);
                case "USE_POWERUP" -> handleUsePowerUp(session);
                default -> sendError(session, "UNKNOWN_EVENT", "Unsupported event type: " + type);
            }
        } catch (Exception e) {
            sendError(session, "INVALID_PAYLOAD", "Could not process message: " + e.getMessage());
        }
    }

    private void handleCreateRoom(WebSocketSession session, JsonNode payloadNode) {
        ClientEvents.CreateRoom req = (payloadNode != null && !payloadNode.isNull())
                ? jsonMapper.treeToValue(payloadNode, ClientEvents.CreateRoom.class)
                : new ClientEvents.CreateRoom(null, null, "QUOTES", false, null, false, null, null, null, null);

        Long ghostRunId = (payloadNode != null && payloadNode.hasNonNull("ghostRunId"))
                ? payloadNode.get("ghostRunId").asLong()
                : null;

        Passage overridePassage = null;
        GhostRacer preloadedGhost = null;

        if (ghostRunId != null) {
            Optional<RacePersistenceService.GhostChallengeBundle> bundle =
                    persistenceService.loadGhostChallengeByRunId(ghostRunId);
            if (bundle.isEmpty()) {
                sendError(session, "GHOST_NOT_FOUND", "That ghost replay is no longer available (outside Top 250 or expired).");
                return;
            }
            overridePassage = bundle.get().passage();
            preloadedGhost = bundle.get().ghost();
        } else if (req.customContent() != null && !req.customContent().isBlank()) {
            try {
                overridePassage = passageService.buildCustomPassage(req.mode(), req.customTitle(), req.customContent());
            } catch (IllegalArgumentException ex) {
                sendError(session, "INVALID_CUSTOM_PASSAGE", ex.getMessage());
                return;
            }
        }

        detachFromPreviousRoom(session.getId());

        String playerId = "p_" + UUID.randomUUID().toString().substring(0, 8);
        ResolvedIdentity id = resolveIdentity(req.authToken(), req.displayName(), req.avatarId(), playerId);

        RaceRoom room = roomManager.createRoom(
                req.mode(),
                req.sabotageEnabled(),
                false,
                req.passageId(),
                overridePassage,
                sessionRegistry::broadcastToRoom
        );
        room.addHuman(playerId, id.userId(), id.displayName(), id.avatarId());

        if (preloadedGhost != null) {
            room.addGhost(null, preloadedGhost, false);
        } else if (req.spawnRecordGhost() && overridePassage == null) {
            boolean wantPb = "PB".equalsIgnoreCase(req.ghostType());
            Optional<GhostRacer> maybeGhost = wantPb
                    ? persistenceService.loadPersonalBestGhost(room.passage(), id.userId(), id.displayName())
                    : persistenceService.loadRecordGhost(room.passage());
            maybeGhost.ifPresent(ghost -> room.addGhost(null, ghost, false));
        }

        sessionRegistry.bindToRoom(session.getId(), room.roomCode(), playerId);
        sendRoomJoined(session, room, playerId);
    }

    private void handleJoinRoom(WebSocketSession session, JsonNode payloadNode) {
        if (payloadNode == null || payloadNode.isNull()) {
            sendError(session, "BAD_REQUEST", "Missing payload for JOIN_ROOM");
            return;
        }

        ClientEvents.JoinRoom req = jsonMapper.treeToValue(payloadNode, ClientEvents.JoinRoom.class);
        RaceRoom room = roomManager.getRoom(req.roomCode());
        if (room == null) {
            sendError(session, "ROOM_NOT_FOUND", "No active room found for code: " + req.roomCode());
            return;
        }

        detachFromPreviousRoom(session.getId());

        String playerId = "p_" + UUID.randomUUID().toString().substring(0, 8);
        ResolvedIdentity id = resolveIdentity(req.authToken(), req.displayName(), req.avatarId(), playerId);

        String error = room.addHuman(playerId, id.userId(), id.displayName(), id.avatarId());
        if (error != null) {
            sendError(session, "JOIN_FAILED", error);
            return;
        }

        sessionRegistry.bindToRoom(session.getId(), room.roomCode(), playerId);
        sendRoomJoined(session, room, playerId);

        sessionRegistry.broadcastToRoom(room.roomCode(), new WsEnvelope(
                "ROSTER_UPDATED",
                new ServerEvents.RosterUpdated(room.roomCode(), room.hostId(), room.buildSnapshots(0L))
        ));
    }

    private void handleQuickPlay(WebSocketSession session, JsonNode payloadNode) {
        ClientEvents.QuickPlay req = (payloadNode != null && !payloadNode.isNull())
                ? jsonMapper.treeToValue(payloadNode, ClientEvents.QuickPlay.class)
                : new ClientEvents.QuickPlay(null, null, "ENGLISH", false, null);

        detachFromPreviousRoom(session.getId());

        String playerId = "p_" + UUID.randomUUID().toString().substring(0, 8);
        ResolvedIdentity id = resolveIdentity(req.authToken(), req.displayName(), req.avatarId(), playerId);

        RoomManager.QuickPlayJoin join = roomManager.joinOrCreateQuickPlay(
                req.mode(),
                req.sabotageEnabled(),
                playerId,
                id.userId(),
                id.displayName(),
                id.avatarId(),
                sessionRegistry::broadcastToRoom
        );

        RaceRoom room = join.room();
        sessionRegistry.bindToRoom(session.getId(), room.roomCode(), playerId);
        sendRoomJoined(session, room, playerId);

        if (join.newlyCreated()) {
            room.startMatchmakingScan();
        } else {
            sessionRegistry.broadcastToRoom(room.roomCode(), new WsEnvelope(
                    "ROSTER_UPDATED",
                    new ServerEvents.RosterUpdated(room.roomCode(), room.hostId(), room.buildSnapshots(0L))
            ));
            room.startImmediatelyIfFull();
        }
    }

    private void handleReconnectRoom(WebSocketSession session, JsonNode payloadNode) {
        if (payloadNode == null || payloadNode.isNull()) return;
        ClientEvents.ReconnectRoom req = jsonMapper.treeToValue(payloadNode, ClientEvents.ReconnectRoom.class);
        RaceRoom room = roomManager.getRoom(req.roomCode());
        if (room == null) {
            sendError(session, "RECONNECT_EXPIRED", "Previous race ended or reconnect window expired.");
            return;
        }

        HumanRacer human = room.reconnectHuman(req.reconnectToken());
        if (human == null) {
            sendError(session, "RECONNECT_EXPIRED", "Reconnect token expired.");
            return;
        }

        sessionRegistry.bindToRoom(session.getId(), room.roomCode(), human.id());
        sendRoomJoined(session, room, human.id());
    }

    private void handleAddBot(WebSocketSession session, JsonNode payloadNode) {
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) {
            sendError(session, "NOT_IN_ROOM", "Join or create a room first");
            return;
        }
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) {
            sendError(session, "ROOM_NOT_FOUND", "Room no longer exists");
            return;
        }

        BotPersonality personality = null;
        if (payloadNode != null && !payloadNode.isNull()) {
            ClientEvents.AddBot req = jsonMapper.treeToValue(payloadNode, ClientEvents.AddBot.class);
            personality = BotPersonality.fromStringOrDefault(req.personality(), null);
        }

        String error = room.addBot(binding.playerId(), personality);
        if (error != null) {
            sendError(session, "ADD_BOT_FAILED", error);
        }
    }

    private void handleAddGhost(WebSocketSession session, JsonNode payloadNode) {
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) {
            sendError(session, "NOT_IN_ROOM", "Join or create a room first");
            return;
        }
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) {
            sendError(session, "ROOM_NOT_FOUND", "Room no longer exists");
            return;
        }
        if (room.passage().isCustom() || (room.passage().isGenerated() && !room.passage().isDaily())) {
            sendError(session, "NO_GHOST_CUSTOM", "Lobby ghosts are available on Daily Challenge and curated Code passages. Race Dynamic/Quotes ghosts from the Leaderboard!");
            return;
        }

        String ghostType = "RECORD";
        if (payloadNode != null && !payloadNode.isNull()) {
            ClientEvents.AddGhost req = jsonMapper.treeToValue(payloadNode, ClientEvents.AddGhost.class);
            if (req.ghostType() != null && !req.ghostType().isBlank()) {
                ghostType = req.ghostType().trim().toUpperCase();
            }
        }

        HumanRacer requester = room.getHuman(binding.playerId());
        Optional<GhostRacer> maybeGhost = "PB".equals(ghostType) && requester != null
                ? persistenceService.loadPersonalBestGhost(room.passage(), requester.userId(), requester.displayName())
                : persistenceService.loadRecordGhost(room.passage());

        if (maybeGhost.isEmpty()) {
            String kind = "PB".equals(ghostType) ? "personal best ghost" : "record ghost";
            sendError(session, "NO_GHOST_YET", "No " + kind + " saved for \"" + room.passage().title() + "\" yet — finish one race first!");
            return;
        }

        String error = room.addGhost(binding.playerId(), maybeGhost.get(), true);
        if (error != null) {
            sendError(session, "ADD_GHOST_FAILED", error);
        }
    }

    private void handleClearDetour(WebSocketSession session, JsonNode payloadNode) {
        if (payloadNode == null || payloadNode.isNull()) return;
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) return;
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) return;

        ClientEvents.ClearDetour req = jsonMapper.treeToValue(payloadNode, ClientEvents.ClearDetour.class);
        room.onClearDetour(binding.playerId(), req.word());
    }

    private void handleStartRace(WebSocketSession session) {
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) {
            sendError(session, "NOT_IN_ROOM", "Join or create a room first");
            return;
        }
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) {
            sendError(session, "ROOM_NOT_FOUND", "Room no longer exists");
            return;
        }

        String error = room.startCountdown(binding.playerId());
        if (error != null) {
            sendError(session, "START_FAILED", error);
        }
    }

    private void handleWordCheckpoint(WebSocketSession session, JsonNode payloadNode) {
        if (payloadNode == null || payloadNode.isNull()) return;
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) return;
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) return;

        ClientEvents.WordCheckpoint checkpoint = jsonMapper.treeToValue(payloadNode, ClientEvents.WordCheckpoint.class);
        room.onWordCheckpoint(binding.playerId(), checkpoint.wordIndex(), checkpoint.typos(), checkpoint.secondBuckets());
    }

    private void handleUsePowerUp(WebSocketSession session) {
        SessionRegistry.SessionBinding binding = sessionRegistry.getBinding(session.getId());
        if (binding == null) return;
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room == null) return;

        String error = room.usePowerUp(binding.playerId());
        if (error != null) {
            sendError(session, "POWERUP_FAILED", error);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        SessionRegistry.SessionBinding binding = sessionRegistry.unregisterSession(session.getId());
        cleanupDisconnectedBinding(binding);
        System.out.println("WS Disconnected: " + session.getId());
    }

    private void detachFromPreviousRoom(String sessionId) {
        SessionRegistry.SessionBinding previous = sessionRegistry.unbindFromRoom(sessionId);
        cleanupDisconnectedBinding(previous);
    }

    private void cleanupDisconnectedBinding(SessionRegistry.SessionBinding binding) {
        if (binding == null) return;
        RaceRoom room = roomManager.getRoom(binding.roomCode());
        if (room != null && room.handleDisconnect(binding.playerId())) {
            roomManager.removeRoom(binding.roomCode());
        }
    }

    private ResolvedIdentity resolveIdentity(String authToken, String rawName, String rawAvatar, String playerId) {
        JwtService.JwtPrincipal principal = jwtService.verifyToken(authToken);
        if (principal != null) {
            String avatar = (rawAvatar != null && !rawAvatar.isBlank()) ? rawAvatar.trim() : principal.avatarId();
            return new ResolvedIdentity(principal.userId(), principal.username(), avatar);
        }
        return new ResolvedIdentity(null, sanitizeName(rawName, playerId), sanitizeAvatar(rawAvatar));
    }

    private void sendRoomJoined(WebSocketSession session, RaceRoom room, String playerId) {
        HumanRacer human = room.getHuman(playerId);
        long elapsed = room.currentElapsedMs();
        sessionRegistry.sendToSession(session, new WsEnvelope(
                "ROOM_JOINED",
                new ServerEvents.RoomJoined(
                        room.roomCode(),
                        playerId,
                        room.hostId(),
                        human != null ? human.reconnectToken() : "",
                        room.state().name(),
                        human != null ? human.currentWordIndex() : 0,
                        elapsed,
                        room.trackId(),
                        room.mode(),
                        room.sabotageEnabled(),
                        room.publicRoom(),
                        room.passage(),
                        room.buildSnapshots(elapsed)
                )
        ));
    }

    private void sendError(WebSocketSession session, String code, String message) {
        sessionRegistry.sendToSession(session, new WsEnvelope(
                "ERROR",
                new ServerEvents.ErrorEvent(code, message)
        ));
    }

    private String sanitizeName(String name, String fallbackId) {
        if (name == null || name.isBlank()) {
            return "Guest_" + fallbackId.substring(2, 6);
        }
        String trimmed = name.trim();
        return trimmed.length() > 24 ? trimmed.substring(0, 24) : trimmed;
    }

    private String sanitizeAvatar(String avatarId) {
        return (avatarId == null || avatarId.isBlank()) ? "avatar_01" : avatarId.trim();
    }
}
