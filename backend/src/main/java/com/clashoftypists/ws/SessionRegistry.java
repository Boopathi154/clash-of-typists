package com.clashoftypists.ws;

import com.clashoftypists.ws.dto.WsEnvelope;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class SessionRegistry {

    public record SessionBinding(String roomCode, String playerId) {}

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private final Map<String, WebSocketSession> sessionsById = new ConcurrentHashMap<>();
    private final Map<String, SessionBinding> bindingsBySessionId = new ConcurrentHashMap<>();
    private final Map<String, Set<String>> sessionIdsByRoom = new ConcurrentHashMap<>();

    public void registerSession(WebSocketSession session) {
        sessionsById.put(session.getId(), session);
    }

    public void bindToRoom(String sessionId, String roomCode, String playerId) {
        unbindFromRoom(sessionId);
        bindingsBySessionId.put(sessionId, new SessionBinding(roomCode, playerId));
        sessionIdsByRoom.computeIfAbsent(roomCode, k -> ConcurrentHashMap.newKeySet()).add(sessionId);
    }

    public SessionBinding unbindFromRoom(String sessionId) {
        SessionBinding previous = bindingsBySessionId.remove(sessionId);
        if (previous != null) {
            Set<String> roomSessions = sessionIdsByRoom.get(previous.roomCode());
            if (roomSessions != null) {
                roomSessions.remove(sessionId);
                if (roomSessions.isEmpty()) {
                    sessionIdsByRoom.remove(previous.roomCode(), roomSessions);
                }
            }
        }
        return previous;
    }

    public SessionBinding getBinding(String sessionId) {
        return bindingsBySessionId.get(sessionId);
    }

    public SessionBinding unregisterSession(String sessionId) {
        sessionsById.remove(sessionId);
        return unbindFromRoom(sessionId);
    }

    public void sendToSession(WebSocketSession session, WsEnvelope envelope) {
        if (session == null || !session.isOpen()) {
            return;
        }
        String json = jsonMapper.writeValueAsString(envelope);
        sendRaw(session, new TextMessage(json));
    }

    public void broadcastToRoom(String roomCode, WsEnvelope envelope) {
        Set<String> sessionIds = sessionIdsByRoom.get(roomCode);
        if (sessionIds == null || sessionIds.isEmpty()) {
            return;
        }

        // Serialize once per tick instead of once per connected racer
        TextMessage message = new TextMessage(jsonMapper.writeValueAsString(envelope));
        for (String sessionId : sessionIds) {
            WebSocketSession session = sessionsById.get(sessionId);
            if (session != null && session.isOpen()) {
                sendRaw(session, message);
            }
        }
    }

    private void sendRaw(WebSocketSession session, TextMessage message) {
        synchronized (session) {
            if (!session.isOpen()) {
                return;
            }
            try {
                session.sendMessage(message);
            } catch (IOException e) {
                System.err.println("Failed to send WS message to session " + session.getId() + ": " + e.getMessage());
            }
        }
    }
}