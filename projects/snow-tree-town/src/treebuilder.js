import * as THREE from 'three';
import { part, merge, T, box, cyl, sph, cone } from './geo.js';
import { MATERIALS, COLORS, itemGeometry, lanternGlass } from './data.js';
import { mulberry32 } from './noise.js';

export const STYLES = [
  { id: 'classic', name: '클래식 트리', desc: '기둥을 차곡차곡 쌓고, 가지를 아래에서 위로 점점 짧게 꽂은 원뿔 트리' },
  { id: 'spiral', name: '회오리 나선', desc: '가지를 나선 계단처럼 돌려 꽂고 반짝이 줄로 감아 올린 트리' },
  { id: 'teepee', name: '막대 티피', desc: '기둥들을 기대어 세운 원뿔 틀에 가지를 꽂고 장식을 매단 정크아트 트리' },
  // cone-family shapes: the classic build with a different outline (u: 0 bottom .. 1 top, returns branch length / R0)
  { id: 'slim', name: '날씬 연필', desc: '가지를 짧게 꽂아 위로 쭉 뻗은 키다리 트리', prof: (u) => 0.62 * (1 - u * 0.82) },
  { id: 'tiered', name: '층층 케이크', desc: '네 층으로 나눠 층마다 넓게 퍼지는 계단 트리', prof: (u) => { const k = Math.min(3, Math.floor(u * 4)), f = u * 4 - k; return (1.35 - k * 0.29) * (1 - f * 0.92); }, ymap: (u) => { const k = Math.min(3, Math.floor(u * 4)), f = u * 4 - k; return (k + f * 0.7) / 4 + 0.03; } },
  { id: 'round', name: '동글 뭉게', desc: '가운데가 볼록한 구름처럼 둥근 트리', prof: (u) => 0.12 + 1.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.42) / 0.62) ** 2)) },
  { id: 'wide', name: '넓적 피라미드', desc: '아래를 넓게 펼쳐 든든하게 앉은 트리', prof: (u) => 1.3 * (1 - u * 0.9) },
  { id: 'bell', name: '종 모양', desc: '아래쪽이 종처럼 살짝 퍼지는 우아한 트리', prof: (u) => 0.2 + 1.15 * Math.pow(1 - u, 2.8) },
  { id: 'twin', name: '쌍둥이 봉우리', desc: '중간에서 한 번 더 넓어지는 두 단 트리', prof: (u) => u < 0.5 ? 1.3 * (1 - u * 1.85) : 0.95 * (1 - (u - 0.5) * 1.9), ymap: (u) => u < 0.5 ? u * 0.92 : 0.52 + (u - 0.5) * 0.96 },
];
export const DEFAULT_STYLE = 'classic';

const ROD_COLS = [0xff6fa8, 0x6fe0c0, 0xffd84a, 0x7aa8ff, 0xc08aff];
const BULB_COLS = [0xff4848, 0xffd84a, 0x4ad0ff, 0x7dff6a, 0xff7ae0, 0xffffff];
const DECO_SCALE = { ball: 0.55, gold: 0.55, bell: 0.6, cone: 0.55, ribbon: 0.62, candy: 0.62, flake: 0.6, star: 0.6, gift: 1.1, heart: 0.55, icicle: 0.6, ginger: 0.62, teddy: 0.68, sock: 0.6, penguin: 0.62, snowdoll: 0.62, santa: 0.65, globe: 0.6, angel: 0.62, nutcracker: 0.62, rudolph: 0.62, mitten: 0.6, cocoa: 0.55, lantern: 0.62, polarbear: 0.66 };

const geoCache = {};
const decoGeo = (id) => (geoCache[id] ||= itemGeometry(id));

function expand(inv, cat) {
  const out = [];
  for (const [k, v] of Object.entries(inv)) if (MATERIALS[k]?.cat === cat) for (let i = 0; i < v; i++) out.push(k);
  return out;
}
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// spread types evenly (round robin) so mixed materials are visible everywhere
function interleave(list, r) {
  const g = {}; list.forEach(k => (g[k] ||= []).push(k));
  const keys = shuffle(Object.keys(g), r), out = [];
  let left = list.length;
  while (left) for (const k of keys) if (g[k].length) { out.push(g[k].pop()); left--; }
  return out;
}

