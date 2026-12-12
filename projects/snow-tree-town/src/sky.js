import * as THREE from 'three';
import { smoothstep, clamp, lerp } from './noise.js';

const C = (h) => new THREE.Color(h);
const PAL = {
  night: { top: C(0x060a1c), hor: C(0x3a5088), fog: C(0x2a3a66), sun: C(0x9fb4ff), hemiS: C(0x34487e), hemiG: C(0x242c46) },
  dusk:  { top: C(0x34407a), hor: C(0xf0a070), fog: C(0xb08a8a), sun: C(0xffa46a), hemiS: C(0x8a8ac0), hemiG: C(0x6a5a60) },
  day:   { top: C(0x7fb2e2), hor: C(0xe4edf5), fog: C(0xd9e4ee), sun: C(0xfff1dc), hemiS: C(0xcfe2ff), hemiG: C(0xb8b0a0) },
};

export class Sky {
  constructor(scene, renderer, quality) {
    this.scene = scene; this.q = quality;
    // The sky follows the real local clock, but only changes once per hour:
    // when the hour ticks over it eases to the new hour's light over a few seconds.
    this.override = null; // debug: force an hour
    this.shownH = null;
    const geo = new THREE.SphereGeometry(900, 32, 16);
    this.uni = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, glow: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow; varying vec3 vP;
        void main(){ float h = clamp(vP.y*1.4+0.08,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.7));
          float s = max(dot(normalize(vP), normalize(sunDir)),0.0); c += sunCol*pow(s,24.0)*glow*0.6 + sunCol*pow(s,600.0)*glow*1.5;
          gl_FragColor = vec4(c,1.0);
#include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(geo, mat); this.dome.renderOrder = -10; scene.add(this.dome);

    // stars
    const sg = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.05) v.y = Math.abs(v.y) + 0.05; v.normalize().multiplyScalar(850); sp.push(v.x, v.y, v.z); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat); scene.add(this.stars);
    // moon
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(18, 20, 12), new THREE.MeshBasicMaterial({ color: 0xf4f1e0, fog: false, transparent: true }));
    scene.add(this.moon);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    const ss = quality.low && !quality.hq ? 1024 : 2048; this.sun.shadow.mapSize.set(ss, ss);
    const sc = this.sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; // shadows only round the player sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xdde6ee, 60, 420);

    this.buildAurora();
    this.buildSnow();
    this.night = 0;
  }

  // the northern lights on clear nights: a few slow, folded curtains of green fading up to violet,
  // far beyond the mountains (which hide their lower edge)
  buildAurora() {
    this.auroraU = { time: { value: 0 }, k: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.auroraU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform float time; uniform float k; varying vec2 vUv;
        void main(){ float x = vUv.x, h = vUv.y;
          float wave = sin(x*17.0 + time*0.3 + sin(x*5.3 - time*0.17)*2.2)*0.5 + 0.5;
          float rays = pow(sin(x*150.0 + sin(x*23.0 + time*0.45)*3.0)*0.5 + 0.5, 2.0)*0.55 + 0.45;
          float y = h - 0.22*wave;
          float a = smoothstep(0.0, 0.06, y) * exp(-max(y,0.0)*3.2);
          a *= smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x) * rays * (0.5 + 0.5*wave) * k;
          vec3 c = mix(vec3(0.25, 1.0, 0.6), vec3(0.65, 0.35, 1.0), smoothstep(0.15, 0.75, y));
          gl_FragColor = vec4(c, a);
        }`,
    });
    this.aurora = new THREE.Group();
    // [centre angle, width, radius, base height, height] (not evenly spread round the sky)
    for (const [a, w, r, y0, h] of [[-1.35, 1.3, 640, 150, 320], [-0.3, 0.95, 700, 200, 280], [2.5, 0.75, 680, 170, 260]]) {
      const g = new THREE.CylinderGeometry(r, r, h, 64, 1, true, a - w / 2, w);
      const m = new THREE.Mesh(g, mat); m.position.y = y0 + h / 2; m.renderOrder = -9; this.aurora.add(m);
    }
    this.aurora.visible = false; this.scene.add(this.aurora);
  }

  buildSnow() {
    const n = this.q.low ? 2200 : 5000; this.snowN = n; this.snowR = 55;
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3); this.snowV = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 2 * this.snowR; p[i * 3 + 1] = Math.random() * 40; p[i * 3 + 2] = (Math.random() - 0.5) * 2 * this.snowR; this.snowV[i] = 1.2 + Math.random() * 1.6; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    this.snowMat = new THREE.PointsMaterial({ map: tex, size: 0.28, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.95 });
    this.snow = new THREE.Points(g, this.snowMat); this.snow.frustumCulled = false; this.scene.add(this.snow);
    this.snowOrigin = new THREE.Vector3();
  }

  // Day and night are switched with the menu's moon/sun button; every visit starts in daylight.
  get isDay() { return this.targetHour() === 13; }
  setDay(day) { this.override = day ? 13 : 22; }
  targetHour() {
    if (this.override == null) this.override = 13;
    return this.override;
  }
  hours(dt = 0) {
    const tgt = this.targetHour();
    if (this.shownH == null) this.shownH = tgt;
    let diff = ((tgt - this.shownH) % 24 + 24) % 24; if (diff > 12) diff -= 24;
    const step = dt * 6; // a switch fades through dusk in about 1.5 s
    this.shownH = Math.abs(diff) <= step ? tgt : (this.shownH + Math.sign(diff) * step + 24) % 24;
    return this.shownH;
  }

  update(dt, t, focus) {
    const h = this.hours(dt); this.h = h;
    // winter day: sunrise ~7:30, sunset ~17:30
    const rise = 6.6, set = 17.6;
    let elev; // degrees
    if (h >= rise && h <= set) elev = Math.sin(Math.PI * (h - rise) / (set - rise)) * 34;
    else { const nlen = 24 - (set - rise); const hn = (h - set + 24) % 24; elev = -Math.sin(Math.PI * hn / nlen) * 40; }
    const day = smoothstep(-5, 9, elev);
    const dusk = (1 - smoothstep(4, 18, Math.abs(elev))) * (h > 12 ? 1 : 0.85);
    this.night = 1 - smoothstep(-6, 4, elev);
    const az = ((h - 12) / 24) * Math.PI * 2; // sun moves east→west
    const e = THREE.MathUtils.degToRad(Math.max(elev, -10));
    const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e) * 0.6 - 0.4).normalize();
    const moonDir = new THREE.Vector3(-sunDir.x, Math.max(0.35, -sunDir.y), -sunDir.z * 0.5 + 0.3).normalize();

    const mix = (k) => { const c = PAL.night[k].clone().lerp(PAL.day[k], day); return c.lerp(PAL.dusk[k], dusk * 0.75); };
    this.uni.top.value.copy(mix('top')); this.uni.hor.value.copy(mix('hor'));
    this.uni.sunDir.value.copy(day > 0.02 ? sunDir : moonDir); this.uni.sunCol.value.copy(day > 0.02 ? mix('sun') : C(0x8090c0)); this.uni.glow.value = day > 0.02 ? 1 : 0.4;
    this.scene.fog.color.copy(mix('fog'));
    // at night the fog comes in a little closer, so the far snowy mountains sit in a soft moonlit
    // haze that stands out from the darker sky above instead of fading into black
    this.scene.fog.near = lerp(60, 30, this.night); this.scene.fog.far = lerp(420, 250, this.night);
    this.hemi.color.copy(mix('hemiS')); this.hemi.groundColor.copy(mix('hemiG'));
    this.hemi.intensity = lerp(0.72, 1.05, day) + dusk * 0.45;
    const lightDir = day > 0.15 ? sunDir : moonDir;
    this.sun.color.copy(day > 0.15 ? mix('sun') : C(0x9fb4ff));
    this.sun.intensity = day > 0.15 ? lerp(0.4, 2.0, smoothstep(0.15, 0.7, day)) : 0.5 * (1 - day / 0.15) + 0.05;
    this.sun.position.copy(focus).addScaledVector(lightDir, 120);
    this.sun.target.position.copy(focus);
    // snap shadow cam to texels to reduce swimming
    this.starMat.opacity = this.night * 0.9;
    this.moon.position.copy(focus).addScaledVector(moonDir, 780);
    this.moon.material.opacity = this.night;
    this.moon.visible = this.night > 0.02;
    this.dome.position.copy(focus); this.stars.position.copy(focus);
    { const k = smoothstep(0.45, 0.95, this.night); this.aurora.visible = k > 0.01; this.auroraU.k.value = k * 1.25; this.auroraU.time.value = t; this.aurora.position.set(focus.x, 0, focus.z); }
    this.snowMat.color.setScalar(lerp(0.75, 1, day));

    // snow particles
    const p = this.snow.geometry.attributes.position.array, R = this.snowR;
    this.snow.position.set(focus.x, 0, focus.z);
    const wind = Math.sin(t * 0.2) * 0.8;
    for (let i = 0; i < this.snowN; i++) {
      let y = p[i * 3 + 1] - this.snowV[i] * dt;
      p[i * 3] += (wind + Math.sin(t * 1.3 + i) * 0.4) * dt;
      if (y < focus.y - 6) y += 40;
      p[i * 3 + 1] = y;
      // keep within box relative to focus (wrap x/z as focus moves)
      let x = p[i * 3], z = p[i * 3 + 2];
      if (x > R) x -= 2 * R; if (x < -R) x += 2 * R; if (z > R) z -= 2 * R; if (z < -R) z += 2 * R;
      p[i * 3] = x; p[i * 3 + 2] = z;
    }
    // shift particles opposite to focus movement so they appear world-fixed
    if (this.lastFocus) {
      const dx = focus.x - this.lastFocus.x, dz = focus.z - this.lastFocus.z;
      if (Math.abs(dx) + Math.abs(dz) > 0) for (let i = 0; i < this.snowN; i++) { p[i * 3] -= dx; p[i * 3 + 2] -= dz; }
    } else this.lastFocus = new THREE.Vector3();
    this.lastFocus.copy(focus);
    this.snow.geometry.attributes.position.needsUpdate = true;
    this.snowBaseY = focus.y;
    for (let i = 0; i < this.snowN; i++) { if (p[i * 3 + 1] > focus.y + 34) p[i * 3 + 1] -= 40; }
    return { h, night: this.night, day };
  }
}
