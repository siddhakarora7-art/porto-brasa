// Porto Brasa and the land around it. The city is a (u,v) street grid bent into world space by warp();
// the countryside, mountain pass and island are spline roads over a baked height field.
import { clamp, lerp, smooth, rng, Hash2 } from './util.js';

export const U = [-1010, -905, -812, -706, -610, -508, -402, -306, -204, -98, 10, 112, 206, 306, 404, 508, 606, 704, 808, 902, 1010];
export const V = [-770, -676, -590, -492, -404, -310, -214, -118, -24, 72, 170, 262, 360, 452, 546, 640];
export const NI = U.length, NJ = V.length;
const AVU = new Set([0, 4, 8, 12, 16, 20]), AVV = new Set([0, 3, 6, 9, 12, 15]);
export const hwU = i => AVU.has(i) ? 9 : 6.2, hwV = j => AVV.has(j) ? 9 : 6.2;
export const WALK = 4, CU0 = U[0] - 9, CU1 = U[NI - 1] + 9, CV0 = V[0] - 9, CV1 = V[NJ - 1] + 9;
export const QUAY_E = 1135, MAR0 = -1000, MAR1 = -660, MARV = CV1 + 26, COAST_S = CV1 + 90;   // east quay, marina frontage, shoreline
export const X0 = -2700, X1 = 2700, Z0 = -2280, Z1 = 1020, CELL = 6;

export function warp(u, v, o = {}) { o.x = u + 16 * Math.sin(v / 170 + .6) + 7 * Math.sin(v / 71); o.z = v + 14 * Math.sin(u / 190 + 1.1) + 6 * Math.sin(u / 83 + 2); return o; }
export function unwarp(x, z, o = {}) { let u = x, v = z; for (let k = 0; k < 5; k++) { const nu = x - 16 * Math.sin(v / 170 + .6) - 7 * Math.sin(v / 71); v = z - 14 * Math.sin(u / 190 + 1.1) - 6 * Math.sin(u / 83 + 2); u = nu; } o.u = u; o.v = v; return o; }
const bump = (u, v, cu, cv, r) => Math.exp(-((u - cu) ** 2 + (v - cv) ** 2) / (r * r));
function cityH(u, v) { const c = clamp(u, CU0, CU1), d = clamp(v, CV0, CV1), east = smooth(CU1 - 150, CU1, c); let h = 3.2 + 42 * smooth(-150, -790, d) + 15 * bump(c, d, -560, -480, 190) - 9 * bump(c, d, 230, -620, 150) + (3.4 * bump(c, d, -760, 130, 190) + 3 * bump(c, d, 470, 210, 150)) * smooth(560, 380, d) * (1 - east); return lerp(h, 2.8 + 34 * smooth(-260, -790, d), east); }
// value noise for the hills
const P = new Float32Array(65536); { const r = rng(20); for (let i = 0; i < 65536; i++) P[i] = r(); }
function vn(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const k = (p, q) => P[((q & 255) << 8) | (p & 255)]; return (k(i, j) * (1 - a) + k(i + 1, j) * a) * (1 - b) + (k(i, j + 1) * (1 - a) + k(i + 1, j + 1) * a) * b; }
export const noise = vn;
const fbm = (x, y) => vn(x, y) * .5 + vn(x * 2.03 + 7, y * 2.03 + 3) * .27 + vn(x * 4.1 + 1, y * 4.1 + 9) * .14 + vn(x * 8.3 + 5, y * 8.3 + 2) * .07;
const ridge = (x, y) => { const n = a => 1 - Math.abs(a * 2 - 1); return n(vn(x, y)) * .58 + n(vn(x * 2.1 + 4, y * 2.1 + 8)) * .27 + n(vn(x * 4.3 + 2, y * 4.3 + 6)) * .13; };
const ISL = { x: 2130, z: -150, a: 500, b: 420 };
function landH(x, z) {                                                   // natural ground before any roads
  const south = 722 + 26 * Math.sin(x / 230 + 1) + 12 * Math.sin(x / 90) - 60 * smooth(-1050, -1300, x) - z, west = x + 2540 + 50 * Math.sin(z / 260), east = 1195 + 70 * smooth(-700, -1200, z) + 34 * Math.sin(z / 170) - x; const d = Math.min(south, west, east);
  const ix = (x - ISL.x) / ISL.a, iz = (z - ISL.z) / ISL.b, ir = Math.hypot(ix, iz) + .09 * Math.sin(Math.atan2(iz, ix) * 3 + 1) + .05 * Math.sin(Math.atan2(iz, ix) * 7), id = (1 - ir) * 420;
  if (id > -120 && id > d) { const h = id < 0 ? Math.max(-7, id * .09) : Math.min(id * .10, 3.4) + smooth(60, 260, id) * (5 + 20 * fbm(x / 260 + 40, z / 260)); return h + 46 * bump(x, z, 2380, -420, 120) * smooth(0, 80, id); }
  if (d < 0) return Math.max(-7, d * .085);
  const m = smooth(-820, -1500, z + 170 * (vn(x / 420, 4) - .5)), hills = 5 + 46 * fbm(x / 420 + 11, z / 420 + 5) * smooth(-1050, -1350, x) + 34 * fbm(x / 300, z / 300) * smooth(-760, -900, z); let h = Math.min(d * .055, 3.4) + smooth(20, 260, d) * hills; h += m * smooth(0, 420, d) * (55 + 330 * Math.pow(ridge(x / 720 + 3, z / 720 + 9), 1.7)); return h;
}
const T = {};
function rawH(x, z) {
  unwarp(x, z, T); const du = Math.max(T.u - CU1, CU0 - T.u, 0), n = Math.max(CV0 - T.v, 0), s = Math.max(T.v - CV1, 0), out = Math.hypot(du, n, s); if (!out) return cityH(T.u, T.v); const c = cityH(T.u, T.v);
  if (T.u > CU1 && T.v > CV0) return T.u > QUAY_E + 7 ? (x > 1460 ? Math.max(-7, landH(x, z)) : -5) : lerp(c, 2.6 + 32 * smooth(-280, -790, clamp(T.v, CV0, CV1)), smooth(0, 50, du)) * (s > 60 ? smooth(100, 60, s) : 1) - (s > 60 ? 5 * smooth(60, 100, s) : 0);
  if (s > 0 && T.u > CU0 - 30) { if (T.u > MAR0 - 20 && T.u < MAR1 && s < 34) return 3; const b = Math.min(3.2, 3.2 - (s - 24) * .072 - .4 * smooth(24, 50, s)); return Math.max(-7, T.u < CU0 ? lerp(b, landH(x, z), smooth(0, 30, CU0 - T.u)) : T.u < MAR1 + 40 && s > 24 ? lerp(Math.min(b, -4), b, smooth(MAR1, MAR1 + 40, T.u)) : b); }
  return lerp(c, landH(x, z), smooth(0, 170, out));
}

