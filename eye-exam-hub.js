/* eye-exam-hub.js: lists the eye tests in Ophthalmós > Tools (OPHTHALMOS._tools). The ophthalmos* files are synced copies and stay as they are. */
(function (G) {
  "use strict";
  var O = G.OPHTHALMOS, F = G.SMD_ACC_FLAGS; if (!O || !O._tools || !F || !G.SMD_ACC) return;
  function add(id, flag, title, sub) { if (F.on(flag) && !O._tools.some(function (x) { return x.id === "ee-" + id; })) O._tools.push({ id: "ee-" + id, title: title, sub: sub, icon: "eye", src: "Draft, for the doctor at the bedside", open: function () { G.SMD_ACC.open(id); } }); }
  add("acuity", "smd_eye_exam", "Distance acuity", "Letters, numbers or turning E at 1 to 6 m, on a measured screen");
  add("nearva", "smd_eye_exam", "Near vision", "33 or 40 cm, on a measured screen");
  add("colourdots", "smd_eye_exam", "Colour dots", "Original dot plates. Screening aid, not validated");
  add("contrast", "smd_eye_exam", "Letter contrast", "Falling grey, down to what the screen can show");
  add("pupil", "smd_pupil", "Pupil light response", "Research: size as a part of the iris");
})(window);
