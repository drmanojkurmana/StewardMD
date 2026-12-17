---
tags: [module, opd, rx, sharing, ui]
status: built 2026-12-09 (flag OFF by default)
flag: smd_wa_share (client, def:false, ?washare=1); smd_wa_share_footer (client, def:true, ?washarefoot=0)
---
# WhatsApp Share

Send a prescription, follow-up / diet / lifestyle sheet, or clinical document directly from the doctor's phone to a patient or a colleague on WhatsApp, without routing anything through StewardMD servers.

## Flags and defaults
- `smd_wa_share` (`washare-flags.js`, query `?washare=1`, default **OFF**): master gate. When OFF, no WhatsApp buttons or Settings row render anywhere and no existing flow changes.
- `smd_wa_share_footer` (`washare-flags.js`, query `?washarefoot=0`, default **ON**): appends `'Sent via StewardMD'` in the message and document footer; toggleable in Settings ("WhatsApp footer signature") when `smd_wa_share` is ON.

## How it works
1. **Confirm sheet (`#smdWaShare`, `washare.js` + `washare.css`)**: shows Recipient mode (**Patient** vs **Colleague (de-identified)**), file format (**PDF** or **Image (JPEG)** where supported), optional Indian mobile number (normalised to `+91`, validated live), and an exact preview of the message and sheet before sending.
2. **Patient vs Colleague path (`washare-core.js`)**:
   - **Patient**: includes doctor's name and clinic, optional greeting + summary, and shares the generated PDF/JPEG via Capacitor Filesystem + Share (`Share.share`) or opens `https://wa.me/91<10-digit>?text=...` with zero patient/clinical PHI in the URL query string.
   - **Colleague (de-identified)**: strips patient name, phone, email, and hospital IDs (UHID/MRN/IPD/OP/bed/ward/4+ digit IDs while preserving 4-digit clinical doses like `1000 mg`) via `SMD_redactPHI` + ES5 `stripIdentifiers`, clears the patient phone number, and shows a disclosure banner on the confirm sheet.
3. **Zero StewardMD server traffic**: all PDF/JPEG rendering and Capacitor Share / `wa.me` handoff runs strictly on-device (`exportRxLocal` skips `/api/rx/issue` when sharing on WhatsApp).

## Entry points (all gated on `smd_wa_share`)
- **Rx pad (`prescription.js`)**: dock button `#rxWa` and export chooser `#rxExpWa`, supporting both PDF and JPEG and forwarding `ctx.phone`.
- **OPD EMR (`opd-emr.js`)**: Diagnosis & plan (`wa-followup`), post-consult panel (`rx-share`, `wa-followup`), and Medications / Clinic Meds tabs (`rx-share`); `personal-clinic.js`, `shared-clinic-ui.js`, and `queue.js` forward patient `phone` into `OPDEMR.openProfile`.
- **Clinical Documents (`clinical-docs.js`)**: `Send on WhatsApp` (`data-dl-act="washare"`), defaulting `referral` and `handover` to **Colleague (de-identified)** and patient-facing sheets (`handout`, `leave`, `fitness`, `consent`) to **Patient**.
- **Colleagues (`kits-share.js`)**: `Send de-identified on WhatsApp` (`data-sh-act="wa-colleague"`) in compose and `Share de-identified on WhatsApp` (`data-sh-act="wa-msg"`) when viewing a message.
- **Settings (`sidebar-redesign.js`)**: `WhatsApp footer signature` switch toggling `smd_wa_share_footer`.

## Key files
- `washare-flags.js` (`window.SMD_WA_SHARE_FLAGS`)
- `washare-core.js` (`window.SMD_WA_SHARE_CORE`: `normalizePhoneIndia`, `deidentifyText`, `deidentifyPayload`, `buildMessage`, `buildWaUrl`)
- `washare.js` (`window.SMD_WA_SHARE`), `washare.css`
- Entry-point wiring: `prescription.js`, `opd-emr.js`, `personal-clinic.js`, `shared-clinic-ui.js`, `queue.js`, `clinical-docs.js`, `kits-share.js`, `sidebar-redesign.js`, `index.html`, `sw.js`

## How to test
- Unit tests:
  `node --test --experimental-test-module-mocks test/washare-core.test.mjs test/washare-phase2.test.mjs`
- Headless Chrome UI + compliance check (390px light & dark, flag off vs on, 44px+ targets, 16px input, reduced motion, zero `/api/` calls):
  `node test/run-washare-ui.mjs`
- Bundle check: `npm run build:www` copies `washare*.js`, `washare.css`, and `index.html` into `www/`.

## Open owner decisions
- When ready to roll out to clinicians, flip `smd_wa_share.def` from `false` to `true` in `washare-flags.js` (and bump `?v=` in `index.html` + `CACHE` in `sw.js`).
- Confirm on a physical iOS and Android device that `Capacitor.Plugins.Share.share` displays WhatsApp with the attached PDF/JPEG and text cleanly across iOS Share Sheet and Android Intent chooser.

Deps: [[Clinical Documents]] · [[Colleagues]] · [[Settings]] · [[Flags]].
