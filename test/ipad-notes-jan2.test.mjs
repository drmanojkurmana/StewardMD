/* The owner's marked-up iPad screenshots of 2027-01-01: one guard per note that code alone can check. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync as r } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

test("the video page sends one policy, and the app may frame it", () => {
  // Cloudflare Pages: matching rules add up, same-name headers are joined by a comma (each is enforced), "! Name" drops one.
  const rules = []; let cur;
  for (const l of r("_headers", "utf8").split("\n")) {
    if (/^\s*(#|$)/.test(l)) continue;
    if (/^\S/.test(l)) rules.push((cur = { p: l.trim(), set: [], un: [] }));
    else if (/^\s*!/.test(l)) cur.un.push(l.replace(/^\s*!\s*/, "").trim().toLowerCase());
    else { const k = l.indexOf(":"); cur.set.push([l.slice(0, k).trim().toLowerCase(), l.slice(k + 1).trim()]); }
  }
  const h = {};
  for (const x of rules.filter((x) => x.p === "/*" || x.p === "/_site/yt")) { x.un.forEach((k) => delete h[k]); x.set.forEach(([k, v]) => { h[k] = h[k] ? h[k] + ", " + v : v; }); }
  const fa = h["content-security-policy"].match(/frame-ancestors[^;,]*/g);
  assert.equal(fa.length, 1, "two frame-ancestors lists block the app: " + fa);
  assert.match(fa[0], /capacitor:/);
  assert.match(h["content-security-policy"], /script-src[^;]*https:\/\/www\.youtube\.com/);
  assert.equal(h["x-frame-options"], undefined);
});

test("the patient check opens in front of the Drugs page", () => {
  const z = +r("drugs-safety.js", "utf8").match(/#drgGate\{position:fixed;inset:0;z-index:(\d+)/)[1];
  const db = +r("api.js", "utf8").match(/\.db-overlay\{position:fixed;inset:0;z-index:(\d+)/)[1];
  assert.ok(z > db, `${z} > ${db}`);
});

test("bedside entries are found by their other names", () => {
  const K = require("../kb-search.js");
  const H = { renal_colic: { name: "Renal / ureteric colic" }, seizure_epilepsy: { name: "Seizure / epilepsy" }, ENTERIC_FEVER: { name: "Enteric Fever (Typhoid)" }, CAP: { name: "Community Acquired Pneumonia (non-severe)" }, migraine: { name: "Migraine" } };
  const ix = K.buildIndex(H, {}), first = (q) => { const x = K.search(ix, q)[0]; return x && (x.id || (x.d && x.d.id)); };
  assert.equal(first("kidney stone"), "renal_colic");
  assert.equal(first("fits"), "seizure_epilepsy");
  assert.equal(first("paratyphoid"), "ENTERIC_FEVER");
  assert.equal(first("lobar pneumonia"), "CAP");
});

test("pathway pages opt out of iOS text enlargement, in the page and in the viewer", () => {
  assert.match(r("kb/pathways/pathway-fit.js", "utf8"), /webkitTextSizeAdjust = '100%'/);
  assert.match(r("reasoning.js", "utf8"), /contentDocument\.documentElement\.style\.webkitTextSizeAdjust = "100%"/);
});

test("an antibiotic without figures is offered and never given one", () => {
  const s = r("antibiogram-v2.js", "utf8");
  assert.match(s, /No figures here: by mouth/);
  assert.match(s, /reg = reg\.filter\(function \(d\) \{ return has\[d\]; \}\)/);
});

test("the library opened before the diseases load says so, and draws itself again when they arrive", () => {
  const s = r("reasoning.js", "utf8");
  assert.match(s, /if \(!entries\.length\) kbLibraryWhenReady\(\);/);
  assert.match(s, /Loading the disease library\./);
  assert.match(s, /SMD_KB_READY\.then\(function \(\) \{\s*_libWaiting = false;/);
});

test("a PrepReels video fits its card, and full screen shows only the video and comes back to the same card", () => {
  const css = r("prep-medigram.css", "utf8"), js = r("prep-medigram.js", "utf8");
  assert.match(css, /\.pn-mg-vid \.pn-mg-frame \{ width: min\(100%, [^}]*--mgh/);
  assert.match(js, /setProperty\("--mgh"/);
  assert.match(css, /\.pn-mg-vid\.pn-mg-fs > :is\([^)]*\.pn-mg-tag[^)]*\.pn-mg-acts2/);
  assert.match(js, /if \(!on && box && card && box\.contains\(card\)\) box\.scrollTop = S\.top = card\.offsetTop - box\.offsetTop;/);
});
