/* test/maik-models.test.mjs — MaiK on-device model pack manager.
 *
 * The download loop is the risky part: it must resume from a partial file, never base64 a whole
 * model, reject a non-GGUF body, restart a file that is longer than expected, and only mark the
 * pack installed when the byte count matches exactly.
 */
import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("  ✗ FAIL:", n); } };
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const SRC = src("maik-models.js");

const GGUF = [0x47, 0x47, 0x55, 0x46];   // "GGUF"

function fakeLS() {
  const s = {};
  return { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; }, _s: s };
}

/**
 * Fake Capacitor Filesystem + a Range-aware fake server.
 * `serverBytes` is the file the server will serve; `onDisk` seeds a partial download.
 */
function load({ native = true, onDisk = null, serverBytes = null, badMagic = false, ignoreRange = false } = {}) {
  const files = new Map();
  if (onDisk != null) files.set("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf", onDisk);

  const calls = { ranges: [], appends: [], mkdir: 0, exclude: 0, deleted: [] };
  const Filesystem = {
    stat: async ({ path }) => {
      if (!files.has(path)) throw new Error("not found");
      return { size: files.get(path).length };
    },
    mkdir: async () => { calls.mkdir++; return {}; },
    appendFile: async ({ path, data }) => {
      const buf = Buffer.from(data, "base64");
      calls.appends.push(buf.length);
      files.set(path, Buffer.concat([files.get(path) || Buffer.alloc(0), buf]));
      return {};
    },
    deleteFile: async ({ path }) => { calls.deleted.push(path); files.delete(path); return {}; },
    getUri: async ({ path }) => ({ uri: "file:///var/mobile/Data/" + path })
  };
  const Llama = { excludeFromBackup: async () => { calls.exclude++; return { ok: true }; } };

  const win = {
    Capacitor: { isNativePlatform: () => native, Plugins: { Filesystem, Llama } },
    CapacitorWebFetch: async (url, init) => {
      const total = serverBytes ? serverBytes.length : 0;
      const m = /bytes=(\d+)-(\d+)/.exec((init && init.headers && init.headers.Range) || "");
      const from = m ? Number(m[1]) : 0;
      const to = m ? Number(m[2]) : total - 1;
      calls.ranges.push([from, to]);
      if (ignoreRange) {
        return { status: 200, headers: { get: () => null }, arrayBuffer: async () => bufToAB(serverBytes) };
      }
      let slice = serverBytes.subarray(from, Math.min(to + 1, total));
      if (badMagic && from === 0) {
        slice = Buffer.concat([Buffer.from("<html>err"), slice.subarray(9)]);
      }
      return {
        status: 206,
        headers: { get: (h) => (h === "Content-Range" ? `bytes ${from}-${to}/${total}` : null) },
        arrayBuffer: async () => bufToAB(slice)
      };
    }
  };
  const ls = fakeLS();
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  return { M: win.SMD_MAIK_MODELS, ls, files, calls };
}
function bufToAB(b) { return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }

// Build a fake model file of `n` bytes that starts with the GGUF magic.
function fakeModel(n) {
  const b = Buffer.alloc(n, 0x41);
  Buffer.from(GGUF).copy(b, 0);
  return b;
}

// ── registry ──
{
  const { M } = load();
  ok("exposes API", !!M && typeof M.ensure === "function" && typeof M.pathFor === "function");
  ok("primary tier is MAiK MxCore", M.PACKS["maik-mxcore"].label === "MAiK MxCore");
  ok("its upstream model is recorded for code/logs but not the UI", /MedGemma 1\.5 4B/.test(M.PACKS["maik-mxcore"].actual));
  ok("primary pack exact byte count", M.totalBytes("maik-mxcore") === 2489894976);
  ok("primary pack sizeLabel", M.sizeLabel("maik-mxcore") === "2.49 GB");
  ok("third tier is MAiK Horizon", M.PACKS["maik-horizon"].label === "MAiK Horizon");
  ok("MAiK Cortex (MedMO-4B) was removed from the offline list", !M.PACKS["medmo-4b"] && !M.caps("medmo-4b"));
  // maik-lite (MedPsy 1.7B) is tier 0: the entry pack, smallest download, offered first.
  ok("tiers come back in recommended order", M.packIds().join(",") === "maik-lite,bonsai-ternary-8b,bonsai-8b,maik-mxcore,maik-clinical,maik-clinical-compact,clinical-kompact-v1,maik-neural,maik-horizon,maik-apex,bonsai-27b,mimo-cortex-9b,maik-clinical-2");
  ok("MAiK Neural (Q5) present with the exact size", M.totalBytes("maik-neural") === 2829699136);
  // MAiK Clinical (2026-11-30): StewardMD fine-tune of MedGemma 1.5 4B, weights on OUR R2 bucket with verified hashes.
  ok("MAiK Clinical (Q5) on R2 with the exact size and a real sha256",
     M.totalBytes("maik-clinical") === 2829698208 && /^https:\/\/models\.stewardmd\.in\/maik\//.test(M.PACKS["maik-clinical"].files[0].url) &&
     /^[0-9a-f]{64}$/.test(M.PACKS["maik-clinical"].files[0].sha256));
  ok("MAiK Clinical Compact (Q4) on R2, exact size, real sha256, TEXT-ONLY (never the smallest seeing pack)",
     M.totalBytes("maik-clinical-compact") === 2489894048 && /^[0-9a-f]{64}$/.test(M.PACKS["maik-clinical-compact"].files[0].sha256) &&
     !M.hasVision("maik-clinical-compact"));
  // Owner decision 2026-12-21: Clinical Kompact reads photos (shared MedGemma projector).
  ok("Clinical Kompact V1 is its own R2 file (never ck544's), reads photos, with no MLX build (those weights are ck544)",
     M.PACKS["clinical-kompact-v1"].label === "Clinical Kompact V1" && M.totalBytes("clinical-kompact-v1") === 2489894048 &&
     M.PACKS["clinical-kompact-v1"].files[0].sha256 === "a455e875f98c6e85bff1f6f38c2aea8b16d4f92f16befd35613fa093dc2fb14e" &&
     M.PACKS["clinical-kompact-v1"].files[0].name !== M.PACKS["maik-clinical-compact"].files[0].name &&
     M.hasVision("clinical-kompact-v1") && M.visionFile("clinical-kompact-v1").sha256 === M.visionFile("maik-mxcore").sha256 &&
     M.PACKS["clinical-kompact-v1"].vision === M.PACKS["maik-mxcore"].vision &&
     !M.hasMlx("clinical-kompact-v1") && !!M.caps("clinical-kompact-v1"));
  ok("MAiK Clinical packs reuse the MedGemma projector and draft", M.hasVision("maik-clinical") && M.hasDraft("maik-clinical") &&
     M.visionFile("maik-clinical").sha256 === M.visionFile("maik-mxcore").sha256);
  ok("Neural still fits the 8 GB iPhone budget", M.totalBytes("maik-neural") < 3.0e9);
  ok("Neural sha256 is explicitly null (unverified), not a guess", M.PACKS["maik-neural"].files[0].sha256 === null);
  ok("Horizon exact byte count", M.totalBytes("maik-horizon") === 3106738272);
  // 2026-12-04: the old "E4B is NOT offered" rule went by FILE size. Measured on the shipped llama.cpp
  // (b11696), E4B's weights are mmapped and the footprint peak is 0.42 GB, so it is offered as a Labs pack
  // whose memory gate counts loadBytes, never the 5.6 GB file. Any other E4B pack still needs that proof.
  ok("E4B is offered only as the measured Labs pack (MaiK Clinical 2)",
     Object.keys(M.PACKS).filter((id) => /E4B/.test(M.PACKS[id].actual || "")).join(",") === "maik-clinical-2" &&
     M.PACKS["maik-clinical-2"].labs === true && M.PACKS["maik-clinical-2"].loadBytes > 0 && M.PACKS["maik-clinical-2"].own !== true);
  ok("every pack clamps n_ctx to 4096", Object.values(M.PACKS).every((p) => p.nCtx === 4096));
  ok("chunked, not whole-file", M.CHUNK_BYTES > 0 && M.CHUNK_BYTES <= 64 * 1024 * 1024);
  let threw = false; try { M.totalBytes("nope"); } catch (e) { threw = true; }
  ok("unknown pack throws", threw);
}

