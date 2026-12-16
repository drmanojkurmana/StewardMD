# GAPS - Indian medical thesis/protocol/abstract guideline extraction

Universities/institutes covered: 52 JSON files. Source PDFs processed: 102 (all 102 PDFs in the zip; none skipped). Evidence entries: 1268.
Logos: skipped in this pack per user instruction (handled in another session). No logos/ folder.

## Requested ids with NO source PDF in the zip (no JSON created, nothing invented)

- ruhs (Rajasthan University of Health Sciences) - no official PG thesis/protocol PDF was in the zip
- mpmsu (Madhya Pradesh Medical Science University) - no guideline PDF in zip
- uhsr (Pt B D Sharma UHS Rohtak) - no guideline PDF in zip
- bhu_ims (BHU Institute of Medical Sciences) - no guideline PDF in zip
- guj_univ (Gujarat University) - no guideline PDF in zip; vnsgu (Veer Narmad South Gujarat University) and msu_baroda are included instead as found
- buhs_bihar (Bihar University of Health Sciences) - no guideline PDF in zip; aku_patna (Aryabhatta Knowledge University) included as found
- hnbumu (HNB Uttarakhand Medical Education University) - no guideline PDF in zip

## 1. Key fields that are null (document does not state them)

Key fields checked: margins (formatting.marginsInch.left), font (formatting.font), spacing (formatting.lineSpacing), page limit (thesis.pageLimit.max), abstract word limit (abstract.wordLimit).
Null means the source PDF(s) do not state it - the app must not invent a value; use a labelled fallback or ask the university.

| university | null key fields |
|---|---|
| abvmu | page limit |
| aiims | page limit, abstract rules |
| aku_patna | page limit, abstract rules |
| amrita | margins, font, abstract rules |
| amru | margins, font, spacing, page limit, abstract rules |
| bfuhs | font, page limit, abstract rules |
| blde | margins, font, abstract rules |
| chettinad | abstract rules |
| cmc_vellore | margins, font, spacing, page limit, abstract rules |
| dmiher | margins, font, spacing, page limit, abstract rules |
| du_fms | margins, font, spacing, page limit, abstract rules |
| dypatil_pune | page limit, abstract rules |
| ggsipu | page limit, abstract rules |
| icmr | margins, font, spacing, page limit, abstract rules |
| igmc_shimla | margins, font, spacing, page limit, abstract rules |
| jipmer | abstract rules |
| jss_mysuru | none |
| kgmu | margins, font, spacing, page limit, abstract rules |
| kle_kaher | margins, font, abstract rules |
| knruhs | margins, font, spacing, page limit, abstract rules |
| kuhs | none |
| mahe | font, page limit |
| meenakshi_maher | abstract rules |
| msu_baroda | margins, font, spacing, page limit, abstract rules |
| muhs | margins, page limit |
| nbems | abstract rules |
| neigrihms | margins, font, spacing, page limit, abstract rules |
| nimhans | margins, font, spacing, page limit, abstract rules |
| nitte | margins, font, abstract rules |
| nmc | margins, font, spacing, page limit, abstract rules |
| ntruhs | margins, font, spacing, page limit, abstract rules |
| ouhs | margins, font, spacing, page limit, abstract rules |
| pgimer | margins, font, spacing, page limit, abstract rules |
| pravara | margins, font, abstract rules |
| pu_gmch | margins, font, spacing, page limit, abstract rules |
| rguhs | margins, font, spacing, page limit, abstract rules |
| rims_imphal | margins, font, spacing, page limit, abstract rules |
| rims_ranchi | margins, font, spacing, page limit, abstract rules |
| sambalpur_univ | margins, font, spacing, page limit, abstract rules |
| sctimst | page limit, abstract rules |
| sduaher | margins, font, abstract rules |
| sgpgi | margins, font, spacing, page limit, abstract rules |
| sri_balaji_vidyapeeth | none |
| srm | margins, font, abstract rules |
| ssuhs | margins, font, spacing, page limit, abstract rules |
| tnmgrmu | margins, abstract rules |
| tripura_univ | margins, font, spacing, page limit, abstract rules |
| univ_kashmir | margins, font, spacing, page limit, abstract rules |
| vinayaka_vmrf | margins, page limit, abstract rules |
| vnsgu | margins, font, abstract rules |
| wbuhs | page limit |
| yenepoya | none |

## 4. Coverage table

Y = at least one rule found in source PDF(s) for that section. See batch notes in section 2/3 appendix for partial / PhD-only / deadline-only qualifications - a Y does not mean complete MD/MS formatting rules.
Logo column: skipped for all (handled separately).

| university | protocol rules found | thesis rules found | abstract rules found | logo found |
|---|---|---|---|---|
| abvmu | Y | Y | Y | skipped |
| aiims | Y | Y | N | skipped |
| aku_patna | N | Y | N | skipped |
| amrita | Y | Y | N | skipped |
| amru | Y | Y | N | skipped |
| bfuhs | N | Y | N | skipped |
| blde | Y | Y | N | skipped |
| chettinad | Y | Y | Y | skipped |
| cmc_vellore | Y | N | N | skipped |
| dmiher | N | Y | N | skipped |
| du_fms | Y | Y | Y | skipped |
| dypatil_pune | Y | Y | N | skipped |
| ggsipu | N | Y | Y | skipped |
| icmr | Y | N | N | skipped |
| igmc_shimla | Y | N | N | skipped |
| jipmer | Y | Y | N | skipped |
| jss_mysuru | Y | Y | Y | skipped |
| kgmu | Y | Y | N | skipped |
| kle_kaher | Y | Y | N | skipped |
| knruhs | Y | Y | N | skipped |
| kuhs | Y | Y | Y | skipped |
| mahe | Y | Y | Y | skipped |
| meenakshi_maher | Y | Y | Y | skipped |
| msu_baroda | N | Y | N | skipped |
| muhs | Y | Y | Y | skipped |
| nbems | Y | Y | Y | skipped |
| neigrihms | N | Y | N | skipped |
| nimhans | N | N | N | skipped |
| nitte | Y | Y | N | skipped |
| nmc | N | N | N | skipped |
| ntruhs | Y | Y | N | skipped |
| ouhs | Y | Y | N | skipped |
| pgimer | Y | Y | N | skipped |
| pravara | Y | Y | N | skipped |
| pu_gmch | Y | Y | N | skipped |
| rguhs | Y | Y | N | skipped |
| rims_imphal | Y | Y | N | skipped |
| rims_ranchi | Y | N | N | skipped |
| sambalpur_univ | Y | Y | N | skipped |
| sctimst | N | Y | Y | skipped |
| sduaher | Y | Y | N | skipped |
| sgpgi | Y | Y | N | skipped |
| sri_balaji_vidyapeeth | Y | Y | Y | skipped |
| srm | Y | Y | N | skipped |
| ssuhs | Y | N | N | skipped |
| tnmgrmu | Y | Y | N | skipped |
| tripura_univ | N | N | N | skipped |
| univ_kashmir | Y | N | N | skipped |
| vinayaka_vmrf | Y | Y | Y | skipped |
| vnsgu | N | Y | N | skipped |
| wbuhs | Y | Y | Y | skipped |
| yenepoya | N | Y | Y | skipped |

## 2 and 3. Conflicts, unreadable/OCR files, and per-university detail (batch extraction notes)

The notes below are the extractors' batch records: conflicts between documents (newer kept in JSON), scanned/OCR-garbled pages read visually, PhD-only vs MD/MS scope warnings, and detailed nulls per university.


---

### batch1.md

# Batch 1 notes

Logo = skipped for all ids (handled separately; no logo PNGs created, none remain for these ids).

| id | protocol | thesis | abstract | logo | evidence |
|---|---|---|---|---|---|
| nbems | Y | Y | Y (synopsis must accompany bound thesis; no word limit/headings stated) | skipped | 45 |
| nmc | N | partial (compulsory + 20 marks + poster/paper eligibility only) | N | skipped | 13 |
| icmr | Y (ethics-review protocol contents/forms) | N | N | skipped | 21 |
| aiims | Y | Y | N | skipped | 62 |
| pgimer | Y (plan deadline only) | Y (deadline only) | N | skipped | 13 |
| jipmer | Y | Y | N | skipped | 36 |
| nimhans | N | partial (mention only) | N | skipped | 7 |

All 7 JSONs validated with python3 -m json.tool; schema keys exact; all evidence quotes <=40 words.

## Key nulls / gaps
- nbems: document year not printed (timelines note July 2020 onwards), registrarAddress, copiesRequired (protocol+thesis), plagiarism %/tool, cover colour, spine, page border, chapter/sub-heading sizes, consent languages/witness/CTRI (trial registration mentioned, CTRI not named), guide/HOD/principal/copyright certificate wording (only countersigned declaration verbatim).
- nmc: essentially all protocol/thesis-format/abstract/formatting/cover/ethics fields null - PGMER-2023 gives compulsory thesis, 20 marks, poster/paper eligibility, no format/page limit/deadline/copies/binding/plagiarism. Faculty Qualifications Regulations 2025 defines research publication for faculty only, not thesis rules.
- icmr: all thesis/abstract/formatting/cover null; degreesCovered [] (no degree-specific rules); plagiarism %/tool null (defined as misconduct only); protocol deadline/word/reference limits null.
- aiims: abstract entirely null; thesis page limit, front matter, certificate wording, plagiarism %/tool, binding, cover colour/lines/logo placement, spine, registrar address, heading sizes, page border, print sides, table/figure numbering, witness count null. Formatting found is AIIMS Raipur research-proposal scope, labelled as such, not MD/MS thesis formatting. thesis.copiesRequired=4 is PhD-only (Nagpur/Rishikesh), labelled; MD/MS thesis copies not stated.
- pgimer: no formatting/margins/font/copies/binding/cover/front matter/chapters/certificates/abstract/ethics/CTRI/consent rules in either prospectus. TURNITIN named only as library plagiarism-check software, no thesis limit.
- jipmer: abstract entirely null (Summary is a body chapter only); protocol sections/word/reference limits null (format on website, not in PDF); certificateWordingVerbatim all null (only Departmental PGRMC protocol certificate printed, preserved in protocol.requiredForms); plagiarism % null (iThenticate named); cover lines/colour/spine/border, heading sizes, table/figure numbering, consent languages/witness, registrar address null. Paper stated as Executive bond, not A4; font size given as 11/12 kept as string.
- nimhans: all protocol, thesis deadline/format/copies/binding, abstract, formatting, cover, ethics null; only MCh Neurosurgery / DM Neurology thesis mentions in INI-CET prospectus.

## Conflicts / variants (dates)
- aiims protocol copies: AIIMS Delhi IEC format (undated) 6 copies + soft copy two PDFs on single CD (kept) vs AIIMS Jammu IEC SOP v1.0 08-02-2023 (effective 10-04-2023) minimum 3 hard copies + electronic, >=14 days before IEC meeting.
- aiims Mangalagiri circular 07/11/2025: July-2025 PG/SS batch protocol hard+soft copy by 06-12-2025 (batch-specific vs generic INI-CET 4-month rule).
- aiims PhD variants (labelled PhD-only): thesis copies 4 (Nagpur Jan 2027, Rishikesh ordinance rev. April 2017); PhD protocol Nagpur within 6 months of Doctoral Committee / <=9 months registration vs Rishikesh synopsis 2 copies within 120 days; PhD max duration 5 years (Gorakhpur 2022, Nagpur 2027) vs 6 years (Bilaspur July 2026, Mangalagiri July 2026, Rishikesh 2017).
- aiims consent languages: English+Hindi (Delhi) vs English/local/vernacular (Jammu 2023, Madurai).
- icmr CTRI: 2017 guidelines broader clinical research "may be registered prospectively" vs 2018 Handbook clinical studies "should be registered prospectively... mandatory for regulatory trials"/CDSCO. JSON keeps 2018 wording first, 2017 scope noted, both evidenced.
- pgimer: no conflict; MD/MS July 2025 vs DM/MCh Jan 2024 deadlines differ by degree/session, kept separate.
- nbems, jipmer, nimhans, nmc: no internal date conflicts. NBEMS reference line garbled in extraction ("10-25 / 25 References [ICMJE style]") recorded as printed.

## Unreadable / OCR
- NMC_PGMER-2023_FAQs.pdf: scanned, no text layer. Rendered pdftoppm -png -r 150, read visually, quotes transcribed exactly (FAQ 10.04.2024 Q6 confirms 20-mark split). Gazette PDFs Hindi+English; English pages used.
- AIIMS_Mangalagiri_ThesisProtocol_SubmissionCircular_2025.pdf: pre-extracted text OCR-garbled; dates verified visually rendering p1 (07/11/2025, deadline 06-12-2025), evidence quote is visual transcription.
- AIIMS_Rishikesh_PhD_Ordinance_ThesisRules.pdf: OCR-noisy; quotes chosen from clean substrings. AIIMS Delhi IEC pp.3/6 and Raipur p.5 blank in extracted text.
- All other batch1 PDFs: clean text layers.


---

### batch2.md

# Batch 2 notes

Logo = skipped for all ids (handled separately, per user change). No logo PNGs created/kept for these ids.

| id | protocol | thesis | abstract | logo | evidence |
|---|---|---|---|---|---|
| sgpgi | Y (IEC submission) | Y (PhD only; no MD/MS/DM/MCh thesis format in files) | N | skipped | 32 |
| sctimst | N | Y (MD/DM/MCh + PhD, thorough formatting) | Y (synopsis <=6 pages, 3 months prior; no internal headings) | skipped | 44 |
| cmc_vellore | Y (IRB SOP) | N | N | skipped | 17 |
| neigrihms | N | partial Y (certificate/copyright forms, soft copy PDF <40MB, ithenticate) | N | skipped | 11 |
| du_fms | Y | Y | Y (PhD only) | skipped | 35 |
| ggsipu | N | Y (PhD only, degreesCovered=["PhD"]) | Y (required, no format stated) | skipped | 26 |
| pu_gmch | Y | Y | N (thesis abstract null; ACER journal abstract not counted) | skipped | 37 |

## Key nulls / gaps
- sgpgi: all formatting (paper/font/margins/spacing/numbering/citation), abstract all, thesis page limit, plagiarism %/tool, cover colour/spine/logo placement, registrar address. MD/MS/DM/MCh thesis format not in source files (IEC SOPs 2018 + PhD rules only).
- sctimst: protocol all null; thesis page limit, plagiarism %/tool (only plagiarism report appendix), spine, border, abstract word limit/font/margins, consent/CTRI, registrar address. Copies/soft copy from PhD Manual (labelled PhD); MD/DM/MCh doc has no copies rule.
- cmc_vellore: thesis all null, abstract all null, formatting/cover/plagiarism-limit null, degreesCovered [] (degree-agnostic IRB SOP Rev 16 Feb 2023), witness count not stated.
- neigrihms: protocol all null, abstract null, formatting all null, plagiarism % blank in form, copies/binding/cover/spine null, degreesCovered [] (blank form field), no document date. Annexure-4 absent from PDF.
- du_fms: all formatting null, MD/MS cover/binding/page limits/plagiarism %/tool/certificate wording null, MD/MS abstract format null, registrar address null. Protocol/thesis dates deferred to FMS website in 2026-27 bulletin; Batch-2024 checklist date 15/12/2026 is cohort-specific.
- ggsipu: PhD only - MD/MS rules NOT in document. Thesis deadline/page limit, plagiarism %/tool, page numbering, border, table/figure numbering, ethics/CTRI, registrar address null; abstract word limit/headings/font null.
- pu_gmch: thesis copies/soft copy/binding/cover/spine, all thesis formatting, abstract, page/word/reference limits, plagiarism % (iThenticate named, % not stated), certificate wording, front matter/body order, CTRI, registrar address null.

## Conflicts
- sctimst: main text double-spacing + single-sided (p15) vs final hardbound single-spaced double-side textbook size (p32) - both recorded with evidence. Title-page statement sec 1.3.1.2 says "Doctor of Philosophy" in MD/DM/MCh document (p19) vs MD/DM/MCh cover - cover lines from p1/p18. Synopsis contents listed but "should not include internal headings" (p20-21).
- sgpgi: none material. Two guide-certificate variants (pp32-33) both included. IEC copies 6 hard + 1 soft consistent (p70, p82).
- du_fms: no true conflict; bulletin defers dates, checklist gives cohort date. MD/MS vs MDS extension rules differ, kept separate. PhD guidelines undated.
- pu_gmch: none; PU Regulation 6.5 amendment (Senate 19.02.2023) present-vs-proposed columns resolved to proposed text.
- cmc_vellore, neigrihms, ggsipu: none.

## Unreadable / OCR
- ggsipu: scanned PDF, garbled OCR layer; pp1,3,4,5 verified visually, quotes transcribed from page image; pp6-9 certificate wording from OCR with obvious errors corrected.
- du_fms bulletin: scanned, cover/Hindi/signature OCR-garbled; thesis/protocol pp20-22 readable. Other 2 PDFs readable.
- sgpgi IEC SOPs pp3-6 blank in text layer (front matter only); rest readable.
- pu_gmch PU amendment two-column layout interleaves in text; quotes use exact contiguous fragments.
- Others (sctimst, cmc_vellore, neigrihms): clean text, none unreadable. NEIGRIHMS crest faint watermark (not extracted, logos skipped).


---

### batch3.md

# Batch 3 notes

Logo: skipped (handled separately) for all ids in this batch. No logo PNGs created.

| id | protocol rules | thesis rules | abstract rules | logo |
|---|---|---|---|---|
| knruhs | Y (deadline/channel/forms only; no synopsis sections/format) | Y (deadline + PDF/Pen Drive submission only; no format) | N | skipped |
| ntruhs | Y (topic registration deadline only; no synopsis sections/format) | Y (deadline only; no format) | N | skipped |
| rguhs | Y (full 2026 synopsis format) | Partial (deadline from draft CBME curriculum; dates circular; no thesis format) | N | skipped |
| muhs | Y but UG short-term research only, NOT MD/MS | Y but UG final report only, NOT MD/MS; PhD file is examiner assessment form only | Y but MUHS journal research-paper abstract only, NOT thesis abstract | skipped |

## Per-id gaps / conflicts

### knruhs
- Sources: PG prospectus 2026-27 (dissertation rule p25), MD/MS dissertation submission notification 05.02.2026, Super Speciality synopsis notification 01.09.2026.
- No standalone thesis/synopsis format booklet in PDFs: margins, font, spacing, page limit, chapters, certificates, cover, binding, plagiarism limit/tool, abstract rules all null.
- Paper/poster rule in prospectus p25 (one poster, one paper presentation, one research paper published/accepted/submitted for PG degree exam eligibility) has no schema field; not encoded except via source.
- No conflict found. MD/MS topic registration and Super Speciality synopsis both 6 months.

### ntruhs
- Sources: PG prospectus 2026-27 (dissertation p21-22), PhD regulations/prospectus 2026-27.
- MD/MS: no synopsis sections, thesis format, margins/font/spacing/page limit, certificates, cover, binding, copies, soft-copy, abstract rules in PDFs - all null.
- PhD rules deliberately NOT merged into MD/MS fields to avoid contaminating app: PhD synopsis submitted 3 months before final thesis, 10 copies, Annexure-8 format (Title, Guide certificate, contents, Introduction/Problem/Scope/Methodology 5-7 pp, Results 10-15 pp, Discussion 5-7 pp, Summary/Conclusions 1 p, References Vancouver 2 pp, Appendix publications/presentations), PhD thesis soft copy, guide certificate wording summary, plagiarism similarity below 15% with university-subscribed software (PhD only, p13). degreesCovered includes PhD for honesty; app must not apply PhD values to MD/MS.
- Plagiarism: prospectus p22 only cites UGC 2018 regulations in force from 2021-22, no percent/tool for MD/MS - null.
- Paper/poster: prospectus p21 at least one of poster / podium / first-author paper published-accepted for final exam eligibility; no schema field.

### rguhs
- Sources: synopsis notification 25.05.2026 effective 2026-27 (full format Annexure-2), dissertation dates circular 10.02.2025 (batch dates/fines only), draft CBME MS ENT curriculum (thesis compulsory, poster/paper/publication, thesis 6 months before exam).
- Conflict/currency caution: thesis deadline "at least six months before Theory and Clinical/Practical examination" and thesis acceptance before exam come from draft CBME curriculum citing Postgraduate Medical Education Regulations, 2000 (p81); newer 2025 circular only gives batch dates (15.02.2025-20.03.2025 with fines) and 2026 synopsis notification does not restate thesis deadline. Value kept with source flagged in JSON; verify against current NMC PGMER before app use.
- No thesis format: margins/font/spacing/page limit/chapters/certificates/cover/binding/plagiarism/abstract all null. Synopsis cover lines extracted; suggestedAppCoverStyle null (no logo/border described in format).
- Reference style allows APA 7th + DOI OR Vancouver (2026 synopsis format) - encoded as stated, not defaulted to Vancouver.
- Consent English + Kannada, IEC clearance, case proforma, guide recognition letter required uploads.

### muhs
- WARNING: no MD/MS/DNB/DM/MCh thesis or protocol format in these 3 PDFs. degreesCovered = ["UG","PhD"] honestly.
- Protocol/thesis fields = UG short-term research grant Notification 17/2012 dated 10/05/2012 only (synopsis headings, A4, Verdana/Times New Roman 12, 2 copies + CD, final dissertation 2 hard + CD). Do NOT present as MD/MS format.
- Abstract/formatting citation/table-figure fields = International Holistic Health Research Journal of MUHS author guidelines (undated) research-paper rules only (abstract 250 words OBJECTIVES/METHODS/RESULTS/CONCLUSIONS, Arial 12, double spaced, Vancouver, refs normally max 25 for full paper - no schema field). Not thesis abstract.
- PhD file Annexure-XIX is examiner thesis assessment report form only; no candidate formatting rules extracted from it.
- Font conflict is context difference, not true conflict: UG synopsis Verdana/Times 12 (2012) vs journal Arial 12 (undated); both encoded with context labels.
- MD/MS margins/font/spacing/page limit/certificates/cover/binding/plagiarism: null / not found.

## Unreadable / OCR
- None. All 11 PDFs had extractable text. No OCR needed.
- Note KNRUHS prospectus p3 heading typo "HEATLTH" in source; not used.
- MUHS UG rule p4 "before 31st June" [sic] preserved with [sic] in JSON value.
- RGUHS synopsis format p7 "7.1 Source of date" [sic] preserved.


---

### batch4.md

# Batch 4 notes (tnmgrmu, kuhs, bfuhs, wbuhs, abvmu, kgmu)

Logo: skipped for all ids (handled separately). Any logo PNGs created during extraction were deleted.

| id | protocol | thesis | abstract | logo | evidence entries |
|---|---|---|---|---|---|
| tnmgrmu | partial (topic registration only, no format booklet) | partial (Oct 2026 e-dissertation circular only) | N | skipped | 21 |
| kuhs | Y | Y | Y | skipped | 52 |
| bfuhs | partial (synopsis printing rules only) | partial (printing + certificate formats) | N | skipped | 29 |
| wbuhs | Y | Y | Y | skipped | 35 |
| abvmu | Y | Y | Y (template; required null) | skipped | 54 |
| kgmu | partial (PhD synopsis timing only) | partial (PhD only, 2013) | N | skipped | 16 |

Detail notes: batch4_tnmgrmu_bfuhs.md, batch4_kuhs_wbuhs.md, batch4_abvmu_kgmu.md (logo lines there superseded by skipped above).

## Conflicts
- bfuhs: printing guidelines "Present Instructions" (one side, double spacing) superseded by "To be revised as" (both sides, 1.5 spacing) w.e.f. May/June 2019; revised values in JSON.
- tnmgrmu: 2016 SAB rules vs 2026 session-specific e-dissertation circular (dates/fees session-specific, not standing rules). 3-year DM/MCh from 2014-15 has no dissertation per 2016 doc; 6-year MCh Neurosurgery dissertation due end of VI year.
- wbuhs: no material conflict; thesis deadline (6 months before exams) consistent 2019 vs 2024, both cited. Synopsis outline near-identical in thesis vs protocol PDF; thesis PDF version used.
- abvmu: protocol vs thesis formatting differ (synopsis Times New Roman 12/1.5/spiral; thesis Arial 12/double/one-side) - formatting object holds thesis values, synopsis values in notes.protocolFormatting evidence. DM/MCh vs MD/MS otherwise identical except cover colour/degree wording. Scanned DM/MCh letter (21.09.2024) batch-specific deadline not used as MD/MS thesis deadline (null).
- kuhs: none (single 2024 Gazette document). kgmu: none (single 2013 PhD document).

