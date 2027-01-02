// Every table was broken and most headings lost on the phone (found 2026-12-17 on 100 test chats).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), G = require("../kb/ai/maik-grounding.js"), LEX = require("../drug-lexicon.js");
const P = [{ text: "Scrub typhus: eschar at the mite bite site confirms the diagnosis. Atropine 2 mg IV first." }];
const run = (a) => G.groundAnswer(a, P, "scrub typhus", { allowGeneral: true, lexicon: LEX });

test("headings and tables survive the claim check", () => {
  const g = run("## Differentiating features\n\n| Condition | Separating feature |\n|---|---|\n| **Scrub typhus** | Eschar at the mite bite site |\n| **RMSF** | Zebrafish swim upstream near rivers |\n\n## If there is no response\n- Eschar at the mite bite site.");
  assert.match(g.text, /^## Differentiating features\n\n\| Condition \| Separating feature \|\n\|---\|---\|\n\| \*\*Scrub typhus\*\* \| Eschar at the mite bite site \[1\] \|\n\n## If there is no response\n- Eschar/);
  assert.equal(g.general, "- **RMSF**: Zebrafish swim upstream near rivers");
});

test("a heading or table with nothing left under it goes, a parent heading stays", () => {
  const g = run("## Drug treatment\n- Zebrafish swim upstream near rivers.\n\n## Table\n| A | B |\n|---|---|\n| Q | Penguins juggle porcelain saucers |\n\n## Diagnosis\n### Signs\n- Eschar at the mite bite site.\n\n## Monitoring\n\nVerify against local protocol.");
  assert.equal(g.text, "## Diagnosis\n### Signs\n- Eschar at the mite bite site. [1]\n\nVerify against local protocol.");
});

test("a wrong dose inside a table row or a heading is still caught", () => {
  const g = run("## Doses\n| Drug | Dose |\n|---|---|\n| Atropine | 20 mg IV |\n| Atropine | 2 mg IV |\n\n## Atropine 50 mg\n- Eschar at the mite bite site.");
  assert.doesNotMatch(g.text + g.general, /20 mg|50 mg/); assert.match(g.text, /\| Atropine \| 2 mg IV \[1\] \|/);
});
