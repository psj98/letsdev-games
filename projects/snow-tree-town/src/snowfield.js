// Snowman making anywhere there is snow: press ⛄ to start a snowball, walk across the snow and
// it rolls along in front of you, growing as it goes (not over roads or the plaza); press again to set it
// down. Set a smaller ball onto a bigger one to stack it; three balls make a snowman, which gets a
// face, arms and a hat of its own and pays a coin reward.
import * as THREE from 'three';
import { part, merge, T, box, cyl, sph, cone } from './geo.js';
import { lampify } from './lamplight.js';

const R0 = 0.22, RMAX = 1.05, GROW = 0.03; // starting radius, largest, metres of radius per metre rolled
const SINK = 0.85;                          // how far each ball settles into the one below (x its radius)
const MAX_PILES = 16, REWARD = 20;

export class SnowField {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.geo = new THREE.IcosahedronGeometry(1, 3);
    // a faint blue-grey speckle so a rolling ball visibly turns
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#fbfdff'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 90; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(170,190,215,0.35)' : 'rgba(255,255,255,0.9)'; g.fillRect(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 3, 2 + Math.random() * 3); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = lampify(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, flatShading: true }));
    this.decoMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    this.held = null;   // { mesh, r }
    this.piles = [];    // { x, z, y, balls: [{ r, mesh, y }], col, done, deco }
    this.made = 0;
    this.bits = [];     // chunks of a broken snowball, flying apart: { m, v, s, life }
    this.melting = [];  // piles making room for a new one: { p, t }
  }

  // snowy ground: not a road, the plaza, the ice, or under a house
  near(p) { return this.world.isSnow(p.x, p.z); }

  ballMesh(r) { const m = new THREE.Mesh(this.geo, this.mat); m.scale.setScalar(r); m.castShadow = m.receiveShadow = true; this.scene.add(m); return m; }

  // where the held ball sits: just in front of the character, resting on the snow
  heldSpot(pl) {
    const r = this.held.r, d = 0.55 + r;
    const x = pl.pos.x + Math.sin(pl.heading) * d, z = pl.pos.z + Math.cos(pl.heading) * d;
    return { x, z, y: this.world.groundAt(x, z) + r * SINK };
  }

  // the pile a ball set down at (x,z) would go onto, if any
  pileAt(x, z, r) { return this.piles.find(p => !p.done && Math.hypot(p.x - x, p.z - z) < p.balls[0].r + r * 0.6 + 0.5); }

  // the button: start a ball, or set the one you hold down. Returns a message for the toast.
  action(pl) {
    if (!this.held) {
      if (!this.near(pl.pos)) return null;
      const d = 0.55 + R0;
      if (!this.world.isSnow(pl.pos.x + Math.sin(pl.heading) * d, pl.pos.z + Math.cos(pl.heading) * d)) return { msg: '눈이 있는 쪽을 보고 시작해 주세요', no: true };
      this.held = { r: R0, mesh: this.ballMesh(R0) };
      this.place(pl, 0);
      return { msg: '눈 위를 걸으면 눈덩이가 커져요.\n⛄를 다시 누르면 내려놓아요' };
    }
    const s = this.heldSpot(pl), r = this.held.r;
    const pile = this.pileAt(s.x, s.z, r);
    if (pile) {
      const top = pile.balls[pile.balls.length - 1];
      if (r > top.r * 0.92) return { msg: '위에 올리는 눈덩이는 아래 것보다 작아야 해요', no: true };
      const y = top.y + top.r * SINK + r * SINK;
      const m = this.held.mesh; m.position.set(pile.x, y, pile.z);
      pile.balls.push({ r, mesh: m, y }); this.held = null;
      if (pile.balls.length >= 3) { this.finish(pile, Math.atan2(pl.pos.x - pile.x, pl.pos.z - pile.z)); return { msg: `눈사람 완성! 코인 +${REWARD}`, done: true, coins: REWARD }; }
      return { msg: '하나 더 올리면 눈사람이 돼요!' };
    }
    if (r < 0.4) return { msg: '조금 더 굴려서 크게 만들어 보세요', no: true };
    if (!this.world.isSnow(s.x, s.z)) return { msg: '눈 위에만 내려놓을 수 있어요', no: true };
    if (this.world.blocked(s.x, s.z, r * 0.9)) return { msg: '여기엔 내려놓을 수 없어요', no: true };
    // only so many at once: make room by melting the oldest (a lone ball or unfinished pile before a finished snowman)
    let gone = null;
    if (this.piles.length >= MAX_PILES) {
      const old = this.piles.find(p => !p.done) || this.piles[0];
      gone = old.done ? '눈사람이' : '눈덩이가';
      this.piles.splice(this.piles.indexOf(old), 1); this.melt(old);
    }
    const m = this.held.mesh; m.position.set(s.x, s.y, s.z);
    const col = this.world.addCircle(s.x, s.z, r * 0.9);
    this.piles.push({ x: s.x, z: s.z, balls: [{ r, mesh: m, y: s.y }], col, done: false });
    this.held = null;
    if (gone) return { msg: `눈덩이·눈사람은 ${MAX_PILES}개까지 둘 수 있어서 가장 오래된 ${gone} 녹았어요` };
    const n = this.piles.length;
    return { msg: '더 작은 눈덩이를 만들어 위에 올려 보세요' + (n >= MAX_PILES - 3 ? ` (${n}/${MAX_PILES}${n >= MAX_PILES ? ', 다음엔 가장 오래된 게 녹아요' : ''})` : '') };
  }

  remove(p) { for (const b of p.balls) this.scene.remove(b.mesh); if (p.sm) this.scene.remove(p.sm.holder); this.unlist(p); this.world.removeCollider(p.col); }
  unlist(p) { if (!p.sm) return; const L = this.world.snowmen, i = L.indexOf(p.sm); if (i >= 0) L.splice(i, 1); }
  // sink and shrink away over a second and a half, then gone
  melt(p) { this.world.removeCollider(p.col); this.unlist(p); this.melting.push({ p, t: 1.5 }); }

  // dropped without being set down (left the field, got into a vehicle, ...)
  breakHeld() { if (!this.held) return false; this.scene.remove(this.held.mesh); this.held = null; return true; }

  // the held ball bursts (rolled off the snow, or into something): chunks of snow fly apart and settle
  shatter() {
    const h = this.held; if (!h) return null;
    const p = h.mesh.position.clone(), r = h.r;
    this.scene.remove(h.mesh); this.held = null;
    const n = 8 + Math.round(r * 10);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u);
      const dx = Math.cos(a) * q, dy = Math.abs(u), dz = Math.sin(a) * q;
      const s = r * (0.18 + Math.random() * 0.22), m = new THREE.Mesh(this.geo, this.mat);
      m.scale.setScalar(s); m.castShadow = true; m.position.set(p.x + dx * r * 0.5, p.y + dy * r * 0.4, p.z + dz * r * 0.5);
      m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
      const sp = (1.6 + Math.random() * 2.4) * (0.7 + r);
      this.scene.add(m);
      this.bits.push({ m, s, v: new THREE.Vector3(dx * sp, 2 + dy * 3 + Math.random() * 1.5, dz * sp), life: 1.3 + Math.random() * 0.6 });
    }
    return { x: p.x, y: p.y, z: p.z, r };
  }

  // the chunks fly, fall, skid to a stop on the snow and melt away; old piles melt to make room
  tick(dt) {
    for (let i = this.melting.length - 1; i >= 0; i--) {
      const o = this.melting[i], p = o.p; o.t -= dt; const k = Math.max(0, o.t / 1.5);
      for (const b of p.balls) { b.mesh.scale.set(b.r * (1 + (1 - k) * 0.3), b.r * k, b.r * (1 + (1 - k) * 0.3)); b.mesh.position.y = b.y * k + (this.world.groundAt(p.x, p.z)) * (1 - k); }
      if (p.sm) { p.sm.holder.scale.set(1, k, 1); p.sm.holder.position.y = this.world.groundAt(p.x, p.z) * (1 - k); }
      if (o.t <= 0) { for (const b of p.balls) this.scene.remove(b.mesh); if (p.sm) this.scene.remove(p.sm.holder); this.melting.splice(i, 1); }
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i], m = b.m;
      b.v.y -= 14 * dt; m.position.addScaledVector(b.v, dt);
      const gy = this.world.groundAt(m.position.x, m.position.z) + b.s * 0.55;
      if (m.position.y < gy) { m.position.y = gy; b.v.y = 0; b.v.x *= 0.82; b.v.z *= 0.82; }
      else { m.rotation.x += dt * 6; m.rotation.z += dt * 4; }
      b.life -= dt;
      if (b.life < 0.5) m.scale.setScalar(b.s * Math.max(0, b.life / 0.5));
      if (b.life <= 0) { this.scene.remove(m); this.bits.splice(i, 1); }
    }
  }

  // face, coal buttons, twig arms, a scarf and a hat, turned to face rot (toward the player)
  finish(pile, rot, k = ++this.made) {
    pile.done = true; pile.k = k; pile.rot = rot;
    const [b0, b1, b2] = pile.balls, P = [];
    const hr = b2.r, hy = b2.y, my = b1.y, mr = b1.r;
    P.push(part(cone(hr * 0.16, hr * 0.9, 8), 0xff8a2a, T(0, hy, hr + hr * 0.4, Math.PI / 2, 0, 0)));
    for (const sx of [-1, 1]) P.push(part(sph(hr * 0.1, 6, 4), 0x222222, T(sx * hr * 0.33, hy + hr * 0.28, hr * 0.88)));
    for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; P.push(part(sph(hr * 0.06, 5, 4), 0x222222, T(Math.sin(a) * hr * 0.45, hy - hr * 0.3 - Math.cos(a) * hr * 0.08, hr * 0.9))); }
    for (let i = 0; i < 3; i++) P.push(part(sph(mr * 0.09, 6, 4), 0x222222, T(0, my - mr * 0.45 + i * mr * 0.42, mr * 0.96 - Math.abs(i - 1) * mr * 0.06)));
    const scarf = [0xd8322f, 0x2f8f5a, 0x3f7fb0, 0xf28a2a, 0x7a4fb0][k % 5];
    const ny = hy - hr * SINK * 0.95;
    P.push(part(cyl(hr * 0.95, hr * 0.95, hr * 0.3, 14), scarf, T(0, ny, 0)));
    P.push(part(box(hr * 0.35, hr * 1.1, hr * 0.12), scarf, T(hr * 0.45, ny - hr * 0.5, hr * 0.85, 0.2, 0, 0.1)));
    // twig arms out of the middle ball: the left one fixed, the right one on a shoulder pivot so it can wave
    P.push(part(cyl(0.03, 0.035, 1.1, 5), 0x6e4a2a, T(-(mr + 0.4), my + mr * 0.25, 0, 0, 0, 1.05)));
    P.push(part(cyl(0.018, 0.02, 0.26, 4), 0x6e4a2a, T(-(mr + 0.85), my + mr * 0.55, 0, 0, 0, 0.4)));
    const arm = new THREE.Mesh(merge([
      part(cyl(0.03, 0.035, 1.1, 5), 0x6e4a2a, T(0.55, 0, 0, 0, 0, -Math.PI / 2)),
      part(cyl(0.018, 0.02, 0.26, 4), 0x6e4a2a, T(0.98, 0.1, 0, 0, 0, -0.6)),
      part(cyl(0.016, 0.018, 0.22, 4), 0x6e4a2a, T(0.98, -0.07, 0, 0, 0, -2.4)),
    ]), this.decoMat); arm.castShadow = true;
    const pivot = new THREE.Group(); pivot.position.set(mr - 0.08, my + mr * 0.25 - 0.275, 0); pivot.rotation.z = 0.52; pivot.add(arm);
    const hat = k % 3, top = hy + hr * 0.85;
    if (hat === 0) { P.push(part(cyl(hr * 0.8, hr * 0.8, 0.06, 14), 0x222a33, T(0, top, 0)), part(cyl(hr * 0.52, hr * 0.56, hr * 0.9, 14), 0x222a33, T(0, top + hr * 0.45, 0)), part(cyl(hr * 0.57, hr * 0.57, hr * 0.16, 14), 0xd8322f, T(0, top + hr * 0.12, 0))); }
    else if (hat === 1) { P.push(part(cone(hr * 0.8, hr * 1.5, 14), 0xd8322f, T(0, top + hr * 0.6, 0, -0.2, 0, 0.12)), part(cyl(hr * 0.85, hr * 0.85, hr * 0.25, 14), 0xffffff, T(0, top, 0)), part(sph(hr * 0.2, 8, 6), 0xffffff, T(hr * 0.2, top + hr * 1.3, -hr * 0.3))); }
    else { P.push(part(new THREE.SphereGeometry(hr * 0.95, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x3f7fb0, T(0, top - hr * 0.3, 0)), part(cyl(hr * 1.0, hr * 1.0, hr * 0.22, 14), 0xffffff, T(0, top - hr * 0.28, 0)), part(sph(hr * 0.26, 8, 6), 0xffffff, T(0, top + hr * 0.62, 0))); }
    const deco = new THREE.Mesh(merge(P), this.decoMat); deco.castShadow = true;
    const holder = new THREE.Group(); holder.position.set(pile.x, 0, pile.z); holder.rotation.y = rot; holder.add(deco, pivot);
    this.scene.add(holder);
    const gy = this.world.groundAt(pile.x, pile.z);
    pile.sm = { x: pile.x, z: pile.z, y: gy, rot, face: rot, holder, pivot, wave: 0, rest: 0.52, h: hy + hr - gy, own: true };
    this.world.snowmen.push(pile.sm);
  }

  // keep the held ball in front of the character, rolling and growing with every metre walked
  place(pl, dist) {
    const h = this.held; if (!h) return;
    if (dist > 0 && this.near(pl.pos)) {
      const r1 = Math.min(RMAX, h.r + dist * GROW); h.r = r1; h.mesh.scale.setScalar(r1);
      const ax = new THREE.Vector3(Math.cos(pl.heading), 0, -Math.sin(pl.heading));
      h.mesh.rotateOnWorldAxis(ax, dist / r1);
    }
    const s = this.heldSpot(pl); h.mesh.position.set(s.x, s.y, s.z);
  }

  // what is kept between visits: every ball set down, and the finished snowmen
  saveState() { return this.piles.map(p => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: p.balls.map(b => +b.r.toFixed(3)), k: p.done ? p.k : 0, rot: p.done ? +p.rot.toFixed(2) : 0 })); }
  loadState(list) {
    if (!Array.isArray(list)) return;
    for (const o of list.slice(-MAX_PILES)) {
      if (!o || !Array.isArray(o.r) || !o.r.length) continue;
      const pile = { x: o.x, z: o.z, balls: [], done: false };
      let y = this.world.groundAt(o.x, o.z), prev = null;
      for (const r0 of o.r.slice(0, 3)) {
        const r = Math.min(RMAX, Math.max(R0, +r0 || R0));
        y = prev ? prev.y + prev.r * SINK + r * SINK : y + r * SINK;
        const m = this.ballMesh(r); m.position.set(o.x, y, o.z); m.rotation.set(o.x * 3.1, o.z * 1.7, 0);
        prev = { r, mesh: m, y }; pile.balls.push(prev);
      }
      pile.col = this.world.addCircle(o.x, o.z, pile.balls[0].r * 0.9);
      this.piles.push(pile);
      if (pile.balls.length >= 3) { this.made = Math.max(this.made, o.k || 0); this.finish(pile, +o.rot || 0, o.k || ++this.made); }
    }
  }

  get holding() { return !!this.held; }
  get size() { return this.held ? this.held.r : 0; }
}
