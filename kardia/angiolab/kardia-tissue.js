/* Living tissue for the 3D heart of AngioLAB. It imports the lab's bundle, so it runs the moment that has started, before any mesh arrives; the bundle is not touched.
 * The lab builds its heart from named meshes (lv, rv, la, ra, aorta ...) and hands them to add() of its three.js. Here each one gets the tissue recipe
 * that AnatoScale uses (tissue-core.mjs), with light and fat worked out beforehand (tools/kardia-tissue.py). Its see-through and rim stay as they are.
 * Whatever goes wrong, the lab keeps its own look. */
import * as L from "./assets/index-DN5WvsiQ.js";
import { dress, detailCanvas, material, readLight, litArray } from "../../tissue-core.mjs";

const T = { Color: L.s, Vector4: function (x, y, z, w) { return [x, y, z, w]; } };
const KIND = { lv: "heart", rv: "heart", la: "atrium", ra: "atrium", aorta: "artery", pulmonary_trunk: "pulmArtery", pulmonary_arteries: "pulmArtery", pulmonary_veins: "artery", svc: "vein", ivc: "vein" };
let tile = null;
function tileOf() { if (!tile) { tile = new L.it(detailCanvas()); tile.wrapS = tile.wrapT = 1000; tile.anisotropy = 4; tile.needsUpdate = true; } return tile; }
function wear(mesh, D) {
  const g = mesh.geometry, n = g.attributes.position.count, m = D.meshes.get(mesh.name + ":" + n), kind = KIND[mesh.name]; if (!m) return;
  if (!g.attributes.lit) g.setAttribute("lit", new g.index.constructor(litArray(D.bytes(m[1], n * 3)), 4));
  dress(T, mesh.material, mesh.name, tileOf(), { unit: 0.1, kind, keep: true }); mesh.material.roughness = material(mesh.name, kind).roughness; mesh.material.needsUpdate = true;
}
try {
  if (!new L.U().isObject3D || !new L.it().isTexture || !new L.s().isColor) throw new Error("another three.js");
  const base = L.U.prototype, add = base.add, data = readLight(new URL("kardia-tissue.bin.gz", import.meta.url)), seen = new WeakSet(); data.catch(() => {});
  const one = (o) => { if (o && o.isMesh && KIND[o.name] && o.material.isMeshStandardMaterial && !seen.has(o)) { seen.add(o); data.then((D) => { try { wear(o, D); window.dispatchEvent(new Event("resize")); } catch (e) { console.warn("AngioLAB tissue:", e.message); } }, () => {}); } };
  base.add = function () { const r = add.apply(this, arguments); for (let i = 0; i < arguments.length; i++) one(arguments[i]); return r; };
} catch (e) { console.warn("AngioLAB keeps its own look:", e.message); }
