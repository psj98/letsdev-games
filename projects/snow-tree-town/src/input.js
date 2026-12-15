// Touch input for phones, plus keyboard and mouse so the game can be tried on a computer
export class Input {
  constructor(canvas) {
    this.move = { x: 0, y: 0 };      // joystick vector (x right, y forward)
    this.jump = false; this.actionPressed = false;
    this.camYawDelta = 0; this.camPitchDelta = 0; this.zoomDelta = 0;
    this.enabled = true;
    this.touch = true;
    this.key = { x: 0, y: 0 };
    this.setupTouch(canvas);
    this.setupDesktop(canvas);
    this.setupMultiTap();
  }

  setupTouch(canvas) {
    const joy = document.getElementById('joy'), knob = document.getElementById('joyKnob');
    let jId = null, jx = 0, jy = 0, cam = null, pinch = null;
    const touches = new Map();
    const R = 52;
    let jT = 0, jMoved = false;
    const stopJoy = () => { jId = null; this.move.x = this.move.y = 0; joy.classList.remove('on'); };
    canvas.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        touches.set(t.identifier, { x: t.clientX, y: t.clientY });
        // the joystick only starts in the lower-left corner (left 45%, bottom 40% of the screen)
        if (t.clientX < innerWidth * 0.45 && t.clientY > innerHeight * 0.6 && jId === null && touches.size === 1) {
          jId = t.identifier; jx = t.clientX; jy = t.clientY; jT = performance.now(); jMoved = false;
          joy.style.left = jx + 'px'; joy.style.top = jy + 'px'; joy.classList.add('on');
          knob.style.transform = 'translate(-50%,-50%)';
        } else if (cam === null && !pinch) cam = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
      // two fingers down together = pinch zoom: a joystick that just started (and has not moved) is
      // cancelled so the character does not walk off while zooming
      if (touches.size === 2 && (jId === null || (!jMoved && performance.now() - jT < 450))) {
        if (jId !== null) stopJoy();
        cam = null;
        const [a, b] = [...touches.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); this.zoomDelta += (pinch - d) * 0.02; pinch = d;
        e.preventDefault(); return;
      }
      for (const t of e.changedTouches) {
        if (t.identifier === jId) {
          let dx = t.clientX - jx, dy = t.clientY - jy; const d = Math.hypot(dx, dy);
          if (d > 8) jMoved = true;
          if (d > R) { dx = dx / d * R; dy = dy / d * R; }
          knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          this.move.x = dx / R; this.move.y = -dy / R;
        } else if (cam && t.identifier === cam.id) {
          this.camYawDelta -= (t.clientX - cam.x) * 0.008; this.camPitchDelta += (t.clientY - cam.y) * 0.006; cam.x = t.clientX; cam.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        touches.delete(t.identifier);
        if (t.identifier === jId) stopJoy();
        if (cam && t.identifier === cam.id) cam = null;
      }
      if (touches.size < 2) pinch = null;
    };
    canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);

    const hold = (id, on, off) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('down'); on(); });
      const up = () => { el.classList.remove('down'); off?.(); };
      el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
    };
    hold('btnJump', () => (this.jump = true));
    // tapping the prompt in the middle does the same as the action button
    const pr = document.getElementById('prompt');
    // (its little animal badge, when there is one, strokes the animal instead)
    if (pr) pr.addEventListener('pointerdown', (e) => { if (!pr.classList.contains('tap')) return; e.preventDefault(); e.stopPropagation();
      if (e.target.closest?.('.badge')) { this.onSecond?.(); return; }
      pr.classList.add('press'); this.actionPressed = true; });
    if (pr) for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) pr.addEventListener(ev, () => pr.classList.remove('press'));
    // the second bubble (stroking a villager's animal) and the speech bubble mid-conversation
    const p2 = document.getElementById('prompt2');
    if (p2) { p2.addEventListener('pointerdown', (e) => { if (!p2.classList.contains('tap')) return; e.preventDefault(); e.stopPropagation(); p2.classList.add('press'); this.onSecond?.(); });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) p2.addEventListener(ev, () => p2.classList.remove('press')); }
  }

  // A finger tapping a button while another finger is on the joystick: some phones never send a
  // click for it, so the tap is turned into a click here (and the real click, if it comes, is dropped)
  setupMultiTap() {
    const active = new Set(), pend = new Map();
    addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      active.add(e.pointerId);
      const b = e.target.closest?.('button'); if (b && active.size > 1 && !b.hasAttribute('data-pd')) pend.set(e.pointerId, b);
    }, true);
    const end = (e) => {
      active.delete(e.pointerId); const b = pend.get(e.pointerId); pend.delete(e.pointerId);
      if (!b || e.type !== 'pointerup' || b.disabled) return;
      const r = b.getBoundingClientRect();
      if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return;
      b._synth = performance.now(); b.click();
    };
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, end, true);
    addEventListener('click', (e) => {
      const b = e.target.closest?.('button'); if (!b || !e.isTrusted) return;
      for (const [id, pb] of pend) if (pb === b) pend.delete(id); // the phone did send it: nothing to make up
      if (b._synth && performance.now() - b._synth < 700) { b._synth = 0; e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }

  // computer: WASD / arrow keys walk, Space jumps, E acts; drag with the mouse to look round, wheel zooms
  setupDesktop(canvas) {
    const down = new Set();
    const upd = () => {
      const has = (...c) => c.some(k => down.has(k));
      this.key.x = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0);
      this.key.y = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0);
    };
    const typing = (e) => e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
    addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (e.code === 'Space') { if (!e.repeat) this.jump = true; e.preventDefault(); }
      else if (e.code === 'KeyF') { if (!e.repeat) this.actionPressed = true; } // F: ride, talk, sit, fish…
      else if (e.code.startsWith('Arrow')) e.preventDefault();
      down.add(e.code); upd();
    });
    addEventListener('keyup', (e) => { down.delete(e.code); upd(); });
    addEventListener('blur', () => { down.clear(); upd(); });
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerType !== 'mouse') return;
      this.camYawDelta -= (e.clientX - drag.x) * 0.006; this.camPitchDelta += (e.clientY - drag.y) * 0.005; drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = (e) => { if (e.pointerType === 'mouse') drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => { this.zoomDelta += e.deltaY * 0.006; e.preventDefault(); }, { passive: false });
  }

  // joystick (or keyboard) vector, zero while input is disabled
  state() {
    let x = this.enabled ? this.move.x + this.key.x : 0, y = this.enabled ? this.move.y + this.key.y : 0;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  consume() { const a = this.actionPressed, j = this.jump; this.actionPressed = false; this.jump = false; return { action: this.enabled && a, jump: this.enabled && j }; }
}
