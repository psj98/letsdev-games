// The look of every fish in the lake, as a small 3D model (the catch swinging on the line) and as a
// side-view picture for the fish log. Each kind has its own shape, colours and markings.
import * as THREE from 'three';
import { part, merge, T } from './geo.js';

// L length, H height, W width (metres, before the catch's own size); back / side / belly colours;
// band: a stripe along the side [colour, height (-1 belly .. 1 back), half-width]; spots: [colour, how many, where];
// tail: 'fork' | 'square'; jaw: the hooked snout of a big salmon; glow / metal: how it shines
export const LOOK = {
  smelt:   { L: 0.42, H: 0.1,  W: 0.06,  back: 0x7f98ab, side: 0xd7e2ea, belly: 0xf4f8fb, band: [0xa9bfd6, 0.05, 0.12], tail: 'fork', fin: 0xc6d4de },
  trout:   { L: 0.4,  H: 0.14, W: 0.08,  back: 0x55693a, side: 0xa8a46a, belly: 0xf3e8c6, spots: [0x2a3020, 46, 0.0], tail: 'square', fin: 0x7f8a52 },
  salmon:  { L: 0.46, H: 0.17, W: 0.1,   back: 0x5b3a44, side: 0xe0644f, belly: 0xf7dccb, spots: [0x3a2228, 18, 0.45], tail: 'fork', fin: 0x8a4a46, jaw: true },
  rainbow: { L: 0.42, H: 0.15, W: 0.085, back: 0x667f58, side: 0xc9d3c2, belly: 0xf7f1ea, band: [0xe46f9c, 0.0, 0.26], spots: [0x26281f, 60, -0.3], tail: 'square', fin: 0xb07a8c },
  moon:    { L: 0.42, H: 0.15, W: 0.085, back: 0x56649e, side: 0xb4c2ec, belly: 0xeef2ff, band: [0xc8d6ff, 0.1, 0.1], specks: [0xffffff, 26], tail: 'fork', fin: 0xa9bcff, glow: 0x1c2454 },
  gold:    { L: 0.36, H: 0.1,  W: 0.065, back: 0xd89a1c, side: 0xf2c14e, belly: 0xffeaa6, band: [0xfff1b8, 0.05, 0.1], specks: [0xfffbe6, 16], tail: 'fork', fin: 0xf6d27a, metal: true },
};

// a little random that is the same every time for a kind, so its spots never move
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const C = (h) => new THREE.Color(h);

// built along x (head at +x), back up (+y), sides at ±z
function bodyGeo(o, seed) {
  const g = new THREE.SphereGeometry(1, 40, 24).toNonIndexed(), p = g.attributes.position, n = p.count;
  const col = new Float32Array(n * 3), back = C(o.back), side = C(o.side), belly = C(o.belly), tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // colour by height on the side: dark back, the side colour, a pale belly, with any stripe on top
    const v = y;
    if (v > 0.25) tmp.copy(side).lerp(back, Math.min(1, (v - 0.25) / 0.45));
    else if (v > -0.35) tmp.copy(side);
    else tmp.copy(side).lerp(belly, Math.min(1, (-0.35 - v) / 0.3));
    if (o.band && Math.abs(v - o.band[1]) < o.band[2] && x < 0.82) tmp.lerp(C(o.band[0]), o.band[2] > 0.2 ? 0.85 : 0.65);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
    // the tail end narrows, the head is a touch blunt, and the belly is fuller than the back
    const k = x < 0 ? 1 - 0.55 * Math.pow(-x, 1.4) : 1 - 0.12 * Math.pow(x, 3);
    y *= k * (y < 0 ? 1.08 : 1); z *= k;
    p.setXYZ(i, x * o.L / 2, y * o.H / 2, z * o.W / 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
const flat = (pts) => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) s.lineTo(q[0], q[1]); return new THREE.ShapeGeometry(s); };

