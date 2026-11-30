import { test } from "node:test";
import assert from "node:assert/strict";

import PLOTS from "../research-plots.js";
import ENGINE from "../research-engine.js";
import STATS from "../research-stats.js";
import ROC_VIEW from "../research-roc-view.js";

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

test("ENGINE.galbraith returns precision and standardised effect from stored studies", () => {
  const project = { measure: "RR", model: "random_dl", studies: BCG };
  const g = ENGINE.galbraith(project);
  const run = ENGINE.run(project);

  assert.equal(g.k, BCG.length);
  assert.equal(g.points.length, BCG.length);
  assert.equal(g.effect, run.pooled.effect, "reference slope is the stored pooled estimate");

  const first = g.points[0];
  const eff = ENGINE.effectFromRaw(BCG[0], "RR");
  assert.ok(Math.abs(first.precision - 1 / eff.se) < 1e-12);
  assert.ok(Math.abs(first.standardised - eff.yi / eff.se) < 1e-12);
});

test("leaveOneOutSvg: one CI row per omitted study, stored values and overall marker", () => {
  const project = { measure: "RR", model: "random_dl", studies: BCG };
  const rows = ENGINE.leaveOneOut(project);
  const run = ENGINE.run(project);
  const svg = PLOTS.leaveOneOutSvg(rows, {
    measure: "RR",
    level: 0.95,
    overall: run.pooled,
    title: "Leave-one-out meta-analysis"
  });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="lo-ci"/g) || []).length, rows.length);
  assert.equal((svg.match(/class="lo-point"/g) || []).length, rows.length);
  assert.equal((svg.match(/class="lo-overall"/g) || []).length, 1);

  // Ratio rows are exponentiated once for display; the figure keeps stored values.
  const want = Math.exp(rows[0].effect).toFixed(2);
  assert.match(svg, new RegExp("a1[\\s\\S]*?" + want.replace(".", "\\.")));
  assert.match(svg, /Each row refits the model/);

  const labels = PLOTS.leaveOneOutSvg(rows, {
    measure: "RR",
    labelMap: { a1: "Aronson 1948" }
  });
  assert.match(labels, /Aronson 1948/);
});

test("galbraithSvg: reference line, two limits and labelled points from stored data", () => {
  // Direct points so the plot does not depend on ratio conversion.
  const pts = [
    { id: "p1", yi: 0.1, se: 0.2 },
    { id: "p2", yi: 0.3, se: 0.1 },
    { id: "p3", yi: -0.2, se: 0.4 }
  ];
  const svg = PLOTS.galbraithSvg(pts, { effect: 0.2, level: 0.95, pointLabels: true });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="gb-point"/g) || []).length, 3);
  assert.equal((svg.match(/class="gb-ref"/g) || []).length, 1);
  assert.equal((svg.match(/class="gb-band"/g) || []).length, 2, "two 95% limit lines");
  assert.match(svg, /p1/);
  assert.match(svg, /Precision \(1\/SE\)/);
  assert.match(svg, /Standardised effect/);

  const g = ENGINE.galbraith({ measure: "RR", model: "random_dl", studies: BCG });
  const svg2 = PLOTS.galbraithSvg(g.points, { effect: g.effect, level: g.level });
  assertWellFormedSvg(svg2);
  assert.equal((svg2.match(/class="gb-point"/g) || []).length, BCG.length);
});

test("Run screen sensitivity blocks render the leave-one-out forest and Galbraith plot", async () => {
  globalThis.window = globalThis;
  if (!globalThis.document) {
    globalThis.document = {
      head: { appendChild: () => {} },
      body: { contains: () => true, classList: { contains: () => false } },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute: () => {}, getContext: () => null })
    };
  }
  const SMD = await import("../research.js");
  globalThis.SMD_RESEARCH = SMD.default || SMD;
  globalThis.SMD_RESEARCH_ENGINE = ENGINE;
  globalThis.SMD_RESEARCH_PLOTS = PLOTS;
  await import("../research-screen-run.js");

  const project = { measure: "RR", model: "random_dl", level: 0.95, studies: BCG };
  const run = ENGINE.run(project);
  const ap = { measure: "RR", level: 0.95, studies: BCG };
  const screens = globalThis.SMD_RESEARCH.screens.run;

  const looHtml = screens.renderLooBlock(ENGINE.leaveOneOut(project), ap, { result: run });
  assert.match(looHtml, /class="smd-loo-svg rmd-loo-svg"/);
  assert.match(looHtml, /sens-loo-help/);
  assert.match(looHtml, /sens-loo-table/);

  const gHtml = screens.renderGalbraithBlock(ENGINE.galbraith(project), ap);
  assert.match(gHtml, /class="smd-galbraith-svg rmd-galbraith-svg"/);
  assert.match(gHtml, /sens-galbraith-help/);
});