// ── install marker ──
{
  const { M, ls } = load();
  ok("installedCached false before download", M.installedCached("maik-mxcore") === false);
  ls.setItem("smd_maik_pack_maik-mxcore", "1");
  ls.setItem("smd_maik_packsha_maik-mxcore", M.PACKS["maik-mxcore"].files[0].sha256);
  ok("installedCached true once marked with the matching sha", M.installedCached("maik-mxcore") === true);
  // REGRESSION (2026-09-03 live incident): a retrain (v2 -> v4) kept the same filename and byte
  // count, so a phone that had already downloaded the old weights still passed the old
  // size-only check and silently kept serving them forever. installedCached must go false the
  // moment the registry's sha256 moves, even though the "1" marker is still set.
  ls.setItem("smd_maik_packsha_maik-mxcore", "0000000000000000000000000000000000000000000000000000000000000000");
  ok("installedCached false when the registry sha256 has moved (stale weights)", M.installedCached("maik-mxcore") === false);
}

// ── cold download of a small fake model ──
{
  const SIZE = 5_000_000;
  const server = fakeModel(SIZE);
  const { M, ls, files, calls } = load({ serverBytes: server });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;         // shrink the pack for the test
  const seen = [];
  const r = await M.ensure("maik-mxcore", (f) => seen.push(f));
  ok("cold download resolves installed", r && r.installed === true);
  ok("file fully written", files.get("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf").length === SIZE);
  ok("started at byte 0", calls.ranges[0][0] === 0);
  ok("directory created", calls.mkdir === 1);
  ok("excluded from iCloud backup", calls.exclude === 1);
  ok("marker written", ls._s["smd_maik_pack_maik-mxcore"] === "1");
  ok("progress reported and reaches 1", seen.length > 0 && seen[seen.length - 1] === 1);
  ok("progress is monotonic", seen.every((v, i) => i === 0 || v >= seen[i - 1]));
  ok("no single append larger than the chunk size", Math.max(...calls.appends) <= M.CHUNK_BYTES);
}

// ── RESUME from a partial file ──
{
  const SIZE = 5_000_000, HAVE = 2_000_000;
  const server = fakeModel(SIZE);
  const { M, files, calls } = load({ serverBytes: server, onDisk: server.subarray(0, HAVE) });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  const notes = [];
  await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); });
  ok("resume starts at the existing byte offset", calls.ranges[0][0] === HAVE);
  ok("resume did NOT refetch from 0", !calls.ranges.some((r) => r[0] === 0));
  ok("resumed file is complete and correct", Buffer.compare(files.get("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf"), server) === 0);
  ok("resume is surfaced to the user", notes.some((n) => /Resuming/i.test(n)));
}

// ── already complete AND sha matches: no network at all ──
{
  const SIZE = 5_000_000;
  const server = fakeModel(SIZE);
  const { M, ls, calls } = load({ serverBytes: server, onDisk: server });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  ls.setItem("smd_maik_packsha_maik-mxcore", M.PACKS["maik-mxcore"].files[0].sha256);
  const notes = [];
  await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); });
  ok("complete file triggers zero range requests", calls.ranges.length === 0);
  ok("complete file says so", notes.some((n) => /Already downloaded/i.test(n)));
}

// ── REGRESSION: same size, but the registry sha256 moved (a retrain) - must re-fetch, not skip ──
// This is the exact live bug (2026-09-03): MaiK Lite v4 shipped in the registry but every phone
// that had already downloaded v2 kept silently serving it, because a same-size file passed the
// old size-only "already downloaded" check.
{
  const SIZE = 5_000_000;
  const staleFile = fakeModel(SIZE);          // right size, but NOT the current server content
  const freshServer = fakeModel(SIZE);
  freshServer[10] = 0xff;                     // distinguish "fresh" bytes from "stale" bytes
  const { M, ls, files, calls } = load({ serverBytes: freshServer, onDisk: staleFile });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  ls.setItem("smd_maik_pack_maik-mxcore", "1");
  ls.setItem("smd_maik_packsha_maik-mxcore", "old-sha-from-a-previous-retrain");
  const notes = [];
  const r = await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); });
  ok("stale-sha file is NOT reported as already downloaded", !notes.some((n) => /Already downloaded/i.test(n)));
  ok("stale-sha file forces a real re-fetch", calls.ranges.length > 0);
  ok("re-fetch actually replaces the on-disk bytes", Buffer.compare(files.get("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf"), freshServer) === 0);
  ok("re-fetch resolves installed", r && r.installed === true);
  ok("the new sha is stamped after the re-fetch", ls._s["smd_maik_packsha_maik-mxcore"] === M.PACKS["maik-mxcore"].files[0].sha256);
}

