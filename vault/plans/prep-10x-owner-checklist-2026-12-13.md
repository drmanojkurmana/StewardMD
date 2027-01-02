# PrepNucleus 10x: owner checklist to get it onto phones (Bet 6, 2026-12-13)

Code is on branch `claude/kind-fermi-w8kw5m`. Module notes: [[modules/PrepNucleus]] section "10x bets". Plan:
[[plans/prep-competitor-audit-2026-12-12]]. Nothing here was run against production from the cloud session (no
Cloudflare or Apple credentials there). Do these in order.

## 1. Server (Cloudflare)
1. Merge the branch to `main`; Pages deploys `functions/` and `wrangler.toml` vars (`PREP_METRICS_ON = "1"` is new).
2. D1 migrations on `prep-arena-db`. The league and counter tables also create themselves on first use, but apply the
   files so the schema is on record. Earlier ones are listed because notes say they were still pending; re-running a
   `CREATE TABLE IF NOT EXISTS` file is harmless, an `ALTER TABLE ADD COLUMN` file is not (it errors if already done):
   - `npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0012_daily_ans.sql` (ALTER: run once)
   - `npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0013_prep_metrics.sql`
   - `npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0014_prep_league.sql`
   - Check first whether these older ones were applied (`npx wrangler d1 execute prep-arena-db --remote --command
     "SELECT name FROM sqlite_master WHERE type='table'"`): 0001 `prep_sync`, 0002 social tables, 0007 play tables,
     0011 cohort tables. Apply any that are missing.
3. Kill switches if anything misbehaves (Pages env vars): `PREP_DAILY_OPEN = "0"` (Daily back to Arena consent),
   `PREP_LEAGUE_ON = "0"` (leagues 404, the card hides its league line), `PREP_METRICS_ON = "0"` (counters stop).

## 2. Privacy text (before release)
- Privacy policy: add the usage counters (counts per day by hashed account id: answers, plan items, Daily taken, streak,
  points, which PrepNucleus screens were opened; no question or answer text) and the weekly league (points this week,
  shown as "Student" plus 4 characters unless the student chooses to show first name and last initial; Leave deletes).
- The Daily: answers and score are sent to mark it; only the student sees their own result unless they join the Arena.
- There is no in-app switch for the counters yet (only `smd_prep_metrics = "0"` on a phone). Decide whether one is needed
  under DPDP before release; it is a one-row addition to the plan settings sheet.

## 3. App (iOS and Android)
1. `scripts/build-www.sh` (copies every root `*.js` and `*.css`, so `prep-metrics.js`, `prep-goal.js`, `prep-goal.css`,
   `prep-daily.css` ship), `npx cap sync`, native build or OTA. Check the live WebView's loader token is `prep265` or later.
2. Phone pass (none of this has been seen on a device):
   - Home: the goal card and The Daily card are first; Start / Continue opens Solve next; tapping the ring opens the goal sheet.
   - Between 19:00 and 23:00 IST: the Daily opens with no consent sheet, submits, shows the Locked in stage with the ring,
     count-up and share. After 23:00: the result card, the percentile stage, confetti and haptics on a strong night.
   - Share: the text has squares only, no answers.
   - League: group, rank, zones, Show my name, Leave, Join.
   - Notifications: one "The Daily is open" at 19:00 IST for a signed-in student with reminders on.
   - Reduced motion (iOS Settings, Accessibility, Motion): every screen shows its final state with no animation.
3. Earlier device-only items still open from the module note: account-scoped progress and sync (2026-12-04), study buddy,
   voice mode on iPhone, widgets and Live Activity.

## 4. Store billing (unchanged, still open)
Owner checklist in [[modules/PrepNucleus]] "Pro, free tier, social": App Store and Play products, server notifications for
renewals, a real payment and refund test.

## 5. After 60 days of counters
Read `GET /api/prep/metrics/summary?days=60` (owner sign-in). Any Play or Practise surface under 2% weekly reach moves
behind More; D1/D7/D30 and goal completion are the numbers the audit's section 7 targets refer to.
