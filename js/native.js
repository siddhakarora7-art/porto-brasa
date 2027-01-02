// What the game does differently when it runs as an installed app: vibration, the back button, and a second copy of the save in the
// phone's own settings store, which the system never clears to win back space. On a web page all of this stays asleep.
const core = window.capacitorExports, cap = core?.Capacitor || window.Capacitor, on = !!cap?.isNativePlatform?.(), plug = n => on && core ? core.registerPlugin(n) : null;
const Haptics = plug('Haptics'), Prefs = plug('Preferences'), App = plug('App'), Splash = plug('SplashScreen'), KEY = 'porto-brasa-2', OPT = 'porto-brasa-opts', FREE = 'porto-brasa-free';
export const native = on; let last = 0, lively = true;
// how: 'tap', 'light', 'medium', 'heavy' or 'good'
export function buzz(how) { if (!Haptics || !lively) return; const t = performance.now(); if (t - last < (how === 'heavy' ? 60 : 90)) return; last = t; const q = how === 'tap' ? Haptics.selectionChanged() : how === 'good' ? Haptics.notification({ type: 'SUCCESS' }) : Haptics.impact({ style: how.toUpperCase() }); q?.catch?.(() => { }); }
export const buzzing = v => { lively = v !== false; };
// before anything reads the save: put back what the phone kept, if the page's own copy is missing or older
export async function wake() {
  if (!Prefs) return; try { for (const k of [KEY, OPT, FREE]) { const { value } = await Prefs.get({ key: k }), mine = localStorage.getItem(k); if (value && (!mine || k !== OPT && (JSON.parse(value).t || 0) > (JSON.parse(mine).t || 0))) localStorage.setItem(k, value); } } catch (e) { console.warn('kept save', e?.message); }
}
export function keep(k, v) { if (Prefs) (v ? Prefs.set({ key: k, value: v }) : Prefs.remove({ key: k })).catch(() => { }); }
// the sounds of the game also decide what you feel
export function feel(au, back) {
  if (!on) return; const hook = (n, f) => { const o = au[n]; if (typeof o === 'function') au[n] = function (...a) { f(...a); return o.apply(this, a); }; };
  hook('crash', (x, z, k) => buzz(k > .55 ? 'heavy' : k > .2 ? 'medium' : 'light')); hook('thud', (x, z, k) => buzz(k > .5 ? 'medium' : 'light')); hook('boom', () => buzz('heavy')); hook('shot', () => buzz('medium')); hook('click', () => buzz('tap')); hook('coin', () => buzz('light')); hook('chime', () => buzz('good'));
  addEventListener('pointerdown', e => { if (e.target.closest?.('[data-b],button')) buzz('tap'); }, true);
  App?.addListener('backButton', () => { if (back() === false) App.minimizeApp?.(); });
}
export const shown = () => Splash?.hide?.({ fadeOutDuration: 250 })?.catch?.(() => { });
