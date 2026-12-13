package com.clashoftypists.config;

import com.clashoftypists.ws.RaceWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final RaceWebSocketHandler raceWebSocketHandler;

    public WebSocketConfig(RaceWebSocketHandler raceWebSocketHandler) {
        this.raceWebSocketHandler = raceWebSocketHandler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(raceWebSocketHandler, "/ws/race")
                .setAllowedOriginPatterns("*");
    }
}