## Unreadable / scanned
- wbuhs: WBUHS_Protocol_Guidelines.pdf p.1 scanned, no text layer; read visually (Memo WBUHS/Dean/2024/0162 dated 07.05.2024, DM/MCh 2023-2026 portal 1-31 Jul 2024). Cohort dates in notes/documentYearOrCircular only.
- abvmu: ABVMU_Dissertation_DM_MCh_Guidelines.pdf pp.1-2 scanned letter, read visually; no scanned quote in evidence.
- Others fully text-readable. bfuhs two-column table interleaves; quotes verified from single-column substrings.

## Key nulls
- tnmgrmu: paper size, margins, citation, binding, copies, certificates, front matter/chapters, plagiarism limit/tool, abstract all.
- kuhs: registrar address, protocol word/reference limits, plagiarism %/tool, hard-copy number, binding/cover/spine/border/print sides.
- bfuhs: font/sizes, deadline, page limit, copies, binding type, cover colour, plagiarism, abstract all.
- wbuhs: certificate wording (types only), page limit, plagiarism, copies, soft copy, binding, cover/spine, paper size, consent/CTRI.
- abvmu: registrar address, document year, protocol deadline/reference limit, MD/MS thesis deadline, page limit, binding type, copyright/plagiarism certificate wording, witness count.
- kgmu: all formatting/abstract/cover/plagiarism/binding (PhD rules 2013; MD/MS rules not found, degreesCovered ["PhD"]).


---

### batch4_abvmu_kgmu.md

# Batch 4 - abvmu, kgmu

## abvmu - Atal Bihari Vajpayee Medical University UP, Lucknow
- Sources: ABVMU_Thesis_Guidelines.pdf (MD/MS dissertation, 17pp), ABVMU_Protocol_Guidelines.pdf (MD/MS synopsis, 8pp), ABVMU_Dissertation_DM_MCh_Guidelines.pdf (DM/MCh, 19pp incl. 2 scanned letter pages).
- Protocol: Y (MD/MS synopsis only in text; no DM/MCh synopsis sections despite source filename in INDEX). ~10 pages content excl. cover/appendices, 1 hard + 1 soft (.pdf pen drive), Vancouver, consent Hindi & English, IEC + CTRI (if applicable) in guide certificate.
- Thesis: Y (MD/MS main values; DM/MCh variant). A4 one-side, Arial 12 / titles 14 bold / subtitles 12 bold, double spacing, margins L1.5 / others 1.0in, Roman prelim + Arabic text centred, Vancouver, 1 hard + 1 soft pdf pen drive, summary separate, plagiarism report <15% (Ithinticate [sic] / Turnitin preferably), spine/side = name, degree, year.
- Abstract: Y as front-matter template page (200-300 words; Introduction/Objectives/Methods/Results/Conclusion/Keywords 5-10). abstract.required left null - inclusion in template, no explicit "required" statement.
- Logo: Y - clear coloured crest extracted from ABVMU_Thesis_Guidelines.pdf p.2 (353x354px) to guidelines-extract/logos/abvmu.png. Same crest on protocol p.5. suggestedAppCoverStyle=single_crest (one coloured logo 4.5cm below title).
- Conflicts / differences:
  - MD/MS vs DM/MCh: text-layer format otherwise identical (paper, Arial, spacing, margins, pagination, chapters, abstract, appendix, plagiarism, copies). Only differences: outer cover MD/MS white background/black printing vs DM/MCh black background/"Sliver" [sic] embossed printing; degree wording in declaration/guide certificate (MD/MS vs DM/MCh); final-year line. Main JSON values are MD/MS; DM/MCh cover difference recorded in thesis.coverColour + evidence.
  - Protocol vs thesis formatting (not a conflict, different documents): synopsis Times New Roman 12, 1.5 spacing, A4 executive bond, spiral binding with transparency front/back, page numbering bottom centre; thesis Arial 12, double spacing, one-side A4 bond min 85gm. Formatting object holds thesis values; synopsis values in notes.protocolFormatting evidence. tableFigureNumberingRule stated only for synopsis, qualified as such in JSON.
  - Chapter list duplicates "II" (Aim & Objectives and Review of literature) in both MD/MS and DM/MCh docs - kept verbatim with note.
  - Lit review note "[5-7 most recent studies]" not treated as total referenceCountLimit (null).
- Unreadable / scanned: ABVMU_Dissertation_DM_MCh_Guidelines.pdf PDF pp.1-2 are scanned letter images (no text layer), read visually: Letter No. 60 Thesis/Med/ABVMU/2024 dated 21.09.2024; 2021-batch DM/MCh dissertation to be submitted before 30th September 2024; late fees to 31 Oct / 30 Nov 2024, none accepted after 30 Nov 2024; hard copy + soft copy in pen drive + subject-wise soft copies in Zip by email from college. This is batch-specific DM/MCh only, so thesis.submissionDeadline (MD/MS main) stays null and no scanned quote was put in evidence (quotes must verify in text). Footer address CG City, Sultanpur Road, Lucknow-226002 is university address, not registrarAddress (null). Personal names/account details on scanned letter not extracted.
- Key nulls: registrarAddress, documentYearOrCircular (cover examples show [2023], synopsis batch 2023-2025, DM letter 2024 - no single document year stated), protocol.submissionDeadline, protocol.referenceCountLimit, thesis.submissionDeadline (MD/MS), thesis.pageLimit, thesis.bindingType (only synopsis spiral stated), certificate copyright/plagiarism wording, abstract.required/fileFormat/font/spacing/margins, formatting.pageBorder, ethicsConsent.witnessCount.
- Evidence: 54 entries, all quotes verified normalized in pre-extracted text on stated PDF page, <=40 words.

## kgmu - King George's Medical University, Uttar Pradesh, Lucknow
- Source: KGMU_PhD_Thesis_Rules.pdf ONLY (PhD Programme Rules and Regulations, approved Executive Council 11 Mar 2013, 15pp). degreesCovered=["PhD"] honestly. MD/MS rules NOT found in this document - do not present as MD/MS.
- Protocol: Partial - synopsis timing only (to Guide within 2 months of guide allocation; calendar Synopsis Submission August). No synopsis sections/format/copies stated. Employer certificate for external candidates at synopsis submission.
- Thesis: Partial - submission window (min ordinarily 3 years, within 6 years of registration), 4 printed copies in English + 2000-word summary to Research Cell, guide/co-guide originality certificate content prescribed (no verbatim template), 2 papers published/accepted before submission, revised thesis 4 copies not earlier than 6 months, post-award soft copy to UGC/INFLIBNET within 30 days + university website. No formatting/cover/binding/plagiarism rules at all.
- Abstract: N - no abstract stated. 2000-word summary is not recorded as abstract.wordLimit (null); noted in evidence notes.summaryNotAbstract.
- Logo: N - pdfimages shows no embedded images; title page has border only, no crest. No logo file created. suggestedAppCoverStyle null, cover lines [].
- Conflicts: none within document. Note old rules (2013).
- Unreadable: none; full text layer. Foundation-course syllabus pp.13-15 not extracted (not thesis/protocol rules).
- Key nulls: registrarAddress (Administrative Office/Research Cell address printed p.1 is not registrar), protocol word/page limit, sections, references, signatories, copies; thesis pageLimit, frontMatter, declaration/HOD/principal/copyright/plagiarism certificates, chapters, annexures, plagiarism limit/tool, binding, cover colour, spine; all abstract fields; all formatting fields (no A4 default); coverPage all; ethicsConsent all (IEC approval requirement noted in evidence, no consent languages/witness/CTRI/forms named).
- Evidence: 16 entries, all quotes verified normalized in pre-extracted text on stated PDF page, <=40 words.

Correction: logo = skipped (handled separately); any logo PNG deleted.


---

### batch4_kuhs_wbuhs.md

# Batch 4 - KUHS, WBUHS

## kuhs - Kerala University of Health Sciences, Thrissur, Kerala
- Source: KUHS_PG_Thesis_Dissertation_Regulations_2024.pdf (30pp, Kerala Gazette Extraordinary 05 Jun 2024; Notification No.10155/2022/AC1/Gen.A2/KUHS (2) dated 27 Feb 2024)
- Protocol: Y (Annexure 1 format pp.17-18; deadline cl.11 p.9: within 6 months, 4 months for 2-year candidates, +3 months grace with late fee; online submission, IEC approval required)
- Thesis: Y (cl.19-20 pp.12-15; max 200 pages incl. master sheet/appendix/addendum, no minimum; submit 6 months before final exam and >=6 months after protocol approval; soft copy pdf/odt/docx/doc via email + CD/DVD, requisite hard copies to Department - number not stated so copiesRequired null)
- Abstract: Y (front matter item iv + format p.30: max 500 words, headings A-E, keywords max 10 MeSH semicolon-separated; required=true as listed in mandated arrangement)
- Certificates/cover: Y verbatim (declaration + guide p.22, joint HoD/Principal endorsement p.23 - same wording stored in both hodCertificate and principalCertificate, plagiarism verification pp.24-25, copyright p.29, front cover p.21). Self-plagiarism exclusion/co-authors certificates pp.26-28 exist but have no schema slot; plagiarism field holds the verification certificate wording.
- Formatting: A4, Times New Roman/Arial/Tahoma, 12pt body, 14pt titles, 12pt subtitles, 1.15 spacing, margins L1.5in others 1in, Roman prelim/Arabic text numbering, Vancouver or other internationally approved style (one style only).
- Ethics/consent: consent in English + local language (translation/back-translation); IEC/IRC certificates; CTRI not mentioned (null), witness count not stated (null).
- Logo: N. Page 1 crest is the Government of Kerala emblem on the Gazette masthead, not a KUHS crest; remaining embedded image (150x150) is the Gazette QR code. No KUHS crest in PDF, cover format shows no logo/border - logoPlacement and suggestedAppCoverStyle null.
- Degrees: document covers PG courses (Basic Specialty/Super Specialty) across health-science streams; MD/MS/DM/MCh not named as such, so degreesCovered recorded descriptively, not assumed.
- Key nulls: registrarAddress (only "Thrissur" printed), protocol word/page limit and reference count limit, plagiarism % limit and tool (only "Plagiarism Policy of the University, in force" / "below accepted norms", software blank in template), copiesRequired (number not stated), binding, cover colour, spine, page border, print sides, abstract font/format/margins.
- Conflicts: none (single document). Unreadable: none; Malayalam Gazette masthead not needed.

## wbuhs - The West Bengal University of Health Sciences, Kolkata, West Bengal
- Sources: WBUHS_Thesis_Guidelines.pdf (20pp ALL-SYNOPSIS-THESIS-RULES, undated in PDF), WBUHS_Protocol_Guidelines.pdf (3pp), WBUHS_Publication_Requirement.pdf (2pp, dated 14/01/2019)
- Scope: Modern Medicine MD/MS/DM/MCh only (thesis guidelines pp.1-5). Other sections in same PDF NOT extracted/mixed: MDS (pp.6-7), MD-Homoeopathy (pp.8-11), M.Sc. Nursing (pp.12-13), MD Ayurveda (pp.14-16), Allied & Paramedical (pp.17-20). Their rules (e.g. Homoeopathy 50-200 pages A4 one-side spiral-avoided; Allied 3 hard-cover copies + pen-drive, 250-word abstract) deliberately excluded.
- Protocol: Y (synopsis pp.1-2: title page <=1p, topic <=25 words Title Case, summary <=1p with 4x100-word parts, outline items 1-9, references minimum 12-20; general instructions protocol PDF p.3: submit within specified period with fees, IEC-approved title in prescribed format, minimum 18 months work on approved proposal / 12 months 2-year exempted)
- Thesis: Y (pp.3-5: title page, certificates, declaration, acknowledgements, contents, structured abstract, Chapters 1-7, additional figures/tables, abbreviations, Vancouver references, appendices; deadline >=6 months before Theory/Practical exams; formatting Times New Roman 12/14pt, double spacing, 1.0in margins all sides, page numbers bottom centre or top right)
- Abstract: Y (structured abstract listed item 6, usually <=1000 words; required=true as listed in mandated order; headings/font/format not given - null/[])
- Certificates/cover: certificate types listed only, NO verbatim wording in any source - all certificateWordingVerbatim null. Cover/title-page lines from p.3 list; no logo placement/border/colour described - suggestedAppCoverStyle null.
- Logo: N. Crest appears in letterhead (embedded 176x96px, squashed/blurry) and as purple stamp (204x209px); both below 300px source width and not clear enough - no logo file created per threshold rule.
- Unreadable/scanned: WBUHS_Protocol_Guidelines.pdf p.1 has no text layer (scanned circular). Read visually (pdftoppm): Memo No. WBUHS/Dean/2024/0162 dated 07.05.2024, DM/MCh 2023-2026 synopsis portal 1-31 Jul 2024 (without late fee 1-15 Jul, with late fee 16-31 Jul, no submission after last date). Cohort-specific dates kept in these notes/documentYearOrCircular only; protocol.submissionDeadline uses the general text-layer rule so all evidence quotes verify in extracted text.
- Conflicts: none material. Thesis deadline consistent: 2019 publication doc ("at least six months before Theory and Clinical/Practical") and 2024 protocol general instructions ("at least 6 months prior to Theory/Practical") - newer cited first, both in evidence. Synopsis outline in thesis PDF (pp.1-2) vs protocol PDF (p.2) near-identical; thesis PDF version used (has Title page + Summary word limits).
- Key nulls: registrarAddress (university address DD-36 Sector-I Salt Lake Kolkata 700064 printed but not labelled Registrar), thesis page limit, plagiarism %/tool, copies, soft copy, binding, cover colour, spine, paper size (not stated for Modern Medicine - no A4 default), print sides, page border, sub-heading size, table/figure numbering rule, consent languages, witness count, CTRI, protocol signatories/copies, abstract headings/font/margins.
- Publication requirement (2019, no schema slot): poster + paper at national/state conference + research paper published/accepted/sent required for exam eligibility; thesis examined by 1 internal + 2 external examiners.

## Validation
- Both JSON valid (python3 -m json.tool). Schema keys exact (top + nested checked).
- Evidence: kuhs 52, wbuhs 35. Every quote <=40 words, ASCII hyphens, verified normalized-present on the stated PDF page in pre-extracted text (0 failures).

Correction: logo = skipped (handled separately); any logo PNG deleted.


---

### batch4_tnmgrmu_bfuhs.md

# Batch 4 - tnmgrmu, bfuhs

All 5 texts read in full; grep sweep done (margin/font/spacing/copies/binding/plagiarism/abstract/synopsis/deadline/Vancouver/consent/CTRI/IEC/certificate/declaration/cover/colour/soft copy/border/numbering etc). Every evidence quote verified programmatically (normalized whitespace/dashes) to appear on its stated PDF page. Both JSON validated with python3 -m json.tool; schema keys match EXTRACTION_RULES.md exactly.

## tnmgrmu - The Tamil Nadu Dr. M.G.R Medical University, Chennai
- Files: TNMGRMU_Protocol_Guidelines.pdf (52nd SAB, communicated 08.12.2016, PG clinical/non-clinical), TNMGRMU_Publication_Requirement.pdf (52nd SAB super speciality, 27.10.2016), TNMGRMU_Thesis_Guidelines.pdf (MD/MS October 2026 e-dissertation circular, 1 page).
- Protocol: PARTIAL - no protocol/synopsis format booklet. Only topic registration rule: register/send topic to University after Ethics Committee approval before 31 Dec of first PG year; one topic change with HOD justification before 31 Mar of first PG year, none after. No sections, word/page limit, forms, signatories, copies.
- Thesis: PARTIAL - October 2026 session circular only: online soft copy upload in CMS-2.0 portal, without fine 06.05.2026-06.07.2026, with fine Rs.2,500 07.07.2026-07.08.2026; 75-100 pages typed matter excluding certification, Times New Roman 12, double spacing, one side only. Fees in circular (dissertation Rs.5,000, anti-plagiarism Rs.1,000, library repository Rs.590) have no schema field - recorded here only; no plagiarism limit/tool named. Forwarded through Unit Chief/HOD/Head of Institution.
- Abstract: NO - not mentioned; abstract.required null.
- Logo: N - pdfimages shows no embedded images in any of the 3 PDFs; first pages rendered and checked, text-only letterheads, no crest. No logo file.
- Cover: not described/shown; lines [], logoPlacement null, suggestedAppCoverStyle null.
- Degrees: MD, MS, DM, M.Ch documented. PG diploma courses mentioned in 2016 letter but no diploma dissertation rule extracted.
- Not in schema but important: 3-year DM/M.Ch from 2014-15 admission - no dissertation requirement (marks removed); MCI clause 13.9 poster + paper at national/state conference + one research paper published/accepted/sent required for exam eligibility; mandatory at least one research paper in University e-journal (case reports not counted), submittable till 6 months prior to theory exam. 6-year M.Ch Neurosurgery still submits dissertation at end of VI year (6 months prior to theory) - this deadline is in thesis.submissionDeadline.
- Conflicts: none between documents. Note 2016 rules vs 2026 session-specific circular (dates/fees are session-specific, not standing rules).
- Unreadable: none; trailing blank pages in text extraction only.
- Key nulls: paperSize (not stated - not defaulted to A4), margins, heading sizes, page numbering, border, citation style, table/figure rule, copies, binding, cover colour, spine, all certificate wording, front matter/body/annexures, plagiarism limit/tool, consent/CTRI/IEC forms.

## bfuhs - Baba Farid University of Health Sciences, Faridkot, Punjab
- Files: BFUHS_Synopsis_Dissertation_Printing_Guidelines.pdf (No. 07-BFUHS/Exam/2019, 03.06.2019, effective May/June 2019 submission, all faculties Medical/Dental/Nursing/Physiotherapy), BFUHS_Thesis_Certificate_Format.pdf (No. 07-BFUHS/TH/13105, 02.11.2021, to all PG colleges).
- Protocol: PARTIAL - synopsis printing covered by same printing rules as dissertation, but no synopsis deadline/sections/limit/forms/copies stated; all protocol fields null/[].
- Thesis: PARTIAL - printing rules (revised column used): A4, print both sides, high-quality plain white bond paper min 85 gm, 1.5 spacing (long quotations/footnotes/endnotes single-spaced; double space around scientific equation calculations), margins left+right 1.5 inch, other margins 1.0 inch. Certificate/title-page formats verbatim in JSON; thesis not accepted without them. Front matter order taken from enclosed formats (title p2, declaration p3, supervisors p4, endorsement p5, copyright p6); the covering notice lists title page last.
- Abstract: NO - not mentioned; abstract.required null.
- Logo: Y - clear crest on letterhead of both PDFs (vector, no embedded raster; pdfimages empty). Cropped from 400 dpi render of printing-guidelines p1 to logos/bfuhs.png, 445x391 px, white background, legible.
- Cover: title page format only, no logo/border/colour shown or described; lines verbatim in JSON, logoPlacement null, suggestedAppCoverStyle null.
- Degrees: no specific degree named; scope is PG colleges / all faculties, all courses wherever applicable - recorded as such in degreesCovered.
- Certificate typos kept verbatim: "dessertation" (endorsement + copyright), "University of Heath Sciences" (copyright). Placeholders mapped to [Title]/[Candidate]/[Guide]/[Co-Guide]; [Degree Name]/[Degree name] kept as printed. No HOD certificate (endorsement is by Head of Institution -> principalCertificate; hodCertificate null). No plagiarism certificate.
- Conflicts: within printing guidelines, "Present Instructions" (one side, double spacing) superseded by "To be revised as" (both sides, 1.5 spacing) w.e.f. May/June 2019 - revised values in JSON. No conflict between the two documents.
- Unreadable: none. Two-column table text interleaves in extraction; quotes chosen from single-column substrings and verified.
- Key nulls: font/font sizes/heading sizes, page numbering, border, citation style, table/figure rule, thesis deadline, page limit, body chapters, annexures, plagiarism limit/tool, copies, soft copy, binding type (only binding margin stated), cover colour, spine, consent/CTRI/IEC.

Correction: logo = skipped (handled separately); any logo PNG deleted.


---

### batch5.md

# Batch 5 notes

Logo = skipped (handled separately) for all ids in this batch. No logo PNGs created in guidelines-extract/logos for these ids.

| id | protocol rules | thesis rules | abstract rules | logo |
|---|---|---|---|---|
| ssuhs | Y (research proposal format + MD/MS thesis registration form; no protocol deadline/format booklet) | N (registration form only, no thesis format/deadline) | N | skipped |
| ouhs | Y (topic registration within 6 months, logbook synopsis evaluation) | Y (deadline only: 6 months before exam; no format) | N | skipped |
| sambalpur_univ | Y (Anaesthesiology section: protocol at 3 months, contents) | Y (A4, single side, cloth/rexine binding, 4 copies, chapters, 4 months before theory exam; old 2012) | N | skipped |
| amru | Y (6 months to submit protocols, 9 months to AMRU after approvals) | Y (deadline only: 6 months before exam) | N | skipped |
| igmc_shimla | Y (IEC SOP Form IB contents, 3 copies, 3 weeks before IEC meeting, consent English+Hindi) | N (IEC/protocol only, no thesis format) | N | skipped |
| aku_patna | N | Y (PhD only: A-4, Times New Roman 12pt, 1.5 spacing, 2.5cm margins, double side, spiral copy + CD, plagiarism 20%, URKUND) | N | skipped |
| msu_baroda | N | Partial (plagiarism policy only: similarities up to 10% excluded; no thesis format, degrees not specified in doc) | N | skipped |
| vnsgu | N (topic intimation timing only, not extracted as protocol deadline) | Y (DM/MCh: 50-75 pages, double spacing, single side, 4 copies + 2 CD, 6 months before exam) | N | skipped |
| univ_kashmir | Partial (title/guide change form + brief plan contents only) | N | N | skipped |
| tripura_univ | N | Partial (thesis compulsory for MD/MS in affiliated college prospectus; no deadline/format) | N | skipped |
| rims_imphal | Y (protocol within first 6 months, MCh 2013) | Y (deadline only: 6 months before final exam; two dissertations/case studies) | N | skipped |
| rims_ranchi | Y (PhD short synopsis 1-2 pages + contents; final synopsis + supervisor consent) | N (thesis format per Ranchi University Regulations, not in PDF; paper/presentation requirement noted here only) | N | skipped |

## Conflicts / unclear
- aku_patna: plagiarism levels conflict inside same policy. PDF p4: Zero up to 20%, Low above 20-40%, Mid 40-60%, High 60-80%, Very high above 80%. PDF p5 penalties: Low above 20-50%, Mid 50-80%, High above 80%. JSON keeps limit 20% (zero level, consistent in both) and does not encode penalty bands. Earlier 30% overall plagiarism notification dated 24.07.2019 was revised by 21.10.2020 notification to UGC norms (p1). AKU PDF is scanned; text layer OCR is garbled, key formatting page (p12) and levels page (p4) were verified visually from rendered pages.
- sambalpur_univ: detailed protocol/thesis rules found in Anaesthesiology section (pp16-17) of 2012 MD/MS curriculum; other specialty sections repeat similar/generic rules with different deadlines in places (e.g. thesis at least six months before exam in some sections vs four months prior to theory exam p17). JSON uses the explicit Anaesthesiology guideline section and labels it as such. Old (2012), pre-PGMER-2023; Odisha medical colleges now under OUHS.
- amru: Community Medicine minutes say protocols submitted to AMRU 9 months after commencement after approvals, while students get 6 months to submit protocols (pp3-4). Both retained in submissionDeadline string. Thesis acceptance wording differs between sections (external reviewer vs two examiners vs three examiners) - not encoded.
- ouhs: MD Dermatology curriculum cites PG Medical Education Regulations 2000 and thesis acceptance before exam (old wording); logbook is 2023. No formatting rules in either.
- igmc_shimla: Form IA general proposals require 10 copies (p9), Form IB thesis proforma requires 3 copies (p40). JSON copiesRequired=3 for thesis protocol. CTRI mention found in text but page not verified for evidence, so ctriRequiredWhen left null.
- ssuhs: Research Guidelines are for funded research projects (faculty/students, PhD registration allowed), not MD/MS thesis format; proposal sections extracted as protocol sections with that caveat. Thesis registration form has no deadline.
- msu_baroda: plagiarism policy is university-wide, no degree specified; degreesCovered left [] rather than guessing MD/MS/PhD. 10% is "excluded" level in non-core areas; core areas zero tolerance (not encoded as limit).
- vnsgu: document is DM/MCh rules (file path syllabus 2010-2011); no protocol synopsis format, no margins/font.
- tripura_univ: source is affiliated Tripura Medical College prospectus 2024-25, not a Tripura University thesis format booklet.
- rims_ranchi / aku_patna: PhD-only rules, not MD/MS. rims_imphal: MCh only, 2013.
- univ_kashmir: only title/guide change form; brief plan contents extracted, no thesis/protocol format.

