// Free Will: the same city with no story in it, and the rules in your own hands. It keeps its own save.
import * as THREE from 'three';
import * as W from './world.js';
import { SPEC } from './cars.js';
import { HOMES } from './store.js';
import { JOBS } from './story.js';
import { adorn } from './gear.js';
import { icon } from './icons.js';
import { clamp, TAU } from './util.js';
const { H } = W, r = Math.random, $ = s => document.querySelector(s);
const PLACES = [['Alta Velha', -560, -440], ['Centro', 60, -40], ['Baixa', -260, 330], ['Marginal beach', 160, 610], ['Docas', 1060, 240], ['Marina Oeste', -830, 700], ['Serra do Vento', 620, -560], ['Castle', -292, -1290], ['Mountain village', -1000, -1560], ['Observatory', -900, -1860], ['Vineyards', -1800, 100], ['Vila Sal', -2010, 610], ['Airfield', 2020, -98], ['Ilha das Cinzas', 2130, 20]];
const PEOPLE = [['ines', 'Inês'], ['bia', 'Bia'], ['marta', 'Dona Marta'], ['tavares', 'Tavares'], ['tomas', 'Telmo'], ['duarte', 'Quintela'], ['ana', 'Ana'], ['rita', 'Rita'], ['leonor', 'Leonor'], ['zeca', 'Zeca'], ['davi', 'Davi'], ['rui', 'Rui'], ['nuno', 'Nuno'], ['docker', 'Docker'], ['patrol', 'Patrol officer'], ['vest', 'Patrol, armoured']];
const SWITCH = [['god', 'Nothing hurts you'], ['tough', 'Cars never break'], ['fly', 'Fly'], ['leap', 'Super jump'], ['fast', 'Run like the wind'], ['turbo', 'Turbo cars'], ['moon', 'Moon gravity'], ['slow', 'Slow motion'], ['ammo', 'Endless rounds']];
const SKY = [['Dawn', 6.7], ['Noon', 12.5], ['Sunset', 18.35], ['Night', 22.5]], RAIN = [['Clear', 0], ['Drizzle', .45], ['Storm', 1]], BUSY = [['Empty', 0], ['Quiet', .45], ['Normal', 1], ['Packed', 1.4]], LAW = [['Off', -1], ['Normal', 0], ['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5]];
const DO = [['sky', 'Skydive', 'chute'], ['boom', 'Fireworks', 'spark'], ['cars', 'Rain cars', 'car'], ['push', 'Shockwave', 'wave'], ['fix', 'Repair and flip', 'gear'], ['cash', '€100,000', 'plus']];
const START = { god: 1, tough: 1, ammo: 1, law: 0, busy: 1, who: 'ines' }, HUE = [[8, 1.6, .5], [1, 5, 8], [7, 5, 1.2], [6, 1, 6], [1.2, 7, 2], [8, 7, 6]];
export class Free {
  constructor(g) { this.g = g; this.on = false; this.high = false; this.r = {}; this.toys = []; this.shells = []; this.warmed = 0; }
  // a blank page: rich, free, every door open, no story waiting
  begin(save) {
    const g = this.g, s = g.stats; this.on = true; Object.assign(s, { cash: 1000000, done: Object.fromEntries(JOBS.map(j => [j.id, 1])), homes: Object.fromEntries(HOMES.map(h => [h.id, 1])), free: { ...START } }); g.pl.gun = true; g.pl.ammo = 250;
    if (save) g.restore(save); this.r = s.free = { ...START, ...s.free }; if (this.r.law > 0) this.r.law = 0; this.n0 ||= { t: g.traffic.n, c: g.crowd.n, x: g.extras?.n }; this.apply();
    g.ui.tab = 'free'; if (!save) { setTimeout(() => g.ui.banner('Free Will', 'No story. No rules. Your city.'), 900); setTimeout(() => g.ui.toast(g.in.touch ? 'Tap the star for powers, cars and places.' : 'Press G for powers, cars and places.'), 4200); }
  }
  apply() {
    const g = this.g, R = this.r, n = this.n0; g.god = !!R.god; this.calm = R.law === -1; g.traffic.n = Math.round(n.t * R.busy); g.crowd.n = Math.round(n.c * Math.min(1.15, R.busy)); if (g.extras) g.extras.n = Math.round(n.x * Math.min(1.15, R.busy)); if (this.calm) g.patrol.clear(); if (!R.slow && g.slow === .4) g.slow = 1; this.be(R.who); if (R.rain !== undefined) { g.rainT = R.rain; g.nextRain = 1e9; } g.ui.ammo(g.pl); g.touchPads?.();
  }
  // every frame, before people move
  tick(dt) {
    const g = this.g, R = this.r, p = g.pl, c = p.car; if (R.slow && g.slow === 1) g.slow = .4; if (R.stop) g.clock = R.at ?? (R.at = g.clock); if (R.ammo && p.gun && p.ammo < 250) p.ammo = 250;
    if (this.last && this.last !== c) { this.last.tough = 0; if (this.last.s0) { this.last.s = this.last.s0; this.last.s0 = null; } this.last = null; }
    if (c) { this.last = c; c.tough = R.tough && !c.fly ? 1 : 0; if (c.tough) { c.fire = 0; if (c.hp < 100) c.hp = 100; } if (!c.fly && !c.boat) { if (R.turbo && !c.s0) { const s = c.s0 = c.s; c.s = { ...s, a: s.a * 1.55, P: s.P * 2.5 + 60, top: s.top * 1.4 + 6, mu: s.mu * 1.22 }; } else if (!R.turbo && c.s0) { c.s = c.s0; c.s0 = null; } } }
    this.high = !c && !p.tram && p.y > Math.max(0, H(p.x, p.z)) + 3.5; this.show(dt); if ((this.ct = (this.ct || 0) - dt) < 0) { this.ct = 1; this.cull(); }
  }
  // gravity, on top of what each car already feels
  fall(h) { if (!this.r.moon) return; for (const c of this.g.cars) { if (c.fly || c.boat || c.dead && !c.air) continue; if (c.driver === 'player' && c.D) { if (c.D.air) c.D.vy += 7.2 * h; } else if (c.air) c.vy += 8.4 * h; } }
  // the highest roof under your feet
  floor(x, z, y) { let t = -99; W.solids.near(x, z, .1, o => { if (o.off || o.y1 > y + .7 || o.y1 <= t || o.c && o.r < .9) return; if (o.c) { if (Math.hypot(x - o.c[0], z - o.c[1]) > o.r) return; } else for (let k = 0; k < 4; k++) if ((x - o.q[k][0]) * o.n[k][0] + (z - o.q[k][1]) * o.n[k][1] > 0) return; t = o.y1; }); return t; }
  cull() { const g = this.g, F = g.focus; for (let i = this.toys.length - 1; i >= 0; i--) { const c = this.toys[i], d = Math.hypot(c.x - F.x, c.z - F.z); if (c.gone) this.toys.splice(i, 1); else if (c !== g.pl.car && c !== g.ride.c && (d > 260 || d > 30 && (c.dead || c.sunk) || d > 50 && i < this.toys.length - 18)) { this.toys.splice(i, 1); c.obj ? g.crafts.kill(c) : g.removeCar(c); } } }
  // ---- what stops you, in plain words
  busy() { const g = this.g; return g.shops?.in ? 'Step outside first.' : g.jobs.cur ? 'Finish the race first, or leave it.' : g.pl.dead ? 'In a moment.' : g.cut || g.store?.open ? 'Not right now.' : null; }
  loose() { const g = this.g, p = g.pl; if (g.ride.on) g.ride.drop(); if (p.tram) g.trams.leave(); const c = p.car; if (c) { g.exit(true); if (c.fly && !c.ground) { const i = this.toys.indexOf(c); if (i >= 0) this.toys.splice(i, 1); g.crafts.kill(c); } } p.fall = null; p.down = 0; p.tilt = 0; p.a.limp = 0; p.air = 0; p.vy = 0; p.swim = false; p.leave = 0; return c; }
  dry(x, z) { const l = W.nearestLane(x, z); return l ? { x: l.x, z: l.z, yaw: Math.atan2(l.dx, l.dz) } : { ...this.g.at('garage'), yaw: 0 }; }
  space(x, z, R, me) { const g = this.g; for (const k of [...g.cars]) if (k !== me && !k.show && !k.fly && !k.boat && Math.hypot(k.x - x, k.z - z) < R) g.removeCar(k); }
  // ---- anything with an engine, right here, and you are already in it
  get(k) {
    const g = this.g, p = g.pl, no = this.busy(); if (no) return g.ui.toast(no); const old = this.loose(), X = old || p, yaw = old ? old.yaw : g.camYaw; if (old && !old.gone && this.toys.includes(old)) { this.toys.splice(this.toys.indexOf(old), 1); old.obj ? g.crafts.kill(old) : g.removeCar(old); }
    let c; if (k === 'plane') { const C = [[.58, .10, .05], [.03, .15, .30], [.62, .38, .04], [.03, .24, .22]][Math.floor(r() * 4)]; c = g.crafts.make({ t: 'plane', x: X.x, z: X.z, yaw, c: C, o: null }); c.y = Math.max(0, H(X.x, X.z)) + 240; c.ground = 0; c.v = 50; c.pow = .8; c.vy = 0; c.vx = Math.sin(yaw) * 50; c.vz = Math.cos(yaw) * 50; this.toys.push(c); }
    else if (k === 'boat') { c = g.crafts.ready('boat'); if (!c) return g.ui.toast('Every boat is out. Try again in a moment.'); this.hop(); }
    else { const l = W.nearestLane(X.x, X.z, { x: Math.sin(yaw), z: Math.cos(yaw) }), near = l && Math.hypot(l.x - X.x, l.z - X.z) < 30, wet = H(X.x, X.z) < .3, q = near || wet ? { x: l.x, z: l.z, yaw: Math.atan2(l.dx, l.dz) } : { x: X.x, z: X.z, yaw }; if (wet && !near) this.hop(); this.space(q.x, q.z, 7); c = g.addCar(k, q.x, q.z, q.yaw, { mine: 1 }); c.keepT = 1e9; this.toys.push(c); }
    p.x = c.x; p.z = c.z; g.take(c); g.camYaw = c.yaw; g.camPitch = .12; g.warm = Math.max(g.warm, 12); g.focus.x = c.x; g.focus.z = c.z; if (c.fly) g.ui.toast(g.in.touch ? 'You are in the air. Stick up climbs, sideways turns.' : 'You are in the air. Arrows climb and dive, A and D turn, E jumps out.'); return c;
  }
  hop() { const g = this.g; g.fade = 1; g.fadeTo(0, .8); g.warm = 45; }
  // ---- anywhere, car and all
  go(x, z) {
    const g = this.g, p = g.pl, no = this.busy(); if (no) return g.ui.toast(no); const c = p.car && !p.car.fly && !p.car.boat ? p.car : null; if (!c) this.loose(); const wild = H(x, z) > .5 && W.roadD(x, z) > 60 && !W.cellAt(x, z, {}).in, q = wild && !c ? { x, z, yaw: g.camYaw } : this.dry(x, z); this.hop();
    if (c) { if (g.ride.on) g.ride.drop(); this.space(q.x, q.z, 8, c); Object.assign(c, { x: q.x, z: q.z, y: H(q.x, q.z), yaw: q.yaw, vx: 0, vz: 0, vy: 0, w: 0, air: 0, D: null }); p.x = q.x; p.z = q.z; g.camYaw = q.yaw; g.focus.x = q.x; g.focus.z = q.z; } else { const s = c ? 0 : 4.2; g.place(q.x + Math.cos(q.yaw) * (wild ? 0 : s), q.z - Math.sin(q.yaw) * (wild ? 0 : s), q.yaw); }
    g.ui.toast(W.districtAt(q.x, q.z)); g.ui.way = null; g.ui.reroute();
  }
  // ---- who you are
  be(k) {
    const g = this.g, p = g.pl, o = p.a; this.r.who = k; if (o.name === k || !PEOPLE.some(q => q[0] === k)) return; if (g.ride.on) g.ride.drop(); const a = g.cast.make(k, g.scene); a.root.position.copy(o.root.position); a.root.rotation.copy(o.root.rotation); a.b[g.cast.ix['R Hand']].add(g.gunM); p.a = a; o.dispose(); g.cr.drivers(g.cast, [k]); g.cr.me = k; a.show(!p.car); const f = g.stats.fit; if (f) adorn(a, f.e || 0, f.k || 0);
  }
  // ---- showing off
  act(k) {
    const g = this.g, p = g.pl, F = g.focus, no = k === 'cash' ? null : this.busy(); if (no) return g.ui.toast(no);
    if (k === 'cash') { g.stats.cash += 100000; g.ui.cash(g.stats.cash, 100000); g.au.coin(); return; }
    if (k === 'fix') { const c = p.car; if (!c || c.fly || c.boat) return g.ui.toast('Get in a car first.'); Object.assign(c, { hp: 100, dmg: 0, fire: 0, roll: 0, pitch: 0, vx: 0, vz: 0, vy: 0, w: 0, air: 0, D: null, y: H(c.x, c.z) }); g.au.spray(); g.ui.toast('Good as new.'); return; }
    if (k === 'sky') { const x = F.x, z = F.z; this.loose(); p.x = x; p.z = z; p.y = Math.max(0, H(x, z)) + 620; p.fall = { vx: 0, vz: 0, vy: 0, open: 0, t: 0 }; g.warm = 20; g.ui.toast(g.in.touch ? 'Tap the parachute when you are ready.' : 'Space opens the parachute.'); g.touchPads?.(); return; }
    if (k === 'boom') { const s = Math.sin(g.camYaw), q = Math.cos(g.camYaw); for (let i = 0; i < 16; i++) { const a = (r() - .5) * 74, d = 70 + r() * 50; this.shells.push({ w: i * .55 + r() * .3, x: F.x + s * d + q * a, z: F.z + q * d - s * a, y: 0, up: 46 + r() * 22, c: HUE[Math.floor(r() * HUE.length)], t: 0 }); } return; }
    if (k === 'cars') { const s = Math.sin(g.camYaw), q = Math.cos(g.camYaw), K = Object.keys(SPEC).filter(n => !['plane', 'boat', 'bus', 'patrol'].includes(n)); for (let i = 0; i < 8; i++) { const a = (r() - .5) * 26, d = 16 + r() * 26, x = F.x + s * d + q * a, z = F.z + q * d - s * a; if (W.collide(x, z, 2, H(x, z) + .5, 1.5, {})) continue; const c = g.addCar(K[Math.floor(r() * K.length)], x, z, r() * TAU, { mine: 1 }); c.y = H(x, z) + 24 + i * 7; c.air = 1; c.vy = -2; c.w = (r() - .5) * 4; c.sleep = false; this.toys.push(c); } g.au.whoosh(); return; }
    if (k === 'push') {
      const R = 48; g.au.boom(F.x, F.z); g.shake = 1; for (let i = 0; i < 70; i++) { const a = i / 70 * TAU, x = F.x + Math.sin(a) * 2, z = F.z + Math.cos(a) * 2; g.fx.emit(x, H(x, z) + .5, z, { vx: Math.sin(a) * 30, vz: Math.cos(a) * 30, vy: .4, life: .9, s: .9, gs: 5, c: [.72, .68, .60], a: .42, dr: 1.6 }); }
      for (const c of g.cars) { if (c === p.car || c.show || c.fly) continue; const dx = c.x - F.x, dz = c.z - F.z, d = Math.hypot(dx, dz) || 1; if (d > R) continue; const f = 1 - d / R; c.sleep = false; c.parked = true; if (c.driver === 'ai') g.bail(c); c.vx += dx / d * 24 * f; c.vz += dz / d * 24 * f; c.vy = 9 * f + 1; c.air = 1; c.w = (r() - .5) * 7 * f; }
      for (const w of [...g.wk]) { const dx = w.x - F.x, dz = w.z - F.z, d = Math.hypot(dx, dz) || 1; if (w !== p && d < 30 && !(w.hp > 1e8)) w.hit(dx / d * 9 * (1 - d / 34), dz / d * 9 * (1 - d / 34), 0); } g.crowd.scare(F.x, F.z, 70, 8);
    }
  }
  show(dt) {
    const g = this.g, fx = g.fx; for (let i = this.shells.length - 1; i >= 0; i--) { const s = this.shells[i]; if (s.w > 0) { s.w -= dt; if (s.w <= 0) { s.y = Math.max(0, H(s.x, s.z)) + 1; g.au.whoosh(); } continue; } s.t += dt; s.y += (s.up * 1.25) * Math.max(.1, 1 - s.t * .62) * dt; fx.emit(s.x, s.y, s.z, { vx: (r() - .5), vz: (r() - .5), vy: -4, life: .5, s: .34, c: [7, 4.5, 2], a: .8, add: 1, dr: 1 });
      if (s.t > 1.35) { this.shells.splice(i, 1); const n = g.Q.parts > 260 ? 64 : 40, C = s.c, D = HUE[Math.floor(r() * HUE.length)]; for (let k = 0; k < n; k++) { const u = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - u * u), v = 17 + r() * 4; fx.emit(s.x, s.y, s.z, { vx: Math.cos(a) * q * v, vy: u * v, vz: Math.sin(a) * q * v, life: 1.5 + r() * .7, s: .62, c: k % 4 ? C : D, a: 1, add: 1, dr: 1.15, g: 4.2 }); } fx.flash(s.x, s.y, s.z, 90, .25); g.au.boom(s.x, s.z); g.crowd.list.forEach(p => { if (p.d < 50 && !p.fear) p.yaw = Math.atan2(s.x - p.x, s.z - p.z); }); } }
  }
  // ---- the page in the phone
  html() {
    const R = this.r, g = this.g, chip = (k, L, v) => `<div class="chips" data-c="${k}">${L.map(([n, x]) => `<button data-v="${x}" aria-pressed="${x === v}">${/^\d$/.test(n) ? '★' + n : n}</button>`).join('')}</div>`, h = Math.floor(g.clock), m = Math.floor(g.clock % 1 * 60);
    return `<h3>Free Will</h3><div class="acts">${DO.map(([k, n, i]) => `<button data-do="${k}">${icon(i)}<span>${n}</span></button>`).join('')}</div>
<h4>Get in</h4><div class="rides">${Object.entries(SPEC).map(([k, s]) => `<button data-get="${k}">${icon(k === 'plane' ? 'throttle' : k === 'boat' ? 'wave' : 'car')}<b>${s.name}</b><small>${k === 'plane' ? 'Starts in the air' : k === 'boat' ? 'Takes you to the water' : Math.round(s.top * 3.6) + ' km/h'}</small></button>`).join('')}</div>
<h4>Powers</h4><div class="tgs">${SWITCH.map(([k, n]) => `<button data-t2="${k}" aria-pressed="${!!R[k]}">${n}<i></i></button>`).join('')}</div>
<h4>Patrol</h4>${chip('law', LAW, g.patrol.level || R.law)}
<h4>People and traffic</h4>${chip('busy', BUSY, R.busy)}
<h4>Sky <em id="fwt">${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</em></h4><input id="fwc" type="range" min="0" max="23.9" step=".1" value="${g.clock.toFixed(1)}" aria-label="Time of day">${chip('sky', SKY, null)}${chip('rain', RAIN, g.nextRain > 1e8 ? g.rainT : null)}<div class="tgs one"><button data-t2="stop" aria-pressed="${!!R.stop}">Hold the sun where it is<i></i></button></div>
<h4>Go to</h4><div class="chips go">${PLACES.map(([n], i) => `<button data-go="${i}">${n}</button>`).join('')}</div>
<h4>Be</h4><div class="chips">${PEOPLE.map(([k, n]) => `<button data-who="${k}" aria-pressed="${k === R.who}">${n}</button>`).join('')}</div>`;
  }
  bind(close) {
    const g = this.g, R = this.r, all = (s, f) => { for (const b of document.querySelectorAll('.ph ' + s)) b.onclick = () => f(b); }, one = (b, sel) => { for (const q of b.parentNode.querySelectorAll(sel || 'button')) q.setAttribute('aria-pressed', q === b); }, clock = () => { const t = $('#fwt'), h = Math.floor(g.clock), m = Math.floor(g.clock % 1 * 60); if (t) t.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; if (R.stop) R.at = g.clock; };
    all('[data-do]', b => { if (b.dataset.do !== 'cash') close(); this.act(b.dataset.do); }); all('[data-get]', b => { close(); this.get(b.dataset.get); }); all('[data-go]', b => { close(); this.go(PLACES[b.dataset.go][1], PLACES[b.dataset.go][2]); });
    all('[data-t2]', b => { const k = b.dataset.t2; R[k] = R[k] ? 0 : 1; if (k === 'stop') R.at = R.stop ? g.clock : undefined; b.setAttribute('aria-pressed', !!R[k]); this.apply(); }); all('[data-who]', b => { one(b); this.be(b.dataset.who); });
    all('[data-c] button', b => { const k = b.parentNode.dataset.c, v = +b.dataset.v; one(b); if (k === 'law') { const no = v > 0 && this.busy(); if (no) { g.ui.toast(no); return; } R.law = v < 0 ? -1 : 0; this.apply(); if (v > 0) { g.patrol.clear(); g.patrol.set(v); } else if (!v) g.patrol.clear(); } else if (k === 'busy') { R.busy = v; this.apply(); this.thin(); g.warm = 30; } else if (k === 'sky') { g.clock = v; $('#fwc').value = v; clock(); } else if (k === 'rain') { R.rain = v; g.rainT = v; g.rain = v; g.nextRain = 1e9; } });
    const c = $('#fwc'); c.oninput = () => { g.clock = +c.value; clock(); };
  }
  // fewer means fewer now, not in five minutes
  thin() { const g = this.g, T = g.traffic, C = g.crowd; while (T.list.length > T.n) { const c = T.list.pop(); if (c.driver === 'ai') g.removeCar(c); } for (let i = C.list.length - 1; i >= 0 && C.list.length > C.n; i--) { const p = C.list[i]; if (p.keep) continue; p.a.dispose(); C.list.splice(i, 1); } const X = g.extras; while (X && X.list.length > X.n) { const e = X.list.pop(); if (e.st) { e.st.free = 1; e.st.used = 0; } } }
}
