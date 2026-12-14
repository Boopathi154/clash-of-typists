export const PLAYER_AVATARS = [
  { id: "avatar_01", label: "Bolt", icon: "⚡", color: "#38bdf8", bg: "#0c4a6e" },
  { id: "avatar_02", label: "Blaze", icon: "🔥", color: "#fb923c", bg: "#7c2d12" },
  { id: "avatar_03", label: "Fox", icon: "🦊", color: "#facc15", bg: "#713f12" },
  { id: "avatar_04", label: "Cyber", icon: "👾", color: "#c084fc", bg: "#581c87" },
  { id: "avatar_05", label: "Shark", icon: "🦈", color: "#2dd4bf", bg: "#134e4a" },
  { id: "avatar_06", label: "Crown", icon: "👑", color: "#f472b6", bg: "#831843" },
];

const SPECIAL_AVATARS = {
  bot_steady: { id: "bot_steady", label: "SteadyBot", icon: "🤖", color: "#94a3b8", bg: "#334155" },
  bot_sprinter: { id: "bot_sprinter", label: "TurboBot", icon: "🚀", color: "#f87171", bg: "#7f1d1d" },
  bot_finisher: { id: "bot_finisher", label: "ClutchBot", icon: "🎯", color: "#a78bfa", bg: "#4c1d95" },
  ghost: { id: "ghost", label: "Record Ghost", icon: "👻", color: "#cbd5e1", bg: "#1e293b" },
  ghost_pb: { id: "ghost_pb", label: "PB Ghost", icon: "👻", color: "#fbbf24", bg: "#451a03" },
};

const ALL_AVATARS = Object.fromEntries([
  ...PLAYER_AVATARS.map((a) => [a.id, a]),
  ...Object.entries(SPECIAL_AVATARS),
]);

export function getAvatar(avatarId) {
  return ALL_AVATARS[avatarId] || PLAYER_AVATARS[0];
}