## Unreadable / OCR
- AKU_Patna_Thesis_Plagiarism_Policy.pdf: scanned, OCR text garbled; pp4 and 12 read visually. Certificate wording p8 from OCR text, lightly normalised only where OCR clearly misread (free/below).
- AMRU PDFs: scanned syllabus pages, some OCR garble on pp3-4; thesis/protocol sentences readable.
- No file was fully unreadable. Abstract rules: none found in any batch5 document (all abstract fields null/empty).
- Key nulls across batch: margins/font/spacing/page limit/abstract rules are null for all except aku_patna (margins/font/spacing), vnsgu (page limit/spacing), sambalpur_univ (A4/single side/binding/copies).


---

### batch6.md

# Batch 6 - deemed/private A

Logo: skipped for all ids (handled separately). Logo PNGs initially created for this batch were deleted.

| id | protocol | thesis | abstract | logo | evidence |
|---|---|---|---|---|---|
| amrita | Y | Y | N | skipped | 41 |
| blde | Y (synopsis only) | Y | N | skipped | 19 |
| chettinad | Y | Y | N for MD/MS (PhD synopsis abstract only, labelled) | skipped | 35 |
| dypatil_pune | Y (synopsis) | Y | N | skipped | 26 |
| dmiher | N | Y (submission schedule only) | N | skipped | 7 |
| jss_mysuru | Y | Y | Y (PhD only) | skipped | 48 |
| kle_kaher | Y | Y | N | skipped | 14 |
| mahe | Y (PhD only) | Y (PhD only) | Y (PhD only) | skipped | 34 |

Total evidence entries: 224. All 8 JSON validated with python3 -m json.tool; all quotes <=40 words; exact schema keys only.

## Per-id notes, conflicts, unreadable

### amrita
- Files: Amrita_Protocol_Template.pdf (2022, MD/MS/DM/MCh), Amrita_Thesis_Guidelines.pdf (MD Psychiatry curriculum thesis rules), Amrita_PhD-Regulations-2019.pdf.
- Protocol: synopsis within 3 months (MD Psychiatry); template max 6 pages, font size 11 (protocol only), Vancouver + superscript, max 25 references, section word limits, Form 1/PG Thesis, IRB/IEC clearance.
- Thesis: 50-150 pp excl. References/tables/Annexure, A4 single-side double spacing, spiral prohibited, 4 copies + CD soft copy, 3 months before final exam.
- PhD rules kept separate in evidence (phd.* field names), not in MD/MS fields. PhD plagiarism offence stated, no percent.
- Nulls: abstract all, cityState (Kochi only in INDEX, not PDFs), thesis margins/font/heading sizes, page numbering/border, cover lines/colour/spine, front matter, certificate verbatim, plagiarism percent/tool, CTRI, consent languages/witnesses, protocol copies.
- Conflicts/unreadable: none. Source typo "Coclusion" in quote, normalised in chapters.

### blde
- File: BLDE_Dissertation_Guidelines.pdf (MD Forensic Medicine 2023-24 curriculum, dissertation section pp15-16).
- Synopsis within 6 months in prescribed proforma (format not reproduced); thesis 50-150 pp excl. references/tables/questionnaires/annexure, A4 one-side double spacing, bound properly/spiral avoided, soft copy (format unstated), copies "adequate number" so numeric copies null, 6 months before final exam.
- Nulls: abstract all, protocol sections/limits/references/copies/signatories, margins, fonts, citation style, numbering/border, cover/spine/colour, front matter, certificate verbatim, plagiarism, CTRI/IEC/consent, registrarAddress.
- Conflicts/unreadable: none.

### chettinad
- Files: Chettinad_MDMS_Thesis_Guidelines.pdf, Chettinad_PhD_Synopsis_Thesis_Guidelines.pdf (PhD 2022, labelled "[PhD only]" in values/evidence).
- MD/MS: protocol to Dean 6 months from commencement; thesis 50-75 pp excl. certification/acknowledgements/annexure/bibliography, 4 copies 6 months before exam + 2 CD copies, hard binding; A4 bond, Times New Roman 12, double spacing, one side, margins L1.5in others 1in, page number right-bottom.
- Conflicts: thesis deadline also "end of two and a half years" (p39) vs 6 months before exam - both kept. PhD synopsis 10-15 pp (p12) vs max 20 pp (p43); PhD soft copies 6 CDs vs 2 - in evidence. MD margin wording interpreted others=1in matching PhD p50.
- Nulls: MD/MS abstract, plagiarism percent/tool, cover colour/spine, MD/MS citation style, protocol copies/reference limit, CTRI, consent languages/witness, registrarAddress, cover style.

### dypatil_pune
- File: DYPatil_Pune_Dissertation_Guidelines.pdf. Degrees: DM Nephrology only (2014-15 syllabus + Annexure I) - NOT MD/MS.
- Synopsis within 6 months of joining DM, intro <=20 lines, literature review 2 pp, references 10-12; thesis completed 9 months before, 8 bound copies (2 anonymous) 6 months before exam; black hard bind golden embossing; A4 executive bond, TNR 12/14/12, 1.5 spacing, one side, margins L1.5/R0.8/T1/B1 in, Vancouver; verbatim cover lines, logo top-centre bordered cover, single_crest.
- Unreadable: pp1-2 no text layer, read visually (title pages). Copies line "Out of 6/8 copies..." quoted as-is despite total 8. Source typos "1.5 inch" spacing, "Botton" [sic].
- Nulls: abstract all, page limit, plagiarism, soft copy, page numbering, spine, certificate verbatim, CTRI/IEC/consent, registrarAddress, protocol copies.

### dmiher
- File: DMIHER_Thesis_Submission_Schedule.pdf (Annual Academic Calendar 2019-20). Thesis content only p32 schedule: Medicine/Dental >=6 months before examination, Ayurveda >=4, Nursing/Paramedical/M.Phil (HPE) >=3.
- Name as printed: Datta Meghe Institute of Medical Sciences.
- Nulls: protocol, abstract, formatting, copies, binding, cover, plagiarism, certificates, ethics/CTRI/IEC, cityState, registrarAddress - all not in document.
- Conflicts/unreadable: none.

### jss_mysuru
- Files: JSS_Dissertation_Guidelines.pdf (PG regs 2016, MD/MS), JSS_PhD_Thesis_Formatting_Guidelines.pdf (PhD).
- MD/MS main fields: synopsis within 6 months, dissertation 6 months before final exam, 50-150 pp, 4 copies, A4 double spacing one side, bound properly/spiral avoided, Vancouver.
- PhD-only values labelled in values/evidence where possible: Arial 11, single spacing, margins L1.5in others 1in (numeric margins field is PhD only - MD/MS margins not stated), both-sides, roman/Arabic pagination, maroon cover (Medical), spine, CD-ROM, structured abstract <=500 words, plagiarism 20% Turnitin, verbatim PhD certificates/title lines. Do not apply these PhD formatting values to MD/MS without checking evidence.
- Conflicts: (1) MD/MS page limit 50-150 excl. references/tables/annexure (p9, used) vs Hospital Administration 50-80 incl. certificates/references/tables/annexure (p37). (2) Synopsis within 6 months vs Hospital Administration protocol 4-5 months. (3) Abstract headings differ p3 vs Annexure-9 (Annexure-9 used). (4) Certifying signatories guide+HOD+head of institution (p9) vs guide+HOD (p37).
- Nulls: protocol word/page limit, reference limit, protocol copies/signatories, MD/MS abstract/font/margins/cover colour/plagiarism, principal certificate, copyright, cover logo placement/style, consent/CTRI/IEC forms.

### kle_kaher
- File: KLE_KAHER_Dissertation_Guidelines.pdf (268pp ordinance 2024-25; dissertation rules pp14-16 only).
- Synopsis within 6 months; dissertation 50-150 pp excl. references/tables/questionnaires/annexures, 11 headings, A4 double spacing one side, bound properly/spiral avoided, 4 copies to Registrar (Evaluation) 6 months before final exam.
- Nulls: abstract, font/sizes, margins, numbering/border, citation style, plagiarism, soft copy, cover colour/spine/lines, certificate verbatim, protocol sections/forms beyond proforma, ethics/CTRI/consent.
- Conflicts/unreadable: none.

### mahe
- Files: MAHE_PhD-Guidelines.pdf, Manipal_MAHE_Dissertation_Byelaws.pdf (Sep 2024).
- Degrees: PhD only. Bye-laws section 16 PG dissertation assessment explicitly excludes MD/MS/MDS (p13); no MD/MS format rules in either document.
- Protocol to IPAC first semester/6th month, 15 sections, 15-20pp A4, 1in margins, headings 14 bold/sub 12 bold/text 12, 1.5 spacing; structured abstract <=2000 words; similarity <=15% Turnitin; Vancouver/Harvard/APA per DAC; synopsis PDF max 24pp; 2 copies, spiral/soft binding (bye-laws); IEC approval for human/animal work.
- Conflict/stage note: PhD Guidelines soft-copy after CDS NOC (p38) vs Sep 2024 bye-laws 2 hard copies + CD/pen-drive PDFs <20MB (p15) and 2 final hard copies after defence; copies=2, stages in softCopyFormat.
- Nulls: font family, numbering/border, table/figure numbering, cover lines/colour/spine (template annexure not reproduced), certificate verbatim, thesis page limit, CTRI, consent languages/witnesses, abstract formatting/headings.


---

### batch7.md

# Batch 7 - deemed/private B

Logo = skipped (handled separately) for all ids in this batch. Any logo PNGs initially created for these ids were deleted; none remain. Logo Y/N mentions in the part fragments below are superseded by this instruction.

| id | protocol | thesis | abstract | logo |
|---|---|---|---|---|
| meenakshi_maher | Y (PhD synopsis) | Y (PhD) | Y | skipped |
| nitte | Y | Y | N | skipped |
| pravara | Y | Y | N | skipped |
| sduaher | Y | Y | N | skipped |
| srm | Y (MD + PhD docs) | Y | N for MD (PhD abstract in notes) | skipped |
| sri_balaji_vidyapeeth | Y (PhD/MPhil synopsis) | Y | Y | skipped |
| vinayaka_vmrf | Y (PhD synopsis) | Y (PhD) | partial | skipped |
| yenepoya | N | Y (PhD) | Y | skipped |

Evidence counts: meenakshi_maher 41, nitte 18, pravara 20, sduaher 19, srm 17, sri_balaji_vidyapeeth 37, vinayaka_vmrf 41, yenepoya 39. Total 232. All JSON validated, quotes <=40 words.

Key nulls / gaps:
- nitte, pravara, sduaher, srm (MD): font, margins, abstract rules, certificate wording, plagiarism limit/tool, cover colour/spine not stated - null.
- meenakshi_maher, vinayaka_vmrf, yenepoya, sri_balaji_vidyapeeth: PhD (or PhD/MPhil) only in source PDFs; no MD/MS rules found - not presented as MD/MS.
- vinayaka_vmrf: thesis page limit, certificate wording, margins null (annexures referenced not included; synopsis margins only mm ranges).
- yenepoya: protocol rules absent; deadline/copies/plagiarism null.
- srm: MD font/margins/paper/citation null; PhD formatting kept in notes only, not as MD values.
- pravara: OCR-garbled text; only readable verbatim fragments quoted.

Conflicts (details in fragments): meenakshi synopsis 20 vs 15 pages, thesis copies 6 vs 3 vs 4, black vs white calico; vinayaka synopsis <30 vs 30 pages (kept 2025 regs), soft copy format; yenepoya front-matter order and abstract wording; srm MD vs PhD differences (not same-degree conflict).

---

## batch7_part1.md
# Batch 7 part 1 notes

## meenakshi_maher - Meenakshi_MAHER_PhD_Synopsis_Thesis_Guidelines.pdf (58 PDF pages + blank)
- Protocol (PhD synopsis): Y - deadline, sections, ref limit 15, 6 copies, RAC certificate.
- Thesis: Y - detailed PhD thesis guidelines pp.32-41, specimen cover/bonafide pp.52-55.
- Abstract: Y - required in front matter, max 4 pages (wordLimit null, page limit in evidence), Times New Roman 13, double spacing; no headings/font-size for heading/margins stated for abstract itself.
- Logo: Y - logos/meenakshi_maher.png, 670x515 PNG cropped at 300 dpi from clear MAHER crest on PDF p.1 (same crest centred on specimen cover p.54). Source embedded image 224x229 px, rendered crop is legible.
- Degrees: PhD only. No MD/MS rules in this document - do not present as MD/MS.
- Conflicts (same document, no newer date to prefer; submission clauses kept in JSON, all listed here):
  - Synopsis length: clause 15.3 (PDF p.20) hard copy not exceed 20 pages one side A4 vs guidelines 24.1 (PDF p.31) not exceed 15 pages including List of Publications. JSON wordOrPageLimit records both.
  - Thesis copies: clause 15.4 (p.20) SIX COPIES vs p.33 final bound Thesis (3 copies) vs binding specs p.41 Thesis (4 copies). JSON copiesRequired=6 (submission clause).
  - Binding/cover colour: p.20 not hard bound, thin flexible cover; p.33 bound with black calico cloth, flexible thick white art paper; p.41 bound with white calico cloth, flexible thick white art paper, black letters. JSON records white (binding specifications section) and notes black-calico clause.
  - Numbering of clauses in source is inconsistent (e.g. section 23 heading then 24.1; repeated 24.4/25.5.5) - transcribed as printed.
