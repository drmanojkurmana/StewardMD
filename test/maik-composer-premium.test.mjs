import {readFileSync} from 'fs'; import assert from 'assert';
const pol=readFileSync('maik-polish.css','utf8'), idx=readFileSync('index.html','utf8'), sw=readFileSync('sw.js','utf8'), home=readFileSync('home.js','utf8');
// v3 system present, v2 superseded
assert(pol.includes('Composer premium v3'),'v3 block present');
assert(!pol.includes('Composer premium v2'),'v2 block superseded');
assert(pol.includes('grid-template-columns:auto auto auto minmax(8px,1fr) auto auto 44px'),'three-group grid');
// attach always visible: markup has no hidden, plus glyph, correct label, leading edge
assert(home.includes('id="maikImg" type="button" title="Attach photo or file" aria-label="Attach photo or file"'),'attach button labelled');
assert(!/id="maikImg"[^>]*hidden/.test(home),'attach never hidden in markup');
assert(home.includes('svg("plus", "smd-ico")'),'plus glyph');
assert(pol.includes('#maikImg{grid-column:1;grid-row:2}'),'attach leading edge');
assert(home.includes('imgBtn.removeAttribute("hidden")'),'sync keeps attach visible');
assert(home.includes('addEventListener("smd:maik-engine", maikSyncImageBtn)'),'engine switch re-syncs attach');
// attach sheet: real rows only, no Close button, dismissal paths
for(const r of ['Photo or image','Camera','PDF file','Use MaiK Cloud','Choose a vision model'])
  assert(home.includes(r),'sheet row: '+r);
assert(home.includes('capture", "environment"'),'camera capture wiring');
assert(home.includes('imgFile.accept = "application/pdf"'),'pdf accept wiring');
assert(home.includes('imgFile.accept = "image/*"'),'photo accept wiring');
assert(!home.includes('maik-as-close'),'no Close button in attach sheet');
assert(home.includes('maikAttachOutside')&&home.includes('maikAttachEsc'),'tap-outside + Esc dismissal');
assert(pol.includes('.maik-attach-sheet{position:absolute'),'attach sheet glass');
// states: recording orb + timer, research on, staged chip, sheet-open rotation
assert(pol.includes('#maikMic.live{background:var(--mk-teal)!important'),'recording clean orb in place');
assert(home.includes('Listening\\u2026 " + Math.floor(sec / 60)'),'recording timer');
assert(pol.includes('#maikResearch.on{background:var(--mk-teal)!important'),'research on state');
assert(pol.includes('.maik-attach-x{width:44px;height:44px'),'staged remove 44px');
assert(pol.includes('#maikImg[aria-expanded="true"] svg{transform:rotate(45deg)}'),'plus rotates to x');
// accessibility + motion fallbacks
assert(pol.includes('prefers-reduced-transparency'),'reduced transparency fallback');
assert(pol.includes('prefers-reduced-motion'),'reduced motion fallback');
assert(home.includes('aria-haspopup="dialog" aria-expanded="false"'),'attach aria state');
// tokens
assert(idx.includes('maik-polish.css?v=mkpremium2-'),'polish token');
assert(sw.includes('-mkpremium2"'),'sw cache token');
console.log('maik-composer-premium v3 assertions pass');
