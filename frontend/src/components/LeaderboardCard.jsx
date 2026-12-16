import { getAvatar } from "../data/avatars";

export default function LeaderboardCard({
  statsTab,
  setStatsTab,
  lbFilter,
  setLbFilter,
  leaderboard,
  playerProfile,
  statsLoading,
  connected,
  displayName,
  authUser,
  onRefresh,
  onGhostRunChallenge,
}) {
  const activeName = (authUser?.username || displayName).trim();

  return (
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
            📊 My Stats ({activeName || "Guest"})
          </button>
        </div>
        <div className="filter-pills">
          {statsTab === "LEADERBOARD" && (
            <>
              {["ALL", "QUOTES", "DYNAMIC", "CODE"].map((f) => (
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
                className={`filter-pill ${lbFilter === "DAILY" ? "active" : ""}`}
                onClick={() => setLbFilter("DAILY")}
              >
                🔥 Daily Top
              </button>
            </>
          )}
          <button
            type="button"
            className="mini-btn"
            onClick={onRefresh}
            disabled={statsLoading || !connected}
          >
            {statsLoading ? "..." : "Refresh"}
          </button>
        </div>
      </div>

      {statsTab === "LEADERBOARD" ? (
        leaderboard.length === 0 ? (
          <div className="empty-stats">
            {lbFilter === "DAILY"
              ? "No Daily Challenge runs today yet — click Play Daily above to claim #1!"
              : "No saved races in this category yet — finish a race to claim #1 and record a playable Ghost!"}
          </div>
        ) : (
          <table className="results-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Racer</th>
                <th>Passage</th>
                <th>WPM</th>
                <th>{lbFilter === "DAILY" ? "Source" : "Acc"}</th>
                <th>Time</th>
                <th>Ghost</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((entry, idx) => {
                const av = getAvatar(entry.avatarId);
                const canRaceGhost = Boolean(entry.id && entry.hasGhost !== false);
                return (
                  <tr key={entry.id ?? `${entry.displayName}-${idx}`}>
                    <td>#{idx + 1}</td>
                    <td>
                      <span style={{ marginRight: "6px" }}>{av.icon}</span>
                      {entry.displayName}
                    </td>
                    <td>
                      {entry.passageTitle}{" "}
                      <span className={`badge ${entry.mode === "DAILY" ? "daily" : ""}`}>
                        {entry.mode}
                      </span>
                      {entry.sabotageEnabled && (
                        <span className="badge chaos" style={{ marginLeft: "4px" }}>
                          CHAOS
                        </span>
                      )}
                    </td>
                    <td>{entry.wpm} WPM</td>
                    <td>
                      {lbFilter === "DAILY"
                        ? entry.source === "REDIS_ZSET"
                          ? "⚡ Redis"
                          : "DB"
                        : `${entry.accuracy}%`}
                    </td>
                    <td>
                      {entry.finishTimeMs != null
                        ? `${(entry.finishTimeMs / 1000).toFixed(2)}s`
                        : "—"}
                    </td>
                    <td>
                      {canRaceGhost ? (
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={!connected}
                          onClick={() =>
                            onGhostRunChallenge(entry.id, entry.mode, false)
                          }
                        >
                          👻 Race
                        </button>
                      ) : (
                        <span style={{ color: "#64748b", fontSize: "0.8rem" }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )
      ) : !playerProfile || playerProfile.totalRaces === 0 ? (
        <div className="empty-stats">
          No saved runs for <strong>{activeName || "this name"}</strong> yet. Finish a ranked race to track your personal bests!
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
                    <span className={`badge ${run.mode === "DAILY" ? "daily" : ""}`}>
                      {run.mode}
                    </span>
                  </td>
                  <td>{run.wpm} WPM</td>
                  <td>{run.accuracy}%</td>
                  <td>{(run.finishTimeMs / 1000).toFixed(2)}s</td>
                  <td>
                    {run.hasGhost ? (
                      <button
                        type="button"
                        className="mini-btn"
                        disabled={!connected}
                        onClick={() =>
                          onGhostRunChallenge(run.id, run.mode, false)
                        }
                      >
                        ⚡ Race Ghost
                      </button>
                    ) : (
                      <span style={{ color: "#64748b", fontSize: "0.8rem" }}>
                        Pruned
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