// ---- country roads: control points in world space; ends name a grid node [i,j] or a rural junction
const gw = (i, j) => { const o = warp(U[i], V[j]); return [o.x, o.z]; };
const JX = { A: [-2010, 575], B: [-1800, -350], C: [-850, -1350], D: [905, -1105], E: [-905, -1850], F: [1835, -196], K: [2480, -40], M: [-1500, 612] };
const ROADS = [
  { n: 'Estrada Marginal', a: [0, 15], b: 'M', p: [[-1130, 645], [-1300, 600]] }, { n: 'Estrada Marginal', a: 'M', b: 'A', p: [[-1660, 632], [-1840, 640]] }, { n: 'Estrada das Vinhas', a: 'A', b: 'B', p: [[-2150, 380], [-2230, 160], [-2060, -40], [-1960, -220]] }, { n: 'Estrada Real', a: [0, 6], b: 'B', p: [[-1160, -205], [-1330, -290], [-1540, -260], [-1680, -360]] },
  { n: 'Caminho do Moinho', a: 'M', b: 'B', p: [[-1420, 420], [-1560, 250], [-1440, 60], [-1580, -110], [-1760, -200]] }, { n: 'Rampa da Serra', a: 'B', b: 'C', p: [[-1880, -560], [-1700, -720], [-1840, -900], [-1650, -1010], [-1480, -900], [-1330, -1060], [-1420, -1240], [-1180, -1280], [-1060, -1150], [-960, -1240]] },
  { n: 'Descida Norte', a: 'C', b: [8, 0], p: [[-700, -1270], [-560, -1330], [-440, -1210], [-560, -1080], [-400, -980], [-240, -1010], [-196, -900]] }, { n: 'Estrada das Cumeadas', a: 'C', b: 'D', p: [[-700, -1500], [-420, -1450], [-180, -1300], [80, -1330], [260, -1480], [520, -1440], [640, -1240], [780, -1210]] }, { n: 'Descida do Vento', a: 'D', b: [18, 0], p: [[960, -980], [860, -880]] },
  { n: 'Estrada do Observatório', a: 'C', b: 'E', p: [[-900, -1480], [-1060, -1560], [-960, -1690], [-790, -1740]] }, { n: 'Ponte das Cinzas', a: [20, 6], b: 'F', p: [[1120, -196], [1300, -196], [1480, -196], [1660, -196]], bridge: 1 },
  { n: 'Volta da Ilha', a: 'F', b: 'K', p: [[1890, -330], [2040, -470], [2230, -500], [2330, -330], [2450, -240]] }, { n: 'Volta da Ilha', a: 'K', b: 'F', p: [[2440, 90], [2260, 170], [2060, 160], [1900, 40], [1850, -90]] }, { n: 'Saída Norte', a: [13, 0], b: 'D', p: [[330, -900], [470, -1010], [660, -960], [800, -1080]] },
];
export const RHW = 5, BR = { x0: 1114, x1: 1800, z: -196, hw: 7.6, top: 33 };
export const deckH = x => { const L = BR.x1 - BR.x0, t = (x - BR.x0) / L, ya = BR.ya, yb = BR.yb; return Math.max(lerp(ya, yb, t), lerp(ya, yb, t) + (BR.top - lerp(ya, yb, .5)) * smooth(0, .40, t) * smooth(1, .60, t)); };
const cat = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
for (const R of ROADS) {
  const A = Array.isArray(R.a) ? gw(...R.a) : JX[R.a], B = Array.isArray(R.b) ? gw(...R.b) : JX[R.b], c = [A, ...R.p, B], pts = []; for (let k = 0; k < c.length - 1; k++) { const p0 = c[Math.max(0, k - 1)], p1 = c[k], p2 = c[k + 1], p3 = c[Math.min(c.length - 1, k + 2)], n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 4.5)); for (let q = 0; q < n; q++) pts.push([cat(p0[0], p1[0], p2[0], p3[0], q / n), cat(p0[1], p1[1], p2[1], p3[1], q / n)]); } pts.push(B.slice());
  R.pts = pts; let L = 0; R.acc = pts.map((p, k) => k ? L += Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) : 0); R.len = L; let y = pts.map(p => Math.max(3, rawH(p[0], p[1]))); const y0 = y[0], y1 = y[y.length - 1]; for (let it = 0; it < 5; it++) { const z = y.slice(), w = 20; for (let k = 0; k < y.length; k++) { let s = 0, n = 0; for (let q = -w; q <= w; q++) { const i = clamp(k + q, 0, y.length - 1); s += z[i]; n++; } y[k] = s / n; } }
  R.y = y; R.raw = [y0, y1];
}
{ const J = {}; for (const R of ROADS) { if (!Array.isArray(R.a)) (J[R.a] ||= []).push(R.y[0]); if (!Array.isArray(R.b)) (J[R.b] ||= []).push(R.y[R.y.length - 1]); } for (const k in J) J[k] = J[k].reduce((a, b) => a + b) / J[k].length; J.F = 9; J.K = 6;     // roads agree on junction heights
  for (const R of ROADS) {                                               // then limit the gradient: the mean of the two steepest-allowed envelopes
    const n = R.y.length - 1, S = R.acc, g = R.n === 'Rampa da Serra' ? .125 : .115, a = Array.isArray(R.a) ? R.raw[0] : J[R.a], b = Array.isArray(R.b) ? R.raw[1] : J[R.b], y = R.y.map((h, k) => clamp(clamp(h, a - g * S[k], a + g * S[k]), b - g * (S[n] - S[k]), b + g * (S[n] - S[k]))); y[0] = a; y[n] = b; const lo = y.slice(), hi = y.slice(); for (let k = 1; k <= n; k++) { const d = g * (S[k] - S[k - 1]); lo[k] = Math.max(lo[k], lo[k - 1] - d); hi[k] = Math.min(hi[k], hi[k - 1] + d); } for (let k = n - 1; k >= 0; k--) { const d = g * (S[k + 1] - S[k]); lo[k] = Math.max(lo[k], lo[k + 1] - d); hi[k] = Math.min(hi[k], hi[k + 1] + d); } R.y = y.map((_, k) => (lo[k] + hi[k]) / 2);
    for (let it = 0; it < 3; it++) { const z = R.y.slice(); for (let k = 2; k < n - 1; k++) R.y[k] = (z[k - 2] + z[k - 1] + z[k] + z[k + 1] + z[k + 2]) / 5; }
    { const d0 = a - R.y[0], d1 = b - R.y[n]; for (let k = 0; k <= n; k++) R.y[k] += d0 * (1 - smooth(0, 190, S[k])) + d1 * (1 - smooth(0, 190, S[n] - S[k])); }   // and both ends really do meet their junction
  } const b = ROADS.find(R => R.bridge); BR.ya = b.y[b.pts.findIndex(p => p[0] > BR.x0)]; BR.yb = b.y[b.pts.findIndex(p => p[0] > BR.x1)]; }
