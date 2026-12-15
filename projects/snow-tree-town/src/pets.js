import * as THREE from 'three';
import { part, merge, T, box, sph, cone, cyl } from './geo.js';
import { lampify } from './lamplight.js';
import { iceAt } from './world.js';

// The player's own pet: picked in the wardrobe / character shop (the "펫" tab) and trots after
// the player. Six kinds, each a little boxy animal in the same style as the villagers' pets.

let mat = null;
const SPEC = {
  dog:   { fur: 0xd8a060, dark: 0x9a6a3a, light: 0xf6e8d2, W: 0.3,  H: 0.3,  L: 0.62, leg: 0.22, head: 0.28, ears: 'flop',  tail: 'up',    s: 1 },
  cat:   { fur: 0xf0a050, dark: 0xc07a30, light: 0xfaf0e2, W: 0.27, H: 0.26, L: 0.52, leg: 0.2,  head: 0.26, ears: 'point', tail: 'long',  s: 1, whisk: true },
  fox:   { fur: 0xe0772e, dark: 0x3a2a22, light: 0xfaf4ea, W: 0.27, H: 0.26, L: 0.58, leg: 0.22, head: 0.26, ears: 'tall',  tail: 'bushy', s: 1.05, snout: 0.2 },
  deer:  { fur: 0xb07a48, dark: 0x6a4428, light: 0xf6ecdc, W: 0.26, H: 0.28, L: 0.6,  leg: 0.36, head: 0.24, ears: 'side',  tail: 'tuft',  s: 1.1, spots: true, antler: true },
  bear:  { fur: 0x6b4a32, dark: 0x3e2a1c, light: 0xc9a27a, W: 0.4,  H: 0.36, L: 0.62, leg: 0.2,  head: 0.32, ears: 'round', tail: 'stub',  s: 1.12 },
  tiger: { fur: 0xf08a2a, dark: 0x1e1a18, light: 0xfaf4ea, W: 0.32, H: 0.3,  L: 0.66, leg: 0.22, head: 0.3,  ears: 'round', tail: 'long',  s: 1.1, stripes: true },
  turtle:{ fur: 0x8dbb62, dark: 0x5a7d3a, light: 0xd9e8b4, W: 0.32, H: 0.12, L: 0.46, leg: 0.1,  head: 0.19, ears: 'none',  tail: 'stub',  s: 1.15, shell: true, snout: 0.05 },
};
export const ANIMAL_NAMES = { dog: '강아지', cat: '고양이', fox: '여우', deer: '아기 사슴', bear: '아기 곰', tiger: '아기 호랑이', turtle: '거북이' };

// A happy face laid over the eyes: closed "^ ^" eyes and pink cheeks, shown while being stroked.
// eyes: [x, y, z] of the right eye (mirrored for the left), front: z of the face, r: eye size
export function happyFace(ex, ey, ez, r, fur) {
  const P = [];
  for (const s of [-1, 1]) {
    const x = s * ex;
    P.push(part(box(r * 2.6, r * 2.6, 0.012), fur, T(x, ey, ez + 0.012)));
    for (const k of [-1, 1]) P.push(part(box(r * 1.5, r * 0.45, 0.012), 0x1a1a1a, T(x + k * r * 0.55, ey + r * 0.2, ez + 0.022, 0, 0, -k * 0.65)));
    P.push(part(sph(r * 0.9, 6, 4), 0xff8fa8, T(s * (ex + r * 1.6), ey - r * 2.2, ez + 0.01, 0, 0, 0, 1, 0.6, 0.3)));
  }
  mat ||= lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const m = new THREE.Mesh(merge(P), mat); m.visible = false;
  return m;
}

