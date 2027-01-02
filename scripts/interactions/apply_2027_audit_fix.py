#!/usr/bin/env python3
"""2027-01-02 audit fix delta for StewardMD interactions dataset.
Applies identical changes to shipped artifacts + curated/ sources.
Clinical content: FDA labels (openFDA/DailyMed), ONC high-priority list.
No rule is marked clinician-signed here; new major/contra rules enter
signoff.json as pending for owner review."""
import json, re, collections, copy

W='.'
def load(p): return json.load(open(p))
def save(p,j): json.dump(j,open(p,'w'),indent=2,ensure_ascii=False); open(p,'a').write('\n')

IR=load('data/interaction-rules.json')
mech=load('scripts/interactions/curated/mechanism_rules.json')
legacy=load('scripts/interactions/curated/legacy_rules.json')
ov=load('scripts/interactions/curated/curated_overrides.json')
signoff=load('scripts/interactions/curated/signoff.json')
sources=load('scripts/interactions/curated/sources.json')

# ---------- sources: replace CredibleMeds (licence unresolved) with FDA labels ----------
FDA_QT={"id":"fda-qt-labeling","title":"FDA prescribing information: QT prolongation warnings (DailyMed / openFDA)",
 "org":"U.S. Food & Drug Administration","version":"current US labels, curated 2027-01-02",
 "license":"U.S. Government work: public domain"}
sources['sources']=[s for s in sources['sources'] if s['id']!='crediblemeds-qtdrugs']+[FDA_QT]
IR['sources']=[s for s in IR['sources'] if s['id']!='crediblemeds-qtdrugs']
if not any(s['id']=='fda-qt-labeling' for s in IR['sources']): IR['sources'].append(FDA_QT)

