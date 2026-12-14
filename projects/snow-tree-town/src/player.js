import { lampify } from './lamplight.js';
import * as THREE from 'three';
import { part, merge, T, box, cyl, sph, cone } from './geo.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
// a box with rounded edges (radius a share of its thinnest side) for soft, toy-like clothes
const rbox = (w, h, d, k = 0.42) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * k);

const mat = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
const mk = (parts) => { const m = new THREE.Mesh(merge(parts), mat); m.castShadow = true; return m; };

// Wardrobe: five slots, each item has a price (0 = owned from the start)
export const OUTFITS = {
  face: { name: '얼굴', items: [
    { id: 'smile', name: '방긋', price: 0 }, { id: 'rosy', name: '발그레', price: 8 }, { id: 'wink', name: '찡긋 윙크', price: 12 },
    { id: 'glasses', name: '동글 안경', price: 18 }, { id: 'beard', name: '산타 수염', price: 30 },
    { id: 'sparkle', name: '반짝 별눈', price: 0, hidden: true },
  ] },
  hair: { name: '머리', items: [
    { id: 'red', name: '빨강 곱슬 + 귀마개', price: 0 }, { id: 'brown', name: '갈색 단발', price: 10 }, { id: 'blonde', name: '금발 양갈래', price: 16 },
  ] },
  hat: { name: '모자', items: [
    { id: 'none', name: '모자 없음', price: 0 },
    { id: 'beanie', name: '방울 비니', price: 18 }, { id: 'santa', name: '산타 모자', price: 30 }, { id: 'antler', name: '루돌프 머리띠', price: 26 },
    { id: 'crown', name: '황금 왕관', price: 0, hidden: true },
  ] },
  top: { name: '상의', items: [
    { id: 'green', name: '초록 스웨터', price: 0 }, { id: 'red', name: '빨강 스웨터', price: 10 }, { id: 'snow', name: '눈꽃 니트', price: 18 },
    { id: 'rudolph', name: '루돌프 스웨터', price: 22 }, { id: 'puffer', name: '하늘 패딩', price: 24 }, { id: 'santa', name: '산타 코트', price: 36 },
    { id: 'gold', name: '반짝 금빛 니트', price: 0, hidden: true },
  ] },
  bottom: { name: '하의', items: [
    { id: 'navy', name: '남색 바지', price: 0 }, { id: 'jeans', name: '청바지', price: 8 }, { id: 'red', name: '빨강 바지', price: 12 },
    { id: 'check', name: '체크 바지', price: 16 }, { id: 'white', name: '흰 스키바지', price: 16 },
    { id: 'candy', name: '사탕 줄무늬 바지', price: 0, hidden: true },
  ] },
  shoes: { name: '신발', items: [
    { id: 'boots', name: '갈색 부츠', price: 0 }, { id: 'black', name: '검정 부츠', price: 8 }, { id: 'redboots', name: '빨강 장화', price: 12 },
    { id: 'fluffy', name: '털 부츠', price: 18 }, { id: 'elf', name: '엘프 신발', price: 22 },
    { id: 'gold', name: '황금 부츠', price: 0, hidden: true },
  ] },
  scarf: { name: '목도리', items: [
    { id: 'none', name: '옷에 맞춘 기본', price: 0 }, { id: 'red', name: '빨강 목도리', price: 8 }, { id: 'stripe', name: '줄무늬 목도리', price: 12 },
    { id: 'check', name: '초록 체크 목도리', price: 14 }, { id: 'fluffy', name: '하얀 털목도리', price: 18 },
    { id: 'rainbow', name: '무지개 목도리', price: 0, hidden: true },
  ] },
  gloves: { name: '장갑', items: [
    { id: 'none', name: '맨손', price: 0 }, { id: 'red', name: '빨강 벙어리장갑', price: 8 }, { id: 'black', name: '검정 가죽장갑', price: 10 },
    { id: 'knit', name: '눈꽃 털장갑', price: 14 }, { id: 'fluffy', name: '복슬 방울장갑', price: 18 },
    { id: 'gold', name: '반짝 별 장갑', price: 0, hidden: true }, // id kept so saves stay valid
  ] },
  // a companion rather than clothing: follows the player around (see pets.js)
  pet: { name: '펫', items: [
    { id: 'none', name: '혼자 다니기', price: 0 }, { id: 'dog', name: '강아지', price: 20 }, { id: 'cat', name: '고양이', price: 20 },
    { id: 'fox', name: '여우', price: 28 }, { id: 'deer', name: '아기 사슴', price: 32 }, { id: 'bear', name: '아기 곰', price: 36 },
    { id: 'tiger', name: '아기 호랑이', price: 40 }, { id: 'turtle', name: '거북이', price: 24 },
  ] },
  // what the pet wears (see pets.js buildAnimal)
  petwear: { name: '펫 꾸미기', items: [
    { id: 'none', name: '방울 목걸이', price: 0 }, { id: 'scarf', name: '줄무늬 목도리', price: 10 }, { id: 'ribbon', name: '분홍 리본', price: 10 },
    { id: 'santa', name: '산타 모자', price: 14 }, { id: 'rudolph', name: '루돌프 머리띠', price: 16 }, { id: 'sweater', name: '뜨개 스웨터', price: 18 },
    { id: 'crown', name: '꼬마 왕관', price: 0, hidden: true },
  ] },
};
export const DEFAULT_LOOK = { face: 'smile', hair: 'red', hat: 'none', top: 'green', bottom: 'navy', shoes: 'boots', scarf: 'none', gloves: 'none', pet: 'none', petwear: 'none' };

