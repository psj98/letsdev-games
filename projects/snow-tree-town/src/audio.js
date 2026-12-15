let noiseBuf = null;
let ctx = null, muted = false, master = null, sfxBus = null, musicBus = null, gen = 0;
function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.38; musicBus.connect(master);
  noiseBuf = null; gen++;
}
// iOS: "playback" keeps sound on with the silent switch and lets it come back after other apps
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
// iPhones mute Web Audio with the silent switch unless a media element is playing:
// a looping, silent <audio> started in a tap switches the page to "media playback".
let silentEl = null;
function silentWav() {
  const n = 2205, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 22050, true); v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function kick() { // a silent sample started inside a tap unlocks output on iOS
  try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch {}
  try {
    if (!silentEl) { silentEl = document.createElement('audio'); silentEl.src = silentWav(); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.preload = 'auto'; }
    if (silentEl.paused) silentEl.play().catch(() => {});
  } catch {}
}
export function pauseSilent() { try { silentEl?.pause(); } catch {} }
export function initAudio() {
  if (ctx) { ctx.resume?.(); kick(); return; }
  try { build(); kick(); } catch { ctx = null; }
}
export function audioReady() { return !!ctx && ctx.state === 'running'; }
export function audioGen() { return gen; }
export function suspendAudio() {}
export function resumeAudio() {
  if (!ctx) return Promise.resolve(false);
  if (ctx.state === 'running') return Promise.resolve(true);
  return Promise.race([ctx.resume().then(() => ctx.state === 'running').catch(() => false), new Promise(r => setTimeout(() => r(false), 600))]);
}
// Called synchronously from a tap. Phones often leave the old context stuck ("interrupted"
// or suspended) after another app took the audio; a fresh context made in the tap always plays.
// Must run inside a tap/click/keydown (not pointerdown: iOS does not count it as a gesture).
let resumeTries = 0;
export function unlockAudio(force = false) {
  if (!ctx) { try { build(); kick(); } catch { ctx = null; } return audioReady(); }
  kick();
  if (ctx.state === 'running' && !force) { resumeTries = 0; return true; }
  // first try waking the existing context; rebuild only if it is stuck (interrupted, closed or resume did nothing)
  if (!force && ctx.state === 'suspended' && resumeTries < 1) { resumeTries++; ctx.resume().catch(() => {}); return false; }
  resumeTries = 0;
  const old = ctx;
  try { build(); kick(); ctx.resume?.().catch(() => {}); old.close?.().catch(() => {}); } catch { ctx = old; ctx.resume?.().catch(() => {}); }
  return audioReady();
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export function isMuted() { return muted; }
function tone(freq, t0, dur, type = 'sine', vol = 0.5) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + t0);
  g.gain.linearRampToValueAtTime(vol, ctx.currentTime + t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t0 + dur);
  o.connect(g); g.connect(sfxBus); o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + dur + 0.05);
}
export const sfx = {
  pick() { tone(880, 0, 0.18, 'sine', 0.4); tone(1320, 0.07, 0.25, 'sine', 0.35); tone(1760, 0.14, 0.3, 'triangle', 0.2); },
  coin() { tone(1046, 0, 0.08, 'square', 0.15); tone(1568, 0.06, 0.18, 'square', 0.15); },
  buy() { tone(660, 0, 0.12, 'triangle', 0.4); tone(990, 0.1, 0.2, 'triangle', 0.4); },
  no() { tone(220, 0, 0.18, 'sawtooth', 0.15); },
  enter() { tone(330, 0, 0.12, 'triangle', 0.3); tone(495, 0.08, 0.15, 'triangle', 0.3); },
  fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.35, 'triangle', 0.35)); [1568, 2093].forEach((f, i) => tone(f, 0.75 + i * 0.1, 0.6, 'sine', 0.2)); },
  talk() { tone(660, 0, 0.07, 'sine', 0.2); tone(880, 0.07, 0.09, 'sine', 0.16); },
  // a soft springy 'boing' that rises as the character leaves the ground
  jump() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.14);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.22);
  },
  // ice fishing: the line whipping out, the bobber plopping in, a bite's tug, and a fish splashing out
  cast() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = stepBuf(); s.playbackRate.value = 0.5;
    f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 0.32);
  },
  plop() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.14);
  },
  // the line snapping (a sharp twang falling away), the fish slipping off (a little falling whoop), a reel click
  snap() { tone(1480, 0, 0.05, 'square', 0.18); tone(740, 0.03, 0.22, 'sawtooth', 0.12); tone(370, 0.08, 0.3, 'triangle', 0.12); },
  slip() { tone(700, 0, 0.12, 'sine', 0.2); tone(520, 0.1, 0.14, 'sine', 0.18); tone(340, 0.22, 0.2, 'sine', 0.15); },
  reel() { tone(1900 + Math.random() * 300, 0, 0.03, 'square', 0.06); },
  strain() { tone(160, 0, 0.18, 'sawtooth', 0.08); },
  bite() { tone(988, 0, 0.09, 'square', 0.12); tone(1318, 0.09, 0.12, 'square', 0.12); tone(988, 0.2, 0.09, 'square', 0.1); },
  splash() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    for (const [dt, r] of [[0, 0.9], [0.07, 1.2], [0.15, 0.8]]) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = crunchBuf(); s.playbackRate.value = r; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.8; g.gain.value = 0.5;
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t + dt); s.stop(t + dt + 0.3);
    }
  },
  // a firework: a thin rising whistle, then a soft round boom with a crackly tail
  launch(v = 1) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.9);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035 * v, t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 1);
  },
  // v: loudness; far 0..1: from far away the crackle dulls and fades, and the boom rolls lower and longer
  boom(v = 1, far = 0) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(90 - far * 25, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.32 * v, t + 0.01); og.gain.exponentialRampToValueAtTime(0.001, t + 0.6 + far * 0.5);
    o.connect(og); og.connect(sfxBus); o.start(t); o.stop(t + 1.2);
    if (far > 0.85) return;
    for (const [dt, r] of [[0.15, 1.6], [0.3, 1.9], [0.45, 1.7]]) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = crunchBuf(); s.playbackRate.value = r; f.type = far > 0.3 ? 'bandpass' : 'highpass'; f.frequency.value = 1800 - far * 900; g.gain.value = 0.12 * v * (1 - far);
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t + dt); s.stop(t + dt + 0.3);
    }
  },
  // footstep, played the moment a foot lands: a granular crunch on snow (lots of tiny packed-snow
  // crackles), a firm heel tap with a little scuff on roads and paving
  // a snowball bursting: a deep soft thump and a long crumbly crunch
  burst() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.5, t + 0.006); og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(og); og.connect(sfxBus); o.start(t); o.stop(t + 0.25);
    for (const [dt, rate, vol] of [[0, 0.55, 0.9], [0.05, 0.75, 0.6], [0.12, 0.45, 0.45]]) {
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = crunchBuf(); s.playbackRate.value = rate;
      lp.type = 'lowpass'; lp.frequency.value = 1800; g.gain.value = vol;
      s.connect(lp); lp.connect(g); g.connect(sfxBus); s.start(t + dt); s.stop(t + dt + 0.6);
    }
  },
  // a skate stroke: the blade biting the ice and pushing off (a short scrape)
  skateKick(v = 1) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = crunchBuf(); s.playbackRate.value = 1.2 + Math.random() * 0.2;
    f.type = 'lowpass'; f.frequency.value = 1700 + Math.random() * 300; f.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * v, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 0.3);
  },
  step(snow) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (snow) {
      const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = crunchBuf(); s.playbackRate.value = 0.9 + Math.random() * 0.2;
      hp.type = 'highpass'; hp.frequency.value = 350; lp.type = 'lowpass'; lp.frequency.value = 3200 + Math.random() * 600;
      g.gain.value = 0.7;
      s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 0.3);
    } else {
      // heel: a short low knock
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(150 + Math.random() * 20, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.06);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.32, t + 0.004); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(og); og.connect(sfxBus); o.start(t); o.stop(t + 0.1);
      // sole: a crisp tap of filtered noise
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = stepBuf(); s.playbackRate.value = 0.9 + Math.random() * 0.25;
      f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 400; f.Q.value = 1.1;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.26, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + 0.08);
    }
  },
};
let stepB = null, stepGen = -1;
function stepBuf() {
  if (stepB && stepGen === gen) return stepB;
  stepB = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate); stepGen = gen;
  const d = stepB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.4);
  return stepB;
}
// a few snow crunches made of many tiny crackles under a quick swell-and-fade, picked at random
let crunchB = [], crunchGen = -1;
function crunchBuf() {
  if (crunchGen !== gen) { crunchB = []; crunchGen = gen; }
  if (crunchB.length < 5) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.24), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const n = 26 + Math.floor(Math.random() * 16);
    for (let k = 0; k < n; k++) {
      const u = Math.pow(Math.random(), 1.6), at = Math.floor(u * len * 0.8), w = Math.floor(sr * (0.0015 + Math.random() * 0.004));
      const env = Math.sin(Math.min(1, u * 5) * Math.PI / 2) * (1 - u * 0.9), amp = (0.35 + Math.random() * 0.65) * env;
      for (let i = 0; i < w && at + i < len; i++) d[at + i] += (Math.random() * 2 - 1) * amp * (1 - i / w);
    }
    // a soft bed of compressed-snow hiss under the crackles
    for (let i = 0; i < len; i++) { const u = i / len; d[i] += (Math.random() * 2 - 1) * 0.12 * Math.exp(-u * 9) * Math.min(1, u * 40); }
    crunchB.push(b);
    return b;
  }
  return crunchB[Math.floor(Math.random() * crunchB.length)];
}