export function buildAnimal(kind, wear = 'none') {
  mat ||= lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const S = SPEC[kind] || SPEC.dog;
  const { fur, dark, light, W, H, L, leg } = S;
  const root = new THREE.Group(), body = new THREE.Group();
  body.position.y = leg + H / 2 - 0.02; root.add(body);
  const bp = [part(box(W, H, L), fur, T(0, 0, 0))];
  bp.push(part(box(W * 0.8, 0.04, L * 0.7), light, T(0, -H / 2 - 0.005, 0.02))); // belly
  // tiger stripes: short dark bands over the back that taper down the flanks (not full bars)
  if (S.stripes) for (let i = -2; i <= 2; i++) { const z = i * L * 0.18; bp.push(part(box(W * 0.62, 0.012, 0.035), dark, T(0, H / 2 + 0.004, z))); for (const s of [-1, 1]) bp.push(part(box(0.01, H * 0.32, 0.03), dark, T(s * (W / 2 + 0.004), H * 0.24, z + s * 0.012, s * 0.25, 0, 0))); }
  if (S.shell) {
    bp.push(part(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x6a8f3a, T(0, H * 0.25, -0.02, 0, 0, 0, W * 0.72, 0.2, L * 0.62)));
    bp.push(part(cyl(W * 0.74, W * 0.74, 0.04, 14), 0x4f6e2c, T(0, H * 0.25, -0.02, 0, 0, 0, 1, 1, L * 0.62 / (W * 0.72))));
    for (const [x, z] of [[0, 0], [0.09, 0.09], [-0.09, 0.09], [0.09, -0.1], [-0.09, -0.1], [0, 0.17], [0, -0.18]]) bp.push(part(sph(0.055, 6, 4), 0x4f6e2c, T(x, H * 0.25 + 0.19 * Math.sqrt(Math.max(0, 1 - (x / (W * 0.72)) ** 2 - ((z + 0.02) / (L * 0.62)) ** 2)) - 0.01, z, 0, 0, 0, 1, 0.35, 1)));
  }
  if (S.spots) for (const [x, z] of [[-0.07, 0.12], [0.06, 0.02], [-0.05, -0.1], [0.07, -0.18], [0, 0.22]]) bp.push(part(sph(0.03, 6, 4), 0xfaf4ea, T(x, H / 2, z, 0, 0, 0, 1, 0.3, 1)));
  // head
  const hs = S.head, hz = L / 2 + hs * 0.38, hy = H * 0.5 + (kind === 'deer' ? 0.14 : 0.02);
  if (kind === 'deer') bp.push(part(box(0.14, 0.24, 0.14), fur, T(0, H * 0.32, L / 2 - 0.02, 0.35, 0, 0))); // neck
  bp.push(part(box(hs, hs * 0.92, hs * 0.92), fur, T(0, hy, hz)));
  const sn = S.snout || 0.13;
  bp.push(part(box(hs * 0.52, hs * 0.42, sn), kind === 'bear' || kind === 'deer' ? light : light, T(0, hy - hs * 0.2, hz + hs * 0.46 + sn / 2 - 0.02)));
  bp.push(part(sph(0.032, 6, 4), 0x1a1a1a, T(0, hy - hs * 0.08, hz + hs * 0.46 + sn - 0.01)));
  for (const s of [-1, 1]) {
    bp.push(part(sph(0.03, 6, 4), 0x1a1a1a, T(s * hs * 0.26, hy + hs * 0.14, hz + hs * 0.46)));
    bp.push(part(sph(0.012, 4, 3), 0xffffff, T(s * hs * 0.26 + 0.01, hy + hs * 0.17, hz + hs * 0.48)));
    const ex = s * hs * 0.34, ey = hy + hs * 0.46;
    if (S.ears === 'flop') bp.push(part(box(0.07, 0.17, 0.1), dark, T(s * hs * 0.56, hy + 0.02, hz - 0.02, 0, 0, s * 0.25)));
    if (S.ears === 'point') bp.push(part(cone(0.06, 0.13, 4), fur, T(ex, ey + 0.02, hz - 0.02, 0, Math.PI / 4, 0)), part(cone(0.035, 0.08, 4), 0xf6b0a0, T(ex, ey + 0.01, hz + 0.01, 0, Math.PI / 4, 0)));
    if (S.ears === 'tall') bp.push(part(cone(0.065, 0.18, 4), fur, T(ex, ey + 0.04, hz - 0.02, 0, Math.PI / 4, 0)), part(cone(0.03, 0.06, 4), dark, T(ex, ey + 0.11, hz - 0.02, 0, Math.PI / 4, 0)));
    if (S.ears === 'round') bp.push(part(sph(0.065, 8, 6), fur, T(ex * 1.05, ey - 0.02, hz - 0.04, 0, 0, 0, 1, 1, 0.6)), part(sph(0.035, 6, 4), S.stripes ? 0x1e1a18 : light, T(ex * 1.05, ey - 0.02, hz - 0.01, 0, 0, 0, 1, 1, 0.5)));
    if (S.ears === 'side') bp.push(part(box(0.14, 0.06, 0.04), fur, T(s * hs * 0.62, hy + hs * 0.3, hz - 0.04, 0, 0, s * 0.35)));
    if (S.whisk) bp.push(part(box(0.012, 0.012, 0.13), 0xdddddd, T(s * 0.1, hy - hs * 0.22, hz + hs * 0.58, 0, s * 0.4, 0)));
    if (S.antler) {
      const ax = s * hs * 0.24, ay = hy + hs * 0.46;
      bp.push(part(cyl(0.016, 0.02, 0.16, 5), 0xe8d8b8, T(ax, ay + 0.07, hz - 0.03, 0, 0, -s * 0.25)));
      bp.push(part(cyl(0.013, 0.016, 0.08, 5), 0xe8d8b8, T(ax + s * 0.05, ay + 0.12, hz - 0.03, 0, 0, -s * 1.0)));
    }
  }
  if (S.stripes) for (const y of [0.1, 0.0]) bp.push(part(box(hs * 0.5, 0.025, 0.02), 0x1e1a18, T(0, hy + hs * 0.36 - y, hz + hs * 0.465)));
  // the player's pet wears a red collar with a little gold bell, or whatever was picked in the 펫 꾸미기 tab
  const top = hy + hs * 0.46, ny = hy - hs * 0.42, nz = hz - hs * 0.42; // top of the head; the neck
  if (wear === 'scarf') { // a striped scarf, one end hanging down the side
    bp.push(part(box(W * 1.02, 0.09, 0.12), 0xd8322f, T(0, ny, nz)));
    for (const x of [-0.3, 0.05, 0.38]) bp.push(part(box(0.025, 0.095, 0.125), 0xffffff, T(W * x, ny, nz)));
    // (the hanging end only as long as there is room above the ground: short for the turtle)
    const tl = Math.max(0.06, Math.min(0.2, ny + leg + H / 2 - 0.1));
    bp.push(part(box(0.075, tl, 0.04), 0xd8322f, T(W * 0.34, ny - 0.01 - tl / 2, nz + 0.07, 0.15, 0, 0.18)), part(box(0.08, 0.025, 0.045), 0xffffff, T(W * 0.36, ny - tl, nz + 0.08, 0.15, 0, 0.18)));
  } else if (wear !== 'sweater') bp.push(part(box(W * 0.95, 0.06, 0.08), 0xd8322f, T(0, ny, nz)), part(sph(0.03, 6, 4), 0xf2c14e, T(0, hy - hs * 0.5, hz - hs * 0.36)));
  if (wear === 'santa') { // a little Santa hat, tipped over to one side
    bp.push(part(cyl(hs * 0.4, hs * 0.42, 0.05, 12), 0xffffff, T(0, top + 0.02, hz - 0.01)));
    bp.push(part(cone(hs * 0.36, hs * 0.75, 12), 0xd8322f, T(-0.03, top + 0.03 + hs * 0.34, hz - 0.02, 0, 0, 0.35)));
    bp.push(part(sph(0.04, 8, 6), 0xffffff, T(-0.03 - hs * 0.25, top + 0.02 + hs * 0.68, hz - 0.02)));
  }
  if (wear === 'ribbon') { // a pink bow on one side of the head
    const bx = hs * 0.24, by = top + 0.02;
    for (const s of [-1, 1]) bp.push(part(cone(0.05, 0.09, 4), 0xff7fa8, T(bx + s * 0.05, by, hz - 0.01, 0, 0, s * Math.PI / 2, 1, 1, 0.5)));
    bp.push(part(sph(0.028, 6, 4), 0xe0507e, T(bx, by, hz - 0.01)));
  }
  if (wear === 'rudolph') { // a reindeer headband and a shiny red nose
    bp.push(part(box(hs * 1.05, 0.03, 0.04), 0x6b4428, T(0, top + 0.005, hz - 0.03)));
    if (!S.antler) for (const s of [-1, 1]) { const ax = s * hs * 0.3; // (a deer has antlers of its own: just the headband and nose)
      bp.push(part(cyl(0.017, 0.022, 0.17, 5), 0x8a5a36, T(ax, top + 0.08, hz - 0.03, 0, 0, -s * 0.2)));
      bp.push(part(cyl(0.013, 0.017, 0.08, 5), 0x8a5a36, T(ax + s * 0.045, top + 0.13, hz - 0.03, 0, 0, -s * 0.95)));
      bp.push(part(cyl(0.012, 0.015, 0.06, 5), 0x8a5a36, T(ax - s * 0.03, top + 0.1, hz - 0.03, 0, 0, s * 0.8))); }
    bp.push(part(sph(0.045, 8, 6), 0xe0201e, T(0, hy - hs * 0.08, hz + hs * 0.46 + sn + 0.005)));
  }
  if (wear === 'sweater' && S.shell) { // the turtle: a knitted band round the rim of its shell instead
    const sc = L * 0.62 / (W * 0.72);
    bp.push(part(cyl(W * 0.8, W * 0.8, 0.09, 16), 0x2f7a4f, T(0, H * 0.25 + 0.02, -0.02, 0, 0, 0, 1, 1, sc)));
    bp.push(part(cyl(W * 0.81, W * 0.81, 0.025, 16), 0xffffff, T(0, H * 0.25 + 0.02, -0.02, 0, 0, 0, 1, 1, sc)));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; bp.push(part(box(0.025, 0.025, 0.025), 0xd8322f, T(Math.cos(a) * W * 0.82, H * 0.25 + 0.05, -0.02 + Math.sin(a) * W * 0.82 * sc))); }
  } else if (wear === 'sweater') { // a knitted jumper over the front of the body, with a white zigzag band
    const sl = L * 0.62, sz = L / 2 - sl / 2 + 0.01;
    bp.push(part(box(W + 0.035, H + 0.035, sl), 0x2f7a4f, T(0, 0, sz)));
    bp.push(part(box(W + 0.04, 0.05, sl + 0.005), 0xffffff, T(0, H * 0.08, sz)));
    for (let i = 0; i < 5; i++) bp.push(part(box(0.025, 0.025, 0.025), 0xd8322f, T(-W * 0.38 + i * W * 0.19, H / 2 + 0.02, sz + (i % 2 ? 0.05 : -0.05))));
    bp.push(part(box(W + 0.05, 0.06, 0.05), 0xffffff, T(0, 0, L / 2 + 0.005)));
  }
  if (wear === 'crown') { // a tiny golden crown
    bp.push(part(cyl(hs * 0.26, hs * 0.26, 0.06, 10), 0xf2c14e, T(0, top + 0.03, hz)));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; bp.push(part(cone(0.022, 0.06, 6), 0xf2c14e, T(Math.cos(a) * hs * 0.22, top + 0.08, hz + Math.sin(a) * hs * 0.22))); }
    bp.push(part(sph(0.018, 6, 4), 0xd8322f, T(0, top + 0.035, hz + hs * 0.26)));
  }
  body.add(new THREE.Mesh(merge(bp), mat));
  const happy = happyFace(hs * 0.26, hy + hs * 0.14, hz + hs * 0.46, 0.03, fur); body.add(happy);
  // tail
  const tail = new THREE.Group(); tail.position.set(0, H * 0.3, -L / 2); body.add(tail);
  const tp = [];
  if (S.tail === 'up') tp.push(part(box(0.06, 0.06, 0.22), fur, T(0, 0.04, -0.11, -0.7, 0, 0)));
  if (S.tail === 'long') { tp.push(part(box(0.06, 0.06, 0.34), fur, T(0, 0.06, -0.16, -1.0, 0, 0))); if (S.stripes) for (const q of [0.1, 0.2, 0.3]) tp.push(part(box(0.065, 0.065, 0.025), 0x1e1a18, T(0, 0.06 + Math.sin(1.0) * (q - 0.16), -Math.cos(1.0) * q, -1.0, 0, 0))); }
  if (S.tail === 'bushy') tp.push(part(sph(0.11, 8, 6), fur, T(0, 0.08, -0.17, -0.5, 0, 0, 0.9, 0.9, 1.9)), part(sph(0.07, 8, 6), 0xfaf4ea, T(0, 0.2, -0.32)));
  if (S.tail === 'tuft') tp.push(part(sph(0.06, 6, 4), 0xfaf4ea, T(0, 0.04, -0.03)));
  if (S.tail === 'stub') tp.push(part(sph(0.06, 6, 4), fur, T(0, 0.02, -0.02)));
  tail.add(new THREE.Mesh(merge(tp), mat));
  // legs
  const legs = [];
  for (const [x, z] of [[-W / 3, L / 2 - 0.08], [W / 3, L / 2 - 0.08], [-W / 3, -L / 2 + 0.08], [W / 3, -L / 2 + 0.08]]) {
    const g = new THREE.Group(); g.position.set(x, -H / 2 + 0.02, z);
    const lw = kind === 'bear' ? 0.11 : kind === 'deer' ? 0.06 : kind === 'turtle' ? 0.1 : 0.08;
    g.add(new THREE.Mesh(merge([part(box(lw, leg, lw), fur, T(0, -leg / 2 + 0.01, 0)), part(box(lw + 0.005, 0.05, lw + 0.02), kind === 'fox' ? 0x3a2a22 : dark, T(0, -leg + 0.03, 0.01))]), mat));
    // little ice skates for the player's pet out on the ice: a red boot over the paw and a shiny blade
    const sk = new THREE.Mesh(merge([part(box(lw + 0.04, 0.08, lw + 0.07), 0xd8322f, T(0, -leg + 0.04, 0.015)), part(box(lw + 0.045, 0.02, lw + 0.075), 0xffffff, T(0, -leg + 0.085, 0.015)),
      part(box(0.02, 0.04, lw + 0.03), 0x9aa0a8, T(0, -leg - 0.02, 0.015)), part(box(0.014, 0.025, lw + 0.13), 0xe3e9f0, T(0, -leg - 0.05, 0.025))]), mat);
    sk.visible = false; g.add(sk); g.userData.skate = sk;
    body.add(g); legs.push(g);
  }
  root.scale.setScalar(S.s);
  root.userData = { body, tail, legs, phase: 0, kind, happy, legLen: leg };
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return root;
}

