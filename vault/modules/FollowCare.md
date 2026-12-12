---
tags: [module, clinical]
status: live
flag: smd_followcare (+ _actions) default ON, fails-closed
---
# FollowCare

Flagship **Hospital Recovery Intelligence** — post-discharge follow-up. Patients **never install the app**
(link-only: WhatsApp / portal). Multi-tenant. Phases 0–5 + Doctor Action Center all live on `main`.

## Key files
- `functions/_followcare_dispatch.js` + `functions/api/followcare` — pathways, portal, comms
- 26-pathway **deterministic DiagnosisMapper** (NO LLM) + auto multilingual detection
- Doctor Action Center: 10 actions, AI-approve drafts, encrypted `fc_comms` log + audit, portal inbox, R2 photos

## Hard rules (safety)
- NEVER change prescriptions, diagnose definitively, stop medicines, or replace the treating doctor.
- DiagnosisMapper is deterministic (no LLM). Generic pathway must NEVER block enrollment.
- No PHI in URLs / SMS / logs.
- Retention **7 days** post-recovery (DPDP §8(7)) — `FOLLOWCARE_RETENTION_DAYS`.

## Owner TODO
clinician sign-off on thresholds · reviewed non-en/hi/te translations · bind `FOLLOWCARE_R2` for photos · rotate exposed creds · BSP for WhatsApp scale.

## UI/UX floor (2026-08-27, ui-ux-pro-max pass)
Pinned by `test/followcare-ux.test.mjs` because each of these is invisible until the person it
affects hits it. Four real findings in the doctor-facing overlay (`followcare.js` `css()`):
- **`.fc-x` close button was 34x34**, under the 44x44 touch minimum, on the most-tapped control of a
  one-handed ward-round surface. Now 44x44.
- **Exactly ONE `:focus` rule existed** in 1033 lines, and these are restyled buttons/divs so the
  browser default does not survive. Added `:focus-visible` rings, inverted on the teal `.fc-hd`
  (a teal ring on a teal header is invisible) and re-coloured for dark.
- **Reduced motion never reached the CSS.** The `_RM` guard only covers the motion.dev helpers, while
  UI v2 adds transitions/`:active` transforms and the MAiTRI hero runs `.mai-aura` + `.mai-dot` as
  `infinite`. Unstoppable continuous motion on a clinical dashboard is a vestibular trigger.
- **`.fc-soon` had no dark rule** - a light amber pill (#ffe9c7) glowing as the brightest thing on a
  dark screen while marking the LEAST important item.
- `ESC.red.icon` now carries **U+FE0E** (text presentation): iOS renders a bare U+26A0 as the colour
  emoji, inside a red-styled clinical badge.

## Quiet Intelligence UI (September 2026)

FollowCare and MAiTRI use one restrained, full-height workspace with compact phone chrome, a clear
recovery overview, accessible patient-row buttons and responsive metric cards. The design removes the
old glowing AI-console treatment while preserving explicit urgency labels and all clinical status
colours. MAiTRI retains the existing `maitri-logo.png` and the official `maitri-wordmark.png`, including
“Medical Adaptive Intelligence for Treatment & Recovery Integration.” Voice settings, enrollment,
patient detail navigation and escalation actions are unchanged.

The FollowCare shell now locks page overscroll while open. Header chrome stays fixed and only the
workspace body scrolls, so the interface continues to fill the phone screen without exposing the app beneath it.

Browser verification: `FC_SHOTS=/tmp/stewardmd-followcare-quiet node test/run-followcare-quiet-ui.mjs`.

**Left alone deliberately:** the escalation glyphs (● ○ ✓) are not an accessibility bug - every level
ships a text `label` alongside colour, which is the rule the ui-ux-pro-max set flags hardest. The
generic dark-slate palette the tool proposed was NOT adopted; FollowCare keeps StewardMD's teal
tokens, because consistency with the rest of the app outranks a standalone-pretty module.

## Hospital membership (security fix 2026-12-12, ships ON, no flag)

A signed-in uid could previously bind itself to ANY hospital id (`setDoctorHospital`) and then read/rewrite
that hospital's voice + ambulance settings. Now a uid may bind only when it is (a) the hospital's
owner/admin, (b) a member an owner/admin granted, or (c) creating a NEW hospital id (becomes owner).
Settings reads need any membership; settings writes need owner/admin. Platform owners (adminAuth) bypass.

- Records: `fc_hospitals/{id}` gains `ownerUid` + `claimedMs`; `fc_hospital_members/{id}__{uid}` holds
  `{ role: owner|admin|member, grantedBy, createdMs, active }`. Claim writes are precondition-guarded.
- Grant: `POST /api/followcare/hospital-members {hospitalId, memberUid, role}` — owner grants member/admin,
  admin grants member only, member grants nobody; the owner can never be demoted via a grant.
- **One-time backfill (legacy hospitals):** on first touch after deploy (bind, settings read/write, grant),
  an unclaimed hospital is claimed from pre-existing records. Earliest activity per doctor =
  min(`fc_doctors.updatedMs`, earliest `fc_episodes.createdMs`); that doctor becomes **owner**, every other
  pre-existing binder/episode doctor becomes **member** (keeps enrolling + reading settings; owner can
  promote). A uid with no pre-existing record gets 403 until granted. Caps: 500 bound doctors + 500
  episodes scanned per claim; volumes beyond that need a platform-owner grant cleanup.
- Enforcement seam: `functions/_followcare.js` (`hospitalRole`, `resolveHospitalRole`, `setDoctorHospital`,
  `grantHospitalMembership`, `canReadHospital`, `canWriteHospitalSettings`) + routes in
  `functions/api/followcare/[[path]].js` (POST /hospital 403, GET/POST /voice/settings role checks).
  `setHospitalSettings` itself stays an internal write only the routes (and service-token test harness) call.
- Tests: `test/followcare-hospital-membership.test.mjs` (service + route 403s, new hospital, invites,
  backfill, owner protection).
- Owner decisions still open: no UI for grants yet (API only); no member revoke endpoint (set `active:false`
  on the member doc server-side if ever needed); enroll still keys off the binding, so a removed member
  keeps enrolling until their binding is cleared (follow-up if revocation ships).

## Gotchas
- Fixed a live portal crash: Motion `spring()` in `pop()` escaped try/catch → "Connection problem" for unconfirmed non-English patients.
Deps: [[Infra]] (R2, WhatsApp) · [[Decisions]] (retention).

## iPad (2026-11-04)
On a tablet at 1000 px and wider `followcare.js` `splitBoard()` shows the last-loaded board beside the open patient
(no extra request). `followcare.html` carries the `smd-tablet` boot snippet and links `ipad-care.css`.
