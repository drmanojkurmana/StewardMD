---

> **Mobile app only. Never call it a web app** (see CLAUDE.md). `stewardmd.in` is the API host, not a product.
tags: [moc]
---
# StewardMD — Home

Clinician-only medical decision-support app. **Mobile-only** (Capacitor 8; iOS + Android render the
local `www/` bundle, calling `stewardmd.in/api/*`). Buildless PWA (ES5 IIFEs, `?v=goldNNN` cache-bust).

## Modules
### AI
- [[MaiK]] — the clinical AI assistant (3-tier: KB engine → Vertex router → Gemini)
- [[MaiK Effort Tiers]] — Low (Runware Luna) / Medium (Runware DeepSeek V4.1 Flash, 20 s Flash-Lite guard) / High (`gemini-3.8-flash`, subscribers only, 2/day cap) + real-cost metering (ships ON)
- [[FreeCheck]] — zero-cost pure-JS lexical reranker and answer grounding check on MaiK (ships ON, `smd_maik_freecheck` / `MAIK_FREECHECK`)
- [[MaiK Intent Firewall]] — clinician-only scope gate (allow-list)
- [[AI Control Center]] — usage engine: per-module caps, model switch, admin console
- [[Medical Knowledge Base]] — the KB / RAG brain + clinical content
- [[Clinical Protocols]] - the Knowledge Library "Protocols" tab: bedside protocols across every specialty (ai_drafted, pending review)
- [[Specialty Kits]] - 26 kits for every branch (O&G to Forensic): OPD Specialty tab + Home tile; WHO growth, ACOG dating, LA dose, burns, CKD, DAS28, MCCD, Labour Care Guide, order sets (ai_drafted, pending review)
- [[Antibiogram]] - validated Indian antibiograms (institutions, ICMR, NARS-Net, state networks, studies) by specimen and setting; pooled India/regions; sources census; own-hospital import; feeds the console and reasoning
- [[Clinical Documents]] - certificates, referral letter, consent forms (En/Te/Hi), handouts, MLC intimation, MCCD draft, I-PASS handover
- [[Review Desk]] - clinicians approve AI-drafted content and export decisions; weekly guideline source watch
- [[Clinical Bulletins]] - physician-signed practice updates on the disease reader; signing tab in the Review Desk (flag `smd_kb_bulletins`, default OFF)
- [[Colleagues]] - wave 2 (OFF until the owner turns it on): referrals and handovers between verified doctors, case rooms, a hospital's own kit version, kit history per patient
- [[OpenMed-Evaluation]] - which OpenMed PII/NER models fit StewardMD, and the India-ID redaction shipped from it
- [[Medical Core]] — the small ML decision layer under ICU/Ward. Phase 1 (deterministic: what
  changed, missing information) is BUILT behind `smd_medcore`, default OFF. There is no model, no
  dataset and no approved outcome; read the note before assuming otherwise.

### Clinical modules
- [[Scan-Meds and Drug Index]] — prescription/med scan, drug DB, interactions
- [[Public Drug Data]] — NPPA DPCO 2013 Schedule I ceiling prices & CDSCO approvals alongside the drug DB (ships ON)
- [[Dose Calculator]] — dose for a patient (weight, kidney, liver) from our monographs; flag `smd_dose_calc` default ON
- [[Neonatal]] - NICU layer: baby record + dosing bands, prep, infusions, fluids/GIR, growth, bilirubin, scores, reference values, procedures, TDM; flag `smd_neo` default ON (Beta); every number quoted, ai_drafted
- [[Adult Normal Values]] - adult lab reference ranges (ABIM 2026 + RCPA harmonised), a source per row, review pending; MaiK value questions ground on it
- [[RxChoice]] — same prescribed therapy, four price choices over the same drug DB
- [[Personal Clinic]] — on-device EMR (AES-256-GCM at rest, PBKDF2 verifier, encrypted `.smdbak` backups, flag `smd_personal_clinic` default ON)
- [[ICU]] — the ICU flagship workstation
- [[FollowCare]] — post-discharge recovery intelligence
- [[KardiQ X]] — ECG interpretation + unified Learn (ECG atlas, echo lessons, cases, ProbeLab, AngioLAB, MCQs)
- [[Kardia]] — echo and ECG trainer on the Specialty Engine (opened from KardiQ X Learn and `stewardmd://kardia/*` deep links; separate Home tile merged into KardiQ X on 2026-12-09); flag `smd_kardia` default ON
- [[RadioAnatome]] — cross-sectional CT/MRI atlas · [[RadioAnatome 3D]] — BodyParts3D 3D layer on the same ontology · [[AnatoMotion]] — muscles in real 3D motion (upper limb)
- [[ThoreX]] — chest X-ray support
- [[FundX]] — smartphone fundus/retinal imaging
- [[Image Library]] — one central bank of every captioned image in the app (flag `smd_imglib`, default ON); opened from the Knowledge Library, PrepNucleus and Ophthalmós Learn
- [[Redrawn Figures]] — 1,570 redrawn textbook figures across Image Library, MaiK HybridRAG, CliniX and PrepNucleus (flag `smd_redraw_figs`, default OFF)
- [[Text Highlights]] - highlight and bold text while reading, in PrepNucleus Learn and the KB disease reader (flag `smd_hl`, default ON)
- [[Ophthalmós]] — eye-imaging clinic trainer (OCT, disc, DR grading, ROP, case conference); flag
  `smd_ophthalmos` default ON (kill switch "0"): clinics, 3,035-question bank, notes, retinoscopy and neuro simulators, calculators; images on R2; content ai_drafted pending sign-off