// branch geometry along +x from origin
// leafy needle tufts along a branch: more of them, a little fuller, as leaf grows
// each tuft is a ring of m needle cones splayed all round the branch (a bottle brush), so a
// fuller setting fills in up, down and sideways instead of only reaching further out
// needle cones: 4 sides and no base (never seen), to keep a lush tree light on phones
const nCone = (r, h) => new THREE.ConeGeometry(r, h, 4, 1, true);
// with many branches each one carries a little fewer tufts (they overlap anyway): set per tree
let DENS = 1;
// foliage colour, chosen on the build screen (set per tree, like DENS)
export const TREE_COLORS = [
  { id: 'green', name: '초록', pine: 0x2f7d4a, dark: 0x235f39 },
  { id: 'forest', name: '진초록', pine: 0x1f5e3a, dark: 0x15452a },
  { id: 'snow', name: '눈꽃 흰색', pine: 0xeef4f8, dark: 0xcfdbe4 },
  { id: 'silver', name: '은색', pine: 0xc3cad3, dark: 0x9aa4b0 },
  { id: 'gold', name: '금색', pine: 0xe2b84a, dark: 0xc0922c },
  { id: 'red', name: '빨강', pine: 0xf28b88, dark: 0xdc6d6d },
  { id: 'orange', name: '주황', pine: 0xf29a4a, dark: 0xd67a2e },
  { id: 'pink', name: '분홍', pine: 0xf3a1c0, dark: 0xd97aa0 },
  { id: 'sky', name: '하늘', pine: 0x8cc8ee, dark: 0x5fa6d4 },
  { id: 'purple', name: '보라', pine: 0x9a7fd6, dark: 0x765bb8 },
  { id: 'teal', name: '민트', pine: 0x5cc6ad, dark: 0x3ba38b },
  { id: 'blue', name: '파랑', pine: 0x4f7fd8, dark: 0x3762b8 },
];
let PAL = TREE_COLORS[0];
function needles(P, L, idx, n, s0, from = 0.08, m = 3) {
  n = Math.max(n ? 1 : 0, Math.round(n * DENS));
  for (let i = 0; i < n; i++) {
    const x = from + (i / n) * (L - from), s = (1 - (i / n) * 0.5) * s0;
    const c = (i + idx) % 2 ? PAL.pine : PAL.dark;
    for (let j = 0; j < m; j++) {
      const a = (j / m) * Math.PI * 2 + i * 0.9 + idx, d = 0.5 + ((i + j) % 3) * 0.12;
      P.push(part(nCone(0.14 * s, 0.32 * s), c, T(x, Math.cos(a) * 0.05, Math.sin(a) * 0.05, a, 0, -Math.PI / 2 + d)));
    }
  }
}
function branchParts(type, L, idx, r, leaf = 1) {
  const P = [];
  const lush = Math.max(0, leaf - 1);              // 0 at the sparse end .. 1.6 at the lush end
  if (type === 'pine') {
    P.push(part(cyl(0.025, 0.04, L, 5), COLORS.twig, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    needles(P, L, idx, Math.max(2, Math.round(L / 0.16 * (0.55 + 0.5 * lush))), 1 + 0.12 * lush, 0.08, 3 + Math.round(lush * 1.9));
    P.push(part(sph(0.07, 6, 4), 0xffffff, T(L * 0.45, 0.13, 0, 0, 0, 0, Math.max(1, L * 1.4), 0.5, 1.2)));
  } else if (type === 'twig') {
    P.push(part(cyl(0.02, 0.045, L, 5), COLORS.twig, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    for (let i = 0; i < 2; i++) {
      const x = L * (0.35 + i * 0.3), sl = L * 0.35, a = (i ? 1 : -1) * 0.7;
      P.push(part(cyl(0.012, 0.022, sl, 4), COLORS.twig, T(x + Math.cos(a) * sl / 2, 0.04, Math.sin(a) * sl / 2, 0, -a, Math.PI / 2 - 0.25)));
    }
    P.push(part(sph(0.05, 5, 3), 0xffffff, T(L * 0.6, 0.04, 0, 0, 0, 0, 2, 0.5, 1)));
    if (lush > 0) needles(P, L, idx, Math.round(L / 0.2 * lush * 0.8), 0.75 + 0.1 * lush, L * 0.2, 3 + Math.round(lush));
  } else if (type === 'rod') {
    const c = ROD_COLS[idx % ROD_COLS.length];
    P.push(part(cyl(0.035, 0.035, L, 8), c, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    P.push(part(sph(0.06, 8, 6), c, T(L, 0, 0)));
  } else if (type === 'wire') {
    const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(t * L, Math.sin(t * 14) * 0.07, Math.cos(t * 14) * 0.07)); }
    P.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.02, 4), COLORS.wire));
    for (let i = 1; i <= 3; i++) P.push(part(sph(0.04, 6, 4), BULB_COLS[(i + idx) % 5], T(L * i / 3.5, 0.06, 0)));
  } else if (type === 'holly') {
    P.push(part(cyl(0.02, 0.035, L, 5), 0x5a3a22, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    const n = Math.max(3, Math.round(L / 0.13));
    for (let i = 0; i < n; i++) {
      const x = 0.12 + (i / n) * (L - 0.12), a = i * 2.2 + idx;
      P.push(part(sph(0.11, 6, 3), (i + idx) % 3 ? 0x1f6b38 : 0x2a8048, T(x, Math.cos(a) * 0.07, Math.sin(a) * 0.07, a, 0.35, 0, 1.5, 0.22, 0.7)));
    }
    for (const f of [0.45, 0.85]) for (let k = 0; k < 3; k++) P.push(part(sph(0.042, 6, 4), 0xd61f2a, T(L * f + (k - 1) * 0.045, 0.08 + (k % 2) * 0.035, (k - 1) * 0.03)));
  } else if (type === 'snowfir') {
    P.push(part(cyl(0.025, 0.04, L, 5), COLORS.twig, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    needles(P, L, idx, Math.max(2, Math.round(L / 0.16 * (0.55 + 0.5 * lush))), 1.05 + 0.12 * lush, 0.08, 3 + Math.round(lush * 1.9));
    const n = Math.max(2, Math.round(L / 0.3));
    for (let i = 0; i < n; i++) P.push(part(sph(0.09, 6, 4), 0xffffff, T(0.15 + (i + 0.4) / n * (L - 0.2), 0.12, (i % 2 - 0.5) * 0.06, 0, 0, 0, 1.8, 0.5, 1.4)));
  } else if (type === 'mistletoe') {
    P.push(part(cyl(0.018, 0.03, L, 5), 0x7a8a3a, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    const n = Math.max(3, Math.round(L / 0.15));
    for (let i = 0; i < n; i++) {
      const x = 0.12 + (i / n) * (L - 0.12), a = i * 2.5 + idx;
      P.push(part(sph(0.09, 6, 3), i % 2 ? 0x8fbf5a : 0x7aab4a, T(x, Math.cos(a) * 0.06, Math.sin(a) * 0.06, a, 0, -0.7, 1.4, 0.22, 0.45)));
    }
    for (let k = 0; k < 4; k++) P.push(part(sph(0.035, 6, 4), 0xf6f6ee, T(L * (0.5 + k * 0.12), 0.06 + (k % 2) * 0.03, (k % 2 - 0.5) * 0.06)));
    P.push(part(new THREE.TorusGeometry(0.06, 0.022, 5, 10), 0xd8322f, T(L * 0.3 - 0.06, 0, 0, Math.PI / 2, 0, 0.4, 1, 1, 0.7)));
    P.push(part(new THREE.TorusGeometry(0.06, 0.022, 5, 10), 0xd8322f, T(L * 0.3 + 0.06, 0, 0, Math.PI / 2, 0, -0.4, 1, 1, 0.7)));
  } else if (type === 'birch') {
    P.push(part(cyl(0.025, 0.045, L, 7), 0xefebe0, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    const n = Math.max(3, Math.round(L / 0.11));
    for (let i = 0; i < n; i++) { const a = i * 2.3 + idx; P.push(part(box(0.022 + ((i * 7 + idx) % 3) * 0.012, 0.04, 0.02), 0x26262a, T(0.06 + (i + 0.3) / n * (L - 0.1), Math.cos(a) * 0.035, Math.sin(a) * 0.035, a, 0, 0))); }
    for (let i = 0; i < 2; i++) {
      const x = L * (0.4 + i * 0.28), sl = L * 0.3, a = (i ? 1 : -1) * 0.7;
      P.push(part(cyl(0.01, 0.018, sl, 4), 0x6e4a2a, T(x + Math.cos(a) * sl / 2, 0.04, Math.sin(a) * sl / 2, 0, -a, Math.PI / 2 - 0.25)));
    }
  } else if (type === 'goldbranch') {
    P.push(part(cyl(0.022, 0.04, L, 6), 0xe0ac2e, T(L / 2, 0, 0, 0, 0, Math.PI / 2)));
    for (let i = 0; i < 2; i++) {
      const x = L * (0.35 + i * 0.3), sl = L * 0.32, a = (i ? 1 : -1) * 0.7;
      P.push(part(cyl(0.012, 0.022, sl, 4), 0xf2c94a, T(x + Math.cos(a) * sl / 2, 0.04, Math.sin(a) * sl / 2, 0, -a, Math.PI / 2 - 0.25)));
    }
    for (let i = 1; i <= 3; i++) P.push(part(sph(0.035, 6, 4), 0xfff3b0, T(L * i / 3.4, 0.05, ((i + idx) % 2 - 0.5) * 0.05)));
  }
  // the player's rods and wires get greenery tucked along them too once the slider goes past sparse
  if ((type === 'rod' || type === 'wire' || type === 'birch' || type === 'goldbranch') && lush > 0) needles(P, L * 0.85, idx, Math.round(L / 0.24 * lush * 0.7), 0.65 + 0.1 * lush, L * 0.15, 3 + Math.round(lush));
  return P;
}

function trunkSegment(type, y0, h, rad, matrix) {
  const P = [];
  if (type === 'log') {
    P.push(part(cyl(rad * 1.6 * 0.95, rad * 1.6, h, 10), COLORS.log, T(0, y0 + h / 2, 0)));
    P.push(part(cyl(rad * 1.66, rad * 1.66, 0.05, 10), 0x6e4421, T(0, y0 + h - 0.03, 0)));
  } else if (type === 'stick') {
    P.push(part(cyl(rad * 0.75, rad * 0.85, h, 7), COLORS.stick, T(0, y0 + h / 2, 0)));
    P.push(part(cyl(rad * 0.95, rad * 0.95, 0.08, 7), 0x8a5a2b, T(0, y0 + h - 0.05, 0)));
  } else if (type === 'pole') {
    P.push(part(cyl(rad, rad, h, 12), COLORS.pole, T(0, y0 + h / 2, 0)));
    P.push(part(cyl(rad * 1.12, rad * 1.12, 0.1, 12), 0xffffff, T(0, y0 + h * 0.5, 0)));
  } else {
    P.push(part(cyl(rad, rad, h, 12), COLORS.pipe, T(0, y0 + h / 2, 0)));
    P.push(part(cyl(rad * 1.3, rad * 1.3, 0.14, 12), 0x7d868f, T(0, y0 + h - 0.07, 0)));
  }
  if (matrix) P.forEach(p => p.applyMatrix4(matrix));
  return P;
}

// leaf: foliage amount from the build screen's slider (1 = sparse end, 1.7 = normal, 2.6 = lush)
export function buildTree(inv, styleId, seed = 1, leaf = 1, color = 'green') {
  PAL = TREE_COLORS.find(c => c.id === color) || TREE_COLORS[0];
  leaf = Math.min(2.6, Math.max(0.4, +leaf || 1));
  const r = mulberry32(seed * 7919 + styleId.length * 31);
  // A sturdy trunk comes free, so even a first tree stands tall: collected trunk pieces add on top
  const ownT = []; // trunks no longer need collecting: every tree gets a full free trunk
  const nSeg = 5;
  const baseTrunk = { classic: 'log', spiral: 'pole', teepee: 'stick' }[styleId] || 'log';
  const trunks = []; for (let i = 0; i < nSeg; i++) trunks.push(i < nSeg - ownT.length ? baseTrunk : ownT[i - (nSeg - ownT.length)]);
  if (styleId === 'teepee') { trunks.length = 0; const P = Math.max(5, Math.min(7, ownT.length + 3)); for (let i = 0; i < P; i++) trunks.push(ownT.length ? ownT[i % ownT.length] : baseTrunk); }
  // Branches: 30% are free leafy pine boughs, the other 70% are the player's own materials (repeated to fill)
  const ownB = interleave(expand(inv, 'branch'), r);
  // the leaf slider never changes how many branches there are, only the greenery on them
  const total = Math.min(120, Math.max(44, Math.ceil(ownB.length / 0.7)));
  const nFree = Math.round(total * 0.3), fill = total - nFree;
  const free = Array.from({ length: nFree }, () => 'pine');
  const mine = Array.from({ length: fill }, (_, i) => ownB.length ? ownB[i % ownB.length] : 'pine');
  // spread the free boughs evenly through the player's ones
  const branches = []; let fi = 0, mi = 0;
  for (let i = 0; i < total; i++) { if (fi < nFree && (mi >= fill || (fi + 1) / nFree <= (i + 1) / total)) branches.push(free[fi++]); else branches.push(mine[mi++]); }
  let decos = expand(inv, 'deco');
  const H = 1.6 + nSeg * 0.72;
  const nB = branches.length;
  DENS = Math.min(1, 64 / nB);
  const solid = [], bulbs = [], glowP = [];
  const tips = [];
  const R0 = H * 0.42;

  // stand / base
  solid.push(part(cyl(H * 0.5, H * 0.55, 0.08, 28), 0xf6f9fd, T(0, 0.04, 0)));

  const sty = STYLES.find(s => s.id === styleId), prof = sty?.prof, ymap = sty?.ymap;
  if (styleId === 'classic' || prof) {
    solid.push(part(cyl(0.42, 0.34, 0.5, 12), 0x9a6a45, T(0, 0.25, 0)));
    solid.push(part(cyl(0.44, 0.44, 0.06, 12), 0xd8322f, T(0, 0.42, 0)));
    const segH = (H * 0.98) / nSeg;
    for (let i = 0; i < nSeg; i++) solid.push(...trunkSegment(trunks[i] || 'stick', i * segH, segH, 0.09 * (1 - i / nSeg * 0.45)));
    // inner greenery round the trunk: the fuller the leaf setting, the wider it grows, so the
    // trunk disappears behind needles instead of showing between the branches
    const lushT = Math.max(0, leaf - 1) / 1.6;
    if (lushT > 0) {
      const NL = 16;
      for (let i = 0; i < NL; i++) {
        const u = (i + 0.5) / NL, y = H * (0.16 + 0.78 * (ymap ? ymap(u) : Math.pow(u, 0.92)));
        const reach = ((prof ? prof(u) : (1 - u * 0.86)) * R0 + 0.22) * (0.3 + 0.35 * lushT);
        const k = Math.max(6, Math.round(reach * 9 * (0.6 + 0.4 * lushT)));
        for (let j = 0; j < k; j++) {
          // short needle sprays fanning out from the trunk, staggered layer to layer
          const a = (j / k) * Math.PI * 2 + i * 0.37, rr = 0.06 + reach * (0.35 + ((i + j) % 3) * 0.2), s = (0.55 + reach * 0.45) * (0.8 + 0.4 * lushT);
          const M = T(Math.cos(a) * rr, y + ((j % 2) - 0.5) * 0.08, Math.sin(a) * rr, 0, -a, -0.25 + ((j * 7) % 5) * 0.06);
          const g = []; needles(g, reach * 0.9, i + j, 2 + Math.round(lushT * 2), s, 0.02, 4);
          g.forEach(q => { q.applyMatrix4(M); solid.push(q); });
        }
      }
    }
    for (let i = 0; i < nB; i++) {
      const t = nB > 1 ? i / (nB - 1) : 0.5;
      const y = H * (0.18 + 0.76 * (ymap ? ymap(t) : Math.pow(t, 0.92)));
      const L = (prof ? prof(t) : (1 - t * 0.86)) * R0 + 0.22 + (r() - 0.5) * 0.1;
      const yaw = i * 2.39996 + r() * 0.2, tilt = prof ? -0.1 + t * 0.22 : -0.28 + t * 0.42; // new shapes droop less so their outline reads
      const M = T(0, y, 0, 0, yaw, tilt);
      branchParts(branches[i], L, i, r, leaf).forEach(p => { p.applyMatrix4(M); solid.push(p); });
      tips.push({ p: new THREE.Vector3(L * 0.92, 0, 0).applyMatrix4(M), t });
    }
  } else if (styleId === 'spiral') {
    solid.push(part(cyl(0.5, 0.38, 0.55, 16), 0x2f6f8f, T(0, 0.27, 0)));
    solid.push(part(cyl(0.48, 0.48, 0.04, 16), 0xf6f9fd, T(0, 0.53, 0)));
    const segH = (H * 1.04) / nSeg;
    for (let i = 0; i < nSeg; i++) solid.push(...trunkSegment(trunks[i] || 'pole', i * segH, segH, 0.06));
    const turns = 2.4 + nB / 28;
    for (let i = 0; i < nB; i++) {
      const t = nB > 1 ? i / (nB - 1) : 0.5;
      const y = H * (0.14 + 0.82 * t);
      const L = (1 - t * 0.9) * R0 * 1.05 + 0.18;
      const yaw = t * turns * Math.PI * 2, tilt = 0.06;
      const M = T(0, y, 0, 0, yaw, tilt);
      branchParts(branches[i], L, i, r, leaf).forEach(p => { p.applyMatrix4(M); solid.push(p); });
      tips.push({ p: new THREE.Vector3(L * 0.95, 0, 0).applyMatrix4(M), t });
    }
    // tinsel garland through the tips
    if (tips.length > 3) {
      const hasRibbon = decos.includes('ribbon');
      const pts = tips.map(o => o.p.clone().multiplyScalar(0.97));
      solid.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(400, pts.length * 6), 0.035, 5), hasRibbon ? 0xe23a5a : 0xf2c14e));
    }
  } else { // teepee
    const P = Math.max(3, Math.min(trunks.length, 7));
    const Rb = H * 0.36, apex = new THREE.Vector3(0, H, 0);
    solid.push(part(new THREE.SphereGeometry(H * 0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xf6f9fd, T(0, -0.02, 0, 0, 0, 0, 1, 0.18, 1)));
    const poles = [];
    for (let k = 0; k < P; k++) {
      const a = (k / P) * Math.PI * 2 + 0.3;
      const base = new THREE.Vector3(Math.cos(a) * Rb, 0, Math.sin(a) * Rb);
      const dir = apex.clone().sub(base); const len = dir.length() + 0.35; dir.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const M = new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1));
      solid.push(...trunkSegment(trunks[k % Math.max(1, trunks.length)] || 'stick', 0, len, 0.075, M));
      poles.push({ base, dir, len: len - 0.35, a });
    }
    // twine at apex
    solid.push(part(new THREE.TorusGeometry(0.16, 0.05, 6, 12), 0xd9c09a, T(0, H - 0.15, 0, Math.PI / 2)));
    solid.push(part(new THREE.TorusGeometry(0.2, 0.05, 6, 12), 0xd9c09a, T(0, H - 0.35, 0, Math.PI / 2)));
    for (let i = 0; i < nB; i++) {
      const pole = poles[i % P];
      const t = Math.floor(i / P) / Math.max(1, Math.ceil(nB / P) - 1);
      const s = 0.1 + 0.76 * t;
      const p = pole.base.clone().addScaledVector(pole.dir, pole.len * s);
      const L = (1 - s) * H * 0.34 + 0.25;
      const yaw = -pole.a + (r() - 0.5) * 0.5, tilt = 0.3 + r() * 0.2;
      const M = T(p.x, p.y, p.z, 0, yaw, tilt);
      branchParts(branches[i], L, i, r, leaf).forEach(g => { g.applyMatrix4(M); solid.push(g); });
      tips.push({ p: new THREE.Vector3(L * 0.95, 0, 0).applyMatrix4(M), t: s, hang: true });
    }
  }

  // ---- decorations ----
  const top = new THREE.Vector3(0, H + 0.05, 0);
  let topper = null;
  for (const want of ['star', 'bell', 'ribbon', 'flake', 'gold', 'ball', 'cone']) { const i = decos.indexOf(want); if (i >= 0) { topper = want; decos.splice(i, 1); break; } }
  if (topper) {
    const s = topper === 'star' ? 1.25 : 0.9;
    const g = decoGeo(topper).clone(); g.applyMatrix4(T(top.x, top.y + 0.35 * s, top.z, 0, 0, 0, s));
    if (topper === 'star') glowP.push(g); else solid.push(g);
  }
  const lightsN = decos.filter(d => d === 'lights').length;
  const gifts = decos.filter(d => d === 'gift');
  decos = decos.filter(d => d !== 'lights' && d !== 'gift');
  decos = interleave(decos, r).slice(0, 110);
  // place on tips, spread evenly
  const order = tips.map((_, i) => i);
  shuffle(order, r);
  decos.forEach((id, k) => {
    let p;
    if (k < order.length) p = tips[order[k]].p.clone();
    else { const tp = tips[order[k % Math.max(1, order.length)]]?.p || new THREE.Vector3(0, H * 0.5, 0.3); p = tp.clone().multiplyScalar(0.6 + r() * 0.2); p.y = tp.y; }
    const hang = tips[order[k % Math.max(1, order.length)]]?.hang;
    const s = DECO_SCALE[id] || 0.55;
    const drop = hang ? 0.35 : 0.14;
    if (hang) solid.push(part(cyl(0.008, 0.008, drop, 3), 0xdddddd, T(p.x, p.y - drop / 2, p.z)));
    const g = decoGeo(id).clone();
    const yaw = r() * 6.28;
    g.applyMatrix4(T(p.x, p.y - drop - 0.12 * s, p.z, 0, yaw, 0, s));
    solid.push(g);
    // a lantern's glass is lit, like the light strands, so it glows after dark
    if (id === 'lantern') { const gl = lanternGlass(0xffc65a).clone(); gl.applyMatrix4(T(p.x, p.y - drop - 0.12 * s, p.z, 0, yaw, 0, s * 1.02)); bulbs.push(gl); }
  });
  // gifts around base
  gifts.slice(0, 14).forEach((id, k) => {
    const a = k * 2.1 + 0.4, rr = H * 0.32 + (k % 3) * 0.25, s = 0.8 + (k % 3) * 0.25;
    const g = decoGeo('gift').clone(); g.applyMatrix4(T(Math.cos(a) * rr, 0.25 * s, Math.sin(a) * rr, 0, a, 0, s));
    solid.push(g);
  });
  // light strands
  for (let s = 0; s < Math.min(lightsN, 8); s++) {
    const pts = []; const turns = 3 + s * 0.3, n = 70;
    for (let i = 0; i <= n; i++) {
      const u = i / n, y = H * (0.16 + 0.78 * u);
      const rad = styleId === 'teepee' ? H * 0.36 * (1 - y / H) * 1.04 + 0.05 : ((prof ? prof(u) : (1 - u * 0.86)) * R0 * (styleId === 'spiral' ? 0.75 : 0.72) + 0.12);
      const a = u * turns * Math.PI * 2 + s * 2.1;
      pts.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    solid.push(part(new THREE.TubeGeometry(curve, 140, 0.012, 3), 0x1d3a24));
    const nb = 30;
    for (let i = 0; i < nb; i++) { const p = curve.getPoint((i + 0.5) / nb); bulbs.push(part(sph(0.055, 6, 4), BULB_COLS[(i + s) % BULB_COLS.length], T(p.x, p.y - 0.04, p.z))); }
  }

  const group = new THREE.Group();
  const solidMesh = new THREE.Mesh(merge(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08 }));
  solidMesh.castShadow = true; solidMesh.receiveShadow = true; group.add(solidMesh);
  if (bulbs.length) group.add(new THREE.Mesh(merge(bulbs), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  if (glowP.length) group.add(new THREE.Mesh(merge(glowP), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffc800, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4 })));
  group.userData = { height: H + (topper ? 0.8 : 0.2), radius: R0 * (prof ? Math.max(...Array.from({ length: 21 }, (_, i) => prof(i / 20))) : 1) + 0.3, branches: nB, segments: nSeg, lights: lightsN, topper };
  return group;
}

export function disposeTree(g) {
  g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
}