test("linear regression stores fitted values and residuals aligned with the analysed rows", () => {
  const xs = [1, 2, 3, 4, 5, 6, 7, 8];
  const ys = [2.3, 4.1, 5.7, 8.4, 9.8, 11.9, 13.2, 15.6];
  const rows = xs.map((x, i) => [String(x), String(ys[i])]);
  const res = STATS.linear(rows, ["x", "y"], "y", ["x"], { x: "numeric" }, {});
  assert.equal(res.n, xs.length);
  assert.equal(res.fitted.length, xs.length);
  assert.equal(res.residuals.length, xs.length);
  assert.equal(res.response.length, xs.length);

  // Closed-form OLS, computed here rather than by the engine.
  const xbar = xs.reduce((a, b) => a + b, 0) / xs.length;
  const ybar = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - xbar) * (ys[i] - ybar);
    sxx += (xs[i] - xbar) * (xs[i] - xbar);
  }
  const b1 = sxy / sxx;
  const b0 = ybar - b1 * xbar;
  const coef = res.coefficients;
  assert.ok(Math.abs(coef[0].estimate - b0) < 1e-9, "intercept matches closed-form OLS");
  assert.ok(Math.abs(coef[1].estimate - b1) < 1e-9, "slope matches closed-form OLS");

  let residSum = 0;
  for (let i = 0; i < xs.length; i++) {
    assert.ok(Math.abs(res.fitted[i] + res.residuals[i] - res.response[i]) < 1e-12, "fitted + residual = observed");
    residSum += res.residuals[i];
  }
  assert.ok(Math.abs(residSum) < 1e-10, "residuals sum to zero");
});

test("residualSvg: one point per analysed row, zero reference line and labelled axes", () => {
  const rows = [];
  for (let i = 0; i < 24; i++) rows.push([String(i + 1), String(3 + i * 1.1 + (i % 3) - 1)]);
  const res = STATS.linear(rows, ["x", "y"], "y", ["x"], { x: "numeric" }, {});
  const svg = PLOTS.residualSvg(res, { title: "Residuals", xLabel: "Fitted HbA1c", yLabel: "Residual" });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="rs-point"/g) || []).length, res.n);
  assert.equal((svg.match(/class="rs-zero"/g) || []).length, 1);
  assert.match(svg, /Fitted HbA1c/);
  assert.match(svg, /Residual/);
});

test("qqSvg: normal quantiles use R ppoints positions and residuals rise along the line", () => {
  const rows = [];
  for (let i = 0; i < 30; i++) rows.push([String(i + 1), String(4 + i * 0.8 + Math.sin(i) * 2)]);
  const res = STATS.linear(rows, ["x", "y"], "y", ["x"], { x: "numeric" }, {});
  const svg = PLOTS.qqSvg(res, {});

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="qq-point"/g) || []).length, res.n);
  assert.equal((svg.match(/class="qq-ref"/g) || []).length, 1);
  assert.match(svg, /Theoretical normal quantile/);

  const points = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="2.5" class="qq-point" \/>/g)]
    .map((m) => ({ cx: Number(m[1]), cy: Number(m[2]) }));
  assert.equal(points.length, res.n);
  for (let i = 1; i < points.length; i++) {
    assert.ok(points[i].cx > points[i - 1].cx, "theoretical quantiles increase");
    assert.ok(points[i].cy <= points[i - 1].cy, "ordered residuals rise up the plot");
  }
  assert.ok(points[0].cx < points[points.length - 1].cx, "quantile axis spans both tails");
});