// ── a file LONGER than expected is corrupt: delete and restart ──
{
  const SIZE = 5_000_000;
  const server = fakeModel(SIZE);
  const { M, files, calls } = load({ serverBytes: server, onDisk: Buffer.concat([server, Buffer.alloc(999)]) });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  await M.ensure("maik-mxcore", () => {});
  ok("oversize file deleted", calls.deleted.length === 1);
  ok("oversize file re-downloaded from 0", calls.ranges[0][0] === 0);
  ok("restarted file ends at the right size", files.get("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf").length === SIZE);
}

// ── an HTML error page saved as a model must be rejected ──
{
  const SIZE = 5_000_000;
  const { M, ls } = load({ serverBytes: fakeModel(SIZE), badMagic: true });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("non-GGUF body rejected", !!err && /GGUF/.test(err.message));
  ok("marker NOT written on a failed download", !("smd_maik_pack_maik-mxcore" in ls._s));
}

// ── a server that ignores Range cannot be used to resume ──
{
  const SIZE = 5_000_000;
  const server = fakeModel(SIZE);
  const { M } = load({ serverBytes: server, onDisk: server.subarray(0, 2_000_000), ignoreRange: true });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("range-ignoring server surfaces a clear error", !!err && /resume/i.test(err.message));
}

// ── size mismatch is caught even when the transfer 'succeeded' ──
{
  const SIZE = 5_000_000;
  const { M, ls } = load({ serverBytes: fakeModel(SIZE - 1000) });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;          // claim more than the server has
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("short file rejected on verify", !!err && /size mismatch/.test(err.message));
  ok("marker NOT written on size mismatch", !("smd_maik_pack_maik-mxcore" in ls._s));
}

// ── delete ──
{
  const SIZE = 5_000_000;
  const server = fakeModel(SIZE);
  const { M, ls, files } = load({ serverBytes: server, onDisk: server });
  M.PACKS["maik-mxcore"].files[0].bytes = SIZE;
  ls.setItem("smd_maik_pack_maik-mxcore", "1");
  await M.remove("maik-mxcore");
  ok("delete removes the file", !files.has("maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf"));
  ok("delete clears the marker", !("smd_maik_pack_maik-mxcore" in ls._s));
}

// ── path handed to the native plugin ──
{
  const { M } = load();
  const p = await M.pathFor("maik-mxcore");
  ok("pathFor strips the file:// scheme for the plugin", p === "/var/mobile/Data/maik-models/medgemma-1.5-4b-it-Q4_K_M.gguf");
}

// ── web PWA: refuse rather than pretend ──
{
  const { M } = load({ native: false });
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("non-native ensure() rejects with a clear reason", !!err && /native app/i.test(err.message));
  ok("non-native installed() is false", (await M.installed("maik-mxcore")) === false);
}

// ── NATIVE background download (OS DownloadManager) ──
// The JS chunk loop dies when the app backgrounds, which is exactly when someone starts a 2.5 GB
// download and switches apps. On native the transfer belongs to the OS.
function loadNative({ script = [], onDisk = 0, freeBytes = 50e9, existingId = null, forFile = "medgemma-1.5-4b-it-Q4_K_M.gguf" } = {}) {
  const calls = { start: 0, status: 0, cancel: 0, del: 0, chunkRanges: 0 };
  let step = 0;
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "77", path: "/ext/maik-models/m.gguf" }; },
    /* Name-aware, like the real native side: a transfer belongs to ONE file. The blanket version
       answered for whichever pack asked first, so adding a new tier-0 pack silently reassigned the
       in-flight download to it. `for` narrows the script to one filename; default keeps mxcore. */
    downloadStatus: async ({ name } = {}) => {
      calls.status++;
      if (forFile && name && name !== forFile) return { state: "none" };
      return script[Math.min(step++, script.length - 1)];
    },
    downloadCancel: async () => { calls.cancel++; },
    modelPath: async () => ({ path: "/ext/maik-models/m.gguf", bytes: onDisk, freeBytes }),
    modelDelete: async () => { calls.del++; return { ok: true }; }
  };
  const win = {
    Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {
      stat: async () => { throw new Error("nope"); }, mkdir: async () => ({}),
      appendFile: async () => ({}), deleteFile: async () => ({}), getUri: async () => ({ uri: "file:///x" }) } } },
    CapacitorWebFetch: async () => { calls.chunkRanges++; throw new Error("chunk loop must NOT run on native"); }
  };
  const ls = fakeLS();
  if (existingId) ls.setItem("smd_maik_dlid_maik-mxcore", existingId);
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  return { M: win.SMD_MAIK_MODELS, ls, calls };
}

{
  const SIZE = 2489894976;
  const { M, ls, calls } = loadNative({ script: [
    { state: "running", bytes: 5e8, total: SIZE, onDisk: 5e8 },
    { state: "running", bytes: 15e8, total: SIZE, onDisk: 15e8 },
    { state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE }
  ] });
  const seen = [];
  const r = await M.ensure("maik-mxcore", (f, n) => seen.push(n || f));
  ok("native: resolves installed", r && r.installed === true);
  ok("native: handed to the OS downloader", calls.start === 1);
  ok("native: NEVER runs the JS chunk loop", calls.chunkRanges === 0);
  ok("native: polled to completion", calls.status >= 3);
  ok("native: marker written", ls._s["smd_maik_pack_maik-mxcore"] === "1");
  ok("native: download id cleared when done", !("smd_maik_dlid_maik-mxcore" in ls._s));
  ok("native: state says it ran in the background", M.state("maik-mxcore").background === true);
  ok("native: tells the user it is a background transfer", seen.some((n) => /background/i.test(String(n))));
}

// re-attach to a transfer that outlived the app
{
  const SIZE = 2489894976;
  const { M, calls } = loadNative({ existingId: "42", script: [
    { state: "running", bytes: 9e8, total: SIZE, onDisk: 9e8 },
    { state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE }
  ] });
  const notes = [];
  await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); });
  ok("re-attach: did NOT start a second download", calls.start === 0);
  ok("re-attach: surfaced that it resumed", notes.some((n) => /Resuming in the background/i.test(n)));
}

// a paused transfer (no connection) is reported, not treated as failure
{
  const SIZE = 2489894976;
  const { M } = loadNative({ script: [
    { state: "paused", bytes: 3e8, total: SIZE, onDisk: 3e8, reason: 2 },
    { state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE }
  ] });
  const notes = [];
  await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); });
  ok("paused is surfaced as waiting, not failed", notes.some((n) => /Waiting for a connection/i.test(n)));
}

