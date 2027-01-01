// People: compact skinned characters (Microsoft Rocketbox, MIT), clip blending, and procedural poses on top.
import * as THREE from 'three';
import { b64, clamp, damp, TAU } from './util.js';
import { personMat } from './mats.js';

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), ra = new THREE.Vector3(), rb = new THREE.Vector3(), rd = new THREE.Vector3(), rp = new THREE.Vector3(), rt = new THREE.Vector3(), rq = new THREE.Quaternion(), rq2 = new THREE.Quaternion();
export class Cast {
  constructor(anims, people, tex, hiMat) {
    this.bones = anims.bones; this.parent = anims.parent; this.ix = Object.fromEntries(anims.bones.map((b, i) => [b, i])); this.clips = {}; this.models = {};
    for (const g in anims.clips) { this.clips[g] = {}; for (const c in anims.clips[g]) { const a = anims.clips[g][c], Q = b64(a.q, Int16Array), f = new Float32Array(Q.length); for (let i = 0; i < f.length; i++) f[i] = Q[i] / 32767; this.clips[g][c] = { n: a.n, fps: a.fps, speed: a.speed, q: f, p: b64(a.p, Float32Array), dur: a.n / a.fps }; } }
    for (const k in people) {
      const d = people[k], g = new THREE.BufferGeometry(), p = b64(d.pos, Int16Array), f = new Float32Array(p.length), u = b64(d.uv, Uint16Array); for (let i = 0; i < f.length; i++) f[i] = p[i] / 32767 * 2.2;
      g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64(d.nor, Int8Array), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(b64(d.j, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(b64(d.w, Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(b64(d.idx, Uint16Array), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6);
      this.models[k] = { k, g, d, leg: d.leg, gender: d.g, mat: personMat(tex[d.tex], d.nrm ? tex[d.nrm] : null) };
    }
  }
  make(k, scene) { return new Person(this, this.models[k], scene); }
}
export class Person {
  constructor(cast, m, scene) {
    this.cast = cast; this.m = m; this.name = m.k; const { lp, lq } = m.d; this.b = lp.map((p, i) => { const b = new THREE.Bone(); b.position.fromArray(p); b.quaternion.fromArray(lq[i]); return b; }); this.root = new THREE.Group(); this.hip = new THREE.Group(); this.root.add(this.hip);
    cast.parent.forEach((p, i) => (p < 0 ? this.hip : this.b[p]).add(this.b[i])); this.root.updateMatrixWorld(true); const inv = this.b.map(b => b.matrixWorld.clone().invert()); this.mesh = new THREE.SkinnedMesh(m.g, m.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.root.add(this.mesh); this.mesh.bind(new THREE.Skeleton(this.b, inv), new THREE.Matrix4()); this.mesh.frustumCulled = false; scene.add(this.root);
    this.lay = {}; this.t = {}; this.ph = Math.random(); this.pose = 'idle'; this.sp = 0; this.aim = 0; this.aimT = 0; this.punch = 0; this.pitch = 0; this.lean = 0; this.hold = 0; this.vis = true;
  }
  show(x) { if (this.vis !== x) { this.vis = x; this.root.visible = x; } }
  dispose() { this.root.removeFromParent(); this.mesh.skeleton.dispose(); }
  set(name, w) { this.lay[name] = w; }
  // speed in m/s picks and blends idle / walk / run / sprint; pose overrides (sit, cower, talk, phone, drive, fall)
  update(dt, speed) {
    const C = this.cast.clips[this.m.gender], L = this.lay; this.sp = damp(this.sp, speed, 10, dt); const s = Math.abs(this.sp), W = { idle: 0, walk: 0, run: 0, sprint: 0, sit: 0, cower: 0, talk: 0, phone: 0 }, ws = C.walk.speed, rs = C.run.speed, ss = C.sprint.speed; let rate = 1;
    const p = this.pose; if (p === 'drive' || p === 'sit') W.sit = 1; else if (p === 'cower') W.cower = 1; else if (p === 'swim' || p === 'fall' || p === 'hang') W.idle = 1; else if (s < .12) W[p === 'talk' || p === 'phone' ? p : 'idle'] = 1; else if (s < ws) { W.walk = clamp(s / ws * 1.6); W.idle = 1 - W.walk; rate = Math.max(.6, s / ws); } else if (s < rs) { const t = clamp((s - ws * 1.15) / (rs - ws * 1.15)); W.walk = 1 - t; W.run = t; rate = s / (ws + (rs - ws) * t); } else { const t = clamp((s - rs) / (ss - rs)); W.run = 1 - t; W.sprint = t; rate = s / (rs + (ss - rs) * t); }
    if (p === 'phone' && s >= .12) { W.phoneUp = 1; }
    let tot = 0; for (const k in C) { const t = W[k] || 0; L[k] = damp(L[k] || 0, t, 9, dt); if (L[k] < .003) L[k] = 0; tot += L[k]; } if (!tot) L.idle = tot = 1; if (this.sitK != null) { for (const k in C) L[k] = 0; L.sit = this.sitK; L.idle = 1 - this.sitK; tot = 1; }
    const cyc = L.walk + L.run + L.sprint > .01 ? (L.walk * C.walk.dur + L.run * C.run.dur + L.sprint * C.sprint.dur) / (L.walk + L.run + L.sprint) : 1; this.ph = (this.ph + dt * rate / cyc * (this.sp < 0 ? -1 : 1) + 1) % 1; this.time = (this.time || this.ph * 9) + dt;
    const b = this.b, N = b.length; let first = true, acc = 0; v.set(0, 0, 0);
    for (const k in C) {
      const w = L[k] / tot; if (!w) continue; const c = C[k], cy = k === 'walk' || k === 'run' || k === 'sprint', f = cy ? this.ph * c.n : (this.time * c.fps) % c.n, i0 = Math.floor(f) % c.n, i1 = (i0 + 1) % c.n, t = f - Math.floor(f); acc += w; const r = w / acc;
      for (let j = 0; j < N; j++) { const a = (i0 * N + j) * 4, d = (i1 * N + j) * 4, Q = c.q; let dot = Q[a] * Q[d] + Q[a + 1] * Q[d + 1] + Q[a + 2] * Q[d + 2] + Q[a + 3] * Q[d + 3], sg = dot < 0 ? -1 : 1; q.set(Q[a] + (Q[d] * sg - Q[a]) * t, Q[a + 1] + (Q[d + 1] * sg - Q[a + 1]) * t, Q[a + 2] + (Q[d + 2] * sg - Q[a + 2]) * t, Q[a + 3] + (Q[d + 3] * sg - Q[a + 3]) * t); if (first) b[j].quaternion.copy(q); else { const bq = b[j].quaternion; if (bq.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); bq.set(bq.x + (q.x - bq.x) * r, bq.y + (q.y - bq.y) * r, bq.z + (q.z - bq.z) * r, bq.w + (q.w - bq.w) * r); } }
      const P = c.p; v.x += w * (P[i0 * 3] + (P[i1 * 3] - P[i0 * 3]) * t); v.y += w * (P[i0 * 3 + 1] + (P[i1 * 3 + 1] - P[i0 * 3 + 1]) * t); v.z += w * (P[i0 * 3 + 2] + (P[i1 * 3 + 2] - P[i0 * 3 + 2]) * t); first = false;
    }
    for (let j = 0; j < N; j++) b[j].quaternion.normalize(); const hy = this.m.leg; b[0].position.set(v.x * hy, v.y * hy, v.z * hy); if (this.jump) b[0].position.y += .02;
    this.aim = damp(this.aim, this.aimT, 14, dt); if (this.punch > 0) this.punch = Math.max(0, this.punch - dt * 2.6);
    if (this.aim > .01 || this.punch > 0 || p === 'drive' || p === 'swim' || p === 'fall' || p === 'hang' || this.lean || this.limp) this.over(p);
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
