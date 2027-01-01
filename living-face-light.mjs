/* The living face, part 2: light. Every lamp is a soft round glow in a direction (a spherical Gaussian), so one short sum gives skin, eyes and hair the same studio. */
export const LIGHT = /* glsl */`
#define PI 3.14159265
#define NL 6
#ifndef TAPS
#define TAPS 14
#endif
uniform vec4 uAx[NL]; uniform vec3 uCol[NL]; uniform vec3 uSky, uGround;
uniform vec4 uTorch; uniform vec3 uTorchCol, uTorchDir; // place (w: on), colour, way it points
float sat(float x){return clamp(x,0.,1.);} vec3 sat3(vec3 x){return clamp(x,0.,1.);}
vec3 sgIrr(vec3 ax,float s,vec3 amp,vec3 n){ float m=dot(ax,n),c0=.36,c1=1./(4.*c0),e=exp(-s),e2=e*e,r=1./s,sc=1.+2.*e2-r,bi=(e-e2)*r-e2,x=sqrt(1.-sc),x0=c0*m,x1=c1*x,k=x0+x1,y=abs(x0)<=x1?k*k/x:sat(m); return (sc*y+bi)*amp*2.*PI*r*(1.-e2); }
vec3 ambient(vec3 n){ return mix(uGround,uSky,n.y*.5+.5); }
float D_ggx(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float V_sm(float nv,float nl,float a){ float a2=a*a; return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5); }
// A glossy lobe against a round glow: both as Gaussians.
vec3 sgSpec(vec3 ax,float s,vec3 amp,vec3 n,vec3 v,float rough,float f0){ float m=rough*rough,m2=m*m,nv=max(dot(n,v),1e-3); vec3 r=reflect(-v,n); float sh=(2./m2)/(4.*nv),da=1./(PI*m2);
  vec3 u=sh*r+s*ax; float ul=length(u),ex=exp(ul-sh-s); vec3 int_=2.*PI*ex*(1.-exp(-2.*ul))/ul*da*amp; vec3 l=normalize(mix(r,ax,s/(s+sh))); float nl=sat(dot(n,l)); vec3 h=normalize(l+v); float f=f0+(1.-f0)*pow(1.-sat(dot(l,h)),5.); return int_*nl*V_sm(nv,nl,m)*f; }
vec3 torchAt(vec3 p,out vec3 l){ vec3 d=uTorch.xyz-p; float r2=dot(d,d); l=d/sqrt(r2); float c=dot(-l,uTorchDir); return uTorch.w*uTorchCol*(.10*smoothstep(.86,.97,c)+.90*smoothstep(.962,.992,c))*760./(r2+12.); }
uniform highp sampler2D uShadow; uniform mat4 uShadowM; uniform vec2 uShadowPx;
float shadowAt(vec3 wp,float bias,float rad,float rot){ vec4 q=uShadowM*vec4(wp,1.); vec3 c=q.xyz*.5+.5; if(any(lessThan(c.xy,vec2(.002)))||any(greaterThan(c.xy,vec2(.998)))) return 1.; float s=0.; float sr=sin(rot),cr=cos(rot);
  for(int i=0;i<TAPS;i++){ float r=sqrt((float(i)+.5)/float(TAPS)),t=float(i)*2.39996; vec2 o=vec2(cos(t),sin(t))*r; o=vec2(o.x*cr-o.y*sr,o.x*sr+o.y*cr); float z=texture(uShadow,c.xy+o*rad*uShadowPx).r; s+=step(c.z-bias*(1.+r*rad*.12),z); } return s/float(TAPS); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
vec3 film(vec3 x){ x*=1.0; const float a=.22,b=.30,c=.10,d=.20,e=.012,f=.30; vec3 y=((x*(a*x+c*b)+d*e)/(x*(a*x+b)+d*f))-e/f; const float w=6.; float yw=((w*(a*w+c*b)+d*e)/(w*(a*w+b)+d*f))-e/f; return y/yw; }
vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
vec4 show(vec3 c,float a){ vec3 y=sat3(film(c*1.12)); float l=dot(y,vec3(.25,.65,.10)); y=max(vec3(0.),mix(vec3(l),y,1.14)); y=mix(y,y*y*(3.-2.*y),.35); return vec4(srgb(sat3(y)),a); }
`;
export const SKIN_V = /* glsl */`
in vec3 position; in vec3 normal; in vec2 uv; in vec4 ao; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uFlat, uShut0, uShut1; uniform vec3 uCam;
out vec3 vP,vN; out vec2 vU; out float vAO; out float vLid; out float vUnder;
vec2 atlas(vec2 u){ return u.x<.5?vec2(u.x*1.6,u.y):vec2(.8+(u.x-.5)*.4,u.y); } // the face gets four fifths of the light picture
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; vU=uv; float sh=position.x>0.?uShut1:uShut0; vAO=mix(ao.x,ao.y,sh); vLid=ao.z; vUnder=ao.w;
  gl_Position=uFlat>.5?vec4(atlas(uv)*2.-1.,0.,1.):projectionMatrix*viewMatrix*w; }`;
