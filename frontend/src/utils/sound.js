const MUTE_KEY = "cot_sfx_muted";
let audioCtx = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    return false;
  }
})();

function getCtx() {
  if (muted || typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, { type = "triangle", gain = 0.08, delay = 0, endFreq = null } = {}) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function isSfxMuted() {
  return muted;
}

export function toggleSfxMute() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, String(muted));
  } catch {
    // ignore storage errors
  }
  if (!muted) {
    tone(660, 0.08, { type: "sine", gain: 0.06 });
  }
  return muted;
}

export function playCountdownTick() {
  tone(440, 0.11, { type: "sine", gain: 0.08 });
}

export function playRaceGo() {
  tone(587.33, 0.12, { type: "triangle", gain: 0.09, delay: 0 });
  tone(880, 0.22, { type: "triangle", gain: 0.1, delay: 0.09 });
}

export function playTrapReady() {
  tone(523.25, 0.09, { type: "sine", gain: 0.07, delay: 0 });
  tone(783.99, 0.14, { type: "sine", gain: 0.08, delay: 0.08 });
}

export function playTrapArmed() {
  tone(320, 0.12, { type: "sawtooth", gain: 0.055, delay: 0, endFreq: 240 });
  tone(380, 0.14, { type: "sawtooth", gain: 0.055, delay: 0.13, endFreq: 280 });
}

export function playClutchDodge() {
  tone(523.25, 0.08, { type: "triangle", gain: 0.08, delay: 0 });
  tone(659.25, 0.08, { type: "triangle", gain: 0.08, delay: 0.07 });
  tone(1046.5, 0.18, { type: "triangle", gain: 0.09, delay: 0.14 });
}

export function playTrapHit() {
  tone(240, 0.22, { type: "sawtooth", gain: 0.06, endFreq: 95 });
}

export function playRaceFinish() {
  tone(523.25, 0.12, { type: "triangle", gain: 0.08, delay: 0 });
  tone(659.25, 0.12, { type: "triangle", gain: 0.08, delay: 0.1 });
  tone(783.99, 0.14, { type: "triangle", gain: 0.09, delay: 0.2 });
  tone(1046.5, 0.28, { type: "triangle", gain: 0.09, delay: 0.31 });
}
