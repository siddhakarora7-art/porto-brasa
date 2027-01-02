// Materials. All of them share the uniforms in G (time of day, sun, haze, wetness) through patch().
import * as THREE from 'three';
import { rng } from './util.js';
export const LMX = -1130, LMZ = -850, LMW = 2380, LMH = 1580;                // area covered by the baked city light maps
export const LAYERS = 21, ROOMS = 22;

export const G = {
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFog: { value: new THREE.Color(.6, .7, .8) }, uFogSun: { value: new THREE.Color(1, .8, .5) }, uFogD: { value: 1 / 1500 },
  uNight: { value: 0 }, uWet: { value: 0 }, uNoise: { value: null }, uSign: { value: null }, uLM: { value: null }, uMc: { value: null }, uMn: { value: null }, uIn: { value: null }, uFc: { value: null }, uFn: { value: null }, uSh: { value: null }, uAC: { value: Array.from({ length: 6 }, () => new THREE.Vector3(.4, .45, .5)) }, uSV: { value: null }, uFS: { value: null }, uFSM: { value: new THREE.Matrix4() }, uShC: { value: new THREE.Vector4(0, 0, 100, 0) }, uProbe: { value: null }, uProbeK: { value: 0 }, uBounce: { value: new THREE.Color(.1, .1, .1) }, uAmbS: { value: 1 }, uZen: { value: new THREE.Color() }, uAmb: { value: 1 }, uCSh: { value: 0 }, uPl: { value: new THREE.Vector4(0, -99, 0, 1) },
};
function noiseTexture() {                                               // tiling fbm, four independent channels
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(77);
  for (let c = 0; c < 4; c++) {
    const f = new Float32Array(n * n); let amp = 1, tot = 0;
    for (let p = c === 3 ? 64 : c === 2 ? 16 : 4; p <= 128; p *= 2) {
      const g = new Float32Array(p * p).map(() => r());
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const X = x * p / n, Y = y * p / n, i = X | 0, j = Y | 0; let a = X - i, b = Y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        const i1 = (i + 1) % p, j1 = (j + 1) % p;
        f[y * n + x] += amp * ((g[j * p + i] * (1 - a) + g[j * p + i1] * a) * (1 - b) + (g[j1 * p + i] * (1 - a) + g[j1 * p + i1] * a) * b);
      }
      tot += amp; amp *= .52;
    }
    let lo = 1e9, hi = -1e9; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let k = 0; k < n * n; k++) d[k * 4 + c] = (f[k] - lo) / (hi - lo) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
G.uNoise.value = noiseTexture();

export const COMMON = /* glsl */`
uniform float uTime,uFogD,uNight,uWet,uAmb; uniform vec3 uSun,uSunCol,uFog,uFogSun,uZen; uniform sampler2D uNoise,uSign,uLM,uSV,uFS; uniform sampler2DArray uMc,uMn; uniform mat4 uFSM; uniform vec4 uShC; uniform vec3 uBounce; uniform float uAmbS,uCSh;
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 haze(vec3 c,vec3 wp){vec3 d=wp-cameraPosition;float L=length(d);d/=L;float h=exp(-max(0.,(wp.y+cameraPosition.y)*.5)*.006);
 float f=1.-exp(-pow(L*uFogD,1.25)*h);float s=pow(max(dot(d,uSun),0.),5.);return mix(c,mix(uFog,uFogSun,s*.85),f);}
vec2 lmuv(vec2 p){return (p-vec2(-1130.,-850.))/vec2(2380.,1580.);}
float lmin(vec2 q){vec2 a=smoothstep(0.,.012,q)*smoothstep(1.,.988,q);return a.x*a.y;}
vec3 night(vec3 wp,vec3 n){if(uNight<.01)return vec3(0.);vec2 q=lmuv(wp.xz);float h=max(0.,wp.y-texture2D(uSV,q).b*80.);return texture2D(uLM,q).rgb*lmin(q)*uNight*(exp(-h*.13)*(.62+.38*clamp(n.y,-.3,1.)))*2.0;}
// how much sky a point can see between the buildings: baked per street, opens up with height
float skyv(vec3 wp){vec2 q=lmuv(wp.xz);vec4 t=texture2D(uSV,q);float h=wp.y-t.b*80.;return mix(1.,mix(mix(.34,.52,uAmb)+mix(.66,.48,uAmb)*t.r,1.,smoothstep(0.,1.,h/(t.g*80.+3.))),lmin(q));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
// second, city-wide sun shadow map: takes over where the sharp one around the player ends
float farSh(vec3 wp,vec3 n){float k=smoothstep(uShC.z*.72,uShC.z*.94,length(wp.xz-uShC.xy));if(k<=0.||uShC.w<.5)return 1.;vec3 q=(uFSM*vec4(wp+n*1.4,1.)).xyz;if(q.x<.002||q.y<.002||q.x>.998||q.y>.998||q.z>1.)return 1.;
 float a=ign(gl_FragCoord.xy)*6.283,s=0.;
#ifdef LOWQ
 for(int i=0;i<2;i++){float r=(.35+float(i)*.5)/1024.,g=a+float(i)*3.14;s+=step(q.z-.0022,texture2D(uFS,q.xy+vec2(cos(g),sin(g))*r).r);}return mix(1.,s*.5,k);
#else
 for(int i=0;i<5;i++){float r=(.25+float(i)*.32)/2048.,g=a+float(i)*2.4;s+=step(q.z-.0016,texture2D(uFS,q.xy+vec2(cos(g),sin(g))*r*1.7).r);}return mix(1.,s*.2,k);
#endif
}
// shadows of drifting clouds, softest over the streets
float cloudSh(vec3 wp){if(uCSh<.01)return 1.;vec2 q=(wp.xz-uSun.xz/max(uSun.y,.2)*wp.y)*.00046+vec2(uTime*.0017,uTime*.0007);float c=texture2D(uNoise,q).r*.72+texture2D(uNoise,q*2.7+.4).g*.28;return 1.-uCSh*smoothstep(.50,.66,c);}
struct Mt{vec3 c;vec2 n;float r;};
Mt mt(int k,vec2 p,float s){vec3 u=vec3(p/s,float(k));vec3 a=texture(uMc,u).rgb,b=texture(uMn,u).rgb;return Mt(a,b.xy*2.-1.,b.z);}
Mt mixm(Mt a,Mt b,float t){return Mt(mix(a.c,b.c,t),mix(a.n,b.n,t),mix(a.r,b.r,t));}
// land seen from afar: hand over to ever larger, turned copies so no tile is ever seen repeating
Mt mtF(int k,vec2 p,float s,float L){Mt a=mt(k,p,s);float t=smoothstep(s*5.,s*22.,L);if(t<=0.)return a;vec2 q=mat2(.6,.8,-.8,.6)*p+11.3;Mt b=mt(k,q,s*5.7);b.n=mat2(.6,-.8,.8,.6)*b.n*.9;a=mixm(a,b,t);t=smoothstep(s*34.,s*120.,L);if(t>0.){q=mat2(.28,-.96,.96,.28)*p+4.1;Mt c=mt(k,q,s*31.);c.n=mat2(.28,.96,-.96,.28)*c.n*.8;a=mixm(a,c,t*.85);}return a;}
// break up tiling: blend with a rotated, rescaled copy where a slow noise says so
Mt mt2(int k,vec2 p,float s){
#ifdef LOWQ
 return mt(k,p,s);
#else
 float m=smoothstep(.42,.58,texture2D(uNoise,p*.031/s).r);Mt a=mt(k,p,s);vec2 q=mat2(.6,.8,-.8,.6)*p*.87+3.7;Mt b=mt(k,q,s);b.n=mat2(.6,-.8,.8,.6)*b.n;return mixm(a,b,m);
#endif
}
float bx(vec2 p,vec2 a,vec2 b,vec2 w){vec2 s=smoothstep(a-w,a+w,p)*(1.-smoothstep(b-w,b+w,p));return s.x*s.y;}
float ln(float x,float c,float hw,float w){return 1.-smoothstep(hw-w,hw+w,abs(x-c));}
`;
// three shadow taps in place of five on phones
export function softLite() {
  const C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment', i = C[k].indexOf('float getShadow( sampler2DShadow'), j = C[k].indexOf(') * 0.2;', i); if (i < 0 || j < 0) return; const w = C[k].slice(i, j + 8), n = w.replace(/ \+\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( [34], 5, phi \) \* radius, shadowCoord\.z \) \)/g, '').replace(/, 5, phi/g, ', 3, phi').replace(') * 0.2;', ') * 0.3333;'); if ((n.match(/texture\(/g) || []).length === 3) C[k] = C[k].replace(w, n);
}
export const FLAGS = { low: false, tiny: false, probe: false };
export function patch(m, o = {}) {
  m.fog = false; m.defines = { ...(m.defines || {}), ...(FLAGS.low ? { LOWQ: 1 } : {}), ...(FLAGS.probe ? { HASPROBE: 1 } : {}) };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;' + (o.wind ? 'uniform float uTime;' : '') + (o.flatSty ? o.vert.replace('varying vec4 vCol,vFac,vSty;', 'varying vec4 vCol,vFac; flat varying vec4 vSty;') : o.vert || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.begin || ''))
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (o.nrm || ''))
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 wp_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp_=instanceMatrix*wp_;\n#endif\nvWP=(modelMatrix*wp_).xyz;}\n` + (o.vmain || ''));
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;float gAO=1.;vec3 gTr=vec3(0.);float gSh=1.,gSk=0.,gHr=0.,gMo=0.;' + COMMON + (o.nb ? 'vec3 gNv;vec3 gNb(){return gNv;}' : '') + (o.frag || ''))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb=haze(clamp(gl_FragColor.rgb,0.,48.),vWP);' + (o.last || ''))
      .replace(m.isMeshBasicMaterial ? '\u0000' : '#include <aomap_fragment>', 'float sv_=skyv(vWP+gNW*2.4);reflectedLight.indirectDiffuse*=gAO*sv_*mix(vec3(1.),vec3(1.26,1.06,.84),uAmb);reflectedLight.indirectDiffuse+=diffuseColor.rgb*uBounce*(1.-sv_)*(.62-.38*gNW.y)*gAO*mix(2.2,3.7,uAmb);reflectedLight.indirectSpecular*=mix(gAO,1.,.3)*mix(sv_*sv_,1.,.25)*(1.-gMo);')
      .replace('#include <lights_fragment_begin>', 'vec3 gNW=inverseTransformDirection(normal,viewMatrix);float fsh_=farSh(vWP,gNW)*cloudSh(vWP);\n' + THREE.ShaderChunk.lights_fragment_begin.replace('vDirectionalShadowCoord[ i ] ) : 1.0;', 'vDirectionalShadowCoord[ i ] ) : 1.0; directLight.color*=fsh_*gSh; reflectedLight.directDiffuse+=gTr*directLight.color*(.10+.90*pow(saturate(dot(geometryViewDir,-directLight.direction)),4.))*RECIPROCAL_PI;'+(o.lit?'if(gSk>.01){float nl_=dot(geometryNormal,directLight.direction),wr_=saturate((nl_+.42)/1.42);reflectedLight.directDiffuse+=diffuseColor.rgb*gSk*directLight.color*vec3(.46,.14,.07)*max(0.,wr_*wr_-saturate(nl_)*.55)*RECIPROCAL_PI;}if(gHr>.01){vec3 ht_=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz+geometryNormal*.25),hh_=normalize(directLight.direction+geometryViewDir);float sn_=sqrt(max(0.,1.-pow(dot(ht_,hh_),2.)));reflectedLight.directSpecular+=directLight.color*gHr*(pow(sn_,110.)*.030+pow(sn_,26.)*.24*diffuseColor.rgb)*smoothstep(-.1,.5,dot(geometryNormal,directLight.direction));}':'')));
    if (o.probe) f = f.replace('#include <common>', '#include <common>\nuniform samplerCube uProbe;uniform float uProbeK;').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef HASPROBE\nif(uProbeK>.01){vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);float pk=uProbeK*smoothstep(.5,.22,material.roughness);radiance=mix(radiance,textureLod(uProbe,rw,material.roughness*7.).rgb*uAmbS,pk);\n#ifdef USE_CLEARCOAT\nvec3 rc=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix);clearcoatRadiance=mix(clearcoatRadiance,textureLod(uProbe,rc,.6).rgb*uAmbS,uProbeK);\n#endif\n}\n#endif')
    f = f.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif(uNight>.01){vec3 nW=gNW;reflectedLight.indirectDiffuse+=diffuseColor.rgb*(1.-metalnessFactor*.6)*night(vWP+nW*1.2,nW);if(uWet>.05&&nW.y>.6){vec3 vd=normalize(vWP-cameraPosition);vec4 rn=texture2D(uNoise,vWP.xz*.31+uTime*.05);vec3 rr=reflect(vd,normalize(nW+vec3(rn.r-.5,0.,rn.g-.5)*.05));float rt=7.2/max(rr.y,.03);vec3 lr=texture2D(uLM,lmuv(vWP.xz+rr.xz*rt)).rgb,ls=texture2D(uLM,lmuv(vWP.xz+rr.xz*rt*.34)).rgb;float fr=.05+.95*pow(1.-max(-vd.y,0.),4.);float l1=dot(lr,vec3(.4)),l2=dot(ls,vec3(.4));reflectedLight.indirectSpecular+=(vec3(1.,.80,.58)*l1*l1*l1*3.2+vec3(1.,.90,.78)*l2*l2*l2*.8)*uNight*uWet*fr*lmin(lmuv(vWP.xz))*smoothstep(130.,50.,rt)*mix(1.,.34,smoothstep(.05,.6,roughnessFactor));}}');
    if (FLAGS.low && m.isMeshStandardMaterial) f = f.replace('#include <common>', '#include <common>\nuniform vec3 uAC[6];vec3 amb6(vec3 n){vec3 s=n*n;return s.x*(n.x>0.?uAC[0]:uAC[1])+s.y*(n.y>0.?uAC[2]:uAC[3])+s.z*(n.z>0.?uAC[4]:uAC[5]);}')
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('getIBLIrradiance( geometryNormal )', '(PI*envMapIntensity*amb6(gNW))').replace('getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )', '(material.roughness>.46?envMapIntensity*amb6(normalize(mix(inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix),gNW,material.roughness*material.roughness))):getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ))'));
    if (o.nmap) f = f.replace('#include <normal_fragment_maps>', o.nmap);
    if (o.nb) f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\ngNv=inverseTransformDirection(normal,viewMatrix);');
    if (o.main) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.main);
    if (o.phys) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + o.phys);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => o.key || m.uuid;
  return m;
}

