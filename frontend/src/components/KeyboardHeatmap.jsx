import "./KeyboardHeatmap.css";

const SHIFT_TO_BASE_KEY = {
  "~": "`", "!": "1", "@": "2", "#": "3", "$": "4", "%": "5",
  "^": "6", "&": "7", "*": "8", "(": "9", ")": "0", "_": "-",
  "+": "=", "{": "[", "}": "]", "|": "\\", ":": ";", "\"": "'",
  "<": ",", ">": ".", "?": "/",
};

export function normalizeKeyForHeatmap(ch) {
  if (!ch) return null;
  if (ch === " ") return " ";
  if (SHIFT_TO_BASE_KEY[ch]) return SHIFT_TO_BASE_KEY[ch];
  return ch.toLowerCase();
}

const KEYBOARD_ROWS = [
  ["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]", "\\"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"],
  ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"],
];

function getKeyHeatClass(stat) {
  if (!stat || stat.hits + stat.misses === 0) return "heat-unused";
  if (stat.misses === 0) return "heat-clean";
  const errRate = stat.misses / (stat.hits + stat.misses);
  if (errRate >= 0.2) return "heat-hot";
  if (errRate >= 0.08) return "heat-warm";
  return "heat-mild";
}

function formatKeyLabel(k) {
  return k === " " ? "SPACE" : k.toUpperCase();
}

export default function KeyboardHeatmap({ keyStats }) {
  if (!keyStats) return null;
  const entries = Object.entries(keyStats).filter(
    ([, s]) => s && s.hits + s.misses > 0
  );
  if (entries.length === 0) return null;

  const weakKeys = entries
    .filter(([, s]) => s.misses > 0)
    .map(([key, s]) => {
      const total = s.hits + s.misses;
      return {
        key,
        hits: s.hits,
        misses: s.misses,
        errPct: Math.round((s.misses / total) * 100),
      };
    })
    .sort((a, b) => b.misses - a.misses || b.errPct - a.errPct)
    .slice(0, 6);

  return (
    <div className="card heatmap-card">
      <div className="heatmap-header">
        <div>
          <h3>Keyboard Weakness Heatmap</h3>
          <p className="heatmap-sub">
            Highlights keys where your first mismatch happened during this race.
          </p>
        </div>
        <div className="heatmap-legend">
          <span className="legend-chip heat-clean">0% err</span>
          <span className="legend-chip heat-mild">1–7%</span>
          <span className="legend-chip heat-warm">8–19%</span>
          <span className="legend-chip heat-hot">20%+</span>
        </div>
      </div>

      {weakKeys.length === 0 ? (
        <div className="heatmap-perfect">
          Flawless keystrokes — zero key misses recorded on this run!
        </div>
      ) : (
        <div className="weak-keys-row">
          <span className="weak-keys-label">Top trouble keys:</span>
          {weakKeys.map((wk) => (
            <span key={wk.key} className="weak-key-pill">
              <strong>{formatKeyLabel(wk.key)}</strong> · {wk.misses}{" "}
              {wk.misses === 1 ? "miss" : "misses"} ({wk.errPct}%)
            </span>
          ))}
        </div>
      )}

      <div className="qwerty-grid">
        {KEYBOARD_ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className={`qwerty-row row-${rowIdx}`}>
            {row.map((k) => {
              const stat = keyStats[k];
              const total = stat ? stat.hits + stat.misses : 0;
              const errPct = total > 0 ? Math.round((stat.misses / total) * 100) : 0;
              const title =
                total > 0
                  ? `${formatKeyLabel(k)}: ${stat.hits} hits, ${stat.misses} misses (${errPct}% error)`
                  : `${formatKeyLabel(k)}: not pressed`;

              return (
                <div
                  key={k}
                  title={title}
                  className={`qwerty-key ${getKeyHeatClass(stat)}`}
                >
                  <span className="key-cap">{formatKeyLabel(k)}</span>
                  {stat?.misses > 0 && (
                    <span className="key-miss-count">-{stat.misses}</span>
                  )}
                </div>
              );
            })}
          </div>
        ))}

        <div className="qwerty-row row-space">
          {(() => {
            const stat = keyStats[" "];
            const total = stat ? stat.hits + stat.misses : 0;
            const errPct = total > 0 ? Math.round((stat.misses / total) * 100) : 0;
            return (
              <div
                title={
                  total > 0
                    ? `SPACE: ${stat.hits} hits, ${stat.misses} misses (${errPct}% error)`
                    : "SPACE: not pressed"
                }
                className={`qwerty-key space-key ${getKeyHeatClass(stat)}`}
              >
                <span className="key-cap">SPACE</span>
                {stat?.misses > 0 && (
                  <span className="key-miss-count">-{stat.misses}</span>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
