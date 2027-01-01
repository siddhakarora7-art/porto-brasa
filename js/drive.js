// The car you drive. Four wheels on springs, each with its own load, slip and spin; an engine with a torque curve, clutch,
// gearbox and differential; weight that moves as you brake, turn and accelerate. Everybody else uses the simpler model in cars.js.
import { clamp, damp, lerp } from './util.js';
import { H, lift, ground } from './world.js';
const G0 = 9.81, RHO = 1.2, PI30 = 30 / Math.PI;
// torque by engine speed, as a share of the peak; idle and red line in rpm
const ENG = {
  four: { idle: 850, red: 6600, J: .11, c: [[0, .55], [.2, .74], [.4, .92], [.6, 1], [.8, .95], [.92, .84], [1, .72]] },
  six: { idle: 750, red: 6900, J: .15, c: [[0, .62], [.2, .82], [.4, .95], [.62, 1], [.82, .95], [1, .78]] },
  v8: { idle: 950, red: 8200, J: .13, c: [[0, .52], [.2, .70], [.4, .86], [.6, .96], [.76, 1], [.9, .96], [1, .86]] },
  turbo: { idle: 1000, red: 7400, J: .11, lag: .38, c: [[0, .42], [.2, .58], [.36, .90], [.5, 1], [.7, .98], [.86, .88], [1, .70]] },
  diesel: { idle: 700, red: 4300, J: .32, lag: .28, c: [[0, .50], [.22, .74], [.36, .97], [.5, 1], [.7, .92], [.86, .78], [1, .55]] },
};
// ff: weight on the front, h: height of the centre of gravity, f: spring rate in hertz, rl: body roll at 1 g in degrees, v1: speed first gear runs out at,
// lsd: how firmly the differential locks, cl: downforce front and rear, bb: brake balance, arb: front share of the anti-roll bars
const RIG = {
  hatch: { e: 'four', ff: .61, h: .52, f: 1.45, rl: 4.6, v1: 13, lsd: .06, cl: [0, .02], bb: .68, arb: .50, sh: .22 },
  sedan: { e: 'four', ff: .55, h: .52, f: 1.38, rl: 4.4, v1: 14, lsd: .10, cl: [0, .03], bb: .65, arb: .56, sh: .20 },
  taxi: { e: 'four', ff: .55, h: .53, f: 1.30, rl: 5.0, v1: 14, lsd: .08, cl: [0, .02], bb: .65, arb: .56, sh: .22 },
  patrol: { e: 'six', ff: .54, h: .49, f: 1.70, rl: 3.1, v1: 16, lsd: .28, cl: [.05, .12], bb: .64, arb: .56, sh: .14 },
  sport: { e: 'v8', ff: .45, h: .42, f: 2.15, rl: 1.9, v1: 23, lsd: .48, cl: [.55, .95], bb: .60, arb: .60, sh: .07 },
  rally: { e: 'turbo', ff: .54, h: .46, f: 1.62, rl: 3.4, v1: 15, lsd: .55, cl: [.10, .30], bb: .60, arb: .48, sh: .10 },
  coupe: { e: 'six', ff: .52, h: .49, f: 1.62, rl: 3.4, v1: 17, lsd: .30, cl: [.05, .10], bb: .64, arb: .62, sh: .15 },
  suv: { e: 'six', ff: .54, h: .60, f: 1.28, rl: 5.6, v1: 13, lsd: .20, cl: [0, 0], bb: .65, arb: .58, sh: .22 },
  van: { e: 'diesel', ff: .50, h: .66, f: 1.36, rl: 5.8, v1: 10, lsd: .08, cl: [0, 0], bb: .62, arb: .66, sh: .28 },
  pickup: { e: 'diesel', ff: .55, h: .62, f: 1.34, rl: 5.4, v1: 12, lsd: .30, cl: [0, 0], bb: .66, arb: .60, sh: .24 },
  bus: { e: 'diesel', ff: .42, h: .78, f: 1.18, rl: 5.0, v1: 7, lsd: .05, cl: [0, 0], bb: .55, arb: .60, sh: .34 },
};
// what the driving aids do. mu: extra bite in the tyres, tv: how eagerly the car follows your hands, cas: how much the wheels find the direction of travel by themselves, k: how far past the grip peak full steering goes
export const AIDS = [
  { name: 'Full', abs: 1, tc: 1.05, cut: .9, stm: 1, cas: .88, k: 1.12, yd: 1.7, mu: 1.34, tv: 1.0 },
  { name: 'Sport', abs: 1, tc: 3, cut: .20, stm: .10, cas: .84, k: 1.18, yd: 1.2, mu: 1.18, tv: .55 },
  { name: 'Off', abs: 0, tc: 0, stm: 0, cas: .66, k: 1.4, yd: .5, mu: 1, tv: 0 },
];
AIDS.push({ ...AIDS[2], yd: 2.4, cas: .88 }); // Tavares' sliding lesson: loose at the back, hard to spin
const torque = (e, x) => { const c = e.c; for (let i = 1; i < c.length; i++) if (x <= c[i][0]) { const a = c[i - 1], b = c[i]; return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])); } return Math.max(0, c[c.length - 1][1] - (x - 1) * 9); };
// grip against slip: rises to a peak at 1 and then falls away as the tyre slides
const grip = (r, loose) => loose ? Math.sin(1.32 * Math.atan(2.1 * r)) : Math.sin(1.42 * Math.atan(1.99 * r));
const at = h => h < .03 ? .002 : h, bump = (x, z) => .62 * Math.sin(x * 2.31 + z * 1.13) * Math.sin(z * 2.87 - x * .71) + .38 * Math.sin(x * 6.13 + 1.3) * Math.sin(z * 5.37);

