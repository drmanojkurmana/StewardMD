#!/usr/bin/env node
// NEET-SS Medical Oncology previous-year question bank from a PDF export ("Question No: / Question ID: / Question: /
// Answer Options: / (A): ... / Correct Answer: X / Explanation: ... / Reference:"). Dev-only, never shipped.
//   node tools/pyq-ss-pdf.mjs <file.pdf> [outDir=prep/pyq-ssb/out]
// Owner 2026-12-08: a separate PYQ module in the NEET-SS Medical Oncology section, every question, option, key and
// explanation kept as the source has them (option order too). Dropped: the platform's question IDs, page headers, links.
// COPYRIGHT: the repo is public. outDir is gitignored (/prep/pyq-ssb/) and goes to R2 under v5/pyq-ssb/ (gated like every
// bank path): node tools/prep-upload-bank.mjs --dir prep/pyq-ssb/out --as v5/pyq-ssb [--yes]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { SUBJECT, assertClean } from "./pyq-ss-build.mjs";

export const SET = 50;            // questions per practice set on the module screen
const VER = "v5", DIR = "pyq-ssb"; // image names are bank paths (prep-pyq.js itemImg): v5/pyq-ssb/img/<name>.webp
const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;

// One field's raw lines -> display text: wrapped lines joined, bullets as "- ", short "Heading:" lines bold, no links.
export function tidy(lines) {
  const out = [];
  let cur = null;   // { kind: "p"|"li", text, len, ind }
  const flush = () => { if (cur && cur.text) out.push(cur.kind === "li" ? "- " + cur.text : cur.text); cur = null; };
  for (const raw of lines) {
    const hadUrl = /(?:https?:\/\/|www\.)\S/i.test(raw);
    const l = raw.replace(URL_RE, "").replace(/\s+$/, "");
    if (!l.trim()) { if (!hadUrl && cur) cur.gap = true; continue; }   // a blank line (often a page break) may still split a sentence
    const t = l.trim(), ind = l.length - l.replace(/^\s+/, "").length;
    if (!/\s/.test(t) && /[/.]/.test(t) && /[/=?&]/.test(t)) continue;   // the wrapped tail of a link
    const bullet = /^[•▪◦○●]\s*/.exec(t);
    if (bullet) { flush(); cur = { kind: "li", text: t.slice(bullet[0].length), len: l.length, ind }; continue; }
    if (/^[^.!?]{2,70}:$/.test(t) && !/^\(/.test(t)) { flush(); out.push("**" + t + "**"); continue; }
    // a short wrapped line also continues when the next starts lower case and the sentence is not finished
    const cont = cur && /^[a-z(]/.test(t) && !/[.?!:]$/.test(cur.text);
    if (cur && (cont || (cur.kind === "li" ? ind > cur.ind || (!cur.gap && cur.len >= 55) : !cur.gap && cur.len >= 55))) {
      cur.text += (/[-/]$/.test(cur.text) ? "" : " ") + t; cur.len = l.length; cur.gap = false; continue;
    }
    flush(); cur = { kind: "p", text: t, len: l.length, ind };
  }
  flush();
  // Blank line between blocks, none inside a run of bullets (prep-expfmt reads "- " runs as one list).
  return out.map((s, i) => (i && !(s.startsWith("- ") && out[i - 1].startsWith("- ")) ? "\n" : "") + s).join("\n").replace(/[ \t]+/g, " ").trim();
}

// pdftotext -layout text -> [{ n, q, o[4], a, exp }] in source order.
export function parse(text) {
  const lines = text.replace(/\f/g, "\n").split("\n"), items = [];
  let it = null, sec = null, buf = {};
  const done = () => {
    if (!it) return;
    const opts = [];
    (buf.opts || []).forEach((l) => { const m = /^\s*\(([A-D])\):\s*(.*)$/.exec(l); if (m) opts.push([m[1], m[2].trim()]); else if (opts.length && l.trim()) opts[opts.length - 1][1] += " " + l.trim(); });
    if (opts.length !== 4 || opts.map((x) => x[0]).join("") !== "ABCD") throw new Error("Q" + it.n + ": expected options A-D, got " + opts.map((x) => x[0]).join(""));
    if (it.a < 0) throw new Error("Q" + it.n + ": no key");
    const why = tidy(buf.why || []), ref = tidy(buf.ref || []);
    // References stay in the text as "Reference:" lines: prep-expfmt shows each as a reference chip.
    const refs = ref ? "\n\n" + ref.split(/\n+/).filter(Boolean).map((r) => "Reference: " + r.replace(/^- /, "")).join("\n") : "";
    items.push({ n: it.n, q: tidy(buf.stem || []), o: opts.map((x) => x[1].replace(/\s+/g, " ")), a: it.a, exp: (tidy(buf.exp || []) + (why ? "\n\n" + why : "") + refs).trim() });
  };
  for (const l of lines) {
    const t = l.trim();
    let m;
    if ((m = /^Question No:\s*(\d+)$/.exec(t))) { done(); it = { n: +m[1], a: -1 }; sec = null; buf = {}; continue; }
    if (!it) continue;
    if (/^Question ID:/.test(t)) { sec = null; continue; }
    if (t === "Question:") { sec = "stem"; continue; }
    if (t === "Answer Options:") { sec = "opts"; continue; }
    if ((m = /^Correct Answer:\s*([A-D])$/.exec(t))) { it.a = "ABCD".indexOf(m[1]); sec = null; continue; }
    if (t === "Explanation:") { sec = "exp"; continue; }
    if (/^Explanation of \w+ options?:$/i.test(t)) { sec = "why"; (buf.why = buf.why || []).push(t); continue; }
    if (/^References?:/.test(t)) { sec = "ref"; const r = t.replace(/^References?:\s*/, ""); buf.ref = buf.ref || []; if (r) buf.ref.push(r); continue; }
    if (sec) (buf[sec] = buf[sec] || []).push(l);
  }
  done();
  return items;
}

// pdftohtml -xml -> figures in reading order, each tied to the question and section it sits in.
export function figures(xml) {
  const out = [];
  let qn = 0, sec = "";
  for (const page of xml.split('<page number="').slice(1)) {
    const els = [];
    for (const m of page.matchAll(/<image top="(\d+)" left="\d+" width="(\d+)" height="(\d+)" src="([^"]+)"/g)) els.push([+m[1], 0, { w: +m[2], h: +m[3], src: m[4] }]);
    for (const m of page.matchAll(/<text top="(\d+)"[^>]*>(.*?)<\/text>/g)) els.push([+m[1], 1, m[2].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim()]);
    els.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (const [, k, v] of els) {
      if (k) {
        const m = /^Question No:\s*(\d+)/.exec(v);
        if (m) { qn = +m[1]; sec = ""; } else if (v === "Question:") sec = "stem"; else if (/^Explanation/.test(v)) sec = "exp";
      } else if (v.h >= 20 && v.w >= 64 && qn && sec) out.push({ n: qn, where: sec === "exp" ? "exp" : "stem", src: v.src });
    }
  }
  return out;
}

// Items + sets of SET questions. The source carries no exam year per question, so no year chip (pyq: []).
export function build(parsed, figs) {
  const by = {};
  figs.forEach((f) => { (by[f.n] = by[f.n] || []).push(f); });
  const items = parsed.map((p) => {
    const id = "pyqssb-" + p.n, f = by[p.n] || [], st = f.filter((x) => x.where === "stem"), ex = f.filter((x) => x.where === "exp");
    const it = { id, exam: "neet-ss", kind: "recall", src: "neet-ss-onc-bank", n: p.n, subject: SUBJECT, ts: SUBJECT, q: p.q, o: p.o, a: p.a, exp: p.exp, pyq: [] };
    const name = (x, k) => VER + "/" + DIR + "/img/" + id + "-" + (x.where === "exp" ? "x" : "q") + (k + 1) + ".webp";
    if (st.length) { it.img = st.map(name); if (ex.length) it.ximg = ex.map(name); }
    else if (ex.length) { it.img = ex.map(name); it.imgPlace = "exp"; }
    it._files = st.map((x, k) => [x.src, name(x, k)]).concat(ex.map((x, k) => [x.src, name(x, k)]));
    return it;
  });
  const papers = [];
  for (let i = 0; i < items.length; i += SET) {
    const part = items.slice(i, i + SET);
    papers.push({ id: "neet-ss-onc-bank-" + (papers.length + 1), exam: "neet-ss", kind: "recall", set: papers.length + 1, from: part[0].n, to: part[part.length - 1].n, n: part.length, items: part.map((x) => x.id) });
  }
  return { items, papers };
}

if (process.argv[1] && process.argv[1].endsWith("pyq-ss-pdf.mjs")) {
  const [pdf, out = "prep/pyq-ssb/out"] = process.argv.slice(2);
  if (!pdf) { console.error("usage: node tools/pyq-ss-pdf.mjs <file.pdf> [outDir]"); process.exit(1); }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pyqssb-"));
  const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28 }); if (r.status) throw new Error(cmd + " failed: " + r.stderr); return r; };
  run("pdftotext", ["-layout", pdf, path.join(tmp, "a.txt")]);
  run("pdftohtml", ["-xml", "-q", pdf, path.join(tmp, "doc")]);
  const parsed = parse(fs.readFileSync(path.join(tmp, "a.txt"), "utf8"));
  const figs = figures(fs.readFileSync(path.join(tmp, "doc.xml"), "utf8")).map((f) => ({ ...f, src: path.resolve(tmp, path.basename(f.src)) }));
  const { items, papers } = build(parsed, figs);
  fs.mkdirSync(path.join(out, "img"), { recursive: true });
  let nimg = 0;
  items.forEach((it) => { it._files.forEach(([src, name]) => { run("cwebp", ["-quiet", "-q", "78", src, "-o", path.join(out, "img", path.basename(name))]); nimg++; }); delete it._files; });
  const body = JSON.stringify({ v: 1, items }), h8 = crypto.createHash("sha1").update(body).digest("hex").slice(0, 8), file = "items-" + h8 + ".json";
  const index = { v: 1, papers, file, n: items.length };
  assertClean(index); assertClean(items);
  fs.writeFileSync(path.join(out, file), body); fs.writeFileSync(path.join(out, "index.json"), JSON.stringify(index));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${items.length} items (first ${items[0].n}, last ${items[items.length - 1].n}), ${papers.length} sets, ${nimg} images -> ${out}/${file}`);
}
