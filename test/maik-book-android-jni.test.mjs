// Android book search (owner 2026-12-13: "complete" the Android Rust book, same as iPhone). The Android plugin calls the
// Rust core through JNI (rust/maik-book/src/android.rs, class in.stewardmd.maikbook.MaikBookNative). This test loads the
// REAL MaikBookNative.java from the plugin on a desktop JVM against a host build of the same Rust code, and checks on a
// synthetic book that through JNI:
//   - the ranking equals the app's JS Book (kb/ai/maik-lite-rag.js) for every query, scores included,
//   - passages, meaning search and errors are byte-for-byte what the iOS path (the CLI over the C-ABI code) returns,
//   - text with emoji and non-Latin letters survives the Java string conversion.
// Needs cargo and a JDK; skips cleanly without them (the unit CI has neither step). Build once:
//   cd rust/maik-book && cargo build --release && cargo rustc --release --lib --features jni --crate-type cdylib
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import readline from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAG = require(path.join(ROOT, "kb/ai/maik-lite-rag.js"));
const NB = require(path.join(ROOT, "kb/ai/maik-book-native.js"));
const BV = require(path.join(ROOT, "kb/ai/maik-book-vec.js"));
const REL = path.join(ROOT, "rust/maik-book/target/release");
const CLI = path.join(REL, "maik-book-cli");
const LIB = path.join(REL, process.platform === "darwin" ? "libmaik_book.dylib" : "libmaik_book.so");
const JAVA_SRC = path.join(ROOT, "local-plugins/capacitor-maik-book/android/src/main/java/in/stewardmd/maikbook/MaikBookNative.java");
const hasJdk = spawnSync("javac", ["-version"]).status === 0;
const ready = fs.existsSync(CLI) && fs.existsSync(LIB) && hasJdk;

// ---- a deterministic synthetic book: clinical-sounding passages, topics, pages, a few duplicates and unicode ----
function makeBook(n) {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const words = ("hypertension diabetes insulin metformin anaemia iron ferritin tuberculosis rifampicin isoniazid sepsis lactate " +
    "antibiotic ceftriaxone vancomycin meropenem pneumonia asthma salbutamol budesonide copd exacerbation heart failure " +
    "furosemide spironolactone stroke thrombolysis alteplase warfarin heparin dose renal hepatic paediatric pregnancy " +
    "breast cancer tamoxifen trastuzumab chemotherapy cisplatin neutropenia fever dengue malaria artesunate potassium " +
    "sodium hyponatraemia dialysis creatinine troponin myocardial infarction aspirin clopidogrel statin cholesterol").split(" ");
  const topics = ["Hypertension", "Diabetes mellitus", "Tuberculosis", "Sepsis", "Heart failure", "Breast cancer", "Dengue", "Anaemia"];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = pick(topics), len = 40 + Math.floor(rnd() * 90);
    const ws = [];
    for (let k = 0; k < len; k++) ws.push(rnd() < 0.15 ? t.toLowerCase().split(" ")[0] : pick(words));
    let text = ws.join(" ") + ".";
    if (i % 97 === 0) text += " Dose 5 mg/kg → max 1 g. β-blocker, α-agonist, 糖尿病, मधुमेह 💊.";
    const head = i % 5 === 0 ? [t] : [t, "Management " + (i % 7)];
    rows.push({ i, text, headings: head, pages: [100 + Math.floor(i / 3), 100 + Math.floor(i / 3) + (i % 2)] });
  }
  rows.push({ i: n, text: "short row", headings: ["Misc"], pages: [9] });   // below MIN_CHUNK
  return rows;
}

function lineProc(cmd, args, encode) {
  const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "inherit"] });
  const rl = readline.createInterface({ input: p.stdout });
  const waiting = [];
  rl.on("line", (l) => waiting.shift()(l));
  return { call: (o) => new Promise((res) => { waiting.push(res); p.stdin.write(encode(o) + "\n"); }), close: () => p.kill() };
}

