/* StewardMD - English medical words in English letters in Telugu and Tamil transcripts (owner 2026-12-24).
 * ---------------------------------------------------------------------------
 * The voice models write "బ్లడ్" or "ஹார்ட்" for blood and heart. Doctors read the English spelling faster, and the drug-name
 * checks only read English letters. Medical words only, listed by hand; everyday words and the rest of the sentence are not touched.
 * Case endings stay on the word: కిడ్నీకి -> kidneyకి, ஹார்ட்டுக்கு -> heartக்கு.
 * fix(text) -> text. Same rules and list as whisper-stt/docs/med_english.py, which was measured on real recordings.
 */
(function (root) {
  "use strict";
  var WORDS = {
    te: "ఎండోక్రోనాలజిస్ట్ endocrinologist|ఆస్టియోపోరోసిస్ osteoporosis|కార్బోహైడ్రేట్ carbohydrate|వ్యాక్సినేషన్ vaccination|న్యూరాలజిస్ట్ neurologist|థైరాయిడైటిస్ thyroiditis|వాస్క్లైటిస్ vasculitis|న్యూట్రియంట్ nutrient|యాంటీబయోటిక్ antibiotic|న్యూట్రోఫిల్ neutrophil|కొలెస్ట్రాల్ cholesterol|బ్యాక్టీరియా bacteria|అల్ట్రాసౌండ్ ultrasound|రుమటాలజిస్ట్ rheumatologist|రెమటాలజిస్ట్ rheumatologist|గైనకాలజిస్ట్ gynecologist|పాంక్రియాస్ pancreas|హెపటోసైట్స్ hepatocytes|ఆర్థ్రైటిస్ arthritis|స్క్లరోసిస్ sclerosis|క్యాటరాక్ట్ cataract|ఇన్ఫ్లమేషన్ inflammation|ఇన్ఫ్లమేటరీ inflammatory|డెఫిషియన్సీ deficiency|ఎలక్ట్రలైట్ electrolyte|మక్రోఫేజెస్ macrophages|ఆయింట్మెంట్ ointment|బయోలాజిక్స్ biologics|ఎన్ఎస్ఐడిస్ NSAIDs|ట్రీట్మెంట్ treatment|గ్లూకోమీటర్ glucometer|రమటాలజిస్ట్ rheumatologist|ఇంటెస్టైన్ intestine|ఫైబ్రోసిస్ fibrosis|ఆర్థరైటిస్ arthritis|సోరియాసిస్ psoriasis|ఆటోఇమ్యూన్ autoimmune|ఇన్ఫెక్షన్ infection|స్టిఫ్నెస్ stiffness|ఈస్ట్రోజన్ estrogen|బిలీరూబిన్ bilirubin|ప్లేట్లెట్ platelet|క్రోమోసోమ్ chromosome|స్టిరాయిడ్ steroid|స్టీరాయిడ్ steroid|వ్యాక్సిన్ vaccine|బయాలజిక్స్ biologics|బయోలజిక్స్ biologics|ఇన్హిబిటర్ inhibitor|డైజెస్టివ్ digestive|హెపటైటిస్ hepatitis|డయాబెటిస్ diabetes|క్యాన్సర్ cancer|మయోసైటిస్ myositis|సిండ్రోమ్ syndrome|రుమటాయిడ్ rheumatoid|రెమటాయిడ్ rheumatoid|రోమటాయిడ్ rheumatoid|జోగ్రన్స్ Sjogrens|ఇమ్యూనిటీ immunity|గ్లైకోజన్ glycogen|ఇన్సులిన్ insulin|యాంటీబాడీ antibody|మెలనోసైట్ melanocyte|జెనటిక్స్ genetics|ఇంజెక్షన్ injection|డయాగ్నోస్ diagnose|హాస్పిటల్ hospital|బ్రెయిన్ brain|స్ప్లీన్ spleen|థైరాయిడ్ thyroid|డయాఫ్రమ్ diaphragm|సిరోసిస్ cirrhosis|సీలియాక్ celiac|రమటాయిడ్ rheumatoid|గ్రేవ్స్ Graves|డిసీజెస్ diseases|డిసీసెస్ diseases|స్ట్రోక్ stroke|క్రానిక్ chronic|వీక్నెస్ weakness|గ్లూకోస్ glucose|గ్లూకోజ్ glucose|హార్మోన్ hormone|ప్రోటీన్ protein|ఆక్సిజన్ oxygen|టాక్సిన్ toxin|జెనెటిక్ genetic|మెడిసిన్ medicine|ఓవర్డోస్ overdose|టాబ్లెట్ tablet|వాక్సిన్ vaccine|ఎల్ఎఫ్టి LFT|క్లినిక్ clinic|స్ట్రెస్ stress|జాయింట్ joint|బ్లాడర్ bladder|ఆర్గాన్ organ|జాండిస్ jaundice|హషమటోస్ Hashimotos|ఇమ్యూన్ immune|సివియర్ severe|విటమిన్ vitamin|వైటమిన్ vitamin|మెలనిన్ melanin|గ్లూటన్ gluten|డాక్టర్ doctor|పేషెంట్ patient|డైజెషన్ digestion|లంగ్స్ lungs|కిడ్నీ kidney|హార్ట్ heart|స్కిన్ skin|స్టమక్ stomach|టిష్యూ tissue|ఆర్గన్ organ|కోవిడ్ covid|డిసీజ్ disease|డిసీస్ disease|సింటమ్ symptom|పెయిన్ pain|రాషెస్ rashes|ఫెటీగ్ fatigue|అల్సర్ ulcer|ఫ్యాట్ fat|ఫ్యాటీ fatty|మినరల్ mineral|యాసిడ్ acid|యూరిన్ urine|స్టూల్ stool|లివర్ liver|బ్లడ్ blood|నర్వ్ nerve|లూపస్ lupus|ఫీవర్ fever|షుగర్ sugar|కాపర్ copper|యసిడ్ acid|వైరస్ virus|వైరల్ viral|డ్రగ్ drug|లంగ్ lung|హాట్ heart|మసల్ muscle|మజల్ muscle|బోన్ bone|బైల్ bile|సెల్ cell|కాఫ్ cough|రాష్ rash|ఐరన్ iron|జీన్ gene|డోస్ dose|డైట్ diet|గట్ gut",
    ta: "டெர்மெட்டாலஜிஸ்ட் dermatologist|சைக்கியாட்ரிஸ்ட் psychiatrist|அப்பெண்டிசைடிஸ் appendicitis|அப்ஸ்ட்ராக்டிவ் obstructive|பிரிஸ்கிரிப்ஷன் prescription|டிரான்ஸ்பளான்ட் transplant|கார்டியாலஜிஸ்ட் cardiologist|நியூட்ரிஷனிஸ்ட் nutritionist|அப்பண்டிசைடிஸ் appendicitis|அப்ஸ்ட்ரக்டிவ் obstructive|வென்ட்ரிகுலர் ventricular|கான்ஸ்டிபேஷன் constipation|காம்ப்ளிகேஷன் complication|ட்ரிப்டோஃபேன் tryptophan|டிபிபுலேட்டர் defibrillator|ட்ரீட்மென்ட் treatment|ட்ரீட்மெண்ட் treatment|டிபிபலேட்டர் defibrillator|சைக்காட்ரிக் psychiatric|பீடியாட்ரிக் pediatric|டயாபெட்டீஸ் diabetes|டயாபெட்டிக் diabetic|இன்ஃபெக்ஷன் infection|இன்பிளமேஷன் inflammation|டிஸ்பங்கஷன் dysfunction|கொலஸ்ட்ரால் cholesterol|இம்யூனிட்டி immunity|ப்ரோபயாடிக் probiotic|ப்ரோபயோடிக் probiotic|சப்ளிமெண்ட் supplement|பேஸ்மேக்கர் pacemaker|எண்டோஸ்கோப் endoscope|ஹாஸ்பிட்டல் hospital|கார்டியாலஜி cardiology|டயாபட்டிக் diabetic|இன்பெக்ஷன் infection|இன்பளமேஷன் inflammation|டிஸ்ஆர்டர் disorder|சின்ட்ரோம் syndrome|ஃபிராக்சர் fracture|அட்ரினலின் adrenaline|பாக்டீரியா bacteria|ஸ்டாட்டின் statin|இன்ஜெக்ஷன் injection|ஆம்புடேஷன் amputation|ஸ்டென்டிங் stenting|ட்ரெட்மில் treadmill|ஸ்கிரீனிங் screening|டென்டிஸ்ட் dentist|ஸ்மோக்கிங் smoking|டியோடினல் duodenal|ஹலிடோசிஸ் halitosis|டயாபிடீஸ் diabetes|டயாபெடிக் diabetic|இன்பமேஷன் inflammation|டயர்ட்னஸ் tiredness|மியூடேஷன் mutation|இன்சுலின் insulin|ஹார்மோனல் hormonal|ஆஸ்பிரின் aspirin|இன்ஜக்ஷன் injection|டயாலிசிஸ் dialysis|ஹாஸ்பிடல் hospital|டைஜஸ்டிவ் digestive|ஈசோபேகஸ் esophagus|டயாபடீஸ் diabetes|ஸ்ட்ரோக் stroke|டிப்ரஷன் depression|ஸ்ட்ரெஸ் stress|ஸ்னோரிங் snoring|இரிடேஷன் irritation|கேவிட்டி cavity|ஹார்மோன் hormone|ஆக்சிஜன் oxygen|ஆக்ஸிஜன் oxygen|டாக்சின் toxin|ஜெனெடிக் genetic|ஆல்கஹால் alcohol|பப்ரோசன் naproxen|மெடிசின் medicine|ஸ்டென்ட் stent|ஸ்டொமக் stomach|ஆர்ட்ரி artery|கேன்சர் cancer|கான்சர் cancer|சிம்டம் symptom|ஸ்ட்ரஸ் stress|ஜிஆர்டி GERD|டோபமைன் dopamine|ஜெனடிக் genetic|டிரக்ஸ் drugs|எஸ்ஆர்ஐ SRI|ஆபரேஷன் operation|ஆன்ஜியோ angio|பேஷன்ட் patient|டாக்டர் doctor|டைஜெஷன் digestion|மென்சஸ் menses|ஹார்ட் heart|ஸ்கின் skin|ஆர்கன் organ|டிசீஸ் disease|அரஸ்ட் arrest|ஸ்லீப் sleep|ஐபிஎஸ் IBS|பிரஷர் pressure|டோசேஜ் dosage|பில்ஸ் pills|சர்ஜரி surgery|பைபாஸ் bypass|டெஸ்ட் test|லிவர் liver|மசில் muscle|வேகஸ் vagus|பல்ஸ் pulse|ஆசிட் acid|வைரஸ் virus|ஷாக் shock|ஜீன் gene|டோலோ Dolo|டோஸ் dose|டயட் diet|கட் gut"
  };
  var ENDS = {
    te: "|కి|ని|లో|లు|లకు|లను|లలో|తో|గా|వి|ది|కు|ఉ|అ|ఐ|నే|లే|కే|ల",
    ta: "|ல|லயும்|லயோ|லாம்|கலாம்|க்கு|க்கும்|க்குள்ள|கு|ோட|ஓட|உடைய|யோட|ஐ|ஆ|ஆல்லாம்|ஓ|உம்|ஏ|உமே|மே|அ|டா|டும்|ட்ட|னு|ன்னு|னா|ன்னா|ன்ற|ங்கறது|ங்கிறது|ங்கற|குன்னு|உக்குன்னு|னால|ால|காக|உள்ள|ஐயும்|ஆவும்|யை|வை|வும்|வோட|வுக்கு|லி|ஆன|ட|ப"
  };
  var STOP = { te: "\u0c4d", ta: "\u0bcd" }, PLURAL = { te: "\u0c38\u0c4d", ta: "\u0bb8\u0bcd" };   // the vowel-killer sign, and "s"
  var LONE = { te: "లో", ta: "ல" }, U = { te: "ఉ", ta: "உ" }, USIGN = "ு";
  var VOWEL = {}, SIGNS = "ாிீுூெேைொோௌాిీుూెేైొోౌ", FULL = "ஆஇஈஉஊஎஏஐஒஓஔఆఇఈఉఊఎఏఐఒఓఔ";
  for (var v = 0; v < SIGNS.length; v++) VOWEL[SIGNS.charAt(v)] = FULL.charAt(v);
  function nfc(s) { return s.normalize ? s.normalize("NFC") : s; }
  function has(s, p) { return s.slice(0, p.length) === p; }

  var LIST = {}, END = {};
  ["te", "ta"].forEach(function (l) {
    LIST[l] = WORDS[l].split("|").map(function (x) { var i = x.lastIndexOf(" "); return [nfc(x.slice(0, i)), x.slice(i + 1)]; });   // longest first
    END[l] = {}; ENDS[l].split("|").forEach(function (e) { END[l][e] = 1; });
  });

  function word(w, l) {
    w = nfc(w);
    for (var i = 0; i < LIST[l].length; i++) {
      var s = LIST[l][i][0], e = LIST[l][i][1], r = null, closed = s.charAt(s.length - 1) === STOP[l];
      if (has(w, s)) r = w.slice(s.length);
      else if (closed && has(w, s.slice(0, -1)) && VOWEL[w.charAt(s.length - 1)]) r = VOWEL[w.charAt(s.length - 1)] + w.slice(s.length);
      if (r === null || (s.length < 4 && w !== s && w !== s + LONE[l] && w !== s + PLURAL[l])) continue;   // "கட்" is gut, "கட்டு" is a Tamil word
      if (closed && e.charAt(e.length - 1) !== "s" && has(r, PLURAL[l])) { e += "s"; r = r.slice(2); }
      if (closed && l === "ta" && has(r, s.charAt(s.length - 2) + USIGN)) r = r.slice(2);                   // doubled last letter: ஹார்ட் + டுக்கு
      if (has(r, U[l]) && r.length > 1) r = r.slice(1);
      if (END[l][r]) return e + r;
    }
    return null;
  }
  function on() { try { return !root || !root.localStorage || root.localStorage.getItem("smd_voice_med_english") !== "0"; } catch (e) { return true; } }
  function fix(text) {
    var t = String(text == null ? "" : text);
    if (!/[\u0b80-\u0bff\u0c00-\u0c7f]/.test(t) || !on()) return t;
    return t.replace(/[\u0c00-\u0c7f]+|[\u0b80-\u0bff]+/g, function (w, at) {
      if (/[A-Za-z]/.test(t.charAt(at - 1))) return w;                       // already the ending of an English word
      return word(w, w.charCodeAt(0) >= 0x0c00 ? "te" : "ta") || w;
    });
  }
  var API = { fix: fix, word: word };
  if (root) root.SMD_VOICEMEDENGLISH = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : null);
