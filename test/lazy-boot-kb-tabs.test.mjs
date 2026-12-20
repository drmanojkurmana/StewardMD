import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const lb = fs.readFileSync(path.join(ROOT, "lazy-boot.js"), "utf8");
const fl = fs.readFileSync(path.join(ROOT, "fastup-lazy.js"), "utf8");
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

test("kbtabs1: iPathway and Protocols tabs and SB.openRef routes exist while their modules are lazy stubs", () => {
  assert.match(lb, /kbTab\(\{ global: "SMD_IPATHWAY", ref: "ipathway", attr: "data-ip-tab", afterFirst: true/);
  assert.match(lb, /global: "SMD_KBPROTO", ref: "protocols", attr: "data-kbp-tab"/);
  assert.match(lb, /if \(!G\[t\.global\] \|\| !G\[t\.global\]\.__lazyBoot\) return;/);
  assert.match(lb, /if \(d\.ref === tab && stub && stub\.__lazyBoot && \(!d\.on \|\| d\.on\(\)\)\) \{ stub\.open\(\); return; \}/);
  assert.match(idx, /\/lazy-boot\.js\?v=[^"]*-kbtabs1[^"]*"/);
});

test("lazyflags1: no flag registry sits inside a lazy block", () => {
  const blocks = idx.match(/\((?:"[a-z_0-9]+"),\s*\[[^\]]*\]/g) || [];
  for (const b of blocks) assert.doesNotMatch(b, /-flags\.js\?/, b.slice(0, 80));
  for (const f of ["cme", "pglog", "surgx", "followcare", "kardiox", "thorex", "sknx", "fundx", "clinix", "insulin", "rxchoice", "washare"]) {
    assert.match(idx, new RegExp('<script src="/' + f + '-flags\\.js\\?v=[^"]*" defer></script>'), f);
  }
});

test("lazyparity1: idle preload, whenLoaded, async proxies, MEDCALC.register queue, dose calc at boot", () => {
  assert.match(lb, /var EAGER = \{ dose_calc: true \};/);
  assert.match(lb, /if \(!modOn\(name\) \|\| !STUBS\[name\] \|\| EAGER\[name\]\) \{/);
  assert.match(lb, /function idlePreload\(\)/);
  assert.match(lb, /readFlag\(\["lazyidle", "smd_lazy_idle"\], "smd_lazy_idle"\) !== "0"/);
  assert.match(lb, /whenLoaded: whenLoaded,/);
  assert.match(lb, /asyncProxy\("icu", "ICU", \["listCasesForMyCases"\]\);/);
  assert.match(lb, /asyncProxy\("fig_viewer", "SMD_IMGLIB", \["inline", "strip"\]\);/);
  assert.match(lb, /register: function \(c\) \{/);
  assert.match(fl, /\["insulin", "research"\]\.forEach/);
});