test("coefficientForestSvg: ratio rows use a log axis, a null line at 1 and 95% CI text", () => {
  const rows = [
    { label: "Age (per year)", estimate: 1, lower: 0.9, upper: 1.1, p: 0.31 },
    { label: "Male sex", estimate: 2, lower: 1.4, upper: 2.9, p: 0.0004 },
    { label: "Stage III", estimate: 4, lower: 2.2, upper: 7.4, p: 0.02 }
  ];
  const svg = PLOTS.coefficientForestSvg(rows, { ratio: true, measure: "OR", title: "Adjusted odds ratios" });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="cf-point"/g) || []).length, 3);
  assert.equal((svg.match(/class="cf-null"/g) || []).length, 1);
  assert.match(svg, /OR \(95% CI\)/);
  assert.match(svg, /&lt;0\.001/);
  assert.match(svg, /2\.00 \(1\.40 to 2\.90\)/);

  // Equal log distances: 1 -> 2 and 2 -> 4 must have the same pixel width.
  const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="6" height="6" class="cf-point" \/>/g)]
    .map((m) => Number(m[1]));
  assert.equal(rects.length, 3);
  const step1 = rects[1] - rects[0];
  const step2 = rects[2] - rects[1];
  assert.ok(Math.abs(step1 - step2) < 0.6, "log scale gives equal spacing for equal ratios");
});

test("coefficientForestSvg: linear coefficients use a zero null line and signed estimates", () => {
  const svg = PLOTS.coefficientForestSvg([
    { label: "Intervention", estimate: -0.5, lower: -1.2, upper: 0.2, p: 0.1 },
    { label: "Age", estimate: 0.08, lower: 0.01, upper: 0.15, p: 0.03 }
  ], { ratio: false, measure: "Estimate", title: "Coefficients" });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="cf-null"/g) || []).length, 1);
  assert.match(svg, /-0\.50 \(-1\.20 to 0\.20\)/);
  assert.match(svg, /Estimate \(95% CI\)/);
});

test("boxSvg: R type-7 quartiles match the describe table, points and a violin outline", () => {
  const values = [23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47, 49, 51, 53, 55, 57, 59, 61];
  const d = STATS.describe(values, "numeric");
  assert.equal(PLOTS.quantileType7(values.slice().sort((a, b) => a - b), 0.25), d.q1);
  assert.equal(PLOTS.quantileType7(values.slice().sort((a, b) => a - b), 0.5), d.median);
  assert.equal(PLOTS.quantileType7(values.slice().sort((a, b) => a - b), 0.75), d.q3);

  const svg = PLOTS.boxSvg([{ label: "Age", values }], { title: "Spread of Age", yLabel: "Age", violin: true });
  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="bx-point"/g) || []).length, values.length);
  assert.equal((svg.match(/class="bx-box"/g) || []).length, 1);
  assert.equal((svg.match(/class="bx-median"/g) || []).length, 1);
  assert.equal((svg.match(/class="bx-violin"/g) || []).length, 1);
  assert.match(svg, /Spread of Age/);
  assert.match(svg, />Age</);

  const plain = PLOTS.boxSvg(values, {});
  assertWellFormedSvg(plain);
  assert.doesNotMatch(plain, /bx-violin/);
});

test("histogramSvg: Sturges/default bins, every value counted and labelled axes", () => {
  const values = [23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47, 49, 51, 53, 55, 57, 59, 61];
  const svg = PLOTS.histogramSvg(values, { title: "Distribution of Age", xLabel: "Age", yLabel: "Number of patients", bins: 4 });
  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="hs-bar"/g) || []).length, 4);
  assert.match(svg, /Distribution of Age/);
  assert.match(svg, /Number of patients/);

  // With all counts in one bin the y axis must still be positive and single-bar.
  const one = PLOTS.histogramSvg([5, 5, 5, 5], { bins: 3 });
  assertWellFormedSvg(one);
  assert.equal((one.match(/class="hs-bar"/g) || []).length, 1);
});

test("barSvg: Wilson 95% interval from stored counts and percentage labels", () => {
  const ci = PLOTS.wilsonInterval(15, 20, 1.959964);
  assert.ok(Math.abs(ci.lower - 0.5312991206074114) < 1e-12);
  assert.ok(Math.abs(ci.upper - 0.8881382993000237) < 1e-12);

  const svg = PLOTS.barSvg([
    { label: "Male", count: 15, total: 20 },
    { label: "Female", count: 5, total: 20 }
  ], { title: "Share in each group: Sex", yLabel: "Percent of patients" });

  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="br-bar"/g) || []).length, 2);
  assert.equal((svg.match(/class="br-err"/g) || []).length, 6, "one line plus two caps per bar");
  assert.match(svg, /75%/);
  assert.match(svg, /25%/);

  const errs = [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)" class="br-err" \/>/g)];
  assert.ok(Number(errs[0][2]) < Number(errs[0][3]), "upper limit is above the lower limit on the SVG");
});

