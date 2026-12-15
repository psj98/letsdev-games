import * as THREE from 'three';
import { part, merge, T, box, cyl, sph, cone } from './geo.js';
import { clamp, lerp } from './noise.js';
import { lampify } from './lamplight.js';
import { pushOutBox } from './collide.js';
import { BOUND, wallT, WALL_STOP, onIce } from './world.js';

const mat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }));
const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c0, emissiveIntensity: 0.3 });
const mk = (parts, m = mat) => { const x = new THREE.Mesh(merge(parts), m); x.castShadow = true; x.receiveShadow = true; return x; };

function wheel(r, w) {
  const g = new THREE.Group();
  g.add(mk([part(cyl(r, r, w, 14), 0x22262b, T(0, 0, 0, 0, 0, Math.PI / 2)), part(cyl(r * 0.55, r * 0.55, w + 0.02, 10), 0xd0d4da, T(0, 0, 0, 0, 0, Math.PI / 2)), part(box(w + 0.04, r * 0.3, r * 0.3), 0x9aa0a8)]));
  return g;
}

export const TRACK = { car: { w: 0.3, xs: [0.9, -0.9], back: 1.25 }, truck: { w: 0.4, xs: [1.1, -1.1], back: 1.5 }, moto: { w: 0.18, xs: [0], back: 0.72 }, sleigh: { w: 0.1, xs: [0.75, -0.75], back: 0.6 } };

// every vehicle is capped at 50 km/h (13.9 m/s)
export const DEFS = {
  car:   { name: '자동차',   max: 13.9, accel: 8, turn: 1.9, L: 3.8, W: 1.8, r: 1.6, seat: [0, 0.75, -0.1], cam: 26, kind: 'land' },
  truck: { name: '트럭',     max: 12.5, accel: 6,  turn: 1.4, L: 5.4, W: 2.3, r: 2.2, seat: [0, 1.35, 1.1], cam: 30, kind: 'land' },
  moto:  { name: '오토바이', max: 13.9, accel: 10, turn: 2.4, L: 2.2, W: 0.7, r: 0.9, seat: [0, 0.62, -0.2], cam: 22, kind: 'land' },
  sleigh:{ name: '루돌프 썰매', max: 13.9, accel: 8, turn: 2.0, L: 2.6, W: 1.0, r: 1.0, seat: [0, 0.8, -0.5], cam: 28, kind: 'sleigh' },
};

// body paint: each new vehicle takes the next colour of a shuffled palette, so no two look alike
const PAINT = [0xd8322f, 0x2f6fb0, 0x2f8f5a, 0xf2c14e, 0x7a4fb0, 0xf28a2a, 0x4fb3c4, 0xe86a9a, 0xf4f6fa, 0x3a3f48, 0x8a5a36, 0x9ccf5a];
let paintBag = [];
function nextPaint() { if (!paintBag.length) { paintBag = PAINT.slice(); for (let i = paintBag.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [paintBag[i], paintBag[k]] = [paintBag[k], paintBag[i]]; } } return paintBag.pop(); }

function buildCar(color = 0xd8322f) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  body.add(mk([
    part(box(1.8, 0.6, 3.8), color, T(0, 0.65, 0)),
    part(box(1.6, 0.6, 2.0), color, T(0, 1.2, -0.25)),
    part(box(1.5, 0.5, 0.06), 0x9ccbe6, T(0, 1.2, 0.76, -0.25, 0, 0)),
    part(box(1.5, 0.45, 0.06), 0x9ccbe6, T(0, 1.2, -1.26, 0.25, 0, 0)),
    part(box(1.62, 0.42, 1.6), 0x9ccbe6, T(0, 1.22, -0.25)),
    part(box(1.65, 0.12, 2.05), 0xf7f9fc, T(0, 1.56, -0.25)),
    part(box(1.84, 0.2, 0.2), 0x9aa0a8, T(0, 0.45, 1.9)), part(box(1.84, 0.2, 0.2), 0x9aa0a8, T(0, 0.45, -1.9)),
    part(box(0.3, 0.14, 0.05), 0xff3030, T(0.65, 0.75, -1.92)), part(box(0.3, 0.14, 0.05), 0xff3030, T(-0.65, 0.75, -1.92)),
    // roof wreath
    part(new THREE.TorusGeometry(0.35, 0.1, 6, 12), 0x2f7d4a, T(0, 1.68, -0.25, Math.PI / 2)),
    part(sph(0.1, 6, 4), 0xd8322f, T(0, 1.7, 0.1)),
  ]));
  body.add(mk([part(box(0.32, 0.18, 0.05), 0xffffff, T(0.6, 0.75, 1.92)), part(box(0.32, 0.18, 0.05), 0xffffff, T(-0.6, 0.75, 1.92))], glow));
  const wheels = [];
  for (const [x, z] of [[0.9, 1.2], [-0.9, 1.2], [0.9, -1.25], [-0.9, -1.25]]) { const w = wheel(0.38, 0.28); w.position.set(x, 0.38, z); body.add(w); wheels.push(w); }
  return { g, body, wheels };
}

