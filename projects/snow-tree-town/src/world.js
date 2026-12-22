import * as THREE from 'three';
import { makeNoise, mulberry32, smoothstep, lerp, clamp } from './noise.js';
import { part, merge, T, box, cyl, sph, cone, candyGeo, starGeo } from './geo.js';
import { lampify, rinkLight, LAMP } from './lamplight.js';
import { pushOutBox, boxDist } from './collide.js';
import { buildReindeer } from './vehicles.js';

export const SIZE = 320;          // terrain extent (−160..160)
// the countryside outside the village is squeezed toward it (map 10% smaller);
// the village (r ≤ 72) keeps its size
const WARP_R = 72, WARP_F = 0.45;
const unwarpR = (r) => r <= WARP_R ? r : WARP_R + (r - WARP_R) / WARP_F;   // new → old distance
const warpR = (r) => r <= WARP_R ? r : WARP_R + (r - WARP_R) * WARP_F;     // old → new distance
const warpPt = ([x, z]) => { const r = Math.hypot(x, z); if (r <= WARP_R) return [x, z]; const k = warpR(r) / r; return [Math.round(x * k * 10) / 10, Math.round(z * k * 10) / 10]; };
// split merged parts into blocks of the map (by each part's centre)
function cells(parts, size) {
  const m = new Map();
  for (const p of parts) { if (!p) continue; p.computeBoundingBox(); const b = p.boundingBox, k = Math.floor((b.min.x + b.max.x) / 2 / size) * 1000 + Math.floor((b.min.z + b.max.z) / 2 / size); (m.get(k) || m.set(k, []).get(k)).push(p); }
  return [...m.values()];
}
export const BOUND = Math.round(warpR(168)) + 7; // playable bound: snowy mountains rise from just inside it
const N = 256;                    // terrain segments
const RES = SIZE / N;
export const CITY_Y = 2;
export const WALK_Y = CITY_Y + 0.28; // plaza paving top
export const PLAZA_R = 16;
export const VILLAGE_R = 72;
const ROAD_W = 7;
const ACROSS = 5;                 // road mesh vertices across its width
const ROAD_LIFT = 0.1, ROAD_SINK = 0.14; // road surface above the shared road height; ground below it
const K = 0.625;                  // the landscape is the old 600 m map shrunk to 5/8

const nz = makeNoise(7), nz2 = makeNoise(21), nz3 = makeNoise(99);
function fbm(n, x, y, o = 4) { let a = 0, f = 1, amp = 1, s = 0; for (let i = 0; i < o; i++) { a += n(x * f, y * f) * amp; s += amp; f *= 2; amp *= 0.5; } return a / s; }
function ridged(x, y) { let a = 0, f = 1, amp = 1, s = 0; for (let i = 0; i < 4; i++) { a += (1 - Math.abs(nz2(x * f, y * f))) * amp; s += amp; f *= 2.1; amp *= 0.5; } return a / s; }

// the snowfield in the west (where a lake used to be), for rolling snowballs into snowmen: nothing
// stands on it, and floodlight towers round its edge light it at night. A long oval running
// north-south, from just below the forest road down to the south-west road
const FA = [-90, -26], FB = [-93, 24], FR = 10.5; // its western half was given over to a little hamlet
export const FIELD = { x: (FA[0] + FB[0]) / 2, z: (FA[1] + FB[1]) / 2, r: 46, y: 1.8, field: true };
// how far (x,z) is outside the field's edge, in metres (negative inside), with a softly wavy edge
function fieldD(x, z) {
  const vx = FB[0] - FA[0], vz = FB[1] - FA[1], t = clamp(((x - FA[0]) * vx + (z - FA[1]) * vz) / (vx * vx + vz * vz), 0, 1);
  return Math.hypot(x - FA[0] - vx * t, z - FA[1] - vz * t) - FR + nz2(x * 0.05, z * 0.05) * 2.5;
}
export function inField(x, z, pad = 0) { return fieldD(x, z) < pad; }
// a second, bigger lake in the south-east corner, frozen over for skating: a flat sheet of ice
// with a wavy shore, fenced round with an entrance and an exit facing the village
// two frozen skating lakes: south-east, and north-east where the outer road now stops at either side
export const SKATES = [
  { x: 90, z: 90, r: 21, y: 1.4 },
  { x: 74, z: -69, r: 28, y: 2.4 },
];
export const SKATE = SKATES[0];
export const skateR = (k, a) => k.r * (1 + 0.07 * Math.sin(3 * a + 1.3 + k.z * 0.05) + 0.04 * Math.sin(5 * a + 0.4));
export function iceAt(x, z, pad = 0) { for (const k of SKATES) { const dx = x - k.x, dz = z - k.z; if (Math.hypot(dx, dz) < skateR(k, Math.atan2(dz, dx)) + pad) return k; } return null; }
export function onIce(x, z, pad = 0) { return !!iceAt(x, z, pad); }
// the two openings in its fence (angle round the lake, from its centre)
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
{ const f = Math.atan2(-SKATES[0].z, -SKATES[0].x); SKATES[0].face = f; SKATES[0].gates = [{ a: f - 0.42, label: '입구' }, { a: f + 0.42, label: '출구' }]; }
// the north-east lake's gates face the two ends of the outer road
{ const k = SKATES[1]; k.gates = [{ a: -2.55, label: '입구' }, { a: 1.34, label: '출구' }, { a: 2.42, label: '입구', lanterns: true }]; k.face = Math.atan2(-k.z, -k.x); }
// where a road meets a lake's gate: just outside the opening in its fence
const gatePt = (k, a, extra = 2.4) => { const r = skateR(k, a) + extra; return [Math.round((k.x + Math.cos(a) * r) * 10) / 10, Math.round((k.z + Math.sin(a) * r) * 10) / 10]; };
// roads stop a few metres short of the fence (their rounded end never pokes into the lake)
const NE_IN = gatePt(SKATES[1], -2.55, 7), NE_OUT = gatePt(SKATES[1], 1.34, 7);
const NE_IN2 = gatePt(SKATES[1], -2.55, 14), NE_OUT2 = gatePt(SKATES[1], 1.34, 14);
const NE_SW = gatePt(SKATES[1], 2.42, 1.2); // a third gate, facing the village

// how far up the outer mountain wall (x,z) is: 0 on the playable ground, rising toward 1 at the
// ridge. The character and the vehicles stop at its foot, so nobody climbs out of the map.
// the wall rises from a fairly even line just inside the bound, steeply, so the ground right up to its
// foot stays flat instead of swelling into a ragged band of foothills
const WALL_A = BOUND - 2, WALL_B = BOUND + 11, WALL_E = 0.3;
export function wallT(x, z) {
  const r0 = Math.hypot(x, z), u = r0 > WARP_R ? unwarpR(r0) / r0 : 1;
  const X = x * u / K, Z = z * u / K;
  const edge = fbm(nz3, X * 0.01 + 40, Z * 0.01, 2) * 14;
  return smoothstep(WALL_A, WALL_B, Math.max(Math.abs(x), Math.abs(z)) + edge * WALL_E);
}
export const WALL_STOP = 0.04;

function rawHeight(x, z) {
  const r0 = Math.hypot(x, z), u = r0 > WARP_R ? unwarpR(r0) / r0 : 1;
  const X = x * u / K, Z = z * u / K;
  // gently rolling, not bumpy: broad low swells and only a faint ripple on top, so the roads and the
  // snow out past the village stay smooth
  let h = 2.5 + fbm(nz, X * 0.007, Z * 0.007) * 4 + fbm(nz3, X * 0.03, Z * 0.03, 2) * 0.35;
  const edge = fbm(nz3, X * 0.01 + 40, Z * 0.01, 2) * 14;
  // mountains north + west
  const mN = smoothstep(-115, -235, Z + edge);
  const mW = smoothstep(-215, -295, X + edge) * (1 - smoothstep(60, 140, Z));
  const m = Math.max(mN, mW);
  h += m * (1.5 + Math.pow(ridged(X * 0.011, Z * 0.011), 2.2) * 1.2); // gentle hills inside; the real mountains ring the edge
  // no sea: the map is ringed by snowy hills just past the playable bound
  const d = Math.max(Math.abs(x), Math.abs(z)) + edge * WALL_E;
  // a wall of snowy mountains all round (north, south, east and west) closes the map off
  const rg = Math.pow(ridged(x * 0.022 + 5, z * 0.022), 2);
  h += smoothstep(WALL_A, WALL_B, d) * (26 + rg * 28) + smoothstep(BOUND + 6, SIZE / 2, d) * 20;
  h = Math.max(h, 1.3); // no water anywhere
  // the snowfield where the lake was: level ground, blending back into the hills over 12 m
  h = lerp(h, FIELD.y, 1 - smoothstep(0, 12, fieldD(x, z)));
  // the skating lake: ground flattened to the ice, rising gently to the shore
  // level ground between the south-east lake's gates and the coast road
  { const ax = 60, az = 82, bx = 88, bz = 67, vx = bx - ax, vz = bz - az, t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    const dc = Math.hypot(x - ax - vx * t, z - az - vz * t); h = lerp(h, 1.7, 1 - smoothstep(9, 17, dc)); }
  for (const k of SKATES) { const dx = x - k.x, dz = z - k.z, ds = Math.hypot(dx, dz), rs = skateR(k, Math.atan2(dz, dx));
    h = lerp(h, k.y, 1 - smoothstep(rs + 1.5, rs + 10, ds));
    // level ground in front of each gate, out to where the road ends
    for (const g of k.gates) { const [gx, gz] = gatePt(k, g.a, 5); h = lerp(h, k.y, 1 - smoothstep(6, 12, Math.hypot(x - gx, z - gz))); } }
  // village: gently rolling, flat around the plaza
  const rr = Math.hypot(x, z), r = rr + nz2(x * 0.02, z * 0.02) * 7;
  const vt = CITY_Y + fbm(nz, x * 0.025 + 9, z * 0.025, 2) * 1.6 * smoothstep(PLAZA_R + 4, 46, rr);
  h = lerp(h, vt, 1 - smoothstep(VILLAGE_R - 6, VILLAGE_R + 16, r));
  // nothing may rise through the ice: the ground under each lake (and a little past its shore, so the
  // terrain grid's slopes stay under it too) is held just below the ice
  for (const k of SKATES) { const dx = x - k.x, dz = z - k.z, ds = Math.hypot(dx, dz), rs = skateR(k, Math.atan2(dz, dx));
    if (ds < rs + 7 && h > k.y - 0.12) h = lerp(k.y - 0.12, h, smoothstep(rs + 1.5, rs + 7, ds)); }
  return h;
}

function ringPts(r, n, jitter, seed) {
  const rr = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, R = r + (rr() - 0.5) * 2 * jitter; return [Math.cos(a) * R, Math.sin(a) * R]; });
}

// Every road winds: the village has a wobbly ring round the plaza, a looping lane
// and four crooked streets that run on into the countryside.
export const ROADS = [
  { id: 'ring', pts: ringPts(26, 12, 2.5, 4), closed: true, amp: 0, village: true },
  { id: 'loop', pts: ringPts(56, 16, 3, 9), closed: true, amp: 0, village: true },
  { id: 'south', pts: [[0, 26], [7, 40], [-3, 55], [4, 70], [3, 84], [3, 96]], amp: 0, village: true },
  // the north street runs straight up and meets the outer road (a T junction)
  { id: 'north', pts: [[0, -26], [-6, -40], [1, -54], [-3, -68], [3, -80], [8, -92]], amp: 0, village: true, raw: true, snap: [null, 'nring'] },
  { id: 'west', pts: [[-26, 0], [-40, 7], [-54, -2], [-70, 9]], amp: 0, village: true },
  { id: 'east', pts: [[26, 0], [40, -5], [56, -2], [70, -6], [86, -11]], amp: 0, village: true, raw: true },
  // the rest are laid out directly in map metres (raw) and their ends are snapped onto the
  // road they join, so no road pokes out past another or stops just short of it
  { id: 'forest', pts: [[-24, -51], [-29, -64], [-39, -76], [-54, -85], [-70, -85], [-82, -75], [-85, -60], [-75, -46], [-50, -33]], amp: 2.5, raw: true, snap: ['loop', 'loop'] },
  { id: 'coast', pts: [[3, 83], [8, 89], [20, 90], [40, 85], [58, 77], [74, 64], [86, 47], [94, 28], [98, 9], [97, -4], [88, -11]], amp: 2.5, raw: true, snap: ['south', 'east'] },
  { id: 'ne', pts: [[30, 46], [37, 57], [43, 67], [52, 75]], amp: 1.5, raw: true, snap: ['loop', 'coast'] },
  { id: 'se', pts: [[47, 27], [60, 32], [74, 36], [87, 40]], amp: 1.5, raw: true, snap: ['loop', 'coast'] },
  // outer lanes: one round the north-east from the forest loop to the coast road (with a spur from
  // the end of the north street), one round the south-west from the lake road to the coast road
  // with a little loop off it
  // the north-east outer road runs up to the skating lake from both sides and stops at its gates
  { id: 'nring', pts: [[-41, -81], [-27, -84], [-11, -96], [19, -98], [33, -96], NE_IN2, NE_IN], amp: 2, raw: true, snap: ['forest', null] },
  { id: 'nring2', pts: [NE_OUT, NE_OUT2, [87, -22], [94, -12]], amp: 0.8, raw: true, snap: [null, 'coast'] },
  // the west street bends south past the snowfield and runs on round the south-west to the coast road
  { id: 'sw', pts: [[-70, 9], [-76.5, 12.6], [-80.6, 20.5], [-81.4, 33], [-79, 60], [-70, 79], [-57, 93], [-33, 103], [-13, 101], [9, 88]], amp: 2, raw: true, snap: ['west', 'coast'] },
  { id: 'swloop', pts: [[-57, 93], [-47, 83], [-32, 79], [-18, 79], [-8, 88], [-6, 99]], amp: 1, raw: true, snap: ['sw', 'sw'] },
  // (last, so the roads before it keep their wiggles) a narrow, lightly snowed footpath from the village's loop road straight out to the north-east rink's third gate
  { id: 'nelink', pts: [[40, -40], [(40 + NE_SW[0]) / 2, (-40 + NE_SW[1]) / 2], NE_SW], amp: 0, raw: true, snap: ['loop', null], path: 1.6 },
];
// roads stop before the mountains
for (const r of ROADS) if (!r.raw) r.pts = r.pts.map(warpPt).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < BOUND - 13);
// the streets out of the village start exactly on the ring road
for (const id of ['south', 'north', 'east', 'west']) { const r = ROADS.find(o => o.id === id); r.snap = ['ring', r.snap ? r.snap[1] : null]; }

function wiggle(curve, amp, seed) {
  const len = curve.getLength(), n = Math.ceil(len / 1.5), pts = curve.getSpacedPoints(n);
  if (!amp) return pts;
  return pts.map((p, i) => {
    const s = (i / n) * len, ramp = Math.min(1, s / 25, (len - s) / 25);
    const t = curve.getTangentAt(i / n);
    const off = (Math.sin(s / 23 + seed) * 0.7 + Math.sin(s / 9.5 + seed * 2.3) * 0.3) * amp * Math.max(0, ramp);
    return new THREE.Vector3(p.x - t.z * off, 0, p.z + t.x * off);
  });
}

function roadCurve(r) { return new THREE.CatmullRomCurve3(r.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), !!r.closed, 'centripetal'); }
// move each snapped end onto the nearest point of the road it joins (a few metres in from
// that road's own ends, so two ends never chase each other)
{
  const samp = new Map(ROADS.map((r, ri) => [r.id, wiggle(roadCurve(r), r.amp, ri * 1.7)]));
  for (const r of ROADS) {
    if (!r.snap) continue;
    r.snap.forEach((tid, e) => {
      if (!tid) return;
      const q = samp.get(tid), i = e ? r.pts.length - 1 : 0, [x, z] = r.pts[i];
      let best = null, bd = 1e9;
      q.forEach((p, k) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } });
      if (best) r.pts[i] = [best.x, best.z];
    });
  }
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const WALLS = [0xeadac6, 0xf2c6a0, 0xc9dbe8, 0xe7b7b0, 0xd9e4c4, 0xf4e3b2, 0xbcd3c9, 0xd8c2e0, 0xf0d0d8];
const ROOFS = [0xa8423a, 0x3e5a7a, 0x4f6b4a, 0x7a4a3a, 0x5a4a6e, 0x2f4f5f];

// Christmas bulb colours: red, green, gold, blue, white
const BULBS = [0xff3b3b, 0x3bd46a, 0xffc93b, 0x4aa8ff, 0xfff4e0];