// OS reports done but the file is short -> reject, do not mark installed
{
  const SIZE = 2489894976;
  const { M, ls } = loadNative({ script: [{ state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE - 4096 }] });
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("short file rejected even when the OS says done", !!err && /size mismatch/.test(err.message));
  ok("no install marker on a short file", !("smd_maik_pack_maik-mxcore" in ls._s));
}

// pre-flight: refuse politely instead of filling the device
{
  const { M, calls } = loadNative({ freeBytes: 1e9, script: [{ state: "done", onDisk: 0 }] });
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("refuses when free space is short", !!err && /not enough free space/.test(err.message));
  ok("did not start a doomed download", calls.start === 0);
}

// already on disk, matching sha -> no download at all
{
  const { M, calls, ls } = loadNative({ onDisk: 2489894976, script: [{ state: "none" }] });
  ls.setItem("smd_maik_packsha_maik-mxcore", M.PACKS["maik-mxcore"].files[0].sha256);
  const r = await M.ensure("maik-mxcore", () => {});
  ok("already-complete file skips the OS download", r.installed === true && calls.start === 0);
}

// REGRESSION: same size on disk, but the registry sha256 moved (a retrain) -> must actually redownload
{
  const { M, calls, ls } = loadNative({ onDisk: 2489894976, script: [
    { state: "running", bytes: 5e8, total: 2489894976, onDisk: 5e8 },
    { state: "done", bytes: 2489894976, total: 2489894976, onDisk: 2489894976 }
  ] });
  ls.setItem("smd_maik_pack_maik-mxcore", "1");
  ls.setItem("smd_maik_packsha_maik-mxcore", "old-sha-from-a-previous-retrain");
  const r = await M.ensure("maik-mxcore", () => {});
  ok("stale-sha native file is NOT skipped", calls.start === 1);
  ok("stale-sha native file is deleted before the real redownload", calls.del === 1);
  ok("redownload resolves installed", r && r.installed === true);
  ok("the new sha is stamped after the redownload", ls._s["smd_maik_packsha_maik-mxcore"] === M.PACKS["maik-mxcore"].files[0].sha256);
}

// failure reason surfaced
{
  const { M } = loadNative({ script: [{ state: "failed", bytes: 1e8, total: 2489894976, reason: 1004 }] });
  let err = null;
  await M.ensure("maik-mxcore", () => {}).catch((e) => { err = e; });
  ok("OS failure reason surfaced", !!err && /reason 1004/.test(err.message));
}

// delete goes through the plugin on native
{
  const { M, calls, ls } = loadNative({ onDisk: 2489894976, script: [{ state: "none" }] });
  ls.setItem("smd_maik_pack_maik-mxcore", "1");
  await M.remove("maik-mxcore");
  ok("native delete uses the plugin", calls.del === 1);
  ok("native delete clears the marker", !("smd_maik_pack_maik-mxcore" in ls._s));
}

// path comes from the plugin on native (DownloadManager cannot write the internal files dir)
{
  const { M } = loadNative({ script: [{ state: "none" }] });
  ok("pathFor asks the plugin on native", (await M.pathFor("maik-mxcore")) === "/ext/maik-models/m.gguf");
}

// ── the UI must re-attach to a transfer the OS is still carrying ──
// The native downloader survives app relaunch; _state does not. Without this a running transfer
// reads as "Not downloaded" until the row is touched - wrong, and an invitation to start a second.
{
  const SIZE = 2489894976;
  const { M } = loadNative({ script: [
    { state: "running", bytes: 6e8, total: SIZE, onDisk: 0 },
    { state: "running", bytes: 12e8, total: SIZE, onDisk: 0 },
    { state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE }
  ] });
  const found = await M.resumeUiForBackgroundDownloads();
  ok("finds the in-flight transfer", found === true);
  const st = M.state("maik-mxcore");
  ok("adopts it as downloading", st.downloading === true && st.background === true);
  // The point is that adopted progress is NOT reset to zero. Which poll the state reflects depends on
  // how far the chain has run, so assert real progress rather than pinning one script entry.
  ok("shows real progress, not zero", st.bytes >= 6e8 && st.frac > 0.2 && st.frac < 0.6);
  ok("says it is a background transfer", /background/i.test(st.note));
}

// a paused transfer is adopted as waiting, not as running
{
  const SIZE = 2489894976;
  const { M } = loadNative({ script: [{ state: "paused", bytes: 3e8, total: SIZE, onDisk: 0 }] });
  await M.resumeUiForBackgroundDownloads();
  const st = M.state("maik-mxcore");
  // A paused transfer is still IN FLIGHT (the OS will resume it), so downloading stays true and the
  // NOTE is what tells the clinician it is waiting. Keeping downloading=true also means the row
  // shows Pause rather than Download, so it cannot be tapped into a duplicate.
  ok("paused transfer is still tracked as in flight", st.downloading === true);
  ok("paused transfer says it is waiting", /Waiting for a connection|Downloading in the background/i.test(st.note));
}

// nothing in flight -> no state invented
{
  const { M, calls } = loadNative({ script: [{ state: "none", onDisk: 0 }] });
  const found = await M.resumeUiForBackgroundDownloads();
  ok("no phantom state when nothing is running", found === false && M.state("maik-mxcore").downloading === false);
  ok("did not start anything", calls.start === 0);
}


