package com.clashoftypists.api;

import com.clashoftypists.auth.JwtService;
import com.clashoftypists.persistence.UserEntity;
import com.clashoftypists.persistence.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    public record RegisterRequest(String username, String email, String password, String avatarId) {}
    public record LoginRequest(String identifier, String password) {}
    public record AvatarRequest(String avatarId) {}
    public record AuthResponse(String token, Long userId, String username, String email, String avatarId) {}

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthController(UserRepository userRepository, PasswordEncoder passwordEncoder, JwtService jwtService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest req) {
        String username = (req.username() == null) ? "" : req.username().trim();
        String email = (req.email() == null) ? "" : req.email().trim().toLowerCase();
        String password = (req.password() == null) ? "" : req.password();

        if (username.length() < 3 || username.length() > 24) {
            return ResponseEntity.badRequest().body(Map.of("message", "Username must be 3 to 24 characters."));
        }
        if (!email.contains("@") || email.length() < 5) {
            return ResponseEntity.badRequest().body(Map.of("message", "Enter a valid email address."));
        }
        if (password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("message", "Password must be at least 6 characters."));
        }
        if (userRepository.existsByUsernameIgnoreCase(username)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "Username is already taken."));
        }
        if (userRepository.existsByEmailIgnoreCase(email)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "Email is already registered."));
        }

        UserEntity user = new UserEntity();
        user.setUsername(username);
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setAvatarId((req.avatarId() == null || req.avatarId().isBlank()) ? "avatar_01" : req.avatarId().trim());
        user = userRepository.save(user);

        String token = jwtService.generateToken(user);
        return ResponseEntity.ok(new AuthResponse(token, user.getId(), user.getUsername(), user.getEmail(), user.getAvatarId()));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        String identifier = (req.identifier() == null) ? "" : req.identifier().trim();
        String password = (req.password() == null) ? "" : req.password();

        Optional<UserEntity> maybeUser = identifier.contains("@")
                ? userRepository.findByEmailIgnoreCase(identifier.toLowerCase())
                : userRepository.findByUsernameIgnoreCase(identifier);

        if (maybeUser.isEmpty() || !passwordEncoder.matches(password, maybeUser.get().getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Invalid username/email or password."));
        }

        UserEntity user = maybeUser.get();
        String token = jwtService.generateToken(user);
        return ResponseEntity.ok(new AuthResponse(token, user.getId(), user.getUsername(), user.getEmail(), user.getAvatarId()));
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        UserEntity user = resolveUser(authHeader);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Invalid or expired session."));
        }
        return ResponseEntity.ok(Map.of(
                "userId", user.getId(),
                "username", user.getUsername(),
                "email", user.getEmail(),
                "avatarId", user.getAvatarId()
        ));
    }

    @PutMapping("/avatar")
    public ResponseEntity<?> updateAvatar(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody AvatarRequest req
    ) {
        UserEntity user = resolveUser(authHeader);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Login required."));
        }
        if (req.avatarId() != null && !req.avatarId().isBlank()) {
            user.setAvatarId(req.avatarId().trim());
            userRepository.save(user);
        }
        String freshToken = jwtService.generateToken(user);
        return ResponseEntity.ok(new AuthResponse(freshToken, user.getId(), user.getUsername(), user.getEmail(), user.getAvatarId()));
    }

    private UserEntity resolveUser(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return null;
        }
        JwtService.JwtPrincipal principal = jwtService.verifyToken(authHeader.substring(7));
        if (principal == null) {
            return null;
        }
        return userRepository.findById(principal.userId()).orElse(null);
    }
}