// Vehicle sound: engine hum for cars/truck/moto; the sleigh only makes a soft swish of runners over snow
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const engine = {
  nodes: null, kind: null, g: -1, bellT: 0,
  stop() {
    const n = this.nodes; this.nodes = null; this.kind = null;
    if (!n || !ctx) return;
    try { const t = ctx.currentTime; n.out.gain.cancelScheduledValues(t); n.out.gain.setTargetAtTime(0, t, 0.08); setTimeout(() => { n.srcs.forEach(o => { try { o.stop(); } catch {} }); n.out.disconnect(); }, 500); } catch {}
  },
  start(kind) {
    this.stop(); if (!ctx) return;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(sfxBus);
    const srcs = [];
    if (kind === 'sleigh' || kind === 'skate') {
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
      if (kind === 'skate') { f.type = 'lowpass'; f.frequency.value = 1300; f.Q.value = 0.4; }
      s.connect(f); f.connect(out); s.start(); srcs.push(s);
      this.nodes = { out, srcs, f };
    } else {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter();
      o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.Q.value = 3;
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(out); o1.start(); o2.start(); srcs.push(o1, o2);
      this.nodes = { out, srcs, f, o1, o2 };
    }
    this.kind = kind; this.g = gen;
  },
  // kind: vehicle kind/id or null when on foot; speed m/s; throttle 0..1
  update(kind, speed, throttle, dt, onSnow = true) {
    if (!ctx || ctx.state !== 'running' || muted || !kind) { if (this.nodes) this.stop(); return; }
    if (this.kind !== kind || this.g !== gen || !this.nodes) this.start(kind);
    const n = this.nodes, t = ctx.currentTime, sp = Math.abs(speed);
    if (kind === 'skate') { // blades hissing over the ice, louder and brighter with speed
      n.out.gain.setTargetAtTime(Math.min(0.045, sp * 0.008), t, 0.25); n.f.frequency.setTargetAtTime(1100 + sp * 60, t, 0.25);
      return;
    }
    if (kind === 'sleigh') {
      n.out.gain.setTargetAtTime(onSnow ? Math.min(0.11, sp * 0.006) : 0, t, 0.12); n.f.frequency.setTargetAtTime(700 + sp * 35, t, 0.1);
      return;
    }
    // a few gears: the revs climb through each and drop back at each change, and top gear is long, so
    // at full speed the engine settles to a steady, middling hum instead of screaming at the top
    const base = kind === 'truck' ? 34 : kind === 'moto' ? 62 : 46;
    const G = kind === 'truck' ? [0, 3.5, 7.5, 20] : [0, 4.5, 9, 22];
    let gi = 0; while (gi < G.length - 2 && sp > G[gi + 1]) gi++;
    const rpm = clamp01((sp - G[gi]) / (G[gi + 1] - G[gi])) * 0.75 + (gi ? 0.25 : 0.1) + throttle * 0.12;
    const wob = 1 + Math.sin(t * 6.3) * 0.006 + Math.sin(t * 2.1) * 0.008;
    const f = base * (1 + rpm * (kind === 'moto' ? 1.6 : 1.25)) * wob;
    const tc = gi !== this.gear ? 0.16 : 0.09; this.gear = gi;
    n.o1.frequency.setTargetAtTime(f, t, tc); n.o2.frequency.setTargetAtTime(f * 0.5, t, tc);
    n.f.frequency.setTargetAtTime(240 + rpm * 520 + throttle * 220, t, 0.1);
    n.out.gain.setTargetAtTime(0.07 + throttle * 0.06 + Math.min(0.06, sp * 0.002), t, 0.1);
  },
};

