import { getAvatar } from "../data/avatars";

export default function RaceTrack({ racers, playerId, hostId, publicRoom }) {
  return (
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
                  {r.wpm} WPM · {r.accuracy}% · {Math.round(r.progress * 100)}%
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
  );
}
