import * as THREE from 'three';
import { FISH, MATERIALS, CATS, SHOP, itemGeometry, catCount, canBuild, pickForTree, selCount, canBuildSel } from './data.js';
import { STYLES, DEFAULT_STYLE, TREE_COLORS, buildTree, disposeTree } from './treebuilder.js';
import { host, store } from './platform.js';
import { sfx } from './audio.js';
import { fishSVG } from './fishart.js';
import { OUTFITS, HAIR_COLORS, HAT_COLORS, buildCharacter, animateCharacter } from './player.js';
import { buildAnimal, disposeAnimal } from './pets.js';

const $ = (s) => document.querySelector(s);
// save codes: "STT" + Z (deflate) or A (plain) + base64url of the JSON
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const b = atob(s + '==='.slice((s.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const pipe = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
async function packSave(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (window.CompressionStream) { try { return 'STTZ' + b64(await pipe(raw, new CompressionStream('deflate-raw'))); } catch {} }
  return 'STTA' + b64(raw);
}
async function unpackSave(code) {
  if (!code.startsWith('STT')) throw new Error('code');
  let u = unb64(code.slice(4));
  if (code[3] === 'Z') u = await pipe(u, new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(u));
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- studio renderer (icons, previews, photos) ----------
export class Studio {
  constructor() {
    this.canvas = $('#prevCanvas');
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    this.scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x404a70, 1.3));
    const key = new THREE.DirectionalLight(0xfff0dd, 2.4); key.position.set(5, 9, 7); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 8, bottom: -2 }); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.2); rim.position.set(-6, 5, -6); this.scene.add(rim);
    this.warm = new THREE.PointLight(0xffb060, 8, 12, 1.5); this.warm.position.set(0, 2, 3); this.scene.add(this.warm);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(5, 48), new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.ground = ground; this.scene.add(ground);
    // floating snow
    const n = 260, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 12; p[i * 3 + 1] = Math.random() * 9; p[i * 3 + 2] = (Math.random() - 0.5) * 8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85 }));
    this.scene.add(this.snow);
    this.tree = null; this.spin = 0;
  }
  size(w, h) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  frame(obj, h, rad, angle = 0.35) {
    const d = Math.max(h * 2.05, rad * 3.6) + 1.5;
    const ty = h * 0.48;
    this.cam.position.set(Math.sin(angle) * d, ty + h * 0.18, Math.cos(angle) * d);
    this.cam.lookAt(0, ty, 0);
  }
  setTree(t) {
    if (this.tree) { this.scene.remove(this.tree); disposeTree(this.tree); }
    this.tree = t; if (t) this.scene.add(t);
  }
  render(dt = 0) {
    if (this.tree) { this.spin += dt * 0.5; this.tree.rotation.y = this.spin; const u = this.tree.userData; this.frame(this.tree, u.height, u.radius); this.ground.scale.setScalar(Math.max(1, u.radius / 2.5)); }
    const p = this.snow.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) { p[i + 1] -= dt * 0.6; if (p[i + 1] < 0) p[i + 1] = 9; }
    this.snow.geometry.attributes.position.needsUpdate = true;
    this.r.render(this.scene, this.cam);
  }
  snapshot(w, h, tree, angle = 0.5, bg = false) {
    const prev = this.tree, prevSpin = this.spin; const old = new THREE.Vector2(); this.r.getSize(old); const opr = this.r.getPixelRatio();
    if (prev) this.scene.remove(prev);
    this.scene.add(tree); tree.rotation.y = angle;
    this.r.setPixelRatio(1); this.size(w, h);
    const u = tree.userData; this.frame(tree, u.height, u.radius, 0.3); this.ground.scale.setScalar(Math.max(1, u.radius / 2.5));
    this.snow.visible = false;
    this.r.render(this.scene, this.cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const cg = c.getContext('2d');
    if (bg) { const gr = cg.createRadialGradient(w / 2, 0, 10, w / 2, h * 0.4, h); gr.addColorStop(0, '#2a3f7a'); gr.addColorStop(0.6, '#13204a'); gr.addColorStop(1, '#0c1534'); cg.fillStyle = gr; cg.fillRect(0, 0, w, h); }
    cg.drawImage(this.canvas, 0, 0, w, h);
    this.snow.visible = true; this.scene.remove(tree);
    if (prev) this.scene.add(prev);
    this.spin = prevSpin; this.r.setPixelRatio(opr); this.size(old.x, old.y);
    return c;
  }
  // character portrait for the wardrobe (view: 'full' | slot name for a close-up)
  charShot(look, w, h, view = 'full') {
    const old = new THREE.Vector2(); this.r.getSize(old); const opr = this.r.getPixelRatio();
    const prev = this.tree; if (prev) this.scene.remove(prev);
    this.r.setPixelRatio(1); this.size(w, h); this.snow.visible = false; this.ground.visible = false;
    // pet tab: the animal on its own; full view: the character with its pet beside it
    if (view === 'petwear') { view = 'pet'; if (!look.pet || look.pet === 'none') look = { ...look, pet: 'dog' }; } // dressing up: a dog stands in when there is no pet yet
    const petOnly = view === 'pet' && look.pet && look.pet !== 'none';
    const ch = petOnly ? new THREE.Group() : buildCharacter(look);
    if (!petOnly) { animateCharacter(ch, 0, 0, 'walk'); ch.rotation.y = 0.45; }
    if (view === 'pet' && !petOnly) view = 'full';
    const withPet = look.pet && look.pet !== 'none' && (petOnly || view === 'full');
    if (withPet) { const a = buildAnimal(look.pet, look.petwear); if (petOnly) { a.rotation.y = 0.75; } else { a.position.set(0.85, 0, 0.35); a.rotation.y = 0.2; } ch.add(a); }
    ch.updateMatrixWorld(true);
    ch.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(ch);
    if (petOnly) view = 'full';
    const bb = new THREE.Box3().setFromObject(ch);
    // a tall hat or crown would stretch the box and push the face out of frame: every view but the hair one
    // is framed on the character up to the top of an ordinary head of hair, hat or no hat
    if (!petOnly && view !== 'hair' && view !== 'hat' && view !== 'full' && ch.userData.head) { const hy = ch.userData.head.getWorldPosition(new THREE.Vector3()).y; bb.max.y = Math.min(bb.max.y, hy + 0.86); }
    const H = bb.max.y - bb.min.y;
    const focus = { full: [0.5, 1.0], face: [0.79, 0.3], hair: [0.84, 0.42], hat: [0.84, 0.42], top: [0.6, 0.45], bottom: [0.3, 0.45], shoes: [0.07, 0.3], scarf: [0.66, 0.34], gloves: [0.4, 0.55] }[view] || [0.5, 1];
    const fy = bb.min.y + H * focus[0];
    // an animal on its own is longer than it is tall: frame its whole length, centred, with room round it
    const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const span = petOnly ? Math.max(H, sz.x, sz.z) * 0.92 : H * focus[1];
    const d = (span * 0.5) / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 1.25 * Math.max(1, (h / w) * 0.75);
    if (petOnly) { this.cam.position.set(c.x + 0.25 * d, c.y + span * 0.12, c.z + d); this.cam.lookAt(c.x, c.y, c.z); }
    else if (withPet && view === 'full') { // the character and its pet side by side: frame the two together, both whole
      const s2 = Math.max(span, sz.x * 1.25 * (h / w)), d2 = (s2 * 0.5) / Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 1.25 * Math.max(1, (h / w) * 0.75);
      this.cam.position.set(c.x + 0.25 * d2, fy + s2 * 0.12, d2); this.cam.lookAt(c.x, fy, 0); }
    else { this.cam.position.set(0.25 * d, fy + span * 0.12, d); this.cam.lookAt(0, fy, 0); }
    this.r.render(this.scene, this.cam);
    const url = this.canvas.toDataURL('image/png');
    this.scene.remove(ch); ch.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.ground.visible = true; this.snow.visible = true;
    if (prev) this.scene.add(prev);
    this.r.setPixelRatio(opr); this.size(old.x || 300, old.y || 200);
    return url;
  }
  // one material's picture (made when first needed, not all at once while the game loads)
  icon(id) {
    const w = 96; const old = new THREE.Vector2(); this.r.getSize(old); const opr = this.r.getPixelRatio();
    this.r.setPixelRatio(1); this.size(w, w); this.ground.visible = false; this.snow.visible = false;
    const mat = this._iconMat || (this._iconMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }));
    const g = itemGeometry(id); const m = new THREE.Mesh(g, mat); g.computeBoundingSphere();
    const bs = g.boundingSphere; m.position.sub(bs.center); m.rotation.set(0.25, 0.5, 0);
    this.scene.add(m);
    this.cam.position.set(0, 0, bs.radius * 3.6); this.cam.lookAt(0, 0, 0);
    this.r.render(this.scene, this.cam); const url = this.canvas.toDataURL('image/png');
    this.scene.remove(m); g.dispose();
    this.ground.visible = true; this.snow.visible = true; this.r.setPixelRatio(opr); this.size(old.x || 300, old.y || 200);
    return url;
  }
}

