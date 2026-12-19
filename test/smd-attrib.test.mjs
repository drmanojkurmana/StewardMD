// smd-attrib.js: the small "Image attribution and license (i)" line. Owner 2026-12-16: no credit line under a
// picture unless the (i) is tapped, and no AI model name anywhere ("I should see only StewardMD ORIGINAL").
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const A = require("../smd-attrib.js");
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");

test("clean: strips AI model names, keeps real people", () => {
  assert.equal(A.clean("AI-generated with Google Gemini, 2026-11"), "");
  assert.equal(A.clean("MAIKNOWLEDGE LLP (original SVG authored with Claude)"), "MAIKNOWLEDGE LLP");
  assert.equal(A.clean("Claude Bernard, CC BY 4.0"), "Claude Bernard, CC BY 4.0");
  assert.equal(A.clean("Nephron"), "Nephron");
});

test("describe: AI-made and in-house pictures read StewardMD original, never a model name", () => {
  const ai = A.describe({ cr: "AI-generated with Google Gemini, 2026-11" });
  assert.deepEqual([ai.own, ai.who, ai.label, ai.ai], [true, "StewardMD Original", "StewardMD Original", true]);
  assert.equal(A.describe({ cr: "StewardMD" }).who, "StewardMD Original");
  assert.equal(A.describe({ cr: "MAIKNOWLEDGE LLP (original SVG authored with Claude)" }).who, "StewardMD Original");
  assert.equal(A.describe({ cr: "Redrawn after Smith 2019" }).who, "StewardMD Original", "redrawn reads StewardMD Original (owner 2026-12-19)");
  assert.equal(A.label({ cr: "StewardMD original", li: "StewardMD original", o: "stewardmd" }), "StewardMD Original");
  assert.equal(A.label({ cr: "Nephron", li: "CC BY-SA 3.0" }), "Creative Commons");
  assert.equal(A.label({ li: "Public domain" }), "Creative Commons");
  assert.equal(A.label({ o: "commons" }), "Creative Commons");
  assert.equal(A.label({ cr: "Surawicz B, Chou Electrocardiography" }), "", "no licence recorded: no false label");
  assert.equal(A.label({}), "");
  const out = A.describe({ cr: "Nephron", li: "CC BY-SA 3.0", u: "https://commons.wikimedia.org/wiki/File:X.jpg" });
  assert.deepEqual([out.own, out.who, out.li, out.u], [false, "Nephron", "CC BY-SA 3.0", "https://commons.wikimedia.org/wiki/File:X.jpg"]);
  assert.equal(A.describe({ cr: "X", li: "CC BY 4.0", u: "javascript:alert(1)" }).u, "", "only https source links");
});

test("splitCaption: takes a plain credit tail, keeps teaching text", () => {
  const s = A.splitCaption("Rheumatic mitral stenosis with left atrial enlargement. Image: A. Doctor, CC BY 4.0, Wikimedia Commons.");
  assert.equal(s.text, "Rheumatic mitral stenosis with left atrial enlargement.");
  assert.equal(s.cr, "A. Doctor");
  assert.equal(s.li, "CC BY 4.0");
  const b = A.splitCaption("Omphalocele with sac. [Credit: StewardMD original]");
  assert.equal(b.text, "Omphalocele with sac.");
  const g = A.splitCaption("Lymph node. Credit: StewardMD (original, AI-generated with Vertex Gemini image).");
  assert.equal(g.ai, true);
  assert.doesNotMatch(g.cr + g.li + g.text, /gemini|vertex/i);
  const plain = A.splitCaption("The disc is pale and cupped. Diagram: the cup grows as rim is lost.");
  assert.equal(plain.text, "The disc is pale and cupped. Diagram: the cup grows as rim is lost.", "no credit, caption kept whole");
});

test("link: one small button, credit kept in data only, nothing for an empty credit", () => {
  const html = A.link({ cr: "AI-generated with Google Gemini, 2026-11" });
  assert.match(html, /^<button type="button" class="smd-attrib" data-smd-attrib="/);
  assert.match(html, />StewardMD Original<svg/, "only the two labels show (owner 2026-12-19)");
  const visible = html.replace(/data-smd-attrib="[^"]*"/, "");
  assert.doesNotMatch(visible, /gemini|redrawn/i, "no model or redrawn text shows");
  assert.match(A.link({ cr: "Nephron", li: "CC BY-SA 3.0" }), />Creative Commons<svg/);
  assert.match(A.link({ cr: "X", li: "CC BY 4.0", video: true }), />Creative Commons<svg/);
  assert.equal(A.link(null), "");
  assert.match(A.link({ cr: "a<b>", li: "CC BY 4.0" }, "smd-attrib-dark"), /class="smd-attrib smd-attrib-dark"/);
  assert.doesNotMatch(A.link({ cr: "a<b>\"", li: "CC BY 4.0" }), /a<b>/, "escaped");
});

test("css: the line is small but legible, with a 44px tap row", () => {
  const css = fs.readFileSync(path.join(ROOT, "smd-attrib.css"), "utf8");
  assert.match(css, /\.smd-attrib\{[^}]*font-size:11px/);
  assert.match(css, /\.smd-attrib\{[^}]*min-height:44px/);
});

test("app wiring: index.html loads the line, and no image credit text names an AI model", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /<script src="\/smd-attrib\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/smd-attrib\.css\?v=[^"]+">/);
  const files = ["kb/imglib/gifs.json", "ophthalmos/learn/media/credits.json", "tokos/explorer/credits.json",
    "tokos/learn/media/credits.json", "prep/lessons/v1/sps-omphalocele.json"];
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    const creditish = text.match(/"(?:credit|by|caption|cr|author)"\s*:\s*"[^"]*"/g) || [];
    for (const c of creditish) assert.doesNotMatch(c, /gemini|nano banana|authored with claude|vertex/i, f + ": " + c);
  }
});

test("stylesheet: the line adds its own CSS to <head> when the page has none", () => {
  const appended = [];
  const fakeDoc = {
    head: { appendChild: (el) => appended.push(el) },
    currentScript: { src: "/smd-attrib.js?v=attrX" },
    querySelector: (sel) => (/smd-attrib\.css/.test(sel) ? appended.find((e) => e.rel === "stylesheet") || null : null),
    createElement: () => ({ setAttribute() {} }),
  };
  const src = fs.readFileSync(path.join(ROOT, "smd-attrib.js"), "utf8");
  const win = { document: fakeDoc, addEventListener() {} };
  new Function("window", "globalThis", "module", src)(win, win, undefined);
  win.SMD_ATTRIB.link({ cr: "X", li: "CC BY 4.0" });
  win.SMD_ATTRIB.link({ cr: "Y", li: "CC BY 4.0" });
  assert.equal(appended.length, 1, "added once");
  assert.equal(appended[0].href, "/smd-attrib.css?v=attrX", "same version token as the script");
});
