import { test } from "node:test";
import assert from "node:assert/strict";

import PLOTS from "../research-plots.js";
import ENGINE from "../research-engine.js";

function assertWellFormedSvg(svgStr) {
  assert.ok(typeof svgStr === "string" && svgStr.length > 0);
  assert.match(svgStr, /^<svg[\s\S]*<\/svg>$/);
  const stripped = svgStr
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "<style></style>");
  const tagRegex = /<(\/)?([a-zA-Z0-9_-]+)([^>]*?)(\/)?>/g;
  const stack = [];
  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const isClose = !!match[1];
    const tagName = match[2];
    const selfClosing = !!match[4];
    if (isClose) {
      assert.ok(stack.length > 0, `unexpected </${tagName}>`);
      assert.equal(tagName, stack.pop());
    } else if (!selfClosing) {
      stack.push(tagName);
    }
  }
  assert.equal(stack.length, 0, `unclosed tags: ${stack.join(", ")}`);
}

const BCG = [
  { id: "a1", verified: true, label: "Aronson 1948", events1: 4, n1: 123, events2: 11, n2: 139, band: "Low" },
  { id: "a2", verified: true, label: "Ferguson 1949", events1: 6, n1: 306, events2: 29, n2: 303, band: "Low" },
  { id: "a3", verified: true, label: "Rosenthal 1960", events1: 17, n1: 1716, events2: 65, n2: 1665, band: "Low" },
  { id: "b1", verified: true, label: "Hart 1977", events1: 4, n1: 123, events2: 11, n2: 139, band: "High" },
  { id: "b2", verified: true, label: "Stein 1953", events1: 6, n1: 306, events2: 29, n2: 303, band: "High" },
  { id: "b3", verified: true, label: "Vandiviere 1973", events1: 17, n1: 1716, events2: 65, n2: 1665, band: "High" }
];

test("ENGINE.subgroup exposes member study ids so the forest can order subgroup rows", () => {
  const sub = ENGINE.subgroup({ measure: "RR", model: "random_dl", studies: BCG }, "band");
  assert.deepEqual(sub.groups[0].ids, ["a1", "a2", "a3"]);
  assert.deepEqual(sub.groups[1].ids, ["b1", "b2", "b3"]);
});