export { ROADS, JX };

// flat pads: airfield runway, village square, viewpoint car parks
export const PADS = [{ n: 'runway', x: 2150, z: -160, hx: 215, hz: 21, r: 0, y: 0 }, { n: 'apron', x: 2020, z: -98, hx: 62, hz: 42, r: 0, y: 0 }, { n: 'taxi', x: 1888, z: -160, hx: 60, hz: 7, r: 0, y: 0 }, { n: 'view', x: -905, z: -1872, hx: 26, hz: 20, r: 0 }, { n: 'village', x: -2010, z: 604, hx: 34, hz: 24, r: 0 }, { n: 'mill', x: -1452, z: 208, hx: 18, hz: 16, r: 0 }, { n: 'pump', x: -1500, z: 636, hx: 24, hz: 15, r: 0 }, { n: 'castle', x: -292, z: -1244, hx: 37, hz: 37, r: 0 }, { n: 'hamlet', x: -964, z: -1604, hx: 30, hz: 24, r: 0 }];
{ const y = rawH(2150, -160); for (const p of PADS) p.y = p.n === 'runway' || p.n === 'apron' || p.n === 'taxi' ? Math.max(6, y * .7 + 2) : p.n === 'view' ? ROADS.find(R => R.b === 'E').y.at(-1) : p.n === 'mill' || p.n === 'castle' || p.n === 'hamlet' ? 0 : ROADS.find(R => R.b === 'A').y.at(p.n === 'village' ? -1 : 0); }

