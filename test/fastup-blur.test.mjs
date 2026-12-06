// test/fastup-blur.test.mjs - FASTUP 2.5 (fastup-blur.js): the tint fallback and the selector scoping it writes,
// and when it switches on (flag AND Android / low memory / Reduce Transparency / forced).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const SRC = readFileSync(new URL("../fastup-blur.js", import.meta.url), "utf8");
function load({ flag = null, all = null, ua = "Mozilla/5.0 (iPhone)", mem, reduce = false, platform } = {}) {
  const ls = {}; if (all) ls.smd_fastup_blur_all = all;
  const win = {
    location: { search: "" }, localStorage: { getItem: (k) => (k in ls ? ls[k] : null) },
    navigator: { userAgent: ua, deviceMemory: mem }, matchMedia: () => ({ matches: reduce }),
    SMD_FASTUP: { on: () => flag === "1" }, addEventListener() {},
    document: { readyState: "loading", styleSheets: [], documentElement: { classList: { add() {} } } }
  };
  if (platform) win.Capacitor = { getPlatform: () => platform };
  new Function("window", SRC)(win);
  return win.SMD_NOBLUR;
}
test("solid(): see-through tints become 0.94, opaque / var() / keywords are left alone", () => {
  const N = load();
  assert.equal(N._solid("rgba(255, 255, 255, 0.6)"), "rgba(255, 255, 255, 0.94)");
  assert.equal(N._solid("rgb(10 20 30 / 40%)"), "rgba(10, 20, 30, 0.94)");
  assert.equal(N._solid("rgba(0,0,0,.95)"), null);
  assert.equal(N._solid("rgb(1, 2, 3)"), null);
  assert.equal(N._solid("var(--glass)"), null);
  assert.equal(N._solid("transparent"), null);
});
test("scope(): the class lands on <html> for every selector in the list", () => {
  const N = load();
  assert.equal(N._scope(".a .b, html body #c, :root .d, html.dark .e"),
    "html.smd-noblur .a .b,html.smd-noblur body #c,:root.smd-noblur .d,html.smd-noblur.dark .e");
});
test("wanted(): flag off never; flag on only for Android, <= 4 GB, Reduce Transparency or forced", () => {
  assert.equal(load({ flag: null, platform: "android" })._wanted(), false);
  assert.equal(load({ flag: "1" })._wanted(), false);
  assert.equal(load({ flag: "1", mem: 8 })._wanted(), false);
  assert.equal(load({ flag: "1", platform: "android" })._wanted(), true);
  assert.equal(load({ flag: "1", ua: "Mozilla/5.0 (Linux; Android 14)" })._wanted(), true);
  assert.equal(load({ flag: "1", mem: 4 })._wanted(), true);
  assert.equal(load({ flag: "1", reduce: true })._wanted(), true);
  assert.equal(load({ flag: "1", all: "1" })._wanted(), true);
  assert.equal(load({ flag: "1", platform: "ios", ua: "Android-looking" })._wanted(), false);
});
