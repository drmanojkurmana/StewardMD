/* functions/_wardsynq/high-alert.js - which medicines are high alert here, and whether an order is one of them.
 *
 * What it decides: a high-alert dose needs a second person at the bedside (wardsynq-meds.js administer), and an overdue one
 * is a surveillance signal. The list used to be empty until a hospital filled it in, so neither happened for insulin or
 * heparin, and it was matched as text, so "insulin" missed Lantus and Mixtard.
 *
 * THE STARTER LIST is used while the hospital's own list is blank. Source: "ISMP List of High-Alert Medications in Acute
 * Care Settings", Institute for Safe Medication Practices, 2024 edition (MS5760, January 2024,
 * online.ecri.org/hubfs/ISMP/Resources/ISMP_HighAlert_AcuteCare_List.pdf). The groups and the route limits are ISMP's; the
 * members named under a group are ours, from the generics this app already carries, with the Indian and British names.
 * UNAPPROVED: needs clinician sign-off (pharmacy and nursing leads; Admin, Clinical seed data).
 * Not covered here: epidural and intrathecal medicines, dialysis and cardioplegic solutions, liposomal forms and
 * sterile water, because an order does not say reliably that it is one.
 *
 * THE HOSPITAL'S OWN LIST WINS OUTRIGHT, and with it the witness is absolute. A BLANK SAVED LIST IS NOT "NONE": the Admin
 * form saves every setting together, so a hospital that only ever set its antibiotics has a blank list it never chose, and
 * the screen calls blank "not configured". Blank therefore means the starter list.
 *
 * ONE NURSE ON DUTY. Nobody at the hospital chose the starter list, so it must not stop a dose when there is no second
 * person: under it, and only under it, the nurse may give the dose alone with a recorded reason. A controlled drug's
 * witness (controlled-drugs.js) is not affected by any of this.
 */
import { resolveComponents } from "../../wardsynq/wardsynq-safety.js";
import INSULIN_DB from "../../insulin-db.js";

const str = (v) => (v == null ? "" : String(v).trim());
const item = (id, label, names, extra) => Object.freeze({ id, label, names: Object.freeze(names), ...(extra || {}) });

/* injection: ISMP lists it by injection only, so a tablet of it is not high alert. minPercent: the strength ISMP starts at
 * (dextrose 20% or more, sodium chloride above 0.9%). Any other item is high alert by every route. */
