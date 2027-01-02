// Drivers, pedestrians and the patrol. Every car uses the same physics as the player's; these classes only steer.
import * as W from './world.js';
import { steerTo } from './drive.js';
import { Car, pickType, SPEC } from './cars.js';
import { clamp, lerp, rng, wrap, damp, dampA, TAU } from './util.js';
const { edges, nodes, pathAt, warp, H, U, V, NI, NJ, blocks, blockAt } = W;
// a random lane position in a ring around a point
const ringLane = (P, a, b) => { const t = r() * TAU, d = lerp(a, b, Math.sqrt(r())), n = W.nearestLane(P.x + Math.cos(t) * d, P.z + Math.sin(t) * d); return n && n.d < 70 ? n : null; };
const r = rng(Date.now() & 0xffff), o = {}, p2 = {};

// ---------------------------------------------------------------- path following shared by traffic, rivals and patrol cars
export class Driver {
  constructor(car) { this.c = car; this.pts = []; this.stuck = 0; this.rev = 0; this.panic = 0; this.max = 11 + r() * 3; this.wait = 0; }
  join(n) { this.e = n.e; this.l = n.l; this.pts = []; this.queueEdge(n.s); }
  queueEdge(s = 0) { const p = this.e.paths[this.l]; for (let q = s; q < p.len; q += 6) { pathAt(p, q, o); this.pts.push([o.x, o.z]); } const e = p.pts[p.pts.length - 1]; this.pts.push([e[0], e[1], this.e]); }
  choose() {
    const outs = this.e.b.out.filter(e => e.b !== this.e.a); let n; if (this.c.type === 'bus' && !this.plan) n = outs.find(e => e.wide && e.horiz === this.e.horiz) || outs.find(e => e.wide) || outs.find(e => e.horiz === this.e.horiz); if (!n && this.plan && this.plan.length) { const t = this.plan.shift(); n = this.e.b.out.find(e => e.b === t); } if (!n) n = outs.length ? outs[Math.floor(r() * outs.length)] : this.e.back;
    if (outs.length > 1 && !this.plan && this.c.type !== 'bus' && r() < .45) n = outs.find(e => e.horiz === this.e.horiz) || n; const l = Math.min(this.l, n.lanes.length - 1), a = this.pts[this.pts.length - 1], b = n.paths[l].pts[0], A = this.e.paths[this.l].pts, k = A.length, dx = A[k - 1][0] - A[k - 2][0], dz = A[k - 1][1] - A[k - 2][1], L = Math.hypot(dx, dz), d = Math.hypot(b[0] - a[0], b[1] - a[1]) * .55, B1 = n.paths[l].pts[1], ex = B1[0] - b[0], ez = B1[1] - b[1], E = Math.hypot(ex, ez);
    this.turn = Math.abs(wrap(Math.atan2(dx, dz) - Math.atan2(ex, ez))) > .6; const c1 = [a[0] + dx / L * d, a[1] + dz / L * d], c2 = [b[0] - ex / E * d, b[1] - ez / E * d]; for (let q = 1; q < 6; q++) { const t = q / 6, m = 1 - t; this.pts.push([m * m * m * a[0] + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * b[0], m * m * m * a[1] + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * b[1], 0, this.turn]); } this.e = n; this.l = l; this.queueEdge();
  }
  // returns the desired speed after looking at lights, queue and people; steers toward the path
  follow(dt, g, want) {
    const c = this.c, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), v = Math.max(0, c.sf || 0); while (this.pts.length > 1) { const p = this.pts[0], dx = p[0] - c.x, dz = p[1] - c.z; if (dx * fx + dz * fz < 1.2 && dx * dx + dz * dz < 200) this.pts.shift(); else break; } if (this.pts.length < 6) this.choose();
    const look = 5 + v * .42; { let a = 0, p = this.pts[0]; for (const q of this.pts) { a += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; if (a > 9 + v * 1.25) break; } if (!p[3]) { const an = Math.abs(wrap(Math.atan2(p[0] - c.x, p[1] - c.z) - c.yaw)); if (an > .16) want = Math.min(want, (this.rush ? 27 : 17) / (1 + (an - .16) * 2.6)); } } let tgt = this.pts[0], acc = 0, px = c.x, pz = c.z, stop = 1e9, slow = want; for (const p of this.pts) { const d = Math.hypot(p[0] - px, p[1] - pz); acc += d; px = p[0]; pz = p[1]; if (acc < look) tgt = p; if (p[2] && !this.panic && !this.rush && W.signalFor(p[2], g.time) < 2 && (acc > 3 || v < 3)) { const need = v * v / 11; if (W.signalFor(p[2], g.time) === 0 || acc > need) stop = Math.min(stop, acc - .6); } if (p[3]) slow = Math.min(slow, Math.sqrt((this.rush ? 90 : 34) + 2 * 5 * Math.max(0, acc - 3))); if (acc > 48) break; }
    const dx = tgt[0] - c.x, dz = tgt[1] - c.z, a = wrap(Math.atan2(dx, dz) - c.yaw); c.inS = c.D ? steerTo(c, tgt[0], tgt[1]) : clamp(a * 2.2, -1, 1); if (Math.hypot(this.pts[0][0] - c.x, this.pts[0][1] - c.z) > 26) this.lost = (this.lost || 0) + dt; else this.lost = 0; if (this.lost > 1.5) { const n = W.nearestLane(c.x, c.z, { x: fx, z: fz }); if (n) this.join(n); this.lost = 0; }
    c.ind = a > .25 ? 1 : a < -.25 ? -1 : 0; return Math.min(slow, stop < 1e8 ? Math.sqrt(Math.max(0, 2 * 4.2 * (stop - .5))) : 1e9);
  }
  ahead(g, reach) {                                                     // gap to the nearest thing in our path
    const c = this.c, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let gap = 1e9, who = null; for (const k of g.cars) { if (k === c) continue; const dx = k.x - c.x, dz = k.z - c.z, f = dx * fx + dz * fz; if (f < 1 || f > reach + 4) continue; const s = Math.abs(dx * fz - dz * fx), al = Math.abs(Math.cos(k.yaw - c.yaw)), wid = 1.15 + lerp(2.1, .9, al); if (s > wid) continue; const d = f - c.g.L / 2 - lerp(k.g.W, k.g.L, al) / 2; if (d < gap) gap = d, who = k; } for (const k of g.walkers()) { const dx = k.x - c.x, dz = k.z - c.z, f = dx * fx + dz * fz; if (f < 0 || f > reach) continue; if (Math.abs(dx * fz - dz * fx) < 1.7 && !k.down) { const d = f - c.g.L / 2 - .4; if (d < gap) gap = d, who = k; } } this.who = who; return gap;
  }
  drive(dt, want) { const c = this.c, v = c.sf || 0, e = want - v; if (this.rev > 0) { this.rev -= dt; c.thr = -.8; c.brk = 0; c.inS *= -1; return; } c.hand = 0; if (want < .4) { c.thr = 0; c.brk = v > .3 ? .6 : 1; } else { c.thr = clamp(e * .45, 0, 1); c.brk = e < -1 ? clamp(-e * (c.D ? .20 : .12), 0, 1) : 0; } if (want > 3 && Math.abs(v) < .8) { this.stuck += dt; if (this.stuck > (this.rush ? 1.1 : 3.4)) { this.rev = 1.1 + r() * .7; this.stuck = 0; } } else this.stuck = Math.max(0, this.stuck - dt * 2); }
  cruise(dt, g) {
    const c = this.c; if (this.panic > 0) this.panic -= dt; else this.panic = 0; const base = this.panic ? 21 : this.e.rural ? this.max + 6 : this.e.wide ? this.max + 2.5 : this.max; let want = this.follow(dt, g, base); const gap = this.ahead(g, 8 + Math.abs(c.sf) * 1.6); if (gap < 1e8) want = Math.min(want, gap < 1.4 ? 0 : Math.sqrt(2 * 3.6 * (gap - 1.2)));
    if (gap < 2.5 && want < 1) { this.wait += dt; if (this.wait > 2.2 && r() < dt * .5) g.honk(c); if (this.wait > 9 && (!this.who || this.who.parked || this.who.driver === 'player')) { this.rev = 1; this.wait = 4; } } else this.wait = 0; this.drive(dt, want);
  }
}

