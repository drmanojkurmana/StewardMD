import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const researchFiles = fs.readdirSync(ROOT).filter((f) => /^research.*\.js$/i.test(f)).sort();

test("v113 guard: zero raw HTTP/Firebase/stack error strings leak in ResearchMD client files", () => {
  const rawPat = /\b(?:HTTP\s*[45]\d\d|HTTP\s*3\d\d|status\s*code\s*\d{3}|Error\s*[:#]\s*[45]\d\d|PERMISSION_DENIED|FirebaseError|TypeError|SyntaxError|NetworkError|ECONNREFUSED|ECONNRESET|Failed to fetch|INTERNAL_SERVER_ERROR)\b|\.(?:stack)\b/i;
  const allowlist = new Set([
    "research.js:421",
    "research-ondevice-jobs.js:184",
    "research-ondevice-jobs.js:187",
    "research-store.js:228",
    "research-screen-readpaper.js:153",
  ]);
  const unexpected = [];
  for (const f of researchFiles) {
    const lines = fs.readFileSync(path.join(ROOT, f), "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      const t = line.trim();
      if (/^(\/\/|\*|\/\*)/.test(t)) return;
      if (!rawPat.test(t)) return;
      const key = `${f}:${idx + 1}`;
      if (!allowlist.has(key)) unexpected.push(`${key}: ${t.slice(0, 120)}`);
    });
  }
  assert.deepEqual(unexpected, [], `Unexpected raw error strings:\n${unexpected.join("\n")}`);
});

test("v113 guard: zero hardcoded API keys or OpenAlex secrets in ResearchMD client files", () => {
  const keyPats = [
    /AIza[0-9A-Za-z_-]{35}/,
    /sk-[0-9A-Za-z]{20,}/,
    /OPENALEX_API_KEY\s*[:=]\s*["'][^"']+["']/,
    /api_key\s*=\s*["']?[A-Za-z0-9]{16,}/,
    /ghp_[0-9A-Za-z]{36}/,
  ];
  const leaks = [];
  for (const f of researchFiles) {
    const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const p of keyPats) {
      if (p.test(txt)) leaks.push(`${f} matched ${p}`);
    }
  }
  assert.deepEqual(leaks, [], `Client secret key leaks found:\n${leaks.join("\n")}`);
});
