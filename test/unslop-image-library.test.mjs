// Unslop v4 Image Library (owner 2026-12-21): archival plate index, plate of
// the day, prominent search + System/Label/Type filters on home, plain X,
// typing in place (no swipe), only StewardMD Original / Creative Commons
// labels, viewer untouched.
import assert from "node:assert";
import fs from "node:fs";
const js = fs.readFileSync(new URL("../image-library.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../image-library.css", import.meta.url), "utf8");
const idx = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
// Home: plate, search field + button, three real filters
assert.ok(js.includes("Plate of the day") && js.includes("plateOfDay"), "plate of the day");
assert.ok(js.includes('class="igl-homeq"') && js.includes('class="igl-searchbtn">Search</button>'), "search field + button in expanded panel");
for (const c of ["igl-fsys", "igl-forigin", "igl-fkind"]) assert.ok(js.includes(c), c + " filter on home");
assert.ok(js.includes("StewardMD Original</option>") && js.includes("Creative Commons</option>"), "label filter two labels only");
assert.ok(js.includes('"ECG", "Histology"') && js.includes('"X-ray", "CT", "Ultrasound", "MRI"'), "type filter real kinds");
assert.ok(js.includes("openSearchAll(preset)") && js.includes("openSystem(preset.sys"), "search + filters wired");
// System filter is real in all-systems grid (items tagged with their system)
assert.ok(js.includes("e._sys = s.slug"), "items tagged with system");
assert.ok(js.includes("if (f.sys && e._sys !== f.sys) return false;"), "system filter applied");
assert.ok(js.includes("sysChips") && js.includes("System"), "system chips in grid");
assert.ok(js.includes('chipsHTML(kinds, "kind", "Type")'), "type chips in grid");
// Plain X, aligned, typing in place no swipe
assert.ok(js.includes('class="igl-clearq" data-igl="clearq"'), "plain X in grid search");
assert.ok(js.includes('data-igl="homeclear"'), "plain X in home search");
assert.ok(js.includes('a === "clearq"') && js.includes('a === "homeclear"'), "X handlers wired");
const layerAll = css.split("Viewer untouched. */")[1];
const layer = layerAll.split("/* Unslop v4 rotate")[0];
assert.ok(layer, "unslop v2 layer present");
assert.ok(!/linear-gradient|radial-gradient|box-shadow|text-transform:uppercase|font-style:italic/.test(layer), "no gradient/glow/uppercase/italic");
assert.ok(!/\.igl-viewer|\.igl-vbar|\.igl-vmeta|\.igl-vstage|\.igl-vbtn/.test(layer), "viewer untouched by unslop layer");
assert.ok(!/translateX/.test(layer), "no swipe");
assert.ok((layer.match(/@keyframes/g)||[]).length===1 && layer.includes("@keyframes igl-orb-pulse"), "only orb pulse keyframes");
assert.ok(layer.includes(".igl-clearq{position:absolute;right:0"), "plain X aligned right, no disc");
assert.ok(!/\.igl-clearq\{[^}]*border-radius:50%/.test(layer), "X has no disc background");
assert.ok(layer.includes("tabular-nums"), "static tabular counts");
assert.ok(layer.includes("object-fit:contain"), "plates shown whole, never cropped");
// Index excellence: numbered rows, sort, recent (real local), labels line
assert.ok(js.includes("igl-sysnum") && js.includes('data-igl="sort"'), "numbered index + sort");
assert.ok(js.includes("smd_imglib_recent") && js.includes("Recently opened"), "recent systems real local");
assert.ok(js.includes("Labels read StewardMD Original or Creative Commons"), "two labels only line");
assert.ok(!/count-up|countUp|requestAnimationFrame/.test(js.split("Unslop v2 home")[1].split("paintGrid")[0]), "no count-up theatrics");
assert.ok(idx.includes("unslop4"), "index tokens bumped");
assert.ok(sw.includes("iglunslop4"), "sw CACHE bumped");
// v3 loading orb: clean solid orb only, skeleton plate, fade in, reduced
// motion, and NO PrepNucleus watermark/logo/text while loading.
assert.ok(js.includes("function orbHTML()") && js.includes('class="igl-orb"'), "orb markup");
assert.ok(js.includes("wireImgLoading(r)"), "loading wired in home + grid");
assert.ok(js.includes("loadingHTML()") && js.includes("igl-skel-plate"), "skeleton plates while system loads");
assert.ok(layer.includes(".igl-orb{position:absolute") && layer.includes("border-radius:50%"), "solid orb");
assert.ok(!/\.igl-orb\{[^}]*box-shadow/.test(layer), "orb no glow/shadow");
assert.ok(layer.includes(".igl-thumb:not(.igl-loaded) .smd-wm{opacity:0;visibility:hidden}"), "no watermark while loading");
assert.ok(layer.includes(".igl-loaded .igl-orb{display:none}"), "orb gone once loaded");
assert.ok(layer.includes("opacity:0;transition:opacity 240ms ease") && layer.includes(".igl-loaded img{opacity:1}") || layer.includes("igl-loaded img"), "fade in on load");
assert.ok(layer.includes("prefers-reduced-motion:reduce") && layer.includes(".igl-orb{animation:none"), "reduced motion orb static");

