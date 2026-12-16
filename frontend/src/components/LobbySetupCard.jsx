import { PLAYER_AVATARS } from "../data/avatars";
import { MAX_CUSTOM_CHARS, STREAK_TARGET } from "../utils/raceHelpers";

const MODE_LABELS = {
  QUOTES: "Classic Quotes",
  DYNAMIC: "Dynamic 50-Word Sprint",
  CODE: "Developer Code",
};

export default function LobbySetupCard({
  authUser,
  displayName,
  setDisplayName,
  mode,
  onModeChange,
  lobbySabotage,
  setLobbySabotage,
  avatarId,
  onSelectAvatar,
  connected,
  onQuickPlay,
  dailyChallenge,
  dailyCompleted,
  onPlayDailyChallenge,
  passages,
  selectedPassageChoice,
  setSelectedPassageChoice,
  customTitle,
  setCustomTitle,
  customContent,
  setCustomContent,
  onCustomTextareaKeyDown,
  onCreateRoom,
  joinCode,
  setJoinCode,
  onJoinRoom,
}) {
  const isGeneratedMode = mode === "QUOTES" || mode === "DYNAMIC";
  const randomOptionLabel =
    mode === "DYNAMIC"
      ? "🎲 Fresh 50-Word Sprint (997-word pool)"
      : mode === "QUOTES"
      ? "🎲 Fresh Classic Quote Mix"
      : "🎲 Random CODE Passage";

  return (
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
          <select value={mode} onChange={(e) => onModeChange(e.target.value)}>
            <option value="QUOTES">Classic Quotes</option>
            <option value="DYNAMIC">Dynamic Sprint (50 Random Words)</option>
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
            {STREAK_TARGET} clean words arms a trap 2 words ahead of the leader (1.5s fuse — outrun it for a Clutch Dodge!). Fire with Tab.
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
              onClick={() => onSelectAvatar(av.id)}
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

      <div className={`daily-challenge-box ${dailyCompleted ? "completed" : ""}`}>
        <div>
          <div className="daily-challenge-eyebrow">
            🔥 DAILY CHALLENGE · {dailyChallenge?.utcDate || "UTC TODAY"} · PURE TYPING
          </div>
          <h3>{dailyChallenge?.title || "Today's Global Quote Challenge"}</h3>
          <p>
            {dailyChallenge
              ? `${dailyChallenge.wordCount} words · Same hidden passage for every racer worldwide today.`
              : "Same hidden passage for every racer worldwide today. Top scores sync live to Redis."}
          </p>
        </div>
        <button
          className={`daily-btn ${dailyCompleted ? "completed" : ""}`}
          onClick={onPlayDailyChallenge}
          disabled={!connected}
        >
          {dailyCompleted ? "✓ Completed" : "Play Daily"}
        </button>
      </div>

      <div className="quickplay-box">
        <div>
          <h3>Quick Play Matchmaking</h3>
          <p>
            Scans 5 seconds for live racers in {MODE_LABELS[mode] || mode} mode
            {lobbySabotage ? " (Sabotage ON)" : " (Pure Typing)"}, then auto-fills bots up to 4 racers.
          </p>
        </div>
        <button className="accent" onClick={onQuickPlay} disabled={!connected}>
          Quick Play
        </button>
      </div>

      <div className="actions-grid">
        <div className="subcard">
          <h3>Host a Private Room</h3>
          <div className="field">
            <label>
              {isGeneratedMode
                ? "Passage Generator"
                : `Passage (${passages.length} curated)`}
            </label>
            <select
              value={selectedPassageChoice}
              onChange={(e) => setSelectedPassageChoice(e.target.value)}
            >
              <option value="RANDOM">{randomOptionLabel}</option>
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
                onKeyDown={onCustomTextareaKeyDown}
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

          <button onClick={onCreateRoom} disabled={!connected}>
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
            onClick={onJoinRoom}
            disabled={!connected}
          >
            Join Room
          </button>
        </div>
      </div>
    </div>
  );
}
