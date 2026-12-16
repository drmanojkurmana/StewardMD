(function (G) {
  "use strict";
  var SMD = (G.SMD = G.SMD || {});

  var UNIVERSITIES = [
    { id: "nbems", shortName: "NBEMS New Delhi", name: "National Board of Examinations in Medical Sciences", cityState: "New Delhi", registrarAddress: "The Executive Director, National Board of Examinations in Medical Sciences (NBEMS), Medical Enclave, Ansari Nagar, New Delhi - 110029", defaultDegree: "Diplomate of National Board (DNB)", defaultCoverStyle: "nbems_dual", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 2.0, logoPath: "" },
    { id: "ruhs", shortName: "RUHS Jaipur", name: "Rajasthan University of Health Sciences", cityState: "Jaipur, Rajasthan", registrarAddress: "The Registrar, Rajasthan University of Health Sciences (RUHS), Kumbha Marg, Sector-18, Pratap Nagar, Jaipur - 302033", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "ntruhs", shortName: "Dr. NTRUHS Vijayawada", name: "Dr. N.T.R. University of Health Sciences", cityState: "Vijayawada, Andhra Pradesh", registrarAddress: "The Registrar, Dr. N.T.R. University of Health Sciences, Vijayawada - 520008, Andhra Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "knruhs", shortName: "KNRUHS Warangal", name: "Kaloji Narayana Rao University of Health Sciences", cityState: "Warangal, Telangana", registrarAddress: "The Registrar, Kaloji Narayana Rao University of Health Sciences, Nizampura, Warangal - 506007, Telangana", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "rguhs", shortName: "RGUHS Bengaluru", name: "Rajiv Gandhi University of Health Sciences", cityState: "Bengaluru, Karnataka", registrarAddress: "The Registrar, Rajiv Gandhi University of Health Sciences, 4th 'T' Block, Jayanagar, Bengaluru - 560041, Karnataka", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "muhs", shortName: "MUHS Nashik", name: "Maharashtra University of Health Sciences", cityState: "Nashik, Maharashtra", registrarAddress: "The Registrar, Maharashtra University of Health Sciences, Dindori Road, Mhasrul, Nashik - 422004, Maharashtra", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "tnmgrmu", shortName: "TNMGRMU Chennai", name: "The Tamil Nadu Dr. M.G.R. Medical University", cityState: "Chennai, Tamil Nadu", registrarAddress: "The Registrar, The Tamil Nadu Dr. M.G.R. Medical University, No. 69, Anna Salai, Guindy, Chennai - 600032", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "kuhs", shortName: "KUHS Thrissur", name: "Kerala University of Health Sciences", cityState: "Thrissur, Kerala", registrarAddress: "The Registrar, Kerala University of Health Sciences, Medical College P.O., Thrissur - 680596, Kerala", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "bfuhs", shortName: "BFUHS Faridkot", name: "Baba Farid University of Health Sciences", cityState: "Faridkot, Punjab", registrarAddress: "The Registrar, Baba Farid University of Health Sciences, Sadiq Road, Faridkot - 151203, Punjab", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "wbuhs", shortName: "WBUHS Kolkata", name: "The West Bengal University of Health Sciences", cityState: "Kolkata, West Bengal", registrarAddress: "The Registrar, The West Bengal University of Health Sciences, DD-36, Sector-I, Salt Lake, Kolkata - 700064", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "abvmu", shortName: "ABVMU Lucknow", name: "Atal Bihari Vajpayee Medical University", cityState: "Lucknow, Uttar Pradesh", registrarAddress: "The Registrar, Atal Bihari Vajpayee Medical University, C.G. City, Sultanpur Road, Lucknow - 226002, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "kgmu", shortName: "KGMU Lucknow", name: "King George's Medical University", cityState: "Lucknow, Uttar Pradesh", registrarAddress: "The Registrar, King George's Medical University, Shah Mina Road, Chowk, Lucknow - 226003, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "mpmsu", shortName: "MPMSU Jabalpur", name: "Madhya Pradesh Medical Science University", cityState: "Jabalpur, Madhya Pradesh", registrarAddress: "The Registrar, Madhya Pradesh Medical Science University, Medical College Campus, Jabalpur - 482003, Madhya Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "uhsr", shortName: "UHSR Rohtak", name: "Pandit Bhagwat Dayal Sharma University of Health Sciences", cityState: "Rohtak, Haryana", registrarAddress: "The Registrar, Pt. B.D. Sharma University of Health Sciences, Rohtak - 124001, Haryana", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "pu_gmch", shortName: "Panjab University / GMCH", name: "Panjab University (GMCH Chandigarh)", cityState: "Chandigarh", registrarAddress: "The Registrar, Panjab University, Sector-14, Chandigarh - 160014", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "du_fms", shortName: "Univ. of Delhi (FMS)", name: "Faculty of Medical Sciences, University of Delhi", cityState: "New Delhi", registrarAddress: "The Deputy Registrar, Faculty of Medical Sciences, University of Delhi, Delhi - 110007", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "aiims", shortName: "AIIMS", name: "All India Institute of Medical Sciences", cityState: "New Delhi", registrarAddress: "The Registrar (Academic), All India Institute of Medical Sciences, Ansari Nagar, New Delhi - 110029", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "pgimer", shortName: "PGIMER Chandigarh", name: "Postgraduate Institute of Medical Education and Research", cityState: "Chandigarh", registrarAddress: "The Registrar, Postgraduate Institute of Medical Education and Research, Sector-12, Chandigarh - 160012", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "jipmer", shortName: "JIPMER Puducherry", name: "Jawaharlal Institute of Postgraduate Medical Education and Research", cityState: "Puducherry", registrarAddress: "The Dean (Academic), JIPMER, Dhanvantri Nagar, Puducherry - 605006", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "bhu_ims", shortName: "IMS-BHU Varanasi", name: "Institute of Medical Sciences, Banaras Hindu University", cityState: "Varanasi, Uttar Pradesh", registrarAddress: "The Controller of Examinations, Banaras Hindu University, Varanasi - 221005, Uttar Pradesh", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "guj_univ", shortName: "Gujarat University", name: "Gujarat University", cityState: "Ahmedabad, Gujarat", registrarAddress: "The Registrar, Gujarat University, Navrangpura, Ahmedabad - 380009, Gujarat", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "ouhs", shortName: "OUHS Odisha", name: "Odisha University of Health Sciences", cityState: "Bhubaneswar, Odisha", registrarAddress: "The Registrar, Odisha University of Health Sciences, Bhubaneswar - 751001, Odisha", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "buhs_bihar", shortName: "BUHS Patna", name: "Bihar University of Health Sciences", cityState: "Patna, Bihar", registrarAddress: "The Registrar, Bihar University of Health Sciences, Mithapur, Patna - 800001, Bihar", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "ssuhs", shortName: "SSUHS Guwahati", name: "Srimanta Sankardeva University of Health Sciences", cityState: "Guwahati, Assam", registrarAddress: "The Registrar, Srimanta Sankardeva University of Health Sciences, Bhangagarh, Guwahati - 781032", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "hnbumu", shortName: "HNBUMU Dehradun", name: "Hemwati Nandan Bahuguna Uttarakhand Medical Education University", cityState: "Dehradun, Uttarakhand", registrarAddress: "The Registrar, HNB Uttarakhand Medical Education University, Dehradun - 248001", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "amru", shortName: "AMRU Himachal Pradesh", name: "Atal Medical and Research University", cityState: "Mandi, Himachal Pradesh", registrarAddress: "The Registrar, Atal Medical and Research University, Nerchowk, Mandi - 175008", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "single_crest", defaultDoubleBorder: false, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" },
    { id: "custom", shortName: "Other / Custom University", name: "", cityState: "", registrarAddress: "", defaultDegree: "Doctor of Medicine (M.D.)", defaultCoverStyle: "dual_logo_bordered", defaultDoubleBorder: true, defaultFont: "times", defaultSpacing: 1.5, logoPath: "" }
  ];

  var COVER_STYLES = [
    { id: "dual_logo_bordered", label: "University + College Logos (Bordered)", hint: "Top university emblem, double border, bottom hospital seal (Dr. NTRUHS / RGUHS / MUHS style)" },
    { id: "nbems_dual", label: "NBEMS / DNB Dual-Logo Cover", hint: "NBEMS New Delhi crest + hospital logo with Provisional Reg. No. and Guide block" },
    { id: "single_crest", label: "Single University Crest Centered", hint: "Clean classic Times New Roman centered page with university emblem (RUHS / AIIMS / Panjab style)" },
    { id: "modern_card", label: "StewardMD Modern Summary Cover", hint: "Clean ResearchMD banner header with key-value metadata table and TOC" }
  ];

  var PAPER_FORMATS = [
    { id: "university_official", label: "University Official Guideline Preset (Auto Margins, Font & Spacing)" },
    { id: "university_tnr_15", label: "Indian University Standard (Times New Roman, 1.5 spacing)" },
    { id: "nbe_double", label: "NBEMS / DNB Standard (Times New Roman, Double spacing, 1.5 in left margin)" },
    { id: "modern_compact", label: "StewardMD Clean Report (Sans-serif compact)" }
  ];

  var VERNACULAR_LANGUAGES = [
    "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Gujarati",
    "Bengali", "Punjabi", "Odia", "Urdu", "Assamese"
  ];

  var registryCache = null;
  var regulatoryCache = null;

  function syncUniversities() {
    if (registryCache) return registryCache;
    if (typeof require === "function") {
      try {
        var data = require("./data/indian-medical-universities.json");
        if (data && Array.isArray(data.universities) && data.universities.length) {
          registryCache = data.universities;
          if (data.regulatoryBaselines) regulatoryCache = data.regulatoryBaselines;
          return registryCache;
        }
      } catch (e) {}
    }
    return null;
  }

  function listUniversities() {
    return syncUniversities() || UNIVERSITIES;
  }

  function getRegulatoryBaseline(id) {
    syncUniversities();
    if (!regulatoryCache || !id) return null;
    return regulatoryCache[id] || null;
  }

  function loadUniversities() {
    var synced = syncUniversities();
    if (synced) return Promise.resolve(synced);
    if (typeof G.fetch !== "function") return Promise.resolve(UNIVERSITIES);
    return G.fetch("/data/indian-medical-universities.json").then(function (r) {
      if (!r || !r.ok) return UNIVERSITIES;
      return r.json();
    }).then(function (data) {
      if (data && Array.isArray(data.universities) && data.universities.length) {
        registryCache = data.universities;
        if (data.regulatoryBaselines) regulatoryCache = data.regulatoryBaselines;
        return registryCache;
      }
      return UNIVERSITIES;
    }).catch(function () {
      return UNIVERSITIES;
    });
  }

  function findUniversity(id) {
    var list = listUniversities();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function isPhdDegree(meta) {
    return /ph\.?\s*d|doctor\s+of\s+philosophy|m\.?\s*phil/i.test(String((meta && meta.degree) || ""));
  }

  function rulesApplicable(u, meta) {
    if (!u || !u.rules) return false;
    if (u.ruleScope !== "phd_only") return true;
    return isPhdDegree(meta);
  }

  function extendSimple(a, b) {
    var out = {};
    var k;
    if (a && typeof a === "object") {
      for (k in a) {
        if (Object.prototype.hasOwnProperty.call(a, k) && a[k] !== undefined) out[k] = a[k];
      }
    }
    if (b && typeof b === "object") {
      for (k in b) {
        if (Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined) out[k] = b[k];
      }
    }
    return out;
  }

  function interpolateUniversityText(tpl, ctx) {
    var s = String(tpl || "");
    if (!s) return "";
    ctx = ctx || {};
    s = s.replace(/^\s*(?:\[\s*Ph\.?D\.?(?:\s*\/\s*M\.?Phil)?\s*only(?:\s*-\s*[^\]]+)?\s*\]|Ph\.?D\.?(?:\s*\/\s*M\.?Phil)?\s*only\s*[:\-])\s*/i, "");
    var pairs = [
      [/\[Title\]/gi, ctx.title || "[Title]"],
      [/\[Candidate\]/gi, ctx.candidate || "[Candidate Name]"],
      [/\[Guide\]/gi, ctx.guide || "[Thesis Guide Name]"],
      [/\[Co-?Guide\]/gi, ctx.coGuide || "[Co-Guide Name]"],
      [/\[HOD\]/gi, ctx.hodName || "[Head of Department]"],
      [/\[Principal\]/gi, ctx.principalName || "[Principal / Dean]"],
      [/\[Department\]/gi, ctx.department || "[Department]"],
      [/\[Institution\]/gi, ctx.institution || "[Institution]"],
      [/\[University\]/gi, ctx.universityName || "[University]"],
      [/\[RegNo\]/gi, ctx.regNo || "[Reg. No.]"],
      [/\[Session\]/gi, ctx.session || "[Session]"],
      [/\[Degree\]/gi, ctx.degree || "[Degree]"],
      [/\[Specialty\]/gi, ctx.specialty || "[Specialty]"]
    ];
    for (var i = 0; i < pairs.length; i++) {
      s = s.replace(pairs[i][0], String(pairs[i][1]));
    }
    return s.trim();
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function boolVal(val, fallback) {
    if (val === true || val === "true" || val === 1 || val === "1") return true;
    if (val === false || val === "false" || val === 0 || val === "0") return false;
    return !!fallback;
  }

  var CONSENT_LANG_CODES = {
    English: "en", Telugu: "te", Hindi: "hi", Kannada: "kn", Tamil: "ta",
    Malayalam: "ml", Gujarati: "gu", Bengali: "bn", Urdu: "ur", Marathi: "mr"
  };

  var consentTplCache = null;
  var instRegistryCache = null;

  function syncInstitutions() {
    if (instRegistryCache) return instRegistryCache;
    if (typeof require === "function") {
      try {
        var mod = require("./data/institution-registry.json");
        if (mod && Array.isArray(mod.institutions) && mod.institutions.length) {
          instRegistryCache = mod.institutions;
          return instRegistryCache;
        }
      } catch (e) {}
    }
    return null;
  }

  function loadInstitutions() {
    var synced = syncInstitutions();
    if (synced) return Promise.resolve(synced);
    if (typeof G.fetch !== "function") return Promise.resolve([]);
    return G.fetch("/data/institution-registry.json").then(function (r) {
      return r && r.ok ? r.json() : null;
    }).then(function (d) {
      if (d && Array.isArray(d.institutions) && d.institutions.length) {
        instRegistryCache = d.institutions;
        return instRegistryCache;
      }
      return [];
    }).catch(function () { return []; });
  }

  function listInstitutions() {
    return syncInstitutions() || [];
  }

  function findInstitution(id) {
    if (!id) return null;
    var list = listInstitutions();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function searchInstitutions(query, limit) {
    var q = String(query || "").toLowerCase().replace(/\s+/g, " ").trim();
    var maxN = limit || 8;
    var list = listInstitutions();
    if (!q || !list.length) return [];
    var words = q.split(" ");
    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var hay = String(item.search_terms || (item.full_name + " " + item.name + " " + item.city + " " + item.state)).toLowerCase();
      var fullLow = String(item.full_name || item.name || "").toLowerCase();
      var allMatch = true;
      for (var w = 0; w < words.length; w++) {
        if (hay.indexOf(words[w]) === -1) { allMatch = false; break; }
      }
      if (!allMatch) continue;
      var score = 1;
      if (fullLow === q || String(item.name || "").toLowerCase() === q) score = 100;
      else if (fullLow.indexOf(q) === 0) score = 50;
      else if (hay.indexOf(" " + q + " ") !== -1 || hay.indexOf(q) === 0) score = 25;
      scored.push({ score: score, item: item });
    }
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.item.full_name || "").localeCompare(String(b.item.full_name || ""));
    });
    var out = [];
    for (var k = 0; k < scored.length && k < maxN; k++) out.push(scored[k].item);
    return out;
  }

  function logMissingInstitutionSearch(query) {
    var q = String(query || "").trim();
    if (q.length < 3 || typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return;
    try {
      var raw = localStorage.getItem("smd_rmd_missing_log_v1");
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] && String(arr[i].query || "").toLowerCase() === q.toLowerCase()) return;
      }
      arr.push({ query: q, ts: new Date().toISOString() });
      if (arr.length > 100) arr = arr.slice(arr.length - 100);
      localStorage.setItem("smd_rmd_missing_log_v1", JSON.stringify(arr));
    } catch (e) {}
  }

  function loadConsentTemplates() {
    if (consentTplCache) return Promise.resolve(consentTplCache);
    if (typeof require === "function") {
      try {
        var mod = require("./data/research-consent-templates.json");
        if (mod && mod.languages) { consentTplCache = mod.languages; return Promise.resolve(consentTplCache); }
      } catch (e) {}
    }
    if (typeof G.fetch === "function") {
      return G.fetch("/data/research-consent-templates.json").then(function (r) {
        return r && r.ok ? r.json() : null;
      }).then(function (d) {
        if (d && d.languages) consentTplCache = d.languages;
        return consentTplCache || {};
      }).catch(function () { return {}; });
    }
    return Promise.resolve({});
  }

  function syncConsentTemplates() {
    if (consentTplCache) return consentTplCache;
    if (typeof require === "function") {
      try {
        var mod = require("./data/research-consent-templates.json");
        if (mod && mod.languages) { consentTplCache = mod.languages; return consentTplCache; }
      } catch (e) {}
    }
    return null;
  }

  function cleanMeta(src) {
    var m = src && typeof src === "object" ? src : {};
    var univId = String(m.universityId || "").trim();
    var preset = univId ? findUniversity(univId) : null;
    var covStyle = String(m.coverStyle || (preset && preset.defaultCoverStyle) || "dual_logo_bordered").trim();
    var pFmt = String(m.paperFormat || (univId === "nbems" ? "nbe_double" : "university_tnr_15")).trim();
    var defIecChk = (univId === "ntruhs" || univId === "knruhs" || univId === "rguhs");
    var defRuhsAllot = (univId === "ruhs");
    return {
      candidate: String(m.candidate || "").trim(),
      regNo: String(m.regNo || "").trim(),
      enrollmentNo: String(m.enrollmentNo || "").trim(),
      dateOfJoining: String(m.dateOfJoining || "").trim(),
      dateOfExamDue: String(m.dateOfExamDue || "").trim(),
      address: String(m.address || "").trim(),
      mobile: String(m.mobile || "").trim(),
      email: String(m.email || "").trim(),
      guide: String(m.guide || "").trim(),
      guideDesignation: String(m.guideDesignation || "").trim(),
      guidePhone: String(m.guidePhone || "").trim(),
      guideEmail: String(m.guideEmail || "").trim(),
      coGuide: String(m.coGuide || "").trim(),
      coGuideDesignation: String(m.coGuideDesignation || "").trim(),
      coGuidePhone: String(m.coGuidePhone || "").trim(),
      coGuideEmail: String(m.coGuideEmail || "").trim(),
      hodName: String(m.hodName || "").trim(),
      hodPhone: String(m.hodPhone || "").trim(),
      hodEmail: String(m.hodEmail || "").trim(),
      principalName: String(m.principalName || "").trim(),
      department: String(m.department || "").trim(),
      specialty: String(m.specialty || "").trim(),
      institutionId: String(m.institutionId || "").trim(),
      institution: String(m.institution || "").trim(),
      place: String(m.place || "").trim(),
      packCollegeLogoPath: String(m.packCollegeLogoPath || "").trim(),
      packUniversityLogoPath: String(m.packUniversityLogoPath || "").trim(),
      guidelineMissingNote: String(m.guidelineMissingNote || "").trim(),
      session: String(m.session || "").trim(),
      universityId: univId,
      universityName: String(m.universityName || (preset && preset.name) || "").trim(),
      universityCity: String(m.universityCity || (preset && preset.cityState) || "").trim(),
      registrarAddress: String(m.registrarAddress || (preset && preset.registrarAddress) || "").trim(),
      degree: String(m.degree || (preset && preset.defaultDegree) || "Doctor of Medicine (M.D.)").trim(),
      approvalNo: String(m.approvalNo || "").trim(),
      scientificApprovalNo: String(m.scientificApprovalNo || "").trim(),
      plagiarismTool: String(m.plagiarismTool || "DrillBit / Turnitin").trim(),
      plagiarismPercent: String(m.plagiarismPercent || "").trim(),
      dedication: String(m.dedication || "").trim(),
      coverStyle: covStyle,
      paperFormat: pFmt,
      doubleBorder: boolVal(m.doubleBorder, preset ? preset.defaultDoubleBorder : true),
      romanFrontMatter: boolVal(m.romanFrontMatter, true),
      includeForwardingLetter: boolVal(m.includeForwardingLetter, true),
      includeUndertaking: boolVal(m.includeUndertaking, true),
      includeIecChecklist: boolVal(m.includeIecChecklist, defIecChk),
      includeRuhsAllotmentSheet: boolVal(m.includeRuhsAllotmentSheet, defRuhsAllot),
      includeDedication: boolVal(m.includeDedication, !!String(m.dedication || "").trim()),
      includeCertificates: boolVal(m.includeCertificates, true),
      includePlagiarismCert: boolVal(m.includePlagiarismCert, true),
      includeProforma: boolVal(m.includeProforma, true),
      includeConsent: boolVal(m.includeConsent, true),
      consentLanguage: String(m.consentLanguage || "Hindi").trim() || "Hindi",
      secondConsentLanguage: String(m.secondConsentLanguage || "").trim(),
      universityLogoPngDataUrl: String(m.universityLogoPngDataUrl || "").trim(),
      universityLogoJpegDataUrl: String(m.universityLogoJpegDataUrl || "").trim(),
      universityLogoWidth: Number(m.universityLogoWidth) || 0,
      universityLogoHeight: Number(m.universityLogoHeight) || 0,
      collegeLogoPngDataUrl: String(m.collegeLogoPngDataUrl || "").trim(),
      collegeLogoJpegDataUrl: String(m.collegeLogoJpegDataUrl || "").trim(),
      collegeLogoWidth: Number(m.collegeLogoWidth) || 0,
      collegeLogoHeight: Number(m.collegeLogoHeight) || 0,
      universityLogoScale: Math.max(50, Math.min(180, Number(m.universityLogoScale) || 115)),
      collegeLogoScale: Math.max(50, Math.min(180, Number(m.collegeLogoScale) || 115)),
      showUniversityLogo: boolVal(m.showUniversityLogo, true),
      showCollegeLogo: boolVal(m.showCollegeLogo, true),
      bodySizePt: (Number(m.bodySizePt) >= 9 && Number(m.bodySizePt) <= 14) ? Number(m.bodySizePt) : 0,
      lineSpacing: (Number(m.lineSpacing) >= 1.0 && Number(m.lineSpacing) <= 2.5) ? Number(m.lineSpacing) : 0,
      headingAlign: (m.headingAlign === "left" || m.headingAlign === "center") ? m.headingAlign : "center"
    };
  }

  function applyUniversityPreset(meta, univId) {
    var next = cleanMeta(meta);
    next.universityId = univId;
    var u = findUniversity(univId);
    if (!u) return next;
    if (u.id !== "custom") {
      next.universityName = u.name;
      next.universityCity = u.cityState;
      next.registrarAddress = u.registrarAddress;
      if (!next.degree || next.degree === "Doctor of Medicine (M.D.)" || next.degree === "Diplomate of National Board (DNB)") {
        next.degree = u.defaultDegree;
      }
      next.coverStyle = u.defaultCoverStyle;
      next.doubleBorder = !!u.defaultDoubleBorder;
      next.paperFormat = (u.id === "nbems")
        ? "nbe_double"
        : ((rulesApplicable(u, next) && u.rules && u.rules.formatting && (u.rules.formatting.marginsInch || u.rules.formatting.lineSpacing || u.rules.formatting.fontFamily)) ? "university_official" : "university_tnr_15");
      if (rulesApplicable(u, next) && u.rules && u.rules.thesis && u.rules.thesis.plagiarism && u.rules.thesis.plagiarism.toolNamed) {
        if (!meta || !meta.plagiarismTool || meta.plagiarismTool === "DrillBit / Turnitin") {
          next.plagiarismTool = String(u.rules.thesis.plagiarism.toolNamed).replace(/\s*\[[^\]]*(?:spelled|in document)[^\]]*\]/ig, "").trim();
        }
      }
      next.includeIecChecklist = (u.id === "ntruhs" || u.id === "knruhs" || u.id === "rguhs");
      next.includeRuhsAllotmentSheet = (u.id === "ruhs");
      next.guidelineMissingNote = u.rules ? "" : "Official guidelines for this university were not in the archive; standard Indian MD/MS formatting is used.";
      if (!next.packUniversityLogoPath) {
        var insts = listInstitutions();
        for (var ui = 0; ui < insts.length; ui++) {
          var row = insts[ui];
          if (row && (row.guidelineId === u.id || row.presetUniversityId === u.id) && (row.category === "medical_university" || row.category === "national_institute" || row.id === "aiims_new_delhi")) {
            next.packUniversityLogoPath = "/assets/india_medical_institution_logos/" + row.filepath;
            break;
          }
        }
      }
    }
    return next;
  }

  function applyInstitutionSelection(meta, instId) {
    var inst = findInstitution(instId);
    if (!inst) return cleanMeta(meta);
    var next = cleanMeta(meta);
    next.institutionId = inst.id;
    next.institution = inst.full_name || inst.name || next.institution;
    next.place = [inst.city, inst.state].filter(function (x) { return !!x; }).join(", ") || next.place;
    var baseDir = "/assets/india_medical_institution_logos/";
    next.packCollegeLogoPath = inst.filepath ? (baseDir + inst.filepath) : "";
    next.packUniversityLogoPath = inst.universityLogoFilepath ? (baseDir + inst.universityLogoFilepath) : "";
    var targetUniId = inst.presetUniversityId || inst.guidelineId || "";
    if (targetUniId) {
      next = applyUniversityPreset(next, targetUniId);
      if (inst.university_full_name && !next.universityName) next.universityName = inst.university_full_name;
      if (!inst.guidelineId) {
        next.guidelineMissingNote = "Official guidelines for " + (inst.university_full_name || inst.name) + " were not in the archive; standard Indian MD/MS formatting is used (customize below if needed).";
      } else {
        next.guidelineMissingNote = "";
      }
    } else {
      next.universityId = "custom";
      next.universityName = inst.university_full_name || inst.full_name || inst.name;
      next.universityCity = [inst.university_city, inst.university_state].filter(function (x) { return !!x; }).join(", ");
      next.registrarAddress = next.universityName ? ("The Registrar, " + next.universityName + (next.universityCity ? (", " + next.universityCity) : "")) : "";
      next.paperFormat = "university_tnr_15";
      next.guidelineMissingNote = "Official guidelines for " + (inst.university_full_name || inst.name) + " are not in the archive; standard Indian MD/MS formatting is used (never borrowed from another university).";
    }
    next.institutionId = inst.id;
    next.institution = inst.full_name || inst.name;
    next.place = [inst.city, inst.state].filter(function (x) { return !!x; }).join(", ");
    next.packCollegeLogoPath = inst.filepath ? (baseDir + inst.filepath) : "";
    next.packUniversityLogoPath = inst.universityLogoFilepath ? (baseDir + inst.universityLogoFilepath) : "";
    return next;
  }

  var PROFILE_KEYS = [
    "candidate", "regNo", "mobile", "email", "address", "guide", "guideDesignation",
    "coGuide", "hodName", "principalName", "department", "specialty",
    "institutionId", "institution", "place", "universityId", "universityName",
    "universityCity", "registrarAddress", "degree", "consentLanguage",
    "secondConsentLanguage", "packCollegeLogoPath", "packUniversityLogoPath",
    "guidelineMissingNote", "universityLogoPngDataUrl", "universityLogoJpegDataUrl",
    "universityLogoWidth", "universityLogoHeight", "collegeLogoPngDataUrl",
    "collegeLogoJpegDataUrl", "collegeLogoWidth", "collegeLogoHeight"
  ];

  function readDoctorProfile() {
    if (typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return null;
    try {
      var raw = localStorage.getItem("smd_rmd_doctor_profile_v1");
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeDoctorProfile(meta) {
    if (!meta || typeof localStorage === "undefined" || !localStorage || typeof localStorage.setItem !== "function") return;
    try {
      var prof = {};
      var hasAny = false;
      for (var i = 0; i < PROFILE_KEYS.length; i++) {
        var k = PROFILE_KEYS[i];
        if (meta[k]) { prof[k] = meta[k]; hasAny = true; }
      }
      if (hasAny) localStorage.setItem("smd_rmd_doctor_profile_v1", JSON.stringify(prof));
    } catch (e) {}
  }

  function readMeta(pid) {
    if (!pid || typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return cleanMeta({});
    try {
      var raw = localStorage.getItem("smd_rmd_proto_cover_v1_" + pid);
      if (raw) return cleanMeta(JSON.parse(raw));
      var prof = readDoctorProfile();
      return cleanMeta(prof || {});
    } catch (e) {
      return cleanMeta({});
    }
  }

  function writeMeta(pid, meta) {
    if (!pid || !meta || typeof localStorage === "undefined" || !localStorage || typeof localStorage.setItem !== "function") return;
    try {
      var c = cleanMeta(meta);
      localStorage.setItem("smd_rmd_proto_cover_v1_" + pid, JSON.stringify(c));
      writeDoctorProfile(c);
    } catch (e) {}
  }

  function decodeDataUrlBytes(dataUrl) {
    if (!dataUrl || typeof dataUrl !== "string") return null;
    var m = dataUrl.match(/^data:([^;]+);base64,(.+)$/i);
    if (!m) return null;
    var b64 = m[2].replace(/\s+/g, "");
    try {
      if (typeof G.atob === "function") {
        var bin = G.atob(b64);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i) & 0xFF;
        return { mime: m[1].toLowerCase(), bytes: arr };
      }
      if (typeof Buffer !== "undefined") {
        var buf = Buffer.from(b64, "base64");
        return { mime: m[1].toLowerCase(), bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
      }
    } catch (e) {}
    return null;
  }

  /* Parses SOF0/SOF2 dimensions from JPEG bytes as safety fallback */
  function readJpegDims(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
    var i = 2;
    while (i + 8 < bytes.length) {
      if (bytes[i] !== 0xFF) { i++; continue; }
      var marker = bytes[i + 1];
      if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
      var len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
        var h = (bytes[i + 5] << 8) | bytes[i + 6];
        var w = (bytes[i + 7] << 8) | bytes[i + 8];
        return w > 0 && h > 0 ? { width: w, height: h } : null;
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return null;
  }

  /* Reads PNG IHDR width/height from bytes */
  function readPngDims(bytes) {
    if (!bytes || bytes.length < 24) return null;
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47) return null;
    var w = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    var h = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    return w > 0 && h > 0 ? { width: w, height: h } : null;
  }

  function logoAssetsForSide(meta, which) {
    var prefix = which === "college" ? "collegeLogo" : "universityLogo";
    var pngUrl = meta[prefix + "PngDataUrl"] || "";
    var jpgUrl = meta[prefix + "JpegDataUrl"] || "";
    var pngDec = decodeDataUrlBytes(pngUrl);
    var jpgDec = decodeDataUrlBytes(jpgUrl);
    var pngBytes = pngDec ? pngDec.bytes : null;
    var jpegBytes = jpgDec ? jpgDec.bytes : null;
    var w = Number(meta[prefix + "Width"]) || 0;
    var h = Number(meta[prefix + "Height"]) || 0;
    if ((!w || !h) && jpegBytes) {
      var jd = readJpegDims(jpegBytes);
      if (jd) { w = jd.width; h = jd.height; }
    }
    if ((!w || !h) && pngBytes) {
      var pd = readPngDims(pngBytes);
      if (pd) { w = pd.width; h = pd.height; }
    }
    if (!pngBytes && !jpegBytes) return null;
    return {
      pngDataUrl: pngUrl,
      jpegDataUrl: jpgUrl,
      pngBytes: pngBytes,
      jpegBytes: jpegBytes,
      width: w || 180,
      height: h || 180
    };
  }

  /* Browser image processor: resizes PNG/JPG/WebP logo URL or File to compact PNG + white-bg JPEG */
  function processLogoSource(rawUrl) {
    return new Promise(function (resolve, reject) {
      var D = G.document;
      if (!D || typeof G.Image !== "function") { reject(new Error("Image canvas unavailable")); return; }
      var img = new G.Image();
      if (!/^data:/i.test(rawUrl)) img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          var maxDim = 280;
          var sw = img.naturalWidth || img.width || 180;
          var sh = img.naturalHeight || img.height || 180;
          var scale = Math.min(1, maxDim / Math.max(sw, sh));
          var tw = Math.max(24, Math.round(sw * scale));
          var th = Math.max(24, Math.round(sh * scale));
          var cPng = D.createElement("canvas");
          cPng.width = tw; cPng.height = th;
          var ctxP = cPng.getContext("2d");
          ctxP.drawImage(img, 0, 0, tw, th);
          var pngUrl = cPng.toDataURL("image/png");
          var cJpg = D.createElement("canvas");
          cJpg.width = tw; cJpg.height = th;
          var ctxJ = cJpg.getContext("2d");
          ctxJ.fillStyle = "#ffffff";
          ctxJ.fillRect(0, 0, tw, th);
          ctxJ.drawImage(img, 0, 0, tw, th);
          var jpgUrl = cJpg.toDataURL("image/jpeg", 0.9);
          resolve({
            pngDataUrl: pngUrl,
            jpegDataUrl: jpgUrl,
            width: tw,
            height: th
          });
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error("Could not decode logo image. Use PNG or JPEG.")); };
      img.src = rawUrl;
    });
  }

  function processLogoFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error("No file selected")); return; }
      if (typeof G.FileReader !== "function") { reject(new Error("FileReader unavailable")); return; }
      var fr = new G.FileReader();
      fr.onload = function () {
        processLogoSource(String(fr.result || "")).then(resolve, reject);
      };
      fr.onerror = function () { reject(new Error("Failed to read logo file.")); };
      fr.readAsDataURL(file);
    });
  }

  function hydratePackLogosAsync(pid, meta) {
    var m = meta || readMeta(pid);
    if (!m || typeof G.Image !== "function") return Promise.resolve(m);
    var jobs = [];
    if (m.packUniversityLogoPath && !m.universityLogoJpegDataUrl) {
      jobs.push(processLogoSource(m.packUniversityLogoPath).then(function (res) {
        return { prefix: "universityLogo", res: res };
      }).catch(function () { return null; }));
    }
    if (m.packCollegeLogoPath && !m.collegeLogoJpegDataUrl) {
      jobs.push(processLogoSource(m.packCollegeLogoPath).then(function (res) {
        return { prefix: "collegeLogo", res: res };
      }).catch(function () { return null; }));
    }
    if (!jobs.length) return Promise.resolve(m);
    return Promise.all(jobs).then(function (items) {
      var cur = readMeta(pid);
      var changed = false;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || !it.res) continue;
        cur[it.prefix + "PngDataUrl"] = it.res.pngDataUrl;
        cur[it.prefix + "JpegDataUrl"] = it.res.jpegDataUrl;
        cur[it.prefix + "Width"] = it.res.width;
        cur[it.prefix + "Height"] = it.res.height;
        changed = true;
      }
      if (changed) writeMeta(pid, cur);
      return cur;
    });
  }

  function hydratePackLogos(pid, meta, onDone) {
    var cur = meta || readMeta(pid);
    if (!cur || typeof G.Image !== "function") return;
    var needs = (cur.packUniversityLogoPath && !cur.universityLogoJpegDataUrl) ||
      (cur.packCollegeLogoPath && !cur.collegeLogoJpegDataUrl);
    if (!needs) return;
    hydratePackLogosAsync(pid, cur).then(function (hydrated) {
      if (typeof onDone === "function") onDone(hydrated);
    });
  }

  function hasAnyLogoUrlOrPath(meta, univ) {
    if (meta.universityLogoJpegDataUrl || meta.universityLogoPngDataUrl) return true;
    if (univ && univ.logoPath) return true;
    return false;
  }

  function resolvedDepartment(meta) {
    var dept = meta.department || (meta.specialty ? ("Department of " + meta.specialty) : "");
    return dept || "[Department Name]";
  }

  function resolvedSpecialty(meta) {
    if (meta.specialty) return meta.specialty;
    return String(meta.department || "").replace(/^Department\s+of\s+/i, "").trim() || "[Specialty / Subject]";
  }

  function buildAcademicCoverSpec(title, metaInput, opts) {
    var meta = cleanMeta(metaInput);
    opts = opts || {};
    var docMode = opts.docMode === "thesis" ? "thesis" : "protocol";
    var style = meta.coverStyle || "dual_logo_bordered";
    var univObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var univName = meta.universityName || (univObj && univObj.name) || "[University / Examining Body Name]";
    var rawUnivCity = meta.universityCity || (univObj && univObj.cityState) || "";
    var univCity = (rawUnivCity && univName.toLowerCase().indexOf(rawUnivCity.split(",")[0].trim().toLowerCase()) < 0) ? rawUnivCity : "";
    var isNbems = style === "nbems_dual" || meta.universityId === "nbems";
    var univLogo = meta.showUniversityLogo !== false ? logoAssetsForSide(meta, "university") : null;
    var collLogo = meta.showCollegeLogo !== false ? logoAssetsForSide(meta, "college") : null;
    var docHeading = docMode === "thesis"
      ? "A DISSERTATION"
      : (isNbems ? "A THESIS PROTOCOL" : "PLAN FOR DISSERTATION");
    var submittedVerb = isNbems
      ? "SUBMITTED TO"
      : (docMode === "thesis" ? "Dissertation submitted to" : "Plan for dissertation submitted to");
    var guideLine = (meta.guide || "[Name of Thesis Guide]") + (meta.guideDesignation ? (", " + meta.guideDesignation) : "");
    var coGuideLine = meta.coGuide ? ((meta.coGuide) + (meta.coGuideDesignation ? (", " + meta.coGuideDesignation) : "")) : "";
    var candLine = meta.candidate || "[Candidate Name]";
    var deptLine = resolvedDepartment(meta);
    var specLine = resolvedSpecialty(meta);
    var instLine = meta.institution || "[Name of Medical College / Teaching Hospital]";
    var rawPlace = meta.place || "";
    var placeLine = (rawPlace && instLine.toLowerCase().indexOf(rawPlace.toLowerCase()) < 0) ? rawPlace : "";
    var sessLine = meta.session || "2025 - 2028";

    return {
      style: style,
      docMode: docMode,
      isNbems: isNbems,
      doubleBorder: !!meta.doubleBorder && style !== "modern_card",
      category: docMode === "thesis"
        ? (isNbems ? "NBEMS Final Dissertation" : "Postgraduate Medical Dissertation / Thesis")
        : (isNbems ? "NBEMS / DNB Thesis Protocol" : "Postgraduate Thesis Protocol & Plan for Dissertation"),
      docHeading: docHeading,
      title: String(title || "Research Study").trim(),
      subtitle: opts.subtitle || "",
      submittedVerb: submittedVerb,
      universityName: univName,
      universityCity: univCity,
      fulfillmentLine: "In partial fulfillment of the regulations for the award of the degree of",
      degreeLine: (meta.degree || "Doctor of Medicine (M.D.)") + (specLine ? (" IN " + specLine.toUpperCase()) : ""),
      candidate: candLine,
      regNo: meta.regNo || "",
      dateOfJoining: meta.dateOfJoining || "",
      guide: guideLine,
      coGuide: coGuideLine,
      hodName: meta.hodName || "",
      principalName: meta.principalName || "",
      department: deptLine,
      specialty: specLine,
      institution: instLine,
      place: placeLine,
      session: sessLine,
      approvalNo: meta.approvalNo || "",
      universityLogo: univLogo,
      collegeLogo: collLogo,
      universityLogoScale: meta.universityLogoScale || 115,
      collegeLogoScale: meta.collegeLogoScale || 115,
      packUniversityLogoPath: meta.packUniversityLogoPath || "",
      packCollegeLogoPath: meta.packCollegeLogoPath || "",
      guidelineMissingNote: meta.guidelineMissingNote || "",
      universityLogoPath: univObj && univObj.logoPath ? univObj.logoPath : "",
      fields: Array.isArray(opts.fields) ? opts.fields : [
        { label: "University / Board", value: univName + (univCity ? (", " + univCity) : "") },
        { label: "Degree & Specialty", value: (meta.degree || "M.D.") + " in " + specLine },
        { label: "Candidate", value: candLine + (meta.regNo ? (" (Reg. No.: " + meta.regNo + ")") : "") },
        { label: "Guide / Supervisor", value: guideLine + (coGuideLine ? (" | Co-Guide: " + coGuideLine) : "") },
        { label: "Department & Institute", value: deptLine + ", " + instLine + (placeLine ? (", " + placeLine) : "") },
        { label: "Academic Session", value: sessLine },
        { label: "IEC / Approval Status", value: meta.approvalNo || "Submitted for Institutional Scientific & Ethics Committee clearance" }
      ],
      toc: Array.isArray(opts.toc) ? opts.toc : []
    };
  }

  function buildAcademicStyleOpts(metaInput, docMode) {
    var meta = cleanMeta(metaInput);
    var fmt = meta.paperFormat || "university_tnr_15";
    var isThesis = docMode === "thesis";
    var fontFamily = (fmt === "modern_compact") ? "helvetica" : "times";
    var fontLabel = "";
    var lineSpacing = (fmt === "nbe_double") ? 2.0 : ((fmt === "university_tnr_15") ? 1.5 : 1.38);
    var marginLeftPt = (fmt === "nbe_double") ? 108 : ((fmt === "university_tnr_15") ? 86 : 54);
    var marginRightPt = (fmt === "modern_compact") ? 54 : 68;
    var marginTopPt = 72;
    var marginBottomPt = 72;
    var bodyFontSizePt = (fmt === "modern_compact") ? 11 : 12;
    var chapterHeadingSizePt = 14;
    if (meta.bodySizePt) bodyFontSizePt = meta.bodySizePt;
    if (meta.lineSpacing) lineSpacing = meta.lineSpacing;
    if (fmt !== "modern_compact" && fmt !== "nbe_double") {
      var u = meta.universityId ? findUniversity(meta.universityId) : null;
      if (u && rulesApplicable(u, meta) && u.rules && u.rules.formatting) {
        var uf = u.rules.formatting;
        if (uf.fontFamily === "times" || uf.fontFamily === "helvetica") fontFamily = uf.fontFamily;
        if (uf.fontLabel) fontLabel = String(uf.fontLabel);
        if (typeof uf.lineSpacing === "number" && uf.lineSpacing >= 1.0 && uf.lineSpacing <= 2.5) {
          lineSpacing = uf.lineSpacing;
        }
        if (uf.marginsInch) {
          if (typeof uf.marginsInch.left === "number" && uf.marginsInch.left >= 0.5) marginLeftPt = Math.round(uf.marginsInch.left * 72);
          if (typeof uf.marginsInch.right === "number" && uf.marginsInch.right >= 0.5) marginRightPt = Math.round(uf.marginsInch.right * 72);
          if (typeof uf.marginsInch.top === "number" && uf.marginsInch.top >= 0.5) marginTopPt = Math.round(uf.marginsInch.top * 72);
          if (typeof uf.marginsInch.bottom === "number" && uf.marginsInch.bottom >= 0.5) marginBottomPt = Math.round(uf.marginsInch.bottom * 72);
        }
        if (typeof uf.bodyFontSizePt === "number" && uf.bodyFontSizePt >= 9 && uf.bodyFontSizePt <= 16) {
          bodyFontSizePt = uf.bodyFontSizePt;
        }
        if (typeof uf.chapterHeadingSizePt === "number" && uf.chapterHeadingSizePt >= 10 && uf.chapterHeadingSizePt <= 20) {
          chapterHeadingSizePt = uf.chapterHeadingSizePt;
        }
      }
    }
    return {
      paperFormat: fmt,
      fontFamily: fontFamily,
      fontLabel: fontLabel,
      lineSpacing: lineSpacing,
      marginLeftPt: marginLeftPt,
      marginRightPt: marginRightPt,
      marginTopPt: marginTopPt,
      marginBottomPt: marginBottomPt,
      bodyFontSizePt: bodyFontSizePt,
      chapterHeadingSizePt: chapterHeadingSizePt,
      pageBorder: !!meta.doubleBorder && fmt !== "modern_compact",
      doubleBorder: !!meta.doubleBorder && fmt !== "modern_compact",
      sectionPageBreak: isThesis && fmt !== "modern_compact",
      romanFrontMatter: !!meta.romanFrontMatter,
      headingAlign: meta.headingAlign || "center"
    };
  }

  function todayDdMmYyyy() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear();
  }

  /* IEC Submission Checklist + PI/Guide/Co-Guide/HOD Directory (AMC / Dr. NTRUHS / KNRUHS / RGUHS) */
  function buildIecChecklistAndProformaSection(title, metaInput) {
    var meta = cleanMeta(metaInput);
    var uObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var univ = meta.universityName || (uObj && uObj.name) || "[University Name]";
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Medical College & Teaching Hospital]";
    var spec = resolvedSpecialty(meta);
    var lines = [
      "**SUBMISSION OF DISSERTATION PROTOCOL TO INSTITUTIONAL ETHICS COMMITTEE & UNIVERSITY**",
      "**University / Body:** " + univ + "   |   **Session:** " + (meta.session || "2025 - 2028"),
      "**CHECKLIST FOR DOCUMENTS SUBMITTED FOR PG DISSERTATION TITLE REGISTRATION**",
      "| S.No | Name of the Document | Submitted (Yes / No) |",
      "|---|---|---|",
      "| 1 | Forwarding letter from Principal Investigator to Chairman, Institutional Ethics Committee, through Head of Department | Yes |",
      "| 2 | Dissertation Protocol containing Title, Details of Principal Investigator, Guide, Co-Guide & HOD (Name, Email ID, Contact No.) | Yes |",
      "| 3 | Proforma for Registration of Dissertation Protocol (Candidate & Address, Institution, Course/Subject, Admission Date, Topic, Brief Review, Case Proforma, References & All Signatures) | Yes |",
      "| 4 | Participant Information Sheet (Title, PI Contact, Place, Eligibility, Procedures, Roles, Cost, Compensation, Confidentiality, Voluntary Participation) | Yes |",
      "| 5 | Bilingual / Multilingual Informed Consent Form (English + Vernacular: " + (meta.consentLanguage || "Hindi") + (meta.secondConsentLanguage ? (" + " + meta.secondConsentLanguage) : "") + ") | Yes |",
      "**PARTICULARS OF PRINCIPAL INVESTIGATOR (POSTGRADUATE), GUIDE, CO-GUIDE & HOD**",
      "| Role | Name & Designation | Department & Institution | Registration / Contact & Email |",
      "|---|---|---|---|",
      "| Postgraduate / PI | " + (meta.candidate || "[Candidate Name]") + " (" + (meta.degree || "MD/MS PG") + ")" + (meta.address ? ("; Addr: " + meta.address) : "") + " | " + dept + ", " + inst + " | Reg: " + (meta.regNo || "[State/Univ Reg No]") + (meta.mobile ? ("; Tel: " + meta.mobile) : "") + (meta.email ? ("; " + meta.email) : "") + " |",
      "| Thesis Guide | " + (meta.guide || "[Guide Name]") + " (" + (meta.guideDesignation || "Professor") + ") | " + dept + ", " + inst + " | " + ((meta.guidePhone || "[Phone]") + (meta.guideEmail ? ("; " + meta.guideEmail) : "")) + " |",
      "| Co-Guide | " + (meta.coGuide || "Not applicable") + (meta.coGuideDesignation ? (" (" + meta.coGuideDesignation + ")") : "") + " | " + dept + ", " + inst + " | " + (meta.coGuide ? ((meta.coGuidePhone || "[Phone]") + (meta.coGuideEmail ? ("; " + meta.coGuideEmail) : "")) : "-") + " |",
      "| Head of Department | " + (meta.hodName || "[HOD Name]") + " (Professor & HOD) | " + dept + ", " + inst + " | " + ((meta.hodPhone || "[Phone]") + (meta.hodEmail ? ("; " + meta.hodEmail) : "")) + " |",
      "**PROFORMA FOR REGISTRATION OF DISSERTATION**",
      "| Item | Recorded Entry |",
      "|---|---|",
      "| 01. Name of Candidate & Address | " + (meta.candidate || "[Candidate Name]") + (meta.address ? (", " + meta.address) : "") + " |",
      "| 02. Name of the Institution | " + inst + " |",
      "| 03. Course of Study & Subject | " + (meta.degree || "M.D.") + " in " + spec + " (" + (meta.session || "2025 - 2028") + ") |",
      "| 04. Date of Admission / Enrolment No. | " + (meta.dateOfJoining || "[DD/MM/YYYY]") + (meta.enrollmentNo ? (" | Enrol: " + meta.enrollmentNo) : "") + " |",
      "| 05. Title of the Topic | " + title + " |",
      "| 06. Principal Investigator Contact & Email | " + (meta.mobile || "____________") + " | " + (meta.email || "________________") + " |",
      "| 07. Thesis Guide (Name, Mobile & Email) | " + (meta.guide || "[Thesis Guide]") + (meta.guideDesignation ? (" (" + meta.guideDesignation + ")") : "") + " | Tel: " + (meta.guidePhone || "__________") + " | " + (meta.guideEmail || "____________") + " |",
      "| 08. Co-Guide (Name, Mobile & Email) | " + (meta.coGuide || "Not applicable") + (meta.coGuidePhone ? (" | Tel: " + meta.coGuidePhone) : "") + (meta.coGuideEmail ? (" | " + meta.coGuideEmail) : "") + " |",
      "| 09. Head of Department (Name, Mobile & Email) | " + (meta.hodName || "[HOD Name]") + " | Tel: " + (meta.hodPhone || "__________") + " | " + (meta.hodEmail || "____________") + " |",
      "| 10-13. Brief Review, Case Proforma, Consent & Signatories | Enclosed in Protocol Sections below (Witnessed ICF & Institutional Approvals) |"
    ];
    return {
      heading: "IEC Submission Checklist & Dissertation Registration Proforma",
      text: lines.join("\n\n").replace(/\n\n\|/g, "\n|").replace(/\|\n\n/g, "|\n"),
      isFrontMatter: true,
      pageBreakBefore: true
    };
  }

  /* RUHS / Rajasthan style Principal Covering Letter + HOD Allotment Table + 1-4 Endorsement Form */
  function buildRuhsAllotmentSection(title, metaInput) {
    var meta = cleanMeta(metaInput);
    var uObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var univ = meta.universityName || (uObj && uObj.name) || "Rajasthan University of Health Sciences, Jaipur";
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Name of Medical College & Hospital]";
    var cand = meta.candidate || "[Postgraduate Candidate]";
    var guide = meta.guide || "[Thesis Guide]";
    var hod = meta.hodName || guide || "[Head of Department]";
    var deg = (meta.degree || "M.D. / M.S.") + " (" + resolvedSpecialty(meta) + ")";
    var lines = [
      "**LETTER 1: CANDIDATE APPLICATION TO PRINCIPAL / DEAN (THROUGH PROPER CHANNEL)**",
      "From: " + cand + ", Postgraduate Student, " + dept + ", " + inst + ".",
      "To: The Principal / Dean, " + inst + " (Through Proper Channel).",
      "**Subject:** Submission of synopsis for registration of thesis topic.",
      "Respected Sir/Madam, In partial fulfillment of the " + deg + " course, I am submitting my synopsis titled **\"" + title + "\"** under the guidance of **" + guide + "**. I kindly request you to forward the synopsis in the prescribed format to **" + univ + "** for approval.",
      "Signature of Candidate: __________________   |   Forwarded & Recommended: Guide & HOD Signatures: __________________",
      "**LETTER 2: DEPARTMENTAL TOPIC ALLOTMENT FORWARDING TO REGISTRAR**",
      "From: Head of Department, " + dept + ", " + inst + ". To: The Registrar, " + univ + " (Through Proper Channel).",
      "As per university regulations for thesis topic registration, the Departmental Official Registration Committee has allotted the following topic:",
      "| Name of Postgraduate Student | Allotted Dissertation Topic | Guide & Designation |",
      "|---|---|---|",
      "| " + cand + (meta.regNo ? (" (Reg: " + meta.regNo + ")") : "") + (meta.enrollmentNo ? (" | Enrol: " + meta.enrollmentNo) : "") + (meta.dateOfExamDue ? (" | Exam due: " + meta.dateOfExamDue) : "") + " | " + title + " | " + guide + (meta.guideDesignation ? (" (" + meta.guideDesignation + ")") : "") + " |",
      "**REGISTRATION ENDORSEMENT PROFORMA**",
      "| S.No. | Endorsement / Particulars | Remarks / Name & Signature |",
      "|---|---|---|",
      "| 1 | Signature of the Candidate | ________________________ (" + cand + ") |",
      "| 2 | Remarks of the Guide | RECOMMENDED AND FORWARDED |",
      "| 3.1 | Guide Name, Designation & Signature | " + guide + (meta.guideDesignation ? (", " + meta.guideDesignation) : "") + "  |  Sign: ____________ |",
      "| 3.2 | Co-Guide (if any) & Signature | " + (meta.coGuide || "No / Not applicable") + "  |  Sign: ____________ |",
      "| 3.3 | Head of Department & Signature | " + hod + "  |  Sign: ____________ |",
      "| 4 | Remarks & Signature of Chairman / Principal | " + (meta.principalName || "________________") + "  |  Seal & Sign: ____________ |"
    ];
    return {
      heading: "University Topic Allotment & Proper Channel Forwarding Forms",
      text: lines.join("\n\n").replace(/\n\n\|/g, "\n|").replace(/\|\n\n/g, "|\n"),
      isFrontMatter: true,
      pageBreakBefore: true
    };
  }

  /* Protocol Institutional Front-Matter: Forwarding Letter + Undertaking + Optional AMC IEC Checklist + RUHS Allotment */
  function buildProtocolFrontSections(title, metaInput, ctx) {
    var meta = cleanMeta(metaInput);
    ctx = ctx || {};
    var sections = [];
    if (meta.includeIecChecklist) {
      sections.push(buildIecChecklistAndProformaSection(title, meta));
    }
    if (meta.includeRuhsAllotmentSheet) {
      sections.push(buildRuhsAllotmentSection(title, meta));
    }
    var uObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var regAddr = meta.registrarAddress || (uObj && uObj.registrarAddress) ||
      ("The Registrar,\n" + (meta.universityName || "[University / Examining Body Name]") + (meta.universityCity ? ("\n" + meta.universityCity) : ""));
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Name of Institution / Teaching Hospital]";
    var cand = meta.candidate || "[Name of Postgraduate Candidate]";
    var regNo = meta.regNo || "[University / NBEMS Reg. No.]";
    var doj = meta.dateOfJoining || "[DD/MM/YYYY]";
    var sess = meta.session || "2025 - 2028";
    var deg = meta.degree || "M.D. / M.S. / DNB";
    var spec = resolvedSpecialty(meta);
    var guide = meta.guide || "[Name & Designation of Guide]";
    var coGuide = meta.coGuide || "";

    if (meta.includeForwardingLetter) {
      var fwdLines = [
        "**To,**",
        regAddr + ".",
        "**Through Proper Channel** (Principal / Dean / Head of Institution & Head of Department)",
        "**Subject:** Submission of Postgraduate Thesis Protocol / Plan for Dissertation entitled \"" + title + "\".",
        "Respected Sir/Madam,",
        "I am enclosing herewith the structured research protocol / plan for dissertation for my " + deg + " (" + spec + ") course for your kind perusal, approval, and onward registration.",
        "- **Name of Candidate:** " + cand,
        "- **University / Provisional Registration No.:** " + regNo,
        "- **Date of Joining Postgraduate Course:** " + doj,
        "- **Academic Batch / Session:** " + sess,
        "- **Department & Institution:** " + dept + ", " + inst,
        "- **Name of Supervisor / Guide:** " + guide + (meta.guideDesignation ? (" (" + meta.guideDesignation + ")") : ""),
        (coGuide ? ("- **Name of Co-Guide:** " + coGuide + (meta.coGuideDesignation ? (" (" + meta.coGuideDesignation + ")") : "")) : ""),
        "- **IEC / Scientific Clearance Status:** " + (meta.approvalNo || "Pending Institutional Scientific & Ethics Committee clearance before recruitment"),
        "I assure you that the proposed study shall adhere strictly to institutional academic regulations, ICMR National Ethical Guidelines for Biomedical and Health Research Involving Human Participants, and Good Clinical Practice standards.",
        "Thanking you.",
        "**Place:** " + (meta.place || meta.universityCity || "________________") + "   |   **Date:** " + todayDdMmYyyy(),
        "**Signature of Candidate:** ________________________ (" + cand + ")",
        "**Signature of Guide:** ________________________ (" + guide + ")",
        "**Forwarded by:** Head of Department (Signature & Seal)   |   Principal / Head of Institution (Signature & Seal)"
      ].filter(function (ln) { return ln !== ""; }).join("\n\n");
      sections.push({
        heading: "Forwarding Letter to University / Examining Body",
        text: fwdLines,
        isFrontMatter: true,
        pageBreakBefore: true
      });
    }

    if (meta.includeUndertaking) {
      var undText = [
        "**DECLARATION & UNDERTAKING BY THE CANDIDATE AND SUPERVISOR**",
        "We, the undersigned Candidate and Thesis Guide/Supervisor, hereby jointly submit this research undertaking for the thesis protocol titled \"" + title + "\" in " + dept + ", " + inst + ":",
        "- **1. Originality & Period of Research:** The proposed work is genuine, non-duplicative clinical/academic research to be conducted over a period of " + (ctx.duration || "18 months") + " (" + sess + ") under direct departmental supervision.",
        "- **2. Voluntary Written Informed Consent:** Every study participant (or Legally Acceptable Representative where clinically indicated) will be enrolled only after explaining the study in their vernacular language using the approved Patient Information Sheet and obtaining dated written informed consent.",
        "- **3. Management of Research-Related Injury & Adverse Events:** All study participants shall receive standard clinical care without prejudice if they decline or withdraw. Any adverse event or study-related procedural issue occurring during study participation will be promptly notified to the Institutional Ethics Committee (IEC) and managed per institutional medical care protocols at no extra financial burden to the participant.",
        "- **4. Confidentiality & De-identification:** Direct patient identifiers (name, UHID/CR number, phone number, address) will never be entered into statistical master charts, manuscripts, or electronic datasets. Only anonymized coded study IDs (PT_001, PT_002, ...) will be used.",
        "- **5. Ethical & Prospective Registration Compliance:** Recruitment will commence only after obtaining written approval from both the Scientific Review Committee and the Institutional Ethics Committee, and prospective CTRI registration where applicable.",
        "**Date:** " + todayDdMmYyyy() + "   |   **Place:** " + (meta.place || "________________"),
        "**Signature of Candidate:** ________________________ (" + cand + ")",
        "**Signature of Guide / Supervisor:** ________________________ (" + guide + ")"
      ].join("\n\n");
      sections.push({
        heading: "Undertaking by Candidate and Guide",
        text: undText,
        isFrontMatter: true,
        pageBreakBefore: true
      });
    }
    return sections;
  }

  /* Scientific Review Committee + IEC Approval & 4-Party Institutional Signatures (protocol end section) */
  function buildProtocolApprovalSection(metaInput) {
    var meta = cleanMeta(metaInput);
    var cand = meta.candidate || "[Candidate Name]";
    var guide = meta.guide || "[Guide Name]";
    var hod = meta.hodName || "[Head of Department]";
    var princ = meta.principalName || "[Principal / Dean / Head of Institution]";
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Institution Name]";
    var lines = [
      "**INSTITUTIONAL SCIENTIFIC REVIEW & ETHICS COMMITTEE ENDORSEMENT (1.7 - 1.8)**",
      "",
      "| Approval Body | Status / Protocol Reference No. | Date of Meeting & Sign-off |",
      "|---|---|---|",
      "| Departmental Academic Review | Recommended for Institutional Screening | Date: ____________ |",
      "| Scientific Review Committee (1.8) | " + (meta.scientificApprovalNo || "Submitted / Pending Scientific Review") + " | Date: ____________ |",
      "| Institutional Ethics Committee (1.7) | " + (meta.approvalNo || "Submitted / Pending IEC Clearance before recruitment") + " | Date: ____________ |",
      "",
      "**COMPOSITION & DECLARATION NOTE:**",
      "The Institutional Ethics Committee review and approval letter (carrying committee composition, quorum attendance, chairperson/member-secretary signatures, and valid approval period) shall be annexed prior to initiating patient enrolment.",
      "",
      "**INSTITUTIONAL SIGNATURES FOR SUBMISSION**",
      "",
      "| Role | Name & Designation | Signature & Official Seal |",
      "|---|---|---|",
      "| Postgraduate Candidate | " + cand + (meta.regNo ? (" (Reg: " + meta.regNo + ")") : "") + " | ________________________ |",
      "| Thesis Guide / Supervisor | " + guide + (meta.guideDesignation ? (" (" + meta.guideDesignation + ")") : "") + " | ________________________ |",
      "| Co-Guide (if applicable) | " + (meta.coGuide || "Not applicable / Optional") + " | ________________________ |",
      "| Head of Department | " + hod + " (" + dept + ") | ________________________ |",
      "| Head of Institution / Principal / Dean | " + princ + " (" + inst + ") | ________________________ |"
    ];
    return {
      heading: "28. Scientific Committee, IEC Approval & Institutional Signatures",
      text: lines.join("\n"),
      pageBreakBefore: true
    };
  }

  /* Fill-in-the-blank Case Record Form / Clinical Proforma ready to print in hospitals (specialty-aware) */
  function buildClinicalProformaSection(title, dataVariables, metaInput) {
    var meta = cleanMeta(metaInput);
    var dept = resolvedDepartment(meta);
    var specTxt = (meta.specialty || meta.department || title || "").toLowerCase();
    var inst = meta.institution || "[Teaching Hospital / Institute]";
    var isOphthCrf = /ophthalm|ocular|eye\b|b[\s-]*scan|choroid|retina|cataract|glaucoma|cornea/.test(specTxt);
    var isObgCrf = /obstet|gyn|preg|matern|antenat|labour|fetal/.test(specTxt);
    var lines = [
      "**CASE RECORD FORM / STUDY PROFORMA**",
      "**Study Title:** " + title,
      "**Department & Institute:** " + dept + ", " + inst,
      "",
      "| Administrative Field | Entry Slot |",
      "|---|---|",
      isOphthCrf
        ? "| Participant Study ID (De-identified) | Study Code: PT-______   OPD Reg: OP-______   Visit Date: ____/____/202__ |"
        : "| Participant Study ID (De-identified) | Study Code: PT-______   DOA: ____/____/202__   DOD: ____/____/202__ |",
      "| Demographics & Contact (Offline Log Only) | Age: ____ yrs   Sex: [ ] M  [ ] F  [ ] Other   Occupation: __________ |",
      "| Socioeconomic & Consent | Residence: [ ] Rural  [ ] Urban   Written Consent Obtained: [ ] Yes  [ ] No |",
      "",
      "**CLINICAL EVALUATION, PAST HISTORY & GENERAL EXAMINATION**",
      "",
      "| Clinical Domain | Observations / Recordings |",
      "|---|---|",
      "| Presenting Complaints & Duration | _______________________________________________________________ |",
      isOphthCrf
        ? "| Past & Comorbidity History | DM Duration (yrs): ____   HTN [ ]  CAD [ ]  Nephropathy [ ]  Neuropathy [ ]  Hyperlipidemia [ ] |"
        : "| Past & Comorbidity History | DM [ ]  HTN [ ]  CAD [ ]  CKD [ ]  COPD/Asthma [ ]  TB [ ]  Other: ____________ |",
      "| Personal, Drug & Treatment History | Smoking: Never/Past/Current   Alcohol: Yes/No   Antidiabetic Rx: OHA / Insulin / Both |",
      isOphthCrf
        ? "| Systemic & Anthropometric Baseline | Height: ___ cm   Weight: ___ kg   BMI: ___ kg/m2   BP: ___/___ mmHg |"
        : "| General Examination | Appearance / Build / Nutrition   Pallor [ ]  Icterus [ ]  Cyanosis [ ]  Clubbing [ ]  LN [ ]  Edema [ ] |",
      isOphthCrf
        ? "| Systemic Macro- & Microvascular Check | Foot Ulcer [ ]  Peripheral Pulses Intact [ ]  Pallor [ ]  Pedal Edema [ ] |"
        : "| Baseline Vitals & Anthropometry | PR: ___/min  BP: ___/___ mmHg  RR: ___/min  Temp: ___ F  SpO2: ___%  BMI: ___ kg/m2 |"
    ];
    if (/ophthalm|ocular|eye\b|b[\s-]*scan|choroid|retina|cataract|glaucoma|cornea/.test(specTxt)) {
      lines.push("");
      lines.push("**OPHTHALMIC EXAMINATION SHEET (RIGHT EYE / LEFT EYE)**");
      lines.push("| Ocular Structure / Parameter | Right Eye (RE) | Left Eye (LE) |");
      lines.push("|---|---|---|");
      lines.push("| Presenting Visual Acuity / BCVA | ________________ | ________________ |");
      lines.push("| Lids & Lacrimal Apparatus | ________________ | ________________ |");
      lines.push("| Conjunctiva & Cornea | ________________ | ________________ |");
      lines.push("| Anterior Chamber, Iris & Pupil | ________________ | ________________ |");
      lines.push("| Lens & Intraocular Pressure (IOP, mmHg) | ________________ | ________________ |");
      lines.push("| Extraocular Movements (EOM) | ________________ | ________________ |");
      lines.push("| Fundus / B-Scan Ultrasonography | ________________ | ________________ |");
    } else if (/obstet|gyn|preg|matern|antenat|labour|fetal/.test(specTxt)) {
      lines.push("");
      lines.push("**OBSTETRIC & GYNAECOLOGICAL PROFILE**");
      lines.push("| Obstetric Parameter | Recorded Observation |");
      lines.push("|---|---|");
      lines.push("| Parity Score & Gestational Age | G___ P___ L___ A___   |   LMP: __/__/202__   EDD: __/__/202__   POG: ___ wks |");
      lines.push("| Antenatal Risk / Systemic Exam | BP Series: ________  Presentation / Lie: ________  FHS: ___/min |");
      lines.push("| Delivery & Neonatal Outcome | Mode: Vaginal / LSCS   Apgar 1m/5m: ___/___   Birth Wt: ___ kg   NICU: Yes/No |");
    } else {
      lines.push("| Systemic Examination | CVS: ________  |  RS: ________  |  P/A: ________  |  CNS / GCS (E__V__M__): ________ |");
    }
    var vars = Array.isArray(dataVariables) ? dataVariables : [];
    if (vars.length) {
      lines.push("");
      lines.push("**STUDY-SPECIFIC PARAMETERS, LABORATORY INVESTIGATIONS & SERIAL MONITORING**");
      lines.push("| S.No. | Parameter / Investigation | Baseline (Date/Time) | Follow-up (Date/Time) | Unit / Coding |");
      lines.push("|---|---|---|---|---|");
      for (var i = 0; i < vars.length; i++) {
        var dv = vars[i] || {};
        var lbl = String(dv.label || dv.key || ("Parameter " + (i + 1))).replace(/\|/g, "/");
        var unitTxt = String(dv.unit && dv.unit !== "-" ? dv.unit : "-").replace(/\|/g, "/");
        var codeTxt = String(dv.coding || dv.definition || dv.type || "Entry").replace(/\|/g, "/");
        lines.push("| " + (i + 1) + " | " + lbl + " | ____________ | ____________ | " + unitTxt + " (" + codeTxt + ") |");
      }
    }
    lines.push("");
    if (/ophthalm|ocular|eye\b|b[\s-]*scan|choroid|retina|cataract|glaucoma|cornea/.test(specTxt)) {
      lines.push("**Ocular Outcome & Management:** BCVA RE: ____  LE: ____   ETDRS Grade: ________   Anti-VEGF [ ]  Laser PRP [ ]  Observation [ ]   Follow-up IOP (RE/LE): ___ / ___ mmHg");
    } else if (/obstet|gyn|preg|matern|antenat|labour|fetal/.test(specTxt)) {
      lines.push("**Maternal & Perinatal Outcome:** Live Birth [ ]  NICU Admission [ ]  Maternal Complication: ________   Discharge POD: ____");
    } else {
      lines.push("**Clinical Course, Complications & Final Outcome:** Recovery [ ]  ICU/Ventilation [ ]  Mortality [ ]  Duration (days): ____");
    }
    lines.push("");
    lines.push("**Recorded by (Signature):** ___________________  |  **Date:** ___/___/202__");
    return {
      heading: "Annexure I. Clinical Case Record Form (Fillable Proforma)",
      text: lines.join("\n"),
      pageBreakBefore: true
    };
  }

  /* Reads saved Consent from localStorage if authored in Start/Plan screen, else builds full ICMR Bilingual PIS+ICF */
  function readSavedConsentText(pid) {
    if (!pid || typeof localStorage === "undefined" || !localStorage || typeof localStorage.getItem !== "function") return null;
    var keys = ["smd_rmd_consent_" + pid, "smd_rmd_consent_v1_" + pid];
    for (var i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (raw) {
          var obj = JSON.parse(raw);
          if (obj && (obj.englishText || obj.translatedText || obj.pis || obj.icf)) return obj;
        }
      } catch (e) {}
    }
    return null;
  }

  function vernacularTemplateBlock(langName, title, pi, inst, tpls) {
    if (!tpls) return "";
    var code = CONSENT_LANG_CODES[langName];
    var entry = code && tpls[code];
    if (!entry) return "";
    var hd = entry.headings || {};
    var out = [];
    out.push("**" + (hd.informedConsentForm || "Informed Consent Form") + " (" + (entry.name || langName) + ")**");
    out.push((hd.title || "Title") + ": " + title + "   |   " + pi + ", " + inst);
    var stmts = Array.isArray(entry.statements) ? entry.statements : [];
    for (var i = 0; i < stmts.length; i++) {
      out.push("- [ ] " + stmts[i]);
    }
    if (entry.signature) out.push(entry.signature);
    if (entry.witness) out.push(entry.witness);
    if (entry.date) out.push(entry.date);
    return out.join("\n\n");
  }

  function buildBilingualConsentSection(title, metaInput, savedConsent, ctx) {
    var meta = cleanMeta(metaInput);
    ctx = ctx || {};
    var saved = savedConsent || (ctx.projectId ? readSavedConsentText(ctx.projectId) : null);
    var lang = (saved && saved.language) || meta.consentLanguage || "Hindi";
    var lang2 = meta.secondConsentLanguage && meta.secondConsentLanguage !== lang ? meta.secondConsentLanguage : "";
    var pi = meta.candidate || "[Principal Investigator Name]";
    var piContact = meta.mobile ? (" (Tel: " + meta.mobile + ")") : "";
    var guide = meta.guide || "[Thesis Guide Name]";
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Teaching Hospital / Institute]";
    var iecNote = meta.approvalNo || "[IEC Member Secretary Contact & Reference Number]";
    var forPdf = !!ctx.forPdf;
    var tpls = syncConsentTemplates();

    var lines = [];
    lines.push("**PART I: PARTICIPANT INFORMATION SHEET (ENGLISH & VERNACULAR: " + lang.toUpperCase() + (lang2 ? (" + " + lang2.toUpperCase()) : "") + ")**");
    lines.push("");
    if (saved && (saved.englishText || saved.pis)) {
      lines.push(String(saved.englishText || saved.pis).trim());
    } else {
      lines.push("- **1. Title of Research Study:** " + title);
      lines.push("- **2. Principal Investigator & Place of Study:** " + pi + piContact + " (supervised by " + guide + "), " + dept + ", " + inst + ".");
      lines.push("- **3. Purpose, Events & Responsibilities:** You are invited to take part in an academic clinical research study. Participation involves routine clinical assessment, history recording, and standard diagnostic investigations scheduled during care. Please provide accurate medical information and report any new symptoms.");
      lines.push("- **4. Voluntary Participation & Right to Withdraw:** Participation is completely voluntary. You may refuse or withdraw at any time without giving a reason, and your medical care at " + inst + " will continue without prejudice.");
      lines.push("- **5. Cost, Risks & Compensation:** There are no extra participant costs beyond routine care. Any study-related adverse event or injury will receive prompt institutional medical care per IEC norms.");
      lines.push("- **6. Confidentiality & New Findings:** Records remain strictly confidential; your name or hospital ID will never be published. Any new study findings affecting your willingness to continue will be communicated promptly.");
      lines.push("- **7. Contacts for Grievances / Questions:** Principal Investigator: " + pi + piContact + " | Institutional Ethics Committee: " + iecNote + ".");
    }
    lines.push("");
    lines.push("**PART II: INFORMED CONSENT FORM (ICF) & DECLARATION**");
    lines.push("");
    lines.push("**Confidential ID:** PT-______   |   **Participant Initials:** ______   |   **Date:** ___/___/202__");
    lines.push("");
    lines.push("- [ ] I confirm that I have read / had read and explained to me the Participant Information Sheet in a language I understand (" + lang + " / English) and had my questions answered satisfactorily.");
    lines.push("- [ ] I understand my participation is voluntary and I am free to withdraw at any time without affecting my medical care or legal rights.");
    lines.push("- [ ] I permit authorized Ethics Committee and regulatory personnel to inspect my hospital records for verification without revealing my identity in publications.");
    lines.push("- [ ] I agree to participate and consent to anonymized scientific use of study findings.");
    lines.push("");
    lines.push("**VERNACULAR TRANSLATION BLOCK (" + lang.toUpperCase() + (lang2 ? (" & " + lang2.toUpperCase()) : "") + ")**");
    lines.push("");
    if (forPdf) {
      var lowLang = String(lang || "").toLowerCase();
      if (lowLang.indexOf("kannada") >= 0) {
        var knTplBlock = (saved && saved.translatedText)
          ? String(saved.translatedText).trim()
          : vernacularTemplateBlock("Kannada", title, pi + piContact, dept + ", " + inst, tpls);
        if (knTplBlock && /[\u0C80-\u0CFF]/.test(knTplBlock)) {
          lines.push(knTplBlock);
        } else {
          lines.push("**\u0CB8\u0CAE\u0CCD\u0CAE\u0CA4\u0CBF \u0CAA\u0CA4\u0CCD\u0CB0 (\u0C95\u0CA8\u0CCD\u0CA8\u0CA1) - \u0CAD\u0CBE\u0C97\u0CB5\u0CB9\u0CBF\u0CB8\u0CC1\u0CB5\u0CB5\u0CB0 \u0CAE\u0CBE\u0CB9\u0CBF\u0CA4\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB2\u0CBF\u0C96\u0CBF\u0CA4 \u0CB8\u0CAE\u0CCD\u0CAE\u0CA4\u0CBF:**");
          lines.push("- [ ] \u0C88 \u0CB8\u0C82\u0CB6\u0CCB\u0CA7\u0CA8\u0CBE \u0C85\u0CA7\u0CCD\u0CAF\u0CAF\u0CA8\u0CA6 \u0C89\u0CA6\u0CCD\u0CA6\u0CC7\u0CB6, \u0CB5\u0CBF\u0CA7\u0CBE\u0CA8 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0C82\u0CAD\u0CBE\u0CB5\u0CCD\u0CAF \u0C85\u0CAA\u0CBE\u0CAF\u0C97\u0CB3 \u0CAC\u0C97\u0CCD\u0C97\u0CC6 \u0CA8\u0CA8\u0CCD\u0CA8 \u0CAD\u0CBE\u0CB7\u0CC6\u0CAF\u0CB2\u0CCD\u0CB2\u0CBF (\u0C95\u0CA8\u0CCD\u0CA8\u0CA1) \u0CB8\u0C82\u0CAA\u0CC2\u0CB0\u0CCD\u0CA3\u0CB5\u0CBE\u0C97\u0CBF \u0CB5\u0CBF\u0CB5\u0CB0\u0CBF\u0CB8\u0CB2\u0CBE\u0C97\u0CBF\u0CA6\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA8\u0CA8\u0CCD\u0CA8 \u0C8E\u0CB2\u0CCD\u0CB2\u0CBE \u0CAA\u0CCD\u0CB0\u0CB6\u0CCD\u0CA8\u0CC6\u0C97\u0CB3\u0CBF\u0C97\u0CC6 \u0CB8\u0CAE\u0CBE\u0CA7\u0CBE\u0CA8\u0C95\u0CB0 \u0C89\u0CA4\u0CCD\u0CA4\u0CB0 \u0CB8\u0CBF\u0C95\u0CCD\u0C95\u0CBF\u0CA6\u0CC6.");
          lines.push("- [ ] \u0C88 \u0C85\u0CA7\u0CCD\u0CAF\u0CAF\u0CA8\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0CA8\u0CA8\u0CCD\u0CA8 \u0CAD\u0CBE\u0C97\u0CB5\u0CB9\u0CBF\u0CB8\u0CC1\u0CB5\u0CBF\u0C95\u0CC6 \u0CB8\u0C82\u0CAA\u0CC2\u0CB0\u0CCD\u0CA3 \u0CB8\u0CCD\u0CB5\u0CAF\u0C82\u0CAA\u0CCD\u0CB0\u0CC7\u0CB0\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF\u0CA6\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAF\u0CBE\u0CB5 \u0CB8\u0CAE\u0CAF\u0CA6\u0CB2\u0CCD\u0CB2\u0CBE\u0CA6\u0CB0\u0CC2 \u0C95\u0CBE\u0CB0\u0CA3 \u0CA8\u0CC0\u0CA1\u0CA6\u0CC6 \u0CB9\u0CBF\u0C82\u0CA6\u0C95\u0CCD\u0C95\u0CC6 \u0CAA\u0CA1\u0CC6\u0CAF\u0CB2\u0CC1 \u0CA8\u0CA8\u0C97\u0CC6 \u0CB8\u0CCD\u0CB5\u0CBE\u0CA4\u0C82\u0CA4\u0CCD\u0CB0\u0CCD\u0CAF\u0CB5\u0CBF\u0CA6\u0CC6.");
          lines.push("- [ ] \u0CA8\u0CA8\u0CCD\u0CA8 \u0CB5\u0CC8\u0CAF\u0C95\u0CCD\u0CA4\u0CBF\u0C95 \u0C97\u0CC1\u0CB0\u0CC1\u0CA4\u0CC1 \u0C97\u0CCB\u0CAA\u0CCD\u0CAF\u0CB5\u0CBE\u0C97\u0CBF\u0CB0\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6; \u0CB5\u0CC8\u0CA6\u0CCD\u0CAF\u0C95\u0CC0\u0CAF \u0CA6\u0CBE\u0C96\u0CB2\u0CC6\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA8\u0CC8\u0CA4\u0CBF\u0C95 \u0CB8\u0CAE\u0CBF\u0CA4\u0CBF \u0CAA\u0CB0\u0CBF\u0CB6\u0CC0\u0CB2\u0CA8\u0CC6\u0C97\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB5\u0CC8\u0C9C\u0CCD\u0C9E\u0CBE\u0CA8\u0CBF\u0C95 \u0CAA\u0CCD\u0CB0\u0C95\u0C9F\u0CA3\u0CC6\u0C97\u0CC6 \u0CA8\u0CBE\u0CA8\u0CC1 \u0CB8\u0CAE\u0CCD\u0CAE\u0CA4\u0CBF \u0CA8\u0CC0\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CC7\u0CA8\u0CC6.");
        }
      } else {
        lines.push("Participant confirmed explanation in " + lang + (lang2 ? (" / " + lang2) : "") + " (WinAnsi PDF transliteration notice: use Word (.docx) export to print native Brahmic/Indic Unicode script sheets for participant signatures).");
      }
    } else if (saved && saved.translatedText) {
      lines.push(String(saved.translatedText).trim());
    } else {
      var v1 = vernacularTemplateBlock(lang, title, pi + piContact, dept + ", " + inst, tpls);
      var v2 = lang2 ? vernacularTemplateBlock(lang2, title, pi + piContact, dept + ", " + inst, tpls) : "";
      if (v1 || v2) {
        if (v1) lines.push(v1);
        if (v2) lines.push(v2);
      } else {
        lines.push("Attach verified " + lang + " translation from ResearchMD Plan -> Informed Consent prior to IEC submission.");
      }
    }
    lines.push("");
    lines.push("| Signatory Role | Name (in Block Letters) | Signature / LTI | Date |");
    lines.push("|---|---|---|---|");
    lines.push("| Participant | ____________________ | ____________________ | ___/___/202__ |");
    lines.push("| Legally Acceptable Representative (if participant unable) | ____________________ (Rel: _______) | ____________________ | ___/___/202__ |");
    lines.push("| Witness 1 / Impartial Witness (mandatory if non-literate) | ____________________ | ____________________ | ___/___/202__ |");
    lines.push("| Witness 2 (optional / institutional witness) | ____________________ | ____________________ | ___/___/202__ |");
    lines.push("| Person Explaining Consent / Principal Investigator | " + pi + " | ____________________ | ___/___/202__ |");
    return {
      heading: "Annexure II. Bilingual Participant Information Sheet & Informed Consent Form",
      text: lines.join("\n"),
      pageBreakBefore: true
    };
  }

  /* Final Thesis Preliminary Pages (Candidates, Guide, HOD, Principal, Copyright, Plagiarism, Acknowledgement, Abbreviations, Key) */
  function buildThesisPreliminarySections(title, metaInput, opts) {
    var meta = cleanMeta(metaInput);
    opts = opts || {};
    var cand = meta.candidate || "[Candidate Name]";
    var regNo = meta.regNo || "[University / NBEMS Registration No.]";
    var deg = meta.degree || "Doctor of Medicine (M.D.)";
    var spec = resolvedSpecialty(meta);
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Name of Medical College / Teaching Hospital]";
    var uObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var univ = meta.universityName || (uObj && uObj.name) || "[University Name]";
    var guide = meta.guide || "[Thesis Guide Name]";
    var guideDesig = meta.guideDesignation ? (", " + meta.guideDesignation) : "";
    var coGuide = meta.coGuide ? (meta.coGuide + (meta.coGuideDesignation ? (", " + meta.coGuideDesignation) : "")) : "";
    var hod = meta.hodName || "[Name of Head of Department]";
    var princ = meta.principalName || "[Name of Principal / Dean / Head of Institution]";
    var sess = meta.session || "2025 - 2028";
    var place = meta.place || meta.universityCity || "________________";
    var dt = todayDdMmYyyy();
    var canRules = !!(uObj && rulesApplicable(uObj, meta) && uObj.rules);
    var rawThesis = (canRules && uObj.rules.thesis) ? uObj.rules.thesis : null;
    var certMap = null;
    if (rawThesis) {
      certMap = isPhdDegree(meta)
        ? extendSimple(rawThesis.certificateWordingVerbatim, rawThesis.phdCertificateWordingVerbatim)
        : (uObj.ruleScope !== "phd_only" ? rawThesis.certificateWordingVerbatim : null);
    }
    var interpCtx = {
      title: title,
      candidate: cand,
      regNo: regNo,
      degree: deg,
      specialty: spec,
      department: dept,
      institution: inst,
      universityName: univ,
      guide: guide + guideDesig,
      coGuide: coGuide,
      hodName: hod,
      principalName: princ,
      session: sess
    };
    var prelims = [];
    if (meta.includeDedication && meta.dedication) {
      prelims.push({
        heading: "Dedication",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: "**" + meta.dedication.toUpperCase() + "**"
      });
    }

    if (meta.includeCertificates) {
      var declBody = (certMap && certMap.declaration)
        ? interpolateUniversityText(certMap.declaration, interpCtx)
        : ("I hereby declare that this dissertation / thesis entitled **\"" + title + "\"** is a bonafide and genuine research work carried out by me under the guidance of **" + guide + guideDesig + "**" +
            (coGuide ? (" and co-guidance of **" + coGuide + "**") : "") + " in the **" + dept + ", " + inst + "**, in partial fulfillment of the regulations for the award of the degree of **" + deg + " in " + spec + "** of **" + univ + "**.\n\n" +
            "I further declare that no part of this thesis has been submitted previously for the award of any other degree or diploma to any university or examining body.");
      prelims.push({
        heading: "Declaration by the Candidate",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          declBody,
          "",
          "**Place:** " + place + "          **Date:** " + dt,
          "",
          "**Signature of the Candidate:** ________________________",
          "",
          cand + " (Reg. No.: " + regNo + ")",
          "",
          dept + ", " + inst
        ].join("\n")
      });

      var guideBody = (certMap && certMap.guideCertificate)
        ? interpolateUniversityText(certMap.guideCertificate, interpCtx)
        : ("This is to certify that the dissertation entitled **\"" + title + "\"** is a bonafide research work done by **" + cand + "** (Reg. No.: " + regNo + ") under my direct supervision and guidance in the **" + dept + ", " + inst + "**, in partial fulfillment of the regulations of **" + univ + "** for the award of **" + deg + " in " + spec + "** (" + sess + ").\n\n" +
            "To the best of my knowledge and belief, the observations and results recorded herein represent authentic clinical work conducted by the candidate.");
      prelims.push({
        heading: "Certificate by the Thesis Guide",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          guideBody,
          "",
          "**Place:** " + place + "          **Date:** " + dt,
          "",
          "**Signature of Thesis Guide:** ________________________",
          "",
          guide + guideDesig,
          "",
          (coGuide ? ("**Signature of Co-Guide:** ________________________ (" + coGuide + ")") : "")
        ].join("\n")
      });

      var endBody = (certMap && (certMap.hodCertificate || certMap.principalCertificate))
        ? interpolateUniversityText(certMap.hodCertificate || certMap.principalCertificate, interpCtx)
        : ("This is to certify that the dissertation entitled **\"" + title + "\"** represents bonafide research work carried out by **" + cand + "** (Reg. No.: " + regNo + ") in the **" + dept + ", " + inst + "**, under the supervision of **" + guide + "**.\n\n" +
            "The institutional facilities and clinical material required for completing this study were duly provided by the department and hospital.");
      prelims.push({
        heading: "Endorsement by Head of Department and Head of Institution",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          endBody,
          "",
          "**Place:** " + place + "          **Date:** " + dt,
          "",
          "| Authority | Name & Designation | Signature & Official Seal |",
          "|---|---|---|",
          "| Head of Department | " + hod + ", " + dept + " | ________________________ |",
          "| Head of Institution / Principal / Dean | " + princ + ", " + inst + " | ________________________ |"
        ].join("\n")
      });

      var copyBody = (certMap && certMap.copyright)
        ? interpolateUniversityText(certMap.copyright, interpCtx)
        : ("I hereby declare that **" + univ + "** shall have the rights to preserve, use, and disseminate this dissertation entitled **\"" + title + "\"** in print or electronic format for academic and research reference purposes, in accordance with university copyright regulations.");
      prelims.push({
        heading: "Copyright Declaration",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          copyBody,
          "",
          "**Place:** " + place + "          **Date:** " + dt,
          "",
          "**Signature of the Candidate:** ________________________",
          "",
          cand + " (Reg. No.: " + regNo + ")"
        ].join("\n")
      });
    }

    if (meta.includePlagiarismCert) {
      var plagMeta = (rawThesis && rawThesis.plagiarism) ? rawThesis.plagiarism : null;
      var plagToolEff = (meta.plagiarismTool && meta.plagiarismTool !== "DrillBit / Turnitin")
        ? meta.plagiarismTool
        : ((plagMeta && plagMeta.toolNamed) ? String(plagMeta.toolNamed).replace(/\s*\[[^\]]*(?:spelled|duplicated|in document)[^\]]*\]/ig, "").trim() : "DrillBit / Turnitin / iThenticate");
      var plagPctDefault = (plagMeta && typeof plagMeta.limitPercent === "number")
        ? ("_____% (University norm: <= " + plagMeta.limitPercent + "%)")
        : "_____% (Within permissible <10% UGC / University norm)";
      var plagIntro = (certMap && certMap.plagiarism)
        ? interpolateUniversityText(certMap.plagiarism, interpCtx)
        : ("This is to certify that the dissertation entitled **\"" + title + "\"** submitted by **" + cand + "** (Reg. No.: " + regNo + "), **" + dept + ", " + inst + "**, has been screened for similarity index prior to final submission.");
      prelims.push({
        heading: "Plagiarism Verification Certificate",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          plagIntro,
          "",
          "| Screening Parameter | Recorded Value |",
          "|---|---|",
          "| Similarity Detection Software Used | " + plagToolEff + " |",
          "| Reported Similarity Index (%) | " + (meta.plagiarismPercent || plagPctDefault) + " |",
          "| Date of Check | " + dt + " |",
          "| Institutional Ethics Committee Approval Ref. | " + (meta.approvalNo || "[IEC Ref No. & Date]") + " |",
          "",
          "**Verified & Certified by:**",
          "",
          "**Signature of Candidate**                      **Signature of Thesis Guide / Nodal Officer**",
          "(" + cand + ")                                   (" + guide + ")"
        ].join("\n")
      });
    }

    prelims.push({
      heading: "Acknowledgement",
      isFrontMatter: true,
      pageBreakBefore: true,
      text: [
        "I express my deep sense of gratitude and sincere respect to my esteemed Thesis Guide, **" + guide + guideDesig + "**" +
          (coGuide ? (", and my Co-Guide, **" + coGuide + "**") : "") + ", for their constant inspiration, scholarly criticism, patient supervision, and invaluable guidance throughout this research work.",
        "",
        "I am sincerely grateful to **" + hod + "**, Head of the **" + dept + "**, and **" + princ + "**, Head of **" + inst + "**, for granting permission and institutional facilities to carry out this dissertation.",
        "",
        "I extend my heartfelt thanks to my faculty teachers, departmental colleagues, nursing and laboratory staff, and above all, the study participants and their families without whose cooperation this thesis would not have been possible.",
        "",
        cand
      ].join("\n")
    });

    var tocRows = [
      "| S.No. | Chapter / Particular | Page No. |",
      "|---|---|---|",
      "| i | Declaration by the Candidate | i |",
      "| ii | Certificate by the Thesis Guide | ii |",
      "| iii | Endorsement by HOD and Head of Institution | iii |",
      "| iv | Acknowledgement | iv |",
      "| v | List of Abbreviations | vi |"
    ];
    if (rawThesis && Array.isArray(rawThesis.bodyChaptersInOrder) && rawThesis.bodyChaptersInOrder.length >= 3) {
      for (var tci = 0; tci < rawThesis.bodyChaptersInOrder.length; tci++) {
        var chLabel = String(rawThesis.bodyChaptersInOrder[tci] || "")
          .replace(/\s*\[[^\]]*(?:duplicated|spelled|in document)[^\]]*\]/ig, "")
          .replace(/\|/g, "/")
          .trim();
        if (chLabel) tocRows.push("| " + (tci + 1) + " | " + chLabel + " | " + (tci === 0 ? "1" : "-") + " |");
      }
      tocRows.push("| " + (rawThesis.bodyChaptersInOrder.length + 1) + " | Annexures (Clinical Proforma, Consent Form, Masterchart Key) | - |");
    } else {
      tocRows.push("| 1 | Introduction | 1 |");
      tocRows.push("| 2 | Aims and Objectives | 2 |");
      tocRows.push("| 3 | Review of Literature | 3 |");
      tocRows.push("| 4 | Material and Methods | 4 |");
      tocRows.push("| 5 | Observations and Results (Tables & Graphs) | 5 |");
      tocRows.push("| 6 | Discussion | 6 |");
      tocRows.push("| 7 | Summary and Conclusion | 7 |");
      tocRows.push("| 8 | References | 8 |");
      tocRows.push("| 9 | Annexures I-III (CRF Proforma, Consent Form, Key to Masterchart) | 9 |");
    }
    prelims.push({
      heading: "Table of Contents",
      isFrontMatter: true,
      pageBreakBefore: true,
      text: tocRows.join("\n")
    });

      if (Array.isArray(opts.abbreviations) && opts.abbreviations.length) {
      var abbLines = [
        "| Abbreviation | Full Form |",
        "|---|---|"
      ];
      for (var ai = 0; ai < opts.abbreviations.length; ai++) {
        var row = opts.abbreviations[ai];
        if (row && row.abbr && row.full) {
          abbLines.push("| " + String(row.abbr).replace(/\|/g, "/") + " | " + String(row.full).replace(/\|/g, "/") + " |");
        }
      }
      if (abbLines.length > 2) {
        prelims.push({
          heading: "List of Abbreviations",
          isFrontMatter: true,
          pageBreakBefore: true,
          text: abbLines.join("\n")
        });
      }
    } else {
      prelims.push({
        heading: "List of Abbreviations",
        isFrontMatter: true,
        pageBreakBefore: true,
        text: [
          "| Abbreviation | Full Form |",
          "|---|---|",
          "| BMI | Body Mass Index |",
          "| CI | Confidence Interval |",
          "| CRF | Case Record Form |",
          "| CTRI | Clinical Trials Registry - India |",
          "| GCP | Good Clinical Practice |",
          "| ICF / PIS | Informed Consent Form / Patient Information Sheet |",
          "| ICMR | Indian Council of Medical Research |",
          "| IEC | Institutional Ethics Committee |",
          "| IQR | Interquartile Range |",
          "| OR / RR | Odds Ratio / Risk Ratio |",
          "| SD | Standard Deviation |"
        ].join("\n")
      });
    }

    return prelims;
  }

  function stripMdForAbstract(s) {
    return String(s || "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^\s*\|.*\|\s*$/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function trimToWords(txt, maxWords) {
    var clean = stripMdForAbstract(txt);
    if (!clean) return "";
    var words = clean.split(/\s+/);
    if (words.length <= maxWords) return clean;
    var sliced = words.slice(0, maxWords).join(" ");
    var lastDot = sliced.lastIndexOf(".");
    if (lastDot > Math.floor(sliced.length * 0.55)) {
      return sliced.slice(0, lastDot + 1);
    }
    return sliced.replace(/[,;:\-]+$/, "") + ".";
  }

  function countWords(txt) {
    var clean = stripMdForAbstract(txt);
    return clean ? clean.split(/\s+/).length : 0;
  }

  function parseAbstractSubsections(absText) {
    var out = { introduction: "", methodology: "", results: "", conclusion: "" };
    var lines = String(absText || "").split(/\r?\n/);
    var cur = "";
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var m = line.match(/^(?:\*\*)?(Introduction|Background|Aim(?:s)?(?:\s+and\s+Objectives?)?|Method(?:s|ology)?|Materials\s+and\s+Methods|Results?|Observations(?:\s+and\s+Results)?|Conclusions?|Summary)(?:\*\*)?\s*[:\-]\s*(.*)$/i);
      if (m) {
        var key = m[1].toLowerCase();
        if (key.indexOf("intro") === 0 || key.indexOf("back") === 0 || key.indexOf("aim") === 0) cur = "introduction";
        else if (key.indexOf("meth") === 0 || key.indexOf("mat") === 0) cur = "methodology";
        else if (key.indexOf("res") === 0 || key.indexOf("obs") === 0) cur = "results";
        else cur = "conclusion";
        if (m[2]) out[cur] = (out[cur] ? out[cur] + " " : "") + m[2].trim();
      } else if (cur) {
        out[cur] = (out[cur] ? out[cur] + " " : "") + line;
      }
    }
    return out;
  }

  function findSectionText(secs, patterns) {
    for (var i = 0; i < (secs || []).length; i++) {
      var h = String(secs[i] && secs[i].heading || "").toLowerCase();
      for (var p = 0; p < patterns.length; p++) {
        if (h.indexOf(patterns[p]) !== -1) {
          var t = String(secs[i].text || "").trim();
          if (t) return t;
        }
      }
    }
    return "";
  }

  function extractMedicalKeywords(title, absRaw, secs) {
    var src = String(absRaw || "");
    var kwMatch = src.match(/Keywords?\s*[:\-]\s*([^\n]+)/i);
    if (kwMatch && kwMatch[1]) {
      return kwMatch[1].replace(/\s*,\s*/g, "; ").trim();
    }
    var txt = (String(title || "") + " " + src).replace(/[^a-zA-Z0-9\s\-]/g, " ");
    var stop = { "a": 1, "an": 1, "the": 1, "of": 1, "in": 1, "and": 1, "or": 1, "to": 1, "for": 1, "with": 1, "on": 1, "by": 1, "study": 1, "role": 1, "evaluation": 1, "clinical": 1, "patients": 1, "cases": 1, "tertiary": 1, "care": 1, "hospital": 1, "prospective": 1, "observational": 1 };
    var tokens = txt.split(/\s+/);
    var out = [];
    var seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var w = tokens[i].trim();
      var wl = w.toLowerCase();
      if (w.length < 4 || stop[wl] || seen[wl]) continue;
      seen[wl] = true;
      out.push(w);
      if (out.length >= 6) break;
    }
    return out.length ? out.join("; ") : "Clinical outcome; Observational study; Postgraduate research";
  }

  /* University-aware Standalone Structured Abstract (.docx)
     Applies official university word limit, section headings, font, line spacing & margins when documented;
     falls back to RUHS Circular No. 13955 (30/09/2024) standard (~300w, TNR 12pt double-spaced, 1-inch margins). */
  function buildStandaloneAbstractSpec(man, proj, metaInput) {
    man = man || {};
    proj = proj || {};
    var meta = cleanMeta(metaInput || (proj.id ? readMeta(proj.id) : {}));
    var secs = Array.isArray(man.sections) ? man.sections : [];
    var title = String(man.title || proj.title || "Dissertation Abstract").trim();

    var uObj = meta.universityId ? findUniversity(meta.universityId) : null;
    var abRule = (uObj && rulesApplicable(uObj, meta) && uObj.rules && uObj.rules.abstract) ? uObj.rules.abstract : null;
    var targetWords = (abRule && typeof abRule.wordLimit === "number" && abRule.wordLimit >= 150) ? abRule.wordLimit : 300;
    var rawHeadings = (abRule && Array.isArray(abRule.headingsInOrder) && abRule.headingsInOrder.length >= 3)
      ? abRule.headingsInOrder
      : ["Introduction", "Methodology", "Results", "Conclusion"];

    var absRaw = findSectionText(secs, ["abstract"]);
    var parsedAbs = parseAbstractSubsections(absRaw);

    var introSrc = parsedAbs.introduction || findSectionText(secs, ["introduction", "background", "aim", "objective"]) || ("Context and rationale for studying " + title + " in the clinical setting, highlighting the study aim and research gap.");
    var methSrc = parsedAbs.methodology || findSectionText(secs, ["materials and methods", "methodology", "methods"]) || "Observational/clinical study conducted in the study department after Institutional Ethics Committee approval and written informed consent; key clinical, demographic, and outcome parameters were recorded and statistically analysed.";
    var resSrc = parsedAbs.results || findSectionText(secs, ["observations and results", "results", "findings"]) || "Primary study cohort findings, comparative group differences, and statistically significant clinical outcomes are summarised with exact frequencies, means/medians, and p-values.";
    var concSrc = parsedAbs.conclusion || findSectionText(secs, ["conclusion", "summary and conclusion", "summary", "implication"]) || ("Clinical interpretation and practice implication derived from " + title + ".");

    var cand = meta.candidate || "[Candidate Name]";
    var deg = meta.degree || "M.D. / M.S.";
    var spec = resolvedSpecialty(meta);
    var dept = resolvedDepartment(meta);
    var inst = meta.institution || "[Medical College / Institution]";
    var place = meta.place ? (", " + meta.place) : "";
    var guide = meta.guide || "[Thesis Guide Name]";
    var guideDesig = meta.guideDesignation ? (" (" + meta.guideDesignation + ")") : "";
    var coGuide = meta.coGuide || "";
    var coGuideDesig = meta.coGuideDesignation ? (" (" + meta.coGuideDesignation + ")") : "";
    var hod = meta.hodName || "";
    var univ = meta.universityName || "University of Health Sciences";
    var batch = meta.session || "";

    var affLines = [
      "Candidate: " + cand + (meta.regNo ? (" (Reg. No.: " + meta.regNo + ")") : "") + ", Postgraduate Resident (" + deg + " in " + spec + ")",
      "Thesis Guide: " + guide + guideDesig,
      coGuide ? ("Co-Guide: " + coGuide + coGuideDesig) : "",
      hod ? ("Head of Department: " + hod) : "",
      "Department & Institution: " + dept + ", " + inst + place,
      "University: " + univ + (batch ? (" | Academic Session: " + batch) : "")
    ].filter(function (x) { return !!x; }).join("\n");

    var cleanedHeadings = [];
    var proseCount = 0;
    for (var hi = 0; hi < rawHeadings.length; hi++) {
      var rh = String(rawHeadings[hi] || "")
        .replace(/^\s*Ph\.?D\.?(?:\s*synopsis)?\s*abstract\s*only\s*:\s*/i, "")
        .trim();
      if (!rh) continue;
      var isKw = /keyword/i.test(rh);
      cleanedHeadings.push({ label: rh, isKeyword: isKw });
      if (!isKw) proseCount++;
    }
    if (!proseCount) proseCount = 4;

    var outSections = [{ heading: "Author & Affiliation", text: affLines }];
    var totalWords = 0;
    for (var ci = 0; ci < cleanedHeadings.length; ci++) {
      var item = cleanedHeadings[ci];
      if (item.isKeyword) {
        var kwHeading = item.label.replace(/\s*\([^)]*\)\s*/g, "").trim() || "Keywords";
        outSections.push({ heading: kwHeading, text: extractMedicalKeywords(title, absRaw, secs) });
        continue;
      }
      var hl = item.label.toLowerCase();
      var srcTxt = introSrc;
      var share = 0.22;
      if (hl.indexOf("meth") !== -1 || hl.indexOf("mat") !== -1) {
        srcTxt = methSrc;
        share = 0.30;
      } else if (hl.indexOf("res") !== -1 || hl.indexOf("find") !== -1 || hl.indexOf("obs") !== -1) {
        srcTxt = resSrc;
        share = 0.33;
      } else if (hl.indexOf("conc") !== -1 || hl.indexOf("imp") !== -1 || hl.indexOf("summ") !== -1) {
        srcTxt = concSrc;
        share = 0.15;
      } else if (hl.indexOf("hypo") !== -1) {
        srcTxt = introSrc;
        share = 0.15;
      }
      if (proseCount > 4) share = Math.max(0.12, Math.min(0.32, 1.0 / proseCount));
      var budget = Math.max(25, Math.round(targetWords * share));
      var secOutTxt = trimToWords(srcTxt, budget) || srcTxt;
      totalWords += countWords(secOutTxt);
      outSections.push({ heading: item.label, text: secOutTxt });
    }

    var abFontFamily = (abRule && abRule.fontFamily) ? abRule.fontFamily : "times";
    var abFontLabel = (abRule && abRule.fontLabel) ? abRule.fontLabel : "Times New Roman";
    var abBodySz = (abRule && typeof abRule.fontSizePt === "number" && abRule.fontSizePt >= 9) ? Math.round(abRule.fontSizePt * 2) : 24;
    var abHeadSz = (abRule && typeof abRule.headingSizePt === "number" && abRule.headingSizePt >= 10) ? Math.round(abRule.headingSizePt * 2) : 28;
    var abLineSp = (abRule && typeof abRule.lineSpacing === "number" && abRule.lineSpacing >= 1.0) ? abRule.lineSpacing : 2.0;
    var abMarL = (abRule && abRule.marginsInch && typeof abRule.marginsInch.left === "number") ? Math.round(abRule.marginsInch.left * 72) : 72;
    var abMarR = (abRule && abRule.marginsInch && typeof abRule.marginsInch.right === "number") ? Math.round(abRule.marginsInch.right * 72) : 72;
    var abMarT = (abRule && abRule.marginsInch && typeof abRule.marginsInch.top === "number") ? Math.round(abRule.marginsInch.top * 72) : 72;
    var abMarB = (abRule && abRule.marginsInch && typeof abRule.marginsInch.bottom === "number") ? Math.round(abRule.marginsInch.bottom * 72) : 72;
    var ruleSrc = (uObj && abRule)
      ? (uObj.shortName + (uObj.rules.documentYearOrCircular ? (" - " + uObj.rules.documentYearOrCircular) : " Official Abstract Format"))
      : "RUHS Circular 13955 / Indian University Standard (~300 words, TNR 12pt double-spaced)";

    return {
      title: title,
      authorsBlock: affLines,
      wordCount: totalWords,
      wordLimit: targetWords,
      ruleSource: ruleSrc,
      sections: outSections,
      academicStyle: {
        fontFamily: abFontFamily,
        fontLabel: abFontLabel,
        lineSpacing: abLineSp,
        marginLeftPt: abMarL,
        marginRightPt: abMarR,
        marginTopPt: abMarT,
        marginBottomPt: abMarB,
        doubleBorder: false,
        pageBorder: false,
        sectionPageBreak: false,
        romanFrontMatter: false,
        heading1Size: abHeadSz,
        bodySize: abBodySz,
        suppressFooter: true
      }
    };
  }

  function logoPreviewHtml(label, dataUrl, side) {
    return '<div style="border:1px dashed var(--rmd-line);border-radius:8px;padding:8px 10px;background:var(--rmd-surface,#fff);">' +
      '<div style="font-size:12px;font-weight:600;color:var(--rmd-ink);margin-bottom:6px;">' + esc(label) + '</div>' +
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
      (dataUrl
        ? '<img src="' + esc(dataUrl) + '" alt="' + esc(label) + '" style="width:48px;height:48px;object-fit:contain;border:1px solid var(--rmd-line);border-radius:6px;background:#fff;padding:2px;">'
        : '<div style="width:48px;height:48px;border-radius:6px;background:var(--rmd-fill);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--rmd-muted);">No logo</div>') +
      '<label class="rmd-btn rmd-btn-subtle rmd-btn-sm" style="cursor:pointer;margin:0;">Upload PNG/JPG<input type="file" accept="image/png,image/jpeg,image/webp" data-rmd-logo-file="' + side + '" style="display:none;"></label>' +
      (dataUrl ? '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-logo-clear="' + side + '">Remove</button>' : '') +
      '</div></div>';
  }

  /* Live mini visual preview of the academic cover page */
  function renderCoverMiniPreview(title, metaInput, docMode) {
    var cov = buildAcademicCoverSpec(title, metaInput, { docMode: docMode });
    if (cov.style === "modern_card") {
      return '<div style="border:1px solid #cbd5e1;border-top:5px solid #1e40af;border-radius:6px;padding:12px;background:#fff;font-family:sans-serif;font-size:11px;color:#0f172a;">' +
        '<div style="color:#1e40af;font-weight:700;font-size:9px;text-transform:uppercase;margin-bottom:4px;">' + esc(cov.category) + '</div>' +
        '<div style="font-weight:700;font-size:13px;margin-bottom:6px;">' + esc(cov.title) + '</div>' +
        '<div style="color:#475569;">Candidate: ' + esc(cov.candidate) + ' | Guide: ' + esc(cov.guide) + '</div>' +
        '</div>';
    }
    var borderCss = cov.doubleBorder ? "border:3px double #111827;" : "border:1px solid #d1d5db;";
    var topLogoUrl = (cov.universityLogo ? (cov.universityLogo.pngDataUrl || cov.universityLogo.jpegDataUrl) : "") || cov.packUniversityLogoPath || "";
    var botLogoUrl = (cov.collegeLogo ? (cov.collegeLogo.pngDataUrl || cov.collegeLogo.jpegDataUrl) : "") || cov.packCollegeLogoPath || "";
    var showBottomLogo = (cov.style === "dual_logo_bordered" || cov.style === "nbems_dual") && !!botLogoUrl;
    return '<div style="' + borderCss + 'background:#fff;color:#111827;padding:14px 16px;text-align:center;font-family:\'Times New Roman\',Times,serif;line-height:1.35;border-radius:4px;">' +
      '<div style="font-weight:700;font-size:11px;text-transform:uppercase;margin-bottom:6px;">&ldquo;' + esc(cov.title) + '&rdquo;</div>' +
      (topLogoUrl ? ('<img src="' + esc(topLogoUrl) + '" alt="University logo" onerror="this.style.display=\'none\'" style="height:40px;object-fit:contain;margin:4px auto;display:block;">') : '<div style="font-size:9px;color:#6b7280;margin:4px 0;">[University Logo Slot]</div>') +
      '<div style="font-weight:700;font-size:10px;letter-spacing:0.4px;margin-top:4px;">' + esc(cov.docHeading) + '</div>' +
      '<div style="font-size:9px;font-style:italic;">' + esc(cov.submittedVerb) + '</div>' +
      '<div style="font-weight:700;font-size:10px;text-transform:uppercase;">' + esc(cov.universityName) + (cov.universityCity ? (", " + esc(cov.universityCity)) : "") + '</div>' +
      '<div style="font-size:8.5px;font-style:italic;margin-top:3px;">' + esc(cov.fulfillmentLine) + '</div>' +
      '<div style="font-weight:700;font-size:9.5px;">' + esc(cov.degreeLine) + '</div>' +
      '<div style="font-size:9px;margin-top:5px;">By <strong>' + esc(cov.candidate) + '</strong>' + (cov.regNo ? ('<br>Reg. No.: ' + esc(cov.regNo)) : '') + '</div>' +
      '<div style="font-size:8.5px;margin-top:4px;">Under the guidance of <strong>' + esc(cov.guide) + '</strong></div>' +
      (showBottomLogo ? ('<img src="' + esc(botLogoUrl) + '" alt="College logo" onerror="this.style.display=\'none\'" style="height:34px;object-fit:contain;margin:5px auto 2px;display:block;">') : '') +
      '<div style="font-weight:700;font-size:9.5px;margin-top:4px;text-transform:uppercase;">' + esc(cov.department) + '<br>' + esc(cov.institution) + '</div>' +
      '<div style="font-weight:700;font-size:9.5px;margin-top:3px;">' + esc(cov.session) + '</div>' +
      '</div>';
  }

  function renderUniversityGuidelineBadgeHtml(u, meta) {
    if (!u || u.id === "custom") return "";
    if (!u.rules) {
      return '<div style="margin:6px 0 10px;padding:8px 12px;border-radius:8px;background:var(--rmd-fill,#f8fafc);border:1px solid var(--rmd-line,#e2e8f0);font-size:12px;color:var(--rmd-muted,#475569);">' +
        '<strong>' + esc(u.shortName) + ':</strong> Using standard Indian Postgraduate Medical formatting preset (Times New Roman 12pt, 1.5 line spacing). Official PDF guidelines were not in this archive.' +
        '</div>';
    }
    var r = u.rules;
    var f = r.formatting || {};
    var t = r.thesis || {};
    var p = r.protocol || {};
    var ab = r.abstract || {};
    var pills = [];
    if (f.fontLabel) pills.push("<strong>Font:</strong> " + esc(f.fontLabel) + (f.bodyFontSizePt ? (" " + esc(f.bodyFontSizePt) + "pt") : ""));
    if (f.lineSpacingLabel || f.lineSpacing) pills.push("<strong>Spacing:</strong> " + esc(f.lineSpacingLabel || f.lineSpacing));
    if (f.marginsInch) {
      var mParts = [];
      if (f.marginsInch.left != null) mParts.push("L " + f.marginsInch.left + '"');
      if (f.marginsInch.right != null) mParts.push("R " + f.marginsInch.right + '"');
      if (f.marginsInch.top != null) mParts.push("T " + f.marginsInch.top + '"');
      if (f.marginsInch.bottom != null) mParts.push("B " + f.marginsInch.bottom + '"');
      if (mParts.length) pills.push("<strong>Margins:</strong> " + esc(mParts.join(" / ")));
    }
    if (t.pageLimit && t.pageLimit.max) pills.push("<strong>Thesis Limit:</strong> max " + esc(t.pageLimit.max) + " pp");
    else if (t.pageLimit && t.pageLimit.min) pills.push("<strong>Thesis Limit:</strong> min " + esc(t.pageLimit.min) + " pp");
    if (t.plagiarism && (t.plagiarism.limitPercent != null || t.plagiarism.toolNamed)) {
      var plagTxt = [];
      if (t.plagiarism.limitPercent != null) plagTxt.push("&le;" + t.plagiarism.limitPercent + "%");
      if (t.plagiarism.toolNamed) plagTxt.push(String(t.plagiarism.toolNamed).replace(/\s*\[[^\]]*\]/g, ""));
      pills.push("<strong>Plagiarism:</strong> " + esc(plagTxt.join(" via ")));
    }
    if (ab.wordLimit) pills.push("<strong>Abstract:</strong> " + esc(ab.wordLimit) + " words");
    if (p.submissionDeadline) pills.push("<strong>Protocol Deadline:</strong> " + esc(p.submissionDeadline));
    if (t.bindingType || t.coverColour) pills.push("<strong>Binding:</strong> " + esc([t.coverColour, t.bindingType].filter(function (x) { return !!x; }).join(", ")));

    var phdNotice = (u.ruleScope === "phd_only" && !isPhdDegree(meta))
      ? '<div style="margin-top:4px;color:#9a3412;font-weight:600;">Note: Official guideline PDF in archive covers PhD only; standard Indian MD/MS formatting is used unless Ph.D. is selected above.</div>'
      : (r.scopeNote ? ('<div style="margin-top:4px;color:var(--rmd-muted,#475569);">' + esc(r.scopeNote) + '</div>') : '');

    return '<div data-rmd-acad-rules-badge="1" style="margin:6px 0 10px;padding:10px 12px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;font-size:12px;color:#1e3a8a;">' +
      '<div style="font-weight:700;margin-bottom:4px;">Official University Guidelines Detected - ' + esc(u.shortName) +
      (r.evidenceCount ? (' <span style="font-weight:500;color:#1d4ed8;">(' + esc(r.evidenceCount) + ' verified rules' + (r.sourceFiles && r.sourceFiles.length ? (' across ' + esc(r.sourceFiles.length) + ' PDF' + (r.sourceFiles.length === 1 ? '' : 's')) : '') + ')</span>') : '') + '</div>' +
      (pills.length ? ('<div style="display:flex;flex-wrap:wrap;gap:6px 14px;line-height:1.45;">' + pills.map(function (pi) { return '<span>' + pi + '</span>'; }).join("") + '</div>') : '<div>Core institutional submission rules loaded (unspecified layout fields use standard Indian university defaults).</div>') +
      phdNotice +
      '</div>';
  }

  /* Renders an easy, resident-friendly institutional cover & university formatter panel */
  function renderCoverSetupHtml(title, metaInput, opts) {
    opts = opts || {};
    var docMode = opts.docMode === "thesis" ? "thesis" : "protocol";
    var meta = cleanMeta(metaInput);
    var univList = listUniversities();
    var selectedUniv = meta.universityId ? findUniversity(meta.universityId) : null;
    var h = [];
    h.push('<div class="rmd-card" data-rmd-acad-setup="1" style="padding:14px 16px;">');
    h.push('  <details' + (opts.openByDefault ? ' open' : ((meta.candidate || meta.universityId || meta.guide) ? '' : ' open')) + '>');
    h.push('    <summary style="cursor:pointer;font-weight:700;color:var(--rmd-ink);font-size:15px;">University Cover Page, Logos &amp; Institutional Format Setup' + (meta.universityName ? (' - ' + esc(meta.universityName)) : '') + '</summary>');
    h.push('    <p class="rmd-muted" style="margin:6px 0 12px;">Pick your University / NBEMS format, upload your University &amp; College logos, and fill in Candidate / Guide details once. Applied automatically to PDF and Word exports.</p>');

    /* Step 1: Searchable Medical College / Institute Picker (208 institutions) + University Fallback */
    h.push('    <div class="rmd-field" style="margin-bottom:10px;">');
    h.push('      <label for="rmd_acad_inst_search">1. Type Your Medical College, AIIMS, or Hospital (auto-fills University, Logos &amp; Rules)</label>');
    h.push('      <input type="text" id="rmd_acad_inst_search" data-rmd-acad-inst-search="1" maxlength="160" value="' + esc(meta.institution) + '" placeholder="e.g. MAMC, AIIMS Delhi, AMC Visakhapatnam, PGI Chandigarh, RUHS..." autocomplete="off">');
    h.push('      <div data-rmd-acad-inst-results="1" style="margin-top:4px;"></div>');
    h.push('    </div>');
    if (meta.guidelineMissingNote) {
      h.push('    <div style="margin:4px 0 10px;padding:8px 12px;border-radius:8px;background:#fff7ed;border:1px solid #fed7aa;font-size:12px;color:#9a3412;">' + esc(meta.guidelineMissingNote) + '</div>');
    }

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_univ">Or Pick Affiliating Medical University / Board (' + (univList.length - 1) + ')</label>');
    h.push('        <select id="rmd_acad_univ" data-rmd-acad="universityId">');
    h.push('          <option value="">-- Choose University or NBEMS --</option>');
    var groups = [
      { key: "national", label: "National Boards &amp; Institutes of National Importance" },
      { key: "state", label: "State Health &amp; Medical Universities" },
      { key: "deemed", label: "Deemed &amp; Private Medical Universities" },
      { key: "custom", label: "Other" }
    ];
    for (var gi = 0; gi < groups.length; gi++) {
      var gk = groups[gi].key;
      var gOpts = [];
      for (var ui = 0; ui < univList.length; ui++) {
        var u = univList[ui];
        var ug = u.group || (u.id === "custom" ? "custom" : ((u.id === "nbems" || u.id === "aiims" || u.id === "pgimer" || u.id === "jipmer" || u.id === "bhu_ims") ? "national" : "state"));
        if (ug === gk) {
          gOpts.push('            <option value="' + esc(u.id) + '"' + (meta.universityId === u.id ? ' selected' : '') + '>' + esc(u.shortName) + (u.name && u.name !== u.shortName ? (' (' + esc(u.name) + ')') : '') + (u.ruleScope === "phd_only" ? ' [PhD rules]' : '') + '</option>');
        }
      }
      if (gOpts.length) {
        h.push('          <optgroup label="' + groups[gi].label + '">');
        h.push(gOpts.join("\n"));
        h.push('          </optgroup>');
      }
    }
    h.push('        </select></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_cand">2. Your Name (Candidate)</label><input type="text" id="rmd_acad_cand" data-rmd-acad="candidate" maxlength="140" value="' + esc(meta.candidate) + '" placeholder="e.g. Dr. Ankit Sharma"></div>');
    h.push('    </div>');
    h.push(renderUniversityGuidelineBadgeHtml(selectedUniv, meta));

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_guide">Thesis Guide / Supervisor</label><input type="text" id="rmd_acad_guide" data-rmd-acad="guide" maxlength="160" value="' + esc(meta.guide) + '" placeholder="e.g. Dr. Ramesh Gupta"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_dept">Department</label><input type="text" id="rmd_acad_dept" data-rmd-acad="department" maxlength="160" value="' + esc(meta.department) + '" placeholder="e.g. Department of General Medicine"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_spec">Subject / Specialty</label><input type="text" id="rmd_acad_spec" data-rmd-acad="specialty" maxlength="120" value="' + esc(meta.specialty) + '" placeholder="e.g. General Medicine / Orthopaedics"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_lang">Patient Consent Language</label>');
    h.push('        <select id="rmd_acad_lang" data-rmd-acad="consentLanguage">');
    for (var li = 0; li < VERNACULAR_LANGUAGES.length; li++) {
      var lng = VERNACULAR_LANGUAGES[li];
      h.push('          <option value="' + esc(lng) + '"' + (meta.consentLanguage === lng ? ' selected' : '') + '>' + esc(lng) + '</option>');
    }
    h.push('        </select></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row" style="margin:8px 0;">');
    h.push(logoPreviewHtml("3A. University / NBEMS Logo (Top Emblem)", meta.showUniversityLogo !== false ? (meta.universityLogoPngDataUrl || meta.universityLogoJpegDataUrl || meta.packUniversityLogoPath) : "", "university"));
    h.push(logoPreviewHtml("3B. Medical College / Hospital Logo (Bottom Seal)", meta.showCollegeLogo !== false ? (meta.collegeLogoPngDataUrl || meta.collegeLogoJpegDataUrl || meta.packCollegeLogoPath) : "", "college"));
    h.push('    </div>');
    h.push('    <div class="rmd-form-row" style="margin:6px 0 10px;gap:12px;">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_ulogo_sz">University logo size: <span data-rmd-acad-val="universityLogoScale">' + esc(String(meta.universityLogoScale || 115)) + '%</span></label>');
    h.push('        <div style="display:flex;align-items:center;gap:8px;"><input type="range" id="rmd_acad_ulogo_sz" data-rmd-acad="universityLogoScale" min="50" max="180" step="5" value="' + esc(String(meta.universityLogoScale || 115)) + '" style="flex:1;"><label style="font-size:12px;display:flex;align-items:center;gap:4px;"><input type="checkbox" data-rmd-acad-chk="showUniversityLogo"' + (meta.showUniversityLogo !== false ? ' checked' : '') + '> Show</label></div></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_clogo_sz">College logo size: <span data-rmd-acad-val="collegeLogoScale">' + esc(String(meta.collegeLogoScale || 115)) + '%</span></label>');
    h.push('        <div style="display:flex;align-items:center;gap:8px;"><input type="range" id="rmd_acad_clogo_sz" data-rmd-acad="collegeLogoScale" min="50" max="180" step="5" value="' + esc(String(meta.collegeLogoScale || 115)) + '" style="flex:1;"><label style="font-size:12px;display:flex;align-items:center;gap:4px;"><input type="checkbox" data-rmd-acad-chk="showCollegeLogo"' + (meta.showCollegeLogo !== false ? ' checked' : '') + '> Show</label></div></div>');
    h.push('    </div>');
    h.push('    <div class="rmd-form-row" style="margin:4px 0 10px;">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_fsz">Body font size (pt)</label><select id="rmd_acad_fsz" data-rmd-acad="bodySizePt"><option value="0"' + (!meta.bodySizePt ? ' selected' : '') + '>University default</option><option value="10.5"' + (meta.bodySizePt === 10.5 ? ' selected' : '') + '>10.5 pt (Compact)</option><option value="11.5"' + (meta.bodySizePt === 11.5 ? ' selected' : '') + '>11.5 pt (Standard)</option><option value="12"' + (meta.bodySizePt === 12 ? ' selected' : '') + '>12 pt (University)</option><option value="13"' + (meta.bodySizePt === 13 ? ' selected' : '') + '>13 pt (Large)</option></select></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_lsp">Line spacing</label><select id="rmd_acad_lsp" data-rmd-acad="lineSpacing"><option value="0"' + (!meta.lineSpacing ? ' selected' : '') + '>University default</option><option value="1.25"' + (meta.lineSpacing === 1.25 ? ' selected' : '') + '>1.25x (Compact)</option><option value="1.5"' + (meta.lineSpacing === 1.5 ? ' selected' : '') + '>1.5x (Standard)</option><option value="1.75"' + (meta.lineSpacing === 1.75 ? ' selected' : '') + '>1.75x (Spacious)</option><option value="2"' + (meta.lineSpacing === 2 ? ' selected' : '') + '>2.0x (Double-spaced)</option></select></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_halign">Front-matter heading alignment</label><select id="rmd_acad_halign" data-rmd-acad="headingAlign"><option value="center"' + (meta.headingAlign !== "left" ? ' selected' : '') + '>Centered</option><option value="left"' + (meta.headingAlign === "left" ? ' selected' : '') + '>Left aligned</option></select></div>');
    h.push('    </div>');

    h.push('    <details data-rmd-acad-advanced="1" style="margin:10px 0;padding:10px 12px;border:1px solid var(--rmd-line,#e2e8f0);border-radius:8px;background:var(--rmd-fill,#f8fafc);">');
    h.push('      <summary style="cursor:pointer;font-weight:600;font-size:13px;color:var(--rmd-ink);">Optional: Extra Institutional Details (Co-Guide, HOD, IEC No., Formatting &amp; Checkboxes)</summary>');
    h.push('      <div style="margin-top:10px;">');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_cstyle">Cover Page Style</label>');
    h.push('        <select id="rmd_acad_cstyle" data-rmd-acad="coverStyle">');
    for (var cs = 0; cs < COVER_STYLES.length; cs++) {
      h.push('          <option value="' + esc(COVER_STYLES[cs].id) + '"' + (meta.coverStyle === COVER_STYLES[cs].id ? ' selected' : '') + '>' + esc(COVER_STYLES[cs].label) + '</option>');
    }
    h.push('        </select></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_pfmt">Document Formatting Standard</label>');
    h.push('        <select id="rmd_acad_pfmt" data-rmd-acad="paperFormat">');
    for (var pf = 0; pf < PAPER_FORMATS.length; pf++) {
      h.push('          <option value="' + esc(PAPER_FORMATS[pf].id) + '"' + (meta.paperFormat === PAPER_FORMATS[pf].id ? ' selected' : '') + '>' + esc(PAPER_FORMATS[pf].label) + '</option>');
    }
    h.push('        </select></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_deg">Degree Program</label><input type="text" id="rmd_acad_deg" data-rmd-acad="degree" maxlength="120" value="' + esc(meta.degree) + '" placeholder="Doctor of Medicine (M.D.) / M.S. / DNB"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_uname">University / Examining Body Full Name</label><input type="text" id="rmd_acad_uname" data-rmd-acad="universityName" maxlength="180" value="' + esc(meta.universityName) + '" placeholder="e.g. Rajasthan University of Health Sciences"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_inst">Medical College / Teaching Hospital</label><input type="text" id="rmd_acad_inst" data-rmd-acad="institution" maxlength="180" value="' + esc(meta.institution) + '" placeholder="e.g. Government Medical College &amp; Hospital, City"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_reg">State Medical Council / NBEMS Reg. No.</label><input type="text" id="rmd_acad_reg" data-rmd-acad="regNo" maxlength="80" value="' + esc(meta.regNo) + '" placeholder="e.g. APMC/FMR/210463"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_enrol">University Enrolment No. &amp; DOA (optional)</label><input type="text" id="rmd_acad_enrol" data-rmd-acad="enrollmentNo" maxlength="80" value="' + esc(meta.enrollmentNo) + '" placeholder="e.g. 2015/2521"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_mob">Candidate Phone &amp; Email (for IEC / Abstract)</label><input type="text" id="rmd_acad_mob" data-rmd-acad="mobile" maxlength="80" value="' + esc(meta.mobile) + '" placeholder="e.g. 98XXXXXXXX"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_email">Candidate Email ID</label><input type="text" id="rmd_acad_email" data-rmd-acad="email" maxlength="120" value="' + esc(meta.email) + '" placeholder="e.g. resident@medical.edu"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_addr">Candidate Hostel / Address</label><input type="text" id="rmd_acad_addr" data-rmd-acad="address" maxlength="180" value="' + esc(meta.address) + '" placeholder="e.g. PG Hostel, Medical College Campus"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_gdesig">Guide Designation</label><input type="text" id="rmd_acad_gdesig" data-rmd-acad="guideDesignation" maxlength="120" value="' + esc(meta.guideDesignation) + '" placeholder="e.g. Professor &amp; Head"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_coguide">Co-Guide (optional)</label><input type="text" id="rmd_acad_coguide" data-rmd-acad="coGuide" maxlength="160" value="' + esc(meta.coGuide) + '" placeholder="e.g. Dr. S. Verma, Associate Professor"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_hod">Head of Department (HOD)</label><input type="text" id="rmd_acad_hod" data-rmd-acad="hodName" maxlength="160" value="' + esc(meta.hodName) + '" placeholder="e.g. Prof. K. Rao"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_princ">Principal / Dean / Head of Institution</label><input type="text" id="rmd_acad_princ" data-rmd-acad="principalName" maxlength="160" value="' + esc(meta.principalName) + '" placeholder="e.g. Dr. M. Principal, Dean"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_sess">Academic Batch / Session &amp; Place</label><input type="text" id="rmd_acad_sess" data-rmd-acad="session" maxlength="100" value="' + esc(meta.session) + '" placeholder="e.g. 2025 - 2028"></div>');
    h.push('      <div class="rmd-field"><label for="rmd_acad_iec">IEC Approval No. &amp; Date (if issued)</label><input type="text" id="rmd_acad_iec" data-rmd-acad="approvalNo" maxlength="140" value="' + esc(meta.approvalNo) + '" placeholder="e.g. IEC/GMCH/2025/114 dated 14/05/2025"></div>');
    h.push('    </div>');

    h.push('    <div class="rmd-form-row">');
    h.push('      <div class="rmd-field"><label for="rmd_acad_lang2">2nd Vernacular Consent Language (optional trilingual)</label>');
    h.push('        <select id="rmd_acad_lang2" data-rmd-acad="secondConsentLanguage">');
    h.push('          <option value="">None (Bilingual only)</option>');
    for (var l2i = 0; l2i < VERNACULAR_LANGUAGES.length; l2i++) {
      var lng2 = VERNACULAR_LANGUAGES[l2i];
      h.push('          <option value="' + esc(lng2) + '"' + (meta.secondConsentLanguage === lng2 ? ' selected' : '') + '>' + esc(lng2) + '</option>');
    }
    h.push('        </select></div>');
    if (docMode === "thesis") {
      h.push('      <div class="rmd-field"><label for="rmd_acad_dedic">Thesis Dedication Page (optional)</label><input type="text" id="rmd_acad_dedic" data-rmd-acad="dedication" maxlength="200" value="' + esc(meta.dedication) + '" placeholder="e.g. Dedicated to my parents and teachers"></div>');
    } else {
      h.push('      <div class="rmd-field"><label for="rmd_acad_gph">Guide Contact / Email (optional)</label><input type="text" id="rmd_acad_gph" data-rmd-acad="guidePhone" maxlength="100" value="' + esc(meta.guidePhone) + '" placeholder="e.g. 98XXXXXXXX"></div>');
    }
    h.push('    </div>');

    if (docMode === "thesis") {
      h.push('    <div class="rmd-form-row">');
      h.push('      <div class="rmd-field"><label for="rmd_acad_plag_tool">Plagiarism Software</label><input type="text" id="rmd_acad_plag_tool" data-rmd-acad="plagiarismTool" maxlength="80" value="' + esc(meta.plagiarismTool) + '" placeholder="DrillBit / Turnitin"></div>');
      h.push('      <div class="rmd-field"><label for="rmd_acad_plag_pct">Similarity Index (%)</label><input type="text" id="rmd_acad_plag_pct" data-rmd-acad="plagiarismPercent" maxlength="40" value="' + esc(meta.plagiarismPercent) + '" placeholder="e.g. 6%"></div>');
      h.push('    </div>');
    }

    /* Checkboxes */
    h.push('    <div style="display:flex;flex-wrap:wrap;gap:12px;margin:8px 0 10px;font-size:13px;">');
    h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="doubleBorder"' + (meta.doubleBorder ? ' checked' : '') + '> Classic double-line page border</label>');
    h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="romanFrontMatter"' + (meta.romanFrontMatter ? ' checked' : '') + '> Roman numerals (I, II...) for front-matter</label>');
    if (docMode === "protocol") {
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeForwardingLetter"' + (meta.includeForwardingLetter ? ' checked' : '') + '> Forwarding Letter to Registrar</label>');
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeUndertaking"' + (meta.includeUndertaking ? ' checked' : '') + '> Candidate/Guide Undertaking</label>');
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeIecChecklist"' + (meta.includeIecChecklist ? ' checked' : '') + '> AMC / NTRUHS IEC Checklist &amp; Directory</label>');
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeRuhsAllotmentSheet"' + (meta.includeRuhsAllotmentSheet ? ' checked' : '') + '> RUHS Principal Letter &amp; Topic Allotment Form</label>');
    } else {
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeDedication"' + (meta.includeDedication ? ' checked' : '') + '> Dedication Page</label>');
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeCertificates"' + (meta.includeCertificates ? ' checked' : '') + '> Guide, HOD, Principal &amp; Copyright Certificates</label>');
      h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includePlagiarismCert"' + (meta.includePlagiarismCert ? ' checked' : '') + '> Plagiarism Certificate</label>');
    }
    h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeProforma"' + (meta.includeProforma ? ' checked' : '') + '> Fillable Clinical Proforma (Annexure I)</label>');
    h.push('      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" data-rmd-acad-chk="includeConsent"' + (meta.includeConsent ? ' checked' : '') + '> Bilingual Consent Form (Annexure II)</label>');
    h.push('    </div>');
    h.push('      </div>');
    h.push('    </details>');

    h.push('    <div style="margin-top:10px;">');
    h.push('      <div style="font-size:12px;font-weight:600;color:var(--rmd-muted);margin-bottom:6px;">Live Cover Page Preview</div>');
    h.push('      <div data-rmd-acad-preview="1">' + renderCoverMiniPreview(title, meta, docMode) + '</div>');
    h.push('    </div>');
    h.push('  </details>');
    h.push('</div>');
    return h.join("\n");
  }

  function bindCoverSetupEvents(container, pid, title, opts) {
    opts = opts || {};
    var docMode = opts.docMode === "thesis" ? "thesis" : "protocol";
    var setupRoot = container.querySelector('[data-rmd-acad-setup="1"]');
    if (!setupRoot) return;
    var univSel = setupRoot.querySelector('[data-rmd-acad="universityId"]');
    var curOptCount = univSel ? univSel.querySelectorAll("option").length : 0;
    loadUniversities().then(function (list) {
      if (list && list.length + 1 > curOptCount && typeof opts.onReRender === "function") {
        opts.onReRender();
      }
    });
    loadInstitutions();
    loadConsentTemplates();
    var onUpdate = typeof opts.onChange === "function" ? opts.onChange : function () {};

    function refreshPreview(meta) {
      var prev = setupRoot.querySelector('[data-rmd-acad-preview="1"]');
      if (prev) prev.innerHTML = renderCoverMiniPreview(title, meta, docMode);
    }

    function commit(meta) {
      var c = cleanMeta(meta);
      writeMeta(pid, c);
      refreshPreview(c);
      onUpdate(c);
    }

    hydratePackLogos(pid, readMeta(pid), function (hydrated) {
      refreshPreview(hydrated);
      onUpdate(hydrated);
    });

    var instInput = setupRoot.querySelector('[data-rmd-acad-inst-search="1"]');
    var instResults = setupRoot.querySelector('[data-rmd-acad-inst-results="1"]');
    if (instInput && instResults) {
      function renderInstHits(q) {
        if (!q || q.length < 2) { instResults.innerHTML = ""; return; }
        var hits = searchInstitutions(q, 8);
        if (!hits.length) {
          instResults.innerHTML = '<div style="font-size:12px;color:var(--rmd-muted);padding:6px 8px;background:var(--rmd-fill,#f8fafc);border-radius:6px;">No matching college in quick list - keep typing or choose your University below.</div>';
          return;
        }
        var btns = [];
        for (var hi = 0; hi < hits.length; hi++) {
          var ht = hits[hi];
          var sub = ht.university_full_name ? ("University: " + ht.university_full_name) : (ht.city + ", " + ht.state);
          btns.push('<button type="button" data-rmd-inst-pick="' + esc(ht.id) + '" style="display:block;width:100%;text-align:left;padding:7px 10px;margin-top:3px;border:1px solid var(--rmd-line,#cbd5e1);border-radius:6px;background:#fff;cursor:pointer;font-size:12px;">' +
            '<strong>' + esc(ht.full_name || ht.name) + '</strong>' +
            '<div style="color:var(--rmd-muted,#475569);font-size:11px;">' + esc(sub) + (ht.guidelineId ? '' : ' (standard Indian format)') + '</div></button>');
        }
        instResults.innerHTML = btns.join("");
        var pickBtns = instResults.querySelectorAll("[data-rmd-inst-pick]");
        for (var pi = 0; pi < pickBtns.length; pi++) {
          pickBtns[pi].onclick = function () {
            var pickedId = this.getAttribute("data-rmd-inst-pick");
            var cur = readMeta(pid);
            var next = applyInstitutionSelection(cur, pickedId);
            commit(next);
            hydratePackLogos(pid, next, function () {
              if (typeof opts.onReRender === "function") opts.onReRender();
            });
            instResults.innerHTML = "";
            if (typeof opts.onReRender === "function") opts.onReRender();
          };
        }
      }
      instInput.oninput = function () {
        var val = String(this.value || "");
        var cur = readMeta(pid);
        cur.institution = val;
        commit(cur);
        renderInstHits(val);
      };
      instInput.onblur = function () {
        var val = String(this.value || "").trim();
        if (val.length >= 3 && !searchInstitutions(val, 1).length) {
          logMissingInstitutionSearch(val);
        }
      };
    }

    if (univSel) {
      univSel.onchange = function () {
        var cur = readMeta(pid);
        var next = applyUniversityPreset(cur, this.value);
        commit(next);
        hydratePackLogos(pid, next, function () {
          if (typeof opts.onReRender === "function") opts.onReRender();
        });
        if (typeof opts.onReRender === "function") opts.onReRender();
      };
    }

    var fields = setupRoot.querySelectorAll("[data-rmd-acad]");
    for (var i = 0; i < fields.length; i++) {
      var el = fields[i];
      var key = el.getAttribute("data-rmd-acad");
      if (key === "universityId") continue;
      var evtName = el.tagName === "SELECT" ? "onchange" : "oninput";
      el[evtName] = function () {
        var k = this.getAttribute("data-rmd-acad");
        var cur = readMeta(pid);
        cur[k] = this.value;
        var valEl = setupRoot.querySelector('[data-rmd-acad-val="' + k + '"]');
        if (valEl) valEl.textContent = String(this.value) + "%";
        commit(cur);
      };
    }

    var chks = setupRoot.querySelectorAll("[data-rmd-acad-chk]");
    for (var c = 0; c < chks.length; c++) {
      chks[c].onchange = function () {
        var ck = this.getAttribute("data-rmd-acad-chk");
        var cur = readMeta(pid);
        cur[ck] = !!this.checked;
        commit(cur);
      };
    }

    var logoInputs = setupRoot.querySelectorAll("[data-rmd-logo-file]");
    for (var li = 0; li < logoInputs.length; li++) {
      logoInputs[li].onchange = function () {
        var side = this.getAttribute("data-rmd-logo-file");
        var file = this.files && this.files[0];
        if (!file) return;
        processLogoFile(file).then(function (res) {
          var cur = readMeta(pid);
          var prefix = side === "college" ? "collegeLogo" : "universityLogo";
          cur[prefix + "PngDataUrl"] = res.pngDataUrl;
          cur[prefix + "JpegDataUrl"] = res.jpegDataUrl;
          cur[prefix + "Width"] = res.width;
          cur[prefix + "Height"] = res.height;
          commit(cur);
          if (typeof opts.onReRender === "function") opts.onReRender();
        }).catch(function () {});
      };
    }

    var clearBtns = setupRoot.querySelectorAll("[data-rmd-logo-clear]");
    for (var cb = 0; cb < clearBtns.length; cb++) {
      clearBtns[cb].onclick = function () {
        var side = this.getAttribute("data-rmd-logo-clear");
        var cur = readMeta(pid);
        var prefix = side === "college" ? "collegeLogo" : "universityLogo";
        cur[prefix + "PngDataUrl"] = "";
        cur[prefix + "JpegDataUrl"] = "";
        cur[prefix + "Width"] = 0;
        cur[prefix + "Height"] = 0;
        commit(cur);
        if (typeof opts.onReRender === "function") opts.onReRender();
      };
    }
  }

  SMD.academic = {
    UNIVERSITIES: UNIVERSITIES,
    COVER_STYLES: COVER_STYLES,
    PAPER_FORMATS: PAPER_FORMATS,
    VERNACULAR_LANGUAGES: VERNACULAR_LANGUAGES,
    loadUniversities: loadUniversities,
    listUniversities: listUniversities,
    loadInstitutions: loadInstitutions,
    listInstitutions: listInstitutions,
    findInstitution: findInstitution,
    searchInstitutions: searchInstitutions,
    applyInstitutionSelection: applyInstitutionSelection,
    logMissingInstitutionSearch: logMissingInstitutionSearch,
    readDoctorProfile: readDoctorProfile,
    getRegulatoryBaseline: getRegulatoryBaseline,
    loadConsentTemplates: loadConsentTemplates,
    findUniversity: findUniversity,
    cleanMeta: cleanMeta,
    applyUniversityPreset: applyUniversityPreset,
    interpolateUniversityText: interpolateUniversityText,
    readMeta: readMeta,
    writeMeta: writeMeta,
    decodeDataUrlBytes: decodeDataUrlBytes,
    logoAssetsForSide: logoAssetsForSide,
    processLogoFile: processLogoFile,
    hydratePackLogos: hydratePackLogos,
    hydratePackLogosAsync: hydratePackLogosAsync,
    buildAcademicCoverSpec: buildAcademicCoverSpec,
    buildAcademicStyleOpts: buildAcademicStyleOpts,
    buildProtocolFrontSections: buildProtocolFrontSections,
    buildProtocolApprovalSection: buildProtocolApprovalSection,
    buildIecChecklistAndProformaSection: buildIecChecklistAndProformaSection,
    buildRuhsAllotmentSection: buildRuhsAllotmentSection,
    buildClinicalProformaSection: buildClinicalProformaSection,
    buildBilingualConsentSection: buildBilingualConsentSection,
    buildThesisPreliminarySections: buildThesisPreliminarySections,
    buildStandaloneAbstractSpec: buildStandaloneAbstractSpec,
    renderCoverMiniPreview: renderCoverMiniPreview,
    renderCoverSetupHtml: renderCoverSetupHtml,
    bindCoverSetupEvents: bindCoverSetupEvents
  };

  G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  G.SMD_RESEARCH.academic = SMD.academic;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.academic;
  }
})(typeof window !== "undefined" ? window : globalThis);