- [[Psyche]]: Psychiatry on duty, clinic medicines, tests and lessons; flag `smd_psyche` default ON, free; content checked by the owner 2026-12-26, no psychiatrist sign-off
- [[Osteon]]: Orthopaedics on duty, fracture cards with limits, follow-up dates, theatre tools, lessons; flag `smd_osteon` default ON, free; content ai_drafted pending orthopaedic review
- [[Otós]]: Ear, Nose and Throat with Hearing, Vertigo, Ear and Scope labs; flag `smd_otos` default ON, free; content ai_drafted pending ENT review
- [[Tokós]]: OBGYN CTG reading trainer (12 real CTU-UHB traces, FIGO checklist, calipers); flag `smd_tokos` default OFF; content ai_drafted pending obstetrician review
- [[Accessories]]: Bedside tools with the Watch, AirPods, Pencil, camera and screen (47 items, 18 flags); native parts wait for the Mac
- [[Endoscopy Lab]]: drawn OGD and colonoscopy simulator (steer, photo set, Forrest, LA, Paris, Boston); flag `smd_endolab` default ON; content ai_drafted
- [[PrepNucleus]]: exam question bank (NEET-PG / INI-CET, NEET-SS, USMLE), about 1,750 modules, FSRS; flag `smd_prep` default OFF
- [[Study Studio]] (shown as **NoteBook** since 2026-11-27): PDF library, notebooks, viewer and pen inside PrepNucleus; flag `smd_study` default ON, needs `smd_prep`
- [[CliniX]] — clinical learning + bedside skills for medical students (flag OFF, content pending R1)
- [[SURGX]] — SURGˣ Surgical Intelligence: notes, protocols, procedures, evidence, cases (flag ON for testers, content pending R1)
- [[WardSynQ]] — the Clinical OS built inside this repo: canonical clinical model, event bus, safety
  engine, and 16 hazards under an executable safety case. All three flags default OFF. **Nothing in
  it is clinically approved** — read the module note's status taxonomy before quoting any of it.

### Medical education
- [[NMC Logbook]] — the PG digital logbook required by PGMER-2023 5.2(v)-(vi): weekly e-logbook,
  monthly guide authentication, faculty verification, department oversight. **PG only** — UG/CBME
  deliberately not built. Every regulatory claim traces to `NMC_PG_LOGBOOK_REQUIREMENTS.md`.
- [[CME]] — CME/CPD credit tracker toward State Medical Council renewal (flag `smd_cme`, default OFF; device-local AES-GCM store, encrypted certificate attachments, council table `ai_drafted` pending clinician review).

### Interop & compliance
- [[ABDM]] — national health-data exchange (ABHA, HIP/HIU, consent); read the V3 reconciliation first

## Cross-cutting
- [[Iso Figures]] - working isometric equipment figures (circle system, vaporizer, capnography line, syringe pump,
  BP cuff, chest drain, retinoscope) drawn at build time with the MIT Anatomy kit; flag `smd_iso` (default ON)
