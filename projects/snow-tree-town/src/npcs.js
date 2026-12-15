import * as THREE from 'three';
import { buildCharacter, animateCharacter, gazeAt, OUTFITS, wearSkates, SKATE_LIFT } from './player.js';
import { part, merge, T, box, sph, cone, cyl } from './geo.js';
import { lampify } from './lamplight.js';
import { buildAnimal, animateAnimal, happyFace } from './pets.js';
import { buildFish } from './fishart.js';

// Villagers: they stroll around near their spot in the village, stop to chat when you
// talk to them, and wave back when you wave.

const NAMES = ['민지', '도윤', '하은', '지호', '서연', '준우', '수아', '예준', '할머니 순자', '할아버지 덕배', '빵집 사장님', '우체부 철수', '꼬마 다온', '목도리 아저씨'];

// the people fishing at the ice holes, and what they say
const ANGLER_NAMES = ['낚시꾼 영수', '얼음낚시 할아버지', '빙어 소녀 하린'];
const ANGLER_TALKS = [
  ['오늘은 입질이 좋네요', '빙어가 벌써 세 마리째예요!'],
  ['쉿… 물고기가 놀라요', '찌가 쏙 들어가면 바로 당겨야 해요'],
  ['밤에 오로라가 뜨면', '황금 빙어가 잘 잡힌대요'],
  ['어제는 장화만 두 개 낚았어요…', '오늘은 꼭 송어를 잡을 거예요'],
  ['옆에 빈 의자 있어요', '같이 낚시해요!'],
  ['달빛 송어 본 적 있어요?', '밤에만 올라온다던데…'],
];
const ANGLER_FISH = ['smelt', 'smelt', 'smelt', 'trout', 'trout', 'salmon', 'rainbow'];

// each entry is a little conversation: one line per tap
const TALKS = [
  ['안녕! 오늘 눈 진짜 많이 왔지?', '아침에 눈 치우느라 팔이 아파 죽겠어.'],
  ['광장 트리 봤어? 올해는 누가 만들지 궁금하다.'],
  ['눈사람한테 손 흔들어 봐. 걔네 은근 반응 좋아.'],
  ['핫초코 마시러 가는 길이야. 마시멜로 세 개 넣을 거야.', '…네 개 넣을까?'],
  ['눈사람이 제일 싫어하는 계절이 뭔지 알아?', '여름! 녹아버리거든. 하하.'],
  ['루돌프 코가 왜 빨간지 알아?', '추워서래. 나도 지금 코 빨개.'],
  ['어제 썰매 타다가 눈더미에 처박혔어.', '얼굴에 눈 도장 찍힌 거 아직 남았나?'],
  ['선물 상자 찾았어? 숲 쪽에 하나 있다던데…', '아, 나도 잘 몰라. 소문이야 소문.'],
  ['요즘 장갑을 한 짝씩 자꾸 잃어버려.', '집에 장갑 오른쪽만 일곱 개야.'],
  ['산타 할아버지 실제로 본 적 있어?', '난 작년에 굴뚝에서 소리 들었어. 진짜야!'],
  ['호수 얼음 위에서는 조심해. 펜스 밖으로 나가면 안 돼!'],
  ['오늘 저녁은 뭐 먹지…', '어묵탕? 붕어빵? 둘 다?'],
  ['붕어빵은 머리부터 먹어, 꼬리부터 먹어?', '난 배부터 먹어. 팥이 제일 많거든.'],
  ['차 타고 다닐 땐 천천히! 마을 안은 아이들이 많아.'],
  ['겨울엔 이불 밖이 위험해.', '근데 나왔네? 대단하다.'],
  ['눈 오는 날엔 소리가 조용해지는 거 알아?', '눈이 소리를 먹는대. 신기하지.'],
  ['내 목도리 어때? 할머니가 떠 주셨어.'],
  ['펭귄이 왜 여기 없는지 알아?', '남극에 있어서! …재미없었지? 미안.'],
  ['캐롤 들리지? 이 노래만 나오면 신나.'],
  ['트리 장식 모으고 있구나? 반짝이는 거 보면 꼭 주워!'],
  ['나 오늘 눈사람 만들었는데 코를 당근 대신 귤로 했어.', '좀 동글동글해졌어.'],
  ['산책하기 딱 좋은 날씨야. 춥긴 하지만.'],
  ['겨울잠 자는 곰이 부러워.', '나도 3월까지 자고 싶다…'],
  ['고드름 먹으면 안 돼! 어릴 때 엄청 혼났어.'],
  ['크리스마스에 뭐 받고 싶어?', '난 따뜻한 양말! 어른이 되면 양말이 좋아져.'],
  ['스케이트 신고 넘어지는 게 무서워서 아직 못 타.', '…펭귄처럼 걸으면 된다던데.'],
];

