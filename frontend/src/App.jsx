import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AuthModal from "./components/AuthModal";
import KeyboardHeatmap, { normalizeKeyForHeatmap } from "./components/KeyboardHeatmap";
import LeaderboardCard from "./components/LeaderboardCard";
import LobbySetupCard from "./components/LobbySetupCard";
import PostRaceTelemetry from "./components/PostRaceTelemetry";
import RaceHeader from "./components/RaceHeader";
import RaceMinimap from "./components/RaceMinimap";
import RaceResultsCard from "./components/RaceResultsCard";
import RaceTrack from "./components/RaceTrack";
import TypingArena from "./components/TypingArena";
import { getAvatar } from "./data/avatars";
import { API_BASE, WS_URL } from "./config";
import {
  isSfxMuted,
  playClutchDodge,
  playCountdownTick,
  playRaceFinish,
  playRaceGo,
  playTrapArmed,
  playTrapHit,
  playTrapReady,
  toggleSfxMute,
} from "./utils/sound";
import {
  AUTH_TOKEN_KEY,
  MAX_CUSTOM_CHARS,
  POWERUP_META,
  STREAK_TARGET,
  buildCodeLines,
  canSkipSpaceAfter,
  clearReconnectSession,
  formatSabotageMessage,
  loadReconnectSession,
  saveReconnectSession,
} from "./utils/raceHelpers";

