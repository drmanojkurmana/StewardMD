#!/usr/bin/env node
/* Upload phone-sized redrawn textbook figures (WebP or JPG) to R2 (bucket stewardmd-offline,
 * key prefix prep-bank/figs-redraw/), where functions/api/prep/bank/[[path]].js serves
 * them at /api/prep/bank/figs-redraw/<book>/<stem>.(webp|jpg) for signed-in users.
 *
 *   node tools/upload-redraw-figures.mjs                     # dry run: counts + sizes
 *   node tools/upload-redraw-figures.mjs --yes [--jobs 6]    # upload with wrangler
 *   node tools/upload-redraw-figures.mjs --only anaesthesia  # dry run for one book
 *   node tools/upload-redraw-figures.mjs --check             # verify 200 via tool token
 *
 * Dev-only; run by the owner with wrangler authenticated. Re-running is safe.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const BUCKET = "stewardmd-offline";
export const PREFIX = "prep-bank/figs-redraw/";
export const DEFAULT_DIR = path.join(os.homedir(), "prep-data", "imgbank", "web");

const BOOK_RE = /^[a-z0-9-]{2,40}$/;
const FILE_RE = /^[a-z0-9_-]{2,80}\.(?:webp|jpg)$/;

export function listFiles(dir = DEFAULT_DIR) {
  if (!fs.existsSync(dir)) throw new Error(`WebP directory not found: ${dir}`);
  const out = [];
  const bad = [];
  for (const bookEnt of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!bookEnt.isDirectory()) continue;
    const book = bookEnt.name;
    const bookDir = path.join(dir, book);
    for (const fileEnt of fs.readdirSync(bookDir, { withFileTypes: true })) {
      if (!fileEnt.isFile() || !/\.(?:webp|jpg)$/i.test(fileEnt.name)) continue;
      const rel = `${book}/${fileEnt.name}`;
      if (!BOOK_RE.test(book) || !FILE_RE.test(fileEnt.name)) {
        bad.push(rel);
        continue;
      }
      const abs = path.join(bookDir, fileEnt.name);
      out.push({
        src: abs,
        book,
        rel,
        key: PREFIX + rel,
        bytes: fs.statSync(abs).size,
      });
    }
  }
  if (bad.length) throw new Error("names the server would refuse:\n  " + bad.join("\n  "));
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function putArgs(f) {
  return [
    "wrangler",
    "r2",
    "object",
    "put",
    `${BUCKET}/${f.key}`,
    "--file",
    f.src,
    "--content-type",
    /\.jpg$/.test(f.key) ? "image/jpeg" : "image/webp",
    "--cache-control",
    "private, max-age=31536000",
    "--remote",
  ];
}

function runWrangler(args) {
  return new Promise((res, rej) => {
    const p = spawn("npx", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (c) => (c === 0 ? res() : rej(new Error(err.slice(-400) || `wrangler exit ${c}`))));
  });
}

async function putOne(f, tries = 4) {
  const args = putArgs(f);
  for (let t = 1; ; t++) {
    try {
      return await runWrangler(args);
    } catch (e) {
      if (t >= tries) throw e;
      await new Promise((r) => setTimeout(r, 2000 * t));
    }
  }
}

async function pool(items, jobs, fn) {
  let i = 0;
  let done = 0;
  const failed = [];
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      while (i < items.length) {
        const f = items[i++];
        try {
          await fn(f);
        } catch (e) {
          failed.push(`${f.rel}: ${String((e && e.message) || e).slice(0, 160)}`);
        }
        if (++done % 100 === 0) console.log(`  ${done}/${items.length}`);
      }
    })
  );
  return failed;
}

async function main(argv = process.argv.slice(2)) {
  const arg = (k, d) => {
    const i = argv.indexOf(k);
    return i >= 0 ? argv[i + 1] : d;
  };
  const dir = path.resolve(arg("--dir", DEFAULT_DIR));
  const only = arg("--only", null);
  const jobs = Math.max(1, Math.min(16, Number(arg("--jobs", 6)) || 6));
  const skip = Math.max(0, Number(arg("--skip", 0)) || 0);

  let files = listFiles(dir);
  if (only) files = files.filter((f) => f.book === only);
  const mb = (files.reduce((a, f) => a + f.bytes, 0) / 1e6).toFixed(1);

  if (argv.includes("--check")) {
    const { readToken } = await import("./_bank-token.mjs");
    const tok = readToken();
    if (!tok) throw new Error("no tool token ($SMD_TOOL_TOKEN or ~/.config/stewardmd/tool-token)");
    const failed = await pool(files, jobs, async (f) => {
      const r = await fetch("https://stewardmd.in/api/prep/bank/figs-redraw/" + f.rel, {
        method: "HEAD",
        headers: { "X-SMD-Tool": tok },
      });
      if (r.status !== 200) throw new Error("HTTP " + r.status);
    });
    console.log(
      failed.length
        ? `MISSING ${failed.length} of ${files.length}:\n  ` + failed.slice(0, 40).join("\n  ")
        : `all ${files.length} files answer 200.`
    );
    process.exit(failed.length ? 1 : 0);
  }

  if (!argv.includes("--yes")) {
    const byBook = {};
    for (const f of files) byBook[f.book] = (byBook[f.book] || 0) + 1;
    console.log(`${files.length} files, ${mb} MB -> r2://${BUCKET}/${PREFIX}... (dry run; add --yes to upload)`);
    for (const b of Object.keys(byBook).sort()) console.log(`  ${b}: ${byBook[b]}`);
    for (const f of files.slice(0, 6)) console.log(`  sample: ${f.key}`);
    return;
  }

  const batch = files.slice(skip);
  console.log(`uploading ${batch.length} files (${mb} MB) via wrangler, ${jobs} at a time` + (skip ? ` (skipped ${skip})` : ""));
  const failed = await pool(batch, jobs, putOne);
  if (failed.length) {
    console.error(`FAILED ${failed.length}:\n  ` + failed.join("\n  "));
    process.exit(1);
  }
  console.log(`uploaded ${batch.length} files. Next: node tools/upload-redraw-figures.mjs --check`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
