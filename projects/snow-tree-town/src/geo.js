// Helpers to build vertex-colored merged geometry from primitive parts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// Normalise any geometry: non-indexed, position+normal+color only.
export function part(geo, color, matrix) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matrix) g.applyMatrix4(matrix);
  if (color !== undefined && color !== null) {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  } else if (!g.attributes.color) {
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  }
  g.morphAttributes = {};
  return g;
}

export function merge(parts) {
  const list = parts.filter(Boolean);
  if (!list.length) return new THREE.BufferGeometry();
  const g = mergeGeometries(list, false);
  g.computeBoundingSphere();
  return g;
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s);
export const sph = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
export const cone = (r, h, s = 10) => new THREE.ConeGeometry(r, h, s);

export function starShape(outer = 0.5, inner = 0.22, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  s.closePath();
  return s;
}

export function starGeo(outer = 0.5, inner = 0.22, depth = 0.14) {
  const g = new THREE.ExtrudeGeometry(starShape(outer, inner), { depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Tube with alternating stripes (candy cane)
export function candyGeo(scale = 1) {
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(0, -0.45 + i * 0.07, 0));
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(new THREE.Vector3(0.14 - Math.cos(a) * 0.14, 0.25 + Math.sin(a) * 0.14, 0)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubular = 48, radial = 8;
  const g = new THREE.TubeGeometry(curve, tubular, 0.055, radial, false);
  g.scale(scale, scale, scale);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  const red = new THREE.Color(0xd8282f), wh = new THREE.Color(0xffffff);
  const uv = g.attributes.uv;
  for (let i = 0; i < n; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const c = Math.floor(u * 16 + v * 2) % 2 ? red : wh;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