export const SKIN_F = LIGHT + /* glsl */`
in vec3 vP,vN; in vec2 vU; in float vAO; in float vLid; in float vUnder; uniform vec3 uUnder; uniform vec3 uCam; uniform float uFlat; uniform float uSeed;
layout(location=0) out vec4 o0;
uniform sampler2D tFace,tHead,tFaceN,tHeadN,tMicro,tMask,tCrease; uniform float uCr[7]; uniform sampler2D tB0,tB1,tB2; uniform vec3 uTone; uniform float uBump, uDetail;
vec2 atlas(vec2 u){ return u.x<.5?vec2(u.x*1.6,u.y):vec2(.8+(u.x-.5)*.4,u.y); }
void main(){
  bool head=vU.x>.5; vec2 u=head?vec2(vU.x*2.-1.,vU.y):vec2(vU.x*2.,vU.y); vec3 N=normalize(vN); if(!gl_FrontFacing&&uFlat<.5) N=-N;
  float ao=vAO, rot=hash(gl_FragCoord.xy)*6.283; 
  if(uFlat>.5){ // light that falls on the skin, laid out flat, before it spreads
    vec3 E=ambient(N)*PI*ao; float sh=shadowAt(vP+N*.06,.0022,15.,rot); for(int i=0;i<NL;i++) E+=sgIrr(uAx[i].xyz,uAx[i].w,uCol[i],N)*(i==0?sh*mix(.55,1.,ao):ao); vec3 l; vec3 t=torchAt(vP,l); E+=t*sat(dot(N,l))*ao; o0=vec4(E,1.); return; }
  vec3 V=normalize(uCam-vP); vec3 px=dFdx(vP),py=dFdy(vP); vec2 ux=dFdx(u),uy=dFdy(u);
  vec3 alb=(head?textureGrad(tHead,u,ux,uy):textureGrad(tFace,u,ux,uy)).rgb; vec4 nm=head?textureGrad(tHeadN,u,ux,uy):textureGrad(tFaceN,u,ux,uy); vec4 mk=head?vec4(.5,.3,0.,.0):texture(tMask,u);
  vec3 r1=cross(py,N),r2=cross(N,px); vec3 T=r1*ux.x+r2*uy.x,B=r1*ux.y+r2*uy.y; float im=inversesqrt(max(dot(T,T),dot(B,B))+1e-20); float lt=length(T),lb=length(B); T/=lt+1e-20; B/=lb+1e-20; 
  float mmpx=length(px)+length(py); // cm in one dot
  vec2 mu=u*(head?vec2(16.,16.):vec2(19.,19.)); vec4 mc=textureGrad(tMicro,mu,ux*19.,uy*19.); vec2 sl=(nm.rg*2.-1.)*uBump+(mc.rg*2.-1.)*uDetail*(1.-.75*mk.b)*(1.-vLid*.4);
  float cr=0.,cw=0.; if(!head){ vec4 k=texture(tCrease,u); float side=smoothstep(.47,.53,u.x), ax=abs(u.x-.5); cw=u.y>.815?mix(uCr[0],uCr[1],side):u.y<.60?mix(uCr[4],uCr[5],side):ax>.12?mix(uCr[2],uCr[3],side):uCr[6]; float gl=smoothstep(.830,.800,u.y)*smoothstep(.045,.03,ax); cw=mix(cw,uCr[6],gl); sl+=(k.rg*2.-1.)*1.35*cw; cr=(1.-k.b)*cw; }
  vec3 Nb=normalize(N-T*sl.x-B*sl.y), Nd=normalize(N-(T*sl.x+B*sl.y)*.55);
  float cav=nm.b*mix(1.,mc.b,.5);
  // spread light: what is seen at a spot fell on it and around it, red the furthest
  vec2 a=atlas(vU); vec4 q0=texture(tB0,a),q1=texture(tB1,a),q2=texture(tB2,a); vec3 b0=q0.rgb/max(q0.a,.05),b1=q1.rgb/max(q1.a,.05),b2=q2.rgb/max(q2.a,.05);
  float sh=shadowAt(vP+N*.06,.0022,13.,rot); vec3 E=ambient(Nd)*PI,E1=ambient(N)*PI; vec3 sp=vec3(0.); float rA=mix(.40,.66,mk.r)+.05*(1.-cav),rB=rA*.62; rA=min(1.,rA+vLid*.02); float so=sat(ao*1.15)*mix(.35,1.,cav);
  for(int i=0;i<NL;i++){ float k=i==0?sh*mix(.55,1.,ao):ao; E+=sgIrr(uAx[i].xyz,uAx[i].w,uCol[i],Nd); E1+=sgIrr(uAx[i].xyz,uAx[i].w,uCol[i],N); vec3 s=mix(sgSpec(uAx[i].xyz,uAx[i].w,uCol[i],Nb,V,rA,.028),sgSpec(uAx[i].xyz,uAx[i].w,uCol[i],Nb,V,rB,.028),.32+.25*mk.b); sp+=s*k*so; }
  vec3 tl; vec3 tq=torchAt(vP,tl); { float nl=sat(dot(Nd,tl)); E+=tq*nl; E1+=tq*sat(dot(N,tl)); vec3 h=normalize(tl+V); float nv=max(dot(Nb,V),1e-3),nh=sat(dot(Nb,h)),n2=sat(dot(Nb,tl)); float f=.028+.972*pow(1.-sat(dot(tl,h)),5.); sp+=tq*n2*so*f*mix(D_ggx(nh,rA*rA)*V_sm(nv,n2,rA*rA),D_ggx(nh,rB*rB)*V_sm(nv,n2,rB*rB),.35); }
  vec3 D=b0*clamp(E/max(E1,vec3(1e-3)),.35,1.9)*vec3(.47,.88,.97)+b1*vec3(.33,.09,.02)+b2*vec3(.20,.03,.01);
  float nv=sat(dot(Nb,V)); sp+=ambient(reflect(-V,Nb))*(.028+.30*pow(1.-nv,5.))*ao*so*.9;
  alb*=uTone; alb*=mix(.72,1.,cav)*mix(vec3(1.),vec3(.80,.70,.66),cr); alb=mix(alb,uUnder*(.7+.6*nm.b),vUnder*(1.-mk.b)); vec3 c=alb/PI*D; c+=sp*mix(1.55,1.9,mk.b)*(1.-.75*vUnder);
  c+=alb*b1*vec3(.05,.012,.006)*mk.g*2.; // thin parts let light through
  o0=show(c,1.); }`;
