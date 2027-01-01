// Sky dome, sun and moon, clouds, sea, haze colours and image-based light for any hour of the day.
import * as THREE from 'three';
import { G, COMMON } from './mats.js';
import { clamp, lerp, smooth } from './util.js';
import { Clouds, CLOUD_MAP } from './clouds.js';
import { field, GW, GH, X0, X1, Z0, Z1 } from './world.js';

const SKY_F = /* glsl */`
uniform vec3 uHor,uGlow,uMoon; uniform float uCloud,uStars;
vec3 skyBase(vec3 d){ float y=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-y*3.1)); c+=(uHor-uZen)*.22*exp(-y*14.); float s=max(dot(d,uSun),0.); vec2 a=normalize(d.xz+1e-5),b=normalize(uSun.xz+1e-5); float side=pow(max(dot(a,b)*.5+.5,0.),3.);
 c+=uGlow*(side*exp(-y*6.5)*.85+pow(s,6.)*.26+pow(s,48.)*.55+pow(s,600.)*1.6); return mix(c,uBounce*1.5+c*.10,smoothstep(.02,-.16,d.y)); }`;
const CLOUD_F = /* glsl */`
vec4 clouds(vec3 d){ if(uCOn>.5){vec4 k=cloudAt(d);return vec4(k.rgb/max(1.-k.a,.004),1.-k.a);} if(d.y<.015)return vec4(0.); vec2 p=d.xz/(d.y+.12)*.16+uTime*.0009; vec4 n=texture2D(uNoise,p*.55),m=texture2D(uNoise,p*1.7+n.rg*.06),q=texture2D(uNoise,p*6.+.3);
 float v=n.r*.62+m.g*.28+q.r*.13; float c=smoothstep(1.02-uCloud*.62,1.22-uCloud*.55,v+.32); vec2 sd=normalize(uSun.xz+1e-5)*.025; float v2=texture2D(uNoise,(p+sd)*.55).r*.62+texture2D(uNoise,(p+sd)*1.7+n.rg*.06).g*.28+.06; float lit=clamp((v-v2)*4.5+.55,0.,1.);
 vec4 h=texture2D(uNoise,vec2(p.x*.35+p.y*.1,p.y*1.6)+.5); float ci=smoothstep(.52,.9,h.g)*.35*(1.-c); float s=pow(max(dot(d,uSun),0.),6.);
 vec3 col=mix(uZen*.55+uHor*.32,uSunCol*.30+uHor*.62,lit)+uGlow*s*.9*(1.-c*.5); return vec4(col,(c*.94+ci)*smoothstep(.015,.14,d.y)); }`;