// ---- the baked height field: H() is a cheap bilinear lookup
export const GW = Math.round((X1 - X0) / CELL) + 1, GH = Math.round((Z1 - Z0) / CELL) + 1; export const field = new Float32Array(GW * GH), rdist = new Float32Array(GW * GH).fill(110);
export function* bake() {
  for (let j = 0; j < GH; j++) { for (let i = 0; i < GW; i++) field[j * GW + i] = rawH(X0 + i * CELL, Z0 + j * CELL); if (j % 40 === 39) yield j / GH * .8; }
  const ry = new Float32Array(GW * GH); for (const R of ROADS) for (let k = 1; k < R.pts.length; k++) { const [ax, az] = R.pts[k - 1], [bx, bz] = R.pts[k]; if (R.bridge && Math.max(ax, bx) > BR.x0 + 6 && Math.min(ax, bx) < BR.x1 - 4) continue; const m = 105, i0 = Math.floor((Math.min(ax, bx) - m - X0) / CELL), i1 = Math.ceil((Math.max(ax, bx) + m - X0) / CELL), j0 = Math.floor((Math.min(az, bz) - m - Z0) / CELL), j1 = Math.ceil((Math.max(az, bz) + m - Z0) / CELL), dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; for (let j = Math.max(0, j0); j <= Math.min(GH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++) { const x = X0 + i * CELL - ax, z = Z0 + j * CELL - az, t = clamp((x * dx + z * dz) / L), d = Math.hypot(x - dx * t, z - dz * t), q = j * GW + i; if (d < rdist[q]) { rdist[q] = d; ry[q] = lerp(R.y[k - 1], R.y[k], t); } } }
  for (let q = 0; q < field.length; q++) if (rdist[q] < 105) { const i = q % GW, j = (q - i) / GW; unwarp(X0 + i * CELL, Z0 + j * CELL, T); if (T.u > CU0 && T.u < CU1 && T.v > CV0 && T.v < CV1) { rdist[q] = 110; continue; } field[q] = lerp(ry[q], field[q], smooth(RHW + 5, RHW + 30 + Math.min(62, Math.abs(ry[q] - field[q]) * 1.3), rdist[q])); }
  for (let i = Math.round((BR.x1 - 180 - X0) / CELL); X0 + i * CELL < BR.x1 - 1; i++) for (let j = 0; j < GH; j++) { const x = X0 + i * CELL, d = Math.abs(Z0 + j * CELL - BR.z); if (d < 48) field[j * GW + i] = Math.min(field[j * GW + i], deckH(x) - 1.3 + Math.max(0, d - 13) * .55); }   // the shore stays below the bridge deck
  const rd0 = rdist.slice(); for (const p of PADS) { if (!p.y) p.y = field[Math.round((p.z - Z0) / CELL) * GW + Math.round((p.x - X0) / CELL)]; for (let j = 0; j < GH; j++) { const z = Math.abs(Z0 + j * CELL - p.z) - p.hz; if (z > 40) continue; for (let i = 0; i < GW; i++) { const x = Math.abs(X0 + i * CELL - p.x) - p.hx; if (x > 40) continue; const d = Math.hypot(Math.max(0, x), Math.max(0, z)), q = j * GW + i; field[q] = lerp(p.y, field[q], Math.max(smooth(5, 40, d), p.hx > 50 ? 1 - smooth(RHW + 4, RHW + 26, rd0[q]) : 0)); if (d < 3) rdist[q] = Math.min(rdist[q], 5.5); if (p.hx <= 50 && rd0[q] < RHW + 13) field[q] = lerp(ry[q], field[q], smooth(RHW + 2, RHW + 13, rd0[q])); } } } yield 1;
}
export function gridH(x, z) { let a = (x - X0) / CELL, b = (z - Z0) / CELL; a = clamp(a, 0, GW - 1.001); b = clamp(b, 0, GH - 1.001); const i = a | 0, j = b | 0, q = j * GW + i; a -= i; b -= j; return (field[q] * (1 - a) + field[q + 1] * a) * (1 - b) + (field[q + GW] * (1 - a) + field[q + GW + 1] * a) * b; }
// Stunt ramps are part of the ground: smooth up, sharp edge at the end.
const RQ = []; let RG = null;
export const rampY = (r, f) => r.y0 + r.h * Math.pow(clamp((f + r.L / 2) / r.L), 1.22) + (r.y1 - r.y0) * clamp((f + r.L / 2) / r.L);
export function addRamps(L) { RG = new Uint8Array(GW * GH); for (const r of L) { const s = Math.sin(r.yaw), c = Math.cos(r.yaw); r.s = s; r.c = c; r.y0 = gridH(r.x - s * r.L / 2, r.z - c * r.L / 2); r.y1 = Math.max(r.y0 - .4, gridH(r.x + s * r.L / 2, r.z + c * r.L / 2)); RQ.push(r); const i0 = Math.floor((r.x - X0) / CELL), j0 = Math.floor((r.z - Z0) / CELL); for (let j = j0 - 2; j <= j0 + 3; j++) for (let i = i0 - 2; i <= i0 + 3; i++) RG[j * GW + i] = RQ.length; } }
export function rampAt(x, z) { if (!RG) return null; const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); if (i < 0 || j < 0 || i >= GW || j >= GH) return null; const k = RG[j * GW + i]; if (!k) return null; const r = RQ[k - 1], dx = x - r.x, dz = z - r.z, f = dx * r.s + dz * r.c, l = dx * r.c - dz * r.s; return Math.abs(f) <= r.L / 2 && Math.abs(l) <= r.W / 2 + .1 ? r : null; }
export function H(x, z) {
  if (x > 5000) return 0;                                                // rooms you walk into are built far off the map
  if (RG) { const r = rampAt(x, z); if (r) return Math.max(gridH(x, z), rampY(r, (x - r.x) * r.s + (z - r.z) * r.c)); }
  if (x > 1080) { if (x > BR.x0 && x < BR.x1 && Math.abs(z - BR.z) < BR.hw) return deckH(x); if (x < 1190 && z > -740) { unwarp(x, z, T); if (T.u > QUAY_E + .4 && T.v > CV0) return Math.min(-5, gridH(x, z)); } } else if (z > CV1 - 10 && x > -1040 && x < -620) { unwarp(x, z, T); if (T.v > MARV + .4 && T.u > MAR0 && T.u < MAR1) return -4; }
  return gridH(x, z);
}
export function roadD(x, z) { const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL); return i < 0 || j < 0 || i >= GW || j >= GH ? 110 : rdist[j * GW + i]; }
export const heightUV = (u, v) => { const o = warp(u, v); return H(o.x, o.z); };
export function normalAt(x, z, out) { const e = 3, nx = (H(x - e, z) - H(x + e, z)) / (2 * e), nz = (H(x, z - e) - H(x, z + e)) / (2 * e), l = Math.hypot(nx, 1, nz); out.set(nx / l, 1 / l, nz / l); return out; }

