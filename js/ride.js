// Getting in and out of vehicles: walk round to the door, hand to the handle, swing it, step in, sit, pull it shut. And all of it backwards.
import * as THREE from 'three';
import { H, lift, collide, sweep } from './world.js';
import { clamp, dampA, lerp, smooth } from './util.js';
import { OPEN } from './cars.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), QC = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(), HIT = {}, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const T_ = { grab: .20, pull: .44, sit: .98, shut: .38, push: .30, out: .92, close: .42 };

export class Ride {
  constructor(g) { this.g = g; this.c = null; }
  get on() { return !!this.c; }
  // car space (x left, y up, z forward) -> world
  w(x, y, z, out) { return out.set(x, y, z).applyMatrix4(M); }
  frame(c) { this.g.cr.mat4(c, M); QC.setFromRotationMatrix(M); }
  // a point fixed to the door, wherever the door is now
  door(p, out) { const d = this.d, a = this.c.door * OPEN * d.side, s = Math.sin(a), k = Math.cos(a), x = p[0] - d.hx, z = p[2] - d.hz; return this.w(d.hx + x * k - z * s, p[1], d.hz + x * s + z * k, out); }
  gy(x, z) { return H(x, z) + lift(x, z); }
  spots(c) { const d = this.d = c.g.door, s = d.side; this.s = s; this.bus = s < 0; this.at = [d.hand[0] + s * .50, d.hand[2] - .20]; this.by = [d.hand[0] + s * .60, d.hand[2] - .30]; }
  free(c) { this.frame(c); for (const [x, z] of [this.at, this.by]) { this.w(x, .5, z, T); if (collide(T.x, T.z, .26, T.y, 1, HIT)) return false; } this.w(this.by[0], 1, this.by[1], A); this.w(this.d.side * .3, 1.2, this.by[1], B); return sweep(A.x, A.y, A.z, B.x, B.y, B.z) > .99; }