const PK = ['hatch', 'hatch', 'sedan', 'sedan', 'suv', 'coupe', 'hatch', 'pickup', 'rally', 'sedan', 'suv', 'sport', 'van'];
const P_IN = P => W.cellAt(P.x, P.z, p2).in;
export class Traffic {
  constructor(g, n) { this.g = g; this.n = n; this.list = []; this.t = 0; this.parked = new Map(); }
  spawn(minD, maxD) {
    const g = this.g, P = g.focus; const own = r() < .6 ? this.same(P) : null; for (let k = 0; k < 14; k++) { const q = own && k < 9 ? own[Math.floor(r() * own.length)] : ringLane(P, minD, maxD); if (!q) continue; if (own && k < 9) q.s = r() * q.e.len; const e = q.e, l = Math.floor(r() * e.lanes.length), p = e.paths[l], s = Math.min(q.s, p.len * .85); pathAt(p, s, o); const dx = o.x - P.x, dz = o.z - P.z, d = Math.hypot(dx, dz); if (d < minD || d > maxD) continue; if (d < 125 && (dx * g.camF.x + dz * g.camF.z) / d > .35 && !g.warm && W.sweep(P.x, P.y + 2, P.z, o.x, H(o.x, o.z) + 1.5, o.z) > .98) continue; if (g.cars.some(c => (c.x - o.x) ** 2 + (c.z - o.z) ** 2 < (e.rural ? 1600 : 150))) continue;
      const D = W.districtAt(o.x, o.z); let ty = pickType(r); if (ty === 'bus' && !e.wide) ty = 'hatch'; if (D === 'Docas' && r() < .4) ty = r() < .5 ? 'van' : 'pickup'; if (D === 'Serra do Vento' && r() < .3) ty = 'sport'; const c = new Car(ty, o.x, o.z, Math.atan2(o.dx, o.dz)), a = new Driver(c); c.driver = 'ai'; c.ai = a; a.join({ e, l, s }); c.vx = o.dx * 7; c.vz = o.dz * 7; g.cars.push(c); this.list.push(c); return c; } return null;
  }
  // stretches of the road the player is on, both ways, a few blocks up and down
  same(P) {
    const n = W.nearestLane(P.x, P.z); if (!n || !n.e) return null; if (this.sameE === n.e) return this.sameL; const out = [], dir = e => { const a = e.a, b = e.b, l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; }, ext = (e, k) => { out.push({ e, s: 0 }); if (!k) return; const d = dir(e); let b = null, bd = .8; for (const f of e.b.out) { const q = dir(f), c = q[0] * d[0] + q[1] * d[1]; if (c > bd) bd = c, b = f; } if (b) ext(b, k - 1); }, back = e => e.b.out.find(f => f.b === e.a);
    ext(n.e, 3); const o = back(n.e); if (o) ext(o, 3); for (const q of [...out]) { const w = back(q.e); if (w) out.push({ e: w, s: 0 }); } this.sameE = n.e; return this.sameL = out;
  }
  update(dt) {
    const g = this.g, P = g.focus; this.t -= dt; if (this.t <= 0) { this.t = .12; for (let k = 0; k < (g.warm ? 3 : 1); k++) if (this.list.length < this.n * (/^(lap$|r_|t_)/.test(g.jobs?.cur?.id || '') ? .36 : 1) * (W.cellAt(P.x, P.z, p2).in ? 1 : .3)) this.spawn(g.warm ? 26 : 60, P_IN(P) ? 205 : 230);                // parked cars stream in and out around the player
      for (let i = 0; i < g.city.parkSpots.length; i++) { const s = g.city.parkSpots[i], d = (s.x - P.x) ** 2 + (s.z - P.z) ** 2, has = this.parked.get(i); if (!has && d < 19000 && !s.used && (g.warm || d > 6400)) { if (this.parked.size > g.Q.parked + (s.always ? 4 : 0)) continue; if (g.cars.some(c => (c.x - s.x) ** 2 + (c.z - s.z) ** 2 < 24)) continue; const c = new Car(s.type || PK[Math.floor(r() * PK.length)], s.x, s.z, s.r); c.parked = true; c.spot = i; c.sleep = false; g.cars.push(c); this.parked.set(i, c); } else if (has && (d > 30000 || has.gone)) { if (!has.driver && !has.keep) { g.removeCar(has); } this.parked.delete(i); if (has.driver) s.used = 1; } } }
    for (let i = this.list.length - 1; i >= 0; i--) { const c = this.list[i]; if (c.driver !== 'ai') { this.list.splice(i, 1); continue; } const d = Math.hypot(c.x - P.x, c.z - P.z); if (d > (P_IN(P) ? 255 : 300) || (d > 90 && (c.dead || c.sunk))) { g.removeCar(c); this.list.splice(i, 1); continue; } if (c.dead || c.hp <= 0) { c.thr = 0; c.brk = 1; continue; } c.lights = g.night > .3 ? 1 : 0; c.ai.cruise(dt, g); }
  }
}

