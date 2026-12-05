// audio.js — tiny WebAudio synth (no audio files needed)
let ctx = null, master = null, noiseBuf = null, muted = false, vol = 0.5;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : vol;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : vol; return muted; }
export function setVolume(v) { vol = v; if (master && !muted) master.gain.value = v; }

function noise(dur, freq, v, type = 'lowpass', q = 0.7, sweepTo) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
}
function tone(freq, dur, v, type = 'sine', slideTo, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.03);
}

const SHOT = {
  pistol:  [0.09, 2400, 0.5, 150],
  smg:     [0.06, 3200, 0.4, 130],
  rifle:   [0.10, 2000, 0.55, 110],
  shotgun: [0.24, 900, 0.9, 80],
  sniper:  [0.35, 700, 1.0, 60],
  lmg:     [0.09, 1500, 0.55, 90],
};
export const sfx = {
  firework() { noise(0.55, 1800, 0.5, 'bandpass', 1.2, 5200); tone(300, 0.35, 0.12, 'sawtooth', 900); },
  shot(kind, v = 1) {
    const s = SHOT[kind] || SHOT.rifle;
    noise(s[0], s[1], s[2] * v, 'lowpass', 0.7, s[1] * 0.3);
    tone(s[3], 0.08, 0.35 * v, 'square', s[3] * 0.5);
  },
  hit(head) { tone(head ? 1500 : 900, 0.07, 0.35, 'square'); if (head) tone(2200, 0.06, 0.2, 'square', null, 0.03); },
  kill() { tone(660, 0.12, 0.4, 'triangle'); tone(990, 0.2, 0.4, 'triangle', null, 0.1); },
  hurt() { noise(0.12, 500, 0.5, 'lowpass'); tone(120, 0.12, 0.3, 'sawtooth', 70); },
  reload() { noise(0.04, 3000, 0.4, 'highpass'); noise(0.05, 2500, 0.4, 'highpass'); },
  item() { tone(520, 0.12, 0.3, 'sine', 880); },
  boom() { noise(0.7, 800, 1.0, 'lowpass', 0.7, 60); tone(70, 0.5, 0.7, 'sine', 30); },
  tier() { tone(440, 0.12, 0.4, 'square'); tone(660, 0.12, 0.4, 'square', null, 0.1); tone(880, 0.25, 0.4, 'square', null, 0.2); },
  oof() { tone(300, 0.22, 0.4, 'square', 120); },
  click() { tone(900, 0.04, 0.2, 'square'); },
  buy() { tone(700, 0.08, 0.3, 'triangle'); tone(1050, 0.14, 0.3, 'triangle', null, 0.07); },
  deny() { tone(160, 0.14, 0.35, 'sawtooth'); },
  coin() { tone(1200, 0.06, 0.2, 'square'); tone(1600, 0.1, 0.2, 'square', null, 0.05); },
  step() { noise(0.05, 400, 0.12, 'lowpass'); },
};
