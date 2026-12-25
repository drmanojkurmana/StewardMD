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

/* ---------- the room ---------- */
/* The lab draws its room (C-arm, table, patient) from boxes and capsules. When that room is added to its scene, real shapes take their place
 * (kardia-room.bin.gz, made by tools/angiolab-room.py), each hung on the lab's own moving group, so its angles, distances and touch warnings go on working.
 * The heart stays where it was: the chest over it is a window. */
const HERE = new URL(".", import.meta.url), MAP = 303; // a round-the-room picture
function studio() { // what the enamel reflects: a dim room with two long lamps
  const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d"), s = g.createLinearGradient(0, 0, 0, 128);
  s.addColorStop(0, "#aab4bd"); s.addColorStop(0.42, "#5b646d"); s.addColorStop(0.55, "#2b3036"); s.addColorStop(1, "#15181b"); g.fillStyle = s; g.fillRect(0, 0, 256, 128);
  g.filter = "blur(3px)"; g.fillStyle = "#ffffff"; g.fillRect(28, 14, 62, 16); g.fillRect(150, 18, 70, 13); g.fillStyle = "#dbe6ef"; g.fillRect(100, 40, 26, 34);
  const t = new L.it(c); t.mapping = MAP; t.colorSpace = "srgb"; t.needsUpdate = true; return t;
}
const LOOK = { enamel: [0xe4e7ea, 0.30, 0], housing: [0xe4e7ea, 0.30, 0], dark: [0x30353b, 0.48, 0], rubber: [0x17191c, 0.72, 0], glass: [0x0b0f14, 0.10, 0], steel: [0xb9c0c7, 0.26, 0.85], lamp: [0x9fdcff, 0.4, 0], carbon: [0x1d2024, 0.34, 0.1], pad: [0x39495a, 0.68, 0], linen: [0xdfe6ea, 0.86, 0], drape: [0x3f86a8, 0.80, 0], cap: [0x6fa9c4, 0.84, 0], skin: [0xfff1e8, 0.50, 0], floor: [0x23282e, 0.62, 0] };
function roomMaterial(kind, STD) {
  const [c, r, m] = LOOK[kind], x = new STD({ color: new L.s(c), roughness: r, metalness: m, vertexColors: true, side: kind === "drape" || kind === "cap" ? 2 : 0 });
  if (kind === "lamp") x.emissive.setHex(0x3fb6ff);
  if (kind === "skin") { const i = new Image(); i.onload = () => { const t = new L.it(i); t.flipY = false; t.colorSpace = "srgb"; t.wrapS = t.wrapT = 1000; t.needsUpdate = true; x.map = t; x.needsUpdate = true; window.dispatchEvent(new Event("resize")); }; i.src = new URL("../../neuron/people/man2-skin.webp", HERE).href; }
  if (kind === "skin") { x.transparent = true; x.onBeforeCompile = (s) => { // the chest over the heart thins out, its edge stays
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <color_fragment>", "#include <color_fragment>\nvec3 tn = pow(diffuseColor.rgb, vec3(0.80)); diffuseColor.rgb = mix(vec3(dot(tn, vec3(0.30, 0.59, 0.11))), tn, 0.74) * 0.92;").replace("#include <opaque_fragment>", "float win = 1.0 - smoothstep(58.0, 104.0, length((vAt.xy - vec2(6.0, -22.0)) * vec2(0.92, 0.80))), rimW = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))); diffuseColor.a = mix(1.0, clamp(0.12 + 0.6 * rimW * rimW, 0.0, 1.0), win * step(0.0, vAt.z));\n#include <opaque_fragment>"); }; }
  if (kind === "floor") { x.transparent = true; x.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position.xy;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <opaque_fragment>", "diffuseColor.a = 1.0 - smoothstep(0.45, 1.0, length(vAt / vec2(1880.0, 2480.0)));\n#include <opaque_fragment>"); }; } // the lit floor fades into the dark room
  if (kind === "drape" || kind === "linen" || kind === "cap" || kind === "pad") x.onBeforeCompile = (s) => { // woven cloth: finer than a dot from afar, so it only softens the light
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float fz = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5); outgoingLight += diffuseColor.rgb * fz * 0.22;\n#include <opaque_fragment>"); };
  return x;
}
function hang(root, D, scene) {
  const k = root.children, bed = k[2], prop = k.find((c, i) => i > 2 && c.isGroup), orb = prop && prop.children.find((c) => c.isGroup), sub = orb ? orb.children.filter((c) => c.isGroup) : [], det = sub[0], tube = sub[1], car = orb && orb.children[2], who = bed && bed.children.find((c) => c.isGroup), boxes = [];
  if (!bed.isGroup || !det || !tube || !car || !car.isMesh || !who || who.children.length < 10) throw new Error("another room");
  const INDEX = k[0].geometry.index.constructor, STD = det.children[0].material.constructor,  home = { root, bed, prop, orb, car, det, tube }, hide = (m) => { if (m.isMesh) { m.visible = false; boxes.push(m); } };
  const slot = who.children[who.children.length - 1], face = det.children[0], calm = face.material.color.getHex();
  root.children.forEach((m, i) => { if (i !== 0) hide(m); }); k[1].visible = false; bed.children.forEach(hide); prop.children.forEach(hide); orb.children.forEach((m) => { if (m !== car && m.geometry && !/Cone/.test(m.geometry.type)) hide(m); }); det.children.forEach(hide); tube.children.forEach(hide); who.children.forEach((c) => { if (c !== slot) c.visible = false; });
  k[0].material.envMapIntensity = 0; k[0].position.z -= 3; scene.environment = studio(); scene.environmentIntensity = 0.75;
  for (const [name, on, kind, nv, ni, unit, po, io, ao, uo] of D.parts) {
    const pi = new Int16Array(D.bytes(po, nv * 6).buffer), p = new Float32Array(nv * 3), a = D.bytes(ao, nv), c = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) p[i] = pi[i] * unit; for (let i = 0; i < nv; i++) { const v = a[i] / 255; c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v; }
    const g = new L.a(); g.setAttribute("position", new L.d(p, 3)); g.setAttribute("color", new L.d(c, 3)); g.setIndex(new INDEX(new Uint16Array(D.bytes(io, ni * 2).buffer), 1)); if (uo >= 0) { const u = new Uint16Array(D.bytes(uo, nv * 4).buffer), f = new Float32Array(nv * 2); for (let i = 0; i < nv * 2; i++) f[i] = u[i] / 65535; g.setAttribute("uv", new L.d(f, 2)); } g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new L.P(g, roomMaterial(kind, STD)); m.name = "kardia_" + name; m.userData.room = 1; if (kind === "skin") m.renderOrder = 11;
    if (on === "car") { car.geometry = g; car.material = m.material; car.visible = true; continue; }
    if (kind === "housing") m.onBeforeRender = () => { const h = face.material.color.getHex(); m.material.color.setHex(h === calm ? LOOK.housing[0] : h); }; // the lab turns its detector red when it would touch the patient
    home[on].add(m);
  }
}
try {
  const base = L.U.prototype, add = base.add; let parts = null;
  const file = () => parts || (parts = readLight(new URL("kardia-room.bin.gz", HERE)));
  base.add = function (o) {
    const r = add.apply(this, arguments);
    if (this.isScene && o && o.isGroup && o.children.length > 6 && o.children[0].isMesh && /Plane/.test(o.children[0].geometry.type) && !o.userData.room) { o.userData.room = 1; const scene = this; file().then((D) => { hang(o, D, scene); window.dispatchEvent(new Event("resize")); }).catch((e) => console.warn("AngioLAB keeps its own room:", e.message)); }
    return r;
  };
} catch (e) { console.warn("AngioLAB keeps its own room:", e.message); }