const SKIN = 0xf1c7a0;
// flat 5-point star, facing +z
function starGeo5(ro, ri, depth) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? ri : ro; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g;
}
const TOPS = {
  green: { c: 0x2f8f5a, scarf: 0xf2c14e }, red: { c: 0xc8302d, scarf: 0xffffff }, snow: { c: 0xf2f5fa, scarf: 0x3f7fb0 },
  rudolph: { c: 0x8a5a33, scarf: 0x2f8f5a }, puffer: { c: 0x7fc4ec, scarf: null }, santa: { c: 0xd8322f, scarf: null },
  gold: { c: 0xe6b437, scarf: 0xd8322f },
};
const BOTTOMS = { navy: 0x3a4a6a, jeans: 0x4f7fb5, red: 0xc8302d, check: 0x2f6f4a, white: 0xeef2f7, candy: 0xf7f7f7 };
const SHOES = { boots: 0x4a3326, black: 0x22262c, redboots: 0xd8322f, fluffy: 0xf4efe6, elf: 0x2f8f5a, gold: 0xf2c14e };
// hair colours the player can pick on the hair tab (null: each style's own colour)
export const HAIR_COLORS = [
  { id: 'red', name: '빨강', c: 0xe0402f }, { id: 'brown', name: '갈색', c: 0x6b4226 }, { id: 'blonde', name: '금발', c: 0xf0cd6a },
  { id: 'black', name: '검정', c: 0x2b2522 }, { id: 'orange', name: '주황', c: 0xe0782f }, { id: 'pink', name: '분홍', c: 0xf29ab8 },
  { id: 'sky', name: '하늘', c: 0x7fbfe8 }, { id: 'silver', name: '은발', c: 0xd5d9e0 },
];
// main colour of the hat (null: each hat's own colour)
export const HAT_COLORS = [
  { id: 'red', name: '빨강', c: 0xd8322f }, { id: 'blue', name: '파랑', c: 0x3f7fb0 }, { id: 'green', name: '초록', c: 0x2f8f5a },
  { id: 'pink', name: '분홍', c: 0xf28bb0 }, { id: 'purple', name: '보라', c: 0x7a4fb0 }, { id: 'yellow', name: '노랑', c: 0xf2c14e },
  { id: 'sky', name: '하늘', c: 0x8fcbef }, { id: 'black', name: '검정', c: 0x2b2d33 },
];
const HAIRC = { red: 0xe0402f, brown: 0x6b4226, blonde: 0xf0cd6a, beanie: 0x6b4226, santa: 0xb87a3a, antler: 0x3a2a22, crown: 0x8a4b2a };

const GLOVES = {
  red: { c: 0xd8322f, cuff: 0xffffff }, black: { c: 0x26292f }, knit: { c: 0xf4f6fa, cuff: 0xd8322f, dot: 0xd8322f },
  fluffy: { c: 0x8fc6ea, cuff: 0xffffff, pom: 0xffffff }, gold: { c: 0x5a3fb0, cuff: 0xf2c14e, star: 0xf2c14e },
};
function scarfParts(id) {
  const P = [];
  const band = (c) => P.push(part(rbox(0.68, 0.15, 0.48), c, T(0, 1.25, 0)));
  const tail = (cols, w = 0.17, t = 0.06) => cols.forEach((c, i) => P.push(part(rbox(w, 0.4 / cols.length + 0.005, t), c, T(0.16 + i * 0.006, 1.15 - (i + 0.5) * 0.4 / cols.length, 0.25, 0.1, 0, 0.1))));
  if (id === 'red') { band(0xd8322f); tail([0xd8322f, 0xd8322f, 0xffffff]); }
  if (id === 'stripe') { band(0xd8322f); P.push(part(rbox(0.69, 0.04, 0.49), 0xffffff, T(0, 1.25, 0))); tail([0xd8322f, 0xffffff, 0xd8322f, 0xffffff, 0xd8322f]); }
  if (id === 'check') { band(0x2f6f4a); P.push(part(rbox(0.69, 0.03, 0.49), 0xc8302d, T(0, 1.27, 0))); tail([0x2f6f4a, 0xc8302d, 0x2f6f4a, 0xf2c14e]); }
  if (id === 'fluffy') { P.push(part(rbox(0.72, 0.2, 0.52), 0xfbfbfd, T(0, 1.25, 0))); tail([0xfbfbfd, 0xfbfbfd], 0.2, 0.09); P.push(part(sph(0.07, 6, 4), 0xfbfbfd, T(0.18, 0.92, 0.28))); }
  if (id === 'rainbow') { band(0xd8322f); P.push(part(rbox(0.69, 0.05, 0.49), 0xf2c14e, T(0, 1.24, 0))); tail([0xd8322f, 0xf2913a, 0xf2c14e, 0x2f8f5a, 0x3f7fb0, 0x7a4fb0]); }
  return P;
}

