import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v112: New Project modal footer stays sticky, opaque, and tappable when validation banner shows", () => {
  const rj = read("research.js");
  const pj = read("research-screen-projects.js");
  assert.match(rj, /\.rmd-modal-footer\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*-22px;[^}]*background:\s*var\(--rmd-panel\);[^}]*z-index:\s*2;/);
  assert.match(rj, /#rmdProjCreateErr,\s*#researchMD #rmdRenameErr\s*\{[^}]*margin-bottom:\s*6px;/);
  assert.match(pj, /data-rmd-create-err-box="1"/);
  assert.match(pj, /data-rmd-create-footer="1"/);
  assert.match(pj, /errBox\.scrollIntoView\(\{ block: "nearest" \}\)/);
});

test("v112 edited files contain zero literal em/en dashes", () => {
  for (const f of ["research.js", "research-screen-projects.js"]) {
    assert.equal(/[\u2013\u2014]/.test(read(f)), false, `Found literal em/en dash in ${f}`);
  }
});
