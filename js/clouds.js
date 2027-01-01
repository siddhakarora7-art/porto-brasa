// Volumetric clouds: ray-marched a slice at a time into a map of the whole sky, two maps cross-faded so they drift smoothly.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G } from './mats.js';
const V = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HASH = /* glsl */`
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}`;
// 64^3 tiling noise: r = billowy base (perlin shaped by cells), g = fine cells that fray the edges
const NOISE_F = /* glsl */`precision highp float;varying vec2 vUv;uniform float z;` + HASH + /* glsl */`
float cell(vec3 p,float n){p*=n;vec3 i=floor(p),f=fract(p);float d=1.;for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int c=-1;c<2;c++){vec3 o=vec3(float(a),float(b),float(c));vec3 r=o+h3(mod(i+o,n)+n*3.1)-f;d=min(d,dot(r,r));}return 1.-min(1.,sqrt(d));}
float gr(vec3 i,vec3 f,vec3 o,float n){vec3 g=normalize(h3(mod(i+o,n)+n*7.7)*2.-1.);return dot(g,f-o);}
float per(vec3 p,float n){p*=n;vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(mix(gr(i,f,vec3(0.),n),gr(i,f,vec3(1.,0.,0.),n),u.x),mix(gr(i,f,vec3(0.,1.,0.),n),gr(i,f,vec3(1.,1.,0.),n),u.x),u.y),mix(mix(gr(i,f,vec3(0.,0.,1.),n),gr(i,f,vec3(1.,0.,1.),n),u.x),mix(gr(i,f,vec3(0.,1.,1.),n),gr(i,f,vec3(1.),n),u.x),u.y),u.z);}
void main(){vec3 p=vec3(vUv,z);float a=per(p,4.)*.6+per(p,8.)*.3+per(p,16.)*.15;a=clamp(a*1.15+.5,0.,1.);float w=cell(p,4.)*.62+cell(p,8.)*.26+cell(p,16.)*.12;float b=clamp((a-(w-1.))/(2.-w),0.,1.);b=mix(b,w,.42);float d=cell(p,8.)*.6+cell(p,16.)*.28+cell(p,32.)*.12;gl_FragColor=vec4(b,d,0.,1.);}`;
export const CLOUD_MAP = /* glsl */`
uniform sampler2D uCA,uCB;uniform float uCK,uCOn;
vec2 cmap(vec3 d){return d.xz/(1.+max(d.y,0.))*.5+.5;}
vec4 cloudAt(vec3 d){if(uCOn<.5||d.y<.0)return vec4(0.,0.,0.,1.);vec2 q=cmap(d),o=vec2(1.1/float(textureSize(uCA,0).x),0.);vec4 c=vec4(0.);for(int i=0;i<4;i++){vec2 e=q+(i==0?o.xy:i==1?-o.xy:i==2?o.yx:-o.yx);c+=mix(texture2D(uCA,e),texture2D(uCB,e),uCK);}c*=.25;float f=smoothstep(.0,.055,d.y);return vec4(c.rgb*f,mix(1.,c.a,f));}`;
const MARCH = /* glsl */`precision highp float;precision highp sampler3D;varying vec2 vUv;uniform sampler3D uN;uniform sampler2D uNoise;uniform vec3 uSun,uSunCol,uZen,uHor,uGlow;uniform float uT,uCov,uSteps,uMoonK;uniform vec3 uLd;
const float R=60000.,B0=820.,B1=2500.;
float shell(vec3 d,float h){float b=d.y*R;return -b+sqrt(b*b+2.*R*h+h*h);}
float hg(float c,float g){float k=g*g;return (1.-k)/pow(1.+k-2.*g*c,1.5)*.0796;}
float dens(vec3 p,float h,bool fine){
 vec2 w=p.xz*.000062+vec2(uT*.00021,uT*.00009);vec4 m=texture2D(uNoise,w),m2=texture2D(uNoise,w*3.1+.37);float cv=clamp(m.r*.66+m2.g*.34,0.,1.);cv=smoothstep(.86-uCov*.72,1.18-uCov*.62,cv+.16);if(cv<=0.)return 0.;
 float ty=m2.r;float top=mix(.34,1.,smoothstep(.25,.75,ty)*cv);float pr=smoothstep(0.,.09,h)*(1.-smoothstep(top*.45,top,h));if(pr<=0.)return 0.;
 vec3 q=p*vec3(.00033,.00042,.00033)+vec3(uT*.0011,0.,uT*.0004);float b=texture(uN,q).r;float d=clamp((b*pr-(1.-cv*.80))/(cv*.80+1e-3),0.,1.);if(d<=0.)return 0.;
 if(fine){float e=texture(uN,p*.0021+vec3(uT*.0024,0.,0.)).g;e=mix(1.-e,e,clamp(h*3.5,0.,1.));d=clamp((d-e*.34*(1.-d*.6))/(1.-e*.34),0.,1.);}
 return d*mix(.55,1.15,h);}
void main(){vec2 q=vUv*2.-1.;float r2=dot(q,q);if(r2>1.02){gl_FragColor=vec4(0.,0.,0.,1.);return;}r2=min(r2,.9998);vec3 d=vec3(2.*q.x,1.-r2,2.*q.y)/(1.+r2);
 float t0=shell(d,B0),t1=min(shell(d,B1),t0+16000.);float n=uSteps*mix(1.7,1.,smoothstep(.0,.4,d.y));float dt=(t1-t0)/n;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float t=t0+dt*(.36+.28*j);
 float mu=dot(d,uLd);float ph=mix(hg(mu,.66),hg(mu,-.18),.55)+.045;vec3 S=vec3(0.);float T=1.;float dsum=0.,tw=0.;vec3 amb=uZen*.62+uHor*.42,amb0=uHor*.34+uZen*.18;
 for(int i=0;i<96;i++){if(float(i)>=n||T<.012)break;vec3 p=d*t;float al=length(p+vec3(0.,R,0.))-R;float h=clamp((al-B0)/(B1-B0),0.,1.);float de=dens(p,h,true);
  if(de>.002){float ex=de*.0165;float ld=0.;float ls=70.;vec3 lp=p;for(int k=0;k<5;k++){lp+=uLd*ls;float la=length(lp+vec3(0.,R,0.))-R;float lh=(la-B0)/(B1-B0);if(lh<1.&&lh>0.)ld+=dens(lp,lh,k<2)*ls;ls*=1.75;}
   float od=ld*.0165;float be=exp(-od)*.78+exp(-od*.22)*.20+exp(-od*.06)*.05;float po=1.-exp(-de*9.);vec3 L=uSunCol*be*min(ph,.42)*mix(.50,1.,po)*2.6+mix(amb0,amb,h)*(.50+.35*(1.-de));float Ts=exp(-ex*dt);S+=T*L*(1.-Ts);dsum+=t*T*(1.-Ts);tw+=T*(1.-Ts);T*=Ts;}
  t+=dt;}
 // thin high cirrus behind everything
 {float tc=shell(d,7000.);vec2 c=(d*tc).xz*.000021+uT*.00006;vec4 a=texture2D(uNoise,vec2(c.x*1.9+c.y*.4,c.y*.62)),b=texture2D(uNoise,c*4.3+a.rg*.12);float ci=smoothstep(.44,.95,a.g*.72+b.r*.34)*.42*smoothstep(.03,.22,d.y);ci*=1.-smoothstep(.75,1.3,uCov);vec3 L=uSunCol*(hg(mu,.55)*2.6+.05)*2.2+uZen*.35+uHor*.25;S+=T*L*ci*.5;T*=1.-ci*.55;}
 // far cloud melts into the haze
 float fz=tw>0.?1.-exp(-dsum/tw*.000052):0.;float s=pow(max(dot(d,uSun),0.),6.);vec3 hz=uHor+uGlow*(.35*exp(-d.y*5.)+s*.5);S=mix(S,hz*(1.-T),clamp(fz,0.,.92));
 gl_FragColor=vec4(S,T);}`;