// what the truck carries in its bed (floor at y 1.05, x within ±1.04, z from -2.59 to 0.55):
// trucks take turns with a bundle of logs and a load of netted Christmas trees
let cargoN = 0;
function truckCargo() {
  const P = [], kind = cargoN++ % 2;
  if (kind === 0) { // logs, stacked in uneven rows and strapped down
    const bark = [0x6b4428, 0x7a5232, 0x5e3b22], rows = [[[-0.76, 0.2], [-0.33, 0.22], [0.12, 0.21], [0.58, 0.2]], [[-0.55, 0.19], [-0.1, 0.21], [0.37, 0.2]], [[-0.3, 0.18], [0.16, 0.19]]];
    let y = 1.05;
    rows.forEach((row, ri) => { const ry = y + 0.2; row.forEach(([x, r], i) => { const zs = -1.02 + ((i * 7 + ri * 3) % 5 - 2) * 0.05, L = 2.75 - ((i + ri) % 3) * 0.12;
      P.push(part(cyl(r, r, L, 10), bark[(i + ri) % 3], T(x, ry, zs, Math.PI / 2)));
      for (const e of [-1, 1]) P.push(part(cyl(r * 0.86, r * 0.86, 0.02, 10), 0xd9b48a, T(x, ry, zs + e * L / 2, Math.PI / 2))); }); y += 0.36; });
    for (const z of [-1.9, -0.25]) P.push(part(box(2.12, 0.035, 0.09), 0xd8322f, T(0, 1.98, z)), part(box(0.035, 0.85, 0.09), 0xd8322f, T(1.06, 1.55, z)), part(box(0.035, 0.85, 0.09), 0xd8322f, T(-1.06, 1.55, z)));
  } else { // Christmas trees lying in the bed, butts to the tailgate, wrapped in twine
    for (const [x, s, tilt] of [[-0.5, 1, 0.08], [0.47, 0.88, -0.05]]) {
      const lean = Math.PI / 2 - 0.12, y0 = 1.45 + (1 - s) * 0.1;
      P.push(part(cyl(0.08, 0.1, 0.5, 6), 0x6b4a2e, T(x, y0 - 0.05, -2.45, lean, 0, 0)));
      for (const [k, r, h, c] of [[0, 0.48, 0.9, 0x2c5e3f], [0.5, 0.42, 0.85, 0x336b48], [0.98, 0.35, 0.75, 0x2c5e3f], [1.42, 0.26, 0.65, 0x3a7550]]) {
        const z = -2.25 + (k + h / 2) * s;
        P.push(part(cone(r * s, h * s, 10), c, T(x, y0 + 0.025 * k, z, lean, tilt, 0, 1, 1, 0.82)));
      }
      for (const k of [0.35, 1.2]) P.push(part(new THREE.TorusGeometry(0.4 * s * (1 - k * 0.28), 0.02, 4, 14), 0xc9a56a, T(x, y0 + 0.02, -2.2 + k * s)));
    }
  }
  return P;
}
function buildTruck(color = 0x3f7fb0) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  body.add(mk([
    part(box(2.3, 0.5, 5.4), 0x2f4f6f, T(0, 0.8, 0)),
    part(box(2.2, 1.4, 1.8), color, T(0, 1.75, 1.5)),
    part(box(2.0, 0.7, 0.06), 0x9ccbe6, T(0, 2.0, 2.42)),
    part(box(2.24, 0.6, 1.2), 0x9ccbe6, T(0, 2.0, 1.4)),
    part(box(2.25, 0.15, 1.85), 0xf7f9fc, T(0, 2.5, 1.5)),
    part(box(2.3, 0.6, 0.12), 0x3f7fb0, T(0, 1.3, -2.65)),
    part(box(0.12, 0.6, 3.0), 0x3f7fb0, T(1.1, 1.3, -1.15)), part(box(0.12, 0.6, 3.0), 0x3f7fb0, T(-1.1, 1.3, -1.15)),
    ...truckCargo(),
    part(box(0.3, 0.14, 0.05), 0xff3030, T(0.85, 0.85, -2.72)), part(box(0.3, 0.14, 0.05), 0xff3030, T(-0.85, 0.85, -2.72)),
  ]));
  body.add(mk([part(box(0.35, 0.22, 0.05), 0xffffff, T(0.75, 1.15, 2.42)), part(box(0.35, 0.22, 0.05), 0xffffff, T(-0.75, 1.15, 2.42))], glow));
  const wheels = [];
  for (const [x, z] of [[1.1, 1.6], [-1.1, 1.6], [1.1, -1.5], [-1.1, -1.5]]) { const w = wheel(0.5, 0.36); w.position.set(x, 0.5, z); body.add(w); wheels.push(w); }
  return { g, body, wheels };
}

