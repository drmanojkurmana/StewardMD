# ResearchMD statistics and figures: current inventory

Branch: `rmd-figures`, based on `origin/main` at `6eadb5320` (2026-11-29).
Scope: brief R phase 1. Every analysis in the ten named modules, the figure
it shows today, and the gap against the brief. Numbers and line references
come from this checkout; nothing here is a literature claim.

## 1. Analysis and figure modules

| File | Lines | Role |
| --- | --- | --- |
| `research-engine.js` | 1125 | Meta-analysis engine. Effects, pooling, subgroup, leave-one-out, sensitivity, Egger, funnel, design adjustments. Pure numbers, no SVG. |
| `research-stats.js` | 4551 | Master Chart statistics: CSV parsing, descriptive, tests, Table 1, linear, logistic, Kaplan-Meier, log-rank, Cox, diagnostic meta-analysis, matched OR, ROC/DeLong. Pure numbers, no SVG. |
| `research-plots.js` | 1353 | SVG builders: forest, funnel, RoB traffic light, RoB summary bar, study characteristics CSV, Kaplan-Meier. ES5, pure, no DOM. |
| `research-roc-view.js` | 318 | ROC SVG, result cards, comparison cards, manuscript text, CSV rows. |
| `research-screen-run.js` | 1294 | Meta-analysis Run screen. Draws its own forest SVG, sensitivity tables, funnel SVG, CSV/JSON/PNG export. |
| `research-screen-masterchart.js` | 3600 | Master Chart question, analyses, inline results, Table 1, DOCX table and figure spec. |
| `research-screen-prisma.js` | 294 | PRISMA 2020 flow diagram (SVG), live counts. |
| `research-screen-consort.js` | 536 | CONSORT 2025 participant flow (SVG), arithmetic checks, PNG and DOCX export. |
| `research-screen-rob.js` | 471 | RoB 2 / ROBINS-I / QUADAS-2 / NOS assessment. Summary shown as DOM pills, not the SVG plots. |
| `research-screen-grade.js` | 1120 | GRADE assessment and Summary of Findings table (HTML), copy as text. |

## 2. Meta-analysis (Run screen + engine)

| Analysis | Engine entry | Shown today | Figure today |
| --- | --- | --- | --- |
| Effect sizes from raw 2x2, continuous or CI inputs | `effectFromRaw` 324, `effectFromCI` 346, `effectFromGeneric` 382 | Run screen results | None |
| Pooled effect (DL and REML tau-squared) | `pool` 480, `remlTau2` 431, `run` 660 | KPI cards 563-598 and forest | Custom forest SVG `generateForestPlotSvg` 668: study rows, square size proportional to weight 836, CI line, pooled diamond 850-868, log axis for ratios, null line, favours labels 897 |
| Prediction interval | `run` result `predictionInterval` | KPI card 587-598 only | Not drawn in the Run screen forest. `PLOTS.forestSvg` draws a PI bar 203-205, 249-251, but is used only by the manuscript DOCX (`research-screen-manuscript.js` 4183) |
| Subgroup pooling and between-group Q | `subgroup` 709 | Not surfaced in any screen (grep finds no UI caller) | None. `PLOTS.forestSvg` has no subgroup support |
| Leave-one-out | `leaveOneOut` 781 | Table in sensitivity card 278-304 | No figure |
| Fixed-effect sensitivity check | `sensitivity` 813 | Table 306-310 | No figure |
| Egger regression | `egger` 849 | Text line beside the funnel 323 | No regression line on the funnel |
| Funnel plot | `funnel` 898 | `PLOTS.funnelSvg` 312-321, enabled at k >= 10 (252-256) | Pseudo-95% cone, FE line, points 557-592. No Egger line, no contour-enhanced option, no point labels (tooltip only), no k < 10 note on the figure (caption in DOCX only) |
| Galbraith / Baujat | none | none | none |
| Meta-regression | none | none | none |

## 3. Master Chart analyses

