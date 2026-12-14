import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PostRaceTelemetry from "./components/PostRaceTelemetry";
import RaceMinimap from "./components/RaceMinimap";
import { PLAYER_AVATARS, getAvatar } from "./data/avatars";

const API_BASE = "http://localhost:8080";
const WS_URL = "ws://localhost:8080/ws/race";
const MAX_CUSTOM_CHARS = 1200;
const STREAK_TARGET = 12;
const AUTH_TOKEN_KEY = "cot_auth_token";
const RECONNECT_KEY = "cot_reconnect_session";

const POWERUP_META = {
  FOG: { icon: "🌫️", label: "FOG" },
  MIRROR: { icon: "🪞", label: "MIRROR" },
  DETOUR: { icon: "🚧", label: "DETOUR" },
};

function isIdentChar(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

function canSkipSpaceAfter(passage, lineEndIndices, idx) {
  if (!passage || passage.mode !== "CODE") return false;
  const words = passage.words || [];
  if (idx < 0 || idx >= words.length - 1) return false;
  if (lineEndIndices.has(idx)) return false;

  const curr = words[idx];
  const next = words[idx + 1];
  if (!curr || !next) return false;

  return !(isIdentChar(curr[curr.length - 1]) && isIdentChar(next[0]));
}

function buildCodeLines(passage) {
  if (!passage) return { lines: [], lineEndIndices: new Set() };
  const rawLines =
    passage.lines && passage.lines.length > 0
      ? passage.lines
      : (passage.content || "").split("\n");

  const lines = [];
  const lineEndIndices = new Set();
  let cursor = 0;

  rawLines.forEach((rawLine, lineIdx) => {
    const indentMatch = rawLine.match(/^\s*/);
    const indent = indentMatch ? indentMatch[0] : "";
    const tokens = rawLine.trim().split(/\s+/).filter(Boolean);

    const mappedTokens = tokens.map((text, tokenIdx) => {
      const wordIndex = cursor++;
      const isLineEnd = tokenIdx === tokens.length - 1;
      if (isLineEnd) {
        lineEndIndices.add(wordIndex);
      }
      return { text, wordIndex, isLineEnd };
    });

    lines.push({ lineNum: lineIdx + 1, indent, tokens: mappedTokens });
  });

  if (cursor > 0) {
    lineEndIndices.delete(cursor - 1);
  }

  return { lines, lineEndIndices };
}

function formatSabotageMessage(ev) {
  if (ev.status === "ARMED") {
    return {
      kind: "armed",
      text: `💣 ${ev.attackerName} armed ${ev.powerUp} 2 words ahead of ${ev.targetName} (1.5s fuse)!`,
    };
  }
  if (ev.status === "DODGED") {
    return {
      kind: "dodged",
      text: `⚡ CLUTCH DODGE! ${ev.targetName} outran ${ev.attackerName}'s ${ev.powerUp}!`,
    };
  }
  if (ev.powerUp === "DETOUR") {
    return {
      kind: "detour",
      text: `🚧 ${ev.targetName} hit ${ev.attackerName}'s DETOUR${ev.detourWord ? ` — type "${ev.detourWord}"!` : "!"}`,
    };
  }
  if (ev.powerUp === "MIRROR") {
    return {
      kind: "mirror",
      text: `🪞 ${ev.targetName} hit ${ev.attackerName}'s MIRROR for ${(ev.durationMs / 1000).toFixed(1)}s!`,
    };
  }
  return {
    kind: "fog",
    text: `🌫️ ${ev.targetName} hit ${ev.attackerName}'s FOG for ${(ev.durationMs / 1000).toFixed(1)}s!`,
  };
}

function saveReconnectSession(roomCode, reconnectToken) {
  if (!roomCode || !reconnectToken) return;
  try {
    sessionStorage.setItem(RECONNECT_KEY, JSON.stringify({ roomCode, reconnectToken }));
  } catch {
    // ignore storage errors
  }
}

function loadReconnectSession() {
  try {
    const raw = sessionStorage.getItem(RECONNECT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearReconnectSession() {
  try {
    sessionStorage.removeItem(RECONNECT_KEY);
  } catch {
    // ignore
  }
}

export default function App() {
  const wsRef = useRef(null);
  const inputRef = useRef(null);
  const playerIdRef = useRef("");
  const raceStartClientMsRef = useRef(0);
  const wordTyposRef = useRef(0);
  const secondBucketsRef = useRef([]);
  const wordMaxCorrectLenRef = useRef(0);

  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [infoBanner, setInfoBanner] = useState("");

  // Auth state
  const [authToken, setAuthToken] = useState(() => localStorage.getItem(AUTH_TOKEN_KEY) || "");
  const [authUser, setAuthUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState("LOGIN");
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authIdentifier, setAuthIdentifier] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Lobby form state
  const [displayName, setDisplayName] = useState(
    () => `Racer_${Math.floor(100 + Math.random() * 900)}`
  );
  const [avatarId, setAvatarId] = useState("avatar_01");
  const [mode, setMode] = useState("ENGLISH");
  const [lobbySabotage, setLobbySabotage] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  // Dynamic passages & custom passage state
  const [passages, setPassages] = useState([]);
  const [selectedPassageChoice, setSelectedPassageChoice] = useState("RANDOM");
  const [customTitle, setCustomTitle] = useState("");
  const [customContent, setCustomContent] = useState("");

  // Lobby stats state
  const [statsTab, setStatsTab] = useState("LEADERBOARD");
  const [lbFilter, setLbFilter] = useState("ALL");
  const [leaderboard, setLeaderboard] = useState([]);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Room & race state
  const [phase, setPhase] = useState("LOBBY");
  const [roomCode, setRoomCode] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [hostId, setHostId] = useState("");
  const [trackId, setTrackId] = useState(1);
  const [publicRoom, setPublicRoom] = useState(false);
  const [roomSabotage, setRoomSabotage] = useState(false);
  const [matchmaking, setMatchmaking] = useState(null);
  const [passage, setPassage] = useState(null);
  const [racers, setRacers] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [sabotageFeed, setSabotageFeed] = useState([]);
  const [telemetry, setTelemetry] = useState(null);
  const [lobbyChokePoint, setLobbyChokePoint] = useState(null);
  const [raceStillRunning, setRaceStillRunning] = useState(false);

  // Typing state
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [typedValue, setTypedValue] = useState("");
  const [localFinished, setLocalFinished] = useState(false);

  const { lines: codeLines, lineEndIndices } = useMemo(
    () => buildCodeLines(passage),
    [passage]
  );

  // Restore JWT session on page load
  useEffect(() => {
    if (!authToken) {
      setAuthUser(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((user) => {
        if (cancelled) return;
        if (user && user.username) {
          setAuthUser(user);
          setDisplayName(user.username);
          if (user.avatarId) setAvatarId(user.avatarId);
        } else {
          localStorage.removeItem(AUTH_TOKEN_KEY);
          setAuthToken("");
          setAuthUser(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  // Fetch curated passages for the selected mode
  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    fetch(`${API_BASE}/api/passages?mode=${encodeURIComponent(mode)}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled) {
          setPassages(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [connected, mode]);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const lbRes = await fetch(
        `${API_BASE}/api/stats/leaderboard?mode=${encodeURIComponent(lbFilter)}`
      );
      if (lbRes.ok) {
        setLeaderboard(await lbRes.json());
      }

      const trimmedName = (authUser?.username || displayName).trim();
      if (trimmedName) {
        const profRes = await fetch(
          `${API_BASE}/api/stats/player/${encodeURIComponent(trimmedName)}`
        );
        if (profRes.ok) {
          setPlayerProfile(await profRes.json());
        }
      } else {
        setPlayerProfile(null);
      }
    } catch {
      // ignore while backend restarts
    } finally {
      setStatsLoading(false);
    }
  }, [lbFilter, displayName, authUser]);

  useEffect(() => {
    if (phase !== "LOBBY" || !connected) return;
    const timer = setTimeout(() => {
      fetchStats();
    }, 220);
    return () => clearTimeout(timer);
  }, [phase, connected, fetchStats]);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      setConnected(true);
      setError("");

      const saved = loadReconnectSession();
      if (saved?.roomCode && saved?.reconnectToken) {
        ws.send(
          JSON.stringify({
            type: "RECONNECT_ROOM",
            payload: {
              roomCode: saved.roomCode,
              reconnectToken: saved.reconnectToken,
            },
          })
        );
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        setConnected(false);
      }
    };

    ws.onerror = () => {
      if (wsRef.current === ws) {
        setError("Cannot connect to backend at ws://localhost:8080/ws/race");
      }
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      const { type, payload } = msg;

      switch (type) {
        case "ROOM_JOINED": {
          const restoredState = payload.roomState || "WAITING";
          const restoredIdx = payload.currentWordIndex || 0;
          const restoredElapsed = payload.elapsedMs || 0;
          const totalWords = payload.passage?.words?.length || 0;

          playerIdRef.current = payload.playerId;
          setError("");
          setRoomCode(payload.roomCode);
          setPlayerId(payload.playerId);
          setHostId(payload.hostId);
          setTrackId(payload.trackId || 1);
          setPublicRoom(Boolean(payload.publicRoom));
          setRoomSabotage(Boolean(payload.sabotageEnabled));
          setMatchmaking(null);
          setPassage(payload.passage);
          setRacers(payload.racers || []);
          setSabotageFeed([]);
          setTelemetry(null);
          setLobbyChokePoint(null);
          setRaceStillRunning(restoredState === "RACING");
          setCurrentWordIndex(restoredIdx);
          setTypedValue("");
          setLocalFinished(totalWords > 0 && restoredIdx >= totalWords);
          setCountdown(null);
          setElapsedMs(restoredElapsed);
          raceStartClientMsRef.current = Date.now() - restoredElapsed;
          wordTyposRef.current = 0;
          wordTyposRef.current = 0;
          secondBucketsRef.current = [];
          wordMaxCorrectLenRef.current = 0;
          setPhase(restoredState);
          setPhase(restoredState);

          if (restoredState === "FINISHED") {
            clearReconnectSession();
          } else {
            saveReconnectSession(payload.roomCode, payload.reconnectToken);
            if (restoredState === "RACING" && restoredIdx > 0) {
              setInfoBanner(`Reconnected to room ${payload.roomCode} at word #${restoredIdx + 1}!`);
              setTimeout(() => setInfoBanner(""), 3200);
            }
          }
          break;
        }

        case "ROSTER_UPDATED":
          setHostId(payload.hostId);
          setRacers(payload.racers || []);
          break;

        case "MATCHMAKING_STATUS":
          setMatchmaking(payload);
          break;

        case "COUNTDOWN":
          setMatchmaking(null);
          setCountdown(payload.secondsLeft);
          setPhase("COUNTDOWN");
          break;

        case "RACE_STARTED":
          raceStartClientMsRef.current = Date.now();
          wordTyposRef.current = 0;
          secondBucketsRef.current = [];
          wordMaxCorrectLenRef.current = 0;
          setMatchmaking(null);
          setCountdown(null);
          setRaceStillRunning(true);
          setPhase("RACING");
          break;

        case "TICK_SNAPSHOT":
          setElapsedMs(payload.elapsedMs || 0);
          setRacers(payload.racers || []);
          break;

        case "SABOTAGE_EVENT": {
          const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const formatted = formatSabotageMessage(payload);
          setSabotageFeed((prev) => [{ id: itemId, ...formatted }, ...prev].slice(0, 3));
          setTimeout(() => {
            setSabotageFeed((prev) => prev.filter((item) => item.id !== itemId));
          }, 4200);
          break;
        }

        case "PLAYER_FINISHED": {
          const updatedRacers = payload.racers || [];
          setRacers(updatedRacers);
          if (payload.playerId === playerIdRef.current) {
            clearReconnectSession();
            setTelemetry(payload.telemetry || null);
            setLocalFinished(true);
            setRaceStillRunning(updatedRacers.some((r) => !r.finished));
            setPhase("FINISHED");
          }
          break;
        }

        case "RACE_FINISHED":
          clearReconnectSession();
          setMatchmaking(null);
          setRacers(payload.results || []);
          if (payload.lobbyChokePoint) {
            setLobbyChokePoint(payload.lobbyChokePoint);
          }
          setRaceStillRunning(false);
          setPhase("FINISHED");
          break;

        case "ERROR":
          if (payload.code === "RECONNECT_EXPIRED") {
            clearReconnectSession();
          } else {
            setError(payload.message || "Unexpected server error");
          }
          break;

        default:
          break;
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  const myRacer = racers.find((r) => r.id === playerId) || null;
  const activeDebuff =
    phase === "RACING" && (myRacer?.debuffRemainingMs || 0) > 0
      ? myRacer?.activeDebuff
      : null;
  const isFogged = activeDebuff === "FOG";
  const isMirrored = activeDebuff === "MIRROR";
  const isDetoured = activeDebuff === "DETOUR" && Boolean(myRacer?.detourWord);
  const activeDetourWord = isDetoured ? myRacer.detourWord : "";
  const hasArmedTrap =
    phase === "RACING" &&
    myRacer?.armedTrapWordIndex != null &&
    (myRacer?.armedTrapFuseMs || 0) > 0;
  const heldPowerUp = myRacer?.heldPowerUp || null;
  const cleanStreak = myRacer?.cleanStreak || 0;

  // Clear partial passage typing when a Detour gate activates so player types the gate word cleanly
  useEffect(() => {
    if (isDetoured) {
      setTypedValue("");
    }
  }, [isDetoured, activeDetourWord]);

  // Guaranteed cursor auto-focus when racing starts or Detour state toggles
  useEffect(() => {
    if (phase !== "RACING" || localFinished) return;
    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [phase, localFinished, isDetoured]);

  const words = passage?.words || [];
  const activeWord = words[currentWordIndex] || "";
  const expectedTarget = isDetoured ? activeDetourWord : activeWord;
  const isCurrentInputWrong =
    typedValue.length > 0 && !expectedTarget.startsWith(typedValue);

  const wordMarkersMap = useMemo(() => {
    const map = new Map();
    if (phase !== "RACING" && phase !== "COUNTDOWN") {
      return map;
    }

    racers.forEach((r) => {
      const isMe = r.id === playerId;
      if (isMe ? localFinished : r.finished) return;

      const idx = isMe ? currentWordIndex : r.wordIndex;
      if (idx == null || idx < 0 || idx >= words.length) return;

      const av = getAvatar(r.avatarId);
      const color = isMe && isCurrentInputWrong ? "#ef4444" : av.color;
      const list = map.get(idx) || [];
      list.push({
        id: r.id,
        name: r.displayName,
        color,
        isGhost: r.type === "GHOST",
        isMe,
      });
      map.set(idx, list);
    });

    map.forEach((list) => {
      list.sort((a, b) => (a.isMe ? -1 : b.isMe ? 1 : 0));
    });

    return map;
  }, [phase, racers, playerId, localFinished, currentWordIndex, words.length, isCurrentInputWrong]);

  function sendEvent(type, payload = {}) {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("WebSocket is not connected. Is Spring Boot running?");
      return;
    }
    ws.send(JSON.stringify({ type, payload }));
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);

    try {
      const endpoint = authTab === "LOGIN" ? "/api/auth/login" : "/api/auth/register";
      const body =
        authTab === "LOGIN"
          ? { identifier: authIdentifier.trim(), password: authPassword }
          : {
              username: authUsername.trim(),
              email: authEmail.trim(),
              password: authPassword,
              avatarId,
            };

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok) {
        setAuthError(data.message || "Authentication failed.");
        return;
      }

      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      setAuthToken(data.token);
      setAuthUser({
        userId: data.userId,
        username: data.username,
        email: data.email,
        avatarId: data.avatarId,
      });
      setDisplayName(data.username);
      if (data.avatarId) setAvatarId(data.avatarId);

      setAuthModalOpen(false);
      setAuthPassword("");
      setAuthError("");
    } catch {
      setAuthError("Could not reach backend auth service.");
    } finally {
      setAuthBusy(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    setAuthToken("");
    setAuthUser(null);
    setDisplayName(`Racer_${Math.floor(100 + Math.random() * 900)}`);
  }

  async function handleSelectAvatar(nextAvatarId) {
    setAvatarId(nextAvatarId);
    if (!authToken || !authUser) return;
    try {
      const res = await fetch(`${API_BASE}/api/auth/avatar`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ avatarId: nextAvatarId }),
      });
      if (res.ok) {
        const data = await res.json();
        localStorage.setItem(AUTH_TOKEN_KEY, data.token);
        setAuthToken(data.token);
        setAuthUser((prev) => (prev ? { ...prev, avatarId: data.avatarId } : prev));
      }
    } catch {
      // ignore if offline
    }
  }

  function handleModeChange(nextMode) {
    setMode(nextMode);
    setSelectedPassageChoice((prev) => (prev === "CUSTOM" ? "CUSTOM" : "RANDOM"));
  }

  function handleCustomTextareaKeyDown(e) {
    if (e.key === "Tab" && mode === "CODE") {
      e.preventDefault();
      const target = e.target;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${customContent.slice(0, start)}    ${customContent.slice(end)}`;
      setCustomContent(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  }

  function handleQuickPlay() {
    setError("");
    sendEvent("QUICK_PLAY", {
      displayName: displayName.trim(),
      avatarId,
      mode,
      sabotageEnabled: lobbySabotage,
      authToken: authToken || null,
    });
  }

  function handleCreateRoom() {
    const isCustom = selectedPassageChoice === "CUSTOM";
    if (isCustom) {
      const trimmed = customContent.trim();
      if (!trimmed) {
        setError("Paste some custom text or code first.");
        return;
      }
      if (customContent.length > MAX_CUSTOM_CHARS) {
        setError(`Custom passage must be under ${MAX_CUSTOM_CHARS} characters.`);
        return;
      }
    }

    const chosenPassageId =
      !isCustom && selectedPassageChoice !== "RANDOM"
        ? Number(selectedPassageChoice)
        : null;

    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode,
      sabotageEnabled: lobbySabotage,
      passageId: chosenPassageId,
      spawnRecordGhost: false,
      ghostType: null,
      customTitle: isCustom ? customTitle.trim() : null,
      customContent: isCustom ? customContent : null,
      authToken: authToken || null,
    });
  }

  function handleGhostChallenge(targetPassageId, targetMode, sabotageOn, ghostType = "RECORD") {
    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode: targetMode || mode,
      sabotageEnabled: Boolean(sabotageOn),
      passageId: targetPassageId,
      spawnRecordGhost: true,
      ghostType,
      customTitle: null,
      customContent: null,
      authToken: authToken || null,
    });
  }

  function handleJoinRoom() {
    if (!joinCode.trim()) {
      setError("Enter a 6-character room code first.");
      return;
    }
    setError("");
    sendEvent("JOIN_ROOM", {
      roomCode: joinCode.trim().toUpperCase(),
      displayName: displayName.trim(),
      avatarId,
      authToken: authToken || null,
    });
  }

  function handleAddBot(personality) {
    sendEvent("ADD_BOT", { personality });
  }

  function handleAddGhost(ghostType) {
    setError("");
    sendEvent("ADD_GHOST", { ghostType });
  }

  function handleStartRace() {
    sendEvent("START_RACE", { roomCode });
  }

  function handleUsePowerUp() {
    if (phase !== "RACING" || !roomSabotage || !heldPowerUp || localFinished) {
      return;
    }
    sendEvent("USE_POWERUP", {});
    inputRef.current?.focus();
  }

  function handleCopyCode() {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function handleBackToLobby() {
    clearReconnectSession();
    if (connected && roomCode) {
      sendEvent("LEAVE_ROOM", {});
    }
    setPhase("LOBBY");
    setRoomCode("");
    setPublicRoom(false);
    setRoomSabotage(false);
    setMatchmaking(null);
    setPassage(null);
    setRacers([]);
    setSabotageFeed([]);
    setTelemetry(null);
    setLobbyChokePoint(null);
    setRaceStillRunning(false);
    wordTyposRef.current = 0;
    secondBucketsRef.current = [];
    wordMaxCorrectLenRef.current = 0;
    setTypedValue("");
    setCurrentWordIndex(0);
    setLocalFinished(false);
    setError("");
    setInfoBanner("");
  }

  function emitWordCheckpoint(wordIdx) {
    sendEvent("WORD_CHECKPOINT", {
      wordIndex: wordIdx,
      elapsedMs: Math.max(1, Date.now() - raceStartClientMsRef.current),
      typos: wordTyposRef.current,
    });
    wordTyposRef.current = 0;
  }

  function handleTypingKeyDown(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    if (e.key === "Tab") {
      e.preventDefault();
      if (roomSabotage && heldPowerUp) {
        handleUsePowerUp();
      }
      return;
    }

    if (isDetoured) {
      if (e.key === "Enter" && typedValue.trim() === activeDetourWord) {
        e.preventDefault();
        sendEvent("CLEAR_DETOUR", { word: activeDetourWord });
        setTypedValue("");
      }
      return;
    }

    if (
      e.key === "Enter" &&
      passage.mode === "CODE" &&
      lineEndIndices.has(currentWordIndex)
    ) {
      e.preventDefault();
      const targetWord = passage.words[currentWordIndex];
      if (typedValue === targetWord) {
        emitWordCheckpoint(currentWordIndex);
        setTypedValue("");
        if (currentWordIndex === passage.words.length - 1) {
          setCurrentWordIndex(passage.words.length);
          setLocalFinished(true);
        } else {
          setCurrentWordIndex((idx) => idx + 1);
        }
      } else {
        wordTyposRef.current += 1;
      }
    }
  }

  function handleTypingChange(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    let nextValue = e.target.value;

    // Detour gate intercepts typing until the bypass word is entered
    if (isDetoured) {
      if (nextValue === activeDetourWord || nextValue === `${activeDetourWord} `) {
        sendEvent("CLEAR_DETOUR", { word: activeDetourWord });
        setTypedValue("");
        return;
      }
      setTypedValue(nextValue);
      return;
    }

    let idx = currentWordIndex;
    let advanced = false;

    while (idx < words.length) {
      const targetWord = words[idx];
      const isLastWord = idx === words.length - 1;

      if (isLastWord && nextValue === targetWord) {
        emitWordCheckpoint(idx);
        idx = words.length;
        nextValue = "";
        advanced = true;
        break;
      }

      if (!isLastWord && nextValue === `${targetWord} `) {
        emitWordCheckpoint(idx);
        idx += 1;
        nextValue = "";
        advanced = true;
        break;
      }

      if (
        canSkipSpaceAfter(passage, lineEndIndices, idx) &&
        nextValue.startsWith(targetWord) &&
        nextValue.length > targetWord.length
      ) {
        const remainder = nextValue.slice(targetWord.length);
        const nextWord = words[idx + 1];
        if (nextWord.startsWith(remainder) || remainder.startsWith(nextWord)) {
          emitWordCheckpoint(idx);
          idx += 1;
          nextValue = remainder;
          advanced = true;
          continue;
        }
      }

      break;
    }

    if (advanced) {
      setCurrentWordIndex(idx);
      setTypedValue(nextValue);
      if (idx >= words.length) {
        setLocalFinished(true);
      }
      return;
    }

    const targetWord = words[idx] || "";
    if (nextValue.length > typedValue.length) {
      const isLastWord = idx === words.length - 1;
      const validWithSpace = !isLastWord && nextValue === `${targetWord} `;
      if (!targetWord.startsWith(nextValue) && !validWithSpace) {
        wordTyposRef.current += 1;
      }
    }

    setTypedValue(nextValue);
  }

  function renderWordUnderlines(wordIdx) {
    const markers = wordMarkersMap.get(wordIdx);
    if (!markers || markers.length === 0) return null;

    return (
      <span className="word-underlines" aria-hidden="true">
        {markers.map((m) => (
          <span
            key={m.id}
            title={m.name}
            className={`racer-underline ${m.isGhost ? "ghost" : ""}`}
            style={
              m.isGhost
                ? { borderBottomColor: m.color }
                : { backgroundColor: m.color }
            }
          />
        ))}
      </span>
    );
  }

  const isHost = playerId && playerId === hostId;
  const isCodeMode = passage?.mode === "CODE";
  const isCustomPassage = Boolean(passage && passage.id <= 0);
  const powerUpInfo = heldPowerUp ? POWERUP_META[heldPowerUp] : null;
  const hasRecordGhost = racers.some((r) => r.id.startsWith("ghost_rec_"));
  const hasPbGhost = racers.some((r) => r.id.startsWith("ghost_pb_"));
  const myAvatar = getAvatar(avatarId);
  const streakPercent = heldPowerUp
    ? 100
    : Math.min(100, Math.round((cleanStreak / STREAK_TARGET) * 100));

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Clash of Typists</div>

        <div className="topbar-right">
          {authUser ? (
            <>
              <span className="auth-chip verified">
                <span>{myAvatar.icon}</span>
                <span>{authUser.username}</span>
              </span>
              {phase === "LOBBY" && (
                <button type="button" className="mini-btn" onClick={handleLogout}>
                  Logout
                </button>
              )}
            </>
          ) : (
            <>
              <span className="auth-chip">Guest Mode</span>
              {phase === "LOBBY" && (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => {
                    setAuthError("");
                    setAuthModalOpen(true);
                  }}
                >
                  Login / Sign Up
                </button>
              )}
            </>
          )}

          <div className={`status-pill ${connected ? "online" : "offline"}`}>
            {connected ? "● Server Online" : "● Disconnected"}
          </div>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}
      {infoBanner && <div className="info-banner">{infoBanner}</div>}

      {authModalOpen && (
        <div className="modal-backdrop" onClick={() => setAuthModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{authTab === "LOGIN" ? "Sign In" : "Create Account"}</h3>
              <button
                type="button"
                className="mini-btn"
                onClick={() => setAuthModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="modal-tabs">
              <button
                type="button"
                className={`stats-tab ${authTab === "LOGIN" ? "active" : ""}`}
                onClick={() => {
                  setAuthTab("LOGIN");
                  setAuthError("");
                }}
              >
                Login
              </button>
              <button
                type="button"
                className={`stats-tab ${authTab === "REGISTER" ? "active" : ""}`}
                onClick={() => {
                  setAuthTab("REGISTER");
                  setAuthError("");
                }}
              >
                Register
              </button>
            </div>

            {authError && <div className="error-banner">{authError}</div>}

            <form className="modal-form" onSubmit={handleAuthSubmit}>
              {authTab === "LOGIN" ? (
                <div className="field">
                  <label>Username or Email</label>
                  <input
                    value={authIdentifier}
                    onChange={(e) => setAuthIdentifier(e.target.value)}
                    placeholder="Enter username or email"
                    required
                  />
                </div>
              ) : (
                <>
                  <div className="field">
                    <label>Username</label>
                    <input
                      value={authUsername}
                      onChange={(e) => setAuthUsername(e.target.value)}
                      minLength={3}
                      maxLength={24}
                      placeholder="3–24 characters"
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Email</label>
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                    />
                  </div>
                </>
              )}

              <div className="field">
                <label>Password</label>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  minLength={6}
                  placeholder="Minimum 6 characters"
                  required
                />
              </div>

              <button type="submit" disabled={authBusy}>
                {authBusy
                  ? "Please wait..."
                  : authTab === "LOGIN"
                  ? "Login"
                  : "Create Account"}
              </button>
            </form>
          </div>
        </div>
      )}

      {phase === "LOBBY" && (
        <>
          <div className="card">
            <div className="field-row">
              <div className="field">
                <label>
                  Display Name
                  {authUser && <span className="badge">VERIFIED</span>}
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={24}
                  disabled={Boolean(authUser)}
                  placeholder="Your racer name"
                />
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={mode} onChange={(e) => handleModeChange(e.target.value)}>
                  <option value="ENGLISH">English Passage</option>
                  <option value="CODE">Developer Code Mode (Auto-Indent)</option>
                </select>
              </div>
            </div>

            <div
              role="switch"
              aria-checked={lobbySabotage}
              tabIndex={0}
              className={`chaos-toggle ${lobbySabotage ? "active" : ""}`}
              onClick={() => setLobbySabotage((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  setLobbySabotage((v) => !v);
                }
              }}
            >
              <div>
                <div className="chaos-toggle-title">
                  ⚡ Arcade Sabotage (Fog · Mirror · Detour)
                </div>
                <div className="chaos-toggle-sub">
                  12 clean words arms a trap 2 words ahead of the leader (1.5s fuse — outrun it for a Clutch Dodge!). Fire with Tab.
                </div>
              </div>
              <span className="chaos-switch">{lobbySabotage ? "ON" : "OFF"}</span>
            </div>

            <div className="avatar-picker">
              <span className="avatar-picker-label">Choose Racer Avatar</span>
              <div className="avatar-grid">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    className={`avatar-option ${avatarId === av.id ? "selected" : ""}`}
                    onClick={() => handleSelectAvatar(av.id)}
                  >
                    <span
                      className="avatar-badge"
                      style={{ background: av.bg, borderColor: av.color }}
                    >
                      {av.icon}
                    </span>
                    <span>{av.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="quickplay-box">
              <div>
                <h3>Quick Play Matchmaking</h3>
                <p>
                  Scans 5 seconds for live racers in {mode} mode
                  {lobbySabotage ? " (Sabotage ON)" : " (Pure Typing)"}, then auto-fills bots up to 4 racers.
                </p>
              </div>
              <button className="accent" onClick={handleQuickPlay} disabled={!connected}>
                Quick Play
              </button>
            </div>

            <div className="actions-grid">
              <div className="subcard">
                <h3>Host a Private Room</h3>
                <div className="field">
                  <label>Passage ({passages.length} curated)</label>
                  <select
                    value={selectedPassageChoice}
                    onChange={(e) => setSelectedPassageChoice(e.target.value)}
                  >
                    <option value="RANDOM">🎲 Random {mode} Passage</option>
                    <option value="CUSTOM">✏️ Custom Text / Code...</option>
                    {passages.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.title} ({p.tokenCount} tokens)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPassageChoice === "CUSTOM" && (
                  <div className="custom-passage-box">
                    <input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      maxLength={48}
                      placeholder={
                        mode === "CODE"
                          ? "Title (e.g. My QuickSort)"
                          : "Title (e.g. Speed Drill)"
                      }
                    />
                    <textarea
                      className={mode === "CODE" ? "code-textarea" : ""}
                      value={customContent}
                      onChange={(e) => setCustomContent(e.target.value)}
                      onKeyDown={handleCustomTextareaKeyDown}
                      placeholder={
                        mode === "CODE"
                          ? "Paste or type custom code here (Tab inserts 4 spaces)..."
                          : "Paste or type custom text here (min 4 words)..."
                      }
                    />
                    <div className="char-counter">
                      <span>Unranked · Excluded from Global Leaderboard</span>
                      <span
                        className={
                          customContent.length > MAX_CUSTOM_CHARS ? "over-limit" : ""
                        }
                      >
                        {customContent.length}/{MAX_CUSTOM_CHARS}
                      </span>
                    </div>
                  </div>
                )}

                <button onClick={handleCreateRoom} disabled={!connected}>
                  {selectedPassageChoice === "CUSTOM"
                    ? "Create Custom Room"
                    : "Create Private Room"}
                </button>
              </div>

              <div className="subcard">
                <h3>Join Existing Room</h3>
                <p style={{ color: "#94a3b8", fontSize: "0.86rem" }}>
                  Enter a friend&apos;s 6-character code to race the exact same passage or custom snippet.
                </p>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="Enter 6-char code"
                />
                <button
                  className="secondary"
                  onClick={handleJoinRoom}
                  disabled={!connected}
                >
                  Join Room
                </button>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="stats-header">
              <div className="stats-tabs">
                <button
                  type="button"
                  className={`stats-tab ${statsTab === "LEADERBOARD" ? "active" : ""}`}
                  onClick={() => setStatsTab("LEADERBOARD")}
                >
                  🏆 Global Leaderboard
                </button>
                <button
                  type="button"
                  className={`stats-tab ${statsTab === "PROFILE" ? "active" : ""}`}
                  onClick={() => setStatsTab("PROFILE")}
                >
                  📊 My Stats ({(authUser?.username || displayName).trim() || "Guest"})
                </button>
              </div>

              <div className="filter-pills">
                {statsTab === "LEADERBOARD" &&
                  ["ALL", "ENGLISH", "CODE"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`filter-pill ${lbFilter === f ? "active" : ""}`}
                      onClick={() => setLbFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                <button
                  type="button"
                  className="mini-btn"
                  onClick={fetchStats}
                  disabled={statsLoading || !connected}
                >
                  {statsLoading ? "..." : "Refresh"}
                </button>
              </div>
            </div>

            {statsTab === "LEADERBOARD" ? (
              leaderboard.length === 0 ? (
                <div className="empty-stats">
                  No saved races yet — finish your first race to claim #1 and record a playable Ghost!
                </div>
              ) : (
                <table className="results-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Racer</th>
                      <th>Passage</th>
                      <th>WPM</th>
                      <th>Acc</th>
                      <th>Time</th>
                      <th>Ghost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((entry, idx) => {
                      const av = getAvatar(entry.avatarId);
                      return (
                        <tr key={entry.id}>
                          <td>#{idx + 1}</td>
                          <td>
                            <span style={{ marginRight: "6px" }}>{av.icon}</span>
                            {entry.displayName}
                          </td>
                          <td>
                            {entry.passageTitle}{" "}
                            <span className="badge">{entry.mode}</span>
                            {entry.sabotageEnabled && (
                              <span className="badge chaos" style={{ marginLeft: "4px" }}>
                                CHAOS
                              </span>
                            )}
                          </td>
                          <td>{entry.wpm} WPM</td>
                          <td>{entry.accuracy}%</td>
                          <td>{(entry.finishTimeMs / 1000).toFixed(2)}s</td>
                          <td>
                            <button
                              type="button"
                              className="mini-btn"
                              disabled={!connected}
                              onClick={() =>
                                handleGhostChallenge(
                                  entry.passageId,
                                  entry.mode,
                                  false,
                                  "RECORD"
                                )
                              }
                            >
                              👻 Race
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            ) : !playerProfile || playerProfile.totalRaces === 0 ? (
              <div className="empty-stats">
                No saved runs for <strong>{(authUser?.username || displayName).trim() || "this name"}</strong> yet. Finish a ranked race to track your personal bests!
              </div>
            ) : (
              <>
                <div className="profile-summary">
                  <div className="stat-tile">
                    <div className="stat-tile-label">Recent Races</div>
                    <div className="stat-tile-value">{playerProfile.totalRaces}</div>
                  </div>
                  <div className="stat-tile">
                    <div className="stat-tile-label">Best WPM</div>
                    <div className="stat-tile-value">{playerProfile.bestWpm}</div>
                  </div>
                  <div className="stat-tile">
                    <div className="stat-tile-label">Avg WPM</div>
                    <div className="stat-tile-value">{playerProfile.avgWpm}</div>
                  </div>
                  <div className="stat-tile">
                    <div className="stat-tile-label">Avg Accuracy</div>
                    <div className="stat-tile-value">{playerProfile.avgAccuracy}%</div>
                  </div>
                </div>

                <table className="results-table">
                  <thead>
                    <tr>
                      <th>Passage</th>
                      <th>Mode</th>
                      <th>WPM</th>
                      <th>Accuracy</th>
                      <th>Time</th>
                      <th>Rematch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playerProfile.recentRuns.map((run) => (
                      <tr key={run.id}>
                        <td>{run.passageTitle}</td>
                        <td>
                          <span className="badge">{run.mode}</span>
                        </td>
                        <td>{run.wpm} WPM</td>
                        <td>{run.accuracy}%</td>
                        <td>{(run.finishTimeMs / 1000).toFixed(2)}s</td>
                        <td>
                          <button
                            type="button"
                            className="mini-btn"
                            disabled={!connected}
                            onClick={() =>
                              handleGhostChallenge(run.passageId, run.mode, false, "PB")
                            }
                          >
                            ⚡ PB Ghost
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </>
      )}

      {phase !== "LOBBY" && (
        <div className="race-layout">
          <main>
            {phase === "WAITING" && publicRoom && (
              <div className="scan-banner">
                <div>
                  <div className="scan-title">Scanning for live opponents...</div>
                  <div className="scan-sub">
                    {matchmaking
                      ? `${matchmaking.humanCount}/${matchmaking.targetPlayers} players joined · AI bots fill remaining seats at 0s`
                      : "Connecting to public Quick Play grid..."}
                  </div>
                </div>
                <div className="scan-timer">
                  {matchmaking ? `${matchmaking.secondsLeft}s` : "5s"}
                </div>
              </div>
            )}

            <div className="card">
              <div className="room-header">
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <span className="room-code">{roomCode}</span>
                  {!publicRoom && (
                    <button className="secondary" onClick={handleCopyCode}>
                      {copied ? "Copied!" : "Copy Code"}
                    </button>
                  )}
                  <span className="badge">{passage?.mode}</span>
                  {isCustomPassage && <span className="badge custom">CUSTOM</span>}
                  {publicRoom && <span className="badge public">QUICK PLAY</span>}
                  {roomSabotage && <span className="badge chaos">SABOTAGE</span>}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  {phase === "RACING" && (
                    <span className="racer-stats">
                      {(elapsedMs / 1000).toFixed(1)}s
                    </span>
                  )}
                  {phase === "WAITING" && !publicRoom && isHost && (
                    <button className="success" onClick={handleStartRace}>
                      Start Race
                    </button>
                  )}
                  {phase === "WAITING" && !publicRoom && !isHost && (
                    <span style={{ color: "#94a3b8", fontSize: "0.88rem" }}>
                      Waiting for host...
                    </span>
                  )}
                  <button className="secondary" onClick={handleBackToLobby}>
                    Leave
                  </button>
                </div>
              </div>

              {phase === "WAITING" && !publicRoom && isHost && (
                <div className="bot-controls">
                  <span className="bot-controls-label">
                    Add Racers ({racers.length}/6):
                  </span>
                  <button
                    className="bot-btn"
                    onClick={() => handleAddBot("STEADY")}
                    disabled={racers.length >= 6}
                  >
                    + 🤖 SteadyBot
                  </button>
                  <button
                    className="bot-btn"
                    onClick={() => handleAddBot("SPRINTER")}
                    disabled={racers.length >= 6}
                  >
                    + 🚀 TurboBot
                  </button>
                  <button
                    className="bot-btn"
                    onClick={() => handleAddBot("FINISHER")}
                    disabled={racers.length >= 6}
                  >
                    + 🎯 ClutchBot
                  </button>
                  {!isCustomPassage && (
                    <>
                      <button
                        className="ghost-btn"
                        onClick={() => handleAddGhost("RECORD")}
                        disabled={racers.length >= 6 || hasRecordGhost}
                      >
                        {hasRecordGhost ? "👻 Record Ready" : "+ 👻 Record Ghost"}
                      </button>
                      <button
                        className="ghost-pb-btn"
                        onClick={() => handleAddGhost("PB")}
                        disabled={racers.length >= 6 || hasPbGhost}
                      >
                        {hasPbGhost ? "⚡ PB Ready" : "+ ⚡ My PB Ghost"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {phase !== "FINISHED" && (
              <div className="card">
                <div className="track-list">
                  {racers.map((r) => {
                    const av = getAvatar(r.avatarId);
                    const isMe = r.id === playerId;
                    const isBot = r.type === "BOT";
                    const isGhost = r.type === "GHOST";
                    const racerDebuff =
                      (r.debuffRemainingMs || 0) > 0 ? r.activeDebuff : null;
                    const racerTrapArmed = (r.armedTrapFuseMs || 0) > 0;

                    return (
                      <div
                        key={r.id}
                        className={`racer-row ${isMe ? "me" : ""} ${isBot ? "bot" : ""} ${
                          isGhost ? "ghost" : ""
                        }`}
                      >
                        <div className="racer-meta">
                          <div className="racer-name">
                            <span>#{r.rank}</span>
                            <span
                              className="avatar-badge"
                              style={{ background: av.bg, borderColor: av.color }}
                            >
                              {av.icon}
                            </span>
                            <span>{r.displayName}</span>
                            {isMe && <span className="badge">YOU</span>}
                            {isBot && <span className="badge bot">AI BOT</span>}
                            {isGhost && <span className="badge ghost">GHOST</span>}
                            {!publicRoom && r.id === hostId && (
                              <span className="badge">HOST</span>
                            )}
                            {r.flagged && (
                              <span className="badge flagged">⚠️ FLAGGED</span>
                            )}
                            {r.clutchDodges > 0 && (
                              <span className="badge dodge-badge">
                                ⚡ {r.clutchDodges}
                              </span>
                            )}
                            {racerTrapArmed && (
                              <span className="badge trap-armed">
                                💣 {(r.armedTrapFuseMs / 1000).toFixed(1)}s
                              </span>
                            )}
                            {racerDebuff === "FOG" && (
                              <span className="badge fog">
                                🌫️ {(r.debuffRemainingMs / 1000).toFixed(1)}s
                              </span>
                            )}
                            {racerDebuff === "MIRROR" && (
                              <span className="badge mirror">
                                🪞 {(r.debuffRemainingMs / 1000).toFixed(1)}s
                              </span>
                            )}
                            {racerDebuff === "DETOUR" && (
                              <span className="badge detour">
                                🚧 {(r.debuffRemainingMs / 1000).toFixed(1)}s
                              </span>
                            )}
                            {r.finished && <span className="badge">FINISHED</span>}
                          </div>
                          <div className="racer-stats">
                            {r.wpm} WPM · {r.accuracy}% ·{" "}
                            {Math.round(r.progress * 100)}%
                          </div>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.round(r.progress * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {phase === "COUNTDOWN" && (
              <div className="card countdown-box">Starting in {countdown}...</div>
            )}

            {(phase === "WAITING" || phase === "COUNTDOWN" || phase === "RACING") &&
              passage && (
                <div
                  className={`card typing-card ${isFogged ? "fog-active" : ""} ${
                    isMirrored ? "mirror-active" : ""
                  } ${isDetoured ? "detour-active" : ""}`}
                >
                  {phase === "RACING" && roomSabotage && (
                    <div className="sabotage-hud">
                      <div className="streak-group">
                        <span className="streak-label">Streak</span>
                        <div className="streak-bar-wrap">
                          <div
                            className="streak-bar-fill"
                            style={{ width: `${streakPercent}%` }}
                          />
                        </div>
                        <span className="streak-count">
                          {heldPowerUp ? "READY" : `${cleanStreak}/${STREAK_TARGET}`}
                        </span>
                        {isFogged && (
                          <span className="badge fog">
                            🌫️ FOG {(myRacer.debuffRemainingMs / 1000).toFixed(1)}s
                          </span>
                        )}
                        {isMirrored && (
                          <span className="badge mirror">
                            🪞 MIRROR {(myRacer.debuffRemainingMs / 1000).toFixed(1)}s
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        className={`powerup-btn ${heldPowerUp ? "ready" : ""}`}
                        onClick={handleUsePowerUp}
                        disabled={!heldPowerUp || localFinished}
                      >
                        {powerUpInfo
                          ? `${powerUpInfo.icon} Plant ${powerUpInfo.label} [Tab]`
                          : "12 Clean Words → Trap"}
                      </button>
                    </div>
                  )}

                  {hasArmedTrap && (
                    <div className="trap-fuse-banner">
                      <span>
                        💣 {myRacer.armedTrapType} TRAP ARMED 2 WORDS AHEAD — PASS IT BEFORE DETONATION FOR A SPEED DODGE!
                      </span>
                      <span>{(myRacer.armedTrapFuseMs / 1000).toFixed(1)}s</span>
                    </div>
                  )}

                  {isDetoured && (
                    <div className="detour-banner">
                      <div>
                        <strong>🚧 DETOUR GATE ACTIVE!</strong> Type the override word to unlock the track:
                      </div>
                      <span className="detour-word-pill">{activeDetourWord}</span>
                    </div>
                  )}

                  {sabotageFeed.length > 0 && (
                    <div className="sabotage-feed">
                      {sabotageFeed.map((item) => (
                        <div key={item.id} className={`feed-item ${item.kind}`}>
                          {item.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    style={{
                      color: "#94a3b8",
                      fontSize: "0.85rem",
                      marginBottom: "10px",
                    }}
                  >
                    Passage: <strong>{passage.title}</strong> ({words.length} tokens)
                  </div>

                  <div
                    className={`passage-stage ${isFogged ? "fogged" : ""} ${
                      isMirrored ? "mirrored" : ""
                    }`}
                    onClick={() => inputRef.current?.focus()}
                  >
                    {isCodeMode ? (
                      <div className="code-editor-box">
                        {codeLines.map((line) => {
                          const hasActive = line.tokens.some(
                            (t) => t.wordIndex === currentWordIndex
                          );
                          return (
                            <div
                              key={line.lineNum}
                              className={`code-line ${hasActive ? "active-line" : ""}`}
                            >
                              <span className="line-num">{line.lineNum}</span>
                              {line.indent && (
                                <span className="code-indent">{line.indent}</span>
                              )}
                              <span>
                                {line.tokens.map((tok) => {
                                  let cls = "word upcoming";
                                  if (tok.wordIndex < currentWordIndex) cls = "word done";
                                  else if (tok.wordIndex === currentWordIndex) {
                                    cls = !isDetoured && isCurrentInputWrong
                                      ? "word active wrong"
                                      : "word active";
                                  }
                                  if (
                                    hasArmedTrap &&
                                    tok.wordIndex === myRacer.armedTrapWordIndex
                                  ) {
                                    cls += " trapped-word";
                                  }
                                  const showEnter =
                                    tok.wordIndex === currentWordIndex &&
                                    lineEndIndices.has(tok.wordIndex);
                                  return (
                                    <span key={tok.wordIndex} className={cls}>
                                      {tok.text}
                                      {showEnter && (
                                        <span className="enter-hint">↵</span>
                                      )}
                                      {renderWordUnderlines(tok.wordIndex)}
                                    </span>
                                  );
                                })}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="passage-box">
                        {words.map((word, idx) => {
                          let cls = "word upcoming";
                          if (idx < currentWordIndex) cls = "word done";
                          else if (idx === currentWordIndex) {
                            cls = !isDetoured && isCurrentInputWrong
                              ? "word active wrong"
                              : "word active";
                          }
                          if (hasArmedTrap && idx === myRacer.armedTrapWordIndex) {
                            cls += " trapped-word";
                          }
                          return (
                            <span key={idx} className={cls}>
                              {word}
                              {renderWordUnderlines(idx)}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <input
                    ref={inputRef}
                    className={`typing-input ${isCurrentInputWrong ? "wrong" : ""} ${
                      isDetoured ? "detour" : ""
                    }`}
                    value={typedValue}
                    onChange={handleTypingChange}
                    onKeyDown={handleTypingKeyDown}
                    onPaste={(e) => e.preventDefault()}
                    disabled={phase !== "RACING" || localFinished}
                    placeholder={
                      phase === "WAITING"
                        ? publicRoom
                          ? "Matchmaking scan in progress..."
                          : "Hit Start Race to unlock typing..."
                        : phase === "COUNTDOWN"
                        ? "Get ready — cursor will auto-focus on GO!"
                        : localFinished
                        ? "Finished!"
                        : isDetoured
                        ? `DETOUR! Type "${activeDetourWord}" to unlock...`
                        : isCodeMode
                        ? "Type token (spaces optional around operators & brackets; Enter at ↵)..."
                        : "Type the highlighted word and press Space..."
                    }
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />

                  {isCodeMode && (
                    <div className="typing-hint">
                      Auto-indent + flexible spacing active: `if(`, `while(`, `n%2==0`, and `total+=n` all work with or without spaces; hit <strong>Enter</strong> (or <strong>Space</strong>) at <strong>↵</strong>.
                    </div>
                  )}
                </div>
              )}

            {phase === "FINISHED" && (
              <>
                <div className="card">
                  <div className="results-header">
                    <h2 style={{ color: "#4ade80" }}>Race Complete</h2>
                    {raceStillRunning && (
                      <span className="badge live-dot">
                        ● Live — Racers Still Finishing
                      </span>
                    )}
                  </div>

                  {myRacer?.flagged && (
                    <div className="error-banner">
                      Anti-cheat flagged an impossible speed spike on this run — it was excluded from the Global Leaderboard and Record Ghosts.
                    </div>
                  )}

                  <table className="results-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Racer</th>
                        <th>Type</th>
                        <th>WPM</th>
                        <th>Accuracy</th>
                        <th>Status / Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {racers.map((r) => {
                        const av = getAvatar(r.avatarId);
                        const pct = Math.round((r.progress || 0) * 100);
                        return (
                          <tr key={r.id}>
                            <td>#{r.rank}</td>
                            <td>
                              <span style={{ marginRight: "6px" }}>{av.icon}</span>
                              {r.displayName} {r.id === playerId ? "(You)" : ""}{" "}
                              {r.clutchDodges > 0 && (
                                <span className="badge dodge-badge">
                                  ⚡ {r.clutchDodges} {r.clutchDodges === 1 ? "Dodge" : "Dodges"}
                                </span>
                              )}{" "}
                              {r.flagged && (
                                <span className="badge flagged">⚠️ FLAGGED</span>
                              )}
                            </td>
                            <td>{r.type}</td>
                            <td>{r.wpm} WPM</td>
                            <td>{r.accuracy}%</td>
                            <td>
                              {r.finishTimeMs ? (
                                `${(r.finishTimeMs / 1000).toFixed(2)}s`
                              ) : raceStillRunning ? (
                                <span className="live-progress-cell">
                                  <span className="mini-progress-bar">
                                    <span
                                      className="mini-progress-fill"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </span>
                                  <span>{pct}%</span>
                                </span>
                              ) : (
                                `${pct}% (Unfinished)`
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div style={{ marginTop: "16px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    {passage && !isCustomPassage && (
                      <>
                        <button
                          className="ghost-btn"
                          onClick={() =>
                            handleGhostChallenge(passage.id, passage.mode, false, "RECORD")
                          }
                        >
                          👻 Rematch Record Ghost
                        </button>
                        <button
                          className="ghost-pb-btn"
                          onClick={() =>
                            handleGhostChallenge(passage.id, passage.mode, false, "PB")
                          }
                        >
                          ⚡ Race My PB Ghost
                        </button>
                      </>
                    )}
                    <button onClick={handleBackToLobby}>Back to Lobby</button>
                  </div>
                </div>

                <PostRaceTelemetry
                  telemetry={telemetry}
                  lobbyChokePoint={lobbyChokePoint}
                />
              </>
            )}
          </main>

          <RaceMinimap trackId={trackId} racers={racers} playerId={playerId} />
        </div>
      )}
    </div>
  );
}