# ---------- class pins ----------
PINS={
 # inducers
 'rifampin':['cyp3a4_inducer','cyp3a4_strong_inducer','pgp_inducer','cyp2c9_inducer','cyp2c19_inducer','cyp1a2_inducer'],
 'rifampicin':['cyp3a4_inducer','cyp3a4_strong_inducer','pgp_inducer'],
 'carbamazepine':['cyp3a4_inducer','cyp3a4_strong_inducer','pgp_inducer','antiepileptic'],
 'phenytoin':['cyp3a4_inducer','cyp3a4_strong_inducer','pgp_inducer','antiepileptic','cyp2c9_substrate'],
 'fosphenytoin':['cyp3a4_inducer','antiepileptic'],
 'phenobarbital':['cyp3a4_inducer','cyp3a4_strong_inducer','antiepileptic','barbiturate','cns_depressant'],
 'primidone':['cyp3a4_inducer','antiepileptic','barbiturate','cns_depressant'],
 "st john's wort":['cyp3a4_inducer','cyp3a4_strong_inducer','pgp_inducer','serotonergic'],
 'enzalutamide':['cyp3a4_inducer','cyp3a4_strong_inducer'],
 'mitotane':['cyp3a4_inducer','cyp3a4_strong_inducer'],
 'bosentan':['cyp3a4_inducer','cyp2c9_inducer'],
 'efavirenz':['cyp3a4_inducer','antiretroviral'],
 'nevirapine':['cyp3a4_inducer','antiretroviral'],
 'etravirine':['cyp3a4_inducer','antiretroviral'],
 'modafinil':['cyp3a4_inducer'],
 'oxcarbazepine':['cyp3a4_inducer','antiepileptic'],
 'eslicarbazepine':['cyp3a4_inducer','antiepileptic'],
 'rufinamide':['cyp3a4_inducer','antiepileptic'],
 'cenobamate':['cyp3a4_inducer','antiepileptic','cns_depressant'],
 'topiramate':['cyp3a4_inducer','antiepileptic','carbonic_anhydrase_inhibitor'],
 'valproic acid':['antiepileptic','cyp2c9_inhibitor','ugt_inhibitor'],
 'lamotrigine':['antiepileptic'],
 'levetiracetam':['antiepileptic'],
 'lacosamide':['antiepileptic','pr_prolonging'],
 'zonisamide':['antiepileptic','carbonic_anhydrase_inhibitor'],
 'perampanel':['antiepileptic','cyp3a4_inducer'],
 'vigabatrin':['antiepileptic'],
 'tiagabine':['antiepileptic'],
 'gabapentin':['gabapentinoid','cns_depressant'],
 'pregabalin':['gabapentinoid','cns_depressant'],
 'mirogabalin':['gabapentinoid','cns_depressant'],
 'meropenem':['carbapenem','antibiotic'],
 'imipenem':['carbapenem','antibiotic'],
 'ertapenem':['carbapenem','antibiotic'],
 'doripenem':['carbapenem','antibiotic'],
 # absorption cations / binders
 'ferrous sulfate':['cation','iron_salt'],'ferrous fumarate':['cation','iron_salt'],
 'ferrous gluconate':['cation','iron_salt'],'ferric carboxymaltose':['iron_salt'],
 'calcium carbonate':['cation','antacid'],'calcium acetate':['cation'],
 'calcium citrate':['cation'],'magnesium hydroxide':['cation','antacid'],
 'magnesium oxide':['cation'],'aluminium hydroxide':['cation','antacid'],
 'aluminum hydroxide':['cation','antacid'],'zinc sulfate':['cation'],
 'sucralfate':['cation_binder'],'sevelamer':['cation_binder'],
 'cholestyramine':['bile_acid_sequestrant'],'colesevelam':['bile_acid_sequestrant'],
 'colestipol':['bile_acid_sequestrant'],
 'levothyroxine':['thyroid_hormone'],
 'alendronate':['oral_bisphosphonate'],'alendronic acid':['oral_bisphosphonate'],
 'risedronate':['oral_bisphosphonate'],'ibandronate':['oral_bisphosphonate'],
 'zoledronic acid':['bisphosphonate'],
 'levodopa':['dopaminergic'],'carbidopa':['dopaminergic'],
 'dolutegravir':['antiretroviral','integrase_inhibitor'],
 'bictegravir':['antiretroviral','integrase_inhibitor'],
 'eltrombopag':['thrombopoietin_agonist'],
 # contraceptives / hormones
 'ethinyl estradiol':['hormonal_contraceptive','estrogen'],
 'levonorgestrel':['hormonal_contraceptive','progestin'],
 'desogestrel':['hormonal_contraceptive','progestin'],
 'norethindrone':['hormonal_contraceptive','progestin'],
 'norethisterone':['hormonal_contraceptive','progestin'],
 'drospirenone':['hormonal_contraceptive','progestin','potassium_sparing'],
 'dienogest':['hormonal_contraceptive','progestin'],
 'etonogestrel':['hormonal_contraceptive','progestin'],
 'ulipristal':['hormonal_contraceptive'],
 # CYP2D6 / serotonergic gaps
 'fluoxetine':['cyp2d6_strong_inhibitor','cyp2d6_inhibitor'],
 'paroxetine':['cyp2d6_strong_inhibitor','cyp2d6_inhibitor'],
 'bupropion':['cyp2d6_strong_inhibitor','cyp2d6_inhibitor'],
 'quinidine':['cyp2d6_strong_inhibitor','cyp2d6_inhibitor','qt_known','antiarrhythmic'],
 'terbinafine':['cyp2d6_inhibitor','antifungal'],
 'duloxetine':['cyp2d6_inhibitor'],
 'mirabegron':['cyp2d6_inhibitor'],
 'cinacalcet':['cyp2d6_inhibitor'],
 'tamoxifen':['cyp2d6_substrate','serm'],
 'codeine':['cyp2d6_substrate','opioid','cns_depressant'],
 'tramadol':['cyp2d6_substrate','serotonergic_high'],
 'meperidine':['serotonergic_high','opioid','cns_depressant'],
 'pethidine':['serotonergic_high','opioid','cns_depressant'],
 'dextromethorphan':['serotonergic_high'],
 'methylene blue':['mao_inhibitor','serotonergic_high'],
 'linezolid':['mao_inhibitor','serotonergic_high'],
 'tapentadol':['serotonergic','opioid','cns_depressant'],
 'methadone':['serotonergic','opioid','cns_depressant','qt_known'],
 'fentanyl':['serotonergic_conditional','opioid','cns_depressant'],
 'atomoxetine':['cyp2d6_substrate'],
 'vortioxetine':['serotonergic','ssri','cyp2d6_substrate'],
 'mirtazapine':['serotonergic','qt_possible'],
 'trazodone':['serotonergic','qt_possible'],
 # moderate CYP3A4 inhibitors / sensitive substrates
 'diltiazem':['cyp3a4_moderate_inhibitor','cyp3a4_inhibitor','non_dihydropyridine_ccb','calcium_channel_blocker'],
 'verapamil':['cyp3a4_moderate_inhibitor','cyp3a4_inhibitor','non_dihydropyridine_ccb','calcium_channel_blocker','pgp_inhibitor'],
 'fluconazole':['cyp3a4_moderate_inhibitor','cyp2c9_inhibitor','cyp2c19_inhibitor','azole_antifungal','qt_possible'],
 'erythromycin':['cyp3a4_moderate_inhibitor','cyp3a4_inhibitor','macrolide','qt_known'],
 'aprepitant':['cyp3a4_moderate_inhibitor'],
 'imatinib':['cyp3a4_moderate_inhibitor','tyrosine_kinase_inhibitor'],
 'crizotinib':['cyp3a4_moderate_inhibitor','tyrosine_kinase_inhibitor','qt_possible'],
 'grapefruit':['cyp3a4_moderate_inhibitor'],
 'midazolam':['benzodiazepine_cyp3a4','benzodiazepine','cns_depressant'],
 'triazolam':['benzodiazepine_cyp3a4','benzodiazepine','cns_depressant'],
 'alprazolam':['benzodiazepine_cyp3a4','benzodiazepine','cns_depressant'],
 'ticagrelor':['cyp3a4_sensitive_substrate','antiplatelet','p2y12_inhibitor'],
 'ivabradine':['cyp3a4_sensitive_substrate','qt_conditional'],
 'ranolazine':['cyp3a4_sensitive_substrate','qt_possible'],
 'lurasidone':['cyp3a4_sensitive_substrate','antipsychotic'],
 'pimozide':['cyp3a4_sensitive_substrate','qt_known','antipsychotic'],
 'ergotamine':['ergot_alkaloid'],'dihydroergotamine':['ergot_alkaloid'],
 'methylergonovine':['ergot_alkaloid'],
 'sirolimus':['mtor_inhibitor','immunosuppressant','cyp3a4_sensitive_substrate'],
 'everolimus':['mtor_inhibitor','immunosuppressant','cyp3a4_sensitive_substrate'],
 'tacrolimus':['calcineurin_inhibitor','cyp3a4_sensitive_substrate','nephrotoxic','qt_possible'],
 'ciclosporin':['calcineurin_inhibitor','cyp3a4_sensitive_substrate','nephrotoxic','pgp_inhibitor'],
 'cyclosporine':['calcineurin_inhibitor','cyp3a4_sensitive_substrate','nephrotoxic','pgp_inhibitor'],
 'sacubitril':['neprilysin_inhibitor'],
 'aliskiren':['direct_renin_inhibitor','raas'],
 'zolpidem':['z_drug','cns_depressant'],'eszopiclone':['z_drug','cns_depressant'],
 'zopiclone':['z_drug','cns_depressant'],'zaleplon':['z_drug','cns_depressant'],
 'baclofen':['cns_depressant','muscle_relaxant'],
 'tizanidine':['cns_depressant','muscle_relaxant','cyp1a2_substrate'],
 'cyclobenzaprine':['cns_depressant','muscle_relaxant','anticholinergic'],
 'carisoprodol':['cns_depressant','muscle_relaxant'],
 'clozapine':['antipsychotic','cns_depressant','qt_possible','cyp1a2_substrate'],
 'olanzapine':['antipsychotic','qt_conditional','cyp1a2_substrate'],
 'isoniazid':['cyp2c9_inhibitor','cyp2c19_inhibitor','antitubercular'],
 'cimetidine':['h2_blocker','cyp_inhibitor_broad'],
 'famotidine':['h2_blocker'],'ranitidine':['h2_blocker'],
 'ketoconazole':['azole_antifungal','cyp3a4_strong_inhibitor','cyp3a4_inhibitor','qt_known'],
 'itraconazole':['azole_antifungal','cyp3a4_strong_inhibitor','cyp3a4_inhibitor'],
 'voriconazole':['azole_antifungal','cyp3a4_inhibitor','cyp2c19_inhibitor','qt_possible'],
 'posaconazole':['azole_antifungal','cyp3a4_strong_inhibitor','cyp3a4_inhibitor','qt_possible'],
 'isavuconazole':['azole_antifungal','cyp3a4_moderate_inhibitor'],
 'atazanavir':['antiretroviral','protease_inhibitor','cyp3a4_inhibitor'],
 'darunavir':['antiretroviral','protease_inhibitor','cyp3a4_inhibitor'],
 'ritonavir':['antiretroviral','protease_inhibitor','cyp3a4_strong_inhibitor','cyp3a4_inhibitor'],
 'cobicistat':['cyp3a4_strong_inhibitor','cyp3a4_inhibitor'],
 'rilpivirine':['antiretroviral','qt_possible'],
 'dasatinib':['tyrosine_kinase_inhibitor','qt_possible'],
 'erlotinib':['tyrosine_kinase_inhibitor'],'gefitinib':['tyrosine_kinase_inhibitor'],
 'venetoclax':['cyp3a4_sensitive_substrate','antineoplastic'],
 'ibrutinib':['cyp3a4_sensitive_substrate','antineoplastic','antiplatelet_effect'],
 'nilotinib':['tyrosine_kinase_inhibitor','qt_known'],
 'capecitabine':['fluoropyrimidine','antineoplastic'],
 'fluorouracil':['fluoropyrimidine','antineoplastic'],
 'mercaptopurine':['thiopurine'],'azathioprine':['thiopurine','immunosuppressant'],
 'febuxostat':['xanthine_oxidase_inhibitor'],
 'riociguat':['sgc_stimulator'],'apomorphine':['dopaminergic'],
 'ondansetron':['qt_known','5ht3_antagonist'],
 'domperidone':['qt_known'],'droperidol':['qt_known','antipsychotic'],
 'haloperidol':['qt_known','antipsychotic'],'chlorpromazine':['qt_known','antipsychotic','anticholinergic'],
 'thioridazine':['qt_known','antipsychotic','anticholinergic'],
 'sotalol':['qt_known','antiarrhythmic','beta_blocker'],
 'dofetilide':['qt_known','antiarrhythmic'],
 'procainamide':['qt_known','antiarrhythmic'],'disopyramide':['qt_known','antiarrhythmic'],
 'amiodarone':['qt_known','antiarrhythmic','cyp1a2_inhibitor','cyp2c9_inhibitor','cyp2d6_inhibitor','pgp_inhibitor'],
 'dronedarone':['qt_known','antiarrhythmic','cyp3a4_moderate_inhibitor','pgp_inhibitor'],
 'moxifloxacin':['qt_known','fluoroquinolone','antibiotic'],
 'azithromycin':['qt_known','macrolide','antibiotic'],
 'clarithromycin':['qt_known','macrolide','cyp3a4_strong_inhibitor','cyp3a4_inhibitor','pgp_inhibitor'],
 'citalopram':['qt_known','ssri','serotonergic','cyp2c19_substrate'],
 'escitalopram':['qt_known','ssri','serotonergic'],
 'hydroxyzine':['qt_known','antihistamine','anticholinergic','cns_depressant'],
 'vandetanib':['qt_known','tyrosine_kinase_inhibitor'],
 'ribociclib':['qt_known','cyp3a4_sensitive_substrate'],
 'osimertinib':['qt_possible','tyrosine_kinase_inhibitor'],
 'sertraline':['qt_possible','ssri','serotonergic'],
 'venlafaxine':['qt_possible','snri','serotonergic'],
 'quetiapine':['qt_possible','antipsychotic','cns_depressant'],
 'risperidone':['qt_possible','antipsychotic'],
 'ciprofloxacin':['qt_possible','fluoroquinolone','cyp1a2_inhibitor','antibiotic'],
 'levofloxacin':['qt_possible','fluoroquinolone','antibiotic'],
 'ofloxacin':['qt_possible','fluoroquinolone','antibiotic'],
 'fluvoxamine':['cyp1a2_inhibitor','cyp2c19_inhibitor','ssri','serotonergic'],
 'gemfibrozil':['fibrate','oatp_inhibitor','cyp2c8_inhibitor'],
 'fenofibrate':['fibrate'],'bezafibrate':['fibrate'],
 'pitavastatin':['statin'],'pravastatin':['statin'],'fluvastatin':['statin'],
 'rosuvastatin':['statin'],'atorvastatin':['statin','cyp3a4_sensitive_substrate'],
 'simvastatin':['statin','cyp3a4_sensitive_substrate'],
 'lovastatin':['statin','cyp3a4_sensitive_substrate'],
 'metformin':['biguanide','hypoglycemic'],
 'trimethoprim':['antifolate','antibiotic','hyperkalaemia_risk'],
 'sulfamethoxazole':['sulfonamide','antibiotic','cyp2c9_inhibitor'],
 'metronidazole':['nitroimidazole','cyp2c9_inhibitor','antibiotic'],
 'disulfiram':['cyp2c9_inhibitor'],
 'chloramphenicol':['antibiotic','cyp2c9_inhibitor'],
 'vancomycin':['glycopeptide','nephrotoxic'],
 'piperacillin':['penicillin','antibiotic'],'tazobactam':['beta_lactamase_inhibitor'],
 'amphotericin b':['nephrotoxic','antifungal'],
 'gentamicin':['aminoglycoside','nephrotoxic'],'amikacin':['aminoglycoside','nephrotoxic'],
 'tobramycin':['aminoglycoside','nephrotoxic'],'streptomycin':['aminoglycoside','nephrotoxic'],
 'enoxaparin':['anticoagulant','lmwh'],'dalteparin':['anticoagulant','lmwh'],
 'tinzaparin':['anticoagulant','lmwh'],'fondaparinux':['anticoagulant'],
 'heparin':['anticoagulant'],'acenocoumarol':['anticoagulant','vitamin_k_antagonist'],
 'warfarin':['anticoagulant','vitamin_k_antagonist','cyp2c9_substrate'],
 'apixaban':['anticoagulant','doac','cyp3a4_sensitive_substrate'],
 'rivaroxaban':['anticoagulant','doac','cyp3a4_sensitive_substrate'],
 'edoxaban':['anticoagulant','doac'],'dabigatran':['anticoagulant','doac','pgp_substrate'],
 'digoxin':['cardiac_glycoside','pgp_substrate'],
 'clonidine':['central_alpha2_agonist'],'methyldopa':['central_alpha2_agonist'],
 'isotretinoin':['retinoid_teratogen'],'acitretin':['retinoid_teratogen'],
 'thalidomide':['teratogen'],'lenalidomide':['teratogen','antineoplastic'],
 'pomalidomide':['teratogen','antineoplastic'],
 'methotrexate':['antifolate','dmard','teratogen'],
 'misoprostol':['prostaglandin'],
 'doxycycline':['tetracycline','antibiotic'],'tetracycline':['tetracycline','antibiotic'],
 'minocycline':['tetracycline','antibiotic'],'tigecycline':['tetracycline','antibiotic'],
 'flucloxacillin':['penicillin','antibiotic'],
 'paracetamol':['analgesic'],'acetaminophen':['analgesic'],
 'alcohol':['cns_depressant'],
 'caffeine':['methylxanthine'],
 'folic acid':['vitamin'],'pyridoxine':['vitamin'],
 'ginkgo':['bleeding_risk_supplement'],'fish oil':['bleeding_risk_supplement'],
 'vitamin e':['bleeding_risk_supplement'],
 'fluticasone':['corticosteroid_inhaled','cyp3a4_sensitive_substrate'],
 'budesonide':['corticosteroid','cyp3a4_sensitive_substrate'],
 'timolol':['beta_blocker'],
 'metoprolol':['beta_blocker','cyp2d6_substrate'],
 'carvedilol':['beta_blocker','alpha_blocker'],
 'nebivolol':['beta_blocker','cyp2d6_substrate'],
 'propranolol':['beta_blocker'],
 'flecainide':['antiarrhythmic','cyp2d6_substrate','pr_prolonging'],
 'propafenone':['antiarrhythmic','cyp2d6_substrate','beta_blocker'],
 'amitriptyline':['tricyclic','anticholinergic','serotonergic','qt_possible','cns_depressant'],
 'imipramine':['tricyclic','anticholinergic','serotonergic','qt_possible'],
 'clomipramine':['tricyclic','anticholinergic','serotonergic','qt_possible'],
 'nortriptyline':['tricyclic','anticholinergic','serotonergic'],
 'doxepin':['tricyclic','anticholinergic','cns_depressant'],
 'aripiprazole':['antipsychotic','qt_conditional','cyp2d6_substrate','cyp3a4_sensitive_substrate'],
 'brexpiprazole':['antipsychotic','cyp2d6_substrate'],
 'iloperidone':['antipsychotic','qt_possible','cyp2d6_substrate'],
 'pimavanserin':['qt_known','cyp3a4_sensitive_substrate'],
 'sumatriptan':['triptan','serotonergic'],'rizatriptan':['triptan','serotonergic'],
 'zolmitriptan':['triptan','serotonergic'],'eletriptan':['triptan','serotonergic'],
 'naratriptan':['triptan','serotonergic'],'almotriptan':['triptan','serotonergic'],
 'frovatriptan':['triptan','serotonergic'],
 'phenelzine':['mao_inhibitor','serotonergic_high'],
 'tranylcypromine':['mao_inhibitor','serotonergic_high'],
 'isocarboxazid':['mao_inhibitor','serotonergic_high'],
 'selegiline':['mao_inhibitor','serotonergic_high'],
 'rasagiline':['mao_inhibitor','serotonergic_high'],
 'safinamide':['mao_inhibitor','serotonergic_high'],
 'rasagiline mesylate':['mao_inhibitor'],
}
DENY={'metformin':['dpp4_inhibitor'],'spironolactone':['qt_prolonging'],
 'furosemide':['qt_prolonging'],'hydrochlorothiazide':['qt_prolonging'],
 'tizanidine':['qt_prolonging','sympathomimetic'],'naltrexone':['opioid'],
 'trazodone':['ssri'],'vilazodone':['ssri'],'rosuvastatin':['cyp3a4_sensitive_substrate']}

dc=IR['drugClasses']
for g,tags in PINS.items():
    cur=dc.setdefault(g,[])
    for t in tags:
        if t not in cur: cur.append(t)
    if g not in IR['generics']: IR['generics'].append(g)
    ov.setdefault('pin_classes',{}).setdefault(g,[])
    for t in tags:
        if t not in ov['pin_classes'][g]: ov['pin_classes'][g].append(t)
for g,tags in DENY.items():
    if g in dc: dc[g]=[t for t in dc[g] if t not in tags]
    ov.setdefault('deny_classes',{}).setdefault(g,[])
    for t in tags:
        if t not in ov['deny_classes'][g]: ov['deny_classes'][g].append(t)
# qt_prolonging = union of tiers (context rule + legacy consumers)
for g,tags in dc.items():
    if any(t in tags for t in ('qt_known','qt_possible','qt_conditional')) and 'qt_prolonging' not in tags:
        tags.append('qt_prolonging')
IR['generics']=sorted(set(IR['generics']))

