import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const lb = fs.readFileSync(path.join(ROOT, "lazy-boot.js"), "utf8");
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

test("kbtabs1: iPathway and Protocols tabs exist while their modules are lazy stubs", () => {
  assert.match(lb, /kbTab\(\{ global: "SMD_IPATHWAY", attr: "data-ip-tab", afterFirst: true/);
  assert.match(lb, /global: "SMD_KBPROTO", attr: "data-kbp-tab"/);
  assert.match(lb, /if \(!G\[t\.global\] \|\| !G\[t\.global\]\.__lazyBoot\) return;/);
  assert.match(lb, /if \(stub && stub\.__lazyBoot && t\.closest\("\[" \+ d\.attr \+ "\]"\)\) \{ e\.preventDefault\(\); stub\.open\(\); return; \}/);
  assert.match(idx, /\/lazy-boot\.js\?v=[^"]*-kbtabs1"/);
});
