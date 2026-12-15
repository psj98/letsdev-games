// See-through: whatever stands between the camera and the player (a tree, a house, a lamp post, a
// wall of props) gets a soft dithered window cut round the player, so the character never hides.
// It is done in the shaders of the world's solid materials: a fragment inside a circle round the
// player on screen, and nearer to the camera than the player, is dropped in a fine noise pattern
// that thins out toward the circle's edge. Ground (terrain, roads, ice) is never touched.
import * as THREE from 'three';

export const SEE = { uSeeP: { value: new THREE.Vector3() }, uSeeR: { value: 0 } };

export function seeThrough(mat) {
  if (!mat || mat.userData.seeThrough || mat.transparent || !(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial)) return mat;
  mat.userData.seeThrough = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, SEE);
    sh.fragmentShader = 'uniform vec3 uSeeP; uniform float uSeeR;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (uSeeR > 0.0) {
    float sd = length(gl_FragCoord.xy - uSeeP.xy);
    if (sd < uSeeR && vViewPosition.z < uSeeP.z - 0.8) {
      float sa = (1.0 - smoothstep(uSeeR * 0.5, uSeeR, sd)) * smoothstep(0.8, 2.0, uSeeP.z - vViewPosition.z);
      float sn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (sn < sa * 0.88) discard;
    }
  }`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|see';
  mat.needsUpdate = true;
  return mat;
}

// every solid thing already in the scene; flat things lying on the ground (roads, ice, decals) and the
// terrain itself are left alone
export function seeThroughScene(scene, skip = new Set()) {
  const box = new THREE.Box3();
  scene.traverse(o => {
    if (!o.isMesh || skip.has(o) || o.userData.ground) return;
    const g = o.geometry; if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox);
    if (box.max.y - box.min.y < 0.5) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) seeThrough(m);
  });
}

const _v = new THREE.Vector3();
// each frame, after the camera has moved: where the player is on screen, how far, and how big a window
export function updateSeeThrough(renderer, camera, x, y, z, worldR = 1.05, on = true) {
  if (!on) { SEE.uSeeR.value = 0; return; }
  _v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const depth = -_v.z;
  if (depth < 1.5) { SEE.uSeeR.value = 0; return; }
  _v.set(x, y, z).project(camera);
  const W = renderer.domElement.width, H = renderer.domElement.height;
  SEE.uSeeP.value.set((_v.x + 1) / 2 * W, (_v.y + 1) / 2 * H, depth);
  SEE.uSeeR.value = worldR / (depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * (H / 2);
}
