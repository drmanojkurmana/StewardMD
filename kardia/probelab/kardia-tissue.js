/* Living tissue for the heart, vessels, liver and ribs of the Probe Lab. Loaded before the lab in index.html; the lab's own files are not touched.
 * The lab hands every named mesh to add() of its three.js. Here each one gets the tissue recipe that AnatoScale uses (tissue-core.mjs), with the light
 * and fat worked out beforehand (tools/probelab-tissue.py), and the heart gets its coronary branches. No mesh is moved: the echo planes hang on them.
 * Whatever goes wrong, the lab keeps its own look. */
import * as L from "./assets/three-CdB6aHrF.js";
import { dress, detailCanvas, material } from "../../tissue-core.mjs";

const HERE = new URL(".", import.meta.url);
const COLOR = L.p, GEO = L.B, MESH = L.M, PHYS = L.f, DATATEX = L.n;
const T = { Color: COLOR, Vector4: function (x, y, z, w) { return [x, y, z, w]; } }; // this three.js does not export Vector4, a list does as well

const KIND = (n, src) => /ventricle|septum|papillary/.test(n) ? "heart" : /atrium/.test(n) ? "atrium" : /cusp|leaflet|valve/.test(n) ? "leaflet" : /aortic_root|aorta|aortic|brachiocephalic_artery|carotid|subclavian|dao|lsa|pulmonary_vein/.test(n) ? "artery"
  : /pulmonary_(trunk|artery)/.test(n) ? "pulmArtery" : /coronary_artery|rca/.test(n) ? "coronary" : /vein|vena|sinus|csin|hv/.test(n) ? "vein" : /liver/.test(n) ? "liver" : /Skeleton|Spine/.test(src) ? "bone" : null;

async function light() {
  const r = await fetch(new URL("kardia-tissue.bin.gz", HERE)); if (!r.ok) throw new Error("no tissue data");
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const n = new DataView(b.buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), at = 4 + n;
  return { meshes: new Map(h.meshes.map((m) => [m[0], m])), extra: h.extra, bytes: (o, c) => b.slice(at + o, at + o + c) };
}

let tile = null, ARRAY = null; // the lab's own attribute class, taken from its meshes (the exported ones turn whole numbers into floats)
function tileOf() {
  if (tile) return tile;
  const c = detailCanvas(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height); tile = new DATATEX(new Uint8Array(d.data.buffer), c.width, c.height);
  tile.wrapS = tile.wrapT = 1000; tile.magFilter = 1006; tile.minFilter = 1008; tile.generateMipmaps = true; tile.anisotropy = 4; tile.needsUpdate = true; return tile;
}
function lit(rgb) { const n = rgb.length / 3, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) a[i * 4 + k] = rgb[i * 3 + k] / 255; a[i * 4 + 3] = 1; } return new ARRAY(a, 4); }

function wear(mesh, D) {
  const m = D.meshes.get(mesh.name) || (mesh.name === "left_common_carotid_display_rim" ? null : undefined), kind = KIND(mesh.name, String(mesh.userData.source || "")), n = mesh.geometry.attributes.position.count;
  if (!kind || m === undefined || (m && m[2] !== n)) return;
  ARRAY = mesh.geometry.index.constructor;
  mesh.geometry.setAttribute("lit", m ? lit(D.bytes(m[1], n * 3)) : lit(new Uint8Array(n * 3).fill(200)));
  dress(T, mesh.material, mesh.name, tileOf(), { unit: 100, kind, keep: true });
  const wet = material(mesh.name, kind).clearcoat; if (kind !== "bone") Object.defineProperty(mesh.material, "clearcoat", { get: () => wet, set: () => {}, configurable: true }); // the lab turns the gloss off each time a view is chosen
  mesh.material.clearcoatRoughness = 0.24; mesh.material.needsUpdate = true;
}
function branches(heart, D) {
  for (const [kind, vo, vc, io, ic, lo] of D.extra) {
    const g = new GEO(), vb = D.bytes(vo, vc * 12), ib = D.bytes(io, ic * 2);
    g.setAttribute("position", new ARRAY(new Float32Array(vb.buffer), 3)); g.setIndex(new ARRAY(new Uint16Array(ib.buffer), 1)); g.setAttribute("lit", lit(D.bytes(lo, vc * 3))); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new MESH(g, new PHYS({ color: 0xffffff, side: 2 })); m.name = "kardia_" + kind + "_branches"; m.raycast = function () {}; dress(T, m.material, m.name, tileOf(), { unit: 100, kind }); m.material.roughness = 0.34;
    m.renderOrder = heart.renderOrder; heart.add(m);
  }
}

try {
  if (!MESH || !new MESH().isMesh || !new DATATEX().isDataTexture || !new PHYS().isMeshPhysicalMaterial) throw new Error("another three.js");
  let base = MESH.prototype; while (base && !Object.prototype.hasOwnProperty.call(base, "traverse")) base = Object.getPrototypeOf(base);
  const add = base.add, data = light(), seen = new WeakSet(); data.catch(() => {});
  base.add = function (o) {
    const r = add.apply(this, arguments);
    if (o && o.isMesh && o.name && o.userData && o.userData.source && !seen.has(o)) { seen.add(o); data.then((D) => { try { wear(o, D); if (o.name === "left_ventricle") branches(o, D); } catch (e) { console.warn("Probe Lab tissue:", e.message); } }, () => {}); }
    return r;
  };
} catch (e) { console.warn("Probe Lab keeps its own look:", e.message); }