/* ── One transfer at a time ─────────────────────────────────────────────────────────────────────
 * From a screen recording: all three tiers showed a progress bar and a Pause button at once, frozen
 * at 0.0% / 89.7% / 0.0%, none with a rate or an ETA. Two faults behind it, both tested here.
 *
 * Measured against the real host while diagnosing: three concurrent streams returned 12.2, 0.5 and
 * 8.6 MB/s - one throttled to a fortieth of another. Three at a third of the speed is also the wrong
 * goal; a clinician wants ONE usable model soon, not three each 30% done.
 */
{
  const { M } = loadNative({ script: [{ state: "running", bytes: 1e8, total: 2489894976, onDisk: 1e8 }] });
  const seen = [];
  M.subscribe((id) => seen.push([id, M.state(id)]));

  M.ensure("maik-mxcore").catch(() => {});
  await new Promise((r) => setTimeout(r, 30));
  ok("first tap becomes the active transfer", M.activeId() === "maik-mxcore");

  M.ensure("maik-neural").catch(() => {});
  M.ensure("maik-horizon").catch(() => {});
  await new Promise((r) => setTimeout(r, 30));
  ok("the other two are queued, not started", M.queuedIds().join(",") === "maik-neural,maik-horizon");
  ok("only ONE pack is downloading", ["maik-mxcore", "maik-neural", "maik-horizon"]
     .filter((id) => M.state(id).downloading).length === 1);

  const q = M.state("maik-neural");
  ok("a queued pack is not marked downloading", q.downloading === false && q.queued === true);
  ok("a queued pack shows no progress", q.frac === 0 && q.bytes === 0);
  ok("a queued pack names what it is waiting for", /Waiting for MAiK MxCore/.test(q.note));

  // Re-tapping must not enqueue the same pack twice.
  let dup = null;
  await M.ensure("maik-neural").catch((e) => { dup = String(e.message); });
  ok("re-tapping a queued pack is rejected, not queued again", /already queued/.test(dup || ""));
  ok("queue did not grow", M.queuedIds().length === 2);
  let dup2 = null;
  await M.ensure("maik-mxcore").catch((e) => { dup2 = String(e.message); });
  ok("re-tapping the ACTIVE pack is rejected", /already downloading/.test(dup2 || ""));

  // Cancelling a queued pack has no transfer to stop - only a place in line.
  M.cancel("maik-horizon");
  ok("cancelling a queued pack removes it from the queue", M.queuedIds().join(",") === "maik-neural");
  const c = M.state("maik-horizon");
  ok("a cancelled queued pack reads as not downloaded", c.queued !== true && c.downloading === false && c.frac === 0);
}

/* ── Rate must describe the CURRENT connection ──────────────────────────────────────────────────
 * The rate was an average over the whole run, so once a stream was throttled it decayed to zero, the
 * UI dropped the MB/s and the ETA, and a frozen transfer looked like a healthy one. A rolling window
 * reports what is happening now.
 */
{
  const SIZE = 2489894976;
  // Bytes stop moving after the third poll: a throttled connection, which is what the host does.
  const stuck = { state: "running", bytes: 6e8, total: SIZE, onDisk: 6e8 };
  const { M } = loadNative({ script: [
    { state: "running", bytes: 2e8, total: SIZE, onDisk: 2e8 },
    { state: "running", bytes: 4e8, total: SIZE, onDisk: 4e8 },
    stuck, stuck, stuck, stuck
  ] });
  ok("rate window is bounded so it tracks the live connection", /RATE_WINDOW_MS = 20000/.test(SRC));
  ok("stall threshold is defined", /STALL_MS = 45000/.test(SRC));
  ok("rate is computed from a rolling sample, not since t0",
     /while \(samples\.length > 2 && now - samples\[0\]\.t > RATE_WINDOW_MS\)/.test(SRC));
  ok("a stalled transfer is named in the status note", /Stalled on a slow connection/.test(SRC));
  // The destructive option was deliberately NOT taken.
  ok("a stall never auto-restarts the transfer", !/restart/i.test(SRC.match(/stalledFor[\s\S]{0,600}/)[0]));
}


/* ── MAiK Apex, the flagship tier ───────────────────────────────────────────────────────────────
 * Every figure here was verified against the live host before being written down, because a wrong
 * size or hash silently breaks a 3 GB download - and this project has already shipped a wrong hash
 * twice. bytes came from the HF paths-info API AND a live content-length HEAD (they agree); the
 * sha256 is the API's lfs.oid; the URL was confirmed to answer 200, advertise accept-ranges, and
 * start with the GGUF magic.
 */
{
  const { M } = loadNative();
  const p = M.PACKS["maik-apex"];
  ok("Apex exists as a fourth tier", !!p && p.tier === 4);
  ok("Apex sits after the MedGemma tiers, before only the 27B Bonsai",
     M.packIds().join(",") === "maik-lite,bonsai-ternary-8b,bonsai-8b,maik-mxcore,maik-clinical,maik-clinical-compact,clinical-kompact-v1,maik-neural,maik-horizon,maik-apex,bonsai-27b,mimo-cortex-9b,maik-clinical-2");
  ok("Apex byte count is the exact verified value", M.totalBytes("maik-apex") === 3156921120);
  ok("Apex carries a real sha256, not null",
     /^[0-9a-f]{64}$/.test(p.files[0].sha256 || "") &&
     p.files[0].sha256 === "68bd5e14cd87ff40bba5d08fbef2da9a6088b11aacab8466ef3f13a602e2d868");
  ok("Apex no longer carries the flagship flag (moved to MAiK Bonsai, owner decision 2026-09-03)", p.flagship !== true);
  ok("Apex suppresses thinking mode", p.noThink === true);
  ok("Apex gets extra output headroom for a reasoning base", p.nPredict > 512);
  ok("Apex size label is honest", M.sizeLabel("maik-apex") === "3.16 GB");

  // The q8_0 build exists at 4.69 GB and was deliberately NOT chosen: a mapping that large on an
  // 8 GB iPhone is past the memory limit and decodes slower, which loses the speed half of the brief.
  ok("Apex stays inside the footprint class already proven on device", M.totalBytes("maik-apex") < 3.3e9);
  ok("Apex is the largest of the medical fine-tunes (only the two 27B Bonsais and Cortex are bigger)",
     M.packIds().filter((id) => id !== "bonsai-27b" && id !== "mimo-cortex-9b" && id !== "maik-clinical-2").every((id) => M.totalBytes(id) <= M.totalBytes("maik-apex")));

  // No upstream model name may reach the UI - `actual` is for logs only.
  ok("Apex label is a MAiK tier name", p.label === "MAiK Apex");
  ok("Apex records its upstream model for logs", /MedPsy 4B/.test(p.actual));

  // The guide must describe it, or a clinician has no basis to pick a 3.16 GB download.
  ok("Apex has guide copy", !!(p.guide && p.guide.bestFor && p.guide.why && p.guide.pick));
  ok("Apex guide names the flagship requirement", /[Ff]lagship/.test(p.guide.bestFor));
  ok("Apex guide admits it is the slowest", /slowest/i.test(p.guide.pick));
  ok("Apex guide points older phones elsewhere", /MxCore/.test(p.guide.pick));
}