# INN-stem classification (WHO stems), unambiguous only
STEMS=[('prazole','ppi'),('sartan','arb'),('pril','ace_inhibitor'),('dipine','dihydropyridine_ccb'),
 ('floxacin','fluoroquinolone'),('cycline','tetracycline'),('conazole','azole_antifungal'),
 ('dronate','bisphosphonate'),('gliptin','dpp4_inhibitor'),('gliflozin','sglt2_inhibitor'),
 ('glutide','glp1_agonist'),('setron','5ht3_antagonist'),('tidine','h2_blocker'),
 ('azepam','benzodiazepine'),('azolam','benzodiazepine'),('barbital','barbiturate'),
 ('lukast','leukotriene_antagonist'),('terol','beta2_agonist'),('phylline','methylxanthine'),
 ('penem','carbapenem'),('cillin','penicillin'),('tinib','tyrosine_kinase_inhibitor'),
 ('mab','monoclonal_antibody'),('vir','antiviral'),('statin','statin'),('olol','beta_blocker'),
 ('triptan','triptan'),('prost','prostaglandin'),('sentan','endothelin_antagonist'),
 ('relin','ghrelin_agonist'),('tropium','anticholinergic_inhaled'),('caine','local_anaesthetic'),
 ('curium','neuromuscular_blocker'),('dazole','benzimidazole'),('quine','antimalarial'),
 ('thiazide','thiazide_diuretic'),('semide','loop_diuretic'),('olactone','aldosterone_antagonist'),
 ('parin','anticoagulant'),('xaban','doac'),('gatran','doac'),('grel','p2y12_inhibitor'),
 ('afil','pde5_inhibitor'),('osin','alpha_blocker'),('teride','5alpha_reductase_inhibitor'),
 ('mustine','alkylating_agent'),('rubicin','anthracycline'),('taxel','taxane'),
 ('platin','platinum_agent'),('poside','topoisomerase_inhibitor'),('tecan','topoisomerase_inhibitor'),
 ('ciclib','cdk_inhibitor'),('parib','parp_inhibitor'),('zomib','proteasome_inhibitor'),
 ('sone','corticosteroid'),('solone','corticosteroid'),('onide','corticosteroid'),
 ('mycin','macrolide_or_aminoglycoside'),('micin','aminoglycoside'),('kacin','aminoglycoside')]
EXC={'olol':{'tramadol'},'vir':{'tenofovir'},'mycin':{'vancomycin','daptomycin','bleomycin','mitomycin','actinomycin'},
 'sone':{'trazodone','buspirone','dapsone'},'onide':{'domperidone','risperidone','paliperidone'},
 'afil':{'minoxidil'},'osin':{'digoxin'},'parin':{'aspirin'},'caine':{'cocaine'}}
stem_added=0
for g in IR['generics']:
    base=g.split(' (')[0].strip()
    if ' ' in base: continue
    for suf,tag in STEMS:
        if base.endswith(suf) and len(base)>len(suf)+2 and base not in EXC.get(suf, set()):
            cur=dc.setdefault(g,[])
            if tag not in cur and not any(not t.startswith('epc:') for t in cur):
                cur.append(tag); stem_added+=1
            break
# raas union
for g,tags in dc.items():
    if any(t in tags for t in ('ace_inhibitor','arb','direct_renin_inhibitor')) and 'raas' not in tags:
        tags.append('raas')
print('stem classified',stem_added)

# ---------- rules ----------
def S(kind,value): return {"kind":kind,"value":value}
def C(v): return S("class",v)
def G(v): return S("generic",v)
def CTX(v): return S("context",v)
def R(id_,type_,subjects,severity,mech_,effect,action,monitoring,group,src="openfda-labeling",**kw):
    r={"id":id_,"type":type_,"subjects":subjects,"severity":severity,"mechanism":mech_,
       "effect":effect,"action":action,"monitoring":monitoring,"sourceId":src,
       "evidence":"established","reviewDate":"2027-01-02","doseTimingSeparation":kw.pop("sep",False),
       "specialistReview":severity in ("contraindicated","major"),"clinicalGroup":group}
    r.update(kw); return r