// hats used to be hair styles: an old save wearing one gets the default hair with that hat on top
const HAT_IDS = ['beanie', 'santa', 'antler', 'crown'];
export function migrateLook(look) {
  if (HAT_IDS.includes(look.hair)) look = { ...look, hat: look.hat && look.hat !== 'none' ? look.hat : look.hair, hair: 'red' };
  if (!HAIRC[look.hair] || !['red', 'brown', 'blonde'].includes(look.hair)) look = { ...look, hair: 'red' };
  return look;
}
export function migrateOwned(owned = {}) {
  const hair = owned.hair || [], moved = hair.filter(i => HAT_IDS.includes(i));
  if (!moved.length) return owned;
  return { ...owned, hair: hair.filter(i => !HAT_IDS.includes(i)), hat: [...new Set([...(owned.hat || []), ...moved])] };
}

// Chunky toy-like character, ~1.6 m tall
export function buildCharacter(look = DEFAULT_LOOK) {
  look = migrateLook({ ...DEFAULT_LOOK, ...look });
  const top = TOPS[look.top] || TOPS.green, pants = BOTTOMS[look.bottom] ?? BOTTOMS.navy, shoe = SHOES[look.shoes] ?? SHOES.boots, hairC = HAIR_COLORS.find(c => c.id === look.hairColor)?.c ?? HAIRC[look.hair] ?? HAIRC.red;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  // torso
  const tp = [part(rbox(0.62, 0.62, 0.42, 0.28), top.c, T(0, 0.95, 0))];
  if (look.scarf && look.scarf !== 'none') tp.push(...scarfParts(look.scarf));
  else if (top.scarf != null) tp.push(part(rbox(0.66, 0.14, 0.46), top.scarf, T(0, 1.25, 0)), part(rbox(0.16, 0.34, 0.06), top.scarf, T(0.16, 1.08, 0.24, 0.1, 0, 0.1)));
  tp.push(part(rbox(0.6, 0.12, 0.44), look.top === 'santa' ? 0x222222 : 0x6b4a2e, T(0, 0.7, 0)));
  if (look.top === 'santa') {
    tp.push(part(box(0.16, 0.14, 0.03), 0xf2c14e, T(0, 0.7, 0.225)));
    tp.push(part(box(0.12, 0.62, 0.03), 0xffffff, T(0, 0.98, 0.215)));
    tp.push(part(rbox(0.66, 0.1, 0.46), 0xffffff, T(0, 1.26, 0)));
  }
  if (look.top === 'rudolph') {
    tp.push(part(cyl(0.15, 0.15, 0.03, 14), 0xc79a6a, T(0, 0.98, 0.215, Math.PI / 2, 0, 0)));
    tp.push(part(sph(0.06, 8, 6), 0xe02a2a, T(0, 0.95, 0.24)));
    tp.push(part(sph(0.025, 5, 4), 0x222222, T(-0.06, 1.03, 0.235)), part(sph(0.025, 5, 4), 0x222222, T(0.06, 1.03, 0.235)));
    tp.push(part(box(0.03, 0.14, 0.03), 0x5a3a22, T(-0.1, 1.15, 0.22, 0, 0, 0.4)), part(box(0.03, 0.14, 0.03), 0x5a3a22, T(0.1, 1.15, 0.22, 0, 0, -0.4)));
  }
  if (look.top === 'gold') {
    tp.push(part(starGeo5(0.13, 0.06, 0.03), 0xffffff, T(0, 0.98, 0.225)));
    for (const [x, y] of [[-0.2, 0.82], [0.2, 1.1], [0.18, 0.8], [-0.18, 1.08]]) tp.push(part(sph(0.025, 5, 4), 0xfff4c0, T(x, y, 0.22)));
  }
  if (look.top === 'puffer') for (let i = 0; i < 3; i++) tp.push(part(rbox(0.66, 0.04, 0.46), 0x5aa6d8, T(0, 0.8 + i * 0.17, 0)));
  if (look.top === 'snow') for (const [x, y] of [[-0.15, 0.9], [0.14, 1.05], [0.02, 0.82], [-0.05, 1.12]]) { tp.push(part(box(0.1, 0.02, 0.02), 0x3f7fb0, T(x, y, 0.215, 0, 0, 0.5)), part(box(0.1, 0.02, 0.02), 0x3f7fb0, T(x, y, 0.215, 0, 0, -0.5)), part(box(0.02, 0.1, 0.02), 0x3f7fb0, T(x, y, 0.215))); }
  body.add(mk(tp));
  // head
  const head = new THREE.Group(); head.position.set(0, 1.32, 0); body.add(head);
  const hp = [part(sph(0.36, 16, 12), SKIN, T(0, 0.34, 0, 0, 0, 0, 1, 0.95, 0.95))];
  // face
  const f = look.face;
  if (f === 'sparkle') { for (const s of [-1, 1]) hp.push(part(starGeo5(0.07, 0.03, 0.03), 0xf2b632, T(s * 0.12, 0.32, 0.335)), part(sph(0.018, 5, 4), 0xffffff, T(s * 0.12 + 0.02, 0.34, 0.355))); }
  else if (f === 'wink') { hp.push(part(sph(0.045, 6, 4), 0x222222, T(-0.12, 0.32, 0.33)), part(box(0.1, 0.025, 0.03), 0x222222, T(0.12, 0.33, 0.33, 0, 0, 0.2))); }
  else hp.push(part(sph(0.045, 6, 4), 0x222222, T(-0.12, 0.32, 0.33)), part(sph(0.045, 6, 4), 0x222222, T(0.12, 0.32, 0.33)));
  const cheek = f === 'rosy' ? 0.075 : 0.05;
  hp.push(part(sph(cheek, 6, 4), f === 'rosy' ? 0xf27a7a : 0xf09a8a, T(-0.2, 0.24, 0.29)), part(sph(cheek, 6, 4), f === 'rosy' ? 0xf27a7a : 0xf09a8a, T(0.2, 0.24, 0.29)));
  if (f === 'rosy' || f === 'wink' || f === 'sparkle') hp.push(part(new THREE.TorusGeometry(0.06, 0.015, 4, 10, Math.PI), 0x7a3a2a, T(0, 0.22, 0.335, 0, 0, Math.PI)));
  else hp.push(part(box(0.1, 0.03, 0.03), 0x7a3a2a, T(0, 0.2, 0.34)));
  if (f === 'glasses') { for (const s of [-1, 1]) hp.push(part(new THREE.TorusGeometry(0.085, 0.015, 5, 14), 0x2a2f3a, T(s * 0.12, 0.32, 0.35))); hp.push(part(box(0.07, 0.015, 0.015), 0x2a2f3a, T(0, 0.33, 0.355))); }
  if (f === 'beard') { hp.push(part(sph(0.24, 10, 8), 0xffffff, T(0, 0.1, 0.18, 0, 0, 0, 1.15, 1, 0.7)), part(sph(0.08, 6, 4), 0xffffff, T(-0.08, 0.2, 0.34, 0, 0, 0, 1.4, 0.6, 0.6)), part(sph(0.08, 6, 4), 0xffffff, T(0.08, 0.2, 0.34, 0, 0, 0, 1.4, 0.6, 0.6))); }
  // hair, then any hat over it (a beanie or Santa hat covers the top of the hair: only the sides show)
  const hatC = HAT_COLORS.find(c => c.id === look.hatColor)?.c;
  const h = look.hair, hat = look.hat, covered = hat === 'beanie' || hat === 'santa';
  if (!covered) {
    hp.push(part(sph(0.4, 16, 12), hairC, T(0, 0.46, -0.05, 0, 0, 0, 1.02, 0.9, 1.02)));
    // a soft fringe: a few rounded locks of slightly different sizes swept across the forehead
    for (const [a, sz, dy, tilt] of [[-0.95, 0.11, 0.04, 0.35], [-0.5, 0.13, 0.0, 0.2], [-0.05, 0.125, -0.02, -0.1], [0.4, 0.12, 0.01, -0.25], [0.88, 0.1, 0.05, -0.4]])
      hp.push(part(sph(sz, 12, 8), hairC, T(Math.sin(a) * 0.33, 0.47 + dy, Math.cos(a) * 0.3, -0.5, a, tilt, 1.3, 0.85, 0.55)));
  } else hp.push(part(rbox(0.12, 0.27, 0.3, 0.5), hairC, T(0.33, 0.33, -0.08)), part(rbox(0.12, 0.27, 0.3, 0.5), hairC, T(-0.33, 0.33, -0.08)));
  if (h === 'red' && !covered) {
    hp.push(part(sph(0.09, 8, 6), 0xffffff, T(0.36, 0.32, 0)), part(sph(0.09, 8, 6), 0xffffff, T(-0.36, 0.32, 0)));
  }
  if (h === 'brown') hp.push(part(rbox(0.18, 0.42, 0.42, 0.5), hairC, T(0.3, 0.3, -0.06)), part(rbox(0.18, 0.42, 0.42, 0.5), hairC, T(-0.3, 0.3, -0.06)), part(rbox(0.6, 0.42, 0.18, 0.5), hairC, T(0, 0.32, -0.3)));
  if (h === 'blonde') for (const s of [-1, 1]) { hp.push(part(sph(0.14, 10, 8), hairC, T(s * 0.42, 0.25, -0.12, 0, 0, 0, 0.9, 1.3, 0.9)), part(sph(0.05, 6, 4), 0xd8322f, T(s * 0.38, 0.42, -0.1))); }
  if (hat === 'beanie') {
    hp.push(part(new THREE.SphereGeometry(0.41, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hatC ?? 0x3f7fb0, T(0, 0.42, -0.02, 0, 0, 0, 1, 0.95, 1)));
    hp.push(part(new THREE.TorusGeometry(0.38, 0.085, 12, 28), 0xffffff, T(0, 0.46, -0.02, Math.PI / 2, 0, 0)));
    hp.push(part(sph(0.12, 8, 6), 0xffffff, T(0, 0.85, -0.02)));
  }
  if (hat === 'santa') {
    hp.push(part(cone(0.38, 0.7, 16), hatC ?? 0xd8322f, T(0, 0.88, -0.02)));
    hp.push(part(new THREE.TorusGeometry(0.37, 0.085, 12, 28), 0xffffff, T(0, 0.51, -0.02, Math.PI / 2, 0, 0)));
    hp.push(part(sph(0.1, 10, 8), 0xffffff, T(0, 1.25, -0.02)));
  }
  if (hat === 'crown') {
    hp.push(part(cyl(0.3, 0.3, 0.18, 10), hatC ?? 0xf2c14e, T(0, 0.82, -0.02)));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; hp.push(part(cone(0.055, 0.18, 8), hatC ?? 0xf2c14e, T(Math.cos(a) * 0.235, 1.0, Math.sin(a) * 0.235 - 0.02)), part(sph(0.045, 6, 4), [0xd8322f, 0x3f7fb0, 0x2f8f5a][i % 3], T(Math.cos(a) * 0.3, 0.82, Math.sin(a) * 0.3 - 0.02))); }
  }
  if (hat === 'antler') {
    hp.push(part(new THREE.TorusGeometry(0.4, 0.025, 4, 16, Math.PI), hatC ?? 0xd8322f, T(0, 0.46, 0.02)));
    for (const s of [-1, 1]) {
      hp.push(part(cyl(0.03, 0.035, 0.36, 5), 0x8a5f3c, T(s * 0.26, 0.98, 0, 0, 0, -s * 0.3)));
      hp.push(part(cyl(0.025, 0.03, 0.18, 5), 0x8a5f3c, T(s * 0.36, 1.02, 0, 0, 0, -s * 1.1)));
      hp.push(part(cyl(0.025, 0.03, 0.16, 5), 0x8a5f3c, T(s * 0.2, 1.1, 0, 0, 0, s * 0.6)));
      hp.push(part(sph(0.05, 6, 4), 0xf2c14e, T(s * 0.4, 0.52, 0.02)));
    }
  }
  head.add(mk(hp));
  // limbs
  const arm = (side) => {
    const g = new THREE.Group(), gl = GLOVES[look.gloves];
    const p = [part(rbox(0.18, 0.5, 0.18, 0.45), top.c, T(0, -0.25, 0))];
    if (!gl) p.push(part(rbox(0.19, 0.14, 0.21, 0.45), look.top === 'santa' ? 0xffffff : SKIN, T(0, -0.45, 0.02)));
    else {
      p.push(part(rbox(0.22, 0.17, 0.23, 0.45), gl.c, T(0, -0.47, 0.02)), part(sph(0.05, 8, 6), gl.c, T(-side * 0.11, -0.45, 0.06, 0, 0, 0, 0.8, 1, 0.9)));
      if (gl.cuff != null) p.push(part(rbox(0.235, 0.06, 0.245, 0.45), gl.cuff, T(0, -0.37, 0.02)));
      if (gl.dot != null) for (const y of [-0.44, -0.5]) p.push(part(sph(0.022, 6, 4), gl.dot, T(0, y, 0.135)));
      if (gl.pom != null) p.push(part(sph(0.055, 6, 4), gl.pom, T(side * 0.1, -0.36, 0.08)));
      if (gl.star != null) for (const sx of [-1, 1]) p.push(part(starGeo5(0.075, 0.032, 0.02), gl.star, T(0, -0.47, 0.125 * sx, 0, sx < 0 ? Math.PI : 0, 0)));
    }
    g.add(mk(p)); g.position.set(side * 0.41, 1.2, 0); return g;
  };
  const leg = (side) => {
    // thigh and shin are separate, with a knee 0.3 down, so a seated character's lower legs hang down
    const g = new THREE.Group(), p = [part(rbox(0.22, 0.38, 0.22, 0.45), pants, T(0, -0.18, 0)), part(rbox(0.22, 0.38, 0.22, 0.45), pants, T(0, -0.44, 0))];
    // stripes: a rounded cube squashed flat, so their corners follow the leg's rounded ones
    const band = rbox(0.235, 0.235, 0.235, 0.45);
    if (look.bottom === 'check') for (let i = 0; i < 4; i++) p.push(part(band, 0xc8302d, T(0, -0.1 - i * 0.14, 0, 0, 0, 0, 1, 0.065 / 0.235, 1)), part(rbox(0.235, 0.3, 0.235, 0.45), 0xc8302d, T(side * 0.04, -0.16, 0, 0, 0, 0, 0.06 / 0.235, 1, 1)), part(rbox(0.235, 0.3, 0.235, 0.45), 0xc8302d, T(side * 0.04, -0.46, 0, 0, 0, 0, 0.06 / 0.235, 1, 1)));
    if (look.bottom === 'candy') for (let i = 0; i < 5; i++) p.push(part(band, 0xd8322f, T(0, -0.06 - i * 0.12, 0, 0.25 * side, 0, 0, 1, 0.08 / 0.235, 1)));
    if (look.bottom === 'white') p.push(part(band, 0x9fb8d0, T(0, -0.2, 0, 0, 0, 0, 1, 0.075 / 0.235, 1)));
    // the chosen shoes, and a pair of ice skates swapped in for them on the ice
    const sp = [];
    if (look.shoes === 'redboots') sp.push(part(rbox(0.26, 0.3, 0.27), shoe, T(0, -0.5, 0.02)));
    if (look.shoes === 'fluffy') sp.push(part(rbox(0.28, 0.2, 0.3), shoe, T(0, -0.53, 0.03)), part(cyl(0.17, 0.17, 0.08, 10), 0xffffff, T(0, -0.42, 0)));
    sp.push(part(rbox(0.24, 0.14, 0.26), shoe, T(0, -0.57, 0.03)));
    if (look.shoes === 'gold') sp.push(part(rbox(0.26, 0.24, 0.27), shoe, T(0, -0.5, 0.02)), part(rbox(0.27, 0.04, 0.28), 0xffffff, T(0, -0.38, 0.02)));
    if (look.shoes === 'elf') { sp.push(part(cone(0.07, 0.2, 6), shoe, T(0, -0.55, 0.22, Math.PI / 2 - 0.6, 0, 0)), part(sph(0.035, 6, 4), 0xf2c14e, T(0, -0.47, 0.3))); }
    const kp = [
      part(rbox(0.26, 0.32, 0.3), 0xf4f6fa, T(0, -0.49, 0.03)),          // white skate boot
      part(rbox(0.27, 0.05, 0.31), 0xd8322f, T(0, -0.34, 0.03)),         // red cuff
      part(rbox(0.06, 0.18, 0.02), 0x9fb8d0, T(0, -0.47, 0.185)),        // laces
      part(box(0.05, 0.07, 0.3), 0x9aa0a8, T(0, -0.68, 0.03)),          // blade holder
      part(box(0.03, 0.05, 0.44), 0xe3e9f0, T(0, -0.735, 0.05)),        // blade
    ];
    const KNEE = -0.3, shin = new THREE.Group(); shin.position.y = KNEE;
    const up = [], low = [];
    for (const q of p) { q.computeBoundingBox(); (q.boundingBox.max.y + q.boundingBox.min.y) / 2 < KNEE ? low.push(q.translate(0, -KNEE, 0)) : up.push(q); }
    for (const q of sp) q.translate(0, -KNEE, 0); for (const q of kp) q.translate(0, -KNEE, 0);
    const shoes = mk(sp), skates = mk(kp); skates.visible = false;
    shin.add(mk(low), shoes, skates);
    g.add(mk(up), shin); g.position.set(side * 0.15, 0.66, 0); g.userData = { shoes, skates, shin }; return g;
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);
  body.add(armL, armR, legL, legR);
  root.userData = { body, head, armL, armR, legL, legR, wave: 0, skates: false };
  return root;
}

