# PACS-AI bridge: hospital setup

WardSynQ can plug into a hospital's own PACS-AI server (HeartWise-AI/pacs-ai-backend).
Doctors then open scans inside WardSynQ, and the AI models' results appear beside the
study as a clearly labelled draft. A doctor confirms. The AI never writes the final report.

## What the hospital does once

1. **Expose PACS-AI over https.** WardSynQ is on the internet, so it can only call a public
   https address with a publicly trusted certificate, for example
   `https://pacs.hospital.example/api`. Use PACS-AI's own nginx https boundary.
   Never expose Orthanc directly: its REST API has no auth of its own and must stay
   loopback-only inside the hospital network.
2. **Make a service user in PACS-AI** for WardSynQ, in this hospital's tenant.
   A plain USER role is enough. Do not use an owner/admin account, and do not grant
   `results.view_all` (that is for research export, which WardSynQ does not use).
3. **Sign that user in once in PACS-AI and accept its Terms and Privacy Policy.**
   Until then PACS-AI answers 428 and the bridge reports exactly that. WardSynQ never
   accepts a policy on anybody's behalf. If PACS-AI demands an interactive login
   challenge (Turnstile) for this user, exempt the service user: a server cannot answer one.
4. **In WardSynQ: Admin, Integrations, Imaging.** Choose provider
   "PACS-AI (imaging AI platform)" and enter:
   - PACS-AI API base URL (ends in `/api`)
   - Tenant ID
   - Service user email
   - Service user password (stored encrypted, never shown again)
   - Optional: OHIF viewer base URL or viewer URL template
5. **Press Test connection.** It signs in and runs one imaging search. The answer says
   plainly what failed: wrong password, policies not accepted, login challenge,
   rate-limited sign-ins, or an address WardSynQ is not allowed to call.

## How it works after that

- PACS-AI sessions die after about 15 idle minutes. WardSynQ signs in by itself, keeps
  the session in memory only, and signs in again when PACS-AI says the session died.
  Nobody retypes a password.
- Scans are read through PACS-AI's tenant-scoped DICOMweb proxy and proxied to the
  signed-in clinician. WardSynQ stores no images.
- **AI results** button beside a matched study reads the latest completed model results
  live and shows them under an "AI draft, doctor to confirm" heading. Reading is audited.
- A reporter can file those results as a **preliminary** report
  (`POST /ward/imaging-ai-report`). The findings are the models' own words under an
  AI DRAFT heading, the impression stays empty, and the radiologist's final report
  supersedes it. Filing is refused if a human report already stands on the order, if the
  study is not matched to that order, or if the patients disagree. Filing the same model
  runs twice changes nothing.

## The one number that must match

WardSynQ issues the imaging order's id as the accession number, and matches the returning
study by it. The accession number must be the same in WardSynQ, the RIS, the modality and
PACS/PACS-AI, or the study (and its AI results) will not attach to the order. This is
deliberate: a result on the wrong patient is worse than no result.

## Limits, stated plainly

- Scan viewing is verified against a live Orthanc 1.12.2 with the DICOMweb plugin
  (the same archive PACS-AI runs), configured with PACS-AI's ingest transcoding to
  Implicit VR Little Endian: a synthetic XA study uploaded to Orthanc was found by
  WardSynQ's QIDO-RS test, its series/instances and header parsed, and its WADO-RS
  multipart instance read back as a valid DICOM file in the transfer syntax the
  in-app viewer decodes (2026-12-22).
- Login and AI results are tested against a mocked transport that follows
  pacs-ai-backend v1.1.0's published routes and shapes, not yet against a live
  PACS-AI, whose full stack needs the hospital's Firebase/GCP, Mailgun and
  DockerHub accounts. First pilot hospital should run Test connection, open one
  study, and read one AI result before relying on it.
- Only studies PACS-AI holds for this tenant are visible. A study PACS-AI never
  ingested answers "not in archive", and its AI results list is empty.
- Model result shapes differ per model. WardSynQ shows the stored predictions and
  diagnosis as plain lines and drops identifiers; it does not interpret them.
- No PACS-AI code is copied into WardSynQ (PACS-AI is GPL-3.0). This is a client of its
  published HTTP API only.
