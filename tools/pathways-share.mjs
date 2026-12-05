#!/usr/bin/env node
/* Shrinks the KB pathway pages in the APP BUNDLE (owner 2026-12-06). Every kb/pathways/*.html page carries the same
   inline runtime (an 88 KB <style>, a 40 KB <script> and five smaller blocks): about 330 of 420 MB. This moves each
   <style>/<script> block that is byte-identical across many pages into one shared file, _shared/<hash>.css|js, and
   puts a <link>/<script src> at the same spot. A classic external script without async/defer runs at the same moment
   as the inline one and a <link> applies in the same cascade order, so the pages behave the same.
   Run on the www copy only (scripts/build-www.sh); the repo pages stay as authored.
   node tools/pathways-share.mjs <dir> */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const MIN_BYTES = 1024, MIN_FILES = 3;
const BLOCK = /<(style|script)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
const hash = (s) => createHash("sha1").update(s).digest("hex").slice(0, 12);

// A block is shareable only if moving it out cannot change how it runs: no src, no type other than plain JavaScript
// or CSS (module scripts defer, JSON blocks are read as text by the page).
function shareable(tag, attrs) {
  if (/\bsrc\s*=/i.test(attrs)) return false;
  const t = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
  return !t || (tag === "script" ? /^(text|application)\/javascript$/i : /^text\/css$/i).test(t);
}
// Spans inside <!-- --> comments are left alone: moving them out would switch them on.
const commentSpans = (s) => [...s.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m.index + m[0].length]);
const inComment = (spans, i) => spans.some(([a, b]) => i > a && i < b);

export function share(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".html"));
  const pages = files.map((f) => ({ f, s: readFileSync(join(dir, f), "utf8") }));
  const count = new Map();
  for (const p of pages) {
    const spans = commentSpans(p.s), seen = new Set();
    for (const m of p.s.matchAll(BLOCK)) {
      const [, tag, attrs = "", body] = m;
      if (body.length < MIN_BYTES || !shareable(tag, attrs) || inComment(spans, m.index)) continue;
      const k = tag.toLowerCase() + ":" + hash(body);
      if (!seen.has(k)) { seen.add(k); count.set(k, (count.get(k) || 0) + 1); }
    }
  }
  const keep = new Set([...count].filter(([, n]) => n >= MIN_FILES).map(([k]) => k));
  mkdirSync(join(dir, "_shared"), { recursive: true });
  const written = new Set();
  let before = 0, after = 0;
  for (const p of pages) {
    const spans = commentSpans(p.s);
    before += Buffer.byteLength(p.s);
    const out = p.s.replace(BLOCK, (all, tag, attrs = "", body, at) => {
      const t = tag.toLowerCase(), k = t + ":" + hash(body);
      if (!keep.has(k) || inComment(spans, at)) return all;
      const name = "_shared/" + k.split(":")[1] + (t === "style" ? ".css" : ".js");
      if (!written.has(name)) { writeFileSync(join(dir, name), "﻿" + body); written.add(name); }  // BOM: always read as UTF-8
      return t === "style"
        ? '<link rel="stylesheet" href="' + name + '"' + attrs + ">"
        : "<script" + attrs + ' src="' + name + '"></script>';
    });
    after += Buffer.byteLength(out);
    if (out !== p.s) writeFileSync(join(dir, p.f), out);
  }
  return { pages: pages.length, shared: written.size, before, after };
}

if (import.meta.url === "file://" + process.argv[1]) {
  const r = share(process.argv[2] || "www/kb/pathways");
  console.log("pathways-share: " + r.pages + " pages, " + r.shared + " shared files, " + (r.before / 1e6).toFixed(1) + " -> " + (r.after / 1e6).toFixed(1) + " MB");
}