const HIGH_ALERT_STARTER = Object.freeze({
  version: "ismp-acute-care-2024",
  source: "ISMP List of High-Alert Medications in Acute Care Settings, 2024",
  items: Object.freeze([
    item("insulin", "Insulin, all routes", ["insulin"]),
    item("opioids", "Opioids, all routes", ["morphine", "fentanyl", "remifentanil", "sufentanil", "alfentanil", "pethidine", "meperidine", "tramadol", "tapentadol",
      "codeine", "dihydrocodeine", "oxycodone", "hydrocodone", "oxymorphone", "hydromorphone", "methadone", "buprenorphine", "butorphanol", "nalbuphine", "pentazocine",
      "dextropropoxyphene", "propoxyphene", "levorphanol", "paregoric", "opium"]),
    item("anticoagulants", "Anticoagulants", ["heparin", "enoxaparin", "dalteparin", "nadroparin", "tinzaparin", "parnaparin", "reviparin", "certoparin", "bemiparin", "fondaparinux",
      "warfarin", "acenocoumarol", "nicoumalone", "phenindione", "rivaroxaban", "apixaban", "edoxaban", "dabigatran", "argatroban", "bivalirudin", "desirudin"]),
    item("glycoprotein-inhibitors", "Glycoprotein IIb/IIIa inhibitors", ["eptifibatide", "tirofiban", "abciximab"]),
    item("thrombolytics", "Thrombolytics", ["alteplase", "tenecteplase", "reteplase", "streptokinase", "urokinase"]),
    item("sulfonylureas", "Sulfonylureas, oral", ["glimepiride", "gliclazide", "glipizide", "glibenclamide", "glyburide", "tolbutamide", "chlorpropamide", "tolazamide"]),
    item("neuromuscular-blockers", "Neuromuscular blocking agents", ["succinylcholine", "suxamethonium", "atracurium", "cisatracurium", "vecuronium", "rocuronium", "pancuronium", "mivacurium"]),
    item("anaesthetics", "Anaesthetics, general", ["propofol", "ketamine", "etomidate", "thiopental", "thiopentone", "methohexital", "sevoflurane", "isoflurane", "desflurane"]),
    item("sedation", "Sedatives, injection", ["midazolam", "lorazepam", "dexmedetomidine"], { injection: true }),
    item("adrenergic-agonists", "Adrenergic agonists, injection", ["adrenaline", "epinephrine", "noradrenaline", "norepinephrine", "phenylephrine", "dopamine", "dobutamine"], { injection: true }),
    item("adrenergic-antagonists", "Adrenergic antagonists, injection", ["metoprolol", "propranolol", "labetalol", "esmolol", "landiolol"], { injection: true }),
    item("antiarrhythmics", "Antiarrhythmics, injection", ["amiodarone", "lidocaine", "lignocaine"], { injection: true }),
    item("inotropes", "Inotropes, injection", ["digoxin", "milrinone"], { injection: true }),
    item("chemotherapy", "Chemotherapy, and oral methotrexate for any use", ["methotrexate", "cyclophosphamide", "ifosfamide", "melphalan", "chlorambucil", "busulfan", "bendamustine",
      "carmustine", "lomustine", "dacarbazine", "temozolomide", "procarbazine", "thiotepa", "mitomycin", "cisplatin", "carboplatin", "oxaliplatin", "doxorubicin", "daunorubicin",
      "epirubicin", "idarubicin", "mitoxantrone", "etoposide", "irinotecan", "topotecan", "docetaxel", "paclitaxel", "cabazitaxel", "vincristine", "vinblastine", "vinorelbine",
      "fluorouracil", "capecitabine", "gemcitabine", "cytarabine", "azacitidine", "decitabine", "fludarabine", "cladribine", "mercaptopurine", "thioguanine", "hydroxyurea",
      "pemetrexed", "bleomycin", "dactinomycin", "bortezomib", "carfilzomib", "asparaginase"]),
    item("potassium", "Potassium chloride and potassium phosphate, injection", ["potassium chloride", "potassium phosphate", "kcl"], { injection: true }),
    item("hypertonic-saline", "Sodium chloride above 0.9%", ["sodium chloride", "saline", "nacl"], { injection: true, minPercent: 0.9, above: true }),
    item("hypertonic-dextrose", "Dextrose 20% or more", ["dextrose", "glucose"], { injection: true, minPercent: 20 }),
    item("magnesium", "Magnesium sulfate, injection", ["magnesium sulfate", "magnesium sulphate", "mgso4"], { injection: true }),
    item("parenteral-nutrition", "Parenteral nutrition", ["parenteral nutrition", "tpn"]),
    item("others", "Epoprostenol, nitroprusside, oxytocin, promethazine, tranexamic acid and vasopressin, injection",
      ["epoprostenol", "nitroprusside", "oxytocin", "promethazine", "tranexamic acid", "vasopressin"], { injection: true }),
  ]),
});

/* A route that is plainly not an injection. A route left blank or not understood counts as one: a second look is the
 * cheaper mistake. */
const NOT_INJECTED = /^(po|p\/o|per ?os|per ?oral|(per|by) ?mouth|mouth|oral(ly)?|tab(let)?|ng|n\/g|rt|ryles.*|peg|sl|sublingual(ly)?|buccal|pr|per ?rect(um|al)|rectal(ly)?|pv|vaginal(ly)?|top(ical)?(ly)?|local|td|transdermal|patch|inh(aled|alation)?|neb(uli[sz]ed|ulisation|ulization)?|nasal(ly)?|in|intranasal|eye|ear|ophthalmic|otic|gargle)$/i;
const injected = (route) => !NOT_INJECTED.test(str(route).replace(/\./g, "").replace(/\s+route$/i, "").trim());

/* Insulin brand -> its generic, from the app's own insulin list (insulin-db.js). brand-generics.js and the rule pack carry
 * only Actrapid and Huminsulin R, so Lantus, Mixtard and NovoRapid resolved to nothing. The first word names the brand:
 * "Mixtard 30" and "Humulin 70/30" are written with any strength after them. */
const INSULIN_BRANDS = new Set(["huminsulin", "wosulin", "insugen", "ryzodeg", "insuman", "basugine", "recosulin", "abasaglar", "rezvoglar"]);
/* Common brand and short names for a listed medicine that neither brand-generics.js nor the rule pack resolves. */
const ALSO_CALLED = Object.freeze({ fragmin: "dalteparin", lmwh: "heparin", acitrom: "acenocoumarol", sintrom: "acenocoumarol", coumadin: "warfarin", uniwarfin: "warfarin",
  morcontin: "morphine", pitocin: "oxytocin", syntocinon: "oxytocin", folitrax: "methotrexate" });