function buildMoto(color = 0x1f5e45) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  body.add(mk([
    part(box(0.36, 0.4, 1.3), color, T(0, 0.75, 0)),
    part(box(0.4, 0.3, 0.6), 0xf2c14e, T(0, 0.95, 0.35)),
    part(box(0.34, 0.12, 0.7), 0x222222, T(0, 0.98, -0.25)),
    part(cyl(0.04, 0.04, 0.8, 6), 0x9aa0a8, T(0, 1.3, 0.5, 0, 0, Math.PI / 2)), // handlebar, pulled back to the rider's hands
    part(cyl(0.035, 0.035, 0.12, 6), 0x222222, T(0.36, 1.3, 0.5, 0, 0, Math.PI / 2)), part(cyl(0.035, 0.035, 0.12, 6), 0x222222, T(-0.36, 1.3, 0.5, 0, 0, Math.PI / 2)),
    part(cyl(0.04, 0.04, 0.72, 6), 0x9aa0a8, T(0, 0.98, 0.68, -0.48, 0, 0)),
    part(box(0.3, 0.12, 0.3), 0x9aa0a8, T(0, 0.5, -0.35)),
    part(box(0.36, 0.06, 0.5), 0x3a3f46, T(0, 0.98, -0.82)), part(box(0.04, 0.4, 0.04), 0x9aa0a8, T(0.15, 0.78, -0.82)), part(box(0.04, 0.4, 0.04), 0x9aa0a8, T(-0.15, 0.78, -0.82)), // a little rack behind the seat for the pet
  ]));
  body.add(mk([part(sph(0.1, 8, 6), 0xffffff, T(0, 1.05, 0.88))], glow));
  const wheels = [];
  for (const z of [0.78, -0.72]) { const w = wheel(0.34, 0.16); w.position.set(0, 0.34, z); body.add(w); wheels.push(w); }
  return { g, body, wheels };
}

export function buildReindeer(rudolph) {
  const g = new THREE.Group();
  g.add(mk([
    part(box(0.55, 0.55, 1.2), 0x8a5a33, T(0, 1.1, 0)),
    part(box(0.3, 0.5, 0.3), 0x8a5a33, T(0, 1.5, 0.55, -0.4, 0, 0)),
    part(box(0.34, 0.3, 0.5), 0x8a5a33, T(0, 1.75, 0.75)),
    part(box(0.6, 0.12, 0.2), 0xd8322f, T(0, 1.3, 0.45)),
    part(sph(0.07, 6, 4), 0xf2c14e, T(0, 1.22, 0.56)),
    part(cyl(0.025, 0.03, 0.4, 5), 0xd9c09a, T(0.12, 2.05, 0.65, 0, 0, -0.4)), part(cyl(0.025, 0.03, 0.4, 5), 0xd9c09a, T(-0.12, 2.05, 0.65, 0, 0, 0.4)),
    part(cyl(0.02, 0.02, 0.22, 5), 0xd9c09a, T(0.25, 2.2, 0.68, 0.5, 0, -1)), part(cyl(0.02, 0.02, 0.22, 5), 0xd9c09a, T(-0.25, 2.2, 0.68, 0.5, 0, 1)),
    part(box(0.2, 0.18, 0.25), 0xefe3d0, T(0, 1.2, -0.6)),
    part(sph(0.035, 6, 4), 0x111111, T(0.12, 1.85, 0.98)), part(sph(0.035, 6, 4), 0x111111, T(-0.12, 1.85, 0.98)),
  ]));
  g.add(mk([part(sph(rudolph ? 0.09 : 0.06, 8, 6), rudolph ? 0xff2020 : 0x222222, T(0, 1.72, 1.02))], rudolph ? noseMat() : mat));
  const legs = [];
  for (const [x, z] of [[0.18, 0.45], [-0.18, 0.45], [0.18, -0.45], [-0.18, -0.45]]) {
    const l = new THREE.Group(); l.position.set(x, 0.85, z); l.add(mk([part(box(0.12, 0.85, 0.12), 0x7a4e2c, T(0, -0.42, 0)), part(box(0.14, 0.1, 0.16), 0x3a2a1a, T(0, -0.82, 0.02))])); g.add(l); legs.push(l);
  }
  g.userData.legs = legs;
  return g;
}

