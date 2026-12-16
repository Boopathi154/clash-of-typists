export default function RaceHeader({
  phase,
  publicRoom,
  matchmaking,
  roomCode,
  copied,
  onCopyCode,
  passage,
  isCustomPassage,
  canSpawnPassageGhost,
  roomSabotage,
  elapsedMs,
  isHost,
  racersCount,
  hasRecordGhost,
  hasPbGhost,
  onStartRace,
  onLeave,
  onAddBot,
  onAddGhost,
}) {
  return (
    <>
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
              <button className="secondary" onClick={onCopyCode}>
                {copied ? "Copied!" : "Copy Code"}
              </button>
            )}
            <span className={`badge ${passage?.mode === "DAILY" ? "daily" : ""}`}>
              {passage?.mode}
            </span>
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
              <button className="success" onClick={onStartRace}>
                Start Race
              </button>
            )}
            {phase === "WAITING" && !publicRoom && !isHost && (
              <span style={{ color: "#94a3b8", fontSize: "0.88rem" }}>
                Waiting for host...
              </span>
            )}
            <button className="secondary" onClick={onLeave}>
              Leave
            </button>
          </div>
        </div>

        {phase === "WAITING" && !publicRoom && isHost && (
          <div className="bot-controls">
            <span className="bot-controls-label">
              Add Racers ({racersCount}/6):
            </span>
            <button
              className="bot-btn"
              onClick={() => onAddBot("STEADY")}
              disabled={racersCount >= 6}
            >
              + 🤖 SteadyBot
            </button>
            <button
              className="bot-btn"
              onClick={() => onAddBot("SPRINTER")}
              disabled={racersCount >= 6}
            >
              + 🚀 TurboBot
            </button>
            <button
              className="bot-btn"
              onClick={() => onAddBot("FINISHER")}
              disabled={racersCount >= 6}
            >
              + 🎯 ClutchBot
            </button>
            {canSpawnPassageGhost && (
              <>
                <button
                  className="ghost-btn"
                  onClick={() => onAddGhost("RECORD")}
                  disabled={racersCount >= 6 || hasRecordGhost}
                >
                  {hasRecordGhost ? "👻 Record Ready" : "+ 👻 Record Ghost"}
                </button>
                <button
                  className="ghost-pb-btn"
                  onClick={() => onAddGhost("PB")}
                  disabled={racersCount >= 6 || hasPbGhost}
                >
                  {hasPbGhost ? "⚡ PB Ready" : "+ ⚡ My PB Ghost"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
