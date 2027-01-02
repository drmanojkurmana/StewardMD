// Lively SURGx hub (sgxliv1): serif-i headline, stagger, live count-up,
// grouped ↗ discs. Hub only; scribe orb + clinical screens untouched.
import { readFileSync } from "node:fs";
import assert from "node:assert";
const js = readFileSync(new URL("../surgx-screens.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../surgx.css", import.meta.url), "utf8");
const idx = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

assert.ok(js.includes("Operate with <em>clarity.</em>"), "serif-i headline");
assert.ok(js.includes("data-sgx-count"), "count-up hook");
assert.ok(js.includes("raw.protocols") && js.includes("raw.procedures") && js.includes("raw.cases"),
  "counts from live catalog, never hard-coded");
assert.ok(!/data-sgx-count=\\?"(97|140|19)\\?"/.test(js), "no hard-coded counts");
assert.ok(js.includes("prefers-reduced-motion"), "reduced motion in count-up");
assert.ok(js.includes("sgx-godisc"), "grouped open discs");
assert.ok(js.includes('h === "home"'), "catalog load re-renders hub");
assert.ok(css.includes(".sgx-hero-head em") && css.includes("Georgia"), "italic serif last word");
assert.ok(css.includes("@keyframes sgx-liv-in"), "stagger keyframes");
assert.ok(/prefers-reduced-motion: reduce\) \{\s*#surgxRoot \.sgx-liv \{ animation: none/.test(css),
  "reduced motion kills stagger");
// lively block introduces no new colour literals
const block = css.slice(css.indexOf("lively hub (owner 2026-12-20"));
assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(block), "zero new colours in lively block");
// scribe orb rules untouched by this change (still present, not in lively block)
assert.ok(css.includes("#surgxRoot .sgx-mic { background: #0F5E55; }"), "clean orb rule intact");
assert.ok(!/\.sgx-mic[\s,{]/.test(block.replace(/\/\*[\s\S]*?\*\//g, "")), "lively block does not touch mic/orb");
assert.ok(idx.includes("scribe5-sgxliv1"), "index tokens bumped");
assert.ok(sw.includes("-sgxliv1"), "sw CACHE bumped");
console.log("lively-surgx assertions pass");
