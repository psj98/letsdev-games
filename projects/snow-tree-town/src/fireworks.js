import * as THREE from 'three';
import { sfx } from './audio.js';

// Fireworks over the plaza at night: now and then a show of a dozen or so rockets, each rising with a
// little spark trail and bursting into a ball of coloured sparks that droop and fade; quiet in between.
const COLORS = [[1, 0.22, 0.18], [1, 0.75, 0.15], [0.25, 0.75, 1], [0.35, 1, 0.4], [1, 0.35, 0.85], [1, 1, 1], [0.7, 0.4, 1]];
const N = 2400;

export class Fireworks {
  constructor(scene, cx, cz, gy) {
    this.cx = cx; this.cz = cz; this.gy = gy;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.mat = new THREE.PointsMaterial({ size: 2.4, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.visible = false; scene.add(this.pts);
    // each spark: position, velocity, age, life, colour
    this.p = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 1, life: 0, r: 0, g: 0, b: 0, drag: 1 }));
    this.free = 0; this.rockets = []; this.wait = 2.5; this.left = 0; this.on = false;
  }
  spark(x, y, z, vx, vy, vz, life, c, drag = 1.2) {
    for (let k = 0; k < N; k++) { const i = (this.free + k) % N, s = this.p[i]; if (s.a < s.life) continue;
      Object.assign(s, { x, y, z, vx, vy, vz, a: 0, life, r: c[0], g: c[1], b: c[2], drag }); this.free = (i + 1) % N; this.live = (this.live || 0) + 1; return; }
  }
  launch(player) {
    const x = this.cx + (Math.random() - 0.5) * 22, z = this.cz + (Math.random() - 0.5) * 22;
    const top = this.gy + 22 + Math.random() * 12, c = COLORS[Math.floor(Math.random() * COLORS.length)];
    const c2 = Math.random() < 0.35 ? COLORS[Math.floor(Math.random() * COLORS.length)] : c;
    this.rockets.push({ x, y: this.gy + 2, z, top, vy: 26 + Math.random() * 6, c, c2, kind: Math.random() < 0.25 ? 'ring' : Math.random() < 0.3 ? 'willow' : 'ball' });
    if (player) { const d = Math.hypot(player.x - x, player.z - z); if (d < 140) sfx.launch(Math.min(1, 1.3 - d / 110)); }
  }
  burst(r, player) {
    const n = r.kind === 'willow' ? 150 : r.kind === 'ring' ? 54 : 130, sp = r.kind === 'willow' ? 9 : 13 + Math.random() * 4;
    const tilt = Math.random() * Math.PI, ca = Math.cos(tilt), sa = Math.sin(tilt);
    for (let i = 0; i < n; i++) {
      let vx, vy, vz;
      if (r.kind === 'ring') { const a = i / n * Math.PI * 2; vx = Math.cos(a); vy = Math.sin(a) * ca; vz = Math.sin(a) * sa; }
      else { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, q = Math.sqrt(1 - u * u); vx = q * Math.cos(a); vy = u; vz = q * Math.sin(a); }
      const s = sp * (r.kind === 'ring' ? 1 : 0.8 + Math.random() * 0.25);
      this.spark(r.x, r.y, r.z, vx * s, vy * s, vz * s, r.kind === 'willow' ? 2.6 + Math.random() * 0.6 : 1.5 + Math.random() * 0.5, i % 3 === 0 ? r.c2 : r.c, r.kind === 'willow' ? 2.2 : 1.3);
    }
    for (let i = 0; i < 6; i++) this.spark(r.x, r.y, r.z, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, 0.18, [1.6, 1.5, 1.3], 4); // the flash
    // the bang comes after the flash, by how far away it burst (sound: ~340 m/s), quieter and duller the further
    if (player) { const d = Math.hypot(player.x - r.x, player.y - r.y, player.z - r.z), v = Math.max(0, 1 - d / 260) ** 1.4;
      if (v > 0.02) setTimeout(() => sfx.boom(v, Math.min(1, Math.max(0, (d - 40) / 180))), Math.min(1500, d / 340 * 1000)); }
  }
  // night: 0..1; player: where the listener stands
  update(dt, night, player) {
    const active = night > 0.6;
    if (active && !this.on) { this.on = true; this.wait = 2.5; this.left = 0; }
    if (!active) this.on = false;
    if (this.on) {
      this.wait -= dt;
      if (this.wait <= 0) {
        if (this.left <= 0) { this.left = 10 + Math.floor(Math.random() * 8); this.started = true; }
        this.launch(player); this.left--;
        this.wait = this.left > 0 ? (Math.random() < 0.25 ? 0.25 : 0.7 + Math.random() * 1.4) : 22 + Math.random() * 18; // a quiet spell after each show
        if (this.left > 0 && Math.random() < 0.2) { this.launch(player); this.left--; }
      }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.y += r.vy * dt; r.vy = Math.max(6, r.vy - 9 * dt);
      if (Math.random() < 0.8) this.spark(r.x + (Math.random() - 0.5) * 0.2, r.y - 0.4, r.z + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.6, -2, (Math.random() - 0.5) * 0.6, 0.45, [1, 0.8, 0.5], 2);
      if (r.y >= r.top) { this.burst(r, player); this.rockets.splice(i, 1); }
    }
    // quiet between shows: nothing in the air, so nothing to update or draw
    if (!this.rockets.length && !this.live) { if (this.pts.visible) this.pts.visible = false; return; }
    let any = this.rockets.length > 0, live = 0;
    for (let i = 0; i < N; i++) {
      const s = this.p[i], j = i * 3;
      if (s.a >= s.life) { if (this.col[j] || this.col[j + 1] || this.col[j + 2]) { this.col[j] = this.col[j + 1] = this.col[j + 2] = 0; } continue; }
      any = true; live++; s.a += dt;
      const dr = Math.exp(-s.drag * dt); s.vx *= dr; s.vy = s.vy * dr - 5.5 * dt; s.vz *= dr;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const k = 1 - s.a / s.life, f = Math.pow(k, 1.3) * (s.a < 0.1 ? 2.4 : 1.45) * (s.a > s.life * 0.55 && Math.random() < 0.3 ? 0.3 : 1); // bright, with a crackling twinkle as it fades
      this.pos[j] = s.x; this.pos[j + 1] = s.y; this.pos[j + 2] = s.z;
      this.col[j] = s.r * f; this.col[j + 1] = s.g * f; this.col[j + 2] = s.b * f;
    }
    this.live = live; this.pts.visible = any;
    if (any) { this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true; }
  }
}