  // ---- start
  board(c) {
    const g = this.g, p = g.pl; if (!c.g.door || p.a.limp) return false; this.spots(c); if (!this.free(c)) return false; this.c = c; this.kind = 'in'; this.ph = 'go'; this.t = 0; this.n = 0; p.aiming = false; p.a.aimT = 0; p.lock = null; p.weapon0 = p.weapon; p.weapon = 0; g.ui.ammo(p); this.jack = c.driver === 'ai'; if (this.jack) { c.driver = 'held'; c.ai = null; c.thr = 0; c.brk = 1; c.hand = 1; } c.busy = 1;
    // the way round the car, in car space
    const X = p.x - c.x, Z = p.z - c.z, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), x = X * cs - Z * sn, z = X * sn + Z * cs, s = this.s, w = c.g.W / 2 + .48, L = c.g.L / 2 + .50, way = this.way = []; if (s * x < c.g.W / 2 + .05) { const e = z > (c.g.wx[0] + c.g.wx[1]) / 2 ? 1 : -1; if (Math.abs(z) < L - .1) way.push([-s * w, e * L]); way.push([s * w, e * L]); } else if (Math.abs(z - this.at[1]) > .8 && s * x < w + .2) way.push([s * w, lerp(z, this.at[1], .6)]); way.push(this.at); return true;
  }
  alight(c) { const g = this.g, p = g.pl; if (!c.g.door) return false; this.spots(c); if (!this.free(c)) return false; this.c = c; this.kind = 'out'; this.ph = 'push'; this.t = 0; this.jack = false; c.busy = 1; p.a.show(true); p.a.pose = 'idle'; g.au.latch?.(); return true; }
  // ---- stop: finish at once, or give up and stand by the car
  drop() { const c = this.c, p = this.g.pl, a = p.a; if (!c) return; c.busy = 0; if (c.driver === 'held') { c.driver = null; c.parked = true; } this.c = null; a.sitK = null; a.wheel = 0; a.root.rotation.set(0, p.yaw, 0); if (!p.car) { p.y = this.gy(p.x, p.z); a.show(true); } }
  // ---- every frame while busy
  step(dt) {
    const g = this.g, c = this.c, p = g.pl, a = p.a, I = g.in; if (c.dead || c.sunk || c.speed > 3.4 || p.down || p.dead) { this.drop(); return; } this.t += dt; this.frame(c); if (this.ph !== 'shut') { c.thr = 0; c.brk = 1; }
    const next = ph => { this.ph = ph; this.t = 0; }, k = this.t / (T_[this.ph] || 1), move = Math.hypot(I.mx, I.my) > .4;
    if (this.ph === 'go') {
      if (move && this.t > .25) { this.drop(); return; } if (this.t > 5) { this.drop(); g.enter(c); return; } const [wx, wz] = this.way[this.n], last = this.n === this.way.length - 1; this.w(wx, 0, wz, T); const dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz), want = last ? clamp(d * 4.2, .7, 3.3) : 3.5; p.sp += (want - p.sp) * Math.min(1, dt * 9); if (d > .04) p.yaw = dampA(p.yaw, Math.atan2(dx, dz), last && d < .5 ? 5 : 12, dt); const m = Math.min(d, p.sp * dt); if (d > 1e-3) { p.x += dx / d * m; p.z += dz / d * m; }
      if (collide(p.x, p.z, .24, p.y + .25, 1.2, HIT)) { p.x = HIT.x; p.z = HIT.z; } p.y += (this.gy(p.x, p.z) - p.y) * Math.min(1, dt * 14); this.stand(dt, p.sp); if (d < (last ? .10 : .32)) { if (last) { next('grab'); p.sp = 0; } else this.n++; } return;
    }
    const face = c.yaw - this.s * 1.36;                                   // turned to the car, a little towards the front
    if (this.ph === 'grab') { p.yaw = dampA(p.yaw, face, 13, dt); this.stand(dt, .3); this.grip(ease(k), this.d.hand); if (k >= 1) { next('pull'); g.au.latch?.(); } return; }
    if (this.ph === 'pull') { c.door = ease(k); this.w(lerp(this.at[0], this.by[0], ease(k)), 0, lerp(this.at[1], this.by[1], ease(k)), T); p.x = T.x; p.z = T.z; p.y = this.gy(p.x, p.z); p.yaw = dampA(p.yaw, face, 12, dt); this.stand(dt, k < .8 ? .6 : 0); this.grip(1 - smooth(.72, 1, k), this.d.hand); if (this.jack && k > .6) { this.jack = false; this.eject(c); } if (k >= 1) { if (this.threw && (this.wait = (this.wait || 0) + dt) < .30) { this.t = T_.pull; return; } this.threw = this.wait = 0; next('sit'); } return; }
    if (this.ph === 'sit') { const u = clamp(k / (this.bus ? 1.5 : 1)); this.body(dt, u, false); if (u >= 1) { this.seated(); next('shut'); } return; }
    if (this.ph === 'shut') { c.door = 1 - ease(k); this.body(dt, 1, false); this.outer(this.pull(), (1 - smooth(.8, 1, k)) * smooth(0, .15, k)); if (k >= 1) { c.door = 0; g.au.door(); a.sitK = null; a.show(false); this.c = null; c.busy = 0; } return; }
    if (this.ph === 'push') { c.door = ease(k); this.body(dt, 1, true); this.outer(this.pull(), smooth(0, .25, k)); if (k >= 1) next('out'); return; }
    if (this.ph === 'out') { const u = 1 - clamp(k / (this.bus ? 1.5 : 1)); this.body(dt, u, true); if (u <= 0) { a.sitK = null; next('close'); p.yaw = this.yaw; p.y = this.gy(p.x, p.z); } return; }
    if (this.ph === 'close') { c.door = 1 - ease(k * 1.05); if (move && k > .2) { this.c = null; c.busy = 0; c.shutting = 1; return; } p.yaw = dampA(p.yaw, face, 8, dt); this.stand(dt, k < .5 ? .5 : 0); this.grip(smooth(0, .2, k) * (1 - smooth(.75, 1, k)), [this.d.hand[0], this.d.hand[1] + .1, this.d.hand[2]]); if (k >= 1) { c.door = 0; g.au.door(); this.c = null; c.busy = 0; } }
  }
  stand(dt, sp) { const p = this.g.pl, a = p.a; a.pose = 'idle'; a.show(true); a.root.position.set(p.x, p.y, p.z); a.root.rotation.set(0, p.yaw, 0); a.update(dt, sp); }
  pull() { const d = this.d; return [d.hand[0] - d.side * .10, Math.min(d.hand[1] - .10, .95), lerp(d.hand[2], d.hz, .38)]; }
  // near hand on a point of the door, as far as the arm goes
  grip(w, pt) { this.door(pt, T); const S = this.s > 0 ? 'L' : 'R', a = this.g.pl.a, sh = a.where(S + ' UpperArm', B), far = sh.distanceTo(T); if (w > .01) a.reach(S, 'arm', T, w * (1 - smooth(.72, 1.05, far)), this.s * .4, -.9, -.2); }
  outer(pt, w) { this.door(pt, T); const S = this.s > 0 ? 'L' : 'R'; if (w > .01) this.g.pl.a.reach(S, 'arm', T, w, this.s * .5, -.7, -.4); }
  eject(c) {                                                              // the driver comes out first
    const g = this.g; c.driver = 'ai'; const q = g.bail(c); this.threw = 1; if (!q) return; this.w(this.d.hand[0] + this.s * .45, .1, this.d.zc + .10, T); q.x = T.x; q.z = T.z; this.w(this.s, 0, .30, A); this.w(0, 0, 0, B); A.sub(B).normalize(); q.hp = Math.max(q.hp, 60); q.hit(A.x * 4.6, A.z * 4.6, 6); q.vy = 1.6; g.au.punch?.(); g.patrol.crime(9, c.x, c.z); g.emit('jack', c);
  }
  // ---- the body between standing beside the car (u = 0) and driving it (u = 1)
  body(dt, u, out) {
    const g = this.g, c = this.c, p = g.pl, a = p.a, d = this.d, s = this.s, h = c.g.hip, hx = h[0], hy = h[1], hz = h[2], X = d.hand[0], top = c.g.H; this.w(X + s * .4, 0, hz, T); const loc = this.gy(T.x, T.z) - (c.y + c.el + (c.he || 0)), leg = a.m.leg, st = loc + a.tall() ;
    // x, y, z of the hips, heading, how seated, how bent
    const K = this.bus ? [[0, this.by[0], st, this.by[1], -1.36, 0, 0], [.22, X + s * .1, st + .20, hz + .10, -1.5, 0, .1], [.50, 0, st + .36, hz + .10, -1.3, 0, .1], [.74, hx * .75, st + .30, hz, -.4, .25, .2], [1, hx, hy, hz, 0, 1, 0]]
      : [[0, this.by[0], st, this.by[1], -1.36, 0, 0], [.26, X + s * .26, st - .02, hz - .10, -.55, .04, .10], [.52, X - s * .06, Math.min(st - .10, lerp(st, hy, .35)), hz - .06, -.12, .30, .62], [.74, lerp(X, hx, .74), lerp(st, hy, .86), hz - .02, 0, .80, .52], [.90, hx + s * .02, hy + .015, hz, 0, 1, .12], [1, hx, hy, hz, 0, 1, 0]];
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++; const k0 = K[i], k1 = K[i + 1], t = clamp((u - k0[0]) / (k1[0] - k0[0])), kk = [K[Math.max(0, i - 1)], k0, k1, K[Math.min(K.length - 1, i + 2)]], V = j => { const m0 = (kk[2][j] - kk[0][j]) / Math.max(.01, kk[2][0] - kk[0][0]) * (k1[0] - k0[0]), m1 = (kk[3][j] - kk[1][j]) / Math.max(.01, kk[3][0] - kk[1][0]) * (k1[0] - k0[0]), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * k0[j] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * k1[j] + (t3 - t2) * m1; };
    const sit = clamp(V(5)), lean = clamp(V(6)), yaw = V(4) * s; a.sitK = sit; a.pose = 'idle'; a.wheel = 0; a.update(dt, 0); QY.setFromAxisAngle(UP, c.yaw + yaw); Q.setFromAxisAngle(UP, yaw).premultiply(QC); a.root.quaternion.copy(QY).slerp(Q, smooth(.2, .8, u)); this.yaw = c.yaw + yaw; this.w(V(1), V(2), V(3), A); B.copy(a.b[0].position).applyQuaternion(a.root.quaternion); a.root.position.copy(A).sub(B); a.root.updateMatrixWorld(true); p.x = A.x; p.z = A.z; p.yaw = this.yaw; p.y = lerp(this.gy(p.x, p.z), c.y, smooth(.3, .9, u));
    if (lean > .01) { a.twist('Spine', lean * .55, 0, s * lean * -.16); a.twist('Spine1', lean * .38, 0, s * lean * -.12); a.twist('Neck', lean * .30, 0, 0); }
    if (this.bus) { if (u > .8) a.drive(smooth(.8, 1, u)); return; }
    // the leg nearest the seat steps in over the sill, the other follows once she is down
    const In = s > 0 ? 'R' : 'L', Ou = s > 0 ? 'L' : 'R', fl = hy - .27, w0 = smooth(0, .07, u) * (1 - smooth(.90, 1, u)); let q = smooth(.12, .44, u); this.w(lerp(X + s * .30, hx - s * .10, q), lerp(loc + .09, fl + .09, q) + Math.sin(q * Math.PI) * .30, lerp(hz - .12, hz + .62, q), T); a.reach(In, 'leg', T, w0, -s * .10, .5, 1);
    q = smooth(.62, .95, u); this.w(lerp(X + s * .30, hx + s * .13, q), lerp(loc + .09, fl + .09, q) + Math.sin(q * Math.PI) * .26, lerp(hz + .14, hz + .60, q), T); a.reach(Ou, 'leg', T, w0, s * .25, .5, 1);
    // outside hand steadies on the door, inside hand finds the wheel
    const wd = smooth(.02, .16, u) * (1 - smooth(.56, .74, u)); if (wd > .01) { this.door([X - s * .03, Math.min(1.02, top - .35), d.hz - (d.hz - d.hand[2]) * .62], T); const sh = a.where(Ou + ' UpperArm', B); a.reach(Ou, 'arm', T, wd * (1 - smooth(.62, .95, sh.distanceTo(T))), s * .6, -.8, -.2); } this.w(hx - s * .08, hy + .40, hz + .47, T); const wi = smooth(.34, .62, u) * (1 - smooth(.86, 1, u)); if (wi > .01) a.reach(In, 'arm', T, wi, -s * .5, -.9, .1); const dr = smooth(.80, 1, u); if (dr > .01) a.drive(dr);
  }
  seated() { this.g.take(this.c); }
}