export const FULL_V = `in vec3 position; out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export const BLUR_F = /* glsl */`in vec2 vU; out vec4 o; uniform sampler2D tIn,tMm; uniform vec2 uDir; uniform float uSig;
void main(){ vec2 s=texture(tMm,vU).rg; float k=dot(s,uDir)*uSig; vec4 c=vec4(0.); float w=0.; for(int i=-4;i<=4;i++){ float t=float(i)*.72,g=exp(-.5*t*t); vec4 q=texture(tIn,vU+uDir*k*t); c+=q*g; w+=g; } o=c.a>1e-4?vec4(c.rgb/c.a,step(.02,c.a/w)):vec4(0.); }`;
export const MM_F = /* glsl */`in vec3 vP; out vec4 o; void main(){ float x=length(dFdx(vP)),y=length(dFdy(vP)); o=vec4(clamp(.1/vec2(x,y),0.,60.),0.,1.); }`; // dots of the light picture for each millimetre
export const RELIEF_F = /* glsl */`in vec2 vU; out vec4 o; uniform sampler2D tIn; uniform vec2 uPx; uniform vec4 uK; // height picture to slopes
float h(vec2 d){ return texture(tIn,vU+d*uPx).r; } void main(){ float gx=(h(vec2(1,0))-h(vec2(-1,0)))*2.+h(vec2(1,1))-h(vec2(-1,1))+h(vec2(1,-1))-h(vec2(-1,-1)),gy=(h(vec2(0,1))-h(vec2(0,-1)))*2.+h(vec2(1,1))-h(vec2(1,-1))+h(vec2(-1,1))-h(vec2(-1,-1)); float m=0.; for(int i=0;i<12;i++){ float t=float(i)*2.4,r=1.5+float(i)*.45; m+=h(vec2(cos(t),sin(t))*r); } m/=12.; float c=h(vec2(0.));
  o=vec4(clamp(vec2(gx,gy)*uK.x*.5+.5,0.,1.),clamp(1.+(c-m)*uK.y,0.,1.),1.); }`;
