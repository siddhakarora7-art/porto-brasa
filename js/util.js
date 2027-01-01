// Small shared helpers: seeded random, maths, base64 decoding, a spatial hash.
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const dampA = (a, b, k, dt) => a + wrap(b - a) * (1 - Math.exp(-k * dt));
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f(); f.int = (a, b) => Math.floor(f.range(a, b + 1)); f.pick = l => l[Math.floor(f() * l.length)]; f.chance = p => f() < p;
  return f;
}
export function b64(s, T) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
  return new T(u.buffer);
}
export class Hash2 {
  constructor(size) { this.s = size; this.m = new Map(); }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  addBox(o, x0, z0, x1, z1) {
    const s = this.s;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
      const k = this.key(i, j); let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(o);
    }
  }
  at(x, z) { return this.m.get(this.key(Math.floor(x / this.s), Math.floor(z / this.s))) || NONE; }
  near(x, z, r, fn) {
    const s = this.s, seen = NEAR; seen.clear();
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
      const l = this.m.get(this.key(i, j)); if (l) for (const o of l) if (!seen.has(o)) { seen.add(o); fn(o); }
    }
  }
}
const NONE = [], NEAR = new Set();
