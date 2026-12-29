/* functions/_wardsynq/ward-class.js - what kind of stay (Encounter.class) a ward's own TYPE makes.
 *
 * A patient moved to intensive care kept the class they were admitted with, so the ICU cards, device pairing and
 * the ICU census did not see them. The class now follows the ward, decided here on the server from what the
 * hospital CONFIGURED, never from the ward's name:
 *   1. the ward's own type (Admin, Wards)
 *   2. the staffing settings' unit type for the ward, and which unit types are ICUs (nurse-staffing.js)
 *
 * "general" IS ALSO THE DEFAULT (_opd_org.js ward()), so it cannot always be read as a statement. It is believed only
 * when the hospital types its intensive care wards (another ward is one) and this ward's name does not say otherwise.
 * Anything else unknown KEEPS the class the patient has, and the answer says so. The name is only ever used to doubt a
 * default, never to choose a class. HDU and step-down are not mapped: hospitals differ on whether they are ICU.
 *
 * node --test test/wardsynq-transfer-class-devices.test.mjs
 */
import { listWards } from "../_opd_org_store.js";
import { readStaffingNorms } from "./nurse-staffing.js";

const str = (v) => (v == null ? "" : String(v).trim());
const low = (v) => str(v).toLowerCase();
const CHILD = Object.freeze(["PEDIATRICS", "NICU"]);
const SPECIAL = Object.freeze(["MATERNITY", "PEDIATRICS", "NICU"]);

/** PURE. Words that name a kind of unit -> class, or null when they do not clearly name one. */
function classOfWords(words) {
  const t = " " + low(words).replace(/[^a-z0-9]+/g, " ").trim() + " ";
  if (t === "  " || / (non|post|step|stepdown|down|hdu|dependency) /.test(t)) return null;
  const intensive = / (icu|ccu|iccu|cicu|micu|sicu|picu|cticu|cvicu|nsicu|itu) /.test(t) || / (intensive|critical|coronary) care /.test(t);
  if (/ nicu /.test(t) || (intensive && / (neonatal|newborn) /.test(t))) return "NICU";
  if (intensive) return "ICU";
  if (/ (maternity|labour|labor|obstetrics?|antenatal|postnatal) /.test(t)) return "MATERNITY";
  if (/ (paediatrics?|pediatrics?|children|childrens) /.test(t)) return "PEDIATRICS";
  if (/^ (ipd|inpatient|medical|medicine|surgical|surgery|orthopa?edics?|private|semi private)( ward)? $/.test(t)) return "IPD";
  return null;
}

/** PURE. One ward -> { cls, isDefault }. `cls` null = the hospital has not said. */
function classOfWard(ward, staffing) {
  if (!ward) return { cls: null, isDefault: false };
  const typed = classOfWords(ward.type);
  if (typed) return { cls: typed, isDefault: false };
  const key = Object.keys((staffing && staffing.wardTypes) || {}).find((w) => low(w) === low(ward.name));
  const unit = key ? staffing.wardTypes[key] : "";
  if (unit) {
    const named = classOfWords(unit);
    if ((staffing.icuUnitTypes || []).some((u) => low(u) === low(unit))) return { cls: named === "NICU" ? "NICU" : "ICU", isDefault: false };
    if (named && named !== "ICU" && named !== "NICU") return { cls: named, isDefault: false };
  }
  // A blank type is stored as "general". The name may contradict that default; it never decides on its own.
  if (/^general( ward)?$/.test(low(ward.type))) {
    const hint = classOfWords(ward.name) || classOfWords(ward.code);
    return hint && hint !== "IPD" ? { cls: null, isDefault: false } : { cls: "IPD", isDefault: true };
  }
  return { cls: null, isDefault: false };
}

/** The destination ward's class from the hospital's own settings. -> { cls, isDefault, typesIcu, reason } */
async function wardClass(env, orgId, wardName, wsqCfg) {
  const none = (reason) => ({ cls: null, isDefault: false, typesIcu: false, reason });
  if (!orgId) return none("ward_not_listed");
  let wards;
  try { wards = await listWards(env, orgId); } catch { return none("wards_unreadable"); }
  const staffing = readStaffingNorms(wsqCfg);
  const active = (wards || []).filter((w) => w && w.active);
  const typesIcu = active.some((w) => ["ICU", "NICU"].includes(classOfWard(w, staffing).cls));
  // The master ward when there is one; a hospital that only typed the ward in its staffing settings still said so.
  const ward = active.find((w) => low(w.name) === low(wardName)) || { name: str(wardName), code: "", type: "" };
  const out = classOfWard(ward, staffing);
  return { ...out, typesIcu, reason: out.cls ? null : "ward_type_not_set" };
}

/**
 * PURE. The class a stay has after a move. `known` is wardClass()'s answer; `stated` is a unit a person named for this
 * move (a transfer request into ICU, leaving recovery to a unit), used only when the ward itself does not say.
 * -> { cls, classBeforeIcu, kept } ; kept is why the class was not decided by the ward, or null.
 */
function nextStayClass({ current, known, stated, sameWard }) {
  const was = str(current && current.class), before = str(current && current.classBeforeIcu) || null;
  const to = (cls, kept) => ({
    cls, kept: kept || null,
    /* What the patient was before intensive care, so a child or a mother keeps their own cards in the ICU and goes
     * back to them after it. Carried while in ICU, dropped on leaving. */
    classBeforeIcu: cls === "ICU" ? (was === "ICU" ? before : was || null) : null,
  });
  const { cls, isDefault } = known;
  /* A baby rooming in with its mother is not a maternity patient, and a mother beside her baby is not a child: the
   * ward says where they are, not which of the two they are. */
  const who = was === "ICU" ? before : was;
  if ((cls === "MATERNITY" && CHILD.includes(who)) || (CHILD.includes(cls) && who === "MATERNITY")) return to(who, "different_patient_group");
  if (cls && !isDefault && cls !== "IPD") return to(cls);
  if (sameWard) return to(was);                                    // another bed on the same ward: nothing new was said
  if (stated && (!cls || isDefault)) return to(stated);
  if (!cls) return to(was, known.reason || "ward_type_not_set");
  // An ordinary ward. It ends intensive care; it does not end being a child or a maternity patient.
  if (was === "ICU") {
    if (isDefault && !known.typesIcu) return to(was, "ward_type_not_set");
    return to(SPECIAL.includes(before) ? before : "IPD");
  }
  return SPECIAL.includes(was) ? to(was, "general_ward") : to("IPD");
}

export { classOfWords, classOfWard, wardClass, nextStayClass };
