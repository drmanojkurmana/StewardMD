import {readFileSync} from 'fs'; import assert from 'assert';
const pol=readFileSync('maik-polish.css','utf8'), idx=readFileSync('index.html','utf8'), sw=readFileSync('sw.js','utf8'), home=readFileSync('home.js','utf8');
// lineage
assert(pol.includes('Composer premium v3'),'v3 block present');
assert(pol.includes('Composer v6 (owner'),'v6 block present');
assert(pol.includes('Composer v7 (owner'),'v7 block present');
assert(pol.includes('Composer v8 (owner'),'v8 royal block present');
assert(!home.includes('function maikWireSwap()'),'v5 sliding pill retired');
// mic/send morph kept
assert(pol.includes('.maik-cmp-in:not(.has-text) #maikSend'),'mic/send morph empty');
assert(pol.includes('.maik-cmp-in.has-text #maikMic'),'mic/send morph typing');
assert(home.includes('function maikSyncMorph()'),'morph sync wired');
assert(home.includes('_maikDictated = !!((qEl.value || "").trim()); maikSyncMorph();'),'dictation end converts mic to send');
assert(home.includes('if (!text) _maikDictated = false;'),'clearing text returns mic');
// Research = proper labelled button below text, after +
assert(home.includes('<span class="maik-res-lbl">Research</span>'),'research label in markup');
assert(!home.includes('maik-res-check')&&!pol.includes('maik-res-check'),'green tick badge deleted, markup + CSS');
assert(pol.includes('button#maikResearch[type="button"][aria-label]:not(.on),html body #maikSheet.maik-polished .maik-cmp-in button#maikResearch[type="button"][aria-label].on{order:3'),'research in control row after +');
assert(pol.includes('Composer v9 (owner'),'v9 research glass block present');
assert(pol.includes('Composer v10 (owner'),'v10 plain research icon block present');
assert(pol.includes('button#maikResearch[type="button"][aria-label].on{border:0!important;background:transparent!important'),'research on = plain royal glyph, no disc/ring');
assert(!pol.includes('button#maikResearch[type="button"][aria-label].on{border:1px solid'),'no ring on research');
assert(!/button#maikResearch[^}]*border-radius:50%/.test(pol),'no circle on research');
assert(pol.includes('button#maikResearch:active{transform:scale(.92)'),'press scale + blue flash');
assert(!/button#maikResearch[^}]*backdrop-filter:blur/.test(pol),'no glass disc on research');
assert(pol.includes('button#maikResearch.on svg path{fill:color-mix(in srgb,var(--mk-royal) 26%,transparent)}'),'research on filled glyph (state not colour alone)');
assert(pol.includes('.maik-res-sheet .maik-res-primary{background:linear-gradient(180deg,var(--mk-royal),var(--mk-royal-deep))'),'first-use sheet primary royal, no green');
assert(pol.includes('.maik-res-sheet .maik-res-quiet{color:var(--mk-royal)}'),'first-use sheet quiet royal');
assert(pol.includes('button#maikResearch .maik-res-lbl{display:none}'),'research icon-only (label hidden, aria kept)');
assert(pol.includes('width:44px!important;flex:0 0 44px'),'research 44px invisible hit area');
assert(home.includes('researchBtn.setAttribute("aria-label", "Research")'),'research aria name');
assert(home.includes('researchBtn.setAttribute("aria-pressed", _researchMode ? "true" : "false")'),'research aria-pressed');
// first-use explanation: once, on first tap, real copy, long-press re-read
assert(home.includes('smd_maik_research_seen_v6'),'first-use seen key');
assert(home.includes('if (!_researchMode && !maikResearchSeen()) { maikOpenResearchSheet(); return; }'),'first tap explains before turning on');
assert(home.includes('Turn on Research')&&home.includes('Not now'),'sheet actions');
assert(home.includes('PubMed, WHO, CDC, NICE, ICMR, Cochrane'),'accurate sources copy');
assert(home.includes('2 per day'),'cloud cap copy');
assert(home.includes('Use it for')&&home.includes('Skip it for'),'when to use / skip');
assert(home.includes('_resLong = true; maikOpenResearchSheet();'),'long-press reopens explanation');
assert(!home.includes('maik-res-close'),'no Close button in research sheet');
assert(pol.includes('.maik-res-sheet{padding:8px 20px 14px}'),'research sheet glass padding');
// model + effort label and dotted slider
assert(home.includes('function maikWireModelEffort()'),'model/effort wiring');
assert(home.includes('maik-me-label')&&home.includes('maik-me-model')&&home.includes('maik-me-effort'),'quiet model effort label');
assert(home.includes('role="slider"')&&home.includes('aria-valuemin="0"')&&home.includes('aria-valuemax="2"'),'slider aria');
for(const s of ['data-me-stop="0">Short','data-me-stop="1">Balanced','data-me-stop="2">Detailed'])
  assert(home.includes(s),'slider stop '+s);
assert(home.includes('setIdx(Math.round(ratioAt(ev) * 2))'),'drag snaps to stop');
assert(home.includes('localStorage.setItem("smd_maik_len", next)'),'slider writes length pref');
assert(home.includes('if (chip) chip.click();'),'model name opens existing picker');
assert(pol.includes('.maik-me-track{position:absolute'),'dotted track');
assert(pol.includes('radial-gradient(circle at center'),'dotted track dots');
assert(pol.includes('.maik-me-fill{position:absolute'),'slider fill');
assert(pol.includes('--mk-royal:#1e6b4a'),'logo green token');
assert(pol.includes('linear-gradient(90deg,var(--mk-royal-deep),var(--mk-royal) 55%,var(--mk-royal-bright))'),'royal fill gradient');
assert(pol.includes('.maik-me-thumb{position:absolute'),'round thumb');
assert(!pol.includes('#0a84ff'),'royal, not video blue');
// v7/v8c: text-lines level icon right, floating slider, medium 2-row box
assert(home.includes('maik-me-lines'),'text-lines level icon in label');
assert(!home.includes('maik-me-bars')&&!pol.includes('maik-me-bars'),'signal bars retired, no dead CSS');
assert(home.includes('label.setAttribute("data-level", String(i + 1))'),'lines level state');
assert(home.includes('" of 3. Double tap to change length or model"'),'voiceover value text');
assert(pol.includes('.maik-me-lines i:nth-child(1){width:14px}')&&pol.includes('.maik-me-lines i:nth-child(2){width:9px}')&&pol.includes('.maik-me-lines i:nth-child(3){width:14px}'),'text lines widths');
assert(pol.includes('.maik-me-lines i.on{background:linear-gradient(90deg,var(--mk-royal-deep),var(--mk-royal-bright))}'),'active lines royal');
assert(pol.includes('.maik-me-label{order:4;flex:0 1 auto;margin-left:auto'),'model+lines on right');
assert(pol.includes('.maik-me-panel{position:absolute;left:10px;right:10px;bottom:calc(100% + 10px)'),'slider floats above, box never grows');
assert(pol.includes('.maik-cmp-in.me-open .maik-me-label{display:flex}'),'label stays while slider open');
// attach always visible + sheet rows
assert(home.includes('id="maikImg" type="button" title="Attach photo or file" aria-label="Attach photo or file"'),'attach labelled');
assert(!/id="maikImg"[^>]*hidden/.test(home),'attach never hidden');
for(const r of ['Photo or image','Camera','PDF file']) assert(home.includes(r),'sheet row '+r);
assert(pol.includes('#maikMic.live{background:var(--mk-teal)!important'),'recording clean orb');
assert(pol.includes('prefers-reduced-motion'),'reduced motion fallback');
assert(pol.includes('prefers-reduced-transparency'),'reduced transparency fallback');
// tokens
assert(idx.includes('maik-polish.css?v=mkpremium11-mkgreen1-mkresplain1-mkroyalsend1-'),'polish token');
assert(idx.includes('mkresearch2-mktlines1-mkresglass1'),'home token');
assert(sw.includes('-mkresglass1-mkroyalsend1')&&/-mkgreen1(?:-[^"]*)?"/.test(sw),'sw cache token');
// royal scope: hexes only inside v8 block selectors
const v8=pol.slice(pol.indexOf('Composer v8'));
for(const hex of ['#1e6b4a','#14402c','#2f9e6e','#6fd3a7','#8fe3bb']) assert(v8.includes(hex),'logo green hex '+hex);
for(const hex of ['#1d4ed8','#1e40af','#3b82f6','#7aa7ff','#2563eb','#60a5fa']) assert(!v8.includes(hex),'royal blue gone '+hex);
assert(!pol.slice(0,pol.indexOf('Composer v8')).includes('#1e6b4a'),'green accent not app-wide');
assert(pol.includes('.maik-cmp-in .maik-send:not(.stopping){background:linear-gradient(140deg,var(--mk-royal-deep),#2f9e6e)!important'),'send logo green, stop excluded');
assert(home.includes('.maik-send.stopping{background:var(--mk-soft)'),'busy stop stays neutral, distinct from send');
console.log('maik-composer v11 logo-green slider/send assertions pass');
