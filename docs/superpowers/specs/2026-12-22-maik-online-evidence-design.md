# MaiK online: answers that rest on papers it has read

Owner goal (2026-12-22, `vault/handoff/2026-12-22-maik-online-close-gap.md`): close the gap with OpenEvidence for cloud MaiK. All four parts, one PR per part, flags OFF, owner merges.

## What was already there (checked in code, 2026-12-22)

- Normal answers: numbered sources, source sheet with passages, sentence and dose check (`maik-proof.js`, `functions/_maik_proof.js`, FreeCheck). ON by default. Sources are our Knowledge Base only.
- Evidence Review (`/api/ai/research`, mode `evidence-review`, 2 a day): the model receives the title, journal and publication type of up to 6 PubMed papers. No abstract. The app shows plain `[n]` text and a list of links, not the source sheet.
- Normal answers never search PubMed. "Search latest evidence" is a manual tap.

## Goals

1. Every citation in an Evidence Review points at text the model was given, and the doctor can open that text.
2. Every dose and number is checked against that text. One that is absent is marked.
3. Better papers: about 20 candidates, ranked by title and abstract, PubMed plus Europe PMC.
4. A before and after score.

Not goals: on-device MaiK, new paid APIs, whole-paper storage, changing `/evidence`.
A failure even if it works: a citation on a claim the paper does not make.

## Approaches

- **A. Extend the existing proof module and sheet (chosen).** Papers become sources that carry their own passages. One citation UI in the app.
- B. A separate citation UI for Evidence Review. Two sheets to maintain, two looks.
- C. Ask the model to return quotes as JSON. Costs output tokens, breaks streaming later, and a model can misquote.

## PRs

| PR | Content |
|---|---|
| 1 | Abstracts for the current 6 papers reach the model; Evidence Review uses the source sheet with passages and a PubMed link |
| 2 | Claim check: doses without a named drug, percentages, ratios and table rows |
| 3 | 20 candidates, Europe PMC, free lexical rerank, query relaxation; retrieval callable by normal answers behind its own flag |
| 4 | Benchmark results before and after, run twice |

## Constraints

- Client flag `smd_maik_evproof` (default OFF) sends `evproof: 1`; env `MAIK_EVPROOF = "0"` is the server kill switch. Without the field the response is byte-for-byte what it is today.
- Old apps call the same server: only add response fields.
- New cache prefix. Cached and returned text is limited to passages that support a sentence, never whole abstracts (`functions/_pubmed.js` copyright note).
- If abstracts fail to load, fall back to today's titles and claim no support.
- App files are ES5. Paid benchmark runs need the owner's yes on cost first.