// each kind is built once; every rod that pulls one up (the player's, the villagers') gets a copy sharing its geometry and materials
const FISH_CACHE = {};
export function buildFish(id) { return (FISH_CACHE[id] || (FISH_CACHE[id] = makeFish(id))).clone(); }
function makeFish(id) {
  const o = LOOK[id] || LOOK.smelt, P = [], L = o.L, H = o.H, W = o.W, seed = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991 + 1;
  P.push(part(bodyGeo(o, seed)));
  // spots: little dark dots set on the skin of both sides (more over the back, fewer low down)
  if (o.spots) { const r = rnd(seed + 11);
    for (let i = 0; i < o.spots[1]; i++) {
      const x = -0.82 + r() * 1.45, y = Math.max(-0.55, Math.min(0.85, o.spots[2] + (r() - 0.25) * 1.2)), zn = Math.sqrt(Math.max(0, 1 - x * x - y * y)); if (zn < 0.2) continue;
      const k = x < 0 ? 1 - 0.55 * Math.pow(-x, 1.4) : 1 - 0.12 * Math.pow(x, 3), rr = H * (0.03 + r() * 0.03), side = r() < 0.5 ? -1 : 1;
      P.push(part(new THREE.SphereGeometry(1, 6, 4), o.spots[0], T(x * L / 2, y * k * (y < 0 ? 1.08 : 1) * H / 2, side * (zn * k * W / 2 + rr * 0.05), 0, 0, 0, rr, rr, rr * 0.45)));
    } }
  // tail: a forked V, or a broad square-ended fan
  const tx = -L / 2 * 0.86, t = H * 0.62;
  P.push(part(o.tail === 'fork' ? flat([[tx + 0.03, 0], [tx - t * 0.95, t], [tx - t * 0.55, 0], [tx - t * 0.95, -t]]) : flat([[tx + 0.03, 0], [tx - t * 0.8, t * 0.9], [tx - t * 0.92, 0], [tx - t * 0.8, -t * 0.9]]), o.fin));
  // fins: one on the back, a small one under the tail end, and one behind each gill
  P.push(part(flat([[-L * 0.08, H * 0.44], [L * 0.02, H * 0.82], [L * 0.1, H * 0.42]]), o.fin));
  if (id === 'salmon' || id === 'trout' || id === 'rainbow') P.push(part(flat([[-L * 0.3, H * 0.28], [-L * 0.27, H * 0.44], [-L * 0.24, H * 0.25]]), o.back)); // the little fat fin
  P.push(part(flat([[-L * 0.26, -H * 0.34], [-L * 0.2, -H * 0.62], [-L * 0.14, -H * 0.36]]), o.fin));
  for (const s of [-1, 1]) P.push(part(new THREE.SphereGeometry(1, 8, 5), o.fin, T(L * 0.2, -H * 0.15, s * W * 0.48, 0, 0, -0.5, H * 0.2, H * 0.06, H * 0.03)));
  // gill line, eyes (a white with a dark pupil), and the big salmon's hooked jaw
  for (const s of [-1, 1]) {
    P.push(part(new THREE.TorusGeometry(H * 0.36, H * 0.018, 4, 10, 1.6), o.back, T(L * 0.27, 0, s * W * 0.43, 0, 0, -0.8)));
    P.push(part(new THREE.SphereGeometry(H * 0.13, 10, 8), 0xffffff, T(L * 0.36, H * 0.1, s * W * 0.33)));
    P.push(part(new THREE.SphereGeometry(H * 0.085, 8, 6), 0x141a20, T(L * 0.375, H * 0.1, s * W * 0.43)));
  }
  if (o.jaw) P.push(part(new THREE.SphereGeometry(1, 8, 6), o.back, T(L * 0.47, -H * 0.12, 0, 0, 0, -0.7, H * 0.16, H * 0.07, W * 0.3)));
  // the glowing and golden ones sparkle: little bright specks over the body
  if (o.specks) { const r = rnd(seed + 3);
    for (let i = 0; i < o.specks[1]; i++) { const x = (r() - 0.55) * L * 0.8, a = (r() - 0.5) * 2.4, k = 1 - Math.abs(x) / (L * 0.55);
      P.push(part(new THREE.OctahedronGeometry(H * (0.035 + r() * 0.03)), o.specks[0], T(x, Math.sin(a) * H * 0.5 * k, (r() < 0.5 ? -1 : 1) * Math.cos(a) * W * 0.5 * k))); } }
  const mat = o.metal ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.32, emissive: 0x5a3a00, side: THREE.DoubleSide })
    : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: o.glow || 0x000000 });
  const mesh = new THREE.Mesh(merge(P), mat);
  // turned to hang from the line like the old one: head down (-y), back towards +z, sides at ±x
  mesh.matrixAutoUpdate = false; mesh.matrix.makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
  const g = new THREE.Group(); g.add(mesh); return g;
}

// a red bauble (a tree decoration snagged on the line)
export function buildBauble() {
  const mesh = new THREE.Mesh(merge([part(new THREE.SphereGeometry(0.1, 14, 10), 0xd8322f), part(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8), 0xe8c060, T(0, 0.1, 0)), part(new THREE.TorusGeometry(0.02, 0.006, 4, 8), 0xe8c060, T(0, 0.13, 0))]),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.35 }));
  mesh.rotation.x = Math.PI; const g = new THREE.Group(); g.add(mesh); return g;
}

