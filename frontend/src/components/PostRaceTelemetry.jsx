export default function PostRaceTelemetry({ telemetry, lobbyChokePoint }) {
  if (!telemetry) return null;

  const points = telemetry.rollingWpm || [];
  const choke = lobbyChokePoint || telemetry.chokePoint;
  const peakWpm = telemetry.peakWpm || 0;
  const clutchDodges = telemetry.clutchDodges || 0;

  const width = 620;
  const height = 190;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxTime = Math.max(1, ...points.map((p) => p.timeSec));
  const rawMaxWpm = Math.max(40, ...points.map((p) => p.wpm));
  const maxWpm = Math.ceil(rawMaxWpm / 20) * 20;

  const coords = points.map((p) => {
    const x = padL + (p.timeSec / maxTime) * plotW;
    const y = padT + plotH - (p.wpm / maxWpm) * plotH;
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} ` +
        coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ") +
        ` L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const yTicks = [0, Math.round(maxWpm / 2), maxWpm];

  return (
    <div className="card telemetry-card">
      <div className="telemetry-header">
        <h3>Post-Race Telemetry</h3>
        {clutchDodges > 0 && (
          <span className="badge dodge-badge">
            ⚡ {clutchDodges} Clutch {clutchDodges === 1 ? "Dodge" : "Dodges"}
          </span>
        )}
      </div>

      <div className="telemetry-grid">
        <div className="stat-tile">
          <div className="stat-tile-label">Peak Rolling WPM</div>
          <div className="stat-tile-value">{peakWpm}</div>
        </div>

        <div className="stat-tile">
          <div className="stat-tile-label">Clutch Speed Dodges</div>
          <div className="stat-tile-value" style={{ color: clutchDodges > 0 ? "#facc15" : "#94a3b8" }}>
            {clutchDodges}
          </div>
        </div>

        <div className="stat-tile">
          <div className="stat-tile-label">Lobby Choke-Point Word</div>
          {choke ? (
            <>
              <div className="stat-tile-value choke-word">“{choke.word}”</div>
              <div className="stat-tile-sub">
                {choke.totalTypos} {choke.totalTypos === 1 ? "typo" : "typos"} · {(choke.avgMs / 1000).toFixed(2)}s avg
              </div>
            </>
          ) : (
            <div className="stat-tile-value">—</div>
          )}
        </div>
      </div>

      {coords.length >= 2 && (
        <div className="chart-wrap">
          <div className="chart-title">Rolling WPM Over Time</div>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="wpm-chart-svg"
            role="img"
            aria-label="Rolling WPM over time chart"
          >
            <defs>
              <linearGradient id="wpmFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {yTicks.map((tick) => {
              const y = padT + plotH - (tick / maxWpm) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke="#1e293b"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill="url(#wpmFill)" />}

            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />

            {coords.map((c, idx) => (
              <circle key={idx} cx={c.x} cy={c.y} r="3" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.5">
                <title>{`${c.timeSec}s — ${c.wpm} WPM`}</title>
              </circle>
            ))}

            <text
              x={padL}
              y={height - 6}
              fill="#64748b"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              0s
            </text>
            <text
              x={padL + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              fill="#64748b"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {(maxTime / 2).toFixed(1)}s
            </text>
            <text
              x={width - padR}
              y={height - 6}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {maxTime.toFixed(1)}s
            </text>
          </svg>
        </div>
      )}
    </div>
  );
}