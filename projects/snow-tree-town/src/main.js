import * as THREE from 'three';
import { World, BOUND, SIZE, VILLAGE_R, wallT, WALL_STOP, SKATES, onIce, iceAt, FIELD, inField } from './world.js';
import { Sky } from './sky.js';
import { Input } from './input.js';
import { Villagers, Skaters, setSkaterNight } from './npcs.js';
import { PlayerPet, WildAnimals, Hearts } from './pets.js';
import { Player, animateCharacter, gazeAt, DEFAULT_LOOK, OUTFITS, wearSkates, SKATE_LIFT, migrateLook, migrateOwned } from './player.js';
import { Vehicle, pushOutBox, setVehicleNight } from './vehicles.js';
import { Decals, footTex, tyreTex, rollTex, pawTex } from './decals.js';
import { lampify, updateLamps } from './lamplight.js';
import { Items } from './items.js';
import { Gifts } from './gifts.js';
import { Fireworks } from './fireworks.js';
import { SnowField } from './snowfield.js';
import { boxDist } from './collide.js';
import { buildFish, buildBauble } from './fishart.js';
import { seeThroughScene, updateSeeThrough, drawHidden, drawFaded, SEE } from './seethrough.js';
import { MATERIALS, emptyInventory, canBuild, HIDDEN_DECOS, FISH } from './data.js';
import { buildTree, disposeTree } from './treebuilder.js';
import { UI } from './ui.js';
// chance to land each fish once hooked: [the smallest, the biggest] (in between by size)
const LAND = { smelt: [0.95, 0.85], trout: [0.85, 0.7], salmon: [0.75, 0.55], rainbow: [0.7, 0.5], moon: [0.65, 0.45], gold: [0.5, 0.35] };
const FISH_STEPS = ['cast', 'bite', 'fight'];
// fishing camera views: yaw relative to behind the player, distance, height angle
const FISH_VIEWS = [{ name: '옆에서', yaw: -0.75, d: 6.5, pitch: 0.62 }, { name: '뒤에서', yaw: 0, d: 5.5, pitch: 0.5 }, { name: '위에서', yaw: -0.3, d: 7.5, pitch: 1.25 }];
import { store } from './platform.js';
import { initAudio, sfx, setMuted, isMuted, music, SONGS, resumeAudio, audioReady, unlockAudio, audioGen, engine, pauseSilent } from './audio.js';
import { clamp, lerp } from './noise.js';