test("forestSvg: subgroup headings, subtotal diamonds and between-group test from stored results", () => {
  const project = { measure: "RR", model: "random_dl", studies: BCG };
  const run = ENGINE.run(project);
  const sub = ENGINE.subgroup(project, "band");
  const plotStudies = BCG.map((s) => ({ id: s.id, label: s.label, calc: ENGINE.effectFromRaw(s, "RR"), weight: 100 / BCG.length }));
  const svg = PLOTS.forestSvg(run, { subgroups: sub, studies: plotStudies, width: 1040 });

  assertWellFormedSvg(svg);
  assert.match(svg, /Low \(k=3\)/);
  assert.match(svg, /High \(k=3\)/);
  assert.equal((svg.match(/class="rf-subdiamond"/g) || []).length, 2, "one diamond per subgroup");
  assert.equal((svg.match(/class="rf-diamond"/g) || []).length, 1, "one overall diamond");
  assert.match(svg, /Test for subgroup differences: Q = /);

  // Displayed subtotal numbers come from the stored subgroup run, not a redraw.
  const g0 = sub.groups[0].result.pooled;
  const want = Math.exp(g0.effect).toFixed(2);
  assert.match(svg, new RegExp("Subtotal Low[\\s\\S]*?" + want.replace(".", "\\.")));

  // Subtotal diamonds sit on their own rows, above the overall summary.
  const subY = [...svg.matchAll(/<polygon points="[^"]+" class="rf-subdiamond" \/>/g)]
    .map((m) => Number(m[0].match(/points="[^,]+?,([\d.]+)/)[1]));
  const overallY = Number(svg.match(/<polygon points="[^"]+" class="rf-diamond" \/>/)[0].match(/points="[^,]+?,([\d.]+)/)[1]);
  assert.ok(Math.min(...subY) < overallY, "subgroup diamonds render before the overall diamond");
});

test("forestSvg: journal-safe palettes and decimal places", () => {
  const run = {
    pooled: { effect: 0.5, ciLower: 0.2, ciUpper: 0.8 },
    weights: [100],
    manifest: { measure: "MD", model: "fixed" },
    studies: [{ id: "s1", label: "Study 1", effect: 0.5, ciLower: 0.2, ciUpper: 0.8, weight: 100 }]
  };

  const grey = PLOTS.forestSvg(run, { palette: "greyscale" });
  assertWellFormedSvg(grey);
  assert.match(grey, /\.rf-box \{ fill: #000000; \}/);
  assert.doesNotMatch(grey, /\.rf-box \{ fill: #111c44; \}/);

  const cvd = PLOTS.forestSvg(run, { palette: "colourblind" });
  assertWellFormedSvg(cvd);
  assert.match(cvd, /\.rf-box \{ fill: #0072B2; \}/);

  const three = PLOTS.forestSvg(run, { decimals: 3 });
  assert.match(three, /0\.500 \[0\.200, 0\.800\]/);
});

test("funnelSvg: Egger line geometry uses the stored intercept and slope", () => {
  // Symmetric 10-study funnel around theta = 0, seMax = 1.
  const points = [];
  for (let i = 1; i <= 10; i++) {
    const se = i / 10;
    points.push({ id: "s" + i, yi: (i % 2 === 0 ? 1 : -1) * 0.9 * se, se });
  }
  const funnelData = {
    points,
    fe: { effect: 0, se: 0.2 },
    limits: { level: 0.95, z: 1.959964, seFrom: 0, seTo: 1 }
  };
  const svg = PLOTS.funnelSvg(funnelData, { egger: { est: 0, slope: 1 }, kNote: false });
  assertWellFormedSvg(svg);
  assert.match(svg, /class="fn-egger"/);

  const fe = svg.match(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" class="fn-fe" \/>/);
  const rightLimit = [...svg.matchAll(/<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)" y2="[\d.]+" class="fn-limit" \/>/g)]
    .map((m) => Number(m[2]))
    .reduce((a, b) => Math.max(a, b), -Infinity);
  const egger = svg.match(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" class="fn-egger" \/>/);
  assert.ok(fe && egger, "FE and Egger lines must be present");

  const xfe = Number(fe[1]);
  const xe1 = Number(egger[1]);
  const xe2 = Number(egger[3]);
  assert.ok(Math.abs(xe1 - xfe) < 1e-6, "Egger line starts at the FE estimate when intercept matches theta");
  // Egger spans one SE, the funnel limit spans z SEs: ratio must be 1 / z.
  const ratio = (xe2 - xe1) / (rightLimit - xfe);
  assert.ok(Math.abs(ratio - 1 / 1.959964) < 0.005, `Egger slope geometry ratio ${ratio}`);
});

test("funnelSvg: contour-enhanced bands, k < 10 note and point labels", () => {
  const points = [];
  for (let i = 1; i <= 3; i++) points.push({ id: "study" + i, yi: (i - 2) * 0.2, se: i / 10 });
  const fd = { points, fe: { effect: 0, se: 0.1 }, limits: { z: 1.959964, seTo: 0.3 } };

  const plain = PLOTS.funnelSvg(fd, { pointLabels: true });
  assertWellFormedSvg(plain);
  assert.match(plain, /unreliable below 10 studies/);
  assert.match(plain, /study1 \(effect=/);

  const enriched = PLOTS.funnelSvg(fd, { contourEnhanced: true, kNote: false });
  assertWellFormedSvg(enriched);
  assert.equal((enriched.match(/class="fn-contour"/g) || []).length, 6, "three two-sided contour guides");
  assert.doesNotMatch(enriched, /unreliable below 10 studies/);
});

test("Run screen forest delegates to the shared PLOTS builder and carries the prediction interval", async () => {
  globalThis.window = globalThis;
  globalThis.document = {
    head: { appendChild: () => {} },
    body: { contains: () => true, classList: { contains: () => false } },
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: () => {}, getContext: () => null })
  };
  const SMD = await import("../research.js");
  globalThis.SMD_RESEARCH = SMD.default || SMD;
  globalThis.SMD_RESEARCH_ENGINE = ENGINE;
  await import("../research-screen-run.js");

  const studies = [
    { id: "s1", label: "Aronson 1948", inputs: { events1: 4, n1: 123, events2: 11, n2: 139 } },
    { id: "s2", label: "Ferguson 1949", inputs: { events1: 6, n1: 306, events2: 29, n2: 303 } },
    { id: "s3", label: "Rosenthal 1960", inputs: { events1: 17, n1: 1716, events2: 65, n2: 1665 } }
  ];
  const run = ENGINE.run({ measure: "RR", model: "random_dl", studies: studies.map((s) => ({ id: s.id, verified: true, ...s.inputs })) });
  const svg = globalThis.SMD_RESEARCH.screens.run.generateForestPlotSvg(run, run.manifest, studies);

  assertWellFormedSvg(svg);
  assert.match(svg, /viewBox="0 0 1040 /);
  assert.match(svg, /class="smd-forest-svg rmd-forest-svg"/);
  assert.match(svg, /Prediction Interval/);
  assert.equal((svg.match(/class="rf-ci-line"/g) || []).length, 3);
});