// ---------------------------------------------------------------- pedestrians
export const NAMES = ['ana', 'bia', 'rita', 'leonor', 'tomas', 'zeca', 'davi', 'rui', 'nuno', 'duarte', 'docker'];
export const corner = (b, k, off, out) => { const u = k === 0 || k === 3 ? b.u0 + off : b.u1 - off, v = k < 2 ? b.v0 + off : b.v1 - off; return warp(u, v, out); };
export class Ped {
  constructor(g, name, x, z, o = {}) { Object.assign(this, { g, x, z, y: H(x, z) + W.lift(x, z), yaw: r() * TAU, vx: 0, vz: 0, vy: 0, hp: 60, state: 'walk', sp: 0, t: 0, fear: 0, down: 0, off: 1.2 + r() * 1.7, base: 1.15 + r() * .45, ry: 0, tilt: 0 }, o); this.a = g.cast.make(name, g.scene); this.a.root.position.set(x, this.y, z); this.a.gait = ['walk', 'walk', 'walk3', 'walk4', 'walk2'][Math.floor(r() * 5)]; this.txt = r() < .5; }
  hit(vx, vz, dmg, by) { this.hp -= dmg; this.vx = vx; this.vz = vz; this.vy = clamp(Math.hypot(vx, vz) * .32, 1.5, 6.5); this.down = 1; this.downT = 0; this.spinV = (r() - .5) * 5; this.y += .1; this.fear = 12; this.a.limp = 1; this.state = 'down'; }
  scare(x, z, t = 7) { if (this.state === 'down' || this.brave) return; this.fear = Math.max(this.fear, t * (.7 + r() * .6)); this.fx = x; this.fz = z; if (this.state !== 'flee') this.cower = r() < .16; this.state = 'flee'; }
  move(dt, tx, tz, sp) { const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz); if (d > .05) this.yaw = dampA(this.yaw, Math.atan2(dx, dz), 8, dt); this.sp = damp(this.sp, sp, 6, dt); this.x += Math.sin(this.yaw) * this.sp * dt; this.z += Math.cos(this.yaw) * this.sp * dt; return d; }
  settle(dt, near) {
    if (near && W.collide(this.x, this.z, .3, this.y + .2, 1.4, HIT)) { this.x = HIT.x; this.z = HIT.z; this.block = (this.block || 0) + dt; } else this.block = 0; const gy = H(this.x, this.z) + W.lift(this.x, this.z); this.y = damp(this.y, gy, 14, dt); this.a.root.position.set(this.x, this.y, this.z); this.a.root.rotation.set(0, this.yaw, 0);
  }
  fall(dt) {                                                            // knocked down: tumble, lie still, get up or stay down
    const a = this.a; this.downT += dt; if (this.down === 1) { this.vy -= 14 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; this.yaw += this.spinV * dt; this.tilt = Math.min(Math.PI / 2, this.tilt + dt * 5.5); const gy = H(this.x, this.z) + .22; if (W.collide(this.x, this.z, .35, this.y, 1, HIT)) { this.x = HIT.x; this.z = HIT.z; this.vx *= .3; this.vz *= .3; } if (this.y < gy) { this.y = gy; this.vy = this.vy < -4 ? -this.vy * .25 : 0; this.vx *= Math.max(0, 1 - 5 * dt); this.vz *= Math.max(0, 1 - 5 * dt); this.spinV *= .9; if (Math.hypot(this.vx, this.vz) < .4 && this.tilt > 1.5) this.down = 2; } a.limp = damp(a.limp, this.down === 2 ? .35 : 1, 5, dt); }
    else { a.limp = damp(a.limp, .3, 3, dt); if (this.hp > 0 && this.downT > 3.2) { this.tilt = Math.max(0, this.tilt - dt * 1.9); if (this.tilt <= 0) { this.down = 0; a.limp = 0; this.state = this.fear ? 'flee' : 'walk'; } } }
    a.root.position.set(this.x, this.y - .1 * (this.tilt > 1.4 ? 1 : 0), this.z); a.root.rotation.set(-this.tilt, this.yaw, 0, 'YXZ'); a.pose = 'idle'; a.update(this.down === 2 ? dt * .15 : dt, 0);
  }
  update(dt, d) {
    const a = this.a; if (this.down) { this.fall(dt); return; } if (this.fear > 0) this.fear -= dt;
    if (this.state === 'flee') { if (this.fear <= 0) { this.state = this.home ? 'home' : 'walk'; this.rejoin(); } else if (this.cower) { this.sp = 0; a.pose = 'cower'; } else { a.pose = 'idle'; const ax = this.x - (this.fx ?? this.g.pl.x), az = this.z - (this.fz ?? this.g.pl.z), l = Math.hypot(ax, az) || 1; this.move(dt, this.x + ax / l * 6 + Math.sin(this.block ? this.g.time * 3 : 0) * 5, this.z + az / l * 6 + Math.cos(this.block ? this.g.time * 3 : 0) * 5, 4.4 + this.base); } }
    else if (this.home) { a.pose = this.home; this.sp = 0; if (this.face) { this.yaw = dampA(this.yaw, Math.atan2(this.g.pl.x - this.x, this.g.pl.z - this.z), 4, dt); } }
    else { a.pose = this.phone && this.pause > 0 ? this.txt ? 'text' : 'phone' : 'idle'; a.face.chat = a.pose === 'phone'; if (this.pause > 0) { this.pause -= dt; this.sp = damp(this.sp, 0, 8, dt); } else { corner(this.b, this.k, this.off, o); if (this.move(dt, o.x, o.z, this.base) < 1.4) this.next(); if (this.phone && r() < dt * .03) this.pause = 5 + r() * 8; } }
    a.near = d < 26; if (d < 7 && !this.fear) { if ((this.lk = (this.lk || 0) - dt) < 0) { this.lk = 2 + r() * 5; this.see = r() < .6; } a.eye = this.see || this.face ? this.g.pl.a.where('Head', a.eyeV ||= this.g.camF.clone()) : null; } else a.eye = null; a.face.mood = this.fear > 0 ? 'W' : 'N';
    this.settle(dt, d < 60); a.update(dt, this.sp);
  }
  rejoin() { const w = W.unwarp(this.x, this.z, p2); let i = 0, j = 0; while (i < NI - 2 && w.u > U[i + 1]) i++; while (j < NJ - 2 && w.v > V[j + 1]) j++; this.b = blockAt(i, j); let bd = 1e9; for (let k = 0; k < 4; k++) { corner(this.b, k, 2, o); const d = Math.hypot(o.x - this.x, o.z - this.z); if (d < bd) bd = d, this.k = k; } }
  next() { const b = this.b, k = this.k; if (r() < .28) { const [di, dj, nk] = r() < .5 ? [k === 0 || k === 3 ? -1 : 1, 0, [1, 0, 3, 2][k]] : [0, k < 2 ? -1 : 1, [3, 2, 1, 0][k]], i = di ? (di < 0 ? b.i - 1 : b.i + b.n) : k === 0 || k === 3 ? b.i : b.i + b.n - 1, j = dj ? (dj < 0 ? b.j - 1 : b.j + b.n) : k < 2 ? b.j : b.j + b.n - 1; if (i >= 0 && j >= 0 && i < NI - 1 && j < NJ - 1) { this.b = blockAt(i, j); this.k = nk; return; } } this.dir ||= r() < .5 ? 1 : 3; this.k = (k + this.dir) % 4; }
}
const HIT = {};
export class Crowd {
  constructor(g, n) { this.g = g; this.n = n; this.list = []; this.t = 0; }
  spawn() {
    const g = this.g, P = g.focus, w = W.cellAt(P.x, P.z, p2); if (!w.in && Math.min(Math.abs(w.u - W.CU0), Math.abs(w.u - W.CU1), Math.abs(w.v - W.CV0), Math.abs(w.v - W.CV1)) > 40) return this.locals(P); for (let t = 0; t < 8; t++) { let i = 0, j = 0; while (i < NI - 2 && w.u > U[i + 1]) i++; while (j < NJ - 2 && w.v > V[j + 1]) j++; i = clamp(i + Math.floor(r() * 3) - 1, 0, NI - 2); j = clamp(j + Math.floor(r() * 3) - 1, 0, NJ - 2); const b = blockAt(i, j), k = Math.floor(r() * 4), off = 1.2 + r() * 1.7; corner(b, k, off, o); const ax = o.x, az = o.z; corner(b, (k + 1) % 4, off, o); const s = r(), x = lerp(ax, o.x, s), z = lerp(az, o.z, s), dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > 95 || d < (g.warm ? 9 : 30) || (!g.warm && d < 62 && (dx * g.camF.x + dz * g.camF.z) / d > .3)) continue;
      const ware = b.kind === 'ware' || b.kind === 'dock', p = new Ped(g, ware && r() < .7 ? 'docker' : NAMES[Math.floor(r() * (NAMES.length - (r() < .8 ? 1 : 0)))], x, z, { b, k: (k + 1) % 4, off, phone: r() < .3 }); if (r() < .13) { p.home = r() < .5 ? 'phone' : 'talk'; p.yaw = r() * TAU; if (p.home === 'talk') { const q = new Ped(g, NAMES[Math.floor(r() * 10)], x + Math.sin(p.yaw) * 1.15, z + Math.cos(p.yaw) * 1.15, { b, k, off, home: 'talk', yaw: p.yaw + Math.PI }); q.a.time = r() * 9; this.list.push(q); } } this.list.push(p); return; }
  }
  update(dt) {
    const g = this.g, P = g.focus; this.t -= dt; if (this.t <= 0) { this.t = .2; const X = g.extras; if (this.list.length < (X ? Math.min(this.n, 4) : this.n)) X ? this.locals(P) : this.spawn(); } this.f = (this.f || 0) + 1;
    for (let i = this.list.length - 1; i >= 0; i--) { const p = this.list[i], dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), beh = dx * g.camF.x + dz * g.camF.z < -6; if (!p.keep && (d > 118 || (p.hp <= 0 && p.downT > 16 && (d > 40 || beh)))) { p.a.dispose(); this.list.splice(i, 1); continue; } if (g.extras && !p.keep && !p.down && p.hp > 0 && p.state !== 'flee' && d > g.extras.out && !p.y_) { g.extras.back(p); p.a.dispose(); this.list.splice(i, 1); continue; } p.d = d; p.a.show(!beh || d < 14); const lod = d > 55 || beh; if (lod && (this.f + i) % 3) { p.acc = (p.acc || 0) + dt; continue; } p.update(Math.min(.12, dt + (p.acc || 0)), d); p.acc = 0; }
  }
  locals(P) {                                                           // a few people hang around the country stops
    const g = this.g; for (const n of ['village', 'airfield', 'view', 'pump']) { const s = g.at(n), d0 = Math.hypot(s.x - P.x, s.z - P.z); if (d0 > 130 || this.list.length > this.n * .6) continue; const a = r() * TAU, R = 5 + r() * (n === 'village' ? 30 : 13), x = s.x + Math.cos(a) * R, z = s.z + Math.sin(a) * R * .7; if (Math.hypot(x - P.x, z - P.z) < 14 || W.onRoad(x, z) && W.roadD(x, z) < 5.2 || W.collide(x, z, .5, H(x, z) + .3, 1.5, HIT)) return; const p = new Ped(g, NAMES[Math.floor(r() * 10)], x, z, { b: blocks[0], k: 0, home: r() < .5 ? 'phone' : r() < .6 ? 'talk' : 'idle' }); p.yaw = r() * TAU; this.list.push(p); return; }
  }
  scare(x, z, R, t) { this.g.extras?.scare(x, z, R, t); for (const p of this.list) if (Math.hypot(p.x - x, p.z - z) < R) p.scare(x, z, t); }
}

