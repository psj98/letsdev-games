import { clamp } from './noise.js';

// Push a circle (x,z,r) out of an oriented box {x,z,h,hw,hl}. Returns [x,z] or null.
export function pushOutBox(x, z, r, b) {
  const fx = Math.sin(b.h), fz = Math.cos(b.h), rx = Math.cos(b.h), rz = -Math.sin(b.h);
  const dx = x - b.x, dz = z - b.z;
  const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
  const cx = clamp(lx, -b.hw, b.hw), cz = clamp(lz, -b.hl, b.hl);
  const ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
  if (d >= r) return null;
  let nlx, nlz;
  if (d > 1e-5) { nlx = cx + ex / d * r; nlz = cz + ez / d * r; }
  else { // centre inside the box: leave by the nearest side
    const px = b.hw - Math.abs(lx), pz = b.hl - Math.abs(lz);
    if (px < pz) { nlx = Math.sign(lx || 1) * (b.hw + r); nlz = lz; } else { nlx = lx; nlz = Math.sign(lz || 1) * (b.hl + r); }
  }
  return [b.x + nlx * rx + nlz * fx, b.z + nlx * rz + nlz * fz];
}

// distance from a point to an oriented box (0 inside)
export function boxDist(x, z, b) {
  const fx = Math.sin(b.h), fz = Math.cos(b.h), rx = Math.cos(b.h), rz = -Math.sin(b.h);
  const dx = x - b.x, dz = z - b.z;
  const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hw), Math.max(0, Math.abs(lz) - b.hl));
}