// everything that follows from the size, weight, power and top speed of a car
export function rig(c) {
  const s = c.s, g = c.g, r = RIG[c.type] || RIG.sedan, e = ENG[r.e], m = s.m * 1000, a0 = g.wx[0], b0 = -g.wx[1], L = a0 + b0, zc = r.ff * L - b0, a = a0 - zc, b = b0 + zc, tw = g.tw, R = g.R, P = s.P * m; let pk = 0; for (let x = .2; x <= 1; x += .01) pk = Math.max(pk, torque(e, x) * x);
  const Tm = P / (pk * e.red / PI30), vt = s.top * 1.03, n = s.g, v = k => r.v1 * Math.pow(vt / r.v1, Math.pow((k - 1) / (n - 1), .86)), rat = Array.from({ length: n + 1 }, (_, k) => k ? (k === n ? .95 : 1) * e.red / PI30 * R / v(k) : 0), CdA = Math.max(.35, (P * .90 / s.top - .013 * m * G0) / (.5 * RHO * s.top * s.top));
  const wf = (r.f * 2 * Math.PI) ** 2, kf = m * (b / L) / 2 * wf, kr = m * (a / L) / 2 * wf * 1.16, need = m * G0 * r.h / (r.rl * Math.PI / 180), have = 2 * (kf + kr) * tw * tw, arb = Math.max(0, need - have) / (2 * tw * tw) / 2;
  return { s, m, a0, b0, zc, a, b, L, tw, R, r, e, Tm, rat, CdA, n, Fs: [m * G0 * b / L / 2, m * G0 * b / L / 2, m * G0 * a / L / 2, m * G0 * a / L / 2], k: [kf, kf, kr, kr], arb: [arb * 2 * r.arb, arb * 2 * (1 - r.arb)], cd: [2 * .30 * Math.sqrt(kf * m * (b / L) / 2), 2 * .30 * Math.sqrt(kr * m * (a / L) / 2)], Iz: m * a * b * .74, Ip: m * 1.30 * (L / 2.6) ** 2, Ir: m * .34 * (tw / .75) ** 2, Jw: 1.15 * (R / .32) ** 2 * Math.sqrt(m / 1200), Tb: 1.22 * s.mu * m * G0 * R };
}
function start(c, D) {
  const s = Math.sin(c.yaw), q = Math.cos(c.yaw), g = c.g, K = D.K, hs = []; D.lw = []; for (let i = 0; i < 4; i++) { const px = i & 1 ? -K.tw : K.tw, pz = i < 2 ? K.a0 : -K.b0, x = c.x + s * pz + q * px, z = c.z + q * pz - s * px; D.lw.push(at(lift(x, z))); hs.push(H(x, z) + D.lw[i]); } void g;
  D.th = (hs[0] + hs[1] - hs[2] - hs[3]) / 2 / K.L; D.ph = (hs[0] + hs[2] - hs[1] - hs[3]) / 4 / K.tw; D.Y = (hs[2] + hs[3]) / 2 + D.th * (K.b0 + K.zc); D.vy = (c.vx * s + c.vz * q) * D.th; D.thv = D.phv = 0; const v = c.vx * s + c.vz * q; D.om = [v, v, v, v].map(x => x / K.R); D.sy = [0, 0, 0, 0]; D.cl = [0, 0, 0, 0]; D.abs = [1, 1, 1, 1]; D.px = c.x; D.pz = c.z; D.air = 0; D.airT = 0; D.fz = K.Fs.slice(); D.rho = [0, 0, 0, 0]; D.sl = [0, 0, 0, 0]; c.air = 0;
}
// steering for anyone who is not you: the yaw rate that brings the car to a point, turned into how hard the front wheels should bite
export function steerTo(c, x, z) { const v = Math.max(0, c.sf || 0), a = Math.atan2(Math.sin(Math.atan2(x - c.x, z - c.z) - c.yaw), Math.cos(Math.atan2(x - c.x, z - c.z) - c.yaw)), D = Math.max(3, Math.hypot(x - c.x, z - c.z)), w = 2 * v * Math.sin(a) / D; return clamp(w * Math.max(v, 4) / (c.s.mu * G0) * .62 + (w - c.w) * .55 + a * lerp(2.2, .5, clamp((v - 3) / 7)), -1, 1); }
export function drive(c, dt, world) {
  for (const q of ['thr', 'brk', 'inS']) if (!Number.isFinite(c[q])) c[q] = 0; if (!Number.isFinite(c.steer)) c.steer = 0;
  let D = c.D; if (!D || D.K.s !== c.s) { const o = D; D = c.D = { K: rig(c), ang: o?.ang || [0, 0, 0, 0], rpm: o?.rpm || 900, gear: Math.max(1, c.gear || 1), cut: 0, since: 1, boost: 0, tc: 1, play: 0, ax: 0, ay: 0, surf: [] }; start(c, D); }
  const K = D.K, r = K.r, e = K.e, A = AIDS[c.aid ?? world.aid ?? 0] || AIDS[0], m = K.m, { a, b, tw, R, zc } = K; if (Math.hypot(c.x - D.px, c.z - D.pz) > 2.5 + Math.hypot(c.vx, c.vz) * dt * 3) start(c, D); if (c.vy !== D.lvy && D.lvy !== undefined && c.vy > D.lvy + 2) D.vy = c.vy;
  let sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), vf = c.vx * sy + c.vz * cy, vl = c.vx * cy - c.vz * sy; const wet = world.wet || 0, mu0 = c.s.mu * (c.driver === 'player' ? lerp(A.mu, Math.min(A.mu, 1.04), D.play || 0) : 1.10), v0 = Math.hypot(vf, vl);
  // ---- pedals and gears. Backwards on the pedal brakes first, then reverses
  const go = c.thr || 0; let gas = Math.max(0, go), brk = Math.max(0, -go); if (D.gear > 0) { if (go < 0 && vf < .7) { D.gear = -1; D.since = 0; } } else if (go > 0 && vf > -.7) { D.gear = 1; D.since = 0; } if (D.gear < 0) { gas = Math.max(0, -go); brk = Math.max(0, go); } brk = clamp(Math.max(brk, c.brk || 0)); if (c.brk > .5) gas = 0; const hand = c.hand ? 1 : 0;
  shift(c, D, K, gas, brk, vf, dt);
  // ---- steering. The front wheels look for the way the car is travelling, like a real wheel does, and your input sets how hard they bite
  const av = Math.abs(vf), fdir = av > 2 ? Math.atan2(vl + c.w * K.a0, av) : 0, loose0 = D.surf[0]?.loose, pkA = (loose0 ? .24 : .125) * (1 + wet * .12), muE = mu0 * (D.surf[0]?.mu ?? 1) * (1 - wet * .26), geo = Math.atan(K.L * muE * G0 * 1.12 / Math.max(6, v0 * v0)), hi = clamp((av - 3) / 7), inp = clamp(c.inS || 0, -1, 1), fast = Math.min(c.s.st, geo * (1 - A.cas) + pkA * A.k), want = lerp(inp * c.s.st, inp * fast + (vf > 0 ? fdir * A.cas : 0), hi), rate = lerp(7.5, 6.0, clamp(v0 / 45)) * (Math.abs(want) < Math.abs(c.steer) || want * c.steer < 0 ? 1.7 : 1); c.steer = clamp(c.steer + clamp(want - c.steer, -rate * dt, rate * dt), -c.s.st - .12, c.s.st + .12);
  // ---- what is under each wheel
  for (let i = 0; i < 4; i++) { const px = i & 1 ? -tw : tw, pz = i < 2 ? K.a0 : -K.b0, x = c.x + sy * pz + cy * px, z = c.z + cy * pz - sy * px; D.surf[i] = ground(x, z); D.lt ||= []; D.lt[i] = at(lift(x, z)); }
  const n = Math.max(1, Math.ceil(dt / (1 / 260))), h = dt / n; let axS = 0, ayS = 0, rhoM = D.rho, gas1 = gas; const Gs = [0, 0, 0, 0], dF = [0, 0], Tw = [0, 0, 0, 0], gy = [0, 0, 0, 0]; let gp = 0, gr = 0, vyG = 0, contact = 0;
  for (let q = 0; q < n; q++) {
    sy = Math.sin(c.yaw); cy = Math.cos(c.yaw); const lv = clamp(h * (Math.abs(vf) / .13 + 7));
    for (let i = 0; i < 4; i++) { const px = i & 1 ? -tw : tw, pz = i < 2 ? K.a0 : -K.b0, x = c.x + sy * pz + cy * px, z = c.z + cy * pz - sy * px; D.lw[i] += (D.lt[i] - D.lw[i]) * lv; gy[i] = H(x, z); Gs[i] = gy[i] + D.lw[i] + bump(x, z) * D.surf[i].amp; }
    gp = (gy[0] + gy[1] - gy[2] - gy[3]) / 2 / K.L; gr = (gy[0] + gy[2] - gy[1] - gy[3]) / 4 / tw; const Yg = (gy[2] + gy[3]) / 2 + gp * (K.b0 + zc);
    // springs, dampers, anti-roll bars, bump stops
    const cmp = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) { const px = i & 1 ? -tw : tw, pz = i < 2 ? a : -b; cmp[i] = Gs[i] - (D.Y + D.th * pz + D.ph * px); } const low = Math.max(...cmp); if (low > .24) { D.Y += low - .24; for (let i = 0; i < 4; i++) cmp[i] -= low - .24; if (D.vy < 0) D.vy *= .4; }
    const down = .5 * RHO * vf * vf; let Fsum = 0, Mp = 0, Mr = 0; contact = 0; for (let i = 0; i < 4; i++) { const px = i & 1 ? -tw : tw, pz = i < 2 ? a : -b, f = i < 2 ? 0 : 1, cv = clamp((cmp[i] - D.cl[i]) / h, -2.2, 2.2); D.cl[i] = cmp[i]; let F = K.Fs[i] + K.k[i] * cmp[i] + K.cd[f] * cv * (cv > 0 ? .8 : 1.45) + K.arb[f] * (cmp[i] - cmp[i ^ 1]); if (cmp[i] > .085) F += K.k[i] * 5 * (cmp[i] - .085); F = clamp(F, 0, K.Fs[i] * 5); if (cmp[i] < -.16) F = 0; D.fz[i] = F; if (F > 0) contact++; Fsum += F; Mp += F * pz; Mr += F * px; }
    // ---- engine, clutch, gearbox
    const ratio = D.gear > 0 ? K.rat[D.gear] : -K.rat[1] * 1.05, df = 1 - K.s.dr, dr = K.s.dr, wd = df * (D.om[0] + D.om[1]) / 2 + dr * (D.om[2] + D.om[3]) / 2, sync = wd * ratio * PI30; gas1 = gas * D.tc * (A.tv > .9 ? 1 - .45 * clamp((Math.max(D.rho[0], D.rho[1]) - 1.15) * 1.4) * clamp(Math.abs(inp) * 2 - .8) : 1); if (D.cut > 0) { D.cut -= h; gas1 = 0; } const open = hand && v0 > 2 || D.cut > 0, grab = e.idle + gas * (e.red * .46 - e.idle), slipC = sync < grab && D.gear !== 0; let Te = 0;
    if (open) { const to = hand ? e.idle + gas * (e.red * .9 - e.idle) : Math.max(e.idle, sync); D.rpm = damp(D.rpm, to, hand ? 9 : 22, h); } else if (slipC) { D.rpm = damp(D.rpm, Math.max(grab, sync), 12, h); Te = torque(e, D.rpm / e.red) * gas1 * K.Tm; if (gas < .02) Te = -Math.min(.10 * K.Tm, .02 * K.Tm * Math.abs(wd)) * clamp(sync / e.idle); } else { D.rpm = damp(D.rpm, sync, 45, h); const x = D.rpm / e.red; if (x > 1.005) D.lim = .05; if (D.lim > 0) { D.lim -= h; Te = -.1 * K.Tm; } else Te = torque(e, x) * gas1 * K.Tm - K.Tm * (.05 + .13 * x) * (1 - gas1); }
    if (e.lag) { D.boost = damp(D.boost, gas1 * clamp((D.rpm / e.red - .2) * 2.6), gas1 > .3 ? 1 / e.lag : 7, h); if (Te > 0) Te *= .60 + .40 * D.boost + .04; } const Ta = Te * ratio * .92;
    // ---- differentials
    const Jr = open || slipC ? 0 : e.J * ratio * ratio / (df > 0 && dr > 0 ? 4 : 2), cen = df > 0 && dr > 0 ? clamp(((D.om[0] + D.om[1]) - (D.om[2] + D.om[3])) / 2 * 90, -1, 1) * (60 + r.lsd * Math.abs(Ta) * .5) : 0; dF[0] = Ta * df - cen; dF[1] = Ta * dr + cen;
    for (let f = 0; f < 2; f++) { const i = f * 2, on = f ? dr : df; if (!on) { Tw[i] = Tw[i + 1] = 0; continue; } const d = D.om[i] - D.om[i + 1], lk = clamp(d * 40, -1, 1) * Math.min((25 + r.lsd * Math.abs(dF[f]) * .5), Math.abs(d) * (K.Jw + Jr) / h * .3); Tw[i] = dF[f] / 2 - lk; Tw[i + 1] = dF[f] / 2 + lk; }
    // ---- tyres
    let X = 0, Yy = 0, Mz = 0, top = 0; const den0 = 3; for (let i = 0; i < 4; i++) {
      const px = i & 1 ? -tw : tw, pz = i < 2 ? a : -b, S = D.surf[i], fr = i < 2, st = fr ? c.steer * (1 + (i & 1 ? -1 : 1) * Math.abs(c.steer) * .10 * Math.sign(c.steer)) : 0, cs = Math.cos(st), sn = Math.sin(st), vc = vl + c.w * zc, lx = vf - c.w * px, ly = vc + c.w * pz, wl = cs * lx + sn * ly, wt = cs * ly - sn * lx, Fz = D.fz[i], al = Math.abs(wl), den = Math.max(al, den0), muT = mu0 * S.mu * (1 - wet * S.wet), q0 = Fz / (m * G0 / 4), mu = muT * clamp(1.05 - .085 * (q0 - 1), .62, 1.16), sxp = S.loose ? .24 : .105, syp = S.loose ? .25 : .128;
      D.sy[i] += (-wt / den - D.sy[i]) * clamp(h * (al + 7) / .20); const sxx = (D.om[i] * R - wl) / den, nx = sxx / sxp, ny = D.sy[i] / syp, rho = Math.hypot(nx, ny), g = grip(rho, S.loose), sec = rho > 1e-4 ? g / rho : (S.loose ? 2.77 : 2.83), Sx = mu * Fz * sec / sxp;
      // brakes, with the anti-lock pumping each wheel on its own
      let T = Tw[i], J = K.Jw + ((fr ? df : dr) ? Jr : 0), Tb = brk * K.Tb * (fr ? r.bb : 1 - r.bb) / 2; if (A.abs && brk > .05 && av > 2.5) { D.abs[i] = clamp(D.abs[i] + (nx * Math.sign(wl) < -1.12 ? -26 : 9) * h, .12, 1); Tb *= D.abs[i]; } else D.abs[i] = 1; if (hand && !fr) Tb += mu0 * m * G0 * R * .55; Tb += S.roll * Fz * R; if (!Fz) Tb += 4;
      let om = (J * D.om[i] / h + T + R * Sx * wl / den) / (J / h + R * R * Sx / den); const room = Tb * h / (J + h * R * R * Sx / den); om = Math.abs(om) <= room ? 0 : om - Math.sign(om) * room; D.om[i] = om; let Fx = Sx * (om * R - wl) / den, Fy = mu * Fz * sec * ny; const F = Math.hypot(Fx, Fy), lim = mu * Fz * 1.0; if (F > lim) { Fx *= lim / F; Fy *= lim / F; }
      D.rho[i] = rho; D.sl[i] = Math.hypot(om * R - wl, wt); if ((fr ? df : dr) > 0) top = Math.max(top, nx * Math.sign(D.gear || 1)); const bx = cs * Fx - sn * Fy, by = sn * Fx + cs * Fy; X += bx; Yy += by; Mz += by * pz - bx * px;
    }
    if (A.tc) { const t = lerp(A.tc, 3, D.play), k = lerp(A.cut, .2, D.play); D.tc = damp(D.tc, clamp(1 - (top - t) * k, .12, 1), top > t ? 22 : 7, h); } else D.tc = 1;
    { const bt = Math.abs(Math.atan2(vl, Math.max(4, av))); if (av > 4 && bt > .12 && contact > 2) Mz -= c.w * K.Iz * lerp(A.yd, 1.1, D.play) * clamp((bt - .12) * 3); }   // scrub: a car at an angle does not want to keep turning
    // ---- the car leans into what your hands ask for, the way a modern one does by driving its outside wheel harder
    { const bt = Math.abs(Math.atan2(vl, Math.max(4, av))); D.play = hand && v0 > 5 ? 1 : clamp((D.play || 0) - h * (bt > .11 ? .05 : 1.3)); }   // you asked for a slide with the handbrake: let it slide
    if (A.tv && !hand && av > 3 && contact > 2) { const lim = muE * G0 / Math.max(av, 5), ref = inp * Math.sign(vf) * Math.min(lim * .98, av * Math.tan(c.s.st) / K.L), bt = Math.abs(Math.atan2(vl, Math.max(4, av))), q = clamp((ref - c.w) * 3.4, -1, 1); Mz += q * A.tv * (1 - .93 * D.play) * muE * m * G0 * tw * .62 * (bt > .2 && q * c.w > 0 ? .25 : 1); }
    // ---- stability control: a nudge against a spin, never while the handbrake is up
    if (A.stm && !hand && av > 6 && contact > 2) { const lw = muE * G0 / av, ref = clamp(vf * Math.tan(c.steer - fdir * A.cas * .55) / K.L, -lw, lw), ex = c.w - ref, over = Math.abs(c.w) > Math.abs(ref) + .06 && ex * c.w > 0; if (over) Mz -= clamp(ex * 2.6, -1, 1) * A.stm * (1 - .8 * D.play) * muE * m * G0 * tw * .42; }
    const ax = X / m, ay = Yy / m; axS += ax / n; ayS += ay / n; X -= .5 * RHO * K.CdA * vf * Math.abs(vf) + Fsum * gp; Yy -= Fsum * gr + .5 * RHO * 1.6 * vl * Math.abs(vl);
    // ---- body
    vf += X / m * h; let vc = vl + c.w * zc + Yy / m * h; c.w += Mz / K.Iz * h; if (contact < 2) c.w *= 1 - .25 * h; D.vy += ((Fsum - down * (r.cl[0] + r.cl[1])) / m - G0) * h; Mp += X * r.h * .82 - down * (r.cl[0] * a - r.cl[1] * b); Mr += Yy * r.h; D.thv += Mp / K.Ip * h; D.phv += Mr / K.Ir * h; const tip = D.ph - gr; if (Math.abs(tip) > .17) D.phv -= (tip - Math.sign(tip) * .17) * 260 * h + D.phv * 6 * h; if (!contact) { const fp = clamp(D.vy / Math.max(8, Math.abs(vf)), -.5, .4) * .75; D.thv += ((fp - D.th) * 5.5 - D.thv * 3.2) * h; D.phv -= (D.phv * .8 + D.ph * .5) * h; }
    D.Y += D.vy * h; D.th = clamp(D.th + D.thv * h, -.75, .75); D.ph = clamp(D.ph + D.phv * h, -.7, .7); vl = vc - c.w * zc;
    if (!gas && v0 < .9 && contact > 2) { const k = Math.exp(-7 * h); vf *= k; vl *= k; c.w *= k; }
    const dy = c.w * h, cc = Math.cos(dy), ss = Math.sin(dy), nf = vf * cc + vl * ss, nl = vl * cc - vf * ss; c.yaw += dy; vf = nf; vl = nl; sy = Math.sin(c.yaw); cy = Math.cos(c.yaw); c.vx = sy * vf + cy * vl; c.vz = cy * vf - sy * vl; c.x += c.vx * h; c.z += c.vz * h; for (let i = 0; i < 4; i++) D.ang[i] = (D.ang[i] + D.om[i] * h) % (Math.PI * 200);
    if (contact) { if (D.air && contact > 1) { const im = Math.max(0, (vf * gp) - D.pvy); D.air = 0; if (im > 9.5) c.hurt((im - 9.5) * 2.2, world); if (D.airT > .32) world.landed?.(c, D.airT, im); D.thump = Math.min(1, im / 7); } D.airT = D.air ? D.airT : 0; D.gone = 0; } else { D.gone = (D.gone || 0) + h; if (D.gone > .07 && !D.air) { D.air = 1; D.airT = 0; } D.airT += h; D.pvy = D.vy; } vyG = Yg;
  }
  // should a number ever go wrong, put the car back where it last made sense
  if (!Number.isFinite(c.x + c.z + c.yaw + c.vx + c.vz + c.w + D.Y + D.th + D.ph + D.rpm + D.om[0] + D.om[1] + D.om[2] + D.om[3])) { const o = D.ok; if (o) [c.x, c.z, c.yaw] = o; c.vx = c.vz = c.w = c.steer = 0; D.rpm = e.idle; D.tc = 1; D.boost = 0; D.ax = D.ay = 0; start(c, D); return; } D.ok = [c.x, c.z, c.yaw];
  // ---- hand the result to the drawing, sound and effects
  const e0 = (D.lw[2] + D.lw[3]) / 2, lp = (D.lw[0] + D.lw[1] - D.lw[2] - D.lw[3]) / 2 / K.L, lr = (D.lw[0] + D.lw[2] - D.lw[1] - D.lw[3]) / 4 / tw, Yo = D.Y - D.th * zc, yg = vyG - gp * zc; c.lw = D.lw; c.lp = lp; c.lr = lr; c.el = e0 + lp * K.b0; c.air = D.air; c.airT = D.airT; c.vy = D.lvy = D.air ? D.vy : vf * gp; c.wh ||= [0, 0, 0, 0]; c.lh ||= [0, 0, 0, 0];
  if (D.air) { c.y = Yo - c.el; c.he = 0; c.pitch = Math.atan(D.th) - lp; c.sp = 0; c.roll = Math.atan(D.ph) - lr; c.ro = 0; } else { c.y = yg; c.he = Yo - yg - c.el; c.pitch = Math.atan(gp); c.sp = Math.atan(D.th) - c.pitch - lp; c.roll = Math.atan(gr); c.ro = Math.atan(D.ph) - c.roll - lr; } c.hv = c.spv = c.rov = 0;
  for (let i = 0; i < 4; i++) { const px = i & 1 ? -tw : tw, pz = i < 2 ? K.a0 : -K.b0, y = clamp(D.cl[i], -.12, .12); c.lh[i] = 0; c.wh[i] = y + c.he + c.sp * pz + c.ro * px; }
  c.sf = vf; c.ax = D.ax = damp(D.ax, axS, 30, dt); c.ay = D.ay = damp(D.ay, ayS, 30, dt); c.axs = c.ax; c.wa = D.ang; c.gear = D.gear; c.shift = D.cut; c.rpm = clamp(D.rpm / e.red); D.px = c.x; D.pz = c.z;
  c.tire ||= [0, 0, 0, 0]; let mx = 0; for (let i = 0; i < 4; i++) { const S = D.surf[i], s1 = D.fz[i] > 0 ? clamp((rhoM[i] - 1.12) * .62) * clamp((D.sl[i] - 1.1) / 3.4) * clamp(D.fz[i] / K.Fs[i]) : 0; c.tire[i] = damp(c.tire[i], S.loose ? s1 * .6 : s1, 18, dt); mx = Math.max(mx, c.tire[i]); } c.slip = mx; c.wsp = clamp((D.om[2] + D.om[3]) * R / 2 - Math.abs(vf), 0, 12) / 12; c.loose = D.surf.some(S => S.loose) ? 1 : 0; c.absOn = A.abs && brk > .05 && D.abs.some(x => x < .9) ? 1 : 0; c.tcOn = A.tc && gas > .1 && D.tc < .9 ? 1 : 0; c.thump = D.thump || 0; D.thump = 0;
}
// an automatic that thinks a little: it holds gears when you push, drops them when you brake, and leaves them alone mid-slide
function shift(c, D, K, gas, brk, vf, dt) {
  const e = K.e, v = Math.abs(vf), rp = k => v / K.R * K.rat[k] * PI30, at = D.gear; D.since += dt; if (at < 1) return; const go = k => { c.up = k > at ? 1 : 0; D.gear = k; D.cut = K.r.sh * (k > at ? 1 : .6); D.since = 0; };
  if (c.man) { if (c.ask) { const k = clamp(at + c.ask, 1, K.n); if (k !== at && (k > at || rp(k) < e.red * 1.04)) go(k); c.ask = 0; } return; } if (D.since < (c.up ? .34 : .22) || D.air) return; const now = rp(at), slide = D.sl[2] > 5 && gas > .5;
  if (at < K.n && now > e.red * lerp(.44, .965, clamp(gas * 1.25)) && !(brk > .2) && !(slide && now < e.red * .9)) return go(at + 1); if (at > 1) { const lo = rp(at - 1), lim = brk > .25 ? .80 : gas > .85 ? .84 : lerp(.36, .62, gas); if (lo < e.red * lim && now < e.red * (brk > .25 ? .58 : gas > .85 ? .62 : .46)) go(at - 1); }
}