test("scatterFitSvg: OLS line and Pearson r from points, or stored model values when given", () => {
  const pts = [[1, 2], [2, 4], [3, 5], [4, 8]];
  const svg = PLOTS.scatterFitSvg(pts, { title: "X vs Y", xLabel: "X", yLabel: "Y" });
  assertWellFormedSvg(svg);
  assert.equal((svg.match(/class="sc-point"/g) || []).length, 4);
  assert.equal((svg.match(/class="sc-fit"/g) || []).length, 1);

  // Closed-form Pearson r for these four pairs.
  const xs = [1, 2, 3, 4], ys = [2, 4, 5, 8];
  const mx = 2.5, my = 4.75;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < 4; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  const r = sxy / Math.sqrt(sxx * syy);
  assert.match(svg, new RegExp("r = " + r.toFixed(2).replace(".", "\\.")));

  const stored = PLOTS.scatterFitSvg(pts, { slope: 2, intercept: 1, r: 0.9 });
  assert.match(stored, /r = 0\.90/);
});

test("linear regression stores complete-case predictor values aligned with the response", () => {
  const rows = [["1", "2.0"], ["2", ""], ["3", "6.0"], ["4", "8.2"]];
  const res = STATS.linear(rows, ["x", "y"], "y", ["x"], { x: "numeric", y: "numeric" }, {});
  assert.equal(res.n, 3);
  assert.deepEqual(res.predictorValues.x, [1, 3, 4]);
  assert.deepEqual(res.response, [2, 6, 8.2]);
  for (let i = 0; i < res.n; i++) {
    assert.ok(Math.abs(res.fitted[i] + res.residuals[i] - res.response[i]) < 1e-12);
  }
});

test("forestSvg and ROC svg honour custom title, axis labels, palette, fontSize, decimals, width, and height", () => {
  const run = ENGINE.run({
    measure: "MD",
    model: "random_dl",
    test: "wald",
    level: 0.95,
    studies: [
      { id: "s1", verified: true, yi: -1.2, se: 0.3 },
      { id: "s2", verified: true, yi: -0.4, se: 0.25 }
    ]
  });
  const fSvg = PLOTS.forestSvg(run, {
    title: "Custom Meta Title",
    xLabel: "Mean difference (mmHg)",
    palette: "colourblind",
    fontSize: 14,
    decimals: 3,
    width: 780,
    height: 360
  });
  assertWellFormedSvg(fSvg);
  assert.match(fSvg, /Custom Meta Title/);
  assert.match(fSvg, /Mean difference \(mmHg\)/);
  assert.match(fSvg, /#0072B2/);
  assert.match(fSvg, /font-size: 14px/);
  assert.match(fSvg, /-1\.200/);
  assert.match(fSvg, /viewBox="0 0 780 360"/);

  const rocRes = {
    truth: "dx",
    positiveLevel: "case",
    negativeLevel: "control",
    tests: [{
      name: "biomarker",
      auc: 0.842,
      sensitivities: [0, 0.7, 1],
      specificities: [1, 0.85, 0],
      best: { sensitivity: 0.7, specificity: 0.85, threshold: 4.5, positiveWhen: "above" }
    }]
  };
  const defRoc = ROC_VIEW.svg(rocRes);
  assertWellFormedSvg(defRoc);
  assert.match(defRoc, /viewBox="0 0 520 330"/);
  const custRoc = ROC_VIEW.svg(rocRes, {
    figOpts: {
      title: "Diagnostic ROC",
      xLabel: "False positive rate",
      yLabel: "True positive rate",
      palette: "greyscale",
      fontSize: 13,
      decimals: 3,
      width: 600,
      height: 380
    }
  });
  assertWellFormedSvg(custRoc);
  assert.match(custRoc, /Diagnostic ROC/);
  assert.match(custRoc, /False positive rate/);
  assert.match(custRoc, /True positive rate/);
  assert.match(custRoc, /#111111/);
  assert.match(custRoc, /AUC 0\.842/);
  assert.match(custRoc, /viewBox="0 0 600 380"/);
});
