// Ring-buffered ground decals (footprints, tyre tracks) that fade out after `life` seconds.
import * as THREE from 'three';

function tex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export const footTex = () => tex(64, 128, (g, w, h) => {
  g.fillStyle = 'rgba(70,95,130,0.75)';
  g.beginPath(); g.ellipse(w / 2, h * 0.33, w * 0.3, h * 0.27, 0, 0, Math.PI * 2); g.fill(); // sole
  g.beginPath(); g.ellipse(w / 2, h * 0.78, w * 0.22, h * 0.16, 0, 0, Math.PI * 2); g.fill(); // heel
  g.fillStyle = 'rgba(40,60,95,0.55)';
  for (let i = 0; i < 4; i++) g.fillRect(w * 0.28, h * (0.14 + i * 0.1), w * 0.44, h * 0.035);
});
// a paw: a round pad and four toes
export const pawTex = () => tex(64, 64, (g, w, h) => {
  g.fillStyle = 'rgba(70,95,130,0.75)';
  g.beginPath(); g.ellipse(w / 2, h * 0.66, w * 0.22, h * 0.19, 0, 0, Math.PI * 2); g.fill();
  for (const [x, y] of [[0.24, 0.36], [0.41, 0.22], [0.59, 0.22], [0.76, 0.36]]) { g.beginPath(); g.ellipse(w * x, h * y, w * 0.09, h * 0.11, 0, 0, Math.PI * 2); g.fill(); }
});
export const tyreTex = () => tex(32, 64, (g, w, h) => {
  g.fillStyle = 'rgba(70,90,120,0.6)'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(40,55,85,0.6)';
  for (let y = 0; y < h; y += 8) { g.fillRect(2, y, w * 0.4, 4); g.fillRect(w * 0.55, y + 4, w * 0.4, 4); }
  g.clearRect(0, 0, 2, h); g.clearRect(w - 2, 0, 2, h);
});

// the band a rolling snowball presses into the snow: packed smooth in the middle, soft at the edges
export const rollTex = () => tex(64, 64, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(120,145,180,0)'); gr.addColorStop(0.18, 'rgba(120,145,180,0.38)'); gr.addColorStop(0.5, 'rgba(150,172,200,0.3)');
  gr.addColorStop(0.82, 'rgba(120,145,180,0.38)'); gr.addColorStop(1, 'rgba(120,145,180,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.18)'; for (let y = 0; y < h; y += 16) g.fillRect(w * 0.22, y, w * 0.56, 5);
});

export class Decals {
  constructor(scene, texture, max, life = 20) {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.birth = new Float32Array(max).fill(-1e6);
    this.attr = new THREE.InstancedBufferAttribute(this.birth, 1); this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aBirth', this.attr);
    this.uTime = { value: 0 };
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, color: 0xffffff });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uTime;
      sh.vertexShader = `attribute float aBirth; uniform float uTime; varying float vFade;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float age = uTime - aBirth; vFade = 1.0 - smoothstep(${(life - 5).toFixed(1)}, ${life.toFixed(1)}, age);
        if (age < 0.0) vFade = 0.0;`);
      sh.fragmentShader = `varying float vFade;\n` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.a *= vFade;`);
    };
    mat.customProgramCacheKey = () => 'decal' + life;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, zero);
    scene.add(this.mesh);
    this.max = max; this.i = 0; this.life = life;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._n = new THREE.Vector3(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
  }
  // place a decal at x,z (height from world) facing heading h, size w×l, tilted to the ground
  add(world, x, z, h, w, l, time) {
    const y = world.walkHeight(x, z);
    const e = 0.6;
    const nx = world.walkHeight(x - e, z) - world.walkHeight(x + e, z), nz = world.walkHeight(x, z - e) - world.walkHeight(x, z + e);
    this._n.set(nx, 2 * e, nz).normalize();
    this._q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this._n);
    this._q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h);
    this._q.multiply(this._q2);
    this._m.compose(this._p.set(x, y + 0.035, z), this._q, this._s.set(w, 1, l));
    const i = this.i; this.i = (this.i + 1) % this.max;
    this.mesh.setMatrixAt(i, this._m); this.mesh.instanceMatrix.needsUpdate = true;
    this.birth[i] = time; this.attr.needsUpdate = true;
  }
  update(time) { this.uTime.value = time; }
}