export function animateAnimal(p, dt, t, speed, excited, patted = false) {
  const u = p.userData;
  if (u.happy) u.happy.visible = patted;
  u.phase += dt * (4 + speed * 5);
  const s = Math.min(1, speed / 1.5), sw = Math.sin(u.phase) * 0.6 * s;
  u.legs[0].rotation.x = sw; u.legs[3].rotation.x = sw; u.legs[1].rotation.x = -sw; u.legs[2].rotation.x = -sw;
  u.body.position.y = (u.base ??= u.body.position.y) + Math.abs(Math.sin(u.phase)) * 0.03 * s + (excited ? Math.abs(Math.sin(t * 9)) * 0.1 : 0);
  u.tail.rotation.y = Math.sin(t * (excited ? 18 : 5)) * (excited ? 0.8 : 0.35);
  // being stroked: eyes shut happily, the head tilts into the hand
  u.body.rotation.z = patted ? Math.sin(t * 3) * 0.08 : 0;
}

// little hearts that float up from an animal being stroked
export class Hearts {
  constructor(scene) {
    this.scene = scene; this.list = [];
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.translate(32, 34); g.beginPath(); g.moveTo(0, 18); g.bezierCurveTo(-30, -2, -18, -28, 0, -12); g.bezierCurveTo(18, -28, 30, -2, 0, 18); g.closePath();
    g.fillStyle = '#ff4d6d'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace;
  }
  spawn(x, y, z) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false }));
    s.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4); s.scale.setScalar(0.42); s.renderOrder = 5;
    this.scene.add(s); this.list.push({ s, t: 0, vx: (Math.random() - 0.5) * 0.3 });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const h = this.list[i]; h.t += dt;
      h.s.position.y += dt * 0.7; h.s.position.x += h.vx * dt; h.s.scale.setScalar(0.42 + Math.min(1, h.t * 4) * 0.14);
      h.s.material.opacity = Math.max(0, 1 - Math.max(0, h.t - 0.6) / 0.6);
      if (h.t > 1.2) { this.scene.remove(h.s); h.s.material.dispose(); this.list.splice(i, 1); }
    }
  }
}

