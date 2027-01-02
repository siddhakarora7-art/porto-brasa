// HDR target, ambient occlusion, screen-space reflections, bloom, light shafts, depth of field, tone mapping and grade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G } from './mats.js';
const V = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const mk = (f, u, d) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 vUv;' + f, uniforms: u, defines: d || {}, depthTest: false, depthWrite: false });
const val = v => ({ value: v }), DEPTH = /* glsl */`uniform sampler2D d;uniform vec2 px,nf,pj;float Z(vec2 u){float z=texture2D(d,u).r;return nf.x*nf.y/(nf.y-z*(nf.y-nf.x));}
vec3 P(vec2 u,float z){return vec3((u*2.-1.)*pj*z,-z);}float ig(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
export class Post {
  constructor(r, Q) {
    this.r = r; this.Q = Q; const H = THREE.HalfFloatType, deep = Q.ao || Q.ssr;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: H, samples: Q.msaa, depthTexture: deep ? new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) : null });
    this.mips = Array.from({ length: Q.bloom }, () => new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false }));
    this.ups = Array.from({ length: Q.bloom }, () => new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false }));
    if (Q.ao) { this.aoRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.aoRT2 = this.aoRT.clone(); }
    if (Q.ssr) { this.srRT = new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false }); this.srRT2 = this.srRT.clone(); }
    const cam = { d: val(null), px: val(new THREE.Vector2()), nf: val(new THREE.Vector2()), pj: val(new THREE.Vector2()) }; this.camU = cam;
    this.down = mk(`uniform sampler2D t;uniform vec2 px;uniform float first;vec3 s(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(40.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-1.15)/(l+1e-4);c/=1.+l*.04;}return c;}
void main(){gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125+(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625,1.);}`, { t: val(null), px: val(new THREE.Vector2()), first: val(0) });
    this.up = mk(`uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=(texture2D(t,vUv+px*vec2(1.,0.)).rgb+texture2D(t,vUv-px*vec2(1.,0.)).rgb+texture2D(t,vUv+px*vec2(0.,1.)).rgb+texture2D(t,vUv-px*vec2(0.,1.)).rgb)*2.;c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1.,-1.)).rgb+texture2D(t,vUv+px*vec2(-1.,1.)).rgb;gl_FragColor=vec4(c/16.*k+texture2D(b,vUv).rgb,1.);}`, { t: val(null), b: val(null), px: val(new THREE.Vector2()), k: val(1) });
    // two radii at once: creases and contact near, soft shade under cars, awnings and trees further out. g = short ray towards the sun
    this.ao = mk(DEPTH + /* glsl */`uniform vec3 sv;uniform float sk;
void main(){vec2 c0=(floor(vUv/px)+.5)*px;float z=Z(c0);if(z>150.){gl_FragColor=vec4(1.);return;}vec3 p=P(c0,z);vec3 a=P(c0+vec2(px.x,0.),Z(c0+vec2(px.x,0.)))-p,a2=p-P(c0-vec2(px.x,0.),Z(c0-vec2(px.x,0.)));vec3 b=P(c0+vec2(0.,px.y),Z(c0+vec2(0.,px.y)))-p,b2=p-P(c0-vec2(0.,px.y),Z(c0-vec2(0.,px.y)));if(abs(a2.z)<abs(a.z))a=a2;if(abs(b2.z)<abs(b.z))b=b2;vec3 n=normalize(cross(a,b));
float o=0.,o2=0.;float an=ig(gl_FragCoord.xy)*6.283;for(int q=0;q<2;q++){float R=q==0?.55:2.6;float rs=min(R/z/pj.y*.5,q==0?.10:.20),s=0.;for(int i=0;i<8;i++){float t=(float(i)+.5)/8.;float g=an+float(i)*2.4+float(q)*1.1;vec2 u=c0+vec2(cos(g)*px.x/px.y,sin(g))*rs*sqrt(t);u=(floor(u/px)+.5)*px;vec3 v=P(u,Z(u))-p;float l=length(v)+1e-4;s+=max(0.,dot(n,v)/l-.10)*smoothstep(R*2.,R*.35,l);}if(q==0)o=s/8.;else o2=s/8.;}
float A=(1.-o*1.35)*(1.-o2*1.45);float far=smoothstep(150.,80.,z);
float sh=1.;if(sk>.01&&dot(n,sv)>.02&&z<60.){float L=min(.55,.05*z+.12);float j=ig(gl_FragCoord.xy+7.);float sl=abs(a.z)+abs(b.z),bi=.012+z*.0012+sl*2.2;vec3 s0=p+n*(.012+z*.0014+sl*.5);for(int i=0;i<8;i++){vec3 q=s0+sv*L*(float(i)+.3+j*.7)/8.;if(q.z>-.3)break;vec2 u=(q.xy/-q.z/pj)*.5+.5;if(u.x<.004||u.y<.004||u.x>.996||u.y>.996)break;float dz=-q.z-Z(u);if(dz>bi&&dz<.35+sl){sh=float(i)*.05;break;}}sh=mix(1.,sh,sk*smoothstep(60.,34.,z));}
gl_FragColor=vec4(clamp(mix(1.,A,far),0.,1.),sh,0.,1.);}`, { ...cam, sv: val(new THREE.Vector3()), sk: val(0) });
    this.blur = mk(`uniform sampler2D t;uniform vec2 px;void main(){vec2 s=vec2(0.);for(int i=-2;i<2;i++)for(int j=-2;j<2;j++)s+=texture2D(t,vUv+(vec2(float(i),float(j))+.5)*px).rg;gl_FragColor=vec4(s/16.,0.,1.);}`, { t: val(null), px: val(new THREE.Vector2()) });
    // reflections of what is on screen: puddles and wet tarmac (marked in the alpha channel) and the sea (the plane y = 0)
    this.sr = mk(DEPTH + /* glsl */`uniform sampler2D t,uNoise;uniform mat4 iv,vm;uniform vec3 cp;uniform float uTime,wet;