- Unreadable: none material; text layer good. Cover/logo/border checked visually (pp.1, 54).
- Key nulls: registrarAddress (institution address on p.49 not labelled Registrar), plagiarismLimitPercent/plagiarismToolNamed (software/threshold to be decided by Board of Management, p.20; punishment per UGC 2018 regs p.30), declaration/HOD/principal/copyright/plagiarism certificate wording (only Bonafide/guide certificate given; declaration and plagiarism undertaking mentioned p.20 without format), spineText, chapter/sub-heading sizes, abstract wordLimit/headings/margins, ethics/consent/CTRI/IEC forms (none stated; supervisor consent forms in annexures are not patient consent).
- Note: specimen cover has no candidate-name line (only "Submitted by" then degree line); lines transcribed as shown.

## nitte - Nitte_MDMS_Dissertation_Guidelines.pdf (54 PDF pages + blank)
- Protocol (synopsis): Y (brief) - within 6 months of commencement, through Guide/HoD/Head of Institution, IEC approval before submission (PDF p.24, clause 14.1.6). No synopsis sections/limit/copies/reference limit stated.
- Thesis: Y (brief) - dissertation section 14, PDF pp.23-24 only, inside MD Pharmacology curriculum / general MD/MS regulations amended upto March 2017. Headings in order, 50-200 pages excl. references/tables/questionnaires/annexures, A4 one side double spacing, bound properly (no spiral), soft copy (format unstated), submit 6 months before university exams, certified by Guide/Co-Guide, HoD, Head of Institution (no certificate wording given).
- Abstract: N - not mentioned anywhere; all abstract fields null/[].
- Logo: N - page 1 has NITTE wordmark only (embedded 275x90 px, right edge clipped in PDF, low resolution, not a crest); header marks on later pages are 144x48/43x48 px. Not extracted per >=300px/clear-crest rule.
- Conflicts: none found. Document is MD Pharmacology curriculum but Chapter I regulations are general MD/MS, so degreesCovered=["MD","MS"].
- Unreadable: none material; notifications pp.7-13 are scanned letters, not thesis-relevant. Dissertation/synopsis/protocol/ethics/plagiarism/abstract/consent/CTRI/certificate/cover/margin/font searches run over full text.
- Key nulls: registrarAddress (university address on p.1 not labelled Registrar), protocol limit/sections/copies/reference limit, front matter, all certificate wording, plagiarism limit/tool (plagiarism only listed as indiscipline, p.20), thesis copies, cover colour, spine, font/sizes, margins, page numbering, border, citation style, table/figure numbering, cover lines/logo placement/style, consent languages/witness/CTRI/IEC form names (IEC approval required but no form named).

## batch7_part2.md
# Batch 7 part 2 notes

## pravara (Pravara_Dissertation_Guidelines.pdf, 23 pp)
- protocol/synopsis: Y (brief: synopsis in prescribed proforma to Registrar (Academic) within 6 months of commencement, through proper channel; no sections/word limit/reference limit/copies/signatories stated)
- thesis/dissertation: Y (brief: headings list, 50-150 pages excl. references/tables/questionnaires/annexures, A4, double spacing, one side, bound properly/no spiral, certified by guide + HOD + head of institution, 4 copies to Registrar (Evaluation) 6 months before final exam, Vancouver references in repeated section p17)
- abstract: N (no abstract rule found; abstract.required left null)
- logo: skipped (handled separately)
- Source is MS ENT syllabus containing general PG regulations (Chapter I, section 7, PDF p4) repeated in subject section (PDF pp16-17). Dissertation rule stated for MD/MS only; DM/MCh and diploma courses are mentioned for duration/exams but no dissertation rule stated for them, so degreesCovered = MD, MS.
- Conflicts: none substantive between the two copies of the dissertation section. Vancouver style named only in the p17 copy, not p4. A4 dimensions OCR-garbled differently on p4 and p17, so dimensions not recorded, only "A4".
- OCR/unreadable: text is OCR-garbled throughout (e.g. "Registmr", "proform4", "pioposed", "disserlation", pin code and emails on p1, duplicate "vii" for Summary and unnumbered Results on p17). Evidence quotes use only readable verbatim fragments; the synopsis-deadline and prescribed-proforma points are supported by readable fragments across pp4/16 because no single clean sentence survives OCR. Document year not stated (2003 on p1 is deemed-university notification, not document year) - left null.
- Key nulls: registrarAddress (only institute address/email on cover, no registrar address block), protocol sections/limits/copies/signatories, front matter, all certificate wording (certification by guide/HOD/head stated, wording not given), plagiarism limit/tool, soft copy, cover colour/spine/cover lines/logo placement/app cover style, font/margins/page numbering/border/table-figure numbering, all abstract fields, ethics/consent/CTRI/IEC.

## sduaher (SDUAHER_Dissertation_Guidelines.pdf, 30 pp)
- protocol/synopsis: Y (brief: synopsis in prescribed proforma to Registrar (Academic) within 6 months of commencement, through proper channel; no sections/word limit/reference limit/copies/signatories stated)
- thesis/dissertation: Y (brief: headings list, 50-150 pages excl. references/tables/questionnaires/annexures, A4 8.27 x 11.69 in, double spacing, one side, bound properly/no spiral, certified by guide + HOD + head of institution, 4 copies to Registrar (Evaluation) 6 months before final exam)
- abstract: N (no abstract rule found; "abstract" on p5 describes the logo only; abstract.required left null)
- logo: skipped (handled separately)
- Source is MD Physiology curriculum containing Regulations Governing PG Degree Courses, Revised Curriculum 2015-2016 (notification dated 10.07.2015, from 2015-2016 batches). Dissertation rule (section 9, PDF pp11-12) stated for MD/MS only, so degreesCovered = MD, MS; diploma courses covered elsewhere in regulations but no dissertation rule stated for them.
- Conflicts/oddities: no substantive conflict. Physiology section (pp25-26) repeats synopsis/dissertation deadlines consistently and adds topic identification/selection in first 4 weeks and scrutiny by PG Training cum Research Committee (not recorded as signatories; subject-section detail). That section also says dissertation as per "MCI and RGUHS regulations" (legacy wording) and guide clause names "Sri Devaraj Urs University" - noted, not used. Citation style not stated (References heading only) - left null, unlike Pravara.
- OCR/unreadable: text mostly clean; minor garbles ("P.O. Training cum Research Committee" p26, "Sri DevarajUrs" spacing p1) avoided in quotes.
- Key nulls: registrarAddress (institution letterhead address only, no registrar address block), protocol sections/limits/copies/signatories, front matter, all certificate wording (certification by guide/HOD/head stated, wording not given), plagiarism limit/tool, soft copy, cover colour/spine/cover lines/logo placement/app cover style, font/margins/page numbering/border/citation style/table-figure numbering, all abstract fields, ethics/consent/CTRI/IEC.

## batch7_part3.md
# Batch 7 part 3 notes

## srm (SRM Institute of Science and Technology)
- Sources: SRM_Thesis_Guidelines.pdf (MD Community Medicine curriculum, Board of Studies 2022; thesis rules PDF pp.28-30 only, rest curriculum/exam papers), SRM_PhD-Regulations-2023.pdf, SRM_PhD-Thesis-Preparation-Manual.pdf (undated; cites 2017 PhD Regulations).
- protocol: Y (MD only in JSON: Step 5 protocol submission, Step 6 synopsis 6 months after admission; no sections/limit/copies stated for MD protocol/synopsis)
- thesis: Y (MD values in JSON: 50-75 pages excl. certification/acknowledgements/annexure/bibliography, double spacing, one side, 4 hard copies + 2 CD electronic copies, submit 6 months before theory/clinical exam, chapters a-j)
- abstract: N for MD (null in JSON; no MD abstract rule found)
- logo: Y - logos/srm.png (760x280) cropped from SRM_PhD-Regulations-2023.pdf p.1 title page, clear SRM crest + wordmark.
- degreesCovered: ["MD","PhD"]. JSON thesis/formatting/protocol values are MD values wherever MD doc states them; PhD-only values below are NOT in JSON and must not be presented as MD rules.
- PhD-only values (batch notes only):
  - Synopsis (Regulations 2023 p.12-13): after >=2 first-author peer-reviewed indexed publications + 2 conference presentations; full-time after 2 years 9 months, part-time after 3 years 3 months from registration; 6 hard copies + soft copy on CD; plagiarism check by SRMIST recommended software (no % limit, tool unnamed).
  - Thesis submission (Regulations p.13): within 6 months of synopsis; 6 hard copies + soft copy on CD; undertaking + supervisor certificate of originality/no plagiarism (software recommended by SRMIST, unnamed, no %).
  - Thesis size/format (Manual p.1-3,5-8): max 350 pages Ch.1 to Appendix; A4 297x210 mm; margins top/bottom 25-30 mm, left 35-40 mm, right 20-25 mm; Times New Roman 12, 1.5 spacing general text (single for long tables/quotes/footnotes/captions/references); page numbers upper right, lower-case Roman front matter then Arabic from Ch.1; table number/caption at top, figure at bottom, chapter-based numbering e.g. Figure 3.4; references numerical order in square brackets (not named Vancouver); 6 hard copies + PDF on CD, plus 1 hard-bound copy + PDF CD after viva.
  - Front matter order (Manual p.1): Cover & Title page, Declaration, Certificate for completion of minimum requirements, Copyright transfer certificate, Acknowledgement, Abstract, Table of Contents, List of Tables, List of Figures, List of Symbols and Abbreviations, Chapters, References, Appendices, List of Publications, Vitae.
  - Abstract (Manual p.3): required in sequence, max 4 pages, double spacing, Times New Roman 12, no citations/figures; cover problem, methods, results, conclusion/implications (no word limit/headings).
  - Binding/cover/spine (Manual p.8): evaluation copies sewn, flexible thick white art paper cover printed in black, text as title page; post-viva copy sewn hard bound dark brown soft rexin, golden letters; spine golden lettering left to right: degree title (Ph.D), candidate name, year.
  - Cover/title specimen (Manual p.10, Annexure I): [Title] / A THESIS / Submitted by / [Candidate] / [Register Number] / In Partial Fulfillment of the Requirements for the Degree of / DOCTOR OF PHILOSOPHY / Department / Faculty / SRM INSTITUTE OF SCIENCE AND TECHNOLOGY / KATTANKULATHUR-603 203 / Month Year. No logo shown on specimen, so coverPage/logoPlacement/suggestedAppCoverStyle left null/[] in JSON.
  - Certificate wording (Manual pp.11-13): verbatim Declaration by the Research Scholar (with supervisor plagiarism certificate: "free from plagiarism within permissible limits", no %), Certificate for Completion of Minimum Requirements, Copyright Transfer Certificate - all PhD-only, left null in JSON to avoid presenting as MD.
- Conflicts: MD vs PhD differ (not a same-degree conflict): pages 50-75 vs max 350; copies 4+2 CD vs 6+1 PDF CD; spacing double vs 1.5; deadline 6 months before exam vs within 6 months of synopsis. MD kept in JSON per task instruction. No conflict between PhD Regulations 2023 and Manual on copies (both 6 + CD).
- Unreadable: MD curriculum front pages (pp.1-4) are scanned/OCR-garbled in extracted text (Board of Studies lists); thesis pages 28-30 are clean text. No thesis rule relied on garbled pages. State for Kattankulathur not printed, so cityState = "Kattankulathur" only.
- Key nulls: registrarAddress, protocol limit/sections/copies, frontMatter order (MD), all certificate wording (MD), plagiarism %/tool, cover colour/spine (MD), abstract all, paper size/font/margins/page numbering/citation style (MD), ethics/consent/CTRI/IEC.

