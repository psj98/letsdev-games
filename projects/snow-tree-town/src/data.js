import * as THREE from 'three';
import { part, merge, T, box, cyl, sph, cone, starGeo, candyGeo } from './geo.js';
import { mulberry32 } from './noise.js';

// cat: trunk(기둥) / branch(가지) / deco(장식)
// weight: spawn weight in the world (0 = shop only)
export const MATERIALS = {
  // trunks no longer need collecting (every tree gets one free); kept only for drawing
  log:    { name: '통나무',       cat: 'trunk',  weight: 0 },
  stick:  { name: '긴 막대기',    cat: 'trunk',  weight: 0 },
  pole:   { name: '플라스틱 봉',  cat: 'trunk',  weight: 0 },
  pipe:   { name: '쇠파이프',     cat: 'trunk',  weight: 0 },
  pine:   { name: '솔가지',       cat: 'branch', weight: 6.0 },
  twig:   { name: '나뭇가지',     cat: 'branch', weight: 5.0 },
  rod:    { name: '플라스틱 막대', cat: 'branch', weight: 3.0 },
  wire:   { name: '반짝이 철사',  cat: 'branch', weight: 1.5 },
  holly:  { name: '호랑가시나무 가지', cat: 'branch', weight: 2.5 },
  snowfir:{ name: '눈 쌓인 전나무 가지', cat: 'branch', weight: 3.0 },
  mistletoe:{ name: '겨우살이',   cat: 'branch', weight: 2.0 },
  birch:  { name: '자작나무 가지', cat: 'branch', weight: 2.5 },
  goldbranch:{ name: '금빛 반짝이 가지', cat: 'branch', weight: 0.6 },
  cone:   { name: '솔방울',       cat: 'deco',   weight: 4.0 },
  ball:   { name: '빨간 오너먼트', cat: 'deco',  weight: 3.5 },
  bell:   { name: '황금 종',      cat: 'deco',   weight: 2.0 },
  ribbon: { name: '리본',         cat: 'deco',   weight: 2.0 },
  candy:  { name: '지팡이 사탕',  cat: 'deco',   weight: 2.0 },
  lights: { name: '전구 줄',      cat: 'deco',   weight: 1.2 },
  star:   { name: '별',           cat: 'deco',   weight: 0.35 },
  teddy:  { name: '곰인형',       cat: 'deco',   weight: 1.6 },
  sock:   { name: '크리스마스 양말', cat: 'deco', weight: 2.0 },
  penguin:{ name: '펭귄 인형',    cat: 'deco',   weight: 1.3 },
  snowdoll:{ name: '눈사람 인형', cat: 'deco',   weight: 1.5 },
  santa:  { name: '산타 인형',    cat: 'deco',   weight: 1.0 },
  globe:  { name: '스노우볼',     cat: 'deco',   weight: 0.8 },
  mitten: { name: '털장갑 한 쌍', cat: 'deco',   weight: 1.5 },
  cocoa:  { name: '핫초코 머그',  cat: 'deco',   weight: 1.4 },
  lantern:{ name: '작은 랜턴',    cat: 'deco',   weight: 1.0 },
  polarbear:{ name: '북극곰 인형', cat: 'deco',  weight: 1.2 },
  gold:   { name: '금빛 볼',      cat: 'deco',   weight: 0 },
  flake:  { name: '눈꽃 장식',    cat: 'deco',   weight: 0 },
  gift:   { name: '선물 상자',    cat: 'deco',   weight: 0 },
  // hidden: only found inside gift boxes hidden around the map
  heart:  { name: '하트 오너먼트', cat: 'deco',  weight: 0, hidden: true },
  icicle: { name: '고드름 크리스털', cat: 'deco', weight: 0, hidden: true },
  ginger: { name: '진저브레드 쿠키', cat: 'deco', weight: 0, hidden: true },
  angel:  { name: '천사 인형',     cat: 'deco',  weight: 0, hidden: true },
  nutcracker: { name: '호두까기 인형', cat: 'deco', weight: 0, hidden: true },
  rudolph:{ name: '루돌프 인형',   cat: 'deco',  weight: 0, hidden: true },
};
// gift boxes only give these: none of them is sold in the shop or found lying around
export const HIDDEN_DECOS = ['heart', 'icicle', 'ginger', 'angel', 'nutcracker', 'rudolph'];

export const CATS = {
  branch: { name: '가지', need: 10, hint: '솔가지·호랑가시·자작나무·철사…' },
  deco:   { name: '장식', need: 10, hint: '오너먼트·종·리본·전구…' },
};

export const SHOP = [
  { id: 'ball', price: 6 }, { id: 'gold', price: 8 }, { id: 'bell', price: 7 },
  { id: 'ribbon', price: 6 }, { id: 'candy', price: 5 }, { id: 'flake', price: 10 },
  { id: 'lights', price: 14 }, { id: 'gift', price: 16 }, { id: 'star', price: 30 },
  { id: 'teddy', price: 12 }, { id: 'sock', price: 8 }, { id: 'santa', price: 15 },
  { id: 'pine', price: 4 }, { id: 'rod', price: 4 },
];

