/* colour-plates-tool.js: the open-source Color Vision Plates screening (MIT, Luke Steuber) as a tool of accessory-shell.js. Flag smd_eye_exam.
 * colour-plates/ is the author's page minus its visit counter, service worker, share button and app adverts; a same-origin frame keeps
 * its styles and code apart from the app. */
(function (G) {
  "use strict";
  var A = G.SMD_ACC, t = A.t, V = "cvp1";
  A.add({ id: "colourplates", title: ["Colour vision plates", "रंग दृष्टि प्लेटें"],
    render: function () {
      return '<p class="warn">' + t("Screening aid, not validated and not a diagnosis. 14 original plates, not Ishihara.", "स्क्रीनिंग सहायक, प्रमाणित नहीं और निदान नहीं। 14 मूल प्लेटें, Ishihara नहीं।") + "</p>" +
        '<iframe class="acc-cvp" src="/colour-plates/index.html?v=' + V + '" title="' + t("Colour vision plates", "रंग दृष्टि प्लेटें") + '" style="display:block;width:100%;height:calc(100dvh - 190px);min-height:480px;border:0;border-radius:12px;background:#fff"></iframe>';
    }
  });
})(window);
