import { useEffect, useRef, useState } from "react";
import { getAvatar } from "../data/avatars";

const TRACKS = {
  1: {
    name: "Neon S-Curve",
    d: "M 120 420 C 40 370, 40 300, 120 260 C 200 220, 200 150, 120 110 C 60 80, 90 50, 120 38",
  },
  2: {
    name: "Switchback Ridge",
    d: "M 65 420 C 65 370, 185 385, 185 330 C 185 275, 55 290, 55 235 C 55 180, 185 195, 185 140 C 185 85, 85 95, 120 38",
  },
  3: {
    name: "Apex Chicane",
    d: "M 175 420 C 175 355, 50 365, 50 295 C 50 230, 165 255, 190 190 C 210 135, 60 150, 65 85 C 68 55, 115 45, 145 38",
  },
  4: {
    name: "Canyon Hairpin",
    d: "M 55 420 C 150 420, 195 365, 185 310 C 175 255, 65 270, 60 210 C 55 150, 190 165, 185 100 C 180 55, 120 42, 85 38",
  },
  5: {
    name: "Skyline Sprint",
    d: "M 120 420 C 195 390, 190 325, 110 305 C 40 285, 45 210, 130 195 C 205 180, 195 110, 115 95 C 55 85, 70 50, 120 38",
  },
};

export default function RaceMinimap({ trackId, racers, playerId }) {
  const pathRef = useRef(null);
  const [totalLength, setTotalLength] = useState(0);

  const track = TRACKS[trackId] || TRACKS[1];

  useEffect(() => {
    if (pathRef.current) {
      setTotalLength(pathRef.current.getTotalLength());
    }
  }, [trackId]);

  const startPoint =
    pathRef.current && totalLength > 0 ? pathRef.current.getPointAtLength(0) : { x: 120, y: 420 };
  const finishPoint =
    pathRef.current && totalLength > 0
      ? pathRef.current.getPointAtLength(totalLength)
      : { x: 120, y: 38 };

  const bucketCounts = {};
  const bucketSeen = {};
  racers.forEach((r) => {
    const key = Math.round((r.progress || 0) * 40);
    bucketCounts[key] = (bucketCounts[key] || 0) + 1;
  });

  // Draw ghosts underneath live racers, and your own PFP on top
  const orderedRacers = [...racers].sort((a, b) => {
    if (a.id === playerId) return 1;
    if (b.id === playerId) return -1;
    if (a.type === "GHOST" && b.type !== "GHOST") return -1;
    if (b.type === "GHOST" && a.type !== "GHOST") return 1;
    return (a.progress || 0) - (b.progress || 0);
  });

  return (
    <aside className="card minimap-card">
      <div className="minimap-header">
        <span className="minimap-title">Circuit #{trackId || 1}</span>
        <span className="minimap-subtitle">{track.name}</span>
      </div>

      <svg
        viewBox="0 0 240 460"
        className="minimap-svg"
        role="img"
        aria-label={`Race minimap: ${track.name}`}
      >
        <defs>
          <filter id="roadGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          d={track.d}
          fill="none"
          stroke="#1e3a5f"
          strokeWidth="22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          ref={pathRef}
          d={track.d}
          fill="none"
          stroke="#0f172a"
          strokeWidth="16"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d={track.d}
          fill="none"
          stroke="#38bdf8"
          strokeOpacity="0.45"
          strokeWidth="2"
          strokeDasharray="6 7"
          strokeLinecap="round"
          filter="url(#roadGlow)"
        />

        <g transform={`translate(${startPoint.x}, ${startPoint.y})`}>
          <rect x="-24" y="14" width="48" height="16" rx="6" fill="#1e293b" stroke="#475569" />
          <text x="0" y="25" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700">
            START
          </text>
        </g>

        <g transform={`translate(${finishPoint.x}, ${finishPoint.y})`}>
          <circle r="11" fill="#14532d" stroke="#4ade80" strokeWidth="2" />
          <text x="0" y="4" textAnchor="middle" fontSize="11">
            🏁
          </text>
        </g>

        {pathRef.current &&
          totalLength > 0 &&
          orderedRacers.map((r) => {
            const clamped = Math.max(0, Math.min(1, r.progress || 0));
            const pt = pathRef.current.getPointAtLength(clamped * totalLength);
            const key = Math.round(clamped * 40);
            const idx = bucketSeen[key] || 0;
            bucketSeen[key] = idx + 1;
            const spreadOffset = (idx - (bucketCounts[key] - 1) / 2) * 9;

            const avatar = getAvatar(r.avatarId);
            const isMe = r.id === playerId;
            const isGhost = r.type === "GHOST";
            const isFrozen = r.activeDebuff === "FREEZE" && (r.debuffRemainingMs || 0) > 0;
            const isGlitched = r.activeDebuff === "GLITCH" && (r.debuffRemainingMs || 0) > 0;
            const hasShield = (r.shieldRemainingMs || 0) > 0;

            let ringColor = isGhost
              ? "#cbd5e1"
              : isMe
              ? "#4ade80"
              : r.rank === 1
              ? "#fbbf24"
              : avatar.color;
            if (isFrozen) ringColor = "#67e8f9";
            else if (isGlitched) ringColor = "#e879f9";

            const x = Math.max(20, Math.min(220, pt.x + spreadOffset));
            const y = pt.y;

            return (
              <g
                key={r.id}
                className="minimap-pin"
                style={{
                  transform: `translate(${x}px, ${y}px)`,
                  opacity: isGhost ? 0.68 : 1,
                }}
              >
                <title>
                  #{r.rank} {r.displayName} ({r.wpm} WPM)
                </title>
                {hasShield && (
                  <circle
                    r={isMe ? 19 : 17}
                    fill="none"
                    stroke="#2dd4bf"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                )}
                <circle
                  r={isMe ? 15 : 13}
                  fill={isFrozen ? "#083344" : avatar.bg}
                  stroke={ringColor}
                  strokeWidth={isMe ? 3 : 2}
                  strokeDasharray={isGhost ? "3 2" : undefined}
                />
                <text x="0" y="5" textAnchor="middle" fontSize={isMe ? "14" : "12"}>
                  {isFrozen ? "❄️" : avatar.icon}
                </text>
                <g transform="translate(11, -11)">
                  <circle r="7" fill="#0f172a" stroke={ringColor} strokeWidth="1.5" />
                  <text x="0" y="3" textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="800">
                    {r.rank}
                  </text>
                </g>
              </g>
            );
          })}
      </svg>
    </aside>
  );
}