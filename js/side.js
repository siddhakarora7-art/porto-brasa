// Which way up the game is. On a phone it plays sideways: if the phone is held upright, or its rotation is locked, the whole page is
// turned a quarter so it still fills the screen. Everyone else asks here for the width, the height and where a finger is.
(() => {
  const root = document.documentElement, mq = q => matchMedia(q).matches, phone = mq('(pointer:coarse)') && !mq('(any-pointer:fine)'), subs = [];
  let up = false; try { up = JSON.parse(localStorage.getItem('porto-brasa-opts') || '{}').hold === 'up'; } catch { }
  const S = window.SIDE = { phone, on: false, w: innerWidth, h: innerHeight,
    // a finger or the mouse, in the game's own directions
    at: e => S.on ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY],
    box: el => { const r = el.getBoundingClientRect(); return S.on ? { left: r.top, top: innerWidth - r.right, width: r.height, height: r.width } : { left: r.left, top: r.top, width: r.width, height: r.height }; },
    hold: v => { up = v === 'up'; S.turn(); for (const f of subs) f(); }, changed: f => subs.push(f),
    turn() {
      const W = innerWidth, H = innerHeight, on = phone && !up && H > W; S.on = on; S.w = on ? H : W; S.h = on ? W : H; const c = (k, v) => root.classList.toggle(k, v), P = root.style;
      c('side', on); c('port', S.h > S.w); c('land', S.w >= S.h); c('w620', S.w <= 620); c('w520', S.w <= 520); c('h460', S.h <= 460); c('h480', S.h <= 480); c('h640', S.h <= 640);
      if (on) { P.setProperty('--vw', H / 100 + 'px'); P.setProperty('--vh', W / 100 + 'px'); P.setProperty('--W', H + 'px'); P.setProperty('--H', W + 'px'); } else for (const k of ['--vw', '--vh', '--W', '--H']) P.removeProperty(k);
      if (on && (scrollX || scrollY)) scrollTo(0, 0);
    },
    // where the browser allows it, go full screen and really turn the screen; iPhones do not, and use the turned page instead
    async lock() { if (!phone || up || !document.fullscreenEnabled || window.Capacitor?.isNativePlatform?.() || window.capacitorExports?.Capacitor?.isNativePlatform?.()) return; try { if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch { } } };
  // a browser's own slider only follows a finger along the screen, not along the turned page
  addEventListener('pointerdown', e => {
    const r = e.target; if (!S.on || r.type !== 'range') return; const b = S.box(r), lo = +r.min || 0, hi = r.max === '' ? 100 : +r.max, go = v => { if (v.pointerId !== e.pointerId) return; const k = Math.min(1, Math.max(0, (S.at(v)[0] - b.left - 9) / (b.width - 18))), n = String(lo + (hi - lo) * k); if (r.value !== n) { r.value = n; r.dispatchEvent(new Event('input', { bubbles: true })); } };
    const end = v => { if (v.pointerId !== e.pointerId) return; r.removeEventListener('pointermove', go); r.removeEventListener('pointerup', end); r.removeEventListener('pointercancel', end); }; r.setPointerCapture(e.pointerId); r.addEventListener('pointermove', go); r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end); go(e);
  }, true);
  S.turn(); addEventListener('resize', S.turn); addEventListener('orientationchange', S.turn); window.visualViewport?.addEventListener('resize', () => { if (innerWidth !== (S.on ? S.h : S.w) || innerHeight !== (S.on ? S.w : S.h)) dispatchEvent(new Event('resize')); });
})();
