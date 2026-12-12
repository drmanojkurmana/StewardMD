/* test/licecg-phase1.test.mjs — Phase 1 withdrawal of third-party ECG images (assets/kardiox-learn/). */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { onRequest as mwOnRequest } from "../functions/_middleware.js";

const ROOT = path.join(import.meta.dirname, "..");
const require = createRequire(import.meta.url);

function loadContentPacks() {
  const win = {};
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content.js"), "utf8"))(win, undefined);
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content-pack.js"), "utf8"))(win, undefined);
  return win.SMD_KARDIOX_CONTENT.ecgs;
}

test("no served path under assets/kardiox-learn/ in git HEAD or Pages build exclusions", () => {
  const tracked = execFileSync("git", ["ls-files", "assets/kardiox-learn"], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.equal(tracked, "", "git HEAD must contain no files under assets/kardiox-learn/");
  assert.equal(fs.existsSync(path.join(ROOT, "assets/kardiox-learn")), false, "assets/kardiox-learn/ must not exist on disk");

  const pagesBuild = fs.readFileSync(path.join(ROOT, "scripts/pages-build.sh"), "utf8");
  assert.ok(pagesBuild.includes("assets/kardiox-learn"), "scripts/pages-build.sh excludes assets/kardiox-learn");
  const wwwBuild = fs.readFileSync(path.join(ROOT, "scripts/build-www.sh"), "utf8");
  assert.ok(/rm -rf ["']\$WWW\/assets\/kardiox-learn["']/.test(wwwBuild), "scripts/build-www.sh drops any www/assets/kardiox-learn");
});

test("middleware hard-404s /assets/kardiox-learn/* even when SITE_ALLOW_WEB=1", async () => {
  const r = await mwOnRequest({
    request: new Request("https://stewardmd.in/assets/kardiox-learn/5f1cb0c76aa9.jpg"),
    env: { SITE_ALLOW_WEB: "1" },
    next: async () => new Response("SHOULD NOT REACH", { status: 200 }),
  });
  assert.equal(r.status, 404);
});

test("ECG content packs preserve all 1,141 lessons with no legacy images and no [blog] prefixes", () => {
  const ecgs = loadContentPacks();
  assert.equal(ecgs.length, 1141, "all 100 base + 1,041 pack lessons preserved");
  const legacyRefs = ecgs.filter((e) => /assets\/kardiox-learn\//i.test(JSON.stringify(e)));
  assert.equal(legacyRefs.length, 0, "no lesson references assets/kardiox-learn/");
  const blogTitles = ecgs.filter((e) => /\[blog\]/i.test(String(e.title || "")));
  assert.equal(blogTitles.length, 0, "no lesson title carries a [blog] prefix");
  const pendingCount = ecgs.filter((e) => e.ecgImagePending === true).length;
  const v2Count = ecgs.filter((e) => /^\/assets\/kardiox-learn-v2\/[a-z0-9-]+\.webp$/.test(String(e.ecgImage || ""))).length;
  assert.equal(pendingCount + v2Count, 1137, "all 1,137 lessons that had legacy images are either v2-rendered or marked ecgImagePending");
  // Strict follow-up: 457 lessons keep a PTB-XL image, 680 are pending redraw.
  assert.ok(v2Count === 457 && pendingCount === 680, `expected v2 + pending split, got v2=${v2Count}, pending=${pendingCount}`);
  assert.ok(ecgs.every((e) => e.title && e.overview), "lesson text preserved on all 1,141 lessons");
});

test("Image Library dist and placement shards contain no legacy ECGs and every placement ref resolves", () => {
  const dir = path.join(ROOT, "kb/dist/imglib");
  const ix = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const itemsBySys = new Map();
  for (const s of ix.systems) {
    const body = JSON.parse(fs.readFileSync(path.join(dir, s.slug + ".json"), "utf8"));
    itemsBySys.set(s.slug, body.items);
    for (const it of body.items) {
      assert.doesNotMatch(String(it.s || ""), /kardiox-learn\//, "no legacy ECG URL in " + s.slug);
      if (it.f === "ECG library") {
        assert.equal(it.o, "stewardmd", "ECG library item must be stewardmd origin: " + it.s);
        assert.equal(it.li, "CC BY 4.0", "ECG library item must carry CC BY 4.0 licence: " + it.s);
        assert.match(String(it.s || ""), /^\/assets\/kardiox-learn-v2\/[a-z0-9-]+\.webp$/, "ECG library item must point to v2 webp");
      }
    }
  }
  const placeDir = path.join(dir, "place");
  const pix = JSON.parse(fs.readFileSync(path.join(placeDir, "index.json"), "utf8"));
  for (const f of fs.readdirSync(placeDir)) {
    if (f === "index.json") continue;
    const sh = JSON.parse(fs.readFileSync(path.join(placeDir, f), "utf8"));
    for (const blocks of Object.values(sh)) {
      for (const refs of Object.values(blocks)) {
        for (const [si, ii] of refs) {
          const slug = pix.sys[si];
          const item = (itemsBySys.get(slug) || [])[ii];
          assert.ok(item, `placement ref [${si}, ${ii}] (${slug}) in ${f} must resolve to a valid item`);
          assert.doesNotMatch(String(item.s || ""), /kardiox-learn\//, "placed item must not be a legacy ECG");
        }
      }
    }
  }
});

test("prep-imglearn renders 'ECG image being redrawn' for pending ECGs and strips [blog]", () => {
  const PURE = require("../prep-imglearn.js");
  const card = PURE.ecgCard({
    id: "tb-1",
    title: "[blog] Ventricular Tachycardia",
    category: "Wide Tachy",
    ecgImage: "",
    ecgImagePending: true,
    pearl: "AV dissociation confirms VT."
  });
  assert.equal(card.img, "");
  assert.equal(card.pending, true);
  assert.equal(card.title, "Ventricular Tachycardia");

  const cardLegacy = PURE.ecgCard({
    id: "tb-2",
    title: "AFib",
    ecgImage: "/assets/kardiox-learn/abc.jpg"
  });
  assert.equal(cardLegacy.img, "");
  assert.equal(cardLegacy.pending, true);

  const src = fs.readFileSync(path.join(ROOT, "prep-imglearn.js"), "utf8");
  assert.match(src, /ECG image being redrawn/, "prep-imglearn shows 'ECG image being redrawn'");
});
