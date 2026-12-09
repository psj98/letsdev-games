import * as THREE from 'three';
import { part, merge, T, box, cyl, sph } from './geo.js';
import { lampify } from './lamplight.js';

// Gift boxes hidden around the map (new spots every start). Walk up to one and open it
// for 2-4 surprises: decorations and clothes that never appear in the world otherwise.
const COLORS = [[0xd8322f, 0xf2c14e], [0x2f8f5a, 0xf2f5fa], [0x3f7fb0, 0xf2c14e], [0x7a4fb0, 0xf27aa8], [0xf2c14e, 0xd8322f]];

function boxGeo(c, rib) {
  const P = [];
  P.push(part(box(1.1, 0.85, 1.1), c, T(0, 0.425, 0)));
  P.push(part(box(1.13, 0.86, 0.2), rib, T(0, 0.425, 0)), part(box(0.2, 0.86, 1.13), rib, T(0, 0.425, 0)));
  return merge(P);
}
function lidGeo(c, rib) {
  const P = [];
  P.push(part(box(1.24, 0.22, 1.24), c, T(0, 0.11, 0)));
  P.push(part(box(1.26, 0.23, 0.2), rib, T(0, 0.11, 0)), part(box(0.2, 0.23, 1.26), rib, T(0, 0.11, 0)));
  P.push(part(new THREE.TorusGeometry(0.17, 0.06, 6, 12), rib, T(-0.15, 0.36, 0, 0, 0, 0.7)));
  P.push(part(new THREE.TorusGeometry(0.17, 0.06, 6, 12), rib, T(0.15, 0.36, 0, 0, 0, -0.7)));
  P.push(part(sph(0.08, 8, 6), rib, T(0, 0.27, 0)));
  return merge(P);
}

export class Gifts {
  constructor(scene, world, count = 10, avoid = []) {
    this.scene = scene; this.world = world; this.list = [];
    // the box and its ribbon glow in their own colours at night
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.05 });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
    mat.customProgramCacheKey = () => 'gift-glow'; lampify(mat); this.mat = mat;
    // sparkles drifting up from every unopened box at night
    const sparkTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    this.sparkMat = new THREE.PointsMaterial({ map: sparkTex, color: 0xffe28a, size: 0.42, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    // a soft golden glow ring so boxes stand out in the snow
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(255,220,120,0.75)'); gr.addColorStop(1, 'rgba(255,220,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glowGeo = new THREE.PlaneGeometry(3.2, 3.2); glowGeo.rotateX(-Math.PI / 2);
    const spots = [...avoid];
    for (let i = 0; i < count; i++) {
      // spread evenly from the middle to the edge: pick the distance from the centre uniformly
      // (picking x, z uniformly put most boxes far out, where there is more ground)
      let s = null;
      for (const gap of [30, 22, 14]) {
        for (let k = 0; k < 600 && !s; k++) {
          const ring = (i + Math.random()) / count, r = 14 + ring * (world.bound - 24), a = Math.random() * Math.PI * 2;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          if (!world.reachable(x, z, 1.8) || !world.awayFromEdge(x, z) || world.onPlaza(x, z) || world.roadDist(x, z) < 5.5) continue;
          if (spots.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap)) continue;
          s = { x, z, y: world.walkHeight(x, z) };
        }
        if (s) break;
      }
      if (!s) s = world.randomSpot({ clear: 1.8, avoid: spots, gap: 14 });
      if (!s) continue;
      spots.push(s);
      const [c, rib] = COLORS[i % COLORS.length];
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.rotation.y = Math.random() * Math.PI * 2;
      const base = new THREE.Mesh(boxGeo(c, rib), mat); base.castShadow = true;
      const lid = new THREE.Mesh(lidGeo(c, rib), mat); lid.position.y = 0.84; lid.castShadow = true;
      const glow = new THREE.Mesh(glowGeo, glowMat); glow.position.y = 0.04;
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3));
      const spark = new THREE.Points(sg, this.sparkMat); spark.frustumCulled = false; spark.userData.st = Array.from({ length: 10 }, (_, k) => ({ t: k * 0.3, a: Math.random() * 6.28, r: 0.3 + Math.random() * 0.6 }));
      g.add(base, lid, glow); scene.add(g); scene.add(spark); spark.position.set(s.x, s.y, s.z); this._sp = this._sp || []; this._sp.push(spark);
      const col = world.addCircle(s.x, s.z, 0.75);
      this.list.push({ x: s.x, z: s.z, y: s.y, g, lid, glow, col, spark, found: false, open: 0, ph: Math.random() * 6 });
    }
  }
  nearest(x, z, max = 2.6) {
    let best = null, bd = max;
    for (const b of this.list) { if (b.found) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  open(b) {
    if (b.found) return false;
    b.found = true; b.open = 0.0001;
    this.world.removeCollider(b.col);
    return true;
  }
  get left() { return this.list.filter(b => !b.found).length; }
  update(dt, t, night = 0) {
    this.mat.emissiveIntensity = 0.05 + night * 0.6; this.sparkMat.opacity = night * 0.95;
    for (const b of this.list) {
      if (b.found) b.spark.visible = false;
      else if (night > 0.05) { const p = b.spark.geometry.attributes.position; b.spark.userData.st.forEach((e, k) => { e.t += dt; if (e.t > 3) { e.t = 0; e.a = Math.random() * 6.28; e.r = 0.3 + Math.random() * 0.6; } p.setXYZ(k, Math.cos(e.a + e.t * 0.8) * e.r, 0.5 + e.t * 1.0, Math.sin(e.a + e.t * 0.8) * e.r); }); p.needsUpdate = true; }
      if (!b.found) { b.g.children[0].position.y = 0; b.lid.position.y = 0.84 + Math.max(0, Math.sin(t * 3 + b.ph)) * 0.05; b.glow.material.opacity = 1; b.glow.scale.setScalar(1 + night * 0.15); b.g.rotation.y += dt * 0.15; continue; }
      if (b.open <= 0 || b.open > 2) continue;
      b.open += dt;
      const k = b.open;
      b.lid.position.y = 0.84 + k * 3.2 - k * k * 2.2; b.lid.rotation.x = k * 2.4; b.lid.position.z = k * 0.8;
      const s = Math.max(0, 1 - Math.max(0, k - 1.1) / 0.6); b.g.scale.setScalar(s || 0.0001);
      if (b.open > 1.7) { b.g.visible = false; b.open = 3; }
    }
  }
}
