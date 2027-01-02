/* functions/_ref_page.js — Public SEO reference page renderer (calculators, drugs, antibiogram).
 * =========================================================================================
 * Renders crawlable, script-free HTML teaser pages from functions/_ref_data.js when
 * env.SEO_PAGES_ON === "1".
 *
 * Intentionally exposes LIMITED data only:
 *   - Calculators: title, summary, concise formula + input labels, citation, last-reviewed date
 *   - Drugs: name, class, NLEM badge, summary, adult dose summary, citation, last-reviewed date
 *   - Antibiogram: state/region, summary, top-line resistance figures (up to 8), citation, date
 * No full monographs, no full antibiogram matrices, no question bank, no PHI, no executable JS.
 */
import { REF_CALCULATORS, REF_DRUGS, REF_ANTIBIOGRAM } from "./_ref_data.js";

export const CANONICAL_ORIGIN = "https://stewardmd.in";
export const APP_STORE_URL = "https://apps.apple.com/app/stewardmd";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=in.stewardmd.app";

const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

export function isSeoPagesEnabled(env) {
  return String((env && env.SEO_PAGES_ON) || "") === "1";
}

export function isPreviewHost(urlOrHost) {
  let host = "";
  try {
    host = typeof urlOrHost === "string"
      ? (urlOrHost.includes("://") ? new URL(urlOrHost).hostname : urlOrHost)
      : (urlOrHost && urlOrHost.hostname) || "";
  } catch (e) {
    host = "";
  }
  host = host.toLowerCase();
  return /\.stewardmd\.pages\.dev$/.test(host) && host !== "stewardmd.pages.dev";
}

export function stripDashes(s) {
  return String(s == null ? "" : s)
    .replace(/\s*\u2014\s*/g, " - ")
    .replace(/\u2013/g, "-");
}

