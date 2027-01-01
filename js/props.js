// Detailed street furniture and landmarks: textured models with a near and a far mesh, loaded from assets/props.
import * as THREE from 'three';
import { patch } from './mats.js';
export const MODELS = {};                                              // name -> { near, far, mat, b }
const LIST = ['lamp3', 'bench1', 'bench2', 'wbin', 'can', 'skip', 'bags', 'post_', 'urn', 'cset', 'shade', 'ac', 'closed', 'crate', 'bike', 'fount', 'obel', 'lion', 'palm', 'tram', 'castle', 'light', 'yacht', 'fish', 'row', 'sail1', 'sail2', 'fount2', 'pier', 'hs0', 'hs1', 'hs2', 'hs3'];
const raw = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
function geo(d) {
  const g = new THREE.BufferGeometry(), p = new Int16Array(raw(d.p)), P = new Float32Array(p.length); for (let i = 0; i < p.length; i++) P[i] = p[i] / 32767 * d.s;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(raw(d.n)), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw(d.u)), 2, true)); g.setAttribute('pcol', new THREE.BufferAttribute(new Uint8Array(raw(d.c)), 4, true)); g.setIndex(new THREE.BufferAttribute(new (d.w ? Uint32Array : Uint16Array)(raw(d.i)), 1)); return g;
}
// alpha of the texture holds roughness, or the outline of leaves on cut-out models; vertices at uv 1,1 are plain colour
export function modelMat(tex, cut, o = {}) {
  const m = new THREE.MeshStandardMaterial({ side: cut || o.two ? THREE.DoubleSide : THREE.FrontSide, roughness: .8 }); if (cut) m.alphaTest = .4;
  return patch(m, { key: 'model' + (cut ? 1 : 0) + (o.glow ? o.glow : ''), probe: o.probe, uniforms: { uPm: { value: tex }, uTint: { value: o.tint || new THREE.Color(1, 1, 1) } }, vert: 'attribute vec4 pcol;varying vec4 vPc;varying vec2 vPu;varying vec3 vPl;', vmain: 'vPc=pcol;vPu=uv;vPl=position;', frag: 'uniform sampler2D uPm;uniform vec3 uTint;varying vec4 vPc;varying vec2 vPu;varying vec3 vPl;',
    main: `{vec4 t=vPu.x>.9999?vec4(1.,1.,1.,.55):texture2D(uPm,vPu);${cut ? 'if(t.a<.42)discard;' : ''}vec3 pc=pow(vPc.rgb,vec3(2.2));float ao=max(pc.r,max(pc.g,pc.b));diffuseColor.rgb=t.rgb*pc*uTint;gAO=vPu.x>.9999?.85:clamp(ao*1.05,.25,1.);vec4 b_=texture2D(uNoise,vWP.xz*.4+vWP.y*.31);diffuseColor.rgb*=.90+.2*b_.r;roughnessFactor=${cut ? '.8' : 'clamp(t.a,'+(o.ro||'.34')+',1.)'};${cut ? 'gTr=diffuseColor.rgb*vec3(1.1,1.1,.5)*.8;' : ''}${o.glow === 'lamp' ? 'float lg_=smoothstep(3.55,3.7,vPl.y)*smoothstep(4.45,4.3,vPl.y)*smoothstep(.16,.10,min(abs(abs(vPl.z)-.58),length(vPl.xz)))*step(.06,dot(t.rgb,vec3(.33)));totalEmissiveRadiance+=vec3(1.,.66,.34)*lg_*(uNight*5.+.02);' : o.glow === 'tram' ? 'float w_=smoothstep(1.35,1.45,vPl.y)*smoothstep(2.35,2.25,vPl.y);totalEmissiveRadiance+=vec3(1.,.72,.42)*w_*uNight*.5*(.4+t.rgb);' : ''}}` });
}
// one piece of furniture, fetched the first time a room needs it
export async function fetchModel(dir, k, small) { const [d, t] = await Promise.all([fetch(`${dir}${k}.json`).then(q => { if (!q.ok) throw new Error(k + ' did not load'); return q.json(); }), new THREE.TextureLoader().loadAsync(`${dir}${k}.webp`)]); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; t.anisotropy = small ? 2 : 6; t.needsUpdate = true; return { near: geo(d.n), b: d.b, mat: modelMat(t, d.cut, { two: 1, ro: '.22' }) }; }
export async function loadModels(step, small) {
  const L = new THREE.TextureLoader(), Q = [...LIST]; let n = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (Q.length) { const k = Q.shift(), [d, t] = await Promise.all([fetch(`assets/props/${k}.json`).then(r => { if (!r.ok) throw new Error('A street model did not load'); return r.json(); }), L.loadAsync(`assets/props/${k}.webp`)]); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; t.anisotropy = small ? 2 : 6; t.needsUpdate = true; MODELS[k] = { near: geo(d.n), far: geo(d.f), tex: t, cut: d.cut, b: d.b }; step(++n / LIST.length); } }));
  for (const [k, m] of Object.entries(MODELS)) { const glow = k === 'lamp3' ? 'lamp' : k === 'tram' ? 'tram' : ''; m.mat = modelMat(m.tex, m.cut, { glow, two: ['cset', 'shade', 'yacht', 'fish', 'row', 'sail1', 'sail2', 'bags', 'bike', 'tram', 'skip', 'can', 'castle'].includes(k), probe: ['yacht', 'tram', 'fish', 'sail1'].includes(k) ? 1 : 0 }); }
  FOOT.castle = walls(MODELS.castle, 2.6, 7, 3.4);
}
// old prop name -> models that replace it: [model, turn, scale]; several are chosen by position
export const FOOT = {};                                                // wall cells of walk-round models: [dx, dz, height]
function walls(m, cell, base, min) { const p = m.near.attributes.position, G = new Map(); for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) / cell) + ',' + Math.round(p.getZ(i) / cell); G.set(k, Math.max(G.get(k) ?? -1e9, p.getY(i))); } return [...G].filter(([, y]) => y > base + min).map(([k, y]) => [...k.split(',').map(v => v * cell), y]); }
export const SWAP = { bench: [['bench1', Math.PI / 2, 1], ['bench2', Math.PI / 2, 1]], bin: [['wbin', 0, 1], ['can', 0, 1]], trash: [['bags', 0, 1]], planter: [['urn', 0, 1.15]], cafe: [['cset', 0, 1]], lantern: [['lamp3', 0, 1]], crate: [['crate', 0, 1]] };
export const one = (k, o = {}) => { const m = MODELS[k], x = new THREE.Mesh(m.near, o.mat || m.mat); x.castShadow = x.receiveShadow = true; return x; };
