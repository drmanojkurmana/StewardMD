/* Endoscopy Lab: the water jet. ES5, WebGL 1, no libraries.
   Draws water over whatever view is showing (3D wall or real frames) by bending that picture: a jet from the scope's
   channel, the splash and foam where it lands, spray, water running to the dependent wall and pooling there, and drops
   left on the lens. draw() returns false when there is no water or no WebGL; the caller then draws its plain jet.
   Kill switch: localStorage smd_endolab_water = "0". */
(function (G) {
  "use strict";
  var VS = "attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x,-a.y);gl_Position=vec4(a,0.,1.);}";
  // p: the view, -1..1, y down. H: where the jet lands; g: which way is down. lead, tail: the two ends of the jet, 0..1.
  var FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
    "varying vec2 p;uniform sampler2D A;uniform vec2 H,g,sc;uniform float t,lead,tail,hit,film,run,pool,bead,seed;",
    "float h1(float n){return fract(n*.1031*(fract(n*.1031)+33.33)*1.7);}",
    "float h2(vec2 q){vec3 a=fract(vec3(q.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}",
    "float ns(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x),f.y);}",
    "float fb(vec2 q){return .55*ns(q)+.3*ns(q*2.1+7.3)+.15*ns(q*4.3+3.1);}",
    // The picture is black outside the view's octagon, so a bent ray stops at its edge.
    "vec3 src(vec2 q){q-=sign(q)*max(0.,(abs(q.x)+abs(q.y)-1.56)*.5);return texture2D(A,.5+clamp(q,-.985,.985)*sc).rgb;}",
    // Thickness of the water lying on the wall.
    "float wall(vec2 q){",
    "  vec2 d=q-H;float r=length(d)+1e-3;vec2 n=d/r;float a=dot(d,g),b=dot(d,vec2(-g.y,g.x));",
    "  float e=hit*(.3+.3*ns(n*1.9+vec2(t*1.3,-t)));",
    "  float o=hit*smoothstep(0.,.09,r)*(1.-smoothstep(e*.2,e+.06,r))*(.1+.75*ns(n*2.6+vec2(r*9.-t*7.,t*.8))+.4*ns(q*15.+vec2(t*2.1,-t*1.6)));",
    // Run-off: threads that wander and braid on their way down.
    "  float m=b+.34*(ns(vec2(a*3.2-t*.5,seed))-.5)*min(a*3.,1.);float wd=.1+.34*a;",
    "  float th=ns(vec2(m*13./(1.+a),a*2.6-t*3.4+seed));",
    "  o+=film*smoothstep(0.,.08,a)*(1.-smoothstep(run-.2,run,a))*(1.-smoothstep(wd*.15,wd,abs(m)))*(.12+.95*smoothstep(.25,.8,th));",
    // The pool, with a level that slops.
    "  float lv=1.08-.5*pool+.02*sin(b*5.+t*2.6)+.16*(ns(vec2(b*2.4,t*.7))-.5)+.22*b*b;",
    "  float pq=dot(q,g)-lv;o+=step(.004,pool)*smoothstep(0.,.2,pq)*(.35+.6*ns(vec2(b*5.+t*.6,pq*15.-t*2.2))+.25*ns(vec2(b*11.-t,pq*24.+t*1.7)));",
    "  return o;}",
    "void main(){",
    "  float w0=wall(p),e=.006;vec2 gr=vec2(wall(p+vec2(e,0.))-w0,wall(p+vec2(0.,e))-w0)/e;",
    "  float gl=length(gr);gr*=min(1.,9./max(gl,.001));float on=clamp(w0*2.2,0.,1.);",
    "  vec3 c=src(p-gr*.0085);vec3 n=normalize(vec3(-gr*.16,1.));",
    "  c*=1.-.1*on;c=mix(c,c*vec3(.97,1.,1.02)+.015,on);",
    "  float lit=.42+.58*smoothstep(.05,.5,dot(src(H+(p-H)*.5),vec3(.3,.59,.11)));",
    "  c+=on*lit*vec3(1.,.98,.95)*(.75*pow(max(dot(n,normalize(vec3(-.42,-.5,1.))),0.),46.)+.4*pow(max(dot(n,normalize(vec3(.5,-.25,1.))),0.),70.));",
    // Foam boiling away from the landing point.
    "  vec2 d=p-H;float r=length(d)+1e-3;vec2 dn=d/r;",
    // Two layers streaming outwards, each fading in and out, so the foam never smears into a star.
    "  float f1=fract(t*1.9),f2=fract(t*1.9+.5),k1=1.-abs(2.*f1-1.);vec2 s1=vec2(floor(t*1.9)*5.3),s3=vec2(floor(t*1.9+.5)*3.7+9.);",
    "  float fo=mix(fb((d-dn*f2*.13)*15.+s3),fb((d-dn*f1*.13)*15.+s1),k1)+.3*mix(ns((d-dn*f2*.2)*44.+s3),ns((d-dn*f1*.2)*44.+s1),k1);",
    "  float fm=hit*smoothstep(.38,1.15,fo+.6*exp(-r*r*34.)-r*1.15);",
    "  c=mix(c,vec3(.93,.92,.9)*lit*(.62+.5*fo),clamp(fm,0.,1.)*.8);",
    // The jet: wide at the lens, narrow where it lands, glassy at first and breaking up further out.
    "  vec2 N=vec2(.56,1.12),D=H-N;float L=length(D);vec2 ax=D/L,pv=vec2(-ax.y,ax.x);",
    "  float u=dot(p-N,ax)/L,w=mix(.135,.03,pow(clamp(u,0.,1.),.62)),s=.9/w;",
    "  float off=.05*u*(1.-u)*4.*-sign(dot(pv,g))+.008*u*sin(s*.5-t*15.);",
    "  float q=(dot(p-N,pv)-off)/w;float rg=ns(vec2(s*.9-t*17.,q*1.3+4.));q*=1.+(.12+.5*u)*(rg-.5);",
    "  float al=smoothstep(tail-.02,tail+.05,u)*(1.-smoothstep(lead-.05,lead+.01,u));",
    "  float J=al*(1.-smoothstep(.86,1.02,abs(q)));",
    "  if(J>.001){float st=ns(vec2(q*3.4+rg,s*.55-t*13.)),s2=ns(vec2(q*8.,s*1.1-t*21.));",
    "    vec3 k=src(p-pv*q*w*1.15+(vec2(st,s2)-.5)*.05);",
    "    k=k*(1.-.38*smoothstep(.55,1.,abs(q)))+vec3(.06,.065,.07);",
    "    k+=vec3(1.,.99,.97)*(.6*smoothstep(.6,.86,st)+.35*smoothstep(.66,.9,s2)+.5*exp(-pow((q+.42+.2*(rg-.5))/.13,2.))*(.4+.8*s2));",
    "    k=mix(k,vec3(.93,.94,.94)*(.35+.65*lit),smoothstep(.35,1.,u)*(.25+.5*st));",
    "    c=mix(c,k,J);}",
    // Spray thrown back towards the lens: it grows as it comes, smeared along its path.
    "  if(hit>.01)for(int i=0;i<20;i++){float f=float(i),ra=1.5+1.7*h1(f+3.),x=t*ra+h1(f+11.)*9.,ph=fract(x),id=f*7.+mod(floor(x),61.);",
    "    float an=6.2832*h1(id+1.7),sp=.25+.75*h1(id+5.1);vec2 v=vec2(cos(an),sin(an));",
    "    vec2 o=p-(H+v*(.05+ph*sp)+g*ph*ph*.35);vec2 vv=normalize(v*sp+g*ph*.7);float z=.005+.028*h1(id+8.3)*ph*ph;",
    "    vec2 l=vec2(dot(o,vv)/(1.7+sp),dot(o,vec2(-vv.y,vv.x)))/z;float dl=length(l);",
    "    if(dl<1.3){float m=(1.-smoothstep(.7,1.15,dl))*hit*(1.-smoothstep(.75,1.,ph));vec3 k=src(p-o*1.7)*.95+.06+vec3(.75)*smoothstep(.55,.1,length(l-vec2(-.3,-.35)));c=mix(c,k,m*.85);}}",
    // Drops on the lens itself: out of focus, so soft, and they creep down.
    "  if(bead>.01)for(int i=0;i<11;i++){float f=float(i)+seed*13.,rk=h1(f+2.2),m=smoothstep(rk*.75,rk*.75+.2,bead);",
    "    if(m>0.){float R=.022+.06*pow(h1(f+4.4),2.5);vec2 o=p-vec2(h1(f+6.1)*1.7-.85,h1(f+9.7)*1.6-.85)-vec2(.01*sin(t+f),(1.-bead)*(.1+R*5.));",
    "      o.y*=o.y<0.?.72:1.12;float dl=length(o)/R*(1.+.22*(ns(o*9./R*.12+f)-.5));",
    "      if(dl<1.2){m*=1.-smoothstep(.72,1.12,dl);vec3 k=(src(p-o*1.55)+src(p-o*1.3+.012)+src(p-o*1.3-.012))/3.;",
    "        k=k*(1.03-.22*smoothstep(.3,1.,dl)*clamp(.5-o.y/R,0.,1.))+.1*smoothstep(.2,1.,dl)*clamp(o.y/R,0.,1.);",
    "        k+=.5*smoothstep(.3,.05,length(o/R-vec2(-.32,-.36)));c=mix(c,k,m);}}}",
    "  gl_FragColor=vec4(c,1.);}"
  ].join("\n");
  var NAMES = ["A", "H", "g", "sc", "t", "lead", "tail", "hit", "film", "run", "pool", "bead", "seed"];
  var cv = null, gl = null, U = {}, dead = false;

  function on() { try { return G.localStorage.getItem("smd_endolab_water") !== "0"; } catch (e) { return true; } }
  function still() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  function init() {
    if (gl || dead) return !!gl;
    try {
      cv = G.document.createElement("canvas");
      gl = cv.getContext("webgl", { alpha: false, antialias: false, depth: false });
      if (!gl) { dead = true; return false; }
      cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); gl = null; dead = true; });
      var pr = gl.createProgram();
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
      NAMES.forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
    } catch (e) { if (G.console) G.console.warn("endolab-water", e && e.message); gl = null; dead = true; }
    return !!gl;
  }

  /* How much water there is, in real seconds. The jet crosses the view in about 0.12 s and its tail leaves as fast; the
     wall drains in about 4 s, the pool in about 9 (under 2 with suction), the lens drops in about 5. */
  function flow(w, held, suction, dt) {
    if (held && !w.held) { w.lead = 0; w.tail = 0; w.seed = (w.seed * 7.31 + 1.7) % 10; if (w.film < 0.05) w.run = 0; }
    w.held = held;
    if (held) w.lead = Math.min(1, w.lead + dt / 0.12);
    else if (w.lead > 0) { w.tail += dt / 0.12; if (w.tail >= 1) { w.lead = 0; w.tail = 0; } }
    var landing = w.lead >= 1;
    w.hit = landing ? Math.min(1, w.hit + dt / 0.15) : Math.max(0, w.hit - dt / 0.35);
    w.film = landing ? Math.min(1, w.film + dt / 0.3) : Math.max(0, w.film - dt / (suction ? 1.2 : 4));
    if (landing || w.film > 0) w.run = Math.min(2.4, w.run + dt * 1.5);
    w.pool = landing && w.run > 0.8 ? Math.min(1, w.pool + dt / 4) : Math.max(0, w.pool - dt / (suction ? 1.5 : 9));
    w.bead = landing ? Math.min(1, w.bead + dt / 1.2) : Math.max(0, w.bead - dt / 5);
    return w;
  }
  function fresh() { return { held: false, lead: 0, tail: 0, hit: 0, film: 0, run: 0, pool: 0, bead: 0, seed: 3.1, t: 0, last: 0, x: 0.05, y: 0.2, gx: 0, gy: 1 }; }
  // The jet follows the line of sight, then falls on to the dependent (6 o'clock) wall ahead.
  function aim(w, st, dt) {
    var M = G.ENDOLAB_MODEL, x = 0.04, y = 0.16, gx = 0, gy = 1, q = !st.retro && M.project(st, st.s + 2.4, 6, 1);
    if (q) {
      var c = M.ringCentre(st, 2.4), dx = q.x - c.x, dy = q.y - c.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0.01) { gx = dx / d; gy = dy / d; }
      x = 0.7 * q.x + 0.02; y = 0.7 * q.y + 0.1;
      d = Math.sqrt(x * x + y * y); if (d > 0.55) { x *= 0.55 / d; y *= 0.55 / d; }
    }
    var k = w.last ? 1 - Math.exp(-dt / 0.1) : 1;
    w.x += (x - w.x) * k; w.y += (y - w.y) * k; w.gx += (gx - w.gx) * k; w.gy += (gy - w.gy) * k;
  }

  // src: the canvas holding the picture behind the water, laid out like ctx's own canvas (view centre cx, cy, radius R).
  function draw(ctx, st, src, cx, cy, R, now) {
    if (!on() || (!st.water && !(st.washing > 0))) return false;
    if (!init()) return false;
    var w = st.water || (st.water = fresh()), dt = w.last ? Math.max(0, Math.min(0.1, (now - w.last) / 1000)) : 0.016;
    aim(w, st, dt); w.last = now;
    flow(w, st.washing > 0.55, st.suctioning > 0, dt); w.t += dt * (still() ? 0.3 : 1);
    if (!w.held && !w.lead && !w.hit && !w.film && !w.pool && !w.bead) { st.water = null; return true; }
    try {
      var px = Math.max(240, Math.min(720, Math.round(2 * R))), W = ctx.canvas.width, Hh = ctx.canvas.height, gl_ = Math.sqrt(w.gx * w.gx + w.gy * w.gy) || 1;
      if (cv.width !== px) { cv.width = px; cv.height = px; }
      gl.viewport(0, 0, px, px);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      gl.uniform1i(U.A, 0); gl.uniform2f(U.H, w.x, w.y); gl.uniform2f(U.g, w.gx / gl_, w.gy / gl_); gl.uniform2f(U.sc, R / W, R / Hh);
      ["t", "lead", "tail", "hit", "film", "run", "pool", "bead", "seed"].forEach(function (n) { gl.uniform1f(U[n], n === "t" ? w.t % 500 : w[n]); });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (gl.isContextLost()) return false;
      ctx.drawImage(cv, cx - R, cy - R, 2 * R, 2 * R);
      return true;
    } catch (x) { dead = true; gl = null; return false; }
  }
  var API = { on: on, draw: draw, flow: flow, fresh: fresh, ready: function () { return on() && init(); } };
  G.ENDOLAB_WATER = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
