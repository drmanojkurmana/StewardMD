---
tags: [module, billing, subscriptions]
---
# UPI AutoPay (Razorpay Subscriptions)

Monthly StewardMD Pro plans can renew automatically through UPI AutoPay mandates using the Razorpay Subscriptions API on the app's Android Razorpay path and the checkout surface (iOS continues to use App Store IAP).

## Flags and defaults

- **Client flag:** `smd_upi_autopay` in `upi-autopay-flags.js` (`window.SMD_UPI_AUTOPAY_FLAGS`). **Default OFF** (`false`). Query alias for testing: `?upiautopay=1` (or `0`).
- **Server switch:** `RZP_SUBS_ON` read via `cfgFlag(env, "RZP_SUBS_ON") === "1"` (KV `billing:cfg` override or env var). **Default OFF**.
- **Plan IDs:** `RZP_PLAN_<KEY>` (e.g., `RZP_PLAN_PRO_MONTHLY`, `RZP_PLAN_PHYSICIAN_MONTHLY`, `RZP_PLAN_PHYSICIAN_PRO_MONTHLY`, `RZP_PLAN_TRAINEE_MONTHLY`, `RZP_PLAN_CO_RESIDENT_MONTHLY`) in env or `billing:cfg`, or `RAZORPAY_JSON.plans[planKey]`. Missing plan IDs or missing Razorpay credentials fail closed with HTTP `501 subscriptions-not-configured`.

With both switches off, UI rendering, `/api/billing/status`, `/api/billing/plans`, and one-time Razorpay/IAP purchases remain unchanged.

## Key files

- Server module: `functions/_rzp_subs.js`
- Billing router: `functions/api/billing/[[path]].js`
  - `POST /api/billing/razorpay/subscription` (creates Razorpay subscription for a monthly plan)
  - `POST /api/billing/razorpay/subscription/cancel` and `POST /api/billing/subscription/cancel` (cancels at cycle end with `cancel_at_cycle_end: 1`, preserving Pro until paid period end)
  - `POST /api/billing/razorpay/webhook` (HMAC-SHA256 verified; handles `subscription.activated`, `subscription.charged`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`; idempotent per payment ID `rzp:sub:pay:<id>`; extends Pro via `grantPro` up to `paidPeriodEnd` without stacking; revokes via `revokePro` at period end)
  - `GET /api/billing/status` (`rzpSubsOn`, `subscription`) and `GET /api/billing/plans` (`rzpSubsOn`, `rzpSubsPlans`)
- Client flags: `upi-autopay-flags.js` (loaded in `index.html` before `pro-paywall.js`; copied to `www/` by `scripts/build-www.sh`)
- Paywall UI: `pro-paywall.js` (offers `"Pay monthly with UPI AutoPay"` on monthly plans on web/Android when `smd_upi_autopay` and server `RZP_SUBS_ON` are enabled, opening Razorpay Checkout with `subscription_id`; never shown on iOS)
- Settings UI: `sidebar-redesign.js` + `settings-ui.js` (shows `Subscription` mandate status and inline-confirmed `"Cancel UPI AutoPay"` button when `smd_upi_autopay` is on and `rzpSubsOn` or a mandate is present)

## How to test

All server and UI tests mock `fetch` and `window.Razorpay` (never calling live Razorpay).

```sh
node --check upi-autopay-flags.js pro-paywall.js sidebar-redesign.js settings-ui.js sw.js
node --test --experimental-test-module-mocks test/upi-autopay-server.test.mjs test/upi-autopay-client.test.mjs test/paywall-render.test.mjs test/paywall-onboard.test.mjs test/paywall-resync.test.mjs test/paywall-interceptor.test.mjs
node test/run-upi-autopay-ui.mjs
node test/run-paywall-ui.mjs
node test/run-settings-ota.mjs
node test/run-settings-push-ui.mjs
```

## Open owner decisions

1. Create monthly Razorpay Plan IDs in Razorpay Dashboard (with UPI AutoPay enabled) and set `RZP_PLAN_*` values in Cloudflare env / `billing:cfg`.
2. Flip `RZP_SUBS_ON=1` in Cloudflare / `billing:cfg` when Razorpay plans and webhook events (`subscription.*`) are configured.
3. Flip `smd_upi_autopay` default in `upi-autopay-flags.js` when ready to ship to users (and run `npm run build:www` / `npm run sync` / OTA for mobile builds).