NEW=[
# induction
R("mech-inducer-doac","pair",[C("cyp3a4_strong_inducer"),C("doac")],"major","Strong CYP3A4/P-gp inducers (rifampin, carbamazepine, phenytoin, St John's wort) markedly lower apixaban, rivaroxaban and edoxaban exposure.","Loss of anticoagulation: stroke or recurrent venous thromboembolism.","Avoid the combination. Use an anticoagulant not dependent on CYP3A4/P-gp (for example warfarin with INR monitoring or parenteral therapy) per label.","Monitor for thrombotic symptoms; effect persists about 2 weeks after the inducer stops.","induction-anticoagulant"),
R("mech-inducer-warfarin","pair",[C("cyp3a4_strong_inducer"),G("warfarin")],"major","Enzyme inducers increase warfarin clearance and reduce INR.","Subtherapeutic anticoagulation and thrombosis; INR rebounds when the inducer stops.","Avoid if possible. If unavoidable, increase INR monitoring and adjust warfarin dose; recheck closely for 2-4 weeks after stopping the inducer.","INR at least weekly during induction changes.","induction-anticoagulant"),
R("mech-inducer-contraceptive","pair",[C("cyp3a4_inducer"),C("hormonal_contraceptive")],"major","Enzyme inducers lower contraceptive hormone exposure.","Contraceptive failure and unintended pregnancy.","Use a non-hormonal or intrauterine method, or a method not affected by induction, during treatment and for 28 days after stopping the inducer (label-specific).","Counsel explicitly; do not rely on the hormonal method alone.","induction-contraceptive"),
R("mech-inducer-calcineurin-mtor","pair",[C("cyp3a4_strong_inducer"),C("calcineurin_inhibitor")],"major","Strong inducers markedly lower tacrolimus/ciclosporin exposure.","Acute transplant rejection.","Avoid. If unavoidable, specialist management with frequent trough levels and large dose adjustments.","Calcineurin troughs, renal function, rejection signs.","induction-immunosuppressant"),
R("mech-inducer-mtor","pair",[C("cyp3a4_strong_inducer"),C("mtor_inhibitor")],"major","Strong inducers markedly lower sirolimus/everolimus exposure.","Loss of immunosuppression or anticancer effect.","Avoid the combination per label.","Drug levels where available.","induction-immunosuppressant"),
R("mech-inducer-azole","pair",[C("cyp3a4_strong_inducer"),C("azole_antifungal")],"major","Rifampin and other strong inducers markedly lower itraconazole, voriconazole and posaconazole exposure.","Antifungal treatment failure.","Avoid; choose an antifungal not dependent on CYP3A4 (for example an echinocandin or amphotericin) with specialist advice.","Clinical/microbiological response; azole levels if used.","induction-antifungal"),
R("mech-inducer-antiretroviral","pair",[C("cyp3a4_strong_inducer"),C("antiretroviral")],"major","Strong inducers lower protease inhibitor and integrase inhibitor exposure.","Virological failure and resistance.","Avoid or use label-specified dose adjustments with HIV specialist advice (rifampin with dolutegravir requires twice-daily dosing; many protease inhibitors are contraindicated).","HIV viral load.","induction-antiretroviral"),
R("mech-inducer-ticagrelor-ivabradine","pair",[C("cyp3a4_strong_inducer"),G("ticagrelor")],"major","Strong CYP3A4 inducers lower ticagrelor and its active metabolite exposure.","Loss of antiplatelet effect and stent thrombosis risk.","Avoid; use an alternative antiplatelet strategy per cardiology advice.","Ischaemic symptoms.","induction-antiplatelet"),
R("mech-inducer-methadone","pair",[C("cyp3a4_inducer"),G("methadone")],"major","Inducers (rifampin, carbamazepine, phenytoin) increase methadone clearance.","Opioid withdrawal and loss of analgesia.","Avoid or titrate methadone with specialist advice; watch for oversedation when the inducer stops.","Withdrawal and sedation scores.","induction-opioid"),
R("mech-inducer-ccb-statin-benzo","pair",[C("cyp3a4_strong_inducer"),C("dihydropyridine_ccb")],"moderate","Strong inducers lower dihydropyridine calcium-channel blocker exposure.","Loss of blood-pressure or angina control.","Monitor response and adjust dose or choose an alternative agent.","Blood pressure and symptoms.","induction-ccb"),
R("mech-inducer-corticosteroid","pair",[C("cyp3a4_inducer"),C("systemic_corticosteroid")],"moderate","Inducers increase corticosteroid clearance.","Loss of disease control or adrenal insufficiency on replacement therapy.","Monitor response; increase corticosteroid dose if needed and taper back when the inducer stops.","Disease activity, adrenal symptoms.","induction-steroid"),
R("mech-inducer-levothyroxine","pair",[C("cyp3a4_inducer"),G("levothyroxine")],"moderate","Rifampin and some antiepileptics increase levothyroxine clearance/requirements.","Hypothyroidism despite a previously stable dose.","Recheck TSH 4-6 weeks after starting or stopping the inducer and adjust dose.","TSH and free T4.","induction-thyroid"),
R("mech-pgp-inducer-dabigatran-digoxin","pair",[C("pgp_inducer"),G("dabigatran")],"major","P-gp inducers (rifampin, carbamazepine, phenytoin, St John's wort) lower dabigatran exposure.","Loss of anticoagulation.","Avoid the combination per label.","Thrombotic symptoms.","induction-anticoagulant"),
# CYP3A4 inhibition gaps
R("mech-cyp3a4strong-benzo","pair",[C("cyp3a4_strong_inhibitor"),C("benzodiazepine_cyp3a4")],"major","Strong CYP3A4 inhibitors markedly increase midazolam, triazolam and alprazolam exposure. Oral midazolam/triazolam with strong inhibitors is contraindicated in US labels.","Prolonged sedation, respiratory depression.","Avoid oral midazolam/triazolam. For IV midazolam or alprazolam, reduce dose substantially and monitor in a supervised setting.","Sedation and respiratory rate; flumazenil availability where appropriate.","cns-sedation",routeEscalate={"routes":["po","oral",""],"severity":"contraindicated"}),
R("mech-cyp3a4moderate-benzo","pair",[C("cyp3a4_moderate_inhibitor"),C("benzodiazepine_cyp3a4")],"moderate","Moderate CYP3A4 inhibitors (diltiazem, verapamil, fluconazole, erythromycin) increase exposure of CYP3A4-metabolised benzodiazepines.","Excess sedation.","Reduce benzodiazepine dose and monitor; prefer lorazepam/oxazepam/temazepam which avoid CYP3A4.","Sedation score.","cns-sedation"),
R("mech-cyp3a4strong-ticagrelor","pair",[C("cyp3a4_strong_inhibitor"),G("ticagrelor")],"contraindicated","Strong CYP3A4 inhibitors markedly increase ticagrelor exposure.","Major bleeding.","Do not combine. Use an alternative antiplatelet or antifungal/antibiotic strategy.","Bleeding signs, haemoglobin.","bleeding"),
R("mech-cyp3a4moderate-ticagrelor","pair",[C("cyp3a4_moderate_inhibitor"),G("ticagrelor")],"major","Moderate CYP3A4 inhibitors (diltiazem, verapamil, fluconazole) increase ticagrelor exposure.","Increased bleeding risk.","Avoid if possible; if unavoidable, monitor closely for bleeding.","Bleeding signs, haemoglobin.","bleeding"),
R("mech-cyp3a4strong-ivabradine-ranolazine-lurasidone","pair",[C("cyp3a4_strong_inhibitor"),G("ivabradine")],"contraindicated","Strong CYP3A4 inhibitors markedly increase ivabradine exposure.","Bradycardia and QT prolongation.","Do not combine.","Heart rate and ECG.","bradycardia-qt"),
R("mech-cyp3a4-ergot","pair",[C("cyp3a4_strong_inhibitor"),C("ergot_alkaloid")],"contraindicated","Strong CYP3A4 inhibitors markedly increase ergot alkaloid exposure.","Ergotism: vasospasm, ischaemia.","Do not combine.","Peripheral perfusion symptoms.","ergotism"),
R("mech-cyp3a4moderate-calcineurin","pair",[C("cyp3a4_moderate_inhibitor"),C("calcineurin_inhibitor")],"major","Moderate CYP3A4 inhibitors (fluconazole, diltiazem, verapamil, erythromycin) raise tacrolimus/ciclosporin levels.","Nephrotoxicity, tremor, hyperkalaemia.","Reduce calcineurin dose pre-emptively per protocol and monitor troughs closely when starting or stopping the inhibitor.","Trough levels, creatinine, potassium.","immunosuppressant-toxicity"),
R("mech-cyp3a4-mtor","pair",[C("cyp3a4_inhibitor"),C("mtor_inhibitor")],"major","CYP3A4 inhibitors raise sirolimus/everolimus exposure; strong inhibitors are contraindicated with sirolimus in US labels.","Myelosuppression, mucositis, nephrotoxicity.","Avoid strong inhibitors; reduce mTOR dose and monitor levels with moderate inhibitors per label.","Drug levels, blood counts, renal function.","immunosuppressant-toxicity"),
R("mech-cyp3a4-venetoclax-ibrutinib","pair",[C("cyp3a4_inhibitor"),G("venetoclax")],"major","CYP3A4 inhibitors increase venetoclax exposure.","Tumour lysis syndrome and myelosuppression.","Apply label dose reductions (strong inhibitor: at least 75% reduction; avoid during ramp-up in CLL) with specialist advice.","TLS labs, blood counts.","oncology-toxicity"),
R("mech-inhaled-steroid-ritonavir","pair",[C("cyp3a4_strong_inhibitor"),G("fluticasone")],"major","Ritonavir/cobicistat and other strong CYP3A4 inhibitors markedly increase systemic fluticasone (and budesonide) exposure even by inhaled/intranasal routes.","Iatrogenic Cushing syndrome and adrenal suppression.","Avoid; use beclomethasone or another steroid not dependent on CYP3A4, with specialist advice.","Cushing features, cortisol if suspected.","steroid-toxicity"),
# statin dose caps / per-statin
R("pair-simvastatin-amlodipine","pair",[G("simvastatin"),G("amlodipine")],"moderate","Amlodipine increases simvastatin exposure; US label caps simvastatin at 20 mg daily with amlodipine.","Myopathy/rhabdomyolysis if the cap is exceeded.","Keep simvastatin at or below 20 mg daily, or switch statin.","Muscle pain, CK if symptomatic.","statin-myopathy",doseCap={"generic":"simvastatin","maxMg":20}),
R("pair-simvastatin-nondhp","pair",[G("simvastatin"),C("non_dihydropyridine_ccb")],"major","Diltiazem/verapamil increase simvastatin exposure; US label caps simvastatin at 10 mg daily with these agents.","Myopathy/rhabdomyolysis.","Keep simvastatin at or below 10 mg daily, or switch statin/CCB.","Muscle pain, CK if symptomatic.","statin-myopathy",doseCap={"generic":"simvastatin","maxMg":10}),
R("pair-lovastatin-nondhp-amlodipine","pair",[G("lovastatin"),C("calcium_channel_blocker")],"moderate","Verapamil/diltiazem cap lovastatin at 20 mg daily; amlodipine and other agents also raise lovastatin exposure.","Myopathy/rhabdomyolysis.","Apply the label cap for the specific CCB or switch statin.","Muscle symptoms.","statin-myopathy",doseCap={"generic":"lovastatin","maxMg":20}),
R("pair-rosuvastatin-cyp3a4strong","pair",[G("rosuvastatin"),C("cyp3a4_strong_inhibitor")],"moderate","Rosuvastatin is not a major CYP3A4 substrate; strong inhibitors raise exposure modestly, mainly via transporters.","Myopathy risk, lower than simvastatin/lovastatin.","No absolute contraindication; use the lowest effective rosuvastatin dose and monitor muscle symptoms. Apply specific caps (ciclosporin 5 mg, gemfibrozil 10 mg).","Muscle pain, CK if symptomatic.","statin-myopathy"),
R("pair-rosuvastatin-ciclosporin","pair",[G("rosuvastatin"),C("calcineurin_inhibitor")],"major","Ciclosporin markedly increases rosuvastatin exposure via OATP inhibition; label caps rosuvastatin at 5 mg daily.","Myopathy/rhabdomyolysis.","Cap rosuvastatin at 5 mg daily with ciclosporin or choose an alternative.","Muscle symptoms, CK.","statin-myopathy",doseCap={"generic":"rosuvastatin","maxMg":5}),
R("pair-pitavastatin-erythromycin-ciclosporin","pair",[G("pitavastatin"),G("erythromycin")],"major","Erythromycin increases pitavastatin exposure; label caps pitavastatin at 1 mg daily. Ciclosporin with pitavastatin is contraindicated.","Myopathy/rhabdomyolysis.","Cap pitavastatin at 1 mg daily with erythromycin; never combine with ciclosporin.","Muscle symptoms.","statin-myopathy",doseCap={"generic":"pitavastatin","maxMg":1}),
R("pair-statin-gemfibrozil","pair",[C("statin"),G("gemfibrozil")],"major","Gemfibrozil inhibits statin glucuronidation/OATP and markedly raises statin exposure; simvastatin with gemfibrozil is contraindicated, rosuvastatin is capped at 10 mg.","Myopathy/rhabdomyolysis and acute kidney injury.","Avoid gemfibrozil with statins; fenofibrate is the safer fibrate if combination therapy is essential.","Muscle pain, CK, creatinine.","statin-myopathy"),
R("pair-statin-fenofibrate","pair",[C("statin"),G("fenofibrate")],"moderate","Fenofibrate adds myopathy risk to statins, less than gemfibrozil.","Myopathy, reversible creatinine rise.","Use only if benefit outweighs risk; monitor muscle symptoms and renal function.","CK if symptomatic, creatinine.","statin-myopathy"),
# absorption
R("mech-levothyroxine-cation","pair",[G("levothyroxine"),C("cation")],"moderate","Iron, calcium, magnesium and aluminium bind levothyroxine in the gut.","Hypothyroidism from malabsorption.","Separate levothyroxine from cations by at least 4 hours.","TSH 4-6 weeks after any change.","absorption",sep=True),
R("mech-fluoroquinolone-cation","pair",[C("fluoroquinolone"),C("cation")],"major","Di/tri-valent cations chelate fluoroquinolones and can reduce absorption by over half.","Antibiotic treatment failure.","Give the fluoroquinolone at least 2 hours before or 4-6 hours after cations/antacids (label-specific).","Clinical/microbiological response.","absorption",sep=True),
R("mech-tetracycline-cation","pair",[C("tetracycline"),C("cation")],"moderate","Cations chelate tetracyclines (doxycycline less affected, still separate).","Antibiotic treatment failure.","Separate administration by 2-3 hours.","Clinical response.","absorption",sep=True),
R("mech-bisphosphonate-cation","pair",[C("oral_bisphosphonate"),C("cation")],"major","Calcium, iron, magnesium and antacids abolish oral bisphosphonate absorption.","Loss of antifracture effect.","Take the bisphosphonate alone with plain water; wait at least 30-60 minutes (label-specific) before cations, food or other medicines.","Adherence review; DXA per protocol.","absorption",sep=True),
R("mech-levodopa-iron","pair",[G("levodopa"),C("iron_salt")],"moderate","Iron chelates levodopa/carbidopa and reduces absorption.","Worsening parkinsonism.","Separate by at least 2 hours.","Motor symptoms.","absorption",sep=True),
R("mech-integrase-cation","pair",[C("integrase_inhibitor"),C("cation")],"moderate","Polyvalent cations chelate dolutegravir/bictegravir.","Virological failure.","Separate per label (dolutegravir 2 hours before or 6 hours after cations; calcium/iron may be taken together with food for dolutegravir).","HIV viral load.","absorption",sep=True),
R("mech-levothyroxine-ppi","pair",[G("levothyroxine"),C("ppi")],"moderate","Raised gastric pH from PPIs reduces levothyroxine absorption.","Hypothyroidism.","Recheck TSH after starting/stopping a PPI and adjust levothyroxine dose.","TSH.","absorption"),
R("mech-azole-acid-suppression","pair",[G("ketoconazole"),C("ppi")],"major","Ketoconazole and itraconazole capsules need gastric acid for absorption; PPIs/H2 blockers markedly reduce levels.","Antifungal failure.","Avoid acid suppression or use itraconazole solution/posaconazole/voriconazole per specialist advice.","Clinical response, azole levels.","absorption"),
R("mech-atazanavir-rilpivirine-ppi","pair",[G("atazanavir"),C("ppi")],"major","PPIs markedly reduce atazanavir absorption; rilpivirine with a PPI is contraindicated.","Virological failure and resistance.","Avoid PPIs; if acid suppression is essential, follow label timing/dose limits with HIV specialist advice. Never combine rilpivirine with a PPI.","HIV viral load.","absorption"),
R("mech-tki-ppi","pair",[C("tyrosine_kinase_inhibitor"),C("ppi")],"moderate","Raised gastric pH reduces absorption of dasatinib, erlotinib, gefitinib, nilotinib and several other TKIs.","Loss of anticancer effect.","Avoid PPIs with pH-dependent TKIs; use label-specified antacid/H2 timing if unavoidable.","Disease response.","absorption"),
R("mech-iron-ppi","pair",[C("iron_salt"),C("ppi")],"minor","Acid suppression modestly reduces oral iron absorption.","Slower correction of iron deficiency.","Separate timing where practical; consider IV iron if response is poor.","Haemoglobin, ferritin.","absorption",sep=True),
R("mech-sequestrant-binding","pair",[C("bile_acid_sequestrant"),G("levothyroxine")],"moderate","Bile-acid sequestrants bind levothyroxine, warfarin, statins and fat-soluble vitamins in the gut.","Loss of effect of the bound drug.","Give other medicines at least 1 hour before or 4-6 hours after the sequestrant.","TSH/INR as relevant.","absorption",sep=True),
R("mech-sucralfate-binding","pair",[G("sucralfate"),C("fluoroquinolone")],"moderate","Sucralfate binds fluoroquinolones, phenytoin, digoxin and levothyroxine.","Loss of effect of the bound drug.","Separate administration by at least 2 hours.","Clinical response.","absorption",sep=True),
# CYP2D6
R("mech-cyp2d6-tamoxifen","pair",[C("cyp2d6_strong_inhibitor"),G("tamoxifen")],"major","Strong CYP2D6 inhibitors (fluoxetine, paroxetine, bupropion, quinidine) block conversion of tamoxifen to endoxifen.","Reduced breast-cancer efficacy.","Avoid strong CYP2D6 inhibitors during tamoxifen therapy; choose an antidepressant with weak CYP2D6 effect (for example venlafaxine or citalopram) with oncology advice.","Oncology follow-up.","cyp2d6-efficacy"),
R("mech-cyp2d6-codeine-tramadol","pair",[C("cyp2d6_strong_inhibitor"),G("codeine")],"major","Strong CYP2D6 inhibitors block conversion of codeine (and partly tramadol) to active opioid metabolites.","Loss of analgesia; tramadol parent drug accumulation adds seizure/serotonin risk.","Use an analgesic not dependent on CYP2D6 activation.","Pain control.","cyp2d6-efficacy"),
R("mech-cyp2d6-metoprolol-atomoxetine-tca","pair",[C("cyp2d6_strong_inhibitor"),C("tricyclic")],"major","Strong CYP2D6 inhibitors raise tricyclic, atomoxetine, metoprolol/nebivolol, flecainide/propafenone and several antipsychotic levels.","Cardiotoxicity, hypotension/bradycardia, anticholinergic toxicity.","Reduce substrate dose per label and monitor ECG/BP when starting or stopping the inhibitor.","ECG, BP, heart rate.","cyp2d6-toxicity"),
R("mech-cyp2d6-antipsychotic","pair",[C("cyp2d6_strong_inhibitor"),C("antipsychotic")],"moderate","Strong CYP2D6 inhibitors raise risperidone, aripiprazole, haloperidol and iloperidone exposure; labels specify dose reductions for several agents.","EPS, sedation, QT prolongation.","Apply label dose reduction for the specific antipsychotic.","EPS, sedation, ECG if indicated.","cyp2d6-toxicity"),
# antiepileptic / neuro
R("pair-valproate-carbapenem","pair",[G("valproic acid"),C("carbapenem")],"major","Carbapenems (meropenem, imipenem, ertapenem) rapidly lower valproate levels by 60-90%.","Breakthrough seizures/status epilepticus.","Avoid the combination. If a carbapenem is essential, add alternative seizure cover and monitor valproate levels closely.","Valproate level, seizure frequency.","antiepileptic-levels"),
R("pair-valproate-phenytoin","pair",[G("valproic acid"),G("phenytoin")],"major","Valproate displaces phenytoin from protein binding and inhibits its metabolism; total phenytoin may fall while free phenytoin rises.","Phenytoin toxicity despite a 'normal' total level.","Measure free phenytoin and monitor clinically when combining or changing doses.","Free phenytoin, nystagmus/ataxia.","antiepileptic-levels"),
R("pair-phenytoin-isoniazid","pair",[G("phenytoin"),G("isoniazid")],"major","Isoniazid inhibits phenytoin metabolism.","Phenytoin toxicity: nystagmus, ataxia, encephalopathy.","Monitor phenytoin levels and reduce dose as needed during TB therapy.","Phenytoin level, cerebellar signs.","antiepileptic-levels"),
R("pair-carbamazepine-lamotrigine-valproate","pair",[G("carbamazepine"),G("lamotrigine")],"moderate","Carbamazepine (and phenytoin) induce lamotrigine clearance; valproate inhibits it and roughly doubles lamotrigine half-life.","Seizures on induction; rash/toxicity with valproate if lamotrigine dose is not halved.","Apply label lamotrigine titration for inducer vs valproate co-therapy.","Seizure frequency, rash.","antiepileptic-levels"),
R("pair-valproate-lamotrigine","pair",[G("valproic acid"),G("lamotrigine")],"major","Valproate inhibits lamotrigine glucuronidation, doubling its half-life.","Serious rash (Stevens-Johnson) and lamotrigine toxicity.","Use the valproate-specific lamotrigine titration (about half dose, slower escalation).","Rash, dizziness, diplopia.","antiepileptic-levels"),
R("pair-estrogen-lamotrigine","pair",[C("hormonal_contraceptive"),G("lamotrigine")],"major","Ethinyl estradiol induces lamotrigine clearance; levels rebound in the pill-free week.","Seizures during active pills, toxicity in the pill-free week.","Monitor lamotrigine levels/symptoms across the cycle; consider non-estrogen contraception.","Lamotrigine level, seizures.","antiepileptic-levels"),
R("pair-topiramate-valproate","pair",[G("topiramate"),G("valproic acid")],"moderate","Topiramate plus valproate can cause hyperammonaemic encephalopathy even with normal liver tests.","Confusion, lethargy, vomiting.","Check ammonia if encephalopathy develops and stop one agent.","Ammonia, mental state.","neuro-toxicity"),
R("pair-phenytoin-warfarin","pair",[G("phenytoin"),G("warfarin")],"major","Phenytoin and warfarin interact bidirectionally: early INR rise, later enzyme induction lowers INR; warfarin raises phenytoin levels.","Bleeding or thrombosis; phenytoin toxicity.","Monitor INR and phenytoin closely for several weeks after any change.","INR, phenytoin level.","anticoagulant-levels"),
R("pair-levodopa-antipsychotic","pair",[G("levodopa"),C("antipsychotic")],"major","Dopamine antagonists oppose levodopa and worsen parkinsonism; levodopa can worsen psychosis.","Motor deterioration or psychosis relapse.","Use quetiapine/clozapine/pimavanserin pathways with neurology/psychiatry advice; avoid typical antipsychotics and metoclopramide.","Motor and psychiatric review.","dopamine-opposition"),
R("pair-metoclopramide-antipsychotic","pair",[G("metoclopramide"),C("antipsychotic")],"moderate","Additive dopamine blockade increases extrapyramidal effects.","Dystonia, akathisia, tardive dyskinesia.","Avoid combining where possible; use the lowest dose for the shortest time.","EPS review.","dopamine-opposition"),
# serotonin calibration
R("combo-serotonin-high","combination",[C("serotonergic_high"),C("serotonergic")],"major","A high-risk serotonergic agent (tramadol, meperidine/pethidine, dextromethorphan, linezolid, methylene blue, MAOI) combined with another serotonergic drug.","Serotonin syndrome: hyperthermia, clonus, rigidity.","Avoid the combination; observe label washout periods (for example 14 days after an MAOI, 5 weeks after fluoxetine).","Temperature, clonus, mental state.","serotonin"),
R("combo-serotonin-standard","combination",[C("serotonergic"),C("serotonergic")],"moderate","Two standard serotonergic agents (SSRI/SNRI, triptan, trazodone, mirtazapine, tapentadol) have additive serotonergic effect.","Serotonin syndrome, uncommon at usual doses but risk rises with dose and number of agents.","Use the lowest effective doses, counsel on symptoms, and avoid adding further serotonergic agents.","Agitation, tremor, clonus, fever.","serotonin"),
# QT tiers
R("combo-qt-known-known","combination",[C("qt_known"),C("qt_known")],"major","Two drugs with known QT-prolongation/torsades risk in FDA labels.","Torsades de pointes, especially with hypokalaemia, hypomagnesaemia, bradycardia or congenital long QT.","Avoid the combination or obtain ECG and correct electrolytes first; choose a non-QT alternative where possible.","ECG QTc, potassium, magnesium.","qt",src="fda-qt-labeling"),
R("combo-qt-known-possible","combination",[C("qt_known"),C("qt_possible")],"moderate","A known-risk QT drug plus a possible-risk QT drug.","Additive QT prolongation.","Correct potassium/magnesium, review dose and other QT factors; ECG if additional risk factors exist.","ECG QTc if indicated, electrolytes.","qt",src="fda-qt-labeling"),
R("combo-qt-possible-possible","combination",[C("qt_possible"),C("qt_possible")],"minor","Two possible-risk QT drugs at usual doses.","Small additive QT effect; torsades is uncommon without other risk factors.","No routine action if electrolytes and QTc are normal; reassess if dose rises or risk factors appear.","Electrolytes if clinically indicated.","qt",src="fda-qt-labeling"),
R("pair-domperidone-azole-macrolide","pair",[G("domperidone"),C("cyp3a4_strong_inhibitor")],"major","Strong CYP3A4 inhibitors raise domperidone levels; domperidone itself prolongs QT (labels contraindicate several such combinations).","QT prolongation and sudden cardiac death.","Do not combine domperidone with strong CYP3A4 inhibitors or other known QT drugs; use the lowest dose for the shortest duration.","ECG QTc, electrolytes.","qt",src="fda-qt-labeling"),
R("pair-ondansetron-apomorphine","pair",[G("ondansetron"),G("apomorphine")],"contraindicated","Ondansetron with apomorphine causes profound hypotension and loss of consciousness (label contraindication).","Severe hypotension, syncope.","Do not combine.","Blood pressure.","hypotension"),
R("pair-ondansetron-tramadol","pair",[G("ondansetron"),G("tramadol")],"moderate","Ondansetron may reduce tramadol analgesia (5-HT3 antagonism/CYP2D6) and adds QT effect.","Poor pain control, QT prolongation.","Consider an alternative antiemetic or analgesic if pain control is poor.","Pain score, ECG if indicated.","analgesia-qt"),
# bleeding / hyperK / renal
R("pair-anticoagulant-nsaid","pair",[C("anticoagulant"),C("nsaid")],"major","Anticoagulant plus NSAID (including LMWH plus ketorolac) impairs clotting, platelet function and gastric protection.","Major and gastrointestinal bleeding.","Avoid NSAIDs; use paracetamol or other analgesia. If unavoidable, shortest course plus PPI gastroprotection.","Haemoglobin, bleeding signs, renal function.","bleeding"),
R("pair-antiplatelet-nsaid","pair",[C("antiplatelet"),C("nsaid")],"moderate","Antiplatelet plus NSAID increases GI bleeding; ibuprofen can also block aspirin's antiplatelet effect if timed wrongly.","GI bleeding; reduced aspirin efficacy.","Avoid NSAIDs where possible; add PPI if combined. Separate ibuprofen from immediate-release aspirin per label timing.","Bleeding signs, haemoglobin.","bleeding"),
R("pair-ssri-antiplatelet","pair",[C("ssri"),C("antiplatelet")],"moderate","SSRIs deplete platelet serotonin and impair platelet aggregation, additive with antiplatelets/anticoagulants.","GI and perioperative bleeding.","Add PPI gastroprotection in high GI-risk patients; do not stop the SSRI abruptly.","Bleeding signs.","bleeding"),
R("pair-corticosteroid-anticoagulant","pair",[C("systemic_corticosteroid"),C("anticoagulant")],"moderate","Corticosteroids increase GI bleeding risk and can destabilise INR.","GI bleeding, INR swings.","PPI gastroprotection; monitor INR after steroid changes.","INR, haemoglobin.","bleeding"),
R("pair-trimethoprim-raas","pair",[G("trimethoprim"),C("raas")],"major","Trimethoprim blocks epithelial sodium channels (amiloride-like) and raises potassium and creatinine, additive with ACE inhibitors/ARBs.","Hyperkalaemia and acute kidney injury, especially in older patients and CKD.","Check potassium and creatinine within 3-5 days; avoid in hyperkalaemia or advanced CKD where possible.","Potassium, creatinine.","hyperkalaemia"),
R("pair-trimethoprim-potassium-sparing","pair",[G("trimethoprim"),C("potassium_sparing_diuretic")],"major","Trimethoprim plus spironolactone/eplerenone/amiloride markedly raises potassium.","Life-threatening hyperkalaemia.","Avoid the combination; if unavoidable, check potassium within 48-72 hours.","Potassium, ECG if high.","hyperkalaemia"),
R("pair-ace-sacubitril","pair",[C("ace_inhibitor"),G("sacubitril")],"contraindicated","ACE inhibitor plus sacubitril/valsartan markedly increases angioedema risk; labels require a 36-hour washout in either direction.","Angioedema, potentially fatal.","Do not combine. Observe the 36-hour washout when switching.","Airway symptoms.","angioedema"),
R("pair-ace-arb-aliskiren","pair",[C("ace_inhibitor"),C("arb")],"major","Dual RAAS blockade (ACE inhibitor plus ARB, or aliskiren with ACE inhibitor/ARB in diabetes/CKD) increases hyperkalaemia, hypotension and renal failure without outcome benefit.","Hyperkalaemia, AKI, hypotension.","Avoid dual RAAS blockade; aliskiren with ACE inhibitor/ARB is contraindicated in diabetes and eGFR under 60.","Potassium, creatinine, BP.","hyperkalaemia"),
R("pair-vancomycin-aminoglycoside","pair",[G("vancomycin"),C("aminoglycoside")],"major","Additive nephrotoxicity and ototoxicity.","Acute kidney injury, hearing loss.","Avoid if possible; if essential, monitor levels, renal function and duration closely.","Creatinine, drug levels, hearing.","nephrotoxicity"),
R("pair-vancomycin-piptaz","pair",[G("vancomycin"),G("piperacillin")],"moderate","Vancomycin plus piperacillin-tazobactam is associated with higher AKI rates than vancomycin plus cefepime/meropenem in observational data.","Acute kidney injury.","Monitor creatinine closely; consider cefepime/meropenem backbone in high renal-risk patients per local protocol.","Creatinine, vancomycin AUC/level.","nephrotoxicity"),
R("pair-amphotericin-nephrotoxic","pair",[G("amphotericin b"),C("nephrotoxic")],"major","Amphotericin B plus aminoglycosides, vancomycin, ciclosporin or NSAIDs compounds nephrotoxicity and electrolyte wasting.","AKI, hypokalaemia, hypomagnesaemia.","Avoid other nephrotoxics; pre-hydrate and replace potassium/magnesium per protocol; prefer liposomal formulation in renal risk.","Creatinine, potassium, magnesium.","nephrotoxicity"),
R("pair-nsaid-aminoglycoside","pair",[C("nsaid"),C("aminoglycoside")],"major","NSAIDs reduce renal perfusion and aminoglycoside clearance.","AKI and aminoglycoside toxicity.","Avoid NSAIDs during aminoglycoside therapy.","Creatinine, aminoglycoside levels.","nephrotoxicity"),
# CNS
R("pair-gabapentinoid-opioid","pair",[C("gabapentinoid"),C("opioid")],"major","Gabapentin/pregabalin plus opioids additively depress respiration (FDA warning).","Respiratory depression, sedation, death, especially with COPD, sleep apnoea or renal impairment.","Use lowest doses, taper one agent where possible, counsel on sedation, consider naloxone co-prescription in high risk.","Sedation, respiratory rate.","cns-sedation"),
R("pair-gabapentinoid-benzo-zdrug","pair",[C("gabapentinoid"),C("benzodiazepine")],"moderate","Gabapentinoids plus benzodiazepines/Z-drugs additively cause sedation and falls.","Falls, fractures, cognitive impairment.","Taper to the lowest effective combination, especially in older patients.","Sedation, falls review.","cns-sedation"),
R("pair-zdrug-opioid-benzo","pair",[C("z_drug"),C("opioid")],"major","Z-drugs (zolpidem, zopiclone, eszopiclone) plus opioids or benzodiazepines additively depress respiration and cause complex sleep behaviours.","Respiratory depression, falls, sleep-driving.","Avoid combining sedative-hypnotics; shortest duration at lowest dose.","Sedation, falls.","cns-sedation"),
R("pair-tizanidine-cyp1a2","pair",[G("tizanidine"),C("cyp1a2_inhibitor")],"contraindicated","Fluvoxamine and ciprofloxacin markedly increase tizanidine exposure (label contraindication).","Severe hypotension and sedation.","Do not combine.","Blood pressure, sedation.","hypotension"),
R("pair-clozapine-cyp1a2","pair",[G("clozapine"),C("cyp1a2_inhibitor")],"major","Fluvoxamine/ciprofloxacin raise clozapine levels (fluvoxamine several-fold); smoking cessation also raises levels.","Seizures, sedation, ileus, agranulocytosis risk management complicated.","Reduce clozapine dose per label (to about one-third with strong CYP1A2 inhibitors) and monitor levels.","Clozapine level, ANC per protocol, bowel function.","clozapine-toxicity"),
R("pair-clozapine-inducer-smoking","pair",[G("clozapine"),C("cyp3a4_inducer")],"moderate","Carbamazepine and other inducers lower clozapine levels; carbamazepine also adds agranulocytosis risk and is generally avoided with clozapine.","Psychosis relapse; bone-marrow suppression with carbamazepine.","Avoid carbamazepine with clozapine. Monitor levels when inducers or smoking status change.","Clozapine level, ANC.","clozapine-toxicity"),
# cardio / misc established
R("pair-digoxin-macrolide","pair",[G("digoxin"),C("macrolide")],"major","Macrolides raise digoxin levels via P-gp inhibition and gut flora changes.","Digoxin toxicity: arrhythmia, nausea, visual disturbance.","Check digoxin level, potassium and renal function; reduce digoxin dose if needed.","Digoxin level, ECG, potassium.","digoxin-toxicity"),
R("pair-digoxin-diuretic-hypokalaemia","pair",[G("digoxin"),C("loop_diuretic")],"moderate","Loop/thiazide diuretics cause hypokalaemia and hypomagnesaemia, sensitising the myocardium to digoxin.","Digoxin-toxic arrhythmia at 'therapeutic' levels.","Keep potassium above 4 mmol/L and magnesium replete; monitor renal function.","Potassium, magnesium, creatinine, ECG.","digoxin-toxicity"),
R("pair-digoxin-spironolactone","pair",[G("digoxin"),G("spironolactone")],"moderate","Spironolactone reduces digoxin clearance and interferes with some digoxin assays.","Digoxin toxicity.","Monitor digoxin level and clinical signs after starting/stopping spironolactone.","Digoxin level, ECG.","digoxin-toxicity"),
R("pair-clonidine-betablocker","pair",[G("clonidine"),C("beta_blocker")],"major","Beta blockade during clonidine withdrawal leaves alpha vasoconstriction unopposed.","Rebound hypertensive crisis.","Do not stop clonidine abruptly; taper clonidine first and monitor BP when withdrawing either drug.","Blood pressure.","hypertension-rebound"),
R("pair-riociguat-pde5-nitrate","pair",[G("riociguat"),C("pde5_inhibitor")],"contraindicated","Riociguat plus PDE5 inhibitors or nitrates causes profound hypotension (label contraindication).","Syncope, hypotension.","Do not combine.","Blood pressure.","hypotension"),
R("pair-alpha-blocker-pde5","pair",[C("alpha_blocker"),C("pde5_inhibitor")],"moderate","Additive vasodilation.","Postural hypotension, syncope.","Stabilise on the alpha blocker first; start PDE5 inhibitor at the lowest dose and separate timing per label.","Postural BP.","hypotension"),
R("pair-beta-blocker-hypoglycaemic","pair",[C("beta_blocker"),C("hypoglycemic")],"moderate","Beta blockers mask adrenergic warning signs of hypoglycaemia (tremor, palpitations) and can prolong episodes.","Unrecognised hypoglycaemia.","Counsel patients on insulin/sulfonylureas; cardioselective agents preferred where appropriate.","Glucose monitoring review.","hypoglycaemia"),
R("pair-fluoroquinolone-hypoglycaemic","pair",[C("fluoroquinolone"),C("hypoglycemic")],"moderate","Fluoroquinolones can cause dysglycaemia, especially with sulfonylureas/insulin and in older patients or CKD.","Severe hypoglycaemia or hyperglycaemia.","Monitor glucose closely during fluoroquinolone therapy in diabetes.","Capillary glucose.","hypoglycaemia"),
R("pair-metronidazole-warfarin","pair",[G("metronidazole"),G("warfarin")],"major","Metronidazole (and co-trimoxazole, fluconazole, chloramphenicol) inhibit warfarin metabolism.","INR rise and bleeding.","Check INR within 3-5 days and adjust warfarin dose.","INR.","anticoagulant-levels"),
R("pair-cotrimoxazole-warfarin","pair",[G("sulfamethoxazole"),G("warfarin")],"major","Sulfamethoxazole inhibits CYP2C9 and displaces warfarin from protein binding.","INR rise and bleeding.","Check INR within 3-5 days; consider dose reduction.","INR.","anticoagulant-levels"),
R("pair-capecitabine-warfarin","pair",[C("fluoropyrimidine"),G("warfarin")],"major","Capecitabine/fluorouracil markedly increase warfarin effect.","Major bleeding.","Monitor INR frequently or switch anticoagulant with oncology advice.","INR, bleeding signs.","anticoagulant-levels"),
R("pair-methotrexate-ppi","pair",[G("methotrexate"),C("ppi")],"major","PPIs reduce methotrexate clearance, important at high dose and reported with low-dose weekly therapy.","Myelosuppression, mucositis, hepatotoxicity.","Avoid PPIs around high-dose methotrexate; with low-dose therapy monitor counts and consider H2 blocker timing.","Blood counts, LFTs, methotrexate level if high-dose.","methotrexate-toxicity"),
R("pair-xanthine-thiopurine","pair",[C("xanthine_oxidase_inhibitor"),C("thiopurine")],"major","Allopurinol/febuxostat block thiopurine metabolism (azathioprine, mercaptopurine). Febuxostat with azathioprine/mercaptopurine is contraindicated.","Life-threatening myelosuppression.","Reduce azathioprine/mercaptopurine to about one-quarter to one-third dose with allopurinol; never combine with febuxostat.","Blood counts.","myelosuppression"),
R("pair-azathioprine-warfarin","pair",[G("azathioprine"),G("warfarin")],"moderate","Azathioprine/mercaptopurine reduce warfarin effect.","Subtherapeutic INR and thrombosis.","Monitor INR after starting/stopping thiopurines.","INR.","anticoagulant-levels"),
R("pair-disulfiram-warfarin-phenytoin","pair",[G("disulfiram"),G("warfarin")],"moderate","Disulfiram inhibits warfarin and phenytoin metabolism.","Bleeding or phenytoin toxicity.","Monitor INR/phenytoin and adjust doses.","INR, phenytoin level.","anticoagulant-levels"),
R("pair-metronidazole-alcohol","pair",[G("metronidazole"),G("alcohol")],"moderate","Metronidazole/tinidazole with alcohol can cause a disulfiram-like reaction (label warning).","Flushing, vomiting, hypotension.","Avoid alcohol during therapy and for at least 48-72 hours after (label-specific).","Counsel patient.","disulfiram-reaction"),
R("pair-allopurinol-ace","pair",[G("allopurinol"),C("ace_inhibitor")],"moderate","Allopurinol plus ACE inhibitors increase hypersensitivity reaction risk, especially in renal impairment.","Severe cutaneous adverse reaction.","Counsel on rash; stop and seek urgent review if rash/fever develops.","Skin review, renal function.","hypersensitivity"),
R("pair-lithium-caffeine","pair",[G("lithium"),G("caffeine")],"minor","Caffeine increases lithium clearance; abrupt caffeine withdrawal raises lithium levels.","Lithium toxicity after caffeine cessation.","Keep caffeine intake stable; recheck lithium if intake changes markedly.","Lithium level.","lithium-levels"),
R("pair-phenytoin-folate","pair",[G("phenytoin"),G("folic acid")],"minor","Folic acid supplementation can lower phenytoin levels.","Breakthrough seizures.","Monitor phenytoin after starting folate.","Phenytoin level.","antiepileptic-levels"),
R("pair-cimetidine-metformin","pair",[G("cimetidine"),G("metformin")],"minor","Cimetidine (and dolutegravir, ranolazine) reduce metformin renal clearance via OCT2.","Lactic acidosis risk, mainly in renal impairment.","Cap metformin dose per label with dolutegravir (500 mg twice daily); monitor renal function.","Creatinine/eGFR, lactate if unwell.","lactic-acidosis"),
R("pair-dolutegravir-metformin","pair",[G("dolutegravir"),G("metformin")],"moderate","Dolutegravir inhibits OCT2 and raises metformin exposure.","Lactic acidosis risk.","Limit metformin to 500 mg twice daily with dolutegravir per label.","Renal function, lactate if unwell.","lactic-acidosis"),
R("pair-bleeding-supplement","pair",[C("bleeding_risk_supplement"),C("anticoagulant")],"minor","Ginkgo, high-dose fish oil and vitamin E may add bleeding risk with anticoagulants/antiplatelets.","Bruising/bleeding, usually minor.","Ask about supplements before surgery; stop non-essential supplements perioperatively per protocol.","Bleeding signs.","bleeding"),
R("dup-ppi-minor","duplicate_class",[C("ppi")],"minor","Two proton-pump inhibitors provide no added benefit.","Unnecessary cost and long-term PPI adverse effects.","Use a single PPI at the intended dose.","Medication reconciliation.","duplicate"),
R("dup-zdrug","duplicate_class",[C("z_drug")],"major","Two Z-drugs, or a Z-drug duplicated across products, additively depress respiration and cognition.","Falls, complex sleep behaviours.","Use a single hypnotic at the lowest dose for the shortest time.","Sedation, falls.","duplicate"),
R("dup-gabapentinoid","duplicate_class",[C("gabapentinoid")],"moderate","Gabapentin plus pregabalin is duplicate therapy with additive sedation.","Sedation, ataxia, falls.","Use one gabapentinoid at the intended total dose, adjusted for renal function.","Sedation, renal function.","duplicate"),
R("dup-antiepileptic-inducer","duplicate_class",[C("cyp3a4_strong_inducer")],"moderate","Multiple enzyme inducers compound induction of co-medication metabolism.","Loss of effect of CYP3A4/P-gp substrates.","Review whether each inducer is essential; monitor substrate drug levels/effects.","Substrate levels, clinical response.","duplicate"),
# context rules
R("ctx-raas-pregnancy","context",[C("raas"),CTX("pregnancy")],"contraindicated","ACE inhibitors, ARBs and aliskiren are fetotoxic (renal dysgenesis, oligohydramnios).","Fetal renal failure and death.","Stop RAAS blockers in pregnancy and switch to a pregnancy-safe antihypertensive with specialist advice.","Obstetric review, fetal ultrasound.","pregnancy"),
R("ctx-valproate-pregnancy","context",[G("valproic acid"),CTX("pregnancy")],"major","Valproate is a major teratogen and neurodevelopmental toxicant.","Neural tube defects, reduced IQ, autism spectrum outcomes.","Avoid in pregnancy and in people who could become pregnant without a pregnancy-prevention programme and specialist review.","Specialist review, folate status.","pregnancy"),
R("ctx-methotrexate-isotretinoin-pregnancy","context",[C("teratogen"),CTX("pregnancy")],"contraindicated","Methotrexate, isotretinoin/acitretin, thalidomide and lenalidomide/pomalidomide are potent teratogens.","Severe congenital malformations.","Do not use in pregnancy; follow the label pregnancy-prevention programme.","Pregnancy testing per programme.","pregnancy"),
R("ctx-warfarin-pregnancy","context",[G("warfarin"),CTX("pregnancy")],"major","Warfarin crosses the placenta and is teratogenic, especially in the first trimester, and risks fetal bleeding.","Warfarin embryopathy, fetal haemorrhage.","Use heparin/LMWH in pregnancy except specific mechanical-valve pathways with specialist care.","Specialist anticoagulation review.","pregnancy"),
R("ctx-nsaid-pregnancy","context",[C("nsaid"),CTX("pregnancy")],"major","NSAIDs in later pregnancy close the fetal ductus arteriosus and reduce amniotic fluid; labels advise avoidance from 20 weeks and contraindication in the third trimester.","Oligohydramnios, ductal closure, neonatal renal failure.","Avoid NSAIDs in pregnancy unless specialist-directed; use paracetamol first line.","Obstetric review.","pregnancy"),
R("ctx-tetracycline-fq-pregnancy","context",[C("tetracycline"),CTX("pregnancy")],"major","Tetracyclines affect fetal bone/teeth; fluoroquinolones are generally avoided in pregnancy.","Fetal bone growth and dental effects.","Choose a pregnancy-safe antibiotic where possible.","Obstetric/microbiology advice.","pregnancy"),
R("ctx-statin-pregnancy","context",[C("statin"),CTX("pregnancy")],"moderate","Statins are usually stopped in pregnancy (labels advise discontinuation when pregnancy is recognised for most patients).","Potential fetal risk; maternal cardiovascular risk if stopped in very high-risk patients.","Stop statin in pregnancy unless specialist advice says otherwise (for example homozygous familial hypercholesterolaemia).","Lipid/specialist review.","pregnancy"),
R("ctx-metformin-renal","context",[G("metformin"),CTX("severe_renal_impairment")],"major","Metformin accumulates when eGFR is under 30 and during acute illness/AKI.","Lactic acidosis.","Stop metformin if eGFR is under 30 or during acute illness with AKI risk; follow label eGFR bands and sick-day rules.","eGFR, lactate if unwell.","renal"),
R("ctx-gabapentinoid-renal","context",[C("gabapentinoid"),CTX("renal_impairment")],"major","Gabapentin/pregabalin are renally cleared; standard doses accumulate in CKD.","Sedation, ataxia, respiratory depression.","Apply label renal dose bands by creatinine clearance.","Sedation, creatinine clearance.","renal"),
R("ctx-digoxin-renal-electrolyte","context",[G("digoxin"),CTX("renal_impairment")],"major","Digoxin clearance falls in renal impairment; hypokalaemia/hypomagnesaemia sensitise the heart.","Digoxin-toxic arrhythmia.","Reduce dose, monitor level, potassium, magnesium and renal function.","Digoxin level, ECG, electrolytes.","renal"),
R("ctx-lithium-renal","context",[G("lithium"),CTX("renal_impairment")],"major","Lithium is renally cleared with a narrow therapeutic index.","Lithium toxicity and chronic kidney disease progression.","Monitor lithium, creatinine/eGFR, calcium and thyroid function; apply sick-day rules.","Lithium level, eGFR.","renal"),
R("ctx-qt-electrolyte","context",[C("qt_known"),CTX("hypokalaemia")],"major","Hypokalaemia or hypomagnesaemia markedly increases torsades risk with known QT-prolonging drugs.","Torsades de pointes.","Correct potassium (aim above 4 mmol/L) and magnesium before/while using the QT drug; obtain ECG.","ECG QTc, potassium, magnesium.","qt",src="fda-qt-labeling"),
R("ctx-elderly-sedative","context",[C("benzodiazepine"),CTX("elderly")],"major","Benzodiazepines and Z-drugs in older adults increase falls, fractures, delirium and cognitive impairment (Beers criteria).","Falls, hip fracture, delirium.","Avoid or taper; use non-drug sleep/anxiety measures first.","Falls and cognition review.","elderly"),
R("ctx-elderly-anticholinergic","context",[C("anticholinergic"),CTX("elderly")],"moderate","Anticholinergic burden in older adults causes delirium, urinary retention, constipation and falls.","Delirium, retention, falls.","Deprescribe or substitute; review total anticholinergic burden.","Cognition, bladder/bowel review.","elderly"),
R("ctx-elderly-nsaid-su","context",[C("nsaid"),CTX("elderly")],"major","NSAIDs in older adults carry high GI bleed, renal and cardiovascular risk, especially with anticoagulants, steroids or CKD.","GI haemorrhage, AKI, heart failure.","Avoid chronic NSAIDs; if essential, lowest dose, shortest course, PPI cover and renal monitoring.","Haemoglobin, creatinine, BP.","elderly"),
R("ctx-paediatric-aspirin-codeine","context",[G("aspirin"),CTX("paediatric")],"major","Aspirin in children/adolescents with viral illness is associated with Reye syndrome; codeine/tramadol are contraindicated under 12 years.","Reye syndrome; opioid respiratory depression.","Avoid aspirin under 16 years unless specialist-directed (for example Kawasaki disease); never use codeine/tramadol under 12.","Specialist review.","paediatric"),
R("ctx-hepatic-paracetamol-mtx","context",[G("methotrexate"),CTX("severe_hepatic_impairment")],"major","Methotrexate, isoniazid, valproate and high-dose paracetamol are hepatotoxic; severe liver disease raises toxicity risk.","Drug-induced liver injury.","Avoid or specialist-manage hepatotoxic drugs in severe hepatic impairment; cap paracetamol dose in liver disease/alcohol use.","LFTs, INR, albumin.","hepatic"),
R("ctx-hyperkalaemia-raas-trimethoprim","context",[C("hyperkalaemia_risk"),CTX("hyperkalaemia")],"major","Trimethoprim, RAAS blockers and potassium-sparing diuretics raise potassium further when it is already high.","Cardiac arrest from hyperkalaemia.","Do not start until potassium is controlled; recheck within 48-72 hours if used.","Potassium, ECG.","hyperkalaemia"),
]

