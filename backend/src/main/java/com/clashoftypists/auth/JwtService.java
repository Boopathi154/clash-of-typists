package com.clashoftypists.auth;

import com.clashoftypists.persistence.UserEntity;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Map;

@Service
public class JwtService {

    public record JwtPrincipal(Long userId, String username, String avatarId) {}

    private static final String HEADER_B64 = Base64.getUrlEncoder()
            .withoutPadding()
            .encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));

    private final byte[] secretBytes;
    private final long expirationMs;
    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    public JwtService(
            @Value("${app.jwt.secret}") String secret,
            @Value("${app.jwt.expiration-ms:604800000}") long expirationMs
    ) {
        this.secretBytes = secret.getBytes(StandardCharsets.UTF_8);
        this.expirationMs = expirationMs;
    }

    public String generateToken(UserEntity user) {
        long nowSec = System.currentTimeMillis() / 1000L;
        long expSec = (System.currentTimeMillis() + expirationMs) / 1000L;

        Map<String, Object> claims = Map.of(
                "sub", user.getId(),
                "username", user.getUsername(),
                "avatarId", user.getAvatarId(),
                "iat", nowSec,
                "exp", expSec
        );

        String payloadJson = jsonMapper.writeValueAsString(claims);
        String payloadB64 = Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));

        String signingInput = HEADER_B64 + "." + payloadB64;
        String signatureB64 = sign(signingInput);
        return signingInput + "." + signatureB64;
    }

    public JwtPrincipal verifyToken(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        try {
            String[] parts = token.trim().split("\\.");
            if (parts.length != 3) {
                return null;
            }
            String signingInput = parts[0] + "." + parts[1];
            String expectedSig = sign(signingInput);
            if (!MessageDigest.isEqual(
                    expectedSig.getBytes(StandardCharsets.UTF_8),
                    parts[2].getBytes(StandardCharsets.UTF_8)
            )) {
                return null;
            }

            byte[] decoded = Base64.getUrlDecoder().decode(parts[1]);
            JsonNode claims = jsonMapper.readTree(decoded);
            long exp = claims.path("exp").asLong(0L);
            if (exp <= (System.currentTimeMillis() / 1000L)) {
                return null;
            }

            long userId = claims.path("sub").asLong(-1L);
            String username = claims.path("username").asString("");
            String avatarId = claims.path("avatarId").asString("avatar_01");
            if (userId <= 0 || username.isBlank()) {
                return null;
            }
            return new JwtPrincipal(userId, username, avatarId);
        } catch (Exception e) {
            return null;
        }
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            byte[] sig = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(sig);
        } catch (Exception e) {
            throw new IllegalStateException("JWT signing failed", e);
        }
    }
}