const PET_NAMES = { dog: ['콩이', '보리', '초코', '뭉치', '두부', '해피', '탄이'], cat: ['나비', '치즈', '모모', '까망이', '루루', '호떡'], fox: ['단풍이', '호두', '여름이'], turtle: ['꼬북이', '느림보', '엉금이'] };
// where the lead clips on: [distance ahead of the middle, height]
const LEAD_AT = { dog: [0.33, 0.4], cat: [0.28, 0.36], fox: [0.29, 0.39], turtle: [0.25, 0.17] };
const PET_TALKS = [
  ['우리 {n} 귀엽지? 산책 나오면 신나서 난리야.'],
  ['{n}가 눈만 보면 뛰어들어. 집에 가면 목욕시켜야 해…'],
  ['{n} 옷 어때? 춥다고 입혀 줬는데 마음에 드나 봐.', '…아닌가? 표정이 좀 시큰둥하네.'],
  ['{n}랑 매일 이 길을 걸어. 오늘은 눈이 많아서 더 좋아해.'],
  ['쓰다듬어 줘도 돼! {n}는 사람을 엄청 좋아하거든.'],
];

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// little dogs and cats, sometimes in a sweater, scarf or hat
const PET_FUR = { dog: [0xc8935a, 0xf2e6d4, 0x5a4232, 0x2a2a2e, 0xe0b878], cat: [0xf0a050, 0x9aa0a8, 0x2a2a2e, 0xf4efe6, 0xc89a6a] };
const PET_CLOTH = [0xd8322f, 0x2f8f5a, 0x3f7fb0, 0xf2c14e, 0x7a4fb0];
let petMat = null;
function buildPet(kind) {
  petMat ||= lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const fur = pick(PET_FUR[kind]), dark = new THREE.Color(fur).multiplyScalar(0.7).getHex();
  const dog = kind === 'dog', L = dog ? 0.62 : 0.52, Hh = dog ? 0.3 : 0.26;
  const outfit = pick([null, null, 'sweater', 'scarf', 'hat', 'sweater']), oc = pick(PET_CLOTH);
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = dog ? 0.34 : 0.3; root.add(body);
  const bp = [part(box(0.3, Hh, L), fur, T(0, 0, 0))];
  if (outfit === 'sweater') { bp.push(part(box(0.33, Hh * 0.8 + 0.02, L * 0.62), oc, T(0, 0.02, 0.04))); bp.push(part(box(0.335, 0.05, L * 0.62), 0xffffff, T(0, 0.08, 0.04))); }
  // head
  const hz = L / 2 + 0.12, hy = 0.16;
  bp.push(part(box(dog ? 0.28 : 0.26, 0.26, 0.26), fur, T(0, hy, hz)));
  if (dog) {
    bp.push(part(box(0.15, 0.12, 0.14), dark === fur ? 0xe8d8c0 : 0xf2e6d4, T(0, hy - 0.05, hz + 0.18)), part(sph(0.035, 6, 4), 0x1a1a1a, T(0, hy - 0.01, hz + 0.25)));
    for (const s of [-1, 1]) bp.push(part(box(0.07, 0.17, 0.1), dark, T(s * 0.16, hy + 0.02, hz - 0.02, 0, 0, s * 0.25)));
  } else {
    bp.push(part(box(0.12, 0.08, 0.06), 0xf6efe6, T(0, hy - 0.07, hz + 0.14)), part(sph(0.022, 5, 4), 0xf08aa0, T(0, hy - 0.04, hz + 0.17)));
    for (const s of [-1, 1]) bp.push(part(cone(0.06, 0.13, 4), fur, T(s * 0.08, hy + 0.18, hz - 0.02, 0, Math.PI / 4, 0)), part(box(0.012, 0.012, 0.12), 0xdddddd, T(s * 0.1, hy - 0.06, hz + 0.15, 0, s * 0.4, 0)));
  }
  for (const s of [-1, 1]) bp.push(part(sph(0.03, 6, 4), 0x1a1a1a, T(s * 0.07, hy + 0.05, hz + 0.13)));
  if (outfit === 'scarf' || outfit === 'sweater') bp.push(part(box(0.3, 0.07, 0.08), outfit === 'scarf' ? oc : 0xffffff, T(0, hy - 0.1, hz - 0.12)));
  else bp.push(part(box(0.3, 0.05, 0.07), 0xd8322f, T(0, hy - 0.1, hz - 0.12))); // collar
  if (outfit === 'scarf') bp.push(part(box(0.07, 0.16, 0.04), oc, T(0.09, hy - 0.2, hz - 0.08)));
  if (outfit === 'hat') { bp.push(part(cone(0.1, 0.2, 10), oc, T(0.03, hy + 0.25, hz - 0.02, -0.2, 0, 0.2)), part(cyl(0.11, 0.11, 0.04, 10), 0xffffff, T(0, hy + 0.15, hz - 0.02)), part(sph(0.035, 6, 4), 0xffffff, T(0.07, hy + 0.35, hz - 0.05))); }
  body.add(new THREE.Mesh(merge(bp), petMat));
  const happy = happyFace(0.07, hy + 0.05, hz + 0.13, 0.03, fur); body.add(happy);
  // tail and legs move
  const tail = new THREE.Group(); tail.position.set(0, Hh * 0.35, -L / 2); body.add(tail);
  tail.add(new THREE.Mesh(merge([part(box(0.06, 0.06, dog ? 0.22 : 0.32), dog ? fur : dark, T(0, 0.04, -(dog ? 0.11 : 0.16), dog ? -0.7 : -1.1, 0, 0))]), petMat));
  const legs = [];
  for (const [x, z] of [[-0.1, L / 2 - 0.08], [0.1, L / 2 - 0.08], [-0.1, -L / 2 + 0.08], [0.1, -L / 2 + 0.08]]) {
    const g = new THREE.Group(); g.position.set(x, -Hh / 2 + 0.02, z);
    g.add(new THREE.Mesh(merge([part(box(0.08, 0.22, 0.08), fur, T(0, -0.1, 0)), part(box(0.085, 0.05, 0.1), dark, T(0, -0.2, 0.01))]), petMat));
    body.add(g); legs.push(g);
  }
  root.userData = { body, tail, legs, phase: 0, happy };
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return root;
}
const randomLook = () => {
  const look = {};
  for (const slot of Object.keys(OUTFITS)) if (slot !== 'pet') look[slot] = pick(OUTFITS[slot].items.filter(i => !i.hidden)).id;
  return look;
};

