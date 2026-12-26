// A messy, inexperienced doctor takes each study type from a blank project to
// an opened submission ZIP, on the real server code (see research-atoz-lib.mjs).
//   node --experimental-test-module-mocks --experimental-sqlite test/run-research-atoz-ui.mjs cohort
// No AI is used: the doctor types the paper. Set ATOZ_SHOTS=<dir> for screenshots.
import { writeFileSync } from "node:fs";
import { startRig, unzip } from "./research-atoz-lib.mjs";

const kind = process.argv[2] || "cohort";
const CASE = kind === "case" || kind === "case-series";
const REVIEW = kind === "sr";
const THESIS = kind === "thesis";
const TITLES = {
  thesis: "Kidney function after a clinic pathway: thesis to paper",
  sr: "Vaccine against placebo in adults: a systematic review and meta-analysis",
  case: "Raised liver enzymes after a herbal remedy: a case report",
  "case-series": "Raised liver enzymes after a herbal remedy: a case series of five patients",
  "case-control": "Poor sleep and high blood pressure: a case-control study",
  cohort: "Kidney function after a clinic pathway: a cohort study",
  trial: "Honey dressing against usual dressing for burns: a randomised controlled trial",
  survey: "Poor sleep in medical students: a cross-sectional survey",
  diagnostic: "Procalcitonin for blood culture positive sepsis: a diagnostic accuracy study",
  obs: "Kidney function after a new clinic pathway: an observational study",
  masterchart: "Kidney function in clinic patients: an observational study"
};
// [column that splits patients, its two values, outcome column, its two values]
const SHAPE = {
  "case-control": ["Poor sleep", ["Yes", "No"], "Case status", ["Case", "Control"]],
  trial: ["Arm", ["Honey", "Usual"], "Infection event", ["Yes", "No"]],
  survey: ["Sex", ["Female", "Male"], "Poor sleep", ["Yes", "No"]],
  diagnostic: ["Sex", ["Female", "Male"], "Blood culture positive", ["Yes", "No"]]
};
const [splitCol, splitVals, outCol, outVals] = SHAPE[kind] || ["Group", ["Pathway", "Usual care"], "Progressed", ["Yes", "No"]];

function sheet() {
  const rows = [];
  for (let i = 1; i <= 60; i++) rows.push({ id: "P" + i, age: 30 + ((i * 7) % 41), score: 45 + ((i * 11) % 23), split: splitVals[i <= 30 ? 0 : 1], out: outVals[(i <= 30 ? i % 5 === 0 : i % 3 === 0) ? 0 : 1] });
  const lines = rows.map((r) => [r.id, r.age, r.split, r.score, r.out].join(","));
  // The mess: a repeated patient with different values, and a total row.
  lines.push(`P60,99,${splitVals[1]},12,${outVals[0]}`, "Total,,,,");
  return { rows, csv: [["Study ID", "Age", splitCol, "Baseline score", outCol].join(","), ...lines].join("\n") };
}

const fail = [];
const ok = (pass, label, extra = "") => { console.log((pass ? "PASS " : "FAIL ") + kind + ": " + label + (pass || !extra ? "" : " :: " + String(extra).replace(/\s+/g, " "))); if (!pass) fail.push(label); };
const did = (why, label) => ok(!why, label, why);
const sentences = (list, n) => Array.from({ length: n }, (_, i) => list[i % list.length]).join(" ");

// One real paper, so the citation path runs without the network.
const PUBMED = { esearchresult: { count: "1", idlist: ["8309034"] } };
const SUMMARY = { result: { uids: ["8309034"], 8309034: { uid: "8309034", title: "Efficacy of BCG vaccine in the prevention of tuberculosis. Meta-analysis of the published literature.", authors: [{ name: "Colditz GA", authtype: "Author" }, { name: "Brewer TF", authtype: "Author" }], source: "JAMA", fulljournalname: "JAMA", pubdate: "1994 Mar 2", volume: "271", issue: "9", pages: "698-702", articleids: [{ idtype: "pubmed", value: "8309034" }], elocationid: "" } } };
const r = await startRig(kind, { outside: (u) => (/esearch\.fcgi/.test(u) ? PUBMED : /esummary\.fcgi/.test(u) ? SUMMARY : null) });
const body = () => r.text();
const state = () => r.ev("(function(){var s=SMD_RESEARCH.screens.manuscript._getState();return (s.manuscript&&s.manuscript.sections||[]).map(function(x){return [x.id,x.text||'']})})()");

