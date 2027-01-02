# First-run onboarding v2: six steps to the paywall (PROPOSAL, 2026-12-03)

Status: design only. Nothing built. Flag `smd_onboard_v2`, default OFF.
Owner decisions 2026-12-04: purge stays and registration is required (0.1); role-based paywall preselect approved
for test arm B only (amends 2026-09-18 only if B wins); exam users are sold the separate PrepNucleus price (7.1);
testimonials use initials until legal review (5).

**Build (2026-12-04):** built. **ON by default** (owner, 2026-12-04: "turn on by default"): split defaults to 100, start to 2026-12-04, so only accounts created from then see it. Kill switch: Pages env `ONBOARD_V2_SPLIT=0`. Earlier text below says OFF; superseded. Files: `onboard-v2.js`, `functions/_onboard_v2.js`, `functions/api/onboarding/[[path]].js`,
`pro-paywall.js` (onboarding options), `functions/_analytics.js` (ob2 events + dimensions), hooks in `onboarding.js`,
`antibiogram-v2.js`, `profile-setup.js`. Turn on: set `ONBOARD_V2_START` (epoch ms) and `ONBOARD_V2_SPLIT` (e.g. 50) on Pages,
ship the app build. Built differently from this spec, on purpose: no allowance numbers in Step 5 (the server sends none);
"Start here" features shown in the preview, not pinned to home; default antibiogram is the REGION pooled scope; alerts card
lists only Clinical Bulletins and the study reminder (no specialty guideline stream exists) and no frequency line; the
study plan shows days to go and 30 minutes a day (prep-plan.js plans by minutes, not card counts); exam users see a
plan-only Step 5 until PrepNucleus Pro is enforced. Not built: state-count job, cohort job, push cap. See [[Decisions]].

**Persona onboarding (2026-12-04):** the first screen now asks who they are (role, then specialty), and the story,
demo, toolkit and Pro screen follow that persona. Files: `onboard-persona.js` (map), `onboard-demos.js` (7 demos),
`onboard-story.js` (`p_<family>` tracks, shapes eye, scalpel, clipboard, lungs, ctg, baby, cap), steps 10 to 12 in
`onboard-v2.js`. Off: `smd_ob2_persona = "0"`. See [[Decisions]] "Persona onboarding".

**Welcome screen (2026-12-15):** full-screen welcome before "Who are you?" for signed-out users (step 9 in
`onboard-v2.js` runPre, after the brand logo intro). File `welcome-hero.js` (`window.SMD_WELCOME`): teal gradient to warm
sand, floating 3D antibiotic capsule with the StewardMD mark, ring of "CLINICAL DECISION SUPPORT" text spinning in 3D
around it (CSS keyframes, transform/opacity only), dots + white arrow pill, Skip top right (= finishPre("signin")). The
glass Sign in pill hides on this screen only. Reduced motion: still ring, no float. Off: `smd_welcome_hero = "0"`
(or `?wh=0`), default ON. Showcase page: `design/welcome-showcase/` (`npm run welcome:showcase`). Events
ob2_welcome_view/next/skip. See [[Decisions]] "Welcome screen".

Goal: 2x free-to-paid conversion within 14 days of install among phone-verified accounts, without breaking
the guardrails in section 9. This is a target, not a forecast.

---

## 0. Read first: where the brief and the code disagree today

Checked against the code on 2026-12-03. Each one changes copy or logic below; the owner must settle 0.1 before
the flow ships.

| # | Brief says | Code says | What this design does |
|---|---|---|---|
| 0.1 | "Their data is never deleted." "Skipping is never punished." | `functions/_lifecycle.js` `decidePurge()` spares `verified`, `traineeVerified`, active `provUntil`, paying and `verifiedAt`, but NOT `phoneVerifiedAt`. With `UNVERIFIED_PURGE_ON` + `UNVERIFIED_PURGE_HARD_DELETE` default ON, a phone-verified account that never verifies a registration is warned on day 5 and deleted after the purge window. | **Resolved (owner, 2026-12-04):** a verified NMC/SMC registration is the basic requirement to keep using the app; the purge stays as coded. The free week still starts from phone OR registration verification. So the brief's "data is never deleted" holds only for verified accounts, and every "saved / stays free" line below uses the `[PURGE-ON]` wording permanently. |
| 0.2 | "Verifying an NMC/SMC registration grants the free Pro week." | 2026-09-27 `TRIAL_NEEDS_VERIFY`: the week starts at whichever came FIRST, phone OTP or registration. The target cohort is phone-verified, so many are already inside the week when onboarding opens. | Step 3 and Step 5 read the week state from `/api/billing/status` and never promise a week that is already running, used (`trialDenied` / `reason:"trial-used"`) or unavailable. |
| 0.3 | Free tier = on-device MaiK; cloud MaiK and imaging reads are paid. | [[Role-Tiers]] section 10: Free (phone-verified) gets 10,000 MaiK Tokens (about 125 cloud answers) and 5 imaging reads a month. | The "Free / Pro" split renders quantities from the server matrix. Where Free has a small allowance it says "125 a month free, about 900 with Pro", never "only with Pro". |
| 0.4 | Paywall shows tiers; preselect by role. | `pro-paywall.js` line 38 to 43: three cards (Pro / Physician / Physician Pro), Physician preselected, Trainee and Co-Resident behind "I'm a student or resident". | Step 6 adds a `preselect` + `cards` option, used only in arm B. Students never land on a sheet that hides their tier. |
| 0.5 | Restore purchases on iOS and Android. | `pro-paywall.js` line 367 renders "Restore purchases" only when `iosNativeIap()`. | Add the Android button (Play Billing `queryPurchasesAsync` re-sync). Assumption A7. |
| 0.6 | Annual card shows a per-day figure. | Cards lead with the per-day line. App Store Review 3.1.2(a) wants the billed amount to be the most prominent price. | In this flow the billed amount is the largest price text; the per-day figure is secondary. Recommended for the current paywall too. |
| 0.7 | Per-user funnel and 14-day conversion. | `/api/analytics` counts allow-listed event NAMES only, daily rollups, no per-user detail, no properties. | Section 8 adds allow-listed names plus a closed set of enumerated dimensions, and a server cohort job for conversion. |
| 0.8 | One onboarding. | Today a new user can meet up to five first-run surfaces: `onboarding.js` welcome role picker + tour (default ON), `onboard-story.js` (default OFF), `profile-setup.js` (asks phone, hospital, degree, speciality on every start until filled), `verify.js` gate (every open while unverified), and PrepNucleus `prep-plan.js` (4 screens). | Arm B replaces the welcome role picker, pre-fills `profile-setup.js`, suppresses the verify gate for the session the flow runs in, and hands exam answers to `prep-plan.js` so it does not ask again. The guided tour still runs after Step 6. |
| 0.9 | State antibiogram as default with a live sample. | `antibiogram-data.js`: 108 sources across 17 states (Delhi 37, J&K 11, UP 10, Kerala 10, MP 8, Maharashtra 6, AP 5, Telangana 2, Tamil Nadu 1 ...). Many states have none. | Sample falls back state, then region, then all-India pooled, and says which one it used. No figure below 30 isolates. |

---

## 1. Shared rules for every screen

