// People: compact skinned characters (Microsoft Rocketbox, MIT), clip blending, and procedural poses on top.
import * as THREE from 'three';
import { b64, clamp, damp, TAU } from './util.js';
import { personMat } from './mats.js';

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), ra = new THREE.Vector3(), rb = new THREE.Vector3(), rd = new THREE.Vector3(), rp = new THREE.Vector3(), rt = new THREE.Vector3(), rq = new THREE.Quaternion(), rq2 = new THREE.Quaternion();
// the facial shapes people carry; passers-by make do with the first five
const MO = ['jaw', 'blink', 'smile', 'O', 'E', 'aa', 'I', 'U', 'PP', 'FF', 'SS', 'frown', 'browDown', 'browUp', 'squint', 'left', 'right', 'up', 'down'], MI = Object.fromEntries(MO.map((k, i) => [k, i]));
// letter of speech -> shapes of the mouth
const MOUTH = { a: { aa: .62, jaw: .05 }, e: { E: .72, jaw: .04 }, i: { I: .75 }, o: { O: .80, jaw: .03 }, u: { U: .9 }, p: { PP: 1 }, f: { FF: .95 }, s: { SS: .8 }, d: { E: .30, jaw: .07 }, '.': {} };
// what a feeling does to a resting face
const MOOD = { N: {}, E: { browUp: .45, smile: .28 }, A: { browDown: .75, squint: .35, frown: .30 }, D: { browUp: .32, frown: .42, squint: .12 }, S: { smile: .22, browDown: .14 }, Q: { browUp: .55 }, L: { smile: .9, squint: .5 }, W: { browUp: .5, frown: .2 } };
const TALK = { N: ['talk', 'talk2', 'talk3'], Q: ['talk2', 'talk3', 'shrug'], E: ['talkE', 'talk'], A: ['talkA', 'talkS'], D: ['talkD', 'think'], S: ['talkS', 'talk3'], W: ['talk2', 'talkE'], L: ['laugh', 'talk3'] }, IDLE = [['idle', 3], ['idle2', 3], ['idle3', 3], ['look', 2], ['shift', 1.4], ['touch', 1], ['wait', 1.2]], LISTEN = [['list', 5], ['yes', 1.6], ['idle2', 2], ['no', .5]], STRIDE = new Set(['walk', 'walk2', 'walk3', 'walk4', 'run', 'sprint']);
const any = L => { let t = 0; for (const q of L) t += q[1]; t *= Math.random(); for (const q of L) if ((t -= q[1]) <= 0) return q[0]; return L[0][0]; };
export const skinGeo = d => { const g = new THREE.BufferGeometry(), p = b64(d.pos, Int16Array), f = new Float32Array(p.length); for (let i = 0; i < f.length; i++) f[i] = p[i] / 32767 * 2.2; g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64(d.nor, Int8Array), 3, true)); const u = b64(d.uv, Uint16Array).slice(); for (let i = 1; i < u.length; i += 2) u[i] = 65535 - u[i]; g.setAttribute('uv', new THREE.BufferAttribute(u, 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(b64(d.j, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(b64(d.w, Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(b64(d.idx, Uint16Array), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6); return g; };
export class Cast {
  constructor(anims, people, tex) {
    this.bones = anims.bones; this.parent = anims.parent; this.ix = Object.fromEntries(anims.bones.map((b, i) => [b, i])); this.clips = {}; this.models = {};
    for (const g in anims.clips) { this.clips[g] = {}; for (const c in anims.clips[g]) { const a = anims.clips[g][c], Q = b64(a.q, Int16Array), f = new Float32Array(Q.length); for (let i = 0; i < f.length; i++) f[i] = Q[i] / 32767; this.clips[g][c] = { n: a.n, fps: a.fps, speed: a.speed, q: f, p: b64(a.p, Float32Array), dur: a.n / a.fps }; } }
    for (const k in people) {
      const d = people[k], g = skinGeo(d); g.setAttribute('reg', new THREE.BufferAttribute(b64(d.reg, Uint8Array), 1)); const at = b64(d.mi, Uint16Array), n = g.attributes.position.count, names = d.main ? MO : MO.slice(0, 5); g.morphTargetsRelative = true;
      g.morphAttributes.position = names.map(m => { const [s, b] = d.mo[m], q = b64(b, Int8Array), f = new Float32Array(n * 3); for (let i = 0; i < at.length; i++) for (let c = 0; c < 3; c++) f[at[i] * 3 + c] = q[i * 3 + c] / 127 * s; return new THREE.BufferAttribute(f, 3); });
      for (const f of ['pos', 'nor', 'uv', 'j', 'w', 'idx', 'reg', 'mo', 'mi']) delete d[f]; this.models[k] = { k, g, d, leg: d.leg, gender: d.g, shapes: names.length, mat: personMat(tex[k], tex[k + '_n']) };
    }
  }
  make(k, scene) { return new Person(this, this.models[k], scene); }
}
// ---- a face: blinks, wandering eyes, moods, and a mouth that follows the recording
class Face {
  constructor(a) { this.a = a; this.n = a.m.shapes; this.v = new Float32Array(MO.length); this.g = new Float32Array(MO.length); this.bt = 1 + Math.random() * 3; this.b = 0; this.st = 0; this.ex = this.ey = 0; this.mood = 'N'; this.said = null; this.k = 0; }
  say(lips, dur, mood) { this.said = lips ? { lips, t: 0, dur } : null; this.feel = mood || 'N'; this.ft = dur + .6; }
  get talking() { return !!this.said; }
  update(dt) {
    const g = this.g, v = this.v, m = this.a.mesh.morphTargetInfluences; g.fill(0); const add = (o, w = 1) => { for (const k in o) g[MI[k]] += o[k] * w; };
    if (this.ft > 0) this.ft -= dt; else this.feel = null; add(MOOD[this.feel || this.mood] || MOOD.N);
    if (this.said) { const S = this.said; S.t += dt; const i = Math.floor(S.t * 20 + .7); if (S.t > S.dur || i * 2 >= S.lips.length) this.said = null; else { const c = S.lips[i * 2], p = +S.lips[i * 2 + 1] / 7; add(MOUTH[c] || {}, c === 'p' || c === 'f' ? 1 : .35 + .65 * Math.min(1.1, p)); g[MI.browUp] += Math.max(0, p - .85) * .7; if (this.n < 10 && 'ai'.includes(c)) g[0] += .20 * p; } }
    else if (this.chat) { const t = this.a.time || 0, q = Math.max(0, Math.sin(t * 9.3) * .5 + Math.sin(t * 14.1 + 1) * .5) * (Math.sin(t * 1.7) > -.35 ? 1 : 0); g[MI.jaw] += q * .24; g[MI.O] += Math.max(0, Math.sin(t * 5.1)) * q * .5; g[MI.E] += Math.max(0, Math.sin(t * 6.7 + 2)) * q * .6; }
    this.st -= dt; if (this.st < 0) { this.st = .5 + Math.random() * 2; const w = Math.random() < .6 ? .10 : .34; this.sx = (Math.random() - .5) * 2 * w; this.sy = (Math.random() - .5) * w; } const ex = clamp((this.sx || 0) + this.ex, -1, 1), ey = clamp((this.sy || 0) + this.ey, -1, 1); g[MI.left] = Math.max(0, ex); g[MI.right] = Math.max(0, -ex); g[MI.up] = Math.max(0, ey); g[MI.down] = Math.max(0, -ey);
    this.bt -= dt; if (this.bt < 0) { this.b = 1; this.bt = Math.random() < .14 ? .22 : 1.8 + Math.random() * 3.6; } if (this.b > 0) this.b = Math.max(0, this.b - dt * 6.2); const bl = this.b > 0 ? Math.sin(this.b * Math.PI) ** .7 : 0;
    for (let i = 0; i < this.n; i++) { const fast = i < 11 && i !== 2; v[i] += (g[i] - v[i]) * Math.min(1, dt * (i >= 15 ? 30 : fast ? 24 : 7)); m[i] = clamp(v[i]); } m[MI.blink] = Math.min(1, Math.max(bl, .10 * m[MI.down] || 0));
  }
}
export class Person {
  constructor(cast, m, scene) {
    this.cast = cast; this.m = m; this.name = m.k; const { lp, lq } = m.d; this.b = lp.map((p, i) => { const b = new THREE.Bone(); b.position.fromArray(p); b.quaternion.fromArray(lq[i]); return b; }); this.root = new THREE.Group(); this.hip = new THREE.Group(); this.root.add(this.hip);
    cast.parent.forEach((p, i) => (p < 0 ? this.hip : this.b[p]).add(this.b[i])); this.root.updateMatrixWorld(true); const inv = this.b.map(b => b.matrixWorld.clone().invert()); this.mesh = new THREE.SkinnedMesh(m.g, m.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.root.add(this.mesh); this.mesh.bind(new THREE.Skeleton(this.b, inv), new THREE.Matrix4()); this.mesh.frustumCulled = false; scene.add(this.root);
    this.lay = {}; this.ct = {}; this.ph = Math.random(); this.pose = 'idle'; this.sp = 0; this.aim = 0; this.aimT = 0; this.punch = 0; this.pitch = 0; this.lean = 0; this.hold = 0; this.vis = true; this.face = new Face(this); this.stand = any(IDLE); this.next = 2 + Math.random() * 7; this.gait = 'walk'; this.hy = this.hp = 0;
  }
  show(x) { if (this.vis !== x) { this.vis = x; this.root.visible = x; } }
  dispose() { this.root.removeFromParent(); this.mesh.skeleton.dispose(); }
  set(name, w) { this.lay[name] = w; }
  // what to do with the body while it stays put
  rest(dt) {
    const p = this.pose, C = this.cast.clips[this.m.gender], talk = p === 'talk' || this.face.talking; this.next -= dt; const kind = talk ? 'T' : p === 'listen' ? 'L' : 'I', md = this.face.feel || this.face.mood;
    if (this.next < 0 || kind !== this.kind || talk && this.face.feel && md !== this.md) { this.kind = kind; this.md = md; const L = talk ? TALK[md] || TALK.N : null; let c, n = 0; do c = talk ? L[Math.floor(Math.random() * L.length)] : any(kind === 'L' ? LISTEN : IDLE); while ((c === this.stand || !C[c]) && n++ < 4); if (!C[c]) c = talk ? 'talk' : 'idle'; this.stand = c; this.next = Math.max(2.5, C[c].dur * (kind === 'I' ? .8 + Math.random() * .9 : .92)); if (!(this.lay[c] > .05)) this.ct[c] = 0; } return this.stand;
  }
  // speed in m/s picks and blends standing / walking / running; pose overrides (sit, cower, talk, listen, phone, drive, fall)
  update(dt, speed) {
    const C = this.cast.clips[this.m.gender], L = this.lay; this.sp = damp(this.sp, speed, 10, dt); const s = Math.abs(this.sp), W = {}, wk = C[this.gait] ? this.gait : 'walk', ws = C[wk].speed, rs = C.run.speed, ss = C.sprint.speed; let rate = 1;
    const p = this.pose, still = s < .12; if (p === 'drive' || p === 'sit') W.sit = 1; else if (p === 'swim' || p === 'fall' || p === 'hang') W.idle = 1; else if (still && p !== 'idle' && p !== 'talk' && p !== 'listen') W[C[p] ? p : 'idle'] = 1; else if (still) W[this.rest(dt)] = 1; else if (s < ws) { W[wk] = clamp(s / ws * 1.6); W.idle = 1 - W[wk]; rate = Math.max(.6, s / ws); } else if (s < rs) { const t = clamp((s - ws * 1.15) / (rs - ws * 1.15)); W[wk] = 1 - t; W.run = t; rate = s / (ws + (rs - ws) * t); } else { const t = clamp((s - rs) / (ss - rs)); W.run = 1 - t; W.sprint = t; rate = s / (rs + (ss - rs) * t); }
    let tot = 0; for (const k in W) if (!(k in L)) L[k] = 0; for (const k in L) { const t = W[k] || 0; L[k] = damp(L[k], t, still && !STRIDE.has(k) ? 4.2 : 9, dt); if (L[k] < .003 && !t) { delete L[k]; continue; } tot += L[k]; } if (!tot) L.idle = tot = 1; if (this.sitK != null) { for (const k in L) L[k] = 0; L.sit = this.sitK; L.idle = 1 - this.sitK; tot = 1; }
    let cw = 0, cd = 0; for (const k in L) if (STRIDE.has(k)) { cw += L[k]; cd += L[k] * C[k].dur; } const cyc = cw > .01 ? cd / cw : 1; this.ph = (this.ph + dt * rate / cyc * (this.sp < 0 ? -1 : 1) + 1) % 1; this.time = (this.time || this.ph * 9) + dt;
    const b = this.b, N = b.length; let first = true, acc = 0; v.set(0, 0, 0);
    for (const k in L) {
      const w = L[k] / tot; if (w < .004) continue; const c = C[k]; if (!STRIDE.has(k)) this.ct[k] = (this.ct[k] ?? Math.random() * c.dur) + dt; const f = STRIDE.has(k) ? this.ph * c.n : (this.ct[k] * c.fps) % c.n, i0 = Math.floor(f) % c.n, i1 = (i0 + 1) % c.n, t = f - Math.floor(f); acc += w; const r = w / acc;
      for (let j = 0; j < N; j++) { const a = (i0 * N + j) * 4, d = (i1 * N + j) * 4, Q = c.q; let dot = Q[a] * Q[d] + Q[a + 1] * Q[d + 1] + Q[a + 2] * Q[d + 2] + Q[a + 3] * Q[d + 3], sg = dot < 0 ? -1 : 1; q.set(Q[a] + (Q[d] * sg - Q[a]) * t, Q[a + 1] + (Q[d + 1] * sg - Q[a + 1]) * t, Q[a + 2] + (Q[d + 2] * sg - Q[a + 2]) * t, Q[a + 3] + (Q[d + 3] * sg - Q[a + 3]) * t); if (first) b[j].quaternion.copy(q); else { const bq = b[j].quaternion; if (bq.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); bq.set(bq.x + (q.x - bq.x) * r, bq.y + (q.y - bq.y) * r, bq.z + (q.z - bq.z) * r, bq.w + (q.w - bq.w) * r); } }
      const P = c.p; v.x += w * (P[i0 * 3] + (P[i1 * 3] - P[i0 * 3]) * t); v.y += w * (P[i0 * 3 + 1] + (P[i1 * 3 + 1] - P[i0 * 3 + 1]) * t); v.z += w * (P[i0 * 3 + 2] + (P[i1 * 3 + 2] - P[i0 * 3 + 2]) * t); first = false;
    }
    for (let j = 0; j < N; j++) b[j].quaternion.normalize(); const hy = this.m.leg; b[0].position.set(v.x * hy, v.y * hy, v.z * hy); if (this.jump) b[0].position.y += .02;
    this.aim = damp(this.aim, this.aimT, 14, dt); if (this.punch > 0) this.punch = Math.max(0, this.punch - dt * 2.6);
    if (this.aim > .01 || this.punch > 0 || p === 'drive' || p === 'swim' || p === 'fall' || p === 'hang' || this.lean || this.limp) this.over(p);
    this.gaze(dt); if (this.near !== false) this.face.update(dt);
  }
  // turn neck and head, and then the eyes, towards a point in the world (this.eye), as far as a neck goes
  gaze(dt) {
    const T = this.eye; let y = 0, u = 0; if (T && !this.limp) { const r = this.root, H = this.b[this.cast.ix.Head]; H.updateWorldMatrix(true, false); v.setFromMatrixPosition(H.matrixWorld); const dx = T.x - v.x, dy = T.y - v.y - .09, dz = T.z - v.z, l = Math.hypot(dx, dz) || 1; y = Math.atan2(dx, dz) - r.rotation.y; y = Math.atan2(Math.sin(y), Math.cos(y)); u = Math.atan2(dy, l); if (Math.abs(y) > 1.9) y = u = 0; }
    const ty = clamp(y, -1.05, 1.05), tu = clamp(u, -.42, .42); this.hy = damp(this.hy, ty * .78, 4.2, dt); this.hp = damp(this.hp, tu * .78, 4.2, dt); this.face.ex = T ? clamp((ty - this.hy) * 2.0, -.8, .8) : 0; this.face.ey = T ? clamp((tu - this.hp) * 2.4, -.7, .7) : 0; if (Math.abs(this.hy) + Math.abs(this.hp) > .01) { this.twist('Neck', -this.hp * .4, this.hy * .42, 0); this.twist('Head', -this.hp * .6, this.hy * .58, 0); }
  }
  // rotate a bone so that its child direction matches a target given in the character's own space (z forward, x left, y up)
  point(bone, child, tx, ty, tz, w) {
    const B = this.b[this.cast.ix[bone]], c = this.b[this.cast.ix[child]]; this.root.updateMatrixWorld(true); B.getWorldQuaternion(q); v.copy(c.position).applyQuaternion(q).normalize(); this.root.getWorldQuaternion(q2); v2.set(tx, ty, tz).normalize().applyQuaternion(q2); const d = new THREE.Quaternion().setFromUnitVectors(v, v2); const pq = B.parent.getWorldQuaternion(new THREE.Quaternion()), tgt = pq.clone().invert().multiply(d.multiply(q)); B.quaternion.slerp(tgt, w);
  }
  // ---- inverse kinematics, all in world space
  where(bone, out) { const b = this.b[this.cast.ix[bone]]; b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); }
  tall() { const c = this.cast.clips[this.m.gender].idle; return c.p[1] * this.m.leg; }
  // bring a hand or foot to a point; the elbow or knee bends towards (px, py, pz) in the body's own space
  reach(side, kind, to, w, px, py, pz) {
    if (w < .005) return; const N = kind === 'arm' ? ['UpperArm', 'Forearm', 'Hand'] : ['Thigh', 'Calf', 'Foot'], [a, b, c] = N.map(n => side + ' ' + n), ix = this.cast.ix, l1 = this.b[ix[b]].position.length(), l2 = this.b[ix[c]].position.length(); this.root.updateMatrixWorld(true); this.where(a, ra); rd.copy(to).sub(ra); const D = clamp(rd.length(), Math.abs(l1 - l2) + .03, l1 + l2 - .004); rd.normalize(); this.root.getWorldQuaternion(rq); rp.set(px, py, pz).applyQuaternion(rq); rp.addScaledVector(rd, -rp.dot(rd)).normalize(); const cs = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sn = Math.sqrt(1 - cs * cs); rq.invert(); rt.copy(rd).multiplyScalar(cs).addScaledVector(rp, sn).applyQuaternion(rq); this.point(a, b, rt.x, rt.y, rt.z, w); this.where(b, rb); rt.copy(ra).addScaledVector(rd, D).sub(rb).normalize().applyQuaternion(rq); this.point(b, c, rt.x, rt.y, rt.z, w);
  }
  // turn a bone about axes of the body: forwards, round, sideways (radians)
  twist(bone, x, y, z) { const B = this.b[this.cast.ix[bone]]; this.root.updateMatrixWorld(true); this.root.getWorldQuaternion(rq); const r = rq2.setFromEuler(e.set(x, y, z)); r.premultiply(rq).multiply(rq.invert()); B.getWorldQuaternion(q).premultiply(r); B.quaternion.copy(B.parent.getWorldQuaternion(q2).invert().multiply(q)); }
  drive(w) { this.point('L UpperArm', 'L Forearm', .28, -.62, .72, w); this.point('L Forearm', 'L Hand', -.18, .22, .95, w); this.point('R UpperArm', 'R Forearm', -.28, -.62, .72, w); this.point('R Forearm', 'R Hand', .18, .22, .95, w); }
  // front crawl when moving, treading water when still; k blends between them
  swim() {
    const k = clamp(this.sp / 1.4), t = this.time || 0, c = t * (3.1 + this.sp * .8), up = 1 - k; this.crawl = k;
    for (const [S, s, o] of [['L', 1, 0], ['R', -1, Math.PI]]) { const a = c + o, sn = Math.sin(a), cs = Math.cos(a), rec = Math.max(0, cs);   // the arm circles: reach, pull, recover
      const crawl = [s * (.22 + .28 * rec), sn, .55 * cs + .12], tread = [s * (.85 + .12 * Math.sin(t * 2.6 + o)), -.35, .45 + .22 * Math.cos(t * 2.6)]; this.point(S + ' UpperArm', S + ' Forearm', crawl[0] * k + tread[0] * up, crawl[1] * k + tread[1] * up, crawl[2] * k + tread[2] * up, 1);
      const fc = [s * (.05 - .25 * rec), sn * .9 + rec * .35, cs * .9 - rec * .25], ft = [s * .35 * Math.cos(t * 2.6 + o), -.25, .8]; this.point(S + ' Forearm', S + ' Hand', fc[0] * k + ft[0] * up, fc[1] * k + ft[1] * up, fc[2] * k + ft[2] * up, 1);
      const kick = Math.sin(t * (7 + 3 * k) + o); this.point(S + ' Thigh', S + ' Calf', s * (.08 + .16 * up), -1, kick * (.16 + .2 * up) + .22 * up, 1); this.point(S + ' Calf', S + ' Foot', s * .05, -1, -.18 - .28 * Math.max(0, -kick) - .3 * up, 1); }
    this.point('Neck', 'Head', .12 * Math.sin(c) * k, 1, -.55 * k, .8);
  }
  over(p) {
    if (p === 'swim') return this.swim();
    if (p === 'drive') return this.drive(1);
    if (p === 'fall') { const t = (this.time || 0) * 5, n = Math.sin(t) * .06; for (const [S, s] of [['L', 1], ['R', -1]]) { this.point(S + ' UpperArm', S + ' Forearm', s * .85, .22 + n * s, -.35, 1); this.point(S + ' Forearm', S + ' Hand', s * .28, .95, -.18 + n, 1); this.point(S + ' Thigh', S + ' Calf', s * .30, -.92, -.10 - n * s, 1); this.point(S + ' Calf', S + ' Foot', s * .12, -.62, -.72, 1); } this.point('Neck', 'Head', 0, .8, -.6, .8); return; }
    if (p === 'hang') { const n = Math.sin((this.time || 0) * 1.7) * .07; for (const [S, s] of [['L', 1], ['R', -1]]) { this.point(S + ' UpperArm', S + ' Forearm', s * .52, .78, .22, 1); this.point(S + ' Forearm', S + ' Hand', -s * .16, .96, .12, 1); this.point(S + ' Thigh', S + ' Calf', s * .12, -.90, .30 + n * s, 1); this.point(S + ' Calf', S + ' Foot', s * .06, -.96, -.22 - n * s, 1); } return; }
    if (this.limp) { const w = this.limp, s = Math.sin((this.time || 0) * 11); this.point('L UpperArm', 'L Forearm', .8, .5 + .4 * s, .2, w); this.point('R UpperArm', 'R Forearm', -.8, .5 - .4 * s, .2, w); this.point('L Thigh', 'L Calf', .25, -.8, .4 * s, w * .8); this.point('R Thigh', 'R Calf', -.25, -.8, -.4 * s, w * .8); return; }
    if (this.aim > .01) { const w = this.aim, y = Math.sin(this.pitch); this.point('R UpperArm', 'R Forearm', -.16, -.18 + y, .95, w); this.point('R Forearm', 'R Hand', .06, .06 + y, 1, w); this.point('L UpperArm', 'L Forearm', .10, -.34 + y, .85, w * .95); this.point('L Forearm', 'L Hand', -.55, .22 + y, .82, w * .95); this.point('Neck', 'Head', 0, 1, .16, w * .6); }
    if (this.punch > 0) { const t = Math.sin(clamp((1 - this.punch) * 1.35) * Math.PI), A = this.side ? 'L' : 'R', s = this.side ? 1 : -1, O = this.side ? 'R' : 'L'; this.point(A + ' UpperArm', A + ' Forearm', s * (.35 - .3 * t), -.55 + .55 * t, .3 + .75 * t, 1); this.point(A + ' Forearm', A + ' Hand', -s * .25, .6 - .5 * t, .75, 1); this.point(O + ' UpperArm', O + ' Forearm', -s * .3, -.8, .35, .9); this.point(O + ' Forearm', O + ' Hand', s * .3, .85, .55, .9); }
  }
  hand(out) { const h = this.b[this.cast.ix['R Hand']]; h.updateWorldMatrix(true, false); return out.setFromMatrixPosition(h.matrixWorld); }
}
