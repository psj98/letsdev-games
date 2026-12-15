// See-through: whatever stands between the camera and the player (a tree, a house, a lamp post, a
// wall of props) gets a soft dithered window cut round the player, so the character never hides.
// It is done in the shaders of the world's solid materials: a fragment inside a circle round the
// player on screen, and nearer to the camera than the player, is dropped in a fine noise pattern
// that thins out toward the circle's edge. Ground (terrain, roads, ice) is never touched.
import * as THREE from 'three';

// uSeeMode: 0 speckled window, 1 clean round window, 2 the obstacle itself turns see-through (two passes)
export const SEE = { uSeeP: { value: new THREE.Vector3() }, uSeeR: { value: 0 }, uSeeHard: { value: 0 }, uSeeMode: { value: 0 }, uSeePass: { value: 0 }, uSeeA: { value: 0.15 }, uSeeM: { value: 0.8 } };
const FADED = [];

export function seeThrough(mat) {
  if (!mat || mat.userData.seeThrough || mat.transparent || !(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial)) return mat;
  mat.userData.seeThrough = true;
  // blending always on (it gives back exactly the opaque look while alpha is 1), so the second pass of
  // the see-through mode can lay the obstacle over the player at part strength
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor; FADED.push(mat);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, SEE);
    sh.fragmentShader = 'uniform vec3 uSeeP; uniform float uSeeR; uniform float uSeeMode; uniform float uSeePass; uniform float uSeeA; uniform float uSeeM;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float seeA = 1.0;
  if (uSeeR > 0.0) {
    float sd = length(gl_FragCoord.xy - uSeeP.xy), near = vViewPosition.z < uSeeP.z - uSeeM ? 1.0 : 0.0;
    float sa = near * (1.0 - smoothstep(uSeeR * 0.5, uSeeR, sd)) * smoothstep(uSeeM, uSeeM + 1.2, uSeeP.z - vViewPosition.z);
    if (uSeeMode < 0.5) { float sn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (sn < sa * 0.88) discard; }
    else if (uSeeMode < 1.5) { if (near > 0.5 && sd < uSeeR * 0.8) discard; } // a clean round window
    else if (uSeePass < 0.5) { if (sa > 0.001) discard; } // first pass: leave the window open...
    else { if (sa <= 0.001) discard; seeA = mix(1.0, uSeeA, sa); } // ...second: fill it with the obstacle, part see-through
  } else if (uSeePass > 0.5) discard;`).replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= seeA;');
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
    let any = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) { seeThrough(m); if (m?.userData.seeThrough) any = true; }
    // only what can fade joins the second pass: anything else (the lamps' additive light pools and
    // beams) would be drawn twice there, a bright square round the player at night
    if (any) o.layers.enable(FADE_LAYER);
  });
}

const FADE_LAYER = 2;
// the see-through mode's second pass: only the obstacles (and the lights), only round the player
let lightsOn = false;
export function drawFaded(renderer, scene, camera) {
  if (SEE.uSeeR.value <= 0) return;
  if (!lightsOn) { lightsOn = true; scene.traverse(o => { if (o.isLight) o.layers.enable(FADE_LAYER); }); }
  const ac = renderer.autoClear, mask = camera.layers.mask, P = SEE.uSeeP.value, R = SEE.uSeeR.value, pr = renderer.getPixelRatio();
  renderer.autoClear = false; camera.layers.set(FADE_LAYER); SEE.uSeePass.value = 1;
  for (const m of FADED) m.depthWrite = false;
  renderer.setScissorTest(true); renderer.setScissor((P.x - R) / pr, (P.y - R) / pr, 2 * R / pr, 2 * R / pr);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  for (const m of FADED) m.depthWrite = true;
  SEE.uSeePass.value = 0; renderer.autoClear = ac; camera.layers.mask = mask;
}
const _v = new THREE.Vector3();
// each frame, after the camera has moved: where the player is on screen, how far, and how big a window
// margin: how much nearer to the camera than the target a surface must be to fade (a vehicle is long,
// so what stands beside or just behind it doesn't count)
export function updateSeeThrough(renderer, camera, x, y, z, worldR = 1.05, on = true, margin = 0.8) {
  SEE.uSeeM.value = margin;
  if (!on) { SEE.uSeeR.value = 0; return; }
  _v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const depth = -_v.z;
  if (depth < 1.5) { SEE.uSeeR.value = 0; return; }
  _v.set(x, y, z).project(camera);
  const W = renderer.domElement.width, H = renderer.domElement.height;
  SEE.uSeeP.value.set((_v.x + 1) / 2 * W, (_v.y + 1) / 2 * H, depth);
  SEE.uSeeR.value = worldR / (depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * (H / 2);
}

// The other way: leave the obstacle as it is and draw the player again on top, only where something
// hides it (depth test 'greater': it passes just where the character is behind what is already drawn).
// ghost: the character in its own colours, faint, as if the obstacle were glass; xray: a bright silhouette
const LAYER = 1;
// stencil: the character marks its own visible pixels (1) in the normal pass, and each hidden pixel is
// drawn once (then marked too): no limb shows through its own body, no part doubles up
const ST = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.GreaterStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
const ghostMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false, ...ST });
const xrayMat = new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.6, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false, ...ST });
// colour: the character's own colours, nearly solid, with a soft bright rim round the edge so it
// reads as a silhouette seen through the obstacle
const colorMat = new THREE.ShaderMaterial({
  vertexColors: true, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, ...ST,
  uniforms: { uRim: { value: 0.7 }, uA: { value: 0.88 } },
  vertexShader: `varying vec3 vC; varying vec3 vN; varying vec3 vV;
    void main() { vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uRim; uniform float uA; varying vec3 vC; varying vec3 vN; varying vec3 vV;
    void main() { float r = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2) * uRim;
      vec3 c = mix(vC * (0.78 + 0.22 * max(dot(normalize(vN), vec3(0.3, 0.8, 0.5)), 0.0)) * 1.05, vec3(1.0, 0.97, 0.9), r);
      gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), uA); }`,
});
export const SEE_COLOR = colorMat.uniforms;
// (first an invisible pass marks where the character is in plain sight: same depth as what is drawn there)
const markMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthFunc: THREE.LessEqualDepth, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
export function drawHidden(renderer, scene, camera, objs, mode) {
  for (const o of objs) o?.traverse(c => c.layers.enable(LAYER));
  const ac = renderer.autoClear, mask = camera.layers.mask, ov = scene.overrideMaterial;
  renderer.autoClear = false; camera.layers.set(LAYER);
  scene.overrideMaterial = markMat; renderer.render(scene, camera);
  scene.overrideMaterial = mode === 'xray' ? xrayMat : mode === 'color' ? colorMat : ghostMat; renderer.render(scene, camera);
  renderer.autoClear = ac; camera.layers.mask = mask; scene.overrideMaterial = ov;
}