export const COLORS = {
  log: 0x8a5a33, logEnd: 0xd9b07a, stick: 0xa8743f, pole: 0x3fa7e0, pipe: 0xb8c2cc,
  pine: 0x2f7d4a, pineDark: 0x235f39, twig: 0x6e4a2a, rod: 0xff6fa8, wire: 0xd9dde6,
};

// the lantern's glass: on a tree it is drawn unlit so it glows at night
export function lanternGlass(col = 0xffd27a) { return part(box(0.19, 0.3, 0.19), col, T(0, -0.06, 0)); }

// Item geometry centred around origin, roughly 1 unit in size.
export function itemGeometry(id) {
  const P = [];
  switch (id) {
    case 'log':
      P.push(part(cyl(0.2, 0.2, 0.9, 12), COLORS.log, T(0, 0, 0, 0, 0, Math.PI / 2)));
      P.push(part(cyl(0.17, 0.17, 0.92, 12), COLORS.logEnd, T(0, 0, 0, 0, 0, Math.PI / 2)));
      P.push(part(cyl(0.05, 0.06, 0.25, 6), COLORS.log, T(0.1, 0.22, 0, 0, 0, -0.5)));
      break;
    case 'stick':
      P.push(part(cyl(0.045, 0.06, 1.2, 7), COLORS.stick, T(0, 0, 0, 0, 0, 0.6)));
      break;
    case 'pole':
      P.push(part(cyl(0.07, 0.07, 1.15, 12), COLORS.pole, T(0, 0, 0, 0, 0, 0.6)));
      P.push(part(cyl(0.085, 0.085, 0.08, 12), 0xffffff, T(0.31, 0.45, 0, 0, 0, 0.6)));
      P.push(part(cyl(0.085, 0.085, 0.08, 12), 0xffffff, T(-0.31, -0.45, 0, 0, 0, 0.6)));
      break;
    case 'pipe':
      P.push(part(cyl(0.075, 0.075, 1.1, 12), COLORS.pipe, T(0, 0, 0, 0, 0, 0.6)));
      P.push(part(cyl(0.1, 0.1, 0.12, 12), 0x8a939c, T(0.3, 0.43, 0, 0, 0, 0.6)));
      break;
    case 'pine':
      P.push(part(cyl(0.025, 0.035, 1.0, 6), COLORS.twig, T(0, 0, 0, 0, 0, Math.PI / 2)));
      for (let i = 0; i < 5; i++) {
        const x = -0.35 + i * 0.17, s = 1 - i * 0.12;
        P.push(part(cone(0.16 * s, 0.32 * s, 7), i % 2 ? COLORS.pine : COLORS.pineDark, T(x, 0.08, 0.06, 0.4, 0, -Math.PI / 2)));
        P.push(part(cone(0.16 * s, 0.32 * s, 7), i % 2 ? COLORS.pineDark : COLORS.pine, T(x, -0.02, -0.08, -0.5, 0, -Math.PI / 2)));
      }
      P.push(part(sph(0.06, 6, 4), 0xffffff, T(0.05, 0.16, 0.02, 0, 0, 0, 1.6, 0.6, 1.4)));
      break;
    case 'twig':
      P.push(part(cyl(0.03, 0.05, 1.0, 6), COLORS.twig, T(0, -0.05, 0, 0, 0, 0.3)));
      P.push(part(cyl(0.018, 0.03, 0.45, 5), COLORS.twig, T(0.15, 0.2, 0, 0, 0, -0.5)));
      P.push(part(cyl(0.015, 0.025, 0.35, 5), COLORS.twig, T(-0.18, 0.05, 0.05, 0.4, 0, 1.0)));
      P.push(part(cyl(0.012, 0.02, 0.25, 5), COLORS.twig, T(0.0, 0.42, 0, 0, 0, 0.9)));
      break;
    case 'rod':
      P.push(part(cyl(0.035, 0.035, 1.0, 8), COLORS.rod, T(0, 0, 0, 0, 0, 0.7)));
      P.push(part(cyl(0.035, 0.035, 1.0, 8), 0x6fe0c0, T(0, 0, 0.06, 0, 0, -0.7)));
      P.push(part(sph(0.06, 8, 6), 0xffe066, T(0.32, 0.38, 0)));
      P.push(part(sph(0.06, 8, 6), 0xffe066, T(-0.32, 0.38, 0.06)));
      break;
    case 'wire': {
      const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(-0.5 + t, Math.sin(t * 12) * 0.12, Math.cos(t * 12) * 0.12)); }
      P.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.025, 5), COLORS.wire));
      for (let i = 0; i < 4; i++) P.push(part(sph(0.045, 6, 4), [0xff5a5a, 0x5ad1ff, 0xffd84a, 0x8cff6a][i], T(-0.36 + i * 0.24, 0.08, 0.06)));
      break;
    }
    case 'cone':
      P.push(part(sph(0.22, 10, 8), 0x8b5a2b, T(0, -0.05, 0, 0, 0, 0, 0.85, 1.25, 0.85)));
      for (let i = 0; i < 4; i++) P.push(part(cyl(0.2 - i * 0.04, 0.24 - i * 0.04, 0.06, 10), i % 2 ? 0x6e4421 : 0xa06a35, T(0, -0.2 + i * 0.12, 0)));
      P.push(part(sph(0.1, 8, 4), 0xffffff, T(0, 0.24, 0, 0, 0, 0, 1.2, 0.5, 1.2)));
      break;
    case 'ball':
      P.push(part(sph(0.3, 16, 12), 0xd8322f));
      P.push(part(cyl(0.07, 0.07, 0.08, 10), 0xf2c14e, T(0, 0.31, 0)));
      P.push(part(new THREE.TorusGeometry(0.05, 0.015, 6, 12), 0xf2c14e, T(0, 0.38, 0)));
      P.push(part(new THREE.TorusGeometry(0.3, 0.025, 6, 24), 0xffffff, T(0, 0, 0, Math.PI / 2, 0, 0)));
      break;
    case 'gold':
      P.push(part(sph(0.3, 16, 12), 0xf2b632));
      P.push(part(cyl(0.07, 0.07, 0.08, 10), 0xc9c9c9, T(0, 0.31, 0)));
      P.push(part(new THREE.TorusGeometry(0.3, 0.03, 6, 24), 0xfff1b8, T(0, 0.08, 0, Math.PI / 2, 0, 0)));
      P.push(part(new THREE.TorusGeometry(0.29, 0.03, 6, 24), 0xfff1b8, T(0, -0.08, 0, Math.PI / 2, 0, 0)));
      break;
    case 'bell': {
      const pts = [new THREE.Vector2(0, 0.32), new THREE.Vector2(0.1, 0.3), new THREE.Vector2(0.15, 0.18), new THREE.Vector2(0.18, 0.0), new THREE.Vector2(0.28, -0.2), new THREE.Vector2(0.3, -0.25), new THREE.Vector2(0, -0.25)];
      P.push(part(new THREE.LatheGeometry(pts, 14), 0xf2b632));
      P.push(part(sph(0.07, 8, 6), 0xb8860b, T(0, -0.28, 0)));
      P.push(part(new THREE.TorusGeometry(0.06, 0.02, 6, 10), 0xd8322f, T(0, 0.37, 0)));
      break;
    }
    case 'ribbon':
      P.push(part(new THREE.TorusGeometry(0.15, 0.06, 8, 16), 0xe23a5a, T(-0.15, 0.06, 0, 0, 0.3, 0, 1, 0.75, 1)));
      P.push(part(new THREE.TorusGeometry(0.15, 0.06, 8, 16), 0xe23a5a, T(0.15, 0.06, 0, 0, -0.3, 0, 1, 0.75, 1)));
      P.push(part(sph(0.09, 10, 8), 0xc92a48));
      P.push(part(box(0.1, 0.38, 0.03), 0xe23a5a, T(-0.08, -0.2, 0, 0, 0, -0.35)));
      P.push(part(box(0.1, 0.38, 0.03), 0xe23a5a, T(0.08, -0.2, 0, 0, 0, 0.35)));
      break;
    case 'candy':
      P.push(part(candyGeo(1), null));
      break;
    case 'lights': {
      const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector3(-0.5 + t, -Math.sin(t * Math.PI) * 0.25 + 0.1, 0)); }
      const c = new THREE.CatmullRomCurve3(pts);
      P.push(part(new THREE.TubeGeometry(c, 30, 0.015, 4), 0x2c4a2c));
      const cols = [0xff4040, 0xffd84a, 0x4ad0ff, 0x7dff6a, 0xff7ae0];
      for (let i = 0; i < 6; i++) { const p = c.getPoint((i + 0.5) / 6); P.push(part(sph(0.07, 8, 6), cols[i % 5], T(p.x, p.y - 0.07, p.z, 0, 0, 0, 0.8, 1.2, 0.8))); }
      break;
    }
    case 'star':
      P.push(part(starGeo(0.45, 0.2, 0.14), 0xffd23f));
      break;
    case 'flake':
      for (let i = 0; i < 3; i++) {
        P.push(part(box(0.8, 0.06, 0.04), 0xdff4ff, T(0, 0, 0, 0, 0, (i * Math.PI) / 3)));
        for (const s of [-1, 1]) {
          const a = (i * Math.PI) / 3; const cx = Math.cos(a) * 0.27 * s, cy = Math.sin(a) * 0.27 * s;
          P.push(part(box(0.18, 0.04, 0.04), 0xbfe6ff, T(cx, cy, 0, 0, 0, a + 0.8)));
          P.push(part(box(0.18, 0.04, 0.04), 0xbfe6ff, T(cx, cy, 0, 0, 0, a - 0.8)));
        }
      }
      P.push(part(sph(0.08, 8, 6), 0xffffff));
      break;
    case 'gift':
      P.push(part(box(0.5, 0.42, 0.5), 0x2f9e6a, T(0, -0.05, 0)));
      P.push(part(box(0.52, 0.44, 0.1), 0xf2c14e, T(0, -0.05, 0)));
      P.push(part(box(0.1, 0.44, 0.52), 0xf2c14e, T(0, -0.05, 0)));
      P.push(part(new THREE.TorusGeometry(0.08, 0.03, 6, 12), 0xf2c14e, T(-0.07, 0.22, 0, 0, 0, 0.6)));
      P.push(part(new THREE.TorusGeometry(0.08, 0.03, 6, 12), 0xf2c14e, T(0.07, 0.22, 0, 0, 0, -0.6)));
      break;
    case 'heart':
      P.push(part(sph(0.2, 12, 10), 0xe8355a, T(-0.13, 0.08, 0)), part(sph(0.2, 12, 10), 0xe8355a, T(0.13, 0.08, 0)));
      P.push(part(cone(0.27, 0.42, 4), 0xe8355a, T(0, -0.2, 0, Math.PI, Math.PI / 4, 0, 1.05, 1, 0.55)));
      P.push(part(sph(0.06, 6, 4), 0xffffff, T(-0.17, 0.17, 0.15)));
      P.push(part(new THREE.TorusGeometry(0.05, 0.015, 5, 10), 0xf2c14e, T(0, 0.3, 0)));
      break;
    case 'icicle':
      P.push(part(cone(0.13, 0.8, 6), 0xbfe9ff, T(0, -0.1, 0, Math.PI, 0, 0)));
      P.push(part(cone(0.07, 0.4, 6), 0xe6f7ff, T(0.13, 0.05, 0, Math.PI, 0, 0)), part(cone(0.07, 0.36, 6), 0xe6f7ff, T(-0.13, 0.07, 0, Math.PI, 0, 0)));
      P.push(part(sph(0.1, 8, 6), 0x9fdcff, T(0, 0.32, 0)));
      break;
    case 'ginger': {
      const c = 0xb8733a, ic = 0xffffff;
      P.push(part(sph(0.15, 10, 8), c, T(0, 0.27, 0, 0, 0, 0, 1, 1, 0.5)));
      P.push(part(box(0.26, 0.3, 0.1), c, T(0, 0.0, 0)));
      P.push(part(box(0.32, 0.09, 0.09), c, T(0, 0.08, 0)));
      P.push(part(box(0.09, 0.26, 0.09), c, T(-0.08, -0.24, 0, 0, 0, 0.2)), part(box(0.09, 0.26, 0.09), c, T(0.08, -0.24, 0, 0, 0, -0.2)));
      P.push(part(sph(0.025, 5, 4), 0x222222, T(-0.05, 0.3, 0.07)), part(sph(0.025, 5, 4), 0x222222, T(0.05, 0.3, 0.07)));
      P.push(part(sph(0.03, 5, 4), 0xd8322f, T(0, 0.05, 0.06)), part(sph(0.03, 5, 4), 0x2f8f5a, T(0, -0.05, 0.06)));
      P.push(part(box(0.32, 0.02, 0.02), ic, T(0, 0.12, 0.05)));
      break;
    }
    case 'teddy': {
      const c = 0xb07a48, m = 0xe2c29a;
      P.push(part(sph(0.22, 12, 10), c, T(0, -0.12, 0, 0, 0, 0, 1, 1.1, 0.9)));
      P.push(part(sph(0.17, 12, 10), c, T(0, 0.2, 0)));
      for (const s of [-1, 1]) { P.push(part(sph(0.07, 8, 6), c, T(s * 0.13, 0.33, 0)), part(sph(0.04, 6, 4), m, T(s * 0.13, 0.33, 0.04))); P.push(part(sph(0.08, 8, 6), c, T(s * 0.2, -0.05, 0.05)), part(sph(0.08, 8, 6), c, T(s * 0.11, -0.32, 0.08))); }
      P.push(part(sph(0.07, 8, 6), m, T(0, 0.16, 0.14)), part(sph(0.025, 5, 4), 0x222222, T(0, 0.19, 0.2)));
      P.push(part(sph(0.02, 5, 4), 0x222222, T(-0.06, 0.25, 0.15)), part(sph(0.02, 5, 4), 0x222222, T(0.06, 0.25, 0.15)));
      P.push(part(box(0.2, 0.06, 0.06), 0xd8322f, T(0, 0.06, 0.12)), part(sph(0.13, 10, 8), m, T(0, -0.12, 0.12, 0, 0, 0, 1, 1, 0.4)));
      break;
    }
    case 'sock':
      P.push(part(box(0.24, 0.42, 0.12), 0xd8322f, T(0, 0.05, 0)));
      P.push(part(box(0.36, 0.18, 0.12), 0xd8322f, T(0.06, -0.2, 0)));
      P.push(part(box(0.28, 0.12, 0.14), 0xffffff, T(0, 0.28, 0)));
      P.push(part(box(0.12, 0.18, 0.13), 0xffffff, T(0.19, -0.2, 0)), part(box(0.25, 0.04, 0.125), 0x2f8f5a, T(0, 0.02, 0)));
      break;
    case 'penguin':
      P.push(part(sph(0.22, 12, 10), 0x22262e, T(0, -0.05, 0, 0, 0, 0, 1, 1.3, 1)));
      P.push(part(sph(0.17, 12, 10), 0xffffff, T(0, -0.08, 0.08, 0, 0, 0, 1, 1.2, 0.8)));
      P.push(part(cone(0.05, 0.1, 6), 0xf2a33a, T(0, 0.12, 0.2, Math.PI / 2, 0, 0)));
      P.push(part(sph(0.025, 5, 4), 0xffffff, T(-0.07, 0.18, 0.17)), part(sph(0.025, 5, 4), 0xffffff, T(0.07, 0.18, 0.17)));
      P.push(part(box(0.32, 0.06, 0.24), 0xd8322f, T(0, 0.05, 0)), part(cone(0.14, 0.2, 10), 0xd8322f, T(0, 0.36, 0)), part(sph(0.04, 6, 4), 0xffffff, T(0, 0.47, 0)));
      for (const s of [-1, 1]) P.push(part(box(0.06, 0.03, 0.12), 0xf2a33a, T(s * 0.08, -0.33, 0.06)));
      break;
    case 'snowdoll':
      P.push(part(sph(0.2, 12, 10), 0xffffff, T(0, -0.15, 0)), part(sph(0.15, 12, 10), 0xffffff, T(0, 0.15, 0)));
      P.push(part(cyl(0.1, 0.1, 0.14, 10), 0x22262e, T(0, 0.35, 0)), part(cyl(0.16, 0.16, 0.02, 10), 0x22262e, T(0, 0.28, 0)));
      P.push(part(cone(0.03, 0.12, 6), 0xf2913a, T(0, 0.15, 0.17, Math.PI / 2, 0, 0)), part(box(0.3, 0.05, 0.05), 0x2f8f5a, T(0, 0.02, 0.06)));
      P.push(part(sph(0.02, 5, 4), 0x222222, T(-0.05, 0.2, 0.13)), part(sph(0.02, 5, 4), 0x222222, T(0.05, 0.2, 0.13)));
      break;
    case 'santa':
      P.push(part(sph(0.2, 12, 10), 0xd8322f, T(0, -0.12, 0, 0, 0, 0, 1, 1.1, 1)));
      P.push(part(box(0.42, 0.05, 0.42), 0x222222, T(0, -0.1, 0)));
      P.push(part(sph(0.13, 10, 8), 0xf1c7a0, T(0, 0.17, 0)), part(sph(0.12, 10, 8), 0xffffff, T(0, 0.1, 0.06, 0, 0, 0, 1, 1, 0.8)));
      P.push(part(cone(0.13, 0.24, 10), 0xd8322f, T(0, 0.38, 0, -0.2, 0, 0)), part(cyl(0.14, 0.14, 0.04, 10), 0xffffff, T(0, 0.27, 0)), part(sph(0.04, 6, 4), 0xffffff, T(0, 0.5, -0.05)));
      P.push(part(sph(0.018, 5, 4), 0x222222, T(-0.04, 0.2, 0.12)), part(sph(0.018, 5, 4), 0x222222, T(0.04, 0.2, 0.12)));
      break;
    case 'globe':
      P.push(part(cyl(0.2, 0.24, 0.12, 14), 0x8a5a33, T(0, -0.26, 0)));
      P.push(part(sph(0.26, 14, 12), 0xcfeaff, T(0, 0.02, 0)));
      P.push(part(cone(0.1, 0.22, 7), 0x2f7d4a, T(0, 0.0, 0)), part(sph(0.15, 10, 6), 0xffffff, T(0, -0.15, 0, 0, 0, 0, 1, 0.35, 1)));
      break;
    case 'angel':
      P.push(part(cone(0.18, 0.42, 10), 0xfdf8ec, T(0, -0.12, 0)));
      P.push(part(sph(0.11, 10, 8), 0xf1c7a0, T(0, 0.15, 0)), part(new THREE.TorusGeometry(0.09, 0.02, 6, 14), 0xf2c14e, T(0, 0.32, 0, Math.PI / 2, 0, 0)));
      for (const s of [-1, 1]) P.push(part(sph(0.15, 8, 6), 0xffffff, T(s * 0.14, 0.02, -0.06, 0, 0, 0, 0.6, 1, 0.25)));
      P.push(part(sph(0.12, 8, 6), 0xf0cd6a, T(0, 0.19, -0.03, 0, 0, 0, 1, 0.9, 1)));
      break;
    case 'nutcracker':
      P.push(part(box(0.2, 0.24, 0.16), 0xd8322f, T(0, -0.02, 0)), part(box(0.21, 0.04, 0.17), 0xf2c14e, T(0, -0.1, 0)));
      for (const s of [-1, 1]) P.push(part(box(0.08, 0.24, 0.09), 0x1f2f5a, T(s * 0.05, -0.27, 0)), part(box(0.05, 0.2, 0.06), 0xd8322f, T(s * 0.13, 0.0, 0)));
      P.push(part(box(0.16, 0.16, 0.15), 0xf1c7a0, T(0, 0.18, 0)), part(box(0.14, 0.05, 0.03), 0xffffff, T(0, 0.12, 0.08)));
      P.push(part(cyl(0.09, 0.09, 0.18, 10), 0x22262e, T(0, 0.35, 0)), part(box(0.19, 0.03, 0.03), 0xf2c14e, T(0, 0.3, 0.09)));
      break;
    case 'rudolph':
      P.push(part(sph(0.2, 12, 10), 0x8a5a33, T(0, -0.1, 0, 0, 0, 0, 1, 1.05, 1)));
      P.push(part(sph(0.14, 10, 8), 0x8a5a33, T(0, 0.2, 0.02)), part(sph(0.06, 8, 6), 0xe02a2a, T(0, 0.17, 0.15)));
      P.push(part(sph(0.02, 5, 4), 0x222222, T(-0.05, 0.25, 0.12)), part(sph(0.02, 5, 4), 0x222222, T(0.05, 0.25, 0.12)));
      for (const s of [-1, 1]) { P.push(part(cyl(0.015, 0.02, 0.18, 5), 0x5a3a22, T(s * 0.08, 0.38, 0, 0, 0, -s * 0.4)), part(cyl(0.012, 0.015, 0.08, 5), 0x5a3a22, T(s * 0.13, 0.42, 0, 0, 0, -s * 1.2))); }
      P.push(part(box(0.26, 0.05, 0.2), 0x2f8f5a, T(0, 0.06, 0)));
      break;
    case 'holly':
      P.push(part(cyl(0.025, 0.035, 1.0, 6), 0x5a3a22, T(0, 0, 0, 0, 0, Math.PI / 2)));
      for (let i = 0; i < 6; i++) {
        const x = -0.36 + i * 0.15 + (i % 2) * 0.03, s = i % 2 ? 1 : -1, c = i % 3 ? 0x1f6b38 : 0x2a8048;
        P.push(part(sph(0.12, 8, 5), c, T(x + 0.04, s * 0.11, 0.01, 0, 0, s * 0.55, 1.5, 0.62, 0.2)));
      }
      for (const [bx, by] of [[-0.12, 0.02], [0.2, -0.01]]) for (let k = 0; k < 3; k++) P.push(part(sph(0.05, 8, 6), 0xd61f2a, T(bx + (k - 1) * 0.055, by + (k % 2) * 0.05, 0.07)));
      break;
    case 'snowfir':
      P.push(part(cyl(0.025, 0.035, 1.0, 6), COLORS.twig, T(0, 0, 0, 0, 0, Math.PI / 2)));
      for (let i = 0; i < 5; i++) {
        const x = -0.35 + i * 0.17, s = 1 - i * 0.12;
        P.push(part(cone(0.17 * s, 0.32 * s, 7), i % 2 ? 0x1f5e3a : 0x174a2d, T(x, 0.06, 0.06, 0.4, 0, -Math.PI / 2)));
        P.push(part(cone(0.17 * s, 0.32 * s, 7), i % 2 ? 0x174a2d : 0x1f5e3a, T(x, -0.02, -0.08, -0.5, 0, -Math.PI / 2)));
        P.push(part(sph(0.1 * s + 0.03, 7, 4), 0xffffff, T(x + 0.03, 0.17, 0, 0, 0, 0, 1.5, 0.45, 1.3)));
      }
      break;
    case 'mistletoe':
      P.push(part(cyl(0.02, 0.03, 0.8, 6), 0x7a8a3a, T(0, -0.05, 0, 0, 0, 0.25)));
      P.push(part(cyl(0.015, 0.022, 0.4, 5), 0x7a8a3a, T(0.12, 0.18, 0.02, 0, 0, -0.55)));
      for (const [x, y, a] of [[-0.12, 0.2, 0.9], [0.0, 0.32, 0.2], [0.26, 0.3, -0.7], [0.1, 0.05, -1.2], [-0.2, -0.05, 1.3]]) {
        P.push(part(sph(0.1, 7, 4), 0x8fbf5a, T(x, y, 0.03, 0, 0, a, 0.45, 1.3, 0.22)));
        P.push(part(sph(0.1, 7, 4), 0x7aab4a, T(x + 0.05, y - 0.02, -0.03, 0, 0, a - 0.6, 0.45, 1.25, 0.22)));
      }
      for (const [x, y] of [[0.02, 0.2], [0.06, 0.16], [-0.02, 0.15], [0.16, 0.12]]) P.push(part(sph(0.04, 7, 5), 0xf6f6ee, T(x, y, 0.06)));
      P.push(part(new THREE.TorusGeometry(0.08, 0.03, 6, 12), 0xd8322f, T(-0.13, -0.3, 0.02, 0, 0.3, 0, 1, 0.7, 1)));
      P.push(part(new THREE.TorusGeometry(0.08, 0.03, 6, 12), 0xd8322f, T(0.03, -0.36, 0.02, 0, -0.3, 0, 1, 0.7, 1)));
      P.push(part(sph(0.05, 8, 6), 0xb82530, T(-0.05, -0.33, 0.03)));
      P.push(part(box(0.05, 0.2, 0.02), 0xd8322f, T(-0.1, -0.45, 0.03, 0, 0, -0.3)), part(box(0.05, 0.2, 0.02), 0xd8322f, T(0.01, -0.46, 0.03, 0, 0, 0.3)));
      break;
    case 'birch':
      P.push(part(cyl(0.04, 0.055, 1.0, 8), 0xefebe0, T(0, -0.03, 0, 0, 0, 0.3)));
      P.push(part(cyl(0.018, 0.028, 0.42, 6), 0xe6e1d4, T(0.12, 0.22, 0, 0, 0, -0.55)));
      P.push(part(cyl(0.014, 0.022, 0.3, 5), 0x6e4a2a, T(-0.2, 0.04, 0.04, 0.4, 0, 1.1)));
      for (let i = 0; i < 9; i++) {
        const t = -0.42 + i * 0.1 + ((i * 37) % 7) * 0.008, a = i * 2.3;
        P.push(part(box(0.025 + (i % 3) * 0.012, 0.018, 0.04), 0x26262a, T(-Math.sin(0.3) * t + Math.cos(a) * 0.04 * 0.3, Math.cos(0.3) * t - 0.03, Math.sin(a) * 0.045, a, 0, 0.3 + Math.PI / 2)));
      }
      P.push(part(sph(0.05, 6, 4), 0xffffff, T(0.05, 0.12, 0.02, 0, 0, 0, 1.8, 0.5, 1)));
      break;
    case 'goldbranch':
      P.push(part(cyl(0.03, 0.045, 1.0, 7), 0xe0ac2e, T(0, -0.04, 0, 0, 0, 0.3)));
      P.push(part(cyl(0.016, 0.026, 0.42, 6), 0xf2c94a, T(0.13, 0.2, 0, 0, 0, -0.55)));
      P.push(part(cyl(0.014, 0.022, 0.32, 5), 0xf2c94a, T(-0.18, 0.06, 0.04, 0.4, 0, 1.05)));
      for (const [x, y, z] of [[0.3, 0.32, 0], [-0.3, 0.12, 0.06], [0.08, 0.1, 0.05], [-0.06, -0.24, 0.04], [0.18, 0.42, 0.02]]) {
        P.push(part(starGeo(0.07, 0.03, 0.03), 0xfff3b0, T(x, y, z)));
      }
      P.push(part(sph(0.05, 8, 6), 0xffe680, T(0.38, 0.42, 0)));
      break;
    case 'mitten': {
      const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(-0.2 + t * 0.4, 0.3 + Math.sin(t * Math.PI) * 0.14, 0)); }
      P.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.012, 4), 0xf6f0e0));
      for (const s of [-1, 1]) {
        const c = s < 0 ? 0xd8322f : 0xc42a2a, x = s * 0.2;
        P.push(part(sph(0.13, 10, 8), c, T(x, -0.08, 0, 0, 0, s * 0.12, 0.95, 1.35, 0.5)));
        P.push(part(sph(0.055, 8, 6), c, T(x - s * 0.12, -0.02, 0, 0, 0, s * 0.6, 0.8, 1.4, 0.8)));
        P.push(part(cyl(0.1, 0.1, 0.09, 10), 0xffffff, T(x + s * 0.02, 0.15, 0, 0, 0, s * 0.12, 1, 1, 0.6)));
        P.push(part(box(0.14, 0.025, 0.075), 0xffffff, T(x, -0.1, 0.02, 0, 0, s * 0.12)));
        P.push(part(box(0.025, 0.025, 0.075), 0x2f8f5a, T(x, -0.06, 0.03, 0, 0, s * 0.12)));
      }
      break;
    }
    case 'cocoa':
      P.push(part(cyl(0.18, 0.16, 0.36, 16), 0xf6f2ea, T(0, -0.06, 0)));
      P.push(part(cyl(0.185, 0.185, 0.07, 16), 0xd8322f, T(0, -0.02, 0)));
      P.push(part(cyl(0.165, 0.165, 0.02, 16), 0x5a3220, T(0, 0.11, 0)));
      P.push(part(new THREE.TorusGeometry(0.09, 0.03, 6, 12, Math.PI), 0xf6f2ea, T(0.18, -0.06, 0, 0, 0, -Math.PI / 2)));
      for (const [x, z, a] of [[-0.06, 0.04, 0.3], [0.05, -0.05, 1.1], [0.07, 0.07, 0.6], [-0.05, -0.07, 1.8]]) P.push(part(box(0.07, 0.06, 0.07), 0xffffff, T(x, 0.14, z, 0.2, a, 0.1)));
      P.push(part(sph(0.03, 6, 4), 0xf4b8c8, T(0.0, 0.16, 0.0)));
      break;
    case 'lantern':
      P.push(part(box(0.26, 0.04, 0.26), 0x2b2d33, T(0, -0.24, 0)));
      P.push(lanternGlass());
      for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) P.push(part(box(0.025, 0.36, 0.025), 0x2b2d33, T(x * 0.11, -0.05, z * 0.11)));
      P.push(part(cone(0.19, 0.14, 4), 0x2b2d33, T(0, 0.2, 0, 0, Math.PI / 4, 0)));
      P.push(part(new THREE.TorusGeometry(0.06, 0.015, 5, 12), 0x2b2d33, T(0, 0.31, 0)));
      P.push(part(sph(0.045, 6, 4), 0xffffff, T(0.04, 0.29, 0.03, 0, 0, 0, 1.5, 0.5, 1.2)));
      break;
    case 'polarbear': {
      const c = 0xf4f3ee, m = 0xe4ded0;
      P.push(part(sph(0.22, 12, 10), c, T(0, -0.12, 0, 0, 0, 0, 1, 1.1, 0.9)));
      P.push(part(sph(0.17, 12, 10), c, T(0, 0.2, 0)));
      for (const s of [-1, 1]) { P.push(part(sph(0.055, 8, 6), c, T(s * 0.12, 0.33, 0)), part(sph(0.03, 6, 4), m, T(s * 0.12, 0.33, 0.035))); P.push(part(sph(0.08, 8, 6), c, T(s * 0.2, -0.05, 0.05)), part(sph(0.085, 8, 6), c, T(s * 0.11, -0.32, 0.08))); }
      P.push(part(sph(0.08, 8, 6), m, T(0, 0.15, 0.13, 0, 0, 0, 1, 0.85, 1)), part(sph(0.03, 6, 4), 0x1d1d22, T(0, 0.18, 0.2)));
      P.push(part(sph(0.02, 5, 4), 0x1d1d22, T(-0.06, 0.25, 0.15)), part(sph(0.02, 5, 4), 0x1d1d22, T(0.06, 0.25, 0.15)));
      P.push(part(cyl(0.16, 0.16, 0.07, 12), 0x3f7fd0, T(0, 0.05, 0)), part(box(0.07, 0.2, 0.04), 0x3f7fd0, T(0.09, -0.05, 0.14, 0, 0, 0.15)));
      break;
    }
    default:
      P.push(part(sph(0.3), 0xffffff));
  }
  return merge(P);
}

