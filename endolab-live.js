/* Endoscopy Lab: the living wall. ES5, WebGL 1, no libraries.
   Draws the real video frames of endolab-video.js as a wall that moves instead of a photo that fades: the wall slides
   from one frame into the next along the measured motion (assets/endolab/og-flow.json, scripts/endolab-flow.py), the
   view swings with the tip, air opens the lumen and suction shuts it, and the wall breathes, pulses and squeezes.
   draw() returns false when it cannot draw (no WebGL, lost context, picture not ready); the caller then uses the plain
   2D frames. Kill switch: localStorage smd_endolab_live = "0". */
(function (G) {
  "use strict";
  var VS = "attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x,-a.y);gl_Position=vec4(a,0.,1.);}";
  // p: the view, -1..1, y down. L0: where the lumen lands by moving the picture; E: the extra swing, strongest at the
  // lumen and fading towards the edge, so the picture always covers the view.
  var FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
    "varying vec2 p;uniform sampler2D A,B,F;uniform vec2 L0,E,cA,cB,br;uniform float S,inw,tq,f,w,ok,shut,pul,pa,ring,ringA,t,zm,lum;uniform vec4 P,Q;",
    // Near its edge the picture is stretched more and more, so it never ends inside the view (a mirrored edge showed
    // the same glints twice).
    "vec2 far(vec2 u){vec2 d=u-.5,a=abs(d);return .5+sign(d)*mix(a,.45+.045*(1.-exp(-(a-.45)/.045)),step(.45,a));}",
    "vec3 wall(vec2 p){",
    "  vec2 L=L0+E,d=p-L;float r=length(d);",
    "  vec2 q=p-E*(1.-smoothstep(.12,mix(1.45,1.1,inw),max(r,inw*length(p))))-L0;",
    "  r=length(q)+1e-4;vec2 n=q/r;",
    // Air: the lumen closes (shut > 0) or opens; a squeeze runs down the wall as a ring; the heart knocks on one side.
    "  float m=1.+shut*exp(-3.6*r*r)*lum;",
    "  float g=exp(-pow((r-ring)/.17,2.));m+=ringA*g/r;",
    "  float side=max(0.,dot(n,vec2(cos(pa),sin(pa))));m-=pul*side*side*smoothstep(.2,.8,r);",
    "  q=q*m+br*(.35+.65*smoothstep(0.,1.,r));",
    "  float c=cos(tq),s=sin(tq);vec2 v=vec2(q.x*c+q.y*s,-q.x*s+q.y*c)/S;",
    "  vec2 ua,ub;",
    "  if(ok>.5){vec2 u=mix(cA,cB,f)+v;vec2 o=(texture2D(F,clamp(u,.042,.958)).ra*255.-128.)/400.;ua=u-f*o;ub=u+(1.-f)*o;}",
    "  else{ua=cA+v*(1.-zm*f);ub=cB+v;}",
    "  vec3 k=mix(texture2D(A,far(ua)).rgb,texture2D(B,far(ub)).rgb,w);",
    // Light: a squeezed ring shades its far side, a shut lumen darkens, and wet glints flicker as the wall moves.
    "  float y=dot(k,vec3(.3,.59,.11)),wet=smoothstep(.72,.95,min(k.g,k.b)*1.15);",
    "  k*=1.-1.8*ringA*g*smoothstep(ring+.1,ring-.16,r)+1.2*ringA*g*smoothstep(ring-.05,ring+.16,r);",
    "  k*=1.-.35*max(shut,0.)*lum*exp(-9.*r*r);",
    "  k*=1.+wet*.1*sin(dot(p,vec2(7.,5.))+t*2.3+br.y*160.);",
    "  k*=1.+.22*smoothstep(.1,.8,length(E))*smoothstep(1.4,0.,length(p))*(1.-smoothstep(0.,.5,r))*step(.06,y);",
    "  return k;}",
    // A colon polyp: the wall itself, raised. P: centre, radius, strength; Q: outward direction, Paris kind, seed.
    // Kinds: 1 Is, 2 Ip, 3 Isp, 4 IIa, 5 IIb, 6 IIc. Its skin is the wall beside it (away from the dark lumen), evened out,
    // redder, finely pitted, and lit from the lens.
    "float h2(vec2 x){return fract(sin(dot(x,vec2(127.1,311.7)))*43758.5);}",
    "float vn(vec2 x){vec2 i=floor(x),u=fract(x);u=u*u*(3.-2.*u);return mix(mix(h2(i),h2(i+vec2(1.,0.)),u.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),u.x),u.y);}",
    "vec3 skin(vec2 e,vec3 base,vec3 tint,float lift){",   // e: -1..1 over the head; lift: how far it stands up
    "  float q=dot(e,e),z=sqrt(max(0.,1.-q));",
    "  float b=vn(e*3.2+Q.w),bx=vn(e*3.2+Q.w+vec2(.25,0.))-b,by=vn(e*3.2+Q.w+vec2(0.,.25))-b;",
    "  vec3 N=normalize(vec3(e*lift-vec2(bx,by)*.9,z+.35)),H=normalize(vec3(0.,-.3,1.));",
    "  float pit=vn(e*13.+Q.w*3.),dif=max(0.,dot(N,H));",
    "  vec3 c=base*tint*(.42+.68*dif)*(.9+.2*pit);",
    "  return c+vec3(.85,.8,.75)*pow(dif,70.)*smoothstep(.45,.62,vn(e*9.+Q.w+5.));}",
    "vec3 lesion(vec3 k){",
    "  vec2 d=p-P.xy,o=Q.xy;vec2 e=vec2(d.x*o.y-d.y*o.x,dot(d,o))/P.z;",   // e.y grows outwards, away from the lumen
    "  if(dot(e,e)>14.)return k;",
    "  if(Q.z>9.){float up=dot(e,vec2(0.,1.)),sh=1.-smoothstep(.7,1.9,length(e*vec2(1.,Q.z>12.?1.:1.15)+vec2(0.,.12)));return k*(1.-(Q.z>12.?.12:.34)*sh*(1.-.35*smoothstep(-.8,.6,up)));}",
    "  vec3 s=wall(P.xy+o*P.z*(1.2+.35*e.y)+vec2(o.y,-o.x)*e.x*P.z*.5);",
    "  float y=dot(s,vec3(.3,.59,.11)),lit=P.w*.5;",
    "  s=mix(vec3(.80,.43,.36)*lit*1.35,s*clamp(lit/max(y,.04),.5,3.),.5);s=min(s,vec3(.9,.55,.48));",
    "  float kind=Q.z,a=atan(e.y,e.x),wob=1.+.06*sin(3.*a+Q.w)+.04*sin(5.*a+Q.w*2.);",
    "  if(kind>4.5&&kind<5.5){float m=smoothstep(1.15,.7,length(e*vec2(1.,1.25))/wob);float pt=vn(e*11.+Q.w);",
    "    return mix(k,k*vec3(1.06,.8,.78)*(.88+.24*pt),m*.85);}",
    "  if(kind>3.5){",                                                         // a plate: flat top, low rolled edge
    "    vec2 g=e*vec2(1.,1.3)/wob;float r=length(g),m=smoothstep(1.06,.8,r);",
    "    float rim=smoothstep(.62,.92,r),up=dot(g/(r+1e-4),vec2(0.,1.));",
    "    vec3 c=mix(k,s,.42)*vec3(1.1,.88,.85)*(.94+.12*vn(e*12.+Q.w))*(1.08+.3*rim*up);",
    "    c+=vec3(.5,.46,.42)*pow(rim*(1.-smoothstep(.92,1.,r)),2.)*max(0.,up)*smoothstep(.4,.65,vn(e*6.+Q.w))*P.w;",
    "    if(kind>5.5){float dp=smoothstep(.68,.3,r*(1.+.12*sin(4.*a+Q.w)));c=mix(c,mix(k,s,.4)*vec3(.95,.55,.54),dp*.8);c*=1.+.18*smoothstep(.12,0.,abs(r-.58))*-up;}",
    "    k*=1.-.28*smoothstep(1.35,.95,r)*smoothstep(.5,-.6,up);return mix(k,c,m);}",
    "  vec2 c0=vec2(0.,kind>2.5?-.35:kind>1.5?-1.25:-.1);float hr=kind>1.5&&kind<2.5?.85:1.;",
    "  float ring=length((e-c0-vec2(0.,-.18))*vec2(1.,1.15))/hr;k*=1.-.5*smoothstep(1.45,.85,ring);",   // its shadow on the wall
    "  if(kind>1.5){",                                                         // the neck, from the wall to the head
    "    float hw=kind>2.5?.66:.27,u=clamp(-e.y/max(.01,-c0.y),0.,1.);hw*=1.+.9*(1.-u)*(1.-u);",
    "    float x=e.x/hw,m=smoothstep(1.,.86,abs(x))*smoothstep(.12,-.3,e.y)*step(c0.y,e.y);",
    "    vec3 n=mix(k,s,.35+.5*u)*vec3(1.04,.92,.9)*(.5+.6*sqrt(max(0.,1.-x*x)))*(.92+.16*vn(e*vec2(9.,3.)+Q.w));k=mix(k,n,m);}",
    "  vec2 g=(e-c0)*vec2(1.,1.12)/(hr*wob);float r=length(g);",
    "  return mix(k,skin(g,s,vec3(1.08,.8,.78),1.15),smoothstep(1.,.93,r));}",
    "void main(){vec3 k=wall(p);if(P.z>0.)k=lesion(k);gl_FragColor=vec4(k,1.);}"
  ].join("\n");
  var cv = null, gl = null, pr = null, U = {}, tex = {}, flowTex = {}, dead = false, use = 0;

  function on() { try { return G.localStorage.getItem("smd_endolab_live") !== "0"; } catch (e) { return true; } }
  function still() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  function init() {
    if (gl || dead) return !!gl;
    try {
      cv = G.document.createElement("canvas");
      gl = cv.getContext("webgl", { alpha: false, antialias: false, depth: false });
      if (!gl) { dead = true; return false; }
      cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); gl = null; tex = {}; flowTex = {}; dead = true; });
      pr = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(function (x) {
        var sh = gl.createShader(x[0]); gl.shaderSource(sh, x[1]); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(pr, sh);
      });
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error("link");
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var a = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      ["A", "B", "F", "L0", "E", "cA", "cB", "br", "S", "inw", "tq", "f", "w", "ok", "shut", "pul", "pa", "ring", "ringA", "t", "zm", "lum", "P", "Q"].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1); gl.uniform1i(U.F, 2);
    } catch (e) { if (G.console) G.console.warn("endolab-live", e && e.message); gl = null; dead = true; }
    return !!gl;
  }
  function newTex(unit) {
    var x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
    return x;
  }
  // The eight pictures used last stay on the graphics chip.
  function bind(unit, im) {
    var e = tex[im.src];
    if (!e) {
      e = tex[im.src] = { x: newTex(unit), n: 0 };
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      var ks = Object.keys(tex);
      if (ks.length > 8) { ks.sort(function (a, b) { return tex[a].n - tex[b].n; }); for (var i = 0; i < ks.length - 8; i++) if (ks[i] !== im.src) { gl.deleteTexture(tex[ks[i]].x); delete tex[ks[i]]; } }
    }
    e.n = ++use; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, e.x);
  }
  function bindFlow(s, n) {
    var x = flowTex[s];
    if (!x) {
      var raw = G.atob(s), d = new Uint8Array(n * n * 2);
      for (var i = 0; i < d.length; i++) { var v = raw.charCodeAt(i); d[i] = (v > 127 ? v - 256 : v) + 128; }
      x = flowTex[s] = newTex(2); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, n, n, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, d);
    }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, x);
  }

  /* How the wall moves by itself, t in seconds. Breathing about 14 a minute; the pulse 72 a minute, seen where the
     heart and aorta touch the oesophagus and, less, in the upper stomach; squeezing waves 3 a minute in the antrum, now
     and then a wave down the oesophagus, more often in the duodenum, rare in the colon. Returned in view radii. */
  function life(route, seg, s, t) {
    var b = 2 * Math.PI * t * 14 / 60, hb = (t * 1.2) % 1, o = { bx: 0.011 * Math.sin(b + 0.7), by: 0.034 * Math.sin(b), pul: 0, pa: 2.5, ring: 2, ringA: 0 };
    var beat = Math.exp(-hb * 7) * (1 - Math.exp(-hb * 40)), per = 0, dur = 0, amp = 0;
    if (route === "ogd") {
      if (s > 22 && s < 38) o.pul = 0.05 * beat * Math.min(1, (s - 22) / 3); else if (seg === "body" || seg === "goj") o.pul = 0.018 * beat;
      if (seg === "oesophagus") { per = 11; dur = 3.2; amp = 0.07; }
      else if (seg === "antrum" || seg === "pylorus") { per = 20; dur = 8; amp = 0.085; }
      else if (seg === "bulb" || seg === "d2") { per = 8; dur = 2.6; amp = 0.07; }
      // A swallow: the larynx rises and the opening gapes for a second.
      if (seg === "pharynx" || seg === "uos") { var sw = (t % 7) / 1.2; if (sw < 1) { sw = Math.pow(Math.sin(Math.PI * sw), 2); o.gape = -0.6 * sw; o.by -= 0.11 * sw; } }
    } else { o.pul = 0.008 * beat; per = 19; dur = 3.5; amp = 0.045; }
    if (per) { var h = (t % per) / dur; if (h < 1) { o.ring = 1.35 - 1.3 * h; o.ringA = amp * Math.sin(Math.PI * h); } }
    return o;
  }
  // Air in the lumen, 0..1, to how far it is shut: 0 at the resting level, open above it.
  function shutOf(air) { var a = air == null ? 0.55 : air; return a < 0.55 ? 1.7 * Math.pow((0.55 - a) / 0.45, 1.2) : -0.3 * (a - 0.55) / 0.45; }

  /* o: {a, b: images (b may be null), flow: string or null, n: flow grid, f: 0..1 from a to b, cA, cB: lumen in each
     picture, L: where the lumen should be, S: picture width, tq: turn, zoom: how much an unmatched step grows,
     lesion: {x, y, r, ox, oy: from the lumen to it, kind, seed, lit: 0..1} or null, flat: only its shadow (the 3D view draws the polyp itself), life: life() result, air, t seconds, lumen: false in retroflexion} in view radii. */
  function draw(ctx, o, cx, cy, R) {
    if (!on() || !init()) return false;
    try {
      var px = Math.max(240, Math.min(900, Math.round(2 * R))), e = place(o), b = o.b || o.a, f = o.b ? o.f : 0, L = o.life;
      if (cv.width !== px) { cv.width = px; cv.height = px; }
      gl.viewport(0, 0, px, px);
      bind(0, o.a); bind(1, b);
      var ok = !!(o.b && o.flow), cA = o.cA, cB = o.cB; if (ok) bindFlow(o.flow, o.n);
      else { cA = own(o, o.cA, e); cB = own(o, o.cB, e); }
      var w = ok ? f : Math.max(0, Math.min(1, (f - 0.25) / 0.5));
      gl.uniform2f(U.L0, e.x, e.y); gl.uniform2f(U.E, e.ex, e.ey); gl.uniform2f(U.cA, cA[0], cA[1]); gl.uniform2f(U.cB, cB[0], cB[1]);
      gl.uniform2f(U.br, L.bx, L.by); gl.uniform1f(U.S, o.S); gl.uniform1f(U.inw, e.inw); gl.uniform1f(U.tq, o.tq); gl.uniform1f(U.f, f); gl.uniform1f(U.w, w * w * (3 - 2 * w));
      gl.uniform1f(U.ok, ok ? 1 : 0); gl.uniform1f(U.shut, shutOf(o.air) * room(o, f) + (L.gape || 0)); gl.uniform1f(U.pul, L.pul); gl.uniform1f(U.pa, L.pa); gl.uniform1f(U.ring, L.ring); gl.uniform1f(U.ringA, L.ringA);
      gl.uniform1f(U.t, o.t % 600); gl.uniform1f(U.zm, o.zoom); gl.uniform1f(U.lum, o.lumen === false ? 0 : 1);
      var l = o.lesion, m = 0, brk = 0;
      if (l) { m = Math.sqrt(l.ox * l.ox + l.oy * l.oy) || 1; brk = 0.35 + 0.65 * Math.min(1, m); }
      gl.uniform4f(U.P, l ? l.x - L.bx * brk : 0, l ? l.y - L.by * brk : 0, l ? l.r : 0, l ? l.lit : 0);
      gl.uniform4f(U.Q, l ? l.ox / m : 0, l ? l.oy / m : 1, l ? l.kind + (o.flat ? 9 : 0) : 0, l ? l.seed : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (gl.isContextLost()) return false;
      ctx.drawImage(cv, cx - R, cy - R, 2 * R, 2 * R);
      return true;
    } catch (x) { dead = true; gl = null; return false; }
  }
  /* Split the lumen's target into moving the picture (kept covering the view, give or take a stretched strip) and the
     swing on top of it. */
  var SPARE = 0, SWING = 0.5;
  function place(o) {
    var f = o.b ? o.f : 0, ux = o.cA[0] + (o.cB[0] - o.cA[0]) * f, uy = o.cA[1] + (o.cB[1] - o.cA[1]) * f, c = Math.cos(o.tq), s = Math.sin(o.tq);
    var ox = (0.5 - ux) * o.S, oy = (0.5 - uy) * o.S, ix = ox * c - oy * s, iy = ox * s + oy * c, lim = Math.max(0, o.S / 2 - 1) + (o.lumen === false ? 0 : SPARE);
    var dx = o.L[0] + ix, dy = o.L[1] + iy, d = Math.sqrt(dx * dx + dy * dy), k = d > lim ? lim / d : 1;
    var x = dx * k - ix, y = dy * k - iy, ex = o.L[0] - x, ey = o.L[1] - y, el = Math.sqrt(ex * ex + ey * ey);
    if (el > SWING) { ex *= SWING / el; ey *= SWING / el; }
    // inw: 1 when the swing pulls a lumen at the picture's edge inwards. The wall outside it is then stretched evenly up to
    // the edge of the view, because the picture holds nothing beyond.
    var m = Math.sqrt(x * x + y * y) * Math.sqrt(ex * ex + ey * ey);
    return { x: x, y: y, ex: ex, ey: ey, inw: m > 1e-6 ? Math.max(0, -(x * ex + y * ey) / m) : 0 };
  }
  // A lumen near the edge of its picture has less wall around it to draw in, so suction shuts it less.
  function room(o, f) {
    var x = Math.abs(o.cA[0] + (o.cB[0] - o.cA[0]) * f - 0.5), y = Math.abs(o.cA[1] + (o.cB[1] - o.cA[1]) * f - 0.5);
    return Math.min(1, Math.max(0.35, (0.5 - Math.max(x, y)) * o.S / 0.9));
  }
  // Two pictures with no measured motion between them each keep their own covered place, or one would run off its edge.
  function own(o, c, e) {
    var q = place({ b: null, cA: c, cB: c, f: 0, S: o.S, tq: o.tq, L: o.L, lumen: o.lumen }), dx = (e.x - q.x) / o.S, dy = (e.y - q.y) / o.S, k = Math.cos(o.tq), s = Math.sin(o.tq);
    return [c[0] + dx * k + dy * s, c[1] - dx * s + dy * k];
  }
  var API = { on: on, own: own, still: still, life: life, shutOf: shutOf, place: place, draw: draw, ready: function () { return on() && init(); } };
  G.ENDOLAB_LIVE = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
