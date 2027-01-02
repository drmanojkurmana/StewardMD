import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/* Style rules the browser throws away without a word (found 2027-01 when doctors saw broken screens):
 *  - `font: 600 13px inherit` is invalid, so size and weight are lost and the text falls back to the browser default;
 *  - `.cx-*` followed by `/.cxh-*` inside a comment ends the comment early, and the next rule is eaten;
 *  - a stray closing brace eats the next rule too;
 *  - var(--x) with no fallback, where --x is defined nowhere, drops the declaration (an SVG fill paints black). */
const root = new URL("../", import.meta.url);
const files = fs.readdirSync(root).filter((f) => /\.(css|js|mjs|html)$/.test(f) && !/\.min\./.test(f));
const read = (f) => fs.readFileSync(new URL(f, root), "utf8");
const css = files.filter((f) => f.endsWith(".css"));

test("no font shorthand ends in the keyword inherit", () => {
  const bad = [];
  for (const f of files) for (const m of read(f).matchAll(/font:\s*(?:\d{3}\s+)?[\d.]+(?:px|rem|em)(?:\/[\d.]+(?:px)?)?\s+inherit/g)) bad.push(f + ": " + m[0]);
  assert.deepEqual(bad, []);
});

test("stylesheets have no comment that closes early and no stray brace", () => {
  const bad = [];
  for (const f of css) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    if (s.includes("*/")) bad.push(f + ":" + s.slice(0, s.indexOf("*/")).split("\n").length + " text after an early comment end");
    let d = 0, line = 1;
    for (const c of s.replace(/"[^"\n]*"|'[^'\n]*'/g, "")) { if (c === "\n") line++; else if (c === "{") d++; else if (c === "}" && --d < 0) { bad.push(f + ":" + line + " stray }"); d = 0; } }
    if (d) bad.push(f + " unclosed {");
  }
  assert.deepEqual(bad, []);
});

test("every var(--name) used without a fallback in a stylesheet is defined somewhere", () => {
  const defined = new Set();
  const src = files.filter((f) => fs.statSync(new URL(f, root)).size < 5e6).map((f) => [f, read(f)]);
  for (const [, s] of src) {
    for (const m of s.matchAll(/(--[\w-]+)["']?\s*[:,]/g)) defined.add(m[1]);
  }
  const bad = [];
  for (const [f, s] of src) if (f.endsWith(".css")) for (const m of s.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) if (!defined.has(m[1])) bad.push(f + ": " + m[1]);
  assert.deepEqual([...new Set(bad)], []);
});