# ---------- calibrate / retire existing rules ----------
CAL={
 'combo-bleeding-triad':{'severity':'major','effect':'Very high risk of major and gastrointestinal haemorrhage. Triple therapy is occasionally indicated (for example recent PCI with AF) but only for the shortest planned duration.','action':'Stop the NSAID first unless there is a compelling indication. If triple therapy is intended, document the stop date and add PPI gastroprotection.'},
 'pair-colchicine-cyp3a4strong':{'severity':'major','effect':'Colchicine toxicity (myelosuppression, myopathy, GI upset); fatal toxicity is reported, and the combination is contraindicated when renal or hepatic impairment is present.','action':'Reduce colchicine dose per label with strong CYP3A4/P-gp inhibitors; do not combine if renal or hepatic impairment is present.','escalateIfContext':{'flags':['renal_impairment','severe_hepatic_impairment'],'severity':'contraindicated'}},
 'pair-colchicine-pgp':{'severity':'major','effect':'Colchicine toxicity; contraindicated with renal or hepatic impairment.','action':'Reduce colchicine dose per label with P-gp inhibitors; do not combine if renal or hepatic impairment is present.','escalateIfContext':{'flags':['renal_impairment','severe_hepatic_impairment'],'severity':'contraindicated'}},
 'dup-qt':{'severity':'moderate','mechanism':'Two or more QT-prolonging medicines (see tiered QT rules for known vs possible risk).','effect':'Additive QT prolongation; risk depends on the specific drugs, dose, electrolytes and baseline QTc.'},
 'dup-cns-depressant':{'severity':'moderate','effect':'Additive sedation, falls and respiratory depression; risk is highest with opioids plus benzodiazepines/Z-drugs/gabapentinoids.'},
 'dup-hypoglycemic':{'severity':'monitor','mechanism':'More than one glucose-lowering medicine. Combination therapy (for example insulin plus a sulfonylurea, or metformin plus another agent) is often intended.','effect':'Hypoglycaemia risk depends on the agents: highest with insulin and sulfonylureas, low with metformin/DPP-4/SGLT2/GLP-1 agents alone.','action':'Confirm the combination is intended and hypoglycaemia counselling/monitoring is in place. Do not stop intended therapy on this alert alone.'},
 'dup-antiplatelet':{'severity':'monitor','mechanism':'Dual antiplatelet therapy (aspirin plus a P2Y12 inhibitor) is intended after ACS/PCI for a defined duration.','effect':'Bleeding risk is increased for the planned DAPT duration; premature stopping risks stent thrombosis.','action':'Confirm the DAPT indication and planned stop date. Do not stop DAPT on this alert alone; add PPI gastroprotection if GI risk is high.'},
 'dup-serotonergic':{'severity':'moderate'},
 'combo-serotonin-syndrome':{'severity':'moderate'},
 'combo-qt-multi':{'severity':'major'},
 'ctx-qt-prolonged-qtc':{'severity':'major','sourceId':'fda-qt-labeling'},
 'pair-statin-fibrate':{'severity':'moderate','mechanism':'Statin plus fibrate adds myopathy risk; gemfibrozil is much higher risk than fenofibrate (see specific gemfibrozil rule).'},
}
RETIRE={'pair-statin-macrolide-azole'}  # replaced by per-statin rules
GROUP_BY_PREFIX=[('bleeding','bleeding'),('qt','qt'),('serotonin','serotonin'),('lithium','lithium'),
 ('digoxin','digoxin-toxicity'),('methotrexate','methotrexate-toxicity'),('warfarin','anticoagulant-levels'),
 ('raas','hyperkalaemia'),('ace','hyperkalaemia'),('arb','hyperkalaemia'),('potassium','hyperkalaemia'),
 ('cns','cns-sedation'),('opioid','cns-sedation'),('nephro','nephrotoxicity'),('hypoglyc','hypoglycaemia'),
 ('statin','statin-myopathy'),('cyp3a4','cyp3a4'),('clopidogrel','antiplatelet-efficacy'),
 ('theophylline','theophylline-toxicity'),('phenytoin','antiepileptic-levels'),('carbamazepine','antiepileptic-levels'),
 ('glp1','glp1'),('tirzepatide','glp1'),('semaglutide','glp1'),('nitrate','hypotension'),('pde5','hypotension'),
 ('vasodilator','hypotension'),('betablocker','bradycardia'),('beta','bradycardia'),('ssri','bleeding'),
 ('anticoagulant','bleeding'),('antiplatelet','bleeding'),('corticosteroid','bleeding'),
 ('xanthine','myelosuppression'),('anticholinergic','anticholinergic'),('ppi','duplicate'),
 ('loop','duplicate'),('nsaid','duplicate'),('triple','renal'),('renal','renal'),('hyperkalaemia','hyperkalaemia')]