export function disposeAnimal(m) { m.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }

const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// follows the player around, sniffs about while the player stands still,
// waits out of sight while the player drives, and looks at the camera for photos
// where the pet sits when it rides along (in the vehicle's seat frame)
const RIDE = { sleigh: [0.5, 1.05, -0.5], moto: [0, 1.02, -0.82] };
export class PlayerPet {
  constructor(scene, world) { this.scene = scene; this.W = world; this.kind = 'none'; this.mesh = null; this.x = 0; this.z = 0; this.heading = 0; this.speed = 0; this.sniff = 0; this.sx = 0; this.sz = 0; }
  setKind(kind, pl, wear = 'none') {
    kind = SPEC[kind] ? kind : 'none';
    if (kind === this.kind && wear === this.wear) return;
    const same = kind === this.kind; this.wear = wear;
    if (this.mesh) { this.scene.remove(this.mesh); disposeAnimal(this.mesh); this.mesh = null; }
    this.kind = kind;
    if (kind === 'none') return;
    this.mesh = buildAnimal(kind, wear); this.scene.add(this.mesh); this.onIce = undefined;
    if (pl && !same) this.place(pl);
  }
  place(pl) {
    const a = pl.heading + Math.PI * 0.8;
    this.x = pl.pos.x + Math.sin(a) * 1.2; this.z = pl.pos.z + Math.cos(a) * 1.2;
    if (this.W.blocked(this.x, this.z, 0.25)) { this.x = pl.pos.x; this.z = pl.pos.z; }
    this.heading = pl.heading; this.speed = 0; this.sniff = 1; this.sx = this.x; this.sz = this.z;
  }
  // nothing in the way along a straight walk from a to b?
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.4);
    for (let i = 1; i <= n; i++) { const k = i / n; if (this.W.blocked(ax + (bx - ax) * k, az + (bz - az) * k, 0.25)) return false; }
    return true;
  }
  update(dt, t, pl, look) {
    const m = this.mesh; if (!m) return;
    if (pl.vehicle) {
      // riding along: on the sleigh's seat beside the player, on the back of the motorbike's seat;
      // in a car or a truck it rides inside, out of sight
      const v = pl.vehicle, at = RIDE[v.type]; this.away = true; this.patT = 0;
      if (!at || !v.seatParent) { m.visible = false; return; }
      const sp = v.seatParent; sp.updateMatrixWorld();
      m.visible = true; m.position.set(...at).applyMatrix4(sp.matrixWorld);
      sp.getWorldQuaternion(m.quaternion); m.scale.setScalar(0.85);
      animateAnimal(m, dt, t, 0, false); return;
    }
    if (m.scale.x !== 1) { m.scale.setScalar(1); m.quaternion.identity(); }
    if (this.patT > 0) {
      // being stroked: stand still and look up at the player
      this.patT -= dt; this.speed = 0; this.sniff = 2; this.sx = this.x; this.sz = this.z;
      this.heading += angDiff(Math.atan2(pl.pos.x - this.x, pl.pos.z - this.z), this.heading) * Math.min(1, dt * 6);
      m.visible = true; m.position.set(this.x, Math.max(this.W.walkHeight(this.x, this.z), -0.6), this.z); m.rotation.y = this.heading;
      animateAnimal(m, dt, t, 0, true, true); return;
    }
    if (this.away) { this.away = false; this.place(pl); }
    m.visible = true;
    const W = this.W, px = pl.pos.x, pz = pl.pos.z;
    // trail just behind and beside the player; sniff around while the player stands still
    const side = pl.heading + Math.PI * 0.78;
    let tx = px + Math.sin(side) * 1.25, tz = pz + Math.cos(side) * 1.25;
    // the player riding the merry-go-round: trot round outside it the same way, just behind
    const C = pl.bench?.carousel && W.carousel;
    const pspeed = C ? 2.8 : pl.speed;
    if (C) { const a = Math.atan2(px - C.x, pz - C.z) - 0.28, r = C.R + 1.25; tx = C.x + Math.sin(a) * r; tz = C.z + Math.cos(a) * r; }
    // the player fishing on a stool: come and sit just beside them, facing the hole
    const FH = pl.bench?.fish;
    if (FH) { const a = pl.heading - Math.PI / 2; tx = px + Math.sin(a) * 0.85 + Math.sin(pl.heading) * 0.35; tz = pz + Math.cos(a) * 0.85 + Math.cos(pl.heading) * 0.35; }
    // by the campfire (the player standing or sitting close to it): curl up on the warm side of the stones
    const F = W.fire; let byFire = !C && !FH && F && pl.speed < 0.3 && !look && Math.hypot(px - F.x, pz - F.z) < 7;
    if (byFire) {
      if (!this.fireSpot || Math.hypot(this.fireSpot.px - px, this.fireSpot.pz - pz) > 1.5) {
        const a0 = Math.atan2(px - F.x, pz - F.z); this.fireSpot = { px, pz, x: null, z: null };
        // a free spot by the stones that the player could walk straight to (so the pet can get there through them)
        found: for (const rr of [2.6, 3.1]) for (const o of [0.55, -0.55, 0.9, -0.9, 0.25, -0.25, 1.3, -1.3]) { const a = a0 + o, x = F.x + Math.sin(a) * rr, z = F.z + Math.cos(a) * rr;
          if (!W.blocked(x, z, 0.3) && this.clear(px, pz, x, z)) { this.fireSpot.x = x; this.fireSpot.z = z; break found; } }
      }
      if (this.fireSpot.x == null) byFire = false; else { tx = this.fireSpot.x; tz = this.fireSpot.z; }
    }
    const idle = !C && !FH && !byFire && pl.speed < 0.3;
    if (idle && !look) { this.sniff -= dt; if (this.sniff <= 0) { const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 1.1; this.sx = px + Math.sin(a) * r; this.sz = pz + Math.cos(a) * r; this.sniff = 1.6 + Math.random() * 2.4; } tx = this.sx; tz = this.sz; }
    if (look) { tx = this.x; tz = this.z; }
    const far = Math.hypot(px - this.x, pz - this.z);
    if (far > 40) this.place(pl); // (only when truly lost far away; otherwise it always walks back)
    // the player's footsteps: where they walked is always clear, so when a wall, a tree or a fence
    // stands between the pet and the player, the pet follows the trail round it instead of pressing on
    const tr = this.trail || (this.trail = []), last = tr[tr.length - 1];
    if (!last || Math.hypot(px - last.x, pz - last.z) > 0.6) { tr.push({ x: px, z: pz }); if (tr.length > 80) { tr.shift(); if (this.seq) this.seq--; } }
    if (!this.clear(this.x, this.z, tx, tz)) {
      if (idle && !look) this.sniff = 0; // a sniffing spot behind something: pick another next time
      // (looked up a few times a second: the newest footstep the pet can walk straight to)
      this.pickT = (this.pickT || 0) - dt;
      if (this.pickT <= 0 || !this.pick) {
        this.pickT = 0.25; this.pick = null;
        for (let i = tr.length - 1; i >= 0 && i >= tr.length - 40; i--) if (this.clear(this.x, this.z, tr[i].x, tr[i].z)) { this.pick = tr[i]; break; }
      }
      // stuck with no straight walk to any footstep: retrace the trail step by step from the nearest one
      if (this.seq != null) {
        if (this.seq >= tr.length) this.seq = tr.length - 1;
        const q = tr[this.seq]; if (Math.hypot(q.x - this.x, q.z - this.z) < 0.5 && this.seq < tr.length - 1) this.seq++;
        this.pick = tr[this.seq]; this.pickT = 0.25;
      }
      if (this.pick) { tx = this.pick.x; tz = this.pick.z; }
      if (this.pick && Math.hypot(tx - this.x, tz - this.z) < 0.5) this.pickT = 0; // reached it: look for the next one
    } else { this.pick = null; this.seq = null; }
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    const want = d < 0.25 ? 0 : Math.min(pspeed * 1.15 + 1.2 + (far > 6 ? 3 : 0), d * 2.4 + (far > 4 ? 3 : 0));
    this.speed += (want - this.speed) * Math.min(1, dt * 6);
    if (d > 0.05 && this.speed > 0.05) this.heading += angDiff(Math.atan2(dx, dz), this.heading) * Math.min(1, dt * 8);
    const nx = this.x + Math.sin(this.heading) * this.speed * dt, nz = this.z + Math.cos(this.heading) * this.speed * dt;
    let moved = false;
    if (!W.blocked(nx, nz, 0.25)) { this.x = nx; this.z = nz; moved = true; }
    else {
      // brushing an obstacle: slide along it, or try a little to either side
      const r = W.resolve(nx, nz, 0.26);
      if (!W.blocked(r.x, r.z, 0.25) && Math.hypot(r.x - this.x, r.z - this.z) > 1e-3) { this.x = r.x; this.z = r.z; moved = true; }
      else for (const o of [0.6, -0.6, 1.2, -1.2]) {
        const hx = this.heading + o, mx = this.x + Math.sin(hx) * this.speed * dt, mz = this.z + Math.cos(hx) * this.speed * dt;
        if (!W.blocked(mx, mz, 0.25)) { this.x = mx; this.z = mz; moved = true; break; }
      }
      if (!moved) this.sniff = 0;
    }
    // stuck for a moment (nothing works): walk back along the player's own path
    this.stuck = !moved && want > 0.5 ? (this.stuck || 0) + dt : 0;
    if (this.stuck > 0.8 && far > 2.5) {
      this.stuck = 0; let bi = -1, bd = 1e9;
      tr.forEach((q, i) => { const dd = Math.hypot(q.x - this.x, q.z - this.z); if (dd < bd) { bd = dd; bi = i; } });
      if (bi >= 0) this.seq = bi;
    }
    // never stand inside the player
    const ox = this.x - px, oz = this.z - pz, od = Math.hypot(ox, oz);
    if (od < 0.7 && od > 1e-3) { this.x = px + ox / od * 0.7; this.z = pz + oz / od * 0.7; }
    // facing: the camera for photos, the player when the player stops or waves
    if (this.cheer > 0) this.cheer -= dt;
    const excited = (pl.waveT || 0) > 0 || !!look || this.cheer > 0; // (cheer: a fish just came up)
    const sitting = FH && d < 0.35 && !(this.cheer > 0), lying = byFire && d < 0.35 && !excited;
    if (byFire && d < 0.35) this.heading += angDiff(Math.atan2(F.x - this.x, F.z - this.z), this.heading) * Math.min(1, dt * 4);
    if (FH && d < 0.35) this.heading += angDiff(Math.atan2(FH.x - this.x, FH.z - this.z), this.heading) * Math.min(1, dt * 5);
    if (look) this.heading += angDiff(Math.atan2(look.x - this.x, look.z - this.z), this.heading) * Math.min(1, dt * 6);
    else if (idle && this.speed < 0.3 && (pl.waveT || 0) > 0) this.heading += angDiff(Math.atan2(px - this.x, pz - this.z), this.heading) * Math.min(1, dt * 4);
    // on the ice the pet wears its skates (and stands a touch taller on the blades)
    const ice = !!iceAt(this.x, this.z);
    if (ice !== this.onIce) { this.onIce = ice; for (const l of m.userData.legs) if (l.userData.skate) l.userData.skate.visible = ice; }
    const gy = Math.max(W.walkHeight(this.x, this.z), -0.6) + (ice ? 0.07 * m.scale.y : 0);
    m.position.set(this.x, gy, this.z); m.rotation.y = this.heading;
    animateAnimal(m, dt, t, sitting || lying ? 0 : this.speed, excited);
    // sitting: haunches down, front up, tail swishing slowly on the ice
    const u = m.userData, k = this.sitK = (this.sitK || 0) + ((sitting ? 1 : 0) - (this.sitK || 0)) * Math.min(1, dt * 6);
    u.body.rotation.x = -0.38 * k; u.body.position.y -= 0.06 * k;
    u.legs[2].rotation.x = u.legs[3].rotation.x = u.legs[2].rotation.x * (1 - k) - 1.1 * k;
    // lying by the fire: legs tucked under, belly on the snow, the tail curled slow
    const lk = this.lieK = (this.lieK || 0) + ((lying ? 1 : 0) - (this.lieK || 0)) * Math.min(1, dt * 4);
    if (lk > 0.001) { const drop = (u.legLen ?? 0.2) * 0.8 * lk; u.body.position.y -= drop;
      for (const l of u.legs) l.rotation.x = l.rotation.x * (1 - lk) - 1.45 * lk;
      u.tail.rotation.y *= 1 - lk * 0.7; }
    // now and then, out in the falling snow, a good shake to throw it off the coat
    const still = idle && !look && this.speed < 0.2 && !excited && !lying;
    if (this.shakeT > 0) this.shakeT -= dt;
    else if (still) { this.shakeIn = (this.shakeIn ?? 8 + Math.random() * 10) - dt; if (this.shakeIn <= 0) { this.shakeIn = 16 + Math.random() * 22; this.shakeT = 0.9; this.shook = true; } }
    if (this.shakeT > 0) { const e = Math.sin(Math.min(1, this.shakeT / 0.9) * Math.PI); u.body.rotation.z = Math.sin(t * 42) * 0.32 * e; u.tail.rotation.y = Math.sin(t * 30) * 0.9 * e; }
  }
}

