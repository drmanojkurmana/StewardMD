import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ds = require(path.join(ROOT, "research-dataset-engine.js"));

test("v6 datasetEngine computes SHA-256 hash & real statistics for all 5 types; mutating 1 row changes hash + bound numbers", () => {
  const ccCsv1 = [
    "pair_id,case_exposed,ctrl_exposed,case_smoke,ctrl_smoke,case_dm,ctrl_dm,case_htn,ctrl_htn,case_tfa_pct,ctrl_tfa_pct",
    "1,1,0,1,0,0,0,0,0,2.8,1.1",
    "2,1,0,0,0,1,0,0,0,2.6,1.2",
    "3,1,0,0,0,0,0,1,0,3.1,1.4",
    "4,0,1,0,1,0,0,0,0,1.4,2.4",
    "5,1,1,1,1,0,0,1,1,2.5,2.3",
    "6,0,0,0,0,0,0,0,0,1.1,1.0",
    "7,1,0,1,0,1,0,0,0,3.4,1.3",
    "8,1,0,0,0,0,0,0,0,2.9,1.2"
  ].join("\n");
  const ccCsv2 = ccCsv1.replace("8,1,0,0,0,0,0,0,0,2.9,1.2", "8,0,1,0,0,0,0,0,0,1.5,2.7");
  const rCc1 = ds.computeFromDataset("case-control", ccCsv1);
  const rCc2 = ds.computeFromDataset("case-control", ccCsv2);
  assert.notEqual(rCc1.datasetHash, rCc2.datasetHash);
  assert.notEqual(rCc1.stats.mcnemarOr, rCc2.stats.mcnemarOr);
  assert.notEqual(rCc1.stats.adjOr, rCc2.stats.adjOr);
  assert.match(ds.bindStatTokens("Matched OR {{stat:mcnemarOr}}, adj OR {{stat:adjOr}}", rCc1.stats), /Matched OR 5\.00, adj OR/);

  const cohCsv1 = [
    "id,arm,person_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    "1,pathway,1.0,0,0,0,0,0,1,-1.5,38,136,1",
    "2,pathway,1.0,0,0,0,0,0,1,-1.8,40,132,0",
    "3,pathway,0.7,1,1,0,0,0,1,-5.2,29,146,1",
    "4,pathway,1.0,0,0,0,0,0,0,-1.4,42,130,0",
    "5,usual,0.6,1,1,0,0,0,0,-4.9,30,148,1",
    "6,usual,0.5,1,0,1,0,0,0,-6.1,24,152,1",
    "7,usual,1.0,0,0,0,0,0,1,-2.2,44,134,0",
    "8,usual,0.8,1,1,0,0,0,0,-4.3,34,142,0"
  ].join("\n");
  const cohCsv2 = cohCsv1.replace("4,pathway,1.0,0,0,0,0,0,0,-1.4,42,130,0", "4,pathway,0.6,1,1,0,0,0,0,-5.4,42,130,0");
  const rCoh1 = ds.computeFromDataset("cohort", cohCsv1);
  const rCoh2 = ds.computeFromDataset("cohort", cohCsv2);
  assert.notEqual(rCoh1.datasetHash, rCoh2.datasetHash);
  assert.notEqual(rCoh1.stats.hr, rCoh2.stats.hr);

  const thCsv1 = [
    "id,dr_status,etdrs_grade,dm_duration_yr,hba1c_pct,uacr_mgg,sbp_mmhg",
    "1,0,0,3.2,6.8,14,126",
    "2,0,0,8.5,8.4,35,142",
    "3,0,0,5.0,7.2,22,132",
    "4,0,0,4.5,7.1,16,130",
    "5,1,1,6.0,7.5,20,128",
    "6,1,2,10.2,9.1,68,148",
    "7,1,1,7.8,8.0,32,138",
    "8,1,3,12.0,9.6,110,154"
  ].join("\n");
  const thCsv2 = thCsv1.replace("2,0,0,8.5,8.4,35,142", "2,1,1,4.0,7.0,15,124");
  const rTh1 = ds.computeFromDataset("thesis", thCsv1);
  const rTh2 = ds.computeFromDataset("thesis", thCsv2);
  assert.notEqual(rTh1.datasetHash, rTh2.datasetHash);
  assert.notEqual(rTh1.stats.prevalencePct, rTh2.stats.prevalencePct);
  assert.notEqual(rTh1.stats.aurocCombined, rTh2.stats.aurocCombined);

  const caseCsv1 = [
    "day,date,alt,ast,alp,tbili,inr,uln_alt,uln_alp",
    "0,2026-09-01,22,20,78,0.7,1.0,40,120",
    "21,2026-09-22,840,690,145,6.2,1.3,40,120",
    "28,2026-09-29,410,290,124,3.1,1.1,40,120",
    "42,2026-10-13,38,34,84,0.9,1.0,40,120"
  ].join("\n");
  const caseCsv2 = caseCsv1.replace("28,2026-09-29,410", "28,2026-09-29,520");
  const rCase1 = ds.computeFromDataset("case", caseCsv1);
  const rCase2 = ds.computeFromDataset("case", caseCsv2);
  assert.notEqual(rCase1.datasetHash, rCase2.datasetHash);
  assert.notEqual(rCase1.stats.dropPct, rCase2.stats.dropPct);

  const srCsv1 = [
    "study,events1,n1,events2,n2",
    "Aronson 1948,4,123,11,139",
    "Ferguson 1949,6,306,29,303",
    "Hart 1977,62,13598,248,12867",
    "Madras 1980,505,88391,499,88391"
  ].join("\n");
  const srCsv2 = srCsv1.replace("Madras 1980,505", "Madras 1980,410");
  const rSr1 = ds.computeFromDataset("sr", srCsv1);
  const rSr2 = ds.computeFromDataset("sr", srCsv2);
  assert.notEqual(rSr1.datasetHash, rSr2.datasetHash);
  assert.notEqual(rSr1.stats.pooledRr, rSr2.stats.pooledRr);
});

