(function (G, D) {
  "use strict";
  var assets = {}, all = [], loop = 0, gl, stage, program, size = 384, pending = false;
  var reduced = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)");
  function setup() {
    stage = D.createElement("canvas");
    stage.width = stage.height = size;
    gl = stage.getContext("webgl2", { alpha:true, antialias:true, preserveDrawingBuffer:false });
    if (!gl) return false;
    program = gl.createProgram();
    function shader(kind, src) {
      var part = gl.createShader(kind);
      gl.shaderSource(part, "#version 300 es\n" + src);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part));
      gl.attachShader(program,part);
    }
    shader(gl.VERTEX_SHADER, "layout(location=0) in vec3 pos;layout(location=1) in vec4 tint;layout(location=2) in vec3 normal;out vec3 worldNormal;uniform vec3 offset,shift;uniform vec4 spin,turn;out vec3 v,c;vec3 rot(vec4 q,vec3 p){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}void main(){worldNormal=rot(turn,rot(spin,normal));v=rot(turn,rot(spin,pos)+offset)+shift;c=tint.rgb;gl_Position=vec4(v.x*.66,(v.y-.13)*.66,-v.z*.32,1.-v.z*.085);}");
    shader(gl.FRAGMENT_SHADER, "precision highp float;in vec3 v,c,worldNormal;out vec4 color;uniform float flush;void main(){vec3 n=normalize(worldNormal);vec3 light=normalize(vec3(-.52,.74,.84));float k=.6+.54*max(dot(n,light),0.);float gloss=.13*pow(max(dot(n,normalize(light+vec3(0,0,1))),0.),24.);vec3 base=mix(c,vec3(.85,.06,.085),flush);color=vec4(pow(base*k+gloss*min(1.,length(base)*3.),vec3(.45455)),1.);}");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
    ["offset","shift","spin","turn","flush"].forEach(function(k){program[k]=gl.getUniformLocation(program,k);});
    stage.addEventListener("webglcontextlost",function(){ all.forEach(fallback);gl=null;assets={}; });
    return true;
  }
  function parse(data) {
    var view=new DataView(data),len=view.getUint32(12,true),base=28+len;
    var doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,len)));
    function values(id){
      var a=doc.accessors[id],v=doc.bufferViews[a.bufferView],T=a.componentType===5126?Float32Array:a.componentType===5125?Uint32Array:Uint8Array;
      return new T(data,base+v.byteOffset,v.byteLength/T.BYTES_PER_ELEMENT);
    }
    function upload(type,arr){
      var b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,arr,gl.STATIC_DRAW);
    }
    var parts=doc.nodes.map(function(node,i){
      if(!i)return {pos:[0,0,0]};
      var prim=doc.meshes[node.mesh].primitives[0],idx=values(prim.indices),vao=gl.createVertexArray();
      gl.bindVertexArray(vao);
      upload(gl.ARRAY_BUFFER,values(prim.attributes.POSITION));
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
      upload(gl.ARRAY_BUFFER,values(prim.attributes.COLOR_0));
      gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.UNSIGNED_BYTE,true,0,0);
      upload(gl.ARRAY_BUFFER,values(prim.attributes.NORMAL));
      gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,3,gl.FLOAT,false,0,0);
      upload(gl.ELEMENT_ARRAY_BUFFER,idx);
      return {vao:vao,count:idx.length,pos:node.translation,name:node.name};
    }),clips={};
    doc.animations.forEach(function(anim){
      var times=values(anim.samplers[0].input);
      clips[anim.name]={duration:times[times.length-1],frames:times.length,tracks:anim.channels.map(function(ch){
        return {node:ch.target.node,key:ch.target.path,arr:values(anim.samplers[ch.sampler].output)};
      })};
    });
    return {parts:parts,clips:clips};
  }
  function load(name) {
    if (!assets[name]) assets[name]=new Promise(function(resolve,reject){
      var X=G.CapacitorWebXMLHttpRequest && G.CapacitorWebXMLHttpRequest.fullObject || G.XMLHttpRequest;
      var xhr=new X();
      xhr.open("GET","/prep/buddies/"+name+".glb",true);xhr.responseType="arraybuffer";
      xhr.onload=function(){try{resolve(parse(xhr.response));}catch(e){reject(e);}};
      xhr.onerror=reject;xhr.send();
    });
    return assets[name];
  }
  function yaw(q,a) {
    var s=Math.sin(a/2),c=Math.cos(a/2);
    return [q[0]*c+q[2]*s,q[1]*c+q[3]*s,q[2]*c-q[0]*s,q[3]*c-q[1]*s];
  }
  var identity=[0,0,0,1],faces={happy:"Correct",proud:"Correct",sad:"Wrong",cry:"Slump",sleep:"Sleep",drowsy:"Sleep",think:"Think",tense:"Tense",panic:"Panic"};
  function draw(o,now) {
    var el=o.el,m=o.model,still=o.reduce||reduced&&reduced.matches,t=(now-o.start)/1000;
    var name=o.action||faces[el.dataset.face]||(el.dataset.pose==="wave"?"Wave":"Idle");
    if(o.thumb&&!o.action&&o.el.parentNode.classList.contains("pnb-feature")&&!still){var seq=["Idle","Wave","Idle","Correct","Think","Streak","Sleep","Perfect"];name=seq[Math.floor(t/3)%seq.length];t=t%3;}
    if(o.action&&t>m.clips[o.action].duration){o.action=null;o.start=now;t=0;name=faces[el.dataset.face]||"Idle";}
    var clip=m.clips[name],phase=(t/clip.duration)%1;
    var angle=o.angle;
    if(!still&&!o.drag&&!o.manual&&name!=="Perfect"){
      if(o.thumb){
        var factor=o.speed;
        var sec=(now-o.birth)*factor/1000,lap=(sec+o.index*.31)%10;
        angle=.70*Math.sin(sec*1.42+o.index*.8);
        if(lap<3.7)angle+=Math.PI*(1-Math.cos(lap/3.7*Math.PI));
      }else angle=.24*Math.sin(now*.0016);
    }
    if(still)phase=name==="Idle"?0:.42;
    if(o.reset){angle=o.angle*(1-Math.min(1,(now-o.reset)/600));if(now-o.reset>600){o.manual=false;o.reset=0;o.angle=0;o.birth=now+o.index*310/o.speed;}}
    o.visibleAngle=angle;
    var f=Math.floor(phase*(clip.frames-1)),parts=m.parts;
    parts.forEach(function(p){p.spin=identity;p.offset=p.pos;p.hidden=false;});
    clip.tracks.forEach(function(tr){
      var p=parts[tr.node],a=tr.arr;
      if(tr.key==="scale")p.hidden=!a[f*3];
      else if(tr.key==="rotation")p.spin=a.subarray(f*4,f*4+4);
      else p.offset=a.subarray(f*3,f*3+3);
    });
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform4fv(program.turn,yaw(parts[0].spin,angle));gl.uniform3fv(program.shift,parts[0].offset);
    for(var i=1;i<parts.length;i++){
      var part=parts[i];if(part.hidden)continue;
      gl.uniform1f(program.flush,part.name==="body"?(el.classList.contains("t2")? 0.76:el.classList.contains("t1")? 0.4:0):0);
      gl.uniform4fv(program.spin,part.spin);gl.uniform3fv(program.offset,part.offset);
      gl.bindVertexArray(part.vao);gl.drawElements(gl.TRIANGLES,part.count,gl.UNSIGNED_INT,0);
    }
    var ctx=o.ctx;ctx.clearRect(0,0,size,size);ctx.drawImage(stage,0,0);
    el.classList.add("pnm-live");o.last=now;
  }
  function fallback(o){o.el.classList.remove("pnm-live");o.canvas.remove();o.dead=true;}
  function frame(now){
    loop=0;
    all=all.filter(function(o){
      if(o.dead||!D.documentElement.contains(o.el))return false;
      if(o.model&&!o.el.classList.contains("hid")&&now-o.last>(o.drag?16:42)){
        var b=o.el.getBoundingClientRect();
        if(b.width&&b.bottom>0&&b.top<G.innerHeight){
          try{draw(o,now);}catch(e){fallback(o);}
        }
      }
      return !o.dead;
    });
    if(all.length)loop=G.requestAnimationFrame(frame);
  }
  function attach(el,name,index,reduce){
    if(!el||el.querySelector("canvas.pnm-model"))return;
    try{if(!gl&&!setup())return;}catch(e){return;}
    var canvas=D.createElement("canvas");canvas.className="pnm-model";canvas.width=canvas.height=size;
    el.insertBefore(canvas,el.firstChild);
    var o={el:el,canvas:canvas,ctx:canvas.getContext("2d"),index:index,thumb:el.classList.contains("pnm-thumb"),birth:performance.now(),angle:0,start:performance.now(),last:-100,reduce:reduce};
    var energy;
    try {energy=G.localStorage.getItem("smd_prep_energy");} catch (ignored) {}
    o.speed=energy==="2"?1.25:energy==="0"? 0.58:1;
    all.push(o);
    load(name).then(function(model){o.model=model;o.birth=o.start=performance.now();},function(){fallback(o);});
    if(!loop)loop=G.requestAnimationFrame(frame);
    var hit=o.thumb?el.parentNode:el;
    if(o.thumb){
      var x,origin,suppress=false;hit.addEventListener("click",function(e){if(!suppress||!e.detail){o.action="Perfect";o.start=performance.now();o.birth=o.start-4000;}});
      hit.addEventListener("pointerdown",function(e){x=e.clientX;origin=o.visibleAngle||0;suppress=false;o.reset=0;});
      hit.addEventListener("pointermove",function(e){
        if(x==null||Math.abs(e.clientX-x)<5&&!o.drag)return;
        if(!o.drag)hit.setPointerCapture(e.pointerId);
        suppress=o.drag=o.manual=true;o.angle=origin+(e.clientX-x)*.042;
      });
      function end(){x=null;if(o.drag){o.drag=false;o.angle=Math.atan2(Math.sin(o.angle),Math.cos(o.angle));o.reset=performance.now();}}
      hit.addEventListener("pointerup",end);hit.addEventListener("pointercancel",end);
      hit.addEventListener("click",function(e){if(suppress&&e.detail){e.preventDefault();e.stopImmediatePropagation();suppress=false;}},true);
    }
    return function(action){o.action=action;o.start=performance.now();};
  }
  G.PN_MODEL={attach:attach,picker:function(){
    if(pending)return;pending=true;
    G.requestAnimationFrame(function(){
      pending=false;
      var items=D.querySelectorAll(".pnm-thumb[data-look]");
      for(var i=0;i<items.length;i++){var el=items[i],id=el.dataset.look;attach(el,id.charAt(0).toUpperCase()+id.slice(1),i,false);}
    });
  }};
})(window,document);