// ---- night lights: shared materials, brightened together by setVehicleNight(night) ----
const NOSES = [];
function noseMat() { const m = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 2 }); NOSES.push(m); return m; }
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const LM = {
  head: new THREE.MeshBasicMaterial({ color: 0xcfd3d8, toneMapped: false }),
  tail: new THREE.MeshBasicMaterial({ color: 0x6a1a1a, toneMapped: false }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xd9c08a, toneMapped: false }),
  headGlow: new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  tailGlow: new THREE.SpriteMaterial({ map: glowTex, color: 0xff3030, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  lampGlow: new THREE.SpriteMaterial({ map: glowTex, color: 0xffc060, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  beam: new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
};
const beamGeo = (() => { const g = new THREE.ConeGeometry(1.5, 7, 16, 1, true); g.translate(0, -3.5, 0); g.rotateX(-Math.PI / 2); return g; })(); // apex at the lamp, opening forward (+z)
// where each vehicle's lamps sit (body frame, +z forward)
const LIGHTS = {
  car: { head: [[0.58, 0.72, 1.91], [-0.58, 0.72, 1.91]], tail: [[0.62, 0.75, -1.91], [-0.62, 0.75, -1.91]], r: 0.13 },
  truck: { head: [[0.82, 0.88, 2.71], [-0.82, 0.88, 2.71]], tail: [[0.9, 1.3, -2.72], [-0.9, 1.3, -2.72]], r: 0.16 },
  moto: { head: [[0, 1.0, 0.72]], tail: [[0, 0.92, -0.66]], r: 0.11 },
};
function addLights(v) {
  const L = LIGHTS[v.type];
  if (L) {
    for (const [x, y, z] of L.head) {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(L.r, 12), LM.head); lens.position.set(x, y, z + 0.01); v.body.add(lens);
      const gl = new THREE.Sprite(LM.headGlow); gl.position.set(x, y, z + 0.08); gl.scale.setScalar(1.2); v.body.add(gl);
      const bm = new THREE.Mesh(beamGeo, LM.beam); bm.position.set(x, y, z + 0.05); bm.rotation.x = 0.12; v.body.add(bm);
    }
    for (const [x, y, z] of L.tail) {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(L.r * 0.85, 10), LM.tail); lens.position.set(x, y, z - 0.01); lens.rotation.y = Math.PI; v.body.add(lens);
      const gl = new THREE.Sprite(LM.tailGlow); gl.position.set(x, y, z - 0.08); gl.scale.setScalar(0.8); v.body.add(gl);
    }
  }
  if (v.type === 'sleigh') {
    // a lantern on a little pole at the front of the sled
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); pole.position.set(0.7, 1.55, 0.55); v.sbody.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), LM.lamp); lamp.position.set(0.7, 2.0, 0.55); v.sbody.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 4), new THREE.MeshStandardMaterial({ color: 0x2a2a2a })); cap.position.set(0.7, 2.2, 0.55); cap.rotation.y = Math.PI / 4; v.sbody.add(cap);
    const gl = new THREE.Sprite(LM.lampGlow); gl.position.set(0.7, 2.0, 0.55); gl.scale.setScalar(2.2); v.sbody.add(gl);
  }
}
export function setVehicleNight(n, t = 0) {
  LM.head.color.setHex(0xcfd3d8).lerp(new THREE.Color(0xfffbe8), n).multiplyScalar(1 + n * 1.5);
  LM.tail.color.setHex(0x6a1a1a).lerp(new THREE.Color(0xff2a2a), n).multiplyScalar(1 + n);
  LM.lamp.color.setHex(0xd9c08a).lerp(new THREE.Color(0xffd27a), n).multiplyScalar(1 + n * 1.6 * (0.92 + Math.sin(t * 9) * 0.08));
  LM.headGlow.opacity = n * 0.9; LM.tailGlow.opacity = n * 0.75; LM.lampGlow.opacity = n * 0.85; LM.beam.opacity = n * 0.09;
  for (const m of NOSES) m.emissiveIntensity = 2 + n * 5;
}

