// Progress: kept in the player's own private storage on their Claude account, with a copy on the device. The newest one wins.
const wait = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise(r => setTimeout(r, ms, undefined))]);
import { keep } from './native.js';
const KEYF = 'porto-brasa-free', kept = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const KEY = 'porto-brasa-2', local = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || JSON.parse(localStorage.getItem('porto-brasa-1')); } catch { return null; } }, set(v) { try { keep(KEY, v ? JSON.stringify(v) : null); v ? localStorage.setItem(KEY, JSON.stringify(v)) : (localStorage.removeItem(KEY), localStorage.removeItem('porto-brasa-1')); return true; } catch { return false; } } };
export class Cloud {
  constructor() { this.where = 'device'; this.at = 0; this.err = 0; this.known = false; this.found = null; this.on = () => { }; this.local = local.get(); this.localF = kept(KEYF); this.foundF = null; this.start = this.open(); }
  // resolves with the best save there is, or null
  async open() {
    try {
      const use = window.claude?.use?.bind(window.claude); if (!use) return this.local; const [db, user] = await Promise.all([wait(use('db'), 60000), wait(use('user'), 60000)]); if (!db || !user) return this.local; const id = await wait(user.id(), 20000); if (!id) return this.local; this.doc = db.doc(`data/users/${id}/game`); await this.read();
    } catch (e) { console.warn('save storage', e?.message); }
    return this.best();
  }
  // nothing is ever written before a read has really answered, so an old save cannot be wiped by a slow connection
  async read() {
    for (let k = 0; k < 6 && !this.known; k++) { const s = await wait(this.doc.get(), 12000); if (s && (s.exists || !s.metadata?.fromCache)) { this.known = true; this.where = 'account'; if (s.exists) { const d = s.data(); this.found = d.save ? JSON.parse(d.save) : null; this.foundF = d.free ? JSON.parse(d.free) : null; this.opts = d.opts ? JSON.parse(d.opts) : null; this.at = d.t || 0; } break; } await new Promise(r => setTimeout(r, 1500 * (k + 1))); }
    if (!this.known) setTimeout(() => this.read().then(() => { if (this.known) { this.late?.(this.best()); this.pump(); } }), 20000);
  }
  best() { const a = this.local, b = this.found; return !b ? a : !a ? b : (b.t || 0) >= (a.t || 0) ? b : a; }
  bestFree() { const a = this.localF, b = this.foundF; return !b ? a : !a ? b : (b.t || 0) >= (a.t || 0) ? b : a; }
  // Free Will has its own slot, beside the story and never over it
  putFree(save, now) { save.t = Date.now(); this.localF = save; const s = JSON.stringify(save); try { localStorage.setItem(KEYF, s); } catch { } keep(KEYF, s); if (this.where === 'device') { this.at = save.t; this.on('ok'); } this.next = { save: this.next?.save ?? this.best(), opts: this.next?.opts ?? this.opts }; this.pump(now); }
  put(save, opts, now) { if (opts) this.opts = opts; if (save) { save.t = Date.now(); this.local = save; if (local.set(save) && this.where === 'device') { this.at = save.t; this.on('ok'); } } this.next = { save: save ?? this.next?.save ?? this.best(), opts: opts ?? this.next?.opts ?? this.opts }; this.pump(now); }
  wipe() { this.local = this.found = null; local.set(null); this.next = { save: null, opts: this.opts }; this.pump(true); }
  async pump(now) {
    if (!this.doc || !this.known || this.busy || !this.next) return; const gap = (now ? 700 : 7000) * (1 + this.err * 2) - (performance.now() - (this.sent ?? -1e9)); if (gap > 0) { clearTimeout(this.tm); this.tm = setTimeout(() => this.pump(now), gap); return; }
    const n = this.next; this.next = null; this.busy = true; this.sent = performance.now(); const t = Date.now();
    try { await this.doc.set({ v: 1, t, save: n.save ? JSON.stringify(n.save) : '', free: this.bestFree() ? JSON.stringify(this.bestFree()) : '', opts: n.opts ? JSON.stringify(n.opts) : '' }); this.at = t; this.err = 0; this.found = n.save; this.on('ok'); } catch (e) { this.err = Math.min(6, this.err + 1); this.next ||= n; this.on('fail'); console.warn('save', e?.message); }
    this.busy = false; if (this.next) this.pump();
  }
  // before leaving or restarting: push what is left, but never hang
  async flush() { this.pump(true); for (let k = 0; k < 30 && (this.busy || this.next && this.doc && this.known); k++) await new Promise(r => setTimeout(r, 100)); }
  text() { if (this.err) return 'Could not reach your account. Trying again.'; const s = Math.round((Date.now() - this.at) / 1000), ago = !this.at ? '' : s < 8 ? 'just now' : s < 90 ? `${s} seconds ago` : s < 5400 ? `${Math.round(s / 60)} minutes ago` : 'earlier'; return this.where === 'account' ? (this.at ? `Saved to your Claude account ${ago}` : 'Ready to save to your Claude account') : this.at ? `Saved on this device only, ${ago}` : 'Not saved yet'; }
}