const $ = (s) => document.querySelector(s);
const WAVE_R = 5; // snowmen this close wave back
const SAVE = 'stt-save-v2';
const SUN = '<svg width="24" height="24" viewBox="0 0 24 24"><g stroke="#f2a20c" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g><circle cx="12" cy="12" r="4.6" fill="#ffc531" stroke="#f2a20c" stroke-width="1.5"/></svg>';
const MOON = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 13.6A7 7 0 0 1 15.5 3.2z" fill="#ffe9a3" stroke="#c9a74a" stroke-width="1.4" stroke-linejoin="round"/><circle cx="18.6" cy="5.2" r=".9" fill="#c9a74a"/><circle cx="21" cy="9.4" r=".6" fill="#c9a74a"/></svg>';
const MAPBASE_V = 3; // bump when the minimap's drawing changes
const ANIMAL_ICO = { dog: '🐶', cat: '🐱', fox: '🦊', deer: '🦌', bear: '🐻', tiger: '🐯', turtle: '🐢', rabbit: '🐰', penguin: '🐧' };
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// minimap markers: simple coloured shapes, all drawn the same size (r = radius in map layout units)
// landmarks: a white disc with a coloured rim and a picture in it
const LANDMARKS = { tree: ['🎄', '#1f7a4d'], santa: ['🎅', '#d8322f'], fire: ['🔥', '#e0781e'], rink: ['⛸️', '#4aa8ff'], fish: ['🎣', '#2f7fb0'], shop: ['🛍️', '#3f6f8f'] };
function mapMark(g, kind, x, y, r) {
  g.lineWidth = Math.max(1.5, r * 0.22); g.strokeStyle = '#fff';
  if (LANDMARKS[kind]) {
    const [pic, col] = LANDMARKS[kind], R = r * 1.65;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.lineWidth = Math.max(2, r * 0.25); g.strokeStyle = col; g.stroke();
    g.font = `${Math.round(R * 1.25)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pic, x, y + R * 0.08); return;
  }
  if (kind === 'car') {
    // the same size on the map as a material or coin dot
    const s = r * 0.66; g.lineWidth = Math.max(1.2, r * 0.72 * 0.22); g.fillStyle = '#12a594'; g.beginPath(); g.roundRect ? g.roundRect(x - s, y - s, s * 2, s * 2, r * 0.3) : g.rect(x - s, y - s, s * 2, s * 2); g.fill(); g.stroke(); return;
  }
  g.fillStyle = kind === 'mat' ? '#29b6f6' : kind === 'coin' ? '#f2c230' : '#f28a1e';
  // materials and coins are many: smaller dots, so the landmarks, gifts and vehicles stand out
  const rr = kind === 'mat' || kind === 'coin' ? r * 0.72 : r; if (rr !== r) g.lineWidth = Math.max(1.2, rr * 0.22);
  g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); g.stroke();
  if (kind === 'gift') { g.fillStyle = '#fff'; g.font = `${Math.round(r * 1.45)}px Jua, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', x, y + r * 0.08); }
}

// markers drawn once into little images and then just stamped onto the map (dozens a redraw)
const MARKS = new Map();
function stampMark(g, kind, x, y, r, s) {
  const key = kind + '|' + (r * s).toFixed(1); let c = MARKS.get(key);
  const h = r * 2 + 3;
  if (!c) {
    if (MARKS.size > 80) MARKS.clear();
    c = document.createElement('canvas'); c.width = c.height = Math.ceil(h * 2 * s);
    const x2 = c.getContext('2d'); x2.scale(c.width / (h * 2), c.width / (h * 2)); mapMark(x2, kind, h, h, r); MARKS.set(key, c);
  }
  g.drawImage(c, x - h, y - h, h * 2, h * 2);
}

class Game {
  constructor() {
    this.canvas = $('#game');
    const touch = true; // mobile-only
    document.body.classList.add('touch');
    // 화질 "높음" (chosen in the menu): smooth edges, finer shadows and a sharper picture, even on phones
    this.q = { low: touch || (navigator.deviceMemory && navigator.deviceMemory < 4), hq: store('snowtown:hq') === true };
    const crisp = !this.q.low || this.q.hq;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: crisp, stencil: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, crisp ? 2 : 1.5));
    r.shadowMap.enabled = true; r.shadowMap.type = crisp ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false; this._shF = 0; // shadows are redrawn every other frame (see loop)
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.88; r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 1000);
    this.camYaw = 0; this.camDist = 24; this.camPitch = 0.8; this.lastDrag = 0; this.mapRot = 0;
    this.resize(); addEventListener('resize', () => this.resize());
    this.input = new Input(this.canvas);
    this.input.onSecond = () => { this._act2 = true; };
    // mid-conversation, tapping the villager's speech bubble asks for the next line
    document.addEventListener('pointerdown', (e) => { if (this._talkTap && e.target.closest?.('#npcBubble')) { e.preventDefault(); this.input.actionPressed = true; } });
    // the world changed shape in v2: keep coins, materials, tree and clothes but not positions
    const v2 = store(SAVE), saved = v2 || {}, v1 = v2 ? null : store('stt-save-v1');
    const base = v2 || v1 || {};
    const bOwned = migrateOwned(base.owned || {});
    const owned = {}; for (const [slot, o] of Object.entries(OUTFITS)) owned[slot] = [...new Set([...o.items.filter(i => !i.price && !i.hidden).map(i => i.id), ...(bOwned[slot] || [])])];
    this.state = { coins: base.coins || 0, inv: Object.assign(emptyInventory(), base.inv || {}), tree: base.tree || null, look: migrateLook({ ...DEFAULT_LOOK, ...(base.look || {}) }), owned, fishLog: base.fishLog || {} };
    this.saved = saved;
  }

  async init(progress) {
    // each step's share of the wait (building the world is most of it), so the start button can fill up as it goes
    const PCT = { '땅을 고르고 눈을 뿌리는 중…': 5, '하늘과 가로등을 켜는 중…': 70, '재료 버블을 숨기는 중…': 78, '탈것을 주차하는 중…': 86, '상점 문을 여는 중…': 95 };
    // let the page paint the bar before the next piece of work (a hidden tab still moves on)
    const breathe = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; setTimeout(r, 0); } }; requestAnimationFrame(go); setTimeout(go, 60); });
    const step = async (msg, fn) => { progress(msg, PCT[msg] ?? 0); await breathe(); fn(); };
    await step('땅을 고르고 눈을 뿌리는 중…', () => { this.world = new World(this.scene, this.q); });
    // the world, a piece at a time: the bar fills as each piece is done (5% → 70%)
    for (const f of this.world.buildSteps()) { progress('땅을 고르고 눈을 뿌리는 중…', Math.round(5 + f * 65)); await breathe(); }
    seeThroughScene(this.scene); // trees, houses and props in front of the player let it show through
    await step('하늘과 가로등을 켜는 중…', () => { this.sky = new Sky(this.scene, this.renderer, this.q); });
    await step('재료 버블을 숨기는 중…', () => { this.items = new Items(this.scene, this.world, this.saved.items); this.snow = new SnowField(this.scene, this.world); this.snow.loadState(this.saved.snow); });
    await step('탈것을 주차하는 중…', () => {
      const W = this.world;
      this.player = new Player(this.scene, this.state.look);
      const p = this.saved.pos;
      if (p && Math.abs(p[0]) < BOUND && Math.abs(p[2]) < BOUND && !W.blocked(p[0], p[2], 0.6) && W.walkHeight(p[0], p[2]) > -0.5) this.player.pos.set(p[0], W.walkHeight(p[0], p[2]), p[2]);
      else this.player.pos.set(0, W.walkHeight(0, 19.5), 19.5);
      // vehicles park somewhere new every start: 70% inside the village (7 of 10), 30% out in the
      // countryside (3 of 10); land ones on a random stretch of road, the sleighs on open snow.
      const used = [{ x: this.player.pos.x, z: this.player.pos.z }];
      const far = (x, z, g) => used.every(o => Math.hypot(o.x - x, o.z - z) > g);
      const ids = W.roadSamples.filter(r => !r.path).map(r => r.id);
      const zoneOk = (x, z, zone) => zone === 'in' ? Math.hypot(x, z) < VILLAGE_R - 2 : Math.hypot(x, z) > VILLAGE_R + 4;
      const onRoad = (type, zone) => {
        for (let k = 0; k < 800; k++) {
          const id = ids[Math.floor(Math.random() * ids.length)], side = Math.random() < 0.5 ? 1.9 : -1.9;
          const q = W.roadPoint(id, 0.04 + Math.random() * 0.92, side);
          if (!zoneOk(q.x, q.z, zone)) continue;
          if (!W.awayFromEdge(q.x, q.z) || W.onPlaza(q.x, q.z) || W.heightAt(q.x, q.z) < 0.6 || W.blocked(q.x, q.z, 1.6) || !far(q.x, q.z, 16)) continue;
          used.push(q); return new Vehicle(type, this.scene, W, q.x, q.z, q.h + (side < 0 ? Math.PI : 0));
        }
        const q = W.roadPoint('ring', Math.random(), 1.9); used.push(q); return new Vehicle(type, this.scene, W, q.x, q.z, q.h);
      };
      // four reindeer sleighs on open snow, anywhere on the map
      const sleighs = [];
      for (let i = 0; i < 4; i++) {
        const sl = W.randomSpot({ clear: 3.5, offRoad: true, avoid: used, gap: 16 }) || W.openSpot(-9 + i * 12, 32, 3.5, true);
        used.push(sl); sleighs.push(new Vehicle('sleigh', this.scene, W, sl.x, sl.z, Math.random() * Math.PI * 2));
      }
      this.vehicles = [
        onRoad('car', 'in'), onRoad('truck', 'in'), onRoad('moto', 'in'), onRoad('car', 'in'),
        onRoad('moto', 'in'), onRoad('car', 'in'), onRoad('truck', 'in'), onRoad('car', 'in'),
        ...sleighs,
        onRoad('car', 'out'), onRoad('moto', 'out'), onRoad('car', 'out'),
      ];
      // a street lamp next to any vehicle parked where no lamp reaches, so it can be seen at night
      W.lampsNear(this.vehicles.map(v => v.center));
      // gift boxes, also in new places each time
      this.gifts = new Gifts(this.scene, W, 10, [...used, ...W.snowmen]);
      this.villagers = new Villagers(this.scene, W, 8, [...W.snowmen, ...this.gifts.list.map(b => ({ x: b.x, z: b.z }))]);
      // animals out on their own, and hearts for when one is stroked
      this.wild = new WildAnimals(this.scene, W, 7, [...W.snowmen, ...this.villagers.list.map(n => n.home), { x: this.player.pos.x, z: this.player.pos.z }]);
      this.hearts = new Hearts(this.scene);
      // 1-3 skaters on each frozen lake
      const groups = SKATES.map(k => new Skaters(this.scene, { x: k.x, z: k.z, r: k.r, y: k.y + 0.06 }, 1 + Math.floor(Math.random() * 3)));
      this.skaters = { groups, update: (dt, t, pp, w) => groups.forEach(g => g.update(dt, t, pp, w)), waveAt: (x, z, r) => groups.reduce((n, g) => n + g.waveAt(x, z, r), 0), pushOut: (x, z, r) => { for (const g of groups) [x, z] = g.pushOut(x, z, r); return [x, z]; } };
      for (const v of this.vehicles) v.others = this.vehicles;
      this.fireworks = new Fireworks(this.scene, W.plazaTree.x, W.plazaTree.z, W.groundAt(W.plazaTree.x, W.plazaTree.z)); this.pet = new PlayerPet(this.scene, W); this.pet.setKind(this.state.look.pet, this.player, this.state.look.petwear);
      this.feet = new Decals(this.scene, footTex(), this.q.low ? 420 : 760, 20);
      this.paws = new Decals(this.scene, pawTex(), this.q.low ? 300 : 520, 20);
      this.tyres = new Decals(this.scene, tyreTex(), this.q.low ? 700 : 1400, 20);
      this.rolls = new Decals(this.scene, rollTex(), this.q.low ? 300 : 600, 30);
      this.stepAcc = 0; this.stepSide = 1; this.trackLast = new Map();
      this.headlight = new THREE.SpotLight(0xfff1cc, 0, 40, 0.55, 0.5, 1.2); this.scene.add(this.headlight, this.headlight.target);
      this.puffs = this.makePuffs();
    });
    await step('상점 문을 여는 중…', () => {
      this.ui = new UI(this);
      this.ui.makeIcons();
      this.ui.updateHud();
      if (this.state.tree) this.placeTree(this.state.tree, true); else this.makeGhostTree();
    });
    this.clock = new THREE.Clock(); this.t = 0;
    this.setupMusic();
    // hamburger menu (shop, wardrobe, gallery, music, sound, day/night) and the materials status popup
    // keepWhilePlaying: the panel stays open while the player moves (touches on the game view,
    // joystick and pad buttons don't close it), and the button answers on finger-down, so it
    // works with a second finger while the first one is still on the joystick
    const pop = (btn, panel, onOpen, keepWhilePlaying) => {
      const set = (open) => { panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.classList.toggle('on', open); if (open) onOpen?.(); };
      if (keepWhilePlaying) {
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); set(panel.hidden); });
        btn.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) set(panel.hidden); }); // keyboard
      } else btn.addEventListener('click', (e) => { e.stopPropagation(); set(panel.hidden); });
      const inGame = (t) => t === this.canvas || t.closest?.('#pad,#joy,#prompt,#prompt2,#npcBubble');
      addEventListener('pointerdown', (e) => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target) && !(keepWhilePlaying && inGame(e.target))) set(false); });
      return set;
    };
    const setMenu = pop($('#bMenu'), $('#menuPanel'));
    // toasts drop below the status popup while it is open, so they are never hidden behind it
    const placeToasts = () => { const st = $('#status'), ts = $('#toasts'); ts.style.top = st.hidden ? '' : (st.getBoundingClientRect().bottom + 8) + 'px'; };
    const setStatus0 = pop($('#bStatus'), $('#status'), () => { this.ui.updateHud(); placeToasts(); }, true);
    const setStatus = (open) => { setStatus0(open); placeToasts(); };
    addEventListener('pointerdown', () => requestAnimationFrame(placeToasts));
    $('#bBuild').addEventListener('click', () => { if (this.ui.open) setStatus(false); }); // the build button lives in the status popup
    for (const id of ['bShop', 'bWardrobe', 'bGallery']) $('#' + id).addEventListener('click', () => setMenu(false));
    $('#bGuide').addEventListener('click', () => { setMenu(false); this.endCoach(); this.startCoach(true); }); // the first-visit guide, once more
    $('#mute').onclick = () => { setMuted(!isMuted()); $('#muteWave').style.display = isMuted() ? 'none' : ''; };
    // the big map pinches to zoom and drags to pan; a tap on the small map opens it
    this.mapZoom = 1; this.mapPan = { x: 0, z: 0 };
    { const cv = $('#map'), pts = new Map(); let g0 = null, dragged = false;
      const FULL = BOUND * 2 + 16, isBig = () => cv.classList.contains('big');
      const clampPan = () => { const m = FULL / 2 * (1 - 1 / this.mapZoom); this.mapPan.x = clamp(this.mapPan.x, -m, m); this.mapPan.z = clamp(this.mapPan.z, -m, m); };
      const redraw = () => { if (this._mapArgs) this.drawMinimap(...this._mapArgs); };
      // world point under a screen point, for the current zoom and pan
      const toWorld = (sx, sy) => { const b = cv.getBoundingClientRect(), span = FULL / this.mapZoom; return [this.mapPan.x + ((sx - b.left) / b.width - 0.5) * span, this.mapPan.z + ((sy - b.top) / b.height - 0.5) * span]; };
      const zoomAt = (sx, sy, z) => { const [wx, wz] = toWorld(sx, sy); this.mapZoom = clamp(z, 1, 5); const [nx, nz] = toWorld(sx, sy); this.mapPan.x += wx - nx; this.mapPan.z += wz - nz; clampPan(); redraw(); };
      const start = () => { const a = [...pts.values()];
        if (a.length === 1) g0 = { x: a[0].x, y: a[0].y, px: this.mapPan.x, pz: this.mapPan.z };
        else if (a.length === 2) g0 = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), z: this.mapZoom }; };
      // the small map opens the moment it is touched (not on a click, which phones drop while another
      // finger is on the joystick), so it can be opened and closed while walking
      cv.addEventListener('pointerdown', (e) => { if (!isBig()) { e.preventDefault(); e.stopPropagation(); this.mapZoom = 1; this.mapPan.x = this.mapPan.z = 0; cv.classList.add('big'); cv._opened = performance.now(); return; } e.preventDefault(); cv.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) dragged = false; start(); });
      cv.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId) || !g0) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const a = [...pts.values()];
        if (a.length === 1 && g0.px !== undefined) {
          const b = cv.getBoundingClientRect(), span = FULL / this.mapZoom, dx = a[0].x - g0.x, dy = a[0].y - g0.y;
          if (Math.hypot(dx, dy) > 6) dragged = true;
          this.mapPan.x = g0.px - dx / b.width * span; this.mapPan.z = g0.pz - dy / b.height * span; clampPan(); redraw();
        } else if (a.length === 2 && g0.d) { dragged = true; zoomAt((a[0].x + a[1].x) / 2, (a[0].y + a[1].y) / 2, g0.z * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / Math.max(20, g0.d)); }
      });
      const up = (e) => { if (!pts.delete(e.pointerId)) return; start(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('wheel', (e) => { if (!isBig()) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, this.mapZoom * Math.exp(-e.deltaY * 0.002)); }, { passive: false });

    }
    // redraw the moment the map opens or closes (before the next paint), so the small
    // map's picture is never shown stretched to the big size
    $('#mapClose').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation();
      // straight back to the corner, with no shrinking on the way
      const m = $('#map'); m.classList.add('snap'); m.classList.remove('big'); requestAnimationFrame(() => requestAnimationFrame(() => m.classList.remove('snap'))); });
    this.buildMapLegend();
    new MutationObserver(() => { $('#mapClose').hidden = $('#mapLegend').hidden = !$('#map').classList.contains('big'); document.body.classList.toggle('mapOpen', $('#map').classList.contains('big')); if (this._mapArgs) { this._mt = performance.now() / 1000; this.drawMinimap(...this._mapArgs); } }).observe($('#map'), { attributes: true, attributeFilter: ['class'] });
    $('#dn').onclick = () => this.toggleDay();
    // picture quality: the drawing setup is fixed when the game starts, so the switch saves and reloads
    { const g = $('#gfx'), show = () => { g.dataset.l = this.q.hq ? '화질 높음' : '화질 보통'; g.textContent = this.q.hq ? 'HD' : 'SD'; g.classList.toggle('on', this.q.hq); };
      show(); g.onclick = () => { store('snowtown:hq', !this.q.hq); this.q.hq = !this.q.hq; show(); this.save(); this.ui.toast(this.q.hq ? '화질 높음: 다시 불러오는 중…' : '화질 보통: 다시 불러오는 중…'); setTimeout(() => location.reload(), 600); }; }
    $('#bSnow').addEventListener('click', () => this.snowAction());
    this.fishView = 0; // fishing: always the close view beside the hole (dragging turns it freely)
    // smash: turn to it and punch; it bursts as the fist lands
    $('#bSmash').addEventListener('click', () => { const t = this.smashTarget(); if (!t || this.punch) return;
      const pl = this.player, o = t.pile || t.sm; pl.heading = Math.atan2(o.x - pl.pos.x, o.z - pl.pos.z); pl.speed = 0; this.punch = { t: 0, target: t, hit: false }; sfx.jump?.(); });
    this.setupPhoto();
    this.paintDayButton();
    this.buildMinimapBase();
    setInterval(() => this.save(), 5000);
    addEventListener('pagehide', () => this.save());
  }

  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w < h ? 62 : 50; this.camera.updateProjectionMatrix(); }

  // does a snowball of radius r at (x,z) run into anything: a building, lamp post, tree or other fixed
  // thing (snowballs already set down don't count: those you stack onto), a person, a pet, an animal or a vehicle
  snowballHits(x, z, r, y) {
    const W = this.world;
    if (W.blocked(x, z, r, new Set(this.snow.piles.map(p => p.col)))) return true;
    for (const n of this.villagers.list) { if (Math.hypot(n.x - x, n.z - z) < r + 0.35) return true; if (n.pet && Math.hypot(n.pet.x - x, n.pet.z - z) < r + 0.3) return true; }
    for (const a of this.wild.list) if (Math.hypot(a.x - x, a.z - z) < r + 0.45) return true;
    for (const v of this.vehicles) for (const b of v.boxes()) if (Math.abs(b.y - y) < 2.5 && boxDist(x, z, b) < r) return true;
    return false;
  }

  snowAction() {
    const pl = this.player, r = this.snow.action(pl);
    if (!r) return;
    if (r.coins) { this.state.coins += r.coins; this.ui.updateHud(); sfx.fanfare(); this.save(); }
    else if (r.no) sfx.no(); else sfx.pick();
    this.ui.toast(r.msg);
  }
  save() {
    if (!this.player || this.noSave) return;
    const p = this.player.pos, s = this.state;
    store(SAVE, { coins: s.coins, inv: s.inv, tree: s.tree, look: s.look, owned: s.owned, fishLog: s.fishLog, items: this.items.saveState(), snow: this.snow.saveState(), pos: this.player.vehicle || this.player.bench ? null : [p.x, p.y, p.z] });
  }

  // ---------- look / day / wave ----------
  applyLook() { this.pet?.setKind(this.state.look.pet, this.player, this.state.look.petwear); this.player.setLook(this.state.look); if (this.player.vehicle || this.player.bench) animateCharacter(this.player.mesh, this.t, 0, 'sit'); this.save(); }
  toggleDay() { this.sky.setDay(!this.sky.isDay); this.paintDayButton(); }
  paintDayButton() {
    const day = this.sky.isDay, b = $('#dn');
    b.innerHTML = day ? SUN : MOON;
    b.setAttribute('aria-label', day ? '지금 낮 — 눌러서 밤으로' : '지금 밤 — 눌러서 낮으로'); b.title = day ? '낮 (눌러서 밤으로)' : '밤 (눌러서 낮으로)';
  }
  // Wave. Near a snowman: turn to it and look it in the eye (the camera swings round to the
  // side to show both). Otherwise: turn to the camera so the player sees the face.
  // the animal close enough to stroke (one out on its own or a villager's pet), with its distance
  nearestAnimal() {
    const pl = this.player; if (pl.vehicle || pl.bench) return null;
    let best = null, bd = 2.4;
    const consider = (a, name) => { if (!a) return; const d = Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z); if (d < bd) { bd = d; best = { a, d, name }; } };
    for (const a of this.wild.list) consider(a, a.name);
    for (const n of this.villagers.list) if (n.pet) consider(n.pet, n.pet.name);
    return best;
  }
  // stroke an animal: both stand still; it shuts its eyes happily and hearts float up
  pat(hit) {
    const pl = this.player, a = hit.a;
    // a little way off: walk up to the animal first (it waits), then crouch and stroke it
    if (!pl.vehicle && !pl.bench && Math.hypot(a.x - pl.pos.x, a.z - pl.pos.z) > 1.35) { this.patWalk = { hit, t: 0 }; a.patT = 4; return; }
    this.patWalk = null;
    pl.heading = Math.atan2(a.x - pl.pos.x, a.z - pl.pos.z); pl.waveT = 0; pl.patT = 2.8; this.patting = a; this.heartT = 0;
    if (pl.skate) { pl.skate.x = pl.skate.z = 0; }
    a.patT = 2.8;
    sfx.talk();
  }

  wave(target) {
    // pressed while walking: stop on the spot (and stay put while still holding the joystick, until the wave or stroke is over)
    if (!this.player.vehicle && !this.player.bench && Math.hypot(this.input.move.x, this.input.move.y) > 0.05) { this.waveStill = true; this.player.speed = 0; }
    const pl = this.player;
    if (pl.vehicle && !pl.mesh.visible) { this.ui.toast('탈것에서 내리면 손을 흔들 수 있어요'); return; }
    const at = pl.vehicle ? pl.vehicle.center : pl.pos;
    // an animal right by us, nearer than any person or snowman: stroke it instead of waving
    const ani = target ? null : this.nearestAnimal();
    if (ani) {
      let other = 1e9;
      for (const s of this.world.snowmen) other = Math.min(other, Math.hypot(s.x - at.x, s.z - at.z));
      for (const v of this.villagers.list) other = Math.min(other, Math.hypot(v.x - at.x, v.z - at.z));
      for (const g of this.skaters.groups) for (const s of g.list) other = Math.min(other, Math.hypot(s.x - at.x, s.z - at.z));
      if (ani.d < other) { this.pat(ani); return; }
    }
    if (!target) {
      // the nearest snowman or villager within reach is who we wave at
      let bd = WAVE_R; for (const s of this.world.snowmen) { const d = Math.hypot(s.x - at.x, s.z - at.z); if (d < bd) { bd = d; target = s; } }
      for (const v of this.villagers.list) { const d = Math.hypot(v.x - at.x, v.z - at.z); if (d < Math.min(bd, WAVE_R + 2)) { bd = d; target = v; } }
      // on the ice, a skater close by counts too
      if (!target) { let bs = WAVE_R + 5; for (const g of this.skaters.groups) for (const s of g.list) { const d = Math.hypot(s.x - at.x, s.z - at.z); if (d < bs) { bs = d; target = s; } } }
    }
    this.waveTarget = target && !pl.vehicle && !pl.bench ? target : null;
    if (pl.skate) { pl.skate.x *= 0.3; pl.skate.z *= 0.3; } // stop gliding to wave
    this.waveShift = null; this.waveSnow = false;
    if (target && !pl.vehicle && !pl.bench) {
      // greet the snowman eye to eye; the camera stays where it is (no zoom)
      pl.heading = Math.atan2(target.x - pl.pos.x, target.z - pl.pos.z);
      this.waveSnow = true; this.waveYaw = this.camYaw;
    } else {
      if (!pl.vehicle && !pl.bench) pl.heading = this.camYaw;
      this.waveYaw = this.camYaw;
    }
    pl.waveT = 3;
    let n = 0;
    for (const s of this.world.snowmen) if (Math.hypot(s.x - at.x, s.z - at.z) < WAVE_R) { s.delay = 0.35 + n * 0.15; s.face = Math.atan2(at.x - s.x, at.z - s.z); n++; }
    const nv = this.villagers.waveAt(at.x, at.z, WAVE_R + 2), ns = pl.vehicle ? 0 : this.skaters.waveAt(at.x, at.z, WAVE_R + 5);
    if (ns && !n && !nv) this.ui.toast(ns > 1 ? '스케이트 타던 친구들이 멈춰서 인사해요!' : '스케이트 타던 친구가 멈춰서 인사해요!');
    else if (n) this.ui.toast(n > 1 ? '눈사람들이 손을 흔들어 줘요!' : '눈사람이 손을 흔들어 줘요!');
    else if (nv) this.ui.toast(nv > 1 ? '주민들이 손을 흔들어 줘요!' : '주민이 손을 흔들어 줘요!');
    sfx.jump();
  }

  // open a gift box: 2-4 surprises, decorations and clothes found nowhere else
  openGift(b) {
    if (!this.gifts.open(b)) return;
    const st = this.state, n = 2 + Math.floor(Math.random() * 3), out = [];
    const locked = []; for (const [slot, o] of Object.entries(OUTFITS)) for (const it of o.items) if (it.hidden && !(st.owned[slot] || []).includes(it.id)) locked.push({ slot, it });
    let cloth = false;
    for (let i = 0; i < n; i++) {
      if (!cloth && locked.length && Math.random() < (i === n - 1 ? 0.55 : 0.35)) {
        const { slot, it } = locked.splice(Math.floor(Math.random() * locked.length), 1)[0];
        (st.owned[slot] = st.owned[slot] || []).push(it.id); out.push({ kind: 'cloth', slot, id: it.id, name: it.name }); cloth = true; continue;
      }
      const id = HIDDEN_DECOS[Math.floor(Math.random() * HIDDEN_DECOS.length)];
      st.inv[id] = (st.inv[id] || 0) + 1; out.push({ kind: 'deco', id, name: MATERIALS[id].name });
    }
    this.items.burst(b.x, b.y + 1.2, b.z, 50); this.puff(b.x, b.y + 0.4, b.z, 1.4);
    sfx.fanfare(); this.save(); this.ui.updateHud();
    setTimeout(() => this.ui.showGift(out, this.gifts.left), 650);
  }

  makePuffs() {
    const n = 60, g = new THREE.SphereGeometry(0.35, 8, 6);
    const m = new THREE.InstancedMesh(g, lampify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85 })), n);
    m.frustumCulled = false; this.scene.add(m);
    return { m, list: Array.from({ length: n }, () => ({ life: 0, x: 0, y: 0, z: 0, s: 1 })), i: 0, acc: 0 };
  }
  puff(x, y, z, s = 1) { const P = this.puffs; const p = P.list[P.i = (P.i + 1) % P.list.length]; Object.assign(p, { life: 0.6, x: x + (Math.random() - 0.5) * 0.4, y, z: z + (Math.random() - 0.5) * 0.4, s }); }
  updatePuffs(dt) {
    const P = this.puffs, o = new THREE.Object3D();
    P.list.forEach((p, i) => {
      if (p.life > 0) { p.life -= dt; p.y += dt * 0.6; }
      const k = Math.max(0, p.life) / 0.6; o.position.set(p.x, p.y, p.z); o.scale.setScalar(p.life > 0 ? p.s * (1.4 - k) * 1.2 : 0); o.updateMatrix(); P.m.setMatrixAt(i, o.matrix);
    });
    P.m.instanceMatrix.needsUpdate = true;
  }

  placeTree(t, silent) {
    this.removeGhostTree();
    if (this.plazaTree) { this.scene.remove(this.plazaTree); disposeTree(this.plazaTree); }
    const tree = buildTree(t.inv, t.style, t.seed || 1, t.leaf ?? 1, t.color || 'green');
    const s = 1.45; tree.scale.setScalar(s);
    const seen = new Set(); tree.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (!seen.has(m) && m.isMeshStandardMaterial) { seen.add(m); lampify(m); m.needsUpdate = true; } });
    tree.position.copy(this.world.plazaTree);
    this.scene.add(tree); this.plazaTree = tree;
    this.state.tree = t;
    this.world.setPlazaTreeRadius(tree.userData.radius * s * 0.85);
    // the tree's warm glow at night goes through the shared lamp lights
    const P = this.world.plazaTree; this.treeLight = { x: P.x, y: P.y, z: P.z + 3, h: tree.userData.height * s * 0.5, k: 2.2 };
    if (!silent) this.items.burst(this.world.plazaTree.x, this.world.plazaTree.y + 4, this.world.plazaTree.z, 60);
  }

  // ---------- the tree's empty spot ----------
  // before the first tree is made, a see-through outline of a tree stands on the plaza's plinth
  // under a floating sign, so the goal is there to see from the start
  makeGhostTree() {
    const g = new THREE.Group(), p = this.world.plazaTree;
    const mat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.22, depthWrite: false });
    const edge = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (const [r, h, y] of [[2.6, 3.0, 1.9], [2.0, 2.6, 3.7], [1.3, 2.2, 5.3]]) {
      const c = new THREE.ConeGeometry(r, h, 10, 1, true); c.translate(0, y, 0);
      g.add(new THREE.Mesh(c, mat), new THREE.LineSegments(new THREE.EdgesGeometry(c, 20), edge));
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.8 })); star.position.y = 6.75; g.add(star);
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = 'rgba(20,40,32,.82)'; x.beginPath(); x.roundRect(6, 14, 500, 100, 50); x.fill();
    x.fillStyle = '#fff'; x.font = '44px Jua, "Apple SD Gothic Neo", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🎄 여기에 내 트리를 세워요', 256, 66);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); sign.scale.set(6.4, 1.6, 1); sign.position.y = 8.4; g.add(sign);
    document.fonts?.ready.then(() => { x.clearRect(0, 0, 512, 128); x.fillStyle = 'rgba(20,40,32,.82)'; x.beginPath(); x.roundRect(6, 14, 500, 100, 50); x.fill(); x.fillStyle = '#fff'; x.fillText('🎄 여기에 내 트리를 세워요', 256, 66); tex.needsUpdate = true; });
    g.position.copy(p); g.userData = { star, sign };
    this.scene.add(g); this.ghostTree = g;
  }
  removeGhostTree() {
    const g = this.ghostTree; if (!g) return;
    this.scene.remove(g); g.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
    this.ghostTree = null;
  }

  // ---------- first-visit guide ----------
  // three short steps for someone new: how to walk, touching a bubble (an arrow points at the
  // nearest one), and what the bubbles are for. Shown once; 다음 › moves on without doing it, ✕ ends it at any point.
  startCoach(again) {
    let done = false; try { done = localStorage.getItem('snowtown:coach') === '1'; } catch {}
    const inv = Object.values(this.state.inv).reduce((a, b) => a + b, 0);
    if (!again && (done || inv > 0 || this.state.coins > 0 || this.state.tree)) return;
    const touch = !document.body.classList.contains('pc'); // (phones get the touch wording, computers the keys)
    this.coach = { step: 'move', from: this.player.pos.clone(), touch };
    $('#coachSkip').onclick = () => this.endCoach();
    $('#coachNext').onclick = () => { if (this.coach?.step === 'goal') this.endCoach(); else this.coachNext(); };
    this.coachShow(touch ? '왼쪽 아래 화면을 누른 채로 끌면 걸어요' : 'W A S D 나 방향키로 걸어요 · 마우스로 끌면 둘러봐요');
    $('#joyGhost').hidden = !touch;
  }
  coachShow(text) { const C = this.coach, steps = C?.fish ? FISH_STEPS : ['move', 'bubble', 'goal'], c = $('#coach'), n = steps.indexOf(C?.step) + 1; $('#coachT').textContent = text;
    $('#coachN').textContent = `${n} / ${steps.length}`; $('#coachNext').textContent = n === steps.length ? (C?.fish ? '알겠어요 ›' : '시작하기 ›') : '다음 ›';
    c.classList.toggle('top', !!C?.fish); // (up top while fishing, clear of the hole and the tug-of-war bar)
    c.hidden = false; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; }
  // the first time at an ice hole: casting, the bite, and the tug of war with a big one
  startFishCoach() {
    let done = false; try { done = localStorage.getItem('snowtown:fishcoach') === '1'; } catch {}
    if (done || this.coach) return false;
    this.coach = { fish: true, step: 'cast', touch: !document.body.classList.contains('pc') };
    $('#coachSkip').onclick = () => this.endCoach();
    $('#coachNext').onclick = () => { if (this.coach?.step === 'fight') this.endCoach(); else this.coachNext(); };
    this.coachShow(this.coach.touch ? '🎣 말풍선을 누르면 얼음 구멍에 낚싯대를 던져요' : '🎣 F 키(또는 말풍선 클릭)로 얼음 구멍에 낚싯대를 던져요');
    return true;
  }
  coachNext() {
    const C = this.coach; if (!C) return;
    if (C.fish) {
      if (C.step === 'cast') { C.step = 'bite'; this.coachShow(C.touch ? '찌가 쏙 들어가고 ❗가 뜨면 바로 눌러요. 늦으면 물고기가 도망가요' : '찌가 쏙 들어가고 ❗가 뜨면 바로 F 키! 늦으면 물고기가 도망가요'); }
      else if (C.step === 'bite') { C.step = 'fight'; this.coachShow(C.touch ? '큰 놈이 걸리면 연타로 끌어올려요. 빨갛게 번쩍이면(✋) 잠깐 멈춰야 줄이 안 끊겨요' : '큰 놈이 걸리면 F 키 연타로 끌어올려요. 빨갛게 번쩍이면(✋) 잠깐 멈춰야 줄이 안 끊겨요'); }
      return;
    }
    if (C.step === 'move') {
      C.step = 'bubble'; $('#joyGhost').hidden = true;
      this.coachShow(C.touch ? '노란 화살표가 가리키는 투명 버블에 닿으면 재료를 모아요' : '노란 화살표가 가리키는 투명 버블로 걸어가 닿으면 재료를 모아요');
      const a = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.3, 14), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
      a.rotation.x = Math.PI; this.scene.add(a); C.arrow = a;
    } else if (C.step === 'bubble') {
      C.step = 'goal'; this.coachArrowOff();
      this.coachShow(C.touch ? '좋아요! 📦 에서 모은 재료를 볼 수 있어요. 가지·장식을 10개씩 모아 광장 가운데에 트리를 세워 보세요' : '좋아요! 📦 를 눌러 모은 재료를 볼 수 있어요. 가지·장식을 10개씩 모아 광장 가운데에 트리를 세워 보세요 (조작법은 ☰ 메뉴의 ⌨️)');
      C.timer = setTimeout(() => this.endCoach(), 7000);
    }
  }
  coachArrowOff() { const a = this.coach?.arrow; if (a) { this.scene.remove(a); a.geometry.dispose(); a.material.dispose(); this.coach.arrow = null; } }
  endCoach() {
    if (!this.coach) return;
    clearTimeout(this.coach.timer); this.coachArrowOff();
    const fish = this.coach.fish;
    $('#coach').hidden = true; $('#joyGhost').hidden = true; this.coach = null;
    try { localStorage.setItem(fish ? 'snowtown:fishcoach' : 'snowtown:coach', '1'); } catch {}
  }
  coachTick(t) {
    const C = this.coach; if (!C) return;
    const pl = this.player;
    if (C.step === 'move' && Math.hypot(pl.pos.x - C.from.x, pl.pos.z - C.from.z) > 3.5) this.coachNext();
    if (C.step === 'bubble' && C.arrow) {
      if (!C.target?.on || t - (C.pickT || 0) > 1) { // the nearest bubble still waiting, looked up again every second
        C.pickT = t; let best = null, bd = 1e9;
        for (const m of this.items.mats) if (m.on) { const d = Math.hypot(m.x - pl.pos.x, m.z - pl.pos.z); if (d < bd) { bd = d; best = m; } }
        C.target = best;
      }
      const m = C.target; C.arrow.visible = !!m && !this.photo;
      if (m) C.arrow.position.set(m.x, m.y + 2.8 + Math.sin(t * 4) * 0.3, m.z); C.arrow.rotation.y = t * 2;
    }
  }

  goToPlaza() {
    if (this.player.vehicle) this.exitVehicle(true);
    if (this.player.bench) this.standUp();
    const p = this.world.plazaTree, z = p.z + Math.max(7.5, this.world.plazaCollider.r + 2);
    this.player.pos.set(p.x, this.world.walkHeight(p.x, z), z); this.player.heading = Math.PI; this.camYaw = 0;
  }

  // ---------- night lantern ----------
  // at night the character carries a small lantern in the left hand: it lights the character
  // and whatever is close by (gifts, bubbles, coins); gone by day
  updateLantern(night, t) {
    const pl = this.player;
    if (!this.lantern) {
      const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6, metalness: 0.4 });
      this.lanternGlass = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false });
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 4, 10, Math.PI), dark); handle.position.y = 0.02; g.add(handle);
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 4), dark); top.position.y = -0.03; top.rotation.y = Math.PI / 4; g.add(top);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.13), this.lanternGlass); glass.position.y = -0.155; g.add(glass);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.16), dark); base.position.y = -0.255; g.add(base);
      const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
      this.lanternHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb24a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.lanternHalo.position.y = -0.155; this.lanternHalo.scale.setScalar(1.3); g.add(this.lanternHalo);
      g.scale.setScalar(1.35); this.lantern = g; this.lanternLight = new THREE.PointLight(0xffb866, 0, 11, 1.5); this.scene.add(this.lanternLight);
    }
    const arm = pl.mesh.userData.armL;
    if (arm && this.lantern.parent !== arm) { arm.add(this.lantern); this.lantern.position.set(0, -0.6, 0.06); }
    const on = night > 0.12 && pl.mesh.visible && !this.photo?.hideLantern;
    this.lantern.visible = on;
    // hang straight down whatever the arm is doing
    if (on && arm) { this.lantern.rotation.set(-arm.rotation.x, 0, -arm.rotation.z); }
    const fl = 0.92 + Math.sin(t * 11) * 0.05 + Math.sin(t * 17.3) * 0.03;
    this.lanternGlass.color.setRGB(1, 0.82, 0.48).multiplyScalar(1 + night * 1.4 * fl);
    this.lanternHalo.material.opacity = night * 0.8 * fl;
    if (on) { this.lantern.getWorldPosition(this.lanternLight.position); this.lanternLight.position.y += 0.25; }
    this.lanternLight.intensity = on ? night * 9 * fl : 0;
    // selfie at night: the light moves round in front of the face, between it and the camera (like
    // the phone's own soft light), so both sides of the face are lit evenly instead of one cheek
    if (this.photo && night > 0.05) {
      const p = pl.bench ? pl.mesh.position : pl.pos, c = this.camera.position, hy = p.y + 1.75;
      const dx = c.x - p.x, dy = c.y - hy, dz = c.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
      this.lanternLight.position.set(p.x + dx / d * 1.6, hy + dy / d * 1.6 + 0.25, p.z + dz / d * 1.6);
      this.lanternLight.intensity = night * 7;
    }
  }

  // ---------- benches ----------
  nearestBench() {
    const pl = this.player; let best = null, bd = 1.7;
    for (const b of this.world.benches) { if (b.taken) continue; const d = Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  sitDown(b) {
    const pl = this.player; pl.bench = b; pl.speed = 0; pl.vy = 0;
    pl.heading = b.rot;
    pl.pos.set(b.x + Math.sin(b.rot) * 0.03, b.y, b.z + Math.cos(b.rot) * 0.03);
    sfx.enter();
  }
  // the merry-go-round: climb onto the horse nearest the player, and ride round until getting off
  rideCarousel() {
    const pl = this.player, W = this.world, C = W.carousel; if (!C) return;
    let best = null, bd = 1e9;
    for (const h of C.horses) { const s = W.carouselSeat(h), d = Math.hypot(s.x - pl.pos.x, s.z - pl.pos.z); if (d < bd) { bd = d; best = h; } }
    const s = W.carouselSeat(best);
    pl.bench = { carousel: true, horse: best, x: s.x, z: s.z, y: C.y, rot: s.rot }; pl.speed = 0; pl.vy = 0;
    pl.pos.set(s.x, C.y, s.z); pl.heading = s.rot;
    sfx.enter();
  }
  standUp() {
    const pl = this.player, b = pl.bench; if (!b) return;
    if (this.fishing) this.stopFishing();
    const W = this.world;
    if (b.carousel) { // step off outward, just past the edge of the platform
      const C = W.carousel, dx = pl.pos.x - C.x, dz = pl.pos.z - C.z, d = Math.hypot(dx, dz) || 1;
      for (const k of [0, 0.4, -0.4, 0.8, -0.8]) {
        const a = Math.atan2(dx / d, dz / d) + k, x = C.x + Math.sin(a) * (C.R + 1.3), z = C.z + Math.cos(a) * (C.R + 1.3);
        if (!W.blocked(x, z, 0.45)) { pl.pos.set(x, W.walkHeight(x, z), z); pl.heading = a; break; }
      }
      pl.bench = null; return;
    }
    for (const d of [1.2, 1.6, 2.2, -1.2]) {
      const x = b.x + Math.sin(b.rot) * d, z = b.z + Math.cos(b.rot) * d;
      if (!W.blocked(x, z, 0.45)) { pl.pos.set(x, W.walkHeight(x, z), z); break; }
    }
    pl.bench = null;
  }

  // ---------- ice fishing ----------
  // after dark a lantern stands beside every stool someone is fishing from (the villagers' and the player's),
  // glowing warm and lighting the ice round the hole; returns their lights for the lamp list
  fishLanterns(night, focus) {
    const W = this.world; if (!W.pond) return [];
    // one InstancedMesh per lantern part (base, glass, cap, handle): a single draw each, however many are lit
    const L = this._lant || (this._lant = (() => {
      const dark = lampify(new THREE.MeshLambertMaterial({ color: 0x2f3338 })), glass = lampify(new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffb54a, emissiveIntensity: 0 }));
      const N = 24, mk = (g, m, y) => { g.translate(0, y, 0); const im = new THREE.InstancedMesh(g, m, N); im.count = 0; im.frustumCulled = false; this.scene.add(im); return im; };
      const ring = new THREE.TorusGeometry(0.06, 0.008, 4, 12, Math.PI);
      return { glass, lights: [], key: '', rot: new Map(), parts: [mk(new THREE.CylinderGeometry(0.11, 0.12, 0.05, 10), dark, 0.025), mk(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 10), glass, 0.15),
        mk(new THREE.ConeGeometry(0.12, 0.09, 10), dark, 0.295), mk(ring, dark, 0.34)], m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), one: new THREE.Vector3(1, 1, 1), p: new THREE.Vector3() };
    })());
    const busy = this.villagers.list.filter(n => n.angler).map(n => n.angler.hole);
    if (this.player.bench?.fish) busy.push(this.player.bench.fish);
    const on = night > 0.35, list = on ? busy : [];
    L.glass.emissiveIntensity = on ? 0.4 + night * 1.6 : 0;
    // the matrices change only when a stool is taken or left (or night falls)
    const key = list.map(h => W.pond.holes.indexOf(h)).join(',');
    if (key !== L.key) { L.key = key;
      list.forEach((h, i) => { const [lx, lz] = h.lantern || [h.stool[0] + 0.6, h.stool[1]];
        if (!L.rot.has(h)) L.rot.set(h, Math.random() * 3);
        L.m.compose(L.p.set(lx, h.y, lz), L.q.setFromEuler(L.e.set(0, L.rot.get(h), 0)), L.one);
        for (const im of L.parts) im.setMatrixAt(i, L.m); });
      for (const im of L.parts) { im.count = list.length; im.instanceMatrix.needsUpdate = true; } }
    L.lights.length = 0;
    for (const h of list) { const [lx, lz] = h.lantern || [h.stool[0] + 0.6, h.stool[1]];
      if ((lx - focus.x) ** 2 + (lz - focus.z) ** 2 < 40 * 40) L.lights.push({ x: lx, z: lz, y: h.y, h: 0.6, k: 0.55 }); }
    return L.lights;
  }
  // rod, line, bobber and the fish on the hook: made once, shown while sitting at a hole
  fishGear() {
    if (this._gear) return this._gear;
    const M = (c) => new THREE.MeshLambertMaterial({ color: c }), add = (p, g, c, x, y, z) => { const m = new THREE.Mesh(g, M(c)); m.position.set(x, y, z); p.add(m); return m; };
    const rod = new THREE.Group();
    add(rod, new THREE.CylinderGeometry(0.011, 0.026, 1.45, 6), 0x5a3a22, 0, 0.62, 0);
    add(rod, new THREE.CylinderGeometry(0.042, 0.042, 0.3, 8), 0x2b2b2b, 0, 0, 0);
    add(rod, new THREE.CylinderGeometry(0.06, 0.06, 0.045, 10), 0xb0b6bd, 0.06, 0.14, 0).rotation.z = Math.PI / 2;
    const tip = new THREE.Object3D(); tip.position.y = 1.34; rod.add(tip);
    const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x2a3644 }));
    line.frustumCulled = false;
    const bob = new THREE.Group();
    add(bob, new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xe8322a, 0, 0, 0);
    add(bob, new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xffffff, 0, 0, 0);
    add(bob, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4), 0xe8322a, 0, 0.08, 0);
    const fish = new THREE.Group();
    const boot = new THREE.Group(), bm = new THREE.MeshLambertMaterial({ color: 0x6b5a3a });
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.26, 10), bm); b1.position.y = 0.06; boot.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.24), bm); b2.position.set(0, -0.06, 0.06); boot.add(b2);
    fish.add(boot);
    this.scene.add(line, bob, fish);
    return (this._gear = { rod, tip, line, bob, fish, boot, models: {} });
  }
  stopFishing() {
    const G = this._gear; this.fishing = null; this.ui.fight(false);
    if (this.coach?.fish) { clearTimeout(this.coach.timer); this.coach = null; $('#coach').hidden = true; this._fishTold = false; } // left half-way: the guide comes back next time
    if (!G) return;
    G.rod.parent?.remove(G.rod); G.line.visible = G.bob.visible = G.fish.visible = false;
    const u = this.player.mesh.userData; if (u.head) u.head.rotation.x = 0;
  }
  // cast, wait for the bobber to dip, then tap the ❗ in time; returns the prompt to show
  fishTick(dt, t, ev) {
    const pl = this.player, b = pl.bench, h = b.fish, G = this.fishGear(), u = pl.mesh.userData;
    const F = this.fishing || (this.fishing = { phase: 'idle', t: 0 });
    if (!F.told) { F.told = true; if (!this._fishTold) { this._fishTold = true; if (!this.startFishCoach()) this.ui.toast('🎣 낚싯대를 던지고, ❗가 뜨면 바로 눌러요!', null, 3200); }
      if (this.sky.night > 0.5 && !this._nightFishTold) { this._nightFishTold = true; setTimeout(() => this.ui.toast('🌌 오로라가 뜬 밤이에요! 황금 빙어와 달빛 송어가 잘 잡혀요', null, 3200), this._fishTold === 1 ? 0 : 3400); }
      if (this._fishTold) this._fishTold = 1; }
    F.t += dt;
    if (G.rod.parent !== u.armR) { G.rod.parent?.remove(G.rod); u.armR.add(G.rod); G.rod.position.set(0, -0.47, 0.06); }
    G.line.visible = G.bob.visible = true;
    // the pose: both hands forward on the rod, looking down at the hole
    const tug = F.phase === 'bite' ? Math.sin(t * 28) * 0.07
      : F.phase === 'fight' ? 0.25 * F.ten + Math.sin(t * 24) * 0.05 * (0.4 + F.ten) // leaning back against the pull
      : F.phase === 'reel' && F.fail === 'snap' ? (F.t < 0.3 ? -1.0 * Math.sin(F.t / 0.3 * Math.PI) : 0.22 * Math.min(1, (F.t - 0.3) / 0.3)) // whips up as it goes, then sags
      : F.phase === 'reel' && F.fail === 'slip' ? (F.t < 0.6 ? -0.5 * Math.sin(Math.min(1, F.t / 0.5) * Math.PI) : 0.18 * Math.min(1, (F.t - 0.6) / 0.3))
      : F.phase === 'reel' ? -0.5 * Math.sin(Math.min(1, F.t / 0.5) * Math.PI) : F.phase === 'cast' ? 0.6 * Math.sin(Math.min(1, F.t / 0.45) * Math.PI) * (F.t < 0.15 ? -1 : 1) : 0;
    u.armR.rotation.x = -0.95 + tug; u.armR.rotation.z = 0.05;
    u.armL.rotation.x = -0.85 + tug * 0.6; u.armL.rotation.z = 0.32;
    u.head.rotation.y = 0; u.head.rotation.x = 0.28;
    G.rod.rotation.x = 1.9 + (F.phase === 'fight' ? 0.35 * F.ten : 0); // the rod bends down with the strain
    pl.mesh.updateMatrixWorld(true);
    const tip = G.tip.getWorldPosition(this._tipV || (this._tipV = new THREE.Vector3()));
    const water = h.y + 0.03;
    let bx = h.x, by = water, bz = h.z, tapIt = false, label = '', icon = '';
    if (F.phase === 'idle') { // the bobber dangles under the tip
      bx = tip.x; by = tip.y - 0.45 + Math.sin(t * 2) * 0.02; bz = tip.z;
      label = '낚싯대 던지기'; icon = '🎣'; tapIt = true;
      if (ev.action) { F.phase = 'cast'; F.t = 0; sfx.cast(); if (this.coach?.fish && this.coach.step === 'cast') this.coachNext(); }
    } else if (F.phase === 'cast') { // flies in an arc down into the hole
      const k = Math.min(1, F.t / 0.5);
      bx = lerp(tip.x, h.x, k); bz = lerp(tip.z, h.z, k); by = lerp(tip.y - 0.45, water, k) + Math.sin(k * Math.PI) * 0.5;
      if (k >= 1) { F.phase = 'wait'; F.t = 0; F.biteAt = 2.2 + Math.random() * 5; F.nib = 0.8 + Math.random(); sfx.plop(); this.puff(h.x, water, h.z, 0.35); }
      label = '던지는 중…';
    } else if (F.phase === 'wait') { // bobbing gently, with a nibble or two before the real bite
      by = water + Math.sin(t * 2.4) * 0.012;
      if (F.t > F.nib && F.t < F.nib + 0.25) by -= 0.03;
      if (F.t > F.nib + 0.25) F.nib += 1 + Math.random() * 1.6;
      label = '입질을 기다리는 중…'; icon = '⏳'; tapIt = true;
      if (ev.action) { F.phase = 'idle'; F.t = 0; this.ui.toast('아직 입질이 없었어요. 다시 던져 봐요'); }
      else if (F.t > F.biteAt) { F.phase = 'bite'; F.t = 0; F.win = 0.85 + Math.random() * 0.35; sfx.bite();
        F.catch = this.rollCatch(); if (F.catch.u > 0.72) this.ui.toast('🎣 묵직해요… 큰 놈이다!', null, 1600); }
    } else if (F.phase === 'bite') { // pulled under: tap now!
      by = water - 0.08 + Math.sin(t * 30) * 0.03; bx += Math.sin(t * 17) * 0.05;
      label = '지금! 당기기'; icon = '❗'; tapIt = true;
      if (ev.action) { F.phase = 'reel'; F.t = 0; const c = F.catch || this.rollCatch(); F.catch = c;
        // whether it comes up depends on the kind and its size: a big one is harder to land.
        // a miss is either a snapped line (more likely the bigger it is) or the fish slipping off the hook
        const [p0, p1] = LAND[c.id] || [0.9, 0.8];
        F.fail = Math.random() < p0 + (p1 - p0) * c.u ? null : Math.random() < 0.3 + 0.5 * c.u ? 'snap' : 'slip';
        sfx.splash(); this.puff(h.x, water, h.z, 0.6); this.showCatch(c);
        if (this.coach?.fish && this.coach.step === 'bite') this.coachNext();
        // a big or strong one fights: hold it with taps instead of leaving it to chance
        if (c.u > 0.6 || c.coins >= 7) { F.phase = 'fight'; F.fail = null; F.ten = 0.3; F.prog = 0.12; F.surge = 0; F.nextSurge = 0.9 + Math.random();
          F.pull = 0.18 + 0.25 * c.u + ({ salmon: 0.05, rainbow: 0.08, moon: 0.08, gold: 0.12 }[c.id] || 0); this.ui.fight(true); }
        else if (!F.fail && this.pet) this.pet.cheer = 2.2; }
      else if (F.t > F.win) { F.phase = 'idle'; F.t = 0; F.catch = null; sfx.no(); this.ui.toast('앗, 너무 늦었어요! 물고기가 도망갔어요 💨'); }
    } else if (F.phase === 'fight') { // the tug of war: it pulls the line tight, each tap eases it and reels in a little;
      // when it surges (the bar flashes red) tapping only strains the line more, so wait it out
      if (F.surge > 0) F.surge -= dt; else if (F.t > F.nextSurge) { F.surge = 0.55 + Math.random() * 0.35; F.nextSurge = F.t + F.surge + 1.1 + Math.random() * 1.3; sfx.strain(); }
      F.ten += dt * F.pull * (F.surge > 0 ? 1.8 : 1); F.prog = Math.max(0, F.prog - dt * 0.05);
      if (ev.action) { if (F.surge > 0) F.ten += 0.12; else { F.ten -= 0.12; F.prog += 0.07; } sfx.reel(); }
      F.ten = Math.max(0, F.ten);
      by = water - 0.06 + Math.sin(t * 26) * 0.03 * (0.5 + F.ten); bx += Math.sin(t * 13) * 0.08 * F.ten; bz += Math.cos(t * 11) * 0.06 * F.ten;
      label = F.surge > 0 ? '잠깐 멈춰요!' : '연타! 끌어올리기'; icon = F.surge > 0 ? '✋' : '💪'; tapIt = true;
      this.ui.fight(true, F.ten, F.prog, F.surge > 0);
      const end = (fail) => { F.phase = 'reel'; F.t = 0; F.fail = fail; this.ui.fight(false); if (!fail) { sfx.splash(); this.puff(h.x, water, h.z, 0.6); if (this.pet) this.pet.cheer = 2.2; } };
      if (F.ten >= 1) end('snap'); else if (F.prog >= 1) end(null); else if (F.t > 9) end('slip');
    } else if (F.phase === 'reel' && F.fail) { // it fights at the hole, then gets away: the line snaps, or it slips off the hook
      const k = Math.min(1, F.t / 0.45), up = F.fail === 'slip' ? 0.55 : 0.18, fall = Math.max(0, (F.t - 0.55) / 0.35);
      by = water + up * Math.sin(Math.min(1, k) * Math.PI / 2) * (1 - Math.min(1, fall)) - Math.min(1, fall) * 0.3; bx += Math.sin(t * 22) * 0.06 * (1 - Math.min(1, fall));
      label = F.fail === 'snap' ? '툭!' : '앗, 미끄러진다!';
      if (F.fail === 'snap') { if (!F.snd) { F.snd = true; sfx.snap(); } } // the line goes at once: the cut end flaps under the tip
      else if (F.t > 0.5 && !F.snd) { F.snd = true; sfx.slip(); }
      if (fall >= 1 && !F.splashed) { F.splashed = true; sfx.plop(); this.puff(h.x, water, h.z, 0.5); }
      if (F.t > 1.2) { const c = F.catch, big = c.u > 0.72 ? '큰 ' : '';
        sfx.no(); this.ui.toast(F.fail === 'snap' ? `💥 줄이 끊어졌어요! ${big}${c.name}가 도망갔어요` : `💦 ${big}${c.name}를 놓쳤어요… 바늘에서 빠졌어요`);
        F.phase = 'idle'; F.t = 0; F.catch = null; F.fail = null; F.splashed = false; F.snd = false; }
    } else if (F.phase === 'reel') { // the catch comes up out of the hole and swings under the tip
      const k = Math.min(1, F.t / 0.6), e = k * k * (3 - 2 * k);
      bx = lerp(h.x, tip.x, e); bz = lerp(h.z, tip.z, e); by = lerp(water, tip.y - 0.55, e) + Math.sin(k * Math.PI) * 0.3;
      label = '낚았다!';
      if (F.t > 2.2) { F.phase = 'idle'; F.t = 0; this.giveCatch(F.catch); F.catch = null; if (this.coach?.fish && this.coach.step === 'fight' && !this.coach.timer) this.coach.timer = setTimeout(() => this.endCoach(), 5000); }
    }
    G.bob.position.set(bx, by, bz);
    const snapped = F.phase === 'reel' && F.fail === 'snap';
    G.bob.visible = !snapped; // gone down the hole with the fish
    G.fish.visible = F.phase === 'reel' && (!F.fail || by > water - 0.1);
    if (G.fish.visible) { G.fish.position.set(bx, by - 0.2, bz); G.fish.rotation.set(0, t * 2, Math.sin(t * 14) * 0.35 * Math.max(0, 1 - (F.t - 0.6) / 1.6)); }
    const lp = G.line.geometry.attributes.position; lp.setXYZ(0, tip.x, tip.y, tip.z);
    if (snapped) lp.setXYZ(1, tip.x + Math.sin(t * 9) * 0.08, tip.y - 0.35 - Math.min(0.15, F.t * 0.3), tip.z + Math.cos(t * 7) * 0.06); // the loose end flapping
    else lp.setXYZ(1, bx, by + 0.05, bz);
    lp.needsUpdate = true;
    return { prompt: label, ico: icon, act: tapIt, at: [h.x, water, h.z, 1.3] };
  }
  // what bites: mostly little fish, now and then a big or golden one, a decoration snagged on the line, or an old boot
  rollCatch() {
    // at night the moonlight trout comes up too, and under the northern lights the golden smelt bites three times as often
    const night = this.sky.night > 0.5, pool = FISH.filter(f => !f.night || night), wt = (f) => f.w * (night && f.id === 'gold' ? 3 : 1);
    let w = 0; for (const f of pool) w += wt(f); let x = Math.random() * w, f = pool[0];
    for (const o of pool) { x -= wt(o); if (x <= 0) { f = o; break; } }
    const u = Math.random(), cm = Math.round((f.cm[0] + (f.cm[1] - f.cm[0]) * u * u) * 10) / 10; // big ones are rarer
    return { kind: 'fish', id: f.id, name: f.name, coins: f.coins, color: f.color, size: f.size * (0.85 + 0.35 * (cm - f.cm[0]) / (f.cm[1] - f.cm[0])), cm, u: (cm - f.cm[0]) / (f.cm[1] - f.cm[0]) };
  }
  showCatch(c) {
    // each kind of fish has its own model (made the first time it bites); a snagged decoration is a bauble
    const G = this.fishGear(), isFish = c.kind === 'fish', key = isFish ? c.id : c.kind === 'mat' ? 'bauble' : 'boot';
    if (!G.models[key] && key !== 'boot') { G.models[key] = isFish ? buildFish(c.id) : buildBauble(); G.fish.add(G.models[key]); }
    for (const ch of G.fish.children) ch.visible = false;
    (key === 'boot' ? G.boot : G.models[key]).visible = true;
    G.fish.scale.setScalar(isFish ? c.size : 0.85);
  }
  giveCatch(c) {
    const st = this.state;
    if (c.kind === 'fish') {
      st.coins += c.coins; sfx.coin(); this.ui.coinBump();
      // the fish log: how many of each, the biggest, and the day the first one came up
      const L = st.fishLog || (st.fishLog = {}), e = L[c.id], d = new Date(), day = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
      const isNew = !e, rec = e && c.cm > e.best;
      L[c.id] = { n: (e?.n || 0) + 1, best: Math.max(e?.best || 0, c.cm), first: e?.first || day };
      this.ui.catchCard(c, isNew ? '새로운 물고기!' : rec ? '최고 기록!' : '');
      if (c.coins >= 10 || isNew) sfx.fanfare();
    }
    else if (c.kind === 'mat') { st.inv[c.id] = (st.inv[c.id] || 0) + 1; sfx.pick(); this.ui.catchCard(c); }
    else { sfx.no(); this.ui.catchCard(c); }
    this.ui.updateHud(); this.save();
  }

  // ---------- vehicles ----------
  nearestVehicle() {
    let best = null, bd = 1.6;
    for (const v of this.vehicles) { const d = v.distanceTo(this.player.pos.x, this.player.pos.z); if (d < bd && Math.abs(v.center.y - this.player.pos.y) < 3) { bd = d; best = v; } }
    return best;
  }
  enterVehicle(v) {
    const pl = this.player; pl.vehicle = v; v.driver = pl;
    const show = ['moto', 'sleigh'].includes(v.type);
    pl.mesh.visible = show;
    if (show) { v.seatParent.add(pl.mesh); pl.mesh.position.set(...v.def.seat); pl.mesh.rotation.set(0, 0, 0); pl.mesh.scale.setScalar(0.85); animateCharacter(pl.mesh, 0, 0, 'sit'); }
    sfx.enter(); this.ui.toast(`${v.def.name} 탑승! 조이스틱 위·아래로 가속, 좌·우로 방향`);
    this.camYaw = v.riderHeading + Math.PI;
  }
  exitVehicle(force) {
    const pl = this.player, v = pl.vehicle; if (!v) return;
    const W = this.world;
    let spot = null;
    for (let rad = v.def.W / 2 + 1.4; rad < (force ? 60 : 10) && !spot; rad += 1) for (let a = 0; a < 16; a++) {
      const ang = v.riderHeading + Math.PI / 2 + a / 16 * Math.PI * 2, c = v.center;
      const x = c.x + Math.sin(ang) * rad, z = c.z + Math.cos(ang) * rad;
      if (W.walkHeight(x, z) > -0.4 && !W.blocked(x, z, 0.5) && !this.vehicles.some(o => o.distanceTo(x, z) < 0.6)) { spot = [x, z]; break; }
    }
    if (!spot) { this.ui.toast('땅 가까이 가야 내릴 수 있어요'); sfx.no(); return; }
    v.driver = null; pl.vehicle = null;
    this.scene.add(pl.mesh); pl.mesh.visible = true; pl.mesh.scale.setScalar(1);
    pl.pos.set(spot[0], W.walkHeight(spot[0], spot[1]), spot[1]); pl.vy = 0;
    v.speed = 0; v.rest = 0;
    sfx.enter();
  }

  // ---------- photo (selfie) mode ----------
  setupPhoto() {
    $('#bCam').addEventListener('click', () => this.enterPhoto());
    $('#pClose').addEventListener('click', () => this.exitPhoto());
    $('#pShot').addEventListener('click', () => this.snapPhoto());
    $('#pLook').addEventListener('click', () => this.togglePhotoLook());
    // one finger: turn around the character (and tilt); two fingers: closer / further
    const layer = $('#photoUI .drag'), pts = new Map(); let pinch = 0;
    layer.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); layer.setPointerCapture(e.pointerId); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
    layer.addEventListener('pointermove', (e) => {
      const P = this.photo, o = pts.get(e.pointerId); if (!P || !o) return;
      if (pts.size === 1) { P.yaw -= (e.clientX - o.x) * 0.009; P.pitch = clamp(P.pitch + (e.clientY - o.y) * 0.004, -0.2, 0.85); }
      o.x = e.clientX; o.y = e.clientY;
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0) P.dist = clamp(P.dist * pinch / Math.max(1, d), 2.2, 8); pinch = d; }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    layer.addEventListener('pointerup', up); layer.addEventListener('pointercancel', up);
    layer.addEventListener('wheel', (e) => { if (this.photo) this.photo.dist = clamp(this.photo.dist + Math.sign(e.deltaY) * 0.4, 2.2, 8); e.preventDefault(); }, { passive: false });
  }
  enterPhoto() {
    const pl = this.player;
    if (this.photo || this.ui.open) return;
    this.villagers.hush();
    // start in front of the character, so it looks straight into the lens
    if (pl.vehicle) pl.vehicle.speed = 0; // parked for the photo
    this.photo = { yaw: pl.vehicle ? pl.vehicle.riderHeading : pl.heading, pitch: pl.vehicle ? 0.25 : 0.15, dist: pl.vehicle ? (pl.mesh.visible ? 5.5 : 7.5) : 4.2, look: false };
    document.body.classList.add('photo'); $('#photoUI').hidden = false;
    $('#pLook').setAttribute('aria-pressed', 'false'); $('#pLook').textContent = '👀 카메라 보기';
    $('#pLook').hidden = !!pl.vehicle && !pl.mesh.visible; // in a car the rider can't be seen: only the motorbike and the sleigh
    this.input.enabled = false; this.input.move.x = this.input.move.y = 0;
    pl.speed = 0; // pressed while walking: stop at once
    sfx.enter();
  }
  exitPhoto() {
    const pl = this.player; if (!this.photo) return;
    if (this.photo.look) { this.villagers.cameraLook(false); this.wild.cameraLook(false); }
    this.photo = null;
    document.body.classList.remove('photo'); $('#photoUI').hidden = true;
    const u = pl.mesh.userData; if (u.phone) u.phone.visible = false; if (u.head) u.head.rotation.x = 0;
    this.camYaw = pl.heading + Math.PI; // back behind the character
    this.input.enabled = !this.ui.open;
  }
  togglePhotoLook() {
    const P = this.photo; if (!P || $('#pLook').hidden) return;
    P.look = !P.look;
    const btn = $('#pLook'); btn.setAttribute('aria-pressed', String(P.look)); btn.textContent = P.look ? '👀 보는 중…' : '👀 카메라 보기';
    if (P.look) {
      const pl = this.player, c = pl.vehicle ? pl.vehicle.center : pl.pos, n = this.villagers.cameraLook(true, c.x, c.z, 16) + this.wild.cameraLook(true, c.x, c.z, 16);
      const s = this.world.snowmen.filter(o => Math.hypot(o.x - c.x, o.z - c.z) < 16).length;
      this.ui.toast(n + s ? `근처 친구 ${n + s}명이 카메라를 봐요!` : '근처에 주민이나 눈사람이 없어요');
    } else { this.villagers.cameraLook(false); this.wild.cameraLook(false); }
  }
  // the character holds a phone up at arm's length, head tilted a little
  selfiePose(t) {
    const u = this.player.mesh.userData; if (!u.armR) return;
    if (!u.phone) {
      const g = new THREE.Group();
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.025), new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.4 }));
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.17, 0.005), new THREE.MeshStandardMaterial({ color: 0x9fd4ff, emissive: 0x3a6a9a, emissiveIntensity: 0.6 }));
      m2.position.z = -0.016; g.add(m1, m2); g.position.set(0, -0.58, 0.04); g.rotation.x = 0.25; u.armR.add(g); u.phone = g;
    }
    u.phone.visible = !this.player.vehicle;
    u.armR.rotation.x = -2.15; u.armR.rotation.z = 0.32;
    u.head.rotation.z = 0.1 + Math.sin(t * 1.4) * 0.02;
    const m = this.player.mesh;
    if (!this.player.vehicle) gazeAt(m, this.player.heading, this.camera.position);
    else { // riding: the mesh sits inside the vehicle, so gaze in world space
      const wp = m.getWorldPosition(this._gp || (this._gp = new THREE.Vector3())), f = new THREE.Vector3(0, 0, 1).applyQuaternion(m.getWorldQuaternion(this._gq || (this._gq = new THREE.Quaternion())));
      gazeAt({ position: wp, scale: m.scale, userData: m.userData }, Math.atan2(f.x, f.z), this.camera.position);
    }
  }
  photoCamera(dt) {
    const P = this.photo, pl = this.player, W = this.world, v = pl.vehicle;
    const p = v ? (pl.mesh.visible ? pl.mesh.getWorldPosition(this._wp || (this._wp = new THREE.Vector3())) : v.center) : pl.bench ? pl.mesh.position : pl.pos;
    const ty = p.y + (v ? (pl.mesh.visible ? 0.8 : 1.0) : pl.bench ? 0.9 : 1.15);
    const cp = new THREE.Vector3(p.x + Math.sin(P.yaw) * Math.cos(P.pitch) * P.dist, ty + 0.2 + Math.sin(P.pitch) * P.dist, p.z + Math.cos(P.yaw) * Math.cos(P.pitch) * P.dist);
    const minY = W.heightAt(cp.x, cp.z) + 0.5; if (cp.y < minY) cp.y = minY;
    if (!P.init) { this.camera.position.copy(cp); P.init = true; } else this.camera.position.lerp(cp, Math.min(1, dt * 10));
    this.camera.lookAt(p.x, ty, p.z);
  }
  snapPhoto() {
    if (!this.photo) return;
    // draw one fresh frame and copy it before the browser clears the buffer
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    const src = this.canvas, w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    // a little frame label
    const k = Math.max(1, w / 900), pad = 18 * k;
    g.font = `${Math.round(26 * k)}px Jua, sans-serif`; g.textBaseline = 'bottom';
    const label = '❄ 스노우 트리 타운', d = new Date(), date = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(label, pad + 2 * k, h - pad + 2 * k); g.fillStyle = '#fff'; g.fillText(label, pad, h - pad);
    g.textAlign = 'right'; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(date, w - pad + 2 * k, h - pad + 2 * k); g.fillStyle = '#fff'; g.fillText(date, w - pad, h - pad);
    const f = $('#pFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    sfx.pick();
    setTimeout(() => this.ui.showSelfie(c), 260);
  }

  // points along a vehicle's body (both reindeer and the sled for the sleigh), for pickups and bumps
  vehicleBody(v) {
    const c = v.center, pts = [];
    if (v.sled) { pts.push({ x: v.pos.x, z: v.pos.z }, { x: (v.pos.x + c.x) / 2, z: (v.pos.z + c.z) / 2 }, { x: c.x, z: c.z }); }
    else { const h = v.heading, fx = Math.sin(h), fz = Math.cos(h), k = Math.max(0, v.def.L / 2 - v.def.W / 2); for (const s of [-1, 0, 1]) pts.push({ x: c.x + fx * k * s, z: c.z + fz * k * s }); }
    return { x: c.x, y: c.y, z: c.z, pts };
  }
  // the snowman or snowball (a pile not yet made into a snowman) right by the player, if any
  smashTarget() {
    const pl = this.player; if (pl.vehicle || pl.bench) return null;
    let best = null, bd = 1e9;
    for (const sp of this.snow.piles) { if (sp.sm) continue; const r = sp.balls.reduce((m, b) => Math.max(m, b.r), 0.4), d = Math.hypot(sp.x - pl.pos.x, sp.z - pl.pos.z) - r; if (d < 1.4 && d < bd) { bd = d; best = { pile: sp }; } }
    for (const sm of this.world.snowmen) { const d = Math.hypot(sm.x - pl.pos.x, sm.z - pl.pos.z) - 0.9; if (d < 1.4 && d < bd) { bd = d; best = { sm }; } }
    return best;
  }
  smashPile(sp) {
    const y = sp.y ?? this.world.heightAt(sp.x, sp.z), r = sp.balls.reduce((m, b) => Math.max(m, b.r), 0.4);
    this.snow.piles.splice(this.snow.piles.indexOf(sp), 1); this.snow.remove(sp); this.save();
    sfx.burst();
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; this.puff(sp.x + Math.cos(a) * r * 0.8, y + r * 0.6, sp.z + Math.sin(a) * r * 0.8, 1 + r); }
    this.puff(sp.x, y + r, sp.z, 1.4 + r * 1.5);
  }
  smashSnowman(sm) {
    const W = this.world, y = sm.y ?? W.heightAt(sm.x, sm.z);
    const pile = this.snow.piles.find(p => p.sm === sm);
    if (pile) { this.snow.piles.splice(this.snow.piles.indexOf(pile), 1); this.snow.remove(pile); this.save(); }
    else { this.scene.remove(sm.holder); if (sm.col) W.removeCollider(sm.col); const i = W.snowmen.indexOf(sm); if (i >= 0) W.snowmen.splice(i, 1); }
    sfx.burst();
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; this.puff(sm.x + Math.cos(a) * 0.9, y + 0.6 + (i % 3) * 0.5, sm.z + Math.sin(a) * 0.9, 1.6); }
    this.puff(sm.x, y + 1.4, sm.z, 2.6);
  }

  // a tappable bubble floating over a point in the world (x, y or ground, z, height above it)
  // a bubble's size, measured again only when its content or look changes (reading it every frame forces a layout)
  bubbleSize(el) { const k = el._h + '|' + el.classList.contains('float') + el.classList.contains('tap');
    if (el._szk !== k) { el._szk = k; el._sz = [el.offsetWidth, el.offsetHeight]; } return el._sz; }
  placeBubble(el, html, label, at, tap, icon = true) {
    if (!el) return;
    if (!html) { if (el._h) { el.style.display = 'none'; el._h = ''; } return; }
    el.style.display = 'block';
    if (el._h !== html) { el.innerHTML = el._h = html; el.classList.toggle('ico', icon); el.setAttribute('aria-label', label); el.title = label; }
    if (el._tap !== tap) { el.classList.toggle('tap', tap); el._tap = tap; }
    if (this.photo) return;
    const [ax, ay, az, ah] = at, q = this._pq || (this._pq = new THREE.Vector3());
    q.set(ax, (ay ?? this.world.heightAt(ax, az)) + ah, az).project(this.camera);
    if (q.z < 1) {
      const w = innerWidth, hh = innerHeight, [ow, oh] = this.bubbleSize(el), half = (ow || 160) / 2 + 8;
      const x = Math.min(w - half, Math.max(half, (q.x + 1) / 2 * w)), y = Math.min(hh - 230, Math.max((oh || 40) + 70, (1 - q.y) / 2 * hh));
      el.classList.add('float'); el.style.left = x.toFixed(1) + 'px'; el.style.top = y.toFixed(1) + 'px';
    } else { el.classList.remove('float'); el.style.left = el.style.top = ''; }
  }

  // ---------- update ----------
  update(dt) {
    const t = (this.t += dt);
    const inp = this.input.state(), ev = this.input.consume();
    const pl = this.player, W = this.world;
    if ((this.fishCam || 0) > 0.5) { // fishing view: a drag turns / tilts it around the hole, a pinch moves it in or out
      this.fishYaw = (this.fishYaw || 0) + this.input.camYawDelta;
      this.fishPitch = clamp((this.fishPitch || 0) + this.input.camPitchDelta, -0.45, 0.75);
      this.fishZoom = clamp((this.fishZoom || 0) + this.input.zoomDelta * 0.8, -3, 6);
      if (this.input.camYawDelta || this.input.camPitchDelta) this.lastDrag = t;
      this.input.camYawDelta = 0; this.input.camPitchDelta = 0; this.input.zoomDelta = 0;
    }
    this.camYaw += this.input.camYawDelta; if (this.input.camYawDelta) this.lastDrag = t; this.input.camYawDelta = 0;
    // drag up/down: look from higher or lower (top-down .. nearly level)
    if (this.input.camPitchDelta) { this.camPitch = clamp(this.camPitch + this.input.camPitchDelta, -0.28, 1.35); this.lastDrag = t; this.input.camPitchDelta = 0; }
    this.camDist = clamp(this.camDist + this.input.zoomDelta * 2, 10, 48); this.input.zoomDelta = 0;
    if (pl.waveT > 0) pl.waveT -= dt;
    if (pl.patT > 0) {
      pl.patT -= dt; const a = this.patting;
      if (a && a.patT > 0) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 0.35; this.hearts.spawn(a.x, (a.mesh?.position.y ?? pl.pos.y) + 0.75, a.z); } }
      if (pl.patT <= 0 && a) { a.patT = 0; this.patting = null; }
    }
    pl.mesh.userData.pat = Math.max(0, pl.patT || 0);
    if (this.punch) { const P = this.punch; P.t += dt; pl.mesh.userData.punch = P.t / 0.55;
      if (!P.hit && P.t > 0.24) { P.hit = true; const t = P.target; if (t.pile ? this.snow.piles.includes(t.pile) : this.world.snowmen.includes(t.sm)) t.pile ? this.smashPile(t.pile) : this.smashSnowman(t.sm); }
      if (P.t > 0.55) { this.punch = null; pl.mesh.userData.punch = 0; } }
    if (pl.waveT > 0.3 && this.waveTarget && !pl.vehicle) { const w = this.waveTarget; pl.heading += angDiff(Math.atan2(w.x - pl.pos.x, w.z - pl.pos.z), pl.heading) * Math.min(1, dt * 8); }
    else if (pl.waveT <= 0.3) this.waveTarget = null;
    if (this.photo) { pl.heading += angDiff(this.photo.yaw, pl.heading) * Math.min(1, dt * 4); pl.waveT = 0; }
    pl.mesh.userData.wave = Math.max(0, pl.waveT);

    let focus, prompt = '', btn = '탑승', act = null, ico = '', at = null, act2 = null, ico2 = '', at2 = null, talking = false;
    if (pl.vehicle) {
      const v = pl.vehicle;
      v.update(dt, inp, t);
      if (ev.action || ev.jump) this.exitVehicle(); // in a vehicle the jump button reads 하차 (get out)
      focus = v.center;
      if (pl.mesh.visible) animateCharacter(pl.mesh, t, 0, v.type === 'moto' ? 'rideMoto' : v.type === 'sleigh' ? 'rideSleigh' : 'sit'); // hands on the handlebars / the reins
      if (Math.abs(v.speed) > 3 && t - this.lastDrag > 1.5) { const d = angDiff(v.riderHeading + Math.PI, this.camYaw); this.camYaw += d * Math.min(1, dt * 1.8); }
      if (Math.abs(v.speed) > 6 && Math.random() < dt * 20) { const c = v.center, hh = v.riderHeading, back = v.sled ? 2 : v.def.L * 0.5; this.puff(c.x - Math.sin(hh) * back, c.y + 0.3, c.z - Math.cos(hh) * back, 1.4); }
      prompt = '';
      
      btn = '하차'; act = true;
    } else if (pl.bench) {
      $('#speed').style.display = 'none';
      const b = pl.bench;
      if (b.carousel) { // carried round on the horse, rising and falling with it
        const s = this.world.carouselSeat(b.horse); pl.pos.set(s.x, b.y, s.z); pl.heading = s.rot;
        pl.mesh.position.set(s.x, s.y - 0.4, s.z); pl.mesh.rotation.y = s.rot;
        animateCharacter(pl.mesh, t, 0, 'rideHorse');
      } else {
      pl.mesh.position.set(pl.pos.x, b.y - 0.08, pl.pos.z); pl.mesh.rotation.y = pl.heading;
      animateCharacter(pl.mesh, t, 0, 'sit');
      }
      focus = pl.pos;
      if (b.fish) { // on a stool by a hole in the pond's ice: the prompt casts and reels in, a jump or the joystick stands up
        const f = this.fishTick(dt, t, ev); prompt = f.prompt; ico = f.ico; act = f.act; at = f.at;
        if (ev.jump || Math.hypot(inp.x, inp.y) > 0.3) this.standUp();
      } else {
      if (ev.action || ev.jump || Math.hypot(inp.x, inp.y) > 0.3) this.standUp();
      btn = b.carousel ? '내리기' : '일어서기'; act = true;
      }
    } else {
      $('#speed').style.display = 'none';
      // walking
      const fx = -Math.sin(this.camYaw), fz = -Math.cos(this.camYaw), rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
      if (this.waveStill && (Math.hypot(inp.x, inp.y) < 0.05 || !(pl.waveT > 0.3 || pl.patT > 0))) this.waveStill = false;
      const still = this.waveStill ? 0 : 1;
      let auto = null;
      if (this.patWalk) { // on the way to stroke an animal: stopped by the joystick, a jump, or after a few seconds
        const w = this.patWalk, a = w.hit.a, dx = a.x - pl.pos.x, dz = a.z - pl.pos.z, d = Math.hypot(dx, dz); w.t += dt;
        if (Math.hypot(inp.x, inp.y) > 0.05 || ev.jump) { this.patWalk = null; a.patT = 0; }
        else if (d < 1.3 || w.t > 3.5) { this.patWalk = null; if (d < 3) this.pat(w.hit); else a.patT = 0; }
        else auto = [dx / d * 0.6, dz / d * 0.6];
      }
      let mx = auto ? auto[0] : (fx * inp.y + rx * inp.x) * still, mz = auto ? auto[1] : (fz * inp.y + rz * inp.x) * still; const ml = Math.hypot(mx, mz);
      const target = ml > 0.05 ? 6 * Math.min(1, ml) : 0;
      pl.speed = lerp(pl.speed, target, Math.min(1, dt * 10));
      // jumping ends any interaction: stroking, waving (and talking, below)
      if (ev.jump && (pl.waveT > 0 || pl.patT > 0)) { pl.waveT = 0; this.waveTarget = null; this.villagers.stopWave(); if (pl.patT > 0) { pl.patT = 0; if (this.patting) this.patting.patT = 0; this.patting = null; } }
      if (ml > 0.05) { pl.waveT = Math.min(pl.waveT, 0.3); if (pl.patT > 0) { pl.patT = 0; if (this.patting) this.patting.patT = 0; this.patting = null; } const h = Math.atan2(mx, mz); pl.heading += angDiff(h, pl.heading) * Math.min(1, dt * 12); mx /= ml; mz /= ml; }
      else { mx = Math.sin(pl.heading); mz = Math.cos(pl.heading); }
      // sub-stepped so the body never tunnels through walls, trees, benches or vehicles
      // on the frozen lake the character skates: it keeps gliding, and speeds up, slows down and
      // turns only gradually
      let dist;
      if (onIce(pl.pos.x, pl.pos.z)) {
        const sv = pl.skate || (pl.skate = { x: Math.sin(pl.heading) * pl.speed, z: Math.cos(pl.heading) * pl.speed });
        if (ml > 0.05) { const a = 5.5 * Math.min(1, ml) * dt; sv.x += mx * a; sv.z += mz * a; }
        const waving = pl.waveT > 0.3 && ml <= 0.05; // stand still on the ice while waving
        const k = Math.exp(-dt * (ml > 0.05 ? 0.35 : waving ? 8 : 0.8)); sv.x *= k; sv.z *= k;
        let sp = Math.hypot(sv.x, sv.z); if (sp > 8) { sv.x *= 8 / sp; sv.z *= 8 / sp; sp = 8; }
        pl.speed = sp;
        if (sp > 0.05) { mx = sv.x / sp; mz = sv.z / sp; if (ml <= 0.05 && !waving) pl.heading += angDiff(Math.atan2(sv.x, sv.z), pl.heading) * Math.min(1, dt * 4); }
        dist = sp * dt;
      } else { pl.skate = null; dist = pl.speed * dt; }
      const steps = Math.max(1, Math.ceil(dist / 0.2));
      let nx = pl.pos.x, nz = pl.pos.z;
      for (let s = 0; s < steps; s++) {
        let tx = clamp(nx + mx * dist / steps, -BOUND, BOUND), tz = clamp(nz + mz * dist / steps, -BOUND, BOUND);
        if (W.walkHeight(tx, tz) < -0.7) break;
        // the mountain wall round the map: slide along its foot instead of climbing it
        if (wallT(tx, tz) > WALL_STOP && wallT(tx, tz) > wallT(nx, nz)) {
          if (wallT(tx, nz) <= Math.max(WALL_STOP, wallT(nx, nz))) tz = nz;
          else if (wallT(nx, tz) <= Math.max(WALL_STOP, wallT(nx, nz))) tx = nx;
          else break;
        }
        const from = { x: nx, z: nz }, res = W.resolve(tx, tz, 0.45, pl.pos.y, from); // (benches and seats can be jumped over)
        // skating into something (the tree on the ice, the fence): bounce off it a little and lose
        // speed, instead of pressing on into it
        if (pl.skate && (res.x !== tx || res.z !== tz)) {
          const ox = res.x - tx, oz = res.z - tz, ol = Math.hypot(ox, oz), sv = pl.skate;
          if (ol > 1e-5) { const nx = ox / ol, nz = oz / ol, vn = sv.x * nx + sv.z * nz;
            if (vn < 0) { sv.x -= 1.45 * vn * nx; sv.z -= 1.45 * vn * nz; sv.x *= 0.7; sv.z *= 0.7; pl.speed = Math.hypot(sv.x, sv.z); } }
        }
        tx = res.x; tz = res.z;
        for (const v of this.vehicles) for (const b of v.boxes()) {
          if (Math.abs(b.y - pl.pos.y) > 2.2) continue;
          const o = pushOutBox(tx, tz, 0.45, b); if (o) { tx = o[0]; tz = o[1]; }
        }
        [tx, tz] = this.villagers.pushOut(tx, tz, 0.45); [tx, tz] = this.wild.pushOut(tx, tz, 0.45);
        [tx, tz] = this.skaters.pushOut(tx, tz, 0.45);
        if (W.blocked(tx, tz, 0.4, undefined, pl.pos.y, from)) break;
        nx = tx; nz = tz;
      }
      const moved = Math.hypot(nx - pl.pos.x, nz - pl.pos.z);
      if (pl.skate && moved < dist * 0.6) { pl.skate.x *= 0.25; pl.skate.z *= 0.25; } // bumped the fence or someone
      pl.pos.x = nx; pl.pos.z = nz;
      const gy = Math.max(W.walkHeight(nx, nz), -0.6);
      if (ev.jump && pl.grounded) { pl.vy = 8.5; pl.grounded = false; sfx.jump(); this.puff(nx, gy + 0.1, nz, 1); }
      pl.vy -= 24 * dt; pl.pos.y += pl.vy * dt;
      if (pl.pos.y <= gy) { if (!pl.grounded && pl.vy < -6) this.puff(nx, gy + 0.1, nz, 1.2); pl.pos.y = gy; pl.vy = 0; pl.grounded = true; }
      else if (pl.pos.y - gy > 0.35) pl.grounded = false;
      else if (pl.grounded) pl.pos.y = gy;
      // on the ice the shoes become skates (and back again off it)
      wearSkates(pl.mesh, !!pl.skate);
      pl.mesh.position.copy(pl.pos); if (pl.skate) pl.mesh.position.y += SKATE_LIFT; pl.mesh.rotation.y = pl.heading;
      pl.mesh.userData.ballR = this.snow.size;
      animateCharacter(pl.mesh, t, pl.speed, pl.grounded ? (pl.skate ? 'skate' : this.snow.holding ? 'roll' : 'walk') : 'jump');
      // each skating stroke scrapes the ice
      if (pl.skate && pl.grounded) { const ph = Math.sign(Math.sin(pl.mesh.userData.phase || 0)); if (ph && this._skPh && ph !== this._skPh && pl.speed > 0.8) sfx.skateKick(Math.min(1, pl.speed / 6)); this._skPh = ph; }
      // footprints on snow, toes pointing the way the character faces; gone after 20 s
      // a step lands each time a leg reaches the front of its swing in the walk animation, so the
      // sound and the footprint match the feet exactly
      const ph = pl.mesh.userData.phase || 0, beat = Math.floor((ph - Math.PI / 2) / Math.PI);
      const landed = beat !== this.stepBeat; this.stepBeat = beat;
      if (pl.grounded && moved > 0 && pl.speed > 0.4 && !pl.skate) {
        if (landed) {
          this.stepSide = -this.stepSide;
          const h = pl.heading, ox = Math.cos(h) * 0.16 * this.stepSide, oz = -Math.sin(h) * 0.16 * this.stepSide;
          const sn = W.isSnow(nx + ox, nz + oz);
          if (sn) this.feet.add(W, nx + ox, nz + oz, h + Math.PI, 0.3, 0.48, t);
          sfx.step(sn);
        }
      }
      focus = pl.pos;
      // interactions, nearest first
      const v = this.nearestVehicle();
      const bench = this.nearestBench();
      const nearTree = Math.hypot(pl.pos.x - W.plazaTree.x, pl.pos.z - W.plazaTree.z) < W.plazaCollider.r + 3.5;
      let snow = null, sd = 4;
      for (const s of W.snowmen) { const d = Math.hypot(s.x - pl.pos.x, s.z - pl.pos.z); if (d < sd) { sd = d; snow = s; } }
      let label = '';
      const petting = pl.patT > 0 || !!this.patWalk; // mid-stroke: no 쓰다듬기 prompt
      const gift = this.gifts.nearest(pl.pos.x, pl.pos.z);
      const npc = this.villagers.nearest(pl.pos.x, pl.pos.z);
      if (gift) { act = () => this.openGift(gift); label = '선물 상자 열기'; btn = '열기'; ico = '🎁'; at = [gift.x, null, gift.z, 1.6]; }
      else if (v) { act = () => this.enterVehicle(v); label = `${v.def.name} 타기`; btn = '탑승'; ico = '🚗'; at = [v.center.x, v.mesh?.position.y, v.center.z, 2.6]; }
      else if (npc) { act = () => { this.villagers.talk(npc, pl.pos.x, pl.pos.z); pl.heading = Math.atan2(npc.x - pl.pos.x, npc.z - pl.pos.z); sfx.talk(); }; label = npc.talkT > 0 && npc.line < npc.talk.length - 1 ? `${npc.name}의 이야기 더 듣기` : `${npc.name}에게 말 걸기`; btn = '💬'; ico = '💬'; at = [npc.x, npc.mesh?.position.y, npc.z, 2.7]; }
      else if (!petting && this.nearestAnimal() && !(snow && sd < this.nearestAnimal().d)) { const h = this.nearestAnimal(); act = () => this.pat(h); label = `${h.name} 쓰다듬기`; btn = '🤚'; ico = ANIMAL_ICO[h.a.kind] || '🐾'; at = [h.a.x, h.a.mesh?.position.y, h.a.z, 1.3]; }
      else if (W.carousel && Math.hypot(pl.pos.x - W.carousel.x, pl.pos.z - W.carousel.z) < W.carousel.R + 2.3) { const C = W.carousel; act = () => this.rideCarousel(); label = '회전목마 타기'; btn = '타기'; ico = '🎠'; at = [C.x, C.y, C.z, 6.9]; }
      else if (bench) { act = () => this.sitDown(bench); label = bench.log ? '통나무 의자에 앉기' : '벤치에 앉기'; btn = '앉기'; ico = '🪑'; at = [bench.x, bench.y, bench.z, 1.7]; }
      else if (snow) { act = () => this.wave(snow); label = '눈사람에게 손 흔들기'; btn = '👋'; ico = '👋'; at = [snow.x, snow.y, snow.z, (snow.h || 2.6) + 0.4]; }
      else if (nearTree) {
        if (canBuild(this.state.inv)) { act = () => this.ui.openBuild(); label = this.plazaTree ? '트리 다시 만들기' : '여기에 트리 만들기'; btn = '열기'; ico = '🎄'; }
        else label = '재료를 더 모아야 해요';
        at = [W.plazaTree.x, W.plazaTree.y, W.plazaTree.z, 4.5]; // the bubble floats on the tree itself
      }
      // a villager out walking an animal: the animal can be stroked too, from its own bubble
      if (npc && !gift && !v && !petting) { const h = this.nearestAnimal(); if (h) { act2 = () => this.pat(h); ico2 = ANIMAL_ICO[h.a.kind] || '🐾'; at2 = [h.a.x, h.a.mesh?.position.y, h.a.z, 1.3]; } }
      // mid-conversation the speech bubble itself is what you tap for the next line
      talking = !!(npc && this.villagers.active === npc && act);
      if (talking) act2 = null; // no petting bubble while the conversation is open
      if (label) prompt = label;
      if (ev.action && act) act();
      if (this._act2 && act2) act2();
    }
    // one button: 점프 on foot, 하차 in a vehicle (interactions happen by tapping the prompt)
    const bj = $('#btnJump'), jl = pl.vehicle ? '하차' : '점프'; if (bj._t !== jl) { bj.textContent = bj._t = jl; bj.classList.toggle('exit', !!pl.vehicle); }
    // the prompt floats as a speech bubble over what it's about (over the player's head otherwise)
    // (a thing to do shows just its picture; a hint with nothing to tap shows its words)
    this._act2 = false; this._talkTap = talking;
    $('#npcBubble')?.classList.toggle('tap', talking);
    if (talking) prompt = '';
    // talking and stroking the animal both on offer: one bubble, the animal as a little badge on its corner
    const merge = !!(act2 && act && ico && prompt && !this.photo); this._merge = merge;
    this.placeBubble($('#prompt2'), act2 && !this.photo && !merge ? `<i class="pi">${ico2}</i>` : '', '쓰다듬기', at2, true);
    { const o = pl.vehicle ? pl.vehicle.center : pl.pos;
      this.placeBubble($('#prompt'), prompt ? (ico ? `<i class="pi">${ico}</i>${merge ? `<b class="badge" aria-label="쓰다듬기">${ico2}</b>` : ''}` : prompt) : '', prompt, at || [o.x, pl.mesh.position.y, o.z, pl.vehicle ? 3 : 2.5], !!(prompt && act), !!ico); }
    // the animal's bubble moves to the animal's side if it lands on the villager's bubble or speech
    { const b2 = $('#prompt2'); b2.classList.remove('side', 'sideL');
      if (b2._h && b2.classList.contains('float') && at2) {
        // the pet's bubble always sits right beside the animal (never stacked over the villager's)
        {
          const q = this._pq.set(at2[0], (at2[1] ?? W.heightAt(at2[0], at2[2])) + 0.45, at2[2]).project(this.camera);
          const ax = (q.x + 1) / 2 * innerWidth, ay = (1 - q.y) / 2 * innerHeight, [w, h] = this.bubbleSize(b2);
          const right = ax + 14 + w < innerWidth - 4;
          b2.classList.add(right ? 'side' : 'sideL');
          b2.style.left = (right ? ax + 14 + w / 2 : ax - 14 - w / 2).toFixed(1) + 'px'; b2.style.top = (ay + h / 2).toFixed(1) + 'px';
        }
        // still landing on the villager's bubble (the animal right at their feet): the two sit side by side above them instead
        const b1 = $('#prompt');
        if (b1._h && b1.classList.contains('float')) {
          // (boxes worked out from where they were just placed: both hang up and centred on that point)
          const [w1, h1] = this.bubbleSize(b1), [w2, h2] = this.bubbleSize(b2), x1 = parseFloat(b1.style.left), y1 = parseFloat(b1.style.top), x2 = parseFloat(b2.style.left), y2 = parseFloat(b2.style.top);
          const r1 = { left: x1 - w1 / 2, right: x1 + w1 / 2, top: y1 - h1, bottom: y1 }, r2 = { left: x2 - w2 / 2, right: x2 + w2 / 2, top: y2 - h2, bottom: y2 };
          if (r1.left < r2.right + 16 && r2.left < r1.right + 16 && r1.top < r2.bottom + 16 && r2.top < r1.bottom + 16) {
            const cx = x1, gap = 10;
            b2.classList.remove('side', 'sideL');
            b1.style.left = (cx - (w2 + gap) / 2).toFixed(1) + 'px';
            b2.style.left = (cx + (w1 + gap) / 2).toFixed(1) + 'px'; b2.style.top = b1.style.top;
          }
        }
      } }

    // parked vehicles: once settled (standing still a moment) there is nothing to move, so they are skipped
    for (const v of this.vehicles) if (!v.driver) { if (v.speed === 0 && v.rest > 1.5) continue; v.update(dt, null, t); v.rest = v.speed === 0 ? (v.rest || 0) + dt : 0; }
    // tyre / runner tracks on snow
    for (const v of this.vehicles) {
      if (Math.abs(v.speed) < 0.5) continue;
      const pts = v.trackPoints(); let last = this.trackLast.get(v);
      if (!last || last.length !== pts.length) { this.trackLast.set(v, pts.map(p => ({ x: p.x, z: p.z }))); continue; }
      pts.forEach((p, i) => {
        const l = last[i], d = Math.hypot(p.x - l.x, p.z - l.z);
        if (d < 0.55) return;
        if (d < 3 && W.isSnow(p.x, p.z)) this.tyres.add(W, (p.x + l.x) / 2, (p.z + l.z) / 2, Math.atan2(p.x - l.x, p.z - l.z), p.w, d + 0.05, t);
        l.x = p.x; l.z = p.z;
      });
    }
    // everyone else walking on snow leaves prints too: villagers boots, the pets and animals paws
    // (only near the player, where they can be seen)
    { const tracks = this._tracks || (this._tracks = new WeakMap()), px = pl.pos.x, pz = pl.pos.z;
      const step = (o, paw, x, z, big) => {
        if (Math.abs(x - px) > 45 || Math.abs(z - pz) > 45) return;
        let l = tracks.get(o); if (!l) { tracks.set(o, { x, z, s: 1 }); return; }
        const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz), stride = paw ? 0.32 * big : 0.55;
        if (d < stride) return; if (d > 3) { l.x = x; l.z = z; return; }
        const h = Math.atan2(dx, dz), side = l.s = -l.s, off = (paw ? 0.09 * big : 0.13) * side;
        const fx = x + Math.cos(h) * off, fz = z - Math.sin(h) * off;
        if (W.isSnow(fx, fz)) paw ? this.paws.add(W, fx, fz, h + Math.PI, 0.13 * big, 0.13 * big, t) : this.feet.add(W, fx, fz, h + Math.PI, 0.28, 0.44, t);
        l.x = x; l.z = z;
      };
      if (this.pet.mesh?.visible) step(this.pet, true, this.pet.x, this.pet.z, 1);
      for (const n of this.villagers.list) { if (n.mesh?.visible !== false) step(n, false, n.x, n.z); if (n.pet) step(n.pet, true, n.pet.x, n.pet.z, 1); }
      for (const a of this.wild.list) step(a, true, a.x, a.z, a.kind === 'turtle' ? 0.8 : 1.2);
    }
    this.feet.update(t); this.paws.update(t); this.tyres.update(t); this.rolls.update(t);
    // snowmen wave back after a short beat
    for (const s of W.snowmen) if (s.delay > 0) { s.delay -= dt; if (s.delay <= 0) { s.delay = 0; s.wave = 2.6; } }

    if (this.photo) this.selfiePose(t);
    this.pet.update(dt, t, pl, this.photo ? this.camera.position : null);
    if (this.pet.shook) { this.pet.shook = false; const m = this.pet.mesh; if (m?.visible) { this.puff(m.position.x, m.position.y + 0.35, m.position.z, 0.45); this.puff(m.position.x, m.position.y + 0.25, m.position.z, 0.35); } }
    // snowmen near the camera keep looking at it while "카메라 보기" is on
    if (this.photo?.look) for (const s of W.snowmen) if (Math.hypot(s.x - pl.pos.x, s.z - pl.pos.z) < 16) s.face = Math.atan2(this.camera.position.x - s.x, this.camera.position.z - s.z);

    // items
    this.items.clearSeg = this.photo ? { ax: this.camera.position.x, az: this.camera.position.z, bx: pl.pos.x, bz: pl.pos.z } : null;
    const col = pl.vehicle ? this.vehicleBody(pl.vehicle) : pl.pos;
    const rad = pl.vehicle ? pl.vehicle.def.W / 2 + 1.2 : 1.9;
    // driving into a snowman knocks it to pieces
    if (pl.vehicle && Math.abs(pl.vehicle.speed) > 1.5) for (const sm of [...W.snowmen]) if (col.pts.some(p => Math.hypot(p.x - sm.x, p.z - sm.z) < pl.vehicle.def.W / 2 + 1.8)) this.smashSnowman(sm);
    // and into a snowball (a lone ball or an unfinished pile) the same
    if (pl.vehicle && Math.abs(pl.vehicle.speed) > 1.5) for (const sp of [...this.snow.piles]) {
      if (sp.sm) continue; const br = sp.balls[0]?.r || 0.5;
      if (col.pts.some(p => Math.hypot(p.x - sp.x, p.z - sp.z) < pl.vehicle.def.W / 2 + br + 0.9)) this.smashPile(sp);
    }
    this.items.update(dt, t, col, rad, (m) => {
      this.state.inv[m.id] = (this.state.inv[m.id] || 0) + 1; sfx.pick();
      this.ui.updateHud(); this.ui.invPop(m.id);
      if (this.coach?.step === 'bubble') this.coachNext();
    }, (c) => { this.state.coins += c.v; sfx.coin(); this.ui.updateHud(); this.ui.coinBump(); });

    this.coachTick(t);
    if (this.ghostTree) { const u = this.ghostTree.userData; u.star.rotation.y = t * 1.2; u.sign.position.y = 8.4 + Math.sin(t * 1.6) * 0.15; }

    // snowman making: the held snowball rolls along in front (growing only over snow)
    { const sn = this.snow, free = !pl.vehicle && !pl.bench, lp = this._snowP || (this._snowP = pl.pos.clone());
      const d = Math.hypot(pl.pos.x - lp.x, pl.pos.z - lp.z); lp.copy(pl.pos);
      if (sn.holding && !free) { const s = sn.heldSpot(pl); sn.breakHeld(); this.puff(s.x, s.y, s.z, 1.6); this.ui.toast('눈덩이를 두고 왔어요'); }
      else if (sn.holding) {
        sn.place(pl, d < 2 ? d : 0);
        // the ball rolls only on snow: onto a road, the plaza or the ice, or into anything, and it bursts
        const s = sn.heldSpot(pl), off = !W.isSnow(s.x, s.z) || !W.isSnow(pl.pos.x, pl.pos.z);
        // ... and jumping with it bursts it too
        if (off || !pl.grounded || this.snowballHits(s.x, s.z, sn.size * 0.85, pl.pos.y)) {
          const b = sn.shatter(); sfx.burst();
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; this.puff(b.x + Math.cos(a) * b.r * 0.7, b.y - b.r * 0.3, b.z + Math.sin(a) * b.r * 0.7, 1 + b.r); }
          this.puff(b.x, b.y, b.z, 1.4 + b.r * 1.5);
          pl.surprise(); // no words: the character's startled face says it
        } else {
          // the band the ball presses into the snow behind it, laid in short pieces as it rolls
          const r = sn.size, lb = this._ballP;
          if (!lb) this._ballP = { x: s.x, z: s.z };
          else { const dd = Math.hypot(s.x - lb.x, s.z - lb.z);
            if (dd > 3) { lb.x = s.x; lb.z = s.z; }
            else if (dd > 0.35) { this.rolls.add(W, (s.x + lb.x) / 2, (s.z + lb.z) / 2, Math.atan2(s.x - lb.x, s.z - lb.z), r * 1.15, dd + 0.08, t); lb.x = s.x; lb.z = s.z; } }
        }
      }
      if (!sn.holding) this._ballP = null;
      sn.tick(dt);
      const show = free && (sn.holding || sn.near(pl.pos)); const b = $('#bSnow');
      if (b.hidden === show) b.hidden = !show;
      // the first time the snowball button shows up, say what it does (once ever)
      if (show && !sn.holding && !this._snowHinted && !this.photo) { this._snowHinted = true; let seen = false; try { seen = localStorage.getItem('snowtown:snowhint') === '1'; } catch {}
        if (!seen) { try { localStorage.setItem('snowtown:snowhint', '1'); } catch {}
          this.ui.toast(document.body.classList.contains('touch') ? '☃️ 버튼을 누르면 눈덩이를 굴려 눈사람을 만들 수 있어요' : '☃️ 버튼이나 E 키로 눈덩이를 굴려 눈사람을 만들 수 있어요', null, 3500);
          b.classList.add('hint'); setTimeout(() => b.classList.remove('hint'), 4200); } }
      b.classList.toggle('on', sn.holding);
      // the smash button wakes up only next to a snowman or a snowball
      $('#bSmash').disabled = !(free && !sn.holding && this.smashTarget()); }

    // sky / world
    const env = this.sky.update(dt, t, focus);
    { const fw = this.fireworks; fw.update(dt, env.night, pl.pos);
      if (fw.started) { fw.started = false; if (!fw.told) { fw.told = true; this.ui.toast('🎆 광장 하늘에 불꽃놀이가 시작됐어요!'); if (!this.photo && !pl.vehicle) { this.skyCamT = 6.5; this.skyCamAt = t; } } }
      if (env.night < 0.3) fw.told = false; }
    W.update(dt, t, env.night, focus);
    this.gifts.update(dt, t, env.night);
    this.items.night = env.night;
    setVehicleNight(env.night, t); setSkaterNight(env.night);
    this.updateLantern(env.night, t);
    if (Math.hypot(inp.x, inp.y) > 0.12 || ev.jump) this.villagers.hush(); // moving with a speech bubble up closes it
    this.villagers.update(dt, t, pl, this.vehicles, this.camera);
    this.skaters.update(dt, t, pl.pos, pl.waveT > 0.3);
    this.wild.update(dt, t, pl.vehicle ? pl.vehicle.center : pl.pos, this.photo?.look ? this.camera.position : null);
    this.hearts.update(dt);
    engine.update(pl.vehicle ? pl.vehicle.type : pl.skate && pl.grounded ? 'skate' : null, pl.vehicle ? pl.vehicle.speed : pl.skate ? pl.speed : 0, pl.vehicle ? Math.abs(inp.y || 0) : 0, dt, pl.vehicle ? W.isSnow(pl.vehicle.pos.x, pl.vehicle.pos.z) : true);
    this.items.bubbleMat.emissiveIntensity = 0.12 + env.night * 0.5;
    const v = pl.vehicle;
    if (v && env.night > 0.2 && v.def.kind !== 'sleigh') {
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      this.headlight.position.set(v.pos.x + fx * v.def.L * 0.5, v.pos.y + 1.1, v.pos.z + fz * v.def.L * 0.5);
      this.headlight.target.position.set(v.pos.x + fx * 20, v.pos.y - 1, v.pos.z + fz * 20);
      this.headlight.intensity = env.night * 260;
    } else this.headlight.intensity = 0;
    this.updatePuffs(dt);

    // camera
    // while waving on foot, swing in low and close so the face is in view
    const waving = pl.waveT > 0 && !v && !this.waveSnow;
    this.waveCam = clamp((this.waveCam || 0) + (waving ? dt * 2.5 : -dt * 1.5), 0, 1);
    const wc = this.waveCam * this.waveCam * (3 - 2 * this.waveCam);
    const ws = this.waveShift;
    // rolling a big snowball: lift and pull back a little and look past the ball, so what is ahead stays in view
    const rk = this.snow.holding && !v ? clamp((this.snow.size - 0.3) / 0.75, 0, 1) : 0;
    this.rollCam = (this.rollCam || 0) + (rk - (this.rollCam || 0)) * Math.min(1, dt * 2);
    const rc = this.rollCam * (1 - wc);
    // fireworks starting: for a few seconds the camera drops low behind the player and tilts up at the
    // plaza sky (a drag of the view hands it straight back)
    if (this.skyCamT > 0) { this.skyCamT -= dt; if (this.lastDrag > this.skyCamAt || v) this.skyCamT = 0; }
    this.skyCam = clamp((this.skyCam || 0) + (this.skyCamT > 0 ? dt * 0.8 : -dt * 0.7), 0, 1);
    const sc = this.skyCam * this.skyCam * (3 - 2 * this.skyCam) * (1 - wc);
    // fishing: come in close beside the player so the bobber in the hole is easy to see
    // (no view button: the fishing view is always on, and a drag turns / tilts it freely, a pinch moves it in or out)
    const fishing = pl.bench?.fish && !this.photo;
    this.fishCam = clamp((this.fishCam || 0) + (fishing ? dt * 1.5 : -dt * 1.5), 0, 1);
    const fcm = this.fishCam * this.fishCam * (3 - 2 * this.fishCam);
    let d = (v ? Math.max(this.camDist, v.def.cam) : this.camDist) * (1 - wc) + (ws ? 9 : 7.5) * wc + rc * 4;
    // dragged below the usual lowest angle: the camera stays low behind the player and tilts up at
    // the sky instead (to watch the fireworks), coming in a little closer as it does
    const lowP = clamp((0.22 - this.camPitch) / 0.5, 0, 1) * (1 - wc) * (1 - rc) * (v ? 0 : 1);
    let pitch = Math.max(0.22, this.camPitch) * (1 - wc) + 0.32 * wc + rc * 0.18 - lowP * 0.16;
    d *= 1 - lowP * 0.45;
    let yaw = this.camYaw + angDiff(this.waveYaw ?? this.camYaw, this.camYaw) * wc;
    if (sc > 0) { const P0 = W.plazaTree, py = Math.atan2(pl.pos.x - P0.x, pl.pos.z - P0.z); d += (11 - d) * sc; pitch += (0.1 - pitch) * sc; yaw += angDiff(py, yaw) * sc; }
    if (!pl.bench?.fish && this.fishCam === 0) this.fishYaw = this.fishPitch = this.fishZoom = 0; // a new seat starts from the default view
    if (fcm > 0) { const M = FISH_VIEWS[0], fy = pl.heading + Math.PI + M.yaw + (this.fishYaw || 0);
      d += (M.d + (this.fishZoom || 0) - d) * fcm; pitch += (clamp(M.pitch + (this.fishPitch || 0), 0.15, 1.4) - pitch) * fcm; yaw += angDiff(fy, yaw) * fcm; }
    const raw = new THREE.Vector3(focus.x + (ws ? ws.x * wc : 0) + Math.sin(pl.heading) * rc * 1.6, focus.y + 1.2 - wc * 0.2 + rc * 0.5, focus.z + (ws ? ws.z * wc : 0) + Math.cos(pl.heading) * rc * 1.6);
    // the camera follows a smoothed point: the small up/down steps of the ground (road edges,
    // bumps) and uneven frame times no longer shake the view
    const st = this.camTgt || (this.camTgt = raw.clone()), ex = (r) => 1 - Math.exp(-dt * r);
    if (st.distanceTo(raw) > 12) st.copy(raw);
    st.x += (raw.x - st.x) * ex(14); st.z += (raw.z - st.z) * ex(14); st.y += (raw.y - st.y) * ex(5);
    const tgt = st;
    const cp = new THREE.Vector3(tgt.x + Math.sin(yaw) * Math.cos(pitch) * d, tgt.y + Math.sin(pitch) * d, tgt.z + Math.cos(yaw) * Math.cos(pitch) * d);
    // never let a hill or mountain come between the camera and the player: pull in closer
    let pull = 1;
    for (let k = 1; k <= 24; k++) {
      const q = k / 24, x = tgt.x + (cp.x - tgt.x) * q, z = tgt.z + (cp.z - tgt.z) * q, y = tgt.y + (cp.y - tgt.y) * q;
      if (W.heightAt(x, z) > y - 0.6) { pull = Math.max(0.25, (k - 1) / 24); break; }
    }
    // (a building or a tree in the way no longer pulls the camera in: it turns see-through instead)
    // ease in and out of the pulled-in distance instead of jumping between steps
    this.camPull = (this.camPull ?? 1) + (pull - (this.camPull ?? 1)) * ex(pull < (this.camPull ?? 1) ? 12 : 3);
    { const f = this.camPull; cp.set(tgt.x + (cp.x - tgt.x) * f, tgt.y + (cp.y - tgt.y) * f + (1 - f) * 2.5, tgt.z + (cp.z - tgt.z) * f); }
    const minY = W.heightAt(cp.x, cp.z) + 2 - wc * 0.8; if (cp.y < minY) cp.y = minY;
    if (!this.camInit) { this.camera.position.copy(cp); this.camInit = true; }
    if (this.photo) this.photoCamera(dt); // selfie camera takes over completely
    else { this.camera.position.lerp(cp, ex(12));
      const look = this._look || (this._look = new THREE.Vector3()); look.copy(tgt);
      if (sc > 0) { const P0 = W.plazaTree, dx = P0.x - pl.pos.x, dz = P0.z - pl.pos.z, l = Math.hypot(dx, dz) || 1; look.x += dx / l * 8 * sc; look.z += dz / l * 8 * sc; look.y += 7 * sc; } // up at the sky over the plaza, the player still in the frame
      look.y += lowP * (1 - fcm) * (1 - sc) * 11;
      if (fcm > 0 && pl.bench?.fish) { const h = pl.bench.fish; look.x += (h.x - look.x) * 0.5 * fcm; look.z += (h.z - look.z) * 0.5 * fcm; look.y -= 0.6 * fcm; }
      this.camera.lookAt(look); }
    this.camera.updateMatrixWorld();
    if (v) updateSeeThrough(this.renderer, this.camera, v.center.x, v.center.y + 1, v.center.z, 2.6, !this.photo && this.seeOn !== false && this.seeCut(), Math.max(2.4, v.def.L ? v.def.L * 0.6 : 2.6));
    else if (pl.bench?.carousel) { const s = W.carouselSeat(pl.bench.horse); updateSeeThrough(this.renderer, this.camera, s.x, s.y + 0.55, s.z, 2.4, !this.photo && this.seeOn !== false && this.seeCut(), 0.6); } // up on the horse: the window round the rider's head and body
    else updateSeeThrough(this.renderer, this.camera, pl.pos.x, pl.pos.y + 0.9, pl.pos.z, 2.0, !this.photo && this.seeOn !== false && this.seeCut());
    updateLamps(W.lamps, focus, this.camera, env.night, v ? null : (iceAt(pl.pos.x, pl.pos.z, 0.5) || (inField(pl.pos.x, pl.pos.z) ? FIELD : null)), [W.fire?.light, this.treeLight, ...this.fishLanterns(env.night, focus)].filter(Boolean));

    // minimap turns with the way you are heading
    const head = v ? v.riderHeading : pl.heading;
    this.mapRot += angDiff(head - Math.PI, this.mapRot) * Math.min(1, dt * 3.2);
    const rt = performance.now() / 1000;
    this._mapArgs = [focus, head];
    // redrawn only when something on it changed: the player moved or turned (see below for how often
    // second), or now and then for coins and bubbles coming back
    const L = this._mLast || (this._mLast = { x: 1e9, z: 0, r: 0 });
    const moved = Math.hypot(focus.x - L.x, focus.z - L.z) > 0.25 || Math.abs(angDiff(this.mapRot, L.r)) > 0.02;
    // turning: every frame, so the map swings round smoothly; just moving: about 30 times a second
    const turning = Math.abs(angDiff(this.mapRot, L.r)) > 0.003;
    const bigMap = this._mapBig ??= $('#map'); // (the big map redraws often, for the pulsing ring round the player)
    if (!this._mt || turning || (moved && rt - this._mt > 0.033) || rt - this._mt > (bigMap.classList.contains('big') ? 0.06 : 0.7)) { this._mt = rt; L.x = focus.x; L.z = focus.z; L.r = this.mapRot; this.drawMinimap(focus, head); }
  }

  // ---------- music ----------
  setupMusic() {
    const menu = $('#musicMenu'), list = $('#musicList'), btn = $('#music'), np = $('#nowPlaying');
    const opts = [['off', '끄기'], ['all', '전체 재생 (돌아가며)'], ...SONGS.map(s => [s.id, s.name])];
    this.musicChoice = store('stt-music') || 'all'; if (this.musicChoice === 'silent') this.musicChoice = 'joy';
    const paint = () => { list.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === this.musicChoice)); btn.classList.toggle('on', this.musicChoice !== 'off'); if (this.musicChoice === 'off') np.textContent = '배경음 꺼짐'; };
    list.innerHTML = '';
    for (const [id, name] of opts) { const b = document.createElement('button'); b.dataset.id = id; b.textContent = name; b.onclick = () => { this.musicChoice = id; store('stt-music', id); unlockAudio(); music.reset(); this.playChoice(); paint(); }; list.appendChild(b); }
    music.onSong = (s) => { np.textContent = `♪ ${s.name}`; };
    btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); };
    menu.onclick = (e) => e.stopPropagation();
    addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    paint();
    // phones pause audio in the background; restart it when the page comes back
    document.addEventListener('visibilitychange', () => { if (document.hidden) { music.pause(); engine.stop(); pauseSilent(); this.needFresh = true; } else this.wakeAudio(true); });
    addEventListener('pageshow', () => this.wakeAudio(true));
    addEventListener('focus', () => this.wakeAudio(true));
    // phones often only let sound back on from a tap: rebuild the audio inside the tap itself
    for (const evn of ['touchend', 'click', 'keydown']) addEventListener(evn, () => this.tapAudio(), { capture: true, passive: true });
  }
  startMusic() { this.audioOn = true; this.musicGen = audioGen(); this.playChoice(); }
  playChoice() {
    if (this.musicChoice === 'off') { music.stop(); return; }
    music.set(this.musicChoice); this.musicGen = audioGen();
  }
  musicOk() { return audioReady() && this.musicGen === audioGen() && (this.musicChoice === 'off' || (music.song && music.timer && music.choice === this.musicChoice)); }
  tapAudio() {
    if (!this.audioOn || document.hidden) return;
    // after coming back from another app, the first tap always rebuilds the audio:
    // phones can report it as running while it stays silent
    if (this.needFresh) { this.needFresh = false; unlockAudio(true); this.playChoice(); return; }
    if (this.musicOk()) return;
    unlockAudio(); this.playChoice();
  }
  wakeAudio(restart = false) {
    if (!this.audioOn || document.hidden) return;
    if (!restart && this.musicOk()) return;
    resumeAudio().then((ok) => { if (ok && !document.hidden) this.playChoice(); });
  }

  // ---------- minimap ----------
  // the legend for the big map sits above it (beside it on a wide screen), not over the map itself
  buildMapLegend() {
    // two boxes the same width: the things you pick up or ride, and every place in one box
    const rows = [[['mat', '재료'], ['coin', '코인'], ['car', '탈것'], ['gift', '선물']],
      [['tree', '광장'], ['rink', '스케이트장'], ['santa', '산타'], ['fire', '캠프파이어'], ['fish', '낚시터']]];
    const box = $('#mapLegend');
    for (const [ri, row] of rows.entries()) {
      const r = document.createElement('div'); r.className = 'lgRow' + (ri ? ' places' : '');
      for (const [k, txt] of row) {
        const c = document.createElement('canvas'), d = Math.min(3, devicePixelRatio || 1); c.width = c.height = 24 * d;
        const g = c.getContext('2d'); g.scale(d, d); mapMark(g, k, 12, 12, LANDMARKS[k] ? 6.6 : 8);
        const it = document.createElement('span'); it.append(c, txt); r.append(it);
      }
      box.append(r);
    }
  }
  buildMinimapBase() {
    const PX = 3, S = SIZE * PX, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const W = this.world;
    this.mapBase = c;
    // the same world every visit gives the same picture: keep it, keyed by a fingerprint of the world
    let fp = W.buildings.length * 7 + W.trees.length * 13 + W.roadSamples.length;
    for (const b of W.buildings) fp = (fp * 31 + Math.round(b.x * 10) + Math.round(b.z * 10) * 7) | 0;
    for (let i = 0; i < W.trees.length; i += 7) fp = (fp * 31 + Math.round(W.trees[i][0] * 10)) | 0;
    const KEY = 'stt-mapbase', key = MAPBASE_V + ':' + fp;
    try {
      const hit = localStorage.getItem(KEY);
      if (hit && hit.startsWith(key + '|')) { const im = new Image(); im.onload = () => { g.drawImage(im, 0, 0, S, S); this._mt = 0; }; im.src = hit.slice(key.length + 1); return; }
    } catch {}
    // ground colours at one pixel a metre, smoothed up to full size (a ninth of the sums)
    const t0 = document.createElement('canvas'); t0.width = t0.height = SIZE; const g0 = t0.getContext('2d'); const img = g0.createImageData(SIZE, SIZE);
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const x = -SIZE / 2 + i + 0.5, z = -SIZE / 2 + j + 0.5, h = W.heightAt(x, z), k = (j * SIZE + i) * 4;
      let col;
      if (W.inPond(x, z)) col = [150, 196, 226]; // the fishing pond a shade deeper than the rinks
      else if (onIce(x, z)) col = [196, 228, 244];
      else if (h < -0.2) col = [70 + h * 3, 140 + h * 4, 190 + h * 2];
      else if (W.onPlaza(x, z)) col = [214, 205, 192];
      else if (h < 1) col = [222, 210, 175];
      else if (h > 22) col = [245, 247, 250];
      else { const s = Math.min(1, (h - 1) / 24); col = [212 - s * 30, 228 - s * 30, 222 - s * 10]; }
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
    g0.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t0, 0, 0, S, S);
    g.save(); g.scale(PX, PX); g.translate(SIZE / 2, SIZE / 2);
    g.fillStyle = 'rgba(40,95,62,0.55)';
    for (const [x, , z, s] of W.trees) { g.beginPath(); g.arc(x, z, 1.1 * s, 0, 7); g.fill(); }
    // roads as smooth strokes (the old per-pixel mask came out as jagged stairs on sharp screens)
    g.lineJoin = g.lineCap = 'round';
    for (const [w, c] of [[7.6, '#8e939a'], [6.4, '#a9adb3']]) {
      g.strokeStyle = c; g.lineWidth = w;
      for (const r of W.roadSamples) { g.lineWidth = r.path ? w * r.path / 3.5 : w; g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)); if (r.closed) g.closePath(); g.stroke(); }
    }
    g.strokeStyle = '#7a5434'; g.lineWidth = 0.7; g.lineCap = 'butt';
    for (const [ax, az, bx, bz] of W.fence || []) { g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke(); }
    if (W.pond) { const k = W.pond; g.strokeStyle = '#4f86b0'; g.lineWidth = 1; g.beginPath();
      for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, r = k.rad(a); i ? g.lineTo(k.x + Math.cos(a) * r, k.z + Math.sin(a) * r) : g.moveTo(k.x + Math.cos(a) * r, k.z + Math.sin(a) * r); }
      g.stroke(); }
    for (const b of W.buildings) { g.save(); g.translate(b.x, b.z); g.rotate(-b.rot); g.fillStyle = b.c; g.fillRect(-b.hw, -b.hd, b.hw * 2, b.hd * 2); g.restore(); }
    g.restore();
    // stored once the game is running, when there's time to spare
    const keep = () => { try { const url = c.toDataURL('image/webp', 0.9); if (url.startsWith('data:image/webp')) localStorage.setItem(KEY, key + '|' + url); } catch {} };
    (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(keep, { timeout: 8000 });
  }
  drawMinimap(focus, head) {
    const cv = $('#map'), g = cv.getContext('2d'), big = cv.classList.contains('big');
    // match the canvas to its on-screen size and the screen's pixel density so it stays crisp
    const css = cv.clientWidth || (big ? 600 : 150), dpr = Math.min(3, devicePixelRatio || 1);
    const want = Math.round(Math.min(big ? 1600 : 480, Math.max(big ? 600 : 200, css * dpr)));
    if (cv.width !== want) { cv.width = cv.height = want; }
    const S2 = want / (big ? 900 : 300); // marker/text scale, tuned at 900 / 300 px
    g.setTransform(1, 0, 0, 1, 0, 0);
    const NP = cv.width, span = big ? (BOUND * 2 + 16) / this.mapZoom : 130, k = NP / span;
    const cx = big ? this.mapPan.x : focus.x, cz = big ? this.mapPan.z : focus.z, rot = big ? 0 : this.mapRot;
    g.fillStyle = '#dfe7ef'; g.fillRect(0, 0, NP, NP);
    g.save();
    g.translate(NP / 2, NP / 2); g.rotate(rot); g.scale(k, k); g.translate(-cx, -cz);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.mapBase, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    const px = 1 / k, near = (x, z) => big || Math.hypot(x - cx, z - cz) < span * 0.75;
    // sizes are in screen pixels (S2 matches the screen's pixel density), with a white rim so they stand out
    const cpx = cv.width / css, ds = (big ? 3.4 : 2.8) * cpx; // canvas pixels per on-screen pixel
    const W = this.world;
    g.restore();
    // screen-space markers (stay upright while the map turns), drawn in a fixed 900/300 layout scaled to the canvas
    g.save(); g.scale(S2, S2); const NV = NP / S2, kv = k / S2;
    const P = (x, z) => { const dx = (x - cx) * kv, dz = (z - cz) * kv, c = Math.cos(rot), s = Math.sin(rot); return [NV / 2 + dx * c - dz * s, NV / 2 + dx * s + dz * c]; };
    // every marker is drawn the same size (a touch bigger as the big map zooms in);
    // gifts are gone once opened, vehicles while someone rides them
    const MR = big ? 11 * Math.pow(this.mapZoom, 0.35) : 9.5, rim = NV / 2 - MR;
    const mark = (kind, x, z) => { const [qx, qy] = P(x, z); if (big ? (qx < -MR || qy < -MR || qx > NV + MR || qy > NV + MR) : Math.hypot(qx - NV / 2, qy - NV / 2) > rim) return; stampMark(g, kind, qx, qy, MR, S2); };
    const inR = (x, z) => big || Math.abs(x - cx) < span * 0.55 && Math.abs(z - cz) < span * 0.55; // (the small map shows a circle span wide)
    for (const m of this.items.mats) if (m.on && inR(m.x, m.z)) mark('mat', m.x, m.z);
    for (const m of this.items.coins) if (m.on && inR(m.x, m.z)) mark('coin', m.x, m.z);
    for (const v of this.vehicles) if (!v.driver) mark('car', v.center.x, v.center.z);
    for (const b of this.gifts.list) if (!b.found) mark('gift', b.x, b.z);
    // landmarks last, on top, so nothing to pick up ever hides them
    if (W.santa) mark('santa', W.santa.x, W.santa.z);
    if (W.fire) mark('fire', W.fire.x, W.fire.z);
    if (W.pond) mark('fish', W.pond.x, W.pond.z);
    for (const k of W.rinkTrees || []) mark('rink', k.x, k.z);
    mark('tree', W.plazaTree.x, W.plazaTree.z);
    // player arrow
    const [ax, ay] = P(focus.x, focus.z);
    if (big) { // on the big map: a pulsing red ring, a white disc and a bigger arrow, so "you are here" stands out among the dots
      const ph = (performance.now() / 1000) % 1.4 / 1.4;
      g.save(); g.translate(ax, ay);
      g.globalAlpha = 0.5 * (1 - ph); g.strokeStyle = '#d8322f'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 18 + ph * 24, 0, 7); g.stroke();
      g.globalAlpha = 1; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 8; g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill(); g.shadowBlur = 0;
      g.strokeStyle = '#d8322f'; g.lineWidth = 4; g.stroke();
      g.rotate(Math.PI - head + rot); g.scale(1.05, 1.05);
      g.fillStyle = '#d8322f'; g.beginPath(); g.moveTo(0, -12); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.restore();
    } else {
    // the small map: the same marker as the big one (white disc, red rim, red arrow), sized to fit
    g.save(); g.translate(ax, ay);
    g.fillStyle = 'rgba(216,50,47,0.2)'; g.beginPath(); g.arc(0, 0, 21, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 6; g.beginPath(); g.arc(0, 0, 15, 0, 7); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = '#d8322f'; g.lineWidth = 3.5; g.stroke();
    g.rotate(Math.PI - head + rot); g.scale(0.92, 0.92);
    g.fillStyle = '#d8322f'; g.beginPath(); g.moveTo(0, -12); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.restore(); }
    if (!big) { // north marker on the rim
      const a = -Math.PI / 2 + rot, R = NV / 2 - 22, nx = NV / 2 + Math.cos(a) * R, ny = NV / 2 + Math.sin(a) * R;
      g.fillStyle = '#d8322f'; g.beginPath(); g.arc(nx, ny, 15, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '19px Jua, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 1);
    }
    g.restore();
  }

  // drawing resolution follows how the phone keeps up: measured over 2 s, below ~40 fps it steps
  // down (to 1x at the least), and after a good long while above ~56 fps it steps back up
  autoRes(raw) {
    if (document.hidden || raw > 0.4 || document.getElementById('start')) { this._fr = null; return; }
    const F = this._fr || (this._fr = { n: 0, t: 0, good: 0, downs: this._fr0 || 0 });
    F.n++; F.t += raw; if (F.t < 2) return;
    const fps = F.n / F.t, r = this.renderer, pr = r.getPixelRatio(), max = Math.min(devicePixelRatio || 1, this.q.low && !this.q.hq ? 1.5 : 2);
    let next = pr;
    // still slow at 1x: shadows are redrawn less often first, then (only on sharp, dense screens) a little below 1x
    const floor = (devicePixelRatio || 1) >= 2 ? 0.85 : 1;
    if (fps < 40) { this.shEvery = Math.min(3, (this.shEvery || 2) + (pr <= 1.25 ? 1 : 0)); }
    else if (fps > 56 && F.good >= 6) this.shEvery = 2;
    if (fps < 40 && pr > floor) { next = Math.max(floor, pr - (pr > 1 ? 0.25 : 0.15)); F.good = 0; F.downs++; this._fr0 = F.downs; }
    else if (fps > 56) { F.good += F.t; if (F.good >= 8 && pr < max && F.downs < 3) { next = Math.min(max, pr + 0.25); F.good = 0; } }
    else F.good = 0;
    F.n = 0; F.t = 0;
    if (next !== pr) { r.setPixelRatio(next); this.resize(); }
  }
  // see-through style: 'dither' (a soft speckled window), 'hole' (a clean round window), 'ghost', 'xray'
  seeCut() { const m = this.seeMode || 'fade'; SEE.uSeeMode.value = m === 'hole' ? 1 : m === 'fade' ? 2 : 0; return m === 'dither' || m === 'hole' || m === 'fade'; }
  loop() {
    const raw = this.clock.getDelta(), dt = Math.min(0.05, raw);
    this.autoRes(raw);
    this.update(dt);
    if ((this._shF = (this._shF + 1) % (this.shEvery || 2)) === 0 || this.photo) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    if ((this.seeMode || 'fade') === 'fade' && !this.photo && this.seeOn !== false) drawFaded(this.renderer, this.scene, this.camera);
    // see-through modes that draw the hidden character over the obstacle instead of cutting a window
    if (!this.photo && this.seeOn !== false && (this.seeMode === 'ghost' || this.seeMode === 'xray' || this.seeMode === 'color')) drawHidden(this.renderer, this.scene, this.camera, [this.player.vehicle ? this.player.vehicle.g : this.player.mesh, this.pet?.mesh], this.seeMode);
    requestAnimationFrame(() => this.loop());
  }
}

