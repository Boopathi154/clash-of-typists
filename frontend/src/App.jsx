import { useEffect, useRef, useState } from "react";

const WS_URL = "ws://localhost:8080/ws/race";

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
  const [mode, setMode] = useState("ENGLISH");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);

  // Room & race state
  const [phase, setPhase] = useState("LOBBY"); // LOBBY | WAITING | COUNTDOWN | RACING | FINISHED
  const [roomCode, setRoomCode] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [hostId, setHostId] = useState("");
  const [passage, setPassage] = useState(null);
  const [racers, setRacers] = useState([]);
  const [countdown, setCountdown] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Typing state
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [typedValue, setTypedValue] = useState("");
  const [localFinished, setLocalFinished] = useState(false);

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

        case "COUNTDOWN":
          setCountdown(payload.secondsLeft);
          setPhase("COUNTDOWN");
          break;

        case "RACE_STARTED":
          raceStartClientMsRef.current = Date.now();
          setCountdown(null);
          setPhase("RACING");
          setTimeout(() => inputRef.current?.focus(), 0);
          break;

        case "TICK_SNAPSHOT":
          setElapsedMs(payload.elapsedMs || 0);
          setRacers(payload.racers || []);
          break;

        case "RACE_FINISHED":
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

  function handleCreateRoom() {
    setError("");
    sendEvent("CREATE_ROOM", {
      displayName: displayName.trim(),
      avatarId: "avatar_01",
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
      avatarId: "avatar_02",
    });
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
    setPhase("LOBBY");
    setRoomCode("");
    setPassage(null);
    setRacers([]);
    setTypedValue("");
    setCurrentWordIndex(0);
    setLocalFinished(false);
    setError("");
  }

  function handleTypingChange(e) {
    if (phase !== "RACING" || localFinished || !passage) return;

    const nextValue = e.target.value;
    const words = passage.words;
    const targetWord = words[currentWordIndex];
    const isLastWord = currentWordIndex === words.length - 1;

    // Count typo whenever a newly typed character breaks prefix match
    if (nextValue.length > typedValue.length) {
      const validWithSpace = !isLastWord && nextValue === `${targetWord} `;
      if (!targetWord.startsWith(nextValue) && !validWithSpace) {
        wordTyposRef.current += 1;
      }
    }

    // Complete word on space (or exact match for the very last word)
    const completed = isLastWord
      ? nextValue === targetWord
      : nextValue === `${targetWord} `;

    if (completed) {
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
      return;
    }

    setTypedValue(nextValue);
  }

  const words = passage?.words || [];
  const activeWord = words[currentWordIndex] || "";
  const isCurrentInputWrong =
    typedValue.length > 0 && !activeWord.startsWith(typedValue);
  const isHost = playerId && playerId === hostId;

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
              <label>Mode (for new room)</label>
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="ENGLISH">English Passage</option>
                <option value="CODE">Developer Code Mode</option>
              </select>
            </div>
          </div>

          <div className="actions-grid">
            <div className="subcard">
              <h3>Host a Private Room</h3>
              <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>
                Create a lobby and share the 6-letter code with another tab or friend.
              </p>
              <button onClick={handleCreateRoom} disabled={!connected}>
                Create Room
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
        <>
          <div className="card">
            <div className="room-header">
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span className="room-code">{roomCode}</span>
                <button className="secondary" onClick={handleCopyCode}>
                  {copied ? "Copied!" : "Copy Code"}
                </button>
                <span className="badge">{passage?.mode}</span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                {phase === "RACING" && (
                  <span className="racer-stats">
                    {(elapsedMs / 1000).toFixed(1)}s
                  </span>
                )}
                {phase === "WAITING" && isHost && (
                  <button className="success" onClick={handleStartRace}>
                    Start Race
                  </button>
                )}
                {phase === "WAITING" && !isHost && (
                  <span style={{ color: "#94a3b8", fontSize: "0.9rem" }}>
                    Waiting for host to start...
                  </span>
                )}
                <button className="secondary" onClick={handleBackToLobby}>
                  Leave
                </button>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="track-list">
              {racers.map((r) => (
                <div
                  key={r.id}
                  className={`racer-row ${r.id === playerId ? "me" : ""}`}
                >
                  <div className="racer-meta">
                    <div className="racer-name">
                      <span>#{r.rank}</span>
                      <span>{r.displayName}</span>
                      {r.id === playerId && <span className="badge">YOU</span>}
                      {r.id === hostId && <span className="badge">HOST</span>}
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
              ))}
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
                Passage: <strong>{passage.title}</strong> ({words.length} words)
              </div>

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

              <input
                ref={inputRef}
                className={`typing-input ${isCurrentInputWrong ? "wrong" : ""}`}
                value={typedValue}
                onChange={handleTypingChange}
                onPaste={(e) => e.preventDefault()}
                disabled={phase !== "RACING" || localFinished}
                placeholder={
                  phase === "WAITING"
                    ? "Hit Start Race to unlock typing..."
                    : localFinished
                    ? "Finished! Waiting for other racers..."
                    : "Type the highlighted word and press Space..."
                }
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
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
                    <th>WPM</th>
                    <th>Accuracy</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {racers.map((r) => (
                    <tr key={r.id}>
                      <td>#{r.rank}</td>
                      <td>
                        {r.displayName} {r.id === playerId ? "(You)" : ""}
                      </td>
                      <td>{r.wpm} WPM</td>
                      <td>{r.accuracy}%</td>
                      <td>
                        {r.finishTimeMs
                          ? `${(r.finishTimeMs / 1000).toFixed(2)}s`
                          : "DNF"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: "16px" }}>
                <button onClick={handleBackToLobby}>Race Again</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}