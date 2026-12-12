/* StewardMD - BugCompass parametric inline SVG art (bug-compass-art.js).
 * Exposes window.BC_ART. ES5 only, zero external assets, zero emoji.
 * 23 morphologies + 5 sub-targets x 6 moods; 13 warrior costumes x 5 rank markers. */
(function (root) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* Gram stain & morphology palette */
  var GRAM_PALETTE = {
    gpc: { fill: "#8B5CF6", shade: "#6D28D9", stroke: "#4C1D95", hi: "#C4B5FD", label: "Gram-positive" },
    gneg: { fill: "#EC4899", shade: "#BE185D", stroke: "#831843", hi: "#FBCFE8", label: "Gram-negative" },
    ana_gneg: { fill: "#DB2777", shade: "#9D174D", stroke: "#701A3C", hi: "#F9A8D4", label: "Anaerobe (Gram-negative)" },
    ana_mix: { fill: "#A855F7", shade: "#7E22CE", stroke: "#581C87", hi: "#E9D5FF", label: "Anaerobe" },
    aty: { fill: "#5B8A96", shade: "#3B6570", stroke: "#23424A", hi: "#B8D4DC", label: "Atypical" }
  };

  var BUG_SPEC = {
    mrsa: { shape: "cluster", pal: "gpc", armour: "mrsa_helm", name: "MRSA" },
    mssa: { shape: "cluster", pal: "gpc", armour: null, name: "MSSA" },
    strep: { shape: "chain", pal: "gpc", armour: null, name: "Streptococci" },
    efaecalis: { shape: "diplo", pal: "gpc", armour: null, name: "E. faecalis" },
    efaecium: { shape: "diplo", pal: "gpc", armour: "unknown_banner", name: "E. faecium" },
    efaecium_vse: { shape: "diplo", pal: "gpc", armour: null, name: "E. faecium (VSE)" },
    vre: { shape: "diplo", pal: "gpc", armour: "vre_cape", name: "VRE" },
    listeria: { shape: "tumbling_rod", pal: "gpc", armour: null, name: "Listeria" },
    ecoli: { shape: "rod", pal: "gneg", armour: null, name: "E. coli" },
    kleb: { shape: "capsule_rod", pal: "gneg", armour: null, name: "Klebsiella" },
    pmir: { shape: "swarm_rod", pal: "gneg", armour: null, name: "P. mirabilis" },
    escappm: { shape: "rod", pal: "gneg", armour: "ampc_shield", name: "ESCAPPM (AmpC)" },
    esbl: { shape: "rod", pal: "gneg", armour: "esbl_shield", name: "ESBL" },
    cre: { shape: "rod", pal: "gneg", armour: "cre_q", name: "CRE" },
    cre_kpc: { shape: "rod", pal: "gneg", armour: "cre_kpc", name: "CRE (KPC)" },
    cre_oxa48: { shape: "rod", pal: "gneg", armour: "cre_oxa", name: "CRE (OXA-48)" },
    cre_mbl: { shape: "rod", pal: "gneg", armour: "cre_mbl", name: "CRE (NDM/MBL)" },
    pseud: { shape: "polar_rod", pal: "gneg", armour: null, name: "P. aeruginosa" },
    acineto: { shape: "coccobacilli", pal: "gneg", armour: null, name: "A. baumannii" },
    steno: { shape: "polar_rod", pal: "gneg", armour: "steno_badge", name: "S. maltophilia" },
    hflu: { shape: "coccobacilli", pal: "gneg", armour: null, name: "H. influenzae" },
    morax: { shape: "kidney_diplo", pal: "gneg", armour: null, name: "Moraxella" },
    ngon: { shape: "kidney_diplo", pal: "gneg", armour: null, name: "N. gonorrhoeae" },
    nmen: { shape: "kidney_diplo", pal: "gneg", armour: "capsule_ring", name: "N. meningitidis" },
    bfrag: { shape: "rod", pal: "ana_gneg", armour: "anaer_mask", name: "B. fragilis" },
    oralana: { shape: "spindle", pal: "ana_mix", armour: "anaer_mask", name: "Oral anaerobes" },
    atyp: { shape: "blob", pal: "aty", armour: null, name: "Mycoplasma / Chlamydia" },
    legio: { shape: "pale_rod", pal: "aty", armour: null, name: "Legionella" }
  };

  function bugBodySvg(shape, pal) {
    var f = pal.fill, s = pal.stroke, hi = pal.hi;
    if (shape === "cluster") {
      return '<g>' +
        '<circle cx="21" cy="24" r="9.5" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="43" cy="24" r="9.5" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="22" cy="40" r="9.5" fill="' + f + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="42" cy="40" r="9.5" fill="' + f + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="32" cy="31" r="12.5" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="28" cy="24" rx="4" ry="2.2" fill="' + hi + '" opacity="0.55"/>' +
      '</g>';
    }
    if (shape === "chain") {
      return '<g>' +
        '<circle cx="14" cy="38" r="7.5" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="25" cy="30" r="8.5" fill="' + f + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="38" cy="28" r="10.5" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<circle cx="50" cy="36" r="7.5" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<circle cx="35" cy="23" r="2.6" fill="' + hi + '" opacity="0.55"/>' +
      '</g>';
    }
    if (shape === "diplo") {
      return '<g>' +
        '<ellipse cx="23" cy="34" rx="11" ry="12.5" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<ellipse cx="39" cy="33" rx="12" ry="13.5" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="36" cy="25" rx="4" ry="2.2" fill="' + hi + '" opacity="0.55"/>' +
      '</g>';
    }
    if (shape === "kidney_diplo") {
      return '<g>' +
        '<path d="M16 22c-6 0-9 6-9 12s3 12 9 12c4 0 6-3 6-6 0-3-2-4-2-6s2-3 2-6c0-3-2-6-6-6z" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<path d="M46 21c7 0 11 6 11 13s-4 13-11 13c-5 0-8-3-8-7 0-3 2-4 2-6s-2-3-2-6c0-4 3-7 8-7z" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
      '</g>';
    }
    if (shape === "coccobacilli") {
      return '<g>' +
        '<rect x="13" y="23" width="22" height="17" rx="8.5" transform="rotate(-12 24 31)" fill="' + pal.shade + '" stroke="' + s + '" stroke-width="2"/>' +
        '<rect x="24" y="24" width="26" height="19" rx="9.5" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="34" cy="28" rx="5" ry="2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "polar_rod") {
      return '<g>' +
        '<path d="M48 33c5-4 8 3 12-1" fill="none" stroke="' + s + '" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M48 36c5 3 8-2 12 2" fill="none" stroke="' + s + '" stroke-width="1.6" stroke-linecap="round"/>' +
        '<rect x="11" y="22" width="38" height="22" rx="11" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="26" cy="27" rx="8" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "tumbling_rod") {
      return '<g>' +
        '<path d="M14 26c-5-4-7 2-10-2M14 39c-5 4-7-2-10 2M48 25c5-4 7 2 10-2M48 40c5 4 7-2 10 2" fill="none" stroke="' + s + '" stroke-width="1.7" stroke-linecap="round"/>' +
        '<rect x="14" y="22" width="34" height="21" rx="10.5" transform="rotate(-8 31 32)" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="27" cy="26" rx="7" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "swarm_rod") {
      return '<g>' +
        '<path d="M12 30c-4-3-6 2-9-1M12 37c-4 3-6-2-9 1M52 30c4-3 6 2 9-1M52 37c4 3 6-2 9 1M24 21c-2-5 3-6 0-10M39 21c2-5-3-6 0-10" fill="none" stroke="' + s + '" stroke-width="1.5" stroke-linecap="round"/>' +
        '<rect x="12" y="22" width="40" height="22" rx="11" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="28" cy="27" rx="8" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "capsule_rod") {
      return '<g>' +
        '<rect x="8" y="18" width="48" height="30" rx="15" fill="' + hi + '" opacity="0.35" stroke="' + s + '" stroke-width="1.2" stroke-dasharray="3 2"/>' +
        '<rect x="12" y="22" width="40" height="22" rx="11" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="28" cy="27" rx="8" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "spindle") {
      return '<g>' +
        '<path d="M8 34c8-10 22-13 38-8 5 2 9 5 11 8-2 3-6 6-11 8-16 5-30 2-38-8z" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
        '<ellipse cx="28" cy="30" rx="8" ry="2.2" fill="' + hi + '" opacity="0.45"/>' +
      '</g>';
    }
    if (shape === "blob") {
      return '<g>' +
        '<path d="M16 24c4-6 14-8 24-5 9 3 13 10 11 18-2 7-10 11-21 10-12-1-19-8-17-16 1-3 1-5 3-7z" fill="' + f + '" stroke="' + s + '" stroke-width="2" stroke-dasharray="4 2.5"/>' +
        '<ellipse cx="28" cy="25" rx="6" ry="2.5" fill="' + hi + '" opacity="0.45"/>' +
      '</g>';
    }
    if (shape === "pale_rod") {
      return '<g>' +
        '<rect x="12" y="23" width="40" height="20" rx="10" fill="' + f + '" opacity="0.72" stroke="' + s + '" stroke-width="1.8" stroke-dasharray="5 2.5"/>' +
        '<ellipse cx="28" cy="27" rx="7" ry="2" fill="' + hi + '" opacity="0.45"/>' +
      '</g>';
    }
    /* Default rod */
    return '<g>' +
      '<path d="M16 20v-3M26 19v-3M38 19v-3M48 20v-3M16 46v3M26 47v3M38 47v3M48 46v3" stroke="' + s + '" stroke-width="1.4" stroke-linecap="round"/>' +
      '<rect x="12" y="21" width="40" height="24" rx="12" fill="' + f + '" stroke="' + s + '" stroke-width="2.2"/>' +
      '<ellipse cx="28" cy="26" rx="8" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
    '</g>';
  }

  function bugFaceSvg(mood, cx, cy) {
    var x = cx || 32, y = cy || 33;
    if (mood === "sad") {
      return '<g>' +
        '<path d="M' + (x - 8) + ' ' + (y - 4) + 'l4 4m0-4l-4 4M' + (x + 4) + ' ' + (y - 4) + 'l4 4m0-4l-4 4" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M' + (x - 5) + ' ' + (y + 7) + 'q5-4 10 0" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (mood === "dizzy") {
      return '<g>' +
        '<circle cx="' + (x - 6) + '" cy="' + (y - 2) + '" r="3.4" fill="#FFFFFF"/><circle cx="' + (x - 6.6) + '" cy="' + (y - 2.6) + '" r="1.4" fill="#0F172A"/>' +
        '<circle cx="' + (x + 6) + '" cy="' + (y - 1) + '" r="3.4" fill="#FFFFFF"/><circle cx="' + (x + 6.8) + '" cy="' + (y - 0.5) + '" r="1.4" fill="#0F172A"/>' +
        '<path d="M' + (x - 5) + ' ' + (y + 5.5) + 'q2.5-2 5 0t5 0" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>' +
        '<rect x="' + (x - 10) + '" y="' + (y - 11) + '" width="20" height="5" rx="2" transform="rotate(-14 ' + x + ' ' + (y - 8) + ')" fill="#FEF3C7" stroke="#92400E" stroke-width="1"/>' +
      '</g>';
    }
    if (mood === "smug") {
      return '<g>' +
        '<path d="M' + (x - 10) + ' ' + (y - 6) + 'l6 2.2M' + (x + 10) + ' ' + (y - 6) + 'l-6 2.2" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>' +
        '<circle cx="' + (x - 6) + '" cy="' + (y - 1.5) + '" r="3.2" fill="#FFFFFF"/><circle cx="' + (x - 5.2) + '" cy="' + (y - 1.5) + '" r="1.6" fill="#0F172A"/>' +
        '<circle cx="' + (x + 6) + '" cy="' + (y - 1.5) + '" r="3.2" fill="#FFFFFF"/><circle cx="' + (x + 6.8) + '" cy="' + (y - 1.5) + '" r="1.6" fill="#0F172A"/>' +
        '<path d="M' + (x - 7) + ' ' + (y + 4) + 'q7 6.5 14 0z" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.2"/>' +
      '</g>';
    }
    if (mood === "fog") {
      return '<g>' +
        '<circle cx="' + (x - 5.5) + '" cy="' + (y - 2) + '" r="2.6" fill="#FFFFFF" opacity="0.85"/>' +
        '<circle cx="' + (x + 5.5) + '" cy="' + (y - 2) + '" r="2.6" fill="#FFFFFF" opacity="0.85"/>' +
        '<circle cx="' + (x - 5.5) + '" cy="' + (y - 2) + '" r="1.2" fill="#0F172A"/>' +
        '<circle cx="' + (x + 5.5) + '" cy="' + (y - 2) + '" r="1.2" fill="#0F172A"/>' +
        '<line x1="' + (x - 4) + '" y1="' + (y + 5) + '" x2="' + (x + 4) + '" y2="' + (y + 5) + '" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>' +
      '</g>';
    }
    /* idle or shielded */
    return '<g>' +
      '<circle cx="' + (x - 6) + '" cy="' + (y - 1.5) + '" r="3" fill="#FFFFFF"/><circle cx="' + (x - 5.5) + '" cy="' + (y - 1.5) + '" r="1.5" fill="#0F172A"/>' +
      '<circle cx="' + (x + 6) + '" cy="' + (y - 1.5) + '" r="3" fill="#FFFFFF"/><circle cx="' + (x + 6.5) + '" cy="' + (y - 1.5) + '" r="1.5" fill="#0F172A"/>' +
      '<path d="M' + (x - 4) + ' ' + (y + 5) + 'h8" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>' +
    '</g>';
  }

  function bugArmourSvg(armour, mood) {
    if (!armour) return "";
    if (armour === "mrsa_helm") {
      return '<g>' +
        '<path d="M18 22c0-8 6-13 14-13s14 5 14 13z" fill="#64748B" stroke="#1E293B" stroke-width="1.8"/>' +
        '<path d="M32 4v6M23 7l3 5M41 7l-3 5" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>' +
        '<line x1="17" y1="22" x2="47" y2="22" stroke="#CBD5E1" stroke-width="2"/>' +
      '</g>';
    }
    if (armour === "esbl_shield") {
      return '<g>' +
        '<circle cx="51" cy="39" r="10" fill="#F59E0B" stroke="#78350F" stroke-width="1.8"/>' +
        '<circle cx="51" cy="39" r="6" fill="#FEF3C7" stroke="#92400E" stroke-width="1.2"/>' +
      '</g>';
    }
    if (armour === "ampc_shield") {
      var tilt = mood === "smug" ? " rotate(-10 51 38)" : "";
      return '<g transform="' + tilt + '">' +
        '<path d="M43 29h15v11c0 5-7.5 9-7.5 9S43 45 43 40z" fill="#D97706" stroke="#78350F" stroke-width="1.8"/>' +
        '<path d="M47 34h7M50.5 31v7" stroke="#FEF3C7" stroke-width="1.8" stroke-linecap="round"/>' +
      '</g>';
    }
    if (armour === "cre_kpc" || armour === "cre_oxa" || armour === "cre_mbl" || armour === "cre_q") {
      var tag = armour === "cre_kpc" ? "KPC" : armour === "cre_oxa" ? "OXA" : armour === "cre_mbl" ? "MBL" : "?";
      var bg = armour === "cre_mbl" ? "#991B1B" : armour === "cre_oxa" ? "#7C2D12" : "#334155";
      return '<g>' +
        '<path d="M10 47h44v10H10z" fill="#475569" stroke="#0F172A" stroke-width="1.6"/>' +
        '<path d="M10 47v-5h7v5h7v-5h8v5h7v-5h8v5h7v-5h0" fill="#64748B" stroke="#0F172A" stroke-width="1.5"/>' +
        '<rect x="20" y="48.5" width="24" height="8" rx="2" fill="' + bg + '"/>' +
        '<text x="32" y="54.5" text-anchor="middle" font-size="6.2" font-weight="700" fill="#FFFFFF" font-family="sans-serif">' + tag + '</text>' +
      '</g>';
    }
    if (armour === "vre_cape") {
      return '<path d="M11 25L6 48l12-3 2-17zM51 25l6 23-12-3-2-17z" fill="#991B1B" stroke="#450A0A" stroke-width="1.5"/>';
    }
    if (armour === "anaer_mask") {
      return '<g>' +
        '<rect x="23" y="38" width="18" height="9" rx="4" fill="#1E293B" stroke="#0F172A" stroke-width="1.2"/>' +
        '<circle cx="32" cy="42.5" r="2.6" fill="#94A3B8"/>' +
        '<line x1="29.8" y1="44.7" x2="34.2" y2="40.3" stroke="#EF4444" stroke-width="1.3"/>' +
      '</g>';
    }
    if (armour === "steno_badge") {
      return '<polygon points="50,24 58,34 50,44 42,34" fill="#0F766E" stroke="#134E4A" stroke-width="1.5"/>';
    }
    if (armour === "unknown_banner") {
      return '<g>' +
        '<circle cx="51" cy="17" r="7.5" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.5"/>' +
        '<text x="51" y="20" text-anchor="middle" font-size="9.5" font-weight="800" fill="#FFFFFF" font-family="sans-serif">?</text>' +
      '</g>';
    }
    return "";
  }

  function bugOverlaySvg(mood) {
    if (mood === "shielded") {
      return '<path d="M8 14c14-7 34-7 48 0v22c0 12-10 20-24 23C18 56 8 48 8 36z" fill="#0EA5E9" fill-opacity="0.16" stroke="#0284C7" stroke-width="2" stroke-dasharray="4 2"/>';
    }
    if (mood === "fog") {
      return '<g opacity="0.65">' +
        '<rect x="6" y="42" width="52" height="7" rx="3.5" fill="#94A3B8"/>' +
        '<rect x="12" y="13" width="40" height="5" rx="2.5" fill="#CBD5E1"/>' +
      '</g>';
    }
    return "";
  }

  function bug(targetId, mood, opts) {
    var spec = BUG_SPEC[targetId] || { shape: "rod", pal: "gneg", armour: null, name: targetId };
    var pal = GRAM_PALETTE[spec.pal] || GRAM_PALETTE.gneg;
    var m = mood || "idle";
    var cls = "bc-bug-svg bc-bug-" + m + (opts && opts.className ? " " + opts.className : "");
    var a11y = (opts && opts.decorative)
      ? 'aria-hidden="true"'
      : 'role="img" aria-label="' + esc((opts && opts.label) || (spec.name + ", " + m)) + '"';

    var bodyTransform = m === "sad" ? ' transform="rotate(-16 32 34) translate(0 4)" opacity="0.72"' : "";
    var capeBack = spec.armour === "vre_cape" ? bugArmourSvg("vre_cape", m) : "";
    var frontArmour = (spec.armour && spec.armour !== "vre_cape") ? bugArmourSvg(spec.armour, m) : "";
    var faceCy = spec.shape === "chain" ? 29 : 33;
    var faceCx = spec.shape === "chain" ? 38 : spec.shape === "diplo" ? 39 : 32;

    return '<svg class="' + cls + '" viewBox="0 0 64 64" width="48" height="48" ' + a11y + '>' +
      '<g' + bodyTransform + '>' +
        capeBack +
        bugBodySvg(spec.shape, pal) +
        bugFaceSvg(m, faceCx, faceCy) +
        frontArmour +
      '</g>' +
      bugOverlaySvg(m) +
    '</svg>';
  }

  /* ------------------------------------------------------------------ WARRIORS (13 costumes x 5 rank markers) --- */
  var COSTUME_PAL = {
    carbapenem: { body: "#1E3A8A", trim: "#F59E0B", weapon: "broadsword" },
    pen_bli: { body: "#0F766E", trim: "#CCFBF1", weapon: "shield_sword" },
    ceph: { body: "#0369A1", trim: "#BAE6FD", weapon: "spear" },
    penicillin: { body: "#2563EB", trim: "#DBEAFE", weapon: "shortsword" },
    gpc_knight: { body: "#6D28D9", trim: "#DDD6FE", weapon: "towershield" },
    aminoglycoside: { body: "#B45309", trim: "#FDE68A", weapon: "bow", toll: "renal" },
    polymyxin: { body: "#991B1B", trim: "#FCA5A5", weapon: "axe", toll: "last_resort" },
    fq: { body: "#0E7490", trim: "#A5F3FC", weapon: "lance" },
    scout: { body: "#15803D", trim: "#BBF7D0", weapon: "sling" },
    ranger: { body: "#334155", trim: "#CBD5E1", weapon: "dagger" },
    tmpsmx: { body: "#4338CA", trim: "#C7D2FE", weapon: "twin_daggers" },
    urine_guard: { body: "#D97706", trim: "#FEF3C7", weapon: "lantern" },
    engineer: { body: "#0F766E", trim: "#5EEAD4", weapon: "breach" }
  };

  function rankMarkerSvg(title) {
    if (title === "King") {
      return '<path d="M21 15l3-7 5 4 3-5 3 5 5-4 3 7z" fill="#F59E0B" stroke="#78350F" stroke-width="1.4" stroke-linejoin="round"/>';
    }
    if (title === "General") {
      return '<path d="M29 12c0-6 7-8 12-5-2 3-5 5-12 5z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.3"/>';
    }
    if (title === "Captain") {
      return '<path d="M21 31l22 17" stroke="#F59E0B" stroke-width="3.6" stroke-linecap="round"/>';
    }
    if (title === "Soldier") {
      return '<path d="M22 22c0-6 4.5-10 10-10s10 4 10 10z" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5"/>';
    }
    if (title === "Recruit") {
      return '<path d="M23 20c1-4 4-6 9-6s8 2 9 6z" fill="#64748B" stroke="#1E293B" stroke-width="1.3"/>';
    }
    return "";
  }

  function weaponSvg(kind, trim) {
    if (kind === "broadsword") {
      return '<g>' +
        '<path d="M51 11l3 24h-6z" fill="#E2E8F0" stroke="#334155" stroke-width="1.5"/>' +
        '<line x1="45" y1="35" x2="57" y2="35" stroke="#F59E0B" stroke-width="2.6" stroke-linecap="round"/>' +
        '<line x1="51" y1="35" x2="51" y2="43" stroke="#78350F" stroke-width="2.5" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "shield_sword") {
      return '<g>' +
        '<path d="M8 29h13v11c0 5-6.5 9-6.5 9S8 45 8 40z" fill="' + trim + '" stroke="#1E293B" stroke-width="1.6"/>' +
        '<line x1="50" y1="16" x2="50" y2="38" stroke="#E2E8F0" stroke-width="2.8" stroke-linecap="round"/>' +
        '<line x1="46" y1="37" x2="54" y2="37" stroke="#1E293B" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "spear") {
      return '<g>' +
        '<line x1="51" y1="11" x2="51" y2="54" stroke="#78350F" stroke-width="2.4" stroke-linecap="round"/>' +
        '<polygon points="51,6 55,15 47,15" fill="#E2E8F0" stroke="#334155" stroke-width="1.4"/>' +
      '</g>';
    }
    if (kind === "shortsword") {
      return '<g>' +
        '<line x1="50" y1="20" x2="50" y2="39" stroke="#E2E8F0" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="46" y1="38" x2="54" y2="38" stroke="#1E293B" stroke-width="2.2"/>' +
      '</g>';
    }
    if (kind === "towershield") {
      return '<g>' +
        '<rect x="44" y="21" width="14" height="29" rx="3" fill="#DDD6FE" stroke="#4C1D95" stroke-width="1.8"/>' +
        '<path d="M51 26v18M47 32h8" stroke="#6D28D9" stroke-width="2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "bow") {
      return '<g>' +
        '<path d="M47 16c8 6 8 24 0 30" fill="none" stroke="#92400E" stroke-width="2.4" stroke-linecap="round"/>' +
        '<line x1="47" y1="16" x2="47" y2="46" stroke="#CBD5E1" stroke-width="1.2"/>' +
        '<line x1="41" y1="31" x2="58" y2="31" stroke="#334155" stroke-width="1.8"/>' +
      '</g>';
    }
    if (kind === "axe") {
      return '<g>' +
        '<line x1="50" y1="14" x2="50" y2="50" stroke="#78350F" stroke-width="2.4" stroke-linecap="round"/>' +
        '<path d="M50 15c6 0 9 4 9 8s-3 8-9 8z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.5"/>' +
      '</g>';
    }
    if (kind === "lance") {
      return '<g>' +
        '<line x1="47" y1="52" x2="56" y2="8" stroke="#0E7490" stroke-width="2.6" stroke-linecap="round"/>' +
        '<polygon points="56,6 59,13 52,12" fill="#E2E8F0" stroke="#1E293B" stroke-width="1.3"/>' +
      '</g>';
    }
    if (kind === "sling") {
      return '<path d="M46 25c3 9 9 9 11 0" fill="none" stroke="#78350F" stroke-width="2.2" stroke-linecap="round"/>';
    }
    if (kind === "dagger") {
      return '<path d="M48 22l5 14h-4z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.4"/>';
    }
    if (kind === "twin_daggers") {
      return '<path d="M10 24l4 13h-3zM52 24l-4 13h3z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.4"/>';
    }
    if (kind === "lantern") {
      return '<g>' +
        '<rect x="46" y="26" width="10" height="14" rx="2" fill="#FDE68A" stroke="#92400E" stroke-width="1.6"/>' +
        '<path d="M48 26c0-3 6-3 6 0" fill="none" stroke="#92400E" stroke-width="1.5"/>' +
      '</g>';
    }
    /* breach */
    return '<g>' +
      '<rect x="46" y="18" width="10" height="12" rx="2" fill="#5EEAD4" stroke="#134E4A" stroke-width="1.6"/>' +
      '<line x1="51" y1="30" x2="51" y2="48" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>' +
    '</g>';
  }

  function cephChevronsSvg(gen) {
    var n = parseInt(gen, 10);
    if (!n || n < 1 || n > 5) return "";
    var out = '<g>';
    for (var i = 0; i < n; i++) {
      var y = 33 + i * 3.8;
      out += '<path d="M19 ' + y + 'l3-2 3 2" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    out += '</g>';
    return out;
  }

  function warrior(costume, title, opts) {
    var pal = COSTUME_PAL[costume] || COSTUME_PAL.ceph;
    var gen = opts && opts.gen;
    var cls = "bc-war-svg" + (opts && opts.className ? " " + opts.className : "");
    var a11y = (opts && opts.decorative)
      ? 'aria-hidden="true"'
      : 'role="img" aria-label="' + esc((opts && opts.label) || ((title ? title + " " : "") + costume + " warrior")) + '"';

    var body = '<g>' +
      /* Cloak / shoulders */
      (costume === "pen_bli" || costume === "ranger"
        ? '<path d="M16 28l-4 23h40l-4-23z" fill="' + pal.body + '" opacity="0.85" stroke="#0F172A" stroke-width="1.4"/>'
        : '') +
      /* Torso */
      '<rect x="20" y="28" width="24" height="23" rx="6" fill="' + pal.body + '" stroke="#0F172A" stroke-width="1.8"/>' +
      /* Head / Helm */
      '<circle cx="32" cy="21" r="8.5" fill="#FDE68A" stroke="#0F172A" stroke-width="1.8"/>' +
      '<circle cx="29.5" cy="21.5" r="1.2" fill="#0F172A"/>' +
      '<circle cx="34.5" cy="21.5" r="1.2" fill="#0F172A"/>' +
      /* Base helm if no rank helm overrides */
      (!title ? '<path d="M23 19c1-5 4-7 9-7s8 2 9 7z" fill="' + pal.trim + '" stroke="#0F172A" stroke-width="1.5"/>' : '') +
      /* Rank marker */
      (title === "Captain" ? rankMarkerSvg(title) : '') +
      (title && title !== "Captain" ? rankMarkerSvg(title) : '') +
      /* Cephalosporin generation chevrons */
      (costume === "ceph" && gen ? cephChevronsSvg(gen) : '') +
      /* Nephro / last-resort toll dot */
      (pal.toll === "renal"
        ? '<circle cx="14" cy="48" r="5" fill="#FEF3C7" stroke="#B45309" stroke-width="1.3"/><text x="14" y="50.5" text-anchor="middle" font-size="6.5" font-weight="800" fill="#92400E" font-family="sans-serif">K</text>'
        : '') +
      (pal.toll === "last_resort"
        ? '<circle cx="14" cy="48" r="5" fill="#FEE2E2" stroke="#B91C1C" stroke-width="1.3"/><text x="14" y="50.5" text-anchor="middle" font-size="6.5" font-weight="800" fill="#991B1B" font-family="sans-serif">!</text>'
        : '') +
      /* Weapon */
      weaponSvg(pal.weapon, pal.trim) +
    '</g>';

    return '<svg class="' + cls + '" viewBox="0 0 64 64" width="44" height="44" ' + a11y + '>' + body + '</svg>';
  }

  var API = {
    bug: bug,
    warrior: warrior,
    GRAM_PALETTE: GRAM_PALETTE,
    BUG_SPEC: BUG_SPEC,
    COSTUME_PAL: COSTUME_PAL
  };

  root.BC_ART = API;
})(typeof window !== "undefined" ? window : globalThis);
