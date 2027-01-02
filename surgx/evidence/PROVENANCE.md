# SURGX procedure steps — provenance audit (2026-12-25)

Owner question: the surgery models have steps but no source — which book was used?
How did Claude make them?

## What the repo evidence shows

- **140 procedures** in `surgx/manifest.json`, every one `review.status: "ai_drafted"`,
  reviewer and date blank. No procedure is surgeon-reviewed yet.
- **No operative textbook is named anywhere** in the SURGX code or content
  (searched: Bailey, Schwartz, Sabiston — zero hits under `surgx/`).
- What each procedure *does* carry is `sources[]`: guideline evidence for
  indications/management (NICE ×47, EAU, WSES, ASCRS, ERAS…; 182 distinct orgs).
  `accessed` dates cluster on 2026-11-04 (300 sources), 2026-11-21 (67),
  2026-11-05 (19), 2026-08-24 (8) — bulk-authored, not one-by-one reading.
- Steps live as shared atoms in 20 step packs (`surgx/steps/*.json`) plus
  procedure-local `steps_local`. Step objects carry title/why/how/pitfalls/
  structuresAtRisk and `review: ai_drafted` — no source field.
- Git history: SURGX MVP committed 2026-08-23/24 by Claude; appendicectomy
  step pictures/videos added 2026-11-20 (Gemini images, YouTube clips).
  Wording is original synthesis in a consistent house voice, not copied
  textbook text — no distinctive verbatim passages from any atlas were found.

## Conclusion (confidence: high)

Claude authored the steps from its own knowledge of standard operative
technique and attached guideline sources for the surrounding chapters.
**No book was used as the source, so none can honestly be cited as the origin.**

## What was added instead (2026-12-25)

Every procedure now resolves an **operative reference** — the standard textbook
for its system (e.g. Bailey & Love 28th + Fischer's Mastery of Surgery 7th for
general surgery, Campbell-Walsh-Wein 13th for urology, Youmans for
neurosurgery, Campbell's Operative Orthopaedics, Scott-Brown for ENT,
Rutherford for vascular, Te Linde / Williams for ob-gyn) — shown at the top of
the Steps tab with the provenance note: original synthesis, AI-drafted, not
copied from the book named, verify technique against it.

A procedure can override with `operativeReference: {title, edition, chapter,
verified: true}` once a surgeon reviewer has checked it against that chapter.
Until then `verified` stays false for all 140 — that list is the review queue.

## Medical-accuracy spot checks

Steps sampled (appendicectomy, laparoscopic cholecystectomy) match standard
technique: taeniae-convergence base identification, mesoappendix division
base-to-tip, Critical View of Safety / Rouvière's sulcus landmarks. No
discrepancy found in the sample; this is not a substitute for the
surgeon review all 140 still need.