// ------------------------------------------------------------------ buildings
const ATTR_V = /* glsl */`
attribute vec4 col,fac,sty; varying vec4 vCol,vFac,vSty; varying vec3 vN0;`;
const ATTR_M = `vCol=col;vFac=fac;vSty=sty;vN0=normalize(mat3(modelMatrix)*normal);`;
const WALL_F = /* glsl */`

#ifdef LOWQ
#define PSTEPS 6
#else
#define PSTEPS 12
#endif
varying vec4 vCol,vFac; flat varying vec4 vSty; varying vec3 vN0; uniform highp sampler2DArray uIn; uniform sampler2DArray uFc,uFn,uSh; float gF0=0.;
//FWIN
vec3 pick(float h){return h<.17?vec3(.055,.17,.12):h<.34?vec3(.05,.15,.27):h<.5?vec3(.27,.07,.045):h<.67?vec3(.20,.115,.06):h<.84?vec3(.38,.42,.40):vec3(.56,.55,.50);}
// a photographed room, fitted to a box behind the glass: p metres in the opening's cell, v ray (x right, y up, z inwards)
vec3 pano(float L,vec2 p,vec3 v,vec3 sz,float fw,float dist,float mir){
 if(mir>.5){v.x=-v.x;p.x=sz.x-p.x;} v.z=max(v.z,.03);v.x=abs(v.x)<2e-3?2e-3:v.x;v.y=abs(v.y)<2e-3?2e-3:v.y;vec2 t2=(step(0.,v.xy)*sz.xy-p)/v.xy;float t=min(min(t2.x,t2.y),sz.z/v.z);vec3 d=vec3(p,0.)+v*t-vec3(sz.x*.5,min(1.55,sz.y*.52),sz.z*.46);float l=length(d);
 float tx=float(textureSize(uIn,0).x);float lod=log2(max(fw*(1.+t/max(dist,.5))/l*tx*.159,1.));vec2 u=vec2(.5+atan(d.x,d.z)*.15915,.5-asin(clamp(d.y/l,-1.,1.))*.3183);return textureLod(uIn,vec3(u,L),lod).rgb;}
vec3 lampc(float a){return mix(mix(vec3(1.,.70,.40),vec3(1.,.82,.58),fract(a*7.3)),vec3(.80,.92,1.),step(.86,a));}
vec3 azulejo(vec2 p){float e=max(fwidth(p.x),fwidth(p.y))/.44;vec2 t=p/.44,q=abs(fract(t)-.5)*2.;float a=atan(q.y,q.x),r=length(q),k=length(1.-q),w=.05+e;
 vec3 wh=vec3(.74,.76,.75),bl=vec3(.10,.22,.48),lb=vec3(.36,.50,.68),ye=vec3(.74,.56,.22);vec3 c=wh;
 c=mix(c,lb,1.-smoothstep(.62-w,.62+w,r+.10*cos(a*4.)));c=mix(c,wh,1.-smoothstep(.44-w,.44+w,r+.08*cos(a*8.)));c=mix(c,bl,1.-smoothstep(.09-w*.6,.09+w*.6,abs(q.x-q.y)*step(r,.55)+step(.55,r)));c=mix(c,ye,1.-smoothstep(.12-w,.12+w,r));
 c=mix(c,bl,1.-smoothstep(.05-w*.3,.05+w,abs(k-.42)));c=mix(c,bl,1.-smoothstep(.16-w,.16+w,k));vec2 g=abs(fract(t*2.)-.5);c*=1.-.22*smoothstep(.47-e*2.,.49,max(g.x,g.y))*(1.-clamp(e*3.,0.,1.));
 return mix(c,vec3(.50,.57,.66),smoothstep(.12,.5,e));}
// slatted wood or roller steel: colour in x, slope in y
vec2 slats(float y,float n,float w){float f=fract(y*n);float a=clamp(w*n*1.6,0.,1.);return vec2(mix(.62+.42*smoothstep(0.,.55,f)*(1.-.5*smoothstep(.86,1.,f)),.86,a),(f-.45)*.9*(1.-a));}
`;
const WALL_MAIN = /* glsl */`
{ int k=int(vSty.x+.5); float seed=vSty.y,par=vSty.z; vec3 N=normalize(vN0); vec3 T=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.)); vec3 Vw=vWP-cameraPosition;float dist=length(Vw);Vw/=dist;
 vec3 v=vec3(dot(Vw,T),Vw.y,-dot(Vw,N)); vec3 base=vCol.rgb; gAO=vCol.a; vec2 nd=vec2(0.); vec4 nz=texture2D(uNoise,vec2(dot(vWP,T),vWP.y)*.045+seed*.13); vec4 nf=texture2D(uNoise,vec2(dot(vWP,T),vWP.y)*.6);
 vec3 em=vec3(0.); float ro=.88,me=0.; vec3 Ls=vec3(dot(uSun,T),uSun.y,max(dot(uSun,N),.04));
 vec2 S=vFac.zw, c=vFac.xy, id=floor(c), f=fract(c), m=f*S, w=max(fwidth(c)*S,vec2(.002))*.75; float fw=max(w.x,w.y)*1.33,
#ifdef LOWQ
 far=clamp((max(fwidth(c.x),fwidth(c.y))-.085)*6.,0.,1.);
#else
 far=clamp((max(fwidth(c.x),fwidth(c.y))-.25)*2.2,0.,1.);
#endif

 float dirt=smoothstep(.45,.9,nz.r)*.10+smoothstep(.60,.95,nz.g)*.08; vec2 wq=vec2(dot(vWP,T),-vWP.y); float hg=max(0.,vWP.y-texture2D(uSV,lmuv(vWP.xz)).b*80.); vec2 tn=vec2(0.); float tr=-1.;
 if(k==1||k==2||k==3||k==4||k==8||k==24){ float below=step(c.y,0.); vec2 bid=id+seed*vec2(7.3,3.1); float h=hs(bid),h2=hs(bid+51.),h3=hs(bid+13.),h4=hs(bid+29.); float lit=step(k==3?.52:.62,h3)*uNight*(.30+.90*h2*h2);
  Mt wm; vec4 fc=vec4(0.),fn=vec4(.5,.5,.5,0.); int fl_i=0; if(k==24){wm=Mt(vec3(.435),vec2(0.),.8);fl_i=int(par+.5);} else if(k==4){wm=mt2(2,wq,3.6);wm.c=mix(vec3(.45),wm.c,.38);} else if(k==3)wm=Mt(vec3(.45),vec2(0.),.4); else {wm=mt2(3,wq+seed*7.,2.4);wm.c=mix(vec3(.45),wm.c,.62);wm.n*=.55;
#ifndef LOWQ
 float old_=.75*smoothstep(.74,.90,nz.g+.25*exp(-hg*.22)-(k==2?.3:.0));if(old_>.01){Mt pe=mt(4,wq+seed*3.,3.4);wm=mixm(wm,pe,old_);}
#endif
}
  vec3 wall=base*wm.c*2.30*(1.-dirt); tn=wm.n; tr=wm.r; float stk=texture2D(uNoise,vec2(wq.x*.9,wq.y*.018+seed)).b; wall*=1.-.11*smoothstep(.55,.9,stk)*(k==3?0.:1.); wall*=mix(vec3(.80,.77,.72),vec3(1.),smoothstep(0.,1.5,hg+nz.r*1.2)); if(k!=3)ro=mix(.72,.96,wm.r); vec2 lo,hi; float fr=.07,dep=.20; float tall=0.;
  float bars=0.; 
  if(k==24){ vec4 fw4=FWIN[fl_i]; lo=fw4.xy*S; hi=fw4.zw*S; float tk=FPNT[fl_i].w; dep=tk>.01?.21:.10; vec2 uq=vec2(c.x,-c.y)*.5,iv=vec2(.5,-.5)/S,gx_=dFdx(uq),gy_=dFdy(uq); float nr=1.-smoothstep(45.,90.,dist);
   vec2 lr=lo-.03,hr=hi+.03; float inR=bx(m,lr,hr,w)*(1.-below); vec2 qq=m+v.xy/max(v.z,.16)*dep*nr; float opn=bx(qq,lr,hr,w*.6); vec2 mv=(qq-m)*step(.5,inR*opn); float rv=step(.5,inR)*(1.-step(.5,opn)); if(rv>.5){vec2 e_=clamp(qq,lr,hr);vec2 o_=sign(qq-e_)*.05;mv=e_+o_-m;} vec2 u2=uq+mv*iv;
   fc=textureGrad(uFc,vec3(u2,par),gx_,gy_); fn=textureGrad(uFn,vec3(u2,par),gx_,gy_); fn.a*=1.-rv; float lm_=dot(fc.rgb,vec3(.3,.59,.11)); if(tk>.01){vec3 pt=mix(vec3(dot(vCol.rgb,vec3(.33))),vCol.rgb,.86)*clamp(lm_/max(dot(FPNT[fl_i].rgb,vec3(.3,.59,.11)),.05),0.,1.9);fc.rgb=mix(fc.rgb,pt,fc.a*tk);}
   wall=fc.rgb*(1.-dirt*.8)*mix(.80,1.,smoothstep(0.,1.6,hg+nz.r*1.1)); wall*=.93+.14*nz.b; float topr=step(hr.y,qq.y),botr=step(qq.y,lr.y); wall*=mix(1.,mix(.62,1.05,botr)*mix(1.,.55,topr),rv); tn=(fn.rg-.5)*-1.5*(1.-rv)*nr; tr=FROU[fl_i].x; ro=tr; gF0=FROU[fl_i].y; {vec2 so=qq+Ls.xy/Ls.z*dep;float sun_=bx(so,lr,hr,w+.02);gSh=mix(1.,mix(sun_,botr*.9,rv),inR*nr);vec2 ed=min(qq-lr,hr-qq);gAO*=mix(1.,.60+.40*smoothstep(0.,.26,min(ed.x,ed.y)),inR*nr);}
  } else if(k==1||k==8){ if(k==8){wall=azulejo(vec2(c.x*S.x,c.y*S.y))*(1.-dirt*.5);tn*=.25;ro=.20;gF0=.02;} tall=step(.45,hs(vec2(id.y,seed))); lo=vec2(S.x*.5-.52,mix(.95,.18,tall)); hi=vec2(S.x*.5+.52,2.55); dep=.24;
   float sur=bx(m,lo-.15,hi+.15,w); wall=mix(wall,vec3(.62,.58,.51)*(.88+.24*nf.g),sur); tn*=1.-sur*.6;
   float shut=step(.35,hs(vec2(seed,9.))); vec3 sc=pick(hs(vec2(seed,21.))); float open=step(.22,h); vec2 sl=slats(m.y,11.,w.y);
   float L=clamp(bx(m,vec2(lo.x-.62,lo.y),vec2(lo.x-.05,hi.y),w)+bx(m,vec2(hi.x+.05,lo.y),vec2(hi.x+.62,hi.y),w),0.,1.)*shut*open; wall=mix(wall,sc*sl.x,L); tn=mix(tn,vec2(0.,-sl.y),L);
   float cl=bx(m,lo,hi,w)*shut*(1.-open); wall=mix(wall,sc*sl.x*(1.-.6*ln(m.x,S.x*.5,.012,w.x)),cl); tn=mix(tn,vec2(0.,-sl.y),cl); if(shut*(1.-open)>.5){lo=vec2(9.);hi=vec2(9.);}
   float cor=1.-smoothstep(.10-w.y,.10+w.y,m.y); wall=mix(wall,vec3(.62,.58,.5),cor*step(.5,hs(vec2(seed,31.)))); 
   float g1=mix(lo.y,hi.y,.36),g2=mix(lo.y,hi.y,.70);bars=max(ln(m.x,S.x*.5,.034,w.x),max(ln(m.y,g1,.013,w.y),ln(m.y,g2,.022,w.y)));
  } else if(k==2){ lo=vec2(.28,.10+.32*step(.4,hs(vec2(seed,3.))));hi=vec2(S.x-.28,S.y-.42); float alt=step(.5,fract((id.x+floor(id.y*.5))*.5)); if(par>.5)lo.x+=alt*S.x*.28; wall=mix(wall,wall*vec3(.66,.64,.62),bx(m,vec2(.0,hi.y+.06),vec2(S.x,S.y-.1),w)*.5); wall*=1.-.30*ln(m.y,0.,.02,w.y); fr=.055;bars=ln(m.x,(lo.x+hi.x)*.5,.03,w.x);dep=.24;
  } else if(k==3){ lo=vec2(.045,par>.5?.05:.95);hi=vec2(S.x-.045,S.y-.06);fr=.02;dep=.05; wall=mix(vec3(.10,.115,.13),base*.8,.30); ro=.16;me=.55;gF0=.04; 
  } else { lo=vec2(-.01,1.05);hi=vec2(S.x+.01,S.y-.55);dep=.30;fr=.035; float pj=max(ln(m.x,0.,.012,w.x),ln(m.y,.02,.012,w.y));wall*=1.-.45*pj;vec2 bo=abs(vec2(abs(m.x-S.x*.5)-S.x*.36,m.y-.5));wall*=1.-.5*(1.-smoothstep(.018,.03,length(bo)))*(1.-far);bars=ln(fract(m.x/1.4),.5,.022,w.x*.8); }
  float in0=bx(m,lo,hi,w)*(1.-below); vec2 q=m+v.xy/max(v.z,.12)*dep; float op=bx(q,lo,hi,w); float gl=bx(q,lo+fr,hi-fr,w)*in0; float rev=in0*(1.-op); 
  if(k==1||k==8)bars=max(ln(q.x,S.x*.5,.034,w.x),max(ln(q.y,mix(lo.y,hi.y,.36),.013,w.y),ln(q.y,mix(lo.y,hi.y,.70),.022,w.y))); else if(k==4)bars=ln(fract(q.x/1.4),.5,.022,w.x*.8); else if(k==2)bars=ln(q.x,(lo.x+hi.x)*.5,.03,w.x); gl*=1.-bars;
  // sun and shade inside the reveal
  if(k!=24){vec2 so=q+Ls.xy/Ls.z*dep;float sun_=bx(so,lo,hi,w+.025);gSh=mix(1.,sun_,in0*op*(k==3?0.:1.));vec2 ed=min(q-lo,hi-q);gAO*=mix(1.,.62+.38*smoothstep(0.,.30,min(ed.x,ed.y)),in0*op*(k==3?0.:1.));}
  vec3 frame=k==3?vec3(.06,.065,.07):k==2?(hs(vec2(seed,6.))>.5?vec3(.045,.05,.055):vec3(.50,.51,.50)):k==4?vec3(.07,.075,.08):vec3(.60,.60,.56); if((k==1||k==8)&&hs(vec2(seed,5.))>.55)frame=hs(vec2(seed,7.))>.5?vec3(.15,.075,.04):vec3(.05,.12,.09);
  frame*=.80+.28*smoothstep(0.,.05,min(min(q.x-lo.x,hi.x-q.x),min(q.y-lo.y,hi.y-q.y)));
  vec3 revc=(k==1||k==8)?vec3(.60,.56,.49):wall*.92; float top_=step(hi.y,q.y),bot_=step(q.y,lo.y); base=mix(wall,frame,in0); base=mix(base,revc*mix(.72,1.,bot_)*mix(1.,.42,top_),rev); if(rev>.5)gSh=mix(gSh,bot_*.8+.1,.8);
  if(k==24){gl=fn.a*(1.-below);in0=gl;rev=0.;op=1.;base=wall;}
  float rl=lit; vec3 rc; float rk=hs(bid+5.); if(far<.98){ 
   if(k==3){float gx=floor(c.x/4.);vec2 rid=vec2(gx,id.y)+seed*vec2(7.3,3.1);rl=step(.56,hs(rid+13.))*uNight*(.25+.75*hs(rid+5.));rc=pano(hs(rid+2.)<.6?20.:6.,vec2(mod(c.x,4.)*S.x,m.y),v,vec3(S.x*4.,S.y,8.),fw,dist,step(.5,hs(rid)))*vec3(.92,.98,1.);}
   else if(k==4){float gx=floor(c.x*.5);vec2 rid=vec2(gx,id.y)+seed*vec2(7.3,3.1);rl=step(.52,hs(rid+13.))*uNight*(.35+.65*hs(rid+5.));rc=pano(hs(rid+2.)<.45?20.:hs(rid+2.)<.75?6.:8.,vec2(mod(c.x,2.)*S.x,m.y),v,vec3(S.x*2.,S.y,7.),fw,dist,step(.5,hs(rid)));}
   else rc=pano(12.+floor(rk*7.99),vec2(m.x-S.x*.5+2.1,m.y+.05),v,vec3(4.2,max(S.y-.2,2.75),4.6),fw,dist,step(.5,h4)); } else rc=vec3(.16,.13,.10);
  rc=mix(rc,vec3(.20,.165,.13),far); rc*=rl*lampc(h2)*2.1+vec3(.42,.44,.47)*uAmb*.62;
  // curtains, sheers, roller and venetian blinds just inside the glass
  if(k!=3){ vec2 cq=m+v.xy/max(v.z,.2)*(dep+.10); vec2 cu=(cq-lo)/(hi-lo); float ty=h4; vec3 cc=mix(vec3(.72,.69,.62),mix(vec3(.50,.36,.26),vec3(.36,.44,.50),step(.5,rk)),step(.72,h2)); float cv=0.,sh=1.; vec3 lt=rl*lampc(h2)*.95+vec3(.40,.42,.45)*uAmb*.55;
   if(k==4){ float dr=step(.35,ty)*(.10+.75*fract(ty*9.7));cv=step(1.-dr,cu.y);float fl_=fract(cq.y*16.);sh=mix(.70+.30*smoothstep(.1,.6,fl_),.88,clamp(w.y*22.,0.,1.));cc=vec3(.66,.66,.63); }
   else if(ty<.34){ float wd=.14+.20*fract(ty*13.1);float ex=abs(cu.x-.5);cv=smoothstep(.5-wd-.02,.5-wd+.02,ex+.03*sin(cu.y*5.+h2*9.));float fo=sin(cq.x*52.+2.*sin(cq.y*1.7+h*20.));sh=mix(.72+.28*fo,.86,clamp(w.x*24.,0.,1.)); }
   else if(ty<.60){ cv=.80;float fo=sin(cq.x*64.+1.5*sin(cq.y*2.3+h*20.));sh=mix(.86+.14*fo,.92,clamp(w.x*28.,0.,1.));cc=vec3(.80,.79,.75); }
   else if(ty<.78){ cv=step(1.-(.25+.65*fract(ty*17.3)),cu.y);sh=.92-.18*smoothstep(.9,1.,cu.y); }
   rc=mix(rc,cc*sh*lt,cv*(1.-far*.3)); }
  float F=.10+.90*pow(1.-max(v.z,0.),5.); em+=rc*gl*(1.-F)*.92; 
  vec3 tint=k==3?mix(vec3(.22,.33,.38),mix(vec3(.40,.34,.26),vec3(.24,.28,.38),step(.66,hs(vec2(seed,2.)))),step(.33,hs(vec2(seed,2.)))):vec3(.012,.014,.015); 
  base=mix(base,tint,gl); ro=mix(ro,k==3?.05:.045,gl); ro=mix(ro,.42,in0*op*(1.-gl)*(k==3?0.:1.)); me=mix(me,k==3?.80:.0,gl); float mir_=k==24?smoothstep(.035,.05,FROU[fl_i].y):0.; gF0=mix(gF0*(1.-in0),mix(.07,.34,mir_),gl); base=mix(base,mix(vec3(.030,.050,.062),vec3(.045,.050,.055),step(.5,hs(vec2(seed,8.)))),gl*mir_); em*=1.-gl*mir_*(1.-uNight)*.72;
  nd+=(vec2(hs(bid+2.),hs(bid+4.))-.5)*gl*(k==3?.030:.035)+gl*(nf.rg-.5)*.010*(k==3?1.:1.6); 
  if((k==1||k==8)&&hi.y<5.&&tall>.5&&fw>.03){float rl2=bx(m,vec2(lo.x-.12,.05),vec2(hi.x+.12,1.02),w);base=mix(base,vec3(.03),rl2*.35*(1.-below));em*=1.-rl2*.35;}
  nd+=tn*(1.-in0)*.9; if(below>.5){Mt st=mt(5,wq,2.2);base=st.c*.92*(1.-dirt);nd=st.n;ro=st.r;gF0=0.;}
 } else if(k==7){ // shopfront: par is the room behind it
  vec3 fc=pick(hs(vec2(seed,41.))); float un=floor(c.x*.5); float door=step(.62,hs(vec2(id.x,seed+3.)))*step(.5,c.x); vec2 lo=vec2(.20,mix(.46,.05,door)),hi=vec2(S.x-.20,S.y-1.12); float dep=mix(.12,.55,door); vec2 q=m+v.xy/max(v.z,.12)*dep; float in0=bx(m,lo,hi,w)*step(0.,c.y),op=bx(q,lo,hi,w); float tl=hi.y-.52; float gl=bx(q,lo+.055,hi-.055,w)*in0*(1.-ln(q.y,tl,.03,w.y)); if(door>.5){gl*=1.-ln(q.x,S.x*.5,.05,w.x);gl*=1.-bx(q,vec2(0.,0.),vec2(S.x,.32),w);} else gl*=1.-ln(q.x,S.x*.5,.022,w.x)*step(3.2,S.x);
  float cls=step(hs(vec2(un,seed+8.)),mix(.06,.42,uNight)); float lit=mix(.80*uAmb,1.02,uNight)*(1.-cls)+.08*uNight; 
  vec3 r=mix(pano(par,vec2(mod(c.x,2.)*S.x,m.y),v,vec3(S.x*2.,S.y-.55,8.5),fw,dist,0.),vec3(.22,.18,.14),far); r*=lit*mix(vec3(1.),vec3(1.10,.96,.80),uNight); 
  float F=.09+.91*pow(1.-max(v.z,0.),5.); em+=r*gl*(1.-F)*.9; {vec2 so=q+Ls.xy/Ls.z*dep;gSh=mix(1.,bx(so,lo,hi,w+.03),in0*op);vec2 ed=min(q-lo,hi-q);gAO*=mix(1.,.55+.45*smoothstep(0.,.35,min(ed.x,ed.y)),in0);}
  Mt pm=mt(3,wq,2.4); vec3 pil=mix(vec3(.58,.54,.47),base,.35)*pm.c*2.1*(1.-dirt); float fz=max(in0,bx(m,vec2(.10,S.y-1.06),vec2(S.x-.10,S.y-.14),w)); base=mix(pil,fc,fz); 
  float pn=(1.-in0)*bx(m,vec2(.26,.08),vec2(S.x-.26,.40),w)*(1.-door); base=mix(base,fc*.9,(1.-in0)*step(m.y,lo.y)*(1.-door)); base*=1.-.35*pn*(1.-bx(m,vec2(.30,.12),vec2(S.x-.30,.36),w)); nd+=pm.n*(1.-fz)*.6; ro=mix(.7,.36,fz); base=mix(base,vec3(.012),gl); ro=mix(ro,.035,gl); gF0=.07*gl; nd+=gl*(nf.rg-.5)*.012;
  if(cls>.5){float cs=in0*step(q.y,hi.y);vec2 sl=slats(m.y,9.,w.y);vec3 st=vec3(.34,.35,.35)*sl.x*(.85+.3*nz.r);base=mix(base,st,cs);em*=1.-cs;ro=mix(ro,.5,cs);me=mix(me,.5,cs);nd=mix(nd,vec2(0.,-sl.y*.8),cs);gF0*=1.-cs;}
  if(c.y<0.){Mt st=mt(5,wq,2.2);base=st.c*.9;nd=st.n;em=vec3(0.);ro=st.r;gF0=0.;gSh=1.;}
 } else if(k==25){ // photographed shopfront with depth behind the glass
  vec2 uq=vec2(fract(c.x*.5),1.-clamp(c.y,0.,1.)),gx_=dFdx(vec2(c.x*.5,-c.y)),gy_=dFdy(vec2(c.x*.5,-c.y)); float lo_=uq.x; vec2 iv=vec2(.5/S.x,-1./S.y); float gz=smoothstep(.10,.62,v.z); vec2 p2=v.xy/max(v.z,.34)*mix(.08,.74,gz)*iv; float nr=1.-smoothstep(26.,60.,dist); vec2 u2=uq;
  if(nr>.01){ p2*=nr; float h0=0.,z0=0.,z1=1.,d0=0.,d1=1.; bool hit=false; for(int i=1;i<=PSTEPS;i++){float z_=float(i)/float(PSTEPS);float d_=textureGrad(uSh,vec3(clamp(uq+p2*z_,vec2(.006),vec2(.994)),par),gx_,gy_).a; if(d_<=z_){z1=z_;d1=d_;hit=true;break;} z0=z_;d0=d_;} if(hit){float a_=d0-z0,b_=z1-d1; h0=mix(z0,z1,clamp(a_/max(a_+b_,1e-3),0.,1.));}else h0=1.; u2=uq+p2*h0; }
  vec4 t=textureGrad(uSh,vec3(clamp(u2,vec2(.006),vec2(.994)),par),gx_,gy_); vec4 t0=textureGrad(uSh,vec3(uq,par),gx_,gy_); float un=floor(c.x*.5); float in_=smoothstep(.10,.22,t0.a); float cls=step(hs(vec2(un,seed+8.)),uNight*.30)*step(.12,uNight); base=t.rgb*(1.-dirt*.5*(1.-in_)); float lit=(.55*uAmb+1.35*uNight)*(1.-cls)+.06; vec3 warm=mix(vec3(1.),vec3(1.10,.93,.74),uNight); em+=t.rgb*in_*lit*warm*(.55+.9*smoothstep(.25,.8,dot(t.rgb,vec3(.33)))); float F=.06+.94*pow(1.-max(v.z,0.),5.); em*=1.-F*in_; base=mix(base,base*.18,in_); ro=mix(.58,.05,in_); gF0=mix(.02,.06,in_); gAO*=mix(1.,.8,in_); nd+=(nf.rg-.5)*.010*in_; float lb_=dot(t0.rgb,vec3(.33)); if(nr>.01){float e_=textureGrad(uSh,vec3(uq+vec2(.0022,0.),par),gx_,gy_).g-t0.g,f_=textureGrad(uSh,vec3(uq+vec2(0.,.004),par),gx_,gy_).g-t0.g;nd+=vec2(-e_,f_)*1.6*(1.-in_)*nr;}
  if(c.y<0.){Mt st=mt(5,wq,2.2);base=st.c*.9;nd=st.n;em=vec3(0.);ro=st.r;gF0=0.;}
 } else if(k==27){ float t_=uTime/7.5+seed,fa=fract(t_); vec2 u=clamp(vFac.xy,.002,.998); float A_=mod(floor(t_),8.),wp=smoothstep(.90,1.,fa); float n_=mod(A_+step(u.x,wp)*step(.90,fa),8.); vec2 cl=vec2(mod(n_,4.),floor(n_/4.)); vec2 cr=vec2(u.x,.22+u.y*.56); float H_=3328.; vec2 tu=vec2((cl.x+.004+cr.x*.992)*.25,1.-(1024.+cl.y*512.+(1.-cr.y)*512.)/H_); vec3 s=texture2D(uSign,tu,-.5).rgb; vec2 px=vFac.xy*vFac.zw/.045; float dn=1.-smoothstep(.18,.5,max(fwidth(px.x),fwidth(px.y))); vec2 dq=abs(fract(px)-.5); s*=mix(1.,.55+.75*(1.-smoothstep(.30,.46,max(dq.x,dq.y))),dn); base=s*.04; em+=s*s*mix(1.9,2.6,uNight)*(1.-.5*wp*step(.90,fa)*smoothstep(.04,.0,abs(u.x-wp))); ro=.25; gF0=.03;
 } else if(k==26){ float l_=texture2D(uSign,vFac.xy).g; if(l_<.5)discard; ro=.34; me=.55; em+=base*uNight*par*.0016; gF0=.05;
 } else if(k==21){ vec2 q=vFac.xy*S; vec2 sl=slats(q.y,11.,w.y); float ed=1.-bx(q,vec2(.05),S-.05,w); float rl_=1.-smoothstep(.03,.04,abs(q.y-S.y*.5)); float fr=max(ed,rl_); base*=mix(sl.x,1.,fr)*(.88+.2*nf.g); nd=vec2(0.,-sl.y)*(1.-fr); ro=.55; gF0=.01;
 } else if(k==22){ // panelled street door under a fanlight
  vec2 q=vFac.xy*S; float gy=S.y-.62; vec2 pc=vec2(abs(q.x-S.x*.5),q.y); float hw=S.x*.5; float lf=ln(q.x,S.x*.5,.008,w.x); vec2 pq=vec2(pc.x-hw*.52,mod(pc.y-.16,gy*.33)-gy*.15); vec2 ph=vec2(hw*.34,gy*.125); float d_=max(abs(pq.x)-ph.x,abs(pq.y)-ph.y); float gr=1.-smoothstep(.0,.028,abs(d_)); base*=(1.-.55*gr)*(1.-.7*lf)*(.85+.25*nf.g); nd=vec2(sign(pq.x)*step(ph.x-.03,abs(pq.x))*sign(q.x-S.x*.5),sign(pq.y)*step(ph.y-.03,abs(pq.y)))*gr*.5;
  float fl=bx(q,vec2(.10,gy+.08),vec2(S.x-.10,S.y-.08),w); float an=atan(q.y-gy-.05,q.x-S.x*.5); fl*=1.-ln(fract(an*1.592),.5,.06,.05); vec3 r=pano(12.,vec2(q.x+1.,q.y),v,vec3(4.,3.4,6.),fw,dist,0.); em+=r*fl*(uNight*1.4*step(.4,hs(vec2(seed,3.)))+.22*uAmb); base=mix(base,vec3(.012),fl); ro=mix(.38,.05,fl); gF0=mix(.02,.07,fl); float kn=1.-smoothstep(.028,.036,length(vec2(pc.x-.10,q.y-1.05)));base=mix(base,vec3(.55,.40,.16),kn);me=kn*.9;ro=mix(ro,.25,kn);
 } else if(k==23){ vec2 q=(vFac.xy-.5)*S; float r=length(q-vec2(-S.x*.12,0.));float R_=S.y*.40;float in_=1.-smoothstep(R_-w.x,R_+w.x,r);float gr=mix(step(.45,fract(r*22.)),.55,clamp(w.x*30.,0.,1.));base*=mix(1.,.16+.5*gr,in_)*(.86+.2*nf.g);float lv=bx(q,vec2(S.x*.30,-S.y*.38),vec2(S.x*.46,S.y*.38),w);base*=1.-.5*lv*step(.5,fract(q.y*20.));ro=.5;
 } else if(k==5){ // warehouse
  float br=step(.5,par); vec2 p=vec2(c.x*S.x,c.y*S.y); if(br>.5){Mt bm=mt(18,wq,1.7);base*=bm.c*2.1;nd+=bm.n;ro=bm.r*.6+.4;}else{Mt cm=mt(14,wq,2.6);base*=cm.c*2.;nd+=cm.n*1.6;ro=.55;me=.2;} base*=1.-dirt*1.4;base=mix(base,vec3(.28,.13,.06),smoothstep(.72,.92,nz.g)*.5); 
  if(c.y<0.){Mt st=mt(2,wq,3.6);base=st.c*.8;nd=st.n;} vec2 dm=vec2(mod(p.x,11.),p.y);float d=bx(dm,vec2(3.2,0.),vec2(7.8,4.2),vec2(.03));vec3 dc=pick(hs(vec2(floor(p.x/11.),seed)))*1.3;base=mix(base,dc*(.82+.18*step(.12,fract(p.y*3.2))),d);base=mix(base,vec3(.8,.66,.08),d*step(p.y,.35)*step(.5,fract((p.x+p.y)*1.4))); float hi=bx(vec2(mod(p.x,3.6),p.y),vec2(.5,S.y-1.7),vec2(3.1,S.y-.6),vec2(.03))*step(6.,S.y);base=mix(base,vec3(.05),hi);ro=mix(ro,.12,hi);em+=hi*vec3(.9,.75,.45)*uNight*.45*step(.4,hs(vec2(floor(p.x/3.6),seed)));
 } else if(k==6){ // terracotta tiles: x along the eave, y up the slope (metres)
  Mt rt=mt2(6,vec2(vFac.x,-vFac.y),2.7); if(vCol.r>vCol.b*1.6)base=rt.c*mix(vec3(1.),vCol.rgb*2.6,.35)*(.86+.3*nz.r); else {rt=mt(14,vec2(vFac.x,-vFac.y),2.6);base*=rt.c*2.;} base=mix(base,vec3(.17,.17,.10),smoothstep(.55,.9,nz.g)*.40); nd+=rt.n*1.25; ro=clamp(rt.r+.25,.5,1.);
 } else if(k==16){ // shipping container
  float p=vFac.x;float fa=1.-clamp(fwidth(p)*5.,0.,1.);float s=sin(p*22.);Mt cm=mt(14,vec2(p*.13,-vFac.y),2.6);nd.x+=clamp(cos(p*22.)*1.4,-.6,.6)*fa;base*=cm.c*2.*(1.-.18*fa*smoothstep(-.2,.6,s));base*=1.-dirt*.8;base=mix(base,vec3(.25,.11,.05)*(.6+nf.g),smoothstep(.66,.9,nz.g+.12*nf.r)*.7);ro=.55;me=.15;base=mix(base,vec3(.85),bx(vFac.xy,vec2(.6,1.7),vec2(2.4,2.1),vec2(.02))*step(.5,hs(vec2(seed,3.)))*step(.4,nf.g)*.8);
 } else if(k==14){em+=base*par*.1*mix(1.,uNight,vSty.w/255.);base*=.3;ro=.4;
 } else if(k==15){vec4 s=texture2D(uSign,vFac.xy);base=s.rgb;em+=s.rgb*mix(.02,1.7,uNight)*par*.1*mix(1.,.24,smoothstep(.12,.55,dot(s.rgb,vec3(.3,.6,.1))));ro=.45;
 } else if(k==20){ float w=fwidth(vFac.x),y=vFac.y,h=vFac.y; float bar=ln(fract(vFac.x/.115),.5,.085,w*6.); float rl_=max(smoothstep(.94,.955,y),ln(y,.10,.022,.01)); float cov=max(rl_,mix(bar,.22,clamp(w*9.-.2,0.,1.))); if(cov<.2+.6*ign(gl_FragCoord.xy)*step(.02,w)+.3*step(w,.02))discard; ro=.5;me=.4;
 } else if(k==18){float s=step(.5,fract(vFac.x));base=mix(base,vec3(.86,.82,.74),s);base*=.85+.2*nf.b;ro=.8;em+=base*uNight*.12;
 } else {ro=par/255.;me=step(127.,vSty.w);int L=int(mod(vSty.w,128.)+.5);if(L>0){vec2 pq=abs(N.y)>.6?vWP.xz:wq;Mt q=mt(L-1,pq,L==16?1.9:L==3?3.6:2.6);if(L==3)q.c=mix(vec3(.5),q.c,.5);base*=L==16||L==6?q.c*1.6:q.c*2.;nd+=q.n;ro=mix(ro,q.r,.7);}else base*=.92+.16*nf.g;base*=1.-dirt*(k==19?.15:.6);if(k==19)em+=base*vec3(1.,.90,.74)*.30*gAO;}
 float wt=uWet*step(.35,N.y); ro=mix(ro,ro*.35,wt); base*=1.-.35*wt; 
 diffuseColor.rgb=base; roughnessFactor=ro; metalnessFactor=me; totalEmissiveRadiance+=em;
 if(dot(nd,nd)>0.){vec3 U_=abs(N.y)>.6?vec3(0.,0.,-1.):vec3(0.,1.,0.),T_=abs(N.y)>.6?vec3(1.,0.,0.):T;normal=normalize((viewMatrix*vec4(N+T_*nd.x+U_*nd.y,0.)).xyz);} }
`;
// photo wall sheets: where the windows sit, the wall's own colour, and how shiny it is
export const FAC = { n: 1, win: [[.3, .2, .7, .8]], tint: [[.5, .5, .5, 0]], rough: [[.85, 0]], shops: 1, names: [], shopNames: [] };
const FW = () => { const v = (a, n) => `vec${n}(${a.map(x => (+x).toFixed(4)).join(',')})`; return `const vec4 FWIN[${FAC.n}]=vec4[${FAC.n}](${FAC.win.map(a => v(a, 4)).join(',')});const vec4 FPNT[${FAC.n}]=vec4[${FAC.n}](${FAC.tint.map(a => v(a, 4)).join(',')});const vec2 FROU[${FAC.n}]=vec2[${FAC.n}](${FAC.rough.map(a => v(a, 2)).join(',')});`; };
export const wallMat = () => patch(new THREE.MeshStandardMaterial({ side: THREE.FrontSide }), { key: 'wall', probe: 1, flatSty: 1, phys: 'if(gF0>.001){material.specularColor=vec3(gF0);material.specularColorBlended=mix(material.specularColor,diffuseColor.rgb,metalnessFactor);}', vert: ATTR_V, vmain: ATTR_M, frag: WALL_F.replace('//FWIN', FW()), main: WALL_MAIN });