// ---- blocks
const el = (u, v, cu, cv, a, b) => ((u - cu) / a) ** 2 + ((v - cv) / b) ** 2 < 1;
const SPECIAL = { '6,7': 'garage', '7,7': 'show', '4,3': 'square', '15,12': 'square', '9,11': 'plaza', '2,5': 'plaza', '3,9': 'park', '15,8': 'park', '6,0': 'park', '10,8': 'hq', '13,13': 'clinic', '15,2': 'pitch', '1,8': 'pitch', '5,12': 'gas', '13,3': 'gas', '16,10': 'gas', '8,5': 'gas', '12,11': 'market' };
const MERGE = [{ i: 12, j: 5, kind: 'park' }, { i: 1, j: 11, kind: 'stadium' }];
function kindAt(i, j) {
  if (SPECIAL[i + ',' + j]) return SPECIAL[i + ',' + j]; const u = (U[i] + U[i + 1]) / 2, v = (V[j] + V[j + 1]) / 2, r = rng(i * 57 + j * 131 + 3)(); if (i >= 18 && j >= 6) return 'dock'; if (i === 17 && j >= 6) return 'ware'; if (j === 14) return 'hotel'; if (el(u, v, 80, -20, 440, 290)) return r < .74 ? 'tower' : 'mid'; if (el(u, v, -600, 300, 230, 170)) return r < .72 ? 'tower' : 'mid'; if (el(u, v, 640, 60, 170, 260)) return r < .5 ? 'tower' : 'mid'; if (el(u, v, -560, -470, 290, 235)) return r < .9 ? 'old' : 'mid'; if (u > 230 && v < -330) return r < .8 ? 'villa' : 'mid';  if (u < -800 && v > 60 && v < 420) return 'ware'; return r < .03 ? 'old' : r < .13 ? 'tower' : 'mid';
}
export const DISTRICT = { old: 'Alta Velha', square: 'Alta Velha', villa: 'Serra do Vento', mid: 'Baixa', tower: 'Centro', park: 'Jardim das Marés', garage: 'Baixa', show: 'Baixa', hq: 'Centro', plaza: 'Baixa', hotel: 'Marginal', clinic: 'Baixa', ware: 'Zona Fabril', dock: 'Docas', pitch: 'Baixa', stadium: 'Estádio do Cais', gas: 'Baixa', market: 'Mercado Novo' };
export const blocks = [], owner = []; const cut = new Set(), inner = new Set();
for (let j = 0; j < NJ - 1; j++) for (let i = 0; i < NI - 1; i++) { if (owner[j * (NI - 1) + i]) continue; const m = MERGE.find(m => m.i === i && m.j === j), n = m ? 2 : 1, b = { i, j, n, kind: m ? m.kind : kindAt(i, j), seed: i * 131 + j * 977 + 5, u0: U[i] + hwU(i), u1: U[i + n] - hwU(i + n), v0: V[j] + hwV(j), v1: V[j + n] - hwV(j + n) }; blocks.push(b); for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) owner[(j + c) * (NI - 1) + i + a] = b; if (m) { inner.add((i + 1) + ',' + (j + 1)); for (const [a, c] of [[0, 1], [2, 1], [1, 0], [1, 2]]) cut.add(`${i + a},${j + c}|${i + 1},${j + 1}`).add(`${i + 1},${j + 1}|${i + a},${j + c}`); } }
export const blockAt = (i, j) => owner[j * (NI - 1) + i];
export function cellAt(x, z, o = {}) { unwarp(x, z, o); let i = 0, j = 0; while (i < NI - 2 && o.u > U[i + 1]) i++; while (j < NJ - 2 && o.v > V[j + 1]) j++; o.i = i; o.j = j; o.in = o.u > CU0 && o.u < CU1 && o.v > CV0 && o.v < CV1; return o; }
export function districtAt(x, z) {
  const c = cellAt(x, z, T); if (c.in) { const b = blockAt(c.i, c.j), d = DISTRICT[b.kind]; return d === 'Baixa' && c.v < -330 ? 'Alta Nova' : d === 'Alta Velha' && c.u > 300 ? 'Ribeira' : d === 'Centro' && c.u < -300 ? 'Nova Baixa' : d === 'Zona Fabril' && c.u > 0 ? 'Docas' : d; }
  if (x > 1130) return x > 1700 ? (Math.abs(z + 150) < 60 && x < 2400 ? 'Aeródromo das Cinzas' : 'Ilha das Cinzas') : Math.abs(z - BR.z) < 12 ? 'Ponte das Cinzas' : c.v > CV0 ? 'Cais Leste' : 'Atlantic'; if (gridH(x, z) < 0) return 'Atlantic'; if (c.v > CV1 && c.u > CU0) return c.u < MAR1 ? 'Marina Oeste' : 'Praia da Brasa';
  if (Math.abs(x + 292) < 60 && Math.abs(z + 1244) < 60) return 'Castelo da Cinza'; if (Math.abs(x + 964) < 50 && Math.abs(z + 1604) < 42) return 'Aldeia da Serra';
  if (z < -1650) return 'Observatório'; if (z < -900) return 'Serra das Cumeadas'; if (x < -1860 && z > 430) return 'Vila Sal'; if (x < -1100) return z > 420 ? 'Costa do Sal' : 'Vale das Vinhas'; return 'Serra do Vento';
}

