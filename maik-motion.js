(function (G,D) {
  "use strict";
  var models={},actors=[],loop,stage,gl,program,reduce=G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)");
  function init(){
    stage=D.createElement("canvas");stage.width=stage.height=640;
    gl=stage.getContext("webgl2",{antialias:true,alpha:true});
    if(!gl)return false;
    program=gl.createProgram();
    function shader(type,src){
      var s=gl.createShader(type);gl.shaderSource(s,"#version 300 es\n"+src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
    }
    shader(gl.VERTEX_SHADER,[
      "layout(location=0) in vec3 p; layout(location=1) in vec3 normal; layout(location=2) in vec4 color;",
      "layout(location=3) in vec4 joints; layout(location=4) in vec4 weights;",
      "uniform vec4 q[36]; uniform vec3 shift[36]; uniform vec3 camera; out vec3 n,c;",
      "vec3 rot(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}",
      "void main(){vec3 v=vec3(0);n=vec3(0);c=color.rgb;",
      "for(int i=0;i<4;i++){int j=int(joints[i]);v+=weights[i]*(rot(q[j],p)+shift[j]);n+=weights[i]*rot(q[j],normal);}",
      "vec4 turn=vec4(0,sin(camera.x*.5),0,cos(camera.x*.5));v=rot(turn,v);n=rot(turn,n);",
      "gl_Position=vec4(v.x*camera.y,v.y*camera.y+camera.z,-v.z*.55,1.-v.z*.055);}"].join("\n"));
    shader(gl.FRAGMENT_SHADER,"precision highp float; in vec3 n,c;out vec4 pixel;void main(){vec3 N=normalize(n);float light=.79+.31*max(0.,dot(N,normalize(vec3(-.38,.64,.72))))+.12*pow(1.-abs(N.z),3.);pixel=vec4(pow(max(c*light,vec3(0.)),vec3(.454545)),1.);}");
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
    program.q=gl.getUniformLocation(program,"q[0]");program.s=gl.getUniformLocation(program,"shift[0]");program.camera=gl.getUniformLocation(program,"camera");
    stage.addEventListener("webglcontextlost",function(){actors.forEach(dispose);gl=null;models={};});
    return true;
  }
  function decode(bin){
    var len=new DataView(bin).getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bin,20,len)));
    function data(id){
      var a=doc.accessors[id],b=doc.bufferViews[a.bufferView],T=a.componentType===5126?Float32Array:a.componentType===5125?Uint32Array:Uint8Array;
      return new T(bin,len+28+b.byteOffset,b.byteLength/T.BYTES_PER_ELEMENT);
    }
    function send(target,a){gl.bindBuffer(target,gl.createBuffer());gl.bufferData(target,a,gl.STATIC_DRAW);}
    var mesh=doc.meshes[0].primitives[0],vao=gl.createVertexArray(),clips={},parents=[-1],nodes=doc.nodes.slice(1),ib=data(doc.skins[0].inverseBindMatrices);
    gl.bindVertexArray(vao);
    ["POSITION","NORMAL","COLOR_0","JOINTS_0","WEIGHTS_0"].forEach(function(key,i){
      send(gl.ARRAY_BUFFER,data(mesh.attributes[key]));gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i<2?3:4,i===2||i===3?gl.UNSIGNED_BYTE:gl.FLOAT,i===2,0,0);
    });
    var indices=data(mesh.indices);send(gl.ELEMENT_ARRAY_BUFFER,indices);
    nodes.forEach(function(node,i){(node.children||[]).forEach(function(j){parents[j-1]=i;});});
    doc.animations.forEach(function(clip){
      var times=data(clip.samplers[0].input);
      clips[clip.name]={duration:times[times.length-1],frames:times.length,values:clip.samplers.map(function(s){return new Float32Array(data(s.output));})};
    });
    return {vao:vao,count:indices.length,clips:clips,parents:parents,nodes:nodes,ib:new Float32Array(ib)};
  }
  function load(id){
    if(!models[id])models[id]=new Promise(function(resolve,reject){
      var X=G.CapacitorWebXMLHttpRequest&&G.CapacitorWebXMLHttpRequest.fullObject||G.XMLHttpRequest,x=new X();
      x.open("GET","/maik-models/"+id+".glb",true);x.responseType="arraybuffer";
      x.onload=function(){try{resolve(decode(x.response));}catch(e){reject(e);}};x.onerror=reject;x.send();
    });
    return models[id];
  }
  function mul(a,b){
    var x=a[0],y=a[1],z=a[2],w=a[3],X=b[0],Y=b[1],Z=b[2],W=b[3];
    return [w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z];
  }
  function moved(r,v,p){
    var d=mul(mul(r,[v[0],v[1],v[2],0]),[-r[0],-r[1],-r[2],r[3]]);
    return [d[0]+p[0],d[1]+p[1],d[2]+p[2]];
  }
  function pose(o,now,paused){
    var m=o.model,clip=m.clips[o.act],t=paused?0:((Math.max(0,now-o.start))*.001/clip.duration)%1,f=t*(clip.frames-1),i=Math.floor(f),u=f-i;
    var world=[],joint=[],blend=Math.min(1,Math.max(0,now-o.start)/(o.perching?540:270));
    blend=blend*blend*(3-2*blend);
    o.local=clip.values.map(function(a,j){
      var k=j?4:3,b=[],old=o.from&&o.from[j];
      for(var l=0;l<k;l++){
        var v=a[k*i+l]*(1-u)+a[k*(i+1)+l]*u;
        b.push(old?old[l]*(1-blend)+blend*v:v);
      }
      if(j){var length=Math.sqrt(b.reduce(function(sum,x){return sum+x*x;},0));b=b.map(function(x){return x/length;});}
      return b;
    });
    m.nodes.forEach(function(n,j){
      var k=m.parents[j],r=o.local[j+1];
      world[j]=j?mul(world[k],r):r;
      joint[j]=j?moved(world[k],n.translation,joint[k]):o.local[0];
      o.q.set(world[j],4*j);o.s.set(moved(world[j],m.ib.subarray(j*16+12,j*16+15),joint[j]),3*j);
    });
  }
  function dispose(o){o.dead=true;o.canvas.remove();if(o.svg)o.svg.style.visibility="";}
  function frame(now){
    loop=0;
    actors=actors.filter(function(o){
      if(o.dead||!D.documentElement.contains(o.el))return false;
      if(!o.model||now-o.last<32)return true;
      var b=o.el.getBoundingClientRect(),still=o.still||reduce&&reduce.matches;
      if(!b.width||!b.height||b.bottom<0||b.top>G.innerHeight||still&&o.last>0)return true;
      try{
        var elapsed=(now-o.birth)*.001,turn=o.turn===null? 0.23*Math.sin(elapsed*1.3):o.turn;
        if(o.auto&&!still){
          var seq=["Wave","Walk","SitKick","SitDance","SitWave","SitPeek","Think","Explain","Run","Nod","Hop","Listen","SitDoze","Idle"];
          var slot=Math.floor(elapsed/3)%seq.length;
          o.play(seq[slot]);
          turn=(o.act==="Walk"||o.act==="Run")? 0.94:.3*Math.sin(elapsed*1.9);
        }
        if(o.turn!==null)turn=o.turn;
        var targetYaw=o.userYaw!==null?o.userYaw:turn;
        if(o.yaw==null){o.yaw=targetYaw;}
        else{
          var dt=o.last?Math.min(0.08,Math.max(0.001,(now-o.last)*0.001)):0.033;
          var rate=o.dragging?26:10;
          o.yaw+=(targetYaw-o.yaw)*(1-Math.exp(-rate*dt));
          if(Math.abs(targetYaw-o.yaw)<0.0005)o.yaw=targetYaw;
        }
        turn=o.yaw;
        pose(o,now,still);
        if(o.ledge){
          var progress=Math.min(1,Math.max(0,now-o.start)/540);
          progress=progress*progress*(3-2*progress);
          o.drop=(o.oldDrop||0)*(1-progress)+(/^Sit/.test(o.act)?(o.id==="bot"?1:37):0)*progress;
          o.canvas.style.bottom=(-7-o.drop)+"px";
        }
        var size=o.canvas.width;
        gl.viewport(0,0,size,size);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform4fv(program.q,o.q);gl.uniform3fv(program.s,o.s);
        gl.uniform3f(program.camera,still?0:turn,o.act==="Hop"? 0.765:.91,o.act==="Hop"?-.13:o.id==="bot"?-.09:0);
        gl.bindVertexArray(o.model.vao);gl.drawElements(gl.TRIANGLES,o.model.count,gl.UNSIGNED_INT,0);
        o.ctx.clearRect(0,0,size,size);o.ctx.drawImage(stage,0,640-size,size,size,0,0,size,size);
        if(o.svg)o.svg.style.visibility="hidden";
        o.last=now;
      }catch(e){dispose(o);}
      return !o.dead;
    });
    if(actors.length)loop=requestAnimationFrame(frame);
  }
  function attach(el,id,opts){
    if(!el||!/^(attending|oncall|bot)$/.test(id))return;
    try{if(!gl&&!init())return;}catch(e){return;}
    var canvas=D.createElement("canvas");canvas.width=canvas.height=opts.large?640:192;
    canvas.style.cssText="position:absolute;left:50%;bottom:0;height:100%;width:auto;transform:translateX(-50%);pointer-events:none";
    var o={el:el,id:id,canvas:canvas,svg:el.querySelector("svg"),ctx:canvas.getContext("2d"),last:0,birth:performance.now(),start:performance.now(),q:new Float32Array(144),s:new Float32Array(108),act:"Idle",auto:opts.auto,turn:null,userYaw:null,dragging:false,still:opts.reduce};
    el.appendChild(canvas);actors.push(o);
    o.play=function(act){if(act!==o.act){o.oldDrop=o.drop||0;o.perching=/^Sit/.test(act)||/^Sit/.test(o.act);o.act=act;o.start=performance.now();o.from=o.local;}};
    o.destroy=function(){dispose(o);};
    load(id).then(function(m){o.model=m;o.birth=o.start=performance.now();},function(){dispose(o);});
    if(!loop)loop=requestAnimationFrame(frame);
    return o;
  }
  G.MaiKMotion={attach:attach};
})(window,document);