export class Clouds {
  constructor(r, u, size, steps) {
    this.r = r; this.n = size; this.G = 8; this.i = 0; const mk = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); this.a = mk(); this.b = mk(); this.c = mk();
    this.q = new FullScreenQuad(); const n = 64, v = this.vol = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false }); Object.assign(v.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const nm = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: NOISE_F, uniforms: { z: { value: 0 } }, depthTest: false, depthWrite: false }), old = r.getRenderTarget(); this.q.material = nm; for (let k = 0; k < n; k++) { nm.uniforms.z.value = (k + .5) / n; r.setRenderTarget(v, k); this.q.render(r); } r.setRenderTarget(old); nm.dispose();
    this.u = { uN: { value: v.texture }, uNoise: G.uNoise, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uLd: { value: new THREE.Vector3() }, uT: { value: 0 }, uCov: { value: .5 }, uSteps: { value: steps }, uMoonK: { value: 0 } };
    this.m = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: MARCH, uniforms: this.u, depthTest: false, depthWrite: false }); this.src = u; this.t = 300; u.uCOn.value = 1; this.full = true;
  }
  latch(sky) { const u = this.u, s = this.src; for (const k of ['uZen', 'uHor', 'uGlow']) u[k].value.copy(s[k].value); const moon = sky.night > .55; u.uSun.value.copy(s.uSun.value); u.uLd.value.copy(moon ? s.uMoon.value : s.uSun.value); if (u.uLd.value.y < .02) { u.uLd.value.y = .02; u.uLd.value.normalize(); } u.uSunCol.value.copy(moon ? this.moonC ||= new THREE.Color(.10, .125, .17) : s.uSunCol.value); if (!moon) { const lo = Math.min(1, Math.max(0, (s.uSun.value.y + .07) / .1)); u.uSunCol.value.lerp(this.dusk ||= new THREE.Color(1.5, .5, .24), (1 - lo) * .6); } u.uT.value = this.t; u.uCov.value = s.uCloud.value; }
  tile(k, rt) { const s = this.n / this.G, x = k % this.G * s, y = Math.floor(k / this.G) * s; rt.scissor.set(x, y, s, s); rt.scissorTest = true; this.q.material = this.m; this.r.setRenderTarget(rt); this.q.render(this.r); }
  tick(dt, sky) {                                                         // full redraw after a jump in time, otherwise one tile a frame
    this.t += dt; const r = this.r, old = r.getRenderTarget(), s = this.src, N = this.G * this.G; if (this.full) { this.latch(sky); for (const rt of [this.a]) { rt.scissorTest = false; this.q.material = this.m; r.setRenderTarget(rt); this.q.render(r); } this.full = false; this.i = 0; this.one = true; s.uCA.value = s.uCB.value = this.a.texture; s.uCK.value = 0; r.setRenderTarget(old); return; }
    if (this.i === 0) this.latch(sky); this.tile(this.i++, this.c); r.setRenderTarget(old); s.uCK.value = this.one ? 0 : Math.min(1, this.i / N);
    if (this.i === N) { this.i = 0; if (this.one) { this.one = false; const t = this.b; this.b = this.c; this.c = t; } else { const t = this.a; this.a = this.b; this.b = this.c; this.c = t; } s.uCA.value = this.a.texture; s.uCB.value = this.b.texture; s.uCK.value = 0; }
  }
}