// ------------------------------------------------------------------ ground
const GROUND_F = /* glsl */`
varying vec4 vCol,vFac,vSty; varying vec3 vN0;
vec4 nzT(vec2 p){return texture2D(uNoise,p);}
float gRef=0.;
`;
const GROUND_MAIN = /* glsl */`
{ int k=int(vSty.x+.5); vec3 N=normalize(vN0); vec2 P=vWP.xz; vec4 a=nzT(P*.011),b=nzT(P*.083+.3),d=nzT(P*.9),A=k==20?nzT(P*.0021+.6):vec4(.5); vec3 base=vCol.rgb; gAO=vCol.a; float ro=.92; vec2 nd=vec2(0.); float dist=length(vWP-cameraPosition); float pud=0.; vec3 em=vec3(0.);
 if(k==9||k==12||k==13||k==24){ float ty=vFac.w; bool cob=(k==9&&ty>1.5&&ty<2.5)||(k==12&&ty>.5)||(k==13&&abs(vSty.z)>.5);
  Mt q; if(cob){q=mt2(8,P,1.9);q.c*=vec3(.62,.61,.60)*(.8+.4*a.r);} else {q=mt2(0,P,2.0);float ck=smoothstep(.52,.68,a.g+.22*b.r-.08);
#ifndef LOWQ
   if(ck>.01)q=mixm(q,mt(1,P,3.2),ck);
#endif
   q.c*=mix(vec3(.395,.388,.376),vec3(.560,.542,.510),a.r); { float av=dot(q.c,vec3(.333)); q.c=mix(vec3(mix(.118,.150,a.r)),q.c*(.9+.2*b.r),clamp(.46+.10*av,0.,1.)); q.n*=.26; q.r=mix(.88,q.r,.35); }
   vec2 pc=P/vec2(9.,5.2),pi_=floor(pc),pf=(fract(pc)-.5)*vec2(9.,5.2); float ph=hs(pi_+3.); vec2 pz=vec2(1.1+1.9*hs(pi_+9.),.7+1.0*hs(pi_+21.)); vec2 pe=abs(pf)-pz; float pd=max(pe.x,pe.y)+.05*(d.r-.5),pw=fwidth(pf.x)+.008; float pa=step(.80,ph)*(1.-smoothstep(-pw,pw,pd)); q.c=mix(q.c,q.c*mix(.66,.80,hs(pi_+5.)),pa); q.r=mix(q.r,.80,pa); float tar=step(.80,ph)*(1.-smoothstep(.02,.02+pw*1.5,abs(pd)))*clamp(.06/pw,0.,1.);
   float cz=abs(b.b-.5),cw=fwidth(b.b)*.9; tar=max(tar,(1.-smoothstep(.004,.008+cw,cz))*smoothstep(.50,.62,a.g)*clamp(.012/max(cw,.001),0.,1.)); q.c=mix(q.c,vec3(.030,.030,.033),tar*.85); q.r=mix(q.r,.50,tar); q.n*=1.-.7*tar; }
  base=q.c; ro=clamp(q.r*.55+.42,.3,1.); nd=q.n*(cob?.95:.8)*mix(1.,.25,smoothstep(12.,70.,dist));
  float wear=.40+.60*smoothstep(.22,.55,q.c.r*1.9+b.g*.55); vec3 wh=vec3(.60,.60,.56)*wear;
  if(k==9){ float s=vFac.x,t=vFac.y,hw=vFac.z; vec2 w=vec2(fwidth(s),fwidth(t))*.7+.004; float L=0.; float at=abs(t);
   if(ty<.5){ L=ln(t,0.,.06,w.y)*mix(step(fract(s/6.),.5),.5,clamp(w.x*.3,0.,1.)); float pk=ln(at,3.85,.05,w.y); float tk=ln(fract(s/6.2)*6.2,3.1,.05,w.x)*step(3.85,at); L=max(L,max(pk,tk)*.8); float lc=exp(-pow((at-1.9)/.42,2.)*2.),wt=exp(-pow((abs(at-1.9)-.78)/.24,2.)*2.); if(!cob){base*=(1.-.26*lc*(.4+a.b))*(1.-.12*wt); ro-=.13*wt+.05*lc;} }
   else if(ty<1.5){ L=ln(at,.16,.055,w.y); L=max(L,ln(at,3.9,.06,w.y)*mix(step(fract(s/9.),.42),.42,clamp(w.x*.2,0.,1.))); L=max(L,ln(at,7.5,.07,w.y)); float c2=abs(at-2.2)<abs(at-5.6)?at-2.2:at-5.6,lc=exp(-pow(c2/.42,2.)*2.),wt=exp(-pow((abs(c2)-.78)/.24,2.)*2.); if(!cob){base*=(1.-.26*lc*(.4+a.b))*(1.-.12*wt); ro-=.13*wt+.05*lc;} }
   else if(ty>2.5){ float cut=vSty.y; L=ln(t,0.,.06,w.y)*(abs(cut-1.)<.5?1.:mix(step(fract(s/9.),.38),.38,clamp(w.x*.2,0.,1.))); L=max(L,ln(at,4.35,.06,w.y)); float lc=exp(-pow((at-2.2)/.45,2.)*2.),wt=exp(-pow((abs(at-2.2)-.78)/.24,2.)*2.); base*=(1.-.18*lc*(.5+a.b))*(1.-.12*wt); ro-=.10*wt; float ed=smoothstep(4.7,5.6,at+.5*b.r); if(ed>.0&&cut<1.5){Mt g=mt(10,P,3.0);base=mix(base,g.c*vec3(.62,.56,.46),ed);nd=mix(nd,g.n,ed);ro=mix(ro,.95,ed);L*=1.-ed;} }
   base=mix(base,wh,L); ro=mix(ro,.55,L*.5); nd*=1.-L*.5; if(ty<2.5){float gut=smoothstep(hw-.55,hw,at); base*=1.-.40*gut*(.6+.6*b.r);} 
   if(!cob){vec2 mh=vec2(s-floor(s/37.)*37.-18.,t-1.1); float r=length(mh); float ir=1.-smoothstep(.34,.36,r); if(ty<2.5){base=mix(base,vec3(.075)*(.7+.6*step(.5,fract(r*14.))),ir); ro=mix(ro,.42,ir);}} }
  if(k==13){ float s=vFac.x,t=vFac.y; vec2 w=vec2(fwidth(s),fwidth(t))*.7+.004; float z=bx(vec2(s,0.),vec2(1.0,-1.),vec2(3.6,1.),vec2(w.x,.01))*mix(step(.5,fract(t/1.05+.25)),.5,clamp(w.y*1.2-.15,0.,1.)); float st=ln(s,4.45,.16,w.x)*step(0.,t*vFac.w)*step(.1,abs(t)); base=mix(base,wh,max(z,st)*step(abs(t),vFac.z-.5)*(cob?.7:1.)); }
  if(k==24){ vec2 q2=vFac.xy; float at=abs(q2.y); vec2 w=fwidth(q2)*.7+.01; float L=ln(q2.y,0.,.45,w.y)*step(fract(q2.x/60.),.5); L=max(L,ln(at,18.6,.35,w.y)); L=max(L,step(vFac.z-26.,abs(q2.x))*step(abs(q2.x),vFac.z-4.)*step(.5,fract(at/3.6))*step(at,17.)); L=max(L,step(vFac.z-88.,abs(q2.x))*step(abs(q2.x),vFac.z-46.)*ln(at,6.,1.6,w.y)); base=mix(base,vec3(.62)*wear,L); base*=1.-.35*exp(-at*at*.05)*smoothstep(0.,.4,b.r); }
  pud=smoothstep(.50,.60,a.b+.22*b.b)*uWet; 
 } else if(k==10||k==17||k==22){ vec2 q=vFac.xy; vec2 cs=floor(P/.105+.5)*.105; vec2 dq=k==17?vec2(0.):vec2(0.); float jt=hs(floor(P/.105)); float pat=0.; vec2 w=fwidth(q)*.7+.002; vec2 jq=q+(vec2(jt,hs(floor(P/.105)+5.))-.5)*.05*(1.-clamp(w.y*8.,0.,1.));
  Mt sm=mt(7,P,1.05); 
  if(k==17){ float y=jq.y+.62*sin(jq.x*1.05)+.10*sin(jq.x*2.1); float per=1.9; float t=abs(fract(y/per)-.5)*per; pat=1.-smoothstep(.44-w.y*1.6,.44+w.y*1.6,t); pat=mix(pat,.46,clamp(w.y*.9-.15,0.,1.)); }
  else { float e=vFac.z; pat=ln(jq.y+e-q.y,.55,.09,w.x)+ln(jq.y+e-q.y,3.35,.09,w.x); float md=vSty.z; if(md>1.5){vec2 g=vec2(q.x/2.4,e-1.95);vec2 r=vec2(abs(fract(g.x)-.5)*2.4,abs(g.y));pat=max(pat,(1.-smoothstep(.62-w.x,.62+w.x,r.x+r.y))*smoothstep(.28,.32,r.x+r.y));} else if(md>.5){float y=e-1.95+.45*sin(q.x*1.5);pat=max(pat,1.-smoothstep(.20-w.x,.20+w.x,abs(y)));} if(k==22)pat=vFac.w; }
  if(k==22){ if(N.y>.6){ // large granite slabs in two greys, laid in running bond
    vec2 gs=vec2(1.2,.6),gp=q/gs; float rw=floor(gp.y); gp.x+=mod(rw,2.)*.5; vec2 gi=floor(gp),gf=(fract(gp)-.5)*gs; vec2 gw=fwidth(q)*.75+.0015; float ha=hs(gi),hb=hs(gi+17.); float jn=max(smoothstep(gs.x*.5-.006-gw.x,gs.x*.5-.006+gw.x,abs(gf.x)),smoothstep(gs.y*.5-.006-gw.y,gs.y*.5-.006+gw.y,abs(gf.y)))*clamp(.02/max(gw.x,gw.y),0.,1.); float band=step(mod(rw,14.),1.5);
    sm=mt2(2,P+gi*.37,2.4); base=mix(vec3(.5),sm.c,.45)*mix(vec3(.66,.65,.62),vec3(.30,.31,.33),band)*(.86+.24*ha)*(.93+.14*b.r); base*=1.-.55*jn; base*=1.-.16*smoothstep(.55,.85,a.g); nd=sm.n*.35+(vec2(ha,hb)-.5)*.018; ro=mix(.50,.72,hb); }
   else {sm=mt(2,vec2(q.x,P.y*.0+vWP.y*3.),2.6);base=sm.c*vec3(.86,.83,.77);nd=vec2(0.);ro=.85;} }
  else {vec3 lt=vec3(.98,.93,.85),dk=vec3(.24,.24,.25);base=sm.c*mix(lt,dk,clamp(pat,0.,1.))*(.86+.26*a.r)*(.90+.2*jt); base*=1.-.32*smoothstep(.55,.85,b.r)*(.5+.5*a.b); nd=sm.n*1.15; ro=clamp(sm.r*.7+.25,.25,1.);} pud=smoothstep(.62,.70,a.b+.22*b.b)*uWet*.8; 
 } else if(k==11||k==21){ Mt g=mtF(9,P,2.4,dist); g.c*=mix(vec3(.52,.68,.36),vec3(.92,.90,.52),a.r*.7+.3*b.g*b.r)*(.80+.34*b.r); float dt=k==21?0.:smoothstep(.60,.80,b.b*.55+a.g*.55); Mt e=mt(10,P,3.0); e.c*=vec3(.80,.70,.56); g=mixm(g,e,dt*.85); base=g.c; nd=g.n*1.3; ro=.93;
   if(k==21){ vec2 q=vFac.xy,h2=vFac.zw; vec2 w=fwidth(q)*.7+.01; base*=mix(vec3(.80,.95,.75),vec3(1.0,1.12,.85),step(.5,fract(q.x/11.))); vec2 ab=abs(q); float L=max(ln(ab.x,h2.x-3.,.07,w.x)*step(ab.y,h2.y-3.),ln(ab.y,h2.y-3.,.07,w.y)*step(ab.x,h2.x-3.)); L=max(L,ln(q.x,0.,.07,w.x)*step(ab.y,h2.y-3.)); L=max(L,ln(length(q),7.,.07,w.x)); L=max(L,ln(ab.x,h2.x-14.,.07,w.x)*step(ab.y,14.)); L=max(L,ln(ab.y,14.,.07,w.y)*step(h2.x-14.,ab.x)*step(ab.x,h2.x-3.)); base=mix(base,vec3(.72),L*.8); }
 } else if(k==20){ float sl=1.-N.y; vec4 E=nzT(P*.00071+.21); float nn=b.r*.5+a.g*.6; float farm=smoothstep(.10,.03,sl)*smoothstep(.55,.62,A.r)*vCol.r; float hi_=smoothstep(60.,240.,vWP.y);
   float dry=clamp(smoothstep(.34,.66,a.r*.42+A.g*.44+E.r*.24)+hi_*.28,0.,1.); Mt g=mtF(9,P,2.6,dist),f=mtF(16,P,11.,dist),e=mtF(10,P,3.2,dist);
   vec3 gc=g.c*mix(vec3(.56,.70,.40),vec3(1.16,.98,.56),dry); vec3 fc=f.c*mix(vec3(.60,.74,.40),vec3(.98,.84,.52),dry); Mt G=mixm(Mt(gc,g.n,.95),Mt(fc,f.n,.95),.34+.26*b.g);
   G.c*=mix(.72,1.16,smoothstep(.25,.75,b.r*.55+a.b*.45)); G=mixm(G,Mt(e.c*vec3(.80,.68,.50),e.n,.95),smoothstep(.60,.80,b.b*.45+a.b*.45+hi_*.10+sl*.5)*.85);
   float mq=smoothstep(.50,.62,A.b*.55+a.r*.45+.08*d.r)*smoothstep(.02,.10,sl+hi_*.1)*(1.-farm); G.c=mix(G.c,G.c*vec3(.34,.46,.30)*(.7+.9*d.g),mq*.85*smoothstep(40.,130.,dist));
   if(farm>.01){vec2 cell=floor(P/vec2(74.,58.)+A.rg*2.);float h=hs(cell);float an=h*3.14;vec2 dr=vec2(cos(an),sin(an));float r=dot(P,dr)+.35*(b.r-.5);float ph=abs(fract(r/2.6)-.5)*2.;float vis=1.-clamp(fwidth(r)*.7,0.,1.);float rw=smoothstep(.42,.70,ph+.18*(d.a-.5));vec3 crop=h<.4?vec3(.30,.28,.09):h<.7?vec3(.15,.23,.05):vec3(.44,.34,.14);vec3 soil=e.c*mix(vec3(.62,.44,.30),vec3(.46,.33,.24),b.g)*(.75+.5*d.r);G.c=mix(G.c,mix(soil,crop*g.c*5.2*(.7+.6*d.a),mix(.55,rw,vis)),farm*.92);G.n=mix(G.n,mix(e.n*1.3,g.n,rw)+dr*vec2(1.,-1.)*sign(fract(r/2.6)-.5)*.34*vis*(1.-rw)*smoothstep(.05,.4,ph),farm);}
   vec3 an3=abs(N);vec2 ru=an3.x>an3.z?vec2(P.y,-vWP.y):vec2(P.x,-vWP.y);vec2 rs_=vec2(ru.y+ru.x*.18+3.*a.r,ru.x);Mt r1=mtF(20,rs_,8.,dist),r2=mtF(12,mix(P,ru,step(.35,sl)),5.,dist);r1.n=vec2(r1.n.y,r1.n.x);Mt R=mixm(r1,r2,smoothstep(.40,.62,A.b*.6+a.r*.4));R.n*=1.7;float str=nzT(vec2(ru.x*.0021,vWP.y*.031+a.r*.2)).g;R.c=mix(R.c*vec3(.86,.80,.70),R.c*vec3(.62,.60,.57),str)*(.55+.80*nzT(vec2(ru.x*.013,ru.y*.022)).r);
   float rk=smoothstep(.17,.28,sl+nn*.12-.07+(d.r-.5)*.06+(b.g-.5)*.10);rk=max(rk,smoothstep(.07,.16,sl)*smoothstep(7.,4.5,vWP.y));G=mixm(G,R,rk);float sm=vSty.z>.5?smoothstep(4.6,3.1,vWP.y+nn*.7):smoothstep(2.6,1.6,vWP.y+nn*.8);sm*=smoothstep(.17,.07,sl);Mt S=mt2(11,P,2.6);S.c*=vec3(1.10,1.05,.98)*(.86+.28*a.r);S.n*=.7;G=mixm(G,S,sm*(1.-rk)); base=G.c; ro=G.r; nd=G.n*1.2*mix(1.,.55,smoothstep(300.,1200.,dist)); float wet=smoothstep(.75,.12,vWP.y+.18*sin(uTime*.5+P.x*.05)+a.r*.3); base*=1.-.5*wet; ro=mix(ro,.30,wet*sm); nd*=1.-wet*.6; 
 } else if(k==19){ Mt q=mt2(2,P,4.2); q.c=mix(vec3(.5),q.c,.62); vec2 g=P/5.; vec2 w=fwidth(g)+.004; vec2 f=abs(fract(g)-.5); float j=smoothstep(.4965-w.x,.4985,max(f.x,f.y)); base=q.c*vec3(.60,.58,.54)*(.80+.36*a.r); base*=1.-.38*smoothstep(.55,.78,b.r); nd=q.n; ro=q.r*.5+.45; base*=1.-.45*j*(1.-clamp(w.x*4.,0.,1.)); if(vSty.z>.5){float s=step(.5,fract((vFac.x+vFac.y)*.7));base=mix(base,mix(vec3(.62,.46,.05),vec3(.05),s)*(.6+.6*q.c.r),bx(vFac.xy,vec2(-9999.,.3),vec2(9999.,.9),vec2(.03)));} pud=smoothstep(.52,.62,a.b+.2*b.b)*uWet; }
 float wd=uWet*step(.6,N.y); base*=1.-.42*wd; ro=mix(ro,.34,wd*.8); nd*=1.-.55*wd; ro=mix(ro,.035,pud); nd*=1.-pud*.96; base*=1.-.35*pud; gRef=clamp(max(pud,wd*.26*smoothstep(.75,.35,ro)),0.,1.); if(pud>0.){vec2 r=texture2D(uNoise,P*.45+vec2(uTime*.35,uTime*.2)).rg-.5;nd+=r*.05*pud;}
 diffuseColor.rgb=base; roughnessFactor=ro; metalnessFactor=0.; totalEmissiveRadiance+=em; if(dot(nd,nd)>0.)normal=normalize((viewMatrix*vec4(N+vec3(nd.x,0.,-nd.y),0.)).xyz); }
`;
export const groundMat = () => patch(new THREE.MeshStandardMaterial(), { key: 'ground', vert: ATTR_V, vmain: ATTR_M, frag: GROUND_F, main: GROUND_MAIN, last: 'gl_FragColor.a=1.-gRef;' });

