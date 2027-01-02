/* StewardMD - HTML document to an SMD_PDFMAKE document (window.SMD_PDF_HTML). ES5. vault/plans/FASTUP.md 3.4.
 * Every "Share PDF" in the app already builds a full HTML document for the phone's print engine
 * (SMD_NATIVE.sharePdfFromHtml). This lays that document out in a hidden frame at the PDF's text width, with its
 * print styles applied, and reads it back as blocks for the Rust maker (smd-pdf.js): paragraphs with bold, size
 * and colour runs, lists, tables, side-by-side boxes (as borderless tables), filled or bordered cards (as one-cell
 * tables), images, rules and page breaks.
 *
 *   SMD_PDF_HTML.toDoc(html, { title }) -> Promise({ ok: true, doc } | { ok: false, error: "layout: ..." })
 *
 * When the document has something this cannot carry over faithfully (text positioned on top of other text,
 * rotated text, multi-column text, an image it cannot read) it says no, and the app makes the PDF with the phone's
 * print engine instead. Never throws. */
(function (G) {
  "use strict";
  var D = G.document;
  var PX = 0.75;                       // CSS px -> pt (96 dpi)
  var PAGE_W = 595.28, PAGE_H = 841.89; // A4 in pt
  var MARGIN = [42, 40, 48, 40];       // top right bottom left (pt) unless the document's @page says otherwise
  var CONTENT_PX = 687, BODY_PX = 1000; // text width and page body height in CSS px, set per document

  function Bail(msg) { this.msg = msg; }

  // "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" -> "#rrggbb" over white; null when transparent
  function hex(c) {
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(c || "");
    if (!m) return null;
    var a = m[4] == null ? 1 : (/%$/.test(m[4]) ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
    if (a <= 0.02) return null;
    var out = "#";
    for (var i = 1; i <= 3; i++) {
      var v = Math.round(parseFloat(m[i]) * a + 255 * (1 - a));
      out += (v < 16 ? "0" : "") + Math.max(0, Math.min(255, v)).toString(16);
    }
    return out;
  }
  function isWhite(h) { return !h || h === "#ffffff" || h === "#fefefe" || h === "#fdfdfd"; }
  function pt(px) { return Math.round(parseFloat(px || 0) * PX * 10) / 10 || 0; }

  // Make the frame show what the phone's printer would: @media print rules apply, screen-only rules do not.
  function emulatePrint(doc) {
    var sheets = doc.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules; try { rules = sheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j];
        if (r.type !== 4 || !r.media) continue;
        var mt = r.media.mediaText.toLowerCase();
        if (/\bprint\b/.test(mt) && !/\bnot\s+print\b/.test(mt)) { try { r.media.mediaText = "all"; } catch (e2) {} }
        else if (/^\s*(only\s+)?screen\b/.test(mt)) { try { r.media.mediaText = "not all"; } catch (e3) {} }
      }
    }
  }

  // Lay the document out in the fonts the PDF embeds, so line breaks and column widths match. Icon-font text (a
  // ligature like "local_hospital" drawn as a glyph) is marked first and left out.
  var FAMS = ["Inter", "NotoSansDevanagari", "NotoSansTelugu", "NotoSansTamil", "NotoSansKannada", "NotoSansMalayalam",
    "NotoSansBengali", "NotoSansGujarati", "NotoSansGurmukhi", "NotoSansOriya", "NotoSansSymbols2"];
  function useFonts(doc, win, root, scope) {
    var all = root ? root.getElementsByTagName("*") : [];
    for (var i = 0; i < all.length; i++) {
      var ff = win.getComputedStyle(all[i]).fontFamily || "";
      if (/material|icons?\b|symbols?\b/i.test(ff) || /\bmaterial-(symbols|icons)/.test(all[i].className || "")) all[i].setAttribute("data-smdpdf-skip", "1");
    }
    var css = "", list = [];
    for (var k = 0; k < FAMS.length; k++) {
      var bold = FAMS[k] === "NotoSansSymbols2" ? "400" : "700";
      css += "@font-face{font-family:smdpdf-" + k + ";font-weight:400;src:url(/vendor/smd-pdf/fonts/" + FAMS[k] + "-400.ttf)}" +
        "@font-face{font-family:smdpdf-" + k + ";font-weight:700;src:url(/vendor/smd-pdf/fonts/" + FAMS[k] + "-" + bold + ".ttf)}";
      list.push("smdpdf-" + k);
    }
    css += scope + "," + scope + " *{font-family:" + list.join(",") + "!important;font-style:normal!important;letter-spacing:normal!important}";
    css += scope + " *{font-weight:400!important}" + scope + " [data-smdpdf-b]{font-weight:700!important}";
    var st = doc.createElement("style"); st.textContent = css; doc.head.appendChild(st);
    return st;
  }
  // the weight the PDF will use (regular or bold) for every element, read before useFonts() rounds them
  function markBold(root, win) {
    var all = root ? root.getElementsByTagName("*") : [];
    for (var i = 0; i < all.length; i++) {
      if ((parseInt(win.getComputedStyle(all[i]).fontWeight, 10) || 400) >= 600) all[i].setAttribute("data-smdpdf-b", "1");
    }
  }

  var UNIT = { mm: 72 / 25.4, cm: 72 / 2.54, "in": 72, pt: 1, px: PX };
  function len(v) { var m = /^(-?[\d.]+)(mm|cm|in|pt|px)?$/.exec(String(v || "").trim()); return m ? parseFloat(m[1]) * UNIT[m[2] || "px"] : null; }
  var PAGE_SIZES = { a4: [595.28, 841.89], a5: [419.53, 595.28], a6: [297.64, 419.53], letter: [612, 792], legal: [612, 1008] };
  /* "@page size" value -> { w, h, format } in pt, or null when it names nothing known. */
  function pageSize(v) {
    var toks = String(v || "").trim().toLowerCase().split(/\s+/).filter(Boolean), land = false, dims = null, i;
    for (i = 0; i < toks.length; i++) {
      if (toks[i] === "landscape") land = true;
      else if (toks[i] === "portrait") {}
      else if (PAGE_SIZES[toks[i]]) dims = PAGE_SIZES[toks[i]].slice();
      else { var lv = len(toks[i]); if (lv != null) { if (!dims) dims = [lv]; else dims.push(lv); } }
    }
    if (!dims || !dims.length) return null;
    if (dims.length === 1) return null;
    var fmt = "custom";
    for (var k in PAGE_SIZES) if (Math.abs(PAGE_SIZES[k][0] - dims[0]) < 1 && Math.abs(PAGE_SIZES[k][1] - dims[1]) < 1) fmt = k;
    if (land && dims[1] > dims[0]) { var t = dims[0]; dims[0] = dims[1]; dims[1] = t; }
    return { w: dims[0], h: dims[1], format: fmt };
  }
  function pageSizeOfDoc(doc) {
    var sheets = doc.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules; try { rules = sheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; j < rules.length; j++) {
        if (rules[j].type !== 6 || !rules[j].style) continue;
        var ps = pageSize(rules[j].style.getPropertyValue("size"));
        if (ps) return ps;
      }
    }
    return null;
  }
  function pageFormat(html) {
    var m = /@page\s*\{[^}]*size\s*:\s*([^;}]+)/i.exec(String(html == null ? "" : html));
    var ps = m ? pageSize(m[1]) : null;
    return ps ? ps.format : "a4";
  }
  function pageMargins(doc) {
    var out = MARGIN.slice(), sheets = doc.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules; try { rules = sheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; j < rules.length; j++) {
        if (rules[j].type !== 6 || !rules[j].style) continue;
        var st = rules[j].style, sides = ["top", "right", "bottom", "left"];
        for (var k = 0; k < 4; k++) { var v = len(st.getPropertyValue("margin-" + sides[k])); if (v != null) out[k] = Math.max(14, Math.min(90, v)); }
      }
    }
    return out;
  }

  function imgData(img) {
    var src = img.currentSrc || img.src || "";
    var m = /^data:image\/(png|jpe?g);base64,(.*)$/i.exec(src);
    if (m) return m[2];
    if (!img.naturalWidth) throw new Bail("image: not loaded");
    var cv = D.createElement("canvas");
    var scale = Math.min(1, 1600 / img.naturalWidth);
    cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
    cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    var jpg = /\.jpe?g(\?|$)|^data:image\/jpe?g/i.test(src);
    var url;
    try { url = jpg ? cv.toDataURL("image/jpeg", 0.88) : cv.toDataURL("image/png"); } catch (e) { throw new Bail("image: unreadable"); }
    return url.slice(url.indexOf(",") + 1);
  }
  function canvasData(cv) {
    var url; try { url = cv.toDataURL("image/png"); } catch (e) { throw new Bail("image: unreadable canvas"); }
    return url.slice(url.indexOf(",") + 1);
  }

  // Larger inline SVGs (charts) become images first; small ones are icons and are left out like other decoration.
  function rasterSvgs(doc, root) {
    var svgs = (root || doc).querySelectorAll("svg"), jobs = [];
    for (var i = 0; i < svgs.length; i++) {
      (function (svg) {
        if (svg.parentNode && svg.parentNode.closest && svg.parentNode.closest("svg")) return;
        var r = svg.getBoundingClientRect();
        if (r.width < 28 || r.height < 28) { svg.setAttribute("data-smdpdf-skip", "1"); return; }
        jobs.push(new Promise(function (resolve, reject) {
          var clone = svg.cloneNode(true);
          clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          clone.setAttribute("width", String(r.width)); clone.setAttribute("height", String(r.height));
          var url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
          var im = new Image();
          im.onload = function () {
            try {
              var cv = D.createElement("canvas"), k = r.width < 160 ? 4 : 2;   // small ones are often QR codes: keep modules crisp
              cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
              var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
              cx.drawImage(im, 0, 0, cv.width, cv.height);
              var out = doc.createElement("img");
              out.src = cv.toDataURL("image/png");
              out.style.cssText = "display:block;width:" + r.width + "px;height:" + r.height + "px";
              svg.parentNode.replaceChild(out, svg);
              resolve();
            } catch (e) { reject(new Bail("image: svg")); }
          };
          im.onerror = function () { reject(new Bail("image: svg")); };
          im.src = url;
        }));
      })(svgs[i]);
    }
    return Promise.all(jobs);
  }

  function Walker(win) {
    this.win = win;
    this.blocks = [];
    this.space = 0;           // pending vertical space (pt), collapsed like CSS margins
    this.para = null;         // { runs, el, style }
  }
  Walker.prototype.cs = function (el) { return this.win.getComputedStyle(el); };
  Walker.prototype.gap = function (ptv) { if (ptv > this.space) this.space = ptv; };
  Walker.prototype.emit = function (b) {
    if (this.space > 0.5) b.before = (b.before || 0) + Math.min(this.space, 40);
    this.space = 0;
    this.blocks.push(b);
  };
  Walker.prototype.flush = function () {
    var p = this.para; this.para = null;
    if (!p) return;
    var runs = p.runs, i;
    // trim and drop empty runs
    while (runs.length && !/\S/.test(runs[0].s)) runs.shift();
    while (runs.length && !/\S/.test(runs[runs.length - 1].s)) runs.pop();
    if (!runs.length) return;
    runs[0].s = runs[0].s.replace(/^[ \t]+/, "");
    runs[runs.length - 1].s = runs[runs.length - 1].s.replace(/[ \t]+$/, "");
    // merge neighbours with the same look
    var out = [runs[0]];
    for (i = 1; i < runs.length; i++) {
      var a = out[out.length - 1], b = runs[i];
      if (!!a.b === !!b.b && a.size === b.size && a.color === b.color) a.s += b.s; else out.push(b);
    }
    for (i = 0; i < out.length; i++) out[i].s = out[i].s.replace(/ *\n */g, "\n").replace(/ {2,}/g, " ");
    var cs = p.style, fs = parseFloat(cs.fontSize) || 13;
    var lh = cs.lineHeight === "normal" ? 1.25 : (parseFloat(cs.lineHeight) / fs);
    var al = cs.textAlign;
    var blk = { t: "text", runs: out, size: pt(fs), lh: Math.max(1, Math.min(2.2, lh || 1.25)) };
    if (al === "center" || al === "right") blk.align = al;
    if (p.indent) blk.indent = p.indent;
    this.emit(blk);
  };
  Walker.prototype.run = function (s, cs) {
    if (!this.para) this.para = { runs: [], style: cs, indent: this.indent || 0 };
    var r = { s: s };
    if ((parseInt(cs.fontWeight, 10) || 400) >= 600) r.b = true;   // 700 after useFonts() for every bold element
    r.size = pt(cs.fontSize);
    var c = hex(cs.color); if (c && c !== "#14202b") r.color = c;
    this.para.runs.push(r);
  };
  Walker.prototype.space1 = function (cs) {
    var p = this.para; if (!p || !p.runs.length) return;
    var last = p.runs[p.runs.length - 1].s;
    if (!/[\s\u00a0]$/.test(last)) this.run(" ", cs);
  };
  // the block style a run line takes its alignment from
  Walker.prototype.text = function (node, cs) {
    if (/material|icon|symbol/i.test(cs.fontFamily || "")) return;   // ligature icon fonts: the glyph is a word
    var s = node.nodeValue || "";
    var ws = cs.whiteSpace;
    if (!/^pre/.test(ws)) s = s.replace(/[\s ]+/g, function (m) { return m.indexOf(" ") >= 0 ? " " : " "; });
    var tt = cs.textTransform;
    if (tt === "uppercase") s = s.toUpperCase(); else if (tt === "lowercase") s = s.toLowerCase();
    if (!s) return;
    if (s === " " && !this.para) return;
    this.run(s, cs);
  };

  var INLINE = { inline: 1, "inline-block": 1, contents: 1 };
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, META: 1, LINK: 1, TITLE: 1, BUTTON: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1 };

  Walker.prototype.hasText = function (el) { return /\S/.test(el.textContent || "") || !!el.querySelector("img,canvas"); };

  // children laid out next to each other (flex/grid rows, floats): one borderless table per visual row
  Walker.prototype.sideBySide = function (el, cs) {
    var d = cs.display;
    if (!/flex|grid/.test(d) && !(el.children.length > 1 && this.cs(el.children[0]).cssFloat !== "none")) return null;
    var kids = [], i;
    for (i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return null;       // loose text: a normal line
      if (n.nodeType !== 1 || SKIP_TAGS[n.tagName] || n.getAttribute("data-smdpdf-skip")) continue;
      var k = this.cs(n);
      if (k.display === "none" || k.visibility === "hidden" || k.position === "absolute" || k.position === "fixed") continue;
      var r = n.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) continue;
      kids.push({ el: n, r: r });
    }
    if (kids.length < 2) return null;
    var rows = [], cur = null;
    for (i = 0; i < kids.length; i++) {
      var kd = kids[i];
      if (cur && kd.r.top < cur.bottom - 2 && kd.r.left >= cur.items[cur.items.length - 1].r.right - 2) {
        cur.items.push(kd); cur.bottom = Math.max(cur.bottom, kd.r.bottom);
      } else { cur = { items: [kd], bottom: kd.r.bottom }; rows.push(cur); }
    }
    var any = false; for (i = 0; i < rows.length; i++) if (rows[i].items.length > 1) any = true;
    return any ? rows : null;
  };

  Walker.prototype.children = function (el) {
    for (var i = 0; i < el.childNodes.length; i++) this.node(el.childNodes[i]);
  };

  Walker.prototype.sub = function (el, self) {
    var w = new Walker(this.win);
    if (self) w.node(el); else w.children(el);
    w.flush();
    if (!w.blocks.length) return [];
    w.blocks[0].before = 0;
    return w.blocks;
  };

  Walker.prototype.node = function (n) {
    if (n.nodeType === 3) {
      var pcs = this.cs(n.parentNode);
      this.text(n, pcs);
      return;
    }
    if (n.nodeType !== 1) return;
    var el = n, tag = el.tagName.toUpperCase();
    if (SKIP_TAGS[tag] || el.getAttribute("data-smdpdf-skip") || el.getAttribute("aria-hidden") === "true" && !this.hasText(el)) return;
    var cs = this.cs(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return;
    if ((cs.position === "absolute" || cs.position === "fixed") && this.hasText(el)) throw new Bail("layout: positioned text");
    if (cs.position === "absolute" || cs.position === "fixed") return;
    if (cs.transform && cs.transform !== "none" && this.hasText(el) && !/^matrix\(1, 0, 0, 1,/.test(cs.transform)) throw new Bail("layout: transformed text");
    if (parseInt(cs.columnCount, 10) > 1) throw new Bail("layout: columns");

    var brk = cs.breakBefore || cs.pageBreakBefore;
    if ((brk === "page" || brk === "always") && this.blocks.length) { this.flush(); this.blocks.push({ t: "pagebreak" }); this.space = 0; }
    if (el.classList && (el.classList.contains("page") || el.classList.contains("ps-page")) && this.blocks.length) {
      this.flush(); this.blocks.push({ t: "pagebreak" }); this.space = 0;
    }

    if (tag === "BR") { this.run("\n", this.cs(el.parentNode)); return; }
    if (tag === "IMG" || tag === "CANVAS") {
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (r.width < 20 && r.height < 20 && this.para) return;   // inline icon
      this.flush();
      var data = tag === "IMG" ? imgData(el) : canvasData(el);
      var ib = { t: "image", data: data, w: pt(r.width), h: pt(r.height) };
      var pal = this.cs(el.parentNode).textAlign;
      if (pal === "center" || pal === "right") ib.align = pal;
      this.gap(pt(cs.marginTop));
      this.emit(ib);
      this.gap(pt(cs.marginBottom));
      return;
    }
    if (tag === "SVG" || tag === "svg") return;                    // small icon (larger ones were made images)
    if (tag === "HR") {
      this.flush(); this.gap(pt(cs.marginTop) || 4);
      var hc = hex(cs.borderTopColor) || "#cfd8dc";
      this.emit({ t: "rule", w: Math.max(0.3, pt(cs.borderTopWidth) || 0.5), color: hc });
      this.gap(pt(cs.marginBottom) || 4);
      return;
    }

    var disp = cs.display;
    if (INLINE[disp] && tag !== "TABLE") {
      // inline-block boxes with their own fill (chips) stay inline: their text joins the line. Space made by
      // margin or padding becomes a space character, so "Name" + margin + "40 y" does not read "Name40 y".
      var gl = parseFloat(cs.marginLeft) + parseFloat(cs.paddingLeft), gr = parseFloat(cs.marginRight) + parseFloat(cs.paddingRight);
      if (gl >= 3) this.space1(cs);
      this.children(el);
      if (gr >= 3) this.space1(cs);
      return;
    }

    // block-level from here
    this.flush();
    this.gap(pt(cs.marginTop));
    if (tag === "TABLE") { this.table(el, cs); this.gap(pt(cs.marginBottom)); return; }

    var bg = hex(cs.backgroundColor);
    var bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(function (x) { return parseFloat(x) || 0; });
    var boxed = bw[0] > 0 && bw[1] > 0 && bw[2] > 0 && bw[3] > 0;
    var filled = !isWhite(bg);
    var tall = el.getBoundingClientRect().height > BODY_PX * 0.92;   // a box longer than a page is drawn without it
    if ((boxed || filled) && !tall && el !== el.ownerDocument.body && this.hasText(el)) {
      var pad = (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingTop)) / 2;
      this.emit({
        t: "table", cols: [1], border: boxed ? Math.max(0.3, pt(bw[0])) : 0,
        border_color: hex(cs.borderTopColor) || "#cfd8dc", pad: Math.max(2, pt(pad)),
        rows: [{ cells: [{ blocks: this.sub(el), fill: filled ? bg : undefined }] }]
      });
      this.gap(pt(cs.marginBottom));
      return;
    }

    var rows = tall ? null : this.sideBySide(el, cs);
    if (rows) {
      var total = el.getBoundingClientRect().width || CONTENT_PX;
      for (var ri = 0; ri < rows.length; ri++) {
        var items = rows[ri].items;
        if (items.length === 1) { this.node(items[0].el); continue; }
        var cols = [], cells = [];
        for (var ci = 0; ci < items.length; ci++) {
          var right = ci + 1 < items.length ? items[ci + 1].r.left : Math.max(items[ci].r.right, items[0].r.left + total);
          cols.push(Math.max(1, right - items[ci].r.left));
          cells.push({ blocks: this.sub(items[ci].el, true) });
        }
        // the gaps are inside the column widths already, so no padding (a value the app just fitted must not wrap)
        this.emit({ t: "table", cols: cols, border: 0, pad: 0, rows: [{ cells: cells }] });
      }
      this.gap(pt(cs.marginBottom));
      return;
    }

    var oldIndent = this.indent || 0;
    if (tag === "UL" || tag === "OL") this.indent = oldIndent + Math.min(24, pt(cs.paddingLeft) || 12);
    if (tag === "LI") {
      var lst = cs.listStyleType, mark = "";
      if (lst === "disc" || lst === "circle" || lst === "square") mark = "• ";
      else if (lst === "decimal") {
        var idx = 1, sib = el.previousElementSibling;
        while (sib) { if (sib.tagName === "LI") idx++; sib = sib.previousElementSibling; }
        var st = parseInt(el.parentNode.getAttribute("start"), 10); if (st) idx += st - 1;
        mark = idx + ". ";
      }
      if (mark) this.run(mark, cs);
    }
    if (filled === false && bw[2] > 0 && bw[0] === 0 && /^H[1-6]$/.test(tag)) {
      this.children(el); this.flush();
      this.emit({ t: "rule", w: Math.max(0.3, pt(bw[2])), color: hex(cs.borderBottomColor) || "#cfd8dc", before: pt(cs.paddingBottom) });
    } else {
      this.children(el);
      this.flush();
    }
    this.indent = oldIndent;
    this.gap(pt(cs.marginBottom));
  };

  // A table with no text, only coloured cells (the logbook's QR code drawn as cells): painted as an image, so
  // every module keeps its exact size and the code scans.
  Walker.prototype.cellPicture = function (el) {
    var tr = el.getBoundingClientRect(), k = 4;
    if (tr.width < 4 || tr.height < 4) return null;
    var cv = D.createElement("canvas");
    cv.width = Math.round(tr.width * k); cv.height = Math.round(tr.height * k);
    var cx = cv.getContext("2d");
    cx.fillStyle = hex(this.cs(el).backgroundColor) || "#ffffff"; cx.fillRect(0, 0, cv.width, cv.height);
    var cells = el.querySelectorAll("td,th"), any = false;
    for (var i = 0; i < cells.length; i++) {
      var c = hex(this.cs(cells[i]).backgroundColor) || hex(this.cs(cells[i].parentNode).backgroundColor);
      if (!c) continue;
      var r = cells[i].getBoundingClientRect();
      var x0 = Math.round((r.left - tr.left) * k), y0 = Math.round((r.top - tr.top) * k);
      var x1 = Math.round((r.right - tr.left) * k), y1 = Math.round((r.bottom - tr.top) * k);
      cx.fillStyle = c; cx.fillRect(x0, y0, x1 - x0, y1 - y0); any = true;
    }
    if (!any) return null;
    var url = cv.toDataURL("image/png");
    return { t: "image", data: url.slice(url.indexOf(",") + 1), w: pt(tr.width), h: pt(tr.height) };
  };

  Walker.prototype.table = function (el, cs) {
    var trs = [], i, j;
    if (!/\S/.test(el.textContent || "") && !el.querySelector("img,canvas,svg") && el.querySelectorAll("td,th").length > 8) {
      var pic = this.cellPicture(el);
      if (pic) {
        var pal = this.cs(el.parentNode).textAlign;
        if (pal === "center" || pal === "right") pic.align = pal;
        this.emit(pic);
        return;
      }
    }
    for (i = 0; i < el.rows.length; i++) {
      var tr = el.rows[i], tcs = this.cs(tr);
      if (tcs.display === "none") continue;
      trs.push(tr);
    }
    if (!trs.length) return;
    // columns from the row with the most cells
    var ncol = 0, widest = null;
    for (i = 0; i < trs.length; i++) {
      var n = 0; for (j = 0; j < trs[i].cells.length; j++) n += trs[i].cells[j].colSpan || 1;
      if (n > ncol || (n === ncol && !widest)) { ncol = n; widest = trs[i]; }
    }
    var cols = [];
    for (j = 0; j < widest.cells.length; j++) {
      var cw = widest.cells[j].getBoundingClientRect().width, sp = widest.cells[j].colSpan || 1;
      for (var s = 0; s < sp; s++) cols.push(Math.max(1, cw / sp));
    }
    var first = widest.cells[0], fcs = first ? this.cs(first) : cs;
    var bw = Math.max(parseFloat(fcs.borderTopWidth) || 0, parseFloat(fcs.borderBottomWidth) || 0);
    var header = 0;
    for (i = 0; i < trs.length; i++) {
      if (trs[i].parentNode.tagName === "THEAD") header++; else break;
    }
    var rows = [];
    for (i = 0; i < trs.length; i++) {
      var tr2 = trs[i], rcs = this.cs(tr2), rbg = hex(rcs.backgroundColor);
      var row = { cells: [] };
      if (!isWhite(rbg)) row.fill = rbg;
      for (j = 0; j < tr2.cells.length; j++) {
        var td = tr2.cells[j], dcs = this.cs(td);
        if (td.rowSpan > 1) throw new Bail("layout: row span");
        var cell = { blocks: this.sub(td) }, dbg = hex(dcs.backgroundColor);
        if (!isWhite(dbg) && dbg !== row.fill) cell.fill = dbg;
        if ((td.colSpan || 1) > 1) cell.span = td.colSpan;
        var al = dcs.textAlign; if (al === "center" || al === "right") cell.align = al;
        if (!cell.blocks.length) cell.text = "";
        row.cells.push(cell);
      }
      rows.push(row);
    }
    var pad = (parseFloat(fcs.paddingLeft) + parseFloat(fcs.paddingTop)) / 2;
    var tr0 = el.getBoundingClientRect(), pr = el.parentNode.getBoundingClientRect(), extra = {};
    var padPt = Math.max(1.5, Math.min(8, pt(pad) || 3));
    if (tr0.width < pr.width - 4) {
      // shrink-to-fit: a little room per column, so a word the browser just fitted is not broken
      extra.w = Math.min(pt(pr.width), pt(tr0.width) * 1.03 + cols.length * (padPt + 2));
      var lg = tr0.left - pr.left, rg = pr.right - tr0.right;
      if (lg > 4 && Math.abs(lg - rg) < 4) extra.align = "center"; else if (lg > 4 && rg < 4) extra.align = "right";
    }
    this.emit({
      t: "table", cols: cols, rows: rows, header: header, w: extra.w, align: extra.align,
      border: bw > 0 ? Math.max(0.3, pt(bw)) : 0,
      border_color: hex(fcs.borderTopColor) || "#cfd8dc",
      pad: padPt
    });
  };

  function toDoc(html, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var fr = D.createElement("iframe"), done = false;
      function finish(res) {
        if (done) return; done = true;
        try { fr.parentNode && fr.parentNode.removeChild(fr); } catch (e) {}
        resolve(res);
      }
      fr.setAttribute("sandbox", "allow-same-origin");   // scripts in the document never run
      fr.setAttribute("aria-hidden", "true");
      fr.style.cssText = "position:fixed;left:-10000px;top:0;width:" + CONTENT_PX + "px;height:1200px;border:0;visibility:hidden";
      var timer = setTimeout(function () { finish({ ok: false, error: "timeout" }); }, 15000);
      fr.onload = function () {
        var doc, win;
        try { doc = fr.contentDocument; win = fr.contentWindow; } catch (e) { clearTimeout(timer); return finish({ ok: false, error: "frame" }); }
        if (!doc || !doc.body) { clearTimeout(timer); return finish({ ok: false, error: "frame" }); }
        var margin = MARGIN, pageDims = null;
        try {
          emulatePrint(doc);
          margin = pageMargins(doc);
          pageDims = pageSizeOfDoc(doc);
          var pw2 = pageDims ? pageDims.w : PAGE_W, ph2 = pageDims ? pageDims.h : PAGE_H;
          CONTENT_PX = Math.round((pw2 - margin[1] - margin[3]) / PX);
          BODY_PX = Math.round((ph2 - margin[0] - margin[2]) / PX);
          fr.style.width = CONTENT_PX + "px";
          markBold(doc.body, win);
          useFonts(doc, win, doc.body, "body");
          var fix = doc.createElement("style");
          fix.textContent = "html,body{margin:0!important;padding:0!important;width:" + CONTENT_PX + "px!important;max-width:none!important;min-width:0!important;background:#fff!important}";
          doc.head.appendChild(fix);
        } catch (e1) {}
        var imgs = doc.images, waits = [];
        for (var i = 0; i < imgs.length; i++) {
          if (!imgs[i].complete) waits.push(new Promise(function (r) { var im = imgs[i]; im.onload = im.onerror = r; }));
        }
        Promise.all(waits).then(function () { void doc.body.offsetHeight; return doc.fonts && doc.fonts.ready; }).then(function () { return rasterSvgs(doc); }).then(function () {
          clearTimeout(timer);
          PX = 0.75;
          var w = new Walker(win);
          w.children(doc.body); w.flush();
          if (!w.blocks.length) return finish({ ok: false, error: "empty" });
          w.blocks[0].before = 0;
          var title = opts.title || doc.title || "StewardMD";
          var outDoc = { title: String(title), size: 10, margin: margin, blocks: w.blocks };
          if (pageDims && (pageDims.w !== PAGE_W || pageDims.h !== PAGE_H)) { outDoc.w = pageDims.w; outDoc.h = pageDims.h; }
          finish({ ok: true, doc: outDoc });
        }).then(null, function (e) {
          clearTimeout(timer);
          finish({ ok: false, error: e instanceof Bail ? e.msg : "exception: " + (e && e.message || e) });
        });
      };
      fr.srcdoc = String(html == null ? "" : html);
      (D.body || D.documentElement).appendChild(fr);
    });
  }

  /* fromNode(node, { title, stamp }) - the same for a node laid out in the app itself (the prescription, styled by
   * the app's own CSS), at the node's width: it fills the page width, its outer padding becomes the page margins.
   * stamp: a second laid-out node drawn at the foot of every page (the verification QR). Both stay where they are;
   * the caller removes them. */
  function fromNode(node, opts) {
    opts = opts || {};
    var win = G, doc = D, roots = [node].concat(opts.stamp ? [opts.stamp] : []), styles = [];
    function clean() {
      for (var i = 0; i < styles.length; i++) { try { styles[i].parentNode.removeChild(styles[i]); } catch (e) {} }
      for (var r = 0; r < roots.length; r++) {
        roots[r].removeAttribute("data-smdpdf-root");
        var marked = roots[r].querySelectorAll("[data-smdpdf-b],[data-smdpdf-skip]");
        for (var j = 0; j < marked.length; j++) { marked[j].removeAttribute("data-smdpdf-b"); marked[j].removeAttribute("data-smdpdf-skip"); }
      }
    }
    try {
      var W = node.getBoundingClientRect().width;
      if (!(W > 100)) return Promise.resolve({ ok: false, error: "layout: node not laid out" });
      for (var r = 0; r < roots.length; r++) {
        roots[r].setAttribute("data-smdpdf-root", "1");
        markBold(roots[r], win);
      }
      styles.push(useFonts(doc, win, node, "[data-smdpdf-root]"));
      if (opts.stamp) useFontsSkipOnly(opts.stamp, win);
    } catch (e) { clean(); return Promise.resolve({ ok: false, error: "exception: " + (e && e.message || e) }); }
    void node.offsetHeight;
    return Promise.resolve(doc.fonts && doc.fonts.ready).then(function () {
      PX = PAGE_W / W;
      // the page margins: the padding (and border) of the node and of any single wrapper inside it
      var ml = 0, mr = 0, mt = 0, el = node;
      while (el) {
        var cs = win.getComputedStyle(el);
        ml += parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        mr += parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
        mt += parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth);
        var kids = el.children, text = false;
        for (var c = 0; c < el.childNodes.length; c++) if (el.childNodes[c].nodeType === 3 && /\S/.test(el.childNodes[c].nodeValue)) text = true;
        if (kids.length === 1 && !text && !/^(TABLE|IMG|CANVAS)$/.test(kids[0].tagName)) { el = kids[0]; } else break;
      }
      var inner = el;
      var margin = [Math.max(20, pt(mt)), Math.max(14, pt(mr)), 28, Math.max(14, pt(ml))];
      CONTENT_PX = Math.round((PAGE_W - margin[1] - margin[3]) / PX);
      BODY_PX = Math.round((PAGE_H - margin[0] - margin[2]) / PX);
      return rasterSvgs(doc, inner).then(function () { return opts.stamp ? rasterSvgs(doc, opts.stamp) : null; }).then(function () {
        var w = new Walker(win);
        w.children(inner); w.flush();
        if (!w.blocks.length) throw new Bail("empty");
        w.blocks[0].before = 0;
        var out = { title: String(opts.title || "StewardMD"), size: 10, margin: margin, blocks: w.blocks };
        if (opts.stamp) {
          var s = new Walker(win);
          s.children(opts.stamp); s.flush();
          if (s.blocks.length) { s.blocks[0].before = 0; out.stamp = s.blocks; }
        }
        clean();
        return { ok: true, doc: out };
      });
    }).then(null, function (e) {
      clean();
      return { ok: false, error: e instanceof Bail ? e.msg : "exception: " + (e && e.message || e) };
    });
  }
  // the stamp gets the PDF fonts through the shared [data-smdpdf-root] rule; only icon spans need marking
  function useFontsSkipOnly(root, win) {
    var all = root.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) {
      var ff = win.getComputedStyle(all[i]).fontFamily || "";
      if (/material|icons?\b|symbols?\b/i.test(ff) || /\bmaterial-(symbols|icons)/.test(all[i].className || "")) all[i].setAttribute("data-smdpdf-skip", "1");
    }
  }

  G.SMD_PDF_HTML = { toDoc: toDoc, fromNode: fromNode, _hex: hex, _pageSize: pageSize, _pageFormat: pageFormat };
})(window);