## sri_balaji_vidyapeeth (Sri Balaji Vidyapeeth)
- Source: SriBalajiVidyapeeth_Synopsis_Thesis_Guidelines.pdf, Revised Guidelines March 2019, PhD/MPhil only - no MD/MS rules in this document.
- protocol: Y as synopsis (20-30 pages incl. figures/tables/images, max 20 references, 8 headings, electronic read-only version; no deadline/copies/signatories stated)
- thesis: Y (200-250 pages including references; note "(minimum 150-maximum 250)" after references on p.6 is ambiguous - read as reference count range, not used as page exclusion; Vancouver; cream MPhil/grey PhD cover)
- abstract: Y (required in thesis sequence, structured, max 250 words, single space, no in-text citations; font/margins for abstract not stated)
- logo: Y - logos/sri_balaji_vidyapeeth.png (400x476) cropped from p.1 crest; source embedded image only 200x200 px, crest clearly legible but soft on enlargement. Cover format itself specifies "LOGO OF SBV" (single_crest).
- Conflicts: none (single document).
- Unreadable: none; clean text layer, 9 content pages.
- Key nulls: cityState/registrarAddress (not printed in PDF), protocol/thesis deadlines, copies required, binding type, spine text, plagiarism %/tool (only a compliance statement in front matter), all certificate wording verbatim (declaration/bonafide/copyright described, not quoted), abstract font/file format/margins, page border, consent languages/witness/CTRI (only Ethics committee approval signed by Secretary IEC named).

## batch7_part4.md
# Batch 7 part 4 notes

## vinayaka_vmrf - Vinayaka Mission's Research Foundation (Deemed to be University), Salem
- Sources: Vinayaka_PhD_Synopsis_Guidelines.pdf (4 pp, Annexure VI a, undated), Vinayaka_PhD_Thesis_Guidelines.pdf (30 pp, PhD Regulations 2022 revised, amended April 2025). PhD only; MD/MS rules not found - PhD rules not presented as MD/MS.
- Protocol/synopsis: Y (synopsis manual + regulations cl.14.1; mapped to protocol fields, labelled synopsis in values). Thesis: Y (regulations cl.14.2, but thesis format annexure VII a / title VII d / declaration IX / supervisor certificate X / wrapper VIII are referenced, not included). Abstract: partial Y (listed in synopsis contents only; no word limit/headings/font stated).
- Logo: Y - clear crest + name banner in synopsis PDF header (native image 597x77 px), saved logos/vinayaka_vmrf.png. Thesis regulations PDF has no images.
- Conflicts: synopsis size "<30 pages" (undated synopsis manual p1) vs "30 type written or printed pages" (2025 regulations p24) - kept newer 30 in JSON, both quoted in evidence. Synopsis soft copy "PDF & Word file in CD" (manual p1) vs "soft copy (PDF file) on CD" (manual p4) - protocol copies kept as 3 hard (+1 soft noted in evidence quote). Thesis copies 4 at submission (p25-26) vs "minimum another four hardbound copies and one soft copy (PDF/Word) before viva-voce" (p28, conditional on examiner revision wording) - kept 4, soft-copy string notes both.
- Unreadable/truncated: regulations p21-22 sentence split across pages ("Institutional ethical committee clearance is to be obtained in case of research in" / "Medicine/ Dentistry/Nursing/ Pharmacy and other areas, wherever necessary") - read as IEC clearance required where necessary; no IEC form named, so iecFormsNamed []. Synopsis sentence p24-25 also splits across pages into annexure references.
- Key nulls: registrarAddress, thesis page limit, certificate wording (annexures not included), body chapters, cover colour/spine/logo placement/style, heading sizes, page border, margins in inches (synopsis margins given only as ranges in mm: top/bottom 25-30, left 35-40, right 20-25; thesis margins referred to annexure - left null rather than converting a range), abstract word limit/font/spacing, consent languages/witness/CTRI, reference count limit, state (only "Salem" printed; cityState = Salem).
- Other kept facts: plagiarism max 10% via Drillbit, certificate enclosed at end; synopsis binding sewn flexible thick white art paper black letters; references numbered in citation order (synopsis only).

## yenepoya - Yenepoya University, Mangalore, Karnataka
- Source: Yenepoya_PhD_Thesis_Guidelines.pdf (18 pp). PhD only; MD/MS rules not found - PhD rules not presented as MD/MS. No document year printed (Appendix I example cover dated August 2011 is an example, not document year - documentYearOrCircular null).
- Protocol: N (no protocol/synopsis rules in PDF; all protocol fields null/[]). Thesis: Y. Abstract: Y (max 600 words / two pages / max 6 keywords, 1.5 spacing; headings/font not stated).
- Logo: N - PDF has no embedded images (pdfimages empty); cover only has text placeholder "UNIVERSITY EMBLEM" and 1.25 x 1.25 inch emblem size rule, no crest to extract. No logo file created.
- Conflicts (within same undated document, no newer version): front-matter order p1 (Acknowledgements before Table of Contents/Abstract; Annexures at 11 before chapters) vs preliminary-pages list p2 (Abstract V, Acknowledgements VI, Dedication VII, duplicate "IX. Abstract") - kept p1 bound arrangement in JSON. Thesis pages "NOT TO EXCEED 200-250" (p2) kept as min 200 / max 250 as printed. Abstract "about 600 words" (p1) vs "not exceeding 600 words" (p2) - kept 600.
- Unreadable: none material; Appendices V-VI (pp13-18) are a sample table of contents from an example thesis, not rules - not extracted except chapter pattern. Cover spells "KARANTAKA" [sic] - kept verbatim in cover lines, normalised to Karnataka in cityState. Co-guide certificate (Appendix III) wording identical to guide certificate (Appendix II); schema has no co-guide field, noted here.
- Key nulls: registrarAddress, document year, all protocol fields, thesis deadline, copies/soft copy, plagiarism limit/tool, spine text, abstract file format/headings/font, page border, consent languages/witness/CTRI/IEC form names (ethical clearances + informed consent copy required in appendices, no form/language named), page-limit excludes.


---

### batch7_part1.md

# Batch 7 part 1 notes

## meenakshi_maher - Meenakshi_MAHER_PhD_Synopsis_Thesis_Guidelines.pdf (58 PDF pages + blank)
- Protocol (PhD synopsis): Y - deadline, sections, ref limit 15, 6 copies, RAC certificate.
- Thesis: Y - detailed PhD thesis guidelines pp.32-41, specimen cover/bonafide pp.52-55.
- Abstract: Y - required in front matter, max 4 pages (wordLimit null, page limit in evidence), Times New Roman 13, double spacing; no headings/font-size for heading/margins stated for abstract itself.
- Logo: Y - logos/meenakshi_maher.png, 670x515 PNG cropped at 300 dpi from clear MAHER crest on PDF p.1 (same crest centred on specimen cover p.54). Source embedded image 224x229 px, rendered crop is legible.
- Degrees: PhD only. No MD/MS rules in this document - do not present as MD/MS.
- Conflicts (same document, no newer date to prefer; submission clauses kept in JSON, all listed here):
  - Synopsis length: clause 15.3 (PDF p.20) hard copy not exceed 20 pages one side A4 vs guidelines 24.1 (PDF p.31) not exceed 15 pages including List of Publications. JSON wordOrPageLimit records both.
  - Thesis copies: clause 15.4 (p.20) SIX COPIES vs p.33 final bound Thesis (3 copies) vs binding specs p.41 Thesis (4 copies). JSON copiesRequired=6 (submission clause).
  - Binding/cover colour: p.20 not hard bound, thin flexible cover; p.33 bound with black calico cloth, flexible thick white art paper; p.41 bound with white calico cloth, flexible thick white art paper, black letters. JSON records white (binding specifications section) and notes black-calico clause.
  - Numbering of clauses in source is inconsistent (e.g. section 23 heading then 24.1; repeated 24.4/25.5.5) - transcribed as printed.
- Unreadable: none material; text layer good. Cover/logo/border checked visually (pp.1, 54).
- Key nulls: registrarAddress (institution address on p.49 not labelled Registrar), plagiarismLimitPercent/plagiarismToolNamed (software/threshold to be decided by Board of Management, p.20; punishment per UGC 2018 regs p.30), declaration/HOD/principal/copyright/plagiarism certificate wording (only Bonafide/guide certificate given; declaration and plagiarism undertaking mentioned p.20 without format), spineText, chapter/sub-heading sizes, abstract wordLimit/headings/margins, ethics/consent/CTRI/IEC forms (none stated; supervisor consent forms in annexures are not patient consent).
- Note: specimen cover has no candidate-name line (only "Submitted by" then degree line); lines transcribed as shown.

## nitte - Nitte_MDMS_Dissertation_Guidelines.pdf (54 PDF pages + blank)
- Protocol (synopsis): Y (brief) - within 6 months of commencement, through Guide/HoD/Head of Institution, IEC approval before submission (PDF p.24, clause 14.1.6). No synopsis sections/limit/copies/reference limit stated.
- Thesis: Y (brief) - dissertation section 14, PDF pp.23-24 only, inside MD Pharmacology curriculum / general MD/MS regulations amended upto March 2017. Headings in order, 50-200 pages excl. references/tables/questionnaires/annexures, A4 one side double spacing, bound properly (no spiral), soft copy (format unstated), submit 6 months before university exams, certified by Guide/Co-Guide, HoD, Head of Institution (no certificate wording given).
- Abstract: N - not mentioned anywhere; all abstract fields null/[].
- Logo: N - page 1 has NITTE wordmark only (embedded 275x90 px, right edge clipped in PDF, low resolution, not a crest); header marks on later pages are 144x48/43x48 px. Not extracted per >=300px/clear-crest rule.
- Conflicts: none found. Document is MD Pharmacology curriculum but Chapter I regulations are general MD/MS, so degreesCovered=["MD","MS"].
- Unreadable: none material; notifications pp.7-13 are scanned letters, not thesis-relevant. Dissertation/synopsis/protocol/ethics/plagiarism/abstract/consent/CTRI/certificate/cover/margin/font searches run over full text.
- Key nulls: registrarAddress (university address on p.1 not labelled Registrar), protocol limit/sections/copies/reference limit, front matter, all certificate wording, plagiarism limit/tool (plagiarism only listed as indiscipline, p.20), thesis copies, cover colour, spine, font/sizes, margins, page numbering, border, citation style, table/figure numbering, cover lines/logo placement/style, consent languages/witness/CTRI/IEC form names (IEC approval required but no form named).


---

### batch7_part2.md

# Batch 7 part 2 notes

## pravara (Pravara_Dissertation_Guidelines.pdf, 23 pp)
- protocol/synopsis: Y (brief: synopsis in prescribed proforma to Registrar (Academic) within 6 months of commencement, through proper channel; no sections/word limit/reference limit/copies/signatories stated)
- thesis/dissertation: Y (brief: headings list, 50-150 pages excl. references/tables/questionnaires/annexures, A4, double spacing, one side, bound properly/no spiral, certified by guide + HOD + head of institution, 4 copies to Registrar (Evaluation) 6 months before final exam, Vancouver references in repeated section p17)
- abstract: N (no abstract rule found; abstract.required left null)
- logo: skipped (handled separately)
- Source is MS ENT syllabus containing general PG regulations (Chapter I, section 7, PDF p4) repeated in subject section (PDF pp16-17). Dissertation rule stated for MD/MS only; DM/MCh and diploma courses are mentioned for duration/exams but no dissertation rule stated for them, so degreesCovered = MD, MS.
- Conflicts: none substantive between the two copies of the dissertation section. Vancouver style named only in the p17 copy, not p4. A4 dimensions OCR-garbled differently on p4 and p17, so dimensions not recorded, only "A4".
- OCR/unreadable: text is OCR-garbled throughout (e.g. "Registmr", "proform4", "pioposed", "disserlation", pin code and emails on p1, duplicate "vii" for Summary and unnumbered Results on p17). Evidence quotes use only readable verbatim fragments; the synopsis-deadline and prescribed-proforma points are supported by readable fragments across pp4/16 because no single clean sentence survives OCR. Document year not stated (2003 on p1 is deemed-university notification, not document year) - left null.
- Key nulls: registrarAddress (only institute address/email on cover, no registrar address block), protocol sections/limits/copies/signatories, front matter, all certificate wording (certification by guide/HOD/head stated, wording not given), plagiarism limit/tool, soft copy, cover colour/spine/cover lines/logo placement/app cover style, font/margins/page numbering/border/table-figure numbering, all abstract fields, ethics/consent/CTRI/IEC.