// put on (or take off) the ice skates: they replace the shoes, and their blades lift the body a little
export const SKATE_LIFT = 0.12;
export function wearSkates(ch, on) {
  const u = ch.userData; if (u.skates === on) return; u.skates = on;
  for (const l of [u.legL, u.legR]) { l.userData.shoes.visible = !on; l.userData.skates.visible = on; }
}

// turn the head (left/right and up/down) toward a point, the body keeps its heading
export function gazeAt(mesh, heading, c, k = 1) {
  const u = mesh.userData; if (!u.head) return;
  const p = mesh.position, s = mesh.scale.y || 1, dx = c.x - p.x, dz = c.z - p.z;
  const yaw = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(Math.atan2(dx, dz) - heading), Math.cos(Math.atan2(dx, dz) - heading))));
  const pitch = Math.atan2(c.y - (p.y + 1.5 * s), Math.hypot(dx, dz));
  u.head.rotation.y += (yaw - u.head.rotation.y) * k;
  u.head.rotation.x += (Math.max(-0.6, Math.min(0.5, -pitch)) - u.head.rotation.x) * k;
}
export function animateCharacter(ch, t, speed, mode = 'walk') {
  const u = ch.userData;
  const lastT = u.lastT; u.lastT = t;
  u.armR.rotation.z = 0; u.armL.rotation.z = 0;
  u.legL.rotation.z = u.legR.rotation.z = 0; u.body.rotation.z = 0;
  const shL = u.legL.userData.shin, shR = u.legR.userData.shin; if (shL) shL.rotation.x = shR.rotation.x = 0;
  if (mode === 'skate') {
    // gliding: lean forward, arms out for balance, one foot then the other pushing back and out
    const s = Math.min(1, speed / 5);
    const dt = lastT === undefined ? 0 : Math.min(0.1, Math.max(0, t - lastT));
    u.phase = (u.phase || 0) + dt * (2.0 + speed * 0.3);
    const push = Math.sin(u.phase);
    u.legL.rotation.x = Math.max(0, push) * 0.55 * s; u.legR.rotation.x = Math.max(0, -push) * 0.55 * s;
    u.legL.rotation.z = -Math.max(0, push) * 0.22 * s; u.legR.rotation.z = Math.max(0, -push) * 0.22 * s;
    u.armL.rotation.x = u.armR.rotation.x = -0.15; u.armL.rotation.z = -0.75 - 0.1 * push; u.armR.rotation.z = 0.75 - 0.1 * push;
    u.body.rotation.x = 0.08 + 0.22 * s; u.body.rotation.z = push * 0.07 * s; u.body.position.y = 0; u.head.rotation.y = 0;
  } else if (mode === 'sit' || mode === 'rideMoto' || mode === 'rideSleigh' || mode === 'rideHorse') {
    u.legL.rotation.x = u.legR.rotation.x = -1.45; u.armL.rotation.x = u.armR.rotation.x = -0.5;
    u.body.position.y = 0; u.body.rotation.x = 0; u.head.rotation.y = Math.sin(t * 0.6) * 0.25;
    if (shL) shL.rotation.x = shR.rotation.x = 1.4; // knees bent, lower legs hanging down
    if (mode === 'rideMoto') { // leaning in, both hands out on the grips
      u.body.rotation.x = 0.3; u.armL.rotation.x = u.armR.rotation.x = -1.3; u.armL.rotation.z = -0.3; u.armR.rotation.z = 0.3; u.head.rotation.y = 0;
      u.legL.rotation.x = u.legR.rotation.x = -1.15; u.legL.rotation.z = 0.18; u.legR.rotation.z = -0.18; if (shL) shL.rotation.x = shR.rotation.x = 1.0;
    } else if (mode === 'rideHorse') { // astride the carousel horse, both hands on the pole in front
      u.body.rotation.x = 0.05; u.armL.rotation.x = u.armR.rotation.x = -1.35; u.armL.rotation.z = -0.22; u.armR.rotation.z = 0.22; u.head.rotation.y *= 0.5;
      u.legL.rotation.x = u.legR.rotation.x = -0.35; u.legL.rotation.z = -0.45; u.legR.rotation.z = 0.45; if (shL) shL.rotation.x = shR.rotation.x = 0.3;
    } else if (mode === 'rideSleigh') { // both hands out in front, holding the reins
      u.body.rotation.x = 0.06; u.armL.rotation.x = u.armR.rotation.x = -1.0 + Math.sin(t * 3) * 0.04; u.armL.rotation.z = 0.08; u.armR.rotation.z = -0.08; u.head.rotation.y *= 0.4;
    }
  } else {
    const s = Math.min(1, speed / 6);
    // advance the stride phase by this frame's step only, so speeding up never makes the legs jump
    const dt = lastT === undefined ? 0 : Math.min(0.1, Math.max(0, t - lastT));
    u.phase = (u.phase || 0) + dt * (6 + speed * 0.9);
    if (s < 0.02) u.phase = 0; // standing: next step starts from a neutral pose
    const f = u.phase;
    const sw = Math.sin(f) * 0.9 * s;
    u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
    u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8;
    u.body.position.y = Math.abs(Math.sin(f)) * 0.08 * s + (s < 0.05 ? Math.sin(t * 2) * 0.01 : 0);
    u.body.rotation.x = s * 0.12; u.head.rotation.y = 0;
    if (mode === 'jump') { u.legL.rotation.x = -0.6; u.legR.rotation.x = 0.3; u.armL.rotation.x = u.armR.rotation.x = -2.6; }
    if (mode === 'roll') {
      // pushing a snowball along: bent over it, both hands on the ball (low for a small one, out in
      // front for a big one), one hand then the other shoving it round, short heavy steps
      const k = Math.max(0, Math.min(1, ((u.ballR || 0.22) - 0.22) / 0.83));
      const base = -0.8 - 0.65 * k, sh = Math.sin(f) * 0.16 * s;
      u.legL.rotation.x = sw * 0.6; u.legR.rotation.x = -sw * 0.6;
      u.armL.rotation.x = base + sh; u.armR.rotation.x = base - sh;
      u.armL.rotation.z = -0.12 - 0.12 * k; u.armR.rotation.z = 0.12 + 0.12 * k;
      u.body.rotation.x = 0.36 - 0.16 * k + s * 0.04;
      u.body.position.y = Math.abs(Math.sin(f)) * 0.04 * s;
    }
  }
  // stroking an animal: crouched down on one knee (left foot planted in front, right knee in the
  // snow), the left hand on the knee and the right hand stroking the animal's back
  if (u.pat > 0) {
    const k = Math.min(1, u.pat * 3), L = (a, b) => a + (b - a) * k;
    u.body.position.y = L(u.body.position.y, -0.36 + Math.sin(t * 7) * 0.01);
    u.body.rotation.x = L(u.body.rotation.x, 0.22);
    u.legL.rotation.x = L(u.legL.rotation.x, -1.0); u.legR.rotation.x = L(u.legR.rotation.x, 0.35);
    if (shL) { shL.rotation.x = L(shL.rotation.x, 1.1); shR.rotation.x = L(shR.rotation.x, 0.9); }
    u.armL.rotation.x = L(u.armL.rotation.x, -0.75); u.armL.rotation.z = L(u.armL.rotation.z, 0.12);
    u.armR.rotation.x = L(u.armR.rotation.x, -1.05 + Math.sin(t * 6) * 0.22); u.armR.rotation.z = L(u.armR.rotation.z, 0.1);
    u.head.rotation.z = 0;
  }
  // a punch (smashing a snowman or snowball): wind the right fist back, then drive it straight
  // forward with a little lean into it, then back to normal
  if (u.punch > 0 && u.punch < 1) {
    const p = u.punch, ss = (x) => x * x * (3 - 2 * x), arm0 = u.armR.rotation.x;
    let ax, lean;
    if (p < 0.3) { const k = ss(p / 0.3); ax = arm0 + (0.75 - arm0) * k; lean = -0.08 * k; }
    else if (p < 0.45) { const k = ss((p - 0.3) / 0.15); ax = 0.75 + (-1.7 - 0.75) * k; lean = -0.08 + 0.3 * k; }
    else { const k = ss((p - 0.45) / 0.55); ax = -1.7 + (arm0 + 1.7) * k; lean = 0.22 * (1 - k); }
    u.armR.rotation.x = ax; u.armR.rotation.z = 0.08;
    u.armL.rotation.x = -0.7; u.armL.rotation.z = -0.15; // the other fist up, guarding
    u.body.rotation.x += lean;
  }
  // waving hand (raised to the side, swinging)
  if (u.wave > 0) {
    const k = Math.min(1, u.wave * 3);
    u.armR.rotation.x = u.armR.rotation.x * (1 - k);
    u.armR.rotation.z = k * (2.6 + Math.sin(t * 13) * 0.35);
    u.head.rotation.z = Math.sin(t * 6.5) * 0.06 * k;
  } else u.head.rotation.z = 0;
}

