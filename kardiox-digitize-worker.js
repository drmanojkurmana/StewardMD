/* FASTUP 3.8: the on-device ECG digitiser (kardiox-digitize.js, unchanged) on its own thread (flag
 * smd_fastup_ecgworker, default ON). A 12-14 MP photo of a paper ECG took 150-200 ms of pixel work at 1x (about
 * 0.6-0.8 s of frozen screen on a phone); here the screen stays live. Same code, so the same result.
 * In:  { id, src: Blob, opts, url: kardiox-digitize.js URL }
 * Out: { id, ok: true, dig } | { id, ok: false, err: { message, code, stage }, thrown: true (digitize's own error) } */
(function () {
  "use strict";
  var loaded = false;
  self.onmessage = function (ev) {
    var m = ev.data || {};
    try {
      if (!loaded) { self.window = self; importScripts(m.url); loaded = true; }
    } catch (e) { self.postMessage({ id: m.id, ok: false, err: { message: "load: " + e } }); return; }
    var D = self.SMD_KARDIOX_DIGITIZE;
    if (!D || !D.digitize) { self.postMessage({ id: m.id, ok: false, err: { message: "no digitiser" } }); return; }
    Promise.resolve().then(function () { return D.digitize(m.src, m.opts); }).then(function (dig) {
      self.postMessage({ id: m.id, ok: true, dig: dig });
    }, function (e) {
      self.postMessage({ id: m.id, ok: false, thrown: true, err: { message: String((e && e.message) || e), code: e && e.code, stage: e && e.stage } });
    });
  };
})();
