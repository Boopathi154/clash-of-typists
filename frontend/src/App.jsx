import { useEffect, useMemo, useRef, useState } from "react";
import RaceMinimap from "./components/RaceMinimap";
import { PLAYER_AVATARS, getAvatar } from "./data/avatars";

const WS_URL = "ws://localhost:8080/ws/race";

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

  // Remove the very last word of the passage from line-end Enter checks (completes on exact match)
  if (cursor > 0) {
    lineEndIndices.delete(cursor - 1);
  }

  return { lines, lineEndIndices };
}

export default function App() {
  const wsRef = useRef(null);
  const inputRef = useRef(null);
  const raceStartClientMsRef = useRef(0);
  const wordTyposRef = useRef(0);

  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  // Lobby form state
  const [displayName, setDisplayName] = useState(
    () => `Racer_${Math.floor(100 + Math.random() * 900)}`
  );
  const [avatarId, setAvatarId] = useState("avatar_01");
  const [mode, setMode] = useState("ENGLISH");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  // Room & race state
  const [phase, setPhase] = useState("LOBBY"); // LOBBY | WAITING | COUNTDOWN | RACING | FINISHED
  const [roomCode, setRoomCode] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [hostId, setHostId] = useState("");
  const [trackId, setTrackId] = useState(1);
  const [publicRoom, setPublicRoom] = useState(false);
  const [matchmaking, setMatchmaking] = useState(null);
  const [passage, setPassage] = useState(null);
  const [racers, setRacers] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Typing state
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [typedValue, setTypedValue] = useState("");
  const [localFinished, setLocalFinished] = useState(false);

  const { lines: codeLines, lineEndIndices } = useMemo(
    () => buildCodeLines(passage),
    [passage]
  );

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current === ws) {
        setConnected(true);
        setError("");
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
        case "ROOM_JOINED":
          setError("");
          setRoomCode(payload.roomCode);
          setPlayerId(payload.playerId);
          setHostId(payload.hostId);
          setTrackId(payload.trackId || 1);
          setPublicRoom(Boolean(payload.publicRoom));
          setMatchmaking(null);
          setPassage(payload.passage);
          setRacers(payload.racers || []);
          setCurrentWordIndex(0);
          setTypedValue("");
          setLocalFinished(false);
          setCountdown(null);
          setElapsedMs(0);
          wordTyposRef.current = 0;
          setPhase("WAITING");
          break;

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
          setMatchmaking(null);
          setCountdown(null);
          setPhase("RACING");
          setTimeout(() => inputRef.current?.focus(), 0);
          break;

        case "TICK_SNAPSHOT":
          setElapsedMs(payload.elapsedMs || 0);
          setRacers(payload.racers || []);
          break;

        case "RACE_FINISHED":
          setMatchmaking(null);
          setRacers(payload.results || []);
          setPhase("FINISHED");
          break;

        case "ERROR":
          setError(payload.message || "Unexpected server error");
          break;

        default:
          break;
      }
    };

    return () => {
      ws.close();
    };
  }, []);

  function sendEvent(type, payload = {}) {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("WebSocket is not connected. Is Spring Boot running?");
      return;
    }
    ws.send(JSON.stringify({ type, payload }));
  }

  function handleQuickPlay() {
    setError("");
    sendEvent("QUICK_PLAY", {
      displayName: displayName.trim(),
      avatarId,
      mode,
      sabotageEnabled: false,
    });
  }

  function handleCreateRoom() {
    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId,
      mode,
      sabotageEnabled: false,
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
    });
  }

  function handleAddBot(personality) {
    sendEvent("ADD_BOT", { personality });
  }

  function handleStartRace() {
    sendEvent("START_RACE", { roomCode });
  }

  function handleCopyCode() {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function handleBackToLobby() {
    if (connected && roomCode) {
      sendEvent("LEAVE_ROOM", {});
    }
    setPhase("LOBBY");
    setRoomCode("");
    setPublicRoom(false);
    setMatchmaking(null);
    setPassage(null);
    setRacers([]);
    setTypedValue("");
    setCurrentWordIndex(0);
    setLocalFinished(false);
    setError("");
  }

  function completeCurrentWord() {
    const words = passage.words;
    const isLastWord = currentWordIndex === words.length - 1;

    sendEvent("WORD_CHECKPOINT", {
      wordIndex: currentWordIndex,
      elapsedMs: Math.max(1, Date.now() - raceStartClientMsRef.current),
      typos: wordTyposRef.current,
    });

    wordTyposRef.current = 0;
    setTypedValue("");

    if (isLastWord) {
      setCurrentWordIndex(words.length);
      setLocalFinished(true);
    } else {
      setCurrentWordIndex((idx) => idx + 1);
    }
  }

  function handleTypingKeyDown(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    // In Code Mode, pressing Enter at the end of a line completes the token and auto-indents to the next line
    if (
      e.key === "Enter" &&
      passage.mode === "CODE" &&
      lineEndIndices.has(currentWordIndex)
    ) {
      e.preventDefault();
      const targetWord = passage.words[currentWordIndex];
      if (typedValue === targetWord) {
        completeCurrentWord();
      } else {
        wordTyposRef.current += 1;
      }
    }
  }

  function handleTypingChange(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    const nextValue = e.target.value;
    const words = passage.words;
    const targetWord = words[currentWordIndex];
    const isLastWord = currentWordIndex === words.length - 1;

    if (nextValue.length > typedValue.length) {
      const validWithSpace = !isLastWord && nextValue === `${targetWord} `;
      if (!targetWord.startsWith(nextValue) && !validWithSpace) {
        wordTyposRef.current += 1;
      }
    }

    const completed = isLastWord
      ? nextValue === targetWord
      : nextValue === `${targetWord} `;

    if (completed) {
      completeCurrentWord();
      return;
    }

    setTypedValue(nextValue);
  }

  const words = passage?.words || [];
  const activeWord = words[currentWordIndex] || "";
  const isCurrentInputWrong =
    typedValue.length > 0 && !activeWord.startsWith(typedValue);
  const isHost = playerId && playerId === hostId;
  const isCodeMode = passage?.mode === "CODE";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Clash of Typists</div>
        <div className={`status-pill ${connected ? "online" : "offline"}`}>
          {connected ? "● Server Online" : "● Disconnected"}
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}

      {phase === "LOBBY" && (
        <div className="card">
          <div className="field-row">
            <div className="field">
              <label>Display Name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={24}
                placeholder="Your racer name"
              />
            </div>
            <div className="field">
              <label>Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="ENGLISH">English Passage</option>
                <option value="CODE">Developer Code Mode (Auto-Indent)</option>
              </select>
            </div>
          </div>

          <div className="avatar-picker">
            <span className="avatar-picker-label">Choose Racer Avatar</span>
            <div className="avatar-grid">
              {PLAYER_AVATARS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  className={`avatar-option ${avatarId === av.id ? "selected" : ""}`}
                  onClick={() => setAvatarId(av.id)}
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
                Scans 5 seconds for live racers in {mode} mode, then auto-fills empty seats with AI bots up to 4 racers.
              </p>
            </div>
            <button className="accent" onClick={handleQuickPlay} disabled={!connected}>
              Quick Play
            </button>
          </div>

          <div className="actions-grid">
            <div className="subcard">
              <h3>Host a Private Room</h3>
              <p style={{ color: "#94a3b8", fontSize: "0.88rem" }}>
                Invite friends with a 6-letter code or add custom AI bots manually.
              </p>
              <button onClick={handleCreateRoom} disabled={!connected}>
                Create Private Room
              </button>
            </div>

            <div className="subcard">
              <h3>Join Existing Room</h3>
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
                  {publicRoom && <span className="badge public">QUICK PLAY</span>}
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
                    Add AI Bot ({racers.length}/6):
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
                </div>
              )}
            </div>

            <div className="card">
              <div className="track-list">
                {racers.map((r) => {
                  const av = getAvatar(r.avatarId);
                  const isMe = r.id === playerId;
                  const isBot = r.type === "BOT";
                  return (
                    <div
                      key={r.id}
                      className={`racer-row ${isMe ? "me" : ""} ${isBot ? "bot" : ""}`}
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
                          {!publicRoom && r.id === hostId && (
                            <span className="badge">HOST</span>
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

            {phase === "COUNTDOWN" && (
              <div className="card countdown-box">Starting in {countdown}...</div>
            )}

            {(phase === "WAITING" || phase === "RACING") && passage && (
              <div className="card">
                <div
                  style={{
                    color: "#94a3b8",
                    fontSize: "0.85rem",
                    marginBottom: "10px",
                  }}
                >
                  Passage: <strong>{passage.title}</strong> ({words.length} tokens)
                </div>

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
                                cls = isCurrentInputWrong
                                  ? "word active wrong"
                                  : "word active";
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
                        cls = isCurrentInputWrong
                          ? "word active wrong"
                          : "word active";
                      }
                      return (
                        <span key={idx} className={cls}>
                          {word}
                        </span>
                      );
                    })}
                  </div>
                )}

                <input
                  ref={inputRef}
                  className={`typing-input ${isCurrentInputWrong ? "wrong" : ""}`}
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
                      : localFinished
                      ? "Finished! Waiting for other racers..."
                      : isCodeMode
                      ? "Type the highlighted token (Enter or Space at ↵ auto-indents)..."
                      : "Type the highlighted word and press Space..."
                  }
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />

                {isCodeMode && (
                  <div className="typing-hint">
                    Auto-indent active: leading spaces are skipped automatically—hit{" "}
                    <strong>Enter</strong> (or <strong>Space</strong>) when you see{" "}
                    <strong>↵</strong>.
                  </div>
                )}
              </div>
            )}

            {phase === "FINISHED" && (
              <div className="card">
                <h2 style={{ marginBottom: "12px", color: "#4ade80" }}>
                  Race Complete
                </h2>
                <table className="results-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Racer</th>
                      <th>Type</th>
                      <th>WPM</th>
                      <th>Accuracy</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {racers.map((r) => {
                      const av = getAvatar(r.avatarId);
                      return (
                        <tr key={r.id}>
                          <td>#{r.rank}</td>
                          <td>
                            <span style={{ marginRight: "6px" }}>{av.icon}</span>
                            {r.displayName} {r.id === playerId ? "(You)" : ""}
                          </td>
                          <td>{r.type}</td>
                          <td>{r.wpm} WPM</td>
                          <td>{r.accuracy}%</td>
                          <td>
                            {r.finishTimeMs
                              ? `${(r.finishTimeMs / 1000).toFixed(2)}s`
                              : "DNF"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div style={{ marginTop: "16px", display: "flex", gap: "10px" }}>
                  <button onClick={handleBackToLobby}>Back to Lobby</button>
                </div>
              </div>
            )}
          </main>

          <RaceMinimap trackId={trackId} racers={racers} playerId={playerId} />
        </div>
      )}
    </div>
  );
}