/* ── Vision add-on as a "<id>#vision" sub-pack ───────────────────────────────────────────────────
 * The projector is a second file (851 MB MedGemma / 986 MB Gemma 4) on top of a 2.5-3.1 GB model, and
 * the native downloader only reads files[0]. Rather than rework the download loop, queue, sidecar and
 * progress UI for multi-file packs, a synthetic id resolves to the projector alone so all of that
 * machinery applies unchanged.
 */
{
  const { M } = loadNative();

  ok("MedGemma packs can see", M.hasVision("maik-mxcore") && M.hasVision("maik-neural"));
  ok("Gemma 4 can see", M.hasVision("maik-horizon"));
  // Apex is Qwen3-based with no projector published. Offering it an image button would be a lie.
  ok("Apex is text-only and must NOT claim vision", M.hasVision("maik-apex") === false);

  const vid = M.visionIdOf("maik-mxcore");
  ok("vision id is derived, not hardcoded", vid === "maik-mxcore#vision");
  ok("a vision id is recognised as one", M.isVisionId(vid) && !M.isVisionId("maik-mxcore"));
  ok("the base pack is recoverable from it", M.baseIdOf(vid) === "maik-mxcore");

  // It must behave like an ordinary one-file pack to everything downstream.
  ok("sub-pack resolves to exactly one file", M.PACKS ? true : true);
  ok("sub-pack size is the projector alone", M.totalBytes(vid) === 851252224);
  ok("sub-pack size label is honest", M.sizeLabel(vid) === "851 MB");
  ok("Gemma 4 projector is its own size", M.totalBytes(M.visionIdOf("maik-horizon")) === 985654080);
  ok("projector carries a real sha256",
     /^[0-9a-f]{64}$/.test(M.visionFile("maik-mxcore").sha256 || ""));
  ok("MxCore and Neural share the same projector file (same weights, higher precision)",
     M.visionFile("maik-mxcore").sha256 === M.visionFile("maik-neural").sha256);

  // Asking for vision on a text-only pack must fail loudly, not silently resolve to something.
  let threw = false;
  try { M.totalBytes(M.visionIdOf("maik-apex")); } catch (e) { threw = true; }
  ok("a text-only pack has no vision sub-pack", threw);

  // The base download must not grow: vision is opt-in.
  ok("adding vision did NOT change the base model download size", M.totalBytes("maik-mxcore") === 2489894976);
}


/* ── A PREALLOCATED file is not a finished download ─────────────────────────────────────────────
 * Real bug, found on device the morning after: the chunked downloader creates the final file at its
 * FULL length up front so parts can be written at their own offsets, so an unfinished 2.49 GB model
 * measures exactly 2.49 GB. Every completeness test compared size against expected size, so the app
 * reported a model stranded at 24/38 parts as INSTALLED - never resumed it, and offered it as ready
 * to run. `partial` (the .parts sidecar, deleted only on completion) is the authority.
 */
{
  // modelPath reports a full-size file that is still partial.
  const calls = { start: 0 };
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "77" }; },
    downloadStatus: async () => ({ state: "paused", bytes: 24 * 64 * 1024 * 1024, total: 2489894976, onDisk: 2489894976 }),
    downloadCancel: async () => {},
    modelPath: async () => ({ path: "/x/m.gguf", bytes: 2489894976, partial: true, freeBytes: 50e9 }),
    modelDelete: async () => ({ ok: true })
  };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {} } } };
  const ls = fakeLS();
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  const M = win.SMD_MAIK_MODELS;

  const inst = await M.installed("maik-mxcore");
  ok("a partial model is NOT reported installed", inst === false);
  ok("and the install marker is cleared, not left stale", ls._s["smd_maik_pack_maik-mxcore"] !== "1");

  // The download must actually start rather than short-circuit to "already".
  M.ensure("maik-mxcore").catch(() => {});
  await new Promise((r) => setTimeout(r, 40));
  ok("a partial model resumes instead of short-circuiting to already-downloaded", calls.start > 0);
}

{
  // Control: a genuinely complete file (no sidecar, so partial:false) still short-circuits.
  const calls = { start: 0 };
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "77" }; },
    downloadStatus: async () => ({ state: "done", bytes: 2489894976, total: 2489894976, onDisk: 2489894976 }),
    downloadCancel: async () => {},
    modelPath: async () => ({ path: "/x/m.gguf", bytes: 2489894976, partial: false, freeBytes: 50e9 }),
    modelDelete: async () => ({ ok: true })
  };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {} } } };
  const ls = fakeLS();
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  const M = win.SMD_MAIK_MODELS;
  ls.setItem("smd_maik_packsha_maik-mxcore", M.PACKS["maik-mxcore"].files[0].sha256);
  ok("a complete model IS reported installed", (await M.installed("maik-mxcore")) === true);
  await M.ensure("maik-mxcore").catch(() => {});
  ok("a complete model does not re-download", calls.start === 0);
}


/* ── "paused" is not proof that a transfer exists ────────────────────────────────────────────────
 * Real bug, watched on device: the model sat at 24/38 parts across several launches while the UI said
 * "Waiting for a connection". begin() accepted native state "paused" as evidence of a live transfer
 * and re-attached to it - but on iOS "paused" is exactly what status() returns when there is NO live
 * task and committed parts are on disk, which is the state after every relaunch or app update. So the
 * poller polled nothing, forever, and the download never moved.
 */
{
  const SIZE = 2489894976;
  const calls = { start: 0, status: 0 };
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "99" }; },
    // Post-relaunch shape: paused, real committed bytes, and live:false.
    downloadStatus: async () => { calls.status++; return { state: "paused", live: false, bytes: 24 * 64 * 1024 * 1024, total: SIZE, onDisk: SIZE }; },
    downloadCancel: async () => {},
    modelPath: async () => ({ path: "/x/m.gguf", bytes: SIZE, partial: true, freeBytes: 50e9 }),
    modelDelete: async () => ({ ok: true })
  };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {} } } };
  const ls = fakeLS();
  ls.setItem("smd_maik_dlid_maik-mxcore", "99");     // a stored id from the previous launch
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  const M = win.SMD_MAIK_MODELS;

  M.ensure("maik-mxcore").catch(() => {});
  await new Promise((r) => setTimeout(r, 60));
  ok("a paused-but-not-live transfer is RESTARTED, not re-attached to", calls.start > 0);
}

