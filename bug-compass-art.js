/* StewardMD - BugCompass 3D WebP art + parametric SVG fallback (bug-compass-art.js).
 * Exposes window.BC_ART. ES5 only, zero emoji.
 * 23 morphologies + 5 sub-targets x 6 moods; 7 warrior ladder ranks x 2 genders. */
(function (root) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* Gram stain & morphology palette (preserved clinical Gram stain hues) */
  var GRAM_PALETTE = {
    gpc: { fill: "#8B5CF6", shade: "#6D28D9", stroke: "#4C1D95", hi: "#DDD6FE", label: "Gram-positive" },
    gneg: { fill: "#EC4899", shade: "#BE185D", stroke: "#831843", hi: "#FCE7F3", label: "Gram-negative" },
    ana_gneg: { fill: "#DB2777", shade: "#9D174D", stroke: "#701A3C", hi: "#FBCFE8", label: "Anaerobe (Gram-negative)" },
    ana_mix: { fill: "#A855F7", shade: "#7E22CE", stroke: "#581C87", hi: "#F3E8FF", label: "Anaerobe" },
    aty: { fill: "#5B8A96", shade: "#3B6570", stroke: "#23424A", hi: "#CFE4EA", label: "Atypical" }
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
    escappm: { shape: "rod", pal: "gneg", armour: "ampc_shield", name: "AmpC bugs (Enterobacter and friends)" },
    esbl: { shape: "rod", pal: "gneg", armour: "esbl_shield", name: "ESBL bugs" },
    cre: { shape: "rod", pal: "gneg", armour: "cre_q", name: "CRE (carbapenem-resistant)" },
    cre_kpc: { shape: "rod", pal: "gneg", armour: "cre_kpc", name: "CRE (KPC)" },
    cre_oxa48: { shape: "rod", pal: "gneg", armour: "cre_oxa", name: "CRE (OXA-48)" },
    cre_mbl: { shape: "rod", pal: "gneg", armour: "cre_mbl", name: "CRE (NDM / MBL)" },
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
    var f = pal.fill, sh = pal.shade, s = pal.stroke, hi = pal.hi;
    var sw = 'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
    if (shape === "cluster") {
      return '<g>' +
        '<circle cx="20" cy="24" r="9.5" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="44" cy="24" r="9.5" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="21" cy="41" r="9.5" fill="' + f + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="43" cy="41" r="9.5" fill="' + f + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="32" cy="32" r="13.5" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="27.5" cy="23.5" rx="4.6" ry="2.2" fill="' + hi + '" opacity="0.62"/>' +
      '</g>';
    }
    if (shape === "chain") {
      return '<g>' +
        '<circle cx="13" cy="39" r="7.5" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="24" cy="30" r="8.8" fill="' + f + '" stroke="' + s + '" ' + sw + '/>' +
        '<circle cx="38" cy="29" r="11.2" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<circle cx="51" cy="37" r="7.5" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<ellipse cx="34.5" cy="22" rx="3.8" ry="1.8" fill="' + hi + '" opacity="0.62"/>' +
      '</g>';
    }
    if (shape === "diplo") {
      return '<g>' +
        '<ellipse cx="22.5" cy="34" rx="11.5" ry="13" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<ellipse cx="39.5" cy="33" rx="12.8" ry="14" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="35.5" cy="23.5" rx="4.5" ry="2.2" fill="' + hi + '" opacity="0.6"/>' +
      '</g>';
    }
    if (shape === "kidney_diplo") {
      return '<g>' +
        '<path d="M16 21c-6.5 0-9.5 6.5-9.5 13s3 13 9.5 13c4 0 6.2-3 6.2-6.2 0-3-2-4.2-2-6.8s2-3.8 2-6.8c0-3.2-2.2-6.2-6.2-6.2z" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<path d="M46.5 20c7.2 0 11.5 6.5 11.5 14s-4.3 14-11.5 14c-5 0-8-3.2-8-7.2 0-3 2-4.2 2-6.8s-2-3.8-2-6.8c0-4 3-7.2 8-7.2z" fill="' + f + '" stroke="' + s + '" stroke-width="2.4" stroke-linejoin="round"/>' +
        '<ellipse cx="48.5" cy="25.5" rx="3.2" ry="1.8" fill="' + hi + '" opacity="0.55"/>' +
      '</g>';
    }
    if (shape === "coccobacilli") {
      return '<g>' +
        '<rect x="12" y="23" width="23" height="17.5" rx="8.8" transform="rotate(-12 24 31)" fill="' + sh + '" stroke="' + s + '" ' + sw + '/>' +
        '<rect x="23" y="23" width="27" height="20.5" rx="10.2" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="34" cy="27.5" rx="5.5" ry="2" fill="' + hi + '" opacity="0.55"/>' +
      '</g>';
    }
    if (shape === "polar_rod") {
      return '<g>' +
        '<path d="M47 31c6-5 9 4 14-2" fill="none" stroke="' + s + '" stroke-width="2.2" stroke-linecap="round"/>' +
        '<path d="M47 36c6 4 9-3 14 2" fill="none" stroke="' + s + '" stroke-width="1.8" stroke-linecap="round"/>' +
        '<rect x="10" y="21" width="39" height="24" rx="12" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="25" cy="26.5" rx="8.5" ry="2.4" fill="' + hi + '" opacity="0.58"/>' +
      '</g>';
    }
    if (shape === "tumbling_rod") {
      return '<g>' +
        '<path d="M13 26c-5-4-7 2-10-2M13 39c-5 4-7-2-10 2M49 25c5-4 7 2 10-2M49 40c5 4 7-2 10 2" fill="none" stroke="' + s + '" stroke-width="1.9" stroke-linecap="round"/>' +
        '<rect x="13" y="21" width="36" height="23" rx="11.5" transform="rotate(-7 31 32)" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="26" cy="26" rx="7.5" ry="2.2" fill="' + hi + '" opacity="0.58"/>' +
      '</g>';
    }
    if (shape === "swarm_rod") {
      return '<g>' +
        '<path d="M11 29c-4-3-6 2-9-1M11 37c-4 3-6-2-9 1M53 29c4-3 6 2 9-1M53 37c4 3 6-2 9 1M23 20c-2-5 3-6 0-10M40 20c2-5-3-6 0-10" fill="none" stroke="' + s + '" stroke-width="1.8" stroke-linecap="round"/>' +
        '<rect x="11" y="21" width="42" height="24" rx="12" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="28" cy="26.5" rx="8.5" ry="2.4" fill="' + hi + '" opacity="0.58"/>' +
      '</g>';
    }
    if (shape === "capsule_rod") {
      return '<g>' +
        '<rect x="7" y="17" width="50" height="32" rx="16" fill="' + hi + '" opacity="0.42" stroke="' + s + '" stroke-width="1.5" stroke-dasharray="3.5 2.5"/>' +
        '<rect x="11" y="21" width="42" height="24" rx="12" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
        '<ellipse cx="28" cy="26.5" rx="8.5" ry="2.4" fill="' + hi + '" opacity="0.58"/>' +
      '</g>';
    }
    if (shape === "spindle") {
      return '<g>' +
        '<path d="M7 33c9-11 23-14 40-9 5.5 2 9.5 5.5 11.5 9-2 3.5-6 7-11.5 9-17 5-31 2-40-9z" fill="' + f + '" stroke="' + s + '" stroke-width="2.4" stroke-linejoin="round"/>' +
        '<ellipse cx="28" cy="28" rx="8.5" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "blob") {
      return '<g>' +
        '<path d="M15 23c4.5-6.5 15-8.5 25-5 9.5 3.2 13.5 10.5 11.5 18.5-2 7.5-10.5 11.5-21.5 10.5-12.5-1-19.5-8.5-17.5-16.5 1-3 1-5 2.5-7.5z" fill="' + f + '" stroke="' + s + '" stroke-width="2.2" stroke-dasharray="4.5 2.5" stroke-linejoin="round"/>' +
        '<ellipse cx="28" cy="24.5" rx="6.5" ry="2.5" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    if (shape === "pale_rod") {
      return '<g>' +
        '<rect x="11" y="22" width="42" height="22" rx="11" fill="' + f + '" opacity="0.78" stroke="' + s + '" stroke-width="2" stroke-dasharray="5.5 2.5"/>' +
        '<ellipse cx="28" cy="27" rx="7.5" ry="2.2" fill="' + hi + '" opacity="0.5"/>' +
      '</g>';
    }
    /* Default rod with pili */
    return '<g>' +
      '<path d="M16 19v-3.5M26 18v-3.5M38 18v-3.5M48 19v-3.5M16 47v3.5M26 48v3.5M38 48v3.5M48 47v3.5" stroke="' + s + '" stroke-width="1.7" stroke-linecap="round"/>' +
      '<rect x="11" y="20" width="42" height="26" rx="13" fill="' + f + '" stroke="' + s + '" stroke-width="2.4"/>' +
      '<ellipse cx="28" cy="25.5" rx="9" ry="2.4" fill="' + hi + '" opacity="0.58"/>' +
    '</g>';
  }

  function bugFaceSvg(mood, cx, cy) {
    var x = cx || 32, y = cy || 33;
    if (mood === "sad") {
      return '<g>' +
        /* Droopy brows + crisp X eyes */
        '<path d="M' + (x - 10) + ' ' + (y - 5.5) + 'l5 -2M' + (x + 10) + ' ' + (y - 5.5) + 'l-5 -2" fill="none" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round"/>' +
        '<path d="M' + (x - 8.5) + ' ' + (y - 3) + 'l4.6 4.6m0-4.6l-4.6 4.6M' + (x + 3.9) + ' ' + (y - 3) + 'l4.6 4.6m0-4.6l-4.6 4.6" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round"/>' +
        /* Downturned mouth */
        '<path d="M' + (x - 5) + ' ' + (y + 8) + 'q5-4.5 10 0" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round"/>' +
        /* Tear drop */
        '<g class="bc-tear">' +
          '<path d="M' + (x + 8.5) + ' ' + (y + 2) + 'c1.8 2.4 2.8 4.1 2.8 5.4a2.8 2.8 0 0 1-5.6 0c0-1.3 1-3 2.8-5.4z" fill="#38BDF8" stroke="#0369A1" stroke-width="1.1"/>' +
          '<circle cx="' + (x + 7.7) + '" cy="' + (y + 7.2) + '" r="0.9" fill="#E0F2FE"/>' +
        '</g>' +
      '</g>';
    }
    if (mood === "dizzy") {
      return '<g>' +
        /* Spiral eyes */
        '<circle cx="' + (x - 6.5) + '" cy="' + (y - 1) + '" r="4.2" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.1"/>' +
        '<path d="M' + (x - 6.5) + ' ' + (y - 1) + 'm0 -0.5a1 1 0 1 1 -1 1a1.8 1.8 0 1 1 2.2 1.2" fill="none" stroke="#0F172A" stroke-width="1.3" stroke-linecap="round"/>' +
        '<circle cx="' + (x + 6.5) + '" cy="' + (y - 1) + '" r="4.2" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.1"/>' +
        '<path d="M' + (x + 6.5) + ' ' + (y - 1) + 'm0 -0.5a1 1 0 1 1 1 1a1.8 1.8 0 1 1 -2.2 1.2" fill="none" stroke="#0F172A" stroke-width="1.3" stroke-linecap="round"/>' +
        /* Wavy mouth */
        '<path d="M' + (x - 5.5) + ' ' + (y + 6.2) + 'q2.7-2.2 5.5 0t5.5 0" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>' +
        /* Bandage strip */
        '<g transform="rotate(-12 ' + x + ' ' + (y - 8) + ')">' +
          '<rect x="' + (x - 10) + '" y="' + (y - 11.5) + '" width="20" height="5.5" rx="2.4" fill="#FEF3C7" stroke="#92400E" stroke-width="1.2"/>' +
          '<line x1="' + (x - 3) + '" y1="' + (y - 11.5) + '" x2="' + (x - 3) + '" y2="' + (y - 6) + '" stroke="#D97706" stroke-width="0.9"/>' +
          '<line x1="' + (x + 3) + '" y1="' + (y - 11.5) + '" x2="' + (x + 3) + '" y2="' + (y - 6) + '" stroke="#D97706" stroke-width="0.9"/>' +
        '</g>' +
      '</g>';
    }
    if (mood === "smug") {
      return '<g>' +
        /* Raised mischievous brows */
        '<path d="M' + (x - 11) + ' ' + (y - 6.8) + 'q3.5-2.6 6.8 0.8M' + (x + 11) + ' ' + (y - 6.8) + 'q-3.5-2.6-6.8 0.8" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round"/>' +
        /* Narrowed half-lidded eyes */
        '<ellipse cx="' + (x - 6.2) + '" cy="' + (y - 1.5) + '" rx="3.8" ry="2.6" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.1"/>' +
        '<circle cx="' + (x - 5.2) + '" cy="' + (y - 1.3) + '" r="1.6" fill="#0F172A"/>' +
        '<ellipse cx="' + (x + 6.2) + '" cy="' + (y - 1.5) + '" rx="3.8" ry="2.6" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.1"/>' +
        '<circle cx="' + (x + 7.2) + '" cy="' + (y - 1.3) + '" r="1.6" fill="#0F172A"/>' +
        /* Wide toothy grin */
        '<path d="M' + (x - 8) + ' ' + (y + 3.5) + 'q8 8 16 0z" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<line x1="' + (x - 3) + '" y1="' + (y + 4) + '" x2="' + (x - 3) + '" y2="' + (y + 6.8) + '" stroke="#CBD5E1" stroke-width="1"/>' +
        '<line x1="' + (x + 3) + '" y1="' + (y + 4) + '" x2="' + (x + 3) + '" y2="' + (y + 6.8) + '" stroke="#CBD5E1" stroke-width="1"/>' +
      '</g>';
    }
    if (mood === "fog") {
      return '<g>' +
        '<circle cx="' + (x - 5.8) + '" cy="' + (y - 2) + '" r="2.8" fill="#FFFFFF" opacity="0.88"/>' +
        '<circle cx="' + (x + 5.8) + '" cy="' + (y - 2) + '" r="2.8" fill="#FFFFFF" opacity="0.88"/>' +
        '<circle cx="' + (x - 5.8) + '" cy="' + (y - 2) + '" r="1.3" fill="#0F172A"/>' +
        '<circle cx="' + (x + 5.8) + '" cy="' + (y - 2) + '" r="1.3" fill="#0F172A"/>' +
        '<line x1="' + (x - 4) + '" y1="' + (y + 5.2) + '" x2="' + (x + 4) + '" y2="' + (y + 5.2) + '" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round"/>' +
      '</g>';
    }
    /* idle or shielded: friendly eyes with bright catchlights */
    return '<g>' +
      '<circle cx="' + (x - 6.2) + '" cy="' + (y - 1.5) + '" r="3.4" fill="#FFFFFF" stroke="#0F172A" stroke-width="1"/>' +
      '<circle cx="' + (x - 5.5) + '" cy="' + (y - 1.5) + '" r="1.7" fill="#0F172A"/>' +
      '<circle cx="' + (x - 6.6) + '" cy="' + (y - 2.3) + '" r="0.7" fill="#FFFFFF"/>' +
      '<circle cx="' + (x + 6.2) + '" cy="' + (y - 1.5) + '" r="3.4" fill="#FFFFFF" stroke="#0F172A" stroke-width="1"/>' +
      '<circle cx="' + (x + 6.9) + '" cy="' + (y - 1.5) + '" r="1.7" fill="#0F172A"/>' +
      '<circle cx="' + (x + 5.8) + '" cy="' + (y - 2.3) + '" r="0.7" fill="#FFFFFF"/>' +
      '<path d="M' + (x - 4.2) + ' ' + (y + 5) + 'q4.2 2.4 8.4 0" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round"/>' +
    '</g>';
  }

  function bugArmourSvg(armour, mood) {
    if (!armour) return "";
    if (armour === "mrsa_helm") {
      return '<g>' +
        '<path d="M17 22c0-8.5 6.5-13.5 15-13.5s15 5 15 13.5z" fill="#64748B" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M32 3.5v5.5M22.5 6.5l3 5M41.5 6.5l-3 5" stroke="#1E293B" stroke-width="2.2" stroke-linecap="round"/>' +
        '<line x1="16" y1="22" x2="48" y2="22" stroke="#E2E8F0" stroke-width="2.2" stroke-linecap="round"/>' +
        '<circle cx="24" cy="18" r="1.1" fill="#E2E8F0"/><circle cx="32" cy="18" r="1.1" fill="#E2E8F0"/><circle cx="40" cy="18" r="1.1" fill="#E2E8F0"/>' +
      '</g>';
    }
    if (armour === "esbl_shield") {
      return '<g>' +
        '<circle cx="51" cy="39" r="10.5" fill="#F59E0B" stroke="#78350F" stroke-width="2"/>' +
        '<circle cx="51" cy="39" r="6" fill="#FEF3C7" stroke="#92400E" stroke-width="1.3"/>' +
        '<circle cx="51" cy="39" r="2" fill="#B45309"/>' +
      '</g>';
    }
    if (armour === "ampc_shield") {
      var tilt = mood === "smug" ? " rotate(-10 51 38)" : "";
      return '<g transform="' + tilt + '">' +
        '<path d="M42.5 28.5h16v11.5c0 5.5-8 9.5-8 9.5s-8-4-8-9.5z" fill="#D97706" stroke="#78350F" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M47 34.5h7M50.5 31v7" stroke="#FEF3C7" stroke-width="2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (armour === "cre_kpc" || armour === "cre_oxa" || armour === "cre_mbl" || armour === "cre_q") {
      var tag = armour === "cre_kpc" ? "KPC" : armour === "cre_oxa" ? "OXA" : armour === "cre_mbl" ? "MBL" : "?";
      var bg = armour === "cre_mbl" ? "#991B1B" : armour === "cre_oxa" ? "#7C2D12" : "#334155";
      return '<g>' +
        '<path d="M9 47h46v10.5H9z" fill="#475569" stroke="#0F172A" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<path d="M9 47v-5h7.5v5h7.5v-5h8v5h7.5v-5h8v5h7.5v-5" fill="#64748B" stroke="#0F172A" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<rect x="19" y="48.5" width="26" height="8.5" rx="2.5" fill="' + bg + '"/>' +
        '<text x="32" y="55" text-anchor="middle" font-size="6.4" font-weight="700" fill="#FFFFFF" font-family="sans-serif">' + tag + '</text>' +
      '</g>';
    }
    if (armour === "vre_cape") {
      return '<path d="M11 25L5.5 49l12.5-3 2-18zM51 25l6.5 24-12.5-3-2-18z" fill="#991B1B" stroke="#450A0A" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    if (armour === "anaer_mask") {
      return '<g>' +
        '<rect x="22" y="38.5" width="20" height="9.5" rx="4.5" fill="#1E293B" stroke="#0F172A" stroke-width="1.4"/>' +
        '<circle cx="32" cy="43.2" r="2.8" fill="#94A3B8"/>' +
        '<line x1="29.6" y1="45.6" x2="34.4" y2="40.8" stroke="#EF4444" stroke-width="1.5" stroke-linecap="round"/>' +
      '</g>';
    }
    if (armour === "steno_badge") {
      return '<polygon points="51,24 59,34 51,44 43,34" fill="#0F766E" stroke="#134E4A" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    if (armour === "capsule_ring") {
      return '<rect x="5" y="18" width="55" height="32" rx="16" fill="none" stroke="#831843" stroke-width="1.4" stroke-dasharray="3 2.5" opacity="0.65"/>';
    }
    if (armour === "unknown_banner") {
      return '<g>' +
        '<circle cx="51.5" cy="16.5" r="8" fill="#1E293B" stroke="#F8FAFC" stroke-width="1.6"/>' +
        '<text x="51.5" y="20" text-anchor="middle" font-size="10" font-weight="800" fill="#FFFFFF" font-family="sans-serif">?</text>' +
      '</g>';
    }
    return "";
  }

  function bugOverlaySvg(mood) {
    if (mood === "shielded") {
      return '<path d="M8 14c14-7 34-7 48 0v22c0 12-10 20-24 23C18 56 8 48 8 36z" fill="#0EA5E9" fill-opacity="0.16" stroke="#0284C7" stroke-width="2" stroke-dasharray="4 2" stroke-linejoin="round"/>';
    }
    if (mood === "fog") {
      return '<g opacity="0.72">' +
        '<rect x="6" y="42" width="52" height="7" rx="3.5" fill="#94A3B8"/>' +
        '<rect x="12" y="12" width="40" height="5.5" rx="2.75" fill="#CBD5E1"/>' +
      '</g>';
    }
    return "";
  }

  function bug(targetId, mood, opts) {
    var spec = BUG_SPEC[targetId] || { shape: "rod", pal: "gneg", armour: null, name: targetId };
    var pal = GRAM_PALETTE[spec.pal] || GRAM_PALETTE.gneg;
    var m = mood || "idle";
    var sz = (opts && opts.size) || 58;
    var cls = "bc-bug-svg bc-bug-" + m + (opts && opts.className ? " " + opts.className : "");
    var a11y = (opts && opts.decorative)
      ? 'aria-hidden="true"'
      : 'role="img" aria-label="' + esc((opts && opts.label) || (spec.name + ", " + m)) + '"';

    var bodyTransform = m === "sad" ? ' transform="rotate(-14 32 34) translate(0 4)" opacity="0.78"' : "";
    var capeBack = spec.armour === "vre_cape" ? bugArmourSvg("vre_cape", m) : "";
    var frontArmour = (spec.armour && spec.armour !== "vre_cape") ? bugArmourSvg(spec.armour, m) : "";
    var faceCy = spec.shape === "chain" ? 29 : 33;
    var faceCx = spec.shape === "chain" ? 38 : spec.shape === "diplo" ? 39.5 : 32;

    return '<svg class="' + cls + '" viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '" ' + a11y + '>' +
      '<ellipse cx="32" cy="56" rx="18" ry="3.5" fill="#0F172A" opacity="' + (m === "sad" ? "0.08" : "0.12") + '"/>' +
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
    if (title === "Emperor" || title === "Empress") {
      return '<g class="bc-crown">' +
        '<path d="M18 16l3.5-8.5 5.5 4.5 5-6.5 5 6.5 5.5-4.5L46 16z" fill="#F59E0B" stroke="#78350F" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<circle cx="32" cy="11.5" r="1.6" fill="#DC2626"/><circle cx="24.5" cy="13" r="1.1" fill="#0EA5E9"/><circle cx="39.5" cy="13" r="1.1" fill="#0EA5E9"/>' +
      '</g>';
    }
    if (title === "King" || title === "Queen") {
      return '<g class="bc-crown">' +
        '<path d="M20 15.5l3-7.5 5 4.2L32 6.5l4 5.7 5-4.2 3 7.5z" fill="#F59E0B" stroke="#78350F" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<circle cx="32" cy="12" r="1.3" fill="#EF4444"/>' +
      '</g>';
    }
    if (title === "Prince" || title === "Princess" || title === "General") {
      return '<path d="M28 12.5c0-6.5 7.5-8.5 13-5.5-2.2 3.4-5.5 5.5-13 5.5z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.5" stroke-linejoin="round"/>';
    }
    if (title === "Duke" || title === "Duchess" || title === "Captain") {
      return '<g>' +
        '<path d="M20 30l24 19" stroke="#F59E0B" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="32" cy="39.5" r="2.2" fill="#FEF3C7" stroke="#92400E" stroke-width="1"/>' +
      '</g>';
    }
    if (title === "Knight" || title === "Soldier") {
      return '<path d="M21.5 21.5c0-6.5 4.8-10.5 10.5-10.5s10.5 4 10.5 10.5z" fill="#94A3B8" stroke="#1E293B" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    if (title === "Squire" || title === "Recruit") {
      return '<path d="M22.5 19.5c1-4.2 4.2-6.5 9.5-6.5s8.5 2.3 9.5 6.5z" fill="#64748B" stroke="#1E293B" stroke-width="1.5" stroke-linejoin="round"/>';
    }
    return "";
  }

  function weaponSvg(kind, trim) {
    if (kind === "broadsword") {
      return '<g>' +
        '<path d="M51 9.5l3.2 25.5h-6.4z" fill="#E2E8F0" stroke="#334155" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<line x1="44.5" y1="35" x2="57.5" y2="35" stroke="#F59E0B" stroke-width="2.8" stroke-linecap="round"/>' +
        '<line x1="51" y1="35" x2="51" y2="43.5" stroke="#78350F" stroke-width="2.6" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "shield_sword") {
      return '<g>' +
        '<path d="M7.5 28.5h13.5v11.5c0 5-6.8 9-6.8 9s-6.7-4-6.7-9z" fill="' + trim + '" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<line x1="50.5" y1="15" x2="50.5" y2="38.5" stroke="#E2E8F0" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="46" y1="37.5" x2="55" y2="37.5" stroke="#1E293B" stroke-width="2.3" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "spear") {
      return '<g>' +
        '<line x1="51.5" y1="11" x2="51.5" y2="54.5" stroke="#78350F" stroke-width="2.6" stroke-linecap="round"/>' +
        '<polygon points="51.5,5 56,15 47,15" fill="#E2E8F0" stroke="#334155" stroke-width="1.5" stroke-linejoin="round"/>' +
      '</g>';
    }
    if (kind === "shortsword") {
      return '<g>' +
        '<line x1="50.5" y1="19" x2="50.5" y2="39" stroke="#E2E8F0" stroke-width="3.2" stroke-linecap="round"/>' +
        '<line x1="46" y1="38.5" x2="55" y2="38.5" stroke="#1E293B" stroke-width="2.4" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "towershield") {
      return '<g>' +
        '<rect x="43.5" y="20.5" width="15" height="30" rx="3.5" fill="#DDD6FE" stroke="#4C1D95" stroke-width="1.9"/>' +
        '<path d="M51 25.5v19M46.5 32.5h9" stroke="#6D28D9" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "bow") {
      return '<g>' +
        '<path d="M47 15.5c8.5 6.5 8.5 24.5 0 31" fill="none" stroke="#92400E" stroke-width="2.6" stroke-linecap="round"/>' +
        '<line x1="47" y1="15.5" x2="47" y2="46.5" stroke="#CBD5E1" stroke-width="1.3"/>' +
        '<line x1="41" y1="31" x2="58.5" y2="31" stroke="#334155" stroke-width="2" stroke-linecap="round"/>' +
      '</g>';
    }
    if (kind === "axe") {
      return '<g>' +
        '<line x1="50" y1="13" x2="50" y2="51" stroke="#78350F" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M50 14.5c6.5 0 9.5 4.2 9.5 8.5s-3 8.5-9.5 8.5z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.7" stroke-linejoin="round"/>' +
      '</g>';
    }
    if (kind === "lance") {
      return '<g>' +
        '<line x1="47" y1="52.5" x2="56.5" y2="7.5" stroke="#0E7490" stroke-width="2.8" stroke-linecap="round"/>' +
        '<polygon points="56.5,5.5 59.5,13 52.5,12" fill="#E2E8F0" stroke="#1E293B" stroke-width="1.4" stroke-linejoin="round"/>' +
      '</g>';
    }
    if (kind === "sling") {
      return '<path d="M46 25c3 9.5 9.5 9.5 11.5 0" fill="none" stroke="#78350F" stroke-width="2.4" stroke-linecap="round"/>';
    }
    if (kind === "dagger") {
      return '<path d="M48 21.5l5.5 15h-4.5z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    if (kind === "twin_daggers") {
      return '<path d="M9.5 23.5l4.2 14h-3.2zM53 23.5l-4.2 14h3.2z" fill="#CBD5E1" stroke="#1E293B" stroke-width="1.6" stroke-linejoin="round"/>';
    }
    if (kind === "lantern") {
      return '<g>' +
        '<rect x="46" y="26" width="10.5" height="14.5" rx="2.5" fill="#FDE68A" stroke="#92400E" stroke-width="1.7"/>' +
        '<path d="M48.5 26c0-3.2 5.5-3.2 5.5 0" fill="none" stroke="#92400E" stroke-width="1.6"/>' +
      '</g>';
    }
    /* breach */
    return '<g>' +
      '<rect x="46" y="17.5" width="10.5" height="12.5" rx="2.5" fill="#5EEAD4" stroke="#134E4A" stroke-width="1.7"/>' +
      '<line x1="51.2" y1="30" x2="51.2" y2="48.5" stroke="#1E293B" stroke-width="2.6" stroke-linecap="round"/>' +
    '</g>';
  }

  function cephChevronsSvg(gen) {
    var n = parseInt(gen, 10);
    if (!n || n < 1 || n > 5) return "";
    var out = '<g>';
    for (var i = 0; i < n; i++) {
      var y = 33.5 + i * 3.8;
      out += '<path d="M21 ' + y + 'l3-2 3 2" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    out += '</g>';
    return out;
  }

  function warrior(costume, title, opts) {
    var pal = COSTUME_PAL[costume] || COSTUME_PAL.ceph;
    var gen = opts && opts.gen;
    var sz = (opts && opts.size) || 56;
    var cls = "bc-war-svg" + (opts && opts.className ? " " + opts.className : "");
    var a11y = (opts && opts.decorative)
      ? 'aria-hidden="true"'
      : 'role="img" aria-label="' + esc((opts && opts.label) || ((title ? title + " " : "") + costume + " warrior")) + '"';

    var body = '<g>' +
      '<ellipse cx="32" cy="56" rx="16" ry="3.2" fill="#0F172A" opacity="0.12"/>' +
      /* Cloak / shoulders */
      (costume === "pen_bli" || costume === "ranger"
        ? '<path d="M16 28l-4.5 24h41l-4.5-24z" fill="' + pal.body + '" opacity="0.86" stroke="#0F172A" stroke-width="1.6" stroke-linejoin="round"/>'
        : '') +
      /* Torso with subtle belt & shoulder trim */
      '<rect x="19" y="27.5" width="26" height="24.5" rx="7.5" fill="' + pal.body + '" stroke="#0F172A" stroke-width="2"/>' +
      '<rect x="19.5" y="42.5" width="25" height="3.2" fill="#0F172A" opacity="0.22"/>' +
      '<circle cx="32" cy="44" r="2.2" fill="' + pal.trim + '"/>' +
      /* Friendly rounded head & eyes with brows */
      '<circle cx="32" cy="20.5" r="9.2" fill="#FDE68A" stroke="#0F172A" stroke-width="2"/>' +
      '<circle cx="29" cy="21" r="1.4" fill="#0F172A"/>' +
      '<circle cx="35" cy="21" r="1.4" fill="#0F172A"/>' +
      '<path d="M29.8 24.5q2.2 1.6 4.4 0" fill="none" stroke="#78350F" stroke-width="1.4" stroke-linecap="round"/>' +
      /* Base helm if no rank helm overrides */
      (!title ? '<path d="M22.5 18.5c1-5.5 4.2-7.5 9.5-7.5s8.5 2 9.5 7.5z" fill="' + pal.trim + '" stroke="#0F172A" stroke-width="1.6" stroke-linejoin="round"/>' : '') +
      /* Rank marker */
      (title === "Captain" ? rankMarkerSvg(title) : '') +
      (title && title !== "Captain" ? rankMarkerSvg(title) : '') +
      /* Cephalosporin generation chevrons */
      (costume === "ceph" && gen ? cephChevronsSvg(gen) : '') +
      /* Nephro / last-resort toll dot */
      (pal.toll === "renal"
        ? '<circle cx="13.5" cy="48.5" r="5.5" fill="#FEF3C7" stroke="#B45309" stroke-width="1.4"/><text x="13.5" y="51" text-anchor="middle" font-size="6.8" font-weight="800" fill="#92400E" font-family="sans-serif">K</text>'
        : '') +
      (pal.toll === "last_resort"
        ? '<circle cx="13.5" cy="48.5" r="5.5" fill="#FEE2E2" stroke="#B91C1C" stroke-width="1.4"/><text x="13.5" y="51" text-anchor="middle" font-size="6.8" font-weight="800" fill="#991B1B" font-family="sans-serif">!</text>'
        : '') +
      /* Weapon */
      weaponSvg(pal.weapon, pal.trim) +
    '</g>';

    return '<svg class="' + cls + '" viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '" ' + a11y + '>' + body + '</svg>';
  }

  /* ------------------------------------------------------------------ 3D Transparent WebP Helpers --- */
  var BUG_PARENT_MAP = {
    cre_kpc: "cre",
    cre_oxa48: "cre",
    cre_mbl: "cre",
    vre: "efaecium",
    efaecium_vse: "efaecium"
  };

  function bugImgPath(targetId, mood) {
    var baseId = BUG_PARENT_MAP[targetId] || targetId;
    if (!BUG_SPEC[baseId]) baseId = "ecoli";
    var m = mood || "idle";
    var imgMood = "idle";
    if (m === "sad" || m === "smug" || m === "dizzy") imgMood = m;
    return "media/bugcompass/bugs/" + baseId + "-" + imgMood + ".webp";
  }

  function warriorImgPath(drugIdOrRank, opts) {
    if (opts && opts.img) return opts.img;
    if (root.BC_ENGINE && root.BC_ENGINE.titleFor && drugIdOrRank) {
      var m = root.BC_SAFETY && root.BC_SAFETY.getMeta && root.BC_SAFETY.getMeta(drugIdOrRank);
      if (m) return root.BC_ENGINE.titleFor(m.id).img;
    }
    var r = String(drugIdOrRank || "squire").toLowerCase();
    var isF = r === "empress" || r === "queen" || r === "princess" || r === "duchess" || !!(opts && opts.female);
    var norm = r === "empress" ? "emperor" : r === "queen" ? "king" : r === "princess" ? "prince" : r === "duchess" ? "duke" : r;
    if (!/^(emperor|king|prince|duke|knight|soldier|squire)$/.test(norm)) norm = "squire";
    return "media/bugcompass/warriors/" + norm + "-" + (isF ? "f" : "m") + ".webp";
  }

  function resolveSrc(path, opts) {
    if (opts && opts.uriMap && opts.uriMap[path]) return opts.uriMap[path];
    return path;
  }

  function bug3d(targetId, mood, opts) {
    opts = opts || {};
    var spec = BUG_SPEC[targetId] || { shape: "rod", pal: "gneg", armour: null, name: targetId };
    var m = mood || "idle";
    var sz = Math.min(320, opts.size || 64);
    var relPath = bugImgPath(targetId, m);
    var src = resolveSrc(relPath, opts);
    var deco = !!opts.decorative;
    var altTxt = deco ? "" : (opts.alt || opts.label || (spec.name + ", " + (m === "sad" ? "killed" : m === "smug" ? "escaped" : m === "dizzy" ? "maybe" : m === "shielded" ? "blocked here" : m === "fog" ? "no data" : "ready")));
    var lazyAttr = opts.lazy ? ' loading="lazy"' : '';
    var imgA11y = deco ? ' alt="" aria-hidden="true"' : ' alt="' + esc(altTxt) + '"';
    var breatheCls = opts.breathe ? " bc-breathe" : "";
    var phaseStyle = (opts.breathe && opts.phase != null) ? ";--b-phase:" + opts.phase : "";
    var extraCls = opts.className ? " " + opts.className : "";
    var floorShadow = opts.noShadow ? "" : '<span class="bc-floor-shadow" aria-hidden="true"></span>';
    var fbSvg = bug(targetId, m, { size: sz, decorative: true });

    var overlay = "";
    if (m === "shielded") {
      overlay = '<span class="bc-shield-wall" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24"><path d="M12 2.5l7.5 3v5.5c0 4.8-3.2 8.8-7.5 10.5C7.7 19.8 4.5 15.8 4.5 11V5.5l7.5-3z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8 16l8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      '</span>';
    } else if (m === "fog") {
      overlay = '<span class="bc-fog-veil" aria-hidden="true"></span>';
    }

    return '<span class="bc-art3d bc-art3d-bug bc-mood-' + esc(m) + breatheCls + extraCls + '" style="width:' + sz + 'px;height:' + sz + 'px' + phaseStyle + '">' +
      floorShadow +
      '<img class="bc-art-img' + (m === "fog" ? " bc-art-fog-img" : "") + '" src="' + esc(src) + '" width="' + sz + '" height="' + sz + '" decoding="async"' + lazyAttr + imgA11y + ' onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.hidden=false;" />' +
      '<span class="bc-art-fb" hidden aria-hidden="true">' + fbSvg + '</span>' +
      overlay +
    '</span>';
  }

  function warrior3d(drugId, titleObj, opts) {
    opts = opts || {};
    var safety = root.BC_SAFETY;
    var meta = safety && safety.getMeta ? safety.getMeta(drugId) : null;
    var t = titleObj || (root.BC_ENGINE && root.BC_ENGINE.titleFor && drugId ? root.BC_ENGINE.titleFor(drugId) : null) || {
      rank: "Squire",
      word: "Squire",
      img: warriorImgPath(drugId, opts)
    };
    var sz = Math.min(320, opts.size || 64);
    var src = resolveSrc(t.img || warriorImgPath(t.word, opts), opts);
    var deco = !!opts.decorative;
    var altTxt = deco ? "" : (opts.alt || opts.label || (t.word + " " + (meta ? meta.short : (drugId || ""))));
    var lazyAttr = opts.lazy ? ' loading="lazy"' : '';
    var imgA11y = deco ? ' alt="" aria-hidden="true"' : ' alt="' + esc(altTxt) + '"';
    var breatheCls = opts.breathe ? " bc-breathe" : "";
    var phaseStyle = (opts.breathe && opts.phase != null) ? ";--b-phase:" + opts.phase : "";
    var extraCls = opts.className ? " " + opts.className : "";
    var floorShadow = opts.noShadow ? "" : '<span class="bc-floor-shadow" aria-hidden="true"></span>';
    var fbSvg = warrior(meta ? meta.costume : "ceph", t.rank || "King", { gen: meta ? meta.gen : null, size: sz, decorative: true });

    return '<span class="bc-art3d bc-art3d-war bc-rank-' + esc(String(t.rank || "squire").toLowerCase()) + breatheCls + extraCls + '" style="width:' + sz + 'px;height:' + sz + 'px' + phaseStyle + '">' +
      floorShadow +
      '<img class="bc-art-img" src="' + esc(src) + '" width="' + sz + '" height="' + sz + '" decoding="async"' + lazyAttr + imgA11y + ' onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.hidden=false;" />' +
      '<span class="bc-art-fb" hidden aria-hidden="true">' + fbSvg + '</span>' +
    '</span>';
  }

  var API = {
    bug: bug,
    warrior: warrior,
    bug3d: bug3d,
    warrior3d: warrior3d,
    bugImgPath: bugImgPath,
    warriorImgPath: warriorImgPath,
    GRAM_PALETTE: GRAM_PALETTE,
    BUG_SPEC: BUG_SPEC,
    COSTUME_PAL: COSTUME_PAL
  };

  root.BC_ART = API;
})(typeof window !== "undefined" ? window : globalThis);