// ------------------------------------------------------------------ vehicles (one instanced draw per model)
const CAR_V = `attribute float mid; attribute vec2 vr; attribute vec2 auv; attribute vec3 vcol,iCol,iCol2; attribute vec4 iLit; attribute vec4 iDmg; attribute vec3 dh;\n#define iDoor iDmg.y\n varying float vM,vA,vD,vR; flat varying vec2 vMod; varying vec2 vU; varying vec3 vC,vC2,vL,vK; varying vec4 vI;`;
const DOOR_V = `if(abs(dh.z)>1.5&&iDoor<.002)transformed=vec3(0.,.45,0.);else if(abs(dh.z)>.5&&abs(dh.z)<5.&&iDoor>.001){float a_=iDoor*sign(dh.z),s_=sin(a_),c_=cos(a_);vec2 d_=transformed.xz-dh.xy;transformed.xz=dh.xy+vec2(d_.x*c_-d_.y*s_,d_.x*s_+d_.y*c_);}`, DOOR_N = `if(abs(dh.z)>.5&&abs(dh.z)<5.&&iDoor>.001){float a_=iDoor*sign(dh.z),s_=sin(a_),c_=cos(a_);objectNormal.xz=vec2(objectNormal.x*c_-objectNormal.z*s_,objectNormal.x*s_+objectNormal.z*c_);}`;
export function carDepth() { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iDmg;attribute vec3 dh;\n#define iDoor iDmg.y\n').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DOOR_V); }; m.customProgramCacheKey = () => 'cardep'; return m; }
const CAR_B = DOOR_V + `{float q=iDmg.x*smoothstep(.55,1.,abs(position.z)*.42)*step(.3,position.y);transformed+=q*.13*sin(position.yzx*vec3(11.,7.,9.)+iDmg.x*4.);transformed.z*=1.-iDmg.x*.045*step(1.4,abs(position.z));}`;
const CAR_M = `vM=mid;vA=vr.x;vR=vr.y;vU=auv;vK=vcol;vC=iCol;vC2=iCol2;vI=iLit;vL=position;vD=iDmg.x;vMod=iDmg.zw;`;
const CAR_F = `varying float vM,vA,vD,vR; flat varying vec2 vMod; varying vec2 vU; varying vec3 vC,vC2,vL,vK; varying vec4 vI; uniform sampler2D uAtlas; float gCC=0.;`;
export function carMat(hi, tex) {                                        // opaque parts: paint, trim, lamps, cabin, wheels
  const m = hi ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .02 }) : new THREE.MeshStandardMaterial();
  return patch(m, {
    key: 'car' + hi, probe: 1, uniforms: { uAtlas: { value: tex } }, vert: CAR_V, begin: CAR_B, nrm: DOOR_N, vmain: CAR_M, frag: CAR_F,
    main: /* glsl */`
{ int k=int(vM+.5); float A=vA; gAO=A; bool tx=vU.x<.99999; vec4 T=tx?texture2D(uAtlas,vU):vec4(1.,1.,1.,0.); vec3 b=T.rgb*vK; float ro=max(vR,.08),me=0.; vec3 em=vec3(0.); vec4 n=texture2D(uNoise,vL.zy*.35+vL.x*.2); float lum=dot(T.rgb,vec3(.3,.59,.11)); bool paint=false;
 if(k==15&&T.a>.45){b=vC*clamp(lum/.62,.25,1.15);paint=true;} else if(k==0){b=vC;paint=true;} else if(k==8){b=vC2;paint=true;}
 if(k==17){b=T.rgb*vK;if(lum>.42||!tx){b=vC*(.5+.6*lum);me=.9;ro=.28;}else{ro=.85;b*=.8;}}
 if(paint&&vC2.g>vC2.r*1.8){vec3 gn=normalize(cross(dFdx(vL),dFdy(vL)));float sd=smoothstep(.55,.75,abs(gn.x));if(vC2.b>.05&&vC2.b>vC2.g*.85){vec2 q=vec2(vL.z/.46,(vL.y-.50)/.15);float in_=step(0.,q.y)*step(q.y,2.)*sd;float ck=mod(floor(q.x)+floor(q.y),2.);b=mix(b,ck>.5?vC2:vec3(.78,.80,.80),in_);b=mix(b,vec3(.80,.26,.03),sd*step(abs(vL.y-.82),.018));}else b=mix(b,vC2,smoothstep(1.08,1.12,vL.y));}
 int fin=int(mod(vMod.x+.5,8.)),strp=int((vMod.x+.5)/8.);
 if(paint&&strp>0){vec3 sc_=dot(vC,vec3(.3,.59,.11))>.16?vec3(.014,.015,.017):vec3(.78,.74,.66);float ax=abs(vL.x),aw=fwidth(vL.x)+.002,ay=fwidth(vL.y)+.002,on=0.;if(strp==1)on=smoothstep(.055-aw,.055+aw,ax)*(1.-smoothstep(.275-aw,.275+aw,ax));else if(strp==2)on=smoothstep(.06-aw,.06+aw,vL.x+.42)*(1.-smoothstep(.34-aw,.34+aw,vL.x+.42))+smoothstep(.40-aw,.40+aw,vL.x+.42)*(1.-smoothstep(.44-aw,.44+aw,vL.x+.42));else if(strp==3)on=1.-smoothstep(.52-ay,.52+ay,vL.y);else if(strp==4)on=step(.5,fract((vL.z*.8+vL.y*1.3)*1.6))*smoothstep(-.2,-.5,vL.z);b=mix(b,sc_,clamp(on,0.,1.));}
 if(paint){ro=.34;me=.32;gCC=1.;vec3 ev=normalize(vViewPosition);float nvw=abs(dot(ev,normal));if(fin==1){vec2 fq=mat2(.8,.6,-.6,.8)*vL.zy+vL.x*.7;float fa=texture2D(uNoise,fq*3.1).r*texture2D(uNoise,fq.yx*4.7+.3).g,ff=clamp(.02/max(fwidth(fq.x),1e-4),0.,1.);me=.72;ro=.24;b*=.78+.55*nvw+.9*(fa-.25)*ff;}else if(fin==2){me=.0;ro=.70;gCC=.06;b*=.92;}else if(fin==3){me=.60;ro=.22;b=mix(b.gbr*1.25+vec3(.03,.01,.05),b*1.25,smoothstep(.15,.92,nvw));}else if(fin==4){me=1.;ro=.13;b=mix(b,vec3(.72),.30)*1.15;gCC=.55;}} else if(k==1){b=vec3(.012,.015,.016);ro=.04;gCC=1.;} else if(k==2){b=max(b,vec3(.011));ro=.42;} else if(k==3){b=max(b,vec3(.42));ro=clamp(vR,.10,.3);me=1.;}
 else if(k==4){ro=.07;gCC=1.;me=.35;if(!tx)b=vec3(.62);em=vec3(1.,.93,.82)*vI.x*(tx?pow(lum,1.4)*7.5:4.2);}
 else if(k==5){ro=.10;gCC=1.;if(!tx)b=vec3(.42,.012,.012);float red=tx?smoothstep(.06,.35,T.r-T.g*1.6):1.,org=tx?smoothstep(.02,.12,T.g-T.r*.22)*smoothstep(.10,.3,T.r-T.b*2.)*(1.-red*.6):0.;em=vec3(1.,.03,.015)*red*(vI.x*.9+vI.y*5.5);float s=sign(vL.x)*vI.z;em+=vec3(1.,.36,.02)*org*5.*step(.5,s)*step(.5,fract(uTime*1.5));b+=vec3(.05,0.,0.)*red;}
 else if(k==6){b=vec3(.55,.20,.02);ro=.12;gCC=1.;em=vec3(1.,.38,.03)*4.*step(.5,sign(vL.x)*vI.z)*step(.5,fract(uTime*1.5));}
 else if(k==9){b=vec3(.03,.06,.35);ro=.1;gCC=1.;em=vec3(.04,.16,1.)*vI.w*26.*step(.5,fract(uTime*2.2))*step(.3,fract(uTime*9.));} else if(k==10){b=vec3(.40,.16,.02);ro=.1;gCC=1.;em=vec3(1.,.30,.03)*vI.w*22.*step(.5,fract(uTime*2.2+.5))*step(.3,fract(uTime*9.));}
 else if(k==12){b=vec3(.9,.72,.2);em=vec3(1.,.78,.25)*(uNight*2.2+.1);ro=.4;b*=step(.12,abs(fract(vL.x*7.)-.5));} else if(k==11){b=vec3(.016,.015,.015);ro=.92;}
 float dirt=smoothstep(.75,.18,vL.y)*(.2+.5*n.r); if(paint){b=mix(b,vec3(.19,.16,.12),dirt*.22);ro=mix(ro,.7,dirt*.35);gCC*=1.-dirt*.5;float fl=texture2D(uNoise,vL.zy*9.+vL.x*7.).a;b*=.94+.12*fl;} float sc=vD*smoothstep(.42,.6,n.g+n.a*.2); b=mix(b,vec3(.05),sc*.8);ro=mix(ro,.8,sc);gCC*=1.-sc*.8;
 ro=mix(ro,ro*.6,uWet*.5); diffuseColor.rgb=b;roughnessFactor=ro;metalnessFactor=me;totalEmissiveRadiance+=em; }`,
    phys: hi ? 'material.clearcoat*=gCC;' : '',
    // a lacquer coat for phones: one sharp look into the surroundings and a hard glint from the sun
    last: hi ? '' : `\n#ifdef HASPROBE\nif(gCC>.01){vec3 Vc=normalize(cameraPosition-vWP),Nc=inverseTransformDirection(normal,viewMatrix);float nv=max(dot(Nc,Vc),0.),fc=.045+.955*pow(1.-nv,5.);vec3 rc=reflect(-Vc,Nc);gl_FragColor.rgb=gl_FragColor.rgb*(1.-fc*.6)+min(textureLod(uProbe,rc,.8).rgb*uAmbS,vec3(6.))*fc*gCC*uProbeK;gl_FragColor.rgb+=uSunCol*gCC*min(pow(max(dot(Nc,normalize(Vc+uSun)),0.),1400.)*2.2,2.)*gSh*(1.-uNight);}\n#endif\n`,
  });
}
export function carGlass(tex) {                                          // tinted panes you can see through; reflections stay on top
  const m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  return patch(m, { key: 'cglass', probe: 1, uniforms: { uAtlas: { value: tex } }, vert: CAR_V, begin: CAR_B, nrm: DOOR_N, vmain: CAR_M, frag: CAR_F + 'float gFz=0.;',
    main: `{float cov=step(15.5,vM);gFz=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.);diffuseColor.rgb=cov>.5?vec3(.05):vec3(.010,.014,.014);roughnessFactor=.03;metalnessFactor=0.;diffuseColor.a=cov>.5?.10:max(mix(.40,.92,vD*.6),vMod.y);}`,
    last: 'gl_FragColor.a=clamp(max(diffuseColor.a,gFz*.9)+dot(gl_FragColor.rgb,vec3(.33))*.55,0.,1.);' });
}
// ------------------------------------------------------------------ people
export function personMat(map, normalMap) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: .82, metalness: 0, alphaTest: .38, side: THREE.DoubleSide, alphaToCoverage: true });
  return patch(m, {
    key: 'person', lit: 1, vert: 'attribute float reg;flat varying float vReg;', vmain: 'vReg=reg;', frag: 'flat varying float vReg;float gMask=.1;',
    // the third channel of the normal picture holds skin and shine: above a half is skin
    nmap: 'vec4 nT=texture2D(normalMap,vNormalMapUv);gMask=nT.b;vec3 mN=vec3(nT.xy*2.-1.,0.);mN.y=-mN.y;mN.z=sqrt(max(.06,1.-dot(mN.xy,mN.xy)));normal=normalize(tbn*mN);',
    main: `{float y=normal.y;gAO=.70+.30*smoothstep(-.8,.3,y);vec3 e=normalize(vViewPosition);float nv=abs(dot(e,normal)),rim=pow(1.-nv,3.);vec3 b=diffuseColor.rgb;float lu=dot(b,vec3(.3,.59,.11));float hd=step(.5,vReg)*step(vReg,1.5),eye=step(1.5,vReg)*step(vReg,2.5),card=step(2.5,vReg)*step(vReg,3.5),sk=hd*smoothstep(.49,.53,gMask),gl=gMask>.51?(gMask-.53)*2.16:gMask*2.16;
 float lip=hd*(1.-sk)*smoothstep(1.7,2.3,b.r/max(b.g,.01))*smoothstep(.05,.12,b.r);float hair=max(card,hd*(1.-sk)*(1.-lip)*smoothstep(.20,.10,lu));
 roughnessFactor=mix(mix(.86,.70,gl),mix(.56,.40,gl),sk);roughnessFactor=mix(roughnessFactor,.34,lip);roughnessFactor=mix(roughnessFactor,.72,hair);
 if(vReg>3.5){diffuseColor.rgb=b*mix(vec3(.95,.55,.50),vec3(1.0,.90,.80),smoothstep(.10,.34,lu));gAO=.85;gMo=.94;roughnessFactor=.5;sk=0.;lip=0.;hair=0.;rim=0.;}else if(eye>.5){roughnessFactor=.07;diffuseColor.rgb=b*1.05;}else diffuseColor.rgb=b*mix(1.10,1.06,sk);
 gSk=max(sk,lip*.7);gHr=hair;totalEmissiveRadiance+=b*rim*(.30*(1.-hair)+.10*hair)*uAmb*uFog;}`,
  });
}
export function propMat(o = {}) { return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, ...o }), { key: 'prop' + (o.emissive ? 1 : 0) + (o.metalness || 0) + (o.side || 0), main: '{vec2 q_=vWP.xz+vWP.y*vec2(.83,.57);vec4 a_=texture2D(uNoise,q_*.33),b_=texture2D(uNoise,q_*2.3);diffuseColor.rgb*=(.80+.30*a_.r)*(.90+.20*b_.g);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.13,.10),smoothstep(.60,.85,a_.g*.7+b_.r*.4)*.35);roughnessFactor=clamp(roughnessFactor+(b_.r-.5)*.35,.15,1.);}' }); }
// scanned bark wrapped round trunks (uv in metres) and scanned stone on boulders
export const barkMat = (k, s) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }), { key: 'bark' + k, vert: 'varying vec2 vB;', vmain: 'vB=uv;', frag: 'varying vec2 vB;', main: `{Mt b=mt(${k},vec2(vB.x,-vB.y),${s.toFixed(1)});float mo=texture2D(uNoise,vWP.xz*.21+vWP.y*.13).g;diffuseColor.rgb*=b.c*mix(vec3(.80,.78,.74),vec3(.62,.66,.52),smoothstep(.5,.75,mo));vec3 Vn=gNb();vec3 T_=normalize(cross(vec3(0.,1.,.02),Vn));normal=normalize((viewMatrix*vec4(Vn+T_*b.n.x*1.3+vec3(0.,b.n.y*1.0,0.),0.)).xyz);gAO=.55+.45*smoothstep(.25,.55,b.c.g*1.6);roughnessFactor=.92;}` , nb: 1 });
export const stoneMat = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { key: 'stone', nb: 1, main: '{vec3 N=gNb(),w=pow(abs(N),vec3(4.));w/=w.x+w.y+w.z;Mt a=mt(12,vWP.zy,2.6),b=mt(12,vWP.xz,2.6),c=mt(12,vWP.xy,2.6);vec3 q=a.c*w.x+b.c*w.y+c.c*w.z;float mo=texture2D(uNoise,vWP.xz*.17).r;diffuseColor.rgb=q*vec3(.62,.60,.56)*(.6+.6*mo);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.15,.05),smoothstep(.55,.8,mo+N.y*.2)*.4);vec3 n=N+vec3(0.,a.n.y,a.n.x)*w.x*1.4+vec3(b.n.x,0.,-b.n.y)*w.y*1.4+vec3(c.n.x,c.n.y,0.)*w.z*1.4;normal=normalize((viewMatrix*vec4(n,0.)).xyz);gAO=.6+.4*smoothstep(-.5,.5,N.y);}' });
export function leafMat(map, nmap, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: o.at || .42, roughness: .78, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: !!o.a2c });
  return patch(m, {
    key: 'leaf' + (o.grass ? 'g' : '') + (o.a2c ? 1 : 0) + (o.dec ? 'd' : ''), wind: 1, uniforms: { uLn: { value: nmap } },
    vert: 'varying vec3 vNrmO;varying float vTint;',
    begin: o.grass ? `{float w=uTime*1.7+instanceMatrix[3].x*.35+instanceMatrix[3].z*.3;transformed+=vec3(sin(w)+.5*sin(w*2.3),0.,cos(w*.8))*.09*position.y*position.y;vTint=fract(instanceMatrix[3].x*.37+instanceMatrix[3].z*.71);}` : `{float w=uTime*1.3;\n#ifdef USE_INSTANCING\nw+=instanceMatrix[3].x*.3+instanceMatrix[3].z*.2;vTint=fract(instanceMatrix[3].x*.113+instanceMatrix[3].z*.171);\n#endif\ntransformed+=vec3(sin(w+position.y*1.3),.3*sin(w*1.7+position.x),cos(w*.8+position.x*1.7))*.035*smoothstep(1.5,6.,position.y)*(1.+length(position.xz)*.3);}`,
    vmain: `{vec3 n_=normal;\n#ifdef USE_INSTANCING\nn_=mat3(instanceMatrix)*n_;\n#endif\nvNrmO=normalize(mat3(modelMatrix)*n_);}`,
    frag: 'varying vec3 vNrmO;varying float vTint;uniform sampler2D uLn;',
    main: `{vec4 ln=texture2D(uLn,vMapUv);${o.dec ? `diffuseColor.rgb=pow(diffuseColor.rgb,vec3(2.2));vec3 gn_=cross(dFdx(vWP),dFdy(vWP));if(abs(dot(normalize(gn_),normalize(vWP-cameraPosition)))<.30)discard;vec2 lp=vec2(vWP.x*.83+vWP.z*.91,vWP.y);float l1=texture2D(uNoise,lp*.085).r,l2=texture2D(uNoise,lp*.31+.37).g,l3=texture2D(uNoise,lp*.9+.11).b,lf=smoothstep(.96,1.10,diffuseColor.g/max(diffuseColor.r,.001)),lw=smoothstep(.95,.35,fwidth(lp.y)*2.2);float lm_=l2*.55+l3*.45;if(lf>.5&&diffuseColor.a<.40+1.1*(lm_-.36))discard;if(lf>.5&&lm_>mix(1.,.655,lw)&&l1>.38)discard;diffuseColor.rgb*=mix(1.,(.52+1.05*l1)*(.50+1.0*lm_),lf);` : ''}gAO=vColor.r*(.55+.45*ln.b);vec3 V=normalize(vWP-cameraPosition);vec3 nw=normalize(vNrmO+vec3(ln.r-.5,${o.grass ? '0.' : 'ln.g-.5'},0.)*1.1);diffuseColor.rgb*=mix(vec3(.80,.92,.70),vec3(1.10,1.0,.76),vTint)*${o.dec ? '1.0' : '.92'};gTr=diffuseColor.rgb*vec3(1.25,1.25,.55)*(.35+.65*gAO)*${o.dec ? '.75' : '1.7'};normal=normalize((viewMatrix*vec4(nw,0.)).xyz);roughnessFactor=.74;}`,
  });
}
// ------------------------------------------------------------------ scanned material library -> two texture arrays
export async function loadLibrary(r, small, step) {
  const N = small ? 512 : 1024, sf = small ? '_s' : '', mk = srgb => { const t = new THREE.DataArrayTexture(null, N, N, LAYERS); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = small ? 4 : 8; t.source.dataReady = false; t.needsUpdate = true; r.initTexture(t); return t; };
  const C = mk(true), M = mk(false), gl = r.getContext(); let n = 0; const put = (t, k, im, w = N, h2 = N) => { const h = r.properties.get(t).__webglTexture; r.state.bindTexture(gl.TEXTURE_2D_ARRAY, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, w, h2, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); };
  const one = async (t, k, c) => { const q = await fetch(`assets/mat/${k}${c}${sf}.webp`); if (!q.ok) throw new Error('A surface texture did not load'); const im = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); put(t, k, im); im.close?.(); step(++n / (LAYERS * 2)); };
  const L = []; for (let k = 0; k < LAYERS; k++) L.push([C, k, 'c'], [M, k, 'n']); await Promise.all(Array.from({ length: 6 }, async () => { while (L.length) await one(...L.shift()); }));
  const rw = small ? 512 : 1024, RM = new THREE.DataArrayTexture(null, rw, rw / 2, ROOMS); Object.assign(RM, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 1 }); RM.source.dataReady = false; RM.needsUpdate = true; r.initTexture(RM); const RL = Array.from({ length: ROOMS }, (_, k) => k); await Promise.all(Array.from({ length: 6 }, async () => { while (RL.length) { const k = RL.shift(), q = await fetch(`assets/rooms/${k}${sf}.webp`); if (!q.ok) throw new Error('A room picture did not load'); const im = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); put(RM, k, im, rw, rw / 2); im.close?.(); } })); G.uIn.value = RM;
  // photographed walls and shopfronts
  const fi = await fetch('assets/fac/index.json'); if (!fi.ok) throw new Error('The wall list did not load'); Object.assign(FAC, await fi.json()); const arr = (w, h, n, srgb, rep) => { const t = new THREE.DataArrayTexture(null, w, h, n); Object.assign(t, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: rep, wrapT: rep, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: small ? 4 : 8 }); t.source.dataReady = false; t.needsUpdate = true; r.initTexture(t); return t; }, FN = small ? 512 : 1024, FC = arr(FN, FN, FAC.n, true, THREE.RepeatWrapping), FD = arr(FN, FN, FAC.n, false, THREE.RepeatWrapping), SN = FLAGS.tiny ? 512 : 1024, ss = FLAGS.tiny ? '_s' : '', SH = arr(SN, SN / 2, FAC.shops, true, THREE.ClampToEdgeWrapping), FQ = []; for (let k = 0; k < FAC.n; k++) FQ.push([FC, k, k + 'c' + sf, FN, FN], [FD, k, k + 'n' + sf, FN, FN]); for (let k = 0; k < FAC.shops; k++) FQ.push([SH, k, 's' + k + ss, SN / 2, SN]);
  await Promise.all(Array.from({ length: 6 }, async () => { while (FQ.length) { const [t, k, f, h, wd] = FQ.shift(), q = await fetch(`assets/fac/${f}.webp`); if (!q.ok) throw new Error('A wall picture did not load'); const im = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); put(t, k, im, wd, h); im.close?.(); } })); G.uFc.value = FC; G.uFn.value = FD; G.uSh.value = SH;
  for (const t of [C, M, RM, FC, FD, SH]) { r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); } G.uMc.value = C; G.uMn.value = M;
}