// ---- road graph
export const nodes = [], edges = []; const gn = [];
export const node = (i, j) => gn[j * NI + i];
const oldB = (i, j) => { const b = i >= 0 && j >= 0 && i < NI - 1 && j < NJ - 1 && blockAt(i, j); return !!b && (b.kind === 'old' || b.kind === 'square'); };
for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) { if (inner.has(i + ',' + j)) continue; const p = warp(U[i], V[j]), n = { id: nodes.length, i, j, u: U[i], v: V[j], x: p.x, z: p.z, y: 0, out: [], signal: (AVU.has(i) || AVV.has(j) || (i + j) % 3 === 0), phase: (i * 7 + j * 11) % 26 }; nodes.push(n); gn[j * NI + i] = n; }
const mkPath = pts => { let len = 0; const acc = [0]; for (let k = 1; k < pts.length; k++) acc.push(len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); return { pts, acc, len }; };
function addEdge(a, b, horiz) {
  if (!a || !b) return; const wide = horiz ? AVV.has(a.j) : AVU.has(a.i), lanes = wide ? [2.2, 5.6] : [1.9], sign = horiz ? Math.sign(b.u - a.u) : Math.sign(b.v - a.v); const i = Math.min(a.i, b.i), j = Math.min(a.j, b.j), e = { id: edges.length, a, b, horiz, wide, lanes, sign, paths: [], hw: horiz ? hwV(a.j) : hwU(a.i), old: !wide && (horiz ? oldB(i, a.j) && oldB(i, a.j - 1) : oldB(a.i, j) && oldB(a.i - 1, j)) };
  const ta = horiz ? hwU(a.i) + 5 : hwV(a.j) + 5, tb = horiz ? hwU(b.i) + 5 : hwV(b.j) + 5; for (const off of lanes) { const pts = [], s0 = horiz ? a.u + sign * ta : a.v + sign * ta, s1 = horiz ? b.u - sign * tb : b.v - sign * tb, n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / 7)); for (let k = 0; k <= n; k++) { const s = lerp(s0, s1, k / n), p = horiz ? warp(s, a.v + sign * off) : warp(a.u - sign * off, s); pts.push([p.x, p.z]); } e.paths.push(mkPath(pts)); } e.len = e.paths[0].len; edges.push(e); a.out.push(e);
}
for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) { const L = (a, b, h) => { if (!cut.has(`${i},${j}|${a},${b}`)) { addEdge(node(i, j), node(a, b), h); addEdge(node(a, b), node(i, j), h); } }; if (i < NI - 1) L(i + 1, j, true); if (j < NJ - 1) L(i, j + 1, false); }
const jn = {}; for (const k in JX) { const n = { id: nodes.length, i: -1, j: -1, u: JX[k][0], v: JX[k][1], x: JX[k][0], z: JX[k][1], y: 0, out: [], signal: false, phase: 0, rural: k }; nodes.push(n); jn[k] = n; }
export const junction = jn;
for (const R of ROADS) for (const back of [0, 1]) { const a = Array.isArray(R.a) ? node(...R.a) : jn[R.a], b = Array.isArray(R.b) ? node(...R.b) : jn[R.b], P2 = back ? R.pts.slice().reverse() : R.pts, ca = (back ? b : a).rural ? 9 : 15, cb = (back ? a : b).rural ? 9 : 15, off = 2.35, pts = []; let s = 0; for (let k = 0; k < P2.length; k++) { if (k) s += Math.hypot(P2[k][0] - P2[k - 1][0], P2[k][1] - P2[k - 1][1]); if (s < ca || s > R.len - cb) continue; const p = P2[Math.max(0, k - 1)], q = P2[Math.min(P2.length - 1, k + 1)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; pts.push([P2[k][0] - dz / l * off, P2[k][1] + dx / l * off]); } const A = back ? b : a, B = back ? a : b, f = pts[0], g = pts.at(-1), e = { id: edges.length, a: A, b: B, horiz: Math.abs(g[0] - f[0]) > Math.abs(g[1] - f[1]), wide: false, lanes: [off], sign: 1, paths: [mkPath(pts)], rural: R, hw: RHW }; if (!B.rural) { const h = pts.at(-1), h2 = pts.at(-3); e.horiz = Math.abs(h[0] - h2[0]) > Math.abs(h[1] - h2[1]); } e.len = e.paths[0].len; edges.push(e); A.out.push(e); }
for (const e of edges) { e.back = edges.find(f => f.a === e.b && f.b === e.a && f.rural === e.rural); }
const LP = new Hash2(48); for (const e of edges) e.paths.forEach((p, l) => { for (let k = 1; k < p.pts.length; k++) { const a = p.pts[k - 1], b = p.pts[k]; LP.addBox({ e, l, k }, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); } });
export function settle() { for (const n of nodes) n.y = H(n.x, n.z); }
export function pathAt(p, s, o) { s = clamp(s, 0, p.len); let lo = 1, hi = p.acc.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (p.acc[m] < s) lo = m + 1; else hi = m; } const k = lo, a = p.pts[k - 1], b = p.pts[k], t = (s - p.acc[k - 1]) / (p.acc[k] - p.acc[k - 1] || 1); o.x = lerp(a[0], b[0], t); o.z = lerp(a[1], b[1], t); const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; o.dx = dx / l; o.dz = dz / l; return o; }
export function nearestNode(x, z) { let b = null, d = 1e12; for (const n of nodes) { const e = (n.x - x) ** 2 + (n.z - z) ** 2; if (e < d) d = e, b = n; } return b; }
export function nearestLane(x, z, dir) {
  let best = null, bd = 1e9; for (const R of [30, 90, 240, 700, 1800]) { LP.near(x, z, R, c => { const p = c.e.paths[c.l], a = p.pts[c.k - 1], b = p.pts[c.k], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); let d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (dir && dx * dir.x + dz * dir.z < 0) d += 14; if (d < bd) { bd = d; best = { e: c.e, l: c.l, s: p.acc[c.k - 1] + t * (p.acc[c.k] - p.acc[c.k - 1]), d }; } }); if (best && bd < R) break; }
  if (best) { const o = pathAt(best.e.paths[best.l], best.s, {}); best.x = o.x; best.z = o.z; best.dx = o.dx; best.dz = o.dz; } return best;
}
const est = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function route(from, to) {
  if (from === to) return [from]; const prev = new Map([[from, null]]), dist = new Map([[from, 0]]), open = [from], shut = new Set(); while (open.length) { let bi = 0, bf = 1e12; for (let k = 0; k < open.length; k++) { const f = dist.get(open[k]) + est(open[k], to); if (f < bf) bf = f, bi = k; } const n = open.splice(bi, 1)[0]; if (n === to) break; shut.add(n); for (const e of n.out) { if (shut.has(e.b)) continue; const d = dist.get(n) + e.len + 20; if (!dist.has(e.b) || d < dist.get(e.b)) { if (!dist.has(e.b)) open.push(e.b); dist.set(e.b, d); prev.set(e.b, n); } } } const r = []; for (let n = to; n; n = prev.get(n)) r.push(n); return r.reverse();
}
export function signalFor(e, time) { if (!e.b.signal) return 2; const t = (time + e.b.phase) % 26, k = e.horiz ? t : (t + 13) % 26; return k < 9.5 ? 2 : k < 11.5 ? 1 : 0; }
export function onRoad(x, z) { const c = cellAt(x, z, T); if (!c.in) return roadD(x, z) < RHW + .8 || (x > BR.x0 - 20 && x < BR.x1 + 20 && Math.abs(z - BR.z) < BR.hw); for (const i of [c.i, c.i + 1]) if (Math.abs(c.u - U[i]) < hwU(i)) { const b = blockAt(c.i, c.j); if (!(b.n > 1 && c.u > b.u0 && c.u < b.u1)) return true; } for (const j of [c.j, c.j + 1]) if (Math.abs(c.v - V[j]) < hwV(j)) { const b = blockAt(c.i, c.j); if (!(b.n > 1 && c.v > b.v0 && c.v < b.v1)) return true; } return false; }