// ---------- photo card composition ----------
export function composePhoto(treeCanvas, { name, nick, styleName, counts, wish }) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const bg = g.createRadialGradient(W / 2, 260, 80, W / 2, 600, 1100); bg.addColorStop(0, '#34508f'); bg.addColorStop(0.55, '#16245a'); bg.addColorStop(1, '#0b1330');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // snowflakes
  for (let i = 0; i < 160; i++) { const x = Math.random() * W, y = Math.random() * H * 0.9, r = Math.random() * 3.5 + 0.8; g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  // glow
  const gl = g.createRadialGradient(W / 2, 640, 0, W / 2, 640, 520); gl.addColorStop(0, 'rgba(255,200,120,0.35)'); gl.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H);
  // with a wish, the tree steps back a little and the wish sits under it in white
  if (wish) {
    g.drawImage(treeCanvas, 120, 40, 840, 875);
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '46px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const lines = wrapText(g, `“${wish}”`, 900).slice(0, 2);
    lines.forEach((l, i) => g.fillText(l, W / 2, (lines.length > 1 ? 965 : 995) + i * 56));
    g.textAlign = 'left';
  } else g.drawImage(treeCanvas, 60, 60, 960, 1000);
  // bottom tag
  g.fillStyle = '#fbfdff'; roundRect(g, 60, 1070, 960, 220, 34); g.fill();
  g.fillStyle = '#d8322f'; for (let x = 60; x < 1020; x += 48) g.fillRect(x, 1070, 24, 12);
  g.fillStyle = '#1d2a33'; g.textBaseline = 'alphabetic';
  g.font = '64px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  fitText(g, name || '나의 크리스마스 트리', 100, 1170, 880);
  g.font = '34px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'; g.fillStyle = '#5d6b75';
  const d = new Date(); const ds = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  fitText(g, `${styleName} · 가지 ${counts.branch} · 장식 ${counts.deco}`, 100, 1225, 880);
  g.fillStyle = '#1f5e45'; fitText(g, `${nick ? nick + ' · ' : ''}${ds} · 스노우 트리 타운`, 100, 1268, 880);
  return c;
}
function wrapText(g, s, max) { const out = []; let cur = ''; for (const ch of s) { if (g.measureText(cur + ch).width > max && cur) { out.push(cur); cur = ch; } else cur += ch; } if (cur) out.push(cur); if (out.length > 2) out[1] = out[1].slice(0, -2) + '…”'; return out; }
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fitText(g, s, x, y, max) { let t = s; while (g.measureText(t).width > max && t.length > 2) t = t.slice(0, -2) + '…'; g.fillText(t, x, y); }

