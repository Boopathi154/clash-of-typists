# Clash of Typists

A real-time multiplayer typing race platform built with **Spring Boot**, **React**, **WebSockets**, **PostgreSQL (Neon)**, and **Redis (Upstash)**.

## Features

- **Real-Time Multiplayer & Matchmaking**
  - **Quick Play:** Scans 5 seconds for live racers in the same mode and sabotage setting, then auto-fills AI bots (`SteadyBot`, `TurboBot`, `ClutchBot`) up to 4 racers.
  - **Private Rooms:** 6-character invite codes, host controls, custom bot/ghost rosters, and automatic session reconnection after page refreshes.
- **Game Modes**
  - **Classic Quotes:** Meaningful maxims and public-domain philosophy/strategy excerpts, played standalone or stitched into balanced sprints.
  - **Dynamic Sprint:** Fresh 50-word sprints generated in-memory from a 997-word MIT-licensed word bank.
  - **Developer Code Mode:** Curated code snippets with auto-indent rendering and `Enter` line commits.
  - **UTC Daily Challenge:** One shared global passage per UTC day, cached in Redis with a live Redis ZSET Daily Top leaderboard.
  - **Custom Passages:** Paste custom text or code for unranked private practice rooms.
- **Arcade Sabotage (Optional Toggle)**
  - Chain clean words to arm **Fog**, **Mirror**, or **Detour** traps 2 words ahead of the leader (`Tab` to fire) with a 1.5s fuse that fast typists can outrun for a **Clutch Dodge**.
- **Ghost Racing & Anti-Farming Leaderboards**
  - Race against **Record Ghosts**, **Personal Best Ghosts**, or any **Top-250 Leaderboard Ghost** on the exact passage snapshot (`snapshotText`).
  - Global leaderboards deduplicate to each player's best run per category, random-mode ghost rematches run unranked to prevent farming, and server-side anti-cheat flags impossible speed spikes.
- **Post-Race Analytics & UX**
  - Live SVG track minimap, per-word racer progress underlines, Peak WPM & Lobby Choke Point telemetry, per-key accuracy heatmap, arcade SFX toggle, responsive mobile layout, and `Enter` / `Esc` keyboard shortcuts.
- **Accounts & Guest Mode**
  - Play instantly as a guest or register/login with JWT authentication to lock your handle, sync avatars, and track personal bests.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend** | Java 25, Spring Boot 4.2, Spring WebSocket, Spring Data JPA, Spring Security (JWT) |
| **Frontend** | React, Vite, WebSocket API, Web Audio API |
| **Database** | PostgreSQL (Neon) |
| **Cache & Daily Rankings** | Redis (Upstash) — ZSET leaderboards, daily passage cache, live room TTLs |

## Local Development

### Prerequisites
- Java 25+ & Maven
- Node.js 18+
- PostgreSQL (Neon) and Redis (Upstash) credentials configured in `backend/src/main/resources/application.properties` (or via environment variables)

### Run Backend
```bash
cd backend
./mvnw spring-boot:run
```

### Run Frontend
```bash
cd frontend
npm install
npm run dev
```

## Licensing & Attributions

Dataset licenses and public-domain attributions are documented in [THIRD_PARTY_LICENSES.txt](./THIRD_PARTY_LICENSES.txt).