// ---- colliders: convex quads (buildings, containers) and circles (posts, trunks)
export const solids = new Hash2(24);
export function addQuad(pts, y0, y1, tag) {                             // pts: 4 [x,z], either winding
  let a = 0; for (let k = 0; k < 4; k++) { const p = pts[k], q = pts[(k + 1) % 4]; a += p[0] * q[1] - q[0] * p[1]; }
  if (a < 0) pts = pts.slice().reverse();
  const n = pts.map((p, k) => { const q = pts[(k + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; });
  const o = { q: pts, n, y0, y1, tag, x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), z0: Math.min(...pts.map(p => p[1])), z1: Math.max(...pts.map(p => p[1])) };
  solids.addBox(o, o.x0, o.z0, o.x1, o.z1); return o;
}
export function addCircle(x, z, r, y0, y1, tag) { const o = { c: [x, z], r, y0, y1, tag, x0: x - r, x1: x + r, z0: z - r, z1: z + r }; solids.addBox(o, o.x0, o.z0, o.x1, o.z1); return o; }
// push a circle out of the solids; returns the strongest contact
export function collide(x, z, r, y, hgt, hit) {
  hit.d = 0; hit.x = x; hit.z = z; hit.o = null;
  solids.near(x, z, r + .1, o => {
    if (o.off || y > o.y1 || y + hgt < o.y0) return;
    let nx, nz, pen;
    if (o.c) { const dx = hit.x - o.c[0], dz = hit.z - o.c[1], d = Math.hypot(dx, dz) || 1e-4; pen = r + o.r - d; nx = dx / d; nz = dz / d; }
    else {
      let best = -1e9, bi = 0; for (let k = 0; k < 4; k++) { const s = (hit.x - o.q[k][0]) * o.n[k][0] + (hit.z - o.q[k][1]) * o.n[k][1]; if (s > best) best = s, bi = k; }
      if (best > r) return;
      nx = o.n[bi][0]; nz = o.n[bi][1]; pen = r - best;
      if (best > 0) {                                                   // corner region: use the closest point on the outline
        let bd = 1e9, cx = 0, cz = 0;
        for (let k = 0; k < 4; k++) { const a = o.q[k], b = o.q[(k + 1) % 4], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((hit.x - a[0]) * ex + (hit.z - a[1]) * ez) / (ex * ex + ez * ez)), px = a[0] + ex * t, pz = a[1] + ez * t, d = Math.hypot(hit.x - px, hit.z - pz); if (d < bd) bd = d, cx = px, cz = pz; }
        if (bd > r) return; if (bd > 1e-3) { nx = (hit.x - cx) / bd; nz = (hit.z - cz) / bd; } pen = r - bd;
      }
    }
    if (pen <= 0) return;
    hit.x += nx * pen; hit.z += nz * pen; if (pen > hit.d) { hit.d = pen; hit.nx = nx; hit.nz = nz; hit.o = o; }
  });
  return hit.d > 0;
}
// segment test against solids (line of sight, bullets, camera). returns fraction 0..1 of first hit, 1 if clear
export function sweep(x0, y0, z0, x1, y1, z1) {
  let best = 1; const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 20)), seen = new Set();
  for (let k = 0; k <= n; k++) for (const o of solids.at(x0 + dx * k / n, z0 + dz * k / n)) {
    if (seen.has(o) || o.off || (o.c && o.r < .5)) continue; seen.add(o);
    let t0 = 0, t1 = 1;
    if (o.q) { for (let e = 0; e < 4 && t0 <= t1; e++) { const d0 = (x0 - o.q[e][0]) * o.n[e][0] + (z0 - o.q[e][1]) * o.n[e][1], d1 = dx * o.n[e][0] + dz * o.n[e][1]; if (Math.abs(d1) < 1e-9) { if (d0 > 0) t0 = 2; } else { const t = -d0 / d1; if (d1 < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); } } }
    else { const fx = x0 - o.c[0], fz = z0 - o.c[1], a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - o.r * o.r, D = b * b - a * c; if (D < 0) continue; t0 = Math.max(0, (-b - Math.sqrt(D)) / a); t1 = (-b + Math.sqrt(D)) / a; }
    if (t0 > t1 || t0 >= best) continue;
    const y = y0 + dy * t0; if (y < o.y1 && y > o.y0 - 1) best = t0;
  }
  return best;
}
const CW = {};
function clearWay(x0, z0, x1, z1, d) { const n = Math.floor(d / 1.4); for (let k = 1; k < n; k++) { const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n; if (collide(x, z, 1.25, H(x, z) + .3, 1.2, CW) && !(CW.o && CW.o.prop && !CW.o.prop.solid)) return false; } return true; }
// the street point you should drive to for a target: near it, with nothing solid in between
export function access(t) {
  if (t._a && Math.hypot(t._a.tx - t.x, t._a.tz - t.z) < 6) return t._a; const y = H(t.x, t.z) + 1.2, L = []; LP.near(t.x, t.z, 120, c => { const q = c.e.paths[c.l].pts[c.k], d = Math.hypot(q[0] - t.x, q[1] - t.z); if (d < 125) L.push([d, q, c.e]); }); L.sort((a, b) => a[0] - b[0]); let b = null;
  for (const [d, q, e] of L) { if (d > 5 && (sweep(q[0], H(q[0], q[1]) + 1.2, q[1], t.x, y, t.z) < .97 || !clearWay(q[0], q[1], t.x, t.z, d))) continue; b = { x: q[0], z: q[1], e, tx: t.x, tz: t.z }; break; } if (!b) { const n = nearestLane(t.x, t.z); b = { x: n.x, z: n.z, e: n.e, tx: t.x, tz: t.z }; } t._a = b; return b;
}
export function lift(x, z) { if (x > 5000) return 0; const c = cellAt(x, z, T); if (c.in) return onRoad(x, z) ? .02 : .15; if (c.u > CU0 && c.u < QUAY_E && c.v > CV1 && c.v < CV1 + 21) return .15; if (c.v > CV1 && c.u > MAR0 && c.u < MAR1 + 6 && c.v < MARV) return .15; for (const p of PADS) if (Math.abs(x - p.x) < p.hx && Math.abs(z - p.z) < p.hz) return p.n === 'runway' ? .10 : .08; return .05; }
export const wild = (x, z) => { const c = cellAt(x, z, T); return !c.in && !onRoad(x, z) && !(c.u > CU0 && c.u < QUAY_E && c.v > CV0 && c.v < CV1 + 21); };
// what a tyre meets: grip, rolling drag, roughness in metres, how much rain takes away, and whether it is loose
const SURF = { road: { id: 'road', mu: 1, roll: .012, amp: .0022, wet: .26 }, cobble: { id: 'cobble', mu: .90, roll: .016, amp: .0085, wet: .34 }, slab: { id: 'slab', mu: .94, roll: .014, amp: .0045, wet: .30 }, wood: { id: 'wood', mu: .92, roll: .014, amp: .005, wet: .34 }, grass: { id: 'grass', mu: .60, roll: .060, amp: .030, wet: .30, loose: 1 }, dirt: { id: 'dirt', mu: .70, roll: .040, amp: .022, wet: .22, loose: 1 }, sand: { id: 'sand', mu: .56, roll: .115, amp: .020, wet: -.05, loose: 1 } };
export function ground(x, z) {
  if (rampAt(x, z)) return SURF.wood; const c = cellAt(x, z, T), i = c.i, j = c.j, inn = c.in, u = c.u, v = c.v, road = onRoad(x, z); if (inn) { const k = blockAt(i, j).kind; if (road) return k === 'old' || k === 'square' ? SURF.cobble : SURF.road; return k === 'park' || k === 'pitch' || k === 'villa' ? SURF.grass : SURF.slab; }
  if (road) return SURF.road; if (u > CU0 && u < QUAY_E && v > CV0 && v < CV1 + 21) return SURF.slab; for (const p of PADS) if (Math.abs(x - p.x) < p.hx && Math.abs(z - p.z) < p.hz) return p.n === 'runway' || p.n === 'apron' || p.n === 'taxi' ? SURF.road : SURF.slab; const h = gridH(x, z); return h < 2.4 ? SURF.sand : roadD(x, z) < RHW + 5 ? SURF.dirt : SURF.grass;
}
