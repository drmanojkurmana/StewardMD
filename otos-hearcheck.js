/* Otós hearing check: a screening test of a real patient with the phone and headphones. ES5.
   AirPods and EarPods on an iPhone: pick the model, set the volume to half, test. The loudness comes from published tables.
   Anything else: one person with normal hearing takes the test first and sets zero, with at most one change of volume.
   Air conduction only. No name is asked for; a result lives on the screen until it is closed.
   Logic: otos-models/hearcheck.js. Off switch for this test alone: localStorage smd_otos_check = "0". */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs, D = G.document;
  if (!L || !L.audiogram) return;
  try { if (G.localStorage.getItem("smd_otos_check") === "0") return; } catch (e0) {}
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h, AG = L.audiogram, KEY = "smd_otos_phones";
  function C() { return G.OTOS_MODELS && G.OTOS_MODELS.hearcheck; }
  var S = {
    avgBest: T("Average 10 dB or better", "औसत 10 dB या बेहतर"), r4: T("Do Not Disturb on, Transparency off", "Do Not Disturb चालू, Transparency बंद"),
    rep: T("The repeat at 1000 Hz differed by more than 10 dB. Repeat the test.", "1000 Hz पर दोहराव में 10 dB से ज़्यादा फ़र्क़ आया। जाँच दोहराएँ।"),
    floor: T("10 dB is the softest tone played, so 10 means 10 or better. A small difference between two good ears can be missed.", "सबसे धीमी टोन 10 dB की है, इसलिए 10 का मतलब 10 या उससे बेहतर। दो अच्छे कानों का छोटा फ़र्क़ छूट सकता है।"),
    evenly: T("Hearing looks reduced by about the same amount in both ears. Before you accept this, check that the phone volume is still right, the room is quiet and both earbuds sit snugly. If not, repeat.", "दोनों कानों में सुनना लगभग बराबर कम दिख रहा है। इसे मानने से पहले देखें कि फ़ोन का वॉल्यूम अब भी सही है, कमरा शांत है और दोनों ईयरबड ठीक से लगे हैं। न हो तो दोहराएँ।"),
    again2: T("Repeat once", "एक बार दोहराएँ"),
    cannotT: T("These headphones cannot be used", "ये हेडफ़ोन काम नहीं कर सकते"),
    onceL: T("This volume does not suit these headphones. Set it as below and take the test once more. The volume will not change again.", "यह वॉल्यूम इन हेडफ़ोन के लिए ठीक नहीं है। नीचे जैसा करें और जाँच एक बार और दें। इसके बाद वॉल्यूम नहीं बदलेगा।"),
    once: T("Change the volume once", "वॉल्यूम एक बार बदलें"),
    leftN: T("About {m} minutes left", "लगभग {m} मिनट बाकी"),
    left1: T("About 1 minute left", "लगभग 1 मिनट बाकी"),
    earN: T("Ear {i} of 2", "कान {i}/2"),
    askP: T("Ask the person wearing the headphones.", "हेडफ़ोन पहने व्यक्ति से पूछें।"),
    setT: T("Other sound settings to turn off", "बाकी साउंड सेटिंग जो बंद रखें"),
    volAt: T("Phone volume at {n} presses", "फ़ोन का वॉल्यूम {n} स्टेप पर"),
    volHalf: T("Phone volume at half", "फ़ोन का वॉल्यूम आधा"),
    r2c: T("Listener wears them: L left, R right", "सुनने वाला पहने: L बाएँ, R दाएँ"),
    pick: T("Choose the headphones to start", "शुरू करने के लिए हेडफ़ोन चुनें"),
    notSure: T("Not sure which AirPods? On the iPhone open Settings, then Bluetooth, and tap the i beside their name.", "कौन से AirPods हैं, पता नहीं? iPhone में Settings, फिर Bluetooth खोलें और नाम के पास i दबाएँ।"),
    wire: T("EarPods (wired)", "EarPods (तार वाले)"),
    max: T("AirPods Max", "AirPods Max"),
    ap4: T("AirPods 4", "AirPods 4"),
    ap3: T("AirPods 3", "AirPods 3"),
    ap1: T("AirPods 1 or 2", "AirPods 1 या 2"),
    pro3: T("AirPods Pro 3", "AirPods Pro 3"),
    pro2: T("AirPods Pro 2", "AirPods Pro 2"),
    pro1: T("AirPods Pro 1", "AirPods Pro 1"),
    stopL: T("Do not test. Send to ENT or an emergency department now, to be seen within 24 hours.", "जाँच न करें। अभी ENT या इमरजेंसी विभाग भेजें, 24 घंटे के भीतर दिखाएँ।"),
    stopT: T("Hearing lost suddenly (over 3 days or less) in the past 30 days?", "पिछले 30 दिनों में अचानक (3 दिन या कम में) सुनना कम हुआ?"),
    title: T("Test a patient", "मरीज़ की जाँच"), line: T("Check hearing with AirPods or any headphones", "AirPods या किसी भी हेडफ़ोन से सुनने की जाँच"),
    lede: T("The patient taps when they hear a tone, and the app draws the audiogram. About 4 minutes for both ears.", "मरीज़ टोन सुनते ही टैप करता है और ऐप ऑडियोग्राम बनाता है। दोनों कानों के लिए लगभग 4 मिनट।"),
    first: T("Check the ear canal first", "पहले कान की नली देखें"),
    f1: T("With severe vertigo, double vision, slurred speech, or weakness of the face or a limb: think of a stroke and send to an emergency department at once.", "साथ में तेज़ चक्कर, दोहरा दिखना, अस्पष्ट बोली, या चेहरे या हाथ-पैर में कमज़ोरी हो: स्ट्रोक सोचें और तुरंत इमरजेंसी विभाग भेजें।"),
    f2: T("Pain, discharge, bleeding or something stuck in the ear: look in the ear first. Do not put an earbud in.", "दर्द, स्राव, खून या कान में कुछ फँसा हो: पहले कान देखें। ईयरबड न लगाएँ।"),
    f3: T("Wax filling the canal: clear it before the test.", "नली में मैल भरा हो: जाँच से पहले साफ़ करें।"),
    startWith: T("Start test", "जाँच शुरू करें"), setup: T("Set up these headphones", "ये हेडफ़ोन सेट करें"),
    setLine: T("Zero set by {n} listeners", "{n} लोगों से शून्य सेट"), setLine1: T("Zero set by 1 listener", "1 व्यक्ति से शून्य सेट"), remove: T("Remove", "हटाएँ"), addL: T("Add a listener", "एक और व्यक्ति जोड़ें"),
    hand: T("Enter results by hand", "नतीजे हाथ से भरें"), handLine: T("From Apple's Hearing Test or a paper audiogram", "Apple के Hearing Test या काग़ज़ के ऑडियोग्राम से"),
    apple: T("AirPods Pro 2 or later with an iPhone have Apple's own Hearing Test for adults (Settings, then the AirPods name). It is already calibrated, so use it if your phone offers it, then enter the numbers here.", "AirPods Pro 2 या नए और iPhone में वयस्कों के लिए Apple का अपना Hearing Test है (Settings, फिर AirPods का नाम)। वह पहले से कैलिब्रेटेड है, इसलिए फ़ोन में मिले तो वही करें और नंबर यहाँ भरें।"),
    limitsT: T("What this test cannot do", "यह जाँच क्या नहीं कर सकती"),
    limits: T("This is a screening test. It has not been checked against a clinic audiometer. For AirPods and EarPods the levels come from published loudness tables, not from your own pair, and are least certain for AirPods 1, 4 and Pro 3. One volume step off changes the result by about 4 dB. It tests air conduction only, so it cannot tell a middle ear problem from an inner ear one, and it cannot mask the other ear. Do not use it to fit a hearing aid, for a disability certificate or to rule out disease.", "यह स्क्रीनिंग जाँच है। इसे क्लिनिक के ऑडियोमीटर से मिलाकर नहीं परखा गया। AirPods और EarPods के स्तर प्रकाशित तालिकाओं से हैं, आपकी अपनी जोड़ी से नहीं, और AirPods 1, 4 और Pro 3 में सबसे कम पक्के हैं। वॉल्यूम एक स्टेप ग़लत हो तो नतीजा लगभग 4 dB बदलता है। यह केवल वायु चालन जाँचती है, इसलिए मध्य कान और भीतरी कान की समस्या में फ़र्क़ नहीं बता सकती, और दूसरे कान को मास्क नहीं कर सकती। इससे हियरिंग एड फ़िट न करें, विकलांगता प्रमाणपत्र न बनाएँ और बीमारी को नकारें नहीं।"),
    which: T("Which headphones?", "कौन से हेडफ़ोन?"), p1: T("AirPods Pro", "AirPods Pro"), p2: T("AirPods", "AirPods"), p3: T("Other earbuds", "दूसरे ईयरबड"), p4: T("Over-ear headphones", "कान ढकने वाले हेडफ़ोन"),
    whyZero: T("The app does not know how loud these are. Once only, someone with good hearing takes the test first (about 2 minutes). After that, test any number of patients.", "ऐप को इनकी आवाज़ का स्तर पता नहीं। केवल एक बार, अच्छा सुनने वाला कोई व्यक्ति पहले जाँच दे (लगभग 2 मिनट)। उसके बाद कितने भी मरीज़ जाँचें।"),
    who: T("First, a listener aged 18 to 35 with no ear problems takes the test: you, an intern or a nurse.", "पहले 18 से 35 साल का, कान की समस्या न रखने वाला कोई व्यक्ति जाँच दे: आप, इंटर्न या नर्स।"),
    ready: T("Get ready", "तैयारी"), r1: T("Quiet room, fan and AC off", "शांत कमरा, पंखा और AC बंद"),
    r2: T("Patient wears them: L left, R right", "मरीज़ पहने: L बाएँ, R दाएँ"),
    r3: T("AirPods: keep noise cancellation on where they have it. Turn off Transparency, Adaptive, Hearing Aid, Personalized Volume, Conversation Awareness, Spatial Audio, Headphone Accommodations and Reduce Loud Audio. Other headphones: turn off EQ and ambient sound.", "AirPods: नॉइज़ कैंसलेशन हो तो चालू रखें। Transparency, Adaptive, Hearing Aid, Personalized Volume, Conversation Awareness, Spatial Audio, Headphone Accommodations और Reduce Loud Audio बंद करें। दूसरे हेडफ़ोन: EQ और ambient sound बंद करें।"),
        soundCheck: T("Play a tone", "टोन बजाएँ"), where: T("Which ear hears the tone?", "टोन किस कान में सुनाई दे रही है?"), replay: T("Play again", "फिर बजाएँ"),
    R: T("Right", "दायाँ"), L: T("Left", "बायाँ"), both: T("Both", "दोनों"), nothing: T("Nothing heard", "कुछ नहीं सुना"),
    eSwap: T("The sides are swapped. Swap the earbuds, then play again.", "दोनों तरफ़ उल्टी हैं। बाएँ और दाएँ ईयरबड आपस में बदलें, फिर दोबारा बजाएँ।"), eBoth: T("One ear at a time should hear it. Turn off Mono Audio in the phone's Accessibility settings, then play again.", "एक बार में एक ही कान को सुनना चाहिए। फ़ोन की Accessibility सेटिंग में Mono Audio बंद करें, फिर बजाएँ।"), eNone: T("Check that the headphones are connected and the volume is right, then play again.", "देखें कि हेडफ़ोन जुड़े हैं और वॉल्यूम ठीक है, फिर दोबारा बजाएँ।"), skip: T("Skip", "छोड़ें"),
    give: T("Hand over the phone", "फ़ोन मरीज़ को दें"), say: T("Say this, then hand over the phone:", "यह कहें, फिर फ़ोन दें:"), script: T("You will hear soft tones. Tap the big circle every time you hear one, even if it is very faint. If you hear nothing, wait.", "आपको धीमे टोन सुनाई देंगे। हर बार सुनते ही बड़े गोले पर टैप करें, चाहे बहुत धीमा हो। कुछ न सुनाई दे तो रुकें।"),
    begin: T("Begin", "शुरू करें"),
    tap: T("Tap when you hear a tone", "टोन सुनते ही टैप करें"), faint: T("Even a very faint one", "बहुत धीमा हो तब भी"), pause: T("Pause", "रोकें"), resume: T("Continue", "जारी रखें"), paused: T("Paused", "रुका हुआ है"), stop: T("Stop the test", "जाँच बंद करें"), stopQ: T("Stop now and lose this test?", "अभी बंद करें? यह जाँच मिट जाएगी।"), keep: T("Keep going", "जारी रखें"),
    prog: T("{p}% done", "{p}% पूरा"), noAudio: T("The sound stopped. Close calls, alarms and other audio apps, check the headphones, then continue.", "आवाज़ रुक गई। कॉल, अलार्म और दूसरे ऑडियो ऐप बंद करें, हेडफ़ोन जाँचें, फिर जारी रखें।"),
    reach: T("With this setup the test goes up to {m} dB. A tone that needs more shows as not heard.", "इस सेटिंग में जाँच {m} dB तक जाती है। इससे तेज़ चाहिए तो टोन \"नहीं सुना\" दिखेगा।"), skipWhy: T("If the patient cannot hear this tone in one ear, choose Skip.", "मरीज़ को एक कान में यह टोन सुनाई न दे, तो छोड़ें चुनें।"), atL: T("At least this bad: these headphones could not go louder.", "कमी कम से कम इतनी है: ये हेडफ़ोन इससे तेज़ नहीं बजा सके।"),
    addNo: T("This person could not hear every tone, so they were not added. The setup you have is kept.", "इस व्यक्ति को हर टोन नहीं सुनाई दी, इसलिए इन्हें नहीं जोड़ा गया। आपकी पुरानी सेटिंग बनी है।"),
    cannot: T("The listener could not hear every tone, even after the volume change. Try another listener, a quieter room or other headphones.", "वॉल्यूम बदलने के बाद भी सुनने वाले को हर टोन नहीं सुनाई दी। दूसरा व्यक्ति, ज़्यादा शांत कमरा या दूसरे हेडफ़ोन आज़माएँ।"),
    badCal: T("The answers did not agree with each other, so zero was not set. Repeat in a quieter room.", "उत्तर आपस में मेल नहीं खाए, इसलिए शून्य सेट नहीं हुआ। ज़्यादा शांत कमरे में दोहराएँ।"), repeat: T("Repeat", "दोहराएँ"),
    zeroSet: T("Headphones are ready", "हेडफ़ोन तैयार हैं"), zeroLine: T("You can test patients with these headphones on this phone. One or two more listeners make it more accurate.", "अब इस फ़ोन पर इन हेडफ़ोन से मरीज़ों की जाँच कर सकते हैं। एक-दो और लोग जोड़ने से यह ज़्यादा सटीक होगा।"), testNow: T("Test a patient now", "अब मरीज़ की जाँच करें"),
    volN: T("Volume down to zero, then up {n} times. Leave it there.", "वॉल्यूम शून्य तक घटाएँ, फिर {n} बार बढ़ाएँ। उसे वहीं रहने दें।"),
    result: T("Result", "नतीजा"), rEar: T("Right ear", "दायाँ कान"), lEar: T("Left ear", "बायाँ कान"), avg: T("Average {d} dB", "औसत {d} dB"), avgMin: T("Average {d} dB or worse", "औसत {d} dB या उससे ख़राब"),
    normal: T("Hearing in the normal range", "सुनना सामान्य सीमा में"), mild: T("Mild loss", "हल्की कमी"), moderate: T("Moderate loss", "मध्यम कमी"), modsevere: T("Moderately severe loss", "मध्यम से गंभीर कमी"), severe: T("Severe loss", "गंभीर कमी"), profound: T("Profound loss", "अति गंभीर कमी"), complete: T("Complete loss", "पूरी कमी"),
    mNormal: T("Little or no trouble hearing speech.", "बातचीत सुनने में कोई ख़ास परेशानी नहीं।"), mMild: T("May miss words when there is noise around.", "आसपास शोर हो तो शब्द छूट सकते हैं।"), mModerate: T("May struggle with normal speech even in a quiet room.", "शांत कमरे में भी सामान्य बातचीत में दिक्कत हो सकती है।"), mModsevere: T("Needs a raised voice to follow speech.", "बात समझने के लिए ऊँची आवाज़ चाहिए।"), mSevere: T("Misses most speech. Even a raised voice may be hard.", "ज़्यादातर बातचीत नहीं सुनता। ऊँची आवाज़ भी मुश्किल हो सकती है।"), mProfound: T("Has great difficulty even with a raised voice.", "ऊँची आवाज़ भी बहुत मुश्किल से सुनता है।"), mComplete: T("Cannot hear speech, even a raised voice.", "ऊँची आवाज़ में भी बातचीत नहीं सुन सकता।"),
    high: T("Worse for high tones. Common with age, and with noise or ear-damaging medicines.", "ऊँचे सुरों में ज़्यादा कमी। उम्र, शोर या कान को नुकसान करने वाली दवाओं में आम।"), dip4: T("Dips at 4000 Hz and recovers. Ask about loud noise at work, music and firecrackers.", "4000 Hz पर गिरकर वापस सुधरता है। काम पर शोर, तेज़ संगीत और पटाखों के बारे में पूछें।"), low: T("Worse for low tones. Room noise can cause this. If it stays in a quiet room, look for middle ear disease or Meniere disease.", "निचले सुरों में ज़्यादा कमी। कमरे का शोर भी कारण हो सकता है। शांत कमरे में भी रहे, तो मध्य कान की बीमारी या मेनियर देखें।"), flat: T("Some tones are worse than the normal range.", "कुछ टोन सामान्य सीमा से ख़राब हैं।"),
    trust: T("Can you trust it?", "क्या यह भरोसेमंद है?"), good: T("{f} of {n} silent checks were tapped. The repeat at 1000 Hz was within {d} dB.", "{n} में से {f} खाली जाँचों पर टैप हुआ। 1000 Hz का दोहराव {d} dB के भीतर रहा।"),
    tapping: T("Taps came with no tone playing. Explain again: tap only when a tone is heard.", "टोन बजे बिना टैप हुए। फिर समझाएँ: टोन सुनाई दे तभी टैप करें।"),
    taps: T("The patient often tapped when no tone was played. Explain again and repeat.", "मरीज़ ने बिना टोन के कई बार टैप किया। फिर समझाकर दोहराएँ।"), early: T("Many taps came before the tone. Explain again and repeat.", "कई टैप टोन से पहले आए। फिर समझाकर दोहराएँ।"), unsure: T("Some answers kept changing, so those points are uncertain. Repeat the test.", "कुछ उत्तर बदलते रहे, इसलिए वे बिंदु पक्के नहीं हैं। जाँच दोहराएँ।"),
    next: T("What to do next", "आगे क्या करें"),
    n1: T("Look in both ears for wax, a hole in the eardrum or fluid.", "दोनों कानों में मैल, परदे में छेद या पानी देखें।"), n2: T("Repeat once A dead ear can make Rinne look like a middle ear loss, so read Weber with it.", "एक बार दोहराएँ बिल्कुल न सुनने वाला कान Rinne में मध्य कान की कमी जैसा दिख सकता है, इसलिए Weber साथ देखें।"),
    n3: T("Send for a full audiogram in a sound-treated room, with bone conduction and masking.", "साउंड-ट्रीटेड कमरे में बोन कंडक्शन और मास्किंग के साथ पूरा ऑडियोग्राम करवाएँ।"),
    nAsym: T("The two ears differ by 15 dB or more at neighbouring tones. Refer to ENT. If a full audiogram confirms an inner ear loss, an MRI is considered to look for a vestibular schwannoma.", "पास-पास के टोन पर दोनों कानों में 15 dB या ज़्यादा का फ़र्क़ है। ENT को भेजें। पूरे ऑडियोग्राम में भीतरी कान की कमी पक्की हो, तो वेस्टिबुलर श्वानोमा देखने के लिए MRI पर विचार किया जाता है।"),
    nCross: T("The {e} may be worse than it looks. The ears differ by 40 dB or more, so the better ear may have heard the tones.", "{e} की हालत दिखने से ख़राब हो सकती है। कानों में 40 dB या ज़्यादा का फ़र्क़ है, इसलिए टोन बेहतर कान ने सुने हो सकते हैं।"),
    nNormal: T("No loss was found on this screen. If the patient still has trouble hearing, ringing or one blocked ear, send for a full audiogram.", "इस स्क्रीनिंग में कमी नहीं मिली। फिर भी सुनने में दिक्कत, सीटी जैसी आवाज़ या एक कान बंद लगे, तो पूरा ऑडियोग्राम करवाएँ।"), high8: T("If the phone volume was above the set level, a loss can be missed. If in doubt, set it again and repeat.", "फ़ोन का वॉल्यूम तय स्तर से ऊपर था तो कमी छूट सकती है। शक हो तो वॉल्यूम फिर सेट करके दोहराएँ।"),
    copy: T("Copy result", "नतीजा कॉपी करें"), copied: T("Copied", "कॉपी हो गया"), noCopy: T("Could not copy", "कॉपी नहीं हो सका"), again: T("Test another patient", "दूसरे मरीज़ की जाँच करें"), notKept: T("This result is not saved. Copy it before you leave.", "यह नतीजा सेव नहीं होता। जाने से पहले कॉपी करें।"),
    head: T("Hearing screening (air conduction, phone and headphones, not calibrated to a clinic audiometer)", "सुनने की स्क्रीनिंग (वायु चालन, फ़ोन और हेडफ़ोन, क्लिनिक के ऑडियोमीटर से कैलिब्रेटेड नहीं)"), headHand: T("Audiogram entered by hand (air conduction)", "हाथ से भरा ऑडियोग्राम (वायु चालन)"),
    notHeard: T("not heard at {l} dB", "{l} dB पर नहीं सुना"), handHow: T("Choose the ear, then tap the chart where the point belongs. Or set it with the buttons.", "कान चुनें, फिर चार्ट पर सही जगह टैप करें। या बटनों से सेट करें।"), add: T("Plot {l} dB at {f} Hz", "{f} Hz पर {l} dB लिखें"), noHear: T("Not heard", "नहीं सुना"), see: T("See the result", "नतीजा देखें"), need4: T("Fill 500, 1000, 2000 and 4000 Hz for at least one ear.", "कम से कम एक कान के 500, 1000, 2000 और 4000 Hz भरें।"),
    down: T("5 dB quieter", "5 dB धीमा"), up: T("5 dB louder", "5 dB तेज़"), freq: T("Tone", "टोन"),
  };
  var SRC = ["British Society of Audiology, pure-tone audiometry, 2018, https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf",
    "WHO, World Report on Hearing, 2021, https://www.who.int/publications/i/item/world-report-on-hearing", "NICE NG98, Hearing loss in adults, https://www.nice.org.uk/guidance/ng98/chapter/Recommendations",
    "Masalski 2014, setting zero with a normal-hearing listener, https://doi.org/10.2196/jmir.2798", "Apple Inc., ResearchKit, headphone loudness tables, https://github.com/ResearchKit/ResearchKit", "Kruger 2026, accuracy of Apple's Hearing Test on AirPods Pro 2, https://doi.org/10.1002/ohn.70194"];
  var LO = [250, 500, 1000, 2000, 4000, 8000], HALF = 8;
  // The loudness tables hold for an iPhone or iPad only. AirPods on Android are set up like any other headphones.
  function ios() { try { return G.Capacitor.getPlatform() === "ios"; } catch (e) { return false; } }
  function kindsHere() { return ios() ? ["pro3", "pro2", "pro1", "max", "ap4", "ap3", "ap1", "wire", "p3", "p4"] : ["p1", "p2", "p3", "p4"]; }

  /* ---------- saved headphones: {k: kind, v: volume presses, z: [{f: dBFS}]} ---------- */
  function saved() { try { var a = JSON.parse(G.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return x && x.z && x.z.length && kindsHere().indexOf(x.k) >= 0; }) : []; } catch (e) { return []; } }
  function keepAll(a) { try { G.localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }

  // What is known about a pair: {v: volume presses, zero: {f: dBFS}, n: listeners, 0 for an Apple model}, or null.
  function pair(k) {
    var z = ios() && C().apple(k); if (z) return { v: HALF, zero: z, n: 0 };
    var p = saved().filter(function (x) { return x.k === k; })[0]; return p ? { v: p.v, zero: C().zero(p.z), n: p.z.length } : null;
  }

  /* ---------- sound ---------- */
  var AC = null;
  function audio() {
    // "playback" also sounds with the iPhone's silent switch on. sound.js may set "ambient", so it is set before every tone.
    try { if (G.navigator.audioSession && G.navigator.audioSession.type !== "playback") G.navigator.audioSession.type = "playback"; } catch (e) {}
    try { if (!AC) { AC = new (G.AudioContext || G.webkitAudioContext)(); AC.onstatechange = lost; } if (AC.state !== "running") AC.resume(); } catch (e2) { AC = null; }
    return AC;
  }
  // A call, an alarm or Siri can stop the sound in the middle. No tone then counts as "not heard": the test pauses.
  function sounding() { return !!AC && AC.state === "running"; }
  function lost() { if (st.view === "oct" && X && X.run && !X.paused && W && !sounding()) { X.tell = "noAudio"; pause(); } }
  function closeAudio() { if (AC) try { AC.onstatechange = null; AC.close(); } catch (e) {} AC = null; try { if (G.navigator.audioSession) G.navigator.audioSession.type = "auto"; } catch (e2) {} }
  // Three soft pulses in one ear (pulses are easier to tell from ringing in the ears). gain is linear, 0 to 0.71.
  var PULSE = 0.2, GAP = 0.08, LONG = 3 * PULSE + 2 * GAP;
  var live = null;
  function hush() { if (live) try { live.setTargetAtTime(0, AC.currentTime, 0.012); } catch (e) {} live = null; } // a tap or a pause ends the tone
  function tone(ear, f, gain) {
    var a = audio(); if (!a) return false;
    try {
      hush(); var out = a.createGain(), o = a.createOscillator(), g = a.createGain(), m = a.createChannelMerger(2), t = a.currentTime + 0.02, i, x;
      o.frequency.value = f; g.gain.setValueAtTime(0, t);
      for (i = 0; i < 3; i++) { x = t + i * (PULSE + GAP); g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(gain, x + 0.03); g.gain.setValueAtTime(gain, x + PULSE - 0.03); g.gain.linearRampToValueAtTime(0, x + PULSE); }
      o.connect(out); out.connect(g); live = out.gain; g.connect(m, 0, ear === "L" ? 0 : 1); m.connect(a.destination); o.start(t); o.stop(t + LONG + 0.05);
      return true;
    } catch (e) { return false; }
  }

  var X = null;   // the job in hand: {mode: "cal" | "test" | "hand", k, v, idx, step, ear, run, pts, ...}
  function wrap(view, title, html, back, again, focus, leave) { L.screen({ view: view, title: s(title), html: html, back: back, again: again, focus: focus, leave: leave, backLabel: s(S.title), cls: "oc" }); }
  function btn(act, label, pri, attrs) { return '<button type="button" class="sp-btn ' + (pri ? "pri" : "sec") + ' sp-wide" data-act="' + act + '"' + (attrs || "") + ">" + h(label) + "</button>"; }

  /* ---------- first screen ---------- */
  function home(focus) {
    halt(); X = null;
    var ks = kindsHere(), k = null; try { k = G.localStorage.getItem(KEY + "_last"); } catch (e) {} if (ks.indexOf(k) < 0) k = null;
    var p = k && pair(k), html = '<p class="ol-lede">' + h(S.lede) + '</p><div class="ol-warn"><p><b>' + h(S.stopT) + "</b> " + h(S.stopL) + "</p><p>" + h(S.f1) + '</p><details class="oc-more"><summary>' + h(S.first) + "</summary><ul><li>" + h(S.f2) + "</li><li>" + h(S.f3) + "</li></ul></details></div>";
    html += '<h2 class="sp-h2" id="ocWhich">' + h(S.which) + '</h2><div class="oc-kinds" role="group" aria-labelledby="ocWhich">' + ks.map(function (x) { return '<button type="button" class="oc-kind" data-act="ockind" data-v="' + x + '" aria-pressed="' + (x === k) + '">' + h(S[x]) + "</button>"; }).join("") + "</div>";
    if (ios()) html += '<p class="oc-note">' + h(S.notSure) + "</p>";
    html += '<div class="oc-go">' + (k && !p ? '<p class="oc-say">' + h(S.whyZero) + "</p>" + btn("ocnew", S.setup, true) : btn("octest", k ? S.startWith : S.pick, true, k ? "" : " disabled")) + "</div>";
    if (p && p.n) html += '<div class="oc-sub"><span>' + h(p.n === 1 ? S.setLine1 : S.setLine, { n: p.n }) + "</span>" + (p.n < 3 ? '<button type="button" class="sp-link" data-act="ocadd">' + h(S.addL) + "</button>" : "") + '<button type="button" class="sp-link" data-act="ocdel">' + h(S.remove) + "</button></div>";
    html += '<ul class="sp-rows oc-hand">' + I.row("ochand", "", I.tile("edit"), h(S.hand), h(S.handLine)) + "</ul>" + (ios() ? '<p class="oc-note">' + h(S.apple) + "</p>" : "") + '<div class="oc-lim"><b>' + h(S.limitsT) + "</b><p>" + h(S.limits) + "</p></div>" + L.sources(SRC);
    L.screen({ view: "occ", title: s(S.title), again: home, back: function () { L.toLabs("check"); }, focus: focus, html: html, cls: "oc" });
  }
  function last() { try { return G.localStorage.getItem(KEY + "_last"); } catch (e) { return null; } }
  A.ockind = function (b) { var k = b.getAttribute("data-v"); try { G.localStorage.setItem(KEY + "_last", k); } catch (e) {} home('[data-act=ockind][data-v="' + k + '"]'); };
  A.ocnew = function () { X = { mode: "cal", k: last(), v: HALF }; ready(); };
  A.ocadd = function () { var k = last(), p = pair(k); if (!p) return home(); X = { mode: "cal", k: k, v: p.v, add: true }; ready(); };
  A.octest = function () { var k = X && X.k || last(), p = pair(k); if (!p) return home(); X = { mode: "test", k: k, v: p.v, zero: p.zero }; ready(); };
  A.ocdel = function () { var k = last(); keepAll(saved().filter(function (x) { return x.k !== k; })); home("[data-act=ocnew]"); };
  function toHome() { home(); }

  /* ---------- getting ready ---------- */
  // The volume bar as the phone shows it, in 16 steps.
  function vol(n) { var i, o = ""; for (i = 1; i <= 16; i++) o += "<i" + (i <= n ? ' class="on"' : "") + "></i>"; return '<div class="oc-vol" aria-hidden="true">' + o + "</div>"; }
  function volStep() { return "<b>" + h(X.v === HALF ? S.volHalf : S.volAt, { n: X.v }) + "</b>" + vol(X.v) + "<span>" + h(S.volN, { n: X.v }) + "</span>"; }
  // Sound is opened here so that the volume buttons move the media volume, not the ringer.
  function ready(focus) {
    audio();
    wrap("ocr", S.ready, (X.mode === "cal" ? '<p class="ol-lede">' + h(S.who) + "</p>" : "") + '<ol class="oc-steps"><li><div><b>' + h(S.r1) + "</b></div></li><li><div><b>" + h(X.mode === "cal" ? S.r2c : S.r2) + "</b></div></li><li><div>" + volStep() + "</div></li><li><div><b>" + h(S.r4) + "</b></div></li></ol>" + btn("ocside", S.soundCheck, true) +
      '<details class="oc-more"><summary>' + h(S.setT) + "</summary><p>" + h(S.r3) + "</p></details>", toHome, ready, focus);
  }
  A.ocside = function () { X.side = 0; X.err = null; side(); ping(); };
  // A new audio context starts a moment after it is asked to, so the tone waits for it.
  function ping() {
    var e = X.side === 0 ? "R" : "L", a = audio(), n = 0;
    (function go() { if (st.view !== "ocd") return; if (a && a.state === "running" && tone(e, 1000, X.zero ? C().gain(X.zero, 1000, 45) : 0.02)) return; if (a && n++ < 20) return G.setTimeout(go, 100); X.err = "noAudio"; side(); })();
  }
  function side(focus) {
    function b(v, l, c) { return '<button type="button" class="' + c + '" data-act="ocwhere" data-v="' + v + '">' + h(l) + "</button>"; }
    var skip = X.err === "eNone" && X.mode === "test";
    wrap("ocd", S.where, '<p class="ol-lede">' + h(S.askP) + '</p><div class="oc-side">' + b("L", S.L, "oc-ear l") + b("R", S.R, "oc-ear r") + b("both", S.both, "oc-kind") + b("none", S.nothing, "oc-kind") + '</div><p class="oc-err" role="status">' + (X.err ? h(S[X.err]) + (skip ? " " + h(S.skipWhy) : "") : "") + "</p>" + btn("ocping", S.replay) + (skip ? btn("ocskip", S.skip) : ""), function () { ready(); }, side, focus || "[data-act=ocping]");
  }
  A.ocping = function () { X.err = null; side(); ping(); };
  A.ocskip = function () { sideOk(); };
  function sideOk() { X.err = null; if (X.side === 0) { X.side = 1; side(); G.setTimeout(function () { if (st.view === "ocd") ping(); }, 500); } else give(); }
  A.ocwhere = function (b) { var v = b.getAttribute("data-v"), want = X.side === 0 ? "R" : "L"; if (v === want) return sideOk(); X.err = v === "both" ? "eBoth" : v === "none" ? "eNone" : "eSwap"; side(); };
  function give(focus) {
    wrap("ocg", S.give, '<p class="ol-lede">' + h(S.say) + '</p><blockquote class="oc-script">' + h(S.script) + "</blockquote>" + btn("ocbegin", S.begin, true), function () { ready(); }, give, focus || "[data-act=ocbegin]");
  }

  /* ---------- the test itself ---------- */
  var tm = null, lock = null, W = null; // timer, screen wake lock, and what is being waited for: {phase: "gap" | "tone", at}
  function halt() { G.clearTimeout(tm); tm = null; W = null; if (lock) try { lock.release(); } catch (e) {} lock = null; closeAudio(); }
  function later(f, ms) { G.clearTimeout(tm); tm = G.setTimeout(f, ms); }
  function speed() { return G.SMD_OTOS_FAST || 1; } // the browser test shortens the waits
  A.ocbegin = function () {
    var c = C(); X.max = X.mode === "cal" ? null : c.limits(X.zero);
    X.run = c.session(X.mode === "cal" ? { ears: ["R"], min: c.CAL.min, max: c.CAL.max, start: c.CAL.start, mean: c.CAL.mean } : { ears: ["R", "L"], min: c.FLOOR, start: 40, mean: 30, max: X.max });
    X.paused = false; X.ask = false; X.row = 0; X.tell = null; if (!audio()) { X.err = "noAudio"; return side(); }
    try { if (G.navigator.wakeLock) G.navigator.wakeLock.request("screen").then(function (l) { if (st.view === "oct") lock = l; else l.release(); }, function () {}); } catch (e) {}
    pad(); gap(1500);
  };
  function pct() { return Math.round(100 * C().progress(X.run)); }
  function left() { var q = C().next(X.run), m = C().minutes(X.run); return (X.mode === "test" && q ? s(S.earN, { i: q.ear === "R" ? 1 : 2 }) + ". " : "") + s(m === 1 ? S.left1 : S.leftN, { m: m }); }
  function pad() {
    var p = pct();
    wrap("oct", X.mode === "cal" ? S.setup : S.title, '<div class="oc-run"><div class="oh-bar" id="ocBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '" aria-label="' + h(S.prog, { p: p }) + '"><i style="width:' + p + '%"></i></div><p class="oc-left" id="ocLeft">' + esc(left()) + "</p>" +
      (X.paused ? '<p class="oc-paused">' + h(X.ask ? S.stopQ : S.paused) + "</p>" + (X.tell ? '<p class="ol-lede" role="status">' + h(S[X.tell]) + "</p>" : "") + btn("ocresume", X.ask ? S.keep : S.resume, true) + btn("ocstop", S.stop) :
        '<button type="button" class="oc-pad" data-act="octap"><b>' + h(S.tap) + "</b><span>" + h(S.faint) + '</span></button><button type="button" class="sp-btn sec oc-pause" data-act="ocpause">' + h(S.pause) + "</button>") + "</div>",
      function () { X.ask = true; pause(); }, pad, X.paused ? "[data-act=ocresume]" : "[data-act=octap]", function () { halt(); });
  }
  function gap(ms) { W = { phase: "gap" }; later(present, (ms || 900 + Math.random() * 1000) / speed()); }
  function present() {
    var t = C().next(X.run); if (!t) return over();
    var g = X.mode === "cal" ? Math.pow(10, t.level / 20) : C().gain(X.zero, t.f, t.level);
    audio(); if (!sounding() || !t.silent && !tone(t.ear, t.f, g)) { halt(); X.tell = "noAudio"; return pause(); }
    W = { phase: "tone", at: Date.now() };
    later(function () { if (sounding()) got(false); else { X.tell = "noAudio"; pause(); } }, (LONG * 1000 + 900) / speed());
  }
  function got(heard) {
    W = null; X.row = 0; if (heard) hush(); C().reply(X.run, heard);
    var b = D.getElementById("ocBar"), p = pct(); if (b) { b.setAttribute("aria-valuenow", p); b.setAttribute("aria-label", s(S.prog, { p: p })); b.firstChild.style.width = p + "%"; }
    if (!C().next(X.run)) return over();
    b = D.getElementById("ocLeft"); if (b && b.textContent !== left()) b.textContent = left();
    gap();
  }
  A.octap = function (b) {
    b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit");
    if (!W) return;
    if (W.phase === "tone" && Date.now() - W.at > 120 / speed()) got(true);
    else if (W.phase === "gap") { X.run.early++; if (++X.row >= 5) { X.row = 0; X.ask = false; X.tell = "tapping"; return pause(); } gap(); } // a tap before any tone: wait again; five in a row: explain again
  };
  function pause() { hush(); G.clearTimeout(tm); W = null; X.paused = true; pad(); }
  A.ocpause = function () { X.ask = false; pause(); };
  A.ocresume = function () { X.paused = false; X.ask = false; X.tell = null; audio(); pad(); gap(1500); };
  A.ocstop = function () { home(); };
  D.addEventListener("visibilitychange", function () { if (D.visibilityState === "hidden" && st.view === "oct" && X && X.run && !X.paused) pause(); });
  try { G.navigator.mediaDevices.addEventListener("devicechange", function () { if (st.view === "oct" && X && X.run && !X.paused) pause(); }); } catch (e1) {}
  function over() {
    var c = C(), r = X.run; halt(); I.haptic("success");
    if (X.mode === "test") { X.pts = r.points; X.bad = c.reliable(r); return result(); }
    var p = {}, k; c.TONES.forEach(function (f) { p[f] = r.points["R:" + f]; }); k = c.calCheck(p);
    // One volume change at the most, and none for an added listener. After it, any level is taken as long as every tone was heard.
    X.calErr = null;
    if (k !== "ok" && !X.add && !X.moved) { X.moved = true; X.calErr = "once"; X.v = c.presses(p, X.v); }
    else if (k === "quiet") X.calErr = X.add ? "addNo" : "cannot";
    else if (!X.redone && c.reliable(r).length) { X.redone = true; X.calErr = "badCal"; }
    if (!X.calErr) { var a = saved(), q = a.filter(function (x) { return x.k === X.k; })[0]; if (X.add && q) q.z.push(p); else { a = a.filter(function (x) { return x.k !== X.k; }); a.unshift({ k: X.k, v: X.v, z: [p] }); } keepAll(a); }
    calDone();
  }
  function calDone(focus) {
    var e = X.calErr, html; if (e === "once") audio();
    if (!e) html = '<p class="ol-lede">' + h(S.zeroLine) + '</p><p class="oc-note">' + h(S.reach, { m: reach() }) + "</p>" + btn("octest", S.testNow, true) + btn("ocadd", S.addL);
    else html = '<p class="ol-lede">' + h(e === "once" ? S.onceL : S[e]) + "</p>" + (e === "once" ? '<div class="oc-one">' + volStep() + "</div>" : "") + (e === "once" ? btn("ocagain", S.repeat, true) : e === "badCal" ? btn("ocagain", S.again2, true) : btn("ochome", S.which, true));
    wrap("occd", !e ? S.zeroSet : e === "once" ? S.once : e === "cannot" ? S.cannotT : S.repeat, html, toHome, calDone, focus);
  }
  function reach() { var m = C().limits(pair(X.k).zero); return Math.min(m[500], m[1000], m[2000], m[4000]); }
  A.ocagain = function () { give(); };
  A.ochome = toHome;

  /* ---------- result ---------- */
  function points() { var o = {}; Object.keys(X.pts).forEach(function (k) { var q = k.split(":"), v = X.pts[k]; o[q[0] + ":ac:" + q[1]] = { level: v, masked: false, at: v == null ? top(+q[1]) : null }; }); return o; }
  function top(f) { return X.max ? X.max[f] : G.OTOS_MODELS.hearing.AC_MAX[f]; }
  function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function lines(e) { return LO.filter(function (f) { return X.pts[e + ":" + f] !== undefined; }).map(function (f) { var v = X.pts[e + ":" + f]; return f + " Hz: " + (v == null ? s(S.notHeard, { l: top(f) }) : v + " dB"); }); }
  // A volume set too low raises both ears alike.
  function even(r) { return X.mode === "test" && r.ears.R && r.ears.L && Math.min(r.ears.R.avg, r.ears.L.avg) >= 20 && Math.abs(r.ears.R.avg - r.ears.L.avg) <= 10; }
  function advice(r) {
    var a = []; ["R", "L"].forEach(function (e) { if (r.cross.some(function (x) { return x.ear === e; })) a.push(s(S.nCross, { e: s(e === "R" ? S.rEar : S.lEar).toLowerCase() })); });
    if (even(r)) a.unshift(s(S.evenly));
    if (r.asym) a.push(s(S.nAsym)); if (r.loss) a.push(s(S.n1), s(S.n2), s(S.n3)); else { a.push(s(S.nNormal)); if (X.mode === "test") a.push(s(S.high8)); } return a.map(cap);
  }
  function avg(r) { return s(r.atLeast ? S.avgMin : X.mode === "test" && r.avg === C().FLOOR ? S.avgBest : S.avg, { d: Math.round(r.avg) }); }
  function earText(e, r) { return s(S[r.grade]) + ". " + avg(r) + "."; }
  function result(focus) {
    var r = C().read(X.pts, X.max || G.OTOS_MODELS.hearing.AC_MAX), bad = X.bad || [], ears = ["R", "L"].filter(function (e) { return r.ears[e]; });
    var html = '<div class="oh-lab"><div class="oh-paper">' + AG.chart(points(), null, ["R", "L"].map(function (e) { return s(S[e === "R" ? "rEar" : "lEar"]) + " " + lines(e).join(", "); }).join(". ")) + "</div><div>" +
      (bad.length ? '<div class="ol-warn" role="status">' + bad.map(function (k) { return "<p>" + h(S[k === "repeat" ? "rep" : k]) + "</p>"; }).join("") + "</div>" : "") +
      '<div class="oc-ears">' + ears.map(function (e) { var q = r.ears[e]; return '<section class="ear-' + e + '"><h2 class="sp-h2">' + h(S[e === "R" ? "rEar" : "lEar"]) + '</h2><p class="oc-grade">' + h(S[q.grade]) + "</p><p>" + esc(avg(q)) + ". " + h(q.atLeast ? S.atL : S["m" + cap(q.grade)]) + (q.shape ? " " + h(S[q.shape]) : "") + "</p></section>"; }).join("") + "</div></div></div>" +
      '<h2 class="sp-h2">' + h(S.next) + '</h2><ul class="oc-next">' + advice(r).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" +
      (X.mode === "test" ? (bad.length ? "" : '<h2 class="sp-h2">' + h(S.trust) + '</h2><p class="oc-note">' + h(S.good, { f: X.run.falseTaps, n: X.run.silent, d: Math.max(5, X.run.repeat.R) }) + "</p>") + '<p class="oc-note">' + h(S.floor) + "</p>" : "") +
      '<p class="oc-note"><b>' + h(S.notKept) + '</b></p><div class="ol-btns"><button type="button" class="sp-btn pri" data-act="occopy">' + h(S.copy) + "</button>" + (X.mode === "test" ? '<button type="button" class="sp-btn sec" data-act="octest">' + h(S.again) + "</button>" : "") + '</div><p class="oc-err" id="ocCopied" role="status"></p>' + AG.legend(false) + '<div class="oc-lim"><b>' + h(S.limitsT) + "</b><p>" + h(S.limits) + "</p></div>" + L.sources(SRC);
    wrap("oco", S.result, html, X.mode === "hand" ? function () { hand(); } : toHome, result, focus || "[data-act=occopy]");
  }
  A.occopy = function () {
    var r = C().read(X.pts, X.max || G.OTOS_MODELS.hearing.AC_MAX), out = [s(X.mode === "hand" ? S.headHand : S.head)];
    ["R", "L"].forEach(function (e) { if (lines(e).length) out.push(s(S[e === "R" ? "rEar" : "lEar"]) + ": " + (r.ears[e] ? earText(e, r.ears[e]) + " " : "") + lines(e).join(", ")); });
    (X.bad || []).forEach(function (k) { out.push(s(S[k === "repeat" ? "rep" : k])); }); out = out.concat(advice(r)).join("\n");
    var ta = D.createElement("textarea"), ok = false, el = D.getElementById("ocCopied"); ta.value = out; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-999px;top:0"; I.root().appendChild(ta);
    ta.select(); try { ok = D.execCommand("copy"); } catch (e) {} ta.parentNode.removeChild(ta);
    function done(k) { if (el) el.textContent = s(k ? S.copied : S.noCopy); }
    if (ok) done(true); else if (G.navigator.clipboard) G.navigator.clipboard.writeText(out).then(function () { done(true); }, function () { done(false); }); else done(false);
  };

  /* ---------- by hand ---------- */
  A.ochand = function () { X = { mode: "hand", pts: {}, e: "R", f: 1000, level: 20, max: null }; hand(); };
  function hand(focus) {
    var m = G.OTOS_MODELS.hearing.AC_MAX, can = ["R", "L"].some(function (e) { return [500, 1000, 2000, 4000].every(function (f) { return X.pts[e + ":" + f] !== undefined; }); });
    function step(v, lab, txt, dis) { return '<button type="button" class="oh-step" data-act="ochl" data-v="' + v + '" aria-label="' + h(lab) + '"' + (dis ? " disabled" : "") + ">" + txt + "</button>"; }
    var html = '<p class="ol-lede">' + h(S.handHow) + '</p><div class="oh-lab"><div class="oh-paper">' + AG.chart(points(), { f: X.f, level: X.level }, ["R", "L"].map(function (e) { return s(S[e === "R" ? "rEar" : "lEar"]) + " " + lines(e).join(", "); }).join(". "), "ochtap") + '</div><div class="oh-panel">' + L.seg("oche", [["R", s(S.rEar)], ["L", s(S.lEar)]], X.e, s(S.rEar) + ", " + s(S.lEar)) +
      '<div class="oh-freq" role="group" aria-label="' + h(S.freq) + '">' + LO.map(function (f) { return '<button type="button" data-act="ochf" data-v="' + f + '" aria-pressed="' + (f === X.f) + '">' + (f >= 1000 ? f / 1000 + "k" : f) + "</button>"; }).join("") + '</div><div class="oh-dial oc-dial">' + step(-5, S.down, "&minus;5", X.level <= -10) + "<output><b>" + X.level + "</b> dB</output>" + step(5, S.up, "+5", X.level >= m[X.f]) + '</div><div class="oh-acts"><button type="button" class="sp-btn sec" data-act="ochput">' + h(S.add, { l: X.level, f: X.f }) + '</button><button type="button" class="sp-btn sec" data-act="ochno">' + h(S.noHear) + "</button></div>" +
      '<button type="button" class="sp-btn pri sp-wide oc-see" data-act="ochsee"' + (can ? "" : " disabled") + ">" + h(S.see) + "</button>" + (can ? "" : '<p class="oc-note">' + h(S.need4) + "</p>") + "</div></div>" + AG.legend(false);
    wrap("och", S.hand, html, toHome, hand, focus);
  }
  function put(v) { X.pts[X.e + ":" + X.f] = v; I.haptic("light"); var i; for (i = 1; i <= 6; i++) { var f = LO[(LO.indexOf(X.f) + i) % 6]; if (X.pts[X.e + ":" + f] === undefined) { X.f = f; break; } } X.level = Math.min(X.level, G.OTOS_MODELS.hearing.AC_MAX[X.f]); }
  A.oche = function (b) { X.e = b.getAttribute("data-v"); hand('[data-act=oche][data-v="' + X.e + '"]'); };
  A.ochf = function (b) { X.f = +b.getAttribute("data-v"); X.level = Math.min(X.level, G.OTOS_MODELS.hearing.AC_MAX[X.f]); hand('[data-act=ochf][data-v="' + X.f + '"]'); };
  A.ochl = function (b) { var d = +b.getAttribute("data-v"); X.level = Math.max(-10, Math.min(G.OTOS_MODELS.hearing.AC_MAX[X.f], X.level + d)); hand('[data-act=ochl][data-v="' + d + '"]'); };
  A.ochput = function () { put(X.level); hand("[data-act=ochput]"); };
  A.ochno = function () { put(null); hand("[data-act=ochno]"); };
  A.ochtap = function (b, e) { var p = AG.pick(b, e, LO, G.OTOS_MODELS.hearing.AC_MAX); if (!p) return; X.f = p.f; X.level = p.level; put(p.level); hand(); };
  A.ochsee = function () { X.bad = []; result(); };

  L.check = { title: S.title, line: S.line, open: function () { home(); } };
  host._check = { home: home, tone: tone, job: function () { return X; } };
})(typeof window !== "undefined" ? window : this);