def group_for(r):
    if r.get('clinicalGroup'): return r['clinicalGroup']
    for k,g in GROUP_BY_PREFIX:
        if k in r['id']: return g
    return r['id']

# remove dead epc duplicate rules + retired
before=len(IR['rules'])
IR['rules']=[r for r in IR['rules'] if not (r['type']=='duplicate_class' and r['subjects'] and r['subjects'][0]['value'].startswith('epc:')) and r['id'] not in RETIRE]
print('removed dead/retired',before-len(IR['rules']))
# apply calibration + source replacement + groups
for r in IR['rules']:
    if r.get('sourceId')=='crediblemeds-qtdrugs': r['sourceId']='fda-qt-labeling'
    if r['id'] in CAL: r.update(CAL[r['id']])
    r['clinicalGroup']=group_for(r)
    if not r.get('sourceUrl'):
        subj=[s['value'] for s in r['subjects'] if s['kind']=='generic']
        q=subj[0] if subj else 'drug interactions'
        r['sourceUrl']='https://dailymed.nlm.nih.gov/dailymed/search.cfm?query='+q.replace(' ','+')
# add new (replace same id)
ids={r['id']:i for i,r in enumerate(IR['rules'])}
for r in NEW:
    if not r.get('sourceUrl'):
        subj=[s['value'] for s in r['subjects'] if s['kind']=='generic']
        q=subj[0] if subj else 'drug interactions'
        r['sourceUrl']='https://dailymed.nlm.nih.gov/dailymed/search.cfm?query='+q.replace(' ','+')
    if r['id'] in ids: IR['rules'][ids[r['id']]]=r
    else: IR['rules'].append(r)