const SLEIGH_PAINTS = [0xc62f2f, 0x2f7d4a, 0x2f5fa8, 0x7a2a5a, 0x8a2b1f, 0xeae4d6, 0x1f3f6a];
function buildSleigh() {
  // team = the two reindeer (driven); sled = the sleigh, pulled along on reins
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const d1 = buildReindeer(true), d2 = buildReindeer(false);
  // two reindeer side by side, Rudolph on the right
  d1.position.set(0.43, 0, 0.75); d2.position.set(-0.43, 0, 0.75);
  body.add(d1, d2);
  const sled = new THREE.Group(), sbody = new THREE.Group(); sled.add(sbody);
  // Santa's sleigh: a low dash that sweeps up into a scroll at the front, a seat in the middle and a
  // tall curled back, all edged in gold, on runners that curl up at the front. Each sleigh is painted
  // its own colour; the reindeer always look the same
  const paint = SLEIGH_PAINTS[Math.floor(Math.random() * SLEIGH_PAINTS.length)], gold = 0xf2c14e;
  const prof = new THREE.Shape(); // side outline, (z, y) in the sled's frame
  prof.moveTo(-1.85, 0.5); prof.lineTo(1.0, 0.5);
  prof.quadraticCurveTo(1.6, 0.55, 1.5, 1.15); prof.quadraticCurveTo(1.42, 1.5, 1.12, 1.38);
  prof.quadraticCurveTo(0.85, 1.25, 0.55, 1.02); prof.lineTo(-0.85, 1.02);
  prof.quadraticCurveTo(-1.3, 1.05, -1.5, 1.65); prof.quadraticCurveTo(-1.62, 2.12, -1.98, 2.0);
  prof.quadraticCurveTo(-2.1, 1.55, -1.85, 0.5);
  const side = (x) => { const g = new THREE.ExtrudeGeometry(prof, { depth: 0.1, bevelEnabled: false, curveSegments: 8 }); g.rotateY(-Math.PI / 2); g.translate(x + (x > 0 ? 0.1 : 0), 0, 0); return part(g, paint); };
  const trim = (x) => { const pts = prof.getSpacedPoints(60).map(p => new THREE.Vector3(x, p.y, p.x)); return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.035, 5), gold); };
  const runner = (x) => {
    const pts = [new THREE.Vector3(x, 0.12, -1.95), new THREE.Vector3(x, 0.07, -0.6), new THREE.Vector3(x, 0.07, 0.9), new THREE.Vector3(x, 0.3, 1.65), new THREE.Vector3(x, 0.78, 1.82), new THREE.Vector3(x, 1.0, 1.5), new THREE.Vector3(x, 0.82, 1.3)];
    return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.055, 6), gold);
  };
  const W2 = 0.78;
  sbody.add(mk([
    runner(W2), runner(-W2),
    side(W2), side(-W2), trim(W2 + 0.06), trim(-W2 - 0.06),
    part(box(W2 * 2, 0.1, 2.9), paint, T(0, 0.52, -0.42)), // floor
    part(box(W2 * 2, 0.7, 0.1), paint, T(0, 0.85, 1.05, -0.5, 0, 0)), // the sloping front dash
    part(box(W2 * 2, 1.35, 0.1), paint, T(0, 1.2, -1.83, 0.15, 0, 0)), // the tall back
    part(box(W2 * 2 + 0.1, 0.07, 0.07), gold, T(0, 2.0, -1.95)),
    part(box(1.4, 0.2, 0.85), 0x7a1f2a, T(0, 0.95, -0.55)), part(box(1.4, 0.7, 0.18), 0x7a1f2a, T(0, 1.3, -1.05, 0.12, 0, 0)), // seat and back cushion
    // struts down to the runners
    ...[-1.2, -0.1, 0.9].flatMap(z => [part(cyl(0.035, 0.035, 0.45, 5), gold, T(W2, 0.3, z)), part(cyl(0.035, 0.035, 0.45, 5), gold, T(-W2, 0.3, z))]),
    // the sack of presents behind the seat, and a couple of parcels
    part(sph(0.55, 10, 8), 0xc62f2f, T(0.2, 1.45, -1.45, 0, 0, 0, 1, 1.1, 1)), part(cyl(0.1, 0.16, 0.2, 8), 0xc62f2f, T(0.2, 2.05, -1.45)), part(cyl(0.12, 0.12, 0.05, 8), gold, T(0.2, 1.98, -1.45)),
    part(box(0.4, 0.35, 0.4), 0x2f9e6a, T(-0.45, 1.25, -1.45)), part(box(0.42, 0.37, 0.1), gold, T(-0.45, 1.25, -1.45)),
    // shafts the reins tie onto
    part(cyl(0.04, 0.04, 0.9, 5), 0x6b4a2e, T(0.55, 0.55, 1.4, Math.PI / 2, 0, 0)), part(cyl(0.04, 0.04, 0.9, 5), 0x6b4a2e, T(-0.55, 0.55, 1.4, Math.PI / 2, 0, 0)),
  ]));
  const reinGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 5); reinGeo.translate(0, 0.5, 0);
  const reinMat = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.8 });
  const reins = Array.from({ length: 6 }, () => new THREE.Mesh(reinGeo, reinMat)); // 4 harness, 2 up to the rider's hands
  return { g, body, wheels: [], deer: [d1, d2], sled, sbody, reins };
}

export { pushOutBox };

export class Vehicle {
  constructor(type, scene, world, x, z, heading = 0) {
    this.type = type; this.def = DEFS[type]; this.world = world;
    const b = type === 'car' ? buildCar(nextPaint()) : type === 'truck' ? buildTruck(nextPaint()) : type === 'moto' ? buildMoto(nextPaint()) : buildSleigh();
    Object.assign(this, b);
    addLights(this);
    this.pos = new THREE.Vector3(x, 0, z); this.heading = heading; this.speed = 0; this.vy = 0;
    this.pitch = 0; this.roll = 0; this.lean = 0;
    this.pos.y = this.targetY();
    this.g.position.copy(this.pos);
    scene.add(this.g);
    if (this.sled) {
      // sled trails behind the team on the reins
      this.sledPos = new THREE.Vector3(x - Math.sin(heading) * 3.4, 0, z - Math.cos(heading) * 3.4);
      this.sledPos.y = this.sampleH(this.sledPos.x, this.sledPos.z) + 0.25;
      this.sledHeading = heading; this.sledPitch = 0; this.sledRoll = 0;
      scene.add(this.sled); this.reins.forEach(r => scene.add(r));
      this.updateSled(0, true);
    }
    this.driver = null; this.others = [];
    this.t = Math.random() * 10;
  }