// "앗!" face for a moment (a snowball just burst): wide round eyes, an O mouth, a sweat drop and a
// "!" over the head, laid over the usual face and taken away again
function oopsFace(head) {
  const g = new THREE.Group(), M = (c) => new THREE.MeshLambertMaterial({ color: c });
  const add = (geo, c, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, M(c)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; };
  for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.075, 10, 8), 0xffffff, s * 0.12, 0.33, 0.325, 1, 1.15, 0.5); add(new THREE.SphereGeometry(0.035, 8, 6), 0x222222, s * 0.12, 0.33, 0.36); }
  add(new THREE.BoxGeometry(0.17, 0.08, 0.02), SKIN, 0, 0.2, 0.335);            // hides the usual mouth
  add(new THREE.SphereGeometry(0.045, 10, 8), 0x7a3a2a, 0, 0.19, 0.345, 0.9, 1.2, 0.5); // the "O"
  add(new THREE.SphereGeometry(0.05, 8, 6), 0x8fd0ff, 0.33, 0.5, 0.12, 0.8, 1.3, 0.8); // sweat drop
  add(new THREE.BoxGeometry(0.08, 0.26, 0.08), 0xff4f3b, 0, 1.12, 0);             // the "!"
  add(new THREE.BoxGeometry(0.08, 0.08, 0.08), 0xff4f3b, 0, 0.92, 0);
  g.visible = false; head.add(g); return g;
}

