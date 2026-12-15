/* Tests for public reference pages (functions/_ref_page.js, functions/ref/[[path]].js,
 * functions/sitemap.xml.js, functions/robots.txt.js, and functions/_middleware.js switch).
 * node --test --experimental-test-module-mocks test/seo-ref-pages.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest as mwOnRequest } from "../functions/_middleware.js";
import { onRequest as refOnRequest } from "../functions/ref/[[path]].js";
import { onRequest as sitemapOnRequest } from "../functions/sitemap.xml.js";
import { onRequest as robotsOnRequest } from "../functions/robots.txt.js";
import { REF_CALCULATORS, REF_DRUGS, REF_ANTIBIOGRAM, REF_COUNTS } from "../functions/_ref_data.js";
import { APP_STORE_URL, PLAY_STORE_URL, renderRefHtml } from "../functions/_ref_page.js";

function makeRequest(path, { host = "stewardmd.in", method = "GET" } = {}) {
  return new Request(`https://${host}${path}`, { method });
}

function wireMiddleware(env = {}) {
  return async (path, opts = {}) => {
    const request = makeRequest(path, opts);
    const served = [];
    const next = async (subReq) => {
      const target = subReq || request;
      const p = new URL(target.url).pathname;
      served.push(p);
      if (p === "/ref" || p.startsWith("/ref/")) {
        return refOnRequest({ request: target, env });
      }
      if (p === "/sitemap.xml") {
        return sitemapOnRequest({ request: target, env, next: async () => new Response("STATIC_SITEMAP", { status: 200 }) });
      }
      if (p === "/robots.txt") {
        return robotsOnRequest({ request: target, env, next: async () => new Response("STATIC_ROBOTS", { status: 200 }) });
      }
      return new Response("STATIC:" + p, { status: 200 });
    };
    const res = await mwOnRequest({ request, env, next });
    return { res, served };
  };
}

function extractJsonLd(html) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, "expected exactly one <script> tag (JSON-LD only, zero executable scripts)");
  assert.match(scripts[0][1], /type="application\/ld\+json"/i);
  return JSON.parse(scripts[0][2]);
}

function assertCleanCopyAndNoPhi(text, label) {
  assert.equal(/\u2014/.test(text), false, `${label}: must contain zero em-dashes`);
  assert.equal(/\u2013/.test(text), false, `${label}: must contain zero en-dashes`);
  assert.equal(/\bweb\s+(app|version)\b/i.test(text), false, `${label}: must never say web app / web version`);
  assert.equal(/\b(patientName|mrn|uhid|aadhaar|abhaId)\b/i.test(text), false, `${label}: no PHI fields`);
  assert.equal(/\bSMD-[A-Z0-9]{6}\b/.test(text), false, `${label}: no StewardMD user IDs`);
  assert.equal(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(text), false, `${label}: no email addresses`);
}

test("middleware returns 404 for all /ref/* routes when SEO_PAGES_ON is off", async () => {
  for (const env of [{}, { SEO_PAGES_ON: "0" }, { SEO_PAGES_ON: "true" }]) {
    const call = wireMiddleware(env);
    for (const p of ["/ref", "/ref/", "/ref/calculators/4at", "/ref/drugs/abacavir", "/ref/antibiogram/andhra-pradesh"]) {
      const { res, served } = await call(p);
      assert.equal(res.status, 404, `${p} must 404 when SEO_PAGES_ON=${env.SEO_PAGES_ON}`);
      assert.deepEqual(served, [], `${p} must not reach next() when flag is off`);
    }
  }
});

test("middleware enforces narrow /ref allowlist even when SEO_PAGES_ON === '1'", async () => {
  const call = wireMiddleware({ SEO_PAGES_ON: "1" });
  const allowed = [
    "/ref/calculators/4at",
    "/ref/calculators/4at/",
    "/ref/drugs/abacavir",
    "/ref/antibiogram/andhra-pradesh",
  ];
  for (const p of allowed) {
    const { res, served } = await call(p);
    assert.equal(res.status, 200, `${p} should be served when SEO_PAGES_ON=1`);
    assert.equal(served.length, 1);
  }

  const blocked = [
    "/ref",
    "/ref/",
    "/ref/calculators",
    "/ref/drugs",
    "/ref/antibiogram",
    "/ref/unknown/item",
    "/ref/calculators/4at.js",
    "/ref/calculators/4at/extra",
    "/ref/drugs/__proto__",
  ];
  for (const p of blocked) {
    const { res } = await call(p);
    assert.equal(res.status, 404, `${p} must 404`);
  }

  const post = await call("/ref/calculators/4at", { method: "POST" });
  assert.equal(post.res.status, 404, "POST to /ref/* is blocked by middleware");
});

test("calculators, drugs, and antibiogram pages render complete SEO metadata, teaser fields, deep link, and store badges", async () => {
  const call = wireMiddleware({ SEO_PAGES_ON: "1" });
  const calcId = "4at";
  const drugSlug = Object.keys(REF_DRUGS)[0];
  const abgSlug = Object.keys(REF_ANTIBIOGRAM)[0];

  const cases = [
    {
      path: `/ref/calculators/${calcId}`,
      deepLink: `stewardmd://calculators/${calcId}`,
      titleMatch: REF_CALCULATORS[calcId].title,
      detailMatch: REF_CALCULATORS[calcId].formula.slice(0, 20),
      citation: REF_CALCULATORS[calcId].citation,
      date: REF_CALCULATORS[calcId].lastReviewed,
    },
    {
      path: `/ref/drugs/${drugSlug}`,
      deepLink: `stewardmd://drugs/${drugSlug}`,
      titleMatch: REF_DRUGS[drugSlug].name,
      detailMatch: REF_DRUGS[drugSlug].adultDose,
      citation: REF_DRUGS[drugSlug].citation,
      date: REF_DRUGS[drugSlug].lastReviewed,
    },
    {
      path: `/ref/antibiogram/${abgSlug}`,
      deepLink: `stewardmd://antibiogram/${abgSlug}`,
      titleMatch: REF_ANTIBIOGRAM[abgSlug].state,
      detailMatch: REF_ANTIBIOGRAM[abgSlug].figures[0].label,
      citation: REF_ANTIBIOGRAM[abgSlug].citation,
      date: REF_ANTIBIOGRAM[abgSlug].lastReviewed,
    },
  ];

  for (const c of cases) {
    const { res } = await call(c.path);
    assert.equal(res.status, 200, c.path);
    assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(res.headers.get("content-security-policy") || "", /default-src 'none'/);
    assert.match(res.headers.get("x-robots-tag") || "", /^index,\s*follow/);

    const html = await res.text();
    assertCleanCopyAndNoPhi(html, c.path);
    assert.ok(html.includes(`<link rel="canonical" href="https://stewardmd.in${c.path}">`), `${c.path} canonical`);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/, `${c.path} meta description`);
    assert.ok(html.includes(c.titleMatch), `${c.path} title`);
    assert.ok(html.includes(c.detailMatch), `${c.path} clinical teaser detail`);
    assert.ok(html.includes(c.citation), `${c.path} citation`);
    assert.ok(html.includes(c.date), `${c.path} last-reviewed date`);
    assert.ok(html.includes(`href="${c.deepLink}"`), `${c.path} deep link`);
    assert.ok(html.includes("Open in StewardMD"), `${c.path} CTA label`);
    assert.ok(html.includes(`href="${APP_STORE_URL}"`), `${c.path} App Store badge`);
    assert.ok(html.includes(`href="${PLAY_STORE_URL}"`), `${c.path} Google Play badge`);

    const ld = extractJsonLd(html);
    assert.equal(ld["@context"], "https://schema.org");
    assert.equal(ld["@type"], "MedicalWebPage");
    assert.equal(ld.url, `https://stewardmd.in${c.path}`);
    assert.equal(ld.dateModified, c.date);
    assert.equal(ld.lastReviewed, c.date);
    assert.equal(ld.citation, c.citation);
    assert.equal(ld.publisher && ld.publisher.name, "StewardMD");
    assert.equal(ld.audience && ld.audience.audienceType, "Clinician");
  }
});

test("drug and antibiogram pages expose LIMITED teaser data only (no full monographs, matrices, or question bank)", () => {
  const firstDrugSlug = Object.keys(REF_DRUGS)[0];
  const drugHtml = renderRefHtml({ kind: "drugs", slug: firstDrugSlug, item: REF_DRUGS[firstDrugSlug] });
  assert.equal(/Pharmacokinetics|Adverse Effects|Contraindications|Overdose|Missed Dose/i.test(drugHtml), false);

  const firstAbgSlug = Object.keys(REF_ANTIBIOGRAM)[0];
  const abgHtml = renderRefHtml({ kind: "antibiogram", slug: firstAbgSlug, item: REF_ANTIBIOGRAM[firstAbgSlug] });
  const trCount = (abgHtml.match(/<tr>/g) || []).length;
  assert.ok(trCount >= 2 && trCount <= 9, `expected 1 header + <=8 top-line rows, got ${trCount}`);
  assert.equal(/Question Bank|PrepNucleus MCQ/i.test(abgHtml), false);
});

test("route handler handles direct calls: off=404, unknown/prototype=404, HEAD=empty body, POST=405, preview=noindex", async () => {
  const offRes = await refOnRequest({ request: makeRequest("/ref/calculators/4at"), env: {} });
  assert.equal(offRes.status, 404);

  for (const bad of ["/ref/calculators/missing_id", "/ref/calculators/__proto__", "/ref/drugs/constructor", "/ref/antibiogram/toString"]) {
    const res = await refOnRequest({ request: makeRequest(bad), env: { SEO_PAGES_ON: "1" } });
    assert.equal(res.status, 404, `${bad} must 404`);
  }

  const headRes = await refOnRequest({ request: makeRequest("/ref/calculators/4at", { method: "HEAD" }), env: { SEO_PAGES_ON: "1" } });
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), "");

  const postRes = await refOnRequest({ request: makeRequest("/ref/calculators/4at", { method: "POST" }), env: { SEO_PAGES_ON: "1" } });
  assert.equal(postRes.status, 405);

  const call = wireMiddleware({ SEO_PAGES_ON: "1" });
  const prev = await call("/ref/calculators/4at", { host: "pr-42.stewardmd.pages.dev" });
  assert.equal(prev.res.status, 200);
  assert.match(prev.res.headers.get("x-robots-tag") || "", /noindex/);
  const prevHtml = await prev.res.text();
  assert.match(prevHtml, /<meta name="robots" content="noindex,\s*nofollow">/);
});

test("sitemap.xml and robots.txt stay static when SEO_PAGES_ON is off and include /ref entries when on", async () => {
  const offCall = wireMiddleware({});
  const smOff = await offCall("/sitemap.xml");
  assert.equal(await smOff.res.text(), "STATIC_SITEMAP");
  const rbOff = await offCall("/robots.txt");
  assert.equal(await rbOff.res.text(), "STATIC_ROBOTS");

  const onCall = wireMiddleware({ SEO_PAGES_ON: "1" });
  const smOn = await onCall("/sitemap.xml");
  assert.equal(smOn.res.status, 200);
  assert.equal(smOn.res.headers.get("content-type"), "application/xml; charset=utf-8");
  const xml = await smOn.res.text();
  assertCleanCopyAndNoPhi(xml, "sitemap.xml");
  const urlCount = (xml.match(/<url>/g) || []).length;
  assert.equal(urlCount, 6 + REF_COUNTS.calculators + REF_COUNTS.drugs + REF_COUNTS.antibiogram);
  assert.ok(xml.includes("https://stewardmd.in/ref/calculators/4at"));
  assert.ok(xml.includes(`https://stewardmd.in/ref/drugs/${Object.keys(REF_DRUGS)[0]}`));
  assert.ok(xml.includes(`https://stewardmd.in/ref/antibiogram/${Object.keys(REF_ANTIBIOGRAM)[0]}`));

  const rbOn = await onCall("/robots.txt");
  assert.equal(rbOn.res.status, 200);
  assert.equal(rbOn.res.headers.get("content-type"), "text/plain; charset=utf-8");
  const rbText = await rbOn.res.text();
  assert.match(rbText, /Allow: \/ref\/calculators\//);
  assert.match(rbText, /Allow: \/ref\/drugs\//);
  assert.match(rbText, /Allow: \/ref\/antibiogram\//);
  assert.match(rbText, /Sitemap: https:\/\/stewardmd\.in\/sitemap\.xml/);

  const rbPrev = await onCall("/robots.txt", { host: "branch.stewardmd.pages.dev" });
  assert.match(rbPrev.res.headers.get("x-robots-tag") || "", /noindex/);
  assert.match(await rbPrev.res.text(), /Disallow: \//);
});