// snowflakes on the start screen, in a layer of their own that clips them: falling past the bottom
// edge they no longer make the screen scrollable (a scrollbar that came and went on computers)
const flakes = document.createElement('div'); flakes.id = 'flakes'; $('#start').prepend(flakes);
// the start card always fits the screen, whatever the phone: no scrolling, scaled down when too tall
function fitStart() {
  const st = $('#start'), card = st && st.querySelector('.card0'); if (!card) return;
  card.style.zoom = 1;
  const cs = getComputedStyle(st), availH = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const availW = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const z = Math.min(1, availH / card.scrollHeight, availW / card.scrollWidth);
  card.style.zoom = z < 0.995 ? z.toFixed(3) : 1;
}
fitStart(); addEventListener('resize', fitStart); document.fonts?.ready.then(fitStart);
new MutationObserver(fitStart).observe($('#start'), { childList: true, subtree: true, characterData: true });
for (let i = 0; i < 26; i++) { const f = document.createElement('div'); f.className = 'flake'; f.textContent = '❄'; Object.assign(f.style, { left: Math.random() * 100 + '%', top: -10 - Math.random() * 100 + 'vh', fontSize: 8 + Math.random() * 14 + 'px', animationDuration: 6 + Math.random() * 8 + 's' }); flakes.appendChild(f); }

