/* Neûron Lesion Lab: cut a pathway and watch the signs, or examine a patient and mark the lesion. ES5.
   Signs come from neuron-models/lesion.js, pictures from neuron-lesion-art.js, patients from neuron/lesion/cases.json. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs, ART = G.NEURON_LESION_ART;
  if (!L || !ART) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = L.T, s = L.s, h = L.h, BASE = I.BASE, REAL = G.SPECIALTY_REAL.create(host);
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
    tone: T("Tone", "टोन"), eyesA: T("The patient's eyes", "मरीज़ की आँखें"), faceA: T("The patient's face", "मरीज़ का चेहरा"), secA: T("Section: {x}", "काट: {x}"), inWords: T("In words only", "केवल शब्दों में")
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
  var E = { tab: "face", act: "rest", look: "C", lift: false, mode: "pin", X: null };
  var SAY = { broca: T("\"Water... me... water.\"", "\"पानी... मैं... पानी।\""), wernicke: T("\"The table went blue for the running, you know, all of them.\"", "\"मेज़ नीली होकर दौड़ी, आप जानते हैं, सब के सब।\""), plain: T("\"I am in the hospital. It is Tuesday.\"", "\"मैं अस्पताल में हूँ। आज मंगलवार है।\"") };
  function examHtml(X, o) {
    E.X = X; o = o || {}; var W = words(X).filter(function (w) { return w.k === E.tab; }), b = "", m = M(), r = o.real;
    function fig(html, words) { return r ? REAL.html(html, { key: "lesion-exam", lab: "lesion", id: r.id, spot: r.spot, tab: E.tab, side: signSide(W, r.mid), done: r.done, part: PART[E.tab], word: words ? S.inWords : E.tab === "feel" || E.tab === "jerks" ? "3d" : "drawn", keep: words }) : html; }
    if (E.tab === "talk") b = '<p class="nl-say">' + h(X.other.indexOf("broca") >= 0 ? SAY.broca : X.other.indexOf("wernicke") >= 0 ? SAY.wernicke : SAY.plain) + "</p>";
    else if (E.tab === "face") b = fig('<div class="nl-pic">' + ART.face(X, { act: E.act, eyes: m.eyes(X, "C"), label: h(S.faceA), id: "f" }) + "</div>" + L.seg("nlact", ["rest", "brows", "teeth", "tongue", "ah"].map(function (a) { return [a, s(S[a])]; }), E.act, s(S.face)));
    else if (E.tab === "eyes") b = fig('<div class="nl-pic eyes">' + ART.face(X, { act: "rest", eyes: m.eyes(X, E.look), label: h(S.eyesA), lift: E.lift, id: "e" }).replace('viewBox="30 14 260 260"', 'viewBox="92 78 136 78"') + "</div>" + L.seg("nllook", [["R", "lr"], ["U", "U"], ["C", "C"], ["D", "D"], ["L", "ll"]].map(function (a) { return [a[0], s(S[a[1]])]; }), E.look, s(S.eyes)) +
      (X.ptosis.R === 2 || X.ptosis.L === 2 ? '<button type="button" class="sp-btn sec nl-lift" data-act="nllift" aria-pressed="' + E.lift + '">' + h(S.lift) + "</button>" : "")) + '<h3 class="nl-h3">' + h(S.fieldsH) + "</h3>" + ART.fields(X, { R: h(S.eyeR), L: h(S.eyeL), label: h(S.fieldsH) });
    else if (E.tab === "power") b = fig(powerHtml(X));
    else if (E.tab === "jerks") b = fig(jerkHtml(X));
    else if (E.tab === "feel") b = fig(L.seg("nlmode", [["pin", s(S.pin)], ["vib", s(S.vib)]], E.mode, s(S.feel)) + '<div class="nl-bodies">' + ["front", "back"].map(function (v) { return '<figure><canvas data-body="' + v + '" width="500" height="1200" role="img" aria-label="' + h(S.bodyA, { v: s(S[v]) }) + '"></canvas><figcaption><span>' + h(v === "front" ? S.R : S.Lf) + "</span><b>" + h(S[v]) + "</b><span>" + h(v === "front" ? S.Lf : S.R) + "</span></figcaption></figure>"; }).join("") + '</div><p class="nl-key">' + h(S.feelKey) + "</p>");
    var say = W.length ? wordList(W) : '<p class="nl-norm">' + h(S.normal) + "</p>";
    if (E.tab === "move") say = fig(say, true);
    return '<div class="nl-exam" id="nlExam">' + L.seg("nltab", TABS.map(function (t) { return [t, s(S[t])]; }), E.tab, s(S.exam)) + '<div class="nl-panel">' + b + (o.brief && E.tab !== "move" && E.tab !== "talk" ? "" : o.open || E.tab === "move" || E.tab === "talk" ? say : '<details class="nl-det"' + (E.det ? " open" : "") + '><summary data-act="nldet">' + h(S.words) + "</summary>" + say + "</details>") + "</div></div>";
  }
  function powerHtml(X) {
    var m = M(), order = ["shoulderAbd", "elbowFlex", "elbowExt", "wristExt", "fingerExt", "fingerFlex", "fingerAbd", "thumbAbd", "hipFlex", "hipAbd", "kneeExt", "kneeFlex", "ankleDorsi", "anklePlantar", "ankleInvert", "ankleEvert", "toeExt"];
    function cell(b, q) { var g = X.power[b][q], i, p = ""; for (i = 1; i <= 5; i++) p += '<i class="' + (i <= g ? "on" : "") + '"></i>'; return '<td class="' + (g < 5 ? "weak" : "") + '"><span class="nl-g">' + g + '</span><span class="nl-pips" aria-hidden="true">' + p + "</span></td>"; }
    function grp(l) { return '<tr class="grp"><th scope="row" colspan="3">' + h(S[l]) + "</th></tr>" + order.filter(function (q) { return m.MUSCLES[q].limb === l; }).map(function (q) { return "<tr>" + cell("R", q) + '<th scope="row">' + h(MU[q]) + "</th>" + cell("L", q) + "</tr>"; }).join(""); }
    return '<table class="nl-pow"><caption>' + h(S.grade) + '</caption><thead><tr><th scope="col">' + h(S.R) + "</th><td></td><th scope=\"col\">" + h(S.Lf) + "</th></tr></thead><tbody>" + grp("arm") + grp("leg") + "</tbody></table>";
  }
  var MARK = { absent: "0", reduced: "+", normal: "++", brisk: "+++" }, TOE = { down: "\u2193", up: "\u2191", silent: "0" };
  var AT = { biceps: [21, 28], supinator: [13, 39], triceps: [27, 33.5], knee: [33, 66], ankle: [35, 87], plantar: [28, 97] };
  function jerkHtml(X) {
    var c = ""; ["R", "L"].forEach(function (b) { Object.keys(AT).forEach(function (j) { var v = j === "plantar" ? X.plantar[b] : X.jerks[b][j], bad = v !== "normal" && v !== "down", x = AT[j][0]; c += '<span class="nl-chip' + (bad ? " bad" : "") + '" style="left:' + (b === "R" ? x : 100 - x) + "%;top:" + AT[j][1] + '%">' + (j === "plantar" ? TOE[v] : MARK[v]) + "</span>"; }); });
    return '<div class="nl-jerk" role="img" aria-label="' + esc(words(X).filter(function (w) { return w.k === "jerks"; }).map(function (w) { return I.t(w.t); }).join(" ") || s(S.normal)) + '"><canvas data-body="plain" width="500" height="1200"></canvas>' + c + '<span class="nl-rl r">' + h(S.R) + '</span><span class="nl-rl l">' + h(S.Lf) + '</span></div><p class="nl-key">' + h(S.jerkKey) + "</p>";
  }
  function rgb(v) { var e = G.document.createElement("i"); e.style.color = "var(" + v + ")"; I.root().appendChild(e); var m = (G.getComputedStyle(e).color.match(/[\d.]+/g) || [200, 120, 100]).slice(0, 3).map(Number); e.remove(); return m; }
  // Brings the chosen button of a scrolling strip into view.
  function centre(q, always) { var b = q && q.querySelector('[aria-pressed="true"]'); if (!b) return; var x = b.getBoundingClientRect(), y = q.getBoundingClientRect(); if (always || x.left < y.left || x.right > y.right) q.scrollLeft += (x.left + x.right - y.left - y.right) / 2; }
  function paint(scope) {
    [].forEach.call(I.root().querySelectorAll("#nlExam .ol-seg"), function (q) { centre(q); });
    var X = E.X, col; [].forEach.call((scope || I.root()).querySelectorAll("canvas[data-body]"), function (cv) {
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
  A.nllift = function () { E.lift = !E.lift; redo("[data-act=nllift]"); };
  A.nldet = function (b) { E.det = !b.parentNode.open; if (b.parentNode.open === E.det) return; b.parentNode.open = E.det; };

  /* ---------- the place picker: a strip of levels, the section, and named buttons for the same places ---------- */
  var P = { level: "deep", spot: null, side: "L" };
  function spotsOf(l) { var m = M(); return Object.keys(m.SPOTS).filter(function (k) { return m.SPOTS[k].level === l; }); }
  function picture(o) { // o: {on, truth, tap}
    var l = o.level || P.level, lab = h(S.secA, { x: I.t(LV[l]) }), sideName = o.side || P.side;
    if (l !== "nerve") return '<div class="nl-pic sec">' + ART.section(l, { side: sideName, on: o.on, truth: o.truth, tap: o.tap, R: h(S.R), L: h(S.Lf), label: lab, t: esc }) + "</div>";
    var n = "", m = M();
    ["R", "L"].forEach(function (b) { spotsOf("nerve").forEach(function (k) {
      var cls = o.on && o.on.spot === k && o.on.side === b ? "zo s" : o.truth && o.truth.spot === k && o.truth.side === b ? "zt s" : "nerve", d = '<path class="' + cls + '" d="' + ART.NLINE[k] + '"/>' + (o.tap ? '<path class="hit s" style="stroke-width:44px" data-act="' + o.tap + '" data-o="' + k + '" data-s="' + b + '" d="' + ART.NLINE[k] + '"/>' : "");
      n += b === "R" ? d : '<g transform="matrix(-1 0 0 1 500 0)">' + d + "</g>"; }); });
    return '<div class="nl-pic nerve"><canvas data-body="nerve" width="500" height="1200" aria-hidden="true"></canvas><svg class="nl-sec" viewBox="0 0 500 1200" role="img" aria-label="' + lab + '">' + n + '</svg><span class="nl-rl r">' + h(S.R) + '</span><span class="nl-rl l">' + h(S.Lf) + "</span></div>" + (m ? "" : "");
  }
  function pickerHtml(tap) {
    var m = M(), mid = P.spot && m.SPOTS[P.spot].mid;
    return '<div class="nl-film" role="group" aria-label="' + h(S.level) + '">' + m.LEVELS.map(function (l) { return '<button type="button" data-act="nllevel" data-v="' + l + '" aria-pressed="' + (l === P.level) + '">' + ART.thumb(l) + "<span>" + h(LV[l]) + "</span></button>"; }).join("") + "</div>" +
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
    L.screen({ view: "nll", title: s(S.title), again: list, back: function () { L.toLabs("lesion"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><button type="button" class="nl-make" data-act="nlmake">' + ART.thumb("deep") + '<span><b>' + h(S.make) + "</b><span>" + h(S.makeLine) + '</span></span><span class="sp-chev" aria-hidden="true">' + ico("chev") + "</span></button>" +
      L.caseList("lesion", D, { act: "nlcase", name: function (x, r) { return r ? I.t(PL[x.spot]) : s(S.patient, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x) + ". " + I.t(x.hook); } }) });
  }

  /* ---------- make a lesion ---------- */
  A.nlmake = function () { P = { level: "deep", spot: "capsule", side: "L" }; X0.stage = "late"; E.tab = "face"; E.act = "teeth"; E.look = "C"; E.lift = false; E.det = false; make(); };
  function make(focus) {
    draw = make; var X = P.spot ? M().lesion(P.spot, P.side, X0.stage) : M().normal(), W = words(X); E.o = { brief: true };
    var sc = I.root().querySelector(".sp-scroll"), y = host._st.view === "nlx" && sc ? sc.scrollTop : 0;
    L.screen({ view: "nlx", title: s(S.make), again: make, focus: focus, backLabel: s("allCases"), back: function () { list("[data-act=nlmake]"); }, html: '<div class="nl-lab"><div class="nl-col">' + pickerHtml("nlspot") + (P.spot ? stageSeg(P.spot, X0.stage) : "") + '</div><div class="nl-col" aria-live="polite">' + (P.spot ? '<h2 class="nl-name">' + h(PL[P.spot]) + (M().SPOTS[P.spot].mid ? "" : ", " + h(P.side === "R" ? S.onR : S.onL)) + "</h2>" + wordList(W) + examHtml(X, E.o) : '<p class="nl-norm">' + h(S.allN) + "</p>") + "</div></div>" });
    sc = I.root().querySelector(".sp-scroll"); if (sc && y) sc.scrollTop = y; film(); if (!E.X || !P.spot) E.X = X; paint();
  }
  A.nlstage = function (b) { var v = b.getAttribute("data-v"); if (host._st.view === "nlx") { X0.stage = v; make('[data-act=nlstage][data-v="' + v + '"]'); } else { U.stage = v; answer('[data-act=nlstage][data-v="' + v + '"]'); } };

  /* ---------- a patient ---------- */
  A.nlcase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list(); U = { stage: c.stage || "late", done: false }; P = { level: "cortex", spot: null, side: "R" }; E = { tab: "talk", act: "rest", look: "C", lift: false, mode: "pin", X: null }; bedside(); }
  function n() { return D.indexOf(c) + 1; }
  function toList() { list('[data-act=nlcase][data-t="' + c.id + '"]'); }
  function realOf() { return { id: c.id, spot: c.spot, mid: !!M().SPOTS[c.spot].mid, done: U.done }; }
  function bedside(focus) {
    E.o = { real: realOf() }; var X = M().lesion(c.spot, c.side, U.stage);
    L.screen({ view: "nlc", title: s(S.patient, { n: n() }), sub: L.who(c), again: bedside, focus: focus, backLabel: s("allCases"), back: toList, html: '<p class="ol-story">' + esc(I.t(c.story)) + "</p>" + examHtml(X, E.o) + '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="nlgo">' + h(S.where) + "</button>" }); paint();
  }
  A.nlgo = function () { locate(); };
  function locate(focus) {
    draw = locate; var sc = I.root().querySelector(".sp-scroll"), y = host._st.view === "nlm" && sc ? sc.scrollTop : 0;
    L.screen({ view: "nlm", title: s(S.where), sub: s(S.patient, { n: n() }), again: locate, focus: focus, backLabel: s(S.examine), back: function () { bedside("[data-act=nlgo]"); }, html: '<p class="ol-lede">' + h(S.pick) + '</p><div class="nl-one">' + pickerHtml("nlspot") + '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="nlmark"' + (P.spot ? "" : " disabled") + ">" + h(S.mark) + "</button></div>" });
    sc = I.root().querySelector(".sp-scroll"); if (sc && y) sc.scrollTop = y; film(); paint();
  }
  A.nlmark = function () { if (!P.spot || U.done) return; U.done = true; U.guess = { spot: P.spot, side: P.side }; U.j = M().judge(U.guess, { spot: c.spot, side: c.side }); L.record("lesion", c.id, U.j.right); answer(); };
  function tick(ok, t) { return '<li class="' + (ok ? "ok" : "no") + '">' + ico(ok ? "check" : "close") + "<span>" + t + "</span></li>"; }
  function answer(focus) {
    var m = M(), X = m.lesion(c.spot, c.side, U.stage), sp = m.SPOTS[c.spot], j = U.j, nx = L.nextOf(D, c.id), cmp = ""; E.o = { open: true, real: realOf() };
    if (!j.right) {
      var a = words(m.lesion(U.guess.spot, U.guess.side, U.stage)), b = words(X), ta = a.map(function (w) { return w.t.en; }), tb = b.map(function (w) { return w.t.en; });
      var ex = a.filter(function (w) { return tb.indexOf(w.t.en) < 0; }), ms = b.filter(function (w) { return ta.indexOf(w.t.en) < 0; });
      cmp = (ex.length ? '<h3 class="nl-h3">' + h(S.extra) + "</h3>" + wordList(ex) : "") + (ms.length ? '<h3 class="nl-h3">' + h(S.miss) + "</h3>" + wordList(ms) : "");
    }
    var same = m.SPOTS[U.guess.spot].level === sp.level;
    L.screen({ view: "nla", title: s(S.patient, { n: n() }), sub: L.who(c), again: answer, focus: focus || "[data-focus]", backLabel: s("allCases"), back: toList, html: '<div class="nl-lab"><div class="nl-col">' +
      '<h2 class="nl-res ' + (j.right ? "ok" : "no") + '" tabindex="-1" data-focus="1">' + h(j.right ? S.all : S.some) + '</h2><ul class="nl-ticks">' + tick(j.level, j.level ? h(S.okLevel) : h(S.noLevel, { x: I.t(LV[sp.level]) })) + (j.sided ? tick(j.side, h(j.side ? S.okSide : S.noSide)) : tick(j.side, h(S.midSide))) + tick(j.spot, j.spot ? h(S.okPlace) : h(S.noPlace, { x: I.t(PL[c.spot]) })) + "</ul>" +
      REAL.html(picture({ level: sp.level, side: c.side, truth: { spot: c.spot, side: c.side }, on: !j.right && same ? { spot: U.guess.spot, side: U.guess.side } : null }) + (!j.right && same ? '<p class="nl-key">' + h(S.legend) + "</p>" : ""), { key: "lesion-scan", lab: "lesion", id: c.id, spot: c.spot, tab: "ct", side: sp.mid ? null : c.side, done: true, part: PART.ct }) + '</div><div class="nl-col">' +
      '<h3 class="nl-h3">' + h(S.whyH) + '</h3><p class="ol-p">' + esc(I.t(c.why)) + "</p>" + cmp + '<h3 class="nl-h3">' + h(S.trap) + '</h3><p class="ol-p">' + esc(I.t(c.trap)) + "</p>" + stageSeg(c.spot, U.stage) + examHtml(X, E.o) +
      '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="nlcase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + (c.lesson ? L.lessonBtn(c.lesson) : "") + '<button type="button" class="sp-btn sec" data-act="nlcase" data-t="' + c.id + '">' + h("again") + "</button></div>" + L.sources(c.sources) + "</div></div>" }); paint();
  }

  L.words = words;
  L.add({ id: "lesion", title: S.title, line: S.line, count: 24, open: open, thumb: ART.thumb("deep") });
})(typeof window !== "undefined" ? window : this);