for (const r of (INSULIN_DB && INSULIN_DB.list && INSULIN_DB.list()) || []) {
  for (const b of r.brands || []) { const w = str(b && b.name).toLowerCase().split(/[\s/]+/)[0]; if (w.length >= 4) INSULIN_BRANDS.add(w); }
}

const words = (t) => " " + str(t).toLowerCase().replace(/[^a-z0-9%.]+/g, " ").trim() + " ";
/** The largest percentage written in the drug's name ("Dextrose 25%", "D50", "3% saline"), or null when none is. */
function percentIn(text, names) {
  const t = str(text).toLowerCase();
  // The strength written WITH the substance first: "Dextrose 5% and sodium chloride 0.9%" is ordinary dextrose saline, not 5% saline.
  const sub = (names || []).join("|"), own = sub && (new RegExp(`\\b(?:${sub})\\b[^\\d%+&,]{0,12}(\\d+(?:\\.\\d+)?)\\s*%`).exec(t) || new RegExp(`(\\d+(?:\\.\\d+)?)\\s*%\\s*(?:w/v\\s*)?(?:normal\\s+)?(?:${sub})\\b`).exec(t));
  if (own) return Number(own[1]);
  const found = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
  const d = /\bd\s?-?(\d{1,2})w?\b/.exec(t); if (d) found.push(Number(d[1]));
  return found.length ? Math.max(...found) : null;
}

/** PURE. What an order is, for matching: its own words, and every generic its name or brand resolves to. */
function readOrder(order, pack) {
  const o = order || {}, texts = [str(o.drug), str(o.drugCode)].filter(Boolean);
  const generics = new Set();
  for (const t of texts) {
    if (pack) for (const g of resolveComponents(t, pack)) generics.add(g);
    for (const w of words(t).split(" ")) {
      if (INSULIN_BRANDS.has(w)) generics.add("insulin");
      if (Object.prototype.hasOwnProperty.call(ALSO_CALLED, w)) generics.add(ALSO_CALLED[w]);
    }
  }
  return { texts, hay: texts.concat([...generics]).map(words).join("|"), generics, injected: injected(o.route) };
}
function inItem(it, r) {
  if (it.injection && !r.injected) return false;
  // "D25" and "hypertonic saline" name no substance and strength the way "Dextrose 25%" does.
  const named = it.names.some((n) => r.hay.includes(" " + n + " ")) || (it.id === "hypertonic-dextrose" && r.texts.some((t) => /\bd\s?-?\d{2}w?\b/i.test(t)));
  if (!named) return false;
  if (it.minPercent == null) return true;
  if (/hypertonic/i.test(r.texts.join(" "))) return true;
  const percent = percentIn(r.texts[0], it.names) ?? percentIn(r.texts[1], it.names);
  return percent != null && (it.above ? percent > it.minPercent : percent >= it.minPercent);
}

const groupOf = (name) => {
  const n = str(name).toLowerCase().replace(/s$/, "");
  return HIGH_ALERT_STARTER.items.find((it) => it.id.replace(/s$/, "") === n) || null;
};

/**
 * PURE. The list in force for this hospital, and the test an order is put to.
 *
 * { source: "hospital" | "starter", drugs, matches(order) }. A hospital's entry matches as it always did (the words are in
 * the order's drug name), and now also when the order resolves to the same generic (a brand, or one ingredient of a
 * combination), and when the entry names a group of the starter list ("insulin", "opioids").
 */
function highAlertFor(cfg, pack) {
  const own = (cfg && Array.isArray(cfg.highAlertDrugs) ? cfg.highAlertDrugs : []).map(str).filter(Boolean);
  if (!own.length) return { source: "starter", drugs: HIGH_ALERT_STARTER.items.map((i) => i.label), matches: (order) => { const r = readOrder(order, pack); return HIGH_ALERT_STARTER.items.some((it) => inItem(it, r)); } };
  const entries = own.map((name) => {
    const group = groupOf(name);
    return { text: name.toLowerCase(), group: group ? { ...group, injection: false } : null, generics: pack ? resolveComponents(name, pack) : [] };
  });
  return {
    source: "hospital", drugs: own,
    matches: (order) => {
      const r = readOrder(order, pack);
      return entries.some((e) => r.texts.some((t) => t.toLowerCase().includes(e.text)) || e.generics.some((g) => r.generics.has(g)) || (e.group && inItem(e.group, r)));
    },
  };
}

export { HIGH_ALERT_STARTER, highAlertFor };
