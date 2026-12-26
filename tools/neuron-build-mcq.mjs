#!/usr/bin/env node
// Neûron question bank index. Dev-only, never shipped.
//
// The questions are the PrepNucleus neurology bank (subject ss-neurology). They stay where they are, behind that bank's
// sign-in and free limit, and neuron-bank.js reads them through PrepNucleus. This tool writes only the topic list,
// neuron/decks/mcq/index.json: names in English and Hindi and the counts. No question text is copied.
//
// RUN: node tools/neuron-build-mcq.mjs   (again after the bank version in prep.js changes)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SUBJECT = "ss-neurology";
export const OUT = path.join(ROOT, "neuron", "decks", "mcq", "index.json");
export const bankVer = () => /VER = G\.SMD_PREP_BANK_VER \|\| "(v\d+)"/.exec(fs.readFileSync(path.join(ROOT, "prep.js"), "utf8"))[1];
export const source = () => JSON.parse(fs.readFileSync(path.join(ROOT, "prep", "bank", bankVer(), SUBJECT, "index.json"), "utf8"));

// Hindi topic names, ai_drafted. Disease and test names stay in the words used on the ward.
export const HI = {
  "sne-localisation-principles": "घाव की जगह पहचानने के नियम", "sne-brainstem-cranial-nerves": "Cranial nerves और brainstem syndromes",
  "sne-spinal-cord-syndromes": "Spinal cord syndromes और घाव की जगह", "sne-cortical-syndromes": "उच्च मानसिक कार्य और cortical syndromes",
  "sne-coma-brain-death": "Coma, brain death और चेतना के विकार", "sne-csf-analysis": "Lumbar puncture और CSF की जाँच",
  "sne-eeg": "EEG", "sne-nerve-conduction-emg": "Nerve conduction, EMG और evoked potentials", "sne-neuroimaging": "न्यूरोलॉजी में इमेजिंग",
  "sne-stroke-syndromes": "Ischaemic stroke के कारण और vascular syndromes", "sne-acute-stroke-thrombolysis": "Acute ischaemic stroke और thrombolysis",
  "sne-mechanical-thrombectomy": "Endovascular thrombectomy", "sne-stroke-secondary-prevention": "दोबारा स्ट्रोक से बचाव",
  "sne-carotid-disease": "Carotid और vertebral artery की बीमारी", "sne-intracerebral-haemorrhage": "Intracerebral haemorrhage",
  "sne-subarachnoid-haemorrhage": "Subarachnoid haemorrhage और aneurysm", "sne-cerebral-venous-thrombosis": "Cerebral venous thrombosis",
  "sne-young-stroke-vasculopathies": "कम उम्र में स्ट्रोक और non-atherosclerotic vasculopathies", "sne-vascular-malformations": "दिमाग की vascular malformations",
  "sne-seizure-classification": "दौरे और epilepsy का वर्गीकरण", "sne-epilepsy-syndromes": "Epilepsy syndromes और developmental epileptic encephalopathies",
  "sne-antiseizure-drugs": "दौरे रोकने की दवाएँ", "sne-status-epilepticus": "Status epilepticus", "sne-epilepsy-surgery": "दवा से न रुकने वाली epilepsy और सर्जरी",
  "sne-epilepsy-special-populations": "महिलाओं, गर्भावस्था और बुज़ुर्गों में epilepsy", "sne-paroxysmal-mimics": "दौरे जैसे दिखने वाले दूसरे कारण",
  "sne-parkinson-disease": "Parkinson disease", "sne-atypical-parkinsonism": "Atypical parkinsonism", "sne-tremor": "कंपन (tremor)", "sne-dystonia": "Dystonia",
  "sne-chorea": "Chorea और Huntington disease", "sne-ataxias": "Cerebellar ataxias", "sne-tics-myoclonus-drug-induced": "Tics, myoclonus और दवा से होने वाले movement disorders",
  "sne-multiple-sclerosis": "Multiple sclerosis: पहचान और लक्षण", "sne-ms-therapy": "Multiple sclerosis में disease-modifying इलाज",
  "sne-nmosd-mogad": "NMOSD और MOG antibody disease", "sne-adem-other-demyelination": "ADEM और दूसरे demyelinating विकार",
  "sne-motor-neuron-disease": "ALS और motor neuron की बीमारियाँ", "sne-spinal-muscular-atrophy": "Spinal muscular atrophy", "sne-guillain-barre": "Guillain-Barré syndrome",
  "sne-cidp-immune-neuropathies": "CIDP और immune neuropathies", "sne-hereditary-neuropathies": "वंशानुगत neuropathies",
  "sne-acquired-neuropathies": "Acquired, metabolic और toxic neuropathies", "sne-myasthenia-gravis": "Myasthenia gravis",
  "sne-lems-nmj-disorders": "Lambert-Eaton और दूसरे neuromuscular junction विकार", "sne-muscular-dystrophies": "Muscular dystrophies",
  "sne-inflammatory-myopathies": "Inflammatory myopathies", "sne-metabolic-myopathies-channelopathies": "Metabolic myopathies और channelopathies",
  "sne-migraine": "Migraine", "sne-trigeminal-autonomic-cephalalgias": "Trigeminal autonomic cephalalgias और चेहरे का दर्द",
  "sne-secondary-headaches": "Secondary सिरदर्द और खतरे के संकेत", "sne-idiopathic-intracranial-hypertension": "Idiopathic intracranial hypertension",
  "sne-alzheimer-disease": "Alzheimer disease", "sne-frontotemporal-dementia": "Frontotemporal lobar degeneration",
  "sne-lewy-body-dementia": "Lewy body dementia और Parkinson disease dementia", "sne-vascular-dementia-nph": "Vascular cognitive impairment और normal pressure hydrocephalus",
  "sne-prion-rapidly-progressive": "Prion की बीमारियाँ और तेज़ी से बढ़ता dementia", "sne-bacterial-meningitis": "Acute bacterial meningitis और brain abscess",
  "sne-tuberculous-meningitis": "TB meningitis और CNS की TB", "sne-viral-encephalitis": "Viral encephalitis और meningitis",
  "sne-parasitic-infections": "Neurocysticercosis और परजीवी संक्रमण", "sne-hiv-opportunistic-neuro": "HIV और CNS के opportunistic संक्रमण",
  "sne-chronic-fungal-other-infections": "Chronic, fungal और दूसरे CNS संक्रमण", "sne-autoimmune-encephalitis": "Autoimmune encephalitis",
  "sne-paraneoplastic-syndromes": "Paraneoplastic neurological syndromes", "sne-neurology-systemic-disease": "Systemic और metabolic बीमारियों में न्यूरोलॉजी",
  "sne-autonomic-disorders": "Autonomic nervous system के विकार", "sne-gliomas": "Gliomas", "sne-other-cns-tumours": "Meningioma, CNS lymphoma, metastases और दूसरे ट्यूमर",
  "sne-neurocutaneous-syndromes": "Neurocutaneous syndromes", "sne-myelopathies": "दबाव वाली और बिना दबाव वाली myelopathies",
  "sne-craniovertebral-syrinx-hydrocephalus": "Craniovertebral junction, syringomyelia और hydrocephalus", "sne-narcolepsy-hypersomnia": "Narcolepsy और central hypersomnias",
  "sne-sleep-disorders": "Parasomnias, restless legs और नींद में साँस की दिक्कत", "sne-optic-neuropathies": "Optic neuritis और optic neuropathies",
  "sne-ocular-motor-disorders": "आँखों की गति के विकार और diplopia", "sne-pupil-visual-pathway": "पुतली और visual pathway के विकार", "sne-vertigo-neuro-otology": "Vertigo और neuro-otology",
  "sne-leukodystrophies": "Leukodystrophies", "sne-mitochondrial-disorders": "Mitochondrial न्यूरोलॉजिकल विकार", "sne-neurometabolic-storage": "Neurometabolic और storage विकार",
  "sne-developmental-neurology": "बच्चों की और विकास से जुड़ी न्यूरोलॉजी", "sne-raised-icp-neurocritical": "दिमाग का बढ़ा दबाव और neurocritical care",
  "sne-neurotrauma": "दिमाग और spinal cord की चोट", "sne-neurotoxicology": "Neurotoxicology और ज़हरीले दंश"
};

export function build(src, ver) {
  return {
    id: "mcq", v: 1, review: "ai_drafted", source: "prepnucleus", bank: ver + "/" + SUBJECT,
    licence: src.licence, citation: src.citation, modifications: src.modifications,
    counts: { total: src.counts.total, d1: src.counts.d1, d2: src.counts.d2, d3: src.counts.d3 },
    topics: src.topics.map((t) => {
      if (!HI[t.id]) throw new Error("no Hindi name for " + t.id);
      return { id: t.id, title: { en: t.title.en, hi: HI[t.id] }, group: t.group, count: t.count, file: `mcq/${t.id}.json` };
    }),
    flagLegend: src.flagLegend,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ix = build(source(), bankVer());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(ix));
  console.log(`${ix.topics.length} topics, ${ix.counts.total} questions (${ix.bank}) -> ${path.relative(ROOT, OUT)}`);
}
