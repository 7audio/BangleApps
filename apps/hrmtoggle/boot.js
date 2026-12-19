/* Re-assert HRM power on every load() — Bangle._PWR is cleared on full reload.
 * Mirrors health.boot.js "Always" behaviour so continuous HRM does not depend on
 * Health's interval (and still works in apps that never call loadWidgets()). */
(function () {
  var s = require("Storage").readJSON("hrmtoggle.json", 1) || {};
  Bangle.setHRMPower(!!s.enabled, "hrmtoggle");
})();
