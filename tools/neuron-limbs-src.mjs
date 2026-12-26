/* Neûron single nerves, step 1: read a Z-Anatomy FBX with its material groups (tendon, muscle) into plain numbers for tools/neuron-limbs.py. Dev only.
   node tools/neuron-limbs-src.mjs MuscularSystem100.fbx <work>/mus (then SkeletalSystem100 bon, NervousSystem100 ner, CardioVascular41 ves). cm, y up. */
import fs from 'node:fs';import * as THREE from 'three';import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
globalThis.window = globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) };
const [src, out] = process.argv.slice(2), b = fs.readFileSync(src), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), list = [], parts = [], v = new THREE.Vector3(); let off = 0; g.updateMatrixWorld(true);
g.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(a, i * 3);
 const M = Array.isArray(o.material) ? o.material : [o.material], G = o.geometry.groups.length ? o.geometry.groups.map((q) => [q.start, q.count, M[q.materialIndex]?.name]) : [[0, p.count, M[0]?.name]]; const up = []; let q = o.parent; while (q) { up.push(q.name); q = q.parent; }
 list.push({ name: o.name, up, off, n: p.count, g: G, col: M.map((m) => m.color ? m.color.getHexString() : '') }); parts.push(Buffer.from(a.buffer)); off += p.count; });
fs.writeFileSync(out + '.json', JSON.stringify(list)); fs.writeFileSync(out + '.bin', Buffer.concat(parts)); console.log(list.length);