async function writeSection(id, text) {
  await r.go("manuscript"); await r.sleep(400);
  await r.tap('[data-rmd-phone-tab="sections"]');
  did((await r.tap(`[data-section-id="${id}"]`)) || (await r.tap('[data-rmd="phone-edit-toggle"]', "Edit")) || (await r.type("#rmdSectionEditor", text)) || (await r.tap('[data-rmd="section-save"]')), "writes " + id);
  await r.sleep(500);
}

async function ethics() {
  const iec = () => r.ev("RMDIec.status(SMD_RESEARCH.store.getActiveProject().serverId)");
  await r.go("iec");
  await r.type("#rmdIecRef", "TBD-0000");
  await r.set("#rmdIecStatus", "approved"); await r.sleep(200);
  ok(/Check this reference/.test(await body()), "junk ethics number is questioned");
  ok((await iec()) === "none", "junk ethics number does not count as approval");
  await r.type("#rmdIecRef", "IEC/GMCH/2026/118");
  await r.set("#rmdIecDate", "2026-03-12"); await r.sleep(300);
  ok((await iec()) === "approved", "real ethics number is recorded");
}

async function chart(data) {
  await r.go("masterchart");
  did(await r.upload('input[type="file"]', [{ name: "my data FINAL (2).csv", data: data.csv }]), "uploads the messy sheet");
  await r.until("/clean rows/.test(document.querySelector('#rmdScreenBody').innerText)");
  const t = await body();
  ok(/60 clean rows/.test(t) && /P60/.test(t), "repeated patient and total row are caught", t.slice(0, 200));
  did(await r.tap('[data-rmd-mc="continue-identifiers"]'), "continues past the identifier check");
  did(await r.tap('[data-rmd-mc="continue-columns"]'), "continues past the columns");
  await r.shot("chart-question");
  did(await r.tap('[data-rmd-mc="battery-to-manuscript"]'), "runs the analyses");
  await r.until("(SMD_RESEARCH.screens.manuscript._getState().manuscript||{sections:[]}).sections.some(function(s){return s.id==='results'&&/Table 1/.test(s.text)})", 20000);
  await r.sleep(800);
}

// Independent check: count the outcome by study group straight from the sheet.
function expectedCells(rows) {
  const byOutcome = kind === "case-control" || kind === "diagnostic" || kind === "survey";
  const [gKey, gVals, cKey, cVal] = byOutcome ? ["out", outVals, "split", splitVals[0]] : ["split", splitVals, "out", outVals[0]];
  return gVals.map((g) => { const all = rows.filter((x) => x[gKey] === g); const n = all.filter((x) => x[cKey] === cVal).length; return `${n} (${((100 * n) / all.length).toFixed(1)}%)`; });
}

async function checklist() {
  await r.go("checklist"); await r.sleep(1200);
  for (let round = 0; round < 45; round++) {
    const num = await r.ev("(function(){var a=[].slice.call(document.querySelectorAll('.rmd-checklist-item')).filter(function(e){var s=e.querySelector('[data-rmd-status]').getAttribute('data-rmd-status');var f=(e.querySelector('[data-rmd-filled]').innerText||'').trim();return !(s==='auto'||(s==='manual'&&f&&f!=='Not recorded in the project.'))});return a.length?a[0].getAttribute('data-rmd-item'):''})()");
    if (!num) break;
    const why = await r.tap(`[data-rmd-jump="${num}"]`);
    await r.sleep(1000); // the jump scrolls smoothly; a person waits for it
    if (why || !(await r.ev("(function(){var e=document.activeElement;return !!(e&&e.closest&&e.closest('[data-doc-body]'))})()"))) { ok(false, "checklist item " + num + " opens for typing", why || "nothing focused"); return; }
    await r.cdp("Input.insertText", { text: " Item " + num + ": described by the authors for this study in the paper and its tables." });
    did(await r.tap("[data-doc-save]"), "saves checklist item " + num);
    await r.sleep(900);
  }
  await r.go("checklist"); await r.sleep(1000);
  did(await r.tap("[data-rmd-approve]"), "approves the checklist");
  await r.sleep(800);
}