  get seatParent() { return this.sbody || this.body; }
  // where the rider sits (camera focus / interaction)
  get center() { return this.sled ? this.sledPos : this.pos; }
  get riderHeading() { return this.sled ? this.sledHeading : this.heading; }

  boxes() {
    const d = this.def;
    if (this.sled) return [
      { x: this.pos.x + Math.sin(this.heading) * 0.75, z: this.pos.z + Math.cos(this.heading) * 0.75, h: this.heading, hw: 0.95, hl: 0.85, y: this.pos.y },
      { x: this.sledPos.x - Math.sin(this.sledHeading) * 0.25, z: this.sledPos.z - Math.cos(this.sledHeading) * 0.25, h: this.sledHeading, hw: 0.9, hl: 1.7, y: this.sledPos.y },
    ];
    return [{ x: this.pos.x, z: this.pos.z, h: this.heading, hw: d.W / 2 + 0.05, hl: d.L / 2 + 0.05, y: this.pos.y }];
  }
  distanceTo(x, z) {
    let best = 1e9;
    for (const b of this.boxes()) {
      const fx = Math.sin(b.h), fz = Math.cos(b.h), rx = Math.cos(b.h), rz = -Math.sin(b.h), dx = x - b.x, dz = z - b.z;
      const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
      best = Math.min(best, Math.hypot(Math.max(0, Math.abs(lx) - b.hw), Math.max(0, Math.abs(lz) - b.hl)));
    }
    return best;
  }

  sampleH(x, z) {
    const w = this.world;
    const h = w.walkHeight(x, z);
    if (this.def.kind === 'sleigh') return Math.max(h, 0.4);
    return h;
  }
  targetY() { return this.sampleH(this.pos.x, this.pos.z); }

  passable(x, z) {
    const w = this.world, h = w.heightAt(x, z), k = this.def.kind;
    if (Math.abs(x) > BOUND - 2 || Math.abs(z) > BOUND - 2) return false;
    if (wallT(x, z) > WALL_STOP) return false; // no driving up the mountains round the map
    if (onIce(x, z, 3)) return false; // the skating lake is for skaters only
    if (k === 'land') return h > -0.35 || w.walkHeight(x, z) > 0.5;
    return true; // the sleigh can glide over anything
  }

  // keep a chain of circles along the body out of trees, benches, buildings…
  resolveWorld(x, z) {
    const d = this.def, fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rr = d.W / 2 + 0.12, n = Math.max(1, Math.ceil(d.L / (rr * 1.6)));
    let hit = false;
    for (let it = 0; it < 2; it++) for (let k = 0; k < n; k++) {
      const off = n === 1 ? 0 : (-d.L / 2 + rr * 0.8 + (k / (n - 1)) * (d.L - rr * 1.6));
      const px = x + fx * off, pz = z + fz * off;
      const r = this.world.resolve(px, pz, rr);
      if (r.hit) { x += r.x - px; z += r.z - pz; hit = true; }
    }
    return { x, z, hit };
  }

  // keep circles along this vehicle out of the other vehicles
  pushFromOthers(x, z) {
    let hit = false;
    const d = this.def, fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rr = d.W / 2 + 0.1, n = Math.max(1, Math.round(d.L / (rr * 2)));
    for (const o of this.others) {
      if (o === this) continue;
      for (const b of o.boxes()) {
        if (Math.abs(b.y - this.pos.y) > 2.5) continue;
        for (let k = 0; k < n; k++) {
          const off = n === 1 ? 0 : (-d.L / 2 + rr + (k / (n - 1)) * (d.L - 2 * rr));
          const px = x + fx * off, pz = z + fz * off;
          const p = pushOutBox(px, pz, rr, b);
          if (p) { x += p[0] - px; z += p[1] - pz; hit = true; }
        }
      }
    }
    return { x, z, hit };
  }

