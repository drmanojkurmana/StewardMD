import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { buildGapQuery, computeGapVerdict, runGapCheck } from "../functions/api/research/_gap_check.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeMockFetch({ srCount, srItems, epItems = [], primaryTotal, newPrimary, prosperoStatus = 403, prosperoHtml = "" }) {
  return async (url) => {
    const u = String(url);
    if (u.includes("crd.york.ac.uk/prospero")) {
      return new Response(prosperoHtml, { status: prosperoStatus, headers: { "content-type": "text/html" } });
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      return new Response(JSON.stringify({ hitCount: epItems.length, resultList: { result: epItems } }), { status: 200 });
    }
    if (u.includes("esearch.fcgi")) {
      if (u.includes("PDAT")) {
        return new Response(JSON.stringify({ esearchresult: { count: String(newPrimary), idlist: [] } }), { status: 200 });
      }
      if (u.includes("NOT%20(systematic") || u.includes("NOT+(systematic") || u.includes("NOT%20%28systematic")) {
        return new Response(JSON.stringify({
          esearchresult: { count: String(primaryTotal), idlist: primaryTotal > 0 ? ["38000001"] : [] }
        }), { status: 200 });
      }
      if (u.includes("systematic+review") || u.includes("systematic%20review")) {
        return new Response(JSON.stringify({
          esearchresult: { count: String(srCount), idlist: srItems.map((x) => x.pmid) }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ esearchresult: { count: "0", idlist: [] } }), { status: 200 });
    }
    if (u.includes("esummary.fcgi")) {
      const result = {};
      for (const it of srItems) {
        result[it.pmid] = { title: it.title, pubdate: `${it.year} Jan`, fulljournalname: it.journal };
      }
      if (u.includes("38000001")) {
        result["38000001"] = { title: "Primary trial candidate", pubdate: "2026 Feb", fulljournalname: "Lancet" };
      }
      return new Response(JSON.stringify({ result }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
}

test("Gap Finder Phase 1: known already-done topic returns already_done with real PMIDs & 0 MaiK tokens", async () => {
  const res = await runGapCheck(
    { area: "SGLT2 inhibitors in heart failure" },
    {
      refresh: true,
      nowMs: Date.parse("2026-12-19T00:00:00Z"),
      fetch: makeMockFetch({
        srCount: 14,
        srItems: [{ pmid: "37625352", title: "SGLT2 inhibitors in heart failure: systematic review and meta-analysis", year: 2025, journal: "BMJ" }],
        primaryTotal: 42,
        newPrimary: 2,
        prosperoStatus: 403
      })
    }
  );
  assert.equal(res.ok, true);
  assert.equal(res.verdict, "already_done");
  assert.equal(res.tokenCost, 0);
  assert.equal(res.existingReviews[0].pmid, "37625352");
  assert.equal(res.prospero.status, "FALLBACK_DEEP_LINK");
  assert.match(res.prospero.deepLink, /crd\.york\.ac\.uk\/prospero/);
  assert.equal(res.checkedDate, "2026-12-19");
});

test("Gap Finder Phase 1: niche true-gap topic never crashes on PROSPERO 403 and returns true_gap", async () => {
  const res = await runGapCheck(
    { intervention: "intratympanic ozone therapy", outcome: "idiopathic sudden hearing recovery" },
    {
      refresh: true,
      nowMs: Date.parse("2026-12-19T00:00:00Z"),
      fetch: makeMockFetch({
        srCount: 0,
        srItems: [],
        primaryTotal: 3,
        newPrimary: 0,
        prosperoStatus: 403
      })
    }
  );
  assert.equal(res.ok, true);
  assert.equal(res.verdict, "true_gap");
  assert.equal(res.existingReviews.length, 0);
  assert.equal(res.primaryPool.totalCount, 3);
  assert.equal(res.prospero.status, "FALLBACK_DEEP_LINK");
  assert.equal(res.prospero.records.length, 0);
});

test("Gap Finder Phase 1: outdated review & PROSPERO match verdicts derive honestly", () => {
  assert.equal(computeGapVerdict({
    existingReviews: [{ year: 2020 }],
    prospero: { registeredCount: 0 },
    primaryPool: { totalCount: 18, newSinceLastReview: 9 },
    currentYear: 2026
  }).verdict, "outdated_update");
  assert.equal(computeGapVerdict({
    existingReviews: [],
    prospero: { registeredCount: 1 },
    primaryPool: { totalCount: 10, newSinceLastReview: 0 },
    currentYear: 2026
  }).verdict, "registered_in_progress");
  const q = buildGapQuery({ area: "BCG tuberculosis" });
  assert.match(q.prosperoDeepLink, /crd\.york\.ac\.uk\/prospero/);
});

test("Gap Finder Phase 1: ahead-of-print 2027 issue in Dec 2026 explains plainly without confusing clinicians", () => {
  const res = computeGapVerdict({
    existingReviews: [{ year: 2027, indexedYear: 2026, aheadOfPrint: true }],
    prospero: { registeredCount: 0 },
    primaryPool: { totalCount: 1165, newSinceLastReview: 0 },
    currentYear: 2026
  });
  assert.equal(res.verdict, "already_done");
  assert.match(res.summary, /2027 issue, already published online ahead of print in 2026/);
  assert.match(res.summary, /no newer primary studies/);
  assert.doesNotMatch(res.summary, /\(2027\)/);

  const resWithNext = computeGapVerdict({
    existingReviews: [{ year: 2027, indexedYear: 2026, aheadOfPrint: true }],
    prospero: { registeredCount: 0 },
    primaryPool: { totalCount: 1165, newSinceLastReview: 4 },
    currentYear: 2026
  });
  assert.match(resWithNext.summary, /4 primary studies carrying a 2027\+ journal issue date \(ahead of print\)/);
  assert.doesNotMatch(resWithNext.summary, /indexed since 2026/);
});

test("Gap Finder Phase 1 client screen + Hub card syntax & wiring", () => {
  const gapSrc = fs.readFileSync(path.join(ROOT, "research-screen-gap.js"), "utf8");
  new vm.Script(gapSrc, { filename: "research-screen-gap.js" });
  assert.match(gapSrc, /0 MaiK tokens/);
  assert.match(gapSrc, /data-rmd="gap-start-review"/);
  assert.match(gapSrc, /SMD\.screens\.gap/);

  const prjSrc = fs.readFileSync(path.join(ROOT, "research-screen-projects.js"), "utf8");
  assert.match(prjSrc, /Check gap first/);
  assert.match(prjSrc, /data-rmd="check-gap"/);
  assert.match(prjSrc, /white-space:nowrap;[^>]*>0 MaiK tokens/);

  assert.match(gapSrc, /grid-column:1 \/ -1/);
  assert.doesNotMatch(gapSrc, /&middot;\s*0 MaiK tokens used/);

  const idxHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(idxHtml, /research-screen-gap\.js/);

  const findSrc = fs.readFileSync(path.join(ROOT, "research-screen-find.js"), "utf8");
  assert.match(findSrc, /gap.*candidates/);

  assert.match(gapSrc, /adoptServerProject/);
});