const HARNESS = `
import in.stewardmd.maikbook.MaikBookNative;
import java.io.*;
import java.nio.charset.StandardCharsets;
public class Harness {
  public static void main(String[] a) throws Exception {
    if (MaikBookNative.loadError() != null) { System.err.println(MaikBookNative.loadError()); System.exit(3); }
    PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    long h = 0; String line;
    while ((line = in.readLine()) != null) {
      int tab = line.indexOf('\\t'); String op = line.substring(0, tab), arg = line.substring(tab + 1);
      String r;
      switch (op) {
        case "open": try { String[] p = arg.split("\\u0001"); h = MaikBookNative.open(p[0], p[1]); r = "{\\"ok\\":true}"; }
                     catch (IOException e) { r = "{\\"thrown\\":\\"" + e.getMessage().replace("\\"", "'") + "\\"}"; } break;
        case "search": r = MaikBookNative.search(h, arg); break;
        case "rows": r = MaikBookNative.rows(h, arg); break;
        case "openVec": { String[] p = arg.split("\\u0001"); String e = MaikBookNative.openVec(h, p[0], Integer.parseInt(p[1]));
                          r = e == null ? "{\\"ok\\":true}" : "{\\"vecError\\":\\"" + e.replace("\\"", "'") + "\\"}"; break; }
        case "vec": r = MaikBookNative.vecSearch(h, arg); break;
        case "close": MaikBookNative.close(h); h = 0; r = "{\\"ok\\":true}"; break;
        case "searchClosed": r = MaikBookNative.search(0, arg); break;
        default: r = "{\\"error\\":\\"unknown op\\"}";
      }
      out.println(r);
    }
  }
}`;