// Animals out on their own: they wander about near home, come over and look up when the player
// is close, and love being stroked
export class WildAnimals {
  constructor(scene, world, count = 6, avoid = []) {
    this.scene = scene; this.W = world; this.list = [];
    const kinds = ['dog', 'cat', 'fox', 'turtle', 'deer', 'dog', 'cat', 'turtle'].sort(() => Math.random() - 0.5);
    const taken = [...avoid];
    for (let i = 0; i < count; i++) {
      let spot = null;
      for (let k = 0; k < 400 && !spot; k++) {
        const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 80, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (world.reachable(x, z, 1.2) && !world.onPlaza(x, z) && world.roadDist(x, z) > 5 && !taken.some(o => Math.hypot(o.x - x, o.z - z) < 14)) spot = { x, z };
      }
      if (!spot) continue;
      taken.push(spot);
      const kind = kinds[i % kinds.length], mesh = buildAnimal(kind); scene.add(mesh);
      this.list.push({ kind, name: ANIMAL_NAMES[kind], mesh, home: spot, x: spot.x, z: spot.z, heading: Math.random() * 6.28, speed: 0, target: null, idle: Math.random() * 3, patT: 0, slow: kind === 'turtle' });
    }
  }
  nearest(x, z, max = 2.4) { let best = null, bd = max; for (const a of this.list) { const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; best = a; } } return best; }
  // photo mode: animals near the player stop and look into the camera
  cameraLook(on, x, z, r) { let k = 0; for (const a of this.list) { a.camLook = on && Math.hypot(a.x - x, a.z - z) < r; if (a.camLook) { a.target = null; k++; } } return k; }
  update(dt, t, pp, cam) {
    const W = this.W;
    for (const a of this.list) {
      const dp = Math.hypot(pp.x - a.x, pp.z - a.z);
      if (a.camLook && cam) { a.target = null; a.idle = 1; a.heading += angDiff(Math.atan2(cam.x - a.x, cam.z - a.z), a.heading) * Math.min(1, dt * 5); }
      else if (a.patT > 0) { a.patT -= dt; a.target = null; a.speed = 0; }
      else if (!a.target) {
        a.idle -= dt;
        if (a.idle <= 0) {
          for (let k = 0; k < 10; k++) {
            const an = Math.random() * Math.PI * 2, r = 2 + Math.random() * (a.slow ? 4 : 9), x = a.home.x + Math.cos(an) * r, z = a.home.z + Math.sin(an) * r;
            if (!W.reachable(x, z, 0.6) || W.roadDist(x, z) < 4.5) continue;
            let ok = true; const L = Math.hypot(x - a.x, z - a.z);
            for (let s = 0.6; s < L; s += 0.6) { const q = s / L; if (W.blocked(a.x + (x - a.x) * q, a.z + (z - a.z) * q, 0.3)) { ok = false; break; } }
            if (ok) { a.target = { x, z }; break; }
          }
          a.idle = 2 + Math.random() * 4;
        }
      } else {
        const dx = a.target.x - a.x, dz = a.target.z - a.z, d = Math.hypot(dx, dz);
        if (d < 0.25) a.target = null;
        else {
          a.heading += angDiff(Math.atan2(dx, dz), a.heading) * Math.min(1, dt * 5);
          a.speed += ((a.slow ? 0.35 : 1.3) - a.speed) * Math.min(1, dt * 4);
          const nx = a.x + Math.sin(a.heading) * a.speed * dt, nz = a.z + Math.cos(a.heading) * a.speed * dt;
          if (W.blocked(nx, nz, 0.3) || Math.hypot(pp.x - nx, pp.z - nz) < 0.8) a.target = null; else { a.x = nx; a.z = nz; }
        }
      }
      if (!a.target) a.speed = Math.max(0, a.speed - dt * 4);
      // look up at the player when they're close (and while being stroked)
      if (!(a.camLook && cam) && (a.patT > 0 || (dp < 3.5 && !a.target))) a.heading += angDiff(Math.atan2(pp.x - a.x, pp.z - a.z), a.heading) * Math.min(1, dt * 5);
      a.mesh.position.set(a.x, Math.max(W.walkHeight(a.x, a.z), -0.6), a.z); a.mesh.rotation.y = a.heading;
      animateAnimal(a.mesh, dt, t, a.speed, a.patT > 0 || (dp < 2.5 && !a.slow), a.patT > 0);
    }
  }
  pushOut(x, z, r) {
    for (const a of this.list) { const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), m = r + 0.3; if (d < m && d > 1e-4) { x = a.x + dx / d * m; z = a.z + dz / d * m; } }
    return [x, z];
  }
}
