// node tree.mjs preset seed out.json : ez-tree geometry for Blender
import { writeFileSync } from 'node:fs';
const el=()=>({style:{},addEventListener(){},removeEventListener(){},setAttribute(){},getContext(){return null},set src(v){}});
globalThis.document={createElementNS:el,createElement:el};globalThis.window=globalThis;globalThis.Image=function(){return el()};
const {Tree}=await import('@dgreenheck/ez-tree');
const [p,seed,out,over]=process.argv.slice(2);const t=new Tree();t.loadPreset(p);t.options.seed=+seed;if(over){const o=JSON.parse(over);for(const k in o){const a=k.split('.');let x=t.options;while(a.length>1)x=x[a.shift()];x[a[0]]=o[k]}}t.generate();
const g=m=>{const a=m.geometry,f=(n,d)=>Array.from(a.attributes[n].array,v=>+v.toFixed(d));return{p:f('position',3),u:f('uv',3),i:Array.from(a.index.array)}};
const o={b:g(t.branchesMesh),l:g(t.leavesMesh)};writeFileSync(out,JSON.stringify(o));console.log(p,'branch tris',o.b.i.length/3,'leaf tris',o.l.i.length/3, JSON.stringify(t.options.leaves).slice(0,300));
process.exit(0)
