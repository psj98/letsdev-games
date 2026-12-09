// Cheap street-lamp lighting: up to LAMP_MAX lamps (those within 50 m of the player)
// light every lampified material through one shared uniform array, instead of
// dozens of real PointLights.
import * as THREE from 'three';

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const LAMP_MAX = coarse ? 20 : 36;
export const LAMP_RANGE = 20; // metres around the player where street lamps light up
export const LAMP = {
  uLampN: { value: 0 },
  uLampPos: { value: Array.from({ length: LAMP_MAX }, () => new THREE.Vector3()) },
  uLampF: { value: new Float32Array(LAMP_MAX) }, // per-lamp fade, so lamps ease on and off
  uLampCol: { value: new THREE.Color(1.0, 0.72, 0.42) },
  uLampI: { value: 0 },
  uLampR: { value: 15 },
  uFocus: { value: new THREE.Vector2() }, // the player, for things that fade with the lamps (the light pools)
  uRange: { value: 0 },
};

export function lampify(mat) {
  if (!mat || mat.userData.lampified) return mat;
  mat.userData.lampified = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, LAMP);
    sh.fragmentShader = `#define LAMP_MAX ${LAMP_MAX}
uniform int uLampN; uniform vec3 uLampPos[LAMP_MAX]; uniform float uLampF[LAMP_MAX]; uniform vec3 uLampCol; uniform float uLampI; uniform float uLampR;
` + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  {
    vec3 fp = -vViewPosition;
    for (int i = 0; i < LAMP_MAX; i++) {
      if (i >= uLampN) break;
      vec3 d = uLampPos[i] - fp; float dist = length(d);
      float a = clamp(1.0 - dist / uLampR, 0.0, 1.0); a *= a * uLampF[i];
      if (a <= 0.0) continue;
      float ndl = max(dot(normal, d / dist), 0.0);
      reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb) * uLampCol * (uLampI * a * (0.3 + ndl));
    }
  }`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|lamp' + LAMP_MAX;
  return mat;
}

const _v = new THREE.Vector3();
let picked = [], lastPick = 0, lastT = 0;
const rinkFade = new Map(); // rink -> 0..1, how far its floodlights are on
// Call every frame just before rendering. Street lamps light up only within LAMP_RANGE of the
// player, fading out toward its edge. The floodlights over a skating rink (lamps marked virt, with
// their rink) are all on while the player is on that rink, whatever the distance, and go off once
// they leave it. rink: the rink the player is on, or null.
export function updateLamps(lamps, focus, camera, night, rink = null, extra = []) {
  const now = performance.now(), dt = Math.min(0.1, (now - (lastT || now)) / 1000); lastT = now;
  for (const l of lamps) if (l.rink && !rinkFade.has(l.rink)) rinkFade.set(l.rink, 0);
  // a rink's floodlights are on at night whenever the player is on it or within sight of it (so the
  // skaters there are always lit); further off nobody can see them, and they free their slots
  for (const [k, f] of rinkFade) { const on = k === rink || Math.hypot(k.x - focus.x, k.z - focus.z) < k.r + 55;
    rinkFade.set(k, Math.max(0, Math.min(1, f + (on ? 1 : -1) * dt * 2.5))); }
  if (now - lastPick > 250) {
    lastPick = now;
    const R2 = (LAMP_RANGE + 2) ** 2;
    // on the ice its lights come first; otherwise the street lamps round the player first, then the rink's
    const key = ([l, d2]) => l.virt ? (l.rink === rink ? -1e9 : 1e6 + d2) : d2;
    picked = lamps
      .map(l => [l, (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2])
      .filter(([l, d2]) => l.virt ? rinkFade.get(l.rink) > 0 : d2 < R2)
      .sort((a, b) => key(a) - key(b)).slice(0, LAMP_MAX).map(a => a[0]);
  }
  // warm glows that aren't street lamps (the campfire, the plaza tree): first in line when near
  const ex = extra.filter(l => (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2 < 45 * 45);
  const list = ex.length ? ex.concat(picked).slice(0, LAMP_MAX) : picked;
  LAMP.uFocus.value.set(focus.x, focus.z); LAMP.uRange.value = LAMP_RANGE;
  const n = night > 0.03 ? list.length : 0;
  LAMP.uLampN.value = n;
  LAMP.uLampI.value = night * 2.6;
  camera.updateMatrixWorld();
  for (let i = 0; i < n; i++) {
    const l = list[i]; _v.set(l.x, l.y + (l.h ?? 4.4), l.z).applyMatrix4(camera.matrixWorldInverse); LAMP.uLampPos.value[i].copy(_v);
    const d = Math.hypot(l.x - focus.x, l.z - focus.z);
    LAMP.uLampF.value[i] = l.k !== undefined ? l.k : l.virt ? rinkFade.get(l.rink) : 1 - Math.min(1, Math.max(0, (d - LAMP_RANGE * 0.75) / (LAMP_RANGE * 0.25 + 2)));
  }
  return picked;
}
export const rinkLight = (k) => rinkFade.get(k) || 0;

// See-through: when a building, a tree or a lamp post stands between the camera and the player,
// the part of it over the player on screen dissolves away (a soft dithered hole), so the player
// never vanishes behind it. The hole is set each frame from the player's spot on screen.
export const SEE = { uSeeP: { value: new THREE.Vector2(-1e5, -1e5) }, uSeeD: { value: 0 }, uSeeR: { value: 0 }, uOcc: { value: [0, 0, 0, 0] }, uOccA: { value: [0, 0, 0, 0] } };
export function seeThrough(mat) {
  if (!mat || mat.userData.seeThrough) return mat;
  mat.userData.seeThrough = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, SEE);
    sh.vertexShader = 'attribute float bld; varying float vBld;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBld = bld;');
    sh.fragmentShader = 'uniform vec2 uSeeP; uniform float uSeeD; uniform float uSeeR; uniform float uOcc[4]; uniform float uOccA[4]; varying float vBld;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  // a whole building in the way: it turns see-through (a fine even dither, about four fifths clear; the player's own spot is cleared fully below)
  if (vBld > 0.5) {
    float fa = 0.0;
    for (int i = 0; i < 4; i++) if (abs(vBld - uOcc[i]) < 0.5) fa = max(fa, uOccA[i]);
    if (fa > 0.0) {
      const float B4[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
      ivec2 q = ivec2(mod(floor(gl_FragCoord.xy), 4.0));
      float bay = (B4[q.x + q.y * 4] + 0.5) / 16.0;
      if (fa * 0.8 > bay) discard;
    }
  }
  if (uSeeR > 0.0 && -vViewPosition.z < uSeeD) {
    float sd = length(gl_FragCoord.xy - uSeeP);
    float k = (1.0 - smoothstep(uSeeR * 0.55, uSeeR, sd)) * smoothstep(0.0, 2.0, uSeeD - (-vViewPosition.z));
    float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (k > dn) discard;
  }`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|see';
  return mat;
}