// ---------------------------------------------------------------- the patrol
export class Patrol {
  constructor(g) { this.g = g; this.cars = []; this.men = []; this.heat = 0; this.level = 0; this.seen = 0; this.lx = 0; this.lz = 0; this.t = 0; this.arrest = 0; this.cool = 0; }
  static TH = [0, 12, 45, 100, 180, 280];
  crime(pts, x, z, sure) { const g = this.g; if (g.noHeat || g.free?.calm) return; const near = sure || this.cars.some(c => Math.hypot(c.x - x, c.z - z) < 90) || this.men.some(c => Math.hypot(c.x - x, c.z - z) < 60) || g.crowd.list.some(p => !p.down && Math.hypot(p.x - x, p.z - z) < 45); if (!near) return; const cap = pts < 8 ? 40 : pts < 20 ? 120 : 400; if (this.heat < cap) this.heat = Math.min(cap, this.heat + pts); this.see(); this.relevel(); }
  set(level) { this.heat = Math.max(this.heat, Patrol.TH[level] + 1); this.see(); this.relevel(); }
  see() { this.lx = this.g.pl.x; this.lz = this.g.pl.z; this.seen = 0; }
  relevel() { let l = 0; while (l < 5 && this.heat >= Patrol.TH[l + 1]) l++; if (l > this.level) this.g.ui.heat(l, true); else if (l < this.level) this.g.ui.heat(l, false); this.level = l; }
  clear() { this.heat = 0; this.level = 0; this.arrest = 0; this.g.ui.heat(0, false); for (const m of this.men) { m.a.dispose(); } this.men = []; for (const c of this.cars) { c.siren = 0; if (Math.hypot(c.x - this.g.pl.x, c.z - this.g.pl.z) > 60) this.g.removeCar(c); else { c.driver = null; c.parked = true; c.thr = 0; c.brk = 1; } } this.cars = []; }
  get radius() { return 55 + this.level * 28; }
  spawnCar() {
    const g = this.g, P = g.pl; for (let k = 0; k < 24; k++) { const n = ringLane(P, 80, 230); if (!n) continue; const e = n.e, p = e.paths[0], s0 = Math.min(n.s, p.len * .8); pathAt(p, s0, o); const dx = o.x - P.x, dz = o.z - P.z, l = Math.hypot(dx, dz); if (l < 65 || (l < 150 && (dx * g.camF.x + dz * g.camF.z) / l > .5)) continue; if (g.cars.some(c => Math.hypot(c.x - o.x, c.z - o.z) < 9)) continue; const c = new Car('patrol', o.x, o.z, Math.atan2(o.dx, o.dz)); c.driver = 'cop'; c.siren = 1; c.ai = new Driver(c); c.ai.rush = true; c.ai.join({ e, l: 0, s: s0 }); c.vx = o.dx * 12; c.vz = o.dz * 12; c.hp = 130; c.boost = 1 + this.level * .05; g.cars.push(c); this.cars.push(c); return c; }
  }
  update(dt) {
    const g = this.g, P = g.pl, car = P.car, lvl = this.level; if (!lvl) { this.arrest = 0; return; } let sees = false; this.t -= dt; const spd = car ? car.speed : 0;
    if (this.t <= 0) { this.t = .5; const want = [0, 1, 2, 4, 5, 7][lvl]; if (this.cars.filter(c => !c.dead).length < Math.min(want, g.Q.cops)) this.spawnCar(); }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz); if (d > 330 || c.driver === 'player' || (c.dead && d > 70) || c.sunk) { if (c.driver !== 'player') g.removeCar(c); this.cars.splice(i, 1); continue; } if (c.dead || c.hp <= 0) { c.siren = 0; c.thr = 0; c.brk = 1; continue; } c.lights = 1;
      c.losT = (c.losT || 0) - dt; if (c.losT <= 0) { c.losT = .3; c.los = d < 120 && W.sweep(c.x, c.y + 1.3, c.z, P.x, P.y + 1.2, P.z) > .985; } if (c.los && !g.hidden) sees = true;
      if (c.crew === 0) { c.thr = 0; c.brk = 1; c.inS = 0; continue; }                                      // officer is out of the car
      const a = c.ai; if (c.ease > 0) { c.ease -= dt; c.thr = c.ease > .5 ? -.75 : 0; c.brk = c.ease > .5 ? 0 : .6; c.inS = 0; c.hand = 0; continue; } if (car && d < 6.2 && spd < 6 && c.speed < 4) { c.push = (c.push || 0) + dt; if (c.push > .9) { c.push = 0; c.ease = 2 + r() * 1.4; } } const still = !car || spd < 2.2; if (still && d < 17 && c.los) { c.thr = 0; c.brk = 1; if (c.speed < 2.5) { this.officer(c); } continue; }
      const kx = sees || c.los ? P.x : this.lx, kz = sees || c.los ? P.z : this.lz, kd = Math.hypot(kx - c.x, kz - c.z);
      if (kd < 55 && (c.los || kd < 30)) { const lead = car ? clamp(d / 26, 0, .9) : 0, tx = kx + (car ? car.vx * lead : 0), tz = kz + (car ? car.vz * lead : 0), an = wrap(Math.atan2(tx - c.x, tz - c.z) - c.yaw); c.inS = clamp(an * 1.9, -1, 1); let want = car ? clamp(spd + 5 + d * .28, 9, 50) : clamp(d * .55, 0, 16); if (Math.abs(an) > .8) want = Math.min(want, 10); if (lvl < 2 && d < 9 && car) want = Math.min(want, spd + 1); a.drive(dt, want); c.hand = Math.abs(an) > 1.3 && c.sf > 9 ? 1 : 0; a.lost = 9; }
      else { a.re = (a.re || 0) - dt; if (a.re <= 0) { a.re = 2.2; const from = a.e ? a.e.b : W.nearestNode(c.x, c.z), to = W.nearestNode(kx, kz); a.plan = W.route(from, to).slice(1); } const w = a.follow(dt, g, 16 + lvl * 2.6), gap = a.ahead(g, 16); a.drive(dt, gap < 6 ? Math.min(w, 5 + gap) : w); }
    }
    for (let i = this.men.length - 1; i >= 0; i--) if (this.man(this.men[i], dt)) sees = true; else if (this.men[i].gone) { this.men[i].a.dispose(); this.men.splice(i, 1); }
    if (sees) { this.see(); this.cool = 0; } else { this.seen += dt; const out = Math.hypot(P.x - this.lx, P.z - this.lz) > this.radius; this.cool += dt * (out ? 1.4 : .65) / (8 + lvl * 4.5); if (this.cool >= 1) { this.clear(); g.ui.toast('Lost them. Heat is off.'); g.stats.escapes = (g.stats.escapes || 0) + 1; g.emit('cool'); } } this.sees = sees;
    if (this.grab) { this.arrest += dt; if (this.arrest > 3.4) { this.arrest = 0; g.booked(); } } else this.arrest = Math.max(0, this.arrest - dt * 2); this.grab = false;
  }
  officer(c) { const g = this.g, s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = c.x + k * 1.6, z = c.z - s * 1.6, m = new Ped(g, this.level > 3 ? 'vest' : 'patrol', x, z, { car: c, brave: 1, hp: 90, fireT: 1 + r(), cop: 1 }); m.yaw = c.yaw; c.crew = 0; if (!c.busy) { c.door = 1; c.doorT = .9; } this.men.push(m); }
  man(m, dt) {
    const g = this.g, P = g.pl, d = Math.hypot(P.x - m.x, P.z - m.z), a = m.a; m.d = d; if (m.down) { m.fall(dt); if (m.hp <= 0 && m.downT > 12) m.gone = 1; if (m.hp <= 0 && !m.count) { m.count = 1; } a.aimT = 0; return false; } if (d > 90) { m.gone = 1; if (m.car && !m.car.dead) m.car.crew = 1; return false; }
    m.lt = (m.lt || 0) - dt; if (m.lt <= 0) { m.lt = .3; m.los = d < 70 && W.sweep(m.x, m.y + 1.5, m.z, P.x, P.y + 1.2, P.z) > .985; } const car = P.car, away = car && car.speed > 6;
    if (away && m.car && !m.car.dead) { if (m.move(dt, m.car.x, m.car.z, 5.6) < 3) { m.gone = 1; m.car.crew = 1; } a.aimT = 0; } else if (d < 1.9 && (!car || car.speed < 2)) { m.move(dt, P.x, P.z, 0); a.aimT = this.level > 1 ? 1 : 0; if (!P.down) this.grab = true; }
    else { const shoot = this.level >= 3 && m.los && d < 32; if (shoot && d < 9) { m.move(dt, P.x, P.z, 0); } else m.move(dt, m.los ? P.x : this.lx, m.los ? P.z : this.lz, d > 5 ? 5.0 : 3.4); a.aimT = shoot ? 1 : 0; if (shoot) { m.yaw = dampA(m.yaw, Math.atan2(P.x - m.x, P.z - m.z), 10, dt); m.fireT -= dt; if (m.fireT <= 0) { m.fireT = .45 + r() * .7; g.enemyShot(m, d); } } } m.settle(dt, true); a.update(dt, m.sp); return m.los;
  }
}