| Analysis | Stats entry | Shown today | Figure today |
| --- | --- | --- | --- |
| Compare groups, automatic test choice (Welch t, Mann-Whitney, ANOVA, Kruskal-Wallis, chi-square with Yates, Fisher exact, risk difference/RR/OR) | `chooseTest` 1221, `compare` 1332 | Result card, group summary table, plain sentence 2715-2761 | None |
| Paired / related data (paired t, Wilcoxon signed-rank, McNemar, paired binary) | `comparePairedBinary` 1468, `mcnemarTest` 1178, `wilcoxonSigned` 1027 | Result card | None |
| Correlation (Pearson r and test) | `compareCorrelation` 1434 | Result card | None |
| Table 1 | `table1` 1699 | HTML table 3181-3194 | Real Word table in DOCX (`buildDocxTablesAndFigures` 2952) |
| Linear regression (OLS, HC3 option) | `linear` 2217 | Coefficient table 3195-3210 | None. Coefficients, R2, AIC are stored; residuals and fitted values are not returned |
| Logistic regression (IRLS, Wald) | `logistic` 1972 | OR table 3211-3242; unadjusted column when available | None |
| Descriptive case series | `describe` 794, `computeDescribeData` 1516 | Text and common-feature table 2763-2805 | None |
| Kaplan-Meier | `kaplanMeier` 2721 | Inline KM SVG `kmSvg` 2807 and median CI table 2856-2869 | Step curves, censor ticks, numbers at risk. No confidence bands, no median annotation on the plot, no axis titles |
| Log-rank | `logRank` 2776 | Text 2871-2875 | No |
| Cox regression | `cox` 3290 | Not rendered in Master Chart results (only exported to DOCX table `cTable`) | No HR forest. Unadjusted/adjusted HR table in DOCX 3101 |
| Schoenfeld PH check | `schoenfeld` 3480 | Not rendered in Master Chart screen | None |
| Matched case-control OR | `matchedOr` 4178 | Text 2924-2936 | None |
| ROC / AUC (DeLong CI, Youden cut-off, several tests, paired DeLong) | `roc` 4439, `rocCompareDelong` 4412 | `research-roc-view.js`: one SVG with all curves 99, AUC and cut-off cards 149-202, comparison cards 186-202 | ROC curves, chance line, best cut-off marker, AUC in legend. No AUC confidence band, no calibration plot |
| Diagnostic meta-analysis (per study, Reitsma, SROC) | `diagnosticPerStudy` 3723, `reitsma` 3998, `sroc` 3958 | No screen (only `research-ondevice-stats.js` API path) | None |

## 4. Flow diagrams and tables

| Item | Source | Shown today | Export today |
| --- | --- | --- | --- |
| PRISMA 2020 flow | `research-screen-prisma.js` `buildDiagramSvg` 117 | Screen SVG with live counts and reasons 117-172 | Embedded in manuscript DOCX as a PNG figure (`research-screen-manuscript.js` 4103). No direct PNG/SVG/PDF button |
| CONSORT 2025 flow | `research-screen-consort.js` `generateConsortSvg` 130 | Screen SVG, dark theme, arithmetic checks 45 | PNG 463-483; DOCX export 491-519 writes text sections, not the diagram image |
| STROBE flow | none | Checklists reference STROBE (`research-contracts.js` 20-26) | None |
| RoB traffic light | `PLOTS.robTrafficLightSvg` 770 | Manuscript DOCX only (4168) | PNG inside DOCX |
| RoB summary bar | `PLOTS.robSummarySvg` 917 | Not called by any screen or export code | None |
| RoB screen summary | `research-screen-rob.js` `summaryHtml` 244 | DOM pills per domain, overall judgment | None |
| GRADE Summary of Findings | `research-grade.js` `summaryOfFindings`; screen `buildSofTable` 898, `renderSof` 923 | HTML table, substantiality symbols, footnotes | Copy as plain text; real Word table in manuscript DOCX 4371-4389 |
| Study characteristics | `PLOTS.characteristicsTable` 1074 | Not called by a screen; manuscript builds its own rows and table 4114-4165 | Real Word table in DOCX |

## 5. DOCX path (brief M phase D4, already on main)

`test/research-d4-docx-tables-figures.test.mjs` passes 4/4 on this checkout. It
verifies:

- `PLOTS.kmSvg` emits survival paths, censor ticks, log-rank subtitle, numbers at risk.
- `buildDocxBytes` writes real `<w:tbl>` tables and `word/media/*.png` figures inside `<w:drawing>`.
- `buildSrDocxSpec` produces PRISMA, characteristics, RoB 2, forest, funnel (with k < 10 note), GRADE SoF.
- Master Chart produces Table 1, logistic, Cox and KM with numbers at risk.

Current DOCX limits:

- Figures are rasterised PNG at a fixed 2x canvas scale (`svgToPngBytes` 986-1048, `rasterizeFigures` 4430). No 300/600 dpi choice.
- Captions are numbered "Figure n." (`docxFigureXml` 3774-3813, table captions 3713). The manuscript body has no generated in-text "Figure n" references.
- Only PNG is embedded. No SVG, TIFF or PDF figure output from any screen.

## 6. Customisation and help today

