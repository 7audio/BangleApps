/* HRM Toggle widget - BPM next to steps; auto-off after 10m without valid HRM */
(() => {
  const FILE = "hrmtoggle.json";
  const ID = "hrmtoggle";
  const TIMEOUT_MS = 10 * 60 * 1000;
  const MIN_CONFIDENCE = 50;
  const WIDTH = 24;
  const HEART = atob("CgoCAAABpaQ//9v//r//5//9L//A/+AC+AAFAA==");

  let settings;
  let bpm;
  let checkInterval;
  let dirty;

  function loadSettings() {
    settings = Object.assign({
      enabled: false,
      lastValid: 0
    }, require("Storage").readJSON(FILE, 1) || {});
  }

  function saveSettings() {
    require("Storage").writeJSON(FILE, {
      enabled: !!settings.enabled,
      // Do not use |0 — Date.now() ms overflows 32-bit integers on Espruino
      lastValid: settings.lastValid || 0
    });
    dirty = false;
  }

  function isValid(hrm) {
    return !!(hrm && hrm.bpm > 0 && (0|hrm.confidence) >= MIN_CONFIDENCE);
  }

  function applyPower() {
    // Re-assert this app's claim. boot.js also does this on every load() because
    // Bangle._PWR is cleared on full reload; the widget covers reload() toggles
    // and clocks that call loadWidgets() after boot.
    Bangle.setHRMPower(settings.enabled ? 1 : 0, ID);
  }

  function setWidth() {
    var w = settings.enabled ? WIDTH : 0;
    if (WIDGETS[ID].width !== w) {
      WIDGETS[ID].width = w;
      return true;
    }
    return false;
  }

  function turnOff() {
    settings.enabled = false;
    bpm = undefined;
    applyPower();
    saveSettings();
    setWidth();
    Bangle.drawWidgets();
  }

  function checkTimeout() {
    if (!settings.enabled) return;
    if (settings.lastValid && (Date.now() - settings.lastValid) > TIMEOUT_MS)
      turnOff();
  }

  function onHRM(hrm) {
    if (!settings.enabled) return;
    if (!isValid(hrm)) return;
    settings.lastValid = Date.now();
    dirty = true;
    bpm = Math.round(hrm.bpm);
    if (WIDGETS[ID].width) WIDGETS[ID].draw();
  }

  function draw() {
    if (!settings.enabled || !this.width) return;
    g.reset();
    g.clearRect(this.x, this.y, this.x + this.width - 1, this.y + 23);
    g.setColor("#f00");
    g.drawImage(HEART, this.x + (this.width - 10) / 2, this.y + 1);
    g.setColor(g.theme.fg);
    g.setFont("6x8", 1).setFontAlign(0, 0);
    g.drawString(bpm === undefined ? "--" : bpm, this.x + this.width / 2, this.y + 19);
  }

  function reload() {
    loadSettings();
    if (settings.enabled) {
      // Expired while another app was running / JS was unloaded
      if (settings.lastValid && (Date.now() - settings.lastValid) > TIMEOUT_MS) {
        settings.enabled = false;
        bpm = undefined;
        saveSettings();
      } else if (!settings.lastValid) {
        // Enabled but no timestamp yet — start the inactivity window now
        settings.lastValid = Date.now();
        dirty = true;
      }
    }
    applyPower();
    var changed = setWidth();
    if (changed) Bangle.drawWidgets();
    else if (settings.enabled) draw.call(WIDGETS[ID]);
  }

  function startChecker() {
    if (checkInterval) clearInterval(checkInterval);
    checkInterval = setInterval(function() {
      if (dirty) saveSettings();
      checkTimeout();
    }, 30000);
  }

  loadSettings();
  // Immediate expiry check on widget load (app switches reload JS)
  if (settings.enabled && settings.lastValid &&
      (Date.now() - settings.lastValid) > TIMEOUT_MS) {
    settings.enabled = false;
    bpm = undefined;
    saveSettings();
  } else if (settings.enabled && !settings.lastValid) {
    settings.lastValid = Date.now();
    dirty = true;
  }

  WIDGETS[ID] = {
    area: "tl",
    // After pedometer/steps (widpedom sortorder 0 / widstep -1)
    sortorder: 1,
    width: settings.enabled ? WIDTH : 0,
    draw: draw,
    reload: reload
  };

  applyPower();
  Bangle.on("HRM", onHRM);
  startChecker();
  E.on("kill", function() {
    if (checkInterval) clearInterval(checkInterval);
    checkInterval = undefined;
    saveSettings();
  });
})();