function esc(s) {
  return stripDashes(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonLd(obj) {
  return stripDashes(JSON.stringify(obj))
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function truncateMeta(s, max = 158) {
  const clean = stripDashes(s).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max - 3);
  const sp = slice.lastIndexOf(" ");
  return (sp > 60 ? slice.slice(0, sp) : slice).trim() + "...";
}

function own(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : null;
}

export function resolveRefEntry(kind, slug) {
  const k = String(kind || "");
  const s = String(slug || "");
  if (!SLUG_RE.test(s)) return null;
  if (k === "calculators") {
    const item = own(REF_CALCULATORS, s);
    return item ? { kind: "calculators", slug: s, item } : null;
  }
  if (k === "drugs") {
    const item = own(REF_DRUGS, s);
    return item ? { kind: "drugs", slug: s, item } : null;
  }
  if (k === "antibiogram") {
    const item = own(REF_ANTIBIOGRAM, s);
    return item ? { kind: "antibiogram", slug: s, item } : null;
  }
  return null;
}

export function parseRefPath(pathname) {
  const clean = String(pathname || "").replace(/\/+$/, "");
  const m = /^\/ref\/(calculators|drugs|antibiogram)\/([a-z0-9][a-z0-9_-]*)$/.exec(clean);
  if (!m) return null;
  return { kind: m[1], slug: m[2] };
}

const CSS = `
:root{
  color-scheme:light dark;
  --bg-light:#F4F7F8; --surface-light:#FFFFFF; --surface2-light:#EBF1F2; --line-light:#D2DFE2;
  --ink-light:#0B1A20; --mut-light:#425A62; --accent-light:#0E6E63; --on-accent-light:#FFFFFF;
  --sel-light:#D5EDE8;
  --bg-dark:#071318; --surface-dark:#0D1D23; --surface2-dark:#132830; --line-dark:#1D3842;
  --ink-dark:#E8F0F2; --mut-dark:#9EB5BC; --accent-dark:#42CDB5; --on-accent-dark:#071318;
  --sel-dark:#183C42;
  --bg:var(--bg-light); --surface:var(--surface-light); --surface2:var(--surface2-light);
  --line:var(--line-light); --ink:var(--ink-light); --mut:var(--mut-light);
  --accent:var(--accent-light); --on-accent:var(--on-accent-light); --sel:var(--sel-light);
  accent-color:var(--accent);
  scrollbar-color:var(--line) var(--bg);
}
@media (prefers-color-scheme:dark){
  :root{
    --bg:var(--bg-dark); --surface:var(--surface-dark); --surface2:var(--surface2-dark);
    --line:var(--line-dark); --ink:var(--ink-dark); --mut:var(--mut-dark);
    --accent:var(--accent-dark); --on-accent:var(--on-accent-dark); --sel:var(--sel-dark);
  }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{
  margin:0;
  background:var(--bg);
  color:var(--ink);
  font:400 16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased;
  font-variant-numeric:tabular-nums;
}
::selection{background:var(--sel);color:var(--ink)}
a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
:where(a,button,[tabindex]):focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:6px}
.visually-hidden:where(:not(:focus-within,:active)){
  position:absolute!important;clip-path:inset(50%)!important;overflow:hidden!important;
  width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;border:0!important;white-space:nowrap!important;
}
.skip-link:focus-visible{
  position:fixed;top:12px;left:12px;z-index:100;
  padding:12px 16px;min-height:44px;display:inline-flex;align-items:center;
  background:var(--accent);color:var(--on-accent);font-weight:600;border-radius:8px;text-decoration:none;
}
.wrap{max-width:720px;margin:0 auto;padding:0 16px}
header.top{border-bottom:1px solid var(--line);background:var(--surface)}
.top-in{max-width:720px;margin:0 auto;padding:8px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;color:var(--ink);text-decoration:none;font-weight:600;font-size:16px;letter-spacing:-0.015em}
.brand img{width:28px;height:28px;border-radius:7px;display:block}
.crumb{display:inline-flex;align-items:center;min-height:44px;font-size:14px;color:var(--mut);text-decoration:none}
.crumb:hover{color:var(--ink)}
main{padding:28px 0 40px}
h1{
  margin:0 0 12px;
  font-size:clamp(1.625rem,3.4vw,2.125rem);
  line-height:1.18;
  letter-spacing:-0.025em;
  font-weight:600;
}
.meta{display:flex;flex-wrap:wrap;gap:8px 16px;margin:0 0 24px;color:var(--mut);font-size:14px}
.meta span{display:inline-flex;align-items:center}
.tag{
  display:inline-flex;align-items:center;padding:3px 10px;border-radius:6px;
  background:var(--surface2);border:1px solid var(--line);color:var(--ink);font-size:13px;font-weight:500;
}
.lead{margin:0 0 24px;max-width:65ch;font-size:16px;line-height:1.6}
.panel{
  background:var(--surface);border:1px solid var(--line);border-radius:14px;
  padding:20px;margin:0 0 20px;
}
.panel h2{margin:0 0 12px;font-size:17px;line-height:1.35;font-weight:600;letter-spacing:-0.01em}
.formula{
  margin:0;padding:14px 16px;border-radius:10px;background:var(--surface2);border:1px solid var(--line);
  font:400 14.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  overflow-x:auto;white-space:pre-wrap;word-break:break-word;color:var(--ink);
}
.inputs{margin:14px 0 0;padding-left:20px;color:var(--mut);max-width:65ch}
.inputs li{margin:4px 0}
.dose{margin:0;font-size:16px;font-weight:500;line-height:1.55;max-width:65ch}
.table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:13.5px;font-weight:600;color:var(--mut);background:var(--surface2)}
tr:last-child td{border-bottom:0}
.pct{font-weight:600;white-space:nowrap}
.bar{display:block;margin-top:6px;width:96px;max-width:100%;height:6px;border-radius:4px;background:var(--surface2);overflow:hidden}
.bar > i{display:block;height:100%;background:var(--accent);border-radius:4px}
.sub{display:block;font-size:13px;color:var(--mut);margin-top:2px}
.teaser-note{margin:14px 0 0;font-size:14px;color:var(--mut);max-width:65ch}
.cta-panel{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:20px;margin:24px 0 20px}
.cta-panel h2{margin:0 0 6px;font-size:17px;font-weight:600}
.cta-panel p{margin:0 0 16px;font-size:15px;color:var(--mut);max-width:62ch}
.actions{display:flex;flex-wrap:wrap;gap:10px}
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:44px;padding:10px 18px;border-radius:10px;font-size:16px;font-weight:600;
  text-decoration:none;cursor:pointer;
  transition:transform 140ms cubic-bezier(0.23,1,0.32,1),background-color 140ms ease-out;
}
.btn.primary{background:var(--accent);color:var(--on-accent);border:1px solid transparent}
.btn.secondary{background:var(--surface2);color:var(--ink);border:1px solid var(--line)}
.btn:active{transform:scale(0.97)}
.btn svg{width:18px;height:18px;flex:0 0 auto}
.provenance{font-size:14px;color:var(--mut);margin:0;max-width:65ch}
.provenance strong{color:var(--ink);font-weight:600}
footer.site-foot{border-top:1px solid var(--line);padding:20px 0 36px;color:var(--mut);font-size:13.5px}
.foot-links{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px}
.foot-links a{display:inline-flex;align-items:center;min-height:44px;color:var(--mut)}
.foot-links a:hover{color:var(--ink)}
@media (prefers-reduced-motion:reduce){
  .btn{transition:none}
  .btn:active{transform:none}
}
@media (max-width:480px){
  .actions .btn{width:100%}
  .panel,.cta-panel{padding:16px}
}
`;

const APPLE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.7c0-2 1.6-3 1.7-3.1-.9-1.4-2.4-1.5-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 7.9.7.9 1.5 1.9 2.5 1.9s1.4-.6 2.6-.6c1.2 0 1.5.6 2.6.6s1.8-1 2.5-1.9c.8-1.2 1.2-2.3 1.2-2.4-.1 0-2.3-.9-2.3-3.5zM14.6 5.9c.5-.7.9-1.6.8-2.6-.9 0-2 .6-2.5 1.3-.5.6-1 1.6-.8 2.5 1 .1 2-.5 2.5-1.2z"/></svg>';
const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 3.2 13.6 12 4 20.8c-.3-.2-.5-.6-.5-1.1V4.3c0-.5.2-.9.5-1.1zm10.9 10.1 2.5 2.3-9.3 5.2 6.8-7.5zm0-2.6L8.1 3.2l9.3 5.2-2.5 2.3zm3.7 1.3 2.3-1.3c.7-.4.7-1.4 0-1.8l-1.7-1-2.8 2.6 2.2 1.5z"/></svg>';
const OPEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7"/><path d="M8 7h9v9"/></svg>';

function renderStoreCta(kind, slug, title) {
  const deepLink = `stewardmd://${kind}/${slug}`;
  return (
    `<section class="cta-panel" aria-labelledby="open-app-heading">` +
      `<h2 id="open-app-heading">Use this in the StewardMD mobile app</h2>` +
      `<p>Available offline on iOS and Android for verified clinicians. Open ${esc(title)} directly in StewardMD or install the app.</p>` +
      `<div class="actions">` +
        `<a class="btn primary" href="${esc(deepLink)}">${OPEN_SVG}<span>Open in StewardMD</span></a>` +
        `<a class="btn secondary" href="${APP_STORE_URL}">${APPLE_SVG}<span>App Store</span></a>` +
        `<a class="btn secondary" href="${PLAY_STORE_URL}">${PLAY_SVG}<span>Google Play</span></a>` +
      `</div>` +
    `</section>`
  );
}

function renderCalculatorBody(item) {
  const inputsHtml = Array.isArray(item.inputs) && item.inputs.length
    ? `<ul class="inputs">${item.inputs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
    : "";
  return {
    pageTitle: item.title,
    sectionLabel: "Clinical calculator",
    metaDesc: truncateMeta(`${item.title} (${item.cat}) - ${item.summary}`),
    specialty: item.cat,
    metaRow: `<span class="tag">${esc(item.cat)}</span><span>Last reviewed ${esc(item.lastReviewed)}</span>`,
    lead: item.summary,
    detailHtml:
      `<section class="panel" aria-labelledby="formula-heading">` +
        `<h2 id="formula-heading">Formula and inputs</h2>` +
        `<pre class="formula">${esc(item.formula)}</pre>` +
        inputsHtml +
        `<p class="teaser-note">Interactive scoring, unit conversion, and bedside interpretation bands are inside the StewardMD mobile app.</p>` +
      `</section>`,
    ctaTitle: item.title,
  };
}

function renderDrugBody(item) {
  return {
    pageTitle: item.name,
    sectionLabel: "Drug reference",
    metaDesc: truncateMeta(`${item.name} (${item.cls}) adult dose summary: ${item.adultDose}. ${item.nlem}.`),
    specialty: "Pharmacology",
    metaRow: `<span class="tag">${esc(item.nlem)}</span><span>${esc(item.cls)}</span><span>Last reviewed ${esc(item.lastReviewed)}</span>`,
    lead: item.summary,
    detailHtml:
      `<section class="panel" aria-labelledby="dose-heading">` +
        `<h2 id="dose-heading">Adult dose summary</h2>` +
        `<p class="dose">${esc(item.adultDose)}</p>` +
        `<p class="teaser-note">Renal and hepatic adjustments, drug interactions, pregnancy and lactation notes, and Indian brand pricing are inside the StewardMD mobile app.</p>` +
      `</section>`,
    ctaTitle: item.name,
  };
}

function renderAntibiogramBody(item) {
  const rowsHtml = (item.figures || []).map((f) => {
    const pct = Math.max(0, Math.min(100, Number(f.resistancePct) || 0));
    const isolates = f.isolates ? `n = ${Number(f.isolates).toLocaleString("en-US")}` : "";
    const basis = [f.basis, isolates].filter(Boolean).join(" | ");
    return (
      `<tr>` +
        `<td>${esc(f.label)}</td>` +
        `<td class="pct">${esc(pct + "%")}<span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span></td>` +
        `<td>${esc(basis)}</td>` +
      `</tr>`
    );
  }).join("");

  return {
    pageTitle: `${item.state} Antibiogram Summary`,
    sectionLabel: "Regional antibiogram",
    metaDesc: truncateMeta(`${item.state} (${item.region}) top-line antimicrobial resistance summary. ${item.summary}`),
    specialty: "InfectiousDisease",
    metaRow: `<span class="tag">${esc(item.region)}</span><span>Last reviewed ${esc(item.lastReviewed)}</span>`,
    lead: item.summary,
    detailHtml:
      `<section class="panel" aria-labelledby="abg-heading">` +
        `<h2 id="abg-heading">Top-line resistance figures</h2>` +
        `<div class="table-wrap">` +
          `<table>` +
            `<caption class="visually-hidden">Top-line resistance figures for ${esc(item.state)}</caption>` +
            `<thead><tr><th scope="col">Indicator</th><th scope="col">Resistance</th><th scope="col">Basis</th></tr></thead>` +
            `<tbody>${rowsHtml}</tbody>` +
          `</table>` +
        `</div>` +
        `<p class="teaser-note">Full organism-by-antibiotic matrices, specimen stratification, and empiric regimen rankings are inside the StewardMD mobile app.</p>` +
      `</section>`,
    ctaTitle: `${item.state} antibiogram`,
  };
}

export function renderRefHtml(entry, opts = {}) {
  const { kind, slug, item } = entry;
  const canonicalUrl = `${CANONICAL_ORIGIN}/ref/${kind}/${slug}`;
  const preview = Boolean(opts.preview);

  const view = kind === "calculators"
    ? renderCalculatorBody(item)
    : kind === "drugs"
      ? renderDrugBody(item)
      : renderAntibiogramBody(item);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "MedicalWebPage",
    name: stripDashes(view.pageTitle),
    description: stripDashes(view.metaDesc),
    url: canonicalUrl,
    dateModified: item.lastReviewed,
    lastReviewed: item.lastReviewed,
    specialty: {
      "@type": "MedicalSpecialty",
      name: stripDashes(view.specialty),
    },
    citation: stripDashes(item.citation),
    audience: {
      "@type": "MedicalAudience",
      audienceType: "Clinician",
    },
    publisher: {
      "@type": "Organization",
      name: "StewardMD",
      url: CANONICAL_ORIGIN + "/",
    },
  };

  const robotsMeta = preview ? "noindex, nofollow" : "index, follow, max-image-preview:large";

  return (
    `<!doctype html>\n` +
    `<html lang="en">\n` +
    `<head>\n` +
    `<meta charset="utf-8">\n` +
    `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n` +
    `<meta name="color-scheme" content="light dark">\n` +
    `<meta name="theme-color" content="#0E6E63">\n` +
    `<title>${esc(view.pageTitle)} | StewardMD</title>\n` +
    `<meta name="description" content="${esc(view.metaDesc)}">\n` +
    `<meta name="robots" content="${robotsMeta}">\n` +
    `<link rel="canonical" href="${esc(canonicalUrl)}">\n` +
    `<link rel="icon" href="/favicon.ico">\n` +
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n` +
    `<meta property="og:title" content="${esc(view.pageTitle)} | StewardMD">\n` +
    `<meta property="og:description" content="${esc(view.metaDesc)}">\n` +
    `<meta property="og:type" content="article">\n` +
    `<meta property="og:url" content="${esc(canonicalUrl)}">\n` +
    `<meta property="og:site_name" content="StewardMD">\n` +
    `<meta property="og:image" content="${CANONICAL_ORIGIN}/_site/assets/s/home.png">\n` +
    `<meta name="twitter:card" content="summary_large_image">\n` +
    `<meta name="twitter:title" content="${esc(view.pageTitle)} | StewardMD">\n` +
    `<meta name="twitter:description" content="${esc(view.metaDesc)}">\n` +
    `<script type="application/ld+json">${safeJsonLd(jsonLd)}</script>\n` +
    `<style>${CSS}</style>\n` +
    `</head>\n` +
    `<body>\n` +
    `<a href="#content" class="skip-link visually-hidden">Skip to main content</a>\n` +
    `<header class="top"><div class="top-in">` +
      `<a class="brand" href="/"><img src="/apple-touch-icon.png" alt="" width="28" height="28"><span>StewardMD</span></a>` +
      `<a class="crumb" href="/">${esc(view.sectionLabel)} summary</a>` +
    `</div></header>\n` +
    `<main id="content"><div class="wrap">` +
      `<h1 id="page-title" tabindex="-1">${esc(view.pageTitle)}</h1>` +
      `<div class="meta">${view.metaRow}</div>` +
      `<p class="lead">${esc(view.lead)}</p>` +
      view.detailHtml +
      `<section class="panel" aria-labelledby="source-heading">` +
        `<h2 id="source-heading">Reference and review</h2>` +
        `<p class="provenance"><strong>Citation:</strong> ${esc(item.citation)}</p>` +
        `<p class="provenance" style="margin-top:8px"><strong>Last reviewed:</strong> ${esc(item.lastReviewed)}</p>` +
      `</section>` +
      renderStoreCta(kind, slug, view.ctaTitle) +
    `</div></main>\n` +
    `<footer class="site-foot"><div class="wrap">` +
      `<div>Clinician-only medical reference summary for educational and point-of-care orientation. Not a substitute for clinical judgment.</div>` +
      `<nav class="foot-links" aria-label="Legal">` +
        `<a href="/">Home</a>` +
        `<a href="/privacy">Privacy</a>` +
        `<a href="/terms">Terms</a>` +
        `<a href="/disclaimer">Disclaimer</a>` +
      `</nav>` +
    `</div></footer>\n` +
    `</body>\n` +
    `</html>\n`
  );
}

export function renderRefResponse(entry, opts = {}) {
  const preview = Boolean(opts.preview);
  const headOnly = Boolean(opts.headOnly);
  const html = renderRefHtml(entry, { preview });
  return new Response(headOnly ? null : html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "x-robots-tag": preview ? "noindex, nofollow" : "index, follow, max-image-preview:large",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
