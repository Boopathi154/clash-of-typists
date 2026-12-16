import { STREAK_TARGET } from "../utils/raceHelpers";

export default function TypingArena({
  phase,
  publicRoom,
  roomSabotage,
  passage,
  words,
  isCodeMode,
  codeLines,
  lineEndIndices,
  currentWordIndex,
  typedValue,
  localFinished,
  isCurrentInputWrong,
  myRacer,
  isFogged,
  isMirrored,
  isDetoured,
  activeDetourWord,
  hasArmedTrap,
  heldPowerUp,
  powerUpInfo,
  cleanStreak,
  streakPercent,
  sabotageFeed,
  wordMarkersMap,
  inputRef,
  onUsePowerUp,
  onTypingChange,
  onTypingKeyDown,
}) {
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

  return (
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
            onClick={onUsePowerUp}
            disabled={!heldPowerUp || localFinished}
          >
            {powerUpInfo
              ? `${powerUpInfo.icon} Plant ${powerUpInfo.label} [Tab]`
              : `${STREAK_TARGET} Clean Words → Trap`}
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
                          {showEnter && <span className="enter-hint">↵</span>}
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
        onChange={onTypingChange}
        onKeyDown={onTypingKeyDown}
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
  );
}