export default function App() {
  const wsRef = useRef(null);
  const passageRef = useRef(null);
  const inputRef = useRef(null);
  const playerIdRef = useRef("");
  const raceStartClientMsRef = useRef(0);
  const wordTyposRef = useRef(0);
  const secondBucketsRef = useRef([]);
  const wordMaxCorrectLenRef = useRef(0);
  const keyStatsRef = useRef({});
  const prevHeldPowerUpRef = useRef(null);
  const shortcutsRef = useRef({});

  const [sfxMuted, setSfxMuted] = useState(() => isSfxMuted());
  const [keyStats, setKeyStats] = useState(null);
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
  const [mode, setMode] = useState("QUOTES");
  const [lobbySabotage, setLobbySabotage] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  // Dynamic passages, daily challenge & custom passage state
  const [passages, setPassages] = useState([]);
  const [dailyChallenge, setDailyChallenge] = useState(null);
  const [dailyCompleted, setDailyCompleted] = useState(false);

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

  // Fetch today's UTC Daily Challenge metadata for the lobby card
  useEffect(() => {
    if (!connected || phase !== "LOBBY") return;
    let cancelled = false;
    fetch(`${API_BASE}/api/stats/daily-challenge`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setDailyChallenge(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [connected, phase]);

  useEffect(() => {
    passageRef.current = passage;
  }, [passage]);

  useEffect(() => {
    if (!dailyChallenge?.utcDate) return;
    setDailyCompleted(
      localStorage.getItem(`cot_daily_done_${dailyChallenge.utcDate}`) === "1"
    );
  }, [dailyChallenge]);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const lbUrl =
        lbFilter === "DAILY"
          ? `${API_BASE}/api/stats/leaderboard/daily`
          : `${API_BASE}/api/stats/leaderboard?mode=${encodeURIComponent(lbFilter)}`;
      const lbRes = await fetch(lbUrl);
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
        setError(`Cannot connect to backend at ${WS_URL}`);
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
          secondBucketsRef.current = [];
          wordMaxCorrectLenRef.current = 0;
          keyStatsRef.current = {};
          setKeyStats(null);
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
          playCountdownTick();
          setPhase("COUNTDOWN");
          break;

        case "RACE_STARTED":
          raceStartClientMsRef.current = Date.now();
          wordTyposRef.current = 0;
          secondBucketsRef.current = [];
          wordMaxCorrectLenRef.current = 0;
          keyStatsRef.current = {};
          setKeyStats(null);
          setMatchmaking(null);
          setCountdown(null);
          setRaceStillRunning(true);
          playRaceGo();
          setPhase("RACING");
          break;

        case "TICK_SNAPSHOT":
          setElapsedMs(payload.elapsedMs || 0);
          setRacers(payload.racers || []);
          break;

        case "SABOTAGE_EVENT": {
          const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const formatted = formatSabotageMessage(payload);
          if (payload.status === "ARMED") playTrapArmed();
          else if (payload.status === "DODGED") playClutchDodge();
          else playTrapHit();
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
            setKeyStats({ ...keyStatsRef.current });
            playRaceFinish();
            if (passageRef.current?.mode === "DAILY") {
              const todayUtc = new Date().toISOString().slice(0, 10);
              localStorage.setItem(`cot_daily_done_${todayUtc}`, "1");
              setDailyCompleted(true);
            }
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
          setKeyStats((prev) => prev || { ...keyStatsRef.current });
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

  useEffect(() => {
    if (phase === "RACING" && heldPowerUp && !prevHeldPowerUpRef.current) {
      playTrapReady();
    }
    prevHeldPowerUpRef.current = heldPowerUp;
  }, [phase, heldPowerUp]);

  useEffect(() => {
    if (isDetoured) {
      setTypedValue("");
    }
  }, [isDetoured, activeDetourWord]);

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

  function handlePlayDailyChallenge() {
    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode: "DAILY",
      sabotageEnabled: false,
      passageId: dailyChallenge?.id ?? null,
      spawnRecordGhost: false,
      ghostType: null,
      customTitle: null,
      customContent: null,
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

  function handleGhostRunChallenge(ghostRunId, targetMode, sabotageOn = false) {
    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode: targetMode || mode,
      sabotageEnabled: Boolean(sabotageOn),
      passageId: null,
      ghostRunId,
      spawnRecordGhost: false,
      ghostType: null,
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
    keyStatsRef.current = {};
    setKeyStats(null);
    setTypedValue("");
    setCurrentWordIndex(0);
    setLocalFinished(false);
    setError("");
    setInfoBanner("");
  }

  function handlePlayAgain() {
    if (!connected || !passage) return;
    setError("");

    const isDaily = passage.mode === "DAILY" || passage.id <= -20000000;
    const isCustom = passage.id === 0;

    if (publicRoom) {
      sendEvent("QUICK_PLAY", {
        displayName: displayName.trim(),
        avatarId,
        mode: passage.mode,
        sabotageEnabled: roomSabotage,
        authToken: authToken || null,
      });
      return;
    }

    if (isDaily) {
      handlePlayDailyChallenge();
      return;
    }

    if (isCustom) {
      sendEvent("CREATE_ROOM", {
        displayName: displayName.trim(),
        avatarId,
        mode: passage.mode,
        sabotageEnabled: roomSabotage,
        passageId: null,
        spawnRecordGhost: false,
        ghostType: null,
        customTitle: passage.title,
        customContent: passage.content,
        authToken: authToken || null,
      });
      return;
    }

    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode: passage.mode,
      sabotageEnabled: roomSabotage,
      passageId: null,
      spawnRecordGhost: false,
      ghostType: null,
      customTitle: null,
      customContent: null,
      authToken: authToken || null,
    });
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

  function recordKeyOutcome(expectedChar, isHit) {
    const key = normalizeKeyForHeatmap(expectedChar);
    if (!key) return;
    const prev = keyStatsRef.current[key] || { hits: 0, misses: 0 };
    keyStatsRef.current[key] = {
      hits: prev.hits + (isHit ? 1 : 0),
      misses: prev.misses + (isHit ? 0 : 1),
    };
  }

  function handleTypingChange(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    let nextValue = e.target.value;

    if (isDetoured) {
      if (nextValue === activeDetourWord || nextValue === `${activeDetourWord} `) {
        sendEvent("CLEAR_DETOUR", { word: activeDetourWord });
        setTypedValue("");
        return;
      }
      setTypedValue(nextValue);
      return;
    }

    if (nextValue.length === typedValue.length + 1) {
      const targetBefore = words[currentWordIndex] || "";
      if (targetBefore.startsWith(typedValue)) {
        const typedChar = nextValue[nextValue.length - 1];
        if (typedValue.length < targetBefore.length) {
          const expectedChar = targetBefore[typedValue.length];
          recordKeyOutcome(expectedChar, typedChar === expectedChar);
        } else if (typedChar === " ") {
          recordKeyOutcome(" ", true);
        } else if (
          canSkipSpaceAfter(passage, lineEndIndices, currentWordIndex) &&
          (words[currentWordIndex + 1] || "").startsWith(typedChar)
        ) {
          recordKeyOutcome(typedChar, true);
        } else {
          recordKeyOutcome(" ", false);
        }
      }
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

  const isHost = playerId && playerId === hostId;
  const isCodeMode = passage?.mode === "CODE";
  const isCustomPassage = Boolean(passage && passage.id === 0);
  const isDailyPassage = Boolean(
    passage && (passage.mode === "DAILY" || passage.id <= -20000000)
  );
  const canSpawnPassageGhost = Boolean(
    passage && (passage.id > 0 || isDailyPassage)
  );
  const powerUpInfo = heldPowerUp ? POWERUP_META[heldPowerUp] : null;
  const hasRecordGhost = racers.some((r) => r.id.startsWith("ghost_rec_"));
  const hasPbGhost = racers.some((r) => r.id.startsWith("ghost_pb_"));
  const myAvatar = getAvatar(avatarId);
  const streakPercent = heldPowerUp
    ? 100
    : Math.min(100, Math.round((cleanStreak / STREAK_TARGET) * 100));

  shortcutsRef.current = {
    authModalOpen,
    phase,
    isHost,
    publicRoom,
    connected,
    closeAuth: () => setAuthModalOpen(false),
    startRace: handleStartRace,
    playAgain: handlePlayAgain,
    backToLobby: handleBackToLobby,
  };

  useEffect(() => {
    function onGlobalKeyDown(e) {
      const s = shortcutsRef.current;

      if (e.key === "Escape") {
        if (s.authModalOpen) {
          e.preventDefault();
          s.closeAuth();
          return;
        }
        if (s.phase === "WAITING" || s.phase === "FINISHED") {
          e.preventDefault();
          s.backToLobby();
        }
        return;
      }

      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target?.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON"
        ) {
          return;
        }
        if (!s.connected || s.authModalOpen) return;

        if (s.phase === "WAITING" && !s.publicRoom && s.isHost) {
          e.preventDefault();
          s.startRace();
        } else if (s.phase === "FINISHED") {
          e.preventDefault();
          s.playAgain();
        }
      }
    }

    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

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

          <button
            type="button"
            className="mini-btn"
            onClick={() => setSfxMuted(toggleSfxMute())}
            title={sfxMuted ? "Unmute Arcade SFX" : "Mute Arcade SFX"}
          >
            {sfxMuted ? "🔇 SFX Off" : "🔊 SFX On"}
          </button>

          <div className={`status-pill ${connected ? "online" : "offline"}`}>
            {connected ? "● Server Online" : "● Disconnected"}
          </div>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}
      {infoBanner && <div className="info-banner">{infoBanner}</div>}

      {authModalOpen && (
        <AuthModal
          authTab={authTab}
          setAuthTab={setAuthTab}
          authIdentifier={authIdentifier}
          setAuthIdentifier={setAuthIdentifier}
          authUsername={authUsername}
          setAuthUsername={setAuthUsername}
          authEmail={authEmail}
          setAuthEmail={setAuthEmail}
          authPassword={authPassword}
          setAuthPassword={setAuthPassword}
          authError={authError}
          setAuthError={setAuthError}
          authBusy={authBusy}
          onClose={() => setAuthModalOpen(false)}
          onSubmit={handleAuthSubmit}
        />
      )}

      {phase === "LOBBY" && (
        <>
          <LobbySetupCard
            authUser={authUser}
            displayName={displayName}
            setDisplayName={setDisplayName}
            mode={mode}
            onModeChange={handleModeChange}
            lobbySabotage={lobbySabotage}
            setLobbySabotage={setLobbySabotage}
            avatarId={avatarId}
            onSelectAvatar={handleSelectAvatar}
            connected={connected}
            onQuickPlay={handleQuickPlay}
            dailyChallenge={dailyChallenge}
            dailyCompleted={dailyCompleted}
            onPlayDailyChallenge={handlePlayDailyChallenge}
            passages={passages}
            selectedPassageChoice={selectedPassageChoice}
            setSelectedPassageChoice={setSelectedPassageChoice}
            customTitle={customTitle}
            setCustomTitle={setCustomTitle}
            customContent={customContent}
            setCustomContent={setCustomContent}
            onCustomTextareaKeyDown={handleCustomTextareaKeyDown}
            onCreateRoom={handleCreateRoom}
            joinCode={joinCode}
            setJoinCode={setJoinCode}
            onJoinRoom={handleJoinRoom}
          />

          <LeaderboardCard
            statsTab={statsTab}
            setStatsTab={setStatsTab}
            lbFilter={lbFilter}
            setLbFilter={setLbFilter}
            leaderboard={leaderboard}
            playerProfile={playerProfile}
            statsLoading={statsLoading}
            connected={connected}
            displayName={displayName}
            authUser={authUser}
            onRefresh={fetchStats}
            onGhostRunChallenge={handleGhostRunChallenge}
          />
        </>
      )}

      {phase !== "LOBBY" && (
        <div className="race-layout">
          <main>
            <RaceHeader
              phase={phase}
              publicRoom={publicRoom}
              matchmaking={matchmaking}
              roomCode={roomCode}
              copied={copied}
              onCopyCode={handleCopyCode}
              passage={passage}
              isCustomPassage={isCustomPassage}
              canSpawnPassageGhost={canSpawnPassageGhost}
              roomSabotage={roomSabotage}
              elapsedMs={elapsedMs}
              isHost={isHost}
              racersCount={racers.length}
              hasRecordGhost={hasRecordGhost}
              hasPbGhost={hasPbGhost}
              onStartRace={handleStartRace}
              onLeave={handleBackToLobby}
              onAddBot={handleAddBot}
              onAddGhost={handleAddGhost}
            />

            {phase !== "FINISHED" && (
              <RaceTrack
                racers={racers}
                playerId={playerId}
                hostId={hostId}
                publicRoom={publicRoom}
              />
            )}

            {phase === "COUNTDOWN" && (
              <div className="card countdown-box">Starting in {countdown}...</div>
            )}

            {(phase === "WAITING" || phase === "COUNTDOWN" || phase === "RACING") &&
              passage && (
                <TypingArena
                  phase={phase}
                  publicRoom={publicRoom}
                  roomSabotage={roomSabotage}
                  passage={passage}
                  words={words}
                  isCodeMode={isCodeMode}
                  codeLines={codeLines}
                  lineEndIndices={lineEndIndices}
                  currentWordIndex={currentWordIndex}
                  typedValue={typedValue}
                  localFinished={localFinished}
                  isCurrentInputWrong={isCurrentInputWrong}
                  myRacer={myRacer}
                  isFogged={isFogged}
                  isMirrored={isMirrored}
                  isDetoured={isDetoured}
                  activeDetourWord={activeDetourWord}
                  hasArmedTrap={hasArmedTrap}
                  heldPowerUp={heldPowerUp}
                  powerUpInfo={powerUpInfo}
                  cleanStreak={cleanStreak}
                  streakPercent={streakPercent}
                  sabotageFeed={sabotageFeed}
                  wordMarkersMap={wordMarkersMap}
                  inputRef={inputRef}
                  onUsePowerUp={handleUsePowerUp}
                  onTypingChange={handleTypingChange}
                  onTypingKeyDown={handleTypingKeyDown}
                />
              )}

            {phase === "FINISHED" && (
              <>
                <RaceResultsCard
                  racers={racers}
                  playerId={playerId}
                  myRacer={myRacer}
                  raceStillRunning={raceStillRunning}
                  passage={passage}
                  canSpawnPassageGhost={canSpawnPassageGhost}
                  onPlayAgain={handlePlayAgain}
                  onGhostChallenge={handleGhostChallenge}
                  onBackToLobby={handleBackToLobby}
                />

                <PostRaceTelemetry
                  telemetry={telemetry}
                  lobbyChokePoint={lobbyChokePoint}
                />

                <KeyboardHeatmap keyStats={keyStats} />
              </>
            )}
          </main>

          <RaceMinimap trackId={trackId} racers={racers} playerId={playerId} />
        </div>
      )}
    </div>
  );
}
