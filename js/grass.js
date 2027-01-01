// Grass: real blades drawn on the GPU in rings that travel with the camera. A small rolling map says where it grows and how high the ground is.
import * as THREE from 'three';
import { G, patch } from './mats.js';
import { rng, TAU } from './util.js';
const VERT = /* glsl */`
attribute vec4 io,bl;attribute vec2 bk;uniform sampler2D uGT;uniform vec4 uGC;uniform vec3 uGF;uniform float uGN,uGS,uTuft,uWid;uniform sampler2D uNoise;uniform sampler2DArray uMc;uniform float uWet;uniform vec4 uPl;varying vec3 vGC,vGN;varying float vGT;
vec4 nz(vec2 p){return textureLod(uNoise,p,0.);}float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`;
const BEGIN = /* glsl */`{ float D=uGC.w;vec2 rel=mod(io.xy*D-uGC.xy,vec2(D))-D*.5;vec2 P=uGC.xy+rel;vec2 pb=P+bl.xy*uTuft;vec2 ce=floor(pb/uGS+.5);vec4 g=texelFetch(uGT,ivec2(mod(ce,vec2(uGN))),0);transformed=vec3(0.,-9999.,0.);vGC=vec3(0.);vGN=vec3(0.,1.,0.);vGT=position.y;
 vec2 tc=P-cameraPosition.xz;float d=length(tc);float keep=1.-smoothstep(D*.22,D*.495,length(rel)+io.z*D*.10-D*.05);
 if(g.w>.5&&keep>io.w*.98&&dot(tc,uGF.xz)>-3.){ float meadow=step(2.,g.w),hf=fract(g.w)*1.02;vec2 dc=pb-ce*uGS;vec3 b=vec3(pb.x,g.x+dot(g.yz,dc),pb.y);
  vec4 a=nz(pb*.011),n=nz(pb*.083+.3),A=nz(pb*.0021+.6),E=nz(pb*.00071+.21);float dry=meadow>.5?clamp(smoothstep(.34,.66,a.r*.42+A.g*.44+E.r*.24)+smoothstep(60.,240.,b.y)*.28,0.,1.):a.r*.45;
  float h=meadow>.5?mix(.18,.50,smoothstep(.25,.8,n.r*.6+a.b*.4))*(1.+.5*dry*n.g):.085;vec3 tint=meadow>.5?mix(vec3(.56,.72,.36),vec3(1.38,1.12,.62),dry):mix(vec3(.56,.76,.36),vec3(.95,.95,.52),a.r*.7+.3*n.g*n.r);float bare=smoothstep(.62,.80,n.b*.45+a.b*.45+.10*smoothstep(60.,240.,b.y));h*=meadow>.5?1.-bare*.85:1.;
  float farm=step(2.,g.w)*smoothstep(.55,.62,A.r)*smoothstep(-1040.,-1140.,pb.x)*step(-620.,pb.y)*step(pb.y,560.);
  if(farm>.4){vec2 cell=floor(pb/vec2(74.,58.)+A.rg*2.);float q=hs(cell),an=q*3.14;float r=dot(pb,vec2(cos(an),sin(an)))+.35*(n.r-.5);float ph=abs(fract(r/2.6)-.5)*2.;h=ph>.58?(q<.4?.42:q<.7?.30:.74):0.;tint=q<.4?vec3(.95,.92,.34):q<.7?vec3(.52,.86,.24):vec3(1.9,1.42,.62);dry=q<.7?.2:1.;}
  h*=hf*(.62+.76*bl.w)*(.55+.45*smoothstep(io.w*.98,io.w*.98+.2,keep));if(h>.012){
  float ang=bl.z+io.z*6.283;vec2 dir=vec2(cos(ang),sin(ang)),sd=vec2(-dir.y,dir.x);float t=position.y,w=max(uWid*(.7+.6*bk.x)*(meadow>.5?1.:.8),d*.00085)*(1.-t*t*.92);
  float gu=nz(pb*.011-uTime*vec2(.045,.030)).r;float wi=(gu*1.5-.35)*(.35+.65*meadow)+.10*sin(uTime*4.+pb.x*2.7+pb.y*1.9+bk.x*6.)*(.4+gu);vec2 wd=vec2(.83,.55);
  float lean=(.18+.55*bk.y)*mix(1.,1.5,dry*.5);vec2 of=dir*lean*t*t*h+wd*wi*.42*h*t*t;vec2 pu=pb-uPl.xz;float pl=length(pu);float pr=smoothstep(uPl.w,uPl.w*.35,pl)*step(abs(b.y-uPl.y),1.6);of+=pu/max(pl,.05)*pr*h*t*.9;float up=h*t*(1.-.30*min(1.,dot(of,of)/(h*h+1e-4)))*(1.-pr*.55);
  transformed=b+vec3(of.x,up-.015,of.y)+vec3(sd.x,0.,sd.y)*position.x*w;vec3 bn=normalize(vec3(dir.x,.55,dir.y)-vec3(g.y,0.,g.z)*.5);vGN=normalize(mix(bn,vec3(-g.y,1.,-g.z),mix(.55,.85,smoothstep(6.,30.,d))));
  vec3 al=textureLod(uMc,vec3(pb/2.6,9.),5.).rgb;vGC=al*tint*(.70+.62*t)*(.78+.44*bk.x)*(.85+.3*n.g);vGC=mix(vGC,vGC*vec3(1.35,1.12,.72),dry*step(.6,bk.y)*t);vGT=t;} } }`;