  update(dt, inp, t) {
    this.t += dt;
    const d = this.def;
    const throttle = inp ? inp.y : 0, steer = inp ? inp.x : 0;
    const maxS = d.max;
    if (throttle) this.speed += throttle * d.accel * dt * (Math.sign(throttle) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.5 ? 1.8 : 1);
    else this.speed *= Math.pow(0.35, dt);
    this.speed = clamp(this.speed, -maxS * 0.4, maxS);
    if (Math.abs(this.speed) < 0.05 && !throttle) this.speed = 0;
    const sf = clamp(Math.abs(this.speed) / 6, 0, 1);
    // the reindeer don't swing round the instant the stick moves: the turn builds up and eases off
    if (d.kind === 'sleigh') { this.steerS = lerp(this.steerS || 0, steer, Math.min(1, dt * 3.5)); }
    const st = d.kind === 'sleigh' ? this.steerS : steer;
    this.heading -= st * d.turn * dt * sf * Math.sign(this.speed || 1);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    // move in small steps so fast vehicles cannot tunnel through walls or posts
    const total = this.speed * dt, steps = Math.max(1, Math.ceil(Math.abs(total) / 0.35));
    for (let s = 0; s < steps && this.speed !== 0; s++) {
      const stepLen = total / steps;
      let nx = this.pos.x + fx * stepLen, nz = this.pos.z + fz * stepLen;
      const front = Math.sign(this.speed || 1) * d.L / 2;
      if (!this.passable(nx + fx * front, nz + fz * front) || !this.passable(nx, nz)) { this.speed *= -0.25; break; }
      if (d.kind !== 'sleigh' || this.pos.y < this.world.heightAt(nx, nz) + 3) {
        const res = this.resolveWorld(nx, nz);
        if (res.hit) this.speed *= 0.85;
        nx = res.x; nz = res.z;
      }
      const ov = this.pushFromOthers(nx, nz);
      if (ov.hit) { this.speed *= 0.6; nx = ov.x; nz = ov.z; }
      this.pos.x = nx; this.pos.z = nz;
    }
    const nx = this.pos.x, nz = this.pos.z;

    // terrain following with suspension + airtime
    const rx = Math.cos(this.heading), rz = -Math.sin(this.heading);
    const hf = this.sampleH(nx + fx * d.L * 0.45, nz + fz * d.L * 0.45), hb = this.sampleH(nx - fx * d.L * 0.45, nz - fz * d.L * 0.45);
    const hl = this.sampleH(nx - rx * d.W * 0.5, nz - rz * d.W * 0.5), hr = this.sampleH(nx + rx * d.W * 0.5, nz + rz * d.W * 0.5);
    let target = (hf + hb + hl + hr) / 4;
    let tp = Math.atan2(hb - hf, d.L * 0.9), tr = Math.atan2(hr - hl, d.W) * (this.type === 'moto' ? 0 : 1);
    tp = clamp(tp, -0.6, 0.6); tr = clamp(tr, -0.5, 0.5);
    if (d.kind === 'sleigh') target += Math.sin(this.t * 2) * 0.06 * sf;
    // vehicles stay on the ground: no hopping off bumps or crests
    { const prev = this.pos.y; this.pos.y = lerp(this.pos.y, target, Math.min(1, dt * 18)); this.vy = 0; void prev; }
    const k = Math.min(1, dt * 8);
    this.pitch = lerp(this.pitch, tp, k); this.roll = lerp(this.roll, tr, k);
    if (this.type === 'moto') this.lean = lerp(this.lean, steer * sf * 0.4, k);
    if (d.kind === 'sleigh') this.lean = lerp(this.lean || 0, st * sf * 0.14, k); // the team leans into the turn
    this.landBump = (this.landBump || 0) * Math.pow(0.02, dt);
    const bump = Math.sin(this.t * 22) * 0.015 * sf * (d.kind === 'land' ? 1 : 0) - this.landBump * 0.12;

    this.g.position.set(this.pos.x, this.pos.y + bump, this.pos.z);
    this.g.rotation.set(0, this.heading, 0);
    this.body.rotation.set(this.pitch - (throttle * 0.03 * sf), 0, this.roll + this.lean, 'XZY');
    for (const w of this.wheels) w.rotation.x += this.speed * dt / 0.4;
    if (this.deer) this.deer.forEach((dd, i) => { dd.userData.legs.forEach((l, j) => (l.rotation.x = Math.sin(this.t * 12 + j * 1.6 + i) * 0.7 * sf)); dd.position.y = Math.abs(Math.sin(this.t * 6 + i)) * 0.15 * sf; });
    if (this.sled) this.updateSled(dt);
  }