async function approvePaper() {
  await r.go("manuscript"); await r.sleep(800);
  did(await r.tap('[data-rmd-phone-tab="approve"]'), "opens Approve");
  for (let i = 0; i < 14 && !(await r.tap("[data-rmd-approve-sec]", "Approve section", 600)); i++) await r.sleep(150);
  did(await r.tap('[data-rmd="manuscript-approve"]', "Mark as final"), "marks the paper as final");
  await r.sleep(900);
}

// Five trials, seven file entries (two repeats). Pooled by hand below.
const TRIALS = [[12, 100, 20, 100], [8, 90, 15, 92], [30, 250, 41, 248], [5, 60, 11, 61], [22, 180, 30, 176]];
function pooledRR() {
  // DerSimonian-Laird on log RR, written out separately from the app's engine.
  const y = TRIALS.map(([a, n1, c, n2]) => Math.log(a / n1 / (c / n2)));
  const v = TRIALS.map(([a, n1, c, n2]) => 1 / a - 1 / n1 + 1 / c - 1 / n2);
  const sum = (f) => y.reduce((t, _, i) => t + f(i), 0);
  const W = sum((i) => 1 / v[i]), m = sum((i) => y[i] / v[i]) / W, Q = sum((i) => (y[i] - m) ** 2 / v[i]);
  const tau = Math.max(0, (Q - (y.length - 1)) / (W - sum((i) => 1 / v[i] ** 2) / W));
  const Wr = sum((i) => 1 / (v[i] + tau)), mr = sum((i) => y[i] / (v[i] + tau)) / Wr, se = Math.sqrt(1 / Wr);
  return [mr, mr - 1.959964 * se, mr + 1.959964 * se].map((x) => Math.exp(x).toFixed(2));
}
async function review() {
  const ris = (n) => Array.from({ length: n }, (_, i) => `TY  - JOUR\nTI  - Trial ${i + 1} of vaccine against placebo in adults\nAU  - Smith${i + 1}, A\nPY  - ${2001 + i}\nJO  - Test Journal\nDO  - 10.5555/trial.${i + 1}\nAB  - A randomised trial of vaccine against placebo, report ${i + 1}.\nER  - \n`).join("\n");
  await r.go("protocol");
  did(await r.tap('[data-rmd="proto-create"]'), "starts a protocol");
  await r.type("#rmd_proto_pop", "Adults"); await r.type("#rmd_proto_int", "Vaccine"); await r.type("#rmd_proto_cmp", "Placebo"); await r.type("#rmd_proto_out", "Infection");
  await r.type('[data-rmd-list="eligibility"]', "Randomised trials in adults"); await r.type("#rmd_proto_primary", "Infection by the end of follow-up");
  did(await r.tap('[data-rmd="proto-save"]'), "saves the protocol"); await r.sleep(1200);
  await r.go("search");
  await r.upload('input[type="file"]', [{ name: "pubmed export.ris", data: ris(5) + "\n" + ris(2) }]); await r.sleep(400);
  did(await r.tap('[data-rmd="import-run"]'), "imports the reference file"); await r.sleep(2000);
  await r.go("screening"); await r.sleep(600);
  ok(/A randomised trial of vaccine/.test(await body()), "abstracts are shown for screening");
  for (let i = 0; i < 5; i++) { await r.tap('[data-rmd-vote="include"]'); await r.sleep(600); }
  await r.tap('[data-rmd-stage="full_text"]'); await r.sleep(1200);
  for (let i = 0; i < 5; i++) { await r.tap('[data-rmd-vote="include"]'); await r.sleep(600); }
  await r.go("prisma"); await r.sleep(800);
  const p = (await body()).replace(/\s+/g, " ");
  ok(/duplicates 2 /.test(p) && /\(title and abstract\) 5 /.test(p) && /Studies included in review 5/.test(p), "PRISMA counts match the file: 7 found, 2 repeats, 5 included", p.slice(0, 700));
  for (let i = 0; i < TRIALS.length; i++) {
    const [a, n1, c, n2] = TRIALS[i];
    await r.go("studies"); await r.tap('[data-rmd="add-study"]');
    await r.type("#rmd_st_label", "Smith" + (i + 1) + " " + (2001 + i));
    for (const [id, v] of [["events1", a], ["n1", n1], ["events2", c], ["n2", n2]]) await r.type("#rmd_st_" + id, String(v));
    await r.type("#rmd_st_citation", `Smith${i + 1} A. Trial ${i + 1} of vaccine. Test Journal. ${2001 + i}.`); await r.type("#rmd_st_page", String(10 + i));
    await r.type("#rmd_st_quote", `${a} of ${n1} and ${c} of ${n2} had an infection.`); await r.set("#rmd_st_verified", true);
    did(await r.tap('[data-rmd="save-study"]'), "adds trial " + (i + 1)); await r.sleep(700);
  }
  await r.go("run"); await r.sleep(500);
  did(await r.tap('[data-rmd="calculate"]'), "pools the trials"); await r.sleep(1800); await r.shot("run");
  const t = await body();
  for (const x of pooledRR()) ok(t.includes(x), "the pooled result matches my own calculation: " + x, t.slice(0, 900));
  // Results come from the "Insert a result" button, not from typed numbers.
  await writeSection("results", "Five trials were pooled. The pooled risk ratio was ");
  for (const field of ["estimate", "ciLower", "ciUpper", "i2"]) {
    if (field !== "estimate") { await r.tap("#rmdSectionEditor"); await r.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35, commands: ["moveToEndOfDocument"] }); await r.cdp("Input.insertText", { text: field === "ciLower" ? " (95% CI " : field === "ciUpper" ? " to " : "). I2 was " }); }
    did(await r.tap('[data-rmd="insert-result"]'), "opens Insert a result"); 
    did(await r.tap(`[data-rmd-insert-field="${field}"]`), "inserts " + field);
  }
  did(await r.tap('[data-rmd="section-save"]'), "saves the pooled Results"); await r.sleep(900);
  await r.shot("results");
}