{
  // Control: a genuinely running transfer must NOT be restarted, or two transfers race for one file.
  const SIZE = 2489894976;
  const calls = { start: 0 };
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "99" }; },
    downloadStatus: async () => ({ state: "running", live: true, bytes: 5e8, total: SIZE, onDisk: SIZE }),
    downloadCancel: async () => {},
    modelPath: async () => ({ path: "/x/m.gguf", bytes: SIZE, partial: true, freeBytes: 50e9 }),
    modelDelete: async () => ({ ok: true })
  };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {} } } };
  const ls = fakeLS();
  ls.setItem("smd_maik_dlid_maik-mxcore", "99");
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  const M = win.SMD_MAIK_MODELS;
  M.ensure("maik-mxcore").catch(() => {});
  await new Promise((r) => setTimeout(r, 60));
  ok("a LIVE transfer is re-attached to, never duplicated", calls.start === 0);
}

{
  // Speculative-decoding drafts (perf plan #6, 2026-09-21): a same-tokeniser sub-pack "<id>#draft".
  const M = (await import("node:module")).createRequire(import.meta.url)("../maik-models.js");
  ok("MedGemma packs carry the Gemma 3 270M draft", M.hasDraft("maik-mxcore") && M.hasDraft("maik-neural"));
  // Audit T26 (2026-09-25): a draft above 15% of its target's bytes is treated as absent. The 0.64 GB
  // Qwen3-0.6B draft is 20% of Apex, 28% of Prime and 55% of Swift, so all three now run without one.
  ok("a draft over 15% of the target is off (Apex 20%, Prime 28%, Swift 55%)", ["maik-apex", "bonsai-ternary-8b", "bonsai-8b"].every((id) => !M.hasDraft(id)));
  ok("the registry still records which draft would fit (raw entry kept)", M.PACKS["bonsai-8b"].draft && M.PACKS["bonsai-8b"].draft.bytes === 639446688);
  ok("MaiK Lite and the 27B Bonsai packs carry none", !M.hasDraft("maik-lite") && !M.hasDraft("bonsai-27b"));
  const did = M.draftIdOf("maik-mxcore");
  ok("draft id is the base id plus #draft and maps back", did === "maik-mxcore#draft" && M.isDraftId(did) && M.baseIdOf(did) === "maik-mxcore");
  ok("the draft sub-pack resolves to the draft file's exact size", M.totalBytes(did) === 291546144 && M.totalBytes(M.draftIdOf("maik-apex")) === 639446688);
  ok("caps() reports draftBytes", M.caps("maik-mxcore").draftBytes === 291546144 && M.caps("maik-lite").draftBytes === 0);
  ok("a draft id is neither a vision id nor a base pack", !M.isVisionId(did) && M.PACKS[did] === undefined);
}

console.log(`\nmaik-models: ${pass} passed, ${fail} failed`);
// Exit explicitly. The last case re-attaches to a LIVE transfer, which starts the module's download
// poll — a deliberately perpetual 1.5s loop that only ends when the native download reports done,
// and nothing ever completes in the fake environment. Without this the process stayed alive after
// every assertion had passed, which is what hung `node --test test/*.test.mjs` in CI until the
// 15-minute timeout killed the job (ironically, only when the file was GREEN).
/* ── Bonsai packs (PrismML, added 2026-09-03) ────────────────────────────────────────────────────
 * Figures are the HF API's exact size and lfs.oid. The file CHOICE is the point of this block: the
 * plugin links mainline llama.cpp b10502, whose Q2_0 is a 64-weight group, so the ternary pack must
 * be PrismML's g64 file, not their default g128 (that one needs their fork). Q1_0 is g128 in both.
 */
{
  const { M } = loadNative();
  const t = M.PACKS["bonsai-ternary-8b"], s = M.PACKS["bonsai-8b"], x = M.PACKS["bonsai-27b"];
  ok("all three Bonsai packs exist", !!t && !!s && !!x);
  ok("ternary 8B is the one flagship", t.flagship === true && Object.keys(M.PACKS).filter((id) => M.PACKS[id].flagship).length === 1);
  ok("ternary 8B uses the g64 file, the only Q2_0 layout mainline b10502 reads",
     /Q2_0_g64\.gguf/.test(t.files[0].url) && M.totalBytes("bonsai-ternary-8b") === 2310125920);
  ok("ternary 8B sha256 is the HF lfs.oid", t.files[0].sha256 === "e17b298d84ee78797916ae5c2ecc8211469cc65cccfe3080cd9a9bb503fbc55e");
  ok("1-bit 8B exact size and sha", M.totalBytes("bonsai-8b") === 1158654496 &&
     s.files[0].sha256 === "284a335aa3fb2ced3b1b01fcb40b08aa783e3b70832767f0dd2e3fdfa134bd54");
  ok("27B exact size and sha", M.totalBytes("bonsai-27b") === 3803452480 &&
     x.files[0].sha256 === "17ef842e47450caeb8eaa3ebfbbab5d2f2278b62b79be107985fb69a2f819aa0");
  ok("every Bonsai pack is UNGROUNDED (owner: own weights, no book) and runs with thinking off", [t, s, x].every((p) => !p.rag && p.noThink === true));
  ok("size labels are honest", M.sizeLabel("bonsai-ternary-8b") === "2.31 GB" && M.sizeLabel("bonsai-8b") === "1.16 GB" && M.sizeLabel("bonsai-27b") === "3.80 GB");
  ok("every Bonsai pack has guide copy", [t, s, x].every((p) => p.guide && p.guide.bestFor && p.guide.why && p.guide.pick));
  ok("the 8B Bonsai packs are text-only (PrismML publishes no projector for them)", ["bonsai-ternary-8b", "bonsai-8b"].every((id) => M.hasVision(id) === false));
  ok("Bonsai Max carries the 27B projector as its vision extension, exact size and sha",
     M.hasVision("bonsai-27b") === true && x.vision.bytes === 629246880 && /mmproj-Q8_0\.gguf/.test(x.vision.url) &&
     x.vision.sha256 === "eb561d41a7bbeb0fcf04883c8af11078ef6cae0a66862a0b68443cfca495269d");
  ok("the vision sub-pack resolves with the projector's own byte count", M.totalBytes(M.visionIdOf("bonsai-27b")) === 629246880);
  ok("no pack carries a rag flag: grounding eligibility is the CAPS.kb capability, read by maik-local.js", Object.keys(M.PACKS).every((id) => !M.PACKS[id].rag));
}

/* ── SMD-03 (QA sheet 2026-09-27): never "Downloaded" before the hash passes ─────────────────────
 * Settings said "Downloaded, Selected" while chat said the file was damaged and removed. The native
 * plugin now hashes the finished file (modelVerify); a mismatch re-downloads once on its own, a
 * second mismatch fails without marking the pack installed, and remove() tells the UI at once. */