export class Grass {
  constructor(scene, Q, kind, gridH) {
    const n = this.n = Q.grass > 70 ? 168 : Q.grass > 50 ? 136 : 96; this.s = 1.25; this.kind = kind; this.H = gridH; this.d = new Float32Array(n * n * 4); this.k = new Int32Array(n * n * 2).fill(1 << 30); const t = this.t = new THREE.DataTexture(this.d, n, n, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
    const r = rng(91), k = Q.grass > 70 ? 1.7 : Q.grass > 50 ? 1 : Q.grass > 25 ? .5 : .27, reach = n * this.s; this.C = { value: new THREE.Vector3(0, 0, 1) }; this.rings = [];
    const ring = (D, cnt, blades, seg, tuft, wid) => {
      const g = new THREE.InstancedBufferGeometry(), p = [], b = [], c = [], nn = [], ix = []; for (let q = 0; q < blades; q++) { const a = r() * TAU, e = Math.sqrt(r()), v = [Math.cos(a) * e, Math.sin(a) * e, r() * TAU, r()], w = [r(), r()], o = p.length / 3; for (let j = 0; j <= seg; j++) { const y = j / seg; for (const x of j === seg ? [0] : [-1, 1]) { p.push(x, y, 0); b.push(...v); c.push(...w); nn.push(0, 1, 0); } } for (let j = 0; j < seg - 1; j++) { const m = o + j * 2; ix.push(m, m + 1, m + 3, m, m + 3, m + 2); } const m = o + (seg - 1) * 2; ix.push(m, m + 1, m + 2); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('bl', new THREE.Float32BufferAttribute(b, 4)); g.setAttribute('bk', new THREE.Float32BufferAttribute(c, 2)); g.setIndex(ix); const io = new Float32Array(cnt * 4); for (let q = 0; q < cnt; q++) { io[q * 4] = r(); io[q * 4 + 1] = r(); io[q * 4 + 2] = r(); io[q * 4 + 3] = r(); } g.setAttribute('io', new THREE.InstancedBufferAttribute(io, 4)); g.instanceCount = cnt;
      const u = { uGT: { value: t }, uGC: { value: new THREE.Vector4(0, 0, 0, D) }, uGF: this.C, uGN: { value: n }, uGS: { value: this.s }, uTuft: { value: tuft }, uWid: { value: wid } };
      const m = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .72 }), { key: 'blade', wind: 1, uniforms: u, vert: VERT, begin: BEGIN, frag: 'varying vec3 vGC,vGN;varying float vGT;', main: '{float y=vGT;diffuseColor.rgb=vGC;gAO=.30+.70*smoothstep(0.,.75,y);gTr=vGC*vec3(1.15,1.2,.55)*(.25+.75*y)*1.5;normal=normalize((viewMatrix*vec4(vGN,0.)).xyz);diffuseColor.rgb*=.45+.55*smoothstep(0.,.6,y);roughnessFactor=mix(.72,.42,uWet);}' });
      const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.receiveShadow = true; x.renderOrder = 2; scene.add(x); this.rings.push({ u, D, x });
    };
    ring(24, Math.round(9500 * k), 9, 3, .17, .0060); ring(Math.min(72, reach * .46), Math.round(17000 * k), 7, 2, .32, .0095); if (Q.grass > 50) ring(reach * .98, Math.round(24000 * k), 5, 1, .55, .017);
  }
  update(x, z, cam, fx, fz) {
    const { n, s, d, k } = this, ci = Math.round(x / s), cj = Math.round(z / s), h = n >> 1; this.C.value.set(fx, 0, fz); for (const r of this.rings) r.u.uGC.value.set(cam.x + fx * r.D * .36, cam.z + fz * r.D * .36, 0, r.D);
    const X = Math.round((cam.x + fx * n * s * .34) / s), Z = Math.round((cam.z + fz * n * s * .34) / s); if (X === this.cx && Z === this.cz && !this.left) return; const jump = Math.abs(X - (this.cx ?? 1e9)) + Math.abs(Z - (this.cz ?? 1e9)) > 40; this.cx = X; this.cz = Z; let work = jump ? 1e9 : 1100, ch = false; this.left = false;
    for (let b = -h; b < h; b++) for (let a = -h; a < h; a++) { const i = X + a, j = Z + b, q = ((j % n + n) % n) * n + (i % n + n) % n; if (k[q * 2] === i && k[q * 2 + 1] === j) continue; if (work-- <= 0) { this.left = true; if (d[q * 4 + 3]) { d[q * 4 + 3] = 0; k[q * 2] = 1 << 30; ch = true; } continue; } k[q * 2] = i; k[q * 2 + 1] = j; ch = true; const px = i * s, pz = j * s, w = this.kind(px, pz); d[q * 4 + 3] = w; if (!w) continue; const y = this.H(px, pz); d[q * 4] = y + (w < 2 ? .13 : 0); d[q * 4 + 1] = (this.H(px + .8, pz) - this.H(px - .8, pz)) / 1.6; d[q * 4 + 2] = (this.H(px, pz + .8) - this.H(px, pz - .8)) / 1.6; }
    if (ch) { this.t.needsUpdate = true; let c = 0; for (let q = 3; q < d.length; q += 4) if (d[q]) { c = 1; break; } for (const r of this.rings) r.x.visible = !!c; }
  }
}