test("Android JNI book search ranks, cites and meaning-searches exactly like the JS Book and the iOS path", { skip: !ready && "needs a host build of rust/maik-book (CLI + jni cdylib) and a JDK" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mbjni-"));
  const rows = makeBook(3000);
  const bookPath = path.join(dir, "book.jsonl"), prefix = path.join(dir, "book");
  fs.writeFileSync(bookPath, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  execFileSync(process.execPath, [path.join(ROOT, "scripts/build-maik-book-native.mjs"), bookPath, prefix]);

  // meaning-search vectors: int8, rows x dims, deterministic
  const dims = 768, scale = 350.97271728515625;   // maik-book-vec.js fixes DIMS at 768 (guide1)
  const vec = new Int8Array(rows.length * dims);
  let s2 = 99; for (let i = 0; i < vec.length; i++) { s2 = (s2 * 1103515245 + 12345) % 2147483648; vec[i] = (s2 % 255) - 127; }
  fs.writeFileSync(prefix + ".vec-q8.i8", Buffer.from(vec.buffer));

  // compile the plugin's real JNI class + the harness
  const cls = path.join(dir, "classes");
  fs.mkdirSync(cls);
  fs.writeFileSync(path.join(dir, "Harness.java"), HARNESS);
  execFileSync("javac", ["-encoding", "UTF-8", "-d", cls, JAVA_SRC, path.join(dir, "Harness.java")]);
  const jni = lineProc("java", ["-Djava.library.path=" + REL, "-Dfile.encoding=UTF-8", "-cp", cls, "Harness"], (o) => o.op + "\t" + o.arg);
  const cli = lineProc(CLI, [prefix + ".mbx", bookPath, prefix + ".vec-q8.i8", String(dims)], (o) => JSON.stringify(o));
  const J = async (op, arg) => JSON.parse(await jni.call({ op, arg }));
  const C = async (o) => JSON.parse(await cli.call(o));
  try {
    // an open failure is a Java exception with the Rust reason, never a crash
    const bad = await J("open", path.join(dir, "missing.mbx") + "\u0001" + bookPath);
    assert.match(bad.thrown, /open index/);
    assert.equal((await J("searchClosed", "{}")).error, "book not open");

    assert.deepEqual(await J("open", prefix + ".mbx\u0001" + bookPath), { ok: true });
    assert.deepEqual(await J("openVec", prefix + ".vec-q8.i8\u0001" + (dims + 1)), { vecError: `vector file is ${vec.length} bytes, expected ${rows.length * (dims + 1)}` });
    assert.deepEqual(await J("openVec", prefix + ".vec-q8.i8\u0001" + dims), { ok: true });

    const js = new RAG.Book(rows, RAG.buildIndex(rows));
    const be = {
      search: (req) => J("search", JSON.stringify(req)).then((r) => { if (r.error) throw new Error(r.error); return r.hits; }),
      rows: (ids) => J("rows", JSON.stringify(ids)).then((r) => r.rows),
    };
    const nb = new NB.NativeBook(NB.parseDict(new Uint8Array(fs.readFileSync(prefix + ".mbd")).buffer), be, RAG);
    const qs = ["first line treatment of hypertension in pregnancy", "rifampicin isoniazid dose tuberculosis", "sepsis lactate antibiotic",
      "hyponatraemia correction sodium", "dengue fever platelet", "breast cancer trastuzumab", "warfarin heparin stroke",
      "what is the dose of ceftriaxone in paediatric pneumonia", "anemia ferritin iron", "heart failure furosemide spironolactone",
      "β-blocker 糖尿病", "insulin", "zzzz unknownword", ""];
    let cited = 0;
    for (const q of qs) {
      const want = js.search(q, 20);
      const got = await nb.searchP(q, 20);
      assert.deepEqual(got, want, "ranking differs for: " + q);
      const viaIos = await C({ op: "search", req: nb.request(q, 20) });
      assert.deepEqual(got, viaIos.hits, "JNI and C-ABI rankings differ for: " + q);
      await nb.loadRows(got.map((h) => h[1]));
      for (const h of got.slice(0, 5)) { assert.deepEqual(nb.cite(h[1]), js.cite(h[1])); cited++; }
    }
    assert.ok(cited > 30, "too few citations compared: " + cited);

    // passages with unicode, out-of-range ids, bad JSON: identical to the iOS path
    const uni = [0, 97, 194, 2910, rows.length - 1, rows.length + 5];
    const jr = await J("rows", JSON.stringify(uni));
    assert.deepEqual(jr, await C({ op: "rows", ids: uni }));
    assert.equal(JSON.parse(jr.rows[0]).text, rows[0].text);
    assert.ok(jr.rows[0].includes("💊") && jr.rows[0].includes("糖尿病") && jr.rows[0].includes("मधुमेह"));
    assert.equal(jr.rows[5], "");
    assert.match((await J("search", "{not json")).error, /^bad request/);
    assert.match((await J("rows", "[1,")).error, /^bad ids/);

    // meaning search equals maik-book-vec.js topRowsFor
    const meta = { dims, scale, rows: rows.length };
    const rowOk = (i) => NB.parseDict(new Uint8Array(fs.readFileSync(prefix + ".mbd")).buffer).textLen[i] >= RAG.MIN_CHUNK;
    const textLen = NB.parseDict(new Uint8Array(fs.readFileSync(prefix + ".mbd")).buffer).textLen;
    for (let t = 0; t < 12; t++) {
      const q = []; let nrm = 0;
      for (let d = 0; d < dims; d++) { q.push(vec[((t * 211) % rows.length) * dims + d] / scale + Math.sin(t + d) * 0.05); nrm += q[d] * q[d]; }
      for (let d = 0; d < dims; d++) q[d] = Math.fround(q[d] / Math.sqrt(nrm));
      const want = BV.topRowsFor(q, vec, meta, 40, (i) => textLen[i] >= RAG.MIN_CHUNK);
      const got = await J("vec", JSON.stringify({ q, k: 40, scale }));
      assert.deepEqual(got.hits, want, "meaning search differs on query " + t);
    }
    assert.ok(rowOk(0));
    assert.deepEqual(await J("close", ""), { ok: true });
    assert.equal((await J("search", "{}")).error, "book not open");
  } finally { jni.close(); cli.close(); }
});
