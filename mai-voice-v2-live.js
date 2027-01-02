/* Mai-Voice V2 Live: on-device live dictation in Indian English, Hindi, Telugu, Tamil and Kannada.
 * SraVaani-1.0-live by ARTPARK, IISc (MIT licence), trained further by StewardMD.
 * A streaming FastConformer + TDT word search written straight in WebGPU.
 * Why not onnxruntime-web: on an iPhone 15 Pro its WebGPU build pushed the page over iOS's 2 GB
 * page limit and iOS killed it (2026-12-30). This reads our own 4-bit file part by part instead. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SMD_MAI_VOICE_V2_LIVE = api;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";
  var LAYERS = 17, D = 1024, HEADS = 8, STEP = 14, SLOTS = 6, MEL = 128, PRED = 640, VOCAB = 16384, OUT = 16390;
  var FIRST = 105, CHUNK = 112, PRE = 9, MAX_SYM = 10, LOOK = 6;

  var G = "struct G{t:u32,c:u32}\n";
  var SRC = {
    mm: G + "struct P{k:u32,n:u32,act:u32,ring:u32}\n" +
      "@group(0)@binding(0)var<storage,read>w:array<vec4<u32>>;@group(0)@binding(1)var<storage,read>s:array<u32>;" +
      "@group(0)@binding(2)var<storage,read>b:array<f32>;@group(0)@binding(3)var<storage,read>x:array<vec4<f32>>;" +
      "@group(0)@binding(4)var<storage,read_write>y:array<f32>;@group(0)@binding(5)var<uniform>p:P;@group(0)@binding(6)var<uniform>g:G;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let n=id.x;if(n>=p.n){return;}" +
      "let B=p.k/32u;let lo=vec4<u32>(0u,4u,8u,12u);let hi=vec4<u32>(16u,20u,24u,28u);var a:array<f32,14>;" +
      "for(var i=0u;i<B;i++){let r=n*B+i;let q=w[r];let c=unpack2x16float(s[r>>1u])[r&1u];var m:array<vec4<f32>,8>;" +
      "for(var j=0u;j<4u;j++){m[j*2u]=vec4<f32>((vec4<u32>(q[j])>>lo)&vec4<u32>(15u))-8.0;m[j*2u+1u]=vec4<f32>((vec4<u32>(q[j])>>hi)&vec4<u32>(15u))-8.0;}" +
      "for(var t=0u;t<g.t;t++){let o=(t*p.k+i*32u)>>2u;a[t]+=c*(dot(m[0],x[o])+dot(m[1],x[o+1u])+dot(m[2],x[o+2u])+dot(m[3],x[o+3u])+dot(m[4],x[o+4u])+dot(m[5],x[o+5u])+dot(m[6],x[o+6u])+dot(m[7],x[o+7u]));}}" +
      "let yo=select(0u,(g.c%6u)*14u*p.n,p.ring==1u);" +
      "for(var t=0u;t<g.t;t++){var v=a[t]+b[n];if(p.act==1u){v=v/(1.0+exp(clamp(-v,-60.0,60.0)));}if(p.act==2u){v=v*32.0;}y[yo+t*p.n+n]=v;}}",
    ln: G + "@group(0)@binding(0)var<storage,read>x:array<vec4<f32>>;@group(0)@binding(1)var<storage,read>w:array<vec4<f32>>;" +
      "@group(0)@binding(2)var<storage,read_write>y:array<vec4<f32>>;@group(0)@binding(3)var<uniform>g:G;\n" +
      "@compute @workgroup_size(1)fn main(@builtin(global_invocation_id)id:vec3<u32>){let o=id.x*256u;if(id.x>=g.t){return;}" +
      "var m=0.0;for(var i=0u;i<256u;i++){m+=dot(x[o+i],vec4<f32>(1.0));}m/=1024.0;var v=0.0;for(var i=0u;i<256u;i++){let d=x[o+i]-m;v+=dot(d,d);}" +
      "let r=inverseSqrt(v/1024.0+1e-5);for(var i=0u;i<256u;i++){y[o+i]=(x[o+i]-m)*r*w[i]+w[256u+i];}}",
    ax: "@group(0)@binding(0)var<storage,read>x:array<vec4<f32>>;@group(0)@binding(1)var<storage,read_write>y:array<vec4<f32>>;override A:f32=1.0;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){y[id.x]+=A*x[id.x];}",
    att: G + "@group(0)@binding(0)var<storage,read>q:array<vec4<f32>>;@group(0)@binding(1)var<storage,read>k:array<vec4<f32>>;" +
      "@group(0)@binding(2)var<storage,read>v:array<vec4<f32>>;@group(0)@binding(3)var<storage,read>r:array<vec4<f32>>;" +
      "@group(0)@binding(4)var<storage,read>uv:array<vec4<f32>>;@group(0)@binding(5)var<storage,read_write>y:array<vec4<f32>>;@group(0)@binding(6)var<uniform>g:G;\n" +
      "@compute @workgroup_size(1)fn main(@builtin(global_invocation_id)id:vec3<u32>){let i=id.x;let h=id.y;if(i>=g.t){return;}" +
      "var a:array<vec4<f32>,32>;var b:array<vec4<f32>,32>;for(var d=0u;d<32u;d++){let z=q[i*256u+h*32u+d];a[d]=z+uv[h*32u+d];b[d]=z+uv[256u+h*32u+d];}" +
      "var e:array<f32,84>;var top=-1e30;let now=g.c%6u;let have=min(g.c,5u);" +
      "for(var s=0u;s<6u;s++){let age=(now+6u-s)%6u;let n=select(0u,select(14u,g.t,age==0u),age<=have);" +
      "for(var j=0u;j<n;j++){let ko=(s*14u+j)*256u+h*32u;let ro=(age*14u+i+13u-j)*256u+h*32u;var c=0.0;for(var d=0u;d<32u;d++){c+=dot(a[d],k[ko+d])+dot(b[d],r[ro+d]);}c*=0.08838834764831845;e[s*14u+j]=c;top=max(top,c);}}" +
      "var o:array<vec4<f32>,32>;var z=0.0;" +
      "for(var s=0u;s<6u;s++){let age=(now+6u-s)%6u;let n=select(0u,select(14u,g.t,age==0u),age<=have);" +
      "for(var j=0u;j<n;j++){let c=exp(max(e[s*14u+j]-top,-80.0));z+=c;let vo=(s*14u+j)*256u+h*32u;for(var d=0u;d<32u;d++){o[d]+=c*v[vo+d];}}}" +
      "for(var d=0u;d<32u;d++){y[i*256u+h*32u+d]=o[d]/z;}}",
    glu: G + "@group(0)@binding(0)var<storage,read>x:array<vec4<f32>>;@group(0)@binding(1)var<storage,read_write>y:array<vec4<f32>>;@group(0)@binding(2)var<uniform>g:G;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let t=id.y;if(t>=g.t){return;}let i=t*512u+id.x;" +
      "y[((g.c%2u)*14u+t)*256u+id.x]=x[i]/(1.0+exp(clamp(-x[i+256u],vec4<f32>(-60.0),vec4<f32>(60.0))));}",
    dw: G + "@group(0)@binding(0)var<storage,read>x:array<f32>;@group(0)@binding(1)var<storage,read>w:array<f32>;@group(0)@binding(2)var<storage,read_write>y:array<f32>;@group(0)@binding(3)var<uniform>g:G;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let t=id.y;let c=id.x;if(t>=g.t){return;}let cur=(g.c%2u)*14u;let old=14u-cur;var a=0.0;" +
      "for(var m=0u;m<9u;m++){let p=t+m;var r=cur+p-8u;if(p<8u){if(g.c==0u){continue;}r=old+6u+p;}a+=w[c*9u+m]*x[r*1024u+c];}" +
      "let v=a*w[9216u+c]+w[10240u+c];y[t*1024u+c]=v/(1.0+exp(clamp(-v,-60.0,60.0)));}",
    c0: "struct S{ih:u32,iw:u32,oh:u32,ow:u32}@group(0)@binding(0)var<storage,read>x:array<f32>;@group(0)@binding(1)var<storage,read>w:array<f32>;@group(0)@binding(2)var<storage,read_write>y:array<f32>;@group(0)@binding(3)var<uniform>s:S;override DWISE:bool=false;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let c=id.x;let f=id.y;let t=id.z;if(t>=s.oh||f>=s.ow){return;}var a=w[2304u+c];" +
      "for(var i=0u;i<3u;i++){let r=t*2u+i;if(r<2u||r-2u>=s.ih){continue;}for(var j=0u;j<3u;j++){let q=f*2u+j;if(q<2u||q-2u>=s.iw){continue;}let k=(r-2u)*s.iw+q-2u;" +
      "a+=w[c*9u+i*3u+j]*x[select(k,k*256u+c,DWISE)];}}y[(t*s.ow+f)*256u+c]=select(max(a,0.0),a,DWISE);}",
    pw: "struct S{ih:u32,iw:u32,oh:u32,ow:u32}@group(0)@binding(0)var<storage,read>x:array<vec4<f32>>;@group(0)@binding(1)var<storage,read>w:array<vec4<f32>>;@group(0)@binding(2)var<storage,read_write>y:array<f32>;@group(0)@binding(3)var<uniform>s:S;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let c=id.x;let o=id.z*s.ow+id.y;if(id.z>=s.oh||id.y>=s.ow){return;}var a=w[16384u+(c>>2u)][c&3u];" +
      "for(var i=0u;i<64u;i++){a+=dot(w[c*64u+i],x[o*64u+i]);}y[o*256u+c]=max(a,0.0);}",
    flat: "struct S{drop:u32,t:u32}@group(0)@binding(0)var<storage,read>x:array<f32>;@group(0)@binding(1)var<storage,read_write>y:array<f32>;@group(0)@binding(2)var<uniform>s:S;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let c=id.x;let f=id.y;let t=id.z;if(t>=s.t){return;}y[t*4352u+c*17u+f]=x[((t+s.drop)*17u+f)*256u+c];}",
    emb: "struct S{id:u32,n:u32}@group(0)@binding(0)var<storage,read>w:array<u32>;@group(0)@binding(1)var<storage,read>s:array<u32>;@group(0)@binding(2)var<storage,read_write>y:array<f32>;@group(0)@binding(3)var<uniform>u:S;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let i=id.x;if(i>=640u){return;}if(u.id>16384u){y[i]=0.0;return;}let r=u.id*20u+(i>>5u);let q=(w[r*4u+((i&31u)>>3u)]>>((i&7u)*4u))&15u;" +
      "y[i]=(f32(q)-8.0)*unpack2x16float(s[r>>1u])[r&1u];}",
    lstm: "@group(0)@binding(0)var<storage,read>a:array<f32>;@group(0)@binding(1)var<storage,read>b:array<f32>;@group(0)@binding(2)var<storage,read_write>h:array<f32>;@group(0)@binding(3)var<storage,read_write>c:array<f32>;\n" +
      "fn s(v:f32)->f32{return 1.0/(1.0+exp(clamp(-v,-60.0,60.0)));}\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let i=id.x;if(i>=640u){return;}let n=s(a[i]+b[i]);let f=s(a[640u+i]+b[640u+i]);let g=tanh(clamp(a[1280u+i]+b[1280u+i],-20.0,20.0));let o=s(a[1920u+i]+b[1920u+i]);" +
      "let z=f*c[i]+n*g;c[i]=z;h[i]=o*tanh(clamp(z,-20.0,20.0));}",
    add: G + "@group(0)@binding(0)var<storage,read>e:array<f32>;@group(0)@binding(1)var<storage,read>p:array<f32>;@group(0)@binding(2)var<storage,read_write>y:array<f32>;@group(0)@binding(3)var<uniform>g:G;\n" +
      "@compute @workgroup_size(64)fn main(@builtin(global_invocation_id)id:vec3<u32>){let i=id.x;if(i>=640u||id.y>=g.t){return;}y[id.y*640u+i]=max(e[(g.c+id.y)*640u+i]+p[i],0.0);}",
    arg: G + "@group(0)@binding(0)var<storage,read>x:array<f32>;@group(0)@binding(1)var<storage,read_write>y:array<u32>;@group(0)@binding(2)var<uniform>g:G;\n" +
      "@compute @workgroup_size(1)fn main(@builtin(global_invocation_id)id:vec3<u32>){let t=id.x;if(t>=g.t){return;}let o=t*16390u;var b=0u;for(var i=1u;i<16385u;i++){if(x[o+i]>x[o+b]){b=i;}}" +
      "var d=0u;for(var i=1u;i<5u;i++){if(x[o+16385u+i]>x[o+16385u+d]){d=i;}}y[t*2u]=b;y[t*2u+1u]=d;}"
  };

  function half(u16) {
    var out = new Float32Array(u16.length);
    for (var i = 0; i < u16.length; i++) {
      var h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
      out[i] = e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : s * Infinity) : s * Math.pow(2, e - 25) * (1024 + m);
    }
    return out;
  }

  /* ix: index.json. getPart(part) -> Promise<Uint8Array>. Only one part is held at a time. */
  function create(gpu, ix, getPart, onPart) {
    var dev, U, small = {}, big = {}, pipes = {}, bufs = [], uni = {}, dead = false;
    var api = { chunk: chunk, pieces: ix.pieces, release: release, error: null, buffers: function () { return B; }, device: function () { return dev; } };
    function release() { dead = true; bufs.forEach(function (b) { try { b.destroy(); } catch (e) {} }); bufs = []; if (dev) { try { dev.destroy(); } catch (e) {} } }
    function buf(bytes, usage) { var b = dev.createBuffer({ size: Math.max(16, (bytes + 3) & ~3), usage: usage }); bufs.push(b); return b; }
    function work(floats) { return buf(floats * 4, U.STORAGE | U.COPY_SRC | U.COPY_DST); }
    function data(arr) { var b = buf(arr.byteLength, U.STORAGE | U.COPY_DST); dev.queue.writeBuffer(b, 0, arr); return b; }
    function uniform(vals) {
      var key = vals && vals.join(); if (key && uni[key]) return uni[key];
      var b = buf(16, U.UNIFORM | U.COPY_DST); if (vals) { dev.queue.writeBuffer(b, 0, new Uint32Array(vals)); uni[key] = b; } return b;
    }
    function group(pipe, list) { return dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: list.map(function (b, i) { return { binding: i, resource: { buffer: b } }; }) }); }
    function op(name, list, x, y, z) { return [pipes[name], group(pipes[name], list), x, y || 1, z || 1]; }
    function run(pass, ops) { for (var i = 0; i < ops.length; i++) { pass.setPipeline(ops[i][0]); pass.setBindGroup(0, ops[i][1]); pass.dispatchWorkgroups(ops[i][2], ops[i][3], ops[i][4]); } }
    function join(list) { var n = 0, o = 0, i; for (i = 0; i < list.length; i++) n += list[i].length; var a = new Float32Array(n); for (i = 0; i < list.length; i++) { a.set(list[i], o); o += list[i].length; } return a; }

    function loadParts() {
      var byPart = ix.parts.map(function () { return []; });
      ix.tensors.forEach(function (t) { byPart[t[3]].push(t); });
      return ix.parts.reduce(function (chain, part, i) {
        return chain.then(function () { return getPart(part, i); }).then(function (u8) {
          byPart[i].forEach(function (t) {
            var at = u8.byteOffset + t[4], la = t[5], lb = t[6];
            if (t[2] === "q4") {
              var s = buf(la, U.STORAGE | U.COPY_DST), w = buf(lb, U.STORAGE | U.COPY_DST);
              dev.queue.writeBuffer(s, 0, u8.buffer, at, la); dev.queue.writeBuffer(w, 0, u8.buffer, at + la, lb);
              big[t[0]] = { s: s, w: w, n: t[1][0], k: t[1][1] };
            } else if (t[2] === "f16") small[t[0]] = half(new Uint16Array(u8.buffer.slice(at, at + la)));
            else small[t[0]] = new Float32Array(u8.buffer.slice(at, at + la));
          });
          u8 = null;
          return dev.queue.onSubmittedWorkDone();
        }).then(function () { if (onPart) onPart(i + 1, ix.parts.length); });
      }, Promise.resolve());
    }

    var enc = [], dec = {}, B = {};
    function mm(name, x, y, act, ring, g) {
      var m = big[name + ".weight"], b = small[name + ".bias"];
      return op("mm", [m.w, m.s, data(b || new Float32Array(m.n)), x, y, uniform([m.k, m.n, act || 0, ring || 0]), g], Math.ceil(m.n / 64));
    }
    function build() {
      var l, i, F = 4;
      B.g = uniform(); B.dg = uniform(); B.one = uniform([1, 0, 0, 0]); B.tok = uniform(); B.fl = uniform(); B.s = [uniform(), uniform(), uniform()];
      B.x = work(121 * MEL); B.a0 = work(61 * 65 * 256); B.d1 = work(31 * 33 * 256); B.p1 = work(31 * 33 * 256); B.d2 = work(16 * 17 * 256); B.p2 = work(16 * 17 * 256); B.fx = work(STEP * 4352);
      B.r = [work(STEP * D), work(STEP * D)]; B.a = work(STEP * D); B.b = work(STEP * D * F); B.c = work(STEP * D); B.q = work(STEP * D);
      var C = function (n) { return "e.pre_encode.conv." + n; };
      var conv = function (n) { return data(join([small[C(n) + ".weight"], small[C(n) + ".bias"]])); };
      B.sub = [
        op("c0", [B.x, conv(0), B.a0, B.s[0]], 4, 65, 61), op("dws", [B.a0, conv(2), B.d1, B.s[1]], 4, 33, 31), op("pw", [B.d1, conv(3), B.p1, B.s[1]], 4, 33, 31),
        op("dws", [B.p1, conv(5), B.d2, B.s[2]], 4, 17, 16), op("pw", [B.d2, conv(6), B.p2, B.s[2]], 4, 17, 16), op("flat", [B.p2, B.fx, B.fl], 4, 17, STEP),
        mm("e.pre_encode.out", B.fx, B.r[0], 2, 0, B.g)];
      enc = B.sub.slice();
      // Relative places from 13 ahead to 83 behind, projected once per layer.
      var pe = new Float32Array(98 * D); for (i = 0; i < 97; i++) for (l = 0; l < D; l += 2) { var ang = (i - 13) * Math.exp(-l * Math.log(10000) / D); pe[i * D + l] = Math.sin(ang); pe[i * D + l + 1] = Math.cos(ang); }
      var tmp = work(STEP * D), px = work(STEP * D), g14 = uniform([14, 0, 0, 0]);
      for (l = 0; l < LAYERS; l++) {
        var N = "e.layers." + l + ".", R = B.r[l & 1], R2 = B.r[1 - (l & 1)], norm = function (n) { return data(join([small[N + n + ".weight"], small[N + n + ".bias"]])); };
        var pos = work(98 * D), K = work(SLOTS * STEP * D), V = work(SLOTS * STEP * D), Z = work(2 * STEP * D), po = mm(N + "self_attn.linear_pos", px, tmp, 0, 0, g14);
        for (i = 0; i < 7; i++) { dev.queue.writeBuffer(px, 0, pe, i * STEP * D, STEP * D); var ce = dev.createCommandEncoder(), cp = ce.beginComputePass(); run(cp, [po]); cp.end(); ce.copyBufferToBuffer(tmp, 0, pos, i * STEP * D * 4, STEP * D * 4); dev.queue.submit([ce.finish()]); }
        var bn = N + "conv.batch_norm.", w = small[bn + "weight"], bb = small[bn + "bias"], me = small[bn + "running_mean"], va = small[bn + "running_var"], cb = small[N + "conv.depthwise_conv.bias"], sc = new Float32Array(D), of = new Float32Array(D);
        for (i = 0; i < D; i++) { sc[i] = w[i] / Math.sqrt(va[i] + 1e-5); of[i] = ((cb ? cb[i] : 0) - me[i]) * sc[i] + bb[i]; }
        enc.push(op("ln", [R, norm("norm_feed_forward1"), B.a, B.g], STEP), mm(N + "feed_forward1.linear1", B.a, B.b, 1, 0, B.g), mm(N + "feed_forward1.linear2", B.b, B.c, 0, 0, B.g), op("axh", [B.c, R], 56),
          op("ln", [R, norm("norm_self_att"), B.a, B.g], STEP), mm(N + "self_attn.linear_q", B.a, B.q, 0, 0, B.g), mm(N + "self_attn.linear_k", B.a, K, 0, 1, B.g), mm(N + "self_attn.linear_v", B.a, V, 0, 1, B.g),
          op("att", [B.q, K, V, pos, data(join([small[N + "self_attn.pos_bias_u"], small[N + "self_attn.pos_bias_v"]])), B.a, B.g], STEP, HEADS), mm(N + "self_attn.linear_out", B.a, B.c, 0, 0, B.g), op("ax", [B.c, R], 56),
          op("ln", [R, norm("norm_conv"), B.a, B.g], STEP), mm(N + "conv.pointwise_conv1", B.a, B.b, 0, 0, B.g), op("glu", [B.b, Z, B.g], 4, STEP), op("dw", [Z, data(join([small[N + "conv.depthwise_conv.weight"], sc, of])), B.a, B.g], 16, STEP),
          mm(N + "conv.pointwise_conv2", B.a, B.c, 0, 0, B.g), op("ax", [B.c, R], 56),
          op("ln", [R, norm("norm_feed_forward2"), B.a, B.g], STEP), mm(N + "feed_forward2.linear1", B.a, B.b, 1, 0, B.g), mm(N + "feed_forward2.linear2", B.b, B.c, 0, 0, B.g), op("axh", [B.c, R], 56),
          op("ln", [R, norm("norm_out"), R2, B.g], STEP));
      }
      B.out = B.r[LAYERS & 1]; B.e = work(STEP * PRED); enc.push(mm("j.enc", B.out, B.e, 0, 0, B.g));
      B.em = work(PRED); B.g1 = work(PRED * 4); B.g2 = work(PRED * 4); B.h = work(PRED); B.cc = work(PRED); B.p = work(PRED); B.j = work(STEP * PRED); B.lg = work(STEP * OUT); B.am = work(STEP * 2); B.rd = buf(STEP * 8, U.MAP_READ | U.COPY_DST);
      var L = "d.prediction.dec_rnn.lstm.", em = big["d.prediction.embed.weight"];
      big["ih.weight"] = big[L + "weight_ih_l0"]; small["ih.bias"] = small[L + "bias_ih_l0"]; big["hh.weight"] = big[L + "weight_hh_l0"]; small["hh.bias"] = small[L + "bias_hh_l0"];
      dec.step = [op("emb", [em.w, em.s, B.em, B.tok], 10), mm("ih", B.em, B.g1, 0, 0, B.one), mm("hh", B.h, B.g2, 0, 0, B.one), op("lstm", [B.g1, B.g2, B.h, B.cc], 10), mm("j.pred", B.h, B.p, 0, 0, B.one)];
      dec.look = [op("add", [B.e, B.p, B.j, B.dg], 10, STEP), mm("j.joint_net.2", B.j, B.lg, 0, 0, B.dg), op("arg", [B.lg, B.am, B.dg], STEP)];
      return dev.queue.onSubmittedWorkDone().then(function () {
        // The place tables are made, so their weights can go.
        for (var q = 0; q < LAYERS; q++) { var m = big["e.layers." + q + ".self_attn.linear_pos.weight"]; m.w.destroy(); m.s.destroy(); }
        api.win = small["fe.window"]; api.fb = small["fe.fb"]; big = small = null;
      });
    }
    function set(b, vals) { dev.queue.writeBuffer(b, 0, new Uint32Array(vals)); }

    // One submit: any of encoder chunk, decoder step, then a look at up to LOOK frames. Resolves to [token, skip] pairs.
    function go(o) {
      var ce = dev.createCommandEncoder(), cp;
      if (o.zero) { ce.clearBuffer(B.h); ce.clearBuffer(B.cc); }
      cp = ce.beginComputePass();
      if (o.enc) run(cp, enc);
      if (o.tok != null) { set(B.tok, [o.tok, 0]); run(cp, dec.step); }
      if (o.n) { set(B.dg, [o.n, o.from]); run(cp, dec.look); }
      cp.end();
      if (o.n) ce.copyBufferToBuffer(B.am, 0, B.rd, 0, STEP * 8);
      dev.queue.submit([ce.finish()]);
      if (!o.n) return Promise.resolve(null);
      return B.rd.mapAsync(1).then(function () { var a = new Uint32Array(B.rd.getMappedRange().slice(0)); B.rd.unmap(); return a; });
    }

    /* mel: Float32Array [frames][128]; first: no remembered frames in it. Pushes word pieces onto st.ids. */
    function chunk(st, mel, frames, first) {
      if (dead) return Promise.reject(new Error("engine released"));
      var h1 = (frames >> 1) + 1, h2 = (h1 >> 1) + 1, h3 = (h2 >> 1) + 1, drop = first ? 0 : 2, T = Math.min(STEP, h3 - drop);
      if (T <= 0) return Promise.resolve();
      dev.queue.writeBuffer(B.x, 0, mel, 0, frames * MEL);
      set(B.s[0], [frames, 128, h1, 65]); set(B.s[1], [h1, 65, h2, 33]); set(B.s[2], [h2, 33, h3, 17]); set(B.fl, [drop, T]); set(B.g, [T, st.n]);
      var start = st.n === 0; st.n++;
      var t = 0, same = 0, base = 0, rows = Math.min(T, LOOK);
      function next(a) {
        while (t < T) {
          if (t - base >= rows) return look(null);
          var id = a[(t - base) * 2], skip = a[(t - base) * 2 + 1];
          if (id === VOCAB) { t += skip || 1; same = 0; continue; }
          st.ids.push(id); same++;
          if (skip) { t += skip; same = 0; } else if (same >= MAX_SYM) { t++; same = 0; }
          return look(id);
        }
        return null;
      }
      function look(id) { if (t >= T) return go({ tok: id }); base = t; rows = Math.min(T - t, LOOK); return go({ tok: id, from: t, n: rows }).then(next); }
      return go({ enc: true, zero: start, tok: start ? 0xffffffff : null, from: 0, n: rows }).then(next);
    }

    U = typeof GPUBufferUsage !== "undefined" ? GPUBufferUsage : { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128 };
    return gpu.requestAdapter({ powerPreference: "high-performance" }).then(function (a) {
      if (!a) throw new Error("no graphics adapter");
      return a.requestDevice();
    }).then(function (d) {
      dev = d; var names = Object.keys(SRC), err = null;
      dev.addEventListener("uncapturederror", function (e) { api.error = e.error && e.error.message; });
      dev.lost.then(function (i) { dead = true; if (api.onLost) api.onLost(i && i.message); });
      var make = function (name, src, consts) {
        return dev.createComputePipelineAsync({ layout: "auto", compute: { module: dev.createShaderModule({ code: src }), entryPoint: "main", constants: consts || {} } }).then(function (p) { pipes[name] = p; });
      };
      return Promise.all(names.map(function (n) { return make(n, SRC[n]); }).concat([make("axh", SRC.ax, { A: 0.5 }), make("dws", SRC.c0, { DWISE: 1 })]));
    }).then(loadParts).then(build).then(function () { return api; }, function (e) { api.release(); throw e; });
  }

  /* Sound to text pieces, as it arrives. Levels are set only from what was heard so far, as in the makers' stream_audio(). */
  function stream(eng, prior) {
    var st = { ids: [], n: 0 }, pcm = new Float32Array(0), off = 0, N = 0, frames = [], base = 0, done = 0, at = 0, sum = new Float64Array(MEL), sq = new Float64Array(MEL);
    var re = new Float64Array(512), im = new Float64Array(512), chain = Promise.resolve(), c0 = prior ? prior.n : 0;
    if (prior) for (var z = 0; z < MEL; z++) { sum[z] = c0 * prior.mean[z]; sq[z] = c0 * (prior.vari[z] + prior.mean[z] * prior.mean[z]); }
    function frame(i) {
      re.fill(0); im.fill(0);
      for (var k = 0; k < 400; k++) { var n = i * 160 - 200 + k; if (n < 0 || n >= N) continue; re[56 + k] = (pcm[n - off] - (n ? 0.97 * pcm[n - 1 - off] : 0)) * eng.win[k]; }
      fft(re, im); var f = new Float32Array(MEL), fb = eng.fb;
      for (var m = 0; m < MEL; m++) { var a = 0, o = m * 257; for (k = 0; k < 257; k++) if (fb[o + k]) a += fb[o + k] * (re[k] * re[k] + im[k] * im[k]); a = Math.log(a + 5.960464477539063e-8); f[m] = a; sum[m] += a; sq[m] += a * a; }
      return f;
    }
    function hear(final) {
      var ready = Math.floor(N / 160); if (!final) ready = Math.min(ready, N < 256 ? 0 : Math.floor((N - 256) / 160) + 1);
      while (done < ready) {
        frames.push(frame(done)); done++;
        if (done === at + (at ? CHUNK : FIRST)) cut();
      }
      var keep = Math.max(done * 160 - 201, 0); if (keep > off) { pcm = pcm.slice(keep - off); off = keep; }
      if (final && done + 1 - at >= (at ? 8 : 1) && done > at) cut();
    }
    function cut() {
      var first = at === 0, pre = first ? 0 : PRE, n = done - at, mel = new Float32Array((pre + n) * MEL), mean = new Float64Array(MEL), dev = new Float64Array(MEL), cnt = done + c0, m, i;
      for (m = 0; m < MEL; m++) { mean[m] = sum[m] / cnt; dev[m] = Math.sqrt(Math.max(0, (sq[m] - cnt * mean[m] * mean[m]) / Math.max(cnt - 1, 1))) + 1e-5; }
      for (i = 0; i < pre + n; i++) { var f = frames[at - pre + i - base]; for (m = 0; m < MEL; m++) mel[i * MEL + m] = (f[m] - mean[m]) / dev[m]; }
      at = done; var drop = at - PRE - base; if (drop > 0) { frames.splice(0, drop); base += drop; }
      chain = chain.then(function () { return eng.chunk(st, mel, pre + n, first); }).then(function () { if (self.onText) self.onText(text(eng.pieces, st.ids)); });
    }
    var self = {
      push: function (x) { var a = new Float32Array(pcm.length + x.length); a.set(pcm); a.set(x, pcm.length); pcm = a; N += x.length; hear(false); return chain; },
      finish: function () { hear(true); return chain.then(function () { return text(eng.pieces, st.ids); }); },
      waiting: function () { return chain; }, state: st, onText: null, sums: function () { return { n: done, sum: sum, sq: sq }; }
    };
    return self;
  }
  var COS = [], SIN = []; for (var ti = 0; ti < 256; ti++) { COS.push(Math.cos(2 * Math.PI * ti / 512)); SIN.push(-Math.sin(2 * Math.PI * ti / 512)); }
  function fft(re, im) {
    for (var i = 1, j = 0; i < 512; i++) { var b = 256; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= 512; len <<= 1) for (var h = len >> 1, q = 512 / len, s = 0; s < 512; s += len) for (var k = 0; k < h; k++) {
      var c = COS[k * q], d = SIN[k * q], x = re[s + k + h] * c - im[s + k + h] * d, y = re[s + k + h] * d + im[s + k + h] * c;
      re[s + k + h] = re[s + k] - x; im[s + k + h] = im[s + k] - y; re[s + k] += x; im[s + k] += y;
    }
  }
  function text(pieces, ids) {
    var out = "", bytes = [];
    function spill() { if (bytes.length) { out += new TextDecoder("utf-8").decode(new Uint8Array(bytes)); bytes = []; } }
    for (var i = 0; i < ids.length; i++) { var p = pieces[ids[i]] || "", m = /^<0x([0-9A-F]{2})>$/.exec(p); if (m) { bytes.push(parseInt(m[1], 16)); continue; } spill(); out += p === "<unk>" ? " \u2047 " : p; }
    spill(); return out.replace(/\u2581/g, " ").replace(/^ /, "");
  }
  /* ---- The app's side: download, save on the phone, listen. Same shape as mai-voice-mini.js, so voice.js can use either. ---- */
  var W = typeof window !== "undefined" ? window : null;
  var PACK = {
    id: "mai-voice-v2-live",
    baseUrl: "https://models.stewardmd.in/voice/mai-voice-v2.2-live-v1",
    index: { name: "index.json", bytes: 292668, sha256: "2fc859a3617db05a2ca3b0a8288581bde303e4bd0c4198822983a0e49855fc94" },
    idbName: "smd_mai_voice_v2_2_live_v1",
    totalBytes: 259645280,
    mb: 260,
    licence: "MIT (SraVaani-1.0-live by ARTPARK, IISc)"
  };
  var BUSY_KEY = "smd_mai_voice_v2_live_busy", IDLE_MS = 90000;

  function makeErr(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
  function idb(mode, fn) {
    return new Promise(function (res, rej) {
      if (!W || !W.indexedDB) { rej(makeErr("model-unavailable", "no storage")); return; }
      var open = W.indexedDB.open(PACK.idbName, 1);
      open.onupgradeneeded = function () { open.result.createObjectStore("files"); };
      open.onerror = function () { rej(open.error); };
      open.onsuccess = function () {
        var db = open.result, tx = db.transaction("files", mode), rq = fn(tx.objectStore("files"));
        tx.oncomplete = function () { db.close(); res(rq && rq.result); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error || rq.error || makeErr("storage-full", "could not save")); };
      };
    });
  }
  function saved(name) { return idb("readonly", function (s) { return s.get(name); }); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); }
  function check(f, ab) {
    if (ab.byteLength !== f.bytes) return Promise.reject(makeErr("bad-size", f.name + " has the wrong size"));
    return W.crypto.subtle.digest("SHA-256", ab).then(function (h) { if (hex(h) !== f.sha256) throw makeErr("bad-hash", f.name + " did not match"); return ab; });
  }
  // Read in pieces so the progress moves inside a 16 MB part too.
  function fetchFile(f, onBytes) {
    return W.fetch(PACK.baseUrl + "/" + f.name).then(function (r) {
      if (!r.ok) throw makeErr("model-unavailable", "HTTP " + r.status);
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (ab) { onBytes(ab.byteLength); return ab; });
      var out = new Uint8Array(f.bytes), at = 0, rd = r.body.getReader();
      function more() { return rd.read().then(function (c) { if (c.done) { if (at !== f.bytes) throw makeErr("bad-size", f.name + " is incomplete"); return out.buffer; } if (at + c.value.length > f.bytes) throw makeErr("bad-size", f.name + " is too long"); out.set(c.value, at); at += c.value.length; onBytes(c.value.length); return more(); }); }
      return more();
    }).then(function (ab) { return check(f, ab); });
  }
  function readIndex() { return saved(PACK.index.name).then(function (ab) { return ab ? JSON.parse(new TextDecoder("utf-8").decode(ab)) : null; }); }
  function isInstalled() { return saved("done").then(function (v) { return v === PACK.index.sha256; }, function () { return false; }); }

  var dl = null, dlSubs = [];
  function download(opts) {
    var cb = opts && opts.onProgress; if (typeof cb === "function") dlSubs.push(cb);
    if (dl) return dl;
    var got = 0, tell = function (n) { got += n; dlSubs.forEach(function (f) { try { f(Math.min(1, got / PACK.totalBytes)); } catch (e) {} }); };
    // A part already saved is kept, so a broken download goes on from where it stopped.
    function need(f) { return idb("readonly", function (s) { return s.count(f.name); }).then(function (n) { if (n) { tell(f.bytes); return null; } return fetchFile(f, tell).then(function (ab) { return idb("readwrite", function (s) { return s.put(ab, f.name); }); }); }); }
    try { if (W.navigator.storage && W.navigator.storage.persist) W.navigator.storage.persist().catch(function () {}); } catch (e) {}
    dl = need(PACK.index).then(readIndex).then(function (ix) {
      return ix.parts.reduce(function (c, p) { return c.then(function () { return need(p); }); }, Promise.resolve());
    }).then(function () { return idb("readwrite", function (s) { return s.put(PACK.index.sha256, "done"); }); }).then(function () {
      // Reclaim storage from the previous V2.0 cache on upgraded devices (best effort).
      try { if (W && W.indexedDB && W.indexedDB.deleteDatabase) W.indexedDB.deleteDatabase("smd_mai_voice_v2_live_v1"); } catch (e) {}
    });
    var over = function () { dl = null; dlSubs = []; };
    dl.then(over, over);
    return dl.then(function () { return true; });
  }

  var loaded = null, idle = 0, live = 0;
  function mark(on) { try { if (on) W.localStorage.setItem(BUSY_KEY, "1"); else W.localStorage.removeItem(BUSY_KEY); } catch (e) {} }
  function release() {
    if (idle) { W.clearTimeout(idle); idle = 0; }
    var p = loaded; loaded = null;
    return p ? p.then(function (e) { e.onLost = null; e.release(); }, function () {}) : Promise.resolve();
  }
  function rest() { if (idle) W.clearTimeout(idle); idle = W.setTimeout(function () { if (!live) release(); }, IDLE_MS); }
  function load() {
    if (loaded) { rest(); return loaded; }
    mark(true);
    var p = loaded = readIndex().then(function (ix) {
      if (!ix) throw makeErr("model-unavailable", "not downloaded");
      return create(W.navigator.gpu, ix, function (part) { return saved(part.name).then(function (ab) { if (!ab || ab.byteLength !== part.bytes) throw makeErr("model-unavailable", part.name + " is missing"); return new Uint8Array(ab); }); });
    });
    p.then(function (e) { mark(live > 0); e.onLost = function () { if (loaded === p) loaded = null; }; rest(); }, function () { mark(false); if (loaded === p) loaded = null; });
    return p;
  }
  function ensure(onProgress, onDownload) {
    return isInstalled().then(function (ok) { if (ok) return null; if (onDownload) onDownload(); return download({ onProgress: onProgress }); }).then(load);
  }
  function remove() {
    return release().then(isInstalled).then(function (had) {
      return new Promise(function (res) { var r = W.indexedDB.deleteDatabase(PACK.idbName); r.onsuccess = function () { res(had); }; r.onerror = r.onblocked = function () { res(false); }; });
    });
  }
  function transcribePCM(pcm, opts) {
    return ensure(opts && opts.onProgress).then(function (eng) {
      var s = stream(eng); live++;
      if (opts && opts.onPartial) s.onText = opts.onPartial;
      for (var i = 0; i < pcm.length; i += 16000) s.push(pcm.subarray(i, i + 16000));
      var end = function () { live--; rest(); };
      var r = s.finish(); r.then(end, end); return r;
    });
  }

  function startStream(opts) {
    opts = opts || {};
    var call = function (n, v) { if (typeof opts[n] === "function") { try { opts[n](v); } catch (e) {} } };
    var closed = false, eng = null, seg = null, ctx = null, mic = null, src = null, proc = null, counted = false;
    var quietFor = Number(opts.silenceEndpointMs) || 0, spoke = false, quiet = 0, last = "";
    function fresh() { seg = stream(eng); last = ""; seg.onText = function (t) { if (t && t !== last) { last = t; call("onPartial", t); } }; }
    function micOff() {
      try { if (proc) { proc.onaudioprocess = null; proc.disconnect(); } if (src) src.disconnect(); } catch (e) {}
      try { if (mic) mic.getTracks().forEach(function (t) { t.stop(); }); if (ctx) ctx.close(); } catch (e2) {}
      proc = src = mic = ctx = null;
    }
    function over() { if (counted) { counted = false; live--; if (!live) mark(false); rest(); } }
    function fail(code) { if (closed) return; closed = true; micOff(); over(); call("onError", code); }
    function broke() { fail("model-unavailable"); }
    function heard(ev) {
      if (closed || !seg) return;
      var x = new Float32Array(ev.inputBuffer.getChannelData(0)), i, e = 0;
      if (ctx && ctx.sampleRate !== 16000) x = to16k(x, ctx.sampleRate);
      seg.push(x).catch(broke);
      if (!quietFor) return;
      for (i = 0; i < x.length; i++) e += x[i] * x[i];
      e = Math.sqrt(e / Math.max(1, x.length));
      if (e > 0.012) { spoke = true; quiet = 0; } else if (spoke && e < 0.008) { quiet += x.length / 16; if (quiet >= quietFor) stop(); }
    }
    function flush() {
      if (closed || !seg) return Promise.resolve("");
      var s = seg; s.onText = null; fresh();
      return s.finish().then(function (t) { t = t.trim(); if (t) call("onFlush", t); return t; }, function () { broke(); return ""; });
    }
    function stop() {
      if (closed) return Promise.resolve("");
      closed = true; micOff(); call("onState", "transcribing");
      var p = seg ? seg.finish() : Promise.resolve("");
      return p.then(function (t) { return t.trim(); }, function () { return last.trim(); }).then(function (t) { over(); call("onFinal", t); return t; });
    }
    call("onState", "preparing");
    var md = W.navigator.mediaDevices;
    if (!md || !md.getUserMedia) { closed = true; W.setTimeout(function () { call("onError", "mic-unavailable"); }, 0); }
    else ensure(function (p) { call("onDownloadProgress", p); }, function () { call("onState", "downloading"); }).then(function (e) {
      if (closed) return null;
      eng = e; live++; counted = true; mark(true); e.onLost = function () { loaded = null; broke(); };
      return md.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    }).then(function (m) {
      if (!m) return;
      if (closed) { m.getTracks().forEach(function (t) { t.stop(); }); return; }
      mic = m; fresh();
      var AC = W.AudioContext || W.webkitAudioContext;
      // The phone's own resampler is better than ours; ours is only for a phone that refuses 16 kHz.
      try { ctx = new AC({ sampleRate: 16000 }); src = ctx.createMediaStreamSource(m); } catch (e) { if (ctx) ctx.close(); ctx = new AC(); src = ctx.createMediaStreamSource(m); }
      proc = ctx.createScriptProcessor(4096, 1, 1); proc.onaudioprocess = heard;
      src.connect(proc); proc.connect(ctx.destination);
      if (ctx.state === "suspended") ctx.resume();
      call("onState", "listening");
    }).catch(function (e) { fail(e && (e.name === "NotAllowedError" || e.name === "PermissionDeniedError") ? "mic-denied" : (e && e.code && typeof e.code === "string") ? e.code : "model-unavailable"); });
    return { engine: "Mai-Voice V2 Live (on-device)", mode: "stream", stop: stop, flush: flush, flushLive: flush };
  }
  function to16k(x, rate) {
    var n = Math.floor(x.length * 16000 / rate), out = new Float32Array(n), r = rate / 16000;
    for (var i = 0; i < n; i++) { var a = Math.floor(i * r), b = Math.min(x.length, Math.max(a + 1, Math.floor((i + 1) * r))), s = 0; for (var j = a; j < b; j++) s += x[j]; out[i] = s / (b - a); }
    return out;
  }

  var pub = {
    PACK: PACK, isInstalled: isInstalled, download: download, remove: remove, release: release, transcribePCM: transcribePCM, startStream: startStream,
    // True once this phone has shown it can run the model. The app offers it only then.
    supported: false,
    // iOS ends the page, without a word, when it runs out of memory. If that happened while the model was busy, say so once.
    diedLastTime: false,
    _internal: { create: create, stream: stream, text: text, half: half, SRC: SRC, check: check }
  };
  if (W && W.navigator && W.navigator.gpu) {
    try { pub.diedLastTime = W.localStorage.getItem(BUSY_KEY) === "1"; } catch (e) {}
    mark(false);
    pub.ready = W.navigator.gpu.requestAdapter().then(function (a) { return (pub.supported = !!a); }, function () { return false; });
    W.document.addEventListener("visibilitychange", function () { if (W.document.hidden && !live) release(); });
    W.addEventListener("pagehide", function () { mark(false); });
  } else pub.ready = Promise.resolve(false);
  return pub;
});