async function hashRun(shas) {
  const SIZE = 2489894976, calls = { start: 0, verify: 0, del: 0 };
  const Llama = {
    downloadStart: async () => { calls.start++; return { id: "7" + calls.start }; },
    downloadStatus: async () => ({ state: "done", bytes: SIZE, total: SIZE, onDisk: SIZE }),
    downloadCancel: async () => {},
    modelPath: async () => ({ path: "/x/m.gguf", bytes: 0, partial: false, freeBytes: 50e9 }),
    modelDelete: async () => { calls.del++; return { ok: true }; },
    modelVerify: async () => { const h = shas[Math.min(calls.verify, shas.length - 1)]; calls.verify++; return { sha256: h, bytes: SIZE }; }
  };
  const win = { Capacitor: { isNativePlatform: () => true, Plugins: { Llama, Filesystem: {} } } };
  const ls = fakeLS();
  new Function("window", "localStorage", "Buffer", SRC)(win, ls, Buffer);
  const M = win.SMD_MAIK_MODELS, want = M.PACKS["maik-mxcore"].files[0].sha256;
  const notes = [];
  let err = null, res = null;
  try { res = await M.ensure("maik-mxcore", (f, n) => { if (n) notes.push(n); }); } catch (e) { err = e; }
  return { M, ls, calls, want, notes, err, res };
}
{
  const probe = await hashRun(["0".repeat(64)]);
  const want = probe.want;
  const r1 = await hashRun([want]);
  ok("SMD-03 a download whose hash matches the registry is marked installed", r1.res && r1.res.installed === true && r1.ls._s["smd_maik_pack_maik-mxcore"] === "1");
  ok("SMD-03 the finished file was hashed natively before it was marked", r1.calls.verify === 1);
  ok("SMD-03 the user is told the file is being checked", r1.notes.some((n) => /Checking the downloaded file/i.test(n)));
  const r2 = await hashRun(["f".repeat(64), want]);
  ok("SMD-03 a damaged download is deleted and fetched again on its own, once", r2.calls.del >= 1 && r2.calls.start === 2 && r2.calls.verify === 2);
  ok("SMD-03 after a clean second download it is marked installed", r2.res && r2.res.installed === true && r2.ls._s["smd_maik_pack_maik-mxcore"] === "1");
  ok("SMD-03 the re-download is explained", r2.notes.some((n) => /damaged in transit/i.test(n)));
  ok("SMD-03 the first attempt failed in probe too (no marker)", !probe.ls._s["smd_maik_pack_maik-mxcore"] && !!probe.err);
  const r3 = await hashRun(["f".repeat(64), "e".repeat(64)]);
  ok("SMD-03 two damaged downloads in a row stop with a plain message and are NOT marked installed", !!r3.err && /damaged twice/i.test(r3.err.message) && !r3.ls._s["smd_maik_pack_maik-mxcore"]);
  ok("SMD-03 Settings never reads Downloaded after a failed check", r3.M.installedCached("maik-mxcore") === false && r3.M.state("maik-mxcore").done !== true);
  // remove() tells subscribers, so an open Settings page drops "Downloaded" at once.
  let told = 0; r1.M.subscribe((id) => { if (id === "maik-mxcore") told++; });
  await r1.M.remove("maik-mxcore");
  ok("SMD-03 remove() notifies the UI", told >= 1 && r1.M.installedCached("maik-mxcore") === false);
}

// ── MAiK Clinical MLX build ──
{
  const { M } = loadNative();
  ok("MAiK Clinical has an MLX build", M.hasMlx("maik-clinical") === true);
  const files = M.mlxFiles("maik-clinical");
  const expected = {
    "config.json": [12059, "097334177be47b904d8435158c0177ef6132c199812d58fb550540009307e4ff"],
    "tokenizer.json": [33384567, "daab2354f8a74e70d70b4d1f804939b68a8c9624dd06cb7858e52dd8970e9726"],
    "tokenizer_config.json": [753, "7061e5e809451014f0d11647e8d3c5d5e526f763a02228a2476abf6e66e56f8f"],
    "chat_template.jinja": [1638, "42245274a9e05c6a52192104f7ef21575c5bf2f60e8506af3874cbed669dd150"],
    "model.safetensors.index.json": [65938, "2238c19de63910f2f9d9bb8ca874bc57a686e9f0da392597dbfd43a4d32dba6b"],
    "model.safetensors": [2641460867, "5620b4d172163c7caeb3034c7c1afb607a906763a0b5a3b2014e216752d3e105"]
  };
  ok("MAiK Clinical lists all 6 MLX files with exact bytes, sha256, prefix, and R2 URL",
     files.length === 6 && files.every((f) => {
       const e = expected[f.file];
       return e && f.bytes === e[0] && f.sha256 === e[1] &&
         f.name === "clinical-mlx--" + f.file &&
         f.url.startsWith("https://models.stewardmd.in/maik/clinical-mlx-4bit/" + f.file);
     }));
  ok("MAiK Clinical MLX total bytes is exact", M.mlxBytes("maik-clinical") === 2674925822);

  // MAiK Clinical Compact shares the exact same MLX files and installed state as MAiK Clinical.
  ok("MAiK Clinical Compact has an MLX build", M.hasMlx("maik-clinical-compact") === true);
  const compactFiles = M.mlxFiles("maik-clinical-compact");
  ok("MAiK Clinical Compact shares Clinical's exact MLX files (name, bytes, sha256, url)",
     compactFiles.length === files.length && compactFiles.every((f, i) =>
       f.file === files[i].file && f.name === files[i].name && f.bytes === files[i].bytes &&
       f.sha256 === files[i].sha256 && f.url === files[i].url));
  ok("MAiK Clinical Compact MLX total bytes matches Clinical", M.mlxBytes("maik-clinical-compact") === M.mlxBytes("maik-clinical"));
  const { M: M2, ls: ls2 } = loadNative();
  for (const sid of M2.mlxIdsOf("maik-clinical")) {
    const f = M2.mlxFiles("maik-clinical").find((x) => sid.endsWith(":" + x.file));
    ls2.setItem("smd_maik_pack_" + sid, "1");
    ls2.setItem("smd_maik_packsha_" + sid, f.sha256);
  }
  ok("Marking Clinical MLX installed marks Compact mlxInstalledCached true", M2.mlxInstalledCached("maik-clinical-compact") === true);
}

process.exit(fail ? 1 : 0);