// skaters and villagers wear a material of their own that glows softly in its own colours at night,
// so they stand out in the dark away from the lamps
let skaterMat = null;
function skaterMaterial() {
  if (skaterMat) return skaterMat;
  skaterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0xffffff, emissiveIntensity: 0 });
  skaterMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
  skaterMat.customProgramCacheKey = () => 'skater-glow';
  return lampify(skaterMat);
}
export function setSkaterNight(n) { if (skaterMat) skaterMat.emissiveIntensity = n * 0.4; }

// skaters gliding round the frozen lake, each on its own wobbly loop
export class Skaters {
  constructor(scene, rink, n) {
    this.rink = rink; this.list = [];
    for (let i = 0; i < n; i++) {
      const mesh = buildCharacter(randomLook()); mesh.scale.setScalar(0.95); wearSkates(mesh, true); scene.add(mesh);
      mesh.traverse(o => { if (o.isMesh && o.material && o.material.vertexColors) o.material = skaterMaterial(); });
      this.list.push({ mesh, a: i / n * Math.PI * 2 + Math.random(), rr: rink.r * (0.42 + Math.random() * 0.26), w: 0.17 + Math.random() * 0.09, ph: Math.random() * 6, x: rink.x, z: rink.z, heading: 0, tt: 0, go: 1, delay: 0, waveT: 0, greet: false });
    }
  }
  // the player waved: skaters close by glide to a stop, turn round and wave back
  waveAt(x, z, r) {
    let k = 0;
    for (const s of this.list) if (Math.hypot(s.x - x, s.z - z) < r) { s.greet = true; s.delay = 0.5 + k * 0.15; s.waveT = 2.6; k++; }
    return k;
  }
  // pp: the player's position; waving: is the player still waving (they stop greeting once it ends or the player moves)
  update(dt, t, pp, waving) {
    const k = this.rink;
    for (const s of this.list) {
      if (s.greet && !waving && s.delay <= 0) s.greet = false;
      // ease to a stop while greeting, and back up to speed afterwards
      s.go += ((s.greet ? 0 : 1) - s.go) * Math.min(1, dt * (s.greet ? 3 : 1.2));
      s.a += s.w * dt * s.go; s.tt += dt * s.go;
      const r = s.rr + Math.sin(s.tt * 0.35 + s.ph) * 2.5, x = k.x + Math.cos(s.a) * r, z = k.z + Math.sin(s.a) * r;
      const dx = x - s.x, dz = z - s.z, speed = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
      if (s.greet && pp) s.heading += angDiff(Math.atan2(pp.x - x, pp.z - z), s.heading) * Math.min(1, dt * 6);
      else if (speed > 0.01) s.heading += angDiff(Math.atan2(dx, dz), s.heading) * Math.min(1, dt * 8);
      s.x = x; s.z = z;
      if (s.delay > 0) s.delay -= dt; else if (s.waveT > 0) { s.waveT -= dt; if (s.waveT <= 0) s.greet = false; }
      s.mesh.userData.wave = s.greet && s.delay <= 0 ? Math.max(0, s.waveT) : 0;
      s.mesh.position.set(x, k.y + SKATE_LIFT * 0.95, z); s.mesh.rotation.y = s.heading;
      animateCharacter(s.mesh, t, Math.min(speed, 6), s.go < 0.15 ? 'walk' : 'skate');
    }
  }
  pushOut(x, z, rad) {
    for (const s of this.list) { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), m = rad + 0.45; if (d < m && d > 1e-4) { x = s.x + dx / d * m; z = s.z + dz / d * m; } }
    return [x, z];
  }
}

