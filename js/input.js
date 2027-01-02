// Keyboard, mouse, gamepad and touch, merged into one set of controls.
import { clamp } from './util.js';
export class Input {
  constructor(el) {
    this.el = el; this.k = {}; this.hit = {}; this.mx = this.my = this.lx = this.ly = 0; this.fire = this.aim = false; this.fireHit = false; this.touch = false; this.on = false; this.sens = 1; this.invert = false; this.t = { x: 0, y: 0, gas: 0, brk: 0, fire: 0, aim: 0, hand: 0, sprint: 0, rew: 0 }; this.pad = null; this.drag = false; this.lastLook = 0;
    addEventListener('keydown', e => { if (e.target.matches?.('input,select,textarea')) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { if (this.on || e.code === 'Tab') e.preventDefault(); } if (!e.repeat) this.hit[e.code] = true; this.k[e.code] = true; }, { passive: false });
    addEventListener('keyup', e => { this.k[e.code] = false; }); addEventListener('blur', () => { this.k = {}; this.fire = this.aim = false; });
    el.addEventListener('mousedown', e => { if (!this.on || this.touch) return; if (document.pointerLockElement !== el) { this.lock(); this.drag = true; if (e.button === 0 && !this.noLock) return; } if (e.button === 0) { this.fire = true; this.fireHit = true; } if (e.button === 2) this.aim = true; });
    addEventListener('mouseup', e => { if (e.button === 0) this.fire = false; if (e.button === 2) this.aim = false; this.drag = false; }); el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (!this.on || this.touch) return; if (document.pointerLockElement === el || this.drag) this.look(e.movementX, e.movementY, .0023); }); document.addEventListener('pointerlockerror', () => { this.noLock = true; });
  }
  lock() { try { const p = this.el.requestPointerLock?.(); p?.catch?.(() => { this.noLock = true; }); } catch { this.noLock = true; } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  look(dx, dy, s) { this.lx += dx * s * this.sens; this.ly += dy * s * this.sens * (this.invert ? -1 : 1); this.lastLook = performance.now(); }
  press(c) { this.hit[c] = true; }
  bindTouch(root) {
    const stick = root.querySelector('#stick'), nub = root.querySelector('#nub'); let sid = null, sx = 0, sy = 0, lid = null, px = 0, py = 0;
    root.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return; const b = e.target.closest('[data-b]'); e.preventDefault(); if (b) { const n = b.dataset.b; b.setPointerCapture?.(e.pointerId); b.classList.add('on'); const sy0 = e.clientY, mv = (n === 'gas' || n === 'brk') && (m => { if (m.pointerId === e.pointerId) { const v = clamp(1 - Math.max(0, m.clientY - sy0 - 6) / 62, .12, 1); this.t[n] = v; b.style.setProperty('--p', v); } }); if (mv) { b.style.setProperty('--p', 1); b.addEventListener('pointermove', mv); } if (n in this.t) { this.t[n] = 1; if (n === 'fire') this.fireHit = true; } else this.press(n); const up = () => { b.classList.remove('on'); if (mv) b.removeEventListener('pointermove', mv); if (n in this.t) this.t[n] = 0; b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); return; }
      if (e.clientX < innerWidth * .42 && sid === null) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; stick.style.transform = `translate(${sx - 60}px,${sy - 60}px)`; stick.classList.add('on'); } else if (lid === null) { lid = e.pointerId; px = e.clientX; py = e.clientY; } root.setPointerCapture?.(e.pointerId);
    });
    root.addEventListener('pointermove', e => { if (e.pointerId === sid) { let x = (e.clientX - sx) / (this.inCar ? 42 : 52), y = (e.clientY - sy) / 52; const l = Math.hypot(x, y); if (l > 1) x /= l, y /= l; this.t.x = x; this.t.y = y; nub.style.transform = `translate(${x * 40}px,${y * 40}px)`; } else if (e.pointerId === lid) { this.look(e.clientX - px, e.clientY - py, .0052); px = e.clientX; py = e.clientY; } });
    const end = e => { if (e.pointerId === sid) { sid = null; this.t.x = this.t.y = 0; stick.classList.remove('on'); nub.style.transform = ''; } if (e.pointerId === lid) lid = null; }; root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  }
  poll(dt) {                                                            // called once per frame
    const k = this.k, t = this.t, d = (a, b) => (k[a] || k[b] ? 1 : 0); let mx = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), my = d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown'); this.walk = !!k.AltLeft; this.sprint = !!(k.ShiftLeft || k.ShiftRight || t.sprint); this.hand = !!(k.Space || t.hand); this.thr = my; this.horn = !!k.KeyH; this.rew = !!(k.KeyB || t.rew); this.firing = this.fire || !!t.fire; this.aiming = this.aim || !!t.aim;
    if (this.touch) { mx += t.x; my -= t.y; this.thr = t.gas - t.brk; }
    const g = navigator.getGamepads?.()[0]; if (g && g.connected) { const dz = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84, b = i => g.buttons[i]?.pressed, val = i => g.buttons[i]?.value || 0; const ax = dz(g.axes[0] || 0), ay = dz(g.axes[1] || 0); mx += ax; my -= ay; this.look(dz(g.axes[2] || 0) * 1300 * dt, dz(g.axes[3] || 0) * 900 * dt, .0023); const p = this.pad || {}; const map = { 0: 'Space', 3: 'KeyE', 8: 'KeyM', 9: 'Escape', 12: 'Tab', 15: 'KeyR', 4: 'KeyQ', 11: 'KeyC', 2: 'KeyT', 1: 'GearUp', 13: 'GearDn' }, n = {}; for (const i in map) { n[i] = b(i); if (n[i] && !p[i]) this.hit[map[i]] = true; } if (this.inCar) { const v = val(7) - val(6); if (v) this.thr = v; this.hand = this.hand || b(0) || b(5); this.horn = this.horn || b(10); this.rew = this.rew || b(14); } else { this.sprint = this.sprint || b(0) || b(10); this.hand = this.hand || b(0); this.aiming = this.aiming || val(6) > .4; const f = val(7) > .4; if (f && !this.padF) this.fireHit = true; this.padF = f; this.firing = this.firing || f; } this.pad = n; }
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; } this.mx = mx; this.my = my; this.thr = clamp(this.thr, -1, 1);
  }
  take(c) { const h = this.hit[c]; this.hit[c] = false; return !!h; }
  flush() { this.hit = {}; this.lx = this.ly = 0; this.fireHit = false; }
}