**Layout grid.** 375pt minimum width, 16pt side gutters, content column max 560pt (iPad centres it). Top: safe area,
then a 4pt segmented progress bar (one segment per step that WILL show for this user, computed at entry), then a
44pt row with Back (left, from Step 2) and "Skip setup" (right, Steps 1 and 2 only). Bottom: a sticky action area
inside the bottom safe area holding at most one filled primary button (52pt high, full width) and one text button
under it. Everything tappable is at least 44 x 44pt. Primary actions sit in the bottom third (thumb zone).

**Type and themes.** System fonts (SF Pro / Roboto) through the existing tokens. All text scales with Dynamic Type
and Android font scale up to 200%; at the largest sizes chips wrap to one per row and the preview card scrolls
under the sticky bar rather than truncating. Light and dark from the existing `--primary #0F766E` token family;
no colour carries meaning alone (selected chips also get a check mark).

**Motion.** 200ms crossfade between steps; Reduced Motion = instant swap. Haptic tick on chip select through
`SMD_HAPTICS` (already used by `onboard-story.js`).

**Copy rules.** Doctor to doctor, plain. "₹" (owner, 2026-12-04) with Indian digit grouping (`fmtIN`). No em-dash, no emoji, no hype
words. Never "trial" for free features. Never "web". Clinician-only stated on Step 1.

**Feature budget.** At most 3 capabilities are named as reasons to act before the paywall, picked by the job in
Step 1 (table in 1.1). The same 3 are the pinned tiles in Step 2, the Pro column in Step 5 and the benefit lines
in Step 6. The one-sentence "stays free" reassurance in Step 5 names categories, not features, and is not counted
(assumption A12).

**No PHI anywhere.** No field in this flow asks about a patient. Free text is not offered except the "Something
else" option, which stores the option ID only, never typed text.

### 1.1 Feature budget per job (F = free, P = paid)

| Job ID | Job label | Feature 1 | Feature 2 | Feature 3 |
|---|---|---|---|---|
| `abx` | Pick the right antibiotic with local resistance data | <State> antibiogram (F) | Bedside protocols (F) | MaiK cloud answers (P, allowance) |
| `dose` | Dose safely at the bedside | Dose calculators and drug database (F) | MaiK cloud answers (P) | Case sync across phone and iPad (P) |
| `read` | Get a second read on ECGs and X-rays | Imaging reads: ThoreX, KardiQ X (P, 5 a month free) | ECG atlas (F) | MaiK cloud answers (P) |
| `notes` | Write discharge summaries and OPD notes faster | MaiK Scribe (P) | Clinical Documents (P) | Case sync (P) |
| `opd` | Run my OPD faster | OPD Queue and EMR (P) | Prescription pad and RxChoice (P) | MaiK Scribe for OPD notes (P) |
| `docs` | Write prescriptions and certificates | Prescription pad and RxChoice (P) | Clinical Documents (P) | FollowCare (P) |
| `guide` | Keep up with guideline changes | Clinical Bulletins (F) | Bedside protocols (F) | MaiK cloud answers (P) |
| `logbook` | Keep my PG eLogbook up to date | NMC PG eLogbook (P) | Case sync (P) | MaiK cloud answers (P) |
| `exam` | Prepare for NEET-PG / INI-CET (or NEET-SS) | Daily spaced-repetition plan (F 10 cards a day, P full plan) | Question bank (F 50 a day) | MaiK explanations (P) |

Rx pad, Clinical Documents with a Reg. No., and the `docs` / `opd` jobs are never offered to students or interns
(prescribing needs full registration, `prescription.js`).

---

## 2. Step 1: Calibration

**Goal.** Learn who they are, the one job they want done, and what is blocking it, in under 20 seconds.
**Principle.** Self-generated reasons (self-persuasion): a goal the doctor states in their own terms carries more
weight than one we assert, and it lets every later screen talk about their job instead of our features.

### Layout (top to bottom)
1. Progress bar, segment 1 active. "Skip setup" text button top right.
2. Overline: "For registered doctors and medical students only."
3. Headline.
4. Q1: role chips, single select, 2-column wrap.
5. On role select, for resident / consultant / own clinic: an inline "Specialty" field (tap opens a searchable
   bottom sheet, list = `SMD_PROFILE_SETUP.SPECIALITIES`). Pre-filled if the profile already has one.
6. Q2 slides in under Q1 (progressive disclosure, same screen, auto-scrolls so the new question sits mid-screen):
   job chips, single select, one per row.
7. Q3 slides in: obstacle chips, single select, one per row.
8. Answer card (tinted card, no icon): one sentence that answers their job + obstacle.
9. Sticky primary: "Continue" (disabled until Q1 to Q3 are answered; the answer card shows first).

### Copy

Headline: **"Let's set StewardMD up for your work."**
Subhead: "Three quick questions. You can change any answer later in Profile."

Q1 label: "You are"
Chips: `MBBS student` · `Intern` · `PG resident` · `Consultant in a hospital` · `My own clinic or OPD`
Specialty field label: "Your specialty". Placeholder: "Choose specialty". Sheet title: "Specialty". Sheet search
placeholder: "Search, e.g. General Medicine". Empty search: "No match. Try a shorter word, or pick Other."

Q2 label: **"What do you most want StewardMD to handle?"**

| Role | Options (job IDs from 1.1) |
|---|---|
| MBBS student | Prepare for NEET-PG / INI-CET (`exam`) · Look up drugs and doses fast (`dose`) · Read ECGs and X-rays with more confidence (`read`) · Keep up with guideline changes (`guide`) |
| Intern | Dose safely at the bedside (`dose`) · Pick the right antibiotic with local resistance data (`abx`) · Prepare for NEET-PG / INI-CET (`exam`) · Get a second read on ECGs and X-rays (`read`) |
| PG resident | Pick the right antibiotic with local resistance data (`abx`) · Dose safely at the bedside (`dose`) · Write discharge summaries faster (`notes`) · Keep my PG eLogbook up to date (`logbook`) · Prepare for NEET-SS (`exam`) |
| Consultant | Pick the right antibiotic with local resistance data (`abx`) · Get a second read on ECGs and X-rays (`read`) · Write discharge summaries faster (`notes`) · Keep up with guideline changes (`guide`) |
| Own clinic | Run my OPD faster (`opd`) · Write prescriptions and certificates (`docs`) · Pick the right antibiotic with local resistance data (`abx`) · Get a second read on ECGs and X-rays (`read`) |

