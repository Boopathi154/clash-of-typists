import { getAvatar } from "../data/avatars";

export default function RaceResultsCard({
  racers,
  playerId,
  myRacer,
  raceStillRunning,
  passage,
  canSpawnPassageGhost,
  onPlayAgain,
  onGhostChallenge,
  onBackToLobby,
}) {
  return (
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
            <th>Peak WPM</th>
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
                <td className="peak-wpm-cell">
                  {r.peakWpm > 0 ? `${r.peakWpm} WPM` : "—"}
                </td>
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
        <button className="success" onClick={onPlayAgain}>
          ↻ Play Again <span className="kbd-hint">Enter</span>
        </button>
        {passage && canSpawnPassageGhost && (
          <>
            <button
              className="ghost-btn"
              onClick={() =>
                onGhostChallenge(passage.id, passage.mode, false, "RECORD")
              }
            >
              👻 Rematch Record Ghost
            </button>
            <button
              className="ghost-pb-btn"
              onClick={() =>
                onGhostChallenge(passage.id, passage.mode, false, "PB")
              }
            >
              ⚡ Race My PB Ghost
            </button>
          </>
        )}
        <button className="secondary" onClick={onBackToLobby}>
          Back to Lobby <span className="kbd-hint">Esc</span>
        </button>
      </div>
    </div>
  );
}