// ---------------- background music: public-domain carols ----------------
// melody: "NOTE:beats" tokens (R = rest); chords: one root per bar (bass + fifth)
export const SONGS = [
  {
    id: 'jingle', name: '징글벨', bpm: 168, bar: 4, bells: true,
    melody: 'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4 F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2 ' +
            'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4 F4:1 F4:1 F4:1 F4:1 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 G4:1 G4:1 F4:1 D4:1 C4:4',
    chords: 'C C C C F C G G C C C C F C G C',
  },
  {
    id: 'joy', name: '기쁘다 구주 오셨네', bpm: 132, bar: 2, bells: true, chords: 'auto', key: ['D', 'G', 'A'],
    melody: 'D5:1 C#5:0.75 B4:0.25 A4:1.5 G4:0.5 F#4:1 E4:1 D4:1.5 A4:0.5 B4:1.5 B4:0.5 C#5:1.5 C#5:0.5 D5:2.5 D5:0.5 ' +
            'D5:0.5 C#5:0.5 B4:0.5 A4:0.5 A4:0.75 G4:0.25 F#4:0.5 D5:0.5 D5:0.5 C#5:0.5 B4:0.5 A4:0.5 A4:0.75 G4:0.25 F#4:0.5 F#4:0.5 ' +
            'F#4:0.5 F#4:0.5 F#4:0.5 F#4:0.25 G4:0.25 A4:1.5 G4:0.25 F#4:0.25 E4:0.5 E4:0.5 E4:0.5 E4:0.25 F#4:0.25 G4:1.5 F#4:0.25 E4:0.25 ' +
            'D4:0.5 D5:1 B4:0.5 A4:0.75 G4:0.25 F#4:0.5 G4:0.5 F#4:1 E4:1 D4:2 R:2',
  },
  {
    id: 'wish', name: '메리 크리스마스', bpm: 172, bar: 3, bells: true, pickup: 1,
    melody: 'D4:1 G4:1 G4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:1 E4:1 E4:1 A4:1 A4:0.5 B4:0.5 A4:0.5 G4:0.5 F#4:1 D4:1 D4:1 B4:1 B4:0.5 C5:0.5 B4:0.5 A4:0.5 G4:1 E4:1 D4:0.5 D4:0.5 E4:1 A4:1 F#4:1 G4:2 R:1',
    chords: 'G C A D B E C G',
  },
  {
    id: 'deck', name: '덱 더 홀스', bpm: 150, bar: 4, bells: true,
    melody: 'G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 C4:1 B3:1 C4:4 ' +
            'G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 C4:1 B3:1 C4:4 ' +
            'D4:1.5 E4:0.5 F4:1 D4:1 E4:1.5 F4:0.5 G4:1 D4:1 E4:0.5 F#4:0.5 G4:1 A4:0.5 B4:0.5 C5:1 B4:1 A4:1 G4:4 ' +
            'G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 A4:0.5 A4:0.5 A4:0.5 A4:0.5 G4:1.5 F4:0.5 E4:1 D4:1 C4:4',
    chords: 'C C G C C C G C G G D G C C F C',
  },
];
const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const midi = (n) => { const m = n.match(/^([A-G]#?)(\d)$/); return (Number(m[2]) + 1) * 12 + NOTE[m[1]]; };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
SONGS.forEach(s => {
  let t = 0; s.notes = s.melody.trim().split(/\s+/).map(tok => { const [n, b] = tok.split(':'); const e = { t, b: Number(b), m: n === 'R' ? null : midi(n) }; t += Number(b); return e; });
  s.beats = t;
  if (s.chords === 'auto') { // pick, per bar, the key chord (I, IV, V) that fits the most melody notes
    const nBars = Math.ceil(t / s.bar), out = [];
    const tri = (r) => { const m = NOTE[r]; return [m % 12, (m + 4) % 12, (m + 7) % 12]; };
    for (let i = 0; i < nBars; i++) {
      const notes = s.notes.filter(n => n.m != null && n.t >= i * s.bar && n.t < (i + 1) * s.bar);
      let best = s.key[0], bs = -1;
      for (const r of s.key) { const tones = tri(r); const sc = notes.reduce((a, n) => a + (tones.includes(n.m % 12) ? n.b * (n.t === i * s.bar ? 2 : 1) : 0), 0) + (r === s.key[0] ? 0.1 : 0); if (sc > bs) { bs = sc; best = r; } }
      out.push(best);
    }
    s.chords = out.join(' ');
  }
  const roots = s.chords.split(/\s+/); s.bass = roots.map((r, i) => ({ t: (s.pickup || 0) + i * s.bar, m: midi(r + '2') }));
});

function voice(freq, at, dur, vol, kind) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  if (kind === 'bell') {
    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'sine'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 3.01;
    g2.gain.value = 0.18; o2.connect(g2); g2.connect(g);
    o2.start(at); o2.stop(at + dur + 1.2);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.001, at + Math.max(0.5, dur * 1.6));
  } else {
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.05); g.gain.setValueAtTime(vol, at + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  }
  o.connect(g); g.connect(musicBus); o.start(at); o.stop(at + dur + 1.2);
}
function jingle(at) {
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 6000; g.gain.value = 0.25;
  s.connect(f); f.connect(g); g.connect(musicBus); s.start(at);
}

export const music = {
  choice: 'all', song: null, idx: 0, start: 0, nextNote: 0, nextBass: 0, nextBeat: 0, timer: null, saved: null, wall0: 0,
  // (re)start the music. When it was playing (or was paused on leaving the page) the same song
  // carries on from where it was, instead of starting over or jumping to another song
  set(choice) {
    const from = this.saved || this.where(); this.saved = null;
    this.choice = choice; this.stop();
    if (choice === 'off' || !ctx) return;
    if (from && from.choice === choice) { this.idx = from.idx; this.begin(ctx.currentTime + 0.3, from.pos); }
    else {
      this.idx = choice === 'all' ? Math.floor(Math.random() * SONGS.length) : Math.max(0, SONGS.findIndex(s => s.id === choice));
      this.begin(ctx.currentTime + 0.3);
    }
    this.timer = setInterval(() => this.tick(), 60);
  },
  // start the current song at beat `pos` (0: from the top), sounding at audio time `at`
  begin(at, pos = 0) {
    const s = this.song = SONGS[this.idx], spb = 60 / s.bpm;
    this.start = at - pos * spb;
    this.nextNote = pos > 0 ? s.notes.findIndex(n => n.t >= pos) : 0; if (this.nextNote < 0) this.nextNote = s.notes.length;
    this.nextBass = pos > 0 ? s.bass.findIndex(b => b.t >= pos) : 0; if (this.nextBass < 0) this.nextBass = s.bass.length;
    this.nextBeat = Math.ceil(pos);
    // the song's beat 0 on the wall clock: the position survives the audio being rebuilt
    this.wall0 = performance.now() / 1000 + (at - ctx.currentTime) - pos * spb;
    this.onSong?.(s);
  },
  // the song playing and how far into it (in beats), or null
  where() { if (!this.song || !this.timer) return null; return { choice: this.choice, idx: this.idx, pos: Math.max(0, (performance.now() / 1000 - this.wall0) * this.song.bpm / 60) }; },
  // leaving the page: remember where we are, then go quiet
  pause() { const w = this.where(); if (w) this.saved = w; this.stop(); },
  // a fresh start (a song picked from the menu): forget any saved place
  reset() { this.saved = null; this.stop(); },
  stop() { clearInterval(this.timer); this.timer = null; this.song = null; },
  tick() {
    if (!ctx || !this.song) return;
    const s = this.song, spb = 60 / s.bpm, horizon = ctx.currentTime + 0.35;
    while (this.nextNote < s.notes.length && this.start + s.notes[this.nextNote].t * spb < horizon) {
      const n = s.notes[this.nextNote++]; if (n.m != null) voice(hz(n.m + 12), this.start + n.t * spb, n.b * spb, 0.32, 'bell');
    }
    while (this.nextBass < s.bass.length && this.start + s.bass[this.nextBass].t * spb < horizon) {
      const b = s.bass[this.nextBass++], at = this.start + b.t * spb, d = s.bar * spb * 0.95;
      voice(hz(b.m), at, d, 0.2, 'pad'); voice(hz(b.m + 7 + 12), at, d, 0.06, 'pad');
      // cheerful off-beat chord plucks (major triad) on every half beat after the first
      for (let k = 0.5; k < s.bar; k += 1) for (const iv of [12, 16, 19]) voice(hz(b.m + 12 + iv), at + k * spb, spb * 0.35, 0.035, 'bell');
    }
    if (s.bells) while (this.nextBeat < s.beats && this.start + this.nextBeat * spb < horizon) { jingle(this.start + this.nextBeat * spb); this.nextBeat += 1; }
    if (this.nextNote >= s.notes.length && ctx.currentTime > this.start + s.beats * spb + 0.6) {
      if (this.choice === 'all') this.idx = (this.idx + 1) % SONGS.length;
      this.begin(ctx.currentTime + 0.8);
    }
  },
};