export class Player {
  constructor(scene, look) {
    this.scene = scene;
    this.mesh = buildCharacter(look); scene.add(this.mesh);
    this.pos = new THREE.Vector3(0, 3, 22);
    this.vel = new THREE.Vector3();
    this.heading = Math.PI; this.speed = 0; this.vy = 0; this.grounded = true;
    this.vehicle = null; this.bench = null; this.waveT = 0;
  }
  // a moment of "앗!": the startled face, a little hop, then back to normal
  surprise() {
    const u = this.mesh.userData; if (!u.head) return;
    const f = u.oops || (u.oops = oopsFace(u.head)); f.visible = true;
    if (this.grounded && !this.vehicle && !this.bench) { this.vy = 4.5; this.grounded = false; }
    clearTimeout(this._oopsT); this._oopsT = setTimeout(() => { f.visible = false; }, 1300);
  }
  // swap the model for a new outfit, keeping where it is attached
  setLook(look) {
    const old = this.mesh, parent = old.parent || this.scene, n = buildCharacter(look);
    n.position.copy(old.position); n.rotation.copy(old.rotation); n.scale.copy(old.scale); n.visible = old.visible;
    parent.remove(old); parent.add(n); this.mesh = n;
    old.traverse(o => o.geometry?.dispose());
  }
}