vec2 S(vec3 q){return (q.xy/-q.z/pj)*.5+.5;}
void main(){float z=Z(vUv);vec3 p=P(vUv,z);vec3 dv=normalize(p);vec3 dw=mat3(iv)*dv;float td=length(p);float re=0.,F=0.,ro=0.;vec3 n,wp;gl_FragColor=vec4(0.);
 float tw=dw.y<-.0008?-cp.y/dw.y:1e9;
 if(cp.y>0.&&tw<td&&tw<2600.){wp=cp+dw*tw;float sh=smoothstep(.10,.9,(td-tw)*-dw.y);vec2 q=wp.xz;vec2 m=(texture2D(uNoise,q*.018+uTime*vec2(.006,.004)).rg-.5)*1.1+(texture2D(uNoise,q*.061-uTime*vec2(.011,-.008)).gr-.5)*.75;m+=(texture2D(uNoise,q*.23+uTime*vec2(.02,.03)).rg-.5)*.45*exp(-tw*.012);n=normalize(vec3(m.x*.11/(1.+tw*.0016),1.,m.y*.11/(1.+tw*.0016)));re=sh;ro=.25;}
 else{if(wet<.02||z>140.)return;re=1.-texture2D(t,vUv).a;if(re<.03)return;wp=cp+dw*td;vec3 a=dFdx(p),b=dFdy(p);vec3 g=normalize(mat3(iv)*cross(a,b));if(abs(g.y)<.8)return;vec2 m=texture2D(uNoise,wp.xz*.45+vec2(uTime*.35,uTime*.2)).rg-.5+(texture2D(uNoise,wp.xz*1.9).gr-.5)*(1.-re)*2.4;n=normalize(vec3(m.x*.03,1.,m.y*.03));ro=1.-re;re=smoothstep(.03,.4,re);}
 F=.02+.98*pow(1.-max(dot(n,-dw),0.),5.);vec3 rw=reflect(dw,n);rw.y=max(rw.y,.004);vec3 o=(vm*vec4(wp,1.)).xyz,rv=mat3(vm)*rw;if(F*re<.012)return;
 float far=min(260.,length(wp-cp)*2.5+24.);if(rv.z>0.)far=min(far,(-o.z-.4)/rv.z);float j=ig(gl_FragCoord.xy);float st=pow(far/.35,1./26.),s=.12,ps=0.;bool hit=false;vec2 u=vUv;
 for(int i=0;i<26;i++){float e=.35*pow(st,float(i)+j);vec3 q=o+rv*e;u=S(q);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)break;float dz=-q.z-Z(u);if(dz>0.&&dz<max(1.2,(e-ps)*1.6)){float lo=ps,hi=e;for(int k=0;k<5;k++){float m=(lo+hi)*.5;q=o+rv*m;u=S(q);if(-q.z-Z(u)>0.)hi=m;else lo=m;}hit=true;s=hi;break;}ps=e;}
 if(!hit)return;vec2 ed=smoothstep(vec2(0.),vec2(.10,.06),u)*smoothstep(vec2(0.),vec2(.10,.04),1.-u);vec3 c=min(texture2D(t,u).rgb,vec3(9.));gl_FragColor=vec4(c,clamp(F*re*ed.x*ed.y*smoothstep(1.,.75,s/far),0.,1.));gl_FragColor.rgb*=gl_FragColor.a;}`, { ...cam, t: val(null), uNoise: G.uNoise, iv: val(new THREE.Matrix4()), vm: val(new THREE.Matrix4()), cp: val(new THREE.Vector3()), uTime: G.uTime, wet: G.uWet });
    this.srb = mk(`uniform sampler2D t;uniform vec2 px;void main(){vec4 s=texture2D(t,vUv)*2.;float w=2.;for(int i=0;i<10;i++){float a=float(i)*2.4,r=sqrt((float(i)+.5)/10.);vec2 o=vec2(cos(a)*1.6,sin(a)*4.2)*r;float k=1.-r*.6;s+=texture2D(t,vUv+o*px)*k;w+=k;}gl_FragColor=s/w;}`, { t: val(null), px: val(new THREE.Vector2()) });
    this.fin = mk(DEPTH + `uniform sampler2D t,b,a,sr;uniform float ex,bl,time,speed,hurt,fade,sat,ray,dof,foc,warm;uniform vec2 sun,asp;
vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,c=v*(.983729*v+.432951)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/c),0.,1.);}
vec3 full(vec2 u){vec3 c=min(texture2D(t,u).rgb,vec3(60.));
#ifdef HASAO
 vec2 o=texture2D(a,u).rg;float l=dot(c,vec3(.3,.6,.1));c*=mix(1.,o.r,.92-.35*smoothstep(1.2,4.,l))*mix(1.,o.g,.55);c=mix(c,c*vec3(1.04,.99,.95),(1.-o.r)*.8);
#endif
#ifdef HASSR
 vec4 r=texture2D(sr,u);c=c*(1.-r.a)+r.rgb;
#endif
 return c;}
void main(){vec2 c=vUv-.5;float r2=dot(c*asp,c*asp);vec3 col;
#ifdef HASDEPTH
 float coc=0.;if(dof>.01){float z=Z(vUv);coc=clamp((z-foc)/max(z,.1)*(z>foc?1.:1.6),-1.,1.);coc=abs(coc)*smoothstep(.06,.30,abs(coc))*dof;}
 if(coc>.02){vec3 s=vec3(0.);float w=0.,j=ig(gl_FragCoord.xy)*6.283,z0=Z(vUv);for(int i=0;i<26;i++){float g=float(i)*2.39996+j,q=sqrt((float(i)+.5)/26.);vec2 u=vUv+vec2(cos(g)*px.x/px.y,sin(g))*q*coc*.0125;float z=Z(u);float cz=clamp(abs(z-foc)/max(z,.1),0.,1.);float k=z<z0-.35?smoothstep(.06,.30,cz)+.02:1.;vec3 x=full(u);x=min(x,vec3(7.));k*=1.+min(dot(x,vec3(.33)),3.)*.12;s+=x*k;w+=k;}col=s/w;}
 else
#endif
 if(speed>.02){vec3 s=vec3(0.);float j=ig(gl_FragCoord.xy+time*37.);float m=smoothstep(.03,.32,r2)*speed;for(int i=0;i<8;i++){float k=(float(i)+j)/8.;s+=full(vUv-c*k*m*.065);}col=s/8.;}
 else{col=full(vUv);
#ifdef SHARP
 vec3 n1=texture2D(t,vUv+vec2(px.x,0.)).rgb,n2=texture2D(t,vUv-vec2(px.x,0.)).rgb,n3=texture2D(t,vUv+vec2(0.,px.y)).rgb,n4=texture2D(t,vUv-vec2(0.,px.y)).rgb,ce=texture2D(t,vUv).rgb;vec3 lo=min(ce,min(min(n1,n2),min(n3,n4))),hi=max(ce,max(max(n1,n2),max(n3,n4)));vec3 am=sqrt(clamp(min(lo,1./(1.+hi))/max(hi,vec3(.02)),0.,1.));vec3 dl=(ce*4.-n1-n2-n3-n4)*am*.16;col=max(col+clamp(dl,-ce*.35,ce*.35),vec3(0.));
#endif
 }
 vec3 B=texture2D(b,vUv).rgb; col+=B*bl; if(ray>.01){vec2 d=(sun-vUv)/14.;vec2 u=vUv;vec3 s=vec3(0.);float w=1.;for(int i=0;i<14;i++){u+=d*.8;s+=min(texture2D(b,u).rgb,vec3(3.))*w;w*=.90;}col+=s*ray*.032;}
 col*=ex*(1.-r2*.34); float L=dot(col,vec3(.2126,.7152,.0722));
 // film response: cool shade, warm light, colour kept in the midtones
 col*=mix(vec3(.985,1.,1.03),vec3(1.03,1.,.955),smoothstep(.02,.75,L)); col=aces(col*1.32); float l=dot(col,vec3(.2126,.7152,.0722)); col=max(mix(vec3(l),col,sat),0.);
 col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.34);
 float g=fract(sin(dot(gl_FragCoord.xy+mod(time,7.)*61.,vec2(12.9898,78.233)))*43758.5453)-.5; col+=g*.017*(1.-.5*l); col=mix(col,vec3(.55,.02,.02)*l*1.6,hurt*smoothstep(.02,.45,r2)); gl_FragColor=vec4(col*fade,1.);}`,
      { ...cam, t: val(null), b: val(null), a: val(null), sr: val(null), ex: val(1), bl: val(.55), time: val(0), speed: val(0), hurt: val(0), fade: val(1), sat: val(1.16), ray: val(0), sun: val(new THREE.Vector2()), asp: val(new THREE.Vector2(1, 1)), dof: val(0), foc: val(5), warm: val(0) }, { ...(Q.ao ? { HASAO: 1 } : {}), ...(Q.ssr ? { HASSR: 1 } : {}), ...(deep ? { HASDEPTH: 1 } : {}), ...(Q.small && !Q.sharp ? {} : { SHARP: 1 }) });
    this.q = new FullScreenQuad(); this.sunV = new THREE.Vector3();
  }
  cut(k) { const d = new Uint8Array(k === 'ao' ? [255, 255, 0, 255] : [0, 0, 0, 0]), t = new THREE.DataTexture(d, 1, 1); t.needsUpdate = true; if (k === 'ao') { if (!this.aoRT) return; this.aoRT.dispose(); this.aoRT2.dispose(); this.aoRT = this.aoRT2 = null; this.fin.uniforms.a.value = t; } else { if (!this.srRT) return; this.srRT.dispose(); this.srRT2.dispose(); this.srRT = this.srRT2 = null; this.fin.uniforms.sr.value = t; } }
  size(w, h) {
    this.w = w; this.h = h; this.rt.setSize(w, h); let a = w, b = h; this.mips.forEach((m, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); m.setSize(a, b); this.ups[i].setSize(a, b); });
    for (const x of [this.aoRT, this.aoRT2, this.srRT, this.srRT2]) x?.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); const s = w / h; this.fin.uniforms.asp.value.set(s > 1 ? 1.15 : s * 1.15, s > 1 ? 1 : 1);
  }
  pass(m, out) { this.q.material = m; this.r.setRenderTarget(out); this.q.render(this.r); }
  render(scene, cam) {
    const r = this.r; r.setRenderTarget(this.rt); r.render(scene, cam); const F = this.fin.uniforms;
    { const u = this.camU, t = Math.tan(cam.fov * Math.PI / 360); u.d.value = this.rt.depthTexture; u.px.value.set(1 / this.w, 1 / this.h); u.nf.value.set(cam.near, cam.far); u.pj.value.set(t * cam.aspect, t); }
    if (this.aoRT) { const u = this.ao.uniforms; u.sv.value.copy(this.sunV).transformDirection(cam.matrixWorldInverse); this.pass(this.ao, this.aoRT); this.blur.uniforms.t.value = this.aoRT.texture; this.blur.uniforms.px.value.set(2 / this.w, 2 / this.h); this.pass(this.blur, this.aoRT2); F.a.value = this.aoRT2.texture; }
    if (this.srRT) { const u = this.sr.uniforms; u.t.value = this.rt.texture; u.iv.value.copy(cam.matrixWorld); u.vm.value.copy(cam.matrixWorldInverse); u.cp.value.setFromMatrixPosition(cam.matrixWorld); this.pass(this.sr, this.srRT); this.srb.uniforms.t.value = this.srRT.texture; this.srb.uniforms.px.value.set(2 / this.w, 2 / this.h); this.pass(this.srb, this.srRT2); F.sr.value = this.srRT2.texture; }
    let src = this.rt; const D = this.down.uniforms, U = this.up.uniforms;
    this.mips.forEach((m, i) => { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    let low = this.mips[this.mips.length - 1]; for (let i = this.mips.length - 2; i >= 0; i--) { U.t.value = low.texture; U.b.value = this.mips[i].texture; U.px.value.set(1 / low.width, 1 / low.height); U.k.value = .82; this.pass(this.up, this.ups[i]); low = this.ups[i]; }
    F.t.value = this.rt.texture; F.b.value = low.texture; this.pass(this.fin, null);
  }
}
