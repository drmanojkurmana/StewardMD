/* Android touch audit (2026-12-15): every pointer-event drag surface must carry the touch-action its gesture
 * needs, or Android Chrome claims the drag as a browser scroll/pan and fires pointercancel after the first
 * move (iOS fires no such cancel, which is why these only broke on Android). Live touch verification lives in
 * test/run-android-touch.mjs; this static test pins the CSS contract per gesture. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const cssRule = (file, selRe) => {
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  const m = css.match(selRe);
  assert.ok(m, file + ": rule not found for " + selRe);
  return m[0];
};
const ta = (file, selRe) => {
  // Several rules can carry the same selector; the effective value is the last one that sets touch-action.
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  let found = null;
  const globalRe = new RegExp(selRe.source, selRe.flags.includes("g") ? selRe.flags : selRe.flags + "g");
  for (const m of css.matchAll(globalRe)) { const t = m[0].match(/touch-action\s*:\s*([^;}]+)/); if (t) found = t[1].trim(); }
  assert.ok(found, file + ": no touch-action for " + selRe);
  return found;
};

test("free 2D drags, pinches, drawing surfaces: touch-action none", () => {
  const none = [
    ["atlas.css", /\.atlas-stage\s*\{[^}]*\}/],
    ["atlas3d.css", /#a3dCanvas\s*\{[^}]*\}/],
    ["endolab.css", /\.edl-canvas\s*\{[^}]*\}/],
    ["endolab.css", /\.edl-overlay \.edl-btn\s*\{[^}]*\}/],
    ["codeblue-ecg.css", /\.cbecg-cal\s*\{[^}]*\}/],
    ["kardia.css", /\.krd-chest\s*\{[^}]*\}/],
    ["kardia.css", /\.krd-strip\s*\{[^}]*\}/],
    ["kardia-sim-measure.js", /\.krdm-ov\{[^}]*\}/],
    ["kardia-echolab.css", /#krdSector\s*\{[^}]*\}/],
    ["kardia-syncprobe.css", /\.krd-sp-pad\s*\{[^}]*\}/],
    ["ophthalmos.css", /\.oph-stage\s*\{[^}]*\}/],
    ["ophthalmos-neuro.css", /\.nr-stage\s*\{[^}]*\}/],
    ["ophthalmos-retino.css", /\.ret-stage\s*\{[^}]*\}/],
    ["specialty.css", /\.sp-stage\s*\{[^}]*\}/],
    ["oncotree.css", /\.ot-graph-vp\s*\{[^}]*\}/],
    ["oncotree.css", /html \.ot-overlay \.ot-graph-focus \.ot-graph-vp\s*\{[^}]*\}/],
    ["prep.css", /\.pn-zoom-sc\s*\{[^}]*\}/],
    ["prep.css", /\.pn-stack-st\s*\{[^}]*\}/],
    ["prep.css", /\.pn-grab\s*\{[^}]*\}/],
    ["prep.css", /\.pn-sheet-h\s*\{[^}]*\}/],
    ["prep-flash.css", /\.pk-card\s*\{[^}]*\}/],
    ["study.css", /\.pn-root \.st-ov\s*\{[^}]*\}/],
    ["study.css", /\.pn-root \.st-item\s*\{[^}]*\}/],
    ["tokos.css", /\.tok-stage\s*\{[^}]*\}/],
    ["tokos.css", /\.tk-cal-hit\s*\{[^}]*\}/],
    ["tokos-clinic-us.css", /\.tus-stage\s*\{[^}]*\}/],
    ["clinical-docs.css", /\.pf-box\s*\{[^}]*\}/],
    ["image-viewer.css", /\.pv-stage\s*\{[^}]*\}/],
    ["image-library.css", /\.igl-vstage\s*\{[^}]*\}/],
    ["today-history.css", /\[data-th-swipe\]\s*\{[^}]*\}/],
  ];
  for (const [file, sel] of none) assert.equal(ta(file, sel), "none", file + " " + sel);
});

test("horizontal-only drags inside a vertically scrolling page: touch-action pan-y", () => {
  const pany = [
    ["prep.css", /\.pn-root \.pn-lsn\s*\{[^}]*\}/],
    ["prep.css", /\.pn-root \.pn-run\s*\{[^}]*\}/],
    ["prep-lx.css", /\.pn-cmp-sl\s*\{[^}]*\}/],
    ["home.js", /\.mkdoc\{[^}]*\}/],
  ];
  for (const [file, sel] of pany) assert.equal(ta(file, sel), "pan-y", file + " " + sel);
});

test("vertical sheet drags: touch-action none on the handle", () => {
  assert.equal(ta("api.js", /\.db-grab\{[^}]*\}/), "none");
  assert.equal(ta("narke-vent.css", /\.vl-grab[^{]*\{[^}]*\}/), "none");
  assert.match(read("home.js"), /\.maik-grab\{[^}]*touch-action:none/);
  assert.match(read("home.js"), /\.maik-hd\{[^}]*touch-action:none/);
  assert.match(read("az-scrubber.js"), /touch-action:none/);
  assert.match(read("connect-agent-onboarding.js"), /\.smd-connect-bar\{[^}]*touch-action:none/);
  assert.match(read("toast.js"), /touch-action:none/);
});

test("canvas drawing/measure surfaces set touch-action none from JS", () => {
  assert.match(read("ward-dicom-viewer.js"), /canvas\.style\.touchAction\s*=\s*"none"/);
  assert.match(read("study.js"), /ov\.style\.touchAction\s*=\s*"none"/);
  assert.match(read("image-library.js"), /\.style\.touchAction\s*=\s*"none"/);
  assert.match(read("research-screen-images.js"), /\.rmd-img-canvas\s*\{[^}]*touch-action:\s*none/);
});

test("no specific override steals a fixed surface back (specificity traps)", () => {
  // OncoTree focus mode used to override the graph viewport's none with pan-y at higher specificity.
  const onco = read("oncotree.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/ot-graph-focus \.ot-graph-vp\s*\{[^}]*touch-action\s*:\s*pan-y/.test(onco), "focus graph viewport must not be pan-y");
  // EndoLab hold buttons: the generic button rule must not outrank .edl-btn's none.
  const endo = read("endolab.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(/\.edl-overlay \.edl-btn\s*\{[^}]*touch-action:\s*none/.test(endo), "hold buttons need (0,2,0) none");
  // Retino stage must not fall back to auto page scroll in any later rule either.
  assert.equal(ta("ophthalmos-retino.css", /\.ret-stage\s*\{[^}]*\}/), "none");
});

test("passive touchmove handlers never call preventDefault", () => {
  const files = ["atlas.js", "home.js"];
  for (const f of files) {
    const s = read(f);
    for (const m of s.matchAll(/addEventListener\(\s*["']touchmove["'][\s\S]{0,600}?passive\s*:\s*true/g)) {
      assert.ok(!/preventDefault/.test(m[0]), f + ": passive touchmove handler calls preventDefault");
    }
  }
});

test("cache tokens bumped with -and2 for every changed file; sw.js keeps -nppalist1", () => {
  const html = read("index.html"), sw = read("sw.js");
  for (const f of ["oncotree.css", "ophthalmos-retino.css", "home.js"])
    assert.match(html, new RegExp("/" + f.replace(".", "\\.") + "\\?v=[^\"']*-and2"), f + " token carries -and2");
  // prep-loader's own tests require a plain "prepNNN" token; it only has to move forward with this change.
  const pv = read("prep-loader.js").match(/var V = "prep(\d+)"/);
  assert.ok(pv && Number(pv[1]) >= 271, "prep-loader bumped to prep271+");
  assert.ok(html.includes("prep-loader.js?v=prep" + pv[1] + '"'), "index.html matches prep-loader");
  assert.match(html, /endolab-loader\.js\?v=[^"']*-and2/);
  assert.match(read("endolab-loader.js"), /var V = "edl\d+-and2"/);
  assert.match(sw, /var CACHE = "[^"]*-nppalist1[^"]*-and2(?:-[^"]+)?"/);
});
