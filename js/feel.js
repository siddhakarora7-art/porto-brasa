// How driving feels from the seat: steering and pedals, cameras, the rev counter, controller rumble, and keeping a few seconds to rewind.
import * as THREE from 'three';
import { clamp, damp, dampA, lerp, wrap } from './util.js';
const V = new THREE.Vector3(), L = new THREE.Vector3(), M = new THREE.Matrix4();
export const VIEWS = ['Close', 'Far', 'Bonnet', 'Driver'];
// ---- hands and feet
export function hands(g, c, dt) {
  const I = g.in, want = -I.mx; if (I.touch || I.pad) { const q = Math.sign(want) * Math.pow(Math.abs(want), 1.45); c.inS = lerp(c.inS || 0, q, Math.min(1, dt * 20)); } else { const v = c.speed, s = want === 0 || want * (c.inS || 0) < 0 ? 1 / (.085 + v * .0022) : 1 / (.13 + v * .0042); c.inS = (c.inS || 0) + clamp(want - (c.inS || 0), -s * dt, s * dt); }
  const t = I.thr, r = Math.abs(t) > Math.abs(c.thr) && t * c.thr >= 0 ? 9 : 16; c.thr = Math.abs(t) < .02 && Math.abs(c.thr) < .06 ? 0 : (c.thr || 0) + clamp(t - (c.thr || 0), -r * dt, r * dt); c.brk = 0; c.hand = I.hand ? 1 : 0; c.man = g.opts?.man ? 1 : 0; if (c.man) { if (I.take('ShiftLeft') || I.take('ShiftRight') || I.take('GearUp')) c.ask = 1; else if (I.take('KeyZ') || I.take('GearDn')) c.ask = -1; }
  const o = g.opts?.aid; g.aid = o === undefined || o === '' ? (I.touch ? 0 : 1) : +o; rumble(g, c, dt);
}
function rumble(g, c, dt) {
  const p = g.in.pad && navigator.getGamepads?.()[0], a = p?.vibrationActuator; if (c.thump > .3 && g.in.touch) navigator.vibrate?.(Math.round(c.thump * 30)); if (!a?.playEffect) return; g.rt = (g.rt || 0) - dt; if (g.rt > 0 && !(c.thump > .2)) return; g.rt = .06; const S = c.D?.surf[0], v = clamp(c.speed / 30), lo = clamp((S ? S.amp * 16 : 0) * v + (c.thump || 0) + (c.absOn ? .35 : 0)), hi = clamp(Math.max(c.tire?.[0] || 0, c.tire?.[1] || 0) * .55 + c.slip * .3 + (c.rpm > .96 ? .25 : 0) + v * .05); if (lo + hi > .04) a.playEffect('dual-rumble', { duration: 90, strongMagnitude: lo, weakMagnitude: hi }).catch?.(() => { });
}
// ---- cameras. The chase camera has weight: it is left behind when you accelerate, closes in when you brake, and looks where the car is going
export function view(g, k, dt) {
  const c = g.cam, I = g.in, now = performance.now(), idle = now - I.lastLook > (I.touch ? 500 : 1100), v = k.sf || 0, sp = k.speed, back = v < -3, D = k.D, S = D?.surf[0]; const slide = sp > 5 && !back ? wrap(Math.atan2(k.vx, k.vz) - k.yaw) : 0, rush = clamp((sp - 12) / 58), pitch = k.pitch + (k.lp || 0);
  g.gx = damp(g.gx || 0, clamp((k.ax || 0) / 9.8, -1.4, 1.4), 4.2, dt); g.gy = damp(g.gy || 0, clamp((k.ay || 0) / 9.8, -1.5, 1.5), 4.2, dt); g.yr = damp(g.yr || 0, clamp(k.w * .17, -.24, .24) * clamp(sp / 9), 4.5, dt);
  if (!k.air && S) g.shake = Math.max(g.shake, clamp(sp / 15) * S.amp * 5 + Math.max(0, sp - 34) / 60 * .11); if (k.thump > .12) g.shake = Math.max(g.shake, k.thump * .55);
  if (g.camMode < 2) {
    if (idle) { const tgt = k.yaw + (back ? Math.PI : 0) + clamp(slide, -.75, .75) * .62 + g.yr; g.camYaw = dampA(g.camYaw, tgt, lerp(2.2, 6.4, clamp(sp / 20)), dt); g.camPitch = damp(g.camPitch, .150 - pitch * .62 - g.gx * .018 + (g.cam.aspect < 1 ? .075 : 0) + (g.guide?.line ? .035 : 0), 3.6, dt); }
    const far = g.camMode, R = (far ? 8.0 : 5.3) + (k.g.L - 4.4) * .85 + rush * .55 + g.gx * .62 + (c.aspect < 1 ? .9 : 0), h = (far ? 1.85 : 1.30) + (k.g.H - 1.4) * .55 + (c.aspect < 1 ? .15 : 0); g.camDist = damp(g.camDist ?? R, R, 7, dt); const o = g.glide(1, k.x, k.y + (k.el || 0) + (k.he || 0) * .3 + h, k.z, dt); g.orbit(c, o.x, o.y, o.z, g.camDist, -g.gy * .30, dt); c.rotation.z += g.gy * .020 + (k.roll + (k.lr || 0)) * .12; return 55 + rush * 25;
  }
  // from the bonnet or the seat: the car moves around your head, and your head stays a little steadier than the car
  const seat = g.camMode === 3, hip = k.g.hip || [.36, .5, 0]; g.cr.mat4(k, M); const tall = c.aspect < 1; if (seat) V.set(hip[0] * (tall ? .62 : 1) - g.gy * .035, hip[1] + .64, hip[2] + .10 - g.gx * .05); else { const q = k.g.bon || [k.g.H * .74, k.g.L * .24]; V.set(0, q[0], q[1]); } V.applyMatrix4(M); c.position.copy(V); if (idle) { g.camYaw = dampA(g.camYaw, k.yaw + (back && !seat ? Math.PI : 0) + clamp(slide, -.6, .6) * .30 + g.yr * .6, 9, dt); g.camPitch = damp(g.camPitch, .10, 6, dt); }
  const P = (k.pitch + (k.lp || 0) + k.sp) * .78 - (g.camPitch - .10) + (seat ? -.03 : -.05), y = g.camYaw; L.set(V.x + Math.sin(y) * Math.cos(P) * 20, V.y + Math.sin(P) * 20, V.z + Math.cos(y) * Math.cos(P) * 20); c.lookAt(L); c.rotation.z += (k.roll + (k.lr || 0) + k.ro) * .7; g.cs = 1; return (seat ? tall ? 76 : 64 : 62) + rush * 14;
}
// ---- the dial: an arc of revs, the gear in the middle, road speed under it
const A0 = 130, SW = 280, pt = (a, r) => [100 + Math.cos(a * Math.PI / 180) * r, 100 + Math.sin(a * Math.PI / 180) * r].map(x => x.toFixed(1)).join(' '), arc = (f, t, r) => `M${pt(A0 + SW * f, r)}A${r} ${r} 0 ${SW * (t - f) > 180 ? 1 : 0} 1 ${pt(A0 + SW * t, r)}`;
export class Dial {
  constructor(el) { this.el = el; const s = this.s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 200 200'); s.setAttribute('aria-hidden', 'true'); s.id = 'dial'; s.innerHTML = `<circle cx="100" cy="100" r="92" class="bk"/><path class="tr" d="${arc(0, 1, 82)}"/><path class="rd" d="${arc(.86, 1, 82)}"/><path class="lv" pathLength="100" d="${arc(0, 1, 82)}"/><g class="tk"></g><text class="gr" x="100" y="106">N</text><text class="sp" x="100" y="146">0</text><text class="un" x="100" y="163">km/h</text><text class="ab" x="62" y="60">ABS</text><text class="tc" x="138" y="60">TC</text>`; el.append(s); const q = x => s.querySelector(x); this.lv = q('.lv'); this.gr = q('.gr'); this.sp = q('.sp'); this.ab = q('.ab'); this.tc = q('.tc'); this.tk = q('.tk'); this.v = {}; }
  set(k, n, f) { if (this.v[k] !== n) { this.v[k] = n; f(n); } }
  tick(c) {
    const on = !!c?.D; this.set('on', on, x => this.el.classList.toggle('dial', x)); if (!on) return; const e = c.D.K.e, n = Math.ceil(e.red / 1000); this.set('red', e.red, () => { let h = ''; for (let i = 0; i <= n; i++) { const a = A0 + SW * Math.min(1, i * 1000 / e.red) * .97; h += `<path d="M${pt(a, 74)}L${pt(a, 66)}"/>`; } this.tk.innerHTML = h; }); this.set('r', Math.round(clamp(c.rpm) * 97), x => this.lv.style.strokeDasharray = `${x} 200`); this.set('g', c.gear < 0 ? 'R' : c.speed < .3 && !c.thr ? 'N' : c.gear, x => this.gr.textContent = x); this.set('s', Math.round(c.speed * 3.6), x => this.sp.textContent = x); this.set('h', c.rpm > .93 ? 1 : 0, x => this.s.classList.toggle('hot', !!x)); this.set('a', c.absOn, x => this.ab.classList.toggle('lit', !!x)); this.set('t', c.tcOn, x => this.tc.classList.toggle('lit', !!x));
  }
}
// ---- twelve seconds of memory for the rewind
export class Tape {
  constructor() { this.a = []; this.t = 0; }
  clear() { this.a.length = 0; }
  note(c, time, x) { if (this.c !== c) { this.clear(); this.c = c; } if (time - this.t < .05) return; this.t = time; const D = c.D; if (!D) return; this.a.push({ time, x: c.x, z: c.z, y: c.y, yaw: c.yaw, vx: c.vx, vz: c.vz, w: c.w, steer: c.steer, hp: c.hp, dmg: c.dmg, D: [D.Y, D.vy, D.th, D.thv, D.ph, D.phv, D.rpm, D.gear, D.air, D.airT], om: D.om.slice(), lw: D.lw.slice(), cl: D.cl.slice(), ex: x }); if (this.a.length > 240) this.a.shift(); }
  // steps back through what was kept; returns the moment now showing, or null when there is nothing left
  back(c, n = 1) { const a = this.a; if (a.length < 3) return null; for (let k = 0; k < n && a.length > 2; k++) a.pop(); const s = a[a.length - 1], D = c.D; if (!D) return null; Object.assign(c, { x: s.x, z: s.z, y: s.y, yaw: s.yaw, vx: s.vx, vz: s.vz, w: s.w, steer: s.steer, hp: s.hp, dmg: s.dmg, fire: 0 }); [D.Y, D.vy, D.th, D.thv, D.ph, D.phv, D.rpm, D.gear, D.air, D.airT] = s.D; D.om = s.om.slice(); D.lw = s.lw.slice(); D.cl = s.cl.slice(); D.px = c.x; D.pz = c.z; D.lvy = undefined; return s; }
}