export function emptyInventory() {
  const inv = {}; for (const k of Object.keys(MATERIALS)) inv[k] = 0; return inv;
}

export function catCount(inv, cat) {
  let n = 0; for (const [k, v] of Object.entries(inv)) if (MATERIALS[k]?.cat === cat) n += v; return n;
}

// the materials a tree takes: exactly what each category needs, no more. Taken round the kinds
// in turn (gift-box decorations first, then the kinds there are most of), so the tree gets a mix
// and the rest stays in the bag for the next one.
// what goes on the tree: in each group (branches, decorations) the materials the player ticked,
// 10 in all, shared out among them at random (each ticked one gets at least one while there's room),
// never more of one than the player has. The same seed always gives the same share-out.
export function pickForTree(inv, sel, seed = 1) {
  const used = {}, r = mulberry32((seed * 7919 + 17) >>> 0);
  for (const [c, d] of Object.entries(CATS)) {
    const ids = Object.keys(MATERIALS).filter(k => MATERIALS[k].cat === c && (inv[k] || 0) > 0 && (!sel || sel.has(k)));
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    // 10 are needed; with more of the chosen materials in the bag, the tree takes more of them, up to 15
    let left = Math.min(15, Math.max(d.need, ids.reduce((a, k) => a + inv[k], 0)));
    for (const k of ids) { if (left <= 0) break; used[k] = 1; left--; }
    const w = Object.fromEntries(ids.map(k => [k, 0.15 + r()]));
    while (left > 0) {
      const cand = ids.filter(k => (used[k] || 0) < inv[k]); if (!cand.length) break;
      let t = r() * cand.reduce((a, k) => a + w[k], 0), k = cand[cand.length - 1];
      for (const q of cand) { t -= w[q]; if (t <= 0) { k = q; break; } }
      used[k] = (used[k] || 0) + 1; left--;
    }
  }
  return used;
}
// how many of the ticked materials in a group the player has
export function selCount(inv, sel, cat) { return Object.keys(MATERIALS).filter(k => MATERIALS[k].cat === cat && (!sel || sel.has(k))).reduce((a, k) => a + (inv[k] || 0), 0); }
export function canBuildSel(inv, sel) { return Object.entries(CATS).every(([c, d]) => selCount(inv, sel, c) >= d.need); }

export function canBuild(inv) {
  return Object.entries(CATS).every(([c, d]) => catCount(inv, c) >= d.need);
}
