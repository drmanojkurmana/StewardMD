---
tags: [module, billing, ios, security]
---
# iOS IAP (StoreKit 2)

Native StoreKit 2 in-app purchase flow for iOS subscriptions and consumables (MaiK Token packs, FollowCare/Scribe/Messaging/Dictation packs). Purchases finish in StoreKit ONLY after `/api/billing/iap/verify` confirms 2xx from the App Store Server API, so a network failure after payment cannot lose a paid consumable.

## Flag and default

- **Flag:** None (security fix from the 2026-12-09 A-Z audit, owner-approved 2026-12-12; ships **ON** with no flag).
- **Capability gate:** `SMD_IAP.available()` is true only on iOS when `Capacitor.Plugins.Iap` is loaded (`iap.js`). On web and Android it is a no-op.

## Key files

- Native iOS plugin: `local-plugins/capacitor-iap/ios/Sources/IapPlugin/IapPlugin.swift`
  - `purchase({ productId })` resolves the verified StoreKit transaction WITHOUT calling `transaction.finish()`.
  - `finishTransaction({ transactionId })` finds the matching `UInt64` id in `Transaction.unfinished` and calls `await transaction.finish()`.
  - `unfinishedTransactions()` drains `Transaction.unfinished` for recovery.
  - `load()` runs a `Transaction.updates` task that emits `"transactionUpdated"` events to JS without finishing.
- Client bridge: `iap.js` (ES5 IIFE, `window.SMD_IAP`, loaded in `index.html` with `?v=iap4-finish-after-verify`)
  - `purchase()` / `restore()` verify via `POST /api/billing/iap/verify` first and call `finishTransaction(id)` ONLY on a confirmed 2xx (`ok && valid`), including `200 { already: true }`.
  - On app start, `onAuthStateChanged` sign-in, foreground resume (`appStateChange` / `visibilitychange`), and `transactionUpdated` events, `processUnfinished()` re-posts unfinished transactions once signed in and finishes them after 2xx confirmation.
- Server verification: `functions/_iap.js` + `functions/api/billing/[[path]].js`
  - Consumables (`isConsumableProductId`: `in.stewardmd.tokens.*`, `in.stewardmd.(care|scribe|msg|dict).<units>`) verify via `GET /inApps/v1/transactions/{id}` (prod then 404 sandbox fallback), decode `signedTransactionInfo`, and check `bundleId`, `productId`, `transactionId`, and absence of `revocationDate`.
  - Subscriptions stay on `GET /inApps/v1/subscriptions/{id}`.
  - Receipt deduplication (`iap:seen:<hash>:<expiresAt>` in KV) returns `200 { ok: true, valid: true, already: true }` for the same `uid` and `409` for a different `uid`, and deletes the marker on fulfilment error so retries succeed.

## How to test

```sh
swiftc -parse local-plugins/capacitor-iap/ios/Sources/IapPlugin/IapPlugin.swift
node --check iap.js functions/_iap.js sw.js
node --test --experimental-test-module-mocks test/iap.test.mjs test/iap-replay.test.mjs test/iap-client.test.mjs test/clinic-messaging.test.mjs test/role-tiers-billing.test.mjs
```

## Owed native verification and open items

- **Still owed (cannot be run in this workspace):**
  1. Run `npm run sync` (after `npm install`) and perform a full **Xcode build** (`ios/App/App.xcodeproj`, scheme `App`) to compile `IapPlugin.swift` against StoreKit and Capacitor 8.
  2. Run a **StoreKit sandbox purchase on a real iPhone** covering a consumable (with simulated network drop before `/api/billing/iap/verify`, then app restart to verify `Transaction.unfinished` recovery) and a subscription.
