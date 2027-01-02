// Keeps the picture moving evenly. It watches the time between screen refreshes, trades sharpness for speed in small steps,
// and if sixty pictures a second can't be held it settles on a rock-steady thirty, which looks far smoother than a wobbling forty-five.
export class Pace {
  constructor(game, auto) { this.g = game; this.auto = auto; this.h = []; this.mode = 60; this.bad = 0; this.good = 0; this.trims = 0; this.top = game.Q?.lite ? 1.25 : 1; this.ceil = this.top; this.odd = 0; this.t = 0; this.carry = 0; this.hz = 0; this.fix = 0; this.cap = 0; }
  // returns the time step for this refresh, or 0 to skip drawing it
  step(raw) {
    if (raw > .25) { this.h.length = 0; this.hold = 0; this.skip = 0; return 1 / 60; } this.t += raw; this.h.push(raw); if (this.h.length > 45) this.h.shift();
    if (this.mode === 30 && !this.cap) { this.hold = (this.hold || 0) + raw; if (this.hold < .0265) return 0; raw = this.hold; this.hold = 0; }
    // snap to whole refreshes so motion is even; what is rounded off is carried over and never lost
    const u = 1 / 60, n = Math.max(1, Math.round((raw + this.carry) / u)), snap = n * u, d = raw + this.carry - snap; if (Math.abs(d) < .006 && n <= 6) { this.carry = d * .9; return snap; } this.carry = 0; return Math.min(.1, Math.max(.001, raw));
  }
  mid() { const a = [...this.h].sort((p, q) => p - q); return a[a.length >> 1]; }
  // called after each drawn picture
  judge(dt) {
    const g = this.g; if (!this.auto || this.h.length < 30) return; if (g.mode === 'phone' || g.warm > 0) { this.bad = this.good = 0; return; }
    // one short trial at low sharpness tells a slow phone from one that is being held at thirty
    if (this.test) { const a = [...this.h].sort((p, q) => p - q), lo = a[3] * 1000, hi = a[a.length - 4] * 1000, held = lo > 31 && hi < 36; this.h.length = 0; this.bad = 0; if (held) { this.cap = 1; this.mode = 30; this.ceil = 1; g.setScale(1); } else g.setScale(Math.max(.72, this.from - .12)); this.test = 0; return; }
    if (this.cap && this.want !== 30 && this.mid() < .020) { this.cap = 0; this.mode = 60; this.tested = 0; this.h.length = 0; this.bad = this.good = 0; return; } const m = this.mid() * 1000, late = this.h.filter(x => x > (this.cap ? .042 : .0215)).length / this.h.length;
    if (this.mode === 60 && this.want !== 30) {
      // a few late pictures every second, for many seconds, also look rough
      this.drip = (this.drip || 0) + (late - (this.drip || 0)) * Math.min(1, dt * .25); if (m > 18.4 || late > .08 || this.drip > .035 && g.scale > .73) { this.bad += dt * (m > 24 ? 2 : 1); this.good = 0; } else { this.bad = Math.max(0, this.bad - dt * 1.5); this.good += dt; }
      if (this.bad > 1.1 && !this.tested && m > 30) { this.tested = this.test = 1; this.from = g.scale; this.bad = 0; this.h.length = 0; g.setScale(.55); return; }
      if (this.bad > 1.1) { this.bad = 0; this.h.length = 0; this.drip = 0; if (this.lift && this.t - this.lift < 6) { this.ceil = Math.max(.55, g.scale - .04); this.rest = Math.min(240, (this.rest || 14) * 2.5); } if (g.scale > .72) g.setScale(g.scale - (m > 26 ? .14 : .08)); else if (this.trims < 2) g.trim(++this.trims); else if (g.scale > .60) g.setScale(.58); else this.slow(); }
      else if (this.good > (g.scale < .99 ? this.rest || 14 : Math.max(30, this.rest || 0)) && g.scale < this.top - .02 && (g.scale < this.ceil - .02 || this.good > 90)) { this.good = 0; this.lift = this.t; if (g.scale >= this.ceil - .02) this.ceil = this.top; g.setScale(Math.min(this.ceil, g.scale + (g.scale < .99 ? .04 : .10))); }
    } else {
      const lim = this.cap ? 36.5 : 19.5; if (m > lim || late > .08) { this.bad += dt; this.good = 0; } else { this.bad = Math.max(0, this.bad - dt); this.good += dt; } if (this.bad > 1.6) { this.bad = 0; this.h.length = 0; if (g.scale > .6) g.setScale(g.scale - .08); else if (this.trims < 3) g.trim(++this.trims); this.ceil = g.scale; } else if (this.good > 8 && g.scale < Math.min(this.ceil, 1) - .02) { this.good = 0; g.setScale(g.scale + .06); }
    }
  }
  // sixty is out of reach: hold an even thirty and spend the time won on sharpness
  slow() { this.cap = 0; this.mode = 30; this.ceil = 1; this.bad = this.good = 0; this.h.length = 0; this.hold = 0; this.g.setScale(.84); }
  choose(v) { this.want = v; if (v === 30) { this.mode = 30; this.cap = 0; } else { this.mode = 60; this.cap = 0; } this.h.length = 0; this.bad = this.good = 0; }
}
