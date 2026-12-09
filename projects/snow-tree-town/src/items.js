import { lampify } from './lamplight.js';
import * as THREE from 'three';
import { MATERIALS, itemGeometry } from './data.js';
import { BOUND } from './world.js';

export const CELL = 15; // world is divided into CELL×CELL m cells
export const MAT_RATIO = 0.36, COIN_RATIO = 0.20; // share of world cells holding a material / coin
const RESPAWN_MAT = 240, RESPAWN_COIN = 150; // seconds

export class Items {
  constructor(scene, world, saved) {
    this.scene = scene; this.world = world;
    // a fresh layout every time the game starts
    const r = Math.random;
    const cells = [];
    const n = Math.floor((BOUND * 2) / CELL);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cells.push([i, j]);
    // shuffle
    for (let i = cells.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [cells[i], cells[k]] = [cells[k], cells[i]]; }
    const totalCells = cells.length;
    // spawn table: branches 1.3 x 1.3 more often than the original table, decorations 20% less (x1.1 -> x0.88);
    // each kind's count changes on its own, the others keep theirs
    const CAT_BOOST = { branch: 1.3 * 1.3, deco: 1.1 * 0.8 };
    const ids = Object.keys(MATERIALS).filter(k => MATERIALS[k].weight > 0);
    const wt = (k) => MATERIALS[k].weight * (CAT_BOOST[MATERIALS[k].cat] || 1);
    // a fixed number of each group on the map; within a group the kinds go by their weights
    const CAT_COUNT = { branch: 60, deco: 60 };
    // some kinds always come in a set number (counted within their group); the rest of the group is drawn by weight
    const FIXED = { star: 2 };
    const pick = (cat) => { if (MATERIALS[cat]) return cat; const ks = ids.filter(k => MATERIALS[k].cat === cat && !FIXED[k]), sum = ks.reduce((a, k) => a + wt(k), 0); let x = r() * sum; for (const k of ks) { x -= wt(k); if (x <= 0) return k; } return ks[0]; };
    const catList = Object.entries(CAT_COUNT).flatMap(([c, n]) => { const fx = Object.entries(FIXED).filter(([k]) => MATERIALS[k].cat === c).flatMap(([k, m]) => Array(m).fill(k)); return [...fx, ...Array(n - fx.length).fill(c)]; });
    for (let i = catList.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [catList[i], catList[k]] = [catList[k], catList[i]]; }
    const nMat = catList.length, nCoin = Math.round(totalCells * COIN_RATIO);
    this.stats = { totalCells, nMat, nCoin };

    // 75% of the materials and of the coins lie within 60% of the radius from the middle,
    // the other 25% out beyond that, all spread out a little from each other
    const R = BOUND - 8, RIN = R * 0.6, placed = [];
    const findSpot = (inner) => {
      for (let tries = 0; tries < 400; tries++) {
        let x, z;
        if (inner) { const a = r() * Math.PI * 2, d = RIN * Math.sqrt(r()); x = Math.cos(a) * d; z = Math.sin(a) * d; }
        else { x = (r() * 2 - 1) * R; z = (r() * 2 - 1) * R; if (Math.hypot(x, z) < RIN) continue; }
        // only where the character can walk to, and not right next to another item
        if (!world.reachable(x, z, 1.0) || !world.awayFromEdge(x, z) || world.nearLandmark(x, z)) continue;
        const gap = tries < 300 ? 5 : 2;
        if (placed.some(q => (q.x - x) ** 2 + (q.z - z) ** 2 < gap * gap)) continue;
        const s = { x, z, y: world.walkHeight(x, z) }; placed.push(s); return s;
      }
      return null;
    };
    this.mats = []; this.coins = [];
    const nIn = (n) => Math.round(n * 0.75);
    for (let i = 0; i < nMat; i++) {
      const s = findSpot(i < nIn(nMat)); if (!s) continue;
      this.mats.push({ ...s, id: pick(catList[i]), on: true, t: 0, ph: r() * 6.28 });
    }
    for (let i = 0; i < nCoin; i++) {
      const s = findSpot(i < nIn(nCoin)); if (!s) continue;
      this.coins.push({ ...s, v: r() < 0.15 ? 5 : r() < 0.4 ? 2 : 1, on: true, t: 0, ph: r() * 6.28 });
    }

    // meshes
    const bubbleMat = new THREE.MeshPhysicalMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false, emissive: 0x6fb8ff, emissiveIntensity: 0.12, side: THREE.FrontSide });
    bubbleMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
        totalEmissiveRadiance += vec3(0.7, 0.88, 1.0) * fr * 0.9;
        diffuseColor.a = mix(diffuseColor.a, 0.55, fr); // a softer rim: a hard opaque edge shimmered and looked broken`)
        // the rim is always a pale icy white: on the side away from the sun the lighting turned it into a dark outline
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.86, 0.94, 1.0), clamp(fr * 1.1, 0.0, 0.9));`);
    };
    this.bubbleMat = bubbleMat;
    this.bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 28, 18), bubbleMat, this.mats.length);
    this.bubbles.renderOrder = 5;
    // rim glow ring under bubbles
    // the item inside glows in its own colours at night
    this.itemMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15, emissive: 0xffffff, emissiveIntensity: 0.06 });
    this.itemMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
    this.itemMat.customProgramCacheKey = () => 'item-glow';
    lampify(this.itemMat);
    this.byType = {};
    for (const id of ids) {
      const list = this.mats.map((m, i) => (m.id === id ? i : -1)).filter(i => i >= 0);
      const mesh = new THREE.InstancedMesh(itemGeometry(id), this.itemMat, Math.max(1, list.length));
      mesh.count = list.length; mesh.castShadow = false;
      this.byType[id] = { mesh, list };
      scene.add(mesh);
    }
    scene.add(this.bubbles);
    const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20); coinGeo.rotateX(Math.PI / 2);
    const coinRim = new THREE.TorusGeometry(0.42, 0.05, 6, 20);
    this.coinMat = lampify(new THREE.MeshStandardMaterial({ color: 0xf6c12f, metalness: 0.7, roughness: 0.25, emissive: 0xb07a00, emissiveIntensity: 0.25 }));
    this.coinMesh = new THREE.InstancedMesh(coinGeo, this.coinMat, this.coins.length);
    this.coinRim = new THREE.InstancedMesh(coinRim, this.coinMat, this.coins.length);
    // coins are small and spin: no shadow (they still sit over a soft blob)
    scene.add(this.coinMesh, this.coinRim);
    // a soft golden halo round every coin, shown at night
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.coins.length * 3), 3));
      this.coinHalo = new THREE.Points(g, new THREE.PointsMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(), color: 0xffc83a, size: 2.4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      this.coinHalo.frustumCulled = false; scene.add(this.coinHalo); }
    this.night = 0;
    // shadow blobs
    const blobTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(60,90,140,0.35)'); gr.addColorStop(1, 'rgba(60,90,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
    const blobGeo = new THREE.PlaneGeometry(1.8, 1.8); blobGeo.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }), this.mats.length);
    scene.add(this.blobs);
    const o = new THREE.Object3D();
    this.mats.forEach((m, i) => { o.position.set(m.x, m.y + 0.05, m.z); o.updateMatrix(); this.blobs.setMatrixAt(i, o.matrix); });

    // pop particles
    this.parts = [];
    const pg = new THREE.BufferGeometry(); this.pN = 300; this.pPos = new Float32Array(this.pN * 3); this.pVel = new Float32Array(this.pN * 3); this.pLife = new Float32Array(this.pN);
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xfff4c0, size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pts.frustumCulled = false; scene.add(this.pts); this.pI = 0;
    this._o = o;
    this.update(0, 0);
  }

  // a tiny sparkle that floats up (no gravity) from a coin at night
  glint(x, y, z) { const i = this.pI; this.pI = (this.pI + 1) % this.pN; this.pPos[i * 3] = x + (Math.random() - 0.5) * 0.6; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6; this.pVel[i * 3] = 0; this.pVel[i * 3 + 1] = 5.2; this.pVel[i * 3 + 2] = 0; this.pLife[i] = 0.55; }
  burst(x, y, z, n = 24) {
    for (let k = 0; k < n; k++) {
      const i = this.pI = (this.pI + 1) % this.pN;
      this.pPos[i * 3] = x; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z;
      const v = new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 3);
      this.pVel[i * 3] = v.x; this.pVel[i * 3 + 1] = Math.abs(v.y) + 2; this.pVel[i * 3 + 2] = v.z; this.pLife[i] = 0.7;
    }
  }

  update(dt, t, collector, radius = 1.9, onMat, onCoin) {
    const o = this._o, now = Date.now() / 1000;
    // respawn
    for (const m of this.mats) if (!m.on && now - m.t > RESPAWN_MAT) m.on = true;
    for (const m of this.coins) if (!m.on && now - m.t > RESPAWN_COIN) m.on = true;
    // pickup
    if (collector) {
      // a vehicle collects along its whole length (several points), a person from one point
      const r2 = radius * radius, cy = collector.y, pts = collector.pts || [collector];
      const near = (m) => pts.some(p => (m.x - p.x) ** 2 + (m.z - p.z) ** 2 < r2);
      this.mats.forEach((m, i) => {
        if (!m.on) return;
        if (near(m) && Math.abs(m.y + 1.2 - cy - 0.8) < 3) { m.on = false; m.t = now; this.burst(m.x, m.y + 1.2, m.z, 30); onMat?.(m, i); }
      });
      this.coins.forEach((m, i) => {
        if (!m.on) return;
        if (near(m) && Math.abs(m.y + 1 - cy - 0.8) < 3) { m.on = false; m.t = now; this.burst(m.x, m.y + 1, m.z, 14); onCoin?.(m, i); }
      });
    }
    // photo mode: bubbles standing between the camera and the character step aside
    const C = this.clearSeg, inShot = (m) => {
      if (!C) return false;
      const vx = C.bx - C.ax, vz = C.bz - C.az, L2 = vx * vx + vz * vz || 1;
      const q = Math.max(0, Math.min(1, ((m.x - C.ax) * vx + (m.z - C.az) * vz) / L2));
      return Math.hypot(m.x - (C.ax + vx * q), m.z - (C.az + vz * q)) < 1.4;
    };
    // bubbles + inner items
    this.mats.forEach((m, i) => {
      const bob = Math.sin(t * 1.6 + m.ph) * 0.22;
      o.position.set(m.x, m.y + 1.25 + bob, m.z); o.rotation.set(0, 0, 0);
      const s = m.on && !inShot(m) ? 1 + Math.sin(t * 2.3 + m.ph) * 0.03 : 0;
      o.scale.set(s, s * (1 + Math.sin(t * 3 + m.ph) * 0.02), s); o.updateMatrix(); this.bubbles.setMatrixAt(i, o.matrix);
    });
    for (const id in this.byType) {
      const { mesh, list } = this.byType[id];
      list.forEach((mi, k) => {
        const m = this.mats[mi], bob = Math.sin(t * 1.6 + m.ph) * 0.22;
        o.position.set(m.x, m.y + 1.25 + bob, m.z); o.rotation.set(0.15, t * 0.9 + m.ph, 0); o.scale.setScalar(m.on && !inShot(m) ? 0.95 : 0); o.updateMatrix(); mesh.setMatrixAt(k, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.mats.forEach((m, i) => { o.position.set(m.x, m.y + 0.06, m.z); o.rotation.set(0, 0, 0); o.scale.setScalar(m.on && !inShot(m) ? 1 : 0); o.updateMatrix(); this.blobs.setMatrixAt(i, o.matrix); });
    this.blobs.instanceMatrix.needsUpdate = true;
    this.bubbles.instanceMatrix.needsUpdate = true;
    this.coins.forEach((m, i) => {
      o.position.set(m.x, m.y + 1.0 + Math.sin(t * 2 + m.ph) * 0.15, m.z); o.rotation.set(0, t * 2.5 + m.ph, 0);
      const s = m.on ? (m.v === 5 ? 1.35 : m.v === 2 ? 1.12 : 1) : 0; o.scale.setScalar(s); o.updateMatrix();
      this.coinMesh.setMatrixAt(i, o.matrix); this.coinRim.setMatrixAt(i, o.matrix);
    });
    this.coinMesh.instanceMatrix.needsUpdate = true; this.coinRim.instanceMatrix.needsUpdate = true;
    // night: coins glow gold and twinkle now and then
    { const hp = this.coinHalo.geometry.attributes.position;
      this.coins.forEach((m, i) => hp.setXYZ(i, m.x, m.on ? m.y + 1.0 + Math.sin(t * 2 + m.ph) * 0.15 : -999, m.z)); hp.needsUpdate = true;
      const n = this.night; this.coinHalo.material.opacity = n * (0.55 + Math.sin(t * 3.1) * 0.08);
      this.coinMat.emissiveIntensity = 0.25 + n * (0.9 + Math.sin(t * 4) * 0.15);
      this.itemMat.emissiveIntensity = 0.06 + n * 0.55;
      if (n > 0.3 && collector && Math.random() < dt * 6) { const near = this.coins.filter(m => m.on && Math.abs(m.x - collector.x) < 30 && Math.abs(m.z - collector.z) < 30); const m = near[Math.floor(Math.random() * near.length)]; if (m) this.glint(m.x, m.y + 1.2, m.z); } }
    // particles
    for (let i = 0; i < this.pN; i++) {
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -999; continue; }
      this.pLife[i] -= dt; this.pVel[i * 3 + 1] -= 9 * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt; this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt; this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
    }
    this.pts.geometry.attributes.position.needsUpdate = true;
  }

  saveState() {
    return {
      mats: this.mats.map((m, i) => (m.on ? null : [i, Math.round(m.t)])).filter(Boolean),
      coins: this.coins.map((m, i) => (m.on ? null : [i, Math.round(m.t)])).filter(Boolean),
    };
  }
}
