#!/usr/bin/env node
// Builds rust/research-stats's Cox kernel for the phone (feature "app-kernel", ~35 KB of WebAssembly) and writes
// research-stats-rust.js at the repo root: an ES5 loader with the .wasm inside it as base64, so the app bundle, the
// stats worker and OTA carry it like any other root script (no separate .wasm file to copy or fetch).
// Run: node scripts/build-research-stats-rust.mjs   (needs rustup target wasm32-unknown-unknown)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CRATE = path.join(ROOT, "rust/research-stats");
execFileSync("cargo", ["build", "--release", "--target", "wasm32-unknown-unknown", "--features", "app-kernel"], { cwd: CRATE, stdio: "inherit" });
const wasm = fs.readFileSync(path.join(CRATE, "target/wasm32-unknown-unknown/release/research_stats.wasm"));
const sha = createHash("sha256").update(wasm).digest("hex");
const tpl = fs.readFileSync(path.join(ROOT, "scripts/research-stats-rust.tpl.js"), "utf8");
const out = tpl.replace("__WASM_SHA__", sha).replace("__WASM_BYTES__", String(wasm.length)).replace("__WASM_B64__", wasm.toString("base64"));
fs.writeFileSync(path.join(ROOT, "research-stats-rust.js"), out);
console.log("research-stats-rust.js: " + wasm.length + " bytes of wasm, sha256 " + sha.slice(0, 12));
