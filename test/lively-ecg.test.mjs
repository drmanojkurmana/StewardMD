import assert from "node:assert";
import fs from "node:fs";
const js = fs.readFileSync(new URL("../kardia-cases.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../kardia-cases.css", import.meta.url), "utf8");
const loader = fs.readFileSync(new URL("../kardia-loader.js", import.meta.url), "utf8");
const index = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");

// Lively header present, serif-italic, grouped rows with open disc.
assert(js.includes("kc-lively") && js.includes("Cases with") && js.includes("sp-serif-i"));
assert(js.includes("kc-lively-rows"));
assert(css.includes("kc-lively-in") && css.includes("\\2197"));

// Count-up is case counts only: total, at level, attempted.
assert(js.includes('chip(total, "cases")'));
assert(js.includes('chip(list.length, "at this level")'));
assert(js.includes('chip(attempted, "attempted")'));
// Count animator is scoped to the lively header and list-only repaint.
assert(js.includes('".kc-lively .sp-count[data-count]"'));
assert(js.includes("if (!S.curId"));

// Safety: no lively selector touches trace, vitals, values or diagnosis.
const livelyCss = css.slice(css.lastIndexOf("/*", css.indexOf("Lively Cases list only")));
assert(!/kc-ecg|kc-vitals|kc-case|kc-scores|kc-bar/.test(livelyCss.replace(/\/\*[\s\S]*?\*\//g, "")));
assert(!/data-count[^>]*?(hr|sbp|dbp|spo2|temp)/i.test(js));

// ECG colours only as --kc-paper-* token definitions, nowhere else.
const noTokens = livelyCss.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--kc-paper-[a-z0-9-]+:[^;]+;/g, "");
assert(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(noTokens));

// Reduced motion kills stagger.
assert(/prefers-reduced-motion[\s\S]*kc-lively[\s\S]*animation: none/.test(css));

// Tokens bumped in step.
assert(loader.includes("ecgliv2") && index.includes("ecgliv2") && sw.includes("-ecgliv2"));
console.log("lively-ecg assertions pass");

assert(css.includes(".kc-paper--coral") && js.includes("kc-lively kc-paper kc-paper--coral") && js.includes("kc-lively-rows kc-paper kc-paper--coral"), "ECG rose coral default");
assert(js.includes("kc-paper-trace") && !/kc-paper-trace[^}]*animation/.test(css), "static trace, never animated");
