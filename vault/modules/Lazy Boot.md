---
tags: [module, performance, startup]
status: built 2026-12-12 on branch add-p1startup (flag OFF for owner phone testing)
flag: smd_lazy_boot (client, def:false, ?lazyboot=1|0 / ?smd_lazy_boot=1|0; per-module kill switch smd_lazy_boot_<name>="0" / ?lazyboot_<name>=0)
---
# Lazy Boot

Defers non-shell module `<script>` tags in `index.html` until first open, keeping Home, shell, auth, navigation, and anything Home renders loaded at launch (`window.SMD_LAZY_BOOT` in `lazy-boot.js`).

## How it works
- **Flag OFF (default):** `SMD_LAZY_BOOT.block(name, srcs, opts)` `document.write()`s the exact `<script src="..." defer></script>` tags at the same position in `index.html` and installs no stubs. Boot behaviour is unchanged.
- **Flag ON (`smd_lazy_boot=1` or `?lazyboot=1`):** Defers 39 module groups (241 scripts across Wave 1 and Wave 2). Installs small stand-in stubs for each module's public globals, flag readers, and sign-out data wipes (`SMD_SURGX_STORE`, `SMD_SURGX_BACKUP`, `SMD_PGLOG_STORE`, plus `smd:signout` IndexedDB/localStorage cleanup).
- **On-demand loading:** First open, deep link, search hit, notification tap, or MaiK action calls `SMD_LAZY_BOOT.load(name)` / stub method, resolves `deps` first, injects `<script>` tags with `async = false` (preserving execution order, deduplicating by base path, retrying only failed scripts) behind `SMD_LOADER.during()`, then forwards to the real implementation.
- **Returning-user onboarding deferral:** `onboard` (7 scripts) is deferred for returning users (`stewardmd_account` or `stewardmd_guest_used` present) unless `?tour=1` or `?ob2=1` is set.
- **Per-module kill switch:** `localStorage.smd_lazy_boot_<name> = "0"` or `?lazyboot_<name>=0` forces that single module to load eagerly at boot while others remain lazy.

## Wave 1 and Wave 2 module groups (39 blocks, 241 scripts)
- **Wave 1 (13 modules):** `fundx`, `kardiox`, `thorex`, `sknx`, `clinix`, `surgx`, `pglog`, `cme`, `followcare`, `queue`, `clinic`, `atlas`, `ophthalmos`.
- **Wave 2 (26 modules):** `ward`, `icu`, `onco_dose`, `opd_emr`, `onco`, `calculators`, `drugs_ddi`, `rx`, `voice`, `workspaces`, `specialty_kits`, `clinical_docs`, `review_desk`, `bulletins`, `mail`, `kits_share`, `dose_calc`, `adult_ref`, `govschemes`, `electrolytes`, `ipathway`, `kb_protocols`, `fig_viewer`, `icd`, `antibiogram`, `onboard`.

## Key files
- `lazy-boot.js` — flag reader, ordered script loader, deduplication/retry, `STUBS` registry.
- `index.html` — loads `lazy-boot.js` synchronously after `fastup-lazy.js` and groups the 39 blocks via `SMD_LAZY_BOOT.block(...)`.
- Caller / safety integrations: `experimental-beta-notice.js` (wraps real imaging `open()` after stub replacement), `home.js`, `digest.js`, `queue.js`, `search.js`, `edge-router.js`, `kb/ai/maik-copilot.js`, `api.js`, `reasoning.js`, `sidebar-redesign.js`, `prescription.js`, `rxchoice-ui.js`.
- `sw.js` — `CACHE` bumped (`-lazyboot3`).

## Measured impact (`bench/boot/run.mjs --cpu 4 --runs 2`, `?lazyboot=0` vs `?lazyboot=1`)
- Boot JS files: `508 -> 273` (`490 -> 248` `<script src>` tags for returning users in `test/run-lazy-boot-ui.mjs`).
- Boot JS bytes: `65.4 -> 52.2` MB.
- Post-GC JS heap: `158 -> 137/138` MB.
- Blocked long-task time: `414/464 -> 337/374` ms; DOM nodes: `2583/2673 -> 2346`; observers: `52 -> 43`.

## How to test
- Unit tests: `node --test --experimental-test-module-mocks --experimental-sqlite test/lazy-boot.test.mjs`
- Headless UI suite (flag OFF baseline + flag ON opening all rendered Home tiles and all 39 lazy modules with 0 uncaught errors): `node test/run-lazy-boot-ui.mjs`
- Boot benchmark: `node bench/boot/run.mjs --cpu 4 --runs 2 --qs "?lazyboot=0"` and `--qs "?lazyboot=1"`

## Open owner decisions
- Test on iOS and Android devices (`localStorage.setItem("smd_lazy_boot", "1")` in WebView console, then reload) before flipping `smd_lazy_boot` default ON.