const openSubmit = async () => { await r.go("ready"); await r.until("!!document.querySelector('[data-rmd-ready-heading]')"); await r.sleep(300); };

try {
  await r.load();
  await r.ev("SMD_RESEARCH.open({screen:'start'});1");
  did(await r.tap(`[data-rmd-start-choice="${kind}"]`), "picks the study type");
  did(await r.type("#rmd_start_title", TITLES[kind]), "names the project");
  did(await r.tap('[data-rmd="start-create"]'), "creates the project");
  ok(await r.until("(SMD_RESEARCH.store.getActiveProject()||{}).title===" + JSON.stringify(TITLES[kind]) + "&&!!SMD_RESEARCH.store.getActiveProject().serverId"), "project is saved on the server");
  const steps = await r.ev("SMD_RESEARCH.journeyFor(SMD_RESEARCH.store.getActiveProject())");
  ok(steps.includes("iec") === (!REVIEW && !THESIS), "the steps include Ethics only when patients are studied", steps.join(","));

  // Wrong order first: Submit before anything exists must guide, not crash.
  await openSubmit();
  ok(/Not ready yet/.test(await body()), "Submit opened too early says what is missing");
  did(await r.type("#rmd_sp_authors", "A Sharma, R Nair"), "author names can be typed before the study is ready");

  if (!REVIEW) await ethics();
  const data = sheet();
  if (CASE) {
    await r.go("casefile"); await r.sleep(500);
    did(await r.set("#rmdCfAge", "34"), "fills the patient's age");
    for (const [f, v] of [["presenting", "Three days of nausea and dark urine."], ["history", "Took a herbal powder daily for four weeks."], ["examination", "Mild jaundice. No confusion."], ["diagnosis", "Drug induced liver injury."], ["treatment", "The powder was stopped and fluids were given."], ["outcome", "Symptoms settled within two weeks."]]) await r.set(`[data-rmd-cf-field="${f}"]`, v);
    did(await r.tap('[data-rmd-cf="save"]'), "saves the case file");
    await r.go("pubconsent"); await r.sleep(500);
    did(await r.set("#rmd-pc-written", true), "ticks written consent"); await r.set("#rmd-pc-saw", true); await r.set("#rmd-pc-date", "2026-03-20");
    did(await r.tap('[data-rmd="confirm-pubconsent"]'), "confirms patient consent");
    ok(await r.until("/Consent confirmed/.test(document.querySelector('#rmdScreenBody').innerText)", 5000), "consent is confirmed on the server");
  }
  if (kind === "trial") {
    await r.go("ctri"); await r.sleep(300);
    await r.set("#rmd-ctri-status", "registered"); await r.set("#rmd-ctri-number", "CTRI/2026/03/012345"); await r.set("#rmd-ctri-date", "2026-03-15");
    did(await r.tap('[data-rmd="ctri-save"]'), "saves the trial registration");
  }
  if (steps.includes("masterchart")) await chart(data);
  if (REVIEW) await review();
  if (THESIS) {
    const b64 = await r.ev("(function(){var u=SMD_RESEARCH.docxFromSections('Kidney function after a clinic pathway: a cohort study',[{id:'introduction',heading:'Introduction',text:'Kidney decline is common in our clinic.'},{id:'methods',heading:'Methods',text:'We followed 60 adults for one year. SECRET-MARKER-77.'},{id:'results',heading:'Results',text:'Progression was seen in 16 of 60 patients.'},{id:'discussion',heading:'Discussion',text:'The study was small.'}]);var s='';for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s)})()");
    await r.go("thesis");
    did(await r.upload('input[type="file"]', [{ name: "My Thesis final.docx", data: Buffer.from(b64, "base64") }]), "uploads the thesis");
    ok(await r.until("/Thesis read/.test(document.querySelector('#rmdScreenBody').innerText)", 15000), "the thesis is read");
    const says = await body(), sent = r.api.some((a) => a.req.includes("SECRET-MARKER-77"));
    ok(!sent && /stays on this phone/.test(says), "the screen tells the truth about where the thesis text goes (sent: " + sent + ")", says.slice(0, 400));
    for (const s of ["thesis-type", "thesis-journal", "thesis-draft", "thesis-tables", "thesis-refs"]) { await r.go(s); await r.sleep(300); ok(!/not available|went wrong/i.test(await body()), "opens " + s); }
  }

  const intro = sentences(["This problem is common in our hospital.", "Earlier reports are few and mostly small.", "Doctors here need local figures to plan care.", "We therefore looked at our own patients."], 20);
  const disc = sentences(["Our figures are from one hospital.", "The number of patients was small, so the intervals are wide.", "Other differences between patients may explain part of the finding.", "The result may not apply to other hospitals.", "A larger study is needed."], 35);
  if (THESIS) await writeSection("results", "Progression was seen in 16 of 60 patients (26.7%). It was seen in 6 of 30 patients on the pathway and 10 of 30 patients on usual care.");
  if (CASE) {
    await writeSection("abstract", "Background: Herbal remedies can injure the liver. Case: We describe raised liver enzymes after a herbal powder. Conclusion: Ask every patient about herbal remedies.");
    await writeSection("introduction", intro);
    await writeSection("casePresentation", sentences(["The patient was 34 years old and had three days of nausea and dark urine.", "The patient had taken a herbal powder daily for four weeks.", "Examination showed mild jaundice and no confusion.", "The powder was stopped and fluids were given.", "Symptoms settled within two weeks.", "Written informed consent was obtained for publication."], 18));
    await writeSection("timeline", "Week 0: herbal powder started. Week 4: nausea and dark urine. Week 6: symptoms settled.");
    await writeSection("discussion", disc);
    await writeSection("conclusion", "Ask about herbal remedies when liver enzymes are raised.");
  } else {
    const before = (await state()).find((s) => s[0] === "results");
    await writeSection("abstract", REVIEW ? "Background: The vaccine's effect is uncertain. Methods: We pooled randomised trials. Results: Five trials were included. Conclusion: The vaccine may lower infection." : "Background: Local figures are few. Methods: We studied 60 patients at one hospital. Results: Table 1 compares the groups. Conclusion: A larger study is needed.");
    await writeSection("introduction", intro + " Our objective was to compare the groups.");
    await writeSection("methods", sentences([REVIEW ? "We searched PubMed and included randomised trials in adults." : "We studied patients at one teaching hospital between January and June.", REVIEW ? "One reviewer screened every title, abstract and full paper." : "We included adults who gave written consent and left out patients with missing records.", REVIEW ? "We recorded events and totals from each paper with the page number." : "Trained staff collected each value from the hospital record.", REVIEW ? "We pooled risk ratios with a random effects model." : "We used logistic regression with age and group.", "Missing values were left out of each analysis.", REVIEW ? "We measured disagreement between trials with I2." : "Sixty patients were enough to describe the groups."], 40));
    await writeSection("discussion", disc);
    const after = (await state()).find((s) => s[0] === "results");
    ok(!!before && after[1] === before[1], "typing other sections never changes the computed Results");
    if (!REVIEW && !THESIS) for (const cell of expectedCells(data.rows)) ok(after[1].includes(cell), "Results has the recounted figure " + cell, after[1].slice(0, 700));
  }

  await r.go("manuscript"); await r.sleep(400);
  await r.tap('[data-rmd-phone-tab="sections"]'); await r.tap('[data-section-id="introduction"]');
  await r.type("#rmdCiteCustomQuery", "BCG tuberculosis prevention");
  did(await r.tap("[data-rmd-cite-custom]"), "searches PubMed for a reference");
  did(await r.tap("[data-rmd-cite-apply]", "Cite this"), "cites a real paper");
  await r.sleep(900);

  // The phone dies: everything typed must still be there.
  await r.load();
  await r.ev("SMD_RESEARCH.open({screen:'projects'});1"); await r.sleep(600);
  await r.go("manuscript"); await r.sleep(1500);
  ok((await state()).filter((s) => s[1]).length >= 5, "the paper survives closing the app", JSON.stringify((await state()).map((s) => [s[0], s[1].length])));

  await checklist();
  await approvePaper();

  await openSubmit();
  await r.shot("submit-before-details");
  ok((await r.ev("document.querySelector('#rmd_sp_authors').value")) === "A Sharma, R Nair", "author names typed early are still there");
  ok((await r.ev("document.querySelector('#rmd_sp_funding').value")) === "", "funding is never pre-filled");
  await r.type("#rmd_sp_affil", "Department of Medicine, City Medical College");
  await r.type("#rmd_sp_corr", "not an email");
  await r.type("#rmd_sp_credit", "AS: study design and writing. RN: data collection.");
  for (const id of ["funding", "coi", "data", "ai"]) did(await r.tap(`[data-rmd-sp-use="${id}"]`), "accepts the suggested " + id + " statement");
  if (await r.ev("!!document.querySelector('#rmd_sp_consent')")) await r.set("#rmd_sp_consent", "obtained");
  await r.set("#rmd_sp_agreed", true);
  await r.tap('[data-rmd="sp-save"]'); await r.sleep(500); await r.until("!!document.querySelector('[data-rmd-ready-heading]')"); await r.sleep(300);
  ok(/Still to fill in below: email/.test(await body()), "a wrong email is not accepted");
  await r.type("#rmd_sp_corr", "asharma@example.org");
  await r.tap('[data-rmd="sp-save"]');
  const readyNow = await r.until("/Ready to submit/.test((document.querySelector('[data-rmd-ready-heading]')||{}).innerText||'')", 8000);
  await r.shot("submit-ready");
  if (!readyNow) console.log("STATE", JSON.stringify((await state()).filter((x) => x[0] === "results")).slice(0, 600));
  ok(readyNow, "Submit says Ready", (await body()).slice(0, 700) + " GATES " + ((r.api.filter((a) => /manuscript.gates/.test(a.path)).pop() || {}).res || "").slice(0, 700));

  did(await r.tap('[data-rmd="sp-zip"]'), "downloads the package");
  const got = await r.download(25000);
  ok(!!got && /submission-package\.zip$/.test(got.name), "a ZIP arrives", got ? got.name : (await r.text("#rmdSpPreview")));
  if (got) {
    if (process.env.ATOZ_SHOTS) writeFileSync(process.env.ATOZ_SHOTS + "/" + kind + ".zip", got.bytes);
    const files = unzip(got.bytes);
    const names = Object.keys(files);
    for (const want of ["1-manuscript.docx", "2-manuscript.pdf", "3-title-page.docx", "4-cover-letter.docx", "5-statements.docx", "6-reporting-checklist.csv", "READ-ME-FIRST.txt"]) ok(names.includes(want) && files[want].length > 40, "package has " + want);
    const plain = (n) => Object.entries(unzip(files[n])).filter(([k]) => /document\.xml$|footer/.test(k)).map(([, v]) => v.toString("utf8").replace(/<[^>]+>/g, " ")).join(" ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const docs = Object.fromEntries(names.filter((n) => /\.docx$/.test(n)).map((n) => [n, plain(n)]));
    const all = Object.values(docs).join("\n") + files["6-reporting-checklist.csv"] + files["READ-ME-FIRST.txt"];
    const bad = all.match(/\[Author|\[Department|\[Email|\{\{run|\[@|MS-2026|10\.1000\/rmd|undefined|\[object|Powered by|Status: |SUBMISSION BLOCKED|SHA-256/i);
    ok(!bad, "no placeholders, invented numbers or app wording in the files", bad ? bad[0] + " in " + all.slice(Math.max(0, bad.index - 60), bad.index + 60) : "");
    ok(/A Sharma/.test(docs["1-manuscript.docx"]) && /A Sharma/.test(docs["3-title-page.docx"]) && /asharma@example\.org/.test(docs["4-cover-letter.docx"]), "the doctor's own names are used");
    ok((REVIEW ? /published reports only/ : /IEC\/GMCH\/2026\/118/).test(docs["5-statements.docx"]), "the ethics line in the statements is the real one", docs["5-statements.docx"].slice(0, 400));
    if (!CASE) for (const cell of REVIEW ? pooledRR() : THESIS ? ["16 of 60"] : expectedCells(data.rows)) ok(docs["1-manuscript.docx"].includes(cell), "the Word file has the recounted figure " + cell);
    if (kind === "trial") ok(/CTRI\/2026\/03\/012345/.test(docs["4-cover-letter.docx"]), "the trial number is in the cover letter");
    ok(files["2-manuscript.pdf"].subarray(0, 5).toString() === "%PDF-", "the PDF opens as a PDF");
  }

  did(await r.tap('[data-rmd="submit-paper"]'), "records the upload to the journal");
  await r.sleep(1500);
  ok(/Manuscript number: not recorded/.test(await body()), "no manuscript number is made up", (await body()).slice(-500));
  ok(!/MS-2026|10\.1000\/rmd/.test(await body()), "no DOI is made up");

  // Phase 1 U2: from the first step, the Next (or Fix) button is always there and ends at Submit.
  const step = () => r.ev("(function(){var b=document.querySelector('#rmdStepBanner');if(!b)return null;var t=b.querySelector('.rmd-step-text').innerText,m=/Step (\\d+) of (\\d+)/.exec(t),n=b.querySelector('.rmd-step-next');return m?{at:+m[1],of:+m[2],next:n?n.innerText:'',to:n?n.getAttribute('data-help-fallback'):''}:null})()");
  await r.go(await r.ev("SMD_RESEARCH.journeyFor(SMD_RESEARCH.store.getActiveProject())[0]"));
  await r.until("!!document.querySelector('#rmdStepBanner')");
  const trail = [];
  for (let s = await step(); s && trail.length < 25; s = await step()) {
    trail.push(s.at + "/" + s.of + " " + s.next);
    if (s.at === s.of || !s.to) break;
    await r.go(s.to);
  }
  const last = (trail[trail.length - 1] || "").split(" ")[0].split("/");
  ok(trail.length > 3 && last[0] === last[1] && trail.length === +last[1] && trail.slice(0, -1).every((t) => / (Next|Fix): /.test(t)), "the Next button leads from the first step to the last", trail.join(" | "));
} catch (e) {
  ok(false, "walk finished", e.stack.slice(0, 500));
}
await r.shot("last");
ok(!r.pageErrors.length, "no script errors", r.pageErrors[0]);
// Phase 1 U4: no phone number, Aadhaar-shaped number or master chart row in any request.
const LEAK = /(^|[^\d.])([6-9]\d{9}|\d{12})(?![\d.])|\bP\d{1,2}"?\s*,\s*"?\d{2}\b/;
// Percent codes are read as text; 911280405587 is this app's own public Firebase number.
const plainReq = (s) => s.replace(/%25/g, "%").replace(/%([0-7][0-9a-f])/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\b911280405587\b|[0-9a-f]{32,}|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, "");   // random ids: a UUID can end in 12 digits
ok(["P7,37,Pathway", "P7%2C37", '["P12","41"]', "tel=9876543210", "id%3A123412341234"].every((t) => LEAK.test(plainReq(t))), "the scan catches a planted patient row");
for (const a of r.sent) a.req = plainReq(a.req);
const leak = r.sent.find((a) => LEAK.test(a.req));
ok(r.sent.length > 20 && !leak, "no patient row or phone number in any of " + r.sent.length + " requests", leak ? "matched " + JSON.stringify(leak.req.slice(Math.max(0, leak.req.search(LEAK) - 60), leak.req.search(LEAK) + 60)) + " in " + leak.method + " " + leak.path.slice(0, 160) : "");
const five = r.api.filter((a) => a.status >= 500);
ok(!five.length, "no server failures", five.length ? five[0].path + " " + five[0].res.slice(0, 300) : "");
r.close();
console.log(fail.length ? `\n${kind}: ${fail.length} FAILED` : `\n${kind}: ALL PASSED`);
process.exit(fail.length ? 1 : 0);
