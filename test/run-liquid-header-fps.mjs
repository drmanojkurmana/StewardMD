/* test/run-liquid-header-fps.mjs - measure the melting header's frame rate ON THE PHONE (iOS WebView).
 *
 * Runs SMD_LIQUID.bench() inside the app: it moves PrepNucleus home's scroll each frame like a finger (down through the
 * melt, a reversal mid-way, back up) and reports real frame times from the phone's own requestAnimationFrame.
 *
 *   1. iPhone on USB, unlocked, Auto-Lock off; open PrepNucleus (home, Today's plan at the top).
 *   2. ios_webkit_debug_proxy -c null:9221,:9222-9250
 *   3. curl -s localhost:9222/json            # copy the page's webSocketDebuggerUrl
 *   4. node test/run-liquid-header-fps.mjs ws://localhost:9222/devtools/page/1 [runs]
 *
 * See CLAUDE.md "Debugging the iOS WebView": relaunch the app before attaching (the target id only arrives for a fresh
 * page), then open PrepNucleus again. Prints one line per run and the median of the runs. Not part of npm test. */
import { connect } from "./ios-webkit-cdp.mjs";

const ws = process.argv[2];
const runs = Math.max(1, +process.argv[3] || 3);
if (!ws) { console.error("usage: node test/run-liquid-header-fps.mjs <webSocketDebuggerUrl> [runs]"); process.exit(2); }
const c = connect(ws, { timeoutMs: 30000 });
const out = [];
try {
  const has = await c.evaluate(`!!(window.SMD_LIQUID && window.SMD_LIQUID._last && window.SMD_LIQUID._last())`);
  if (String(has) !== "true") throw new Error("No melting header on screen: open PrepNucleus home first (and check localStorage smd_liquid_header is not \"0\").");
  for (let i = 0; i < runs; i++) {
    const r = await c.evaluateAsync(`window.SMD_LIQUID.bench().then(function (r) { window.__smdres = JSON.stringify(r); });`, 60);
    const j = JSON.parse(r);
    out.push(j);
    console.log(`run ${i + 1}: ${j.avgFps} fps avg on a ${j.hz} Hz screen, median ${j.medianMs} ms, p95 ${j.p95Ms} ms, worst ${j.worstMs} ms, ` +
      `dropped ${j.dropped}/${j.frames}, our JS ${j.jsAvgMs} ms/frame, goo ${j.goo ? "on" : "off"}`);
  }
  const med = (k) => out.map((x) => x[k]).sort((a, b) => a - b)[Math.floor(out.length / 2)];
  console.log(`median of ${runs}: ${med("avgFps")} fps, p95 ${med("p95Ms")} ms, dropped ${med("dropped")} frames`);
} finally { c.close(); }
