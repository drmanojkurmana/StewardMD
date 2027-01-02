/* Pathway pages: grow each node to hold its text at full size, re-flow the column, add the colour legend.
   ES5, no libs. Arrangement (order, columns, edges, ids) is unchanged; only node heights and y positions move. */
(function () {
  'use strict';
  // Light only (owner 2026-12-01): pin data-theme="light" over the page's OS-dark sync. Runs in <head>, before first paint.
  var de = document.documentElement;
  function light() {
    if (de.getAttribute('data-theme') !== 'light') de.setAttribute('data-theme', 'light');
    if (document.body && document.body.classList.contains('dark-mode')) document.body.classList.remove('dark-mode');
  }
  light(); de.style.colorScheme = 'light';
  // iOS enlarges text on its own but leaves the px line heights of these pages alone, so lines printed over each other
  // (iPad, 2027-01-01). Text enlargement is off here; the reader's larger text setting is applied as zoom instead, which
  // grows the line height with the letters (solve()).
  de.style.webkitTextSizeAdjust = '100%';
  function userText() { var k = 1; try { k = window.parent !== window && window.parent.SMD_TEXT ? window.parent.SMD_TEXT.scale : 1; } catch (e) {} return Math.max(1, Math.min(1.4, +k || 1)); }
  if (window.MutationObserver) new MutationObserver(light).observe(de, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('DOMContentLoaded', light);
  var SVGNS = 'http://www.w3.org/2000/svg';
  var PADX = 16, PADV = 11, LH = 1.22, GAP = 3, HW = 160, HH0 = 48, HHMAX = 420, CORNER = 18.9;
  var layer = null, svg = null, obs = null, busy = false, dirty = false, snap = null;
  de.classList.add('pw-fit');

  function num(v) { v = parseFloat(v); return isNaN(v) ? 0 : v; }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }
  function visible() { var r = svg.getBoundingClientRect(); return r.width > 1 && r.height > 1; }

  /* ---------- one-time snapshot of the original geometry ---------- */
  function takeSnapshot() {
    var s = { nodes: [], mains: [], v: [], h: [], pills: [], vbW: svg.viewBox.baseVal.width, vbH: svg.viewBox.baseVal.height };
    var gs = layer.querySelectorAll('g[id^="node-l"], g[id^="sib-l"]'), i, j, g, sh, b, rec;
    for (i = 0; i < gs.length; i++) {
      g = gs[i];
      sh = g.querySelector('path') || g.querySelector('rect');
      if (!sh) continue;
      b = sh.getBBox();
      rec = { g: g, shape: sh, path: sh.tagName.toLowerCase() === 'path', main: /^node-/.test(g.id),
        x: b.x, y: b.y, w: b.width, h: b.height, cy: b.y + b.height / 2, cx: b.x + b.width / 2 };
      s.nodes.push(rec);
      if (rec.main) s.mains.push(rec);
    }
    s.mains.sort(function (a, c) { return a.y - c.y; });
    for (i = 0; i < s.nodes.length; i++) {
      rec = s.nodes[i];
      if (rec.main) continue;
      var best = null;
      for (j = 0; j < s.mains.length; j++) if (!best || Math.abs(s.mains[j].cy - rec.cy) < Math.abs(best.cy - rec.cy)) best = s.mains[j];
      rec.row = best;
      if (best && !best.sib) best.sib = rec;
    }
    function nearest(list, f, v) {
      var bst = null, k;
      for (k = 0; k < list.length; k++) if (!bst || Math.abs(f(list[k]) - v) < Math.abs(f(bst) - v)) bst = list[k];
      return bst;
    }
    var ls = svg.querySelectorAll('#edges-layer line'), e;
    for (i = 0; i < ls.length; i++) {
      e = { el: ls[i], x1: num(ls[i].getAttribute('x1')), y1: num(ls[i].getAttribute('y1')), x2: num(ls[i].getAttribute('x2')), y2: num(ls[i].getAttribute('y2')) };
      if (Math.abs(e.x1 - e.x2) < 0.5) {
        e.above = nearest(s.mains, function (m) { return m.y + m.h; }, Math.min(e.y1, e.y2));
        e.below = nearest(s.mains, function (m) { return m.y; }, Math.max(e.y1, e.y2));
        e.o1 = e.y1 - (e.above.y + e.above.h); e.o2 = e.y2 - e.below.y;
        s.v.push(e);
      } else {
        e.row = nearest(s.mains, function (m) { return m.cy; }, e.y1);
        e.o1 = e.x1 - (e.row.x + e.row.w);
        e.o2 = e.row.sib ? e.row.sib.x - e.x2 : 0;
        s.h.push(e);
      }
    }
    var pr = svg.querySelectorAll('#pills-layer rect'), p, tx;
    for (i = 0; i < pr.length; i++) {
      tx = pr[i].nextElementSibling;
      p = { rect: pr[i], text: tx && tx.tagName.toLowerCase() === 'text' ? tx : null, y: num(pr[i].getAttribute('y')), ty: tx ? num(tx.getAttribute('y')) : 0 };
      p.edge = nearest(s.h, function (h) { return h.y1; }, p.y + num(pr[i].getAttribute('height')) / 2);
      s.pills.push(p);
    }
    return s;
  }

  /* ---------- text measuring and wrapping ---------- */
  function prep(t) {
    var src;
    if (t._pw && t.firstElementChild && t.firstElementChild.nodeName === 'tspan') src = t._pw.src;
    else src = norm(t.textContent);
    t._pw = { src: src, x: t._pw ? t._pw.x : t.getAttribute('x') };
    return src;
  }
  function reset(t) {
    while (t.firstChild) t.removeChild(t.firstChild);
    t.appendChild(document.createTextNode(t._pw.src));
    t.style.fontSize = '';
  }
  function measure(t, s) { t.textContent = s; t.style.fontSize = '100px'; return t.getComputedTextLength(); }

  function makeItem(t) {
    var src = prep(t);
    if (!src) return null;
    reset(t);
    var it = { t: t, src: src, words: [], nosp: [], wd: [] }, i, k, parts, ws = src.split(' ');
    for (i = 0; i < ws.length; i++) { // a slash is also a legal break point, with no space added
      parts = ws[i].match(/[^\/]*\/|[^\/]+/g) || [ws[i]];
      for (k = 0; k < parts.length; k++) { it.words.push(parts[k]); it.nosp.push(k > 0); }
    }
    it.fs = num(window.getComputedStyle(t).fontSize) || 14;
    it.ratio = (function () { t.textContent = 'Hg'; t.style.fontSize = '100px'; return (t.getBBox().height / 100) || 1.25; }());
    for (i = 0; i < it.words.length; i++) it.wd.push(measure(t, it.words[i]));
    it.space = Math.max(0, measure(t, 'a a') - measure(t, 'aa'));
    reset(t);
    it.box = it.ratio * it.fs; it.pitch = LH * it.fs;
    return it;
  }
  function greedy(it, lim, limFor) { // lim: units at it.fs; limFor(i) overrides per line
    var lines = [], cur = [], w = 0, k, ww, sp, l = limFor ? limFor(0) : lim;
    for (k = 0; k < it.words.length; k++) {
      ww = it.wd[k] * it.fs / 100 * 1.015;
      sp = cur.length && !it.nosp[k] ? it.space * it.fs / 100 : 0;
      if (cur.length && w + sp + ww > l) {
        lines.push(cur); cur = [k]; w = ww; l = limFor ? limFor(lines.length) : lim;
      } else { w += sp + ww; cur.push(k); }
    }
    if (cur.length) lines.push(cur);
    return lines;
  }
  function balanced(it, lim) {
    var g = greedy(it, lim), n = g.length, lo = 0, hi = lim, k, m;
    if (n < 2) return g;
    for (k = 0; k < it.words.length; k++) lo = Math.max(lo, it.wd[k] * it.fs / 100 * 1.015);
    for (k = 0; k < 14; k++) { m = (lo + hi) / 2; if (greedy(it, m).length <= n) hi = m; else lo = m; }
    return greedy(it, hi);
  }
  function lineText(it, idx) { var a = '', k; for (k = 0; k < idx.length; k++) a += (k && !it.nosp[idx[k]] ? ' ' : '') + it.words[idx[k]]; return a; }
  function stack(items, counts) { // vertical centres relative to block top; returns {ys:[[...]], B}
    var y = 0, out = [], i, n, a;
    for (i = 0; i < items.length; i++) {
      n = counts[i]; a = [];
      for (var k = 0; k < n; k++) a.push(y + items[i].box / 2 + k * items[i].pitch);
      out.push(a);
      y += (n - 1) * items[i].pitch + items[i].box + GAP;
    }
    return { ys: out, B: y - GAP };
  }

  /* rectangle node: wrap to width, height follows the text */
  function sizeRect(rec, items) {
    var avail = rec.w - PADX, counts = [], i;
    for (i = 0; i < items.length; i++) { items[i].lines = balanced(items[i], avail); counts.push(items[i].lines.length); }
    var st = stack(items, counts);
    rec.nh = Math.max(rec.h, st.B + 2 * PADV);
    rec.layout = { st: st, items: items };
  }
  /* diamond node: find the smallest half-height whose inscribed width holds every line */
  function sizeDiamond(rec, items) {
    var hh, t, s, counts, st, ok, i, k, dy, cache;
    for (hh = HH0; hh <= HHMAX; hh += 2) {
      for (t = 1; t <= 12; t++) for (s = 1; s <= 3; s++) {
        if (items.length < 2 && s > 1) continue;
        counts = items.length < 2 ? [t] : [t, s];
        st = stack(items, counts);
        if (st.B / 2 + 4 > hh) continue;
        ok = true; cache = [];
        for (i = 0; i < items.length && ok; i++) {
          (function (it, ys) {
            var lf = function (n) {
              var d = Math.abs(ys[Math.min(n, ys.length - 1)] - st.B / 2) + it.box / 2;
              return 2 * HW * Math.max(0, 1 - d / hh) - PADX;
            };
            var g = greedy(it, 0, lf), q, wmax = 0;
            if (g.length !== ys.length) ok = false;
            for (q = 0; q < it.words.length; q++) wmax = Math.max(wmax, it.wd[q] * it.fs / 100 * 1.015);
            for (q = 0; q < ys.length && ok; q++) if (lf(q) < wmax) ok = false;
            it.lines = g;
          }(items[i], st.ys[i]));
        }
        if (ok) { rec.hh = hh; rec.nh = 2 * hh - (CORNER * hh / HW); rec.layout = { st: st, items: items }; return; }
      }
    }
    rec.hh = HHMAX; rec.nh = 2 * HHMAX; // unreachable for sane text; keeps text whole
    for (i = 0; i < items.length; i++) items[i].lines = [items[i].words.map(function (w, q) { return q; })];
    st = stack(items, items.map(function () { return 1; }));
    rec.layout = { st: st, items: items };
  }
  function diamondPath(cx, cy, hh) {
    var dx = CORNER, dy = dx * hh / HW, f = function (a, b) { return (Math.round(a * 100) / 100) + ',' + (Math.round(b * 100) / 100); };
    return 'M ' + f(cx - dx, cy - hh + dy) + ' Q ' + f(cx, cy - hh) + ' ' + f(cx + dx, cy - hh + dy) +
      ' L ' + f(cx + HW - dx, cy - dy) + ' Q ' + f(cx + HW, cy) + ' ' + f(cx + HW - dx, cy + dy) +
      ' L ' + f(cx + dx, cy + hh - dy) + ' Q ' + f(cx, cy + hh) + ' ' + f(cx - dx, cy + hh - dy) +
      ' L ' + f(cx - HW + dx, cy + dy) + ' Q ' + f(cx - HW, cy) + ' ' + f(cx - HW + dx, cy - dy) + ' Z';
  }

  function drawText(rec, cy) {
    var L = rec.layout, i, k, it, t, ts, top = cy - L.st.B / 2;
    for (i = 0; i < L.items.length; i++) {
      it = L.items[i]; t = it.t;
      while (t.firstChild) t.removeChild(t.firstChild);
      t.setAttribute('dominant-baseline', 'central');
      t.setAttribute('y', top + L.st.ys[i][0]);
      for (k = 0; k < it.lines.length; k++) {
        ts = document.createElementNS(SVGNS, 'tspan');
        ts.setAttribute('x', t._pw.x);
        ts.setAttribute('y', top + L.st.ys[i][Math.min(k, L.st.ys[i].length - 1)]);
        ts.textContent = lineText(it, it.lines[k]);
        t.appendChild(ts);
      }
    }
  }
  function drawShape(rec, cy) {
    if (rec.path) rec.shape.setAttribute('d', diamondPath(rec.cx, cy, rec.hh));
    else { rec.shape.setAttribute('y', cy - rec.nh / 2); rec.shape.setAttribute('height', rec.nh); }
  }

  function relayout() {
    var s = snap, i, rec, items, ts, it;
    var hidden = function (g) { return window.getComputedStyle(g).display === 'none'; };
    for (i = 0; i < s.nodes.length; i++) {
      rec = s.nodes[i];
      ts = rec.g.querySelectorAll('text'); items = [];
      for (var k = 0; k < ts.length; k++) { it = makeItem(ts[k]); if (it) items.push(it); }
      rec.nh = rec.h; rec.layout = null;
      if (!items.length) continue;
      if (rec.path) sizeDiamond(rec, items); else sizeRect(rec, items);
    }
    // rows: main node plus its sibling, centred together
    var cursor = s.mains[0].y, rows = [], m, hrow;
    for (i = 0; i < s.mains.length; i++) {
      m = s.mains[i];
      hrow = Math.max(m.nh, m.sib && !hidden(m.sib.g) ? m.sib.nh : 0);
      m.ncy = cursor + hrow / 2;
      if (m.sib) m.sib.ncy = m.ncy;
      cursor += hrow;
      if (i + 1 < s.mains.length) cursor += Math.max(0, s.mains[i + 1].y - (m.y + m.h));
    }
    var vbH = cursor + Math.max(0, s.vbH - (s.mains[s.mains.length - 1].y + s.mains[s.mains.length - 1].h));
    for (i = 0; i < s.nodes.length; i++) {
      rec = s.nodes[i];
      if (rec.ncy === undefined) continue;
      drawShape(rec, rec.ncy);
      if (rec.layout) drawText(rec, rec.ncy);
    }
    svg.setAttribute('viewBox', '0 0 ' + s.vbW + ' ' + vbH);
    // edges follow the live shape boxes
    var live = function (r) { var b = r.shape.getBBox(); return { t: b.y, bt: b.y + b.height, l: b.x, r: b.x + b.width }; };
    for (i = 0; i < s.v.length; i++) {
      var e = s.v[i], a = live(e.above), c = live(e.below);
      e.el.setAttribute('y1', a.bt + e.o1); e.el.setAttribute('y2', c.t + e.o2);
    }
    for (i = 0; i < s.h.length; i++) {
      var h = s.h[i], mm = live(h.row);
      h.el.setAttribute('y1', h.row.ncy); h.el.setAttribute('y2', h.row.ncy);
      h.el.setAttribute('x1', mm.r + h.o1);
      if (h.row.sib) h.el.setAttribute('x2', live(h.row.sib).l - h.o2);
      h.ny = h.row.ncy;
    }
    for (i = 0; i < s.pills.length; i++) {
      var p = s.pills[i];
      if (!p.edge) continue;
      var d = p.edge.ny - p.edge.y1;
      p.rect.setAttribute('y', p.y + d);
      if (p.text) p.text.setAttribute('y', p.ty + d);
    }
  }

  function fitAll() {
    if (busy || !layer || !svg) return;
    if (!visible()) { dirty = true; return; }
    busy = true; dirty = false;
    try {
      if (obs) obs.disconnect();
      if (!snap) snap = takeSnapshot();
      if (snap.mains.length) relayout();
    } catch (e) { if (window.console) console.warn('pathway-fit', e); }
    if (obs) obs.observe(layer, { childList: true, characterData: true, subtree: true });
    busy = false;
    schedule();
  }
  /* Fit (owner 2026-12-05, iPad: "all should fit in one page, horizontal or vertical, without a need to scroll
     anything"): on a tablet the controls, the whole tree and the whole treatment card share one screen. The layout
     solves itself: for each arrangement (controls over the left column, or across the top) and each split of the
     width, it finds the largest text size at which the controls and card fit (CSS zoom, binary search), reads the
     tree's fitted scale, and keeps the arrangement whose smaller of the two, against its target, is largest.
     Compare's table is fitted into the tree's place the same way. Nothing is removed or clipped: if even the
     smallest text cannot fit, the card scrolls as a last resort. */
  var TXT_LO = 0.55, TXT_HI = 1.05, TXT_AIM = 0.9, TREE_AIM = 0.75, queued = false;
  function q(sel) { return document.querySelector(sel); }
  function zoomEls(list, z) { for (var i = 0; i < list.length; i++) list[i].style.zoom = z === 1 ? '' : String(z); }
  function kids(el) { var a = [], i; if (!el) return a; for (i = 0; i < el.children.length; i++) a.push(el.children[i]); return a; }
  function largest(list, ok, steps) { // largest zoom in [TXT_LO, TXT_HI x the reader's text size] for which ok() holds (each try is a reflow)
    var lo = TXT_LO, hi = TXT_HI * userText(), m, k;
    zoomEls(list, hi); if (ok()) return hi;
    zoomEls(list, lo); if (!ok()) return lo;
    for (k = 0; k < steps; k++) { m = (lo + hi) / 2; zoomEls(list, m); if (ok()) lo = m; else hi = m; }
    zoomEls(list, lo); return lo;
  }
  function treeScale() {
    if (!svg) return 1;
    var p = svg.parentNode, vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
    if (!p || p.classList.contains('is-hidden') || !vb || !vb.width || !r.width) return 1;
    return Math.min(r.width / vb.width, r.height / vb.height);
  }
  function solve() {
    queued = false;
    var cont = q('.widget-container'), deck = q('.control-deck'), read = q('.pw-read'), sum = document.getElementById('summary-zone');
    var cmp = document.getElementById('compare-panel'), left = kids(deck).concat(sum ? [sum] : []), cmpKids = kids(cmp);
    if (!cont || !deck || !read || !sum) return;
    if (!de.classList.contains('pw-wide')) {
      zoomEls(left, userText()); zoomEls(cmpKids, 1); cont.style.gridTemplateColumns = ''; cont.style.gridTemplateRows = ''; setClass('pw-span', false); setClass('pw-stack', false); return;
    }
    if (obsAll) obsAll.disconnect();
    var landscape = window.innerWidth > window.innerHeight;
    var fits = function () {
      return read.scrollHeight <= read.clientHeight + 1 && read.clientHeight > 40 &&
        deck.offsetTop + deck.offsetHeight <= cont.clientHeight + 1;
    };
    // arrangements: controls over the left column (side), controls across the top (span), or controls, tree and
    // card stacked full width (stack, sized by the tree's share of the height)
    // Candidates: landscape, controls over the left column; portrait, controls across the top, or controls, tree
    // and card stacked full width. A coarse search ranks them, the winner is refined.
    var H = cont.clientHeight, cands = [], i, t, ts, sc, best = null, c, cmpOn = !!cmp && cmp.classList.contains('is-visible'), cz = 1;
    var fr = landscape ? [0.44, 0.5, 0.56] : [0.48, 0.56, 0.64];
    if (cmpOn) fr = fr.concat([0.7]);   // a table needs width more than a tree does
    for (i = 0; i < fr.length; i++) cands.push({ k: landscape ? '' : 'pw-span', f: fr[i] });
    if (!landscape && !cmpOn) for (i = 0; i < 3; i++) cands.push({ k: 'pw-stack', g: 0.42 + i * 0.1 });
    function apply(c) {
      setClass('pw-span', c.k === 'pw-span'); setClass('pw-stack', c.k === 'pw-stack');
      cont.style.gridTemplateColumns = c.f ? 'minmax(0,' + (1 - c.f) + 'fr) minmax(0,' + c.f + 'fr)' : '';
      cont.style.gridTemplateRows = c.g ? 'auto ' + Math.round(H * c.g) + 'px auto minmax(0,1fr)' : '';
    }
    var cmpFits = function () { // no vertical scroll, and no word wider than its column (the table would scroll sideways)
      var w = cmp.querySelector('.compare-table-wrap');
      return cmp.scrollHeight <= cmp.clientHeight + 1 && (!w || w.scrollWidth <= w.clientWidth + 1);
    };
    function rate(c, steps) {
      apply(c);
      t = largest(left, fits, steps);
      // Compare hides the tree and puts its table in the tree's place: the table's text size is what counts there
      if (cmpOn) { cz = largest(cmpKids, cmpFits, steps); ts = cz * TREE_AIM / TXT_AIM; } else ts = treeScale();
      c.sc = Math.min(t / TXT_AIM, ts / TREE_AIM) + 0.001 * t; c.t = t; c.cz = cz;
    }
    for (i = 0; i < cands.length; i++) { rate(cands[i], 3); if (!best || cands[i].sc > best.sc) best = cands[i]; }
    rate(best, 6);
    zoomEls(left, best.t);
    zoomEls(cmpKids, cmpOn ? best.cz : 1);
    de.setAttribute('data-pw-fit', best.t.toFixed(3) + ' ' + treeScale().toFixed(3));
    if (obsAll) obsAll.observe(cont, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  var obsAll = null;
  function schedule() {
    if (queued || !de.classList.contains('pw-wide')) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(function () { if (queued) solve(); });
  }

  function legend() {
    var host0 = document.getElementById('tree-svg');
    if (!host0 || document.querySelector('.pw-legend')) return;
    var host = host0.closest('section') || host0.parentNode;
    var defs = [['l1', 'node-l1', 'State'], ['l2', 'node-l2', 'Setting'], ['l3', 'node-l3', 'Workup / gate'],
      ['l4', 'node-l4', 'Primary treatment'], ['l5', 'node-l5', 'Adjuvant / maintenance'],
      ['l6', 'node-l6', 'Relapse / surveillance'], ['alt', 'sib-l1', 'Alternative']];
    var box = document.createElement('div');
    box.className = 'pw-legend';
    box.setAttribute('role', 'list');
    box.setAttribute('aria-label', 'Node colour key');
    for (var i = 0; i < defs.length; i++) {
      if (!document.getElementById(defs[i][1])) continue;
      var item = document.createElement('span'); item.className = 'pw-legend-item'; item.setAttribute('role', 'listitem');
      var sw = document.createElement('span'); sw.className = 'pw-legend-sw'; sw.setAttribute('data-fn', defs[i][0]); sw.setAttribute('aria-hidden', 'true');
      var lb = document.createElement('span'); lb.className = 'pw-legend-label'; lb.textContent = defs[i][2];
      item.appendChild(sw); item.appendChild(lb); box.appendChild(item);
    }
    host.parentNode.insertBefore(box, host.nextSibling);
  }

  /* The treatment card sits in its own reading pane, so on a wide screen it scrolls on its own beside the tree
     (owner 2026-12-05, iPad). */
  function readPane() {
    var sum = document.getElementById('summary-zone');
    if (!sum || document.querySelector('.pw-read')) return;
    var w = document.createElement('div');
    w.className = 'pw-read';
    sum.parentNode.insertBefore(w, sum);
    w.appendChild(sum);
  }
  function setClass(c, on) { if (on) de.classList.add(c); else de.classList.remove(c); }
  /* Called by the app's full-screen viewer with the screen area it has. Tablet, either way up: everything on one
     screen, sized by solve(). Otherwise (phones) one column that scrolls.
     zoom: the tree drawn larger than its fitted size, panned inside its own panel. */
  window.__pwLayout = function (o) {
    o = o || {};
    // one-screen fit needs the standard template (tree + treatment card) and a tablet-sized screen, either way up
    var wide = Math.min(o.w, o.h) >= 560 && Math.max(o.w, o.h) >= 860 && !!document.getElementById('tree-svg') && !!document.getElementById('summary-zone');
    readPane();
    setClass('pw-wide', wide);
    setClass('pw-zoom', !!o.zoom);
    if (svg) fitAll();
    solve();
    return wide ? 'wide' : 'flow';
  };

  function init() {
    svg = document.getElementById('tree-svg');
    layer = document.getElementById('nodes-layer');
    legend();
    readPane();
    if (window.MutationObserver && q('.widget-container')) obsAll = new MutationObserver(schedule);
    if (!layer || !svg) return;
    if (window.MutationObserver) obs = new MutationObserver(function () { if (!busy) fitAll(); });
    fitAll();
    if (document.fonts) {
      if (document.fonts.ready) document.fonts.ready.then(fitAll);
      if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fitAll);
    }
    if (window.ResizeObserver) new ResizeObserver(function () { if (dirty) fitAll(); }).observe(svg);
    window.__pwFit = fitAll;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