// Expanded search correction: top icon only, tap expands, filters inside.
assert.ok(js.includes('class="igl-searchicon" data-igl="togglesearch"'), "top search icon button");
assert.ok(js.includes('aria-expanded="false"') && js.includes('a === "togglesearch"'), "expand toggle wired");
assert.ok(js.includes('<div class="igl-expandsearch" hidden>'), "search panel hidden until tap");
assert.ok(js.indexOf("igl-expandsearch") < js.indexOf("igl-fsys"), "filters inside expanded panel");
assert.ok(layer.includes(".igl-expandsearch[hidden]{display:none}"), "no always-on search bar");
assert.ok(js.includes('aria-label="Clear or close search"'), "plain X clears or collapses");

// v4 rotate: horizontal pictures + animations, landscape fullscreen,
// orientation lock with CSS-rotate fallback, exit, pinch retained.
const v4css = layerAll.split("/* Unslop v4 rotate")[1];
assert.ok(v4css, "v4 rotate css layer");
assert.ok(js.includes("function isHorizontal(e, nw, nh)") && js.includes("animBase(e)"), "horizontal incl animations");
assert.ok(js.includes('class="igl-vbtn igl-vrotate" data-igl="vrotate"'), "rotate button in viewer bar");
assert.ok(js.includes('a === "vrotate"') && js.includes("toggleRotate(root()"), "rotate click wired");
assert.ok(js.includes("igl-can-rotate") && js.includes("isHorizontal(e)"), "button gated to horizontal");
assert.ok(v4css.includes(":not(.igl-can-rotate) .igl-vrotate"), "button hidden for portrait");
assert.ok(js.includes("requestFullscreen") && js.includes('so.lock("landscape")'), "fullscreen + orientation lock first");
assert.ok(js.includes("orientation.unlock()") && js.includes("exitFullscreen"), "exit unlocks + leaves fullscreen");
assert.ok(v4css.includes(".igl-viewer.igl-cssrot{position:fixed") && v4css.includes("width:100dvh;height:100dvw"), "CSS rotate fallback fills phone");
assert.ok(v4css.includes("transform:rotate(90deg) translateY(-100%)"), "CSS rotate transform");
assert.ok(v4css.includes(".igl-viewer.igl-landscape .igl-vmeta") && v4css.includes("display:none"), "landscape hides caption");
assert.ok(js.includes("function rotLoc(x, y, viewW, ox, oy)"), "rotated pointer mapping pure");
assert.ok(js.includes("if (V.cssRot) { var o = stageOrigin(V); return rotLoc"), "pinch/pan remapped in rotated frame");
assert.ok(js.includes("cssRot: ROT.on && ROT.css"), "viewer state carries cssRot");
assert.ok(js.includes('img.tagName === "VIDEO"'), "animations can rotate");
const toggleBody = js.split("function toggleRotate")[1].split("function paintViewer")[0];
assert.ok(!/paintViewer|playAnim|innerHTML = amb/.test(toggleBody), "toggle never repaints, animation keeps playing");
assert.ok(js.includes("if (ROT.on) exitRotate(cv);"), "close exits rotate");
assert.ok(js.includes("if (v && !v.hidden && ROT.on) { exitRotate(v); return true; }"), "back exits rotate first");
assert.ok(js.includes("fullscreenchange"), "system fullscreen exit handled");
assert.ok(js.includes("aria-pressed"), "rotate aria-pressed");
assert.ok(v4css.includes("prefers-reduced-motion:reduce") && v4css.includes(".igl-viewer{transition:none}"), "reduced motion rotate");
// Pure maths, loaded for real: horizontal detection + rotated mapping.
import { createRequire } from "node:module";
const PURE = createRequire(import.meta.url)("../image-library.js");
assert.equal(PURE.isHorizontal({ k: "Animation", s: "x/media/anim/a.webp" }), true, "animation horizontal");
assert.equal(PURE.isHorizontal({ ar: 1.78 }), true);
assert.equal(PURE.isHorizontal({ ar: 0.75 }), false);
assert.equal(PURE.isHorizontal(null, 800, 450), true);
assert.equal(PURE.isHorizontal(null, 450, 800), false);
assert.equal(PURE.isHorizontal({}), false);
assert.deepEqual(PURE.rotLoc(0, 0, 390, 0, 0), { x: 0, y: 390 });
assert.deepEqual(PURE.rotLoc(195, 422, 390, 0, 0), { x: 422, y: 195 });
assert.deepEqual(PURE.rotLoc(390, 844, 390, 0, 76), { x: 844, y: -76 });
console.log("unslop-image-library v4 assertions pass");
