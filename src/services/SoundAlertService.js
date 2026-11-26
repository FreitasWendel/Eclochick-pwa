// src/services/SoundAlertService.js
// Alertas sonoros via Web Audio API (sem arquivos externos, funciona offline).

const MUTE_KEY = 'eclochick_sound_muted';
const COOLDOWN_MS = 15000;

let audioCtx = null;
let isMuted = localStorage.getItem(MUTE_KEY) === 'true';
const lastPlayed = { warning: 0, critical: 0 };

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

async function ensureRunning() {
  const ctx = getContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch { /* ignore */ }
  }
  return ctx.state === 'running' ? ctx : null;
}

function canPlay(type) {
  if (isMuted) return false;
  const now = Date.now();
  if (now - (lastPlayed[type] || 0) < COOLDOWN_MS) return false;
  lastPlayed[type] = now;
  return true;
}

async function playTone({ frequency, durationMs, gapMs, count, type, volume = 0.18 }) {
  if (!canPlay(type)) return false;
  const ctx = await ensureRunning();
  if (!ctx) return false;

  const startAt = ctx.currentTime + 0.01;
  for (let i = 0; i < count; i += 1) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.connect(gain);
    gain.connect(ctx.destination);

    const t0 = startAt + i * ((durationMs + gapMs) / 1000);
    const t1 = t0 + durationMs / 1000;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
  return true;
}

export const SoundAlertService = {
  isMuted() {
    return isMuted;
  },

  setMuted(muted) {
    isMuted = Boolean(muted);
    localStorage.setItem(MUTE_KEY, String(isMuted));
    return isMuted;
  },

  toggleMute() {
    return this.setMuted(!isMuted);
  },

  async unlockAudio() {
    const ctx = await ensureRunning();
    return Boolean(ctx);
  },

  async playWarning() {
    return playTone({
      type: 'warning',
      frequency: 660,
      durationMs: 180,
      gapMs: 120,
      count: 2,
      volume: 0.16,
    });
  },

  async playCritical() {
    return playTone({
      type: 'critical',
      frequency: 990,
      durationMs: 150,
      gapMs: 100,
      count: 3,
      volume: 0.2,
    });
  },

  async playTest() {
    // Teste curto: ignora cooldown, mas respeita desbloqueio do contexto.
    const ctx = await ensureRunning();
    if (!ctx) return false;
    const prev = lastPlayed.warning;
    lastPlayed.warning = 0;
    const ok = await playTone({
      type: 'warning',
      frequency: 740,
      durationMs: 140,
      gapMs: 90,
      count: 1,
      volume: 0.15,
    });
    if (!ok) lastPlayed.warning = prev;
    return ok;
  },
};