test("v6 source guard: research-dataset-engine.js stays pure ES5", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-dataset-engine.js"), "utf8");
  assert.equal(/\b(?:let|const)\s+[a-zA-Z_$]/.test(src), false);
  assert.equal(/`/.test(src), false);
});

test("v7 single source of truth: changing 1 CSV row updates Abstract, Body, Table text, AND stats identically to 2dp; separation stabilized", () => {
  const tplAbs = "Primary hazard ratio {{stat:hr}} (95% CI {{stat:hrCiLo}}-{{stat:hrCiHi}}, p = {{stat:hrPVal}}).";
  const tplBody = "Across {{stat:totalPy}} person-years, adjusted Cox model yielded HR {{stat:hr}} (p = {{stat:hrPVal}}).";
  const tplTable = "| Composite | {{stat:hr}} ({{stat:hrCiLo}}-{{stat:hrCiHi}}) | {{stat:hrPVal}} |";

  const coh1 = [
    "id,arm,followup_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    "1,pathway,1.0,0,0,0,0,0,1,-1.5,38,136,1",
    "2,pathway,1.0,0,0,0,0,0,1,-1.8,40,132,0",
    "3,pathway,0.7,1,1,0,0,0,1,-5.2,29,146,1",
    "4,pathway,1.0,0,0,0,0,0,0,-1.4,42,130,0",
    "5,usual,0.6,1,1,0,0,0,0,-4.9,30,148,1",
    "6,usual,0.5,1,0,1,0,0,0,-6.1,24,152,1",
    "7,usual,1.0,0,0,0,0,0,1,-2.2,44,134,0",
    "8,usual,0.8,1,1,0,0,0,0,-4.3,34,142,0"
  ].join("\n");
  const coh2 = coh1.replace("4,pathway,1.0,0,0,0,0,0,0,-1.4,42,130,0", "4,pathway,0.6,1,1,0,0,0,0,-5.4,42,130,0");

  const r1 = ds.computeFromDataset("cohort", coh1);
  const r2 = ds.computeFromDataset("cohort", coh2);

  assert.match(r1.analysisCode, /cohort_dataset\.csv/);
  assert.match(r1.analysisCode, /Surv\(followup_years,\s*event\)/);

  const abs1 = ds.bindStatTokens(tplAbs, r1.stats);
  const body1 = ds.bindStatTokens(tplBody, r1.stats);
  const tbl1 = ds.bindStatTokens(tplTable, r1.stats);
  assert.ok(abs1.includes(r1.stats.hr));
  assert.ok(body1.includes(r1.stats.hr));
  assert.ok(tbl1.includes(r1.stats.hr));

  const abs2 = ds.bindStatTokens(tplAbs, r2.stats);
  const body2 = ds.bindStatTokens(tplBody, r2.stats);
  const tbl2 = ds.bindStatTokens(tplTable, r2.stats);
  assert.notEqual(abs1, abs2);
  assert.notEqual(body1, body2);
  assert.notEqual(tbl1, tbl2);
  assert.ok(abs2.includes(r2.stats.hr));
  assert.ok(body2.includes(r2.stats.hr));
  assert.ok(tbl2.includes(r2.stats.hr));

  // Perfectly separable Thesis dataset must trigger ridge stabilization (no e+33 or OR > 50)
  const sepThesis = [
    "id,dr_status,etdrs_grade,dm_duration_yr,hba1c_pct,uacr_mgg,sbp_mmhg",
    "1,0,0,2.0,6.2,10,120",
    "2,0,0,3.0,6.5,12,122",
    "3,0,0,4.0,6.8,14,124",
    "4,0,0,4.5,7.0,15,126",
    "5,1,2,10.0,9.0,80,150",
    "6,1,2,11.0,9.2,90,154",
    "7,1,3,12.0,9.6,110,158",
    "8,1,3,13.0,9.8,120,160"
  ].join("\n");
  const rSep = ds.computeFromDataset("thesis", sepThesis);
  assert.equal(rSep.stats.separationDetected, true);
  assert.ok(Number(rSep.stats.durAdjOr) < 50);
  assert.ok(Number(rSep.stats.hba1cAdjOr) < 50);
});

test("v8 deep binding: computeCase separates Day 42 from Day 96 and Cohort/CaseControl/Thesis recompute baseline Table 1 vars", () => {
  const caseCsv = [
    "day,date,alt,ast,alp,tbili,inr,uln_alt,uln_alp",
    "0,2026-08-11,22,20,78,0.7,1.0,40,120",
    "21,2026-09-01,840,690,145,6.2,1.3,40,120",
    "28,2026-09-08,410,290,124,3.1,1.1,40,120",
    "42,2026-09-22,38,34,84,0.9,1.0,40,120",
    "96,2026-11-15,24,22,76,0.6,1.0,40,120"
  ].join("\n");
  const rCase = ds.computeFromDataset("case", caseCsv);
  assert.equal(rCase.stats.day42Day, "42");
  assert.equal(rCase.stats.day42Alt, "38");
  assert.equal(rCase.stats.day42Bili, "0.9");
  assert.equal(rCase.stats.recDay, "96");
  assert.equal(rCase.stats.recAlt, "24");
  assert.equal(rCase.stats.recBili, "0.6");

  const coh1 = [
    "id,arm,followup_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    "1,pathway,1.0,0,0,0,0,0,1,-1.5,38,136,1",
    "2,pathway,1.0,0,0,0,0,0,1,-1.8,42,132,0",
    "3,usual,0.6,1,1,0,0,0,0,-4.9,30,148,1",
    "4,usual,1.0,0,0,0,0,0,1,-2.2,40,134,0"
  ].join("\n");
  const coh2 = coh1.replace("1,pathway,1.0,0,0,0,0,0,1,-1.5,38,136,1", "1,pathway,1.0,0,0,0,0,0,1,-1.5,52,150,0");
  const rc1 = ds.computeFromDataset("cohort", coh1);
  const rc2 = ds.computeFromDataset("cohort", coh2);
  assert.equal(rc1.stats.egfrPathwayMean, "40.0");
  assert.equal(rc2.stats.egfrPathwayMean, "47.0");
  assert.notEqual(rc1.stats.dmPathwayPct, rc2.stats.dmPathwayPct);
  assert.notEqual(rc1.stats.sbpPathwayMean, rc2.stats.sbpPathwayMean);

  const thCsv = [
    "id,dr_status,etdrs_grade,dm_duration_yr,hba1c_pct,uacr_mgg,sbp_mmhg",
    "1,0,0,3.2,6.8,14,126",
    "2,0,0,5.0,7.2,35,142",
    "3,1,1,8.0,8.2,48,148",
    "4,1,2,10.2,9.1,68,154"
  ].join("\n");
  const rTh = ds.computeFromDataset("thesis", thCsv);
  assert.equal(rTh.stats.microalbDrPct, "100.0%");
  assert.equal(rTh.stats.microalbNoDrPct, "50.0%");
  assert.equal(rTh.stats.htnDrPct, "100.0%");
  assert.equal(rTh.stats.htnNoDrPct, "50.0%");
  assert.ok(Number(rTh.stats.uacrDrMean) > Number(rTh.stats.uacrNoDrMean));
});

test("v9 demographics, column tracking, log-rank p-value & estimands recompute from Cohort & Case-Control CSVs", () => {
  const cohDem = [
    "id,arm,age,sex,followup_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    "1,pathway,60,1,1.0,0,0,0,0,0,1,-1.5,38,136,1",
    "2,pathway,56,0,0.6,1,1,0,0,0,1,-4.8,32,144,1",
    "3,pathway,58,1,1.0,0,0,0,0,0,1,-1.2,41,130,0",
    "4,usual,62,1,0.4,1,1,0,0,0,0,-5.5,30,148,1",
    "5,usual,54,0,0.5,1,0,1,0,0,0,-6.0,28,150,1",
    "6,usual,60,1,1.0,0,0,0,0,0,1,-2.0,42,134,0"
  ].join("\n");
  const rCoh = ds.computeFromDataset("cohort", cohDem);
  assert.ok(Array.isArray(rCoh.columns) && rCoh.columns.includes("age") && rCoh.columns.includes("sex"));
  assert.equal(rCoh.stats.agePathwayMean, "58.0");
  assert.equal(rCoh.stats.malePathwayPct, "66.7%");
  assert.ok(rCoh.stats.logRankP);
  assert.ok(rCoh.stats.adjOr);
  assert.match(rCoh.stats.estimand, /Logistic|Adjusted Odds Ratio/i);
  assert.match(rCoh.analysisCode, /survdiff\(/);

  const ccDem = [
    "pair_id,case_age,ctrl_age,case_sex,ctrl_sex,case_exposed,ctrl_exposed,case_smoke,ctrl_smoke,case_dm,ctrl_dm,case_htn,ctrl_htn,case_tfa_pct,ctrl_tfa_pct",
    "1,55,54,1,1,1,0,1,0,0,0,1,0,3.0,1.2",
    "2,61,60,0,0,1,0,0,0,1,0,0,0,2.8,1.3",
    "3,49,50,1,1,0,1,0,1,0,0,0,1,1.4,2.6",
    "4,52,53,1,1,0,0,0,0,0,0,0,0,1.1,1.0"
  ].join("\n");
  const rCc = ds.computeFromDataset("case-control", ccDem);
  assert.equal(rCc.stats.caseAgeMean, "54.3");
  assert.equal(rCc.stats.caseMalePct, "75.0%");
});

test("v11 deep binding: computeCase binds all 8 serial rows & computeSr exposes HKSJ, 95% PI, and trials", () => {
  const gCaseCsv = [
    "day,date,alt,ast,alp,tbili,inr,uln_alt,uln_alp",
    "0,2026-06-02,26,22,82,0.8,1.0,40,120",
    "19,2026-06-21,920,740,152,6.8,1.4,40,120",
    "23,2026-06-25,650,510,140,5.0,1.2,40,120",
    "27,2026-06-29,430,305,126,3.2,1.1,40,120",
    "31,2026-07-03,240,165,112,2.1,1.0,40,120",
    "36,2026-07-08,108,78,96,1.4,1.0,40,120",
    "42,2026-07-14,36,32,84,0.9,1.0,40,120",
    "90,2026-08-31,25,21,78,0.7,1.0,40,120"
  ].join("\n");
  const rCase = ds.computeFromDataset("case report", gCaseCsv);
  assert.equal(rCase.stats.baseDay, "0");
  assert.equal(rCase.stats.baseDate, "2026-06-02");
  assert.equal(rCase.stats.peakDay, "19");
  assert.equal(rCase.stats.peakAlt, "920");
  assert.equal(rCase.stats.check1Day, "23");
  assert.equal(rCase.stats.check2Day, "27");
  assert.equal(rCase.stats.check2Alt, "430");
  assert.equal(rCase.stats.check3Day, "31");
  assert.equal(rCase.stats.check4Day, "36");
  assert.equal(rCase.stats.day42Day, "42");
  assert.equal(rCase.stats.day42Alt, "36");
  assert.equal(rCase.stats.recDay, "90");
  assert.equal(rCase.stats.recAlt, "25");
  assert.equal(rCase.stats.rucamDom2, "+2");
  assert.match(rCase.stats.serialDatesList, /2026-06-25.*2026-07-14/);

  const gSrCsv = [
    "study,events1,n1,events2,n2",
    "Aronson 1948,4,123,11,139",
    "Ferguson & Simes 1949,6,306,29,303",
    "Rosenthal Chicago 1961,17,1716,65,1665",
    "Hart & Sutherland 1977,62,13598,248,12867",
    "Madras 1980,505,88391,499,88391"
  ].join("\n");
  const rSr = ds.computeFromDataset("systematic review", gSrCsv);
  assert.equal(rSr.stats.kTrials, 5);
  assert.equal(rSr.stats.totalParticipants, 207499);
  assert.equal(rSr.stats.pooledRr, "0.35");
  assert.ok(Number(rSr.stats.hksjCiHi) > Number(rSr.stats.ciHi));
  assert.ok(Number(rSr.stats.piHi) > Number(rSr.stats.hksjCiHi));
  assert.ok(Number(rSr.stats.dlPiLo) > 0 && Number(rSr.stats.dlPiHi) > Number(rSr.stats.dlPiLo));
  assert.equal(rSr.stats.trials.length, 5);
  assert.ok(rSr.stats.ctrlRiskPer1000 > 0);
});
