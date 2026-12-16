export const MAX_CUSTOM_CHARS = 1200;
export const STREAK_TARGET = 7;
export const AUTH_TOKEN_KEY = "cot_auth_token";
const RECONNECT_KEY = "cot_reconnect_session";

export const POWERUP_META = {
  FOG: { icon: "🌫️", label: "FOG" },
  MIRROR: { icon: "🪞", label: "MIRROR" },
  DETOUR: { icon: "🚧", label: "DETOUR" },
};

function isIdentChar(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

export function canSkipSpaceAfter(passage, lineEndIndices, idx) {
  if (!passage || passage.mode !== "CODE") return false;
  const words = passage.words || [];
  if (idx < 0 || idx >= words.length - 1) return false;
  if (lineEndIndices.has(idx)) return false;

  const curr = words[idx];
  const next = words[idx + 1];
  if (!curr || !next) return false;

  return !(isIdentChar(curr[curr.length - 1]) && isIdentChar(next[0]));
}

export function buildCodeLines(passage) {
  if (!passage) return { lines: [], lineEndIndices: new Set() };
  const rawLines =
    passage.lines && passage.lines.length > 0
      ? passage.lines
      : (passage.content || "").split("\n");

  const lines = [];
  const lineEndIndices = new Set();
  let cursor = 0;

  rawLines.forEach((rawLine, lineIdx) => {
    const indentMatch = rawLine.match(/^\s*/);
    const indent = indentMatch ? indentMatch[0] : "";
    const tokens = rawLine.trim().split(/\s+/).filter(Boolean);

    const mappedTokens = tokens.map((text, tokenIdx) => {
      const wordIndex = cursor++;
      const isLineEnd = tokenIdx === tokens.length - 1;
      if (isLineEnd) {
        lineEndIndices.add(wordIndex);
      }
      return { text, wordIndex, isLineEnd };
    });

    lines.push({ lineNum: lineIdx + 1, indent, tokens: mappedTokens });
  });

  if (cursor > 0) {
    lineEndIndices.delete(cursor - 1);
  }

  return { lines, lineEndIndices };
}

export function formatSabotageMessage(ev) {
  if (ev.status === "ARMED") {
    return {
      kind: "armed",
      text: `💣 ${ev.attackerName} armed ${ev.powerUp} 2 words ahead of ${ev.targetName} (1.5s fuse)!`,
    };
  }
  if (ev.status === "DODGED") {
    return {
      kind: "dodged",
      text: `⚡ CLUTCH DODGE! ${ev.targetName} outran ${ev.attackerName}'s ${ev.powerUp}!`,
    };
  }
  if (ev.powerUp === "DETOUR") {
    return {
      kind: "detour",
      text: `🚧 ${ev.targetName} hit ${ev.attackerName}'s DETOUR${ev.detourWord ? ` — type "${ev.detourWord}"!` : "!"}`,
    };
  }
  if (ev.powerUp === "MIRROR") {
    return {
      kind: "mirror",
      text: `🪞 ${ev.targetName} hit ${ev.attackerName}'s MIRROR for ${(ev.durationMs / 1000).toFixed(1)}s!`,
    };
  }
  return {
    kind: "fog",
    text: `🌫️ ${ev.targetName} hit ${ev.attackerName}'s FOG for ${(ev.durationMs / 1000).toFixed(1)}s!`,
  };
}

export function saveReconnectSession(roomCode, reconnectToken) {
  if (!roomCode || !reconnectToken) return;
  try {
    sessionStorage.setItem(RECONNECT_KEY, JSON.stringify({ roomCode, reconnectToken }));
  } catch {
    // ignore storage errors
  }
}

export function loadReconnectSession() {
  try {
    const raw = sessionStorage.getItem(RECONNECT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearReconnectSession() {
  try {
    sessionStorage.removeItem(RECONNECT_KEY);
  } catch {
    // ignore
  }
}
