// App-wide text selection block (owner 2026-12-14): nothing selectable except form fields and PrepNucleus.
//   node --test test/no-text-select.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const NF = read("native-feel.css");
const NC = read("no-copy.js");
const RDS = read("redesign-system.css");
const HTML = read("index.html");
const SW = read("sw.js");

test("global rule: html and body reject selection and the long-press callout", () => {
  assert.match(NF, /html:not\(\.no-native-feel\)[^{]*body\s*\{[^}]*-webkit-user-select:\s*none;[^}]*user-select:\s*none;[^}]*-webkit-touch-callout:\s*none;/);
  assert.match(NC, /html,body\{[^}]*user-select:none[^}]*-webkit-touch-callout:none\}/);
});

test("form-field exception covers input, textarea, select and contenteditable", () => {
  assert.match(NF, /:is\(input, textarea, \[contenteditable\][^)]*select\)\s*\{[^}]*user-select:\s*text;/);
  assert.match(NC, /input,textarea,select,\[contenteditable\]/);
  assert.match(RDS, /textarea, input, select, \[contenteditable="true"\][^}]*user-select:\s*text;/);
});

test("PrepNucleus exception uses its real roots: #smdPrep.pn-root plus the body-mounted buddy bubble", () => {
  assert.match(NF, /:is\(\.pn-root, \.pn-root \*, :where\(#pnBuddy, #pnBuddy \*\), \.pnb-bub, \.pnb-bub \*\)\s*\{[^}]*user-select:\s*text;[^}]*-webkit-touch-callout:\s*default;/);
  assert.match(NC, /\.pn-root,\.pn-root \*,#pnBuddy,#pnBuddy \*,\.pnb-bub,\.pnb-bub \*/);
  // The JS guard must not prevent selectstart/contextmenu inside PrepNucleus either.
  assert.match(NC, /\.pn-root,#pnBuddy,\.pnb-bub/);
  // prep.js creates the root with both the id and the class (verified against the source).
  const PREP = read("prep.js");
  assert.match(PREP, /root\.id = "smdPrep"; root\.className = "pn-root"/);
});

test("no app-wide rule re-enables reading text outside the exceptions", () => {
  assert.ok(!/\.maik-answer,[^}]*user-select:\s*text/.test(RDS), "redesign-system reading-text rule gone");
  assert.ok(!/\bp,\s*li,\s*td,[^}]*user-select:\s*text/.test(RDS), "redesign-system p/li/td rule gone");
  assert.ok(!/-webkit-user-select:\s*text/.test(read("ref-ui.css")), "ref-ui.css re-enables nothing");
  assert.ok(!/#smdMail \.mm-text\{[^}]*user-select:text/.test(read("mail.js")), "mail reading view not selectable (editor stays via contenteditable)");
  assert.ok(!/#maikSheet \.maik-b[^{]*\{[^}]*user-select:text/.test(read("home.js")), "MaiK bubbles not selectable outside PrepNucleus");
  assert.ok(!/\.k-note\{[^}]*user-select:text/.test(read("onboard-case.js")), "onboard-case note not selectable");
  assert.ok(!/\.d-doc\{[^}]*user-select:text/.test(read("onboard-demos.js")), "onboard-demos doc not selectable");
  assert.ok(!/smd-selectable/.test(NC), "the old smd-selectable opt-in class is removed");
});

test("cache tokens were bumped for every changed file, and sw.js keeps -nppalist1", () => {
  for (const f of ["no-copy.js", "redesign-system.css", "native-feel.css", "ref-ui.css", "mail.js", "home.js", "onboard-case.js", "onboard-demos.js"]) {
    assert.match(HTML, new RegExp("/" + f.replace(".", "\\.") + "\\?v=[^\"']*-nosel1"), f + " token carries -nosel1");
  }
  assert.match(SW, /var CACHE = "[^"]*-nppalist1[^"]*-nosel1[^"]*"/);
});