- [[Lazy Boot]] - on-demand module script loading at launch (`lazy-boot.js`, 39 module groups / 241 scripts); flag `smd_lazy_boot` (default OFF until owner phone verification)
- [[Settings]] — grouped settings, search, model disclosures and Display return flow; presentation flag `smd_settings_redesign` defaults ON.
- [[WhatsApp Share]] - send Rx, follow-up/diet sheets, and clinical documents via WhatsApp (Capacitor Share or `+91` `wa.me`, de-identified for colleagues, flag `smd_wa_share` default OFF).
- [[OTA Updates]] — push-to-devices update system, self-hosted (Cloudflare R2 + admin console).
  PHASE 1 (server-only) built 2026-08-22; a rebuild of a system torn down once before — read it
  before touching this.
- [[Bug Reports]] - ONE Help & Support centre: shake to report bugs, questions, feedback; live chat with the team; solved expire in 30 days
- [[StewardMD ID]] — the universal per-user SMD-XXXXXX handle (units, referrals, entitlements)
- [[One Sign-In]] — `SMD_SSO`: one sign-in for every module, one door per module, subscriptions switch (`MODULE_SUBSCRIPTIONS_LIVE`)
- [[Referral]] — two-sided colleague invites (30 days Pro / PrepNucleus Pro after phone + clinician verification; flag `smd_referral2` default OFF)
- [[Push]] — APNs/FCM. Read the "one thing to understand" first: the server can see no further
  than Apple, so "sent but nothing arrived" is the normal shape of a DEVICE-side failure.
- [[Refined Look]] — "Refined clinical" skin for INNER screens only (never the home page). `smd_refined=0` turns it off.
- [[Premium Motion]] — iOS-like layer: draggable sheets + depth, shared-element transitions, large
- [[Liquid Header]] - melting header: the dark summary card melts (SVG goo) as the list sheet rises; title and day strip morph into a pinned bar. PrepNucleus home first.
  titles, pull to refresh, picker haptics, skeletons, long-press previews, Live Activities; round 2: swipe
  actions, tab-bar hide + status-tap, A-Z scrubber, keyboard-aware, Undo cards, blur-up, launch morph, sounds. One kill switch each.
- [[Today in Medical History]] - the home Pro banner flips to today's event and back every 5 s; tap for the day's sheet. Flag `smd_today_history` (default on)
- [[Dynamic Notifications]] — every in-app notification (toast, foreground push, local) as a
  Dynamic Island card. Flag `smd_dyn_notify` (default on).
- [[Digest]] — twice-daily opt-in morning rounds (07:30) and night-duty (20:00) local reminder and Today Digest sheet (counts only, PHI-free). Flag `smd_digest` (default OFF).
- [[Widgets]] — iOS home-screen and Lock Screen widgets. Ask MaiK ships three surfaces the
  owner picks in Edit Widget; read the `topCritical` contract gotcha before touching the parser.
- [[Role-Tiers]] - PROPOSED role-based plans (UG Student to Clinician Pro, WardSynQ): who gets what, devices, audit bugs, owner decisions
- [[iOS IAP]] — StoreKit 2 purchase bridge (`IapPlugin.swift`, `iap.js`, `functions/_iap.js`): server-verified before `finishTransaction`, unfinished recovery, consumable endpoint
- [[Public Reference Pages]] - crawlable SEO teaser pages (`/ref/calculators/*`, `/ref/drugs/*`, `/ref/antibiogram/*`) behind `SEO_PAGES_ON="1"`, default OFF
- [[Mail]] - owner-only in-app inbox for hello@maiknowledge.com via the Mailflare API (flag `smd_mail`, owners only; needs `MAILFLARE_URL` + `MAILFLARE_API_KEY`)
- [[Email and Lifecycle]] — every email the app sends (one premium template), unsubscribe, the promo series, phone OTP
- [[Infra]] — Cloudflare, Firebase, signing, hosting
- [[Decisions]] — architectural decision log
- [[Flags]] — every feature flag: what is ON, what is OFF, and WHY (incl. the four that must never ship on)
- [[Roadmap]] — pending / deferred work
- **Handoffs** — session-spanning records, in `vault/handoff/`. Read the most recent before
  picking up a thread; they carry the open items and the temporary production values that must be
  reverted. Latest: `2026-08-25-three-days-maik-opd-quotas.md` (MaiK latency/streaming, OPD,
  quota + guest-identity fixes).

## The shape of the thing
The [[Medical Knowledge Base]] hierarchy (Harrison = disease reference → ICMR → guidelines → hospital
overlay) is a linked graph — Obsidian's model mirrors the app's clinical model. See [[Decisions]].