Every role also gets `Something else` (job ID `other`, maps to `guide`'s feature budget).

Q3 label: **"What is making that hard right now?"**
Options, filtered by job (show the 4 that fit, plus `Something else`):
`Lookups take too long` (`slow`) · `I want a second check before I act` (`check`) · `Paperwork eats my evenings`
(`paper`) · `Guidelines change faster than I can track` (`change`) · `My exam is close` (`examclose`, exam job only)

Answer card (one sentence; job x obstacle; fallback = job line):

| Job | Obstacle | Line |
|---|---|---|
| abx | check | "StewardMD puts your state's resistance pattern next to the guideline choice, so you can check an empiric pick against local data before you write it." |
| abx | slow | "Pick the syndrome and the setting, and you get the guideline choice with your state's susceptibility beside it, in two taps." |
| abx | change | "Protocols carry the guideline year they come from, and physician-signed Clinical Bulletins flag what changed." |
| dose | check | "Every dose shows the renal and weight adjustments with the working, so you can check it rather than trust it." |
| dose | slow | "Search the drug, enter weight and creatinine, and the adjusted dose comes back with its source." |
| read | check | "Upload the image and MaiK gives a structured read with what it is unsure of. Your read decides." |
| notes | paper | "Dictate on the ward and MaiK Scribe drafts the summary in your format. You edit and sign it." |
| opd | slow | "Queue, notes and prescription stay on one screen, so the next patient is one tap away." |
| docs | paper | "Certificates, consent and referral letters fill from your profile and registration. You check and sign." |
| guide | change | "Clinical Bulletins are signed by physicians and tell you what changed and where the source is." |
| logbook | paper | "Log a case in under a minute on the phone, in the NMC PGMER-2023 format your guide verifies." |
| exam | examclose | "You get a daily plan sized to the days left, with cards that come back just before you forget them." |
| exam | slow | "Short daily sessions, sized to your exam date, so revision fits between postings." |
| (any) | other | "We will set up the tools that fit your role. You can change them any time." |

Each line must be true of the shipping build for that role (assumption A10). No line promises speed in minutes or
any accuracy figure.

CTA: **"Continue"**. Secondary (top right): **"Skip setup"**.
"Skip setup" opens a small bottom sheet: title "Skip setup?", body "You can set this up later from Profile.
Nothing is lost.", buttons "Skip" / "Keep going". Skip does not change the purge rule; Step 3's disclosure still applies.
Microcopy under the chips (small): "We use these answers to set up your app. No patient data."
Error state: none possible offline (all local). If role is "MBBS student" and the server-held verified role is a
doctor (or the reverse), keep the declared answer for layout and add nothing; role-features.js already prefers the
verified role for gates.

### Data captured
`role` (`student|intern|resident|consultant|clinic`), `specialty` (ID), `job`, `pain`.
Reused: role picks Step 2 fields, Step 3 verification path, Step 4 matching, Step 6 tier preselect. Job picks the
feature budget (Steps 2, 5, 6) and the notification topics (Step 3). Pain picks the Step 5 tie-line and the Step 6
first benefit line. `role` maps to the existing `SMD_ROLE` vocabulary: student and intern map 1:1, resident to
`PG Resident`, consultant and clinic to `Doctor` with `practice` recorded in Step 2.

### Reasoning and honesty check
Three questions, not more: each changes what the app shows. The answer card gives value back immediately
(reciprocity is earned, not demanded).
Manipulative version: asking for pain only to replay it as fear later ("You're wasting 2 hours a day"), or inventing
time savings. Avoided: the pain is used only to choose which true sentence and which feature to show; no number
appears on this screen; "Something else" and "Skip setup" are always available and cost nothing.

---

## 3. Step 2: Your workspace

**Goal.** Collect only the fields that change the output, then show a saved, personal workspace with one real piece
of value before anything is asked.
**Principle.** Endowment and the IKEA effect: people value what they helped build. Value first (reciprocity) via a
real sample from their own state.

### Layout
1. Progress, segment 2. Back. "Skip setup".
2. Headline + subhead.
3. Field group (form rows, each a tap target opening a bottom sheet or chip row):
   - Specialty (pre-filled from Step 1; hidden for students and interns).
   - Practice setting: multi-select chips.
   - State: row opening a searchable bottom sheet of states and UTs. Pre-filled from the profile's institution
     state (`SMD_INSTITUTIONS`) if present. Never from GPS.
   - Exam users only (job `exam`): Target exam, segmented control; Exam date, month-year wheel with a
     "Not decided yet" switch.
4. "Your StewardMD" preview card (updates live as fields change):
   - Header row: "Your StewardMD" + role/specialty line.
   - Three pinned tiles (the feature budget, icons from `ICONS`), each with a small "Free" or "Pro" tag.
   - "Default antibiogram" row: state + scope + data years.
   - "Specialty kit" row (residents, consultants, clinic; only if a kit exists for the specialty, else hidden).
   - "MaiK" row: "Answers start from <specialty> sources first" (assumption A9).
   - Exam users: "Day 1" row with cards and minutes.
   - Divider, then the live sample block (5.1 below).
5. Consent microcopy (above the sticky bar).
6. Sticky primary "Save my workspace". Text button "Skip setup" stays top right only.

### Copy

Headline: **"Your workspace"**
Subhead by role:
- Student: "Tell us where you study and what you are preparing for."
- Intern: "Tell us where you work. Your state sets the default antibiogram."
- Resident / consultant: "Tell us where you work. Your state sets the default antibiogram."
- Own clinic: "Tell us where you practise. Your state sets the default antibiogram."

Practice setting label: "Where you work" (students: "Where you train"). Chips (multi): `Government hospital` ·
`Private hospital` · `My own clinic` · `ICU` · `OPD`. Students and interns see `Government hospital` ·
`Private hospital` only.
State label: "State". Sheet title: "Your state". Search placeholder: "Search state or UT".
Exam label: "Target exam". Segments: student/intern `NEET-PG` · `INI-CET` · `FMGE` (assumption A13); resident
`NEET-SS` · `INI-SS`.
Exam date label: "Exam month". Switch: "Not decided yet".

Preview card copy:
- Header: "Your StewardMD" / "PG resident · General Medicine · Government hospital".
- Antibiogram row: "Default antibiogram: Telangana, hospital isolates, 2023 to 2024 data".
- Kit row: "General Medicine kit pinned".
- MaiK row: "MaiK: answers start from General Medicine sources".
- Exam row: "Day 1: 40 cards, about 18 minutes" (computed by `prep-plan.js` from days left; minutes = cards x the
  plan's per-card estimate). "Not decided yet": "Day 1: 20 cards, about 9 minutes. We size it once you pick a date."

### 3.1 The live sample (real, local, no network)
Computed on the phone from `antibiogram-data.js`, never from a server text field. Default organism/specimen by job:
abx, dose, guide, other = E. coli, urine; read, notes, opd, docs = E. coli, urine (same, it is the most populated
cell); exam = E. coli, urine framed as a question.

Card copy (state has data):
> **E. coli in urine, Telangana**
> Nitrofurantoin: 81% susceptible
> 1,240 isolates, 2 hospital sources, 2023 to 2024. Tap to see the full antibiogram.

Rules: the agent shown is the first-line oral agent for uncomplicated cystitis in the app's own protocol; the
percentage, isolate count, source count and years all come from the data file; rounded to whole percent; hidden if
isolates < 30 or the cell's `act` is `suppress` / `hide`.

Fallbacks (say which one):
- Region: "We do not have a Telangana antibiogram yet. South India, pooled: Nitrofurantoin 78% susceptible
  (3,900 isolates, 9 sources, 2021 to 2025)." Default antibiogram row then reads "South India, pooled".
- All-India: "...All-India, pooled: ..."
- Nothing usable: hide the sample block; show instead "Your antibiogram is ready under Tools." No invented figure.

Exam users get the same card with a heading "A real number you will use on the wards".

Consent microcopy (DPDP notice, shown before the save):
"We save your role, specialty, work setting, state and exam plan to your account to set up the app and to count,
in aggregate, which setups people choose. No patient data. You can change or delete this in Profile. Privacy notice"
("Privacy notice" links to the existing policy section on onboarding data, assumption A14).

CTA: **"Save my workspace"**.
Saving state (button spinner, 300ms minimum): "Saving".
Success: crossfade to Step 3, toast-free.
Offline / save error: inline banner above the button: "Saved on this phone. It will sync to your account when you
are back online." The flow continues; a background retry writes it.
Empty state (no state chosen): antibiogram row reads "Default antibiogram: All-India until you pick a state"; CTA
stays enabled (state is optional).

### Data captured
`practice[]`, `state`, `examTarget`, `examMonth` or `examUndecided`, plus Step 1 fields. Written to
`users/{uid}/profile/self` (`role`, `speciality`, `practice`, `state`, `onboardV2: {job, pain, version, doneAt}`)
and `localStorage` mirrors (`smd_role`, antibiogram default key used by `antibiogram-store.js`, `prep-plan.js`
profile). `profile-setup.js` reads the same doc, so it stops asking for speciality; it may still ask for hospital
later (that is its own surface).
Reused: state = default antibiogram and Step 4 stat; specialty/practice = Step 4 matching and Step 3 notification
topics; exam fields = Step 3 study reminder and Step 5 plan line.

### Reasoning and honesty check
The sample is the "aha" before any ask: a doctor sees a number from their own state with its n and years.
Manipulative version: a fake "building your plan..." loader, a stat with no denominator, or a figure from another
state presented as theirs. Avoided: no loader theatre (the card renders instantly from local data), every figure
shows n, source count and years, and fallback scope is named in the same sentence. Nothing here requires payment
to use; the workspace saves on the free account.

---

## 4. Step 3: Lock in your workspace

**Goal.** Get registration verification started and, separately, notification permission for things they asked for.
**Principle.** Commitment and consistency (a small, self-chosen step after building the workspace), with a soft
pre-permission so the OS prompt is only shown to people who already said yes.

### Layout
1. Progress, segment 3. Back. No "Skip setup" (this screen has its own skip).
2. Headline + subhead.
3. Card A "Verify your registration" (status pill top right: Not started / Checking / Verified / Week used).
   Body text. Inside the card, a tonal (not filled) button.
4. Card B "Alerts you asked for": up to three rows with a leading check icon, each one tied to a Step 1/2 answer.
   Inside the card, a tonal button.
5. Sticky area: primary "Continue" (filled), text button "Do these later".

One filled primary action per screen: the two card buttons are tonal; "Continue" is the only filled button.

### Copy

Headline: **"Lock in your workspace"**
Subhead: "Two optional steps. You can do both later from Profile."

**Card A, by state (read from `/api/billing/status` and verify state):**

| State | Title | Body | Button |
|---|---|---|---|
| Registration not verified, week available | Verify your registration | "Confirm your NMC or State Medical Council registration and get one free week of Pro. This is not a payment and we do not ask for card details." | Verify registration |
| Week already running (started by phone OTP) | Verify your registration | "Your free Pro week is running until <Tue 9 Dec>. Verifying your registration also unlocks the prescription pad and signed documents. This is not a payment." | Verify registration |
| Week used before on this registration, phone or device (`trial-used`) | Verify your registration | "The free Pro week has already been used on this registration, number or phone. Verifying still unlocks the prescription pad and signed documents. This is not a payment." | Verify registration |
| Review pending | We are checking your registration | "You keep full access while we check. We will tell you when it is done." | none (pill: Checking) |
| Verified | Registration verified | "Thank you, Dr <Surname>." + week line if any. | none (pill: Verified) |
| Student | Verify as a student | "Upload your college ID card. This keeps your account and confirms you can use the student plan. This is not a payment." | Verify as a student |
| Intern | Verify your registration | "Use your provisional registration, or your college ID if it has not been issued yet. This is not a payment." | Verify registration |

`[PURGE-ON]` add to the not-verified rows, as a plain last sentence: "Accounts without a verified registration are
removed after 7 days. We email you on day 5 first." Always shown (owner decision 0.1: registration is required to
keep using the app). It is a disclosure of a real rule, so it appears in neutral text, never red, never with a
timer, and is shown once in the flow, not repeated on later steps. Students and interns: "Accounts without a
verified registration or college ID are removed after 7 days..." (`traineeVerified` spares them).
Because skipping verification does have a consequence, "Do these later" stays, but Card A must be the first card
and the line above must be visible without scrolling at default text size.

Card A button opens the existing `verify.js` flow as a full-screen sheet. On return the card updates its pill; the
flow resumes on this screen (state is kept in `smd_ob2_state`).
Error inside verification: owned by `verify.js` (unchanged). If the sheet is dismissed: pill stays "Not started",
no message.

**Card B:**
Title: "Alerts you asked for"
Rows (show only those that apply, max 3):
- "Guideline changes in <General Medicine>" (any role with a specialty, or job `guide`)
- "Clinical Bulletins signed by physicians" (all)
- "Your daily study reminder at <7:30 pm>" (job `exam`; time is a tappable chip opening a time wheel)
Footnote: "About 1 to 3 a week, plus your study reminder if you set one. No patient details on the lock screen."
(frequency must be true: assumption A8)
Button: **"Turn on alerts"**

Soft pre-permission (bottom sheet on "Turn on alerts"):
Title: "Allow notifications?"
Body: "Your phone will ask next. We send only the alerts listed here, and you can turn each off in Settings."
Primary: "Allow" (fires `SMD_enableNativePush()`, which shows the OS prompt). Secondary: "Not now".
After OS grant: card B shows a check and "Alerts on". After OS deny or "Not now": card B shows "Alerts off. You can
turn them on in Settings." and the button is removed. **No re-ask anywhere in this flow.** The existing app may ask
again only through its own surfaces, never sooner than 14 days (assumption A8).
Already granted before the flow: card shows "Alerts on" with the rows as a confirmation; no button.

Sticky:
Primary **"Continue"** (always enabled).
Text button **"Do these later"** (same destination as Continue; different event).

### Data captured
`verifyStartedFromOnboarding` (event only), notification topics (`specialty:<id>`, `bulletins`, `study`) and
reminder time, sent with the push registration (topics: assumption A8). Push permission result (granted / denied /
dismissed).
Reused: verification state decides whether Steps 5 and 6 sell or explain (see section 6 routing). Study reminder
time is passed to `prep-plan.js`.

### Reasoning and honesty check
Verification is the gate to every paid surface (`openPaywall()` bounces unverified users), so starting it here is
both the user's interest and ours.
Manipulative version: "Verify now or lose your workspace", a fake "only 3 free weeks left today", a pre-checked
notification switch, or re-asking after a no. Avoided: both actions are optional and the skip has the same
destination as Continue; the week is described from the server state, including when it is already used; the
deletion rule, if it still exists, is disclosed as a fact once, without countdown or colour; push asks once with the
exact list of what will be sent.

---

## 5. Step 4: Doctors like you

**Goal.** Reduce the "is this for someone like me" doubt with one true, matched voice.
**Principle.** Social proof from similar others (similarity matters more than volume).

### Layout
1. Progress, segment 4. Back.
2. Headline.
3. One testimonial card (two only if both match on role and specialty): quote, then a byline row
   (initials avatar circle, name or initials, designation, city), then a small "Registration verified" tag and
   "Shared with permission, <Nov 2026>".
4. Sticky primary "Continue". No secondary (nothing to skip to).

### Copy
Headline: **"Doctors like you use it for this"**
Card (PLACEHOLDER until real, consented quotes exist; the build must refuse to render a card whose `consentId`
is missing):

> PLACEHOLDER. Quote about using the antibiogram before an empiric order, in the doctor's own words, max 30 words.
> **Dr P.H. (PLACEHOLDER initials), PG resident, General Medicine** · PLACEHOLDER city, Telangana
> Registration verified · Shared with permission, PLACEHOLDER month

> PLACEHOLDER. Quote about using the prescription pad and certificates in their OPD, max 30 words.
> **Dr P.H. (PLACEHOLDER initials), General Physician, own clinic** · PLACEHOLDER city, Andhra Pradesh
> Registration verified · Shared with permission, PLACEHOLDER month

Matching order (server, `/api/onboarding/proof?role=&specialty=&practice=&state=`): role AND specialty AND setting,
then role AND specialty, then role AND setting, then role only. Never across student vs doctor.

Fallback when no testimonial matches (server-computed, true, floored):
Headline: **"You are in good company"**
Card (as BUILT 2026-12-04): "**More than 310** doctors registered with the Andhra Pradesh council have verified
their registration on StewardMD." plus "Counted on 4 Dec 2026."
Rules: the daily job `functions/_onboard_jobs.js` counts KV `icu:doctor:*` records with `status: "verified"` by the
STATE of their council (historic names mapped: Travancore-Cochin to Kerala, Bombay to Maharashtra, Orissa to Odisha;
national councils count nowhere) into `ob2:statecount`; rounded DOWN to the nearest 10; shown only if the true
count is at least 50; never a count of downloads or sign-ups.
**Changed from the draft**: the draft said "opened StewardMD in the last 30 days", but no per-account activity
signal exists to back that, so the claim was narrowed to what is counted. Students: trainee records carry no
council, so the student figure stays empty and students see no stat (the step is skipped) rather than a guess.
If neither exists, **the step is skipped** and the progress bar never showed a segment for it (the proof call is
made in the background during Step 1).
Error / timeout (over 1.5 s): skip the step silently.

### Data captured
Nothing new. Reads role, specialty, practice, state.

### Reasoning and honesty check
Manipulative version: stock-photo doctors, invented quotes, "Trusted by 10,000+ doctors" counting downloads,
"it caught a pneumothorax I missed", or quoting accuracy. Avoided: verified, consented clinicians only, initials
by default, no photos, no patient outcome, no accuracy or time claim inside a quote (editorial rule in the brief
below), counts are floored and defined, and the screen disappears rather than padding with weaker proof.
Professional-conduct risk: named doctors endorsing a commercial product may conflict with NMC professional conduct
rules and ASCI endorsement guidelines; legal review before any named quote ships (assumption A11).

### 5.1 One-page brief: collecting real testimonials
**Who:** registration-verified clinicians (`verified === true`) and trainee-verified students, active 30+ days,
across the role x state cells we need first: PG resident General Medicine (Telangana, AP, Delhi, UP, Kerala),
consultant (Delhi, Maharashtra), own clinic GP (AP, Telangana, Kerala), MBBS student (Delhi, UP, Kerala).
**How to ask:** in-app card on the Profile page and one email from the existing template, never a push. "Would you
tell other doctors how you use StewardMD? Two lines, in your words."
**What we ask:** "Which job do you use StewardMD for most, and what does it change in your day?" Free text, max
50 words, plus how they want to be named (full name, initials, or not at all), designation and city.
**What we never ask for or publish:** patient stories, outcomes ("saved a life"), accuracy or speed numbers, other
doctors' names, hospital names without the hospital's permission, photos.
**Editing:** we may shorten; we may not change meaning. The final text is sent back for approval and the approval
is stored.
**Consent record (DPDP):** `testimonials/<id>`: uid, exact approved text, display name choice, designation, city,
state, role, specialty, setting, consent timestamp, consent text version, channel. Purpose stated: "shown inside the
StewardMD app to other clinicians during setup". Withdrawable any time from Profile; withdrawal removes the card
from the next app open.
**Benefit disclosure:** no payment or free months in exchange. If any benefit is ever given, the card must say so
(ASCI).
**Review:** owner approves each quote; a second check that it contains no outcome, accuracy or PHI content.

---

## 6. Step 5: What stays free, what Pro adds

**Goal.** Make the value of paying concrete for their job, while making clear the free account keeps everything they
built.
**Principle.** Endowment effect with honest loss framing: what they lose by not paying is capacity they have seen,
never the workspace they built.

### Routing before this step
- Pending review: Step 5 shows the "we are checking" variant (below), Step 6 is skipped, flow ends at Home.
- Registration and phone unverified with no active week (`openPaywall()` would bounce): Step 5 shows the "verify"
  variant, Step 6 is skipped and the CTA opens `SMD_PRO_NOTICE` ("This is not a payment").
- Otherwise (verified, or inside the free week): normal Step 5, then Step 6.

### Layout
1. Progress, segment 5. Back.
2. Headline + subhead.
3. Week banner (only if inside the free week): a quiet tinted strip with the end date from the server.
4. Two-column comparison card (stacks to two rows under 375pt at large Dynamic Type):
   left "Free, always" (one sentence + their saved items), right "<Tier> adds" (max 3 rows from the feature budget,
   each with the server quantity).
5. Tie-line: one sentence linking the Pro column to the Step 1 obstacle.
6. Exam users: a "Your plan" row (plan length and day 1 load, free vs Pro).
7. Sticky primary "See plans", text button "Continue with free".

### Copy

Headline: **"Your workspace is saved"**
Subhead (registration verified): "It stays on your free account. Here is what Pro adds for <writing discharge
summaries>." (job phrase)
Subhead (phone verified only, inside the week): "It stays on your account once your registration is verified.
Here is what Pro adds for <...>."

Week banner: "Your free Pro week ends on <Tue 9 Dec at 11:40 pm>. After that you move to Free." + (verified)
"Nothing you saved is deleted." / (registration not verified) "Verify your registration to keep your account."
(date and time from `/api/billing/status`, rendered in IST; no countdown, no hours-left counter).

Left column title: **"Free, always"**
Left body: "Your <Telangana> antibiogram default, your pinned tools and your study plan. Plus the library,
calculators, drug lookup and on-device MaiK."

Right column title: **"<Pro> adds"** (tier = the Step 6 preselected tier's display name).
Rows, examples by job (quantities come from the server entitlement matrix for that tier and for Free; never typed):

| Job | Row 1 | Row 2 | Row 3 |
|---|---|---|---|
| notes (resident, Pro) | MaiK Scribe: 40 dictated notes a month (Free: none) | Case sync: your cases on phone and iPad | Clinical Documents |
| notes (consultant, Physician) | MaiK Scribe: 200 consults a month | Clinical Documents with your Reg. No. | Case sync on phone and iPad |
| abx | MaiK cloud answers: about 900 a month (Free: about 125) | | |
| read | Imaging reads: 50 a month (Free: 5) | MaiK cloud answers: about 900 a month (Free: about 125) | |
| opd | OPD Queue and EMR | Prescription pad and RxChoice | MaiK Scribe: 200 consults a month |
| exam | The full daily plan: 40 cards (Free: 10) | Questions beyond 50 a day | MaiK explanations |

For exam users the right column is titled **"PrepNucleus Pro adds"** (not a Trainee / Pro tier), per 7.1.

Rows for free features in the budget (e.g. the antibiogram for `abx`) are not repeated in the Pro column; the
column can have 1 to 3 rows.

Tie-line by obstacle (only with a measured number if one exists in server config `measuredClaims`, else the
no-number version):
- paper, with measurement: "Doctors using Scribe in November spent a median of <N> minutes per discharge summary
  (<n> summaries)." Without: "Scribe drafts the note while you dictate. You edit and sign."
- check: "More cloud answers means a second check on every case, not just the first few each month."
- slow: "Case sync means a lookup you saved on the ward is on your phone in OPD."
- change: "MaiK cloud answers cite the guideline and year they come from."
- examclose: "With <112> days left, the full plan covers the syllabus once before the exam; the free plan covers it
  at a quarter of the pace." (only if `prep-plan.js` computes that; otherwise "The full plan is sized to finish
  before your exam.")

Exam row: "Your plan: <112> days to NEET-PG <2027>. Day 1: 40 cards, about 18 minutes. Free includes 10 cards and
50 questions a day." If they already studied (returning from a resumed flow): "Day <3> of <112>. <2>-day streak."

Pending variant: headline "We are checking your registration", body "You keep full access while we check. Your
workspace is saved." CTA "Go to home". No prices, no plan names.
Verify variant: headline "Verify to unlock Pro features", body "Pro features need a verified registration. This is
not a payment." CTA "Verify registration" (opens `SMD_PRO_NOTICE`), text button "Continue with free".

CTA: **"See plans"**. Secondary: **"Continue with free"** (plain text button, same size as on the paywall, no
"No thanks, I don't want..." wording).
Error (status call failed): hide the week banner rather than guess a date; render quantities only if the matrix
loaded, else show the row names without numbers.

### Data captured
None new. Reads job, pain, role, tier preselect, week end, matrix quantities, prep plan.
Reused: the same rows become Step 6 benefit lines.

### Reasoning and honesty check
Manipulative version: "You'll lose your plan", a resetting 24-hour timer, greyed-out "locked" copies of their own
data, "Only today", or "No, I prefer to work slower". Avoided: the first line says the workspace stays; the week
end is a server timestamp shown once as a date; quantities are side by side so Free's real allowance is visible;
no number appears that we did not measure; "Continue with free" is a first-class choice.

---

## 7. Step 6: Paywall (existing `pro-paywall.js`, arm-B options)

**Goal.** A clear, role-matched choice with the price, the period and the exit all visible.
**Principle.** Default effect (a sensible preselected tier and annual cycle) plus choice-set relevance (show the
three plans that fit this role).

### Changes to the existing paywall (arm B only, behind `smd_onboard_v2`)
`openPaywall({ source: "onboard_v2", preselect, cards, benefits, header })`:
- **Preselect by role (CHANGE to decision 2026-09-18, "Physician preselected"):**

| Role | Cards shown (default view) | Preselected |
|---|---|---|
| MBBS student | Trainee · Pro | Trainee |
| Intern | Trainee · Pro | Trainee |
| PG resident | Co-Resident · Pro · Physician | Pro |
| Consultant | Pro · Physician · Physician Pro | Physician |
| Own clinic | Pro · Physician · Physician Pro | Physician |

  "See all plans" link under the cards reveals the rest (same never-re-hide rule as today).
- Annual preselected (unchanged).
- Benefit block: at most 3 lines, from the Step 5 rows, replacing the per-card blurb on the selected card only.
- Header when inside the free week: "Keep Pro after <9 Dec>" if the selected tier equals the tier the week grants;
  otherwise "Keep going after <9 Dec>" (assumption A5).
- Billed amount is the largest price text on each card; per-day line is secondary (0.6).

### Layout
1. Progress, segment 6. Close (X, top left, equals "Continue with free").
2. Headline (+ week line).
3. Benefit block: up to 3 lines with check icons.
4. Cycle segmented control: Annual (default) | Monthly (Monthly hidden on iOS until its product exists, as today).
5. Plan cards (radio cards, 2 or 3): tier name, billed amount + period (large), per-day (small), strike-through and
   "SAVE n%" only when the server sends a higher `regular`, one-line who-it-is-for.
6. "See all plans" text link.
7. Legal microcopy (scrolls with content, above the sticky bar).
8. Sticky bar: primary "Subscribe to <Tier> · ₹<amount>/<period>", "Cancel anytime" under it, then
   "Continue with free" text button, then "Restore purchases" (iOS and Android).

### Copy
Headline (not in week): **"Choose your plan"**
Headline (in week): **"Keep Pro after 9 Dec"**
Week line: "Subscribing now starts your paid year today. If you wait, nothing changes before 9 Dec."
(Store and Razorpay charge on purchase; no deferred start exists. Assumption A6.)

Benefit lines (examples):
- Resident, notes: "40 dictated notes a month for your discharge summaries" / "Your cases on phone and iPad" /
  "Clinical Documents ready to sign"
- Consultant, abx: "About 900 cloud MaiK answers a month for a second check" (only one line when the budget has
  one paid feature)
- Own clinic, opd: "OPD Queue and EMR for your clinic" / "Prescription pad and RxChoice" / "200 Scribe consults a
  month"
- Student, exam: "The full daily plan for NEET-PG" / "MaiK explanations on every question"

Card (Physician, annual; all rupees from `/api/billing/plans`):
"**Physician**" / "**₹14,999 / year**" / "₹41 a day" / "For consultants and your own practice".
With server `regular` higher: add "Launch price, regular ~~₹17,988~~ (SAVE 17%)" exactly as today.

Sticky: **"Subscribe to Physician · ₹14,999/year"** / "Cancel anytime" / **"Continue with free"** /
"Restore purchases".

Legal microcopy (iOS): "Payment is charged to your Apple ID when you confirm. The subscription renews automatically
at the same price and period unless you cancel at least 24 hours before it ends. Manage or cancel in Settings >
Apple ID > Subscriptions. Terms of Use · Privacy Policy"
Legal microcopy (Android): "Charged to your Google Play account when you confirm. Renews automatically at the same
price and period until you cancel in Google Play > Payments & subscriptions. Terms of Use · Privacy Policy"
"For registered doctors and medical students. Prices include GST." (GST line only if true: assumption A15.)

States:
- Loading plans: skeleton cards, sticky button disabled with "Loading prices".
- Plans failed: "Could not load prices. Check your connection." + "Try again"; "Continue with free" stays active.
  No cached or hard-coded rupee is ever shown.
- Purchase cancelled by the user in the store sheet: return to the paywall, no message.
- Purchase failed: "The purchase did not go through. You have not been charged." + "Try again".
- Purchase pending (Play pending payment / Ask to Buy): "Your payment is pending. Pro turns on when it completes."
- Success: "You are on Physician. Your workspace is ready." then Home (guided tour starts).
- Restore found nothing: "No purchase found for this Apple ID / Google account."

### Data captured
Selected tier, cycle, tier changes, purchase outcome (server-confirmed by store notification).

### Reasoning and honesty check
Manipulative version: "Start 7 days free, then..." without a configured intro offer, a fabricated "was" price,
per-day as the headline price, a hidden or greyed "Continue with free", preselecting the most expensive tier for
everyone, or "Most popular" without data. Avoided: every rupee from the server, strike only from `regular`, billed
amount largest, "Continue with free" and Close both visible, preselect matches the role rather than maximising
price (students get Trainee, which lowers ARPU on purpose), and the week line tells them waiting costs nothing.

---

### 7.1 Exam users (job `exam`): the PrepNucleus paywall (owner, 2026-12-04)
Exam users are sold the separate PrepNucleus subscription, not Trainee / Pro. Step 6 opens the PrepNucleus pricing
sheet (the one `prep.js` already uses) instead of `pro-paywall.js`, with the same honesty rules:
- Prices from the server/config: list ₹5,999/year, first-year price from config (launch ₹1,499 until
  `launchPriceEndsAt`). Strike-through only for ₹5,999 because it is the real renewal price; percentage
  computed, never typed. Label "Launch price until <date>" only while config says so.
- One card, annual. Billed amount largest; per-day secondary.
- Sticky: "Subscribe to PrepNucleus · ₹1,499 for the first year" / "Then ₹5,999/year. Cancel anytime." /
  "Continue with free" / "Restore purchases".
- Benefit lines (max 3): "The full daily plan for <NEET-PG 2027>" / "Questions beyond 50 a day" /
  "MaiK explanations on every question" (each only if it is in the paid Prep tier).
- Student verification discount (20%) and win-back render only when the server returns them; discounts never stack.
- "See StewardMD plans" link at the bottom for exam users who also want the clinical plans.
- Owner 2026-12-04: turn `smd_prep_pro_enforce` ON (after the real payment test the 2026-10-06 decision requires)
  BEFORE arm B starts. Selling Prep while it is unenforced would sell access free users already have. Enforcing it
  also changes the free experience for every exam user, in both arms, so it ships first and the baseline is
  re-measured on the enforced build.

## 8. Flow diagram (text)

```
Install -> Sign in -> Phone OTP (existing) -> /billing/status + arm assignment (server)
  |
  |-- arm A (control) -> existing: welcome role picker -> tour -> profile-setup -> app (paywall on demand)
  |
  '-- arm B, flag on, onboardV2.doneAt missing on the account
        |
        |-- returning account (doneAt set on any device) -> Home (skip flow)
        |
        S1 Calibration --Skip setup--> confirm sheet --Skip--> Home (defaults; tour runs)
        |   (background: fetch proof match for S4)
        S2 Workspace --Skip setup--> confirm sheet --Skip--> Home
        |   (save to account; offline -> local + retry)
        S3 Lock in --Verify--> verify.js sheet --return--> S3 (pill updated)
        |          --Turn on alerts--> soft sheet --Allow--> OS prompt --> S3
        |                                        --Not now--> S3 (no re-ask)
        |   --Continue / Do these later-->
        S4 Social proof (skipped if no match and no stat >= floor, or timeout)
        |
        S5 Free vs Pro
        |   |-- pending review ----------------------------------> Home
        |   |-- unverified, no week --Verify--> SMD_PRO_NOTICE --> Home
        |   |-- Continue with free ------------------------------> Home
        |   '-- See plans
        S6 Paywall --Subscribe--> store sheet --success--> Home (tour)
                   |                         --cancel/fail--> S6
                   |--Restore--> S6 or Home
                   '--Continue with free / Close--> Home (tour)

Back on S2..S6 returns one step, answers kept. App killed mid-flow: resume at the last step on next open
(state in smd_ob2_state, max 7 days, then mark done with defaults).
```

---

## 9. Analytics

The current pipeline counts allow-listed names only (`functions/_analytics.js`). Proposed extension: an optional
`d` object whose keys and values are both allow-listed enumerations (no IDs, no free text), rolled up as
`event|key=value`. Allowed dimensions: `arm` (a, b), `role` (5 values), `job` (10), `pain` (6), `scope` (state,
region, india, none), `week` (in, out, used, none), `tier` (5), `cycle` (annual, monthly), `push` (granted,
denied, dismissed, already), `kind` (testimonial, stat), `step` (1 to 6), `dur` (lt60, 60to90, 90to180, gt180).

| Step | Events |
|---|---|
| Entry | `ob2_enrolled {arm}`, `ob2_resume {step}`, `ob2_skip_all {step}` |
| S1 | `ob2_s1_view`, `ob2_s1_role {role}`, `ob2_s1_job {role,job}`, `ob2_s1_pain {job,pain}`, `ob2_s1_done` |
| S2 | `ob2_s2_view`, `ob2_s2_sample {scope}`, `ob2_s2_sample_tap`, `ob2_s2_saved`, `ob2_s2_saved_offline` |
| S3 | `ob2_s3_view {week}`, `ob2_s3_verify_tap {role}`, `ob2_s3_verify_return`, existing `verify_start` / `verify_complete` / `verify_trial`, `ob2_s3_push_soft_view`, `ob2_s3_push_soft_allow`, `ob2_s3_push_result {push}`, `ob2_s3_later` |
| S4 | `ob2_s4_view {kind}`, `ob2_s4_skipped` |
| S5 | `ob2_s5_view {week,role}`, `ob2_s5_plans`, `ob2_s5_free`, `ob2_s5_verify` |
| S6 | `ob2_s6_view {tier,week}`, `ob2_s6_tier {tier}`, `ob2_s6_cycle {cycle}`, `ob2_s6_buy_tap {tier,cycle}`, `ob2_s6_buy_cancel`, `ob2_s6_buy_fail`, `ob2_s6_restore`, `ob2_s6_free` |
| Exit | `ob2_done {dur,arm}` |

Purchases are counted from the server (store notifications / Razorpay webhook), not the client tap.

**Cohort job (server, daily):** the entitlement record gets `ob2Arm` and `ob2EnrolledAt` at assignment. A daily job
counts, per arm and enrolment day: enrolled, purchased within 14 days (first paid tier, store-confirmed), refunded
or cancelled within 30 days of purchase, verified within 7 days, push revoked within 7 days (from
`/api/push` token removals), active on day 7 and day 30 (free accounts only), support tickets within 14 days. Only
aggregates leave the job; nothing per-user is exposed in the admin view.

---

## 10. A/B test plan

**Hypothesis.** A calibrated flow that shows a real local sample, a saved workspace and a role-matched paywall raises
14-day free-to-paid conversion among phone-verified new accounts, without lowering verification, retention or
trust.

**Population.** New accounts whose phone OTP completes on or after the start date, on app builds containing the
flag. Excluded: owner and tester accounts, Ultimate tier, accounts created before the start date, WardSynQ
institutional accounts.

**Unit and assignment.** Account (uid). Server assigns at first `/billing/status` after phone verification:
`arm = hash(uid + salt) mod 100 < split ? "b" : "a"`, stored on the entitlement record, sticky across devices and
reinstalls. A second device on the same account never re-enrols.

**Arms.**
- A (control): today's first run and today's paywall (Physician preselected).
- B: this flow, including the role-based preselect.
- Not in round 1: a B2 arm (new flow, old preselect) to isolate the preselect effect. Run it as round 2 if B wins,
  because three arms need about 1.5x the sample.

**Primary metric.** Share of enrolled accounts with a store- or Razorpay-confirmed first paid purchase within 14 days
of enrolment. Ratio B/A, with a 95% confidence interval (log-ratio, Wald).

**Sample size (two-sided alpha 0.05, power 0.8, to detect a doubling).**

| Control 14-day conversion | Per arm | Total |
|---|---|---|
| 1% | about 2,300 | about 4,600 |
| 2% | about 1,150 | about 2,300 |
| 3% | about 750 | about 1,500 |
| 5% | about 430 | about 860 |

Set the number from the last 60 days' measured baseline before starting. Smaller true lifts (1.3x to 1.5x) need
roughly 4x to 10x these numbers; say so before reading results.

**Duration.** Enrol until the per-arm number is reached (minimum 14 days, to cover weekday mix), then wait 14 days
for the primary metric and 30 days for refund, cancel and D30 guardrails. Fixed horizon: no peeking at the primary
for a stop decision.

**Ramp.** (1) Owner and testers via `?ob2=1` and a recovery tag `pre-onboard-v2-<date>`. (2) 10% to B for 3 days,
checking errors, step completion and that no unverified account reached the paywall. (3) 50/50.

**Guardrails (B is not a win if any is breached; thresholds are non-inferiority margins vs A).**

| Guardrail | Breach if |
|---|---|
| Registration verification within 7 days | B lower by more than 2 percentage points |
| Per-step drop-off | any single step loses more than 15% of those who reach it (fix and re-test) |
| Cancel or refund within 30 days of purchase | B higher by more than 2 percentage points, or more than 1.25x A |
| Notification permission revoked within 7 days | B higher by more than 3 percentage points |
| D7 and D30 retention of free accounts | B lower by more than 2 percentage points |
| Support tickets per 1,000 enrolled, first 14 days | B more than 1.2x A |
| Median flow time | over 90 s (product rule, not a stop) |

**Early stop (safety only).** Any unverified or pending account shown a price; any rupee rendered not from the
server; a crash rate above control; refund rate above 2x A after 100 purchases. Kill switch: server split to 0.

**Decision rule.** Ship B when the 95% CI lower bound of B/A is above 1.0 and no guardrail is breached. 2x is the
target; a significant 1.4x with clean guardrails is still a ship, reported as 1.4x.

---

## 11. Assumptions the owner must confirm

1. **A1 (RESOLVED 2026-12-04):** purge stays; registration is required to keep using the app; the week starts
   from phone or registration verification. Disclosure lines in Steps 3 and 5 are permanent.
2. **A2:** the free Pro week can start from phone OTP (`TRIAL_NEEDS_VERIFY`), so Step 3 cannot promise it for
   everyone; copy reads the state.
3. **A3:** Free (phone-verified) really has 10,000 MaiK Tokens and 5 imaging reads a month in production, and the
   per-tier numbers in [[Role-Tiers]] section 10 are live, not proposed. The flow will read them from the server
   either way; this confirms the examples.
4. **A4 (APPROVED 2026-12-04):** role-based preselect, test arm B only. If B wins it amends decision 2026-09-18.
5. **A5:** which tier's features the free week grants (Pro or Physician), for the "Keep Pro" vs "Keep going"
   header.
6. **A6:** buying during the free week starts billing that day (no deferred start, no store intro offer), so the
   week line in Step 6 is required.
7. **A7 (APPROVED 2026-12-04):** add "Restore purchases" on Android (Play `queryPurchasesAsync` re-sync).
8. **A8 (DECIDED 2026-12-04: 1 to 3 a week):** a server-side cap of 3 a week for onboarding-opted topics, study
   reminder excluded. Still to confirm: push supports topic subscriptions, and no other surface re-asks within 14 days.
9. **A9:** MaiK can actually prefer specialty sources. If not, drop the "MaiK" row in Step 2.
10. **A10:** every Step 1 answer line is true of the shipping build for that role (e.g. Scribe "in your format",
    logbook "in under a minute" needs a measurement or rewording).
11. **A11 (DECIDED 2026-12-04):** initials only ("Dr S.K., PG resident, General Medicine, Warangal") until a legal
    review of NMC professional conduct rules and ASCI endorsement guidelines clears full names.
12. **A12:** interpretation of "at most 3 features before the paywall": the 3 job features are named as reasons;
    the one "stays free" sentence names categories and is not counted.
13. **A13 (DECIDED 2026-12-04):** exam users are sold the separate PrepNucleus price, not Trainee / Pro (see 7.1).
    Still open: which exams PrepNucleus supports for target selection (NEET-PG, INI-CET, FMGE, NEET-SS, INI-SS).
14. **A14:** the privacy policy has (or will get) a section on onboarding data, retention and deletion, to link
    from the Step 2 notice.
15. **A15:** whether store prices include GST, for the paywall line.
16. **A16:** a server endpoint for the Step 4 match and the floored state count (does not exist today), with the
    50-account floor.
17. **A17 (DECIDED 2026-12-04):** ₹ everywhere, matching the paywall and store sheets.
18. **A18:** students and interns: does trainee verification (college ID / provisional registration) grant the
    free week, and does it spare the purge (`traineeVerified` does today)?
19. **A19:** the guided tour (`onboarding.js`) runs after Step 6 in arm B, and `onboard-story.js` stays off in
    both arms during the test so it does not confound results.
20. **A20:** iPad: the flow runs once per account; an iPad signed in after the phone skips it.
21. **A21:** the "Less than a samosa" per-day note stays on today's paywall but not in the arm-B benefit block.

## 12. Build notes (for whoever implements)
- New file `onboard-v2.js` (ES5 IIFE, `window.SMD_OB2`), pure helpers testable under node; `?v=goldNNN` bump;
  add to `scripts/build-www.sh` copy list.
- Flag `smd_onboard_v2` (client, default OFF) AND server arm; client shows B only when both say so.
- Recovery tag `pre-onboard-v2-<date>` before the first commit; separate tag before the `decidePurge` change.
- Tests: unit (answer-line table, feature budget, sample fallback and n floor, preselect map, week copy states,
  no rupee without payload, no em-dash), and a headless run of all six screens for each role in light and dark at
  375pt and at the largest Dynamic Type, plus the unverified and pending routes never reaching Step 6.


## 13. Built 2026-12-04 (second pass)

- **Story step (step 0)**: `onboard-story.js` track `ob2` (3:12 AM particle opener, asks the role) then
  `onboard-case.js` (`SMD_CASE`), a playable example case: qSOFA taps, Cockcroft-Gault CrCl, local antibiogram bars
  for four empiric options, a verified renal dose (never a draft), a self-typing note. "Example patient, not a real
  person" on every beat; students and interns get the no-dose variant. Skip ends both. Dark cinematic palette.
- **Step 3 alerts**: specialty push stream; `functions/_updates_pushq.js` caps native update pushes at
  `UPDATES_PUSH_WEEKLY_CAP` (default 3, max 3) per device per IST week (`updates:pushcap:<week>`).
- **Step 5**: real allowance numbers from `GET /api/billing/plans` `allowances` (`_aibudget.js allowanceMatrix`).
- **Finish**: the tool for the chosen job is pinned first on Home (`SMD_HOME_PIN`), once per account.
- **Jobs**: `POST /api/onboarding/jobs-run` (X-Admin-Token, worker cron 05:30 UTC daily) writes `ob2:statecount`
  and `ob2:cohort` (per arm: enrolled, matured after 14 days, done, paid, rate). Conversion = entitlements
  `firstPurchaseAt` (new, stamped by `recordTierPurchase`) within enrolledAt + 14 days. Read with
  `GET /api/onboarding/cohort` (same token). Purchases before 2026-12-04 carry no stamp, so only new purchases count.
- Tests: `test/onboard-case.test.mjs`, `test/onboard-jobs.test.mjs`, `test/run-onboard-case-ui.mjs`,
  `test/run-home-pin-ui.mjs`, `test/run-onboard-v2-ui.mjs` (stat scenario added).
