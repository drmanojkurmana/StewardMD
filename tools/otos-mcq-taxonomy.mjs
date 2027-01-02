// Otós (ENT) question-bank taxonomy for tools/otos-build-mcq.mjs. Dev-only, never shipped.
// Same scoring model as the Tokós and Narkē tables (see tools/tokos-build-mcq.mjs): topic_name
// table first, then keyword scoring, then the fallback. Subtopic ids are fixed by the Otós brief.
// `general` is the fallback and must stay small. Nose and septum sit with the sinuses in one topic,
// which keeps the bank at 16 topics with a fallback included.
export const OTOS = {
  subject: "ENT",
  outSub: "otos",
  name: "Otós",
  fallback: "general",
  subtopics: [
    { id: "ear-anatomy", group: "ear", title: { en: "Ear anatomy and physiology", hi: "कान की शरीररचना और शरीरक्रिया" } },
    { id: "hearing-tests", group: "ear", title: { en: "Hearing tests and audiometry", hi: "श्रवण परीक्षण" } },
    { id: "external-ear", group: "ear", title: { en: "External ear", hi: "बाह्य कान" } },
    { id: "middle-ear-infection", group: "ear", title: { en: "Middle ear infection", hi: "मध्य कान का संक्रमण" } },
    { id: "om-complications", group: "ear", title: { en: "Complications of otitis media", hi: "ओटिटिस मीडिया की जटिलताएँ" } },
    { id: "conductive-loss", group: "ear", title: { en: "Otosclerosis and conductive hearing loss", hi: "ओटोस्क्लेरोसिस और चालक श्रवण हानि" } },
    { id: "snhl-implant", group: "ear", title: { en: "Sensorineural hearing loss and cochlear implants", hi: "संवेदी तंत्रिका श्रवण हानि और कॉक्लियर प्रत्यारोपण" } },
    { id: "vertigo-vestibular", group: "ear", title: { en: "Vertigo and vestibular disorders", hi: "चक्कर और वेस्टिबुलर विकार" } },
    { id: "facial-nerve", group: "ear", title: { en: "Facial nerve and its disorders", hi: "चेहरे की तंत्रिका और उसके विकार" } },
    { id: "nose-sinuses", group: "nose", title: { en: "Nose, septum and sinuses", hi: "नाक, नासिकापट्ट और साइनस" } },
    { id: "epistaxis-nasopharynx", group: "nose", title: { en: "Epistaxis and nasopharynx", hi: "नकसीर और नासाग्रसनी" } },
    { id: "oral-tonsil-pharynx", group: "throat", title: { en: "Oral cavity, tonsil and pharynx", hi: "मुख गुहा, टॉन्सिल और ग्रसनी" } },
    { id: "larynx-voice", group: "throat", title: { en: "Larynx and voice", hi: "स्वरयंत्र और आवाज़" } },
    { id: "airway-tracheostomy", group: "throat", title: { en: "Airway and tracheostomy", hi: "वायुमार्ग और ट्रेकियोस्टॉमी" } },
    { id: "head-neck-tumours", group: "neck", title: { en: "Head and neck tumours and neck spaces", hi: "सिर और गर्दन के ट्यूमर और गर्दन के स्थान" } },
    { id: "general", group: "general", title: { en: "General ENT and miscellaneous", hi: "सामान्य ईएनटी और विविध" } },
  ],
  // MedMCQA topic_name (lower-cased). First match wins. Exam labels, generic names ("Ear", "Larynx",
  // "Pharynx", "Nose and PNS") and "Miscellaneous" fall through to the keywords.
  topicTable: [
    ["conductive-loss", /otosclerosis/],
    ["vertigo-vestibular", /vestibular function|menier/],
    ["facial-nerve", /facial nerve/],
    ["om-complications", /csom and its complications|complications of chronic otitis media/],
    ["head-neck-tumours", /tomour of larynx|ca larynx|tumour of nasopharynx|tumou?rs? of (nose|ear)|^tumou?rs$|benign tumou?rs|malignant tumou?rs|^glomus$|head & neck infections|deep neck space/],
    ["external-ear", /external ear/],
    ["ear-anatomy", /anatomy of (inner|middle) ear|embryology of ear|physiology of ear|fundamentals of ear|^inner ear$|neural pathway of sound/],
    ["hearing-tests", /test of hearing|physiology of hearing/],
    ["epistaxis-nasopharynx", /^epistaxis$/],
    ["nose-sinuses", /disease of external nose|anatomy of (nasal cavity|nose)|anatomy and physiology of nose|congenital anomalies of nose|^dns$|trauma of nose|^rhinitis$|nasal polyposis|^nasal polyp$|^paranasal sinuses$|granulomatous disorders of nose|rhinosporidiosis|fungal rhinosinusitis/],
    ["oral-tonsil-pharynx", /^oral cavity$|oral cavity & oesophagus|^tonsils$|^adenoids$|^oropharynx$|anatomy and physiology of pharynx/],
    ["larynx-voice", /anatomy of larynx|voice and speech|vocal fold palsy|laryngeal paralysis/],
    ["airway-tracheostomy", /congenital lesions and stridor|congenital diseases of larynx/],
  ],
  // Score per subtopic: 3 per stem hit, 2 per key-option hit, 2 per topic_name hit, +1 per explanation hit (max 3); strong x2, weak x0.5.
  // Ties go to the earlier subtopic above. Nothing scored -> `general`.
  keywords: {
    "ear-anatomy": {
      strong: ["ossicle", "malleus", "incus", "stapes", "eustachian tube", "cochlea", "organ of corti", "hair cells", "endolymph", "perilymph", "scala tympani", "scala vestibuli", "round window", "oval window", "footplate", "tympanic cavity", "mastoid antrum", "aditus", "epitympanic", "\\battic\\b", "pars flaccida", "pars tensa", "cone of light", "promontory", "tegmen", "semicircular canal", "ampulla", "crista", "otolith", "utricle", "saccule", "macula (of|in|saccul|utricul)", "spiral ganglion", "blood supply of (the )?ear", "nerve supply of (the )?ear", "development of (the )?ear", "embryology of (the )?ear", "physiology of hearing", "sound conduction", "impedance matching", "auditory ossicles"],
      weak: ["tympanic membrane", "anatomy of (the )?(ear|middle ear|inner ear)", "labyrinth"],
    },
    "hearing-tests": {
      strong: ["pure tone audiometr", "pure.?tone audiogram", "\\bpta\\b", "audiogram", "audiometr", "rine", "rinne test", "weber test", "weber's test", "tuning fork", "512 hz", "256 hz", "1024 hz", "speech audiometr", "speech reception threshold", "word recognition", "tympanometr", "impedance audiometr", "acoustic reflex", "otoacoustic emission", "\\boae\\b", "auditory brainstem response", "\\babr\\b", "ber\\b", "electrocochleograph", "loudness recruitment", "short increment sensitivity", "\\bsisi\\b", "audiology", "hearing threshold"],
      weak: ["hearing test", "decibel", "audiolog"],
    },
    "external-ear": {
      strong: ["external auditory canal", "\\beac\\b", "ear canal", "pinna", "auricle", "preauricular", "impacted wax", "cerumen", "\\bwax\\b", "otitis externa", "otomycosis", "aspergillus", "exostoz|exostosis", "keratosis obturans", "aural polyp", "furuncle", "tragus", "helix", "antihelix", "concha", "lobule of (the )?ear", "external ear", "canal wall", "tympanic notch"],
      weak: ["pinna", "ear canal"],
    },
    "middle-ear-infection": {
      strong: ["otitis media", "\\bome\\b", "otitis media with effusion", "glue ear", "secretory otitis", "acute suppurative otitis", "acute otitis media", "\\basom\\b", "\\bcsom\\b", "chronic suppurative otitis", "myringotomy", "ventilation tube", "\\bgrommet\\b", "tympanosclerosis", "adhesive otitis", "retraction pocket", "cholesteatoma", "atticoantral", "tubotympanic", "squamous otitis media", "aero.?otitis", "barotrauma.*ear", "ear.*barotrauma", "eustachian tube dysfunction", "perforation of (the )?tympanic", "central perforation", "marginal perforation", "safe ear", "unsafe ear"],
      weak: ["middle ear", "ear discharge", "perforation"],
    },
    "om-complications": {
      strong: ["mastoiditis", "coalescent mastoiditis", "bezold", "citelli", "labyrinthitis", "labyrinthine fistula", "otogenic meningitis", "brain abscess", "cerebral abscess", "temporal lobe abscess", "cerebellar abscess", "lateral sinus thrombosis", "sigmoid sinus thrombosis", "petrositis", "gradenigo", "extradural abscess", "subdural abscess", "petrous apex", "luc abscess", "zygomatic abscess", "complications? of (csom|otitis|chronic otitis)"],
      weak: ["mastoid", "intracranial complication", "extracranial complication"],
    },
    "conductive-loss": {
      strong: ["otosclerosis", "otospongiosis", "carhart", "stapedectomy", "stapedotomy", "stapes fixation", "fixation of (the )?stapes", "conductive hearing loss", "conductive loss", "air.?bone gap", "\\bab gap", "schwartze", "fenestration operation", "otoscler"],
      weak: ["conductive"],
    },
    "snhl-implant": {
      strong: ["sensorineural", "sensori.?neural", "\\bsnhl\\b", "cochlear implant", "presbycusis", "noise induced hearing loss", "\\bnihl\\b", "ototoxic", "aminoglycoside.*ear|ear.*aminoglycoside", "sudden sensorineural", "sudden hearing loss", "hearing aid", "bone anchored hearing aid", "\\bbaha\\b", "auditory brainstem implant", "hair cell (damage|loss|death)", "stria vascularis"],
      weak: ["cochlear", "implant"],
    },
    "vertigo-vestibular": {
      strong: ["vertigo", "vertiginous attack", "meniere", "benign paroxysmal positional", "\\bbppv\\b", "positional nystagmus", "vestibular neuronitis", "vestibular schwannoma", "acoustic neuroma", "caloric test", "doll.?s eye", "head impulse test", "nystagmus", "vestibular function", "electronystagmograph", "video head impulse", "dix.?hallpike", "epley", "semont", "canalithiasis", "cupulolithiasis", "motion sickness", "perilymph fistula", "vestibular paroxysmia"],
      weak: ["dizziness", "giddiness"],
    },
    "facial-nerve": {
      strong: ["facial nerve", "facial palsy", "bell'?s palsy", "house.?brackmann", "melkersson", "ramsay hunt", "genulate ganglion", "nerve to stapedius", "chorda tympani", "greater petrosal", "facial canal", "stylomastoid foramen", "facial nerve injury", "lower motor neuron.*facial|facial.*lower motor neuron"],
      weak: ["facial"],
    },
    "nose-sinuses": {
      strong: ["nasal septum", "deviated nasal septum", "deviated septum", "\\bdns\\b", "septal perforation", "septoplasty", "submucous resection", "\\bsmr\\b", "little'?s area", "kiesselbach", "turbinate", "allergic rhinitis", "vasomotor rhinitis", "atrophic rhinitis", "ozena", "rhinosinusitis", "sinusitis", "maxillary sinus", "ethmoid sinus", "frontal sinus", "sphenoid sinus", "ostiomeatal", "functional endoscopic sinus surgery", "\\bfess\\b", "caldwell.?luc", "antrochoanal", "anthrochoanal", "nasal polyp", "polyposis", "rhinoscleroma", "rhinosporidiosis", "fungal sinusitis", "mucormycosis", "csf rhinorrhoea", "csf rhinorrhea", "choanal atresia", "nasal cavity", "paranasal sinus"],
      weak: ["nasal", "\\bnose\\b", "sinus", "rhinitis"],
    },
    "epistaxis-nasopharynx": {
      strong: ["epistaxis", "nose bleed", "bleeding from (the )?nose", "nasopharynx", "nasopharyngeal", "adenoid", "adenoidectomy", "adenoid hypertrophy", "juvenile nasopharyngeal angiofibroma", "\\bjna\\b", "fossa of rosenmuller", "tornwaldt"],
      weak: ["adenoid"],
    },
    "oral-tonsil-pharynx": {
      strong: ["oral cavity", "tonsil", "tonsillitis", "tonsillopharyngitis", "tonsillectomy", "peritonsillar", "\\bquinsy\\b", "pharyngitis", "oropharyngeal", "hypopharyngeal", "\\bpharynx\\b", "palate", "\\buvula\\b", "cleft palate", "cleft lip", "submucous cleft", "velopharyngeal insufficiency", "dysphagia", "plummer.?vinson", "zenker", "pharyngeal pouch", "cricopharyngeal", "waldeyer", "lingual tonsil", "ranula", "leukoplakia", "oral thrush", "submandibular gland", "salivary gland", "sialolithiasis", "parotid gland", "glossitis", "tongue tie", "ankyloglossia"],
      weak: ["mouth", "throat", "oesophag", "esophag"],
    },
    "larynx-voice": {
      strong: ["larynx", "laryngeal", "vocal cord", "vocal fold", "hoarseness", "hoarse voice", "dysphonia", "aphonia", "laryngitis", "laryngomalacia", "\\blaryngocoele\\b|laryngocele", "laryngotracheo", "subglottic", "\\bglottis\\b", "supraglott", "epiglottis", "\\bcroup\\b", "laryngotracheobronchitis", "bacterial tracheitis", "vocal fold palsy", "recurrent laryngeal nerve", "superior laryngeal nerve", "laryngeal paralysis", "ventricle of morgagni", "arytenoid", "laryngeal inlet", "voice (disorder|abuse|rest)"],
      weak: ["hoarse", "\\bvoice\\b"],
    },
    "airway-tracheostomy": {
      strong: ["tracheostomy", "tracheotomy", "cricothyrotomy", "cricothyroidotomy", "\\bstridor\\b", "airway obstruction", "laryngeal obstruction", "foreign body in (the )?(airway|trachea|larynx|bronchus)", "tracheal stenosis", "subglottic stenosis", "laryngotracheal stenosis", "emergency.*airway|(airway|trachea).*emergency", "high tracheostomy", "low tracheostomy", "decannulat", "tracheostomy tube", "airway.*(foreign|obstruct)"],
      weak: ["trachea", "airway"],
    },
    "head-neck-tumours": {
      strong: ["carcinoma of (the )?(tongue|oral|tonsil|larynx|nasopharynx|hypopharynx|oropharynx|thyroid|salivary|parotid|nose|ear)", "squamous cell carcinoma", "\\bscc\\b", "carcinoma", "cancer", "malignan", "\\btumou?r\\b", "neoplas", "neck dissection", "radical neck dissection", "modified radical neck", "thyroid (cancer|carcinoma|nodule|swelling)", "parathyroid", "pleomorphic adenoma", "warthin", "neck (mass|lump|swelling)", "branchial cyst", "branchial fistula", "thyroglossal cyst", "thyroglossal fistula", "laryngectomy", "cervical lymphadenopathy", "deep neck (space|infection)", "retropharyngeal abscess", "parapharyngeal (space|abscess)", "glomus (tumou?r|jugulare|tympanicum)", "osteoma", "angiofibroma", "hemangioma|haemangioma"],
      weak: ["lump in (the )?neck", "metasta", "biopsy"],
    },
  },
};
