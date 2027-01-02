import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/* best-smdui.css sets spacing with a doubled id, so it beats the modules' own variant rules. These variants lost their
   layout that way (side gaps on full-bleed screens, joined lists coming apart); each must be answered in that file. */
const css = fs.readFileSync(new URL("../best-smdui.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("the measurement layer leaves the ICU v2 screens' full-width headers alone", () => {
  assert.match(css, /#icuRoot#icuRoot \.icu-scroll:not\(\.icu-v2-scroll\)\s*\{/);
  assert.doesNotMatch(css, /#icuRoot#icuRoot \.icu-scroll\s*\{/);
});

test("full-bleed and joined variants get their own spacing back", () => {
  for (const sel of [".o2-app", ".pv-feed", ".st-body", ".pc-pgbody", ".pn-t2search", ".pa-chat", ".ot-scroll-nav", ".cx-redraw-fig"])
    assert.ok(css.includes(sel), sel + " has no answer in best-smdui.css");
  assert.match(css, /\.sgx-row:has\(\+ \.sgx-row\)[\s\S]{0,140}margin-bottom:0/);
});
