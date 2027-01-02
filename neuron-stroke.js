/* Neûron Stroke Lab: score the NIHSS on a 3D patient (neuron-patient.js; the drawing stands in without 3D), read a plain CT report, then treat against the clock. ES5.
   Open since the owner approved the lab on 2026-12-24. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs, ART = G.NEURON_LESION_ART, PT = G.NEURON_PATIENT;
  if (!L || !ART || !PT) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = L.T, s = L.s, h = L.h, REAL = G.SPECIALTY_REAL.create(host), PS = PT.state;
  function M() { return G.NEURON_MODELS && G.NEURON_MODELS.stroke; }
  var S = {
    title: T("Stroke Lab", "स्ट्रोक लैब"), line: T("Score the NIHSS, read the CT, treat against the clock.", "NIHSS स्कोर करें, CT पढ़ें, समय के साथ इलाज करें।"),
    intro: T("Score the patient, read the scan report, then make each decision in order. The clock is a teaching clock.", "मरीज़ को स्कोर करें, scan report पढ़ें, फिर हर फ़ैसला क्रम से लें। यह एक teaching clock है।"),
    patient: T("Patient {n}", "मरीज़ {n}"), sinceH: T("Since last known well", "आखिरी बार ठीक देखे जाने से"), wake: T("Woke up with it. Nobody saw it start.", "नींद से जागने पर पता चला। शुरुआत किसी ने नहीं देखी।"),
    min: T("{n} min", "{n} मिनट"), hr: T("{h} h", "{h} घंटे"), hrmin: T("{h} h {n} min", "{h} घंटे {n} मिनट"),
    vit: T("On arrival", "आने पर"), bp: T("Blood pressure", "ब्लड प्रेशर"), pulse: T("Pulse", "नाड़ी"), spo2: T("Oxygen", "Oxygen"), glu: T("Glucose", "Glucose"), temp: T("Temperature", "तापमान"), weight: T("Weight", "वज़न"), hist: T("What changes the decision", "फ़ैसला बदलने वाली बातें"),
    scoreH: T("Score the patient", "मरीज़ को स्कोर करें"), itemOf: T("Item {a} of {n}", "{n} में से आइटम {a}"), replay: T("Replay", "फिर देखें"), prev: T("Previous item", "पिछला आइटम"), youDo: T("The test", "जाँच"), happens: T("What happens", "क्या होता है"), scoreIt: T("Your score", "आपका स्कोर"),
    sec: T("{a} of {n} seconds", "{n} में से {a} सेकंड"), R: T("Right", "दायाँ"), Lf: T("Left", "बायाँ"), rl: T("R", "दा"), ll: T("L", "बा"),
    resH: T("Your NIHSS score", "आपका NIHSS स्कोर"), item: T("Item", "आइटम"), yours: T("You", "आप"), truth: T("Right score", "सही स्कोर"), lookAgain: T("Look again: {n}", "फिर देखें: {n}"), scoredOk: T("Scored right: {n}", "सही स्कोर: {n}"), near: T("Your total is within 2 of the right total.", "आपका कुल सही कुल से 2 के भीतर है।"), far: T("Your total is more than 2 away from the right total.", "आपका कुल सही कुल से 2 से ज़्यादा दूर है।"), same: T("Your total matches the right total.", "आपका कुल सही कुल के बराबर है।"), blank: T("Blank", "खाली"), toCt: T("Read the CT", "CT पढ़ें"),
    ctH: T("Plain CT head", "सादा CT head"), repH: T("Radiologist's report", "Radiologist की report"), scans: T("Scans are coming. For now, read the report as the radiologist wrote it.", "Scan आ रहे हैं। अभी report वैसे ही पढ़ें जैसे radiologist ने लिखी है।"), repOnly: T("Report only", "केवल report"), headP: T("the head", "सिर"), next: T("Continue", "आगे"), stepOf: T("Decision {a} of {n}", "{n} में से फ़ैसला {a}"),
    teach: T("Teaching clock", "Teaching clock"), thisOne: T("This decision", "यह फ़ैसला"), aim: T("Aim", "लक्ष्य"),
    doseH: T("Dose check", "Dose की जाँच"), doseQ: T("The plan is {d}. What is the dose for {n} kg?", "योजना {d} की है। {n} kg के लिए dose क्या है?"), doseOk: T("That is the protocol dose.", "यह protocol dose है।"), doseNo: T("The protocol dose is {n} mg.", "Protocol dose {n} mg है।"),
    rightAll: T("You managed this patient well", "आपने इस मरीज़ को ठीक सँभाला"), someWrong: T("Some steps need another look", "कुछ कदम फिर देखने चाहिए"), whyH: T("Why", "क्यों"), trapH: T("The trap", "यहाँ चूक होती है"), placeH: T("The right place", "सही जगह"),
    tkScore: T("NIHSS: {a} of {n} items right", "NIHSS: {n} में से {a} आइटम सही"), tkCt: T("CT report", "CT report"), tkSteps: T("Decisions: {a} of {n} right", "फ़ैसले: {n} में से {a} सही"), tkDose: T("Dose", "Dose"),
    work: T("{p} mg/kg x {w} kg = {x} mg", "{p} mg/kg x {w} kg = {x} mg"), cap: T("That is over the {c} mg limit, so give {c} mg.", "यह {c} mg की सीमा से ऊपर है, इसलिए {c} mg दें।"), split: T("Give {b} mg as the bolus over 1 minute, then {r} mg over 60 minutes.", "{b} mg 1 मिनट में bolus दें, फिर {r} mg 60 मिनट में।"), single: T("Give it as one bolus over 5 to 10 seconds.", "5 से 10 सेकंड में एक ही bolus दें।"), noDose: T("No clot drug for this patient.", "इस मरीज़ के लिए थक्के की दवा नहीं।"),
    p1: T("Practice only. This is not NIHSS certification.", "केवल अभ्यास के लिए। यह NIHSS certification नहीं है।"), p2: T("Teaching patients only. Never enter a real patient.", "केवल teaching मरीज़। असली मरीज़ कभी न डालें।"), p3: T("Reports cannot teach you to tell a bleed from a clot on a scan. Read real scans with a senior.", "Report से scan पर bleed और clot का फ़र्क़ नहीं सीखा जा सकता। असली scan किसी senior के साथ पढ़ें।")
  };
  var D = null, c = null, U = null, tickId = null, shown = "";
  function stopTick() { if (tickId) { G.clearInterval(tickId); tickId = null; } }
  function byId(id) { return G.document.getElementById(id); }
  function opp(d) { return d === "L" ? "R" : "L"; }

  /* ---------- what the examiner does and what is seen or heard. Every side is the PATIENT'S. ---------- */
  // {he} {his} {him}: English. {v}: the Hindi verb ending (े or ी, the respectful plural).
  // {w} the affected side, {g} the other side, {t} where the eyes go, {x} the limb under test; in Hindi {w} बाएँ, {wd} बायाँ, {wf} बाईं.
  var SIDE = { L: ["left", "बाएँ", "बायाँ", "बाईं"], R: ["right", "दाएँ", "दायाँ", "दाईं"] };
  function facts() {
    var n = c.nihss, p = M().pose(n, c.gazeTo), hx = c.story.en + " " + c.history.map(function (x) { return x.en; }).join(" "), amp = /\b(left|right)\b[^.]{0,20}(amputat|below the knee)/i.exec(hx);
    // Cerebellar signs fall on the side of the lesion; every other sign falls opposite it.
    var side = p.weak || (c.side === "L" || c.side === "R" ? (n.ataxia ? c.side : opp(c.side)) : null);
    return { n: n, p: p, coma: n.loc === 3, mute: n.lang >= 2, side: side || "L", both: !p.weak && n.larm + n.rarm + n.lleg + n.rleg > 0, crossed: n.ataxia > 0 && !p.weak && !!side, amp: amp && /amputat/i.test(hx) ? (/left/i.test(amp[1]) ? "L" : "R") : null, slack: n.loc === 3 && n.face === 3 && c.side === "mid", stiff: n.loc === 3 && /extension/i.test(c.story.en), pin: /\b1 mm\b|pinpoint/i.test(c.story.en) };
  }
  function fill(o, f, x) {
    var m = c.sex !== "f", en = { he: m ? "he" : "she", He: m ? "He" : "She", his: m ? "his" : "her", His: m ? "His" : "Her", him: m ? "him" : "her", age: c.age, bad: c.age - 14 }, hi = { v: m ? "े" : "ी", age: c.age, bad: c.age - 14 };
    [["w", f.side], ["g", opp(f.side)], ["t", c.gazeTo || "L"], ["u", opp(c.gazeTo || "L")], ["x", x || "L"]].forEach(function (a) { en[a[0]] = SIDE[a[1]][0]; hi[a[0]] = SIDE[a[1]][1]; hi[a[0] + "d"] = SIDE[a[1]][2]; hi[a[0] + "f"] = SIDE[a[1]][3]; });
    function rep(str, map) { return str.replace(/\{(\w+)\}/g, function (q, k) { return map[k] == null ? q : map[k]; }); }
    return I.t({ en: rep(o.en, en), hi: rep(o.hi, hi) });
  }
  var ARM = [
    T("At ten, the arm is still where you put it.", "दस तक गिनने पर भी हाथ वहीं है जहाँ आपने रखा था।"),
    T("The arm slips. At ten it is about halfway down, clear of the mattress.", "हाथ धीरे-धीरे खिसकता है। दस पर वह करीब आधी ऊँचाई पर है, गद्दे से ऊपर।"),
    T("{He} pushes against gravity for a moment. By four, the arm is lying on the mattress.", "वे पल भर हाथ को ऊपर रोकत{v} हैं। चार की गिनती तक हाथ गद्दे पर है।"),
    T("It drops as soon as you let go. The hand slides along the sheet, but the arm stays down.", "छोड़ते ही हाथ गिर जाता है। हथेली चादर पर सरकती है, पर हाथ ऊपर नहीं आता।"),
    T("It drops as soon as you let go. You ask again, then press a nail bed. The arm lies still.", "छोड़ते ही हाथ गिर जाता है। आप फिर कहते हैं, फिर नाखून दबाते हैं। हाथ वैसे ही पड़ा रहता है।")];
  var LEG = [
    T("At five, the leg is still where you put it.", "पाँच तक गिनने पर भी पैर वहीं है जहाँ आपने रखा था।"),
    T("The leg slips. At five it is about halfway down, clear of the mattress.", "पैर धीरे-धीरे खिसकता है। पाँच पर वह करीब आधी ऊँचाई पर है, गद्दे से ऊपर।"),
    T("{He} pushes against gravity for a moment. By two, the leg is lying on the mattress.", "वे पल भर पैर को ऊपर रोकत{v} हैं। दो की गिनती तक पैर गद्दे पर है।"),
    T("It drops as soon as you let go. The heel slides along the sheet, but the leg stays down.", "छोड़ते ही पैर गिर जाता है। एड़ी चादर पर सरकती है, पर पैर ऊपर नहीं आता।"),
    T("It drops as soon as you let go. You ask again, then press a nail bed. The leg lies still.", "छोड़ते ही पैर गिर जाता है। आप फिर कहते हैं, फिर नाखून दबाते हैं। पैर वैसे ही पड़ा रहता है।")];
  // Returns {act, see, say, table}: act and see are {en, hi}; table is {rows: [[label, right reply, left reply]]}.
  function observe(id, f) {
    var n = f.n, v = n[id], mute = f.mute, coma = f.coma;
    function row(label, r, l) { return f.side === "L" ? [label, l, r] : [label, r, l]; } // (label, affected side, other side) to (right, left)
    if (id === "loc") return { act: T("You walk up and say {his} name.", "आप पास जाकर उनका नाम पुकारते हैं।"), see: [
      T("{His} eyes are already open. {He} nods to you straight away.", "उनकी आँखें पहले से खुली हैं। वे तुरंत सिर हिलाकर उत्तर देत{v} हैं।"),
      T("{His} eyes are shut. You say {his} name again and tap {his} shoulder. They open, and stay open while you talk.", "उनकी आँखें बंद हैं। आप फिर नाम लेकर कंधा थपथपाते हैं। आँखें खुलती हैं, और आपके बोलते रहने तक खुली रहती हैं।"),
      T("Calling does nothing. You rub {his} breastbone, then rub again. The eyes open for a few seconds and shut.", "पुकारने से कुछ नहीं होता। आप छाती की हड्डी रगड़ते हैं, फिर दोबारा। आँखें कुछ सेकंड खुलकर बंद हो जाती हैं।"),
      f.stiff ? T("You call loudly, then press hard on a nail bed. The eyes stay shut. The arms and legs only stiffen out straight.", "आप ज़ोर से पुकारते हैं, फिर नाखून ज़ोर से दबाते हैं। आँखें बंद रहती हैं। हाथ-पैर बस सीधे अकड़ जाते हैं।") : T("You call loudly, then press hard on a nail bed. The eyes stay shut and no limb pulls away.", "आप ज़ोर से पुकारते हैं, फिर नाखून ज़ोर से दबाते हैं। आँखें बंद रहती हैं और कोई हाथ-पैर पीछे नहीं हटता।")][v] };
    if (id === "locq") return { act: T("You ask what month it is and how old {he} is.", "आप पूछते हैं कि यह कौन सा महीना है और उनकी उम्र कितनी है।"), see:
      coma ? T("You ask twice. There is no sound.", "आप दो बार पूछते हैं। कोई आवाज़ नहीं आती।") :
      v === 0 ? T("{He} names this month, then says {he} is {age}.", "वे इसी महीने का नाम लेत{v} हैं, फिर अपनी उम्र {age} बतात{v} हैं।") :
      v === 1 ? (mute ? T("{He} gets this month out after a long pause, then shakes {his} head at {his} age.", "वे देर तक रुककर इसी महीने का नाम लेत{v} हैं, फिर उम्र पर सिर हिला देत{v} हैं।") : T("{He} names this month, then says {he} is {bad}.", "वे इसी महीने का नाम लेत{v} हैं, फिर अपनी उम्र {bad} बतात{v} हैं।")) :
      mute ? T("{He} looks at you and opens {his} mouth. No month comes, and no number.", "वे आपकी ओर देखकर मुँह खोलत{v} हैं। न महीना निकलता है, न कोई संख्या।") :
      n.dys === 2 ? T("You cannot make out {his} words, so you read out months and then ages. {He} nods at last season's month, and then at {bad}.", "उनके शब्द समझ नहीं आते, इसलिए आप महीने और फिर उम्र पढ़कर सुनाते हैं। वे पिछले मौसम के महीने पर, और फिर {bad} पर सिर हिलात{v} हैं।") :
      T("{He} names a month from last season, then says {he} is {bad}.", "वे पिछले मौसम का कोई महीना बतात{v} हैं, फिर अपनी उम्र {bad} बतात{v} हैं।") };
    if (id === "locc") return { act: f.both || coma ? T("You ask {him} to shut and open {his} eyes, then to squeeze your fingers.", "आप उनसे आँखें बंद करके खोलने को, फिर अपनी उँगलियाँ दबाने को कहते हैं।") : T("You ask {him} to shut and open {his} eyes, then to make a fist with {his} {g} hand.", "आप उनसे आँखें बंद करके खोलने को, फिर {g} हाथ की मुट्ठी बनाने को कहते हैं।"), see: [
      T("The eyes shut and open. Then the hand closes.", "आँखें बंद होकर खुलती हैं। फिर हाथ की मुट्ठी बनती है।"),
      T("The eyes shut and open. The hand stays open, even after you show {him} what you want.", "आँखें बंद होकर खुलती हैं। करके दिखाने पर भी हाथ खुला ही रहता है।"),
      coma ? T("The eyes stay shut and the fingers do not close on yours.", "आँखें बंद रहती हैं और उँगलियाँ आपकी उँगलियों पर नहीं कसतीं।") : T("{He} watches your face. The eyes stay open and the hand stays still.", "वे आपका चेहरा देखत{v} रहत{v} हैं। आँखें खुली रहती हैं और हाथ हिलता नहीं।")][v] };
    if (id === "gaze") return { act: coma ? T("You hold {his} eyelids open and turn {his} head to each side.", "आप उनकी पलकें खोलकर सिर को दोनों ओर घुमाते हैं।") : mute ? T("You catch {his} eye, then walk from one side of the bed to the other.", "आप उनसे नज़र मिलाकर बिस्तर के एक ओर से दूसरी ओर चलते हैं।") : T("You ask {him} to follow your finger to each side.", "आप उनसे अपनी उँगली के साथ दोनों ओर देखने को कहते हैं।"), see:
      v === 0 ? (coma ? T("Each time, both eyes swing all the way across the other way.", "हर बार दोनों आँखें उलटी दिशा में कोने तक जाती हैं।") : T("Both eyes travel right into each corner.", "दोनों आँखें हर कोने तक जाती हैं।")) :
      !c.gazeTo && v === 2 ? (coma ? T("Both eyes stay in the middle, whichever way the head turns.", "सिर जिस ओर भी घूमे, दोनों आँखें बीच में ही रहती हैं।") : T("Both eyes stay in the middle and do not follow you to either side.", "दोनों आँखें बीच में ही रहती हैं, किसी ओर आपके साथ नहीं जातीं।")) :
      !c.gazeTo ? T("Both eyes move, but stop short of the corner on either side.", "दोनों आँखें चलती हैं, पर दोनों ओर कोने से पहले रुक जाती हैं।") :
      v === 1 ? T("At rest the eyes sit towards {his} {t}. Going to {his} {u}, they cross the middle, then stop short of the corner.", "आराम में आँखें उनकी {tf} ओर रहती हैं। {uf} ओर जाते हुए वे बीच पार करती हैं, फिर कोने से पहले रुक जाती हैं।") :
      T("Both eyes stay turned to {his} {t}. You turn {his} head quickly, and they still do not reach the middle.", "दोनों आँखें उनकी {tf} ओर मुड़ी रहती हैं। सिर जल्दी घुमाने पर भी वे बीच तक नहीं आतीं।") };
    if (id === "vis" && coma && f.slack) return { act: T("You flick your hand towards {his} eyes from each side.", "आप हर ओर से अपना हाथ तेज़ी से उनकी आँखों की ओर लाते हैं।"), see: T("The lids cannot blink on either side, so the test cannot show a missing half. Count a loss only when you see one.", "दोनों ओर की पलकें झपक नहीं सकतीं, इसलिए यह जाँच कोई आधा गायब नहीं दिखा सकती। कमी तभी गिनें जब दिखे।") };
    if (id === "vis") {
      var th = mute || coma, yes = th ? T("Blinks", "पलक झपकी") : T("Counts them", "गिन लीं"), no = th ? T("No blink", "पलक नहीं झपकी") : T("Misses them", "नहीं दिखीं"), up = T("Held high", "ऊपर"), lo = T("Held low", "नीचे");
      return { act: th ? T("You flick your hand towards {his} eyes from each side, high and then low.", "आप हर ओर से, पहले ऊपर फिर नीचे, अपना हाथ तेज़ी से उनकी आँखों की ओर लाते हैं।") : T("One eye at a time, you hold up fingers in each corner of {his} view. Both eyes give the same answers.", "एक-एक आँख से, आप नज़र के हर कोने में उँगलियाँ दिखाते हैं। दोनों आँखों का जवाब एक जैसा है।"),
        rows: [row(up, v >= 2 ? no : yes, v === 3 ? no : yes), row(lo, v >= 1 ? no : yes, v === 3 ? no : yes)] };
    }
    if (id === "face") return { act: coma ? T("You press firmly above each eye and watch for a grimace.", "आप हर आँख के ऊपर ज़ोर से दबाकर चेहरे का सिकुड़ना देखते हैं।") : mute ? T("You bare your own teeth and raise your eyebrows, so that {he} copies you.", "आप खुद दाँत दिखाकर और भौंहें उठाकर उनसे नक़ल करवाते हैं।") : T("You ask {him} to show {his} teeth, then raise {his} eyebrows.", "आप उनसे दाँत दिखाने, फिर भौंहें उठाने को कहते हैं।"), see: [
      coma ? T("The faint grimace pulls both corners of the mouth alike.", "हल्की सिकुड़न में मुँह के दोनों कोने एक जैसे खिंचते हैं।") : T("Both corners of the mouth rise to the same height. The forehead creases right across.", "मुँह के दोनों कोने एक ऊँचाई तक उठते हैं। पूरे माथे पर सिलवटें आती हैं।"),
      T("The {w} corner of the mouth lifts a touch less than the {g}. The forehead creases right across.", "मुँह का {wd} कोना {g} कोने से ज़रा कम उठता है। पूरे माथे पर सिलवटें आती हैं।"),
      T("The {w} corner of the mouth hangs while the {g} pulls up. The forehead creases right across.", "मुँह का {wd} कोना लटका रहता है और {gd} ऊपर खिंचता है। पूरे माथे पर सिलवटें आती हैं।"),
      f.slack ? T("Nothing moves. Both cheeks puff out with each breath, and both corners of the mouth hang.", "कुछ नहीं हिलता। हर साँस पर दोनों गाल फूलते हैं, और मुँह के दोनों कोने लटके हैं।") : T("The {w} corner of the mouth hangs, and the {w} half of the forehead stays smooth.", "मुँह का {wd} कोना लटका रहता है, और माथे का {wd} आधा सपाट रहता है।")][v] };
    if (/arm$/.test(id)) return { act: T("You lift {his} {x} arm, palm down, let go and count to ten.", "आप उनका {xd} हाथ हथेली नीचे करके उठाते हैं, छोड़ते हैं और दस तक गिनते हैं।"), see: f.stiff && v === 4 ? T("It drops as soon as you let go. You press a nail bed. The arm stiffens out straight and never lifts.", "छोड़ते ही हाथ गिर जाता है। आप नाखून दबाते हैं। हाथ सीधा अकड़ता है, पर उठता नहीं।") : ARM[v] };
    if (/leg$/.test(id)) return f.amp === (id === "lleg" ? "L" : "R") ? { act: T("{His} {x} leg ends below the knee. You lift the stump, let go and count to five.", "उनका {xd} पैर घुटने के नीचे तक ही है। आप बचा हिस्सा उठाते हैं, छोड़ते हैं और पाँच तक गिनते हैं।"), see: v === 0 ? T("At five, the stump is still up. A leg that ends below the knee is still tested like this.", "पाँच पर भी बचा हिस्सा ऊपर है। घुटने के नीचे से कटे पैर को भी ऐसे ही जाँचते हैं।") : LEG[v] } :
      { act: T("You lift {his} {x} leg off the bed, let go and count to five.", "आप उनका {xd} पैर बिस्तर से उठाते हैं, छोड़ते हैं और पाँच तक गिनते हैं।"), see: f.stiff && v === 4 ? T("It drops as soon as you let go. You press a nail bed. The leg stiffens out straight and never lifts.", "छोड़ते ही पैर गिर जाता है। आप नाखून दबाते हैं। पैर सीधा अकड़ता है, पर उठता नहीं।") : LEG[v] };
    if (id === "ataxia") return { act: coma ? T("You would test finger to nose and heel to shin, but {he} cannot follow you.", "यहाँ उँगली से नाक और एड़ी से पिंडली की जाँच होती है, पर वे आपकी बात नहीं मान सकत{v}।") : f.amp ? T("You have {him} touch your finger and then {his} nose, with each hand in turn.", "आप उनसे बारी-बारी हर हाथ से अपनी उँगली, फिर उनकी नाक छूने को कहते हैं।") : T("You have {him} touch your finger and then {his} nose, and run each heel down the other shin.", "आप उनसे अपनी उँगली, फिर उनकी नाक छूने को कहते हैं, और हर एड़ी दूसरी पिंडली पर नीचे तक चलवाते हैं।"), see:
      coma ? T("The limbs do nothing you ask, so there is no clumsiness to see. Count it only when you see it.", "कहने पर हाथ-पैर कुछ नहीं करते, इसलिए कोई डगमगाहट नहीं दिखती। इसे तभी गिनें जब दिखे।") :
      f.amp && v === 0 ? (n[f.side === "L" ? "larm" : "rarm"] >= 3 ? T("The {g} finger lands on the nose. The {w} arm is too weak to try. With one leg ending below the knee, the heel test is left out.", "{gf} उँगली नाक तक सही पहुँचती है। {wd} हाथ कोशिश के लिए बहुत कमज़ोर है। एक पैर घुटने के नीचे तक ही है, इसलिए एड़ी वाली जाँच नहीं होती।") : T("Each finger lands on the nose. With one leg ending below the knee, the heel test is left out.", "हर उँगली नाक तक सही पहुँचती है। एक पैर घुटने के नीचे तक ही है, इसलिए एड़ी वाली जाँच नहीं होती।")) :
      v === 1 ? T("The {w} finger swings past {his} nose. The other three limbs land where they should.", "{wf} उँगली नाक से आगे निकल जाती है। बाकी तीनों अंग सही जगह पहुँचते हैं।") :
      v === 2 ? T("The {w} finger swings past {his} nose and the {w} heel slips off the shin. The {g} finger and heel land where they should.", "{w} हाथ की उँगली नाक से आगे निकलती है और {w} पैर की एड़ी पिंडली से फिसलती है। {gf} ओर की उँगली और एड़ी सही जगह पहुँचती हैं।") :
      f.both ? T("Neither side is strong enough to get there, so there is no aim to judge.", "किसी भी ओर इतनी ताकत नहीं कि वहाँ पहुँच सके, इसलिए निशाना परखा नहीं जा सकता।") :
      Math.max(n.larm, n.rarm, n.lleg, n.rleg) >= 3 ? T("The {g} finger and heel land where they should. The {w} side is too weak to try, so there is no aim to judge.", "{gf} ओर की उँगली और एड़ी सही जगह पहुँचती हैं। {wd} हिस्सा कोशिश के लिए बहुत कमज़ोर है, इसलिए वहाँ निशाना परखा नहीं जा सकता।") :
      f.p.weak ? T("The {w} side is slow and heavy, but it does not swing off target. The {g} side is quick and exact.", "{wd} हिस्सा धीमा और भारी है, पर निशाने से भटकता नहीं। {gd} हिस्सा तेज़ और सटीक है।") :
      T("Each finger finds the nose and each heel runs straight down the shin.", "हर उँगली नाक तक पहुँचती है और हर एड़ी पिंडली पर सीधी चलती है।") };
    if (id === "sens") {
      var q = mute || coma ? [T("Winces", "चेहरा सिकोड़ा"), T("Slow, small frown", "देर से हल्की सिकुड़न"), T("No wince", "कोई सिकुड़न नहीं")] : [T("\"Sharp\"", "\"चुभी\""), T("\"Like a blunt stick\"", "\"जैसे मोटी तीली\""), T("\"Did you touch me?\"", "\"आपने छुआ क्या?\"")], o = coma && v === 2 ? q[2] : q[0], fc = row(T("Face", "चेहरा"), q[v], o);
      return { act: T("You touch a clean pin to {his} face, arm and leg on each side.", "आप एक साफ़ पिन दोनों ओर उनके चेहरे, हाथ और पैर पर छुआते हैं।"), rows: [fc, f.crossed ? row(T("Arm", "हाथ"), o, q[v]) : row(T("Arm", "हाथ"), q[v], o), f.crossed ? row(T("Leg", "पैर"), o, q[v]) : row(T("Leg", "पैर"), q[v], o)] };
    }
    if (id === "lang") return { act: coma ? T("You speak to {him}, then hold up a cup and a key.", "आप उनसे बात करते हैं, फिर एक कप और एक चाबी दिखाते हैं।") : T("You show {him} a picture of a kitchen, then hold up a cup and a key for {him} to name.", "आप उन्हें रसोई की एक तस्वीर दिखाते हैं, फिर नाम पूछने के लिए कप और चाबी दिखाते हैं।"),
      say: coma || v === 3 ? null : v === 0 ? (n.dys === 2 ? null : T("\"She is cooking, and the dog is running off with a roti. That is a cup, and a key.\"", "\"वह खाना बना रही है और कुत्ता रोटी लेकर भाग रहा है। यह कप है, और यह चाबी।\"")) : v === 1 ? T("\"She is... making food. The dog took the... the round one. That is a cup, and a... for the lock.\"", "\"वह... खाना बना रही है। कुत्ता ले गया... वह गोल वाली। यह कप है, और यह... ताले वाली।\"") : T("\"Dog... the... eat. No. The...\"", "\"कुत्ता... वो... खाना। नहीं। वो...\""),
      see: coma ? T("There is no sound, and nothing changes in {his} face.", "कोई आवाज़ नहीं आती, और चेहरे पर कुछ नहीं बदलता।") : [
        n.dys === 2 ? T("The sounds are a blur, but {he} points to the cup, the key and the dog as you name them.", "आवाज़ धुँधली है, पर आपके नाम लेने पर वे कप, चाबी और कुत्ते की ओर सही इशारा करत{v} हैं।") : T("The story fits the picture, and both names come at once.", "बात तस्वीर से मेल खाती है, और दोनों नाम तुरंत आते हैं।"),
        T("{He} hunts for words and talks around them. You can tell what {he} means.", "वे शब्द ढूँढत{v} हैं और घुमाकर बतात{v} हैं। आप उनका मतलब समझ लेते हैं।"),
        T("Long gaps sit between single words. You have to guess, and ask again.", "एक-एक शब्द के बीच लंबा रुकना है। आपको अंदाज़ा लगाकर फिर पूछना पड़ता है।"),
        T("No word comes. You say \"cup\", and {he} does not look at the cup or the key.", "कोई शब्द नहीं निकलता। आप \"कप\" कहते हैं, पर वे न कप की ओर देखत{v} हैं, न चाबी की ओर।")][v] };
    if (id === "dys") return { act: coma ? T("You listen for any sound {he} makes.", "आप सुनते हैं कि वे कोई आवाज़ निकालत{v} हैं या नहीं।") : T("You ask {him} to repeat a few words after you.", "आप उनसे कुछ शब्द अपने पीछे दोहराने को कहते हैं।"), see: [
      T("Every sound comes out crisp.", "हर शब्द का हर अक्षर अलग सुनाई देता है।"),
      n.lang === 3 ? T("No real words come, but the few sounds {he} makes are thick and run together.", "कोई असली शब्द नहीं निकलता, पर जो थोड़ी आवाज़ें आती हैं वे भारी हैं और आपस में मिल जाती हैं।") : mute ? T("Few words come. They sound thick, but you can tell which word each one is.", "कम शब्द निकलते हैं। वे भारी सुनाई देते हैं, पर हर शब्द पहचान में आता है।") : T("The words sound thick, as if {his} tongue were heavy. You still catch each one.", "शब्द भारी सुनाई देते हैं, जैसे जीभ भारी हो। फिर भी हर शब्द पकड़ में आता है।"),
      coma ? T("You hear {him} breathe. No voice comes.", "साँस सुनाई देती है। कोई बोली नहीं निकलती।") : T("You hear a wet mumble. You ask {him} to say it again, and still cannot pick out a word.", "गीली सी बुदबुदाहट सुनाई देती है। दोबारा कहलवाने पर भी एक शब्द पकड़ में नहीं आता।")][v] };
    // ext
    if (coma) return { act: T("You touch both hands, then make a sound at both ears.", "आप दोनों हाथ छूते हैं, फिर दोनों कानों के पास आवाज़ करते हैं।"), see: T("Neither side gets a reaction, so you cannot show that one side is missed. Count neglect only when you see it.", "किसी ओर कोई असर नहीं होता, इसलिए एक ओर चूकना दिखाया नहीं जा सकता। Neglect तभी गिनें जब दिखे।") };
    var a = mute ? T("Looks at it", "उधर देखा") : T("Feels it", "महसूस हुआ"), b = mute ? T("Does not look", "उधर नहीं देखा") : T("Says nothing", "कुछ नहीं बताया"), hr = mute ? a : T("Hears it", "सुनाई दिया");
    return { act: T("You touch each hand, then both hands together. Then you click your fingers at both ears together.", "आप एक-एक हाथ छूते हैं, फिर दोनों साथ। फिर दोनों कानों के पास साथ में चुटकी बजाते हैं।"), rows: [row(T("One hand at a time", "एक-एक हाथ"), a, a), row(T("Both hands together", "दोनों हाथ साथ"), v ? b : a, a), row(T("Both ears together", "दोनों कान साथ"), v === 2 ? b : hr, hr)],
      see: v === 2 ? T("You hold up {his} {w} hand and ask whose it is. {He} says it is yours.", "आप उनका {wd} हाथ उठाकर पूछते हैं कि यह किसका है। वे कहत{v} हैं कि आपका है।") : null };
  }

  /* ---------- drawings. The patient faces you, so the patient's right is on the left of the picture. ---------- */
  function P(cls, d) { return '<path class="' + cls + '" d="' + d + '"/>'; }
  var HAIR = P("hair", "M160 20C94 20 70 66 70 126C70 180 58 214 72 252Q160 268 248 252C262 214 250 180 250 126C250 66 226 20 160 20Z"); // long hair behind the head, for a woman
  function faceOf(f, o) { // o: {act, h: gaze, lids: 0 shut to 1 open, lift, id, box}
    var v = f.n.face, X = { face: { R: null, L: null }, ptosis: { R: 0, L: 0 }, pupil: {}, palate: {}, tongue: {} }, shut = o.lids != null && o.lids < 0.3 ? 2 : o.lids != null && o.lids < 0.9 ? 1 : 0, e = { h: o.h || 0, v: 0 }, out, weak;
    X.ptosis.R = X.ptosis.L = shut; if (f.pin) X.pupil.R = X.pupil.L = "small";
    function draw(k) { X.face[f.side] = k; if (f.slack) X.face.R = X.face.L = k; return ART.face(X, { act: o.act || "rest", eyes: { R: e, L: e }, label: o.label || "", lift: o.lift, id: "s" + (o.id || "") }).replace(/^<svg[^>]*>/, c.sex === "f" ? "$&" + HAIR : "$&"); }
    if (v !== 1) out = draw(v === 3 ? "whole" : v === 2 ? "lower" : null);
    else { // a slight droop: the mouth 40% of the way from even to weak
      weak = draw("lower"); out = draw(null);
      ["mouth", "teeth", "lip"].forEach(function (k) {
        var re = new RegExp('(class="' + k + '" d=")([^"]+)'), w = re.exec(weak), i = 0, nums; if (!w) return; nums = w[2].match(/-?[\d.]+/g);
        out = out.replace(re, function (q, a, d) { return a + d.replace(/-?[\d.]+/g, function (x) { var y = +nums[i++]; return Math.round((+x + (y - x) * 0.4) * 10) / 10; }); });
      });
    }
    return o.box ? out.replace('viewBox="30 14 260 260"', 'viewBox="' + o.box + '"') : out;
  }
  function restGaze(f) { return f.p.eyes ? (f.p.eyes.to === "R" ? 1 : -1) * (f.p.eyes.by === 1 ? 1 : 0.45) : 0; }
  // One arm, drawn pointing along +x from the shoulder. up: 1 held out, 0 on the bed.
  function arm(d, up, slide) {
    var a = -6 + (1 - up) * 80 + (slide || 0), i, fin = "";
    for (i = 0; i < 4; i++) fin += "M90 " + (-5.4 + i * 3.6) + "H" + [101, 105, 104, 99][i];
    return '<g transform="translate(' + (d === "R" ? 116 : 204) + " 118)" + (d === "R" ? " scale(-1 1)" : "") + " rotate(" + a.toFixed(1) + ')">' + P("ns-fo", fin + "M82 5L91 12") + P("ns-skin", "M34 -8.5C50 -11 62 -8 76 -6C84 -9 90 -8.5 94 -7.5V7.5C88 9 82 8 76 6C62 8 50 9.5 34 8.5Z") + P("ns-fi", fin + "M82 5L91 12") + P("ns-shirt", "M-2 -13C14 -16 30 -13 44 -11.5V11.5C30 13 14 14 -4 14C-14 8 -13 -9 -2 -13Z") + P("ns-fold", "M38 -11.5V11.5") + "</g>";
  }
  // One leg from the hip towards you. up: 1 held off the bed (the foot rises in the picture and leaves its shadow), 0 on it.
  function leg(d, up, slide, stump) {
    var m = d === "R" ? -1 : 1, x = function (v) { return (160 + m * v).toFixed(1); }, dx = 7 * up + (slide || 0), end = 306 - 46 * up, kn = 262 - 26 * up, out = "";
    if (up > 0.02) out += '<ellipse class="ns-shadow" cx="' + x(32) + '" cy="' + (stump ? 284 : 316) + '" rx="' + (15 + 4 * up) + '" ry="5"/>';
    if (stump) return out + P("ns-trou", "M" + x(2) + " 206L" + x(42) + " 204C" + x(46) + " 226 " + x(44 + dx) + " 240 " + x(43 + dx) + " " + kn + "C" + x(43 + dx) + " " + (kn + 22) + " " + x(16 + dx) + " " + (kn + 22) + " " + x(15 + dx) + " " + kn + "C" + x(12) + " 240 " + x(4) + " 226 " + x(2) + " 206Z") + P("ns-fold", "M" + x(17 + dx) + " " + (kn + 6) + "Q" + x(29 + dx) + " " + (kn + 12) + " " + x(41 + dx) + " " + (kn + 6));
    out += P("ns-skin", "M" + x(21 + dx) + " " + (end - 12) + "V" + (end + 2) + "C" + x(16 + dx) + " " + (end + 14) + " " + x(18 + dx) + " " + (end + 25) + " " + x(27 + dx) + " " + (end + 25) + "C" + x(40 + dx) + " " + (end + 26) + " " + x(46 + dx) + " " + (end + 18) + " " + x(40 + dx) + " " + (end + 8) + "L" + x(37 + dx) + " " + (end - 12) + "Z") + P("ns-toe", "M" + x(25 + dx) + " " + (end + 24) + "v-5M" + x(30 + dx) + " " + (end + 25) + "v-5M" + x(35 + dx) + " " + (end + 24) + "v-5M" + x(39 + dx) + " " + (end + 21) + "v-4");
    return out + P("ns-trou", "M" + x(2) + " 206L" + x(42) + " 204C" + x(47) + " 226 " + x(45 + dx) + " 240 " + x(43 + dx) + " " + kn + "L" + x(41 + dx) + " " + end + "L" + x(18 + dx) + " " + end + "L" + x(15 + dx) + " " + kn + "C" + x(12) + " 240 " + x(4) + " 226 " + x(2) + " 206Z") + P("ns-fold", "M" + x(19 + dx) + " " + kn + "q" + 6 * m + " 4 " + 12 * m + " 1M" + x(18 + dx) + " " + (end - 5) + "H" + x(41 + dx));
  }
  function limbSvg(f, id, t) { // the four limbs, t seconds after letting go of the one under test (id null: all at rest)
    function at(k) { return k === id ? f.p.limb(k, t) : 0; }
    function sl(k) { return k === id && f.n[k] === 3 ? Math.sin(Math.min(t, 6) / 6 * Math.PI * 4) * 5 : 0; }
    return { legs: leg("R", at("rleg"), sl("rleg"), f.amp === "R") + leg("L", at("lleg"), sl("lleg"), f.amp === "L"), arms: arm("R", at("rarm"), sl("rarm")) + arm("L", at("larm"), sl("larm")) };
  }
  function body(f, o) { // o: {box, limb, t, over, label}
    var b = o.box, l = limbSvg(f, o.limb, o.t || 0), head = faceOf(f, { lids: o.lids, h: restGaze(f), id: "b" }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "").replace(/<path class="sh"[^>]*>/, "");
    return '<svg class="ns-pat" viewBox="' + b.join(" ") + '" role="img" aria-label="' + esc(o.label) + '">' +
      '<rect class="ns-frame" x="46" y="-6" width="228" height="60" rx="12"/><rect class="ns-bed" x="30" y="34" width="260" height="310" rx="16"/><path class="ns-pillow" d="M84 20Q160 4 236 20Q250 60 238 100Q160 112 82 100Q70 60 84 20Z"/>' +
      '<g id="nsLegs">' + l.legs + "</g>" + P("ns-shirt", "M138 94C128 100 112 102 106 112C110 140 116 170 114 214Q160 224 206 214C204 170 210 140 214 112C208 102 192 100 182 94Q160 116 138 94Z") + P("ns-fold", "M160 107V216M138 94Q160 122 182 94M126 200Q136 206 148 207M194 200Q184 206 172 207") +
      '<g class="nl-face" transform="translate(99.2 1) scale(.38)">' + head + '</g><g id="nsArms">' + l.arms + "</g>" + (o.over || "") +
      '<text class="ns-rl" x="' + (b[0] + 14) + '" y="' + (b[1] + b[3] - 12) + '">' + h(S.rl) + '</text><text class="ns-rl" x="' + (b[0] + b[2] - 14) + '" y="' + (b[1] + b[3] - 12) + '">' + h(S.ll) + "</text></svg>";
  }
  function frames(list) { return '<div class="ns-frames n' + list.length + '">' + list.map(function (x) { return "<figure>" + x[1] + "<figcaption>" + esc(x[0]) + "</figcaption></figure>"; }).join("") + "</div>"; }
  var WHOLE = [0, -8, 320, 352], TOP = [0, -8, 320, 234], LOW = [0, 150, 320, 194], EYES = "92 78 136 78";
  /* ---------- the 3D patient. The drawings above stand in for it ---------- */
  var BED = { on: ["crown", "wrist", "foot", "toe3-3"], dir: [0.28, 1, 0], up: [-1, 0, 0], pad: 0.09 }, CLOSE = T("Face", "चेहरा"), ALL = T("Whole body", "पूरा शरीर"), RL = [S.R, S.Lf], live = null;
  function fig(st, views, drawn, o) { var p = { who: PS.who(c), kind: "s" + U.idx, st: st, views: views }, k; for (k in o) p[k] = o[k]; live = p; return PT.box(p, drawn); }
  function gazeOf(f) { // three looks, or three turns of the head in a coma: where the eyes stand, plus to the patient's right
    var n = f.n, g;
    g = n.gaze === 0 ? [1, 0, -1] : !c.gazeTo ? (n.gaze === 2 ? [0, 0, 0] : [0.5, 0, -0.5]) : n.gaze === 2 ? [1, 1, 1] : [1, 0.45, -0.4]; if (c.gazeTo === "L") g = n.gaze === 2 ? [-1, -1, -1] : n.gaze ? [0.4, -0.45, -1] : g;
    var cap = f.coma ? [T("Head turned to {his} left", "सिर बाईं ओर"), T("Head straight", "सिर सीधा"), T("Head turned to {his} right", "सिर दाईं ओर")] : [T("Finger to {his} right", "उँगली दाएँ"), T("Straight ahead", "सामने"), T("Finger to {his} left", "उँगली बाएँ")]; if (f.mute && !f.coma) cap = [T("You stand on {his} right", "आप दाएँ खड़े"), T("At rest", "आराम में"), T("You stand on {his} left", "आप बाएँ खड़े")];
    return { h: g, cap: cap.map(function (x) { return fill(x, f); }) };
  }
  var FACES = [T("Showing the teeth", "दाँत दिखाते हुए"), T("Raising the eyebrows", "भौंहें उठाते हुए")];
  function hands() { return [[14, 20], [272, 20], [14, 178], [272, 178]].map(function (q) { return '<g transform="translate(' + q[0] + " " + q[1] + ')">' + P("ns-hand", "M8 62V38C2 36 2 28 8 28V6C8 0 15 0 15 6V24C16 24 17 24 18 24V4C18 -2 25 -2 25 4V26C32 26 34 30 34 36V46C34 54 30 58 30 62Z") + P("ns-fold", "M15 24V34M25 26V36M8 38C14 38 18 42 16 48") + "</g>"; }).join(""); }
  function picture(id, f) {
    var name = I.t(M().ITEMS[U.idx].name), was = drawing(id, f), s0, s1, d, leg, k, g;
    if (/arm$|leg$/.test(id)) {
      leg = /leg$/.test(id); d = id.charAt(0) === "l" ? "L" : "R"; s0 = PS.lying(f); s1 = PS.lying(f);
      k = PS.limb(f, id, L.reduced() ? (leg ? 5 : 10) : 0); s0.arms = k.arms; s0.legs = k.legs;
      k = { out: { R: d === "R", L: d === "L" }, drop: { R: 0, L: 0 }, palm: "down" }; s1.pose = "supine"; if (leg) s1.legs = k; else s1.arms = k; // the camera holds the limb where it was let go and where it ends
      return fig(s0, [{ cam: { on: leg ? ["upperleg01", "lowerleg01"].concat(f.amp === d ? ["foot" + opp(d), "wrist" + d] : ["foot" + d, "toe3-3" + d]) : ["crown", "wrist" + d, "finger3-3" + d, "upperarm01", "upperleg01"], dir: [0.55, 0.45, d === "R" ? 1 : -1], pad: 0.09, all: [s0, s1] }, label: name }], was.pic, { cls: "np-wide", prop: "couch" }) + was.after;
    }
    if (id === "loc") return fig(PS.lying(f, "rest", true), [{ cam: "face", bare: true, label: name + ", " + I.t(CLOSE), cap: I.t(CLOSE) }, { cam: BED, label: name + ", " + I.t(ALL), cap: I.t(ALL) }], was, { cls: "np-two", prop: "couch" });
    if (id === "gaze") {
      g = gazeOf(f); return fig(f.coma ? PS.full({ face: PS.sFace(f, "rest") }) : PS.sitting(f), g.h.map(function (x, i) {
        var q = PS.sEyes(f, x); return { cam: f.coma ? "face" : "eyes", label: g.cap[i], cap: g.cap[i], before: function (P) { P.set(f.coma ? { eyes: q, face: { act: "rest", weak: PS.sFace(f).weak, lid: { R: 0, L: 0 } } } : { eyes: q }); if (f.coma) P.turn((1 - i) * 32); } };
      }), was, { cls: f.coma ? "np-three" : "np-gaze", old: f.coma });
    }
    if (id === "face" && !f.coma) return fig(PS.sitting(f), ["teeth", "brows"].map(function (a, i) { var t = I.t(FACES[i]), q = PS.sFace(f, a); return { cam: "face", label: t, cap: t, before: function (P) { P.set({ face: q }); } }; }), was, { cls: "np-two" });
    if (id === "ataxia" || id === "sens" || id === "ext") return fig(PS.lying(f), [{ cam: BED, label: name, rl: RL, over: marks(id, f) }], was, { cls: "np-bed", prop: "couch" });
    if (id === "vis") return fig(PS.sitting(f), [{ cam: "face", label: name, rl: RL, html: '<svg class="ns-pat np-hands" viewBox="0 8 320 250" aria-hidden="true">' + hands() + "</svg>" }], was, { cls: "np-vis" });
    return fig(PS.sitting(f, id === "dys" && !f.coma ? "ah" : "rest"), [{ cam: "face", label: name, rl: RL }], was, { cls: "np-small" });
  }
  // What the examiner does, drawn on the 3D body: dark lines with a pale edge, so they show on skin and on the sheet.
  function marks(id, f) {
    return function (g, w, hh, at, P) {
      var u = w / 340, m = PT.mids(P), out = P.at("eyeR").sub(P.at("eyeL")).normalize();
      function ink(path, wide) { ["rgba(255, 255, 255, .9)", "#1c1408"].forEach(function (x, i) { g.strokeStyle = x; g.lineWidth = (i ? wide : wide + 3) * u; g.lineCap = g.lineJoin = "round"; g.beginPath(); path(); g.stroke(); }); }
      function ring(p, r) { var q = at(p); ink(function () { g.arc(q[0], q[1], r * u, 0, 7); }, 2.4); }
      function line(a, b, off) { // off: swings to both sides on the way and runs past the end
        var p = at(a), q = at(b), dx = q[0] - p[0], dy = q[1] - p[1], n = Math.sqrt(dx * dx + dy * dy) || 1, i, t, z; if (off) { dx *= 1.22; dy *= 1.22; }
        ink(function () { g.moveTo(p[0], p[1]); for (i = 1; i <= 40; i++) { t = i / 40; z = off ? Math.sin(t * Math.PI * 5) * 11 * u * (0.4 + t) : 0; g.lineTo(p[0] + dx * t - dy / n * z, p[1] + dy * t + dx / n * z); } }, 2.4);
        g.fillStyle = "#1c1408"; g.beginPath(); g.arc(p[0], p[1], 4.5 * u, 0, 7); g.fill();
      }
      ["R", "L"].forEach(function (d) {
        var k = d === "R" ? 1 : -1, o = opp(d), off = d === f.side && f.n.ataxia, e = P.at("eye" + d), q;
        if (id === "sens") { ring(e.clone().addScaledVector(m.crown, -0.055).addScaledVector(m.nose, 0.02).addScaledVector(out, k * 0.018), 4); ring(P.at("lowerarm01" + d).lerp(P.at("wrist" + d), 0.5), 7); ring(P.at("lowerleg01" + d).lerp(P.at("foot" + d), f.amp === d ? 0.12 : 0.45), 7); }
        if (id === "ext") { ring(P.at("finger3-1" + d), 11); q = at(e.clone().addScaledVector(out, k * 0.07).addScaledVector(m.nose, -0.07)); [8, 15].forEach(function (r) { ink(function () { g.arc(q[0] - k * 2 * u, q[1], r * u, d === "R" ? 2.3 : -0.84, d === "R" ? 3.98 : 0.84); }, 2.4); }); }
        if (id === "ataxia" && !f.coma) {
          if (f.n[d === "R" ? "rarm" : "larm"] < 3) line(P.at("upperarm01" + d).addScaledVector(out, k * 0.24).addScaledVector(m.crown, -0.3).addScaledVector(m.nose, 0.2), m.eye.clone().addScaledVector(m.crown, -0.045).addScaledVector(m.nose, 0.06), off);
          if (!f.amp && f.n[d === "R" ? "rleg" : "lleg"] < 3) line(P.at("lowerleg01" + o), P.at("foot" + o), off && f.n.ataxia === 2);
        }
      });
    };
  }
  function drawing(id, f) {
    var name = I.t(M().ITEMS[U.idx].name), g;
    if (id === "loc") return '<div class="ns-pic whole">' + body(f, { box: WHOLE, lids: f.p.lids, label: name }) + "</div>";
    if (/arm$|leg$/.test(id)) {
      var leg5 = /leg$/.test(id), end = leg5 ? 5 : 10, t0 = L.reduced() ? end : 0;
      return { pic: '<div class="ns-pic">' + body(f, { box: leg5 ? LOW : TOP, limb: id, t: t0, lids: f.coma ? 0 : null, label: name }) + "</div>", after: '<div class="ns-count"><span class="ns-secs" id="nsSec" data-end="' + end + '">' + h(S.sec, { a: t0, n: end }) + '</span><span class="ns-bar" aria-hidden="true"><i id="nsBar" style="transform:scaleX(' + t0 / end + ')"></i></span>' + (L.reduced() ? "" : '<button type="button" class="sp-btn sec" data-act="nsreplay">' + h(S.replay) + "</button>") + "</div>" };
    }
    if (id === "gaze") {
      g = gazeOf(f);
      return frames(g.h.map(function (x, i) { var k = g.cap[i]; return [k, faceOf(f, { h: x, id: "g" + i, box: EYES, label: esc(k) })]; }));
    }
    if (id === "face") { if (f.coma) return '<div class="ns-pic small">' + faceOf(f, { lids: 0, id: "f", label: esc(name) }) + "</div>"; var fc = FACES; return frames([[I.t(fc[0]), faceOf(f, { act: "teeth", h: restGaze(f), id: "t", label: esc(I.t(fc[0])) })], [I.t(fc[1]), faceOf(f, { act: "brows", h: restGaze(f), id: "w", label: esc(I.t(fc[1])) })]]); }
    if (id === "ataxia" || id === "sens" || id === "ext") {
      var over = "", m = function (d) { return d === "R" ? -1 : 1; };
      ["R", "L"].forEach(function (d) {
        var k = m(d), X = function (v) { return 160 + k * v; }, off = d === f.side && f.n.ataxia;
        if (id === "sens") over += [[22, 66], [62, 162], [30, 250]].map(function (q) { return '<circle class="ns-pin" cx="' + X(q[0]) + '" cy="' + q[1] + '" r="5"/>'; }).join("");
        if (id === "ext") over += '<circle class="ns-pin" cx="' + X(69) + '" cy="208" r="7"/>' + P("ns-wave", "M" + X(46) + " 40q" + k * 7 + " 9 0 18M" + X(54) + " 35q" + k * 11 + " 14 0 28");
        if (id === "ataxia" && !f.coma && (f.n[d === "R" ? "rarm" : "larm"] < 3)) over += P("ns-path" + (off ? " off" : ""), off ? "M" + X(108) + " 150Q" + X(84) + " 160 " + X(84) + " 138T" + X(60) + " 118T" + X(40) + " 92T" + X(18) + " 72T" + X(-18) + " 50" : "M" + X(108) + " 150Q" + X(70) + " 100 " + X(6) + " 63") + '<circle class="ns-dot" cx="' + X(108) + '" cy="150" r="5"/>';
        if (id === "ataxia" && !f.coma && f.amp !== opp(d) && f.amp !== d && (f.n[d === "R" ? "rleg" : "lleg"] < 3)) over += P("ns-path" + (off && f.n.ataxia === 2 ? " off" : ""), off && f.n.ataxia === 2 ? "M" + X(-26) + " 236Q" + X(-10) + " 244 " + X(-24) + " 252T" + X(-24) + " 270T" + X(-20) + " 286T" + X(2) + " 302" : "M" + X(-28) + " 236V296");
      });
      return '<div class="ns-pic whole">' + body(f, { box: WHOLE, lids: f.coma ? 0 : null, over: over, label: name }) + "</div>";
    }
    if (id === "vis") {
      return '<div class="ns-pic"><svg class="ns-pat" viewBox="0 8 320 250" role="img" aria-label="' + esc(name) + '"><g class="nl-face" transform="translate(32 0) scale(.8)">' + faceOf(f, { h: restGaze(f), id: "v" }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "") + "</g>" + hands() + '<text class="ns-rl" x="28" y="142">' + h(S.rl) + '</text><text class="ns-rl" x="292" y="142">' + h(S.ll) + "</text></svg></div>";
    }
    return '<div class="ns-pic small">' + faceOf(f, { lids: f.coma ? 0 : null, h: restGaze(f), act: id === "dys" && !f.coma ? "ah" : "rest", id: "p", label: esc(name) }) + "</div>";
  }
  function startAnim() {
    stopTick(); var id = M().ITEMS[U.idx].id; if (L.reduced() || !byId("nsSec")) return;
    var f = facts(), end = +byId("nsSec").getAttribute("data-end"), t = 0, was = Date.now(), last = -1;
    tickId = G.setInterval(function () {
      var now = Date.now(), e = byId("nsArms"), g = byId("nsLegs"), l; if (!e || !byId("nsSec")) { stopTick(); return; }
      if (!G.document.hidden) t = Math.min(end, t + Math.min(0.25, (now - was) / 1000)); was = now; // the count waits while the app is in the background
      if (live && live.live) PT.move(PS.limb(f, id, t)); else { l = limbSvg(f, id, t); if (end === 5) g.innerHTML = l.legs; else e.innerHTML = l.arms; }
      byId("nsBar").style.transform = "scaleX(" + t / end + ")"; if (Math.floor(t) !== last) { last = Math.floor(t); byId("nsSec").textContent = s(S.sec, { a: last, n: end }); }
      if (t >= end) stopTick();
    }, 40);
  }

  /* ---------- screens ---------- */
  function mmss(ms) { var x = Math.max(0, Math.floor(ms / 1000)), r = x % 60; return Math.floor(x / 60) + ":" + (r < 10 ? "0" : "") + r; }
  function startClock() {
    stopTick();
    tickId = G.setInterval(function () { var a = byId("nsClock"), b = byId("nsThis"); if (!a) { stopTick(); return; } a.textContent = mmss(Date.now() - U.t0); if (U.stepMs == null) b.textContent = mmss(Date.now() - U.stepT0); }, 1000);
  }
  function lines() { // The reports line would give a bleed away, so it waits until the CT question is answered.
    return '<div class="ns-lines"><p>' + h(S.p1) + "</p><p>" + h(S.p2) + "</p>" + (c && c.type === "bleed" && U && U.ct != null ? "<p>" + h(S.p3) + "</p>" : "") + "</div>";
  }
  function goBtn(act, v, label) { return '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="' + act + '"' + (v ? ' data-v="' + v + '"' : "") + ">" + h(label || S.next) + "</button>"; }
  function optsHtml(act, opts, chosen) {
    return '<div class="ol-opts" role="group">' + opts.map(function (o) {
      var on = chosen === o.id, cls = chosen == null ? "" : o.correct ? " ok" : on ? " no" : " off", mark = chosen != null && (o.correct || on);
      return '<button type="button" class="ol-opt' + cls + '" data-act="' + act + '" data-o="' + esc(o.id) + '"' + (chosen == null ? "" : ' aria-disabled="true"') + '><span class="ol-opt-h">' + esc(I.t(o.text)) + (mark ? '<span class="ol-tag">' + (o.correct ? ico("check") + h("right") : ico("close") + h("notRight")) + "</span>" : "") + "</span>" + (mark && o.feedback ? '<span class="ol-opt-n">' + esc(I.t(o.feedback)) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  }
  function head(txt, cls) { return '<h2 class="' + (cls || "ns-h") + '" tabindex="-1" data-focus="1">' + txt + "</h2>"; }
  function sect(txt) { return '<h3 class="sp-h2">' + h(txt) + "</h3>"; }
  function span(n) { return n < 120 ? s(S.min, { n: n }) : n % 60 ? s(S.hrmin, { h: Math.floor(n / 60), n: n % 60 }) : s(S.hr, { h: n / 60 }); }

  function storyHtml() {
    var v = c.vitals;
    function vit(k, val, unit) { return "<div><dt>" + h(k) + "</dt><dd>" + val + " <span>" + unit + "</span></dd></div>"; }
    return '<div class="ns-two"><div><p class="ol-story ns-story">' + esc(I.t(c.story)) + '</p><div class="ns-since"><b>' + esc(span(c.clock.lkwMin)) + "</b><span>" + h(S.sinceH) + "</span>" + (c.clock.wake ? "<p>" + h(S.wake) + "</p>" : "") + (c.clock.note ? "<p>" + esc(I.t(c.clock.note)) + "</p>" : "") + "</div></div><div>" +
      sect(S.vit) + '<dl class="ns-vitals">' + vit(S.bp, v.sbp + "/" + v.dbp, "mmHg") + vit(S.pulse, v.hr, "/min") + vit(S.spo2, v.spo2, "%") + vit(S.glu, v.glucose, "mg/dL") + vit(S.temp, v.temp, "°C") + vit(S.weight, c.weightKg, "kg") + "</dl>" +
      (c.history && c.history.length ? sect(S.hist) + '<ul class="nl-words">' + c.history.map(function (x) { return "<li>" + esc(I.t(x)) + "</li>"; }).join("") + "</ul>" : "") + "</div></div>" + goBtn("nsgo", "score", S.scoreH);
  }
  function scoreHtml() {
    var it = M().ITEMS[U.idx], f = facts(), o = observe(it.id, f), x = it.id === "larm" || it.id === "lleg" ? "L" : "R", was = U.given[it.id];
    return '<div class="ns-prog"><span>' + h(S.itemOf, { a: U.idx + 1, n: 15 }) + '</span><span class="ns-bar" aria-hidden="true"><i style="transform:scaleX(' + (U.idx + 1) / 15 + ')"></i></span></div>' + head(esc(I.t(it.name))) + '<div class="ns-two"><div>' + picture(it.id, f) + '<div class="ns-obs"><p class="ns-do"><b>' + h(S.youDo) + "</b>" + esc(fill(o.act, f, x)) + '</p><div class="ns-see"><b>' + h(S.happens) + "</b>" + (o.say ? "<blockquote>" + esc(fill(o.say, f, x)) + "</blockquote>" : "") +
      (o.rows ? '<table class="ns-tab"><thead><tr><td></td><th scope="col">' + h(S.R) + '</th><th scope="col">' + h(S.Lf) + "</th></tr></thead><tbody>" + o.rows.map(function (r) { return '<tr><th scope="row">' + esc(I.t(r[0])) + "</th><td>" + esc(I.t(r[1])) + "</td><td>" + esc(I.t(r[2])) + "</td></tr>"; }).join("") + "</tbody></table>" : "") + (o.see ? "<p>" + esc(fill(o.see, f, x)) + "</p>" : "") + "</div></div></div>" +
      '<div>' + sect(S.scoreIt) + '<div class="ol-opts ns-levels" role="group" aria-label="' + h(S.scoreIt) + '">' + it.lv.map(function (lv, i) { return '<button type="button" class="ol-opt" data-act="nspick" data-v="' + i + '" aria-pressed="' + (was === i) + '"><span class="ns-n">' + i + "</span><span>" + esc(I.t(lv)) + "</span></button>"; }).join("") + "</div>" + (U.idx ? '<button type="button" class="sp-btn sec ns-prev" data-act="nsprev">' + h(S.prev) + "</button>" : "") + "</div></div>";
  }
  function resultHtml() {
    var j = M().judge(U.given, c.nihss), by = {}, bad, good; M().ITEMS.forEach(function (i) { by[i.id] = i; });
    bad = j.items.filter(function (x) { return !x.ok; }); good = j.items.filter(function (x) { return x.ok; });
    function rows(list, title, cls) {
      return list.length ? '<tbody class="' + cls + '"><tr class="grp"><th colspan="3" scope="colgroup">' + ico(cls === "ok" ? "check" : "close") + h(title, { n: list.length }) + "</th></tr>" + list.map(function (x) { return '<tr><th scope="row">' + esc(I.t(by[x.id].name)) + (x.ok ? "" : "<span>" + x.truth + ": " + esc(I.t(by[x.id].lv[x.truth])) + "</span>") + '</th><td class="you">' + (x.given == null ? h(S.blank) : x.given) + "</td><td>" + x.truth + "</td></tr>"; }).join("") + "</tbody>" : "";
    }
    return '<div class="nl-one">' + head(h(S.resH)) + totals(j) + '<p class="ol-p">' + h(j.given === j.truth ? S.same : j.near ? S.near : S.far) + '</p><table class="ns-rows"><thead><tr><th scope="col">' + h(S.item) + '</th><th scope="col">' + h(S.yours) + '</th><th scope="col">' + h(S.truth) + "</th></tr></thead>" + rows(bad, S.lookAgain, "no") + rows(good, S.scoredOk, "ok") + "</table>" + goBtn("nsgo", "ct", S.toCt) + "</div>";
  }
  function totals(j) { return '<dl class="ns-tot"><div><dt>' + h(S.yours) + "</dt><dd>" + j.given + "</dd></div><div><dt>" + h(S.truth) + "</dt><dd>" + j.truth + "</dd></div></dl>"; }
  function stepHtml() {
    var st = c.steps[U.stepIdx], now = Date.now();
    return '<div class="nl-one"><dl class="ns-clock"><div><dt>' + h(S.teach) + '</dt><dd id="nsClock">' + mmss(now - U.t0) + "</dd></div><div><dt>" + h(S.thisOne) + '</dt><dd id="nsThis">' + mmss(U.stepMs != null ? U.stepMs : now - U.stepT0) + "</dd></div><div><dt>" + h(S.aim) + "</dt><dd>" + mmss((st.budgetSec || 60) * 1000) + '</dd></div></dl><p class="ns-kick">' + h(S.stepOf, { a: U.stepIdx + 1, n: c.steps.length }) + "</p>" + head(esc(I.t(st.prompt)), "ol-q") + optsHtml("nsstep", st.options, U.stepPick) + (U.stepPick != null ? goBtn("nsnextstep") : "") + "</div>";
  }
  function working(d) { // the per kg figure and the limit are read from the model's own answers, so they cannot differ from it
    var per = M().dose(d.drug, 40).mg / 40, cap = M().dose(d.drug, 250).mg;
    return s(S.work, { p: per, w: c.weightKg, x: Math.round(per * c.weightKg * 10 + 1e-6) / 10 }) + ". " + (d.capped ? s(S.cap, { c: cap }) + " " : "") + (d.rest > 0 ? s(S.split, { b: d.bolus, r: d.rest }) : s(S.single));
  }
  function doseHtml() {
    var d = M().dose(c.dose.drug, c.weightKg);
    return '<div class="nl-one"><p class="ns-kick">' + h(S.doseH) + "</p>" + head(h(S.doseQ, { d: c.dose.drug, n: c.weightKg }), "ol-q") + optsHtml("nsdose", doseOpts(d).map(function (o) { return { id: o.id, correct: o.correct, text: T(o.mg + " mg", o.mg + " mg") }; }), U.dosePick) + (U.dosePick != null ? '<p class="ol-p" role="status">' + h(U.doseOk ? S.doseOk : S.doseNo, { n: d.mg }) + " " + esc(working(d)) + "</p>" + goBtn("nsgo", "answer") : "") + "</div>";
  }
  function allOk(j) { return j.right >= 13 && U.ctOk && U.stepsOk && U.doseOk !== false; }
  function answerHtml() {
    var j = M().judge(U.given, c.nihss), good = allOk(j), nx = L.nextOf(D, c.id), d = c.dose && M().dose(c.dose.drug, c.weightKg);
    function tick(k, txt) { return '<li class="' + (k ? "ok" : "no") + '">' + ico(k ? "check" : "close") + "<span>" + txt + '<span class="sp-sr"> ' + h(k ? "right" : "notRight") + "</span></span></li>"; }
    return '<div class="nl-one">' + head(h(good ? S.rightAll : S.someWrong), "nl-res" + (good ? " ok" : "")) + totals(j) +
      '<ul class="nl-ticks">' + tick(j.right >= 13, h(S.tkScore, { a: j.right, n: 15 })) + tick(U.ctOk, h(S.tkCt)) + tick(U.stepsOk, h(S.tkSteps, { a: U.stepsRight, n: c.steps.length })) + (d ? tick(U.doseOk, h(S.tkDose) + ": " + d.mg + " mg") : "") + "</ul>" + (hasScan() ? sect(S.ctH) + reportHtml(true) : "") +
      sect(S.placeH) + '<p class="ns-place">' + esc(I.t(c.place)) + "</p>" + sect(S.whyH) + '<p class="ol-p">' + esc(I.t(c.why)) + "</p>" + sect(S.trapH) + '<p class="ol-p">' + esc(I.t(c.trap)) + "</p>" + sect(S.tkDose) + '<p class="ol-p">' + (d ? "<b>" + esc(d.drug) + " " + d.mg + " mg.</b> " + esc(working(d)) : h(S.noDose)) + "</p>" +
      '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="nscase" data-t="' + nx.id + '">' + h("next") + "</button>" : '<button type="button" class="sp-btn pri" data-act="nslist">' + h("allCases") + "</button>") + (c.lesson ? L.lessonBtn(c.lesson) : "") + '<button type="button" class="sp-btn sec" data-act="nscase" data-t="' + c.id + '">' + h("again") + "</button></div>" + L.sources(c.sources) + "</div>";
  }
  function hasScan() { return REAL.has({ lab: "stroke", id: c.id, tab: "ct" }); }
  // The real scan sits over the written report, which always stays.
  function reportHtml(done) {
    return REAL.html(sect(S.repH) + '<p class="ns-report">' + esc(I.t(c.ct.report)) + "</p>", { key: "stroke-ct", lab: "stroke", id: c.id, tab: "ct", side: c.side === "L" || c.side === "R" ? c.side : null, done: done, part: S.headP, word: S.repOnly, keep: true, wide: true });
  }
  function ctHtml() {
    return '<div class="nl-one">' + head(h(S.ctH)) + (hasScan() ? "" : '<p class="ol-p ns-scanline">' + h(S.scans) + "</p>") + reportHtml(U.ct != null) + '<h3 class="ol-q">' + esc(I.t(c.ct.q)) + "</h3>" + optsHtml("nsct", c.ct.options, U.ct) + (U.ct != null ? goBtn("nsgo", "steps") : "") + "</div>";
  }
  var HTML = { story: storyHtml, score: scoreHtml, result: resultHtml, ct: ctHtml, steps: stepHtml, dose: doseHtml, answer: answerHtml };
  function show(focus) {
    stopTick(); var key = [c.id, U.phase, U.idx, U.stepIdx].join(), sc = I.root().querySelector(".sp-scroll"), y = sc && key === shown ? sc.scrollTop : 0;
    L.screen({ view: "nsc", title: s(S.patient, { n: D.indexOf(c) + 1 }), sub: L.who(c), again: function () { show(); }, focus: focus || (key === shown ? null : "[data-focus]"), backLabel: s("allCases"), back: toList, leave: function () { stopTick(); PT.free(); }, cls: "ns-wrap", html: HTML[U.phase]() + lines() });
    shown = key; sc = I.root().querySelector(".sp-scroll"); if (sc) sc.scrollTop = y; // an answer keeps its place; a new step starts at the top
    if (U.phase === "score") { PT.mount(); startAnim(); } else PT.free(); if (U.phase === "score") return; if (U.phase === "steps") startClock();
  }
  function toList() { list('[data-act=nscase][data-t="' + c.id + '"]'); }
  function doseOpts(d) {
    var vals = [d.mg], alts = [Math.round(d.mg * 0.8 * 10) / 10, Math.round(d.mg * 1.2 * 10) / 10, d.capped ? Math.round((d.mg === 25 ? 30 : 100) * 10) / 10 : Math.round((d.mg + 5) * 10) / 10], i;
    for (i = 0; i < alts.length && vals.length < 4; i++) if (vals.indexOf(alts[i]) < 0) vals.push(alts[i]);
    vals.sort(function (a, b) { return a - b; });
    return vals.map(function (v, i) { return { id: "d" + i, mg: v, correct: v === d.mg }; });
  }
  function pick(opts, id) { return opts.filter(function (o) { return o.id === id; })[0].correct === true; }
  A.nslist = toList;
  A.nsreplay = function () { startAnim(); };
  A.nspick = function (b) { U.given[M().ITEMS[U.idx].id] = +b.getAttribute("data-v"); if (U.idx + 1 >= M().ITEMS.length) U.phase = "result"; else U.idx++; show(); };
  A.nsprev = function () { if (U.idx) U.idx--; show(); };
  A.nsgo = function (b) { U.phase = b.getAttribute("data-v"); if (U.phase === "steps") newStep(0); if (U.phase === "answer") finish(); show(); };
  function newStep(i) { U.stepIdx = i; U.stepPick = null; U.stepMs = null; U.stepT0 = Date.now(); }
  A.nsct = function (b) { if (U.ct != null) return; U.ct = b.getAttribute("data-o"); U.ctOk = pick(c.ct.options, U.ct); show("[data-act=nsgo]"); };
  A.nsstep = function (b) { if (U.stepPick != null) return; U.stepPick = b.getAttribute("data-o"); U.stepMs = Date.now() - U.stepT0; if (pick(c.steps[U.stepIdx].options, U.stepPick)) U.stepsRight++; else U.stepsOk = false; show("[data-act=nsnextstep]"); };
  A.nsnextstep = function () { newStep(U.stepIdx + 1); if (U.stepIdx >= c.steps.length) U.phase = c.dose ? "dose" : "answer"; if (U.phase === "answer") finish(); show(); };
  A.nsdose = function (b) { if (U.dosePick != null) return; U.dosePick = b.getAttribute("data-o"); U.doseOk = pick(doseOpts(M().dose(c.dose.drug, c.weightKg)), U.dosePick); show("[data-act=nsgo]"); };
  function finish() { if (U.recorded) return; U.recorded = true; L.record("stroke", c.id, allOk(M().judge(U.given, c.nihss))); }
  function open(id) { L.withData("nsl", s(S.title), ["stroke/cases.json"], function (d) { D = d.cases; if (!M()) return; REAL.load("real.json").then(function () { if (!host.isOpen()) return; if (typeof id === "string") start(id); else list(); }); }); }
  function list(focus) {
    stopTick(); U = null; shown = "";
    L.screen({ view: "nsl", title: s(S.title), again: list, back: function () { L.toLabs("stroke"); }, focus: typeof focus === "string" ? focus : null, html: '<p class="ol-lede">' + h(S.intro) + "</p>" + lines() + L.caseList("stroke", D, { act: "nscase", name: function (x) { return s(S.patient, { n: D.indexOf(x) + 1 }); }, line: function (x) { return L.who(x) + ". " + I.t(x.hook); } }) });
  }
  A.nscase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) {
    c = D.filter(function (x) { return x.id === id; })[0]; if (!c) return list();
    shown = ""; U = { phase: "story", idx: 0, given: {}, ct: null, ctOk: false, stepIdx: 0, stepPick: null, stepsOk: true, stepsRight: 0, dosePick: null, doseOk: null, t0: Date.now(), recorded: false };
    show();
  }
  L.add({ id: "stroke", title: S.title, line: S.line, count: 20, open: open, thumb: '<svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="24" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M36 20v16l11 7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>' });
})(typeof window !== "undefined" ? window : this);
