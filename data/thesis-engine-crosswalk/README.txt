THESIS ENGINE CROSSWALK - logo pack x guidelines-extract
=========================================================

Why this exists
---------------
The two packs you already have do not join up on their own:
1. india_medical_institution_logos/index.json has NO full_name,
   university_full_name, university_city or university_state fields,
   even though its INTEGRATION_PROMPT.txt says it does. Those fields
   existed in a work file that was not in the zip.
2. guidelines-extract uses short ids (knruhs, ntruhs, aiims, ...) and
   the logo pack uses long filenames, with nothing linking a college
   to the guideline JSON of its affiliating university.

This pack fixes both. It contains no logos and no guideline JSONs -
use it together with the two zips you already have.

Files
-----
- institution-registry.json / .csv : all 208 logo institutions, each with
  name, full_name (college FULL official name), category, city, state,
  university_full_name (FULL affiliating university name),
  university_city, university_state, affiliation_notes,
  filename, filepath (in the logo zip), search_terms, source URLs,
  guidelineId, guidelineFile, guidelineDegreesCovered, guidelineNote.
- crosswalk-summary.json : counts (see below).
- INTEGRATION_PROMPT.txt : corrected copy-paste prompt for your agent,
  covering BOTH packs. Use this instead of the prompt in the logo zip.

Counts (verified against both packs)
------------------------------------
- 208 logo institutions; 145 have a guidelineId, 63 are null.
- 46 of the 52 guideline ids are used by at least one logo institution.
- 6 guideline ids have no logo institution: aku_patna, icmr, nbems,
  nmc, sambalpur_univ, vnsgu. nbems/nmc/icmr are national bodies
  (apply by degree, not by institution picker). sambalpur_univ is
  superseded by ouhs for its colleges (e.g. VIMSAR). vnsgu has no
  college in the logo pack.
- All 22 AIIMS map to the single aiims guideline JSON.
- Colleges map to their affiliating university's guidelineId, except
  cmc_vellore, igmc_shimla, neigrihms, rims_imphal, rims_ranchi and
  pu_gmch (GMCH Chandigarh), which have their own JSON - see
  guidelineNote on those rows.

Null means null
---------------
guidelineId null = no guideline JSON exists for that university
(e.g. ruhs, mpmsu, uhsr, bhu_ims, guj_univ, buhs_bihar, hnbumu -
no official PDF was found). The app must show "guidelines not
available - use university default / enter manually" and must NOT
borrow another university's rules. Traps already handled:
Rajiv Gandhi University (Arunachal) is not rguhs; Saurashtra is not
vnsgu; D Y Patil Navi Mumbai is not dypatil_pune; JNIMS is not
rims_imphal; CIP Ranchi is not rims_ranchi.

Also check guidelineDegreesCovered before applying rules: several
JSONs are PhD-only (kgmu, ggsipu, mahe, meenakshi_maher,
vinayaka_vmrf, yenepoya, sri_balaji_vidyapeeth) and muhs is
UG/journal only. Do not apply those to MD/MS formatting.