# curated sync: mechanism_rules gets new+calibrated mech rules; legacy gets calibrated legacy
mech_ids={r['id'] for r in mech['rules']}; legacy_ids={r['id'] for r in legacy['rules']}
shipped={r['id']:r for r in IR['rules']}
mech['rules']=[shipped[r['id']] for r in mech['rules'] if r['id'] in shipped]
legacy['rules']=[shipped[r['id']] for r in legacy['rules'] if r['id'] in shipped]
for r in NEW:
    if r['id'] not in mech_ids and r['id'] not in legacy_ids:
        mech['rules'].append(shipped[r['id']])
# signoff: pending entries for new major/contra; embed status in shipped+curated
signed={s['id']:s for s in signoff['signed']}
for r in NEW:
    if r['severity'] in ('major','contraindicated') and r['id'] not in signed:
        e={'id':r['id'],'reviewer':'pending: clinician sign-off required (2027-01-02 audit fix)','date':'2027-01-02','status':'pending'}
        signoff['signed'].append(e); signed[r['id']]=e
for r in IR['rules']:
    e=signed.get(r['id'])
    if e and e.get('status')=='signed': r['signoffStatus']='signed'; r['signedBy']=e['reviewer']
    elif e: r['signoffStatus']='pending'
    elif r['id'] in legacy_ids: r['signoffStatus']='grandfathered'
    else: r['signoffStatus']='not_required'
