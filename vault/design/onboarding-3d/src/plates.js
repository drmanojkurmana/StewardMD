// Draws the pictures. Every place and tool was computed offline as one picture plus a depth picture (red: how near, green: water, blue: leaves and
// cloth). The depth lets the view shift like a real camera when a finger or the phone moves it, and lets only the water ripple and the leaves stir.
// WebGL draws it; where that is missing, a plain 2D canvas shows the same pictures without the movement, so no phone is left out.
import { clamp, ease, sin, live } from './base.js'; import { PICS } from './pics.js';
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;uniform sampler2D c,d;uniform vec4 r;uniform vec2 v,o;uniform float t,al,tool,beat,sc;uniform vec3 A,B;
void main(){vec2 p=vec2(gl_FragCoord.x,v.y-gl_FragCoord.y),u=(p-r.xy)/r.zw;u=(u-.5)/sc+.5;vec2 q=clamp(u,.001,.999);
for(int i=0;i<5;i++){q=clamp(u+o*(texture2D(d,q).r-.42),.001,.999);}
vec3 m=texture2D(d,q).rgb;
if(tool<.5){float w=smoothstep(.35,.8,m.g),l=smoothstep(.35,.8,m.b);q+=w*vec2(sin(q.y*210.+t*1.9)+.6*sin(q.y*97.-t*1.2+q.x*31.),sin(q.x*83.+t*1.5)*.7)*.0011*(.3+m.r);q+=l*vec2(sin(t*.9+q.x*19.+q.y*13.)+.5*sin(t*2.1+q.x*61.),.6*sin(t*1.1+q.x*23.))*.0010*(.35+m.r);}
if(beat!=0.){vec2 k=q-vec2(.5,.42);q=vec2(.5,.42)+k*(1.-beat*exp(-dot(k,k)*16.));}
vec3 x=texture2D(c,q).rgb;if(tool>.5){vec2 e=min(u,1.-u);float f=smoothstep(0.,.16,e.x)*smoothstep(0.,.16,e.y);x=mix(mix(A,B,smoothstep(r.y,r.y+r.w,p.y)),x,f);}
gl_FragColor=vec4(x*al,al);}`;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export function createPlates(canvas, base) {
  let gl = null; const opt = { alpha: false, antialias: false, depth: false, powerPreference: 'default' };
  if (!/nogl/.test(location.href)) try { gl = canvas.getContext('webgl2', opt) || canvas.getContext('webgl', opt); } catch (e) { gl = null; }
  let U = null, two = null, W = 1, H = 1, dpr = 1; const small = (navigator.deviceMemory || 8) < 3;
  function setup() {
    const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x) || 'shader'); return x; }, P = gl.createProgram();
    gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P); U = {}; for (const n of ['c', 'd', 'r', 'v', 'o', 't', 'al', 'tool', 'beat', 'sc', 'A', 'B']) U[n] = gl.getUniformLocation(P, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.uniform1i(U.c, 0); gl.uniform1i(U.d, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  if (gl) try { setup(); } catch (e) { gl = null; }
  if (!gl) two = canvas.getContext('2d') || null;
  // ---- pictures: loaded when asked for, the few used last are kept
  const box = new Map(), LIMIT = small ? 5 : 9;
  const load = src => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => (i.decode ? i.decode() : Promise.resolve()).then(() => ok(i), () => ok(i)); i.onerror = () => no(Error('picture ' + src)); i.src = base + src; });
  function shrink(i, max) { const m = Math.max(i.naturalWidth, i.naturalHeight); if (m <= max) return i; const c = document.createElement('canvas'), k = max / m; c.width = i.naturalWidth * k; c.height = i.naturalHeight * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; }
  function tex(i) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  function get(id) {
    let e = box.get(id); if (e) { box.delete(id); box.set(id, e); return e.wait; }
    e = { id, ok: false, wait: null }; box.set(id, e); const max = small ? 1300 : gl ? Math.min(2200, gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 2200;
    e.wait = Promise.all([load(id + '.webp'), load(id + '-d.webp')]).then(([a, b]) => { e.img = a; if (gl) { e.c = tex(shrink(a, max)); e.d = tex(b); } e.ok = true; trim(); return e; }).catch(x => { box.delete(id); throw x; }); return e.wait;
  }
  function trim() { for (const [k, e] of box) { if (box.size <= LIMIT) return; if (!e.ok || layers.some(l => l.id === k)) continue; if (gl) { gl.deleteTexture(e.c); gl.deleteTexture(e.d); } box.delete(k); } }
  // ---- what is on screen: the newest picture on top, the one before fading under it
  let layers = [], want = null; const tilt = { x: 0, y: 0, tx: 0, ty: 0 }, look = { x: 0, y: 0 }; let still = false, zoom = 1, zoomTo = 1;
  function show(id, { dir = 0, quick = false } = {}) { want = id; if (layers.length && layers[layers.length - 1].id === id) return Promise.resolve(); return get(id).then(e => { if (want !== id) return; layers.push({ id, e, born: now, dir, dur: quick || still || !layers.length ? .001 : .75 }); if (layers.length > 3) layers.shift(); trim(); }); }
  let now = 0; const rectOf = { scene: null, tool: null };
  function draw(t, dt) {
    now = t; const k = 1 - Math.exp(-dt * 5); tilt.x += (tilt.tx + look.x - tilt.x) * k; tilt.y += (tilt.ty + look.y - tilt.y) * k; zoom += (zoomTo - zoom) * k;
    if (!layers.length) return; const top = layers[layers.length - 1]; if (t - top.born > top.dur) layers = [top];
    if (gl) { gl.viewport(0, 0, W, H); gl.clearColor(.03, .1, .1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    layers.forEach((l, i) => { const p = clamp((t - l.born) / l.dur), a = i ? ease(p) : 1, tool = l.id.startsWith('t-'), r = (tool ? rectOf.tool : rectOf.scene).map(x => x * dpr), pic = PICS[l.id] || ['#203c3c', '#203c3c'], next = layers[i + 1], out = next ? ease((t - next.born) / next.dur) : 0;
      const s = zoom * (tool ? 1 : 1.05) * (1 + (1 - ease(p)) * (tool ? .06 : .05) + out * .07), amp = tool ? .085 : .032, drift = still ? 0 : 1;
      const ox = clamp(tilt.x + drift * sin(t * .23) * .16, -1.3, 1.3) * amp + (1 - ease(p)) * l.dir * .02, oy = clamp(tilt.y + drift * sin(t * .17 + 1) * .10, -1, 1) * amp * .5;
      if (gl) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, l.e.c); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, l.e.d); gl.uniform4f(U.r, ...r); gl.uniform2f(U.v, W, H); gl.uniform2f(U.o, ox, oy); gl.uniform1f(U.t, still ? 0 : t % 3600); gl.uniform1f(U.al, a); gl.uniform1f(U.tool, tool ? 1 : 0); gl.uniform1f(U.sc, s); gl.uniform1f(U.beat, l.id === 't-kxlearn' && !still ? pulse(t) : 0); gl.uniform3f(U.A, ...rgb(pic[0])); gl.uniform3f(U.B, ...rgb(pic[1])); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      else if (two) { two.globalAlpha = a; const g = two.createLinearGradient(0, r[1], 0, r[1] + r[3]); g.addColorStop(0, pic[0]); g.addColorStop(1, pic[1]); two.fillStyle = g; two.fillRect(0, 0, W, H); two.drawImage(l.e.img, r[0], r[1], r[2], r[3]); two.globalAlpha = 1; } });
  }
  const pulse = t => { const bpm = live.bpm || 72, x = (t * bpm / 60) % 1; return .10 * Math.exp(-(((x - .12) / .07) ** 2)) - .03 * Math.exp(-(((x - .42) / .12) ** 2)); };
  return { get gl() { return !!gl; }, show, get, tilt, look, draw, rectOf, box, get layers() { return layers; }, set still(v) { still = v; }, set zoom(v) { zoomTo = v; },
    snap() { layers = layers.slice(-1); layers.forEach(l => { l.dur = .001; l.born = -9; }); tilt.x = tilt.tx; tilt.y = tilt.ty; zoom = zoomTo; },
    resize(w, h) { dpr = Math.min(small ? 1.5 : 2.5, window.devicePixelRatio || 1); while (w * h * dpr * dpr > 9e6) dpr *= .94; W = canvas.width = Math.round(w * dpr); H = canvas.height = Math.round(h * dpr); },
    restore() { box.clear(); layers = []; if (gl) setup(); }, ready: id => { const e = box.get(id); return !!(e && e.ok); } };
}