- `PLOTS.forestSvg` options: `measure`, `level`, `theme`, `transparentBg`, `title`, `subtitle`, `studies`. No colours, font size, decimals, order, labels, width/height.
- `PLOTS.funnelSvg` options: `theme`, `transparentBg`, `title`, `subtitle`, `xLabel`, `yLabel`. No contour levels, Egger line, labels, palette.
- `PLOTS.kmSvg` options: `theme`, `transparentBg`, `title`, `subtitle`, `timeLabel`, `groupLabels`, `logRank`, `width`. No CI bands, y/x label options, risk-table time points.
- ROC view has fixed `COLORS` and labels in code.
- Beginner help: a one-time forest caption on the Run screen 630-637; ROC has a plain gloss 208; KM, funnel, ROC comparison and regression results have no consistent two-line "How to read this".

## 7. Gap against brief R

| Brief item | Status | Missing work |
| --- | --- | --- |
| 2 Meta: forest with weights, subgroups, prediction interval | Partial | Run screen forest lacks PI bar and subgroup diamonds. `PLOTS.forestSvg` has PI but no subgroups. Subgroup results have no UI |
| 2 Meta: funnel with Egger line, contour option, k < 10 note | Partial | Add Egger regression line, contour-enhanced option, on-figure k < 10 note, point labels |
| 2 Meta: leave-one-out, Galbraith/Baujat | Partial / absent | Leave-one-out is a table only; Galbraith and Baujat absent |
| 2 Meta: RoB traffic light and summary bar, GRADE SoF | Partial | SVG plots exist but RoB screen and GRADE screen do not use them; RoB summary bar unused |
| 2 Diagnostic: ROC with AUC CI and cut-off, two-ROC DeLong, calibration | Partial | ROC and DeLong done; add CI band on curve and calibration plot; DTA meta-analysis (Reitsma/SROC) has no screen |
| 2 Survival: KM with CI bands, censor ticks, risk table, log-rank, median; cumulative incidence; Cox forest | Partial | Censor ticks, risk table, log-rank, median table done. Add CI bands, median annotation, cumulative incidence, Cox HR forest |
| 2 Regression: OR/HR/coefficient forest, residual and Q-Q, Bland-Altman | Absent | Add coefficient forests; engine must return residuals/fitted values; add Bland-Altman |
| 2 Descriptive: bar with error bars, box/violin with points, histogram, scatter with fit and r | Absent | All absent |
| 2 CONSORT, PRISMA 2020, STROBE flow | Partial | CONSORT and PRISMA done; STROBE flow absent |
| 3 Correctness vs R/Python on 3 datasets | Partial | Existing parity suites (`research-stats-parity-*`, `research-engine-phase4`, `docs/research/stats-reference.R`) cover engine maths, not the three named datasets end to end |
| 4 Customisation | Partial | Builder options are narrow and have no UI controls; no journal-safe palettes, no decimal/order controls |
| 5 Export PNG 300/600 dpi, SVG, TIFF, PDF | Absent | Only fixed-scale PNG (Run forest, CONSORT) and embedded PNG in DOCX |
| 5 DOCX images and captions, in-text references, Word tables | Mostly done (D4) | Add in-text "Figure n" references; TIFF/SVG variants |
| 6 Beginner "How to read this" for each figure | Partial | Only forest caption and a ROC gloss; add for every figure |

## 8. Tests and harness entry points

- `test/research-plots.test.mjs`: ES5 guard, dual export, forest (light/dark, log ticks, diamond, PI), funnel, RoB traffic light, RoB summary, characteristics CSV.
- `test/research-roc-view.test.mjs`, `test/research-stats-roc.test.mjs`, `test/research-stats-parity-roc.test.mjs`.
- `test/research-stats-survival.test.mjs`, `test/research-stats.test.mjs`, `test/research-stats-edge.test.mjs`.
- `test/research-stats-parity-5d.test.mjs`, `test/research-stats-parity-epi.test.mjs`: R/mada reference values.
- `test/research-d4-docx-tables-figures.test.mjs`: DOCX tables, embedded PNG figures, six artifacts.
- `test/run-research-statfile-ui.mjs`, `test/run-research-survival-ui.mjs`: UI harness runners.
- CDP harness: `CDP_PORT=9473 ANY_USER=1` against the built `www` bundle; app is mobile, so check 390 px and iPad widths.

## 9. Notes for the next phases

1. The Run screen forest and `PLOTS.forestSvg` are two separate implementations. Extending only one will leave the screen and the DOCX inconsistent. Prefer converging the screen on `PLOTS.forestSvg` with options, or add the missing features to both.
2. `PLOTS.forestSvg` and `PLOTS.kmSvg` already accept structured run objects with stored weights, heterogeneity and prediction interval, so correctness work should feed stored numbers only, never recompute in the renderer.
3. Linear regression does not return residuals or fitted values, so residual and Q-Q plots require an engine change first.
4. `research-screen-masterchart.js` keeps its own KM renderer even though `PLOTS.kmSvg` is more complete. Unifying them removes duplicate geometry.
5. Exports should be added once at the SVG builder boundary (DPI, SVG, TIFF, PDF) instead of per screen.