# re-sync curated copies after signoff embedding
shipped={r['id']:r for r in IR['rules']}
mech['rules']=[shipped[r['id']] for r in mech['rules']]
legacy['rules']=[shipped[r['id']] for r in legacy['rules']]

# ---------- Indian brand expansion ----------
BRANDS={'ecosprin':'aspirin','clopitab':'clopidogrel','deplatt':'clopidogrel','clopilet':'clopidogrel',
'brilinta':'ticagrelor','effient':'prasugrel','warf':'warfarin','acitrom':'acenocoumarol',
'eliquis':'apixaban','xarelto':'rivaroxaban','pradaxa':'dabigatran','lixiana':'edoxaban',
'atorva':'atorvastatin','atorlip':'atorvastatin','lipitor':'atorvastatin','rosuvas':'rosuvastatin',
'rozavel':'rosuvastatin','crestor':'rosuvastatin','zocor':'simvastatin','fibator':'atorvastatin',
'fenolip':'fenofibrate','tricor':'fenofibrate','telma':'telmisartan','losar':'losartan',
'cardace':'ramipril','envas':'enalapril','stamlo':'amlodipine','amlokind':'amlodipine',
'cilacar':'cilnidipine','nicardia':'nifedipine','depin':'nifedipine','dilzem':'diltiazem',
'calaptin':'verapamil','isoptin':'verapamil','metolar':'metoprolol','betaloc':'metoprolol',
'concor':'bisoprolol','nebicard':'nebivolol','carca':'carvedilol','coreg':'carvedilol',
'ciplar':'propranolol','inderal':'propranolol','lasix':'furosemide','dytor':'torsemide',
'aldactone':'spironolactone','minipress':'prazosin','arkamin':'clonidine','urimax':'tamsulosin',
'finast':'finasteride','dutagen':'dutasteride','caverta':'sildenafil','manforce':'sildenafil',
'megalis':'tadalafil','viagra':'sildenafil','cialis':'tadalafil','nitrocontin':'nitroglycerin',
'sorbitrate':'isosorbide dinitrate','imdur':'isosorbide mononitrate','monotrate':'isosorbide mononitrate',
'cordarone':'amiodarone','pacerone':'amiodarone','lanoxin':'digoxin','glycomet':'metformin',
'amaryl':'glimepiride','januvia':'sitagliptin','galvus':'vildagliptin','trajenta':'linagliptin',
'jardiance':'empagliflozin','forxiga':'dapagliflozin','invokana':'canagliflozin',
'ozempic':'semaglutide','rybelsus':'semaglutide','trulicity':'dulaglutide','victoza':'liraglutide',
'mounjaro':'tirzepatide','lantus':'insulin glargine','novorapid':'insulin aspart',
'humalog':'insulin lispro','mixtard':'insulin','thyronorm':'levothyroxine','eltroxin':'levothyroxine',
'neo-mercazole':'carbimazole','pantocid':'pantoprazole','omez':'omeprazole','nexpro':'esomeprazole',
'razo':'rabeprazole','dolo':'paracetamol','crocin':'paracetamol','voveran':'diclofenac',
'zerodol':'aceclofenac','etoshine':'etoricoxib','ultracet':'tramadol','tramazac':'tramadol',
'gabantin':'gabapentin','lyrica':'pregabalin','nexito':'escitalopram','serlift':'sertraline',
'fludac':'fluoxetine','prodep':'fluoxetine','amitone':'amitriptyline','tryptomer':'amitriptyline',
'sizodon':'risperidone','oleanz':'olanzapine','qutan':'quetiapine','clozaril':'clozapine',
'valparin':'valproic acid','encorate':'valproic acid','tegrital':'carbamazepine',
'eptoin':'phenytoin','levipil':'levetiracetam','frisium':'clobazam','zapiz':'clonazepam',
'lonazep':'clonazepam','alprax':'alprazolam','restyl':'alprazolam','etizola':'etizolam',
'zolfresh':'zolpidem','stilnoct':'zolpidem','omnacortil':'prednisolone','wysolone':'prednisolone',
'dexona':'dexamethasone','betnesol':'betamethasone','medrol':'methylprednisolone',
'monocef':'ceftriaxone','taxim':'cefotaxime','ceftum':'cefuroxime','zifi':'cefixime',
'meronem':'meropenem','targocid':'teicoplanin','vancocin':'vancomycin','genticyn':'gentamicin',
'ciplox':'ciprofloxacin','tavanic':'levofloxacin','moxicip':'moxifloxacin','avelox':'moxifloxacin',
'claribid':'clarithromycin','erythrocin':'erythromycin','doxy':'doxycycline','septran':'trimethoprim',
'flagyl':'metronidazole','tiniba':'tinidazole','zocon':'fluconazole','forcan':'fluconazole',
'candiforce':'itraconazole','sporanox':'itraconazole','vfend':'voriconazole','noxafil':'posaconazole',
'fungizone':'amphotericin b','valcivir':'valacyclovir','tamiflu':'oseltamivir',
'tenvir':'tenofovir','lamivir':'lamivudine','sofovir':'sofosbuvir','hepcinat':'sofosbuvir',
'augmentin':'amoxicillin','moxikind':'amoxicillin','azithral':'azithromycin','azee':'azithromycin',
'ondem':'ondansetron','emeset':'ondansetron','perinorm':'metoclopramide','domstal':'domperidone',
'stalopam':'citalopram','paxidep':'paroxetine','venlor':'venlafaxine','dulox':'duloxetine',
'mirtaz':'mirtazapine','bupron':'bupropion','arip':'aripiprazole','halo':'haloperidol',
'serenace':'haloperidol','largactil':'chlorpromazine','phenargan':'promethazine',
'avil':'pheniramine','cetriz':'cetirizine','alerid':'cetirizine','levocet':'levocetirizine',
'allegra':'fexofenadine','montair':'montelukast','asthalin':'salbutamol','levolin':'levosalbutamol',
'duolin':'ipratropium','tiova':'tiotropium','foracort':'budesonide','seroflo':'fluticasone',
'budecort':'budesonide','flomist':'fluticasone','nasonex':'mometasone','rhinocort':'budesonide',
'zyloprim':'allopurinol','febuget':'febuxostat','colchicine':'colchicine','goutnil':'colchicine',
'zyrtec':'cetirizine','claritin':'loratadine','benadryl':'diphenhydramine','atarax':'hydroxyzine',
'buscopan':'hyoscine','cyclopam':'dicyclomine','meftal':'mefenamic acid','brufen':'ibuprofen',
'combiflam':'ibuprofen','flexon':'ibuprofen','nicip':'nimesulide','nimulid':'nimesulide',
'dynapar':'diclofenac','volini':'diclofenac','sumo':'nimesulide','proxyvon':'tramadol',
'fortwin':'pentazocine','morphine':'morphine','fentanyl':'fentanyl','pethidine':'meperidine'}
for k,v in BRANDS.items(): IR['brands'].setdefault(k,v)

# ---------- version + honest coverage ----------
IR['version']='2.0.0'; IR['generated']='2027-01-02'
classified=[g for g in IR['generics'] if any(not t.startswith('epc:') for t in dc.get(g,[]))]
uncovered=[g for g in IR['generics'] if g not in set(classified)]
IR['coverage']={'firingRules':len(IR['rules']),'genericsListed':len(IR['generics']),
 'classifiedGenerics':len(classified),'uncoveredGenerics':uncovered,
 'brandsMapped':len(IR['brands']),
 'note':'Every listed generic is either classified (curated/INN-stem tag that can fire a rule) or named in uncoveredGenerics. Absence of a finding is not safety.'}
print('rules',len(IR['rules']),collections.Counter(r['severity'] for r in IR['rules']),
      'classified',len(classified),'/',len(IR['generics']),'brands',len(IR['brands']))

save('data/interaction-rules.json',IR)
save('scripts/interactions/curated/mechanism_rules.json',mech)
save('scripts/interactions/curated/legacy_rules.json',legacy)
save('scripts/interactions/curated/curated_overrides.json',ov)
save('scripts/interactions/curated/signoff.json',signoff)
save('scripts/interactions/curated/sources.json',sources)
# emit js twin preserving header style
hdr="""/* ============================================================================
   StewardMD — Drug–Drug Interaction Ruleset (GENERATED — do not edit by hand)
   ----------------------------------------------------------------------------
   ⚠️  CLINICAL DECISION SUPPORT ONLY — REQUIRES CLINICIAN SIGN-OFF.
   Generated by scripts/interactions/build_all.py from OPEN, commercially-safe
   sources (RxNorm/RxClass, ONC/NLM High-Priority DDI, openFDA/DailyMed labeling).
   QT tiers are curated from FDA labels (CredibleMeds removed 2027-01-02:
   licence unresolved for commercial use). Drug classes are auto-derived plus
   curated pins; interaction rules are class/mechanism-based. This is a broad
   SCREEN, NOT an exhaustive commercial compendium: absence of a finding does
   NOT mean a combination is safe.
   To change data, edit scripts/interactions/curated/* and re-run the pipeline.
   Exposes window.INTERACTION_RULES. Load BEFORE medlist.js.
   ========================================================================== */
(function () {
  "use strict";
  window.INTERACTION_RULES = """
with open('interaction-rules.js','w') as f:
    f.write(hdr); json.dump(IR,f,indent=2,ensure_ascii=False); f.write(';\n})();\n')
print('done')