export class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality;
    this.rand = mulberry32(12345);
    this.colliders = [];
    this.cgrid = new Map();
    this.lamps = [];
    this.trees = [];
    this.doors = [];       // each cottage's front door: kept clear of trees, a path or some Christmas things in front
    this.benches = [];
    this.snowmen = [];
    this.buildings = [];   // footprints for the minimap
    this.chimneys = [];
    this.reserved = SKATES.map(k => ({ x: k.x, z: k.z, r: k.r * 1.12 + 5 }));    // circles kept free of houses (parks, plaza, the skating lake)
    this.bound = BOUND;
  }
  // built a piece at a time, so the page can show real progress (and breathe) in between;
  // each step comes with roughly how much of the whole wait it is
  *buildSteps() {
    this.buildHeight(); yield 0.22;
    this.buildTerrain(); yield 0.34;
    this.buildRoads(); yield 0.42;
    this.buildVillage(); yield 0.66;
    this.levelUnderBuildings(); yield 0.7;
    this.buildNature(); yield 0.82;
    this.buildLamps(); yield 0.88;
    for (const k of SKATES) this.buildSkateLake(k);
    this.buildPond();
    yield 0.94;
    this.buildSnowField();
    this.buildSmoke();
    this.buildSnowmen(); yield 1;
  }

  // ---------------- terrain -----------------
  buildHeight() {
    const W = N + 1, H = new Float32Array(W * W);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * W + i] = rawHeight(-SIZE / 2 + i * RES, -SIZE / 2 + j * RES);
    this.H = H;
    this.roadMask = new Uint8Array(W * W);
    const bestD = new Float32Array(W * W).fill(1e9), bestH = new Float32Array(W * W), sumW = new Float32Array(W * W), sumH = new Float32Array(W * W);
    this.roadSamples = [];
    this.roadGrid = new Map();
    ROADS.forEach((r, ri) => {
      const curve = roadCurve(r);
      const pts = wiggle(curve, r.amp, ri * 1.7);
      if (r.closed) pts.pop();
      const n = pts.length, hs = pts.map(p => this.sampleGrid(p.x, p.z));
      const at = (i) => r.closed ? hs[(i % n + n) % n] : hs[clamp(i, 0, n - 1)];
      const sm = hs.map((_, i) => { let s = 0; for (let k = -8; k <= 8; k++) s += at(i + k); return Math.max(0.7, s / 17); });
      pts.forEach((p, i) => { if (Math.hypot(p.x, p.z) < 30) sm[i] = CITY_Y; });
      // a footpath (path: its half width) counts as that much further away, so everything
      // measured against the road width treats it as a narrower road
      const off = r.path ? ROAD_W / 2 - r.path : 0;
      const road = { id: r.id, pts, h: sm, closed: !!r.closed, village: !!r.village, path: r.path || 0 };
      this.roadSamples.push(road);
      if (off) pts.forEach(p => { p.off = off; });
      pts.forEach((p) => { const k = Math.floor(p.x / 10) * 1000 + Math.floor(p.z / 10); let a = this.roadGrid.get(k); if (!a) this.roadGrid.set(k, a = []); a.push(p); });
      const rad = ROAD_W / 2 + 5;
      pts.forEach((p, k) => {
        const i0 = Math.floor((p.x - rad + SIZE / 2) / RES), i1 = Math.ceil((p.x + rad + SIZE / 2) / RES);
        const j0 = Math.floor((p.z - rad + SIZE / 2) / RES), j1 = Math.ceil((p.z + rad + SIZE / 2) / RES);
        for (let j = Math.max(0, j0); j <= Math.min(N, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N, i1); i++) {
          const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES;
          const d = Math.hypot(x - p.x, z - p.z) + off, idx = j * W + i;
          if (d < bestD[idx]) { bestD[idx] = d; bestH[idx] = sm[k]; }
          // blend the heights of every road nearby, so where two roads meet the ground has no step
          const wt = Math.exp(-d * 0.9); sumW[idx] += wt; sumH[idx] += wt * sm[k];
        }
      });
    });
    // One smooth road-surface height field shared by every road (B): where roads meet they
    // have exactly the same height, so they join instead of overlapping at two levels.
    // The ground under and right beside a road is then pushed just below that surface,
    // and blends back into the hills over a few metres.
    const B = new Float32Array(W * W);
    for (let idx = 0; idx < H.length; idx++) {
      const d = bestD[idx]; if (d > 1e8) continue;
      B[idx] = sumW[idx] > 1e-6 ? sumH[idx] / sumW[idx] : bestH[idx];
      const w = 1 - smoothstep(ROAD_W / 2 + 1.3, ROAD_W / 2 + 6, d);
      H[idx] = lerp(H[idx], B[idx] - ROAD_SINK, w);
      if (d < ROAD_W / 2 + 1.2) this.roadMask[idx] = 1;
    }
    this.roadB = B;
    this.roadD = bestD;
    // the ground inside the forest lane's loop sagged into a deep hollow below the roads round it:
    // fill it into a gentle snowy hill that rises from the road edge to a rounded top
    {
      const fr = this.roadSamples.find(r => r.id === 'forest'), lp = this.roadSamples.find(r => r.id === 'loop');
      const f0 = fr.pts[0], f1 = fr.pts[fr.pts.length - 1], a0 = Math.atan2(f0.z, f0.x), a1 = Math.atan2(f1.z, f1.x);
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      const arc = lp.pts.map((p, i) => ({ p, h: lp.h[i], a: Math.atan2(p.z, p.x) })).filter(o => o.a > lo && o.a < hi).sort((u, v) => a1 < a0 ? u.a - v.a : v.a - u.a);
      const ring = [...fr.pts.map((p, i) => ({ p, h: fr.h[i] })), ...arc];
      const inside = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const A = ring[i].p, Bp = ring[j].p; if ((A.z > z) !== (Bp.z > z) && x < (Bp.x - A.x) * (z - A.z) / (Bp.z - A.z) + A.x) c = !c; } return c; };
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9; for (const o of ring) { minX = Math.min(minX, o.p.x); maxX = Math.max(maxX, o.p.x); minZ = Math.min(minZ, o.p.z); maxZ = Math.max(maxZ, o.p.z); }
      let top = null, topD = 0;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES;
        if (x < minX || x > maxX || z < minZ || z > maxZ || !inside(x, z)) continue;
        let rd = 1e9, sw = 0, sh = 0;
        for (const o of ring) { const d = Math.hypot(o.p.x - x, o.p.z - z); if (d < rd) rd = d; const wt = 1 / (d * d + 4); sw += wt; sh += wt * o.h; }
        const base = sh / sw - ROAD_SINK, target = base + 2.8 * smoothstep(4, 17, rd) + fbm(nz3, x * 0.06, z * 0.06, 2) * 0.35;
        const w = smoothstep(3.5, 9.5, rd), idx = j * W + i;
        H[idx] = Math.max(H[idx], lerp(H[idx], target, w));
        if (rd > topD) { topD = rd; top = { x, z }; }
      }
      this.forestHill = top;
    }
    // the snowy lots between the town's roads: smooth out the lumps (blend toward a blurred copy),
    // away from the roads themselves, the skating lakes, the snowfield and the forest hill
    {
      const blur = (src) => { const t = new Float32Array(src.length), o = new Float32Array(src.length), R = 5;
        for (let j = 0; j <= N; j++) { let acc = 0, n = 0; for (let i = -R; i <= N + R; i++) { if (i + R <= N && i + R >= 0) { acc += src[j * W + i + R]; n++; } if (i - R - 1 >= 0 && i - R - 1 <= N) { acc -= src[j * W + i - R - 1]; n--; } if (i >= 0 && i <= N) t[j * W + i] = acc / n; } }
        for (let i = 0; i <= N; i++) { let acc = 0, n = 0; for (let j = -R; j <= N + R; j++) { if (j + R <= N && j + R >= 0) { acc += t[(j + R) * W + i]; n++; } if (j - R - 1 >= 0 && j - R - 1 <= N) { acc -= t[(j - R - 1) * W + i]; n--; } if (j >= 0 && j <= N) o[j * W + i] = acc / n; } }
        return o; };
      const S1 = blur(blur(H)), FH = this.forestHill;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES, idx = j * W + i, r = Math.hypot(x, z);
        if (r > 140 || inField(x, z, 10) || (FH && Math.hypot(x - FH.x, z - FH.z) < 26) || SKATES.some(k => Math.hypot(x - k.x, z - k.z) < k.r + 16)) continue;
        const w = smoothstep(ROAD_W / 2 + 3, ROAD_W / 2 + 9, bestD[idx]) * (1 - smoothstep(118, 140, r)) * 0.9;
        if (w > 0) H[idx] = lerp(H[idx], S1[idx], w);
      }
      this.hDirty = true;
    }
    // a gentle ramp from where each road ends down to its skating lake's gate, so the ice sits
    // a little below the road with no bump in between
    for (const k of SKATES) for (const g of k.gates) {
      const [ax, az] = gatePt(k, g.a, -0.5), [bx, bz] = gatePt(k, g.a, 8.5), vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
      const he = this.sampleGrid(bx, bz);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES;
        if (Math.abs(x - ax) > 16 || Math.abs(z - az) > 16) continue;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1), d = Math.hypot(x - ax - vx * t, z - az - vz * t);
        const w = (1 - smoothstep(3.5, 7, d)) * (1 - smoothstep(0.85, 1, t)), idx = j * W + i;
        if (w > 0) { H[idx] = lerp(H[idx], lerp(k.y, he, smoothstep(0.1, 1, t)), w);
          // the road / footpath surface follows the ramp too, so it neither floats above nor sinks into it
          if (this.roadD[idx] < 1e8) this.roadB[idx] = lerp(this.roadB[idx], H[idx] + ROAD_SINK, w); }
      }
    }
    // plaza: dead flat
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES, d = Math.hypot(x, z);
      if (d < PLAZA_R + 6) H[j * W + i] = lerp(CITY_Y, H[j * W + i], smoothstep(PLAZA_R + 1, PLAZA_R + 6, d));
    }
  }

  // the road surface height here (smooth, shared by all roads), or null away from roads
  roadSurface(x, z) {
    const fx = (x + SIZE / 2) / RES, fz = (z + SIZE / 2) / RES, i = Math.floor(fx), j = Math.floor(fz), W = N + 1;
    if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const D = this.roadD; if (D[j * W + i] > 1e8 || D[j * W + i + 1] > 1e8 || D[(j + 1) * W + i] > 1e8 || D[(j + 1) * W + i + 1] > 1e8) return null;
    return this.sampleGrid(x, z, this.roadB) + ROAD_LIFT;
  }
  sampleGrid(x, z, F = this.H) {
    const fx = clamp((x + SIZE / 2) / RES, 0, N - 0.0001), fz = clamp((z + SIZE / 2) / RES, 0, N - 0.0001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, H = F, W = N + 1;
    // match PlaneGeometry triangulation (diagonal from (i,j+1) to (i+1,j))
    const a = H[j * W + i], b = H[j * W + i + 1], c = H[(j + 1) * W + i], d = H[(j + 1) * W + i + 1];
    if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  heightAt(x, z) { return this.sampleGrid(x, z); }

  nearRoad(x, z) {
    const i = Math.round((x + SIZE / 2) / RES), j = Math.round((z + SIZE / 2) / RES);
    if (i < 0 || j < 0 || i > N || j > N) return false;
    return this.roadMask[j * (N + 1) + i] === 1;
  }
  // distance to the nearest road centreline
  roadDist(x, z) {
    let best = 1e9;
    const gx = Math.floor(x / 10), gz = Math.floor(z / 10);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) {
      const l = this.roadGrid.get(a * 1000 + b); if (!l) continue;
      for (const p of l) { let d = (p.x - x) ** 2 + (p.z - z) ** 2; if (p.off) d = (Math.sqrt(d) + p.off) ** 2; if (d < best) best = d; }
    }
    return Math.sqrt(best);
  }
  // a point on a road: frac 0..1 along it, side offset in metres
  roadPoint(id, frac, side = 0) {
    const r = this.roadSamples.find(o => o.id === id), n = r.pts.length;
    const i = clamp(Math.round(frac * (n - 1)), 1, n - 2), p = r.pts[i], q = r.pts[i + 1], o = r.pts[i - 1];
    const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1;
    return { x: p.x - dz / L * side, z: p.z + dx / L * side, h: Math.atan2(dx, dz) };
  }

  onPlaza(x, z) { return x * x + z * z < PLAZA_R * PLAZA_R; }
  groundAt(x, z) {
    if (this.onPlaza(x, z)) return WALK_Y;
    { const k = iceAt(x, z); if (k) return k.y + 0.06; }
    const h = this.heightAt(x, z);
    if (this.nearRoad(x, z)) { const r = this.roadSurface(x, z); if (r != null && this.roadDist(x, z) < ROAD_W / 2 + 0.2) return Math.max(h, r); }
    return h;
  }

  // Is the ground here snow-covered (for footprints and tyre tracks)?
  isSnow(x, z) {
    if (this.onPlaza(x, z) || this.nearRoad(x, z)) return false;
    if (this.rinks && this.rinks.some(k => Math.hypot(x - k.x, z - k.z) < k.r)) return false;
    if (onIce(x, z, 0.3) || this.inPond(x, z, 0.3)) return false;
    return this.heightAt(x, z) > 0.9;
  }
  inVillage(x, z) { return Math.hypot(x, z) < VILLAGE_R; }

  buildTerrain() {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position; const W = N + 1;
    const col = new Float32Array(pos.count * 3);
    const snow = new THREE.Color(0xf3f6fb), snowBlue = new THREE.Color(0xdfe8f4), grass = new THREE.Color(0x5f8a5f), dirt = new THREE.Color(0x7d8a6a),
      rock = new THREE.Color(0x7c7f88), sand = new THREE.Color(0xd8c9a3), wet = new THREE.Color(0x8d826c), roadC = new THREE.Color(0x9a9ea4), c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k);
      const i = Math.round((x + SIZE / 2) / RES), j = Math.round((z + SIZE / 2) / RES);
      const h = this.H[j * W + i];
      pos.setY(k, h);
      const hx = this.H[j * W + Math.min(N, i + 1)] - this.H[j * W + Math.max(0, i - 1)];
      const hz = this.H[Math.min(N, j + 1) * W + i] - this.H[Math.max(0, j - 1) * W + i];
      const slope = Math.hypot(hx, hz) / (2 * RES);
      const patch = fbm(nz3, x * 0.045, z * 0.045, 3);
      let snowAmt = clamp(0.8 + patch * 1.3, 0, 1);
      if (this.inVillage(x, z)) snowAmt = Math.max(snowAmt, 0.9);
      snowAmt = Math.max(snowAmt, 1 - smoothstep(125, 150, Math.hypot(x, z))); // the whole town round the roads is under snow: no grass showing
      if (inField(x, z, 8)) snowAmt = 1; // the snowfield is deep, clean snow all over
      c.copy(patch > 0.1 ? grass : dirt).lerp(grass, 0.5);
      if (h < 0.9) { c.copy(h < 0 ? wet : sand); snowAmt = h < 0 ? 0 : snowAmt * 0.45; }
      if (slope > 0.55) { c.copy(rock); snowAmt *= clamp(1.4 - slope, 0.15, 0.7); }
      if (h > 22) snowAmt = Math.max(snowAmt, smoothstep(22, 34, h));
      c.lerp(nz(x * 0.02, z * 0.02) > 0 ? snow : snowBlue, snowAmt);
      // ground under a road is ploughed grey, so no snow can ever show through the road
      if (this.roadD[j * W + i] < ROAD_W / 2 - 0.7) c.copy(roadC);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    // at night snow gives back a soft moonlit blue-white glow (roads and bare ground do not), so the
    // snowfields and the snowy mountains stay readable away from the street lamps
    this.snowGlow = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSnowGlow = this.snowGlow;
      sh.fragmentShader = 'uniform float uSnowGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float lo = min(vColor.r, min(vColor.g, vColor.b)); float sn = smoothstep(0.12, 0.75, lo);
    totalEmissiveRadiance += vColor.rgb * vec3(0.62, 0.72, 1.0) * sn * uSnowGlow; }`);
    };
    lampify(mat);
    mat.customProgramCacheKey = () => 'terrain-snowglow'; // its own shader, not a shared lamp-lit one
    this.terrainGeo = geo;
    const mesh = new THREE.Mesh(geo, mat); mesh.userData.ground = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
  }

  // ---------------- roads -----------------
  buildRoads() {
    const rtex = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#9a9ea4'; g.fillRect(0, 0, w, h);
      const r = mulberry32(3);
      for (let i = 0; i < 700; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'; g.fillRect(r() * w, r() * h, 2, 2); }
      // ploughed, snow-free plain grey road: no painted lines, nothing that shows a seam where roads overlap
    });
    rtex.wrapT = THREE.RepeatWrapping;
    // roads are drawn after the ground and do not write depth, so where two roads overlap
    // at a junction they never flicker against each other
    const rmat = lampify(new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    // footpaths: trodden grey with a light dusting of snow, their edges fading into the snow
    const ptex = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#b7bcc4'; g.fillRect(0, 0, w, h);
      const r = mulberry32(8);
      g.filter = 'blur(3px)';
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(250,252,255,${0.2 + r() * 0.3})`; g.beginPath(); g.ellipse(r() * w, r() * h, 4 + r() * 12, 3 + r() * 7, r() * 3, 0, 7); g.fill(); }
      g.filter = 'none';
      for (let i = 0; i < 500; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.05)'; g.fillRect(r() * w, r() * h, 2, 2); }
      const e = g.createLinearGradient(0, 0, w, 0); e.addColorStop(0, 'rgba(244,247,251,1)'); e.addColorStop(0.22, 'rgba(244,247,251,0.25)'); e.addColorStop(0.5, 'rgba(244,247,251,0)'); e.addColorStop(0.78, 'rgba(244,247,251,0.25)'); e.addColorStop(1, 'rgba(244,247,251,1)');
      g.fillStyle = e; g.fillRect(0, 0, w, h);
    });
    ptex.wrapT = THREE.RepeatWrapping;
    const pmat = this.pathMat = lampify(new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.roadSamples.forEach((road, ri) => {
      const { pts, closed } = road; const n = pts.length, HW = road.path || ROAD_W / 2, mat = road.path ? pmat : rmat;
      const posA = [], uvA = [], idx = []; let dist = 0;
      const get = (i) => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
      const cnt = closed ? n + 1 : n;
      for (let i = 0; i < cnt; i++) {
        const p = get(i), q = get(i + 3), o = get(i - 3); // a wide window keeps the edges from folding on bends
        const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1;
        const px = -dz / L * HW, pz = dx / L * HW;
        if (i) dist += p.distanceTo(get(i - 1));
        // five vertices across so the surface follows the ground instead of letting it poke through
        for (let c = 0; c < ACROSS; c++) {
          const s = -1 + 2 * c / (ACROSS - 1), x = p.x + px * s, z = p.z + pz * s;
          posA.push(x, this.sampleGrid(x, z, this.roadB) + ROAD_LIFT, z); uvA.push(c / (ACROSS - 1), dist / 10);
        }
        if (i < cnt - 1) for (let c = 0; c < ACROSS - 1; c++) { const a = i * ACROSS + c, b = a + ACROSS; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      }
      // never let the inner edge run backwards on a tight bend (that made torn triangles)
      for (let c = 0; c < ACROSS; c++) for (let i = 1; i < cnt; i++) {
        const k = (i * ACROSS + c) * 3, kp = ((i - 1) * ACROSS + c) * 3, m = ((i * ACROSS) + (ACROSS >> 1)) * 3, mp = (((i - 1) * ACROSS) + (ACROSS >> 1)) * 3;
        const tx = posA[m] - posA[mp], tz = posA[m + 2] - posA[mp + 2];
        if ((posA[k] - posA[kp]) * tx + (posA[k + 2] - posA[kp + 2]) * tz < 0) { posA[k] = posA[kp]; posA[k + 1] = posA[kp + 1]; posA[k + 2] = posA[kp + 2]; }
      }
      // keep every strip facing up (its winding depends on which way the road runs)
      { const ax = posA[0], az = posA[2], bx = posA[ACROSS * 3], bz = posA[ACROSS * 3 + 2], cx = posA[3], cz = posA[5];
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (ny < 0) for (let k = 0; k < idx.length; k += 3) { const tmp = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = tmp; } }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posA, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.userData.ground = true; m.receiveShadow = true; m.renderOrder = road.path ? 0.9 : 1; this.scene.add(m); // a path tucks under the road it leaves
      // round ends, so a road that stops at another one meets it without square notches
      if (!closed && !road.path) for (const e of [pts[0], pts[n - 1]]) {
        const cg = new THREE.CircleGeometry(ROAD_W / 2, 20); cg.rotateX(-Math.PI / 2);
        const pa = cg.attributes.position;
        for (let v = 0; v < pa.count; v++) { const x = pa.getX(v) + e.x, z = pa.getZ(v) + e.z; pa.setXYZ(v, x, this.sampleGrid(x, z, this.roadB) + ROAD_LIFT, z); }
        const ua = cg.attributes.uv; for (let v = 0; v < ua.count; v++) ua.setXY(v, ua.getX(v), ua.getY(v) * 0.7);
        cg.computeVertexNormals();
        const c = new THREE.Mesh(cg, rmat); c.userData.ground = true; c.receiveShadow = true; c.renderOrder = 1; this.scene.add(c);
      }
    });
  }

  // ---------------- colliders -----------------
  addBox(x0, z0, x1, z1) { return this.addCollider({ t: 'b', x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }); }
  addCircle(x, z, r) { return this.addCollider({ t: 'c', x, z, r }); }
  addOBox(x, z, h, hw, hl) { return this.addCollider({ t: 'o', x, z, h, hw, hl }); }
  cellsOf(c) {
    if (c.t === 'b') return [c.x0, c.z0, c.x1, c.z1];
    const e = c.t === 'c' ? c.r : Math.hypot(c.hw, c.hl);
    return [c.x - e, c.z - e, c.x + e, c.z + e];
  }
  addCollider(c) {
    this.colliders.push(c);
    const [x0, z0, x1, z1] = this.cellsOf(c);
    for (let gx = Math.floor(x0 / 8); gx <= Math.floor(x1 / 8); gx++) for (let gz = Math.floor(z0 / 8); gz <= Math.floor(z1 / 8); gz++) {
      const k = gx * 1000 + gz; let a = this.cgrid.get(k); if (!a) this.cgrid.set(k, a = []); a.push(c);
    }
    return c;
  }
  removeCollider(c) {
    const [x0, z0, x1, z1] = this.cellsOf(c);
    for (let gx = Math.floor(x0 / 8); gx <= Math.floor(x1 / 8); gx++) for (let gz = Math.floor(z0 / 8); gz <= Math.floor(z1 / 8); gz++) {
      const a = this.cgrid.get(gx * 1000 + gz); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); }
    }
    const i = this.colliders.indexOf(c); if (i >= 0) this.colliders.splice(i, 1);
  }
  // the finished plaza tree is wider than its stand: grow its collider to match
  setPlazaTreeRadius(r) { this.removeCollider(this.plazaCollider); this.plazaCollider.r = Math.max(3.3, r); this.addCollider(this.plazaCollider); }

  // Push a circle (x,z,r) out of colliders. Returns {x,z,hit}
  // does circle (x, z, r) overlap collider c?
  hits(c, x, z, r) {
    if (c.t === 'c') return Math.hypot(x - c.x, z - c.z) < r + c.r;
    if (c.t === 'o') return boxDist(x, z, c) < r;
    const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1); return Math.hypot(x - cx, z - cz) < r;
  }
  // low things (benches, log seats, stools: those with a top) can be jumped over: with the feet above
  // the top, or already over it (landed on it), they do not stop the player
  over(c, feet, from, r) { return c.top !== undefined && feet !== undefined && (feet >= c.top - 0.05 || (from && this.hits(c, from.x, from.z, r))); }
  resolve(x, z, r, feet, from) {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      const seen = new Set();
      for (let gx = Math.floor((x - r) / 8); gx <= Math.floor((x + r) / 8); gx++) for (let gz = Math.floor((z - r) / 8); gz <= Math.floor((z + r) / 8); gz++) {
        const a = this.cgrid.get(gx * 1000 + gz); if (!a) continue;
        for (const c of a) {
          if (seen.has(c)) continue; seen.add(c);
          if (this.over(c, feet, from, r)) continue;
          if (c.t === 'c') {
            const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
            if (d < m) { if (d > 1e-5) { x = c.x + dx / d * m; z = c.z + dz / d * m; } else x = c.x + m; hit = true; }
          } else if (c.t === 'o') {
            const p = pushOutBox(x, z, r, c); if (p) { x = p[0]; z = p[1]; hit = true; }
          } else {
            const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1);
            const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
            if (d < r) {
              if (d > 1e-5) { x = cx + dx / d * r; z = cz + dz / d * r; }
              else {
                const l = x - c.x0, rr = c.x1 - x, t = z - c.z0, b = c.z1 - z, mn = Math.min(l, rr, t, b);
                if (mn === l) x = c.x0 - r; else if (mn === rr) x = c.x1 + r; else if (mn === t) z = c.z0 - r; else z = c.z1 + r;
              }
              hit = true;
            }
          }
        }
      }
    }
    return { x, z, hit };
  }
  blocked(x, z, r, skip, feet, from) {
    for (let gx = Math.floor((x - r) / 8); gx <= Math.floor((x + r) / 8); gx++) for (let gz = Math.floor((z - r) / 8); gz <= Math.floor((z + r) / 8); gz++) {
      const a = this.cgrid.get(gx * 1000 + gz); if (!a) continue;
      for (const c of a) {
        if (skip && skip.has(c)) continue;
        if (this.over(c, feet, from, r)) continue;
        if (c.t === 'c') { if (Math.hypot(x - c.x, z - c.z) < r + c.r) return true; }
        else if (c.t === 'o') { if (boxDist(x, z, c) < r) return true; }
        else { const cx = clamp(x, c.x0, c.x1), cz = clamp(z, c.z0, c.z1); if (Math.hypot(x - cx, z - cz) < r) return true; }
      }
    }
    return false;
  }
  // near a landmark drawn as a big icon on the map (Santa, the campfire, the rinks' trees, the shop),
  // where nothing to pick up is put, so the icon is never hidden under it
  // (Santa's statue by the plaza gets a wider margin: on the small map its icon covers more ground)
  nearLandmark(x, z, r = 10) {
    if (this.santa && Math.hypot(x - this.santa.x, z - this.santa.z) < 15) return true;
    const L = [this.fire, this.pond, this.shopPos, ...(this.rinkTrees || [])];
    return L.some(o => o && Math.hypot(x - o.x, z - o.z) < r);
  }
  isReserved(x, z, pad = 0) { return inField(x, z, 3 + pad) || this.reserved.some(o => Math.hypot(x - o.x, z - o.z) < o.r + pad); }

  // can a rotated footprint go here? (clear of roads, other buildings, parks; not too steep)
  // houses on a slope stand at the lowest corner, so the uphill side used to sink into the snow:
  // cut the ground down to the floor under each building, easing back to the hill a few metres out
  levelUnderBuildings() {
    const W = N + 1, H = this.H, F = this.fire; let changed = false;
    for (const b of this.buildings) {
      if (b.y == null) continue;
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot), R = Math.hypot(b.hw, b.hd) + 4;
      const i0 = Math.floor((b.x - R + SIZE / 2) / RES), i1 = Math.ceil((b.x + R + SIZE / 2) / RES), j0 = Math.floor((b.z - R + SIZE / 2) / RES), j1 = Math.ceil((b.z + R + SIZE / 2) / RES);
      for (let j = Math.max(0, j0); j <= Math.min(N, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N, i1); i++) {
        const idx = j * W + i; if (this.roadMask[idx]) continue;
        const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES, dx = x - b.x, dz = z - b.z;
        if (F && Math.hypot(x - F.x, z - F.z) < 6) continue;
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; // into the building's own frame
        const ex = Math.max(0, Math.abs(lx) - b.hw), ez = Math.max(0, Math.abs(lz) - b.hd), e = Math.hypot(ex, ez);
        const w = 1 - smoothstep(0.8, 3.8, e), floor = b.y - 0.06;
        if (w > 0 && H[idx] > floor) { H[idx] = lerp(H[idx], floor, w); changed = true; }
      }
    }
    // the little park rinks: the ground under the ice is held flat just beneath it, so no snowy
    // bump can rise through the ice, easing back to the slope a few metres past the rim
    for (const k of this.rinks || []) {
      const R = 12, i0 = Math.floor((k.x - R + SIZE / 2) / RES), i1 = Math.ceil((k.x + R + SIZE / 2) / RES), j0 = Math.floor((k.z - R + SIZE / 2) / RES), j1 = Math.ceil((k.z + R + SIZE / 2) / RES);
      for (let j = Math.max(0, j0); j <= Math.min(N, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N, i1); i++) {
        const idx = j * W + i, d = Math.hypot(-SIZE / 2 + i * RES - k.x, -SIZE / 2 + j * RES - k.z), floor = k.y - 0.01;
        if (d < 8.6) { if (H[idx] !== floor) { H[idx] = floor; changed = true; } }
        else { const w = 1 - smoothstep(8.6, R, d); if (w > 0 && H[idx] > floor) { H[idx] = lerp(H[idx], floor, w); changed = true; } }
      }
    }
    // the campfire's fishing pond: held flat just under its ice, easing back to the hill around it
    if (this.pond) { const k = this.pond, R = k.R + 5, floor = k.y - 0.02;
      const i0 = Math.floor((k.x - R + SIZE / 2) / RES), i1 = Math.ceil((k.x + R + SIZE / 2) / RES), j0 = Math.floor((k.z - R + SIZE / 2) / RES), j1 = Math.ceil((k.z + R + SIZE / 2) / RES);
      for (let j = Math.max(0, j0); j <= Math.min(N, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N, i1); i++) {
        const idx = j * W + i; if (this.roadMask[idx]) continue;
        const x = -SIZE / 2 + i * RES, z = -SIZE / 2 + j * RES, d = Math.hypot(x - k.x, z - k.z), e = d - k.rad(Math.atan2(z - k.z, x - k.x));
        const w = 1 - smoothstep(0.6, 4.5, e);
        if (w > 0 && H[idx] !== floor) { H[idx] = lerp(H[idx], floor, w); changed = true; }
      }
    }
    if (!(changed || this.hDirty) || !this.terrainGeo) return;
    const pos = this.terrainGeo.attributes.position;
    for (let k = 0; k < pos.count; k++) { const i = Math.round((pos.getX(k) + SIZE / 2) / RES), j = Math.round((pos.getZ(k) + SIZE / 2) / RES); pos.setY(k, H[j * W + i]); }
    pos.needsUpdate = true; this.terrainGeo.computeVertexNormals(); this.terrainGeo.computeBoundingSphere();
  }

  fits(x, z, rot, hw, hd, roadGap = 1.2, maxSlope = 1.6) {
    const fx = Math.sin(rot), fz = Math.cos(rot), rx = Math.cos(rot), rz = -Math.sin(rot);
    let lo = 1e9, hi = -1e9;
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
      const px = x + rx * hw * a + fx * hd * b, pz = z + rz * hw * a + fz * hd * b;
      if (this.roadDist(px, pz) < ROAD_W / 2 + roadGap) return false;
      if (this.blocked(px, pz, 1.4) || this.isReserved(px, pz)) return false;
      if (Math.abs(px) > BOUND - 4 || Math.abs(pz) > BOUND - 4) return false;
      const h = this.heightAt(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (lo < 1.0 || hi - lo > maxSlope) return false;
    return lo;
  }

  // ---------------- village -----------------
  buildVillage() {
    const r = this.rand;
    const P = { solid: [], lit: [], dark: [], deco: [], glow: [] };
    this.P = P;
    this.reserved.push({ x: 0, z: 0, r: PLAZA_R + 5 });
    this.plaza();
    if (this.forestHill) { this.campfire(this.forestHill.x, this.forestHill.z); }
    this.icePond(FIELD.x, FIELD.z);
    // tree & clothes shop facing the plaza, between the ring and the lane
    this.placeNear(41, 0.42, 9, 6.5, (x, z, rot, y) => this.shop(x, y, z, rot));
    // just two apartment blocks now — the village is mostly cottages
    this.placeNear(40, 3.93, 10, 7, (x, z, rot, y) => this.apartment(x, y, z, rot, WALLS[2]));
    this.placeNear(66, 2.36, 10, 7, (x, z, rot, y) => this.apartment(x, y, z, rot, WALLS[5]));
    // parks
    this.parkSpots = [];
    for (const [rad, ang, rink] of [[40, 5.5, true], [40, 2.5, false], [64, 0.9, false]]) this.park(rad, ang, rink);
    // cottages with chimneys line every village street; a few log cabins among them
    for (const road of this.roadSamples) {
      if (!road.village) continue;
      for (const side of [-1, 1]) {
        let acc = 6 + r() * 8;
        road.pts.forEach((p, i) => {
          if (i === 0) return;
          acc += p.distanceTo(road.pts[i - 1]);
          if (acc < 15) return;
          const rr = Math.hypot(p.x, p.z); if (rr > VILLAGE_R - 4) return;
          const q = road.pts[(i + 1) % road.pts.length], dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1;
          const nx = -dz / L * side, nzv = dx / L * side;
          const cabin = r() < 0.18;
          const w = cabin ? 7 : 7 + r() * 3, d = cabin ? 6.5 : 6.5 + r() * 2.5;
          const off = ROAD_W / 2 + 2.2 + d / 2;
          const x = p.x + nx * off, z = p.z + nzv * off, rot = Math.atan2(-nx, -nzv);
          const y = this.fits(x, z, rot, w / 2 + 0.4, d / 2 + 0.4);
          if (y === false) return;
          acc = r() * 4;
          if (cabin) this.house(x, y - 0.05, z, w, d, 3.4, rot, 0x9a6a45, 0x6e2f28, true);
          else this.house(x, y - 0.05, z, w, d, 3.6 + r() * (r() < 0.5 ? 1 : 2.6), rot, WALLS[Math.floor(r() * WALLS.length)], ROOFS[Math.floor(r() * ROOFS.length)]);
        });
      }
    }
    // log cabins out in the woods and hills
    const cabinSpots = [[-108, 62], [-108, -54], [-150, 60], [-75, -75], [95, 38], [106, -50], [-38, 94], [75, -100], [125, 12], [56, 110], [-120, -60], [30, -120], [-60, 80], [140, -40]];
    for (const [x0, z0] of cabinSpots) {
      for (let k = 0; k < 8; k++) {
        const x = x0 + (r() - 0.5) * 18, z = z0 + (r() - 0.5) * 18, rot = r() * Math.PI * 2;
        const y = this.fits(x, z, rot, 4, 3.8, 2); if (y === false) continue;
        this.house(x, y - 0.05, z, 7, 6.5, 3.4, rot, 0x9a6a45, 0x6e2f28, true); break;
      }
    }

    // houses dotted round the countryside at the spots marked on the map: each one at random a
    // cottage, a log cabin or a small 3-4 storey block, facing the nearest road
    const extra = [[-6, -80, 2, 14], [-48, -70, 2, 12], [-69, -61, 1, 9], [87, 8, 1, 8], [70, 45, 1, 8], [60, 59, 1, 8], [-58, 68, 2, 12], [-86, 72, 2, 14], [-47, 106, 1, 9], [13, 104, 2, 16]];
    const nearestRoad = (x, z) => { let bx = x, bz = z + 1, bd = 1e9; for (const rd of this.roadSamples) for (const q of rd.pts) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; bx = q.x; bz = q.z; } } return [bx, bz]; };
    for (const [x0, z0, cnt, spread] of extra) {
      let made = 0;
      for (let k = 0; k < 400 && made < cnt; k++) {
        // later tries look a little further out and accept a little more slope
        const late = k >= 220, sp = late ? spread * 1.6 : spread, ms = late ? 2.4 : 1.6;
        const x = x0 + (r() - 0.5) * 2 * sp, z = z0 + (r() - 0.5) * 2 * sp;
        const [qx, qz] = nearestRoad(x, z), rot = Math.atan2(qx - x, qz - z);
        const kind = r();
        if (kind < 0.25) { const y = this.fits(x, z, rot, 10.6, 7.6, 1.5, ms); if (y !== false) { this.apartment(x, y, z, rot, WALLS[Math.floor(r() * WALLS.length)]); made++; } continue; }
        const cabin = kind > 0.65, w = cabin ? 7 : 7 + r() * 3, d = cabin ? 6.5 : 6.5 + r() * 2.5;
        const y = this.fits(x, z, rot, w / 2 + 0.4, d / 2 + 0.4, 1.5, ms); if (y === false) continue;
        if (cabin) this.house(x, y - 0.05, z, w, d, 3.4, rot, 0x9a6a45, 0x6e2f28, true);
        else this.house(x, y - 0.05, z, w, d, 3.6 + r() * (r() < 0.5 ? 1 : 2.6), rot, WALLS[Math.floor(r() * WALLS.length)], ROOFS[Math.floor(r() * ROOFS.length)]);
        made++;
      }
      if (made < cnt) console.warn('placed', made, 'of', cnt, 'houses near', x0, z0);
    }
    // two more cottages inside the forest road's loop, near its lanes, with dice of their own so
    // nothing placed before or after moves
    { const keep = this.rand, rf = mulberry32(5150); this.rand = rf; const made = [];
      for (let k = 0; k < 3000 && made.length < 2; k++) {
        const x = -82 + rf() * 48, z = -84 + rf() * 44;
        if (Math.hypot(x, z) < 60 || this.isReserved(x, z, 3)) continue; // outside the village loop road, off the campfire
        const rd = this.roadDist(x, z); if (rd > 20) continue;     // close to a lane, not deep in the woods
        if (made.some(o => Math.hypot(o.x - x, o.z - z) < 10)) continue;
        const [qx, qz] = nearestRoad(x, z), rot = Math.atan2(qx - x, qz - z);
        const w = 7 + rf() * 2.5, d = 6.5 + rf() * 2;
        const y = this.fits(x, z, rot, w / 2 + 0.4, d / 2 + 0.4, 1.2, 2.8); if (y === false) continue;
        this.house(x, y - 0.05, z, w, d, 3.8 + rf() * 1.6, rot, WALLS[Math.floor(rf() * WALLS.length)], ROOFS[Math.floor(rf() * ROOFS.length)]);
        made.push({ x, z });
      }
      this.rand = keep;
      if (made.length < 2) console.warn('forest houses placed', made.length); }
    // a little hamlet on the west side of the snowfield: a handful of cottages and cabins spread
    // out, facing the field, with lamps, benches and gift sacks between them (dice of its own)
    { const keep = this.rand, rf = mulberry32(8642); this.rand = rf; const made = [];
      for (let k = 0; k < 5000 && made.length < 6; k++) {
        const x = -121 + rf() * 30, z = -64 + rf() * 130;
        if (inField(x, z, 5) || made.some(o => Math.hypot(o.x - x, o.z - z) < 15)) continue;
        const rot = Math.atan2(FIELD.x - x, (FIELD.z - z) * 0.35) + (rf() - 0.5) * 0.3;
        const cabin = rf() < 0.4, w = cabin ? 7 : 7 + rf() * 2.5, d = cabin ? 6.5 : 6.5 + rf() * 2;
        const y = this.fits(x, z, rot, w / 2 + 0.4, d / 2 + 0.4, 1.2, 2.8); if (y === false) continue;
        if (cabin) this.house(x, y - 0.05, z, w, d, 3.4, rot, 0x9a6a45, 0x6e2f28, true);
        else this.house(x, y - 0.05, z, w, d, 3.8 + rf() * 1.4, rot, WALLS[Math.floor(rf() * WALLS.length)], ROOFS[Math.floor(rf() * ROOFS.length)]);
        made.push({ x, z, rot, d, w, yard: this.yardTree });
      }
      // in front of each: gift sacks by the door, and a lamp, a bench or a snowman a little way out
      made.forEach((o, i) => {
        const fx = Math.sin(o.rot), fz = Math.cos(o.rot), rx = Math.cos(o.rot), rz = -Math.sin(o.rot);
        // gift sacks: never in front of the door (or on the yard tree); every other house gets a big pile,
        // 2-3 times the size, out beside the house, where it can't block the door or the road
        const ground = (gx, gz, R) => { let gy = Infinity; for (let k = 0; k < 9; k++) { const a = k / 8 * Math.PI * 2, rr = k === 8 ? 0 : R; gy = Math.min(gy, this.heightAt(gx + Math.cos(a) * rr, gz + Math.sin(a) * rr)); } return gy; };
        const side = o.yard ? -o.yard : (i % 2 ? 1 : -1);
        let big = false;
        if (i % 2 === 0) {
          const sc = 2 + rf(), R = 1.9 * sc, f = o.d / 2 - 0.6, sd = o.w / 2 + 0.4 + R * 0.75;
          const gx = o.x + fx * f + rx * side * sd, gz = o.z + fz * f + rz * side * sd;
          if (!this.blocked(gx, gz, R * 0.7) && this.roadDist(gx, gz) > ROAD_W / 2 + R + 0.5 && !inField(gx, gz, R)) {
            const M = new THREE.Matrix4().multiplyMatrices(T(gx, ground(gx, gz, R * 0.8) - 0.1 * sc, gz, 0, o.rot, 0), T(0, 0, 0, 0, 0, 0, sc));
            this.giftPile(M, 0, 0, 300 + i * 7); this.addCircle(gx, gz, R * 0.6); big = true;
          }
        }
        if (!big) { // a small pile by the front corner, on the side away from the yard tree
          const f = o.d / 2 + 1.2, sd = Math.min(o.w / 2 - 0.2, 3.2);
          const gx = o.x + fx * f + rx * side * sd, gz = o.z + fz * f + rz * side * sd;
          this.giftPile(T(gx, ground(gx, gz, 1.6) - 0.15, gz, 0, o.rot, 0), 0, 0, 300 + i * 7);
        }
        const at = (f, s) => [o.x + fx * f + rx * s, o.z + fz * f + rz * s];
        const free = (x, z, r) => !this.blocked(x, z, r) && this.roadDist(x, z) > ROAD_W / 2 + 1 && !inField(x, z, 1) && this.heightAt(x, z) > 1;
        const [lx, lz] = at(o.d / 2 + 5.5, -4.5);
        if (free(lx, lz, 0.8)) { this.lamps.push({ x: lx, z: lz, y: this.heightAt(lx, lz) }); this.addCircle(lx, lz, 0.3); }
        const [bx, bz] = at(o.d / 2 + 6, 3);
        if (i % 3 === 2) { if (free(bx, bz, 1.6)) this.snowman(bx, bz, o.rot, i % 6); }
        else if (free(bx, bz, 1.6)) this.bench(bx, bz, o.rot);
      });
      this.rand = keep;
      this.hamlet = made;
      if (made.length < 4) console.warn('hamlet houses placed', made.length); }

    // how tall each building stands (its highest part), so the camera can tell when one is in the way
    { const B = this.buildings; for (const b of B) b.top = b.y;
      const owner = (cx, cz) => { for (let i = 0; i < B.length; i++) { const b = B[i], dx = cx - b.x, dz = cz - b.z, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
        if (Math.abs(dx * cs - dz * sn) < b.hw + 1.0 && Math.abs(dx * sn + dz * cs) < b.hd + 1.0) return i + 1; } return 0; };
      for (const list of [P.solid, P.lit, P.dark, P.deco, P.glow]) for (const g of list) {
        if (!g) continue; g.computeBoundingBox(); const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        // only parts up off the ground and not bigger than a house (no yard trees, sacks, lamps or ground decals)
        let id = owner(cx, cz); if (id && (bb.max.x - bb.min.x > 40 || bb.max.y < B[id - 1].y + 0.6)) id = 0;
        if (id) B[id - 1].top = Math.max(B[id - 1].top, bb.max.y);
      } }
    const solidMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    // in blocks of the map, so that only the blocks in view (and near the player, for shadows) are drawn
    for (const list of cells(P.solid, 48)) { const m = new THREE.Mesh(merge(list), solidMat); m.castShadow = true; m.receiveShadow = true; this.scene.add(m); }
    this.windowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0xffc46b, emissiveIntensity: 0 });
    for (const l of cells(P.lit, 48)) this.scene.add(new THREE.Mesh(merge(l), this.windowMat));
    // the roof lights glow in their own colours at night
    if (P.deco.length) {
      this.decoMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.1 });
      this.decoMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
      this.decoMat.customProgramCacheKey = () => 'roof-bulbs';
      for (const l of cells(P.deco, 48)) this.scene.add(new THREE.Mesh(merge(l), this.decoMat));
    }
    if (P.glow.length) { const g = new THREE.Mesh(merge(P.glow), this.glowMat); g.castShadow = true; g.receiveShadow = true; this.scene.add(g); }
    const darkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.2 });
    for (const l of cells(P.dark, 48)) this.scene.add(new THREE.Mesh(merge(l), darkMat));
  }

  // search around (radius, angle) for a free spot facing the plaza
  placeNear(rad, ang, hw, hd, build) {
    for (let k = 0; k < 80; k++) {
      const a = ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.04, rr = rad + ((k % 5) - 2) * 1.5;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr, rot = Math.atan2(-x, -z);
      const y = this.fits(x, z, rot, hw + 0.5, hd + 0.5, 1.5);
      if (y !== false) { build(x, z, rot, y); return true; }
    }
    // nothing close to where it was asked for: look further round the ring and a little in and out
    for (let k = 0; k < 400; k++) {
      const a = ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.012, rr = rad + [0, -4, 4, -8, 8, -12, 12][k % 7];
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr, rot = Math.atan2(-x, -z);
      const y = this.fits(x, z, rot, hw + 0.5, hd + 0.5, 1.2, 2.2);
      // built with dice of its own, so the village's dice (and every house placed after) stay as they were
      if (y !== false) { const keep = this.rand; this.rand = mulberry32(Math.round(rad * 100 + ang * 1000)); build(x, z, rot, y); this.rand = keep; return true; }
    }
    console.warn('no room for building near', rad, ang);
    return false;
  }

  park(rad, ang, rink) {
    const R = rink ? 11 : 8;
    const r2 = (i) => ((Math.sin(i * 12.9898 + rad + ang) * 43758.5453) % 1 + 1) % 1;
    for (let k = 0; k < 60; k++) {
      const a = ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05, rr = rad + ((k % 3) - 1) * 2;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (this.roadDist(x, z) < R + ROAD_W / 2 + 0.5 || this.blocked(x, z, R) || this.isReserved(x, z, R)) continue;
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < 8; i++) { const h = this.heightAt(x + Math.cos(i) * R, z + Math.sin(i) * R); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (hi - lo > 1.4) continue;
      this.reserved.push({ x, z, r: R + 1 });
      const P = this.P, y = this.heightAt(x, z);
      if (rink) {
        // (once a little ice rink; now a merry-go-round on a level, swept circle)
        this.buildCarousel(x, y, z);
        this.rinks = (this.rinks || []).concat({ x, z, r: 8, y });
      }
      // benches scattered loosely round a plain park (none round the merry-go-round), never evenly spaced
      const nb = rink ? 0 : 3;
      for (let i = 0; i < nb; i++) { const b = i / nb * Math.PI * 2 + 0.4 + (r2(i + 20) - 0.5) * 1.1, br = 5.1 + r2(i + 30) * 1.0; this.bench(x + Math.cos(b) * br, z + Math.sin(b) * br, Math.atan2(-Math.cos(b), -Math.sin(b))); }
      for (let i = 0; i < 5; i++) { const b = r2(i) * Math.PI * 2, br = R - 1 + r2(i + 9) * 1.5; this.parkSpots.push([x + Math.cos(b) * br, z + Math.sin(b) * br]); }
      return;
    }
  }

  // a string of coloured Christmas bulbs between two points (in the building's own frame), sagging a little
  bulbs(M, ax, ay, az, bx, by, bz, sag = 0.12, C = BULBS, size = 0.14) {
    const L = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(2, Math.round(L / 0.55));
    const g = this._bulbGeo?.size === size ? this._bulbGeo.g : (this._bulbGeo = { size, g: new THREE.OctahedronGeometry(size * 1.12) }).g; // 8 triangles a bulb: at this size nobody sees the facets
    for (let i = 0; i <= n; i++) {
      const t = i / n, c = C[(this.bulbI = (this.bulbI || 0) + 1) % C.length];
      const p = part(g, c, T(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, az + (bz - az) * t)); p.applyMatrix4(M); this.P.deco.push(p);
    }
  }

  // every house dressed its own way: the styles are dealt out from a shuffled deck, so neighbours
  // differ, and the deck is reshuffled once it runs out (so a style can come round again)
  houseDeco(M, w, d, h, rh, cabin) {
    this.rand(); // one draw from the village's dice as before, so the houses keep their places
    const r = this.decoRand || (this.decoRand = mulberry32(4242)), P = this.P;
    const STYLES = ['classic', 'warm', 'icicle', 'mono', 'candy', 'door', 'star', 'snowflake', 'yardtree', 'stars', 'pastel', 'candles'];
    if (!this.decoDeck || !this.decoDeck.length) { this.decoDeck = STYLES.slice(); for (let i = this.decoDeck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [this.decoDeck[i], this.decoDeck[j]] = [this.decoDeck[j], this.decoDeck[i]]; } }
    const style = this.decoDeck.pop();
    this.yardTree = 0;
    const D = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.deco.push(p); };
    const S = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.solid.push(p); };
    const ez = d / 2 + 0.3, ey = h - 0.02, ry = h + rh + 0.2, ex = w / 2 + 0.38, fz = d / 2 + 0.12;
    const roofLights = (C, size, gables = true, ridge = true) => {
      for (const s of [1, -1]) { this.bulbs(M, -ex, ey, s * ez, ex, ey, s * ez, 0.18, C, size); if (gables) for (const sx of [-1, 1]) this.bulbs(M, sx * ex, ey, s * ez, sx * ex, ry, 0, 0.04, C, size); }
      if (ridge) this.bulbs(M, -ex, ry, 0, ex, ry, 0, 0.05, C, size);
    };
    const icicles = (C) => { for (const s of [1, -1]) { const n = Math.round(w / 0.32); for (let i = 0; i <= n; i++) { const L = 0.18 + ((i * 7) % 5) * 0.11 + r() * 0.1; D(cyl(0.05, 0.01, L, 4), C[i % C.length], T(-ex + 2 * ex * i / n, ey - L / 2 - 0.05, s * ez)); } } };
    const star = (c, sc, m) => { const st = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 0.3 : 0.72; i ? st.lineTo(Math.cos(a) * q, Math.sin(a) * q) : st.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
      const g = new THREE.ExtrudeGeometry(st, { depth: 0.12, bevelEnabled: false }); g.translate(0, 0, -0.06); D(g, c, new THREE.Matrix4().multiplyMatrices(m, T(0, 0, 0, 0, 0, 0, sc))); };
    const flake = (x, y, z, sc, c, ry = 0) => { for (let q = 0; q < 3; q++) { D(box(0.9 * sc, 0.08 * sc, 0.06), c, T(x, y, z, 0, ry, q * Math.PI / 3));
      for (const sg of [-1, 1]) for (const tw of [-1, 1]) D(box(0.22 * sc, 0.06 * sc, 0.05), c, new THREE.Matrix4().multiplyMatrices(T(x, y, z, 0, ry, q * Math.PI / 3), T(sg * 0.3 * sc, 0, 0, 0, 0, tw * 0.75))); } };
    const cane = (x, z) => { for (let i = 0; i < 6; i++) D(cyl(0.07, 0.07, 0.2, 6), i % 2 ? 0xffffff : 0xd8202a, T(x, 0.5 + i * 0.2, z));
      for (let i = 0; i < 5; i++) { const a = i / 4 * Math.PI; D(sph(0.075, 6, 4), i % 2 ? 0xffffff : 0xd8202a, T(x + 0.22 - Math.cos(a) * 0.22, 1.6 + Math.sin(a) * 0.22, z)); } };
    const winX = []; { const cols = cabin ? 2 : Math.max(2, Math.floor(w / 2.6)); for (let c = 0; c < cols; c++) { const wx = -w / 2 + (c + 0.5) * (w / cols); if (Math.abs(wx) >= 1.2) winX.push(wx); } }
    switch (style) {
      case 'classic': roofLights(BULBS, 0.14); break;
      case 'warm': roofLights([0xfff1c9, 0xffe2a0], 0.12); for (const wx of winX) this.bulbs(M, wx - 0.75, 2.85, fz + 0.1, wx + 0.75, 2.85, fz + 0.1, 0.12, [0xfff1c9], 0.09); break;
      case 'icicle': icicles([0xffffff, 0xcff3ff, 0x8fd8ff]); this.bulbs(M, -ex, ry, 0, ex, ry, 0, 0.05, [0xffffff, 0xcff3ff], 0.12); break;
      case 'mono': { const C = [[0x4aa8ff, 0xeaf6ff], [0xff3b3b, 0x3bd46a], [0xffc93b], [0xb58cff, 0xffffff]][Math.floor(r() * 4)]; roofLights(C, 0.15); break; }
      case 'candy': roofLights([0xff3b3b, 0xffffff], 0.14, true, false); cane(-1.15, d / 2 + 0.9); cane(1.15, d / 2 + 0.9); break;
      case 'door': { // a garland swag over the door with red bows, a big wreath and lights on the eaves at the front
        const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(-1.2 + 2.4 * t, 2.95 - Math.sin(t * Math.PI) * 0.35, fz + 0.1)); }
        S(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.12, 6), 0x1f5a3a, null);
        for (const bx of [-1.2, 1.2]) { D(sph(0.14, 6, 4), 0xd8202a, T(bx - 0.14, 2.97, fz + 0.2, 0, 0, 0, 1.3, 0.8, 0.6)); D(sph(0.14, 6, 4), 0xd8202a, T(bx + 0.14, 2.97, fz + 0.2, 0, 0, 0, 1.3, 0.8, 0.6)); }
        S(new THREE.TorusGeometry(0.42, 0.14, 6, 14), 0x2f7d4a, T(0, 2.05, fz + 0.12));
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; D(sph(0.06, 5, 4), [0xff3b3b, 0xffc93b][i % 2], T(Math.cos(a) * 0.42, 2.05 + Math.sin(a) * 0.42, fz + 0.24)); }
        this.bulbs(M, -ex, ey, ez, ex, ey, ez, 0.18, [0xfff1c9, 0xff3b3b], 0.12); break; }
      case 'star': { // a big lit star on the front gable and gold lights along the ridge
        for (const sx of [-1, 1]) star(0xffd84a, Math.min(1.1, rh * 0.5), T(sx * (w / 2 + 0.1), h + rh * 0.4, 0, 0, Math.PI / 2, 0)); // on both gable ends this.bulbs(M, -ex, ry, 0, ex, ry, 0, 0.05, [0xffd25a, 0xfff1c9], 0.14);
        for (const sx of [-1, 1]) this.bulbs(M, sx * ex, ey, ez, sx * ex, ry, 0, 0.04, [0xffd25a], 0.12); break; }
      case 'snowflake': for (const sx of [-1, 1]) flake(sx * (w / 2 + 0.1), h + rh * 0.4, 0, Math.min(1.3, rh * 0.6), 0xcff3ff, Math.PI / 2); for (const wx of winX.slice(0, 2)) flake(wx, h - 0.75, fz + 0.04, 0.6, 0xffffff);
        for (const s of [1, -1]) this.bulbs(M, -ex, ey, s * ez, ex, ey, s * ez, 0.18, [0x4aa8ff, 0xcff3ff], 0.13); break;
      case 'yardtree': { // a little lit tree in the front yard beside the door
        const tx = (w / 2 - 0.9) * (r() < 0.5 ? -1 : 1), tz = d / 2 + 1.5;
        this.yardTree = Math.sign(tx);
        S(cyl(0.12, 0.14, 0.5, 6), 0x6b4428, T(tx, 0.45, tz)); S(cone(0.85, 1.6, 9), 0x1f6b3e, T(tx, 1.4, tz)); S(cone(0.6, 1.2, 9), 0x24783f, T(tx, 2.1, tz));
        for (let i = 0; i < 14; i++) { const t = i / 14, a = t * Math.PI * 6, rr = 0.8 - t * 0.6; D(sph(0.06, 5, 4), BULBS[i % BULBS.length], T(tx + Math.cos(a) * rr, 0.8 + t * 1.9, tz + Math.sin(a) * rr)); }
        star(0xffd84a, 0.3, T(tx, 2.95, tz)); this.bulbs(M, -ex, ey, ez, ex, ey, ez, 0.18, [0x3bd46a, 0xffffff], 0.12); break; }
      case 'stars': { // gold stars hanging from the front eave under warm lights
        this.bulbs(M, -ex, ey, ez, ex, ey, ez, 0.18, [0xfff1c9], 0.1); const n = Math.max(3, Math.round(w / 1.4));
        for (let i = 0; i < n; i++) { const sx = -ex + 0.5 + (2 * ex - 1) * i / (n - 1), drop = 0.35 + (i % 2) * 0.35; S(cyl(0.012, 0.012, drop, 3), 0xd8c08a, T(sx, ey - 0.1 - drop / 2, ez)); star(0xffd84a, 0.32, T(sx, ey - 0.1 - drop - 0.22, ez)); } break; }
      case 'pastel': roofLights([0xff9ec7, 0x9fe2ff, 0xc9a6ff, 0xfff1a6], 0.13); break;
      case 'candles': { // a lit candle in every front window and red ribbons round the eaves
        for (const wx of winX) { S(cyl(0.07, 0.07, 0.4, 6), 0xf4efe6, T(wx, 1.4 + 0.4 - 0.45, fz + 0.12)); D(sph(0.07, 6, 4), 0xffd06a, T(wx, 1.4 + 0.4 - 0.2, fz + 0.12, 0, 0, 0, 0.8, 1.5, 0.8)); }
        for (const s of [1, -1]) S(box(2 * ex, 0.12, 0.06), 0xc8202a, T(0, ey - 0.08, s * (ez + 0.02)));
        icicles([0xffffff, 0xe8f6ff]); break; }
    }
  }

  house(x, y, z, w, d, h, rot, wallC, roofC, cabin = false) {
    const P = this.P, M = T(x, y, z, 0, rot, 0), r = this.rand;
    const add = (arr, g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); arr.push(p); };
    add(P.solid, box(w, h, d), wallC, T(0, h / 2, 0));
    add(P.solid, box(w + 0.2, 1.4, d + 0.2), cabin ? 0x7d7a76 : 0x8d8a86, T(0, -0.3, 0));
    if (cabin) {
      // stacked logs with round posts at the corners
      for (let ly = 0.45; ly < h; ly += 0.45) {
        add(P.solid, box(w + 0.14, 0.18, 0.1), 0x7a5232, T(0, ly, d / 2 + 0.03));
        add(P.solid, box(w + 0.14, 0.18, 0.1), 0x7a5232, T(0, ly, -d / 2 - 0.03));
        add(P.solid, box(0.1, 0.18, d + 0.14), 0x7a5232, T(w / 2 + 0.03, ly, 0));
        add(P.solid, box(0.1, 0.18, d + 0.14), 0x7a5232, T(-w / 2 - 0.03, ly, 0));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(P.solid, cyl(0.2, 0.2, h + 0.3, 7), 0x8a5f3c, T(sx * (w / 2 + 0.05), h / 2, sz * (d / 2 + 0.05)));
    }
    const rh = d * (cabin ? 0.45 : 0.36), a = Math.atan2(rh, d / 2), sl = Math.hypot(d / 2, rh) + 0.5;
    const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rh); tri.closePath();
    const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false }); gable.rotateY(Math.PI / 2); gable.translate(-w / 2, h, 0);
    add(P.solid, gable, cabin ? 0x8a5f3c : wallC);
    for (const s of [1, -1]) {
      const nzv = Math.sin(a) * s, nyv = Math.cos(a);
      add(P.solid, box(w + 0.8, 0.22, sl), roofC, T(0, h + rh / 2 + 0.05, s * d / 4, s * a, 0, 0));
      add(P.solid, box(w + 0.5, 0.2, sl - 0.25), 0xf7f9fc, T(0, h + rh / 2 + 0.05 + nyv * 0.2, s * d / 4 + nzv * 0.2 - s * 0.05, s * a, 0, 0));
    }
    // chimney (stone on cabins, brick on cottages) — it smokes
    const chx = w * 0.27, chz = -d * 0.2, chTop = h + rh * 0.62 + 1.25;
    add(P.solid, box(0.85, chTop - h + 0.4, 0.85), cabin ? 0x7a7068 : 0x9a5a48, T(chx, (h - 0.4 + chTop) / 2, chz));
    add(P.solid, box(1.05, 0.22, 1.05), cabin ? 0x5f5850 : 0x7a4436, T(chx, chTop, chz));
    add(P.solid, box(0.9, 0.18, 0.9), 0xf7f9fc, T(chx, chTop + 0.17, chz));
    this.chimneys.push(new THREE.Vector3(chx, chTop + 0.3, chz).applyMatrix4(M));
    // door
    add(P.solid, box(1.25, 2.1, 0.14), cabin ? 0x5a3a24 : 0x6b3b2a, T(0, 1.05 + 0.4, d / 2 + 0.07));
    add(P.solid, box(1.9, 0.18, 0.9), 0xf2f5f9, T(0, 2.75, d / 2 + 0.4));
    add(P.solid, sph(0.08, 6, 4), 0xf2c14e, T(0.4, 1.4, d / 2 + 0.16));
    add(P.solid, new THREE.TorusGeometry(0.3, 0.1, 6, 12), 0x2f7d4a, T(0, 2.1, d / 2 + 0.16));
    add(P.solid, box(1.6, 0.3, 0.9), 0x8d8a86, T(0, 0.3, d / 2 + 0.5));
    // windows
    const floors = Math.max(1, Math.floor((h - 0.6) / 2.6));
    for (let f = 0; f < floors; f++) {
      const wy = 1.6 + f * 2.6 + 0.4;
      const cols = cabin ? 2 : Math.max(2, Math.floor(w / 2.6));
      for (let c = 0; c < cols; c++) {
        const wx = -w / 2 + (c + 0.5) * (w / cols);
        for (const s of [1, -1]) {
          if (f === 0 && s === 1 && Math.abs(wx) < 1.2) continue;
          add(P.solid, box(1.35, 1.55, 0.08), cabin ? 0x6b4428 : 0xffffff, T(wx, wy, s * (d / 2 + 0.06)));
          add(r() < 0.65 ? P.lit : P.dark, box(1.05, 1.25, 0.1), 0x2b3b52, T(wx, wy, s * (d / 2 + 0.09)));
          add(P.solid, box(1.5, 0.12, 0.3), 0xf7f9fc, T(wx, wy - 0.75, s * (d / 2 + 0.16)));
        }
      }
      for (const s of [1, -1]) {
        add(P.solid, box(0.08, 1.55, 1.35), cabin ? 0x6b4428 : 0xffffff, T(s * (w / 2 + 0.06), wy, 0));
        add(r() < 0.6 ? P.lit : P.dark, box(0.1, 1.25, 1.05), 0x2b3b52, T(s * (w / 2 + 0.09), wy, 0));
      }
    }
    this.houseDeco(M, w, d, h, rh, cabin);
    this.addOBox(x, z, rot, w / 2 + 0.3, d / 2 + 0.3);
    this.buildings.push({ x, y, z, rot, hw: w / 2, hd: d / 2, c: cabin ? '#9a6a45' : '#' + roofC.toString(16).padStart(6, '0') });
    const fx = Math.sin(rot), fz = Math.cos(rot);
    this.doors.push({ x: x + fx * (d / 2 + 0.9), z: z + fz * (d / 2 + 0.9), fx, fz, rot, w });
  }

  apartment(x, y, z, rot, wallC) {
    const P = this.P, r = this.rand, w = 20, d = 14, h = 9 + Math.floor(r() * 2) * 3, M = T(x, y, z, 0, rot, 0);
    const add = (arr, g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); arr.push(p); };
    add(P.solid, box(w + 0.3, 1.6, d + 0.3), 0x8b8f96, T(0, -0.4, 0));
    add(P.solid, box(w, h, d), wallC, T(0, h / 2, 0));
    add(P.solid, box(w + 0.6, 0.5, d + 0.6), 0x8b8f96, T(0, h + 0.25, 0));
    add(P.solid, box(w + 0.2, 0.35, d + 0.2), 0xf7f9fc, T(0, h + 0.65, 0));
    add(P.solid, box(1.1, 2.6, 1.1), 0x9a5a48, T(5, h + 1.3, -3)); add(P.solid, box(1.3, 0.25, 1.3), 0xf7f9fc, T(5, h + 2.7, -3));
    this.chimneys.push(new THREE.Vector3(5, h + 2.9, -3).applyMatrix4(M));
    const floors = Math.floor(h / 3);
    for (let f = 0; f < floors; f++) {
      const wy = 1.7 + f * 3;
      for (let c = 0; c < 6; c++) {
        const wx = -w / 2 + (c + 0.5) * (w / 6);
        for (const s of [1, -1]) {
          if (f === 0 && s === 1 && (c === 2 || c === 3)) { if (c === 2) add(P.solid, box(2.4, 2.6, 0.15), 0x6b3b2a, T(0, 1.3, d / 2 + 0.07)); continue; }
          add(P.solid, box(1.8, 1.7, 0.08), 0xffffff, T(wx, wy, s * (d / 2 + 0.04)));
          add(r() < 0.6 ? P.lit : P.dark, box(1.5, 1.4, 0.1), 0x2b3b52, T(wx, wy, s * (d / 2 + 0.07)));
          add(P.solid, box(2.0, 0.12, 0.35), 0xf7f9fc, T(wx, wy - 0.85, s * (d / 2 + 0.17)));
        }
      }
      for (let c = 0; c < 4; c++) {
        const wz = -d / 2 + (c + 0.5) * (d / 4);
        for (const s of [1, -1]) {
          add(P.solid, box(0.08, 1.7, 1.8), 0xffffff, T(s * (w / 2 + 0.04), wy, wz));
          add(r() < 0.6 ? P.lit : P.dark, box(0.1, 1.4, 1.5), 0x2b3b52, T(s * (w / 2 + 0.07), wy, wz));
        }
      }
    }
    add(P.solid, box(4, 0.15, 1.6), 0xf7f9fc, T(0, 3.0, d / 2 + 0.8));
    r(); this.aptDeco(M, w, d, h, floors); // (one draw from the village's dice as before, so everything keeps its place)
    this.addOBox(x, z, rot, w / 2 + 0.3, d / 2 + 0.3);
    this.buildings.push({ x, y, z, rot, hw: w / 2, hd: d / 2, c: '#8b8f96' });
  }

  // each apartment block dressed its own way, dealt from a shuffled deck like the houses
  aptDeco(M, w, d, h, floors) {
    const r = this.decoRand || (this.decoRand = mulberry32(4242)), P = this.P;
    const STYLES = ['roofline', 'rooftree']; // only up on the roof: nothing on or round the windows
    if (!this.aptDeck || !this.aptDeck.length) { this.aptDeck = STYLES.slice(); for (let i = this.aptDeck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [this.aptDeck[i], this.aptDeck[j]] = [this.aptDeck[j], this.aptDeck[i]]; } }
    const style = this.aptDeck.pop();
    const D = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.deco.push(p); };
    const S = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.solid.push(p); };
    const ty = h + 0.95, ax = w / 2 + 0.15, az = d / 2 + 0.15;
    const top = (C, size = 0.14) => { this.bulbs(M, -ax, ty, az, ax, ty, az, 0.2, C, size); this.bulbs(M, -ax, ty, -az, ax, ty, -az, 0.2, C, size); this.bulbs(M, ax, ty, -az, ax, ty, az, 0.2, C, size); this.bulbs(M, -ax, ty, -az, -ax, ty, az, 0.2, C, size); };
    switch (style) {
      case 'roofline': top(BULBS); break;
      case 'rooftree': { // a lit tree up on the roof with a star, and gold lights round the top
        const tx = -4, tz = 1; S(cyl(0.25, 0.3, 0.8, 6), 0x6b4428, T(tx, h + 0.9, tz));
        for (const [tr, th, tyy] of [[2.2, 2.4, 2.2], [1.7, 2.1, 3.5], [1.1, 1.8, 4.7]]) S(cone(tr, th, 10), 0x1f6b3e, T(tx, h + tyy, tz));
        for (let i = 0; i < 40; i++) { const t = i / 40, a = t * Math.PI * 8, rr = 2.0 - t * 1.7; D(sph(0.09, 5, 4), BULBS[i % BULBS.length], T(tx + Math.cos(a) * rr, h + 1.3 + t * 4.2, tz + Math.sin(a) * rr)); }
        const st = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 0.25 : 0.6; i ? st.lineTo(Math.cos(a) * q, Math.sin(a) * q) : st.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
        const sg = new THREE.ExtrudeGeometry(st, { depth: 0.12, bevelEnabled: false }); sg.translate(0, 0, -0.06);
        for (const ry of [0, Math.PI / 2]) D(sg, 0xffd84a, T(tx, h + 6.1, tz, 0, ry, 0));
        top([0xffd25a, 0xfff1c9]); break; }
    }
  }

  // A merry-go-round: a striped tent roof on a turning platform, eight prancing horses on gold poles
  // going up and down, and a ring of little bulbs that glow at night. Its horses can be ridden.
  buildCarousel(x, y, z) {
    const mat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }));
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffc870, emissiveIntensity: 0.3, roughness: 0.4 });
    // under the roof it is shaded all day: the turning parts carry a soft glow of their own colours,
    // stronger at night, so the horses and the platform read bright and cheerful
    const inMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.35 });
    inMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
    inMat.customProgramCacheKey = () => 'carousel-in';
    const mesh = (parts, m = mat) => { const o = new THREE.Mesh(merge(parts), m); o.castShadow = true; o.receiveShadow = true; return o; };
    const g = new THREE.Group(); g.position.set(x, y, z); this.scene.add(g);
    const R = 4.6, gold = 0xf2c14e, ROOF_Y = 4.0;
    // a paved round yard swept clear of snow, edged with a low kerb, so the ride stands apart from the snow
    { const pv = [part(cyl(7.7, 7.7, 0.12, 48), 0xb8a898, T(0, -0.03, 0))];
      for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + (i % 3) * 0.05; pv.push(part(box(0.9, 0.02, 0.5), i % 2 ? 0xa89585 : 0xc4b4a4, T(Math.sin(a) * 6.3, 0.035, Math.cos(a) * 6.3, 0, a, 0))); }
      pv.push(part(new THREE.TorusGeometry(7.7, 0.16, 5, 56), 0x7d7268, T(0, 0.04, 0, Math.PI / 2)));
      const pm = new THREE.Mesh(merge(pv), mat); pm.receiveShadow = true; g.add(pm); }
    // the round step it stands on (does not turn)
    g.add(mesh([part(cyl(R + 0.35, R + 0.45, 0.36, 40), 0xe9dfcf, T(0, 0.18, 0)), part(new THREE.TorusGeometry(R + 0.36, 0.05, 5, 48), gold, T(0, 0.36, 0, Math.PI / 2))]));
    const rot = new THREE.Group(); g.add(rot);
    const P = [
      part(cyl(R, R, 0.2, 40), 0xb8344a, T(0, 0.46, 0)), part(new THREE.TorusGeometry(R, 0.06, 5, 48), gold, T(0, 0.56, 0, Math.PI / 2)),
      part(cyl(0.6, 0.6, ROOF_Y - 0.5, 12), 0x7fb3d5, T(0, 0.55 + (ROOF_Y - 0.5) / 2, 0)), // the mirrored centre column
      ...[1.0, 2.0, 3.0].map(h => part(cyl(0.64, 0.64, 0.1, 12), gold, T(0, h, 0))),
      part(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 0.5, 40, 1, true), gold, T(0, ROOF_Y, 0)), part(cyl(R + 0.38, R + 0.38, 0.06, 40), 0xf7f1e6, T(0, ROOF_Y - 0.22, 0)), // roof rim and ceiling
      part(sph(0.28, 10, 8), gold, T(0, ROOF_Y + 2.1, 0)), part(cone(0.06, 0.5, 6), gold, T(0, ROOF_Y + 2.5, 0)), part(box(0.4, 0.25, 0.02), 0xc62f2f, T(0.2, ROOF_Y + 2.6, 0)),
    ];
    // the striped tent roof: twelve wedges, red and white turn about
    for (let i = 0; i < 12; i++) P.push(part(new THREE.ConeGeometry(R + 0.55, 1.9, 2, 1, false, i / 12 * Math.PI * 2, Math.PI * 2 / 12), i % 2 ? 0xf7f1e6 : 0xc62f2f, T(0, ROOF_Y + 1.2, 0)));
    // scalloped valance under the rim
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; P.push(part(new THREE.SphereGeometry(0.32, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), i % 2 ? 0xc62f2f : 0xf7f1e6, T(Math.sin(a) * (R + 0.42), ROOF_Y - 0.25, Math.cos(a) * (R + 0.42), Math.PI, 0, 0, 1, 1, 0.35))); }
    // gold poles, one per horse
    const N = 8, HR = 3.25, horses = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; P.push(part(cyl(0.05, 0.05, ROOF_Y - 0.55, 6), gold, T(Math.sin(a) * HR, 0.55 + (ROOF_Y - 0.55) / 2, Math.cos(a) * HR))); }
    // the turning floor on its own, in a material the see-through never touches (it only ever lies
    // underfoot, so fading it just left a ghostly patch round the rider)
    const floorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.35 });
    floorMat.onBeforeCompile = inMat.onBeforeCompile; floorMat.customProgramCacheKey = () => 'carousel-floor';
    { const fl = mesh([P[0], P[1]], floorMat); fl.userData.ground = true; rot.add(fl); }
    rot.add(mesh([...P.slice(2, 6), P[7], ...P.slice(P.length - N)], inMat)); // column, ceiling, poles
    rot.add(mesh([P[6], ...P.slice(8, P.length - N)])); // roof, outside
    const bulbs = [];
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; bulbs.push(part(sph(0.08, 6, 4), 0xffffff, T(Math.sin(a) * (R + 0.45), ROOF_Y + 0.02, Math.cos(a) * (R + 0.45)))); }
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * Math.PI * 2; for (const k of [0.3, 0.6]) bulbs.push(part(sph(0.07, 6, 4), 0xffffff, T(Math.sin(a) * (R + 0.5) * (1 - k), ROOF_Y + 0.3 + k * 1.9 * 0.95, Math.cos(a) * (R + 0.5) * (1 - k)))); }
    const bm = new THREE.Mesh(merge(bulbs), bulbMat); rot.add(bm);
    // the horses, each facing the way it travels
    const COATS = [[0xf7f3ea, 0xd9b45a], [0x8a5a3a, 0x3a2418], [0xe8d2b0, 0xf7f3ea], [0x9aa0a8, 0x2e3238]];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, [coat, mane] = COATS[i % 4], saddle = [0xc62f2f, 0x2f7d4a, 0x2f5fa8, 0x7a2a5a][i % 4];
      const h = mesh([
        part(box(0.42, 0.44, 1.0), coat, T(0, 0, 0)), part(box(0.3, 0.6, 0.32), coat, T(0, 0.35, 0.42, -0.5, 0, 0)),
        part(box(0.26, 0.28, 0.52), coat, T(0, 0.66, 0.62, 0.25, 0, 0)), part(box(0.27, 0.12, 0.2), 0x4a3a32, T(0, 0.6, 0.86, 0.25, 0, 0)),
        part(cone(0.05, 0.14, 4), coat, T(0.08, 0.86, 0.52)), part(cone(0.05, 0.14, 4), coat, T(-0.08, 0.86, 0.52)),
        part(box(0.08, 0.62, 0.2), mane, T(0, 0.48, 0.32, -0.5, 0, 0)), part(box(0.1, 0.42, 0.12), mane, T(0, -0.05, -0.56, 0.5, 0, 0)),
        // front legs tucked up mid-prance, back legs down
        part(box(0.1, 0.5, 0.12), coat, T(0.13, -0.3, 0.42, -0.9, 0, 0)), part(box(0.1, 0.5, 0.12), coat, T(-0.13, -0.3, 0.42, -0.9, 0, 0)),
        part(box(0.1, 0.55, 0.12), coat, T(0.13, -0.42, -0.36, 0.25, 0, 0)), part(box(0.1, 0.55, 0.12), coat, T(-0.13, -0.42, -0.36, 0.25, 0, 0)),
        part(box(0.46, 0.08, 0.42), saddle, T(0, 0.25, -0.02)), part(box(0.48, 0.03, 0.44), gold, T(0, 0.21, -0.02)),
      ], inMat);
      h.geometry.translate(0, 0, -0.32); // the pole goes through the withers, in front of the saddle
      h.position.set(Math.sin(a) * HR, 1.4, Math.cos(a) * HR); h.rotation.y = a + Math.PI / 2; rot.add(h);
      horses.push({ mesh: h, a, i });
    }
    this.addCircle(x, z, R + 0.45);
    this.carousel = { x, y, z, g, rot, horses, bulbMat, inMat, floorMat, R, HR, spin: 0 };
  }
  // the horse's saddle in the world, and the way it is facing
  carouselSeat(h) {
    const c = this.carousel, a = h.a + c.spin;
    const r = a + Math.PI / 2, x = c.x + Math.sin(a) * c.HR - Math.sin(r) * 0.36, z = c.z + Math.cos(a) * c.HR - Math.cos(r) * 0.36;
    return { x, z, y: c.y + h.mesh.position.y + 0.29, rot: r };
  }
  updateCarousel(dt, t, night) {
    const c = this.carousel; if (!c) return;
    c.spin += dt * 0.45; c.rot.rotation.y = c.spin;
    for (const h of c.horses) h.mesh.position.y = 1.4 + Math.sin(t * 2.2 + h.i * Math.PI / 2) * 0.22;
    c.bulbMat.emissiveIntensity = 0.3 + night * (2.6 + Math.sin(t * 3) * 0.4);
    c.inMat.emissiveIntensity = c.floorMat.emissiveIntensity = 0.32 + night * 0.45;
  }

  bench(x, z, rot) {
    const P = this.P, y = this.groundAt(x, z), M = T(x, y, z, 0, rot, 0);
    const add = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.solid.push(p); };
    add(box(2.2, 0.12, 0.6), 0x9a6a45, T(0, 0.5, 0));
    add(box(2.2, 0.5, 0.1), 0x9a6a45, T(0, 0.85, -0.28));
    add(box(2.1, 0.06, 0.5), 0xf7f9fc, T(0, 0.59, 0));
    for (const s of [-0.9, 0.9]) add(box(0.1, 0.9, 0.55), 0x333a40, T(s, 0.05, 0));
    this.addOBox(x, z, rot, 1.15, 0.36).top = y + 1.12; // (the back rest's top: lower than a jump)
    this.benches.push({ x, z, rot, y });
  }

  // Six snowman designs. The right stick-arm is a separate mesh so it can wave back.
  snowman(x, z, rot, design = 0) {
    const P = this.P, y = this.groundAt(x, z);
    design = ((design % 6) + 6) % 6;
    const S = [1, 1, 1.05, 1, 1.2, 0.72][design];
    // its own mesh so it can turn to face whoever waves at it
    const M = T(0, 0, 0, 0, 0, 0, S, S, S), own = [];
    const add = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); own.push(p); };
    const white = 0xfafcff, coal = 0x222222;
    const two = design === 2;
    const balls = two ? [[0.82, 0.72], [0.56, 1.9]] : [[0.75, 0.65], [0.55, 1.65], [0.4, 2.4]];
    for (const [r, by] of balls) add(sph(r, 11, 8), white, T(0, by, 0));
    const [hr, hy] = balls[balls.length - 1];
    const neckY = two ? 1.42 : 2.02, armY = two ? 1.25 : 1.8, armX = two ? 0.72 : 0.5;
    // face
    add(cone(0.07, 0.42, 8), 0xff8a2a, T(0, hy, hr + 0.08, Math.PI / 2, 0, 0));
    add(sph(0.05, 6, 4), coal, T(-0.14, hy + 0.12, hr - 0.07)); add(sph(0.05, 6, 4), coal, T(0.14, hy + 0.12, hr - 0.07));
    if (design === 2 || design === 3) for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; add(sph(0.035, 5, 4), coal, T(Math.sin(a) * 0.2, hy - 0.12 - Math.cos(a) * 0.04, hr - 0.05)); }
    // buttons
    const btn = design === 1 ? 0xd8322f : design === 4 ? 0xf2c14e : coal;
    if (!two) for (let i = 0; i < 3; i++) add(sph(0.055, 6, 4), btn, T(0, 1.45 + i * 0.2, 0.53));
    else for (let i = 0; i < 3; i++) add(sph(0.06, 6, 4), coal, T(0, 0.9 + i * 0.25, 0.8 - i * 0.05));
    // scarf
    const scarf = [0xd8322f, 0x2f8f5a, 0x3f7fb0, 0xf28a2a, 0x7a4fb0, 0xf27aa8][design];
    add(cyl(hr + 0.03, hr + 0.03, 0.15, 14), scarf, T(0, neckY, 0));
    add(box(0.18, 0.6, 0.06), scarf, T(0.25, neckY - 0.28, hr * 0.9 + 0.12, 0.2, 0, 0.1));
    if (design === 2) for (let i = 0; i < 2; i++) add(cyl(hr + 0.05, hr + 0.05, 0.035, 14), 0xffffff, T(0, neckY - 0.03 + i * 0.06, 0));
    // hats
    if (design === 0) { add(cyl(0.32, 0.32, 0.05, 14), 0x222a33, T(0, hy + 0.32, 0)); add(cyl(0.21, 0.23, 0.45, 14), 0x222a33, T(0, hy + 0.56, 0)); add(cyl(0.235, 0.235, 0.08, 14), 0xd8322f, T(0, hy + 0.4, 0)); }
    if (design === 1) { add(cone(0.36, 0.7, 14), 0xd8322f, T(0.05, hy + 0.6, -0.05, -0.25, 0, 0.15)); add(cyl(0.38, 0.38, 0.12, 14), 0xffffff, T(0, hy + 0.3, 0)); add(sph(0.09, 8, 6), 0xffffff, T(0.15, hy + 0.92, -0.2)); }
    if (design === 2) { add(new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x3f7fb0, T(0, hy + 0.12, 0)); add(cyl(0.57, 0.57, 0.12, 14), 0xffffff, T(0, hy + 0.14, 0)); add(sph(0.13, 8, 6), 0xffffff, T(0, hy + 0.66, 0)); }
    if (design === 3) { add(cyl(0.24, 0.32, 0.4, 12), 0x2f8f5a, T(0, hy + 0.48, 0)); add(new THREE.TorusGeometry(0.28, 0.025, 4, 12), 0x9aa0a8, T(0, hy + 0.5, 0, Math.PI / 2)); }
    if (design === 4) { add(cyl(0.3, 0.3, 0.2, 10), 0xf2c14e, T(0, hy + 0.38, 0)); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; add(cone(0.07, 0.2, 5), 0xf2c14e, T(Math.cos(a) * 0.26, hy + 0.56, Math.sin(a) * 0.26)); add(sph(0.04, 5, 4), [0xd8322f, 0x3f7fb0, 0x2f8f5a][i % 3], T(Math.cos(a) * 0.3, hy + 0.4, Math.sin(a) * 0.3)); } }
    if (design === 5) { add(new THREE.TorusGeometry(0.38, 0.04, 4, 14, Math.PI), 0xf27aa8, T(0, hy + 0.05, 0)); add(sph(0.12, 8, 6), 0xf27aa8, T(0.4, hy, 0)); add(sph(0.12, 8, 6), 0xf27aa8, T(-0.4, hy, 0)); }
    // broom (design 3) + the static left arm
    if (design === 3) { add(cyl(0.035, 0.035, 2.2, 5), 0x8a5f3c, T(-0.95, 1.2, 0.2, 0, 0, 0.12)); add(cone(0.22, 0.5, 8), 0xd9b07a, T(-0.82, 0.15, 0.2, Math.PI, 0, 0.12)); }
    add(cyl(0.025, 0.03, 1.0, 5), 0x6e4a2a, T(-armX - 0.42, armY, 0, 0, 0, 1.0));
    const mit = design === 4 ? 0xd8322f : design === 5 ? 0xf27aa8 : null;
    if (mit) add(sph(0.09, 6, 4), mit, T(-armX - 0.85, armY - 0.3, 0));
    // waving right arm
    if (!this.armMat) this.armMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    const ap = [part(cyl(0.025, 0.03, 1.0, 5), 0x6e4a2a, T(0.5, 0, 0, 0, 0, -Math.PI / 2)), part(cyl(0.015, 0.02, 0.25, 4), 0x6e4a2a, T(0.95, 0.08, 0, 0, 0, -0.6)), part(cyl(0.015, 0.02, 0.22, 4), 0x6e4a2a, T(0.95, -0.07, 0, 0, 0, -2.4))];
    if (mit) ap.push(part(sph(0.09, 6, 4), mit, T(1.0, 0, 0)));
    const arm = new THREE.Mesh(merge(ap), this.armMat); arm.castShadow = true;
    const pivot = new THREE.Group(); pivot.position.set(armX * S, armY * S, 0); pivot.scale.setScalar(S); pivot.add(arm);
    const body = new THREE.Mesh(merge(own), this.armMat); body.castShadow = true; body.receiveShadow = true;
    const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = rot; holder.add(body, pivot); this.scene.add(holder);
    pivot.rotation.z = -0.5;
    const col = this.addCircle(x, z, 0.85 * S + (two ? 0.1 : 0));
    this.snowmen.push({ x, z, y, rot, face: rot, holder, pivot, wave: 0, design, h: 2.6 * S, col });
  }

  plaza() {
    const P = this.P, bx = 0, bz = 0;
    P.solid.push(part(cyl(PLAZA_R, PLAZA_R + 0.3, 0.6, 56), 0xb9b0a3, T(bx, WALK_Y - 0.3, bz)));
    P.solid.push(part(cyl(PLAZA_R - 0.4, PLAZA_R - 0.4, 0.06, 56), 0xd6cfc4, T(bx, WALK_Y + 0.01, bz)));
    for (let i = 1; i <= 3; i++) P.solid.push(part(new THREE.TorusGeometry(i * 3.8, 0.12, 4, 48), 0xb9b0a3, T(bx, WALK_Y + 0.05, bz, Math.PI / 2)));
    P.solid.push(part(cyl(3.2, 3.4, 0.5, 32), 0x9c948a, T(bx, WALK_Y + 0.25, bz)));
    P.solid.push(part(cyl(3.0, 3.0, 0.05, 32), 0xf7f9fc, T(bx, WALK_Y + 0.52, bz)));
    this.plazaTree = new THREE.Vector3(bx, WALK_Y + 0.52, bz);
    this.plazaCollider = this.addCircle(bx, bz, 3.3);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; this.bench(bx + Math.cos(a) * 9, bz + Math.sin(a) * 9, Math.atan2(-Math.cos(a), -Math.sin(a))); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; this.lamps.push({ x: bx + Math.cos(a) * 12.5, z: bz + Math.sin(a) * 12.5, y: WALK_Y }); }
    // the rings set in the paving glow gold at night
    // the plaza's own look, unlike the houses' coloured bulbs: swags of pine garland from lamp to lamp,
    // wound with warm gold fairy lights, gold stars hanging from each swag, and a pine collar with gold bells on every lamp
    { const G = [], gold = [0xffd25a, 0xfff1c2], star = new THREE.Shape();
      for (let q = 0; q <= 10; q++) { const aa = q / 10 * Math.PI * 2 + Math.PI / 2, r0 = q % 2 ? 0.17 : 0.42; q ? star.lineTo(Math.cos(aa) * r0, Math.sin(aa) * r0) : star.moveTo(Math.cos(aa) * r0, Math.sin(aa) * r0); }
      const starG = new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: false }); starG.translate(0, 0, -0.04);
      const R = 12.5, swag = (a, b, y, sag, out) => {
        const ax = bx + Math.cos(a) * R, az = bz + Math.sin(a) * R, cx2 = bx + Math.cos(b) * R, cz2 = bz + Math.sin(b) * R, pts = [];
        for (let q = 0; q <= 24; q++) { const t = q / 24; pts.push(new THREE.Vector3(ax + (cx2 - ax) * t, y - Math.sin(t * Math.PI) * sag, az + (cz2 - az) * t)); }
        const curve = new THREE.CatmullRomCurve3(pts);
        P.solid.push(part(new THREE.TubeGeometry(curve, 48, 0.1, 6), 0x1f5a3a, null));
        for (let q = 0; q < 60; q++) { const t = (q + 0.5) / 60, p = curve.getPoint(t), w = q * 1.9; // lights spiralling round the garland
          G.push(part(sph(0.075, 6, 4), gold[q % 2], T(p.x + Math.cos(w) * 0.11, p.y + Math.sin(w) * 0.11, p.z))); }
        if (out) for (const t of [0.3, 0.5, 0.7]) { // short-hung stars, just outside the lower swag so they don't overlap it
          const q = curve.getPoint(t), m = (a + b) / 2, p = new THREE.Vector3(q.x + Math.cos(m) * 0.35, q.y, q.z + Math.sin(m) * 0.35), drop = 0.08, sc = t === 0.5 ? 0.85 : 0.7, ry = Math.PI / 2 - m;
          P.solid.push(part(cyl(0.015, 0.015, drop + 0.1, 3), 0xd8c08a, T(p.x, p.y - drop / 2, p.z)));
          G.push(part(starG, 0xffd84a, T(p.x, p.y - drop - 0.38 * sc, p.z, 0, ry, 0, sc))); }
      };
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = (i + 1) / 6 * Math.PI * 2;
        // both swags kept well above head height, even mid-jump (a character stands about 2.1 m and jumps 1.5 m)
        swag(a, b, WALK_Y + 5.0, 0.5, true); swag(a, b, WALK_Y + 4.4, 0.35, false);
        // on each lamp post a collar of pine with gold fairy lights, and hung on the plaza side
        // something different on every lamp: jingle bells, baubles, candy canes, a star, pine cones, a little wreath
        const lx = bx + Math.cos(a) * R, lz = bz + Math.sin(a) * R, ry = Math.PI / 2 - a + Math.PI, by = WALK_Y + 2.6, B = (m) => new THREE.Matrix4().multiplyMatrices(T(lx, by, lz, 0, ry, 0, 1.3), m);
        const S = (g, c, m) => P.solid.push(part(g, c, B(m))), L = (g, c, m) => G.push(part(g, c, B(m)));
        const holly = (y, z) => { for (const sd of [-1, 1]) S(sph(0.1, 6, 4), 0x1f6b3e, T(sd * 0.11, y, z, 0, 0, sd * 0.5, 1.5, 0.55, 0.35));
          for (let q = 0; q < 3; q++) L(sph(0.045, 6, 4), 0xd8202a, T(-0.045 + q * 0.045, y + 0.02 + (q % 2) * 0.04, z + 0.04)); };
        const string = (x, y0, y1, z) => S(cyl(0.008, 0.008, y0 - y1, 3), 0xd8c08a, T(x, (y0 + y1) / 2, z));
        S(new THREE.TorusGeometry(0.2, 0.11, 6, 12), 0x1f5a3a, T(0, 0.2, 0, Math.PI / 2));
        for (let q = 0; q < 6; q++) { const t = q / 6 * Math.PI * 2; S(sph(0.09, 5, 4), 0x2a6b45, T(Math.cos(t) * 0.24, 0.2 + (q % 2) * 0.05, Math.sin(t) * 0.24, 0, -t, 0, 1.6, 0.5, 0.7)); }
        for (let q = 0; q < 10; q++) { const t = (q + 0.5) / 10 * Math.PI * 2; L(sph(0.045, 5, 4), gold[q % 2], T(Math.cos(t) * 0.31, 0.24, Math.sin(t) * 0.31)); }
        switch (i) {
          case 0: // a pair of gold jingle bells, tipped apart a little, each with its clapper
            for (const sd of [-1, 1]) { string(sd * 0.09, 0.14, -0.08, 0.3);
              L(cone(0.16, 0.26, 10), 0xe8b030, T(sd * 0.11, -0.17, 0.3, 0, 0, -sd * 0.22)); L(sph(0.08, 8, 6), 0xe8b030, T(sd * 0.085, -0.05, 0.3));
              L(cyl(0.165, 0.165, 0.03, 10), 0xffd25a, T(sd * 0.13, -0.29, 0.3, 0, 0, -sd * 0.22)); S(sph(0.04, 5, 4), 0x6a4a18, T(sd * 0.14, -0.33, 0.3)); }
            holly(0.1, 0.36); break;
          case 1: // three glass baubles on strings of different lengths
            [[-0.14, -0.2, 0xd8202a], [0.02, -0.42, 0xffc93b], [0.16, -0.26, 0x2f9a5a]].forEach(([x, y, c]) => { string(x, 0.14, y + 0.12, 0.3);
              L(sph(0.11, 10, 8), c, T(x, y, 0.3)); L(cyl(0.035, 0.035, 0.05, 6), 0xffd25a, T(x, y + 0.12, 0.3)); });
            holly(0.12, 0.36); break;
          case 2: // two candy canes hanging side by side, hooks turned outward, red with white stripes
            for (const sd of [-1, 1]) { const x = sd * 0.1, yt = -0.04;
              S(cyl(0.045, 0.045, 0.5, 6), 0xd8202a, T(x, yt - 0.25, 0.3)); S(new THREE.TorusGeometry(0.09, 0.045, 5, 8, Math.PI), 0xd8202a, T(x + sd * 0.09, yt, 0.3, 0, sd > 0 ? Math.PI : 0, 0));
              for (let q = 0; q < 4; q++) S(cyl(0.05, 0.05, 0.035, 6), 0xffffff, T(x, yt - 0.42 + q * 0.12, 0.3, 0, 0, 0.3));
              string(x + sd * 0.18, 0.14, yt, 0.3); }
            holly(0.12, 0.36); break;
          case 3: // a big gold star
            string(0, 0.14, -0.06, 0.3); L(starG, 0xffd84a, T(0, -0.32, 0.3, 0, 0, 0, 0.75)); L(sph(0.05, 6, 4), 0xfff1c2, T(0, -0.32, 0.36));
            holly(0.12, 0.36); break;
          case 4: // three pine cones under the holly
            [[-0.12, -0.18], [0.0, -0.3], [0.12, -0.18]].forEach(([x, y]) => { string(x, 0.12, y + 0.1, 0.3);
              S(cone(0.08, 0.24, 7), 0x7a4a26, T(x, y, 0.3, Math.PI)); for (let q = 0; q < 3; q++) S(cyl(0.085 - q * 0.02, 0.085 - q * 0.02, 0.025, 7), 0x5e3618, T(x, y + 0.06 - q * 0.06, 0.3)); });
            holly(0.12, 0.36); break;
          case 5: // a little wreath of its own, studded with red berries and coloured lights, a gold bell in the middle
            S(new THREE.TorusGeometry(0.22, 0.07, 6, 14), 0x1f6b3e, T(0, -0.2, 0.3));
            for (let q = 0; q < 10; q++) { const t = q / 10 * Math.PI * 2; L(sph(q % 2 ? 0.04 : 0.035, 5, 4), q % 2 ? 0xd8202a : [0xffd25a, 0x4aa8ff, 0xff7aa8][(q / 2) % 3 | 0], T(Math.cos(t) * 0.22, -0.2 + Math.sin(t) * 0.22, 0.37)); }
            string(0, 0.12, 0.02, 0.3); L(cone(0.08, 0.13, 8), 0xe8b030, T(0, -0.22, 0.32)); L(sph(0.045, 6, 4), 0xe8b030, T(0, -0.15, 0.32)); L(cyl(0.085, 0.085, 0.02, 8), 0xffd25a, T(0, -0.285, 0.32)); break;
        }
      }
      this.plazaDecoMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.15 });
      this.plazaDecoMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
      this.plazaDecoMat.customProgramCacheKey = () => 'plaza-deco';
      this.scene.add(new THREE.Mesh(merge(G), this.plazaDecoMat)); }
    { const I = new THREE.Matrix4();
      const rg = []; for (let i = 1; i <= 3; i++) rg.push(new THREE.TorusGeometry(i * 3.8, 0.07, 4, 64).rotateX(Math.PI / 2).translate(bx, WALK_Y + 0.14, bz));
      rg.push(new THREE.TorusGeometry(PLAZA_R - 0.5, 0.08, 4, 96).rotateX(Math.PI / 2).translate(bx, WALK_Y + 0.1, bz));
      this.plazaGlowMat = new THREE.MeshStandardMaterial({ color: 0xd9cfbf, emissive: 0xffc860, emissiveIntensity: 0, roughness: 0.6 });
      this.scene.add(new THREE.Mesh(merge(rg), this.plazaGlowMat)); }
    // a Santa statue near the edge of the plaza, between two lamps, where no road comes in and
    // away from the south side where everyone arrives; he faces outward, away from the plaza
    let best = null, bd = -1;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 4 + i * Math.PI / 3; if (Math.sin(a) > 0.6) continue; // between a bench and a lamp
      const d = this.roadDist(Math.cos(a) * 18, Math.sin(a) * 18); if (d > bd) { bd = d; best = a; }
    }
    const sx = Math.cos(best) * 13.2, sz = Math.sin(best) * 13.2;
    this.santaStatue(sx, WALK_Y, sz, Math.atan2(sx, sz)); // facing out, away from the plaza
  }

  // Santa on a stone plinth, waving, his sack over his shoulder
  // a big campfire on top of the forest hill: a ring of stones, crossed logs, flickering
  // flames with rising embers, a warm light, and log seats round it
  campfire(x, z) {
    const P = this.P, y = this.heightAt(x, z), S = 1.5; // a little bigger than life
    const add = (g, c, m) => P.solid.push(part(g, c, m));
    const r = mulberry32(77);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, s = (0.34 + r() * 0.12) * S;
      add(sph(s, 7, 5), [0x8c929a, 0x9da3ab, 0x7c828a][i % 3], T(x + Math.cos(a) * 1.15 * S, y + s * 0.35, z + Math.sin(a) * 1.15 * S, r(), r() * 3, 0, 1.15, 0.7, 1)); }
    add(cyl(0.95 * S, 0.95 * S, 0.06, 14), 0x2a2420, T(x, y + 0.04, z)); // charred ground
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3;
      add(cyl(0.11 * S, 0.13 * S, 1.5 * S, 7), i % 2 ? 0x6b4428 : 0x5a3820, T(x + Math.cos(a) * 0.35 * S, y + 0.42 * S, z + Math.sin(a) * 0.35 * S, 0, -a, 1.05)); }
    // log seats
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5, sx = x + Math.cos(a) * 4.2, sz = z + Math.sin(a) * 4.2, sy = this.heightAt(sx, sz);
      add(cyl(0.38, 0.38, 2.4, 10), 0x7a5232, T(sx, sy + 0.36, sz, 0, -a + Math.PI / 2, Math.PI / 2));
      add(cyl(0.3, 0.3, 2.42, 10), 0xc9a074, T(sx, sy + 0.36, sz, 0, -a + Math.PI / 2, Math.PI / 2, 1, 1, 1));
      // you can sit on them, facing the fire (seat height matched to the park benches)
      const tx = -Math.sin(a), tz = Math.cos(a); for (const k of [-0.8, 0, 0.8]) this.addCircle(sx + tx * k, sz + tz * k, 0.45).top = sy + 0.76;
      this.benches.push({ x: sx, z: sz, rot: Math.atan2(x - sx, z - sz), y: sy + 0.12, log: true }); }
    // flames: three nested cones that flicker (additive, so they glow day and night)
    const fl = new THREE.Group(); fl.position.set(x, y + 0.35 * S, z); this.scene.add(fl);
    const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const flames = [];
    for (const [rad, h, c, o, k] of [[0.75, 2.2, 0xff5a1a, 0.85, 5], [0.5, 1.7, 0xffa630, 0.9, 4], [0.26, 1.1, 0xfff0b0, 0.95, 3]]) {
      for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2, off = rad * 0.35;
        const m = new THREE.Mesh(new THREE.ConeGeometry(rad * S * 0.55, h * S, 7), fm(c, o)); m.geometry.translate(0, h * S / 2, 0);
        m.position.set(Math.cos(a) * off, 0, Math.sin(a) * off); m.userData = { ph: r() * 6.28, sp: 7 + r() * 5, h }; fl.add(m); flames.push(m); }
    }
    // embers drifting up
    const NE = 24, eg = new THREE.BufferGeometry(), ep = new Float32Array(NE * 3); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffb347, size: 0.16, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    embers.position.copy(fl.position); embers.frustumCulled = false; this.scene.add(embers);
    const eSt = Array.from({ length: NE }, () => ({ t: r() * 2.4, x: 0, z: 0, vx: 0, vz: 0 }));
    // its glow goes through the shared lamp lights (no real PointLight: every material would pay for it)
    const light = { x, y, z, h: 1.8 * S, k: 0 };
    this.fire = { flames, embers, eSt, light, x, z };
    this.campProps(x, z);
    this.addCircle(x, z, 1.6 * S);
    this.reserved.push({ x, z, r: 7 });
  }
  // the open snow just south of the campfire: a woodpile, a sled left leaning on it, a stump with an
  // axe in it and a kettle on a few stones (each a different way round, nothing lined up)
  campProps(fx, fz) {
    const add = (g, c, m) => this.P.solid.push(part(g, c, m)), hy = (x, z) => this.heightAt(x, z), C = this.campCols = [];
    { // woodpile: split logs stacked in a long uneven heap, snow on top
      const x = fx - 4.6, z = fz + 6.4, ry = 0.42, y = hy(x, z), cs = Math.cos(ry), sn = Math.sin(ry), r = mulberry32(31);
      const at = (u, v, h, rx = 0, rz = 0) => T(x + u * cs + v * sn, y + h, z - u * sn + v * cs, rx, ry, rz);
      const rows = [[-1.05, -0.62, -0.2, 0.22, 0.66, 1.08], [-0.83, -0.4, 0.03, 0.45, 0.86], [-0.6, -0.17, 0.27]];
      rows.forEach((row, ri) => row.forEach((u, i) => { const rr = 0.17 + r() * 0.04;
        add(cyl(rr, rr, 1.25 + r() * 0.2, 8), [0x7a5232, 0x6b4428, 0x8a5f3a][(i + ri) % 3], at(u, (r() - 0.5) * 0.15, 0.18 + ri * 0.31, Math.PI / 2));
        add(cyl(rr * 0.85, rr * 0.85, 1.28, 8), 0xd9b48a, at(u, 0.02, 0.18 + ri * 0.31, Math.PI / 2, 0, 0)); }));
      // snow settled along the top logs and the shoulders of the row below
      for (const [u, h, w] of [[-0.6, 0.95, 0.3], [-0.17, 0.97, 0.32], [0.27, 0.94, 0.28], [-0.83, 0.64, 0.18], [0.86, 0.63, 0.22]])
        add(sph(1, 10, 6), 0xf4f7fb, T(x + u * cs, y + h, z - u * sn, 0, ry, 0, w, 0.09, 0.62));
      C.push([x, z, 1.3], [x + cs * 0.9, z - sn * 0.9, 0.8], [x - cs * 0.9, z + sn * 0.9, 0.8]);
      // a red wooden sled left on the snow beside the pile, at an angle to it
      const sx = x + cs * 1.9 + sn * 0.9, sz = z - sn * 1.9 + cs * 0.9, sy = hy(sx, sz), srot = ry + 0.9, sc = Math.cos(srot), ss = Math.sin(srot);
      const sp = (u, v) => [sx + u * sc + v * ss, sz - u * ss + v * sc];
      for (const u of [-0.3, 0.3]) { const [ax, az] = sp(u, 0);
        add(box(0.05, 0.05, 1.3), 0x3a3f46, T(ax, sy + 0.03, az, 0, srot, 0));
        const [fx2, fz2] = sp(u, 0.68); add(new THREE.TorusGeometry(0.12, 0.025, 5, 10, Math.PI), 0x3a3f46, T(fx2, sy + 0.15, fz2, 0, srot + Math.PI / 2, Math.PI / 2));
        for (const v of [-0.4, 0.05, 0.45]) { const [px2, pz2] = sp(u, v); add(box(0.04, 0.2, 0.04), 0x3a3f46, T(px2, sy + 0.13, pz2, 0, srot, 0)); } }
      for (let i = 0; i < 5; i++) { const [px2, pz2] = sp(0, -0.55 + i * 0.26); add(box(0.78, 0.04, 0.18), 0xc8302d, T(px2, sy + 0.25, pz2, 0, srot, 0)); }
      { const [rx2, rz2] = sp(0, 0.82); add(new THREE.TorusGeometry(0.2, 0.02, 4, 10), 0xf2c14e, T(rx2, sy + 0.28, rz2, Math.PI / 2 - 0.3, 0, srot)); } // the pull rope
      C.push([sx, sz, 0.7]);
    }
    { // stump with an axe in it
      const x = fx - 0.9, z = fz + 9.6, y = hy(x, z);
      add(cyl(0.38, 0.44, 0.5, 12), 0x6b4428, T(x, y + 0.22, z)); add(cyl(0.33, 0.33, 0.02, 12), 0xd9b48a, T(x, y + 0.475, z));
      add(cyl(0.035, 0.04, 0.8, 6), 0x9a6a3a, T(x + 0.1, y + 0.78, z + 0.04, 0.35, 0, -0.5));
      add(box(0.06, 0.2, 0.26), 0x8a949e, T(x - 0.02, y + 0.53, z - 0.02, 0.35, 0, -0.5));
      add(cyl(0.16, 0.18, 0.28, 8), 0x7a5232, T(x + 0.75, y + 0.12, z - 0.35, 0, 0, Math.PI / 2 - 0.2)); // a split log beside it
      C.push([x, z, 0.5]);
    }
    { // a kettle hanging from a little tripod by the fire, on the side away from the logs
      const x = fx + 2.3, z = fz + 3.4, y = hy(x, z);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; add(cyl(0.03, 0.03, 1.3, 5), 0x5a3820, T(x + Math.cos(a) * 0.28, y + 0.6, z + Math.sin(a) * 0.28, Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25)); }
      add(sph(0.2, 10, 8), 0x2f3a44, T(x, y + 0.55, z, 0, 0, 0, 1, 0.85, 1)); add(cyl(0.05, 0.08, 0.08, 8), 0x2f3a44, T(x, y + 0.74, z));
      add(cyl(0.015, 0.015, 0.3, 4), 0x222222, T(x, y + 0.92, z));
      add(cyl(0.02, 0.03, 0.18, 5), 0x2f3a44, T(x + 0.2, y + 0.6, z, 0, 0, -1.0)); // spout
      C.push([x, z, 0.4]);
    }
  }
  updateFire(dt, t, night) {
    const F = this.fire; if (!F) return;
    for (const m of F.flames) { const u = m.userData, k = 0.8 + Math.sin(t * u.sp + u.ph) * 0.15 + Math.sin(t * u.sp * 2.3 + u.ph) * 0.08;
      m.scale.set(1 + Math.sin(t * 5 + u.ph) * 0.08, k, 1 + Math.cos(t * 6 + u.ph) * 0.08); m.rotation.y = t * 0.6 + u.ph; }
    const ep = F.embers.geometry.attributes.position;
    F.eSt.forEach((e, i) => { e.t += dt; if (e.t > 2.4) { e.t = 0; e.x = (Math.random() - 0.5) * 0.8; e.z = (Math.random() - 0.5) * 0.8; e.vx = (Math.random() - 0.5) * 0.5; e.vz = (Math.random() - 0.5) * 0.5; }
      ep.setXYZ(i, e.x + e.vx * e.t + Math.sin(t * 3 + i) * 0.1, 0.8 + e.t * 1.6, e.z + e.vz * e.t); });
    ep.needsUpdate = true;
    F.light.k = 2.4 * (0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.07);
  }

  // the big frozen fishing lake filling the western snowfield: a long oval of ice with holes cut here
  // and there (not in rows), each with a stool and a bucket beside it, where you sit and fish
  icePond(x, z) {
    const P = this.P, add = (g, c, m) => P.solid.push(part(g, c, m)), r = mulberry32(55);
    // its shore follows the snowfield's own wavy edge, a strip of snow in from it
    const NA = 144, RA = []; for (let i = 0; i < NA; i++) { const a = i / NA * Math.PI * 2; let q = 1; while (q < 80 && inField(x + Math.cos(a) * q, z + Math.sin(a) * q, -1.8) && this.roadDist(x + Math.cos(a) * q, z + Math.sin(a) * q) > ROAD_W / 2 + 4) q += 0.25; RA.push(q); }
    // (and well clear of the road): eased round so the shore stays a smooth curve, never further out than it may go
    for (let pass = 0; pass < 3; pass++) { const sm = RA.map((v, i) => (RA[(i + NA - 2) % NA] + RA[(i + NA - 1) % NA] * 2 + v * 3 + RA[(i + 1) % NA] * 2 + RA[(i + 2) % NA]) / 9); for (let i = 0; i < NA; i++) RA[i] = Math.min(sm[i], RA[i]); }
    const rad = (a) => { const u = ((a / (Math.PI * 2)) % 1 + 1) % 1 * NA, i = Math.floor(u) % NA, f = u - Math.floor(u); return RA[i] * (1 - f) + RA[(i + 1) % NA] * f; };
    let RX = 0, RZ = 0; for (let i = 0; i < NA; i++) { const a = i / NA * Math.PI * 2; RX = Math.max(RX, Math.abs(Math.cos(a)) * RA[i]); RZ = Math.max(RZ, Math.abs(Math.sin(a)) * RA[i]); }
    let sum = 0; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; sum += this.heightAt(x + Math.cos(a) * rad(a), z + Math.sin(a) * rad(a)); }
    const y = sum / 24 + 0.05;
    this.pond = { x, z, R: Math.max(RX, RZ), y, rad, holes: [] };
    const inside = (px, pz, pad) => Math.hypot(px - x, pz - z) < rad(Math.atan2(pz - z, px - x)) - pad;
    const BUCKETS = [0x3f7fb0, 0xd8322f, 0x4f8a5a, 0xf2b632, 0x8a5ab0];
    for (let tries = 0; tries < 900 && this.pond.holes.length < 16; tries++) {
      const hx = x + (r() - 0.5) * 2 * RX, hz = z + (r() - 0.5) * 2 * RZ, sa = r() * Math.PI * 2, sd = 1.35 + r() * 0.2;
      const sx = hx + Math.cos(sa) * sd, sz = hz + Math.sin(sa) * sd;
      if (!inside(hx, hz, 1.6) || !inside(sx, sz, 0.9) || this.pond.holes.some(h => Math.hypot(h.x - hx, h.z - hz) < 4.6 || Math.hypot(h.stool[0] - sx, h.stool[1] - sz) < 3)) continue;
      add(cyl(0.44, 0.44, 0.03, 18), 0x1d3f5c, T(hx, y + 0.012, hz));                 // dark water
      add(cyl(0.34, 0.34, 0.032, 16), 0x2a5677, T(hx + 0.04, y + 0.014, hz - 0.03));
      for (let i = 0; i < 7; i++) { const b = i / 7 * Math.PI * 2 + r() * 0.6, s = 0.08 + r() * 0.07;      // chipped ice round it
        add(sph(s, 6, 4), 0xeef6fb, T(hx + Math.cos(b) * (0.5 + r() * 0.08), y + 0.02, hz + Math.sin(b) * (0.5 + r() * 0.08), r(), r() * 3, 0, 1.3, 0.45, 1)); }
      const rot = Math.atan2(hx - sx, hz - sz);
      // the stool: a round wooden seat on three legs
      add(cyl(0.27, 0.25, 0.08, 14), 0x8a5a36, T(sx, y + 0.32, sz));
      add(cyl(0.255, 0.255, 0.02, 14), 0xf4f7fb, T(sx, y + 0.37, sz, 0, 0, 0, 0.7, 1, 0.75)); // a dusting of snow
      for (let i = 0; i < 3; i++) { const b = i / 3 * Math.PI * 2 + rot; add(cyl(0.035, 0.04, 0.32, 6), 0x6e4a2a, T(sx + Math.cos(b) * 0.17, y + 0.15, sz + Math.sin(b) * 0.17, Math.sin(b) * 0.12, 0, -Math.cos(b) * 0.12)); }
      // a little bucket for the catch beside it
      const side = r() < 0.5 ? 1 : -1, ba = rot + side * (1.1 + r() * 0.6), bx = sx + Math.sin(ba) * 0.6, bz = sz + Math.cos(ba) * 0.6;
      const la = rot - side * (1.2 + r() * 0.5); // a lantern goes on the other side at night
      add(cyl(0.17, 0.13, 0.3, 12), BUCKETS[this.pond.holes.length % BUCKETS.length], T(bx, y + 0.15, bz));
      add(cyl(0.135, 0.135, 0.016, 12), 0x2d5878, T(bx, y + 0.312, bz)); // water sits just above the lid, so the two never fight
      const hole = { x: hx, z: hz, y, stool: [sx, sz], lantern: [sx + Math.sin(la) * 0.62, sz + Math.cos(la) * 0.62] };
      this.pond.holes.push(hole);
      this.benches.push({ x: sx, z: sz, rot, y: y - 0.18, fish: hole });
    }
  }
  inPond(x, z, pad = 0) { const k = this.pond; if (!k) return false; const d = Math.hypot(x - k.x, z - k.z); return d < k.rad(Math.atan2(z - k.z, x - k.x)) + pad; }
  buildPond() {
    const k = this.pond; if (!k) return; const n = 96, shape = new THREE.Shape();
    for (const [cx, cz, cr] of this.campCols || []) this.addCircle(cx, cz, cr); // (the campfire's props too)
    // (the holes and stools only become solid now, after the forest is planted, so the trees stay where they were)
    for (const h of k.holes) { this.addCircle(h.x, h.z, 0.42); this.addCircle(h.stool[0], h.stool[1], 0.3).top = h.y + 0.42; }
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, rr = k.rad(a), px = Math.cos(a) * rr, pz = Math.sin(a) * rr; i ? shape.lineTo(px, -pz) : shape.moveTo(px, -pz); }
    const geo = new THREE.ShapeGeometry(shape, 2); geo.rotateX(-Math.PI / 2);
    const mat = lampify(new THREE.MeshStandardMaterial({ color: 0xaecde3, roughness: 0.22, metalness: 0.05, emissive: 0x13283a, emissiveIntensity: 0.25 }));
    (this.iceMats = this.iceMats || []).push(mat);
    const ice = new THREE.Mesh(geo, mat); ice.position.set(k.x, k.y, k.z); ice.receiveShadow = true; this.scene.add(ice);
    const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, rr = k.rad(a) + 0.12; pts.push(new THREE.Vector3(k.x + Math.cos(a) * rr, k.y + 0.03, k.z + Math.sin(a) * rr)); }
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), n, 0.2, 5, true), lampify(new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9 }))));
  }

  santaStatue(x, y, z, rot) {
    const P = this.P, M = T(x, y, z, 0, rot, 0);
    const add = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.solid.push(p); };
    const red = 0xc8262b, fur = 0xf7f7f2, skin = 0xf1c7a5, blk = 0x222428, gold = 0xf2c14e, stone = 0x9c948a;
    // plinth
    add(cyl(1.45, 1.6, 0.35, 20), 0x8a8279, T(0, 0.17, 0));
    add(cyl(1.15, 1.25, 1.1, 20), stone, T(0, 0.9, 0));
    add(cyl(1.3, 1.3, 0.18, 20), 0x8a8279, T(0, 1.5, 0));
    add(cyl(1.32, 1.32, 0.08, 20), fur, T(0, 1.62, 0)); // a dusting of snow
    add(box(1.3, 0.34, 0.06), gold, T(0, 0.95, 1.15)); // brass plaque
    // the back faces the plaza: a wreath with a red bow on the plinth, and a heap of presents at its foot
    add(new THREE.TorusGeometry(0.42, 0.13, 6, 14), 0x2f7d4a, T(0, 0.95, -1.2));
    for (const sx of [-1, 1]) add(sph(0.13, 8, 6), 0xd8202a, T(sx * 0.13, 0.55, -1.32, 0, 0, 0, 1.4, 0.8, 0.6));
    { const dk = (g, c, m) => { const q = part(g, c, m); q.applyMatrix4(M); this.P.deco.push(q); };
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; dk(sph(0.06, 5, 4), [0xff3b3b, 0xffc93b, 0xfff1c9][i % 3], T(Math.cos(a) * 0.42, 0.95 + Math.sin(a) * 0.42, -1.33)); } }
    for (const [px, pz, w, hh, c1, c2, ry] of [[-0.95, -1.75, 0.7, 0.6, 0xd8322f, 0xffd25a, 0.3], [0.1, -1.95, 0.85, 0.7, 0x2a7bd8, 0xffffff, -0.2], [1.0, -1.7, 0.6, 0.5, 0x1f8a5a, 0xd8322f, 0.6], [-0.35, -1.85, 0.5, 0.45, 0xf2b7c6, 0xffffff, -0.5]]) {
      const yy = (px === -0.35 ? 0.6 : 0) + hh / 2, z0 = px === -0.35 ? -1.8 : pz;
      add(box(w, hh, w), c1, T(px, yy, z0, 0, ry, 0)); add(box(w + 0.02, hh + 0.02, 0.1), c2, T(px, yy, z0, 0, ry, 0)); add(box(0.1, hh + 0.02, w + 0.02), c2, T(px, yy, z0, 0, ry, 0));
      add(sph(0.1, 6, 4), c2, T(px, yy + hh / 2 + 0.06, z0, 0, 0, 0, 1.5, 0.8, 0.8));
    }
    const b = 1.66; // top of the plinth
    // boots and legs
    for (const sx of [-0.26, 0.26]) { add(box(0.34, 0.3, 0.5), blk, T(sx, b + 0.15, 0.06)); add(cyl(0.17, 0.17, 0.55, 10), red, T(sx, b + 0.55, 0)); add(cyl(0.2, 0.2, 0.1, 10), fur, T(sx, b + 0.33, 0)); }
    // coat: a round belly, belt and buckle, fur hem and front
    add(cyl(0.62, 0.7, 0.4, 16), fur, T(0, b + 0.9, 0));
    add(sph(0.68, 18, 12), red, T(0, b + 1.4, 0, 0, 0, 0, 1, 1.05, 0.95));
    add(cyl(0.69, 0.69, 0.16, 18), blk, T(0, b + 1.3, 0));
    add(box(0.3, 0.24, 0.08), gold, T(0, b + 1.3, 0.68)); add(box(0.16, 0.12, 0.1), blk, T(0, b + 1.3, 0.69));
    add(box(0.16, 0.9, 0.08), fur, T(0, b + 1.55, 0.6, -0.25, 0, 0));
    add(cyl(0.42, 0.5, 0.18, 16), fur, T(0, b + 2.05, 0)); // collar
    // arms: the left hangs by his side, the right waves
    add(cyl(0.15, 0.17, 0.7, 10), red, T(-0.74, b + 1.62, 0, 0, 0, 0.35)); add(cyl(0.18, 0.18, 0.12, 10), fur, T(-0.86, b + 1.3, 0, 0, 0, 0.35)); add(sph(0.15, 8, 6), blk, T(-0.9, b + 1.18, 0));
    add(cyl(0.15, 0.17, 0.7, 10), red, T(0.82, b + 2.15, 0.05, 0, 0, 0.6)); add(cyl(0.18, 0.18, 0.12, 10), fur, T(0.98, b + 2.43, 0.07, 0, 0, 0.6)); add(sph(0.15, 8, 6), blk, T(1.05, b + 2.56, 0.08));
    // head: face, rosy nose, eyes, a big white beard and moustache
    add(sph(0.38, 16, 12), skin, T(0, b + 2.45, 0.02));
    add(sph(0.08, 8, 6), 0xe08a80, T(0, b + 2.45, 0.39));
    for (const ex of [-0.13, 0.13]) add(sph(0.045, 6, 4), blk, T(ex, b + 2.56, 0.34));
    add(sph(0.42, 14, 10), fur, T(0, b + 2.22, 0.12, 0, 0, 0, 1, 1.15, 0.75));
    for (const mx of [-1, 1]) add(sph(0.14, 8, 6), fur, T(mx * 0.12, b + 2.38, 0.36, 0, 0, 0, 1.4, 0.7, 0.8));
    for (const ex of [-1, 1]) add(box(0.14, 0.05, 0.05), fur, T(ex * 0.13, b + 2.63, 0.34));
    // hat, flopping to one side, with its fur brim and pompom
    add(cyl(0.42, 0.42, 0.16, 16), fur, T(0, b + 2.72, 0));
    add(cone(0.38, 0.8, 14), red, T(0.12, b + 3.12, -0.04, 0, 0, -0.45));
    add(sph(0.13, 8, 6), fur, T(0.36, b + 3.45, -0.06));
    // the sack over his left shoulder
    add(sph(0.62, 14, 10), 0x8a5a36, T(-0.45, b + 1.95, -0.62, 0, 0, 0, 1, 1.2, 0.9));
    add(cyl(0.12, 0.16, 0.25, 8), 0x7a4e2e, T(-0.62, b + 2.75, -0.5, 0.3, 0, 0.3));
    add(box(0.28, 0.28, 0.28), 0x2f9e6a, T(-0.55, b + 2.68, -0.45, 0.4, 0.3, 0)); add(box(0.3, 0.06, 0.06), gold, T(-0.55, b + 2.68, -0.45, 0.4, 0.3, 0));
    this.addCircle(x, z, 1.7);
    { const bx = x - Math.sin(rot) * 1.8, bz = z - Math.cos(rot) * 1.8; this.addCircle(bx, bz, 1.1); } // the presents behind
    this.reserved.push({ x, z, r: 2.8 });
    this.santa = { x, z };
  }

  // a pile of gift sacks and boxes (in the frame M), on the ground at local (cx, cz)
  giftPile(M, cx, cz, seed) {
    const P = this.P, add = (g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); P.solid.push(p); };
    const r = mulberry32(seed), cols = [0xc8262b, 0x2f8f5a, 0x8a5a36, 0x3f7fb0, 0xd9b07a], ribbon = [0xf2c14e, 0xffffff, 0xd8322f];
    // three or four sacks, each tied at the neck with a coloured cord
    const n = 3 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + r(), rr = 0.7 + r() * 0.4, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, s = 1.05 + r() * 0.5, c = cols[Math.floor(r() * cols.length)];
      add(sph(0.5 * s, 9, 6), c, T(x, 0.42 * s, z, 0, 0, 0, 1, 1.05, 1));
      add(cyl(0.1 * s, 0.18 * s, 0.2 * s, 8), c, T(x, 0.92 * s, z));
      add(cyl(0.16 * s, 0.16 * s, 0.06, 8), ribbon[Math.floor(r() * 3)], T(x, 0.86 * s, z));
      add(cone(0.2 * s, 0.22 * s, 8), c, T(x, 1.1 * s, z, Math.PI, 0, 0));
    }
    // and a few wrapped boxes in front
    for (let i = 0; i < 3; i++) {
      const bx = cx + (r() - 0.5) * 2, bz = cz + 1.2 + r() * 0.5, s = 0.45 + r() * 0.3, c = cols[(i * 2 + 1) % cols.length], rb = ribbon[i % 3], ry = r() * 1.2;
      add(box(s, s, s), c, T(bx, s / 2, bz, 0, ry, 0)); add(box(s + 0.02, s + 0.02, 0.07), rb, T(bx, s / 2, bz, 0, ry, 0)); add(box(0.07, s + 0.02, s + 0.02), rb, T(bx, s / 2, bz, 0, ry, 0));
      add(sph(0.08, 6, 4), rb, T(bx, s + 0.04, bz));
    }
  }

  shop(x, y, z, rot) {
    // everything up on the shop roof glows softly in its own colours at night, so it stays easy to see
    if (!this.glowMat) {
      this.glowMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0xffffff, emissiveIntensity: 0 }));
      const prev = this.glowMat.onBeforeCompile;
      this.glowMat.onBeforeCompile = (sh, r) => { prev?.(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
      this.glowMat.customProgramCacheKey = () => 'shop-roof-glow';
    }
    const P = this.P, w = 18, d = 13, h = 6.5;
    const M = T(x, y, z, 0, rot, 0); // front (+z) faces the plaza
    const add = (arr, g, c, m) => { const p = part(g, c, m); p.applyMatrix4(M); arr.push(p); };
    add(P.solid, box(w + 0.3, 1.6, d + 0.3), 0x8b8f96, T(0, -0.4, 0));
    add(P.solid, box(w, h, d), 0x3f6f8f, T(0, h / 2, 0));
    add(P.solid, box(w + 0.6, 0.6, d + 0.6), 0x2c4f66, T(0, h + 0.3, 0));
    add(P.glow, box(w + 0.4, 0.35, d + 0.4), 0xf7f9fc, T(0, h + 0.75, 0)); // the roof top
    for (const wx of [-5.5, 5.5]) { add(P.solid, box(5.4, 3.4, 0.1), 0xffffff, T(wx, 2.2, d / 2 + 0.03)); add(P.lit, box(5, 3, 0.12), 0x6a8fb0, T(wx, 2.2, d / 2 + 0.06)); }
    add(P.solid, box(2.6, 3.2, 0.15), 0x7a3b2a, T(0, 1.6, d / 2 + 0.06));
    add(P.lit, box(1.8, 2.2, 0.17), 0x6a8fb0, T(0, 1.8, d / 2 + 0.07));
    for (let i = 0; i < 14; i++) add(P.solid, box(w / 14, 0.12, 2.4), i % 2 ? 0xffffff : 0xd8322f, T(-w / 2 + (i + 0.5) * w / 14, 4.1, d / 2 + 1.1, 0.35, 0, 0));
    add(P.solid, box(w, 0.1, 2.2), 0xf7f9fc, T(0, 4.3, d / 2 + 1.0, 0.35, 0, 0));
    // on the roof: a big Christmas tree strung with lights, a star on top, and two reindeer
    const rb = h + 0.92, tz = -1.6, TS = 1.5; // the tree is built at 1.5x around its foot
    const TT = (lx, ly, lz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().multiplyMatrices(T(0, rb, tz, 0, 0, 0, TS), T(lx, ly, lz, rx, ry, rz));
    add(P.glow, cyl(1.5, 1.7, 0.7, 16), 0xb0453a, TT(0, 0.35, 0)); add(P.glow, cyl(1.55, 1.55, 0.12, 16), 0xf2c14e, TT(0, 0.66, 0));
    add(P.glow, cyl(0.35, 0.4, 1.2, 8), 0x6b4428, TT(0, 1.2, 0));
    const tiers = [[3.1, 2.6, 1.6], [2.5, 2.4, 3.1], [1.9, 2.2, 4.5], [1.3, 2.0, 5.8]];
    for (const [tr, th, ty] of tiers) { add(P.glow, cone(tr, th, 12), 0x1f6b3e, TT(0, ty, 0)); add(P.glow, cone(tr * 0.72, th * 0.32, 12), 0xf7f9fc, TT(0, ty + th * 0.36, 0)); }
    const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.32 : 0.75; i ? st.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : st.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const starGeo = new THREE.ExtrudeGeometry(st, { depth: 0.22, bevelEnabled: false }); starGeo.translate(0, 0, -0.11);
    for (const ry of [0, Math.PI / 2]) P.deco.push((() => { const p = part(starGeo, 0xffd24a, TT(0, 7.35, 0, 0, ry, 0)); p.applyMatrix4(M); return p; })());
    // spirals of bulbs round the tree
    for (let k = 0; k < 3; k++) { const y0 = 1.0 + k * 1.6, y1 = y0 + 1.5, r0 = 3.0 - k * 0.75, r1 = r0 - 0.6;
      for (let i = 0; i < 24; i++) { const t = i / 24, a = t * Math.PI * 2 + k, rr = (r0 + (r1 - r0) * t) * 0.92, yy = y0 + (y1 - y0) * t;
        const p = part(sph(0.13, 6, 4), BULBS[(i + k) % BULBS.length], TT(Math.cos(a) * rr, yy, Math.sin(a) * rr)); p.applyMatrix4(M); P.deco.push(p); } }
    for (const sx of [-1, 1]) {
      const deer = buildReindeer(sx > 0); deer.scale.setScalar(1.6);
      deer.position.copy(new THREE.Vector3(sx * 6.3, rb, 4.1).applyMatrix4(M)); deer.rotation.y = rot - sx * 0.35;
      deer.traverse(o => { if (o.isMesh) { o.castShadow = true; if (o.material.vertexColors) o.material = this.glowMat; } }); this.scene.add(deer);
    }
    // big gift sacks heaped on the roof round the tree, the smaller ones tucked under its branches
    // (each sack is placed by hand so that all of it stays on the roof: |x| + r < 9, |z| + r < 6.5)
    const SACKS = [[-6.4, -2.1, 4.0, 0xc8262b], [6.9, -3.3, 3.6, 0x2f8f5a], [-3.3, -5.0, 2.6, 0xd9b07a], [4.4, -4.6, 2.9, 0x8a5a36],
      [-7.7, -5.0, 2.1, 0x3f7fb0], [7.8, -5.5, 1.6, 0xc8262b], [0.6, -5.6, 1.7, 0x2f8f5a],
      // more sacks scattered round the front and sides of the roof, all different sizes
      [-5.7, 0.2, 1.5, 0xd9b07a], [5.3, 1.5, 1.25, 0x7a4fd0], [0.7, 4.9, 1.3, 0xf2c14e],
      [-3.9, 4.6, 1.45, 0x2f8f5a], [4.3, 5.9, 0.85, 0x3f7fb0], [-8.3, 3.1, 0.9, 0xf2c14e],
      [2.9, -5.9, 0.8, 0xd9b07a], [-6.8, 5.7, 0.95, 0xc8262b]];
    for (const [sx, sz, ss] of SACKS) console.assert(Math.abs(sx) + 0.5 * ss < 9 && Math.abs(sz) + 0.5 * ss < 6.5, 'roof sack off the roof');
    this.roofSacks = SACKS.map(([sx, sz, ss]) => ({ x: sx, z: sz, r: 0.5 * ss }));
    SACKS.forEach(([sx, sz, ss, sc], i) => {
      const cord = [0xf2c14e, 0xffffff, 0xd8322f][i % 3];
      add(P.glow, sph(0.5 * ss, 10, 7), sc, T(sx, rb + 0.42 * ss, sz, 0, 0, 0, 1, 1.05, 1));
      add(P.glow, cyl(0.1 * ss, 0.18 * ss, 0.2 * ss, 8), sc, T(sx, rb + 0.92 * ss, sz));
      add(P.glow, cyl(0.16 * ss, 0.16 * ss, 0.07 * ss, 8), cord, T(sx, rb + 0.86 * ss, sz));
      add(P.glow, cone(0.2 * ss, 0.22 * ss, 8), sc, T(sx, rb + 1.1 * ss, sz, Math.PI, 0, 0));
    });
    // and a few big wrapped boxes in front of the tree
    for (const [bx, bz, bs, c, ribc, ry] of [[2.1, 4.6, 1.6, 0x3f7fb0, 0xf2c14e, 0.3], [-2.2, 4.7, 1.7, 0xc8262b, 0xffffff, -0.4], [-7.6, 1.6, 1.2, 0x7a4fd0, 0xffffff, -0.5]]) {
      add(P.glow, box(bs, bs, bs), c, T(bx, rb + bs / 2, bz, 0, ry, 0)); add(P.glow, box(bs + 0.02, bs + 0.02, 0.12), ribc, T(bx, rb + bs / 2, bz, 0, ry, 0)); add(P.glow, box(0.12, bs + 0.02, bs + 0.02), ribc, T(bx, rb + bs / 2, bz, 0, ry, 0));
      add(P.glow, sph(0.2, 6, 4), ribc, T(bx, rb + bs + 0.08, bz));
    }
    // the shop dressed as Rudolph: big antlers rising from the roof's sides, two eyes and a
    // round red nose (it glows at night) on the front wall above the awning
    const tube = (pts, rad) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, b, c]) => new THREE.Vector3(a, b, c))), 16, rad, 6, false);
    for (const sx of [-1, 1]) {
      const AT = T(sx * 8.1, rb - 0.1, -0.6, 0, sx * 0.15, 0, 1.35);
      const beam = [[0, 0, 0], [sx * 0.45, 1.2, 0], [sx * 1.05, 2.4, 0.15], [sx * 1.0, 3.5, 0.45], [sx * 0.55, 4.3, 0.6]];
      add(P.glow, tube(beam, 0.2), 0x8a5a36, AT);
      for (const tn of [[[sx * 0.45, 1.2, 0], [sx * -0.15, 1.9, 0.25], [sx * -0.35, 2.6, 0.35]], [[sx * 1.05, 2.4, 0.15], [sx * 1.7, 3.0, 0.1], [sx * 2.0, 3.6, 0.1]], [[sx * 1.0, 3.5, 0.45], [sx * 0.35, 3.9, 0.6], [sx * 0.05, 4.4, 0.7]]])
        add(P.glow, tube(tn, 0.14), 0x8a5a36, AT);
      add(P.glow, sph(0.32, 8, 6), 0x6b4428, T(sx * 8.1, rb - 0.05, -0.6, 0, 0, 0, 1.35, 0.6, 1.35));
      // eyes, each looking a little to its own side
      add(P.solid, sph(0.62, 14, 10), 0xffffff, T(sx * 2.3, 5.75, d / 2 + 0.02, 0, 0, 0, 1, 1.1, 0.35));
      add(P.solid, sph(0.3, 12, 8), 0x1d1d24, T(sx * 2.3 + sx * 0.12, 5.7, d / 2 + 0.2, 0, 0, 0, 1, 1.1, 0.4));
      add(P.solid, sph(0.09, 6, 4), 0xffffff, T(sx * 2.3 + sx * 0.02, 5.88, d / 2 + 0.31));
    }
    { const n = part(sph(0.78, 18, 12), 0xe0201e, T(0, 5.2, d / 2 + 0.45, 0, 0, 0, 1, 0.9, 0.75)); n.applyMatrix4(M); P.deco.push(n);
      const hl = part(sph(0.17, 8, 6), 0xffb0a8, T(-0.28, 5.47, d / 2 + 0.92)); hl.applyMatrix4(M); P.deco.push(hl); }
    // gift sacks piled up in front, either side of the door
    // each pile on the ground right where it stands (the lowest point under it)
    for (const [cx, cz, sd] of [[-6.2, d / 2 + 1.6, 11], [6.2, d / 2 + 1.6, 23], [-8.6, d / 2 + 1.3, 37]]) {
      const c = new THREE.Vector3(cx, 0, cz).applyMatrix4(M); let gy = Infinity;
      for (let k = 0; k < 9; k++) { const a = k / 8 * Math.PI * 2, rr = k === 8 ? 0 : 1.6; gy = Math.min(gy, this.groundAt(c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr)); }
      this.giftPile(T(c.x, Math.min(gy, y + 0.3) - 0.05, c.z, 0, rot, 0), 0, 0, sd);
    }
    for (const gx of [-6.2, 6.2, -8.6]) { const q = new THREE.Vector3(gx, 0, d / 2 + 1.8).applyMatrix4(M); this.addCircle(q.x, q.z, 1.6); }
    this.addOBox(x, z, rot, w / 2 + 0.3, d / 2 + 0.3);
    this.buildings.push({ x, y, z, rot, hw: w / 2, hd: d / 2, c: '#3f6f8f' });
    this.shopPos = new THREE.Vector3(0, 0, d / 2 + 3).applyMatrix4(M); this.shopPos.y = y;
  }

  // ---------------- nature -----------------
  buildNature() {
    const r = mulberry32(77);
    // open ground kept clear of trees: the clearing beside the forest campfire
    const treeFree = (x, z) => Math.hypot(x + 64.5, z + 53.5) < 9.5;
    // the way out of each cottage's front door stays open: a tree that would stand in it is left out,
    // and that door gets a little trodden path instead (see doorPaths)
    const DOOR_L = 7;
    const doorWay = (x, z, s) => {
      for (const o of this.doors) {
        const dx = x - o.x, dz = z - o.z, t = dx * o.fx + dz * o.fz; if (t < -1 || t > DOOR_L + 2) continue;
        if (Math.abs(dx * o.fz - dz * o.fx) < 1.6 + s * 1.2) { o.path = true; return true; }
      }
      return false;
    };
    const pineGeo = (() => {
      const p = [part(cyl(0.18, 0.26, 1.4, 7), 0x6b4a2e, T(0, 0.7, 0))];
      const greens = [0x2c5e3f, 0x356c47, 0x2a5639];
      for (let i = 0; i < 3; i++) {
        const y = 1.3 + i * 1.25, rad = 1.9 - i * 0.5, hh = 2.1 - i * 0.3;
        p.push(part(cone(rad, hh, 9), greens[i], T(0, y + hh / 2, 0)));
        p.push(part(cone(rad * 0.82, hh * 0.55, 9), 0xf4f7fb, T(0, y + hh * 0.62, 0)));
      }
      return merge(p);
    })();
    const bushGeo = merge([part(sph(1, 9, 7), 0x4a7a4a, T(0, 0.5, 0, 0, 0, 0, 1, 0.75, 1)), part(sph(0.9, 9, 6), 0xf4f7fb, T(0, 0.85, 0, 0, 0, 0, 1, 0.45, 1))]);
    const rockGeo = merge([part(new THREE.DodecahedronGeometry(1, 0), 0x80838c), part(new THREE.DodecahedronGeometry(0.85, 0), 0xf4f7fb, T(0, 0.35, 0, 0, 0, 0, 1, 0.5, 1))]);
    const mat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
    const trees = [], bushes = [], rocks = [];
    const maxT = this.q.low ? 650 : 1000;
    let guard = 0;
    while (trees.length < maxT && guard++ < 30000) {
      const x = (r() - 0.5) * 2 * BOUND, z = (r() - 0.5) * 2 * BOUND;
      const h = this.heightAt(x, z);
      if (h < 1.0 || h > 38) continue;
      const vr = Math.hypot(x, z);
      if (vr < VILLAGE_R + 2 && (vr < 24 || r() > 0.1)) continue; // a few garden trees in the village
      if (this.roadDist(x, z) < 7 / 2 + 2) continue;
      const f = fbm(nz2, x / K * 0.011 + 31, z / K * 0.011 - 7, 3);
      const p = f > 0.05 ? 0.9 : f > -0.15 ? 0.18 : 0.04;
      if (r() > p) continue;
      const s = 0.8 + r() * 0.8;
      if (this.blocked(x, z, 0.5 + s * 0.9) || this.isReserved(x, z, 1)) continue;
      const ry = r(); if (treeFree(x, z) || doorWay(x, z, s)) continue;
      trees.push([x, h - 0.1, z, s, ry]);
      this.addCircle(x, z, 1.0 * s); // the lowest boughs, not just the trunk
    }
    for (const [x, z] of this.parkSpots) {
      if (this.blocked(x, z, 1.4)) continue;
      const s = 0.65 + r() * 0.4, ry = r(); if (treeFree(x, z) || doorWay(x, z, s)) continue;
      trees.push([x, this.heightAt(x, z) - 0.05, z, s, ry]); this.addCircle(x, z, 1.0 * s);
    }
    for (let i = 0; i < 260; i++) {
      const x = (r() - 0.5) * 2 * BOUND, z = (r() - 0.5) * 2 * BOUND, h = this.heightAt(x, z);
      if (h < 0.8 || this.onPlaza(x, z) || this.isReserved(x, z, 1) || this.roadDist(x, z) < ROAD_W / 2 + 1.5) continue;
      const s = 0.6 + r() * 0.5;
      if (this.blocked(x, z, s + 0.6) || this.inPond(x, z, s + 1)) continue;
      bushes.push([x, h - 0.05, z, s, r() * 6]);
      this.addCircle(x, z, 0.75 * s);
    }
    for (let i = 0; i < 300 && rocks.length < 170; i++) {
      const x = (r() - 0.5) * 2 * BOUND, z = (r() - 0.5) * 2 * BOUND, h = this.heightAt(x, z);
      if (h < -1 || Math.hypot(x, z) < VILLAGE_R || this.isReserved(x, z, 1) || this.roadDist(x, z) < ROAD_W / 2 + 1.5) continue;
      const s = 0.5 + r() * (h > 12 ? 2.2 : 1.0);
      if (this.blocked(x, z, s + 0.5) || this.inPond(x, z, s + 1)) continue;
      rocks.push([x, h - 0.2 * s, z, s, r() * 6]);
      if (s > 0.6) this.addCircle(x, z, 0.85 * s);
    }
    const inst = (geo, list, cast = true) => {
      // one instanced mesh per block of the map, so blocks out of view (or out of the shadow's reach) are skipped
      const blocks = new Map(); for (const it of list) { const k = Math.floor(it[0] / 48) * 1000 + Math.floor(it[2] / 48); (blocks.get(k) || blocks.set(k, []).get(k)).push(it); }
      const o = new THREE.Object3D();
      for (const part of blocks.values()) {
        const m = new THREE.InstancedMesh(geo, mat, part.length);
        part.forEach(([x, y, z, s, ry], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
        m.computeBoundingSphere(); m.castShadow = cast; m.receiveShadow = true; this.scene.add(m);
      }
    };
    inst(pineGeo, trees); inst(bushGeo, bushes); inst(rockGeo, rocks);
    this.trees = trees;
    this.doorPaths(DOOR_L);
    this.doorDeco();
  }

  // a narrow trodden path out from each door that had trees in its way
  doorPaths(L) {
    const pos = [], uv = [], idx = [];
    for (const o of this.doors) {
      if (!o.path) continue;
      const rx = o.fz, rz = -o.fx, base = pos.length / 3, n = Math.ceil(L / 0.5);
      for (let i = 0; i <= n; i++) {
        const t = i / n * L, wob = Math.sin(t * 0.7 + o.x) * 0.25 * (t / L), hw = 0.75 + 0.1 * Math.sin(t * 1.3 + o.z);
        for (let c = 0; c < 3; c++) {
          const sgn = c - 1, x = o.x + o.fx * t + rx * (wob + sgn * hw), z = o.z + o.fz * t + rz * (wob + sgn * hw);
          pos.push(x, this.heightAt(x, z) + 0.05, z); uv.push(c / 2, t / 4);
        }
        if (i < n) for (let c = 0; c < 2; c++) { const a = base + i * 3 + c, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      }
      // never fade into a hard end: the last metre is cut short of the snow by the texture's own soft edges
    }
    if (!idx.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.pathMat); m.userData.ground = true; m.receiveShadow = true; m.renderOrder = 1; this.scene.add(m);
  }
  // about three cottages in ten (of those with no path) get something Christmassy out front: never
  // the same pair either side of the door, but one or two things off to one side, each placed a bit differently
  doorDeco() {
    const r = mulberry32(2412), P = [], G = [];
    const add = (g, c, M) => P.push(part(g, c, M)), glow = (g, c, M) => G.push(part(g, c, M));
    for (const o of this.doors) {
      if (o.path || r() > 0.3) continue;
      const rx = o.fz, rz = -o.fx, side = r() < 0.5 ? 1 : -1, kind = Math.floor(r() * 3);
      const at = (f, s) => { const x = o.x + o.fx * f + rx * s, z = o.z + o.fz * f + rz * s; return [x, this.heightAt(x, z), z]; };
      const s1 = side * (1.35 + r() * 0.5), f1 = -0.3 + r() * 0.9;
      const [x, y, z] = at(f1, s1);
      if (this.blocked(x, z, 0.45) || this.roadDist(x, z) < ROAD_W / 2 + 1) continue;
      if (kind === 0) {
        // two candy canes of different heights, one a little behind the other
        for (const [df, ds, sc, ry] of [[0, 0, 1.6 + r() * 0.3, r() * 6], [0.55 + r() * 0.3, side * (0.4 + r() * 0.3), 1.15 + r() * 0.2, r() * 6]]) {
          const [cx, cy, cz] = at(f1 + df, s1 + ds), g = candyGeo(sc).clone(); g.applyMatrix4(T(cx, cy + 0.45 * sc, cz, 0, ry, 0)); P.push(part(g, null));
        }
      } else if (kind === 1) {
        // a little potted pine with baubles and a gold star
        const M = (a, b, c, d = 1) => T(x + a, y + b, z + c, 0, 0, 0, d);
        add(cyl(0.32, 0.25, 0.45, 10), 0xa4552e, M(0, 0.22, 0)); add(cyl(0.33, 0.33, 0.06, 10), 0x7a3a20, M(0, 0.46, 0));
        for (let i = 0; i < 3; i++) add(cone(0.55 - i * 0.14, 0.6, 9), [0x2c5e3f, 0x356c47, 0x2a5639][i], M(0, 0.75 + i * 0.38, 0));
        add(cone(0.42, 0.22, 9), 0xf4f7fb, M(0, 1.05, 0));
        const bc = [0xd8322f, 0xf2c14e, 0x3f7fb0, 0xffffff];
        for (let i = 0; i < 7; i++) { const a = r() * 6.3, hh = 0.65 + r() * 0.8, rr = (0.5 - (hh - 0.65) * 0.38) * 0.85; glow(sph(0.055, 6, 4), bc[i % 4], M(Math.cos(a) * rr, hh, Math.sin(a) * rr)); }
        glow(starGeo(0.13, 0.06, 0.05), 0xf2c14e, T(x, y + 1.78, z, 0, o.rot, 0));
      } else {
        // a stack of wrapped presents beside a lantern on a short post
        const cols = [0xc8262b, 0x2f8f5a, 0x3f7fb0, 0xd9b07a], rib = [0xf2c14e, 0xffffff];
        let hy = 0;
        for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
          const w = 0.55 - i * 0.12 + r() * 0.08, hh = 0.32 + r() * 0.12, a = o.rot + r() * 0.8;
          add(box(w, hh, w), cols[Math.floor(r() * 4)], T(x, y + hy + hh / 2, z, 0, a, 0));
          add(box(w + 0.02, hh + 0.02, 0.07), rib[i % 2], T(x, y + hy + hh / 2, z, 0, a, 0));
          add(box(0.07, hh + 0.02, w + 0.02), rib[i % 2], T(x, y + hy + hh / 2, z, 0, a, 0));
          hy += hh;
        }
        const [lx, ly, lz] = at(f1 + 0.7 + r() * 0.3, s1 + side * 0.55);
        add(cyl(0.05, 0.06, 0.9, 6), 0x2b2b30, T(lx, ly + 0.45, lz));
        add(box(0.26, 0.04, 0.26), 0x2b2b30, T(lx, ly + 0.92, lz)); add(box(0.24, 0.04, 0.24), 0x2b2b30, T(lx, ly + 1.24, lz));
        glow(box(0.2, 0.28, 0.2), 0xffc46b, T(lx, ly + 1.08, lz)); add(cone(0.18, 0.14, 4), 0xf4f7fb, T(lx, ly + 1.33, lz, 0, Math.PI / 4, 0));
        this.addCircle(lx, lz, 0.2);
      }
      this.addCircle(x, z, 0.45);
    }
    if (P.length) { const m = new THREE.Mesh(merge(P), lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))); m.castShadow = m.receiveShadow = true; this.scene.add(m); }
    // the baubles, stars and lantern glass glow at night like the roof bulbs
    if (G.length && this.decoMat) this.scene.add(new THREE.Mesh(merge(G), this.decoMat));
  }

  // ---------------- street lamps -----------------
  buildLamps() {
    for (const road of this.roadSamples) {
      if (road.path) continue;
      let acc = 0, flip = 1;
      road.pts.forEach((p, i) => {
        if (i === 0) return;
        acc += p.distanceTo(road.pts[i - 1]);
        const inV = Math.hypot(p.x, p.z) < VILLAGE_R + 6;
        if (acc < (inV ? 17 : 15)) return; // out past the village too, close enough that the road never goes dark
        const q = road.pts[(i + 1) % road.pts.length], dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1;
        const s = (flip = -flip) * (ROAD_W / 2 + 0.9);
        const x = p.x - dz / L * s, z = p.z + dx / L * s;
        if (this.roadDist(x, z) < ROAD_W / 2 + 0.4 || this.blocked(x, z, 0.6) || this.onPlaza(x, z) || inField(x, z, -1.5)) return;
        if (this.lamps.some(l => Math.hypot(l.x - x, l.z - z) < 9)) return;
        if (Math.abs(x) > BOUND || Math.abs(z) > BOUND) return;
        acc = 0;
        this.lamps.push({ x, z, y: this.heightAt(x, z) });
      });
    }
    // four lamps round the skating lake, outside its fence
    for (const sk of SKATES) for (const k of [0.5, 1.3, 2.1, 2.9, 3.7, 4.5, 5.3, 6.1]) {
      const a = sk.face + k, rr = skateR(sk, a) + 5, x = sk.x + Math.cos(a) * rr, z = sk.z + Math.sin(a) * rr;
      if (Math.abs(x) < BOUND - 6 && Math.abs(z) < BOUND - 6 && this.roadDist(x, z) > ROAD_W / 2 + 1 && !sk.gates.some(g => Math.abs(angDiff(a, g.a)) < 0.25)) this.lamps.push({ x, z, y: this.heightAt(x, z) });
    }
    this.lampMeshes(this.lamps);
  }

  // a street lamp beside each of these spots that has none close by (parked sleighs out in the dark)
  lampsNear(spots, within = 11) {
    const add = [];
    for (const p of spots) {
      if ([...this.lamps].some(l => Math.hypot(l.x - p.x, l.z - p.z) < within)) continue;
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * Math.PI * 2 + 0.4, r = 3.6 + (k % 3) * 0.8, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        if (this.roadDist(x, z) < ROAD_W / 2 + 0.6 || this.blocked(x, z, 0.7) || this.onPlaza(x, z) || onIce(x, z, 1) || this.heightAt(x, z) < 0.6) continue;
        const l = { x, z, y: this.heightAt(x, z) }; this.lamps.push(l); add.push(l); break;
      }
    }
    if (add.length) this.lampMeshes(add);
    return add.length;
  }
  // the meshes for a set of street lamps (more can be added later, e.g. next to a parked sleigh)
  lampMeshes(list) {
    list = list.filter(l => !l.virt); // floodlit spots over the ice have no lamp post of their own
    const n = list.length;
    if (!this.lampKit) {
    const postGeo = merge([part(cyl(0.09, 0.13, 4.4, 8), 0x2d4a3e, T(0, 2.2, 0)), part(cyl(0.22, 0.28, 0.5, 8), 0x2d4a3e, T(0, 0.05, 0)), part(new THREE.TorusGeometry(0.16, 0.04, 5, 10), 0xd8322f, T(0, 3.2, 0, Math.PI / 2))]);
    const headGeo = merge([part(cyl(0.34, 0.2, 0.18, 8), 0x2d4a3e, T(0, 4.45, 0)), part(cone(0.42, 0.42, 8), 0x2d4a3e, T(0, 5.05, 0)), part(cone(0.36, 0.26, 8), 0xf4f7fb, T(0, 5.15, 0)), part(sph(0.07, 6, 4), 0xf2c14e, T(0, 5.32, 0))]);
    const bulbGeo = part(cyl(0.26, 0.2, 0.44, 8), 0xffffff, T(0, 4.75, 0));
    const darkMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }));
    this.bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffc870, emissiveIntensity: 0.2, roughness: 0.4 });
      this.lampKit = { postGeo, headGeo, bulbGeo, darkMat };
    }
    const { postGeo, headGeo, bulbGeo, darkMat } = this.lampKit;
    // about a quarter of the lamps (picked by where they stand, not in any pattern) look as if a child
    // had drawn them: a wobbly striped post in bright colours and a glowing star, sun or moon on top
    const hash = (x, z, k) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.7) * 43758.5453; return v - Math.floor(v); };
    const kids = list.filter(l => !l.plain && hash(l.x, l.z, 0) < 0.25);
    this.kidLamps(kids, hash);
    const plain = list.filter(l => !kids.includes(l)), m = plain.length;
    const post = new THREE.InstancedMesh(postGeo, darkMat, m), head = new THREE.InstancedMesh(headGeo, darkMat, m), bulb = new THREE.InstancedMesh(bulbGeo, this.bulbMat, m);
    if (!this.poolMat) {
    const poolTex = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,220,150,1)'); gr.addColorStop(0.45, 'rgba(255,200,120,0.45)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4 });
    // each pool fades with its lamp: full near the player, easing out toward the edge of the range where
    // lamps actually light the ground (the same fade the lamp light itself uses)
    this.poolMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFocus = LAMP.uFocus; sh.uniforms.uRange = LAMP.uRange;
      sh.vertexShader = 'attribute vec2 lampC; uniform vec2 uFocus; uniform float uRange; varying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = 1.0 - clamp((distance(lampC, uFocus) - uRange * 0.75) / (uRange * 0.25 + 2.0), 0.0, 1.0);');
      sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a *= vFade;');
    };
    this.poolMat.customProgramCacheKey = () => 'pool-fade';
    }
    // each light pool is draped over the ground under its lamp (a flat square would sink into
    // the slope on one side and only half of it would show)
    const G = 6, pPos = [], pUv = [], pIdx = [], pLc = [];
    for (const l of list) {
      const b = pPos.length / 3;
      for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
        const x = l.x + (i / G - 0.5) * 11, z = l.z + (j / G - 0.5) * 11;
        pPos.push(x, this.groundAt(x, z) + 0.07, z); pUv.push(i / G, 1 - j / G); pLc.push(l.x, l.z);
      }
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = b + j * (G + 1) + i; pIdx.push(a, a + G + 1, a + 1, a + 1, a + G + 1, a + G + 2); }
    }
    const poolGeo = new THREE.BufferGeometry();
    poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3)); poolGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pUv, 2)); poolGeo.setAttribute('lampC', new THREE.Float32BufferAttribute(pLc, 2)); poolGeo.setIndex(pIdx);
    const pool = new THREE.Mesh(poolGeo, this.poolMat); pool.frustumCulled = false;
    if (!this.coneMat) {
    const coneTex = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,215,150,0.9)'); gr.addColorStop(1, 'rgba(255,215,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    this.coneMat = new THREE.MeshBasicMaterial({ map: coneTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide });
    }
    const coneGeo = new THREE.CylinderGeometry(0.25, 2.6, 4.4, 16, 1, true); coneGeo.translate(0, 2.3, 0);
    const cones = new THREE.InstancedMesh(coneGeo, this.coneMat, n);
    const o = new THREE.Object3D();
    list.forEach((l, i) => {
      o.position.set(l.x, l.y, l.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix();
      cones.setMatrixAt(i, o.matrix);
      this.addCircle(l.x, l.z, 0.3);
    });
    plain.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.updateMatrix(); post.setMatrixAt(i, o.matrix); head.setMatrixAt(i, o.matrix); bulb.setMatrixAt(i, o.matrix); });
    post.castShadow = head.castShadow = true;
    pool.renderOrder = 2; cones.renderOrder = 3;
    this.scene.add(post, head, bulb, pool, cones);
    (this.nightOnly || (this.nightOnly = [])).push(pool, cones); // not drawn at all by day
  }

  kidLamps(list, hash) {
    if (!list.length) return;
    if (!this.kidGlowMat) {
      this.kidGlowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.25 });
      this.kidGlowMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
      this.kidGlowMat.customProgramCacheKey = () => 'kid-lamp-glow';
      this.kidPostMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    }
    const PAL = [0x3f7fb0, 0xf2b632, 0xe85a8a, 0x4f8a5a, 0x8a5ab0, 0xe8642c], D = [], G = [];
    for (const l of list) {
      const v = Math.floor(hash(l.x, l.z, 1) * 3), c0 = Math.floor(hash(l.x, l.z, 2) * PAL.length), ry = hash(l.x, l.z, 3) * 6.28;
      const M = (x, y, z, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().multiplyMatrices(T(l.x, l.y, l.z, 0, ry, 0), T(x, y, z, rx, 0, rz, s));
      // the post: four stacked bits, each its own colour and leaning its own way, like a hand-drawn line
      D.push(part(cyl(0.3, 0.36, 0.4, 7), PAL[(c0 + 3) % PAL.length], M(0, 0.2, 0)));
      let px = 0, py = 0.4;
      for (let i = 0; i < 4; i++) {
        const lean = (hash(l.x, l.z, 4 + i) - 0.5) * 0.16, hh = 1.0;
        D.push(part(cyl(0.11, 0.13, hh + 0.04, 7), PAL[(c0 + i) % PAL.length], M(px - Math.sin(lean) * hh / 2, py + hh / 2, 0, 0, lean)));
        px -= Math.sin(lean) * hh; py += hh;
      }
      D.push(part(sph(0.16, 8, 6), 0xffffff, M(px, py, 0)));
      const hy = py + 0.55, gold = 0xffd24a;
      if (v === 0) { // a fat star
        for (const r of [0, Math.PI / 2]) G.push(part(starGeo(0.62, 0.3, 0.2), gold, new THREE.Matrix4().multiplyMatrices(M(px, hy, 0), T(0, 0, 0, 0, r, 0))));
      } else if (v === 1) { // a round sun with stubby rays
        G.push(part(sph(0.4, 12, 9), 0xffb347, M(px, hy, 0)));
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; G.push(part(cone(0.1, 0.3, 5), 0xffd24a, new THREE.Matrix4().multiplyMatrices(M(px, hy, 0), T(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0, 0, 0, a - Math.PI / 2)))); }
      } else { // a crescent moon with a little star hanging from its tip
        G.push(part(new THREE.TorusGeometry(0.42, 0.15, 8, 18, Math.PI * 1.25), 0xfff1a8, new THREE.Matrix4().multiplyMatrices(M(px, hy, 0), T(0, 0, 0, 0, 0, -Math.PI * 0.35))));
        G.push(part(starGeo(0.16, 0.07, 0.06), gold, M(px + 0.32, hy - 0.42, 0)));
      }
    }
    const post = new THREE.Mesh(merge(D), this.kidPostMat); post.castShadow = true; this.scene.add(post);
    this.scene.add(new THREE.Mesh(merge(G), this.kidGlowMat));
  }

  // a floodlight tower at (x,z), its two lamps tilted toward angle a's opposite (the middle of what it
  // lights): a wooden pole wound with a red ribbon and warm lights, a big red bow, the heads in headMat
  floodTower(D, DG, x, z, a, headMat) {
    const wood = 0x8a5a36;
    const gy = this.heightAt(x, z), H = 9.5, ry = Math.PI / 2 - a; // the head's back faces away from the ice
    // a wooden pole wound with a red ribbon and a string of warm lights, a big red bow up top
    D.push(part(cyl(0.18, 0.26, H, 8), wood, T(x, gy + H / 2, z)), part(cyl(0.42, 0.52, 0.4, 8), 0x6b4428, T(x, gy + 0.2, z)), part(cyl(0.3, 0.3, 0.12, 8), 0xf7f9fc, T(x, gy + 0.46, z)));
    D.push(part(box(2.2, 0.14, 0.14), wood, T(x, gy + H, z, 0, ry, 0)));
    for (let q = 0; q < 46; q++) { const t = q / 46, aa = t * Math.PI * 2 * 5, yy = gy + 0.9 + t * (H - 2.2), rp = 0.27 - t * 0.07;
      D.push(part(box(0.2, 0.12, 0.06), 0xd8202a, T(x + Math.cos(aa) * rp, yy, z + Math.sin(aa) * rp, 0, -aa, 0.5)));
      DG.push(part(sph(0.075, 6, 4), q % 2 ? 0xfff1c9 : 0xffd25a, T(x + Math.cos(aa + Math.PI) * (rp + 0.03), yy + 0.12, z + Math.sin(aa + Math.PI) * (rp + 0.03)))); }
    { const bx = x - Math.cos(a) * 0.22, bz = z - Math.sin(a) * 0.22, by = gy + H - 0.9, Bm = (m) => new THREE.Matrix4().multiplyMatrices(T(bx, by, bz, 0, ry + Math.PI, 0, 1.5), m);
      DG.push(part(sph(0.22, 8, 6), 0xd8202a, Bm(T(-0.28, 0.08, 0, 0, 0, 0.5, 1.4, 0.8, 0.6))), part(sph(0.22, 8, 6), 0xd8202a, Bm(T(0.28, 0.08, 0, 0, 0, -0.5, 1.4, 0.8, 0.6))), part(sph(0.12, 8, 6), 0xb5151f, Bm(T(0, 0.05, 0))),
        part(box(0.12, 0.6, 0.05), 0xd8202a, Bm(T(-0.13, -0.28, 0, 0, 0, -0.25))), part(box(0.12, 0.6, 0.05), 0xd8202a, Bm(T(0.13, -0.28, 0, 0, 0, 0.25)))); }
    for (const sx of [-0.7, 0.7]) { // two lamp heads on a cross-bar, tilted down toward the ice
      const hx = x - Math.sin(a) * sx, hz = z + Math.cos(a) * sx, M2 = T(hx, gy + H + 0.15, hz, 0, Math.PI / 2 - a, 0);
      const tilt = new THREE.Matrix4().multiplyMatrices(M2, T(0, 0, 0, 0.75, 0, 0));
      const back = part(box(0.75, 0.55, 0.35), wood, null); back.applyMatrix4(tilt); D.push(back);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), headMat);
      face.applyMatrix4(new THREE.Matrix4().multiplyMatrices(tilt, T(0, 0, -0.18, 0, Math.PI, 0))); this.scene.add(face);
    }
    this.addCircle(x, z, 0.4);
  }

  // the snowfield: open, level snow with nothing on it, ringed by floodlight towers
  // (like the rinks') whose light stays on over the whole field while the player is on or near it
  buildSnowField() {
    const F = FIELD, D = [], DG = [];
    // its shore, walking out from the middle in each direction
    const edge = (a) => { let r = 2; while (r < 80 && inField(F.x + Math.cos(a) * r, F.z + Math.sin(a) * r)) r += 0.5; return r; };
    let far = 0;
    for (let i = 0; i < 48; i++) far = Math.max(far, edge(i / 48 * Math.PI * 2));
    F.r = far;
    F.headMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 0.1 });
    const n = 9, towers = [];
    for (let i = 0; i < n; i++) {
      // just past the shore, clear of the road and of the other towers; nudged round if not
      // (past the road that runs round it, if there is no room this side of it)
      let done = false;
      for (let t = 0; t < 12 && !done; t++) {
        const a = (i + 0.5) / n * Math.PI * 2 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.07, e = edge(a);
        for (let dr = 1.5; dr < 16 && !done; dr += 0.5) {
          const r = e + dr, x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r;
          if (Math.abs(x) > BOUND - 6 || Math.abs(z) > BOUND - 6 || this.roadDist(x, z) < ROAD_W / 2 + 1 || this.blocked(x, z, 1.2) || inField(x, z, 0.5)) continue;
          if (towers.some(o => Math.hypot(o.x - x, o.z - z) < 12)) break;
          this.floodTower(D, DG, x, z, a, F.headMat); towers.push({ x, z }); done = true;
        }
      }
    }
    this.fieldTowers = towers;
    this.scene.add(new THREE.Mesh(merge(D), lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }))));
    if (DG.length) this.scene.add(new THREE.Mesh(merge(DG), this.rinkMat));
    // soft lamp points a few metres over the snow, spread across the whole field
    const pts = [];
    for (let gx = -F.r; gx <= F.r; gx += 12) for (let gz = -F.r; gz <= F.r; gz += 12) {
      const x = F.x + gx + ((gz / 12) % 2 ? 6 : 0), z = F.z + gz;
      if (inField(x, z, -6)) pts.push({ x, z });
    }
    pts.sort((p, q) => Math.hypot(p.x - F.x, p.z - F.z) - Math.hypot(q.x - F.x, q.z - F.z));
    for (const p of pts.slice(0, 8)) this.lamps.push({ x: p.x, z: p.z, y: F.y + 2.2, virt: true, rink: F }); // high up, so the light spreads evenly instead of glaring
    this.fieldLights = pts.length;
  }

  // the frozen skating lake: ice sheet, a fence round it with an entrance and an exit (an arch with a
  // sign over each), and the posts and rails as colliders so nobody walks through the fence
  buildSkateLake(k) {
    const { x: cx, z: cz } = k, y = k.y + 0.06, n = 128;
    const shape = new THREE.Shape();
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = skateR(k, a); const px = Math.cos(a) * r, pz = Math.sin(a) * r; i ? shape.lineTo(px, -pz) : shape.moveTo(px, -pz); }
    const iceGeo = new THREE.ShapeGeometry(shape, 2); iceGeo.rotateX(-Math.PI / 2);
    const iceTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#d6ecf6'; g.fillRect(0, 0, w, h);
      const r = mulberry32(17); g.lineCap = 'round';
      for (let i = 0; i < 90; i++) { // faint skate scratches
        g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.35})`; g.lineWidth = 0.6 + r() * 1.2;
        const x0 = r() * w, y0 = r() * h, a = r() * Math.PI, L = 20 + r() * 70;
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.cos(a) * L * 0.5 + (r() - 0.5) * 20, y0 + Math.sin(a) * L * 0.5 + (r() - 0.5) * 20, x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
      }
    });
    iceTex.wrapS = iceTex.wrapT = THREE.RepeatWrapping; iceTex.repeat.set(0.08, 0.08);
    iceTex.minFilter = THREE.LinearMipmapLinearFilter; iceTex.anisotropy = 4;
    const iceMat = lampify(new THREE.MeshStandardMaterial({ map: iceTex, color: 0xeaf6ff, roughness: 0.28, metalness: 0.05, emissive: 0x13283a, emissiveIntensity: 0.25 }));
    (this.iceMats = this.iceMats || []).push(iceMat);
    const ice = new THREE.Mesh(iceGeo, iceMat);
    ice.position.set(cx, y, cz); ice.receiveShadow = true; this.scene.add(ice);
    // a soft white rim where ice meets snow
    const rimPts = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = skateR(k, a) + 0.15; rimPts.push(new THREE.Vector3(cx + Math.cos(a) * r, y + 0.04, cz + Math.sin(a) * r)); }
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), n, 0.22, 5, true), lampify(new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9 })));
    this.scene.add(rim);
    // fence: posts round the shore, gaps of about 3.4 m at the two gates
    const P = [], wood = 0x8a5a36, dark = 0x6e4a2a, snow = 0xf4f7fb, N = 120, out = 2.3;
    const gateHalf = (a) => 1.7 / (skateR(k, a) + out);
    const inGate = (a) => k.gates.some(g => Math.abs(angDiff(a, g.a)) < gateHalf(g.a));
    const posts = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      if (inGate(a)) { posts.push(null); continue; }
      const r = skateR(k, a) + out, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      posts.push({ x, z, y: this.heightAt(x, z) });
    }
    // each gate is edged exactly by a post on either side
    for (const g of k.gates) for (const sgn of [-1, 1]) {
      const a = g.a + sgn * gateHalf(g.a), r = skateR(k, a) + out;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      let best = -1, bd = 1e9; posts.forEach((q, i) => { if (!q) return; const d = Math.abs(angDiff(i / N * Math.PI * 2, a)); if (d < bd) { bd = d; best = i; } });
      if (best >= 0 && bd < 0.08) posts[best] = { x, z, y: this.heightAt(x, z) };
    }
    this.fence = this.fence || [];
    for (let i = 0; i < N; i++) {
      const a = posts[i], b = posts[(i + 1) % N];
      if (a) { P.push(part(box(0.22, 1.3, 0.22), dark, T(a.x, a.y + 0.6, a.z)), part(box(0.28, 0.1, 0.28), snow, T(a.x, a.y + 1.3, a.z))); this.addCircle(a.x, a.z, 0.25); }
      if (!a || !b) continue;
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      if (len > 3) continue;
      const h = Math.atan2(-dz, dx), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2, tilt = Math.atan2(b.y - a.y, len);
      for (const ry of [0.45, 0.95]) P.push(part(box(len + 0.1, 0.12, 0.08), wood, T(mx, my + ry, mz, 0, h, tilt)));
      P.push(part(box(len + 0.1, 0.05, 0.12), snow, T(mx, my + 1.02, mz, 0, h, tilt)));
      this.addOBox(mx, mz, h, len / 2, 0.22);
      this.fence.push([a.x, a.z, b.x, b.z]);
    }
    // the rink's own look, unlike the houses' coloured bulbs: icy white-and-blue icicle lights hanging
    // from the top rail, a glowing snowflake on every sixth post, and a big tree in the middle of the ice
    if (!this.rinkMat) {
      this.rinkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.2 });
      this.rinkMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
      this.rinkMat.customProgramCacheKey = () => 'rink-glow';
    }
    const G = [], ICE = [0xffffff, 0xbfeeff, 0x7fd4ff], rr = mulberry32(Math.round(cx * 7 + cz));
    for (let i = 0; i < N; i++) {
      const a = posts[i], b = posts[(i + 1) % N];
      if (a && i % 6 === 0) { // a snowflake on a short stick, facing out from the ice
        const ang = i / N * Math.PI * 2, ry = Math.PI / 2 - ang, y0 = a.y + 1.95;
        P.push(part(cyl(0.04, 0.04, 0.6, 5), 0xdfe8f2, T(a.x, a.y + 1.6, a.z)));
        for (let q = 0; q < 3; q++) {
          G.push(part(box(0.95, 0.07, 0.07), 0xcff3ff, new THREE.Matrix4().multiplyMatrices(T(a.x, y0, a.z, 0, ry, 0), T(0, 0, 0, 0, 0, q * Math.PI / 3))));
          for (const sg of [-1, 1]) for (const tw of [-1, 1]) G.push(part(box(0.22, 0.05, 0.05), 0xffffff, new THREE.Matrix4().multiplyMatrices(T(a.x, y0, a.z, 0, ry, 0), new THREE.Matrix4().multiplyMatrices(T(0, 0, 0, 0, 0, q * Math.PI / 3), T(sg * 0.3, 0, 0, 0, 0, tw * 0.75)))));
        }
        G.push(part(sph(0.09, 8, 6), 0x9fe2ff, T(a.x, y0, a.z)));
      }
      if (!a || !b) continue;
      const L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 3) continue;
      const n = Math.max(2, Math.round(L / 0.3));
      for (let q = 0; q < n; q++) { // icicle drops of mixed lengths under the snowy top rail
        const t = (q + 0.5) / n, len = 0.12 + rr() * 0.38, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t + 1.0;
        G.push(part(cyl(0.045, 0.008, len, 4), ICE[q % 3], T(x, y - len / 2, z)));
      }
    }
    // the tree: snowy tiers, silver, ice-blue and gold baubles, a spiral of white lights and a gold star
    { const TP = [], s = k.r / 21, H = 9.5 * s, Rb = 3.0 * s, y0 = y + 0.35, tiers = 6;
      TP.push(part(cyl(Rb + 1.3, Rb + 1.7, 0.4, 24), 0xf4f7fb, T(cx, y + 0.18, cz)));
      TP.push(part(cyl(0.35 * s, 0.45 * s, 1.4, 8), 0x5b3a22, T(cx, y0 + 0.6, cz)));
      for (let i = 0; i < tiers; i++) {
        const t0 = i / tiers, rad = Rb * (1 - t0 * 0.82), h = H * 0.3, yb = y0 + 0.9 + t0 * (H - h - 0.6);
        TP.push(part(cone(rad, h, 12), i % 2 ? 0x24683f : 0x1f5a3a, T(cx, yb + h / 2, cz, 0, i * 0.4, 0)));
        TP.push(part(cone(rad * 0.45, h * 0.42, 12), 0xf4f7fb, T(cx, yb + h - h * 0.21 + 0.02, cz, 0, i * 0.4, 0)));
        const nb = Math.round(5 + rad * 3);
        for (let q = 0; q < nb; q++) { const aa = q / nb * Math.PI * 2 + i * 0.7, rb = rad * 0.92;
          G.push(part(sph(0.16 * s + 0.04, 8, 6), [0xdfe8f2, 0x7fd4ff, 0xffd25a, 0x3a6bff, 0xb58cff][(q + i) % 5], T(cx + Math.cos(aa) * rb, yb + 0.12, cz + Math.sin(aa) * rb))); }
      }
      const hT = H * 0.3, top = y0 + 0.9 + (tiers - 1) / tiers * (H - hT - 0.6) + hT, base = y0 + 1.1, turns = 5, M = 140;
      for (let q = 0; q < M; q++) { const t = q / M, aa = t * turns * Math.PI * 2, ht = base + t * (top - base - 1.0 * s), rad = Rb * (1 - (ht - base) / (top - base)) * 0.9 + 0.1;
        G.push(part(sph(0.07 + 0.03 * s, 6, 4), q % 4 ? 0xfff3d6 : 0x9fe2ff, T(cx + Math.cos(aa) * rad, ht, cz + Math.sin(aa) * rad))); }
      const st = new THREE.Shape(); for (let q = 0; q <= 10; q++) { const aa = q / 10 * Math.PI * 2 + Math.PI / 2, r0 = q % 2 ? 0.32 : 0.8; q ? st.lineTo(Math.cos(aa) * r0 * s, Math.sin(aa) * r0 * s) : st.moveTo(Math.cos(aa) * r0 * s, Math.sin(aa) * r0 * s); }
      const sg = new THREE.ExtrudeGeometry(st, { depth: 0.18, bevelEnabled: false }); sg.translate(0, 0, -0.09);
      for (const ry of [0, Math.PI / 2]) G.push(part(sg, 0xffd84a, T(cx, top + 0.45 * s, cz, 0, ry, 0)));
      // presents round its foot
      const PR = [[0xd8322f, 0xffffff], [0x2a7bd8, 0xffd25a], [0xffffff, 0xd8322f], [0x7a4fd0, 0xbfeeff], [0x1f8a5a, 0xffd25a], [0xf2b7c6, 0xffffff]];
      for (let q = 0; q < 8; q++) { const aa = q / 8 * Math.PI * 2 + 0.3, d = Rb + 0.45, w = 0.95 + rr() * 0.45, h = 0.8 + rr() * 0.5, [c1, c2] = PR[q % PR.length], px = cx + Math.cos(aa) * d, pz = cz + Math.sin(aa) * d, ry = -aa + rr();
        TP.push(part(box(w, h, w), c1, T(px, y + 0.38 + h / 2, pz, 0, ry, 0)), part(box(w + 0.02, h + 0.02, 0.16), c2, T(px, y + 0.38 + h / 2, pz, 0, ry, 0)), part(box(0.16, h + 0.02, w + 0.02), c2, T(px, y + 0.38 + h / 2, pz, 0, ry, 0)),
          part(sph(0.13, 8, 6), c2, T(px, y + 0.38 + h + 0.1, pz, 0, ry, 0, 1.6, 0.8, 0.8)), part(sph(0.13, 8, 6), c2, T(px, y + 0.38 + h + 0.1, pz, 0, ry + Math.PI / 2, 0, 1.6, 0.8, 0.8))); }
      if (!this.rinkTreeMat) {
        this.rinkTreeMat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0 }));
        const ob = this.rinkTreeMat.onBeforeCompile;
        this.rinkTreeMat.onBeforeCompile = (sh, r) => { if (ob) ob(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
        const ok = this.rinkTreeMat.customProgramCacheKey; this.rinkTreeMat.customProgramCacheKey = () => (ok ? ok() : '') + '-rinktree';
      }
      const tm = new THREE.Mesh(merge(TP), this.rinkTreeMat); tm.castShadow = tm.receiveShadow = true; this.scene.add(tm);
      this.addCircle(cx, cz, Rb + 1.5);
      (this.rinkTrees = this.rinkTrees || []).push({ x: cx, z: cz, r: Rb + 1.5 });
    }
    if (G.length) this.scene.add(new THREE.Mesh(merge(G), this.rinkMat));
    // floodlights: tall towers just outside the fence, their lamps tilted down at the ice, so the rink
    // and its skaters are well lit at night. The light itself comes from soft lamp points held a few
    // metres over the ice (the centre and a ring round it), which the street-lamp shader picks up.
    { const D = [], DG = [], tw = 0x2b3440, wood = 0x8a5a36, n = k.r > 24 ? 5 : 4;
      k.headMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 0.1 }); // its own, so each rink's floodlights switch on alone
      for (let i = 0; i < n; i++) {
        let a = k.face + Math.PI / n + i / n * Math.PI * 2;
        for (let tries = 0; tries < 8 && k.gates.some(g => Math.abs(angDiff(a, g.a)) < 0.3); tries++) a += 0.12;
        const r = skateR(k, a) + 3.6, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (Math.abs(x) > BOUND - 5 || Math.abs(z) > BOUND - 5 || this.roadDist(x, z) < ROAD_W / 2 + 0.8) continue;
        this.floodTower(D, DG, x, z, a, k.headMat);
        this.addCircle(x, z, 0.4);
      }
      this.scene.add(new THREE.Mesh(merge(D), lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }))));
      if (DG.length) this.scene.add(new THREE.Mesh(merge(DG), this.rinkMat)); // the lights and bows glow at night
      const ly = k.y - 1.3, ring = k.r > 24 ? 8 : 6, rr2 = k.r * 0.58;
      this.lamps.push({ x: cx, z: cz + Math.min(5, k.r * 0.2), y: ly, virt: true, rink: k });
      for (let i = 0; i < ring; i++) { const a = i / ring * Math.PI * 2 + 0.3; this.lamps.push({ x: cx + Math.cos(a) * rr2, z: cz + Math.sin(a) * rr2, y: ly, virt: true, rink: k }); }
    }
    // a pair of street lamps either side of the footpath just outside a gate that has no road of its own
    for (const g of k.gates) if (g.lanterns) {
      const add = [];
      for (const sg of [-1, 1]) { const r = skateR(k, g.a) + out + 3.2, a = g.a + sg * 3.1 / r, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const l = { x, z, y: this.heightAt(x, z) }; this.lamps.push(l); add.push(l); this.addCircle(x, z, 0.3); }
      this.lampMeshes(add);
    }
    // an arch over each gate with its sign
    for (const g of k.gates) {
      const r = skateR(k, g.a) + out, gx = cx + Math.cos(g.a) * r, gz = cz + Math.sin(g.a) * r, gy = this.heightAt(gx, gz);
      const tx = -Math.sin(g.a), tz = Math.cos(g.a), hw = 1.95, rot = Math.atan2(-tz, tx);
      for (const sg of [-1, 1]) P.push(part(box(0.28, 4.3, 0.28), dark, T(gx + tx * hw * sg, gy + 2.15, gz + tz * hw * sg)), part(box(0.34, 0.12, 0.34), snow, T(gx + tx * hw * sg, gy + 4.34, gz + tz * hw * sg)));
      P.push(part(box(hw * 2 + 0.5, 0.22, 0.26), wood, T(gx, gy + 4.2, gz, 0, rot, 0)), part(box(hw * 2 + 0.55, 0.08, 0.3), snow, T(gx, gy + 4.35, gz, 0, rot, 0)));
      const sign = canvasTex(256, 96, (c, w, h) => {
        c.fillStyle = g.label === '입구' ? '#1f5e45' : '#d8322f'; c.beginPath(); c.roundRect ? c.roundRect(4, 4, w - 8, h - 8, 18) : c.rect(4, 4, w - 8, h - 8); c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke();
        c.fillStyle = '#fff'; c.font = '56px Jua, "Apple SD Gothic Neo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(g.label, w / 2, h / 2 + 3);
      });
      // one board facing out and one facing in, so the sign reads the right way round from both sides
      const signMat = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.7, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.25 });
      for (const [ry, off] of [[rot + Math.PI, 0.03], [rot, -0.03]]) {
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), signMat);
        sm.position.set(gx + Math.cos(g.a) * off, gy + 3.6, gz + Math.sin(g.a) * off); sm.rotation.y = ry; this.scene.add(sm);
      }
      this.addCircle(gx + tx * hw, gz + tz * hw, 0.3); this.addCircle(gx - tx * hw, gz - tz * hw, 0.3);
    }
    const m = new THREE.Mesh(merge(P), lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
    m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }

  // Is (x,z) somewhere the character can walk to? Dry land inside the bound, clear of colliders.
  reachable(x, z, clear = 1) {
    if (Math.abs(x) > BOUND - 8 || Math.abs(z) > BOUND - 8) return false;
    if (onIce(x, z, 7)) return false; // keep the skating lake's shore and gates clear
    if (inField(x, z, 3)) return false; // and the snowfield empty
    const h = this.heightAt(x, z);
    if (h < 0.6 || h > 30) return false;
    if (this.heightAt(x + 2, z) < 0.3 || this.heightAt(x - 2, z) < 0.3 || this.heightAt(x, z + 2) < 0.3 || this.heightAt(x, z - 2) < 0.3) return false;
    return !this.blocked(x, z, clear);
  }
  // well inside the open world: nothing to pick up or ride is put near the edge, where the
  // ground starts climbing into the boundary mountains
  awayFromEdge(x, z, margin = 22) { return Math.max(Math.abs(x), Math.abs(z)) < BOUND - margin && wallT(x, z) < 0.002; }
  // a random reachable spot; opts: clear, offRoad, avoid (array of {x,z}), gap, minR/maxR from centre
  randomSpot(opts = {}) {
    const { clear = 2, offRoad = false, avoid = [], gap = 0, plaza = false, minR = 0, maxR = 1e9 } = opts;
    for (let k = 0; k < 4000; k++) {
      const x = (Math.random() - 0.5) * 2 * (BOUND - 8), z = (Math.random() - 0.5) * 2 * (BOUND - 8);
      const rc = Math.hypot(x, z); if (rc < minR || rc > maxR) continue;
      if (!this.reachable(x, z, clear) || !this.awayFromEdge(x, z)) continue;
      if (!plaza && this.onPlaza(x, z)) continue;
      if (offRoad && this.roadDist(x, z) < ROAD_W / 2 + clear + 1) continue;
      if (gap && avoid.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap)) continue;
      return { x, z, y: this.walkHeight(x, z) };
    }
    return null;
  }
  // snowmen stand somewhere new every visit (always on ground the player can reach)
  buildSnowmen() {
    const n = 10, made = [];
    // two near the plaza so a first-time player meets one soon, the rest anywhere
    for (let i = 0; i < n; i++) {
      let s = null;
      if (i < 2) for (let k = 0; k < 300 && !s; k++) { const a = Math.random() * Math.PI * 2, r = PLAZA_R + 6 + Math.random() * 40; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (this.reachable(x, z, 2.2) && this.roadDist(x, z) > ROAD_W / 2 + 2 && !made.some(o => Math.hypot(o.x - x, o.z - z) < 20)) s = { x, z }; }
      if (!s) s = this.randomSpot({ clear: 2.2, offRoad: true, avoid: made, gap: 26 });
      if (!s) continue;
      made.push(s);
      this.snowman(s.x, s.z, Math.random() * Math.PI * 2, Math.floor(Math.random() * 6));
    }
  }

  buildSmoke() {
    const per = 4, n = this.chimneys.length * per;
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 7, 5), new THREE.MeshLambertMaterial({ color: 0xe9eef4, transparent: true, opacity: 0.55, depthWrite: false }), Math.max(1, n));
    m.frustumCulled = false; this.scene.add(m);
    this.smoke = { m, per, o: new THREE.Object3D() };
  }

  // the ground the character stands on
  walkHeight(x, z) {
    return this.groundAt(x, z);
  }

  // a free, dry spot near (x,z)
  openSpot(x, z, clear = 3, offRoad = false) {
    for (let rad = 0; rad < 60; rad += 1.5) for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a / 16 * Math.PI * 2) * rad, pz = z + Math.sin(a / 16 * Math.PI * 2) * rad;
      if (this.heightAt(px, pz) > 0.8 && !this.blocked(px, pz, clear) && !this.onPlaza(px, pz) && (!offRoad || this.roadDist(px, pz) > clear + 3.5)) return new THREE.Vector3(px, this.walkHeight(px, pz), pz);
    }
    return new THREE.Vector3(x, this.walkHeight(x, z), z);
  }

  update(dt, t, night) {
    this.updateFire(dt, t, night);
    this.updateCarousel(dt, t, night);
    if (this.plazaGlowMat) this.plazaGlowMat.emissiveIntensity = night * (1.3 + Math.sin(t * 1.6) * 0.15);
    if (this.iceMats) for (const m of this.iceMats) { m.emissive.setHex(0x13283a).lerp(this._iceN || (this._iceN = new THREE.Color(0x5d8fc0)), night); m.emissiveIntensity = 0.25 + night * 0.75; }
    this.windowMat.emissiveIntensity = night * 1.6;
    // roof lights: a gentle twinkle at night
    if (this.glowMat) this.glowMat.emissiveIntensity = night * 0.62;
    if (this.rinkTreeMat) this.rinkTreeMat.emissiveIntensity = night * 0.45;
    if (this.plazaDecoMat) this.plazaDecoMat.emissiveIntensity = 0.15 + night * (1.1 + Math.sin(t * 1.8) * 0.15);
    for (const k of [...SKATES, FIELD]) if (k.headMat) k.headMat.emissiveIntensity = 0.1 + night * 2.2; // the floodlights burn all night
    if (this.rinkMat) this.rinkMat.emissiveIntensity = 0.2 + night * (1.25 + Math.sin(t * 1.3) * 0.25);
    if (this.decoMat) this.decoMat.emissiveIntensity = 0.15 + night * (1.15 + Math.sin(t * 2.2) * 0.2);
    if (this.snowGlow) this.snowGlow.value = night * 0.42;
    this.bulbMat.emissiveIntensity = 0.2 + night * 3.5;
    if (this.kidGlowMat) this.kidGlowMat.emissiveIntensity = 0.3 + night * 1.6;
    this.poolMat.opacity = night * 0.85;
    this.coneMat.opacity = night * 0.16;
    if (this.nightOnly) for (const m of this.nightOnly) m.visible = night > 0.02;
    // snowmen wave back
    for (const s of this.snowmen) {
      const d = Math.atan2(Math.sin(s.face - s.holder.rotation.y), Math.cos(s.face - s.holder.rotation.y));
      if (Math.abs(d) > 0.002) s.holder.rotation.y += d * Math.min(1, dt * 6);
      if (s.wave > 0) { s.wave -= dt; s.pivot.rotation.z = 1.0 + Math.sin(t * 11) * 0.45; }
      else s.pivot.rotation.z += ((s.rest ?? -0.5) - s.pivot.rotation.z) * Math.min(1, dt * 5);
    }
    // smoke: puffs rise, drift with the wind and shrink away
    const S = this.smoke, o = S.o;
    this.chimneys.forEach((c, ci) => {
      for (let k = 0; k < S.per; k++) {
        const ph = ((t * 0.22 + k / S.per + ci * 0.137) % 1);
        o.position.set(c.x + ph * 2.2 + Math.sin(t + ci + k) * 0.2, c.y + ph * 4.5, c.z + ph * 0.8);
        o.scale.setScalar((0.5 + ph * 1.6) * (1 - ph * ph));
        o.updateMatrix(); S.m.setMatrixAt(ci * S.per + k, o.matrix);
      }
    });
    S.m.instanceMatrix.needsUpdate = true;
  }
}