  // The sled is towed: it always points at the hitch behind the reindeer and stays a
  // rope-length away, so it swings wide on turns and follows the deer's path.
  updateSled(dt, snap) {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const hx = this.pos.x - fx * 0.7, hz = this.pos.z - fz * 0.7; // hitch behind rear deer
    let dx = hx - this.sledPos.x, dz = hz - this.sledPos.z; const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const ROPE = 2.5; // hitch → sled centre
    let sx = hx - dx * ROPE, sz = hz - dz * ROPE;
    // slack rope: the sled coasts; backing up, the shafts push it back so the deer never walk into it
    if (dl < ROPE && !snap && this.speed > -0.2 && dl > ROPE * 0.85) { sx = this.sledPos.x; sz = this.sledPos.z; }
    // backing up: the whole rig moves back like one vehicle, the sled straight behind the team
    // (pushed along its own line, turning with the team), instead of being shoved about
    if (!snap && this.speed < -0.05) {
      let dd = this.heading - this.sledHeading; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
      const MAXR = 1.31; // never more than 75° off the team's line while backing up
      let sh = this.sledHeading + dd * Math.min(1, dt * 3);
      let off = sh - this.heading; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (Math.abs(off) > MAXR) sh = this.heading + Math.sign(off) * MAXR;
      sx = hx - Math.sin(sh) * ROPE; sz = hz - Math.cos(sh) * ROPE;
    }
    // the deer may swing only so far round off the sled's line (no folding back onto it, however
    // sharply they turn), and never come closer to it than this
    if (!snap) {
      const L = Math.max(ROPE * 0.85, Math.hypot(hx - sx, hz - sz)), LIM = this.speed < -0.05 ? 1.31 : 0.95;
      let rel = Math.atan2(hx - sx, hz - sz) - this.heading; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      // past a softer angle the sled is eased back toward the team's line a little each frame; only
      // well past it is it held hard, so it swings wide smoothly instead of jumping at the limit
      const SOFT = LIM * 0.65;
      if (Math.abs(rel) > SOFT) {
        const over = Math.abs(rel) - SOFT, keep = Math.abs(rel) > LIM ? LIM : SOFT + over * Math.max(0, 1 - dt * 4);
        const a2 = this.heading + Math.sign(rel) * keep; sx = hx - Math.sin(a2) * L; sz = hz - Math.cos(a2) * L;
      }
      const ex = sx - this.pos.x, ez = sz - this.pos.z, ed = Math.hypot(ex, ez) || 1, MIN = 3.2;
      if (ed < MIN) { sx = this.pos.x + ex / ed * MIN; sz = this.pos.z + ez / ed * MIN; }
    }
    const res = this.world.resolve(sx, sz, 1.0); sx = res.x; sz = res.z;
    this.sledPos.x = sx; this.sledPos.z = sz;
    const h = Math.atan2(hx - sx, hz - sz);
    let dh = h - this.sledHeading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.sledHeading += snap ? dh : dh * Math.min(1, dt * 7);
    const sfx = Math.sin(this.sledHeading), sfz = Math.cos(this.sledHeading), srx = Math.cos(this.sledHeading), srz = -Math.sin(this.sledHeading);
    const hf = this.sampleH(sx + sfx * 1.3, sz + sfz * 1.3), hb = this.sampleH(sx - sfx * 1.6, sz - sfz * 1.6);
    const hl = this.sampleH(sx - srx * 0.8, sz - srz * 0.8), hr = this.sampleH(sx + srx * 0.8, sz + srz * 0.8);
    const ty = (hf + hb + hl + hr) / 4;
    this.sledPos.y = snap ? ty : lerp(this.sledPos.y, Math.max(ty, this.pos.y - 3), Math.min(1, dt * 12));
    if (this.sledPos.y < ty) this.sledPos.y = ty;
    const k = snap ? 1 : Math.min(1, dt * 8);
    this.sledPitch = lerp(this.sledPitch, clamp(Math.atan2(hb - hf, 2.9), -0.5, 0.5), k);
    // lean outward a little when swinging round a corner
    this.sledRoll = lerp(this.sledRoll, clamp(Math.atan2(hr - hl, 1.6) - dh * 0.6, -0.45, 0.45), k);
    this.sled.position.copy(this.sledPos);
    this.sled.rotation.set(0, this.sledHeading, 0);
    this.sbody.rotation.set(this.sledPitch, 0, this.sledRoll, 'XZY');
    // reins: deer harness → sled shafts
    this.g.updateMatrixWorld(true); this.sled.updateMatrixWorld(true);
    // reins from each deer back to the sled shafts, plus a yoke bar joining the pair
    const pairs = [[[0.43, 1.2, 0.2], [0.55, 0.6, 1.55]], [[-0.43, 1.2, 0.2], [-0.55, 0.6, 1.55]], [[0.43, 1.32, 1.05], [-0.43, 1.32, 1.05]], [[0.43, 1.2, 0.35], [-0.43, 1.2, 0.35]], [[0.3, 1.25, 0.25], [0.2, 1.5, 0.12]], [[-0.3, 1.25, 0.25], [-0.2, 1.5, 0.12]]];
    const a = new THREE.Vector3(), c = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    pairs.forEach(([pa, pc], i) => {
      a.set(...pa).applyMatrix4(this.body.matrixWorld);
      c.set(...pc).applyMatrix4(i < 2 || i > 3 ? this.sbody.matrixWorld : this.body.matrixWorld);
      const dir = c.clone().sub(a), len = dir.length();
      const r = this.reins[i]; r.position.copy(a); r.quaternion.setFromUnitVectors(up, dir.normalize()); r.scale.set(1, len, 1);
    });
  }

  // contact points for tyre tracks: [{x,z,h,w}]
  trackPoints() {
    const tr = TRACK[this.type]; if (!tr) return [];
    const isSled = !!this.sled;
    const p = isSled ? this.sledPos : this.pos, h = isSled ? this.sledHeading : this.heading;
    if (p.y - this.sampleH(p.x, p.z) > 0.6 + (isSled ? 0.1 : 0)) return []; // airborne
    const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    return tr.xs.map(x => ({ x: p.x + rx * x - fx * tr.back, z: p.z + rz * x - fz * tr.back, h, w: tr.w }));
  }
}
