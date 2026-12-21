// KB article image figures: figures[] entries { type: "image", src "v1/kb/media/<name>.webp",
// alt, caption, ar } render as diagram cards through /api/prep/bank/ like lesson media.
// Reader: kb-figure.js (pure helpers) + kb-protocols.js readerHTML. Route: bankPath allowlist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { bankPath } from "../functions/api/prep/bank/[[path]].js";
import { bucketOf, entryFor, hasV2 } from "../kb/tools/build-kb-v2.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const KBFigure = require(join(ROOT, "kb-figure.js"));

const good = () => ({
  id: "mitral-stenosis-echo",
  type: "image",
  title: "Rheumatic mitral stenosis",
  src: "v1/kb/media/mitral-stenosis-echo.webp",
  alt: "Parasternal long-axis echocardiogram showing thickened mitral leaflets and left atrial enlargement",
  caption: "Rheumatic mitral stenosis with left atrial enlargement. Image: A. Doctor, CC BY 4.0, Wikimedia Commons.",
  ar: 1.5,
});

globalThis.window = globalThis.window || {};
globalThis.window.KBFigure = KBFigure;
globalThis.window.KBHy = { html: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;") };
const KBPROTO = require(join(ROOT, "kb-protocols.js"));

test("isImage accepts a complete entry and rejects anything unsafe", () => {
  assert.equal(KBFigure.isImage(good()), true);
  assert.equal(KBFigure.isImage({ ...good(), type: "svg-spec" }), false);
  assert.equal(KBFigure.isImage({ ...good(), src: "v1/lessons/media/x.webp" }), false, "lesson media is not KB media");
  assert.equal(KBFigure.isImage({ ...good(), src: "v1/kb/media/../x.webp" }), false, "traversal never renders");
  assert.equal(KBFigure.isImage({ ...good(), src: "https://example.org/x.webp" }), false, "remote URLs never render");
  assert.equal(KBFigure.isImage({ ...good(), src: "v1/kb/media/x.png" }), false, "only immutable webp ships");
  assert.equal(KBFigure.isImage({ ...good(), alt: "  " }), false, "alt text is required");
  assert.equal(KBFigure.isImage({ ...good(), caption: "" }), false, "caption (with credit) is required");
  assert.equal(KBFigure.isImage(null), false);
});

test("imgUrl sends bank paths through the bank API like lesson figures", () => {
  assert.equal(KBFigure.imgUrl("v1/kb/media/x.webp"), "/api/prep/bank/v1/kb/media/x.webp");
  assert.equal(KBFigure.imgUrl("/v1/kb/media/x.webp"), "/api/prep/bank/v1/kb/media/x.webp");
  assert.equal(KBFigure.imgUrl("v1/kb/media/x.webp", "https://stewardmd.in/api/prep/bank/"), "https://stewardmd.in/api/prep/bank/v1/kb/media/x.webp");
  assert.equal(KBFigure.imgUrl("v1/kb/media/x.webp", "/api/prep/bank/", "https://stewardmd.in"), "https://stewardmd.in/api/prep/bank/v1/kb/media/x.webp");
});

test("imageHTML looks like the reader's diagram cards and escapes everything", () => {
  const html = KBFigure.imageHTML(good(), "/api/prep/bank/v1/kb/media/mitral-stenosis-echo.webp");
  assert.match(html, /<figure class="kbp-diagram-card">/);
  assert.match(html, /<img class="kbp-diagram-img" src="\/api\/prep\/bank\/v1\/kb\/media\/mitral-stenosis-echo\.webp"/);
  assert.match(html, /loading="lazy" decoding="async"/);
  assert.match(html, /width="1500" height="1000"/, "ar reserves the box before load (no layout jump)");
  assert.match(html, /alt="Parasternal long-axis echocardiogram/);
  assert.match(html, /Wikimedia Commons\./, "credit rides in the caption");
  const evil = KBFigure.imageHTML({ ...good(), title: '<script>alert(1)</script>', caption: 'A "quoted" <b>caption</b>' }, "/api/prep/bank/v1/kb/media/mitral-stenosis-echo.webp");
  assert.doesNotMatch(evil, /<script>/);
  assert.match(evil, /&lt;script&gt;/);
  assert.match(evil, /&quot;quoted&quot;/);
  assert.equal(KBFigure.imageHTML({ ...good(), alt: "" }), "", "invalid entries render nothing");
  assert.match(KBFigure.imageHTML({ ...good(), ar: undefined }), /<img/, "missing ar still renders, without box_dims");
  assert.doesNotMatch(KBFigure.imageHTML({ ...good(), ar: undefined }), /width=/);
});

test("imageKbrHTML speaks the disease page idiom and escapes everything", () => {
  const html = KBFigure.imageKbrHTML(good(), "/api/prep/bank/v1/kb/media/mitral-stenosis-echo.webp");
  assert.match(html, /<figure class="kbr-fig">/);
  assert.match(html, /<img class="kbr-media" src="\/api\/prep\/bank\/v1\/kb\/media\/mitral-stenosis-echo\.webp"/);
  assert.match(html, /loading="lazy" decoding="async"/);
  assert.match(html, /width="1500" height="1000"/);
  assert.match(html, /<p class="kbr-note">Rheumatic mitral stenosis with left atrial enlargement/);
  assert.doesNotMatch(html, /kbp-diagram/, "disease page keeps its own figure classes");
  assert.equal(KBFigure.imageKbrHTML({ ...good(), src: "https://evil.example/x.webp" }), "");
});

test("the v2 bucket builder carries figures only when present", () => {
  assert.deepEqual(entryFor({}).figures, undefined, "no figures key without figures (byte-identical rebuild)");
  const e = entryFor({ flowcharts: [], valueTables: [], figures: [good()], review: { status: "reviewed" } });
  assert.equal(e.figures.length, 1);
  assert.equal(e.status, "reviewed");
  assert.equal(hasV2({ figures: [good()] }), true, "a figures-only article ships a bucket entry");
  assert.equal(hasV2({}), false);
  assert.equal(hasV2({ flowcharts: [{}] }), true);
  for (const id of ["mitral_stenosis", "CAP", "11_beta_hydroxylase_deficiency"]) {
    const b = bucketOf(id);
    assert.ok(b >= 0 && b < 64, id);
  }
});

test("bankPath serves KB media and nothing around it", () => {
  assert.equal(bankPath({ path: ["v1", "kb", "media", "mitral-stenosis-echo.webp"] }), "v1/kb/media/mitral-stenosis-echo.webp");
  assert.equal(bankPath({ path: ["v12", "kb", "media", "xx.webp"] }), "v12/kb/media/xx.webp");
  assert.equal(bankPath({ path: ["v1", "kb", "media", "..", "x.webp"] }), null);
  assert.equal(bankPath({ path: ["v1", "kb", "media", "x.jpg"] }), null);
  assert.equal(bankPath({ path: ["v1", "kb", "media", "x.webp", "y"] }), null);
  assert.equal(bankPath({ path: ["v1", "kb", "other", "x.webp"] }), null);
  assert.equal(bankPath({ path: ["v1", "lessons", "media", "xx.webp"] }), "v1/lessons/media/xx.webp", "lesson media still served");
});

test("every figures[] entry in every KB reference article is renderable", () => {
  const dir = join(ROOT, "kb", "reference");
  let articles = 0, images = 0, drawn = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (!(d.figures || []).length) continue;
    articles++;
    for (const fig of d.figures) {
      if (fig.type === "image") {
        assert.equal(KBFigure.isImage(fig), true, f + ": image entry fails isImage");
        images++;
      } else if (fig.type === "svg-spec") {
        assert.ok(fig.spec && (fig.spec.columns || []).length > 0, f + ": svg-spec without columns");
        drawn++;
      } else {
        assert.fail(f + ": unknown figure type " + fig.type);
      }
    }
  }
  assert.ok(images >= 1, "at least one shipped image figure is covered");
});

test("readerHTML draws image figures in order and keeps drawn-figure jump targets", () => {
  const drawn = {
    id: "pathway", type: "svg-spec", title: "Pathway",
    spec: { columns: [{ header: "A", items: ["a1"] }, { header: "B", items: ["b1"] }], flows: [["a1", "b1"]] },
  };
  const p = {
    id: "demo", title: "Demo", subject: "cardiology", summary: "Demo summary.",
    sections: [{ kind: "recognise", title: "Recognise", items: ["Feature one."] }],
    sources: [{ org: "Society", title: "Guideline", year: 2024, url: "https://example.org/g" }],
    review: { status: "ai_drafted", compiled: "2026-09-25" },
    figures: [{ ...good(), id: "img0", title: "Echo" }, drawn, { type: "image", id: "bad", src: "https://evil.example/x.webp" }],
  };
  const html = KBPROTO.readerHTML(p, { idPrefix: "t" });
  assert.match(html, /id="tFigImg0"/, "image section has its jump target");
  assert.match(html, /data-kbp-jump="tFigImg0">Echo</, "image has its TOC chip");
  assert.match(html, /id="tFig0"/, "the drawn figure keeps its Fig0 target after an earlier image");
  assert.match(html, /kbp-diagram-img/, "image uses the diagram card look");
  assert.doesNotMatch(html, /evil\.example/, "invalid entries render nothing and add no chip");
  assert.doesNotMatch(html, /FigImg2/, "the invalid entry adds no section or chip");
});

function mockDomImg(attrs) {
  const listeners = {};
  const cls = new Set();
  const el = {
    tagName: "IMG",
    isConnected: true,
    complete: false,
    naturalWidth: 0,
    attrs: Object.assign({}, attrs),
    classList: {
      add(c) { cls.add(c); },
      remove(c) { cls.delete(c); },
      contains(c) { return cls.has(c); },
    },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatch(ev) { (listeners[ev] || []).forEach((fn) => fn()); },
  };
  return el;
}

function mockBox(tag, className, children) {
  const cls = new Set(String(className || "").split(/\s+/).filter(Boolean));
  const el = {
    tagName: tag.toUpperCase(),
    className,
    children: children || [],
    parentNode: null,
    classList: {
      add(c) { cls.add(c); },
      remove(c) { cls.delete(c); },
      contains(c) { return cls.has(c); },
    },
    closest(sel) {
      const want = sel.split(",").map((s) => s.trim().replace(/^\./, ""));
      let cur = this;
      while (cur) {
        if (want.some((w) => cur.classList && cur.classList.contains(w))) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const ch of (node.children || [])) {
          if (sel === ".igl-strip-it" && ch.classList && ch.classList.contains("igl-strip-it")) out.push(ch);
          else if (sel.includes("img") && ch.tagName === "IMG") out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    },
    removeChild(ch) {
      const idx = this.children.indexOf(ch);
      if (idx >= 0) { this.children.splice(idx, 1); ch.parentNode = null; }
    },
  };
  for (const ch of el.children) ch.parentNode = el;
  return el;
}

test("gated /api/prep/bank src routes through the signed loader, fades in on load, and removes failing figures after one retry", async () => {
  const RM = require(join(ROOT, "remote-media.js"));
  assert.equal(RM.isGatedPath("v90/img/fx-4bb531aa10d5fad5.webp"), true, "pre-client gatedTest claims v90/img/*");
  assert.equal(RM.isGatedPath("v1/kb/media/mitral-stenosis-echo.webp"), false, "public kb/media stays public");

  const prevBase = globalThis.SMD_API_BASE;
  const prevRM = globalThis.SMD_REMOTE_MEDIA;
  const prevClient = globalThis.PREP_BANK_CLIENT;
  const prevIO = globalThis.IntersectionObserver;
  try {
    globalThis.SMD_API_BASE = "https://stewardmd.in";
    delete globalThis.IntersectionObserver;
    const raw = "/api/prep/bank/v90/img/fx-4bb531aa10d5fad5.webp";
    assert.equal(KBFigure.gatedBankPath(raw), "v90/img/fx-4bb531aa10d5fad5.webp");
    const attrs = KBFigure.imgAttrs(raw);
    assert.match(attrs, /src="data:image\/gif;base64,/);
    assert.match(attrs, /data-kb-src="https:\/\/stewardmd\.in\/api\/prep\/bank\/v90\/img\/fx-4bb531aa10d5fad5\.webp"/);
    assert.match(attrs, /data-smd-rm="v90\/img\/fx-4bb531aa10d5fad5\.webp"/);

    // 1) Signed loader success via SMD_REMOTE_MEDIA.load
    const calls = [];
    globalThis.SMD_REMOTE_MEDIA = {
      key: RM.key,
      isGatedPath: RM.isGatedPath,
      load: async (p) => { calls.push(p); return "blob:signed-" + p; },
    };
    const img1 = mockDomImg({ src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "data-kb-src": "https://stewardmd.in" + raw, "data-smd-rm": "v90/img/fx-4bb531aa10d5fad5.webp" });
    const box1 = mockBox("span", "igl-media-box", [img1]);
    img1.closest = (s) => box1.closest(s);
    const btn1 = mockBox("button", "igl-strip-it", [box1]);
    const row1 = mockBox("div", "igl-strip-row", [btn1]);
    const fig1 = mockBox("figure", "igl-inl", [row1]);
    KBFigure.wire(fig1);
    assert.equal(img1.classList.contains("kb-img-loading"), true, "starts hidden until loaded");
    assert.equal(box1.classList.contains("kb-fig-loading"), true, "shows loading placeholder");
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(calls, ["v90/img/fx-4bb531aa10d5fad5.webp"]);
    assert.equal(img1.getAttribute("src"), "blob:signed-v90/img/fx-4bb531aa10d5fad5.webp");
    img1.naturalWidth = 640;
    img1.dispatch("load");
    assert.equal(img1.classList.contains("kb-img-loaded"), true, "fades in on load");
    assert.equal(box1.classList.contains("kb-fig-loading"), false);

    // 2) Signed load fails -> retries once -> removes figure card & wrapper completely
    let loadTries = 0;
    globalThis.SMD_REMOTE_MEDIA = {
      key: RM.key,
      isGatedPath: RM.isGatedPath,
      load: async () => { loadTries++; throw { why: "gone" }; },
    };
    const img2 = mockDomImg({ src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "data-kb-src": "https://stewardmd.in" + raw, "data-smd-rm": "v90/img/fx-4bb531aa10d5fad5.webp" });
    const box2 = mockBox("span", "igl-media-box", [img2]);
    img2.closest = (s) => box2.closest(s);
    const btn2 = mockBox("button", "igl-strip-it", [box2]);
    const row2 = mockBox("div", "igl-strip-row", [btn2]);
    const fig2 = mockBox("figure", "igl-inl", [row2]);
    const host2 = mockBox("div", "dx-reader-content", [fig2]);
    let emptied = false;
    KBFigure.wire(host2, { onEmpty: () => { emptied = true; } });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(loadTries, 1, "a file that does not exist is not asked for again");
    assert.equal(host2.children.length, 0, "failing figure card and caption wrapper are removed");
    assert.equal(emptied, true);

    // 3) A weak connection keeps the figure on the page and hands it to the loader, which tries again by itself
    const shown = [];
    globalThis.SMD_REMOTE_MEDIA = { key: RM.key, isGatedPath: RM.isGatedPath, load: async () => { throw { why: "offline" }; }, show: (el, p) => shown.push(p) };
    const img3 = mockDomImg({ src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "data-kb-src": "https://stewardmd.in" + raw, "data-smd-rm": "v90/img/fx-4bb531aa10d5fad5.webp" });
    const box3 = mockBox("span", "igl-media-box", [img3]);
    img3.closest = (s) => box3.closest(s);
    const host3 = mockBox("div", "dx-reader-content", [mockBox("figure", "igl-inl", [mockBox("div", "igl-strip-row", [mockBox("button", "igl-strip-it", [box3])])])]);
    KBFigure.wire(host3);
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(shown, ["v90/img/fx-4bb531aa10d5fad5.webp"]);
    assert.equal(host3.children.length, 1, "the figure stays");
  } finally {
    if (prevBase === undefined) delete globalThis.SMD_API_BASE; else globalThis.SMD_API_BASE = prevBase;
    if (prevRM === undefined) delete globalThis.SMD_REMOTE_MEDIA; else globalThis.SMD_REMOTE_MEDIA = prevRM;
    if (prevClient === undefined) delete globalThis.PREP_BANK_CLIENT; else globalThis.PREP_BANK_CLIENT = prevClient;
    if (prevIO === undefined) delete globalThis.IntersectionObserver; else globalThis.IntersectionObserver = prevIO;
  }
});

test("redrawCaptionHtml renders figcaption with legend and exact Credits: StewardMD Original line", () => {
  assert.equal(KBFigure.REDRAW_CREDIT, "Credits: StewardMD Original");
  const html = KBFigure.redrawCaptionHtml({ t: "Mitral stenosis", c: "Opening snap precedes the diastolic rumble." });
  assert.match(html, /^<figcaption class="smd-rfig-cap">[\s\S]*<\/figcaption>$/);
  assert.match(html, /<b class="smd-rfig-t">Mitral stenosis<\/b>/);
  assert.match(html, /<span class="smd-rfig-leg">Opening snap precedes the diastolic rumble\.<\/span>/);
  assert.match(html, /<span class="smd-rfig-cr">Credits: StewardMD Original<\/span>/);
  assert.equal(/[\u2013\u2014]/.test(html), false, "no em/en dash");

  // Escapes unsafe HTML and falls back to title when caption is absent
  const escaped = KBFigure.redrawCaptionHtml({ t: "A <script> & B", c: "" }, { showTitle: false });
  assert.doesNotMatch(escaped, /<script>/);
  assert.match(escaped, /A &lt;script&gt; &amp; B/);
  assert.match(escaped, /Credits: StewardMD Original/);
});

test("redrawCaptionHtml shows the original label and keeps the detailed credit in the attribution button", async () => {
  const prev = globalThis.SMD_ATTRIB;
  globalThis.SMD_ATTRIB = (await import("../smd-attrib.js")).default;
  try {
    const html = KBFigure.redrawCaptionHtml({ t: "Mitral stenosis", c: "Opening snap." });
    assert.match(html, /class="smd-attrib"/);
    const visible = html.replace(/data-smd-attrib="[^"]*"/, "");
    assert.match(visible, />StewardMD Original<svg/);
    assert.match(visible, /aria-label="StewardMD Original attribution and license"/);
    assert.equal(visible.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      "Mitral stenosis Opening snap. StewardMD Original");
  } finally { if (prev === undefined) delete globalThis.SMD_ATTRIB; else globalThis.SMD_ATTRIB = prev; }
});