// Mobile-only: phones and tablets (touch as the main pointer). Computers get a notice instead of the game.
const UA = navigator.userAgent;
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1)
  || (matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches);
// On a computer the game runs too, for testing: keyboard and mouse stand in for the touch controls.
boot();
if (!IS_MOBILE) {
  document.body.classList.add('pc');
  const KEYS = [['W A S D', '이동'], ['드래그', '시점 돌리기'], ['휠', '확대·축소'], ['Space', '점프'], ['F', '타기·상호작용'], ['E', '눈덩이'], ['X', '눈 부수기'], ['C', '사진']];
  // folded away under one small link: the start screen stays as clean as on a phone, the keys a click away
  $('#go').insertAdjacentHTML('afterend', `<div class="pcHint"><button type="button" class="pcToggle" aria-expanded="false">⌨️ PC 조작법 보기 <i>▾</i></button><div class="keys">${KEYS.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div></div>`);
  { const h = $('.pcHint'), b = h.querySelector('.pcToggle'); b.addEventListener('click', () => { const on = h.classList.toggle('open'); b.setAttribute('aria-expanded', on); b.querySelector('i').textContent = on ? '▴' : '▾'; }); }
  // the key for each on-screen button, shown on its corner
  for (const [id, k] of [['bSnow', 'E'], ['bSmash', 'X'], ['bCam', 'C']]) $('#' + id)?.insertAdjacentHTML('beforeend', `<kbd class="kb" aria-hidden="true">${k}</kbd>`);
  // the same list in the menu, for while playing
  { const tr = document.querySelector('#menuPanel .trow');
    tr?.insertAdjacentHTML('beforeend', '<button id="bKeys" data-l="조작법" class="tag ib" aria-label="PC 조작법" title="PC 조작법">⌨️</button>');
    document.body.insertAdjacentHTML('beforeend', `<div id="keysPanel" class="tag" role="dialog" aria-label="PC 조작법" hidden><button class="x" aria-label="닫기">✕</button><b>PC 조작법</b><div class="keys">${KEYS.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div></div>`);
    const kp = document.getElementById('keysPanel');
    document.getElementById('bKeys').addEventListener('click', () => { kp.hidden = !kp.hidden; document.getElementById('menuPanel').hidden = true; });
    kp.querySelector('.x').onclick = () => { kp.hidden = true; }; }
  // E / X / C press the snowball, smash and camera buttons (C takes the picture once in photo mode)
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    const g = window.__game; if (!g || document.getElementById('start')) return;
    const id = g.photo ? { KeyC: 'pShot' }[e.code] : g.input.enabled ? { KeyE: 'bSnow', KeyX: 'bSmash', KeyC: 'bCam' }[e.code] : null;
    const b = id && document.getElementById(id); if (!b || b.hidden || !b.offsetParent) return;
    e.preventDefault(); b.click(); b.classList.add('press'); setTimeout(() => b.classList.remove('press'), 120);
  });
}

function boot() {
const game = new Game();
window.__game = game; game.music = music;
const goBtn = $('#go');
const loadPct = (pct) => { goBtn.style.setProperty('--p', pct / 100); };
loadPct(2);
game.init((m, pct) => { $('#load').textContent = m; loadPct(pct); }).then(() => {
  $('#load').textContent = '';
  const go = goBtn; go.classList.remove('slow'); go.style.removeProperty('--p'); go.disabled = false; go.textContent = '게임 시작';
  // pressed: the button sinks in for a moment, then the game starts
  go.onclick = () => {
    if (go.classList.contains('pressed')) return;
    go.classList.add('pressed'); initAudio(); game.startMusic();
    setTimeout(() => { $('#start').remove(); game.canvas.focus(); game.startCoach(); }, 140);
  };
  game.loop();
}).catch((e) => { console.error(e); $('#load').textContent = '시작하지 못했어요: ' + e.message; });
}