## sduaher (SDUAHER_Dissertation_Guidelines.pdf, 30 pp)
- protocol/synopsis: Y (brief: synopsis in prescribed proforma to Registrar (Academic) within 6 months of commencement, through proper channel; no sections/word limit/reference limit/copies/signatories stated)
- thesis/dissertation: Y (brief: headings list, 50-150 pages excl. references/tables/questionnaires/annexures, A4 8.27 x 11.69 in, double spacing, one side, bound properly/no spiral, certified by guide + HOD + head of institution, 4 copies to Registrar (Evaluation) 6 months before final exam)
- abstract: N (no abstract rule found; "abstract" on p5 describes the logo only; abstract.required left null)
- logo: skipped (handled separately)
- Source is MD Physiology curriculum containing Regulations Governing PG Degree Courses, Revised Curriculum 2015-2016 (notification dated 10.07.2015, from 2015-2016 batches). Dissertation rule (section 9, PDF pp11-12) stated for MD/MS only, so degreesCovered = MD, MS; diploma courses covered elsewhere in regulations but no dissertation rule stated for them.
- Conflicts/oddities: no substantive conflict. Physiology section (pp25-26) repeats synopsis/dissertation deadlines consistently and adds topic identification/selection in first 4 weeks and scrutiny by PG Training cum Research Committee (not recorded as signatories; subject-section detail). That section also says dissertation as per "MCI and RGUHS regulations" (legacy wording) and guide clause names "Sri Devaraj Urs University" - noted, not used. Citation style not stated (References heading only) - left null, unlike Pravara.
- OCR/unreadable: text mostly clean; minor garbles ("P.O. Training cum Research Committee" p26, "Sri DevarajUrs" spacing p1) avoided in quotes.
- Key nulls: registrarAddress (institution letterhead address only, no registrar address block), protocol sections/limits/copies/signatories, front matter, all certificate wording (certification by guide/HOD/head stated, wording not given), plagiarism limit/tool, soft copy, cover colour/spine/cover lines/logo placement/app cover style, font/margins/page numbering/border/citation style/table-figure numbering, all abstract fields, ethics/consent/CTRI/IEC.


---

### batch7_part3.md

# Batch 7 part 3 notes

## srm (SRM Institute of Science and Technology)
- Sources: SRM_Thesis_Guidelines.pdf (MD Community Medicine curriculum, Board of Studies 2022; thesis rules PDF pp.28-30 only, rest curriculum/exam papers), SRM_PhD-Regulations-2023.pdf, SRM_PhD-Thesis-Preparation-Manual.pdf (undated; cites 2017 PhD Regulations).
- protocol: Y (MD only in JSON: Step 5 protocol submission, Step 6 synopsis 6 months after admission; no sections/limit/copies stated for MD protocol/synopsis)
- thesis: Y (MD values in JSON: 50-75 pages excl. certification/acknowledgements/annexure/bibliography, double spacing, one side, 4 hard copies + 2 CD electronic copies, submit 6 months before theory/clinical exam, chapters a-j)
- abstract: N for MD (null in JSON; no MD abstract rule found)
- logo: Y - logos/srm.png (760x280) cropped from SRM_PhD-Regulations-2023.pdf p.1 title page, clear SRM crest + wordmark.
- degreesCovered: ["MD","PhD"]. JSON thesis/formatting/protocol values are MD values wherever MD doc states them; PhD-only values below are NOT in JSON and must not be presented as MD rules.
- PhD-only values (batch notes only):
  - Synopsis (Regulations 2023 p.12-13): after >=2 first-author peer-reviewed indexed publications + 2 conference presentations; full-time after 2 years 9 months, part-time after 3 years 3 months from registration; 6 hard copies + soft copy on CD; plagiarism check by SRMIST recommended software (no % limit, tool unnamed).
  - Thesis submission (Regulations p.13): within 6 months of synopsis; 6 hard copies + soft copy on CD; undertaking + supervisor certificate of originality/no plagiarism (software recommended by SRMIST, unnamed, no %).
  - Thesis size/format (Manual p.1-3,5-8): max 350 pages Ch.1 to Appendix; A4 297x210 mm; margins top/bottom 25-30 mm, left 35-40 mm, right 20-25 mm; Times New Roman 12, 1.5 spacing general text (single for long tables/quotes/footnotes/captions/references); page numbers upper right, lower-case Roman front matter then Arabic from Ch.1; table number/caption at top, figure at bottom, chapter-based numbering e.g. Figure 3.4; references numerical order in square brackets (not named Vancouver); 6 hard copies + PDF on CD, plus 1 hard-bound copy + PDF CD after viva.
  - Front matter order (Manual p.1): Cover & Title page, Declaration, Certificate for completion of minimum requirements, Copyright transfer certificate, Acknowledgement, Abstract, Table of Contents, List of Tables, List of Figures, List of Symbols and Abbreviations, Chapters, References, Appendices, List of Publications, Vitae.
  - Abstract (Manual p.3): required in sequence, max 4 pages, double spacing, Times New Roman 12, no citations/figures; cover problem, methods, results, conclusion/implications (no word limit/headings).
  - Binding/cover/spine (Manual p.8): evaluation copies sewn, flexible thick white art paper cover printed in black, text as title page; post-viva copy sewn hard bound dark brown soft rexin, golden letters; spine golden lettering left to right: degree title (Ph.D), candidate name, year.
  - Cover/title specimen (Manual p.10, Annexure I): [Title] / A THESIS / Submitted by / [Candidate] / [Register Number] / In Partial Fulfillment of the Requirements for the Degree of / DOCTOR OF PHILOSOPHY / Department / Faculty / SRM INSTITUTE OF SCIENCE AND TECHNOLOGY / KATTANKULATHUR-603 203 / Month Year. No logo shown on specimen, so coverPage/logoPlacement/suggestedAppCoverStyle left null/[] in JSON.
  - Certificate wording (Manual pp.11-13): verbatim Declaration by the Research Scholar (with supervisor plagiarism certificate: "free from plagiarism within permissible limits", no %), Certificate for Completion of Minimum Requirements, Copyright Transfer Certificate - all PhD-only, left null in JSON to avoid presenting as MD.
- Conflicts: MD vs PhD differ (not a same-degree conflict): pages 50-75 vs max 350; copies 4+2 CD vs 6+1 PDF CD; spacing double vs 1.5; deadline 6 months before exam vs within 6 months of synopsis. MD kept in JSON per task instruction. No conflict between PhD Regulations 2023 and Manual on copies (both 6 + CD).
- Unreadable: MD curriculum front pages (pp.1-4) are scanned/OCR-garbled in extracted text (Board of Studies lists); thesis pages 28-30 are clean text. No thesis rule relied on garbled pages. State for Kattankulathur not printed, so cityState = "Kattankulathur" only.
- Key nulls: registrarAddress, protocol limit/sections/copies, frontMatter order (MD), all certificate wording (MD), plagiarism %/tool, cover colour/spine (MD), abstract all, paper size/font/margins/page numbering/citation style (MD), ethics/consent/CTRI/IEC.

## sri_balaji_vidyapeeth (Sri Balaji Vidyapeeth)
- Source: SriBalajiVidyapeeth_Synopsis_Thesis_Guidelines.pdf, Revised Guidelines March 2019, PhD/MPhil only - no MD/MS rules in this document.
- protocol: Y as synopsis (20-30 pages incl. figures/tables/images, max 20 references, 8 headings, electronic read-only version; no deadline/copies/signatories stated)
- thesis: Y (200-250 pages including references; note "(minimum 150-maximum 250)" after references on p.6 is ambiguous - read as reference count range, not used as page exclusion; Vancouver; cream MPhil/grey PhD cover)
- abstract: Y (required in thesis sequence, structured, max 250 words, single space, no in-text citations; font/margins for abstract not stated)
- logo: Y - logos/sri_balaji_vidyapeeth.png (400x476) cropped from p.1 crest; source embedded image only 200x200 px, crest clearly legible but soft on enlargement. Cover format itself specifies "LOGO OF SBV" (single_crest).
- Conflicts: none (single document).
- Unreadable: none; clean text layer, 9 content pages.
- Key nulls: cityState/registrarAddress (not printed in PDF), protocol/thesis deadlines, copies required, binding type, spine text, plagiarism %/tool (only a compliance statement in front matter), all certificate wording verbatim (declaration/bonafide/copyright described, not quoted), abstract font/file format/margins, page border, consent languages/witness/CTRI (only Ethics committee approval signed by Secretary IEC named).


---

### batch7_part4.md

# Batch 7 part 4 notes

## vinayaka_vmrf - Vinayaka Mission's Research Foundation (Deemed to be University), Salem
- Sources: Vinayaka_PhD_Synopsis_Guidelines.pdf (4 pp, Annexure VI a, undated), Vinayaka_PhD_Thesis_Guidelines.pdf (30 pp, PhD Regulations 2022 revised, amended April 2025). PhD only; MD/MS rules not found - PhD rules not presented as MD/MS.
- Protocol/synopsis: Y (synopsis manual + regulations cl.14.1; mapped to protocol fields, labelled synopsis in values). Thesis: Y (regulations cl.14.2, but thesis format annexure VII a / title VII d / declaration IX / supervisor certificate X / wrapper VIII are referenced, not included). Abstract: partial Y (listed in synopsis contents only; no word limit/headings/font stated).
- Logo: Y - clear crest + name banner in synopsis PDF header (native image 597x77 px), saved logos/vinayaka_vmrf.png. Thesis regulations PDF has no images.
- Conflicts: synopsis size "<30 pages" (undated synopsis manual p1) vs "30 type written or printed pages" (2025 regulations p24) - kept newer 30 in JSON, both quoted in evidence. Synopsis soft copy "PDF & Word file in CD" (manual p1) vs "soft copy (PDF file) on CD" (manual p4) - protocol copies kept as 3 hard (+1 soft noted in evidence quote). Thesis copies 4 at submission (p25-26) vs "minimum another four hardbound copies and one soft copy (PDF/Word) before viva-voce" (p28, conditional on examiner revision wording) - kept 4, soft-copy string notes both.
- Unreadable/truncated: regulations p21-22 sentence split across pages ("Institutional ethical committee clearance is to be obtained in case of research in" / "Medicine/ Dentistry/Nursing/ Pharmacy and other areas, wherever necessary") - read as IEC clearance required where necessary; no IEC form named, so iecFormsNamed []. Synopsis sentence p24-25 also splits across pages into annexure references.
- Key nulls: registrarAddress, thesis page limit, certificate wording (annexures not included), body chapters, cover colour/spine/logo placement/style, heading sizes, page border, margins in inches (synopsis margins given only as ranges in mm: top/bottom 25-30, left 35-40, right 20-25; thesis margins referred to annexure - left null rather than converting a range), abstract word limit/font/spacing, consent languages/witness/CTRI, reference count limit, state (only "Salem" printed; cityState = Salem).
- Other kept facts: plagiarism max 10% via Drillbit, certificate enclosed at end; synopsis binding sewn flexible thick white art paper black letters; references numbered in citation order (synopsis only).

## yenepoya - Yenepoya University, Mangalore, Karnataka
- Source: Yenepoya_PhD_Thesis_Guidelines.pdf (18 pp). PhD only; MD/MS rules not found - PhD rules not presented as MD/MS. No document year printed (Appendix I example cover dated August 2011 is an example, not document year - documentYearOrCircular null).
- Protocol: N (no protocol/synopsis rules in PDF; all protocol fields null/[]). Thesis: Y. Abstract: Y (max 600 words / two pages / max 6 keywords, 1.5 spacing; headings/font not stated).
- Logo: N - PDF has no embedded images (pdfimages empty); cover only has text placeholder "UNIVERSITY EMBLEM" and 1.25 x 1.25 inch emblem size rule, no crest to extract. No logo file created.
- Conflicts (within same undated document, no newer version): front-matter order p1 (Acknowledgements before Table of Contents/Abstract; Annexures at 11 before chapters) vs preliminary-pages list p2 (Abstract V, Acknowledgements VI, Dedication VII, duplicate "IX. Abstract") - kept p1 bound arrangement in JSON. Thesis pages "NOT TO EXCEED 200-250" (p2) kept as min 200 / max 250 as printed. Abstract "about 600 words" (p1) vs "not exceeding 600 words" (p2) - kept 600.
- Unreadable: none material; Appendices V-VI (pp13-18) are a sample table of contents from an example thesis, not rules - not extracted except chapter pattern. Cover spells "KARANTAKA" [sic] - kept verbatim in cover lines, normalised to Karnataka in cityState. Co-guide certificate (Appendix III) wording identical to guide certificate (Appendix II); schema has no co-guide field, noted here.
- Key nulls: registrarAddress, document year, all protocol fields, thesis deadline, copies/soft copy, plagiarism limit/tool, spine text, abstract file format/headings/font, page border, consent languages/witness/CTRI/IEC form names (ethical clearances + informed consent copy required in appendices, no form/language named), page-limit excludes.