// the fish log picture: a side view, head to the left; grey: just the shadow of one not caught yet
const hx = (c) => '#' + c.toString(16).padStart(6, '0');
let svgN = 0;
export function fishSVG(id, grey) {
  const o = LOOK[id] || LOOK.smelt, h = Math.round(o.H / 0.15 * 11.5 * 10) / 10, cy = 22, r = rnd([...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991 + 1);
  const len = o.L / 0.42, x0 = 38 - 26 * len, x1 = 38 + 18 * len; // nose and tail root
  const col = (c) => grey ? '#c3ccd4' : hx(c), fin = grey ? '#b3bdc6' : hx(o.fin), u = 'f' + id + (grey ? 'g' : '') + '_' + (++svgN); // (unique: the same fish can be drawn in the log and the catch card at once)
  const body = `M${x0},${cy + 1} C${x0 + 4},${cy - h} ${x1 - 16},${cy - h * 1.05} ${x1},${cy - h * 0.32} L${x1},${cy + h * 0.32} C${x1 - 16},${cy + h * 1.12} ${x0 + 4},${cy + h} ${x0},${cy + 1}Z`;
  const t = h * 0.95, tail = o.tail === 'fork' ? `M${x1 - 2},${cy} L${x1 + 15},${cy - t} L${x1 + 9},${cy} L${x1 + 15},${cy + t}Z` : `M${x1 - 2},${cy} L${x1 + 13},${cy - t * 0.9} Q${x1 + 16},${cy} ${x1 + 13},${cy + t * 0.9}Z`;
  const dorsal = `M${x0 + 18 * len},${cy - h * 0.86} Q${x0 + 23 * len},${cy - h - 7} ${x0 + 31 * len},${cy - h * 0.78}Z`, belly = `M${x1 - 12},${cy + h * 0.6} L${x1 - 9},${cy + h + 3} L${x1 - 5},${cy + h * 0.5}Z`;
  let marks = '';
  if (!grey) {
    marks += `<rect x="0" y="${cy + h * 0.2}" width="80" height="${h}" fill="${hx(o.belly)}"/><rect x="0" y="${cy - h * 1.2}" width="80" height="${h * 0.75}" fill="${hx(o.back)}" opacity=".85"/>`;
    if (o.band) marks += `<rect x="0" y="${cy - o.band[1] * h - o.band[2] * h}" width="${x1 - 4}" height="${o.band[2] * h * 2}" fill="${hx(o.band[0])}" opacity=".9"/>`;
    if (o.spots) for (let i = 0; i < Math.round(o.spots[1] / 3); i++) marks += `<circle cx="${(x0 + 10 + r() * (x1 - x0 + 10)).toFixed(1)}" cy="${(cy - h * (o.spots[2] + (r() - 0.3) * 1.1) * 0.9).toFixed(1)}" r="${(0.8 + r() * 0.8).toFixed(1)}" fill="${hx(o.spots[0])}"/>`;
    if (o.specks) for (let i = 0; i < 7; i++) { const x = x0 + 8 + r() * (x1 - x0 - 6), y = cy + (r() - 0.5) * h * 1.2, s = 1.2 + r() * 1.3; marks += `<path d="M${x},${y - s} L${x + s * 0.35},${y} L${x},${y + s} L${x - s * 0.35},${y}Z M${x - s},${y} L${x},${y - s * 0.35} L${x + s},${y} L${x},${y + s * 0.35}Z" fill="${hx(o.specks[0])}"/>`; }
    marks += `<path d="M${x0 + 11 * len},${cy - h * 0.55} Q${x0 + 15 * len},${cy} ${x0 + 11 * len},${cy + h * 0.55}" fill="none" stroke="${hx(o.back)}" stroke-width="1" opacity=".6"/>`;
  }
  const glow = !grey && (o.glow || o.metal) ? `<ellipse cx="38" cy="${cy}" rx="34" ry="${h + 6}" fill="${o.metal ? '#ffe9a0' : '#b9c8ff'}" opacity=".45"/>` : '';
  const jaw = o.jaw ? `<path d="M${x0 + 1},${cy + 2} Q${x0 - 3},${cy + 5} ${x0 + 3},${cy + 6}" fill="none" stroke="${col(o.back)}" stroke-width="2.2" stroke-linecap="round"/>` : '';
  return `<svg viewBox="0 0 76 44" aria-hidden="true"><defs><clipPath id="${u}"><path d="${body}"/></clipPath></defs>${glow}`
    + `<path d="${tail}" fill="${fin}"/><path d="${dorsal}" fill="${fin}"/><path d="${belly}" fill="${fin}"/>`
    + `<path d="${body}" fill="${col(o.side)}"/><g clip-path="url(#${u})">${marks}</g>${jaw}`
    + `<circle cx="${x0 + 6 * len}" cy="${cy - 2}" r="2.8" fill="#fff"/><circle cx="${x0 + 5.6 * len}" cy="${cy - 2}" r="1.7" fill="${grey ? '#9aa5af' : '#1d2a33'}"/></svg>`;
}
