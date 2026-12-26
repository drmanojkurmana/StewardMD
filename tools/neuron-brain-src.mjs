/* Neûron 3D brain, step 1: read a Z-Anatomy FBX into plain numbers for tools/neuron-brain.py. Dev only.
     git clone --filter=blob:none --no-checkout --depth 1 -b PC-Version https://github.com/LluisV/Z-Anatomy
     git checkout HEAD -- Resources/Models/FBX/NervousSystem100.fbx Resources/Models/FBX/CardioVascular41.fbx     (CC BY-SA 4.0)
     npm i three@0.170.0 ; node tools/neuron-brain-src.mjs NervousSystem100.fbx <work>/nervous
   Writes <out>.json (name, parents, offset, points) and <out>.bin (float32 triangles, cm: x to the patient's left, y up, z to the front). */
import fs from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
globalThis.window = globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) };
const [src, out] = process.argv.slice(2), b = fs.readFileSync(src), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), list = [], parts = [], v = new THREE.Vector3(); let off = 0; g.updateMatrixWorld(true);
g.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(a, i * 3); const up = []; for (let q = o.parent; q; q = q.parent) up.push(q.name); list.push({ name: o.name, up, off, n: p.count }); parts.push(Buffer.from(a.buffer)); off += a.byteLength; });
fs.writeFileSync(out + '.json', JSON.stringify(list)); fs.writeFileSync(out + '.bin', Buffer.concat(parts)); console.log(list.length, 'meshes');