export class Sky {
  constructor(renderer, scene, Q) {
    this.r = renderer; this.Q = Q; this.scene = scene;
    this.u = { ...G, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uMoon: { value: new THREE.Vector3(.4, .7, -.5).normalize() }, uCloud: { value: .5 }, uStars: { value: 0 }, uDisc: { value: 1 }, uCA: { value: null }, uCB: { value: null }, uCK: { value: 0 }, uCOn: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: true,
      vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: 'varying vec3 vD;uniform float uDisc;' + COMMON + CLOUD_MAP + SKY_F + CLOUD_F + /* glsl */`
void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float s=dot(d,uSun);
 if(uStars>.01&&d.y>0.){ vec2 q=vec2(atan(d.z,d.x)*60.,d.y*70.); vec2 i=floor(q); float h=hs(i); vec2 f=fract(q)-.5-.35*(vec2(hs(i+3.),hs(i+5.))-.5); c+=vec3(.9,.95,1.)*smoothstep(.10,.0,length(f))*step(.965,h)*uStars*(.5+.5*sin(uTime*2.+h*90.))*smoothstep(0.,.2,d.y)*1.2; float m=dot(d,uMoon); float md=smoothstep(.99965,.99975,m); c+=uStars*(vec3(.85,.9,1.)*(md*(1.4+.6*texture2D(uNoise,d.xy*9.).r)+pow(max(m,0.),180.)*.12)); }
 vec4 k=clouds(d); float tr_=1.-k.a; c+=uSunCol*uDisc*smoothstep(.99986,.99996,s)*tr_*tr_*24.*step(-.02,d.y); c=mix(c,k.rgb,k.a); c+=uSunCol*uDisc*pow(max(s,0.),900.)*k.a*tr_*2.2; gl_FragColor=vec4(c,1.); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat); this.dome.frustumCulled = false; this.dome.renderOrder = 5; scene.add(this.dome);
    this.envScene = new THREE.Scene(); const em = mat.clone(); em.uniforms = { ...this.u, uDisc: { value: 0 } }; if (Q.cloud) this.cl = new Clouds(renderer, this.u, Q.cloud, Q.csteps); em.depthTest = false; this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), em));
    this.pm = new THREE.PMREMGenerator(renderer); this.envT = -99;
    this.sun = new THREE.DirectionalLight(0xffffff, 3); const sz = Q.shadow; this.sun.castShadow = sz > 0; this.sun.shadow.mapSize.set(sz, sz);
    const R = this.R = Q.shadowR; Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 900 }); this.sun.shadow.bias = -.00025; this.sun.shadow.normalBias = .05; this.sun.shadow.radius = 1.6;
    this.sun.layers.enable(1); this.sun.layers.enable(2); scene.add(this.sun, this.sun.target);
    this.water(scene); this.exposure = 1; this.hour = -1; this.rain = 0;
  }
  water(scene) {
    const hf = new Uint16Array(field.length); for (let k = 0; k < hf.length; k++) hf[k] = THREE.DataUtils.toHalfFloat(clamp(field[k], -7, 400)); const t = new THREE.DataTexture(hf, GW, GH, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uDep: { value: t } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vWP;void main(){vec4 w=modelMatrix*vec4(position,1.);vWP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: 'varying vec3 vWP;uniform sampler2D uDep;' + COMMON + CLOUD_MAP + SKY_F + /* glsl */`
void main(){ vec2 p=vWP.xz; vec3 V=normalize(cameraPosition-vWP); float L=length(cameraPosition-vWP); vec2 q=(p-vec2(${X0.toFixed(1)},${Z0.toFixed(1)}))/vec2(${(X1 - X0).toFixed(1)},${(Z1 - Z0).toFixed(1)}); float in_=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); float dep=mix(7.,-texture2D(uDep,q).r,in_);
 vec2 n=(texture2D(uNoise,p*.018+uTime*vec2(.006,.004)).rg-.5)*1.1+(texture2D(uNoise,p*.061-uTime*vec2(.011,-.008)).gr-.5)*.75+(texture2D(uNoise,p*.23+uTime*vec2(.02,.03)).rg-.5)*.45*exp(-L*.012); n*=mix(1.,.35,smoothstep(250.,1500.,L)); n+=(texture2D(uNoise,p*.0045+uTime*.0012).rg-.5)*.6;
 float fl=1./(1.+L*.0022); vec3 N=normalize(vec3(n.x*.42*fl,1.,n.y*.42*fl)); float F=.02+.98*pow(1.-max(dot(N,V),0.),5.); vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 rd_=normalize(R+vec3(0.,.02,0.));vec3 sk=skyBase(rd_);{vec4 k=cloudAt(rd_);sk=sk*k.a+k.rgb;}
 float lum=dot(uSunCol,vec3(.3))*max(uSun.y+.08,0.)*.75+dot(uHor,vec3(.33))*.5; vec3 deep=vec3(.008,.043,.060),shal=vec3(.05,.23,.22); vec3 body=mix(shal,deep,1.-exp(-max(dep,0.)*.42))*(lum+.05); 
 vec3 c=mix(body,sk,F); vec3 Hh=normalize(V+uSun); float sp=pow(max(dot(N,Hh),0.),420.*fl+40.)*9.; c+=uSunCol*sp*(F*.8+.12); 
 float nR=texture2D(uNoise,p*.05+uTime*.01).r,nF=texture2D(uNoise,p*.4-uTime*.02).r; float wv=sin(dep*5.2+uTime*.85+nR*5.); float fo=smoothstep(.75,.0,dep)*smoothstep(.25,.75,nF+.25*wv)+smoothstep(.86,1.,wv)*smoothstep(1.7,.3,dep)*smoothstep(.35,.6,nF); fo+=smoothstep(.70,.80,texture2D(uNoise,p*.02+uTime*.004).g)*smoothstep(.70,.80,nF)*.09*step(2.,dep); 
 c=mix(c,vec3(.85,.88,.88)*(lum*1.1+.05),clamp(fo,0.,1.)*.85); c+=vec3(1.,.62,.30)*uNight*pow(1.-abs(V.y),6.)*.05*(.3+texture2D(uNoise,vec2(p.x*.05,p.y*.004)).r); 
 float a=mix(clamp(dep*1.5+.35,0.,1.),1.,F); gl_FragColor=vec4(haze(c,vWP),a*smoothstep(-.05,.15,dep)); }`,
    });
    const g = new THREE.CircleGeometry(7000, 64); g.rotateX(-Math.PI / 2); this.sea = new THREE.Mesh(g, m); this.sea.position.y = 0; this.sea.renderOrder = 6; scene.add(this.sea);
  }
  set(hour, rain = 0) {                                                  // hour 0..24
    const u = this.u, a = (hour - 6.2) / 12.6 * Math.PI, alt = Math.sin(a) * .92, az = Math.cos(a);
    const day = smooth(-.10, .22, alt), low = smooth(.42, .02, alt) * smooth(-.24, -.02, alt), night = 1 - smooth(-.14, .06, alt), C = (r, g, b) => [r, g, b];
    const v = new THREE.Vector3(az * .86, Math.max(alt, -.3), .30 + .42 * Math.abs(alt)).normalize(); u.uSun.value.copy(v);
    const mix3 = (t, A, B) => A.map((x, i) => lerp(x, B[i], t));
    let zen = mix3(day, C(.010, .017, .040), C(.092, .205, .430)), hor = mix3(day, C(.040, .046, .072), C(.50, .66, .82)), glow = C(.10, .10, .08).map(x => x * day), sc = mix3(smooth(.02, .46, alt), C(5.4, 2.35, .80), C(5.1, 4.62, 3.95)).map(x => x * smooth(-.05, .07, alt));
    zen = mix3(low * .60, zen, C(.105, .165, .335)); hor = mix3(low * .80, hor, C(.60, .455, .40)); glow = mix3(low, glow, C(1.45, .60, .19));
    const gr = rain * .85; const g1 = lerp(.02, .36, day); zen = mix3(gr, zen, C(g1 * .62, g1 * .70, g1 * .80)); hor = mix3(gr, hor, C(g1 * 1.0, g1 * 1.07, g1 * 1.14)); glow = glow.map(x => x * (1 - gr)); sc = sc.map(x => x * (1 - gr * .93));
    u.uZen.value.setRGB(...zen); u.uHor.value.setRGB(...hor); u.uGlow.value.setRGB(...glow); u.uStars.value = night * (1 - rain); u.uCloud.value = lerp(.52, 1.25, rain); u.uSunCol.value.setRGB(...sc); u.uNight.value = clamp(night + low * .55 * smooth(.16, .0, alt) + rain * .25);
    u.uAmb.value = lerp(.05, 1, day); { const k = Math.max(0, v.y) * .055 * (1 - rain * .5), b = u.uBounce.value; b.setRGB(sc[0] * k * .92 + zen[0] * .10, sc[1] * k * .84 + zen[1] * .10, sc[2] * k * .70 + zen[2] * .10); } u.uWet.value = rain; const f = mix3(.25, hor, zen); u.uFog.value.setRGB(...f); u.uFogSun.value.setRGB(...f.map((x, i) => x + glow[i] * .62)); u.uFogD.value = lerp(1 / 1700, 1 / 620, Math.max(rain, low * .22));
    const moon = night > .55; this.dir = moon ? u.uMoon.value : v; this.sun.color.setRGB(...(moon ? C(.34, .44, .62) : sc.map(x => x / 5))); this.sun.intensity = moon ? 1.0 * smooth(.55, .9, night) : 5 * .82;
    this.exposure = lerp(1.1, 1.95, smooth(.2, 1, night)) * lerp(1, 1.12, low); this.envI = lerp(1.62, 2.7, night); G.uCSh.value = day * (1 - rain) * smooth(.06, .30, alt) * .62; this.day = day; this.low = low; this.night = night; this.hour = hour; this.rain = rain;
    if (this.cl) { if (this.cl.h === undefined || Math.abs(hour - this.cl.h) > .3 || Math.abs(rain - this.cl.w) > .3) { this.cl.full = true; this.cl.tick(0, this); } this.cl.h = hour; this.cl.w = rain; }
    if (Math.abs(hour - this.envT) > .12 || Math.abs(rain - (this.envR || 0)) > .06) { this.leap = Math.abs(hour - this.envT) > .4; this.envT = hour; this.envR = rain; this.updateEnv(); }
    this.scene.environmentIntensity = this.envI;
  }
  initFar(size) { if (!size) return; const rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); const R = this.FR = 980, c = new THREE.OrthographicCamera(-R, R, R, -R, 10, 4200); c.layers.set(2); this.fs = { rt, c, m: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), d: new THREE.Vector3(), x: 1e9, z: 0, t: 0 }; G.uFS.value = rt.depthTexture; }
  far(x, z, fx, fz) {                                                     // city-wide sun shadows, refreshed when you move or the sun does
    const f = this.fs; if (!f) return; x += fx * 330; z += fz * 330; const d = this.dir; if (Math.hypot(x - f.x, z - f.z) < 150 && f.d.dot(d) > .99996 && f.t++ < 900) return; f.t = 0; f.x = x; f.z = z; f.d.copy(d); const r = this.r, y = 20; f.c.position.set(x, y, z).addScaledVector(d, 2100); f.c.up.set(0, 1, 0); f.c.lookAt(x, y, z); f.c.updateMatrixWorld(); f.c.updateProjectionMatrix(); const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const old = r.getRenderTarget(); this.scene.overrideMaterial = f.m; r.setRenderTarget(f.rt); r.clear(); r.render(this.scene, f.c); this.scene.overrideMaterial = null; r.setRenderTarget(old); r.shadowMap.autoUpdate = auto;
    G.uFSM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(f.c.projectionMatrix).multiply(f.c.matrixWorldInverse); G.uShC.value.w = 1;
  }
  initProbe(n) { if (!n) return; const mk = () => new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.pr = { a: mk(), b: mk(), i: 0, n: 0 }; const c = this.pr.c = new THREE.CubeCamera(.5, 1600, this.pr.a); c.coordinateSystem = this.r.coordinateSystem; c.updateCoordinateSystem(); for (const k of c.children) k.layers.set(1); G.uProbe.value = this.pr.b.texture; this.dome.layers.enable(1); this.sea.layers.enable(1); }
  probe(x, y, z) {                                                        // one face of the reflection cube per frame, shown when all six are fresh
    const p = this.pr; if (!p || p.off) return; if (p.i === 0) { p.c.position.set(x, y, z); p.c.updateMatrixWorld(true); } const r = this.r, cam = p.c.children[p.i], old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; p.a.texture.generateMipmaps = p.i === 5; const dp = this.dome.position.clone(); this.dome.position.copy(p.c.position); this.dome.updateMatrixWorld(); r.setRenderTarget(p.a, p.i); r.clear(); r.render(this.scene, cam); r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; this.dome.position.copy(dp); if (++p.i === 6) { p.i = 0; const t = p.a; p.a = p.b; p.b = t; G.uProbe.value = p.b.texture; G.uProbeK.value = 1; }
  }
  updateEnv() { const rt = this.pm.fromScene(this.envScene, 0, .1, 100); if (this.rt) this.rt.dispose(); this.rt = rt; this.scene.environment = rt.texture; if (this.Q.lite) this.six(rt.texture, rt.height); }
  // the sky's light from six sides, read back without waiting; phones use it in place of a lookup per pixel
  six(tex, h) {
    const r = this.r; if (!this.s6) { const mm = Math.log2(h) - 2, rt = new THREE.WebGLRenderTarget(6, 1, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false }), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { e: { value: null } }, defines: { ENVMAP_TYPE_CUBE_UV: 1, CUBEUV_TEXEL_WIDTH: (1 / (3 * Math.max(2 ** mm, 112))).toFixed(12), CUBEUV_TEXEL_HEIGHT: (1 / h).toFixed(12), CUBEUV_MAX_MIP: mm.toFixed(1) }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D e;\n#include <common>\n#include <cube_uv_reflection_fragment>\nvoid main(){int i=int(gl_FragCoord.x);vec3 d=i==0?vec3(1.,0.,0.):i==1?vec3(-1.,0.,0.):i==2?vec3(0.,1.,0.):i==3?vec3(0.,-1.,0.):i==4?vec3(0.,0.,1.):vec3(0.,0.,-1.);gl_FragColor=vec4(textureCubeUV(e,d,1.).rgb,1.);}' }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; this.s6 = { rt, m, q, c: new THREE.Camera(), b: new Uint16Array(24), n: 0 }; }
    const s = this.s6, old = r.getRenderTarget(), put = () => { for (let k = 0; k < 6; k++) G.uAC.value[k].set(THREE.DataUtils.fromHalfFloat(s.b[k * 4]), THREE.DataUtils.fromHalfFloat(s.b[k * 4 + 1]), THREE.DataUtils.fromHalfFloat(s.b[k * 4 + 2])); }; s.m.uniforms.e.value = tex; r.setRenderTarget(s.rt); r.render(s.q, s.c); r.setRenderTarget(old); if (!s.n++ || this.leap) { r.readRenderTargetPixels(s.rt, 0, 0, 6, 1, s.b); put(); } else if (r.readRenderTargetPixelsAsync) r.readRenderTargetPixelsAsync(s.rt, 0, 0, 6, 1, s.b).then(put, () => { }); else { r.readRenderTargetPixels(s.rt, 0, 0, 6, 1, s.b); put(); }
  }
  follow(x, y, z, fx = 0, fz = 0) {                                       // keep the shadow frustum on the player, snapped to texels
    const R = this.R, d = this.dir, cx = x + fx * R * .55, cz = z + fz * R * .55, t = this.sun.target; const step = 2 * R / this.sun.shadow.mapSize.x * 8;
    t.position.set(Math.round(cx / step) * step, Math.round(y / step) * step, Math.round(cz / step) * step); this.sun.position.copy(t.position).addScaledVector(d, 420); t.updateMatrixWorld(); const c = G.uShC.value; c.x = t.position.x; c.y = t.position.z; c.z = R;
  }
}
