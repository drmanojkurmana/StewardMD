/* Neûron Lesion Lab: cut a pathway and watch the signs, or examine a patient and mark the lesion. ES5.
   Signs come from neuron-models/lesion.js, pictures from neuron-brain.mjs (the real brain) or neuron-lesion-art.js, the 3D patient from neuron-patient.js, patients from neuron/lesion/cases.json. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs, ART = G.NEURON_LESION_ART, PT = G.NEURON_PATIENT;
  if (!L || !ART || !PT) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = L.T, s = L.s, h = L.h, BASE = I.BASE, REAL = G.SPECIALTY_REAL.create(host), PS = PT.state;
  function M() { return G.NEURON_MODELS && G.NEURON_MODELS.lesion; }
  var S = {
    title: T("Lesion Lab", "लीज़न लैब"), line: T("Cut a pathway and see the signs. Then work back from the patient to the lesion.", "रास्ता काटें और संकेत देखें। फिर मरीज़ से लीज़न तक पहुँचें।"),
    intro: T("Every sign comes from the pathway that is cut. Learn the pathways once and you can place any lesion.", "हर संकेत कटे हुए रास्ते से आता है। रास्ते एक बार सीख लें, फिर किसी भी लीज़न की जगह बता सकते हैं।"),
    make: T("Make a lesion", "लीज़न बनाएँ"), makeLine: T("Tap the brain, cord or a nerve and examine the patient", "दिमाग, cord या नर्व छुएँ और मरीज़ की जाँच करें"),
    patient: T("Patient {n}", "मरीज़ {n}"), where: T("Where is the lesion?", "लीज़न कहाँ है?"), mark: T("Mark the lesion", "लीज़न दर्ज करें"), pick: T("Choose the level, then the place and the side.", "पहले स्तर चुनें, फिर जगह और साइड।"), examine: T("Examine again", "फिर से जाँचें"),
    R: T("Right", "दायाँ"), Lf: T("Left", "बायाँ"), onR: T("right side", "दाईं ओर"), onL: T("left side", "बाईं ओर"), pside: T("Patient's side", "मरीज़ की साइड"), level: T("Level", "स्तर"), place: T("Place", "जगह"), side: T("Side", "साइड"), exam: T("Examination", "जाँच"),
    early: T("First hours", "पहले घंटे"), late: T("Weeks later", "हफ़्तों बाद"), earlyC: T("First days", "पहले दिन"), when: T("Time since it started", "शुरू हुए कितना समय"),
    okSide: T("Side: right", "साइड: सही"), noSide: T("Side: the other side", "साइड: दूसरी तरफ़"), midSide: T("Side: this lesion is in the midline or on both sides", "साइड: यह लीज़न बीच में या दोनों तरफ़ है"), okLevel: T("Level: right", "स्तर: सही"), noLevel: T("Level: it is in the {x}", "स्तर: यह {x} में है"), okPlace: T("Place: right", "जगह: सही"), noPlace: T("Place: {x}", "जगह: {x}"),
    all: T("You found it.", "आपने खोज लिया।"), some: T("Not quite.", "पूरा सही नहीं।"),
    extra: T("Your lesion would also give", "आपके लीज़न से यह भी होता"), miss: T("It would not explain", "इससे यह नहीं समझ आता"), whyH: T("Why", "क्यों"), trap: T("Do not mix it up with", "इससे न मिलाएँ"), legend: T("Red is your mark, green is the lesion.", "लाल आपका निशान है, हरा असली लीज़न।"),
    words: T("In words", "शब्दों में"), normal: T("Nothing wrong here.", "यहाँ सब सामान्य है।"), allN: T("No signs yet. Tap a place in the picture.", "अभी कोई संकेत नहीं। चित्र में कोई जगह छुएँ।"),
    talk: T("Talk", "बातचीत"), face: T("Face", "चेहरा"), eyes: T("Eyes", "आँखें"), power: T("Power", "ताकत"), jerks: T("Reflexes", "रिफ्लेक्स"), feel: T("Feeling", "संवेदना"), move: T("Balance", "संतुलन"),
    rest: T("At rest", "आराम में"), brows: T("Raise brows", "भौंहें उठाएँ"), teeth: T("Show teeth", "दाँत दिखाएँ"), tongue: T("Tongue out", "जीभ बाहर"), ah: T("Say ah", "आ बोलें"),
    C: T("Ahead", "सामने"), lr: T("To the right", "दाएँ"), ll: T("To the left", "बाएँ"), U: T("Up", "ऊपर"), D: T("Down", "नीचे"), lift: T("Lift the lid", "पलक उठाएँ"), fieldsH: T("What each eye sees (the patient's own view)", "हर आँख को क्या दिखता है (मरीज़ की नज़र से)"), eyeR: T("Right eye", "दाईं आँख"), eyeL: T("Left eye", "बाईं आँख"),
    pin: T("Pinprick", "सुई की चुभन"), vib: T("Vibration", "कंपन"), front: T("Front", "सामने"), back: T("Back", "पीछे"), feelKey: T("Red: not felt. Striped: felt less.", "लाल: महसूस नहीं। धारीदार: कम महसूस।"),
    grade: T("Strength out of 5", "5 में से ताकत"), arm: T("Arm", "बाँह"), leg: T("Leg", "पैर"), bodyA: T("Body map, {v}", "शरीर का नक्शा, {v}"), jerkKey: T("0 absent, + reduced, ++ normal, +++ brisk. Arrow: big toe.", "0 नहीं, + कम, ++ सामान्य, +++ तेज़। तीर: पैर का अँगूठा।"),
    tone: T("Tone", "टोन"), eyesA: T("The patient's eyes", "मरीज़ की आँखें"), faceA: T("The patient's face", "मरीज़ का चेहरा"), secA: T("Section: {x}", "काट: {x}"), 
    seeR: T("The right side of the brain", "दिमाग का दायाँ हिस्सा"), seeL: T("The left side of the brain", "दिमाग का बायाँ हिस्सा"), nerveR: T("The patient's right side", "मरीज़ की दाईं ओर"), nerveL: T("The patient's left side", "मरीज़ की बाईं ओर"), inR: T("The inner face of the right half", "दाएँ हिस्से की भीतरी सतह"), inL: T("The inner face of the left half", "बाएँ हिस्से की भीतरी सतह"), seeBelow: T("Seen from below, like a scan", "नीचे से, जैसे स्कैन में"), seeBack: T("Seen from behind", "पीछे से"), seeFront: T("Seen from the front", "सामने से"), seePlexus: T("Seen from the front, middle of the collarbone removed. The names are nerve roots", "सामने से, हँसली का बीच का हिस्सा हटाकर। नाम नसों की जड़ों के हैं"), seeRoots: T("Seen from the front, vertebral bodies removed. The names are nerve roots", "सामने से, कशेरुकाओं का अगला भाग हटाकर। नाम नसों की जड़ों के हैं"), turnTap: T("Drag to turn, tap to choose", "घुमाने को खींचें, चुनने को छुएँ"), credit: T("Brain, nerves and spine: adapted from Z-Anatomy and BodyParts3D, CC BY-SA 4.0.", "दिमाग, नर्व और रीढ़: Z-Anatomy और BodyParts3D से रूपांतरित, CC BY-SA 4.0."), turnOnly: T("Drag to turn", "घुमाने के लिए खींचें"),
    shut: T("Shut the eyes", "आँखें बंद करें"), palate: T("Palate", "तालु"), torch: T("Torch", "टॉर्च"), off: T("Off", "बंद"), beatsStill: T("The eyes make small beats here. Movement is off on this phone.", "यहाँ आँखें छोटे झटके लेती हैं। इस फ़ोन पर हलचल बंद है।"),
    arms: T("Arms out", "बाँहें आगे"), wrist: T("Wrists up", "कलाइयाँ ऊपर"), spread: T("Fingers apart", "उँगलियाँ अलग"), thumb: T("Thumbs up", "अँगूठे ऊपर"), legs: T("Legs up", "पैर ऊपर"), feet: T("Feet up", "पंजे ऊपर"), tests: T("Test of strength", "ताकत की जाँच"),
    doarms: T("You ask for both arms out, palms up, with the eyes shut.", "आप दोनों बाँहें आगे, हथेलियाँ ऊपर और आँखें बंद करने को कहते हैं।"), dowrist: T("You hold both forearms and ask the patient to keep the wrists straight.", "आप दोनों अग्रबाहु पकड़कर कलाइयाँ सीधी रखने को कहते हैं।"), dospread: T("You hold both forearms and ask for the fingers wide apart.", "आप दोनों अग्रबाहु पकड़कर उँगलियाँ फैलाने को कहते हैं।"),
    dothumb: T("You hold both forearms, palms up, and ask for the thumbs to point at the ceiling.", "आप हथेलियाँ ऊपर करके दोनों अग्रबाहु पकड़ते हैं और अँगूठे छत की ओर उठाने को कहते हैं।"), dolegs: T("You ask for both legs up off the couch, knees straight.", "आप घुटने सीधे रखकर दोनों पैर उठाने को कहते हैं।"), dofeet: T("You ask the patient to pull both feet up.", "आप दोनों पंजे ऊपर खींचने को कहते हैं।"),
    patientA: T("The patient. {v}", "मरीज़। {v}"), turn: T("Drag to turn", "घुमाने के लिए खींचें"), feelA: T("The patient's body with a map of feeling", "मरीज़ का शरीर, संवेदना के नक्शे के साथ"), sitA: T("The patient sitting, with a reflex button for each joint", "बैठा हुआ मरीज़, हर जोड़ के लिए रिफ्लेक्स बटन"), soleA: T("The patient's feet, for the plantar response", "मरीज़ के पंजे, plantar जाँच के लिए"), tapKey: T("Tap a joint to test it.", "जाँचने के लिए जोड़ छुएँ।"), plantar: T("sole", "तलवा"),
    absent: T("absent", "नहीं"), reduced: T("reduced", "कम"), jnormal: T("normal", "सामान्य"), brisk: T("brisk", "तेज़"), up: T("toe up", "अँगूठा ऊपर"), down: T("toe down", "अँगूठा नीचे"), silent: T("no movement", "कोई हरकत नहीं"),
    open: T("Eyes open", "आँखें खुली"), closed: T("Eyes shut", "आँखें बंद"), standA: T("The patient standing", "खड़ा हुआ मरीज़"), chairA: T("The patient sitting", "बैठा हुआ मरीज़"), noStand: T("The legs are too weak for the standing test.", "पैर इतने कमज़ोर हैं कि खड़े होकर जाँच नहीं हो सकती।")
  };
  // Levels and places. short: how the place is named on a button.
  var LV = { cortex: T("cortex", "cortex"), deep: T("deep brain", "दिमाग के भीतर"), visual: T("visual pathway", "दृष्टि मार्ग"), midbrain: T("midbrain", "midbrain"), pons: T("pons", "pons"), medulla: T("medulla", "medulla"), cerebellum: T("cerebellum", "cerebellum"), cord: T("spinal cord", "spinal cord"), root: T("nerve roots", "नर्व रूट"), plexus: T("brachial plexus", "brachial plexus"), nerve: T("single nerve", "एक नर्व") };
  var PL = {
    "mca-sup": T("Middle cerebral artery, upper division", "Middle cerebral artery, ऊपरी शाखा"), aca: T("Anterior cerebral artery", "Anterior cerebral artery"), parietal: T("Parietal lobe", "Parietal lobe"), temporal: T("Temporal lobe, back part", "Temporal lobe, पिछला भाग"), occipital: T("Occipital lobe", "Occipital lobe"),
    capsule: T("Internal capsule", "Internal capsule"), thalamus: T("Thalamus", "Thalamus"), "optic-nerve": T("Optic nerve", "Optic nerve"), chiasm: T("Optic chiasm", "Optic chiasm"), weber: T("Front of the midbrain", "Midbrain का अगला भाग"),
    "pons-ventral": T("Front of the lower pons", "निचले pons का अगला भाग"), "one-half": T("Gaze centre and MLF", "Gaze centre और MLF"), mlf: T("MLF alone", "केवल MLF"), "medulla-lateral": T("Lateral medulla", "Medulla का बाहरी भाग"), "medulla-medial": T("Medial medulla", "Medulla का भीतरी भाग"), cerebellum: T("Cerebellar hemisphere", "Cerebellar hemisphere"),
    "cord-hemi": T("Half of the cord, T8", "आधा cord, T8"), "cord-complete": T("Whole cord, T6", "पूरा cord, T6"), "cord-anterior": T("Front of the cord, T8", "Cord का अगला भाग, T8"), "cord-central": T("Centre of the cord, C4 to T1", "Cord का बीच, C4 से T1"), "cord-posterolateral": T("Back and sides of the cord", "Cord का पिछला और बगल का भाग"),
    cauda: T("Cauda equina", "Cauda equina"), "root-c7": T("C7 root", "C7 root"), "root-l5": T("L5 root", "L5 root"), "root-s1": T("S1 root", "S1 root"), "plexus-upper": T("Upper trunk, C5 and C6", "ऊपरी trunk, C5 और C6"), "plexus-lower": T("Lower trunk, C8 and T1", "निचला trunk, C8 और T1"),
    facial: T("Facial nerve", "Facial nerve"), radial: T("Radial nerve, spiral groove", "Radial nerve, spiral groove"), ulnar: T("Ulnar nerve, elbow", "Ulnar nerve, कोहनी"), median: T("Median nerve, wrist", "Median nerve, कलाई"), peroneal: T("Common peroneal nerve, knee", "Common peroneal nerve, घुटना")
  };
  var MU = {
    shoulderAbd: T("Lift the shoulder", "कंधा उठाना"), elbowFlex: T("Bend the elbow", "कोहनी मोड़ना"), elbowExt: T("Straighten the elbow", "कोहनी सीधी करना"), wristExt: T("Lift the wrist", "कलाई उठाना"), fingerExt: T("Straighten the fingers", "उँगलियाँ सीधी करना"), fingerFlex: T("Grip", "मुट्ठी"), fingerAbd: T("Spread the fingers", "उँगलियाँ फैलाना"), thumbAbd: T("Lift the thumb", "अँगूठा उठाना"),
    hipFlex: T("Lift the thigh", "जाँघ उठाना"), hipAbd: T("Move the thigh out", "जाँघ बाहर ले जाना"), kneeExt: T("Straighten the knee", "घुटना सीधा करना"), kneeFlex: T("Bend the knee", "घुटना मोड़ना"), ankleDorsi: T("Foot up", "पंजा ऊपर"), anklePlantar: T("Foot down", "पंजा नीचे"), ankleInvert: T("Foot in", "पंजा अंदर"), ankleEvert: T("Foot out", "पंजा बाहर"), toeExt: T("Big toe up", "अँगूठा ऊपर")
  };
  var JN = { biceps: T("biceps", "biceps"), supinator: T("supinator", "supinator"), triceps: T("triceps", "triceps"), knee: T("knee", "घुटना"), ankle: T("ankle", "टखना") };
  // Neutral words for a real picture before the answer.
  var PART = { face: T("the face", "चेहरे"), eyes: T("the eyes", "आँखों"), power: T("a test of strength", "ताकत की जाँच"), jerks: T("a test of the reflexes", "रिफ्लेक्स की जाँच"), feel: T("a test of feeling", "संवेदना की जाँच"), move: T("a test of balance", "संतुलन की जाँच"), ct: T("the lesion", "लीज़न") };
  var TABS = ["talk", "face", "eyes", "power", "jerks", "feel", "move"];
  function sd(x) { return x === "R" ? T("right", "दाएँ") : T("left", "बाएँ"); }

  /* ---------- signs in words: [{k: tab, t: {en, hi}, d: the patient's side of the sign, when it has one}], the same list for the patient, the explorer and the comparison ---------- */
  function words(X) {
    var out = [], m = M(), mk = Object.keys(m.MUSCLES), O = X.other, at = null;
    function say(k, en, hi) { out.push({ k: k, t: T(en, hi), d: at }); }
    function has(c) { return O.indexOf(c) >= 0; }
    function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
    function names(list, d, l) { return list.map(function (x) { return d[x][l].toLowerCase(); }).join(", "); }
    if (has("broca")) say("talk", "Speech is slow and broken, but the patient understands (Broca's aphasia).", "बोली धीमी और टूटी हुई है, पर मरीज़ समझता है (Broca's aphasia)।");
    if (has("wernicke")) say("talk", "Speech flows but makes no sense, and the patient does not understand (Wernicke's aphasia).", "बोली बहती है पर अर्थ नहीं बनता, और मरीज़ समझता नहीं (Wernicke's aphasia)।");
    if (has("dysarthria") && !has("broca")) say("talk", "Speech is slurred, but the words are right (dysarthria).", "बोली लड़खड़ाती है, पर शब्द सही हैं (dysarthria)।");
    if (has("neglect-L")) say("talk", "Ignores everything on the left, even the left arm (neglect).", "बाईं तरफ़ की हर चीज़ अनदेखी करता है, अपना बायाँ हाथ भी (neglect)।");
    if (has("hoarse")) say("talk", "Hoarse voice, and chokes on water.", "आवाज़ बैठी हुई, और पानी पीते समय खाँसी।");
    ["R", "L"].forEach(function (b) {
      var x = sd(b), e = x.en, i = x.hi, o = sd(m.opp(b)); at = b;
      if (X.face[b] === "lower") say("face", cap(e) + " lower face weak. The forehead still wrinkles.", i + " चेहरे का निचला भाग कमज़ोर। माथे पर सिलवटें आती हैं।");
      if (X.face[b] === "whole") say("face", "Whole " + e + " face weak. The forehead does not wrinkle and the eye does not close.", "पूरा " + i + " चेहरा कमज़ोर। माथे पर सिलवट नहीं आती और आँख बंद नहीं होती।");
      if (has("taste-" + b)) say("face", "Taste is altered on the " + e + " front of the tongue, and sounds are too loud in the " + e + " ear.", "जीभ के " + i + " अगले भाग पर स्वाद बदला हुआ, और " + i + " कान में आवाज़ें बहुत तेज़ लगती हैं।");
      if (X.tongue[b]) say("face", "Tongue pushes over to the " + e + ".", "जीभ " + i + " ओर मुड़ती है।");
      if (X.palate[b]) say("face", cap(e) + " palate does not lift. The uvula is pulled to the " + o.en + ".", i + " तालु नहीं उठता। Uvula " + o.hi + " ओर खिंचता है।");
      if (X.cn3[b]) say("eyes", cap(e) + " eye: lid closed, eye out and down, pupil wide (third nerve).", i + " आँख: पलक बंद, आँख बाहर और नीचे, पुतली चौड़ी (third nerve)।");
      if (has("horner-" + b)) say("eyes", cap(e) + " eye: lid a little low, pupil small (Horner syndrome).", i + " आँख: पलक थोड़ी झुकी, पुतली छोटी (Horner syndrome)।");
      if (X.cn6[b]) say("eyes", cap(e) + " eye does not turn out (sixth nerve).", i + " आँख बाहर नहीं घूमती (sixth nerve)।");
      if (X.gaze[b]) say("eyes", "Neither eye can look to the " + e + ".", "कोई भी आँख " + i + " ओर नहीं देख पाती।");
      if (X.mlf[b]) say("eyes", "On looking " + o.en + " the " + e + " eye does not turn in, and the other eye beats.", o.hi + " देखने पर " + i + " आँख अंदर नहीं आती, और दूसरी आँख झटके लेती है।");
      if (has("rapd-" + b)) say("eyes", cap(e) + " eye is blind, and its pupil answers only to light in the other eye.", i + " आँख से नहीं दिखता, और उसकी पुतली केवल दूसरी आँख की रोशनी पर सिकुड़ती है।");
    });
    at = X.pref || null; if (X.pref) say("eyes", "Both eyes are turned to the " + sd(X.pref).en + ".", "दोनों आँखें " + sd(X.pref).hi + " ओर मुड़ी हैं।");
    var f = X.fields.R.slice().sort().join(), g = X.fields.L.slice().sort().join(); at = f && f === g ? f.slice(-1) : null;
    if (f && g && f !== g) say("eyes", "The outer half of vision is lost in both eyes (bitemporal).", "दोनों आँखों में बाहरी आधी दृष्टि गई (bitemporal)।");
    else if (f && f === g) { var o1 = sd(f.slice(-1)); say("eyes", X.fields.R.length === 2 ? "The " + o1.en + " half of vision is lost in both eyes" + (X.spared ? ", the centre is spared." : ".") : "The " + o1.en + " " + (/upper/.test(f) ? "upper" : "lower") + " quarter of vision is lost in both eyes.", X.fields.R.length === 2 ? "दोनों आँखों में " + o1.hi + " आधी दृष्टि गई" + (X.spared ? ", बीच की बची है।" : "।") : "दोनों आँखों में " + o1.hi + " " + (/upper/.test(f) ? "ऊपरी" : "निचली") + " चौथाई दृष्टि गई।"); }
    at = null; if (has("nystagmus")) say("eyes", "The eyes beat when they look to the side (nystagmus).", "बगल में देखने पर आँखें झटके लेती हैं (nystagmus)।");
    ["R", "L"].forEach(function (b) {
      var x = sd(b), e = x.en, i = x.hi, whole = [], part = []; at = b;
      ["arm", "leg"].forEach(function (l) { var w = mk.filter(function (q) { return m.MUSCLES[q].limb === l && X.power[b][q] < 5; }), n = mk.filter(function (q) { return m.MUSCLES[q].limb === l; }).length; if (w.length === n) whole.push(l); else part = part.concat(w); });
      if (whole.length) { var more = whole.length === 2 && X.umn[b].arm > X.umn[b].leg; say("power", cap(e) + " " + (whole.length === 2 ? (more ? "arm and leg weak, the arm more" : "arm and leg weak") : whole[0] + " weak") + ".", i + " " + (whole.length === 2 ? (more ? "हाथ और पैर कमज़ोर, हाथ ज़्यादा" : "हाथ और पैर कमज़ोर") : whole[0] === "arm" ? "हाथ कमज़ोर" : "पैर कमज़ोर") + "।"); }
      if (part.length) say("power", "Weak on the " + e + ": " + names(part, MU, "en") + ".", i + " ओर कमज़ोर: " + names(part, MU, "hi") + "।");
      ["low", "high"].forEach(function (v) { var l = ["arm", "leg"].filter(function (q) { return X.tone[b][q] === v; }); if (l.length) say("jerks", cap(e) + " " + l.join(" and ") + (v === "low" ? " floppy." : " stiff."), i + " " + l.map(function (q) { return q === "arm" ? "हाथ" : "पैर"; }).join(" और ") + (v === "low" ? " ढीला।" : " अकड़ा हुआ।")); });
      [["absent", "absent", "नहीं मिले"], ["reduced", "reduced", "कम"], ["brisk", "brisk", "तेज़"]].forEach(function (v) { var l = Object.keys(m.JERKS).filter(function (q) { return X.jerks[b][q] === v[0]; }); if (l.length) say("jerks", cap(e) + " " + names(l, JN, "en") + (l.length > 1 ? " jerks " : " jerk ") + v[1] + ".", i + " " + names(l, JN, "hi") + " jerk " + v[2] + "।"); });
      if (X.plantar[b] !== "down") say("jerks", X.plantar[b] === "up" ? cap(e) + " plantar goes up." : cap(e) + " plantar gives no response.", X.plantar[b] === "up" ? i + " plantar ऊपर जाता है।" : i + " plantar में कोई जवाब नहीं।");
      [["pin", "Pinprick", "सुई की चुभन"], ["vib", "Vibration and position", "कंपन और स्थिति-बोध"]].forEach(function (v) {
        var sp = m.spans(X[v[0]][b]); if (!sp.length) return;
        var en = sp.map(function (q) { return q === "V" ? "face" : q === "C2-S5" ? "arm, trunk and leg" : q.replace("-", " to "); }).join(", "), hi = sp.map(function (q) { return q === "V" ? "चेहरा" : q === "C2-S5" ? "हाथ, धड़ और पैर" : q.replace("-", " से "); }).join(", ");
        var part = sp.some(function (q) { return X[v[0]][b][q.split("-")[0]] === 1; });
        say("feel", v[1] + (part ? " reduced" : " lost") + " on the " + e + ": " + en + ".", v[2] + " " + i + " ओर " + (part ? "कम" : "नहीं") + ": " + hi + "।");
      });
      if (has("cortical-sense-" + b)) say("feel", "Pinprick is felt, but the " + e + " hand cannot tell a key from a coin.", "चुभन महसूस होती है, पर " + i + " हाथ चाबी और सिक्के में फ़र्क़ नहीं बता पाता।");
      X.patches.forEach(function (q) { if (q.side !== b || (q.id === "feet" && b === "L")) return; var w = { radial: ["Small numb patch on the back of the " + e + " hand, near the thumb.", i + " हाथ के पीछे अँगूठे के पास छोटा सुन्न हिस्सा।"], ulnar: ["Little finger side of the " + e + " hand numb.", i + " हाथ का छोटी उँगली वाला भाग सुन्न।"], median: ["Palm side of the " + e + " thumb, index and middle fingers and half the ring finger numb. The palm itself is spared.", i + " हाथ का अँगूठा, तर्जनी, मध्यमा और आधी अनामिका हथेली की ओर से सुन्न। हथेली बची रहती है।"], peroneal: [cap(e) + " shin and top of the foot numb.", i + " पिंडली का अगला भाग और पंजे का ऊपरी भाग सुन्न।"], feet: ["Both feet tingle and are numb.", "दोनों पैरों में झनझनाहट और सुन्नपन।"] }[q.id]; say("feel", w[0], w[1]); });
      if (X.ataxia[b]) say("move", cap(e) + " arm and leg miss the target (ataxia).", i + " हाथ और पैर निशाने से चूकते हैं (ataxia)।");
    });
    at = null; if (has("vertigo")) say("move", "The room spins, and the patient falls to the side of the lesion.", "कमरा घूमता लगता है, और मरीज़ लीज़न की ओर गिरता है।");
    if (has("romberg")) say("move", "Steady with eyes open, falls with eyes shut (Romberg positive).", "आँखें खुली हों तो स्थिर, बंद करने पर गिरता है (Romberg positive)।");
    if (has("retention")) say("move", "Cannot pass urine, bladder full.", "पेशाब नहीं उतरता, मूत्राशय भरा है।"); if (has("urgency")) say("move", "The bladder empties by itself, often without warning, and leaks.", "मूत्राशय अपने आप खाली होता है, अक्सर बिना चेतावनी, और रिसाव होता है।"); if (has("anal-low")) say("move", "Anal tone is low and the saddle area is numb.", "गुदा का कसाव कम और saddle area सुन्न।");
    return TABS.reduce(function (a, t) { return a.concat(out.filter(function (w) { return w.k === t; })); }, []);
  }
  function wordList(list) { return '<ul class="nl-words">' + list.map(function (w) { return "<li>" + esc(I.t(w.t)) + "</li>"; }).join("") + "</ul>"; }

  // The one side the signs of a tab are on, or null: both sides, the middle, or a sign without a side. It is often not the side of the lesion.
  function signSide(W, mid) { var d = {}, k; W.forEach(function (w) { if (w.d) d[w.d] = 1; }); k = Object.keys(d); return mid || k.length !== 1 ? null : k[0]; }

  /* ---------- the patient: seven parts of the examination ---------- */
  function fresh(tab) { return { tab: tab, act: "rest", look: "C", lift: false, light: "", mode: "pin", test: "arms", yaw: 0, sole: false, shut: false, X: null }; }
  var E = fresh("face"), ACTS = ["rest", "brows", "shut", "teeth", "tongue", "ah"], RL = [S.R, S.Lf];
  var SAY = { broca: T("\"Water... me... water.\"", "\"पानी... मैं... पानी।\""), wernicke: T("\"The table went blue for the running, you know, all of them.\"", "\"मेज़ नीली होकर दौड़ी, आप जानते हैं, सब के सब।\""), plain: T("\"I am in the hospital. It is Tuesday.\"", "\"मैं अस्पताल में हूँ। आज मंगलवार है।\"") };
  function examHtml(X, o) {
    E.X = X; o = o || {}; var W = words(X).filter(function (w) { return w.k === E.tab; }), b = "", m = M(), r = o.real;
    function fig(html) { return r ? REAL.html(html, { key: "lesion-exam", lab: "lesion", id: r.id, spot: r.spot, tab: E.tab, side: signSide(W, r.mid), done: r.done, part: PART[E.tab], word: "3d" }) : html; }
    if (E.tab === "talk") b = '<p class="nl-say">' + h(X.other.indexOf("broca") >= 0 ? SAY.broca : X.other.indexOf("wernicke") >= 0 ? SAY.wernicke : SAY.plain) + "</p>";
    else if (E.tab === "face") b = fig(faceFig(X, o) + L.seg("nlact", ACTS.map(function (a) { return [a, s(S[a])]; }), E.act, s(S.face)));
    else if (E.tab === "eyes") b = fig(eyesFig(X, o) + L.seg("nllook", [["R", "lr"], ["U", "U"], ["C", "C"], ["D", "D"], ["L", "ll"]].map(function (a) { return [a[0], s(S[a[1]])]; }), E.look, s(S.eyes)) +
      '<div class="nl-side"><span>' + h(S.torch) + "</span>" + L.seg("nllight", [["R", s(S.eyeR)], ["", s(S.off)], ["L", s(S.eyeL)]], E.light, s(S.torch)) + "</div>" +
      (X.ptosis.R === 2 || X.ptosis.L === 2 ? '<button type="button" class="sp-btn sec nl-lift" data-act="nllift" aria-pressed="' + E.lift + '">' + h(S.lift) + "</button>" : "")) + '<h3 class="nl-h3">' + h(S.fieldsH) + "</h3>" + ART.fields(X, { R: h(S.eyeR), L: h(S.eyeL), label: h(S.fieldsH) });
    else if (E.tab === "power") b = fig(powerFig(X, o)) + powerHtml(X);
    else if (E.tab === "jerks") b = fig(jerkFig(X, o)) + '<p class="nl-key">' + h(S.tapKey) + " " + h(S.jerkKey) + "</p>";
    else if (E.tab === "feel") b = fig(L.seg("nlmode", [["pin", s(S.pin)], ["vib", s(S.vib)]], E.mode, s(S.feel)) + feelFig(X, o)) + '<p class="nl-key">' + h(S.feelKey) + "</p>";
    var say = W.length ? wordList(W) : '<p class="nl-norm">' + h(S.normal) + "</p>";
    if (E.tab === "move") b = fig(moveFig(X, o)); if (E.tab === "move" && !W.length && !PS.balance(X).stand) say = "";
    return '<div class="nl-exam" id="nlExam">' + L.seg("nltab", TABS.map(function (t) { return [t, s(S[t])]; }), E.tab, s(S.exam)) + '<div class="nl-panel">' + b + (o.brief && E.tab !== "move" && E.tab !== "talk" ? "" : o.open || E.tab === "move" || E.tab === "talk" ? say : '<details class="nl-det"' + (E.det ? " open" : "") + '><summary data-act="nldet">' + h(S.words) + "</summary>" + say + "</details>") + "</div></div>";
  }
  /* The figures. Each is a plan for neuron-patient.js, with the drawing that stands in when there is no 3D. */
  function copy(X, k, v) { var Y = {}, q; for (q in X) Y[q] = X[q]; Y[k] = v; return Y; }
  function faceFig(X, o) {
    var e = M().eyes(X, "C"), act = E.act, lab = s(S.faceA) + ", " + s(S[act]), Y = act === "shut" ? copy(X, "ptosis", { R: X.face.R === "whole" ? X.ptosis.R : 2, L: X.face.L === "whole" ? X.ptosis.L : 2 }) : X;
    function pal() { return pics() ? '<img src="' + BASE + "people/palate-" + (X.palate.R ? "R" : X.palate.L ? "L" : "0") + '.webp?v=1" width="384" height="312" alt="">' : ART.face(X, { act: "ah", eyes: e, label: h(S.palate), id: "p" }).replace('viewBox="30 14 260 260"', 'viewBox="128 186 64 52"'); }
    return PT.box({ who: PS.who(o.p), kind: "face", cls: "np-face", st: PS.full({ face: PS.face(X, act), eyes: PS.eyes(X, e) }), views: [{ cam: "face", label: lab, rl: RL, html: act === "ah" ? '<div class="np-inset">' + pal() + "<span>" + h(S.palate) + "</span></div>" : "" }] },
      ART.face(Y, { act: act === "shut" ? "rest" : act, eyes: e, label: esc(lab), id: "f" }));
  }
  function eyesFig(X, o) {
    var e = M().eyes(X, E.look), open = E.lift || !!E.light, bt = PS.beats(X, e, E.look), lab = s(S.eyesA) + ", " + s(S[{ R: "lr", L: "ll", C: "C", U: "U", D: "D" }[E.look]]), P = PS.pupils(X, E.light), Y = E.light ? copy(X, "pupil", { R: P.R > 4 ? "large" : "small", L: P.L > 4 ? "large" : "small" }) : X;
    return PT.box({ who: PS.who(o.p), kind: "face", cls: "np-eyes", st: PS.full({ face: PS.face(X, "rest", open), eyes: PS.eyes(X, e, E.light) }), sec: 0.32, beat: bt, views: [{ cam: "eyes", label: lab, rl: RL, over: E.light ? torch : null }] },
      ART.face(Y, { act: "rest", eyes: e, label: esc(lab), lift: open, id: "e" }).replace('viewBox="30 14 260 260"', 'viewBox="92 78 136 78"')) + (bt && L.reduced() ? '<p class="nl-key">' + h(S.beatsStill) + "</p>" : "");
  }
  function torch(g, w, hh, at, P) { var q = at(P.at("eye" + E.light)), r = w * 0.17; g.fillStyle = "rgba(255, 244, 205, .12)"; g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fill(); g.strokeStyle = "rgba(255, 244, 205, .85)"; g.lineWidth = Math.max(2, w / 320); g.stroke(); }
  // Frames hold the start and the end of a movement, so the camera never moves with the limb.
  var SEE = { arms: { on: ["crown", "lowerarm01", "wrist", "finger3-3", "lowerleg01"], dir: [1, 0.42, 0.62] }, wrist: { on: ["lowerarm01", "wrist", "finger3-3"], dir: [0.75, 0.5, 0.75], pad: 0.08 }, spread: { on: ["lowerarm01", "wrist", "finger3-3"], dir: [0.62, 1, 0], pad: 0.08 }, thumb: { on: ["lowerarm01", "wrist", "finger3-3"], dir: [0.85, 0.42, 0.55], pad: 0.08 }, legs: { on: ["crown", "foot", "toe3-3", "wrist"], dir: [0.55, 0.42, 1] }, feet: { on: ["lowerleg01", "toe3-3"], dir: [0.75, 0.55, 0.9], pad: 0.07 } };
  function powerFig(X, o) {
    var t = E.test, st = PS.power(X, t), z = PS.power(M().normal(), t), c = SEE[t], bed = t === "legs" || t === "feet", zero = { R: 0, L: 0 };
    var from = t === "arms" ? { arms: { out: st.arms.out, palm: "up", drop: zero } } : t === "legs" ? { legs: { out: st.legs.out, drop: zero } } : t === "feet" ? { feet: { footDrop: zero } } : { hands: z.hands };
    return PT.box({ who: PS.who(o.p, true), kind: "power" + t, cls: "np-wide", prop: bed ? "couch" : "stool", st: st, from: from, sec: t === "arms" || t === "legs" ? 2.4 : 0.7, views: [{ cam: { on: c.on, dir: c.dir, pad: c.pad, all: [st, z] }, label: s(S.patientA, { v: s(S["do" + t]) }), rl: bed ? null : RL }] }, "") +
      '<p class="nl-key">' + h(S["do" + t]) + "</p>" + L.seg("nltest", PS.TESTS.map(function (a) { return [a, s(S[a])]; }), t, s(S.tests));
  }
  function feelFig(X, o) {
    var col = rgb("--n-les"), st = PS.full({ pose: "standing", face: PS.face(X, "rest"), eyes: PS.eyes(X, M().eyes(X, "C")) });
    return PT.box({ who: PS.who(o.p, true), kind: "feel", cls: "np-tall", prop: "floor", st: st, skin: PS.skin(X, E.mode), colours: { lost: col, reduced: col }, turn: { name: s(S.turn), aim: orbit, wire: spin }, onFlat: paintBodies, views: [{ cam: { on: ["crown", "wrist", "toe3-3", "foot"], dir: [1, 0.08, 0], pad: 0.09 }, label: s(S.feelA), rl: RL }] },
      '<div class="nl-bodies">' + ["front", "back"].map(function (v) { return '<figure><canvas data-body="' + v + '" width="500" height="1200" role="img" aria-label="' + h(S.bodyA, { v: s(S[v]) }) + '"></canvas><figcaption><span>' + h(v === "front" ? S.R : S.Lf) + "</span><b>" + h(S[v]) + "</b><span>" + h(v === "front" ? S.Lf : S.R) + "</span></figcaption></figure>"; }).join("") + "</div>") + '<div class="np-turn">' + L.seg("nlturn", [["front", s(S.front)], ["back", s(S.back)]], Math.cos(E.yaw) < 0 ? "back" : "front", s(S.turn)) + "</div>";
  }
  function orbit(c) { var k = Math.cos(E.yaw), z = Math.sin(E.yaw); function t(v) { var x = v.x - c.at.x, y = v.z - c.at.z; v.x = c.at.x + x * k - y * z; v.z = c.at.z + x * z + y * k; } t(c.from); t(c.key); t(c.fill); return c; }
  var spinning = 0;
  function turned() { // the side names follow the body; side on, neither fits
    var q = I.root().querySelector(".np-tall"), k = Math.cos(E.yaw); if (!q) return; q.setAttribute("data-view", k > 0.35 ? "front" : k < -0.35 ? "back" : "side");
    [].forEach.call(I.root().querySelectorAll("[data-act=nlturn]"), function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-v") === "back") === (k < 0))); }); PT.redraw();
  }
  function spin(cv) {
    var g = null; turned();
    cv.addEventListener("pointerdown", function (e) { if (g) return; spinning++; g = { id: e.pointerId, x: e.clientX, yaw: E.yaw }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
    cv.addEventListener("pointermove", function (e) { if (!g || e.pointerId !== g.id) return; E.yaw = g.yaw + (e.clientX - g.x) * 0.011; turned(); });
    ["pointerup", "pointercancel"].forEach(function (t) { cv.addEventListener(t, function (e) { if (g && e.pointerId === g.id) g = null; }); });
    cv.addEventListener("keydown", function (e) { var d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); spinning++; E.yaw += d * 0.35; turned(); });
  }
  A.nlturn = function (b) {
    var a = E.yaw, z = Math.round(a / (2 * Math.PI)) * 2 * Math.PI + (b.getAttribute("data-v") === "back" ? Math.PI : 0), t0 = Date.now(), me = ++spinning; if (z - a > Math.PI) z -= 2 * Math.PI;
    if (L.reduced()) { E.yaw = z; return turned(); }
    (function step() { if (me !== spinning || E.tab !== "feel") return; var k = Math.min(1, (Date.now() - t0) / 420); E.yaw = a + (z - a) * k * (2 - k); turned(); if (k < 1) G.requestAnimationFrame(step); })();
  };
  // Balance: standing, eyes open or shut.
  function moveFig(X, o) {
    var b = PS.balance(X, E.shut), z = PS.full({ pose: "standing" });
    return PT.box({ who: PS.who(o.p, true), kind: "move", cls: "np-tall", prop: b.stand ? "floor" : "stool", st: b.st, sway: b.fall || b.sway ? b : null, views: [{ cam: { on: ["crown", "wrist", "toe3-3", "foot"], dir: [1, 0.1, b.stand ? 0 : 0.5], pad: b.stand ? 0.2 : 0.1, all: [b.stand ? z : b.st] }, label: s(b.stand ? S.standA : S.chairA) + ", " + s(E.shut ? S.closed : S.open), rl: RL }] }, "") +
      (b.stand ? L.seg("nlshut", [["", s(S.open)], ["1", s(S.closed)]], E.shut ? "1" : "", s(S.move)) : '<p class="nl-key">' + h(S.noStand) + "</p>");
  }
  function powerHtml(X) {
    var m = M(), order = ["shoulderAbd", "elbowFlex", "elbowExt", "wristExt", "fingerExt", "fingerFlex", "fingerAbd", "thumbAbd", "hipFlex", "hipAbd", "kneeExt", "kneeFlex", "ankleDorsi", "anklePlantar", "ankleInvert", "ankleEvert", "toeExt"];
    function cell(b, q) { var g = X.power[b][q], i, p = ""; for (i = 1; i <= 5; i++) p += '<i class="' + (i <= g ? "on" : "") + '"></i>'; return '<td class="' + (g < 5 ? "weak" : "") + '"><span class="nl-g">' + g + '</span><span class="nl-pips" aria-hidden="true">' + p + "</span></td>"; }
    function grp(l) { return '<tr class="grp"><th scope="row" colspan="3">' + h(S[l]) + "</th></tr>" + order.filter(function (q) { return m.MUSCLES[q].limb === l; }).map(function (q) { return "<tr>" + cell("R", q) + '<th scope="row">' + h(MU[q]) + "</th>" + cell("L", q) + "</tr>"; }).join(""); }
    return '<table class="nl-pow"><caption>' + h(S.grade) + '</caption><thead><tr><th scope="col">' + h(S.R) + "</th><td></td><th scope=\"col\">" + h(S.Lf) + "</th></tr></thead><tbody>" + grp("arm") + grp("leg") + "</tbody></table>";
  }
  var MARK = { absent: "0", reduced: "+", normal: "++", brisk: "+++" }, TOE = { down: "\u2193", up: "\u2191", silent: "0" };
  var AT = { biceps: [21, 28], supinator: [13, 39], triceps: [27, 33.5], knee: [33, 66], ankle: [35, 87], plantar: [28, 97] };
  var JO = ["biceps", "triceps", "supinator", "knee", "ankle", "plantar"];
  function valOf(X, j, b) { return j === "plantar" ? X.plantar[b] : X.jerks[b][j]; }
  function jerkFig(X, o) {
    var st = PS.full({ pose: E.sole ? "supine" : "chair", face: PS.face(X, "rest") }), btns = ["R", "L"].map(function (b) {
      return '<div class="np-jk ' + b.toLowerCase() + '">' + JO.map(function (j) { var v = valOf(X, j, b), bad = v !== "normal" && v !== "down"; return '<button type="button" data-act="nlkick" data-j="' + j + '" data-s="' + b + '"' + (bad ? ' class="bad"' : "") + '><span class="sp-sr">' + h(b === "R" ? S.R : S.Lf) + " </span><span>" + h(j === "plantar" ? S.plantar : JN[j]) + "</span> <b" + (j === "plantar" ? ' aria-hidden="true"' : "") + ">" + (j === "plantar" ? TOE[v] : MARK[v]) + '</b><span class="sp-sr">, ' + h(S[v === "normal" ? "jnormal" : v]) + "</span></button>"; }).join("") + "</div>";
    }).join("");
    return PT.box({ who: PS.who(o.p, true), kind: "jerk" + E.sole, cls: "np-jerk", prop: E.sole ? "couch" : "stool", st: st, onFlat: paintBodies, views: [{ cam: E.sole ? { on: ["foot", "toe1-2", "toe5-1"].map(function (k) { return k + E.sole; }), dir: [0.5, 0.42, E.sole === "R" ? 1 : -1], pad: 0.05, room: 0.42 } : { on: ["crown", "wrist", "toe3-3"], dir: [1, 0.16, 0], pad: 0.04, room: 0.5 }, label: s(E.sole ? S.soleA : S.sitA), rl: E.sole ? null : RL, html: btns, over: wires }] }, jerkHtml(X));
  }
  var SPOT = { biceps: ["lowerarm01", "upperarm01", 0.08], triceps: ["lowerarm01", "upperarm01", 0.24], supinator: ["lowerarm01", "wrist", 0.72], knee: ["lowerleg01", "foot", 0.08], ankle: ["foot", "lowerleg01", 0.06], plantar: ["toe1-1", "foot", 0.1] };
  function wires(g, w, hh, at, P, cv) { // a line from each button to its joint
    var r = cv.getBoundingClientRect(), k = w / r.width, col = rgb("--sp-mut"); g.lineWidth = Math.max(1.5, k); g.strokeStyle = g.fillStyle = "rgb(" + col + ")";
    [].forEach.call(cv.parentNode.querySelectorAll("[data-act=nlkick]"), function (b) {
      var j = b.getAttribute("data-j"), d = b.getAttribute("data-s"), q = SPOT[j], c = b.getBoundingClientRect(), x, p; if (E.sole && (j !== "plantar" || d !== E.sole)) return;
      p = at(P.at(q[0] + d).lerp(P.at(q[1] + d), q[2])); x = ((d === "R" ? c.right : c.left) - r.left) * k; g.beginPath(); g.moveTo(x, ((c.top + c.bottom) / 2 - r.top) * k); g.lineTo(p[0], p[1]); g.stroke(); g.beginPath(); g.arc(p[0], p[1], 3 * k, 0, 7); g.fill();
    });
  }
  /* Where the hammer lands: skin over the tendon, the way out of the skin (n) and the way the handle goes (h). Right is +z, he faces +x. */
  var HIT = { biceps: [0.046, [0.85, 0.5, 0], [0.45, 0.35, 0.8]], triceps: [0.046, [-1, 0.25, 0.1], [-0.25, 0.75, 0.6], 82], supinator: [0.030, [0.1, 0.95, 0.3], [0.45, 0.15, 0.9]], knee: [0.074, [1, 0.10, 0], [0.30, 0.38, 0.86], 30], ankle: [0.040, [-1, 0.05, 0.1], [-0.25, 0.70, 0.65], 78] };                 // last: how far the camera goes round to his side to see it
  function aim(P, j, d) {
    var k = d === "R" ? 1 : -1, q = SPOT[j], a, b, c = HIT[j], n; function m(v) { return [v[0], v[1], v[2] * k]; }
    if (j === "plantar") { a = P.at("foot" + d); b = P.at("toe5-1" + d); return { at: [a.x + 0.052, a.y - 0.030, a.z + 0.022 * k], to: [b.x + 0.022, b.y - 0.012, b.z + 0.004 * k], n: [0, 1, 0], h: m([-0.72, -0.42, -0.55]) }; }
    a = P.at(q[0] + d).lerp(P.at(q[1] + d), q[2]); n = m(c[1]); b = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); return { at: [a.x + n[0] / b * c[0], a.y + n[1] / b * c[0], a.z + n[2] / b * c[0]], n: n, h: m(c[2]), turn: -(c[3] || 0) * k };
  }
  A.nlkick = function (b) {
    var j = b.getAttribute("data-j"), d = b.getAttribute("data-s"), k = PS.jerk(E.X, j, d), i, sole = j === "plantar" && d; I.haptic("light");
    if (sole !== E.sole) { E.sole = sole; redo('[data-act=nlkick][data-j="' + j + '"][data-s="' + d + '"]'); }
    if (sole) { k.hold = true; k.also = []; for (i = 2; i <= 5; i++) k.also.push({ bone: "toe" + i + "-1" + d, deg: k.deg * (k.deg > 0 ? 0.35 : 0.8) }); }
    k.aim = function (P) { return aim(P, j, d); }; PT.play(k);
  };
  function jerkHtml(X) {
    var c = ""; ["R", "L"].forEach(function (b) { Object.keys(AT).forEach(function (j) { var v = j === "plantar" ? X.plantar[b] : X.jerks[b][j], bad = v !== "normal" && v !== "down", x = AT[j][0]; c += '<span class="nl-chip' + (bad ? " bad" : "") + '" style="left:' + (b === "R" ? x : 100 - x) + "%;top:" + AT[j][1] + '%">' + (j === "plantar" ? TOE[v] : MARK[v]) + "</span>"; }); });
    return '<div class="nl-jerk" role="img" aria-label="' + esc(words(X).filter(function (w) { return w.k === "jerks"; }).map(function (w) { return I.t(w.t); }).join(" ") || s(S.normal)) + '"><canvas data-body="plain" width="500" height="1200"></canvas>' + c + '<span class="nl-rl r">' + h(S.R) + '</span><span class="nl-rl l">' + h(S.Lf) + '</span></div>';
  }
  function rgb(v) { var e = G.document.createElement("i"); e.style.color = "var(" + v + ")"; I.root().appendChild(e); var m = (G.getComputedStyle(e).color.match(/[\d.]+/g) || [200, 120, 100]).slice(0, 3).map(Number); e.remove(); return m; }
  // Brings the chosen button of a scrolling strip into view.
  function centre(q, always) { var b = q && q.querySelector('[aria-pressed="true"]'); if (!b) return; var x = b.getBoundingClientRect(), y = q.getBoundingClientRect(); if (always || x.left < y.left || x.right > y.right) q.scrollLeft += (x.left + x.right - y.left - y.right) / 2; }
  function paintBodies(el) { bodies(el, ""); }
  function paint(scope) {
    [].forEach.call(I.root().querySelectorAll("#nlExam .ol-seg"), function (q) { centre(q); });
    bodies(scope || I.root(), '[data-body="nerve"]'); PT.mount(); brainUp();
  }
  function bodies(box, only) { // the flat body: the nerve picker, and the drawing that stands in for the 3D patient
    var X = E.X, col; [].forEach.call(box.querySelectorAll("canvas[data-body]" + only), function (cv) {
      col = col || { skin: rgb("--n-skin"), lost: rgb("--n-les") }; var v = cv.getAttribute("data-body"), plain = v === "plain" || v === "nerve";
      ART.paintBody(cv, plain ? "front" : v, BASE, plain ? null : X[E.mode], plain ? null : X.patches, col).then(null, function () {});
    });
  }
  // Only the examination is redrawn when a tab or a test changes, so the page does not jump.
  function redo(sel) { var e = G.document.getElementById("nlExam"); if (!e) return; var sc = e.querySelector(".ol-seg"), x = sc ? sc.scrollLeft : 0; e.outerHTML = examHtml(E.X, E.o); e = G.document.getElementById("nlExam"); e.querySelector(".ol-seg").scrollLeft = x; paint(e); var b = sel && e.querySelector(sel); if (b) try { b.focus({ preventScroll: true }); } catch (q) {} }
  A.nltab = function (b) { E.tab = b.getAttribute("data-v"); redo('[data-act=nltab][data-v="' + E.tab + '"]'); };
  A.nlact = function (b) { E.act = b.getAttribute("data-v"); redo('[data-act=nlact][data-v="' + E.act + '"]'); };
  A.nllook = function (b) { E.look = b.getAttribute("data-v"); redo('[data-act=nllook][data-v="' + E.look + '"]'); };
  A.nlmode = function (b) { E.mode = b.getAttribute("data-v"); redo('[data-act=nlmode][data-v="' + E.mode + '"]'); };
  A.nllift = function () { E.lift = !E.lift; if (!E.lift) E.light = ""; redo("[data-act=nllift]"); };
  A.nllight = function (b) { E.light = b.getAttribute("data-v"); if (E.light) E.lift = true; redo('[data-act=nllight][data-v="' + E.light + '"]'); }; // the lids are held up for the torch
  A.nltest = function (b) { E.test = b.getAttribute("data-v"); redo('[data-act=nltest][data-v="' + E.test + '"]'); };
  A.nlshut = function (b) { E.shut = !!b.getAttribute("data-v"); redo('[data-act=nlshut][data-v="' + (E.shut ? "1" : "") + '"]'); };
  A.nldet = function (b) { E.det = !b.parentNode.open; if (b.parentNode.open === E.det) return; b.parentNode.open = E.det; };

  /* ---------- the place picker: a strip of levels, the section, and named buttons for the same places ---------- */
  var P = { level: "deep", spot: null, side: "L" };
  /* The section as a real brain (neuron-brain.mjs). While it loads its small picture stands there; if it cannot run, or localStorage
     smd_neuron_brain is "0", the line drawing (neuron-lesion-art.js) is used. The drawing stays in the page for screen readers either way. */
  var BR = { fails: 0, on: null, wait: null, off: 0, bad: false, seen: null, LV: { cortex: 1, deep: 1, visual: 1, midbrain: 1, pons: 1, medulla: 1, cerebellum: 1, cord: 1, root: 1, plexus: 1, nerve: 1 } };
  function pics() { try { return G.localStorage.getItem("smd_neuron_brain") !== "0"; } catch (e) { return true; } } // the pictures made from the 3D models need no 3D themselves
  function real3(l) { return !BR.bad && !!BR.LV[l] && pics() && PT.gl(); }
  function thumb(l) { return BR.LV[l] && pics() ? '<img class="nb-th" src="' + BASE + "brain/thumb-" + l + '.webp?v=1" width="96" height="96" alt="">' : ART.thumb(l); }
  function code(x) { return x ? x.spot + "|" + x.side : ""; }
  function uncode(t) { var a = (t || "").split("|"); return a[1] ? { spot: a[0], side: a[1] } : null; }
  function brainUp() {
    var e = I.root().querySelector(".nl-pic.nb"), B = BR.on; G.clearTimeout(BR.off); if (!e) { if (B) B.detach(); return; }
    if (!B) {
      if (!BR.wait) BR.wait = import("/neuron-brain.mjs").then(function (m) {
        return m.brain({ still: L.reduced(), pick: function (x) { if (!M().SPOTS[x.spot]) return; P.spot = x.spot; P.side = x.side; I.haptic("light"); draw(); }, turned: function (straight) { var q = I.root().querySelector(".nl-pic.nb"); if (q) q.classList.toggle("turned", !straight); }, lost: function () { BR.on = BR.wait = null; } });
      }).then(function (b) { BR.on = b; brainUp(); }, function (x) { BR.wait = null; BR.bad = ++BR.fails > 1; if (G.console) G.console.warn("Neûron brain: the drawing is used", x); var q = I.root().querySelector(".nl-pic.nb"); if (q) q.classList.add("flat"); });
      return;
    }
    B.still(L.reduced()); B.attach(e.querySelector(".nb-3d")); var up = B.show({ level: e.getAttribute("data-level"), side: e.getAttribute("data-side"), on: uncode(e.getAttribute("data-on")), truth: uncode(e.getAttribute("data-truth")), tap: e.hasAttribute("data-tap") });
    if (!up) e.classList.add("live"); else { e.classList.remove("live"); up.then(function () { e.classList.add("live"); }, function () { e.classList.add("flat"); }); }
  }
  function leave3() { PT.free(); if (BR.on) BR.on.detach(); G.clearTimeout(BR.off); BR.off = G.setTimeout(function () { if (BR.on && !I.root().querySelector(".nl-pic.nb")) { BR.on.dispose(); BR.on = BR.wait = null; } }, 20000); }
  function spotsOf(l) { var m = M(); return Object.keys(m.SPOTS).filter(function (k) { return m.SPOTS[k].level === l; }); }
  function picture(o) { // o: {on, truth, tap}
    var l = o.level || P.level, lab = h(S.secA, { x: I.t(LV[l]) }), sideName = o.side || P.side;
    var flatPic = function () { return l === "nerve" ? lines() : ART.section(l, { side: sideName, on: o.on, truth: o.truth, tap: o.tap, R: h(S.R), L: h(S.Lf), label: lab, t: esc }); };
    if (real3(l)) return '<div class="nl-pic sec nb" data-level="' + l + '" data-side="' + sideName + '" data-on="' + code(o.on) + '" data-truth="' + code(o.truth) + '"' + (o.tap ? " data-tap" : "") + '><img class="nb-wait" src="' + BASE + "brain/thumb-" + l + '.webp?v=1" alt="">' + '<div class="nb-3d"></div><div class="nb-flat">' + flatPic() + "</div>" + (l === "cortex" || l === "plexus" || l === "nerve" && (o.truth || o.on) ? "" : '<span class="nb-rl s">' + h(l === "cerebellum" ? S.Lf : S.R) + '</span><span class="nb-rl e">' + h(l === "cerebellum" ? S.R : S.Lf) + "</span>") + '<p class="nb-how">' + h(l === "cortex" && (o.truth || o.on || {}).spot === "aca" ? ((o.truth || o.on).side === "R" ? S.inR : S.inL) : l === "cortex" ? (sideName === "R" ? S.seeR : S.seeL) : l === "cerebellum" ? S.seeBack : l === "nerve" && (o.truth || o.on) ? ((o.truth || o.on).side === "R" ? S.nerveR : S.nerveL) : l === "plexus" ? S.seePlexus : l === "root" ? S.seeRoots : l === "nerve" ? S.seeFront : S.seeBelow) + ". " + h(o.tap ? S.turnTap : S.turnOnly) + "</p></div>";
    if (l !== "nerve") return '<div class="nl-pic sec">' + ART.section(l, { side: sideName, on: o.on, truth: o.truth, tap: o.tap, R: h(S.R), L: h(S.Lf), label: lab, t: esc }) + "</div>";
    return lines();
    function lines() { var n = "";
    ["R", "L"].forEach(function (b) { spotsOf("nerve").forEach(function (k) {
      var cls = o.on && o.on.spot === k && o.on.side === b ? "zo s" : o.truth && o.truth.spot === k && o.truth.side === b ? "zt s" : "nerve", d = '<path class="' + cls + '" d="' + ART.NLINE[k] + '"/>' + (o.tap ? '<path class="hit s" style="stroke-width:44px" data-act="' + o.tap + '" data-o="' + k + '" data-s="' + b + '" d="' + ART.NLINE[k] + '"/>' : "");
      n += b === "R" ? d : '<g transform="matrix(-1 0 0 1 500 0)">' + d + "</g>"; }); });
    return '<div class="nl-pic nerve"><canvas data-body="nerve" width="500" height="1200" aria-hidden="true"></canvas><svg class="nl-sec" viewBox="0 0 500 1200" role="img" aria-label="' + lab + '">' + n + '</svg><span class="nl-rl r">' + h(S.R) + '</span><span class="nl-rl l">' + h(S.Lf) + "</span></div>";
    }
  }
  function pickerHtml(tap) {
    var m = M(), mid = P.spot && m.SPOTS[P.spot].mid;
    return '<div class="nl-film" role="group" aria-label="' + h(S.level) + '">' + m.LEVELS.map(function (l) { return '<button type="button" data-act="nllevel" data-v="' + l + '" aria-pressed="' + (l === P.level) + '">' + thumb(l) + "<span>" + h(LV[l]) + "</span></button>"; }).join("") + "</div>" +
      picture({ on: P.spot ? { spot: P.spot, side: P.side } : null, tap: tap }) +
      (mid ? "" : '<div class="nl-side"><span>' + h(S.pside) + "</span>" + L.seg("nlside", [["R", s(S.R)], ["L", s(S.Lf)]], P.side, s(S.pside)) + "</div>") +
      '<div class="nl-places" role="group" aria-label="' + h(S.place) + '">' + spotsOf(P.level).map(function (k) { return '<button type="button" data-act="nlspot" data-o="' + k + '" aria-pressed="' + (k === P.spot) + '">' + h(PL[k]) + "</button>"; }).join("") + "</div>";
  }
  function film() { centre(I.root().querySelector(".nl-film"), true); }
  var draw = function () {};
  A.nllevel = function (b) { P.level = b.getAttribute("data-v"); P.spot = null; draw('[data-act=nllevel][data-v="' + P.level + '"]'); };
  A.nlspot = function (b) { P.spot = b.getAttribute("data-o"); if (b.getAttribute("data-s")) P.side = b.getAttribute("data-s"); I.haptic("light"); draw('[data-act=nlspot][data-o="' + P.spot + '"]:not([data-s])'); };
  A.nlside = function (b) { P.side = b.getAttribute("data-v"); draw('[data-act=nlside][data-v="' + P.side + '"]'); };
  function stageSeg(sp, stage) { var c = M().SPOTS[sp].staged; return c ? '<div class="nl-side"><span>' + h(S.when) + "</span>" + L.seg("nlstage", [["early", s(c === "cord" ? S.earlyC : S.early)], ["late", s(S.late)]], stage, s(S.when)) + "</div>" : ""; }

  /* ---------- list ---------- */
  var D = null, c = null, U = null, X0 = { stage: "late" };
  function open(id) { L.withData("nll", s(S.title), ["lesion/cases.json"], function (d) { D = d.cases; if (!M()) return; REAL.load("real.json").then(function () { if (!host.isOpen()) return; if (id) start(id); else list(); }); }); }
  function list(focus) {
    L.screen({ view: "nll", title: s(S.title), again: list, back: function () { L.toLabs("lesion"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><button type="button" class="nl-make" data-act="nlmake">' + thumb("deep") + '<span><b>' + h(S.make) + "</b><span>" + h(S.makeLine) + '</span></span><span class="sp-chev" aria-hidden="true">' + ico("chev") + "</span></button>" +
      L.caseList("lesion", D, { act: "nlcase", name: function (x, r) { return r ? I.t(PL[x.spot]) : s(S.patient, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x) + ". " + I.t(x.hook); } }) + (pics() ? '<p class="nb-credit">' + h(S.credit) + "</p>" : "") });
  }

  /* ---------- make a lesion ---------- */
  A.nlmake = function () { P = { level: "deep", spot: "capsule", side: "L" }; X0.stage = "late"; E = fresh("face"); E.act = "teeth"; make(); };
  function make(focus) {
    draw = make; var X = P.spot ? M().lesion(P.spot, P.side, X0.stage) : M().normal(), W = words(X); E.o = { brief: true };
    var sc = I.root().querySelector(".sp-scroll"), y = host._st.view === "nlx" && sc ? sc.scrollTop : 0;
    L.screen({ view: "nlx", leave: leave3, title: s(S.make), again: make, focus: focus, backLabel: s("allCases"), back: function () { list("[data-act=nlmake]"); }, html: '<div class="nl-lab"><div class="nl-col">' + pickerHtml("nlspot") + (P.spot ? stageSeg(P.spot, X0.stage) : "") + '</div><div class="nl-col" aria-live="polite">' + (P.spot ? '<h2 class="nl-name">' + h(PL[P.spot]) + (M().SPOTS[P.spot].mid ? "" : ", " + h(P.side === "R" ? S.onR : S.onL)) + "</h2>" + wordList(W) + examHtml(X, E.o) : '<p class="nl-norm">' + h(S.allN) + "</p>") + "</div></div>" });
    sc = I.root().querySelector(".sp-scroll"); if (sc && y) sc.scrollTop = y; film(); if (!E.X || !P.spot) E.X = X; paint();
  }
  A.nlstage = function (b) { var v = b.getAttribute("data-v"); if (host._st.view === "nlx") { X0.stage = v; make('[data-act=nlstage][data-v="' + v + '"]'); } else { U.stage = v; answer('[data-act=nlstage][data-v="' + v + '"]'); } };

  /* ---------- a patient ---------- */
  A.nlcase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list(); U = { stage: c.stage || "late", done: false }; P = { level: "cortex", spot: null, side: "R" }; E = fresh("talk"); bedside(); }
  function n() { return D.indexOf(c) + 1; }
  function toList() { list('[data-act=nlcase][data-t="' + c.id + '"]'); }
  function realOf() { return { id: c.id, spot: c.spot, mid: !!M().SPOTS[c.spot].mid, done: U.done }; }
  function bedside(focus) {
    E.o = { real: realOf(), p: c }; var X = M().lesion(c.spot, c.side, U.stage);
    L.screen({ view: "nlc", leave: leave3, title: s(S.patient, { n: n() }), sub: L.who(c), again: bedside, focus: focus, backLabel: s("allCases"), back: toList, html: '<p class="ol-story">' + esc(I.t(c.story)) + "</p>" + examHtml(X, E.o) + '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="nlgo">' + h(S.where) + "</button>" }); paint();
  }
  A.nlgo = function () { locate(); };
  function locate(focus) {
    draw = locate; var sc = I.root().querySelector(".sp-scroll"), y = host._st.view === "nlm" && sc ? sc.scrollTop : 0;
    L.screen({ view: "nlm", leave: leave3, title: s(S.where), sub: s(S.patient, { n: n() }), again: locate, focus: focus, backLabel: s(S.examine), back: function () { bedside("[data-act=nlgo]"); }, html: '<p class="ol-lede">' + h(S.pick) + '</p><div class="nl-one">' + pickerHtml("nlspot") + '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="nlmark"' + (P.spot ? "" : " disabled") + ">" + h(S.mark) + "</button></div>" });
    sc = I.root().querySelector(".sp-scroll"); if (sc && y) sc.scrollTop = y; film(); paint();
  }
  A.nlmark = function () { if (!P.spot || U.done) return; U.done = true; U.guess = { spot: P.spot, side: P.side }; U.j = M().judge(U.guess, { spot: c.spot, side: c.side }); L.record("lesion", c.id, U.j.right); answer(); };
  function tick(ok, t) { return '<li class="' + (ok ? "ok" : "no") + '">' + ico(ok ? "check" : "close") + "<span>" + t + "</span></li>"; }
  function answer(focus) {
    var m = M(), X = m.lesion(c.spot, c.side, U.stage), sp = m.SPOTS[c.spot], j = U.j, nx = L.nextOf(D, c.id), cmp = ""; E.o = { open: true, real: realOf(), p: c };
    if (!j.right) {
      var a = words(m.lesion(U.guess.spot, U.guess.side, U.stage)), b = words(X), ta = a.map(function (w) { return w.t.en; }), tb = b.map(function (w) { return w.t.en; });
      var ex = a.filter(function (w) { return tb.indexOf(w.t.en) < 0; }), ms = b.filter(function (w) { return ta.indexOf(w.t.en) < 0; });
      cmp = (ex.length ? '<h3 class="nl-h3">' + h(S.extra) + "</h3>" + wordList(ex) : "") + (ms.length ? '<h3 class="nl-h3">' + h(S.miss) + "</h3>" + wordList(ms) : "");
    }
    var same = m.SPOTS[U.guess.spot].level === sp.level;
    L.screen({ view: "nla", leave: leave3, title: s(S.patient, { n: n() }), sub: L.who(c), again: answer, focus: focus || "[data-focus]", backLabel: s("allCases"), back: toList, html: '<div class="nl-lab"><div class="nl-col">' +
      '<h2 class="nl-res ' + (j.right ? "ok" : "no") + '" tabindex="-1" data-focus="1">' + h(j.right ? S.all : S.some) + '</h2><ul class="nl-ticks">' + tick(j.level, j.level ? h(S.okLevel) : h(S.noLevel, { x: I.t(LV[sp.level]) })) + (j.sided ? tick(j.side, h(j.side ? S.okSide : S.noSide)) : tick(j.side, h(S.midSide))) + tick(j.spot, j.spot ? h(S.okPlace) : h(S.noPlace, { x: I.t(PL[c.spot]) })) + "</ul>" +
      REAL.html(picture({ level: sp.level, side: c.side, truth: { spot: c.spot, side: c.side }, on: !j.right && same ? { spot: U.guess.spot, side: U.guess.side } : null }) + (!j.right && same ? '<p class="nl-key">' + h(S.legend) + "</p>" : ""), { key: "lesion-scan", lab: "lesion", id: c.id, spot: c.spot, tab: "ct", side: sp.mid ? null : c.side, done: true, part: PART.ct }) + '</div><div class="nl-col">' +
      '<h3 class="nl-h3">' + h(S.whyH) + '</h3><p class="ol-p">' + esc(I.t(c.why)) + "</p>" + cmp + '<h3 class="nl-h3">' + h(S.trap) + '</h3><p class="ol-p">' + esc(I.t(c.trap)) + "</p>" + stageSeg(c.spot, U.stage) + examHtml(X, E.o) +
      '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="nlcase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + (c.lesson ? L.lessonBtn(c.lesson) : "") + '<button type="button" class="sp-btn sec" data-act="nlcase" data-t="' + c.id + '">' + h("again") + "</button></div>" + L.sources(c.sources) + "</div></div>" }); paint();
  }

  L.words = words;
  L.add({ id: "lesion", title: S.title, line: S.line, count: 24, open: open, thumb: thumb("cortex") });
})(typeof window !== "undefined" ? window : this);