export class Villagers {
  constructor(scene, world, count = 8, avoid = []) {
    this.scene = scene; this.world = world; this.list = [];
    const W = world, names = [...NAMES].sort(() => Math.random() - 0.5), talks = [...TALKS].sort(() => Math.random() - 0.5);
    const taken = [...avoid], petKinds = ['dog', 'fox', 'cat', 'turtle'].sort(() => Math.random() - 0.5);
    for (let i = 0; i < count; i++) {
      let spot = null;
      for (let k = 0; k < 400 && !spot; k++) {
        const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 46, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (W.reachable(x, z, 1.4) && !taken.some(o => Math.hypot(o.x - x, o.z - z) < 12)) spot = { x, z };
      }
      if (!spot) continue;
      taken.push(spot);
      const mesh = buildCharacter(randomLook()); mesh.scale.setScalar(0.95);
      mesh.traverse(o => { if (o.isMesh && o.material && o.material.vertexColors) o.material = skaterMaterial(); }); // glows softly at night, like the skaters
      scene.add(mesh);
      const npc = { mesh, name: names[i % names.length], home: { ...spot }, x: spot.x, z: spot.z, heading: Math.random() * Math.PI * 2,
        target: null, idle: 1 + Math.random() * 3, speed: 0, talk: talks[i % talks.length], line: -1, talkT: 0, waveT: 0, delay: 0 };
      mesh.position.set(spot.x, W.walkHeight(spot.x, spot.z), spot.z);
      // about half of them are out walking a dog or a cat on a lead
      if (i < Math.ceil(count / 2)) {
        // a dog, a fox, a cat and a turtle, in random order (dogs and cats sometimes dressed up)
        const kind = petKinds[(petKinds.k = (petKinds.k ?? -1) + 1) % petKinds.length], pm = kind === 'dog' || kind === 'cat' ? buildPet(kind) : buildAnimal(kind); scene.add(pm);
        const pool = PET_NAMES[kind].filter(nm => !this.list.some(o => o.pet?.name === nm));
        const pet = { kind, mesh: pm, name: pick(pool.length ? pool : PET_NAMES[kind]), x: spot.x + 1, z: spot.z, heading: npc.heading, speed: 0, sniff: 0, sx: 0, sz: 0 };
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
        pet.lead = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: pick([0xd8322f, 0x3f7fb0, 0x2f8f5a, 0x222222]) })); pet.lead.frustumCulled = false; scene.add(pet.lead);
        npc.pet = pet; npc.roam = kind === 'turtle' ? 7 : 15; npc.slowWalk = kind === 'turtle';
        npc.talk = PET_TALKS[Math.floor(Math.random() * PET_TALKS.length)].map(l => l.replace(/\{n\}/g, pet.name));
      }
      this.list.push(npc);
    }
    if (W.pond) this.addAnglers(3);
    // speech bubble, one shared element
    this.bubble = document.createElement('div'); this.bubble.id = 'npcBubble';
    this.bubble.innerHTML = '<b></b><span></span>';
    document.body.appendChild(this.bubble);
    this.active = null;
  }

  // a few villagers sit fishing at holes spread over the lake (picked at random, kept well apart),
  // each with a rod, a bobber, and now and then a fish pulled up
  addAnglers(n) {
    const W = this.world, holes = [...W.pond.holes].sort(() => Math.random() - 0.5), got = [];
    for (const h of holes) { if (got.length >= n) break; if (got.every(o => Math.hypot(o.x - h.x, o.z - h.z) > 12)) got.push(h); }
    const names = [...ANGLER_NAMES].sort(() => Math.random() - 0.5), talks = [...ANGLER_TALKS].sort(() => Math.random() - 0.5);
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    got.forEach((h, i) => {
      const b = W.benches.find(o => o.fish === h); if (!b) return;
      b.taken = true; // the player can't sit on an occupied stool
      const mesh = buildCharacter(randomLook()); mesh.scale.setScalar(0.95);
      mesh.traverse(o => { if (o.isMesh && o.material && o.material.vertexColors) o.material = skaterMaterial(); });
      this.scene.add(mesh);
      const x = b.x + Math.sin(b.rot) * 0.03, z = b.z + Math.cos(b.rot) * 0.03;
      mesh.position.set(x, b.y, z); mesh.rotation.y = b.rot;
      W.addCircle(b.x, b.z, 0.34);
      // rod, line and bobber, like the player's
      const rod = new THREE.Group(), add = (g, c, px, py, pz) => { const m = new THREE.Mesh(g, M(c)); m.position.set(px, py, pz); rod.add(m); return m; };
      add(new THREE.CylinderGeometry(0.011, 0.026, 1.45, 6), 0x5a3a22, 0, 0.62, 0);
      add(new THREE.CylinderGeometry(0.042, 0.042, 0.3, 8), 0x2b2b2b, 0, 0, 0);
      const tip = new THREE.Object3D(); tip.position.y = 1.34; rod.add(tip);
      const u = mesh.userData; u.armR.add(rod); rod.position.set(0, -0.47, 0.06); rod.rotation.x = 1.9;
      const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x2a3644 }));
      line.frustumCulled = false;
      const bob = new THREE.Group();
      const bt = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0xe8322a)); bob.add(bt);
      const bb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M(0xffffff)); bob.add(bb);
      const fish = new THREE.Group(); fish.visible = false;
      this.scene.add(line, bob, fish);
      this.list.push({ mesh, angler: { hole: h, bench: b, rod, tip, line, bob, fish, models: {}, phase: 'wait', t: Math.random() * 6, next: 6 + Math.random() * 12, nib: 1 + Math.random() * 2 },
        name: names[i % names.length], home: { x, z }, x, z, heading: b.rot, target: null, idle: 0, speed: 0, talk: talks[i % talks.length], line: -1, talkT: 0, waveT: 0, delay: 0 });
    });
  }
  updateAngler(n, dt, t, pp, fr) {
    const A = n.angler, h = A.hole, u = n.mesh.userData, pd = Math.hypot(pp.x - n.x, pp.z - n.z);
    if (n.talkT > 0) { n.talkT -= dt; if (pd > 7) n.talkT = 0; }
    { const sh = pd < 34; if (n.sh !== sh) { n.sh = sh; n.mesh.traverse(o => { if (o.isMesh) o.castShadow = sh; }); } }
    if (pd > 70) return; // too far to see the bobber: leave them as they are
    // a way off, or out of view: moved only four times a second (in bigger steps)
    if (pd > 30 || fr && (fr.s.center.set(n.x, h.y + 1, n.z), !fr.f.intersectsSphere(fr.s))) { A.acc = (A.acc || 0) + dt; if (A.acc < 0.25) return; dt = A.acc; }
    A.acc = 0;
    A.t += dt;
    animateCharacter(n.mesh, t, 0, 'sit');
    const tug = A.phase === 'bite' ? Math.sin(t * 28) * 0.07 : A.phase === 'reel' ? -0.5 * Math.sin(Math.min(1, A.t / 0.5) * Math.PI) : A.phase === 'show' ? -0.35 : A.phase === 'cast' ? 0.5 * Math.sin(Math.min(1, A.t / 0.45) * Math.PI) : 0;
    u.armR.rotation.x = -0.95 + tug; u.armR.rotation.z = 0.05;
    u.armL.rotation.x = -0.85 + tug * 0.6; u.armL.rotation.z = 0.32;
    u.head.rotation.x = A.phase === 'show' ? -0.1 : 0.28;
    // talking: look up at the player instead of the hole
    if (n.talkT > 0) { u.head.rotation.x = -0.05; u.head.rotation.y = Math.max(-0.9, Math.min(0.9, angDiff(Math.atan2(pp.x - n.x, pp.z - n.z), n.heading))); }
    n.mesh.updateMatrixWorld(true);
    const tip = A.tip.getWorldPosition(this._tv || (this._tv = new THREE.Vector3())), water = h.y + 0.03;
    let bx = h.x, by = water, bz = h.z, fishOn = false;
    if (A.phase === 'wait') {
      by = water + Math.sin(t * 2.4 + n.x) * 0.012;
      if (A.t > A.nib && A.t < A.nib + 0.25) by -= 0.03;
      if (A.t > A.nib + 0.25) A.nib += 1.2 + Math.random() * 2;
      if (A.t > A.next) { A.t = 0; if (Math.random() < 0.65) A.phase = 'bite'; else { A.next = 4 + Math.random() * 8; A.nib = 1; } }
    } else if (A.phase === 'bite') {
      by = water - 0.08 + Math.sin(t * 30) * 0.03; bx += Math.sin(t * 17) * 0.05;
      if (A.t > 0.7) { A.t = 0; A.phase = 'reel';
        const id = ANGLER_FISH[Math.floor(Math.random() * ANGLER_FISH.length)];
        for (const c of A.fish.children) c.visible = false;
        if (!A.models[id]) { A.models[id] = buildFish(id); A.fish.add(A.models[id]); }
        A.models[id].visible = true; A.fish.scale.setScalar(id === 'smelt' ? 0.8 : 1 + Math.random() * 0.2); }
    } else if (A.phase === 'reel' || A.phase === 'show') {
      const k = A.phase === 'show' ? 1 : Math.min(1, A.t / 0.6), e = k * k * (3 - 2 * k);
      bx = h.x + (tip.x - h.x) * e; bz = h.z + (tip.z - h.z) * e; by = water + (tip.y - 0.55 - water) * e + Math.sin(k * Math.PI) * 0.3;
      fishOn = true;
      if (A.phase === 'reel' && A.t > 0.6) { A.phase = 'show'; A.t = 0; }
      else if (A.phase === 'show' && A.t > 1.8) { A.phase = 'cast'; A.t = 0; }
    } else if (A.phase === 'cast') {
      const k = Math.min(1, A.t / 0.5);
      bx = tip.x + (h.x - tip.x) * k; bz = tip.z + (h.z - tip.z) * k; by = tip.y - 0.45 + (water - tip.y + 0.45) * k + Math.sin(k * Math.PI) * 0.5;
      if (k >= 1) { A.phase = 'wait'; A.t = 0; A.next = 7 + Math.random() * 14; A.nib = 1 + Math.random(); }
    }
    A.bob.visible = !fishOn; A.fish.visible = fishOn;
    A.bob.position.set(bx, by, bz);
    if (fishOn) { A.fish.position.set(bx, by - 0.2, bz); A.fish.rotation.set(0, t * 2, Math.sin(t * 14) * 0.35 * (A.phase === 'reel' ? 1 : Math.max(0, 1 - A.t / 1.2))); }
    const lp = A.line.geometry.attributes.position; lp.setXYZ(0, tip.x, tip.y, tip.z); lp.setXYZ(1, bx, by + 0.05, bz); lp.needsUpdate = true;
  }

  nearest(x, z, max = 2.6) {
    let best = null, bd = max;
    for (const n of this.list) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  // talk: each tap shows the next line; after the last one a fresh conversation is picked
  talk(n, px, pz) {
    n.line++;
    if (n.line >= n.talk.length) {
      const pool = n.pet && Math.random() < 0.5 ? PET_TALKS.map(c => c.map(l => l.replace(/\{n\}/g, n.pet.name))) : TALKS;
      let t; do t = pick(pool); while (t[0] === n.talk[0] && pool.length > 1); n.talk = t; n.line = 0;
    }
    n.talkT = 4.5 + n.talk[n.line].length * 0.05; n.target = null; n.speed = 0;
    if (!n.angler) n.heading = Math.atan2(px - n.x, pz - n.z);
    this.active = n;
    this.bubble.querySelector('b').textContent = n.name;
    this.bubble.querySelector('span').textContent = n.talk[n.line];
    this.bubble.classList.add('on');
    return n.line < n.talk.length - 1; // more to say?
  }

  // the player walked off mid-conversation: the bubble goes at once
  hush() {
    const a = this.active; if (!a) return;
    a.talkT = 0; this.active = null; this.bubble.classList.remove('on');
  }

  // photo mode: villagers near the player stop and look into the camera (and their pets too)
  cameraLook(on, x, z, r) {
    let k = 0;
    for (const n of this.list) {
      if (on && Math.hypot(n.x - x, n.z - z) < r) { n.camLook = true; n.target = null; n.speed = 0; k++; }
      else n.camLook = false;
    }
    return k;
  }

  // the pet on a lead closest to (x, z), within max
  nearestPet(x, z, max = 2.4) {
    let best = null, bd = max;
    for (const n of this.list) if (n.pet) { const d = Math.hypot(n.pet.x - x, n.pet.z - z); if (d < bd) { bd = d; best = n.pet; } }
    return best;
  }

  // the player jumped mid-wave: everyone waving back stops
  stopWave() { for (const n of this.list) { n.waveT = 0; n.delay = 0; } }

  // the player waved: villagers close by turn round and wave back
  waveAt(x, z, r) {
    let k = 0;
    for (const n of this.list) if (Math.hypot(n.x - x, n.z - z) < r) { n.delay = 0.3 + k * 0.15; n.waveT = 2.6; n.target = null; n.speed = 0; n.face = Math.atan2(x - n.x, z - n.z); k++; }
    return k;
  }

  update(dt0, t, player, vehicles, camera) {
    const W = this.world, pp = player.vehicle ? player.vehicle.center : player.pos;
    this.cam = camera.position;
    // villagers far away and out of view are moved only a few times a second (in bigger steps):
    // nobody can see them, and the ones in view or near the player stay smooth
    const fr = this._fr || (this._fr = { f: new THREE.Frustum(), m: new THREE.Matrix4(), s: new THREE.Sphere(new THREE.Vector3(), 2.2) });
    fr.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.f.setFromProjectionMatrix(fr.m);
    for (const n of this.list) {
      if (n.angler) { this.updateAngler(n, dt0, t, pp, fr); continue; }
      const pd = Math.hypot(pp.x - n.x, pp.z - n.z);
      let far = false;
      if (pd > 40 && n.talkT <= 0 && !n.camLook) { fr.s.center.set(n.x, n.mesh.position.y + 1, n.z); far = pd > 120 || !fr.f.intersectsSphere(fr.s); }
      if (far) { n.acc = (n.acc || 0) + dt0; if (n.acc < 0.2) continue; }
      // shadows only for the villagers (and their pets) near the player, where the shadow map reaches
      { const sh = pd < 34; if (n.sh !== sh) { n.sh = sh; n.mesh.traverse(o => { if (o.isMesh) o.castShadow = sh; }); n.pet?.mesh.traverse(o => { if (o.isMesh) o.castShadow = sh; }); } }
      const dt = far ? Math.min(0.3, n.acc) : dt0; n.acc = 0;
      // waving back: turn to look at the player for the whole wave
      if (n.delay > 0 || n.waveT > 0) n.heading += angDiff(Math.atan2(pp.x - n.x, pp.z - n.z), n.heading) * Math.min(1, dt * 8);
      if (n.delay > 0) n.delay -= dt;
      else if (n.waveT > 0) n.waveT -= dt;
      const talking = n.talkT > 0, petting = n.pet && n.pet.patT > 0;
      // someone is stroking their pet: stand still and watch, smiling
      if (petting) { n.target = null; n.heading += angDiff(Math.atan2(pp.x - n.x, pp.z - n.z), n.heading) * Math.min(1, dt * 4); }
      else if (talking) { n.talkT -= dt; n.heading += angDiff(Math.atan2(pp.x - n.x, pp.z - n.z), n.heading) * Math.min(1, dt * 6); if (Math.hypot(pp.x - n.x, pp.z - n.z) > 7) n.talkT = 0; }
      else if (n.camLook) { const c = camera.position; n.heading += angDiff(Math.atan2(c.x - n.x, c.z - n.z), n.heading) * Math.min(1, dt * 6); n.target = null; }
      else if (n.waveT <= 0 && n.delay <= 0) {
        if (!n.target) {
          n.idle -= dt;
          if (n.idle <= 0) {
            // stroll to a spot near home with a clear straight path
            for (let k = 0; k < 12; k++) {
              const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * (n.roam || 9), x = n.home.x + Math.cos(a) * r, z = n.home.z + Math.sin(a) * r;
              if (!W.reachable(x, z, 0.9)) continue;
              let ok = true; const L = Math.hypot(x - n.x, z - n.z);
              for (let s = 0.8; s < L; s += 0.8) { const q = s / L; if (W.blocked(n.x + (x - n.x) * q, n.z + (z - n.z) * q, 0.5)) { ok = false; break; } }
              if (ok) { n.target = { x, z }; break; }
            }
            n.idle = n.pet ? 1 + Math.random() * 2.5 : 2 + Math.random() * 5;
          }
        } else {
          const dx = n.target.x - n.x, dz = n.target.z - n.z, d = Math.hypot(dx, dz);
          if (d < 0.3) { n.target = null; }
          else {
            n.heading += angDiff(Math.atan2(dx, dz), n.heading) * Math.min(1, dt * 6);
            // wait politely if someone or something is in the way
            const ahead = { x: n.x + Math.sin(n.heading) * 1.1, z: n.z + Math.cos(n.heading) * 1.1 };
            const busy = Math.hypot(pp.x - ahead.x, pp.z - ahead.z) < 1.2 || vehicles.some(v => v.distanceTo(ahead.x, ahead.z) < 1.2);
            n.speed = busy ? 0 : Math.min(n.slowWalk ? 0.55 : 1.5, d * 2);
            const nx = n.x + Math.sin(n.heading) * n.speed * dt, nz = n.z + Math.cos(n.heading) * n.speed * dt;
            if (W.blocked(nx, nz, 0.4)) n.target = null; else { n.x = nx; n.z = nz; }
          }
        }
      }
      if (!n.target || talking || petting) n.speed = Math.max(0, n.speed - dt * 6);
      // a moving vehicle nudges them aside instead of driving through
      for (const v of vehicles) { if (Math.abs(v.speed) < 0.3) continue; const d = v.distanceTo(n.x, n.z); if (d < 0.9) { const c = v.center, a = Math.atan2(n.x - c.x, n.z - c.z), nx = n.x + Math.sin(a) * 0.15, nz = n.z + Math.cos(a) * 0.15; if (!W.blocked(nx, nz, 0.4)) { n.x = nx; n.z = nz; } } }
      n.mesh.position.set(n.x, W.walkHeight(n.x, n.z), n.z); n.mesh.rotation.y = n.heading;
      n.mesh.userData.wave = n.delay > 0 ? 0 : Math.max(0, n.waveT);
      animateCharacter(n.mesh, t, n.speed, 'walk');
      if (n.camLook) gazeAt(n.mesh, n.heading, camera.position); else n.mesh.userData.head.rotation.x = 0;
      if (n.pet) this.updatePet(n, dt, t, pp);
    }
    // bubble follows the head of whoever is talking
    const a = this.active, b = this.bubble;
    if (a && a.talkT > 0) {
      const v = new THREE.Vector3(a.x, a.mesh.position.y + 2.5, a.z).project(camera);
      if (v.z < 1) { b.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; b.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; b.classList.add('on'); }
      else b.classList.remove('on');
    } else { b.classList.remove('on'); this.active = null; }
  }

  // the pet trots after its owner on the lead, sniffing around while the owner stands still
  updatePet(n, dt, t, pp) {
    const p = n.pet, W = this.world;
    const side = n.heading + Math.PI * 0.75;
    let tx = n.x + Math.sin(side) * 1.3, tz = n.z + Math.cos(side) * 1.3;
    if (n.speed < 0.2) { p.sniff -= dt; if (p.sniff <= 0) { const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 1.2; p.sx = n.x + Math.sin(a) * r; p.sz = n.z + Math.cos(a) * r; p.sniff = 1.5 + Math.random() * 2.5; } tx = p.sx; tz = p.sz; }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const want = d < 0.25 ? 0 : Math.min(n.speed * 1.4 + (p.kind === 'turtle' ? 0.2 : 0.9), d * 2.2);
    p.speed += (want - p.speed) * Math.min(1, dt * 6);
    if (d > 0.05) p.heading += angDiff(Math.atan2(dx, dz), p.heading) * Math.min(1, dt * 8);
    const nx = p.x + Math.sin(p.heading) * p.speed * dt, nz = p.z + Math.cos(p.heading) * p.speed * dt;
    if (!W.blocked(nx, nz, 0.25)) { p.x = nx; p.z = nz; }
    // never further than the lead allows
    const lx = p.x - n.x, lz = p.z - n.z, ld = Math.hypot(lx, lz); if (ld > 2.4) { p.x = n.x + lx / ld * 2.4; p.z = n.z + lz / ld * 2.4; }
    const near = Math.hypot(pp.x - p.x, pp.z - p.z) < 3, greet = n.waveT > 0 || n.delay > 0, patted = p.patT > 0;
    if (patted) { p.patT -= dt; p.speed = 0; p.sniff = 2; p.sx = p.x; p.sz = p.z; p.heading += angDiff(Math.atan2(pp.x - p.x, pp.z - p.z), p.heading) * Math.min(1, dt * 6); }
    else if (greet) { p.speed *= Math.max(0, 1 - dt * 8); p.sniff = 2; p.sx = p.x; p.sz = p.z; }
    if (n.camLook && this.cam) { p.speed *= Math.max(0, 1 - dt * 8); p.sniff = 2; p.sx = p.x; p.sz = p.z; p.heading += angDiff(Math.atan2(this.cam.x - p.x, this.cam.z - p.z), p.heading) * Math.min(1, dt * 5); }
    else if (!patted && (greet || (near && n.speed < 0.2 && p.speed < 0.3))) p.heading += angDiff(Math.atan2(pp.x - p.x, pp.z - p.z), p.heading) * Math.min(1, dt * 4);
    const gy = W.walkHeight(p.x, p.z);
    p.mesh.position.set(p.x, gy, p.z); p.mesh.rotation.y = p.heading;
    animateAnimal(p.mesh, dt, t, p.speed, near || n.waveT > 0 || patted, patted);
    // lead: from the owner's hand to the collar, sagging a little
    const ha = n.heading - Math.PI / 2, hx = n.x + Math.sin(ha) * 0.42, hz = n.z + Math.cos(ha) * 0.42, hy = n.mesh.position.y + 0.75;
    const [cz, ly] = LEAD_AT[p.kind] || LEAD_AT.dog, cx2 = p.x + Math.sin(p.heading) * cz, cz2 = p.z + Math.cos(p.heading) * cz, cy = gy + ly;
    const a = p.lead.geometry.attributes.position, L = Math.hypot(cx2 - hx, cz2 - hz);
    for (let k = 0; k <= 8; k++) { const q = k / 8; a.setXYZ(k, hx + (cx2 - hx) * q, hy + (cy - hy) * q - Math.sin(q * Math.PI) * Math.max(0.05, 0.35 - L * 0.12), hz + (cz2 - hz) * q); }
    a.needsUpdate = true;
  }

  // keep the player from walking through villagers and their pets
  pushOut(x, z, r) {
    const push = (cx, cz, rr) => { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), m = r + rr; if (d < m && d > 1e-4) { x = cx + dx / d * m; z = cz + dz / d * m; } };
    for (const n of this.list) { push(n.x, n.z, 0.35); if (n.pet) push(n.pet.x, n.pet.z, 0.3); }
    return [x, z];
  }
}

function angDiff(a, b) { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