// ---------- UI controller ----------
export class UI {
  constructor(game) {
    this.g = game; this.studio = new Studio(); this.icons = {};
    this.style = 'classic'; this.open = null;
    // pressed look for the big buttons (iOS often skips :active on touch)
    // (kept per finger, so letting go of the joystick doesn't release a button held by another finger)
    const held = new Map();
    const down = (e) => { const b = e.target.closest?.('.cta,.mbtn,.item button,.outfit button,.slots button,.tabs button,#mapClose,.x,.hud button,#map:not(.big)'); if (b && !b.disabled) { b.classList.add('press'); held.set(e.pointerId, b); } };
    const upP = (e) => { if (e && e.pointerId != null && e.type !== 'blur') { const b = held.get(e.pointerId); if (b && (e.type !== 'pointerleave' || e.target === b)) { b.classList.remove('press'); held.delete(e.pointerId); } return; } for (const b of held.values()) b.classList.remove('press'); held.clear(); };
    document.addEventListener('pointerdown', down, true);
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(ev, upP, true);
    addEventListener('blur', upP);
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => this.close()));
    document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => { if (e.target === m) this.close(); }));
    $('#bBuild').onclick = () => this.tryBuild();
    $('#bShop').onclick = () => this.openShop();
    $('#bGallery').onclick = () => this.openGallery();
    $('#bSave').onclick = () => this.openSave();
    $('#bFish').onclick = () => this.openFish();
    $('#bSaveCopy').onclick = () => this.copySave();
    $('#bSaveLoad').onclick = () => this.loadSave();
    $('#saveIn').oninput = () => { this.saveArm = false; $('#saveMsg').textContent = ''; };
    $('#bWardrobe').onclick = () => this.openWardrobe();
    this.wardSlot = 'face'; this.outIcons = {};
    $('#doBuild').onclick = () => this.build();
    $('#savePhoto').onclick = () => this.savePhoto();
    $('#shareGallery').onclick = () => this.shareGallery();
    $('#shareNative').onclick = () => this.shareNative();
    $('#selfieSave').onclick = () => this.saveSelfie();
    $('#goSee').onclick = () => { this.close(); this.g.goToPlaza(); };
    $('#viewer').onclick = () => $('#viewer').classList.remove('open');
    $('#nick').value = store('stt-nick') || '';
    $('#nick').addEventListener('change', () => store('stt-nick', $('#nick').value.trim()));
    document.querySelectorAll('#mGallery .tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('#mGallery .tabs button').forEach(x => x.classList.toggle('on', x === b)); this.galTab = b.dataset.tab; this.renderGallery(); });
    this.galTab = 'all'; this.galDocs = null; this.galState = 'loading';
    host.downloads.then(d => (this.downloads = d));
    host.db.then(db => { this.db = db; this.subscribeGallery(); });
    let last = performance.now();
    const loop = () => { requestAnimationFrame(loop); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (this.open === 'mBuild' && this.studio.tree) this.studio.render(dt); };
    loop();
  }
  // material pictures: drawn one at a time in idle moments after the game has started, or right away
  // the first time one is needed
  makeIcons() {
    const ids = Object.keys(MATERIALS), idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 200));
    const work = (d) => { while (ids.length && d.timeRemaining() > 4) this.icon(ids.shift()); if (ids.length) idle(work, { timeout: 2000 }); };
    setTimeout(() => idle(work, { timeout: 2000 }), 1500);
  }
  icon(id) { if (!MATERIALS[id]) return ''; return this.icons[id] || (this.icons[id] = this.studio.icon(id)); }

  // picked something up: a little bubble from the 📦 button with what it was and how far along the
  // tree is, gone again a second later (not while the full list is already open)
  // the coin counter rolls once like a slot machine: the old number slides up and out and the new total comes up from below
  rollCoins(to) {
    const el = $('#coinN');
    if (this._coinShown == null || to < this._coinShown || to - this._coinShown > 60) { this._coinShown = to; el.innerHTML = `<span>${to}</span>`; return; }
    this._coinTo = to; if (this._coinRolling) return;
    this._coinRolling = true;
    const tick = () => {
      if (this._coinShown >= this._coinTo) { this._coinRolling = false; return; }
      this._coinShown = this._coinTo; // one step straight to the new total (not counting up one by one)
      el.querySelectorAll('.out').forEach(o => o.remove());
      const old = el.lastElementChild, nu = document.createElement('span');
      nu.textContent = this._coinShown; nu.className = 'in'; el.append(nu);
      if (old) { old.className = 'out'; setTimeout(() => old.remove(), 140); }
      setTimeout(tick, Math.max(45, 130 - (this._coinTo - this._coinShown) * 10));
    };
    tick();
  }
  // the coin icon jumps up spinning, like grabbing a coin in a platform game, then settles back
  coinBump() { const i = $('#coins i'); i.classList.remove('bump'); void i.offsetWidth; i.classList.add('bump'); }

  invPop(id) {
    if (!$('#status').hidden) return;
    const inv = this.g.state.inv, pop = $('#invPop'), b = $('#bStatus');
    const rows = Object.entries(CATS).map(([c, d]) => { const n = catCount(inv, c), f = Math.min(1, n / d.need);
      return `<div class="pr${n >= d.need ? ' full' : ''}"><b>${d.name}</b><i><b style="width:${(f * 100).toFixed(0)}%"></b></i><span>${Math.min(n, 99)}/${d.need}</span></div>`; }).join('');
    const img = this.icon(id);
    pop.innerHTML = `<div class="got">${img ? `<img src="${img}" alt="">` : ''}${esc(MATERIALS[id].name)} +1</div>${rows}${canBuild(inv) ? '<div class="ok">🎄 트리를 만들 수 있어요!</div>' : ''}`;
    pop.style.left = '0px'; pop.style.setProperty('--ax', (b.offsetLeft + b.offsetWidth / 2) + 'px');
    pop.classList.add('show');
    // messages in the top-left corner step down below the bubble while it shows, so the two never overlap
    const ts = $('#toasts'); ts.style.top = (pop.getBoundingClientRect().bottom + 12) + 'px';
    clearTimeout(this._popT); this._popT = setTimeout(() => { pop.classList.remove('show'); if ($('#status').hidden) ts.style.top = ''; }, 1500);
  }

  show(id) { this.close(); $('#' + id).classList.add('open'); this.open = id; this.g.input.enabled = false; }
  close() { if (this.open) $('#' + this.open).classList.remove('open'); this.open = null; this.g.input.enabled = !this.g.photo; this.g.canvas.focus(); }

  // ---- HUD ----
  updateHud() {
    const inv = this.g.state.inv;
    this.rollCoins(this.g.state.coins);
    for (const el of document.querySelectorAll('.req')) {
      const c = el.dataset.cat, n = catCount(inv, c), need = CATS[c].need;
      el.querySelector('.bar>i').style.width = Math.min(100, (n / need) * 100) + '%';
      el.querySelector('span').textContent = `${n}/${need}`;
      el.classList.toggle('ok', n >= need);
    }
    const ok = canBuild(inv);
    $('#status').classList.toggle('ready', ok);
    $('#bStatus .dot').hidden = !ok; $('#bStatus').setAttribute('aria-label', ok ? '모은 재료 현황 · 트리를 만들 수 있어요' : '모은 재료 현황');
    const bb = $('#bBuild'); bb.classList.toggle('locked', !ok); bb.setAttribute('aria-disabled', String(!ok));
    bb.title = ok ? '트리 만들기' : `가지 ${CATS.branch.need} · 장식 ${CATS.deco.need}개를 모으면 열려요`;
    $('#hint').textContent = ok ? '트리를 만들 수 있어요!' : '버블을 찾아 재료를 모아요';
  }
  toast(text, img, ms = 2200) {
    const t = document.createElement('div'); t.className = 'toast tag';
    t.innerHTML = (img ? `<img src="${img}" alt="">` : '') + `<span>${esc(text)}</span>`;
    const box = $('#toasts'); box.prepend(t); while (box.children.length > 5) box.lastChild.remove();
    setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, ms);
  }

  // the tug-of-war bar for a big fish: line tension (red when near snapping) and how far it's reeled in
  fight(on, ten = 0, prog = 0, surge = false) {
    let el = $('#fight');
    if (!on) { if (el) el.hidden = true; return; }
    if (!el) { el = document.createElement('div'); el.id = 'fight'; el.className = 'hud tag'; el.setAttribute('role', 'status');
      el.innerHTML = '<b>🎣 큰 놈과 힘겨루기!</b><div class="row"><span>줄</span><div class="tb"><i></i></div></div><div class="row"><span>🐟</span><div class="pb"><i></i></div></div><small>연타로 끌어올려요 · 빨갛게 번쩍이면 잠깐 멈춰요</small>';
      document.body.appendChild(el); }
    el.hidden = false; el.classList.toggle('surge', surge);
    const tb = el.querySelector('.tb i'), pb = el.querySelector('.pb i'), k = Math.min(1, ten);
    tb.style.width = (k * 100).toFixed(1) + '%'; tb.style.background = `hsl(${(1 - k) * 110}, 75%, 48%)`;
    pb.style.width = (Math.min(1, prog) * 100).toFixed(1) + '%';
  }

  // what just came up on the line: a card in the middle of the screen (the fish's picture, name, size, coins)
  catchCard(c, badge = '') {
    let box = $('#catchCard'); if (!box) { box = document.createElement('div'); box.id = 'catchCard'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const fish = c.kind === 'fish';
    box.className = fish && c.id === 'gold' ? 'gold' : '';
    box.innerHTML = fish
      ? `${badge ? `<em>${esc(badge)}</em>` : ''}<div class="pic">${fishSVG(c.id)}</div><b>${esc(c.name)}</b><span>${c.cm}cm · <i class="coin"></i> +${c.coins}</span>`
      : c.kind === 'mat' ? `<div class="pic emo">✨</div><b>${esc(c.name)}</b><span>낚싯줄에 걸려 올라왔어요!</span>`
      : `<div class="pic emo">🥾</div><b>낡은 장화</b><span>다시 연못에 돌려보냈어요</span>`;
    box.insertAdjacentHTML('afterbegin', '<button class="x" type="button" aria-label="닫기">✕</button>');
    box.querySelector('.x').onclick = () => { clearTimeout(this._catchT); box.classList.remove('show'); };
    box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(this._catchT); this._catchT = setTimeout(() => box.classList.remove('show'), fish && badge ? 3400 : 2600);
  }

  // ---- build ----
  tryBuild() {
    const inv = this.g.state.inv;
    if (canBuild(inv)) return this.openBuild();
    sfx.no();
    const miss = Object.entries(CATS).map(([c, d]) => [d, d.need - catCount(inv, c)]).filter(([, m]) => m > 0).map(([d, m]) => `${d.name} ${m}개`).join(', ');
    this.toast(`재료가 더 필요해요: ${miss}`);
  }
  openBuild() {
    this.show('mBuild');
    this.setupLeaf(); this.setupColors();
    const inv = this.g.state.inv, ok = canBuild(inv);
    // every material the player has starts ticked; tapping one leaves it off (or puts it back on) the tree
    this.sel = new Set(Object.keys(MATERIALS).filter(k => (inv[k] || 0) > 0));
    this.seed = 1 + Math.floor(Math.random() * 1e6); this.pickSeed = this.seed;
    this.renderInv();
    const box = $('#prevBox'); box.classList.toggle('locked', !ok);
    const rect = box.getBoundingClientRect(); this.studio.size(Math.max(200, rect.width), Math.max(150, rect.height));
    if (!ok) {
      const miss = Object.entries(CATS).map(([c, d]) => [d, d.need - catCount(inv, c)]).filter(([, m]) => m > 0).map(([d, m]) => `${d.name} ${m}개`).join(', ');
      $('#lockMsg').innerHTML = `재료가 조금 더 필요해요<br><span style="color:#f2b632">${esc(miss)}</span><br><small style="opacity:.8">가지 ${CATS.branch.need} · 장식 ${CATS.deco.need}개 이상이면 만들 수 있어요</small>`;
    }
    $('#doBuild').disabled = !this.selOk();
    // style cards: the basic tree always first, then two other shapes picked fresh every time
    this.shuffleStyles(true);
    const dice = $('#styleDice');
    if (!dice._wired) { dice._wired = true; dice.onclick = () => { sfx.pick?.(); this.seed = 1 + Math.floor(Math.random() * 1e6); this.pickSeed = this.seed; this.renderInv(); this.shuffleStyles(); }; } // dice: new shapes and a new arrangement of the decorations
  }
  shuffleStyles(first) {
    let others = STYLES.filter(s => s.id !== DEFAULT_STYLE && !(this.shownStyles || []).includes(s.id));
    if (others.length < 2) others = STYLES.filter(s => s.id !== DEFAULT_STYLE);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    const pick = [STYLES.find(s => s.id === DEFAULT_STYLE), ...others.slice(0, 2)];
    this.shownStyles = pick.slice(1).map(s => s.id);
    if (!pick.some(s => s.id === this.style)) this.style = DEFAULT_STYLE;
    const list = $('#styleList'); list.innerHTML = '';
    const inv = this.treeInv();
    pick.forEach(s => {
      const b = document.createElement('button'); b.className = 'style' + (s.id === this.style ? ' sel' : ''); b.dataset.id = s.id;
      const t = buildTree(inv, s.id, this.seed, this.leafF(), this.color || 'green');
      const cv = this.studio.snapshot(240, 240, t, 0.4, true); disposeTree(t);
      b.innerHTML = `<img alt="" src="${cv.toDataURL('image/jpeg', 0.85)}"><b>${esc(s.name)}</b><small>${esc(s.desc)}</small>`;
      b.onclick = () => { this.style = s.id; list.querySelectorAll('.style').forEach(x => x.classList.toggle('sel', x === b)); this.previewTree(); };
      list.appendChild(b);
    });
    const r2 = $('#prevBox').getBoundingClientRect(); this.studio.size(Math.max(200, r2.width), Math.max(150, r2.height));
    this.previewTree();
  }
  // foliage slider: 0..100 -> multiplier 1.0 (the old 'normal' is now the sparse end) .. 1.7 (normal) .. 2.6 (lush)
  leafF() { const v = this.leaf ?? 50; return v < 50 ? 1 + v / 50 * 0.7 : 1.7 + (v - 50) / 50 * 0.9; }
  // foliage colour swatches
  setupColors() {
    const row = $('#colorRow'); if (!row || row._wired) return; row._wired = true;
    row.innerHTML = TREE_COLORS.map(c => `<button class="sw${c.id === (this.color || 'green') ? ' sel' : ''}" data-id="${c.id}" style="--c:#${c.pine.toString(16).padStart(6, '0')};--d:#${c.dark.toString(16).padStart(6, '0')}" aria-label="${c.name}" title="${c.name}"></button>`).join('');
    const paint = () => { const c = TREE_COLORS.find(c => c.id === (this.color || 'green')); $('#colorVal').textContent = c.name; row.querySelectorAll('.sw').forEach(b => b.classList.toggle('sel', b.dataset.id === c.id)); };
    row.addEventListener('click', (e) => { const b = e.target.closest('.sw'); if (!b) return; sfx.pick?.(); this.color = b.dataset.id; paint(); this.refreshStyleThumbs(); });
    paint();
  }
  leafLabel(v) { return v < 20 ? '아주 적게' : v < 45 ? '적게' : v <= 55 ? '보통' : v < 80 ? '많게' : '아주 많게'; }
  setupLeaf() {
    const el = $('#leafAmt'); if (!el || el._wired) return; el._wired = true;
    const paint = () => { const v = +el.value; $('#leafVal').textContent = this.leafLabel(v); el.style.setProperty('--p', v + '%'); };
    let pend = 0;
    el.addEventListener('input', () => {
      this.leaf = +el.value; paint();
      if (!pend) pend = requestAnimationFrame(() => { pend = 0; this.previewTree(); });
    });
    el.addEventListener('change', () => { this.leaf = +el.value; paint(); this.refreshStyleThumbs(); });
    paint();
  }
  // the big preview changes at once; the style pictures follow a moment later, one per frame, so a tap
  // on a material never waits for every style's tree to be built and drawn (that was the stutter)
  refreshStyleThumbs() {
    this.previewTree();
    const tok = this._thTok = (this._thTok || 0) + 1;
    clearTimeout(this._thT);
    this._thT = setTimeout(() => {
      const inv = this.treeInv(), list = [...$('#styleList').querySelectorAll('.style')];
      const step = () => {
        if (tok !== this._thTok) return;
        const b = list.shift();
        if (b) {
          const t = buildTree(inv, b.dataset.id, this.seed, this.leafF(), this.color || 'green');
          const cv = this.studio.snapshot(240, 240, t, 0.4, true); disposeTree(t);
          b.querySelector('img').src = cv.toDataURL('image/jpeg', 0.85);
        }
        const r2 = $('#prevBox').getBoundingClientRect(); this.studio.size(Math.max(200, r2.width), Math.max(150, r2.height)); this.studio.render(0);
        if (b) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, 220);
  }
  selOk() { return canBuildSel(this.g.state.inv, this.sel); }
  // the materials this tree will use (the ticked ones, shared out at random), or a sample while there aren't enough
  treeInv() { return this.selOk() ? pickForTree(this.g.state.inv, this.sel, this.pickSeed) : this.demoInv(); }
  demoInv() { return { pine: 9, twig: 4, rod: 2, ball: 3, bell: 1, cone: 2, star: 1, lights: 1, candy: 1, teddy: 1, sock: 1 }; }
  previewTree() {
    const inv = this.treeInv();
    this.studio.setTree(buildTree(inv, this.style, this.seed, this.leafF(), this.color || 'green'));
    this.studio.render(0);
  }
  renderInv() {
    const inv = this.g.state.inv, sel = this.sel || new Set(), ok = this.selOk();
    $('#invList').innerHTML = Object.entries(CATS).map(([c, d]) => {
      const n = selCount(inv, sel, c);
      const chips = Object.entries(MATERIALS).filter(([id, m]) => m.cat === c && (!m.hidden || inv[id])).map(([id, m]) => {
        const has = (inv[id] || 0) > 0, on = has && sel.has(id);
        return `<button type="button" class="chip${has ? '' : ' zero'}${on ? ' on' : ''}" data-id="${id}"${has ? '' : ' disabled'} aria-pressed="${on}"><img src="${this.icon(id)}" alt=""><span class="nm">${esc(m.name)}</span><b class="ct">${inv[id] || 0}</b></button>`;
      }).join('');
      return `<div class="cat${n >= d.need ? ' ok' : ''}"><div class="ch"><h3 style="margin:0">${d.name}</h3><span>${d.name}${c === 'branch' ? '를' : '을'} 골라주세요.</span></div><div class="chips">${chips}</div></div>`;
    }).join('') + '<p class="note pickNote">달고 싶은 재료를 눌러 고르세요. 고른 재료 안에서 개수는 랜덤으로 정해져요.</p>';
    const list = $('#invList');
    if (!list._wired) { list._wired = true; list.addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b || b.disabled || !this.sel) return;
      const id = b.dataset.id; this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); sfx.pick?.();
      this.pickSeed = 1 + Math.floor(Math.random() * 1e6); // a new random share of the chosen materials, shown on the tree
      this.renderInv(); this.refreshStyleThumbs();
    }); }
    if (this.sel) $('#doBuild').disabled = !ok;
  }
  build() {
    const inv = this.g.state.inv; if (!this.selOk()) return;
    const used = pickForTree(inv, this.sel, this.pickSeed); // only what the tree needs, as shown; the rest stays in the bag
    const name = $('#treeName').value.trim() || '나의 크리스마스 트리';
    const counts = { trunk: catCount(used, 'trunk'), branch: catCount(used, 'branch'), deco: catCount(used, 'deco') };
    const seed = this.seed; // exactly the arrangement shown in the preview
    const leaf = this.leafF();
    const color = this.color || 'green', wish = $('#treeWish').value.trim();
    const t = buildTree(used, this.style, seed, leaf, color);
    const shot = this.studio.snapshot(960, 1000, t, 0.5);
    disposeTree(t);
    const styleName = STYLES.find(s => s.id === this.style).name;
    this.photoMeta = { name, styleName, counts, style: this.style, wish };
    this.photoCanvas = composePhoto(shot, { ...this.photoMeta, nick: $('#nick').value.trim() });
    this.treeShot = shot;
    this.g.placeTree({ inv: used, style: this.style, seed, name, leaf, color, wish });
    for (const k in used) inv[k] = Math.max(0, (inv[k] || 0) - used[k]);
    this.g.save(); this.updateHud();
    sfx.fanfare();
    // local album
    const thumb = this.thumb(this.photoCanvas, 0.72, 432);
    const album = store('stt-album') || []; album.unshift({ name, wish, style: styleName, counts, img: thumb, t: Date.now() }); store('stt-album', album.slice(0, 12));
    this.showPhoto();
  }
  thumb(canvas, q = 0.72, w = 432) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * canvas.height / canvas.width); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); }
  showPhoto() {
    this.show('mPhoto');
    $('#photoImg').src = this.photoCanvas.toDataURL('image/jpeg', 0.92);
    $('#photoMsg').textContent = `“${this.photoMeta.name}” 완성! 광장 한가운데에 세워졌어요.`;
    $('#shareNote').textContent = '';
    $('#shareGallery').disabled = false; $('#shareGallery').textContent = '모두의 갤러리에 공유';
    this.canNative = false;
    try { const f = new File([new Blob(['x'], { type: 'image/png' })], 't.png', { type: 'image/png' }); this.canNative = !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch {}
    $('#shareNative').hidden = !this.canNative;
  }
  recompose() { const nick = $('#nick').value.trim(); store('stt-nick', nick); this.photoCanvas = composePhoto(this.treeShot, { ...this.photoMeta, nick }); $('#photoImg').src = this.photoCanvas.toDataURL('image/jpeg', 0.92); }
  async blob() { return new Promise(r => this.photoCanvas.toBlob(r, 'image/png')); }
  async savePhoto() {
    this.recompose();
    const b = await this.blob(); const fn = `snow-tree-${Date.now()}.png`;
    if (this.downloads) {
      try { await this.downloads.save({ filename: fn, data: b }); $('#shareNote').textContent = '사진을 저장했어요.'; }
      catch (e) { $('#shareNote').textContent = e?.code === 'declined' ? '저장을 취소했어요.' : e?.code === 'host_unavailable' ? '이 앱에서는 저장할 수 없어요. 브라우저에서 열어 저장해 주세요.' : '지금은 저장할 수 없어요. 잠시 후 다시 시도해 주세요.'; }
      return;
    }
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fn; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('#shareNote').textContent = '사진을 저장했어요. (안 받아졌다면 사진을 길게 눌러 저장하세요)'; }
    catch { $('#shareNote').textContent = '사진을 길게 누르거나 우클릭해서 저장해 주세요.'; }
  }
  async shareNative() {
    this.recompose();
    try { const b = await this.blob(); await navigator.share({ files: [new File([b], 'snow-tree.png', { type: 'image/png' })], title: this.photoMeta.name, text: '스노우 트리 타운에서 만든 나의 트리!' }); }
    catch (e) { if (e?.name !== 'AbortError') $('#shareNote').textContent = '이 화면에서는 다른 앱으로 보낼 수 없어요. 사진 저장을 이용해 주세요.'; }
  }
  async shareGallery() {
    this.recompose();
    if (!this.db) { $('#shareNote').textContent = '공유 갤러리는 Claude에 로그인해 이 페이지를 열었을 때 쓸 수 있어요. 내 앨범에는 이미 저장됐어요.'; return; }
    const btn = $('#shareGallery'); btn.disabled = true; btn.textContent = '올리는 중…';
    let img = this.thumb(this.photoCanvas, 0.75, 480);
    if (img.length > 200000) img = this.thumb(this.photoCanvas, 0.6, 400);
    const doc = { name: this.photoMeta.name.slice(0, 24), nick: ($('#nick').value.trim() || '익명의 산타').slice(0, 16), style: this.photoMeta.styleName, counts: this.photoMeta.counts, img, t: Date.now() };
    try { await this.db.collection('gallery').add(doc); btn.textContent = '공유 완료!'; $('#shareNote').textContent = '모두의 갤러리에 올렸어요. 다른 사람들도 볼 수 있어요.'; }
    catch (e) {
      btn.disabled = false; btn.textContent = '모두의 갤러리에 공유';
      $('#shareNote').textContent = e?.code === 'invalid_argument' ? '이 페이지에서는 보기만 할 수 있는 권한이라 공유할 수 없어요.' : e?.code === 'quota_exceeded' ? '갤러리가 가득 찼어요.' : '공유하지 못했어요. 잠시 후 다시 시도해 주세요.';
    }
  }

  // ---- selfie (photo mode) ----
  showSelfie(canvas) {
    this.selfieCanvas = canvas;
    $('#selfieImg').src = canvas.toDataURL('image/jpeg', 0.92);
    $('#selfieNote').textContent = '';
    this.show('mSelfie');
  }
  async saveSelfie() {
    const note = $('#selfieNote'), b = await new Promise(r => this.selfieCanvas.toBlob(r, 'image/png')), fn = `snow-town-selfie-${Date.now()}.png`;
    if (this.downloads) {
      try { await this.downloads.save({ filename: fn, data: b }); note.textContent = '사진을 저장했어요.'; }
      catch (e) { note.textContent = e?.code === 'declined' ? '저장을 취소했어요.' : e?.code === 'host_unavailable' ? '이 앱에서는 저장할 수 없어요. 사진을 길게 눌러 저장해 주세요.' : '지금은 저장할 수 없어요. 사진을 길게 눌러 저장해 주세요.'; }
      return;
    }
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fn; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); note.textContent = '사진을 저장했어요. (안 받아졌다면 사진을 길게 눌러 저장하세요)'; }
    catch { note.textContent = '사진을 길게 눌러 저장해 주세요.'; }
  }
  async shareSelfie() {
    const note = $('#selfieNote');
    try {
      const b = await new Promise(r => this.selfieCanvas.toBlob(r, 'image/png'));
      const file = new File([b], 'snow-town-selfie.png', { type: 'image/png' });
      if (!(navigator.canShare && navigator.canShare({ files: [file] }))) throw Object.assign(new Error('no share'), { name: 'NoShare' });
      await navigator.share({ files: [file], title: '스노우 트리 타운', text: '스노우 트리 타운에서 찍은 사진!' });
      note.textContent = '공유했어요!';
    } catch (e) { if (e?.name !== 'AbortError') note.textContent = '이 화면에서는 바로 공유할 수 없어요. 사진을 저장한 뒤 공유해 주세요.'; }
  }

  // ---- gallery ----
  subscribeGallery() {
    if (!this.db) { this.galState = 'off'; return; }
    const timer = setTimeout(() => { if (this.galState === 'loading') { this.galState = 'slow'; this.renderGallery(); } }, 10000);
    this.db.collection('gallery').orderBy('t', 'desc').limit(40).onSnapshot((snap) => {
      if (!snap.metadata.fromCache) clearTimeout(timer);
      this.galDocs = snap.docs.map(d => d.data()); this.galState = 'ok'; if (this.open === 'mGallery') this.renderGallery();
    }, () => { clearTimeout(timer); this.galState = 'err'; if (this.open === 'mGallery') this.renderGallery(); });
  }
  // ---- moving the save to another device: the whole save as one short code ----
  // the fish log: every kind in the lake, the ones not caught yet shown as a grey shadow
  openFish() {
    const L = this.g.state.fishLog || {}, hex = (c) => '#' + c.toString(16).padStart(6, '0');
    const pic = (id, grey) => fishSVG(id, grey);
    let got = 0, total = 0;
    $('#fishList').innerHTML = FISH.map(f => { const e = L[f.id];
      if (e) { got++; total += e.n; }
      return e ? `<div class="fishCard" data-id="${f.id}" role="button" tabindex="0">${pic(f.id)}<div><b>${esc(f.name)}</b><small>${esc(f.note)}</small><div class="st"><span>${e.n}마리</span><span>최대 ${e.best}cm</span><span>처음 ${e.first}</span></div></div></div>`
        : `<div class="fishCard no" data-id="${f.id}" role="button" tabindex="0">${pic(f.id, true)}<div><b>???</b><small>아직 낚지 못했어요 · ${f.night ? '밤에만 나타나요' : '마을 서쪽 얼음 낚시터에서'}</small></div></div>`; }).join('');
    // tap a card: the fish big, with its note and records (a caught one), or just its shadow and a hint
    const det = $('#fishDetail'); det.hidden = true;
    const showFish = (id) => { const f = FISH.find(o => o.id === id), e = L[id]; if (!f) return;
      det.innerHTML = e ? `${pic(f.id)}<h3>${esc(f.name)}</h3>${f.night ? '<span class="tag">🌙 밤에만</span>' : f.id === 'gold' ? '<span class="tag">🌌 오로라 밤에 잘 잡혀요</span>' : ''}<p>${esc(f.note)}</p><div class="st"><span>${e.n}마리</span><span>최대 ${e.best}cm</span><span>보통 ${f.cm[0]}~${f.cm[1]}cm</span><span>코인 ${f.coins}</span><span>처음 ${e.first}</span></div><button class="mbtn primary">돌아가기</button>`
        : `${pic(f.id, true)}<h3>???</h3><p>${f.night ? '달이 뜬 밤에 얼음 낚시터에서 만날 수 있대요' : '마을 서쪽 얼음 낚시터에서 기다려 봐요'}</p><button class="mbtn primary">돌아가기</button>`;
      det.hidden = false; sfx.pick?.(); };
    det.onclick = () => { det.hidden = true; };
    $('#fishList').onclick = (ev) => { const c = ev.target.closest('.fishCard'); if (c) showFish(c.dataset.id); };
    $('#fishList').onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { const c = ev.target.closest('.fishCard'); if (c) { ev.preventDefault(); showFish(c.dataset.id); } } };
    $('#fishSum').textContent = `${FISH.length}종 중 ${got}종 발견 · 지금까지 ${total}마리 낚았어요`;
    this.show('mFish');
  }
  async openSave() {
    this.g.save(); this.saveArm = false;
    $('#saveIn').value = ''; $('#saveMsg').textContent = ''; $('#saveOut').value = '만드는 중…';
    this.show('mSave');
    try { $('#saveOut').value = await packSave({ v: 1, save: store('stt-save-v2'), nick: store('stt-nick') }); }
    catch { $('#saveOut').value = ''; $('#saveMsg').textContent = '저장 코드를 만들지 못했어요'; }
  }
  async copySave() {
    const t = $('#saveOut'), code = t.value; if (!code.startsWith('STT')) return;
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch { t.select(); try { ok = document.execCommand('copy'); } catch {} }
    $('#saveMsg').textContent = ok ? '복사했어요! 다른 기기에서 💾 저장 옮기기 → 불러오기에 붙여 넣어요' : '코드를 길게 눌러 직접 복사해 주세요';
  }
  async loadSave() {
    const msg = $('#saveMsg'), code = $('#saveIn').value.replace(/\s+/g, '');
    if (!code) { msg.textContent = '저장 코드를 붙여 넣어 주세요'; return; }
    let o = null; try { o = await unpackSave(code); } catch {}
    const s = o && o.save;
    if (!s || typeof s !== 'object' || typeof s.coins !== 'number' || !s.inv) { sfx.no(); msg.textContent = '올바른 저장 코드가 아니에요. 처음부터 끝까지 다 복사했는지 확인해 주세요'; this.saveArm = false; return; }
    if (!this.saveArm) { this.saveArm = true; msg.textContent = `코인 ${s.coins}개${s.tree ? ' · 트리 있음' : ''}인 저장이에요. 지금 이 기기의 저장은 덮어써져요. 한 번 더 누르면 불러와요`; return; }
    this.g.noSave = true;
    store('stt-save-v2', s); if (o.nick) store('stt-nick', o.nick);
    msg.textContent = '불러왔어요! 다시 시작할게요…';
    setTimeout(() => location.reload(), 600);
  }

  openGallery() { this.show('mGallery'); this.renderGallery(); }
  renderGallery() {
    const grid = $('#galGrid'), note = $('#galNote');
    const card = (d) => {
      const img = typeof d.img === 'string' && d.img.startsWith('data:image/') ? d.img : '';
      const c = d.counts || {};
      return `<button class="card" data-img="${esc(img)}"><img alt="${esc(d.name)}" src="${esc(img)}"><div><b>${esc(d.name)}</b><small>${esc(d.nick ? d.nick + ' · ' : '')}${esc(d.style || '')} · 장식 ${Number(c.deco) || 0}</small></div></button>`;
    };
    if (this.galTab === 'mine') {
      const a = store('stt-album') || [];
      grid.innerHTML = a.length ? a.map(card).join('') : `<div class="empty">아직 완성한 트리가 없어요. 재료를 모아 첫 트리를 만들어 보세요!</div>`;
      note.textContent = '내 앨범은 이 기기의 브라우저에만 저장돼요.';
    } else {
      if (this.galState === 'off') { grid.innerHTML = `<div class="empty">공유 갤러리는 Claude에 로그인한 상태에서 이 페이지를 열면 볼 수 있어요.</div>`; note.textContent = ''; }
      else if (this.galState === 'loading') { grid.innerHTML = `<div class="empty">갤러리를 불러오는 중…</div>`; note.textContent = ''; }
      else if (this.galState === 'slow' && !this.galDocs) { grid.innerHTML = `<div class="empty">갤러리에 아직 연결하지 못했어요. 잠시 후 다시 열어 주세요.</div>`; }
      else if (this.galState === 'err' && !this.galDocs) { grid.innerHTML = `<div class="empty">갤러리를 불러오지 못했어요.</div>`; }
      else { const d = this.galDocs || []; grid.innerHTML = d.length ? d.map(card).join('') : `<div class="empty">아직 공유된 트리가 없어요. 첫 번째 트리의 주인공이 되어 보세요!</div>`; note.textContent = '최근 공유된 트리 40개를 보여줘요.'; }
    }
    grid.querySelectorAll('.card').forEach(b => b.onclick = () => { if (!b.dataset.img) return; $('#viewer img').src = b.dataset.img; $('#viewer').classList.add('open'); });
  }

  // ---- shop ----
  openShop() { this.show('mShop'); this.renderShop(); }
  renderShop() {
    const s = this.g.state; $('#shopCoins').textContent = s.coins;
    $('#shopList').innerHTML = SHOP.map(it => `<div class="item"><img src="${this.icon(it.id)}" alt=""><div>${esc(MATERIALS[it.id].name)}</div><div class="own">${CATS[MATERIALS[it.id].cat].name} · 보유 ${s.inv[it.id] || 0}</div><button data-buy="${it.id}" ${s.coins < it.price ? 'disabled' : ''}><span class="coin"></span>${it.price}</button></div>`).join('');
    $('#shopList').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const it = SHOP.find(x => x.id === b.dataset.buy);
      if (s.coins < it.price) { sfx.no(); return; }
      s.coins -= it.price; s.inv[it.id] = (s.inv[it.id] || 0) + 1; sfx.buy();
      this.g.save(); this.updateHud(); this.renderShop();
    });
  }

  // ---- gift box reveal ----
  showGift(list, left) {
    this.show('mGift');
    $('#giftList').innerHTML = list.map((o, i) => o.kind === 'cloth'
      ? `<div class="g cloth" style="animation-delay:${i * 0.12}s"><img src="${this.outIcon(o.slot, o.id)}" alt=""><div>${esc(o.name)}</div><small>보유 아이템 · ${OUTFITS[o.slot].name}</small></div>`
      : `<div class="g" style="animation-delay:${i * 0.12}s"><img src="${this.icon(o.id)}" alt=""><div>${esc(o.name)}</div><small>보유 장식 +1 · 히든</small></div>`).join('');
    $('#giftNote').textContent = left ? `숨은 선물 상자가 ${left}개 더 있어요. 미니맵의 ? 를 찾아가 보세요!` : '이번 마을의 선물 상자를 모두 찾았어요!';
  }

  // ---- wardrobe / outfits ----
  openWardrobe() { this.show('mWardrobe'); this.renderWardrobe(); }
  renderWardrobe() {
    $('#wardCoins').textContent = this.g.state.coins;
    $('#wardPrev').src = this.studio.charShot(this.g.state.look, 360, 480, 'full');
    this.renderOutfits($('#wardPanel'), false);
  }
  outIcon(slot, id) {
    const k = slot + ':' + id + (slot === 'pet' || slot === 'petwear' ? ':' + this.g.state.look.pet + ':' + this.g.state.look.petwear : '');
    if (!this.outIcons[k]) { const look = { ...this.g.state.look, [slot]: id }; if (slot === 'hair') look.hat = 'none'; this.outIcons[k] = this.studio.charShot(look, 168, 168, slot); }
    return this.outIcons[k];
  }
  // shop=true: buying list (all items); shop=false: wardrobe (owned items to wear, others buyable)
  renderOutfits(el, shop) {
    const st = this.g.state, slot = this.wardSlot, def = OUTFITS[slot];
    const owned = st.owned[slot] || [], isPet = slot === 'pet';
    const tabs = `<div class="slots" role="tablist">${Object.entries(OUTFITS).map(([k, o]) => `<button role="tab" aria-selected="${k === slot}" class="${k === slot ? 'on' : ''}" data-slot="${k}">${o.name}</button>`).join('')}</div>`;
    const cards = def.items.map(it => {
      const has = owned.includes(it.id), wear = st.look[slot] === it.id;
      let btn;
      if (!has && it.hidden) btn = `<button disabled class="secret">🎁 선물 상자에서</button>`;
      else if (!has) btn = `<button class="buy" data-buy="${it.id}" ${st.coins < it.price ? 'disabled' : ''}><span class="coin"></span>${it.price}</button>`;
      else if (wear) btn = `<button class="on" disabled>${isPet ? '함께하는 중' : '입는 중'}</button>`;
      else btn = `<button data-wear="${it.id}">${isPet ? (it.id === 'none' ? '혼자 다니기' : '데려가기') : shop ? '보유 · 입기' : '입기'}</button>`;
      const secret = it.hidden && !has;
      return `<div class="outfit${wear ? ' wear' : ''}${secret ? ' secret' : ''}"><img src="${this.outIcon(slot, it.id)}" alt=""><div>${secret ? '???' : esc(it.name)}</div>${btn}</div>`;
    }).join('');
    // hair and hat tabs: a row of free colour swatches above the items
    const hcHex = (c) => '#' + c.toString(16).padStart(6, '0');
    const cset = { hair: ['hairColor', '머리색', HAIR_COLORS], hat: ['hatColor', '모자색', HAT_COLORS] }[slot];
    // with no colour picked yet, the swatch matching the style's own colour shows as chosen
    const curC = cset && (st.look[cset[0]] || cset[2].find(c => c.c === ({ hair: { red: 0xe0402f, brown: 0x6b4226, blonde: 0xf0cd6a }, hat: { beanie: 0x3f7fb0, santa: 0xd8322f, antler: 0xd8322f, crown: 0xf2c14e } }[slot][st.look[slot]]))?.id);
    const colors = cset ? `<div class="hairCols" role="radiogroup" aria-label="${cset[1]}"><span>${cset[1]}</span>${cset[2].map(c => `<button role="radio" aria-checked="${curC === c.id}" aria-label="${c.name}" title="${c.name}" data-hc="${c.id}" class="${curC === c.id ? 'on' : ''}" style="background:${hcHex(c.c)}"></button>`).join('')}</div>` : '';
    const petNote = slot === 'petwear' && (!st.look.pet || st.look.pet === 'none') ? `<div class="note" style="margin-bottom:10px">펫 탭에서 친구를 데려오면 꾸민 모습으로 함께 다녀요.</div>` : '';
    const tabEl = shop ? null : $('#wardTabs'), keep = el.scrollTop;
    if (tabEl) { tabEl.innerHTML = tabs; el.innerHTML = petNote + colors + `<div class="outfits">${cards}</div>`; el.scrollTop = keep; }
    else el.innerHTML = tabs + (shop ? `<div class="note" style="margin-bottom:10px">산 옷은 바로 입혀져요.</div>` : '') + petNote + colors + `<div class="outfits">${cards}</div>`;
    (tabEl || el).querySelectorAll('[data-slot]').forEach(b => b.onclick = () => { this.wardSlot = b.dataset.slot; if (tabEl) el.scrollTop = 0; shop ? this.renderShop() : this.renderWardrobe(); });
    const rerender = () => { shop ? this.renderShop() : this.renderWardrobe(); };
    el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      const it = def.items.find(x => x.id === b.dataset.buy);
      if (st.coins < it.price) { sfx.no(); this.toast('코인이 부족해요'); return; }
      st.coins -= it.price; (st.owned[slot] = st.owned[slot] || []).push(it.id);
      st.look[slot] = it.id; sfx.buy(); this.g.applyLook(); this.updateHud();
      this.toast(isPet ? `${it.name} 입양! 이제 함께 다녀요` : `${it.name} 구매! 바로 입었어요`); rerender();
    });
    el.querySelectorAll('[data-hc]').forEach(b => b.onclick = () => { st.look[cset[0]] = b.dataset.hc || null; this.outIcons = {}; sfx.enter(); this.g.applyLook(); this.g.save?.(); rerender(); });
    el.querySelectorAll('[data-wear]').forEach(b => b.onclick = () => { st.look[slot] = b.dataset.wear; sfx.enter(); this.g.applyLook(); rerender(); });
  }
}
