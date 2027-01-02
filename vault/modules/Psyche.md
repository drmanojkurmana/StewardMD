# Psychē (Psychiatry)

- Specialty-engine host like Neûron: `psyche.js` (host), `psyche-loader.js` (only file at boot), `psyche-ui.js` (shared parts, `host._p`), `psyche-core.js` (all rules, no DOM), `psyche.css`. Data in `psyche/`. There is no models folder.
- Tabs, by the engine's saved ids: `bedside` = Duty, `clinic` = Clinic, `tests` = Tests, then Learn and Quiz. The order comes from `tabOrder` in the host config, which `specialty-learn.js` reads. The first open lands on Duty.
- Shown to every doctor since 2026-12-26 (owner: "Show and send"), after a day hidden: `PUBLIC = true` in `psyche-loader.js`. To hide it on one phone: `smd_psyche="0"` or `?psyche=0`. The owner, Dr Manoj Kumar Kurmana (MD Internal Medicine), said on 2026-12-26 that they had checked the cards, so the content is marked `reviewed` and the draft labels are gone. No psychiatrist has signed it off. The PrepNucleus questions keep their own status. Both levels are free.
- Duty (`psyche-duty.js`, `psyche/duty.json`): agitated patient, observation clocks, Mental Healthcare Act 2017 deadlines, 12 ward calls, safety plan, lorazepam challenge.
- Clinic (`psyche-clinic.js`, `psyche/clinic.json`): a short patient list with blood test and depot dates, clozapine by region, lithium, switch planner, phone note, follow-up scores. The list is encrypted on the phone, per account, and is never sent. Labels never go in a notification.
- Clozapine: India's schedule and cut-offs are the Indian product label's (Lozapin, April 2022): weekly for 18 weeks, then at least every 4 weeks; stop below ANC 1500 or WBC 3000. The Indian Psychiatric Society guideline (2025 update) gives no cut-offs and allows yearly counts later; the page says so. EU, UK and US schedules are separate. `kb/clinical-protocols/schizophrenia-and-first-psychosis.json` carries the same values (2026-12-28).
- Lithium: targets are the Indian Psychiatric Society bipolar guideline's (2025 update), table 5 for acute mania and the maintenance section. The same values are in `kb/clinical-protocols/bipolar-disorder-and-mania.json`.
- Tests (`psyche-tests.js`, `psyche-tasks.js`, `psyche-move.js`, `psyche/tests.json`): Big Five from the public domain IPIP statements, sentence openings, inkblots drawn by the phone, 12 tasks and 2 movement checks. They have no norms and no cut-offs, and a result is for the same person over time.
- Never add items, cards or norms from a licensed test (MMPI, Rorschach, WAIS, MoCA and the others in the guide). The guide names them only.
- Quiz: `psyche-mse.js` (22 mental state cases) and `psyche-bank.js` (PrepNucleus subject `psychiatry`, read through PrepNucleus). Run `node tools/psyche-build-mcq.mjs` when the bank version changes.
- Learn: 10 lessons. After a change run `node tools/tokos-learn-index.mjs psyche/learn`, then `git checkout docs/tokos/competency-coverage.md`, which that tool also rewrites.
- `psyche/reviews.json` holds the owner's check of the two lesson units and four content files. A psychiatrist's sign-off, if one is made, goes through Review Desk. After a content change, set that file back to `ai_drafted`.
- Tests: `test/psyche-*.test.mjs` and `test/run-psyche-ui.mjs` (GitHub Actions: Psyche UI).

See also [[Accessories]] (added 2026-12-27) for the Watch, AirPods, Pencil, camera and timeline tools that open from this module.
