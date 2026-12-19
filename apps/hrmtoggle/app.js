/* HRM Toggle - ON/OFF control for continuous heart rate monitoring */
const FILE = "hrmtoggle.json";
const WID_ID = "hrmtoggle";

Bangle.loadWidgets();
Bangle.drawWidgets();

function loadSettings() {
  return Object.assign({
    enabled: false,
    lastValid: 0
  }, require("Storage").readJSON(FILE, 1) || {});
}

function saveSettings(s) {
  require("Storage").writeJSON(FILE, s);
  if (WIDGETS[WID_ID] && WIDGETS[WID_ID].reload)
    WIDGETS[WID_ID].reload();
}

function setEnabled(on) {
  var s = loadSettings();
  s.enabled = !!on;
  if (on) s.lastValid = Date.now();
  // Claim/release HRM here — do not rely only on the widget reload path
  // (WIDGETS may be missing if loadWidgets was a no-op after fast-load).
  if (on) {
    // 0→1 edge forces sensor init if the hardware flag was already set
    // (setHRMPower no-ops when wasOn===isOn).
    Bangle.setHRMPower(0, WID_ID);
    Bangle.setHRMPower(1, WID_ID);
  } else {
    Bangle.setHRMPower(0, WID_ID);
  }
  saveSettings(s);
  draw();
}

function draw() {
  var R = Bangle.appRect;
  var s = loadSettings();
  var on = !!s.enabled;
  var cx = R.x + R.w / 2;
  var btnW = Math.min(R.w - 16, 140);
  var btnH = Math.min(Math.floor(R.h * 0.42), 70);
  var btnX = cx - btnW / 2;
  var btnY = R.y + Math.floor(R.h * 0.32);

  g.reset().clearRect(R);
  g.setFontAlign(0, 0);
  g.setColor(g.theme.fg);
  g.setFont("6x8", 2);
  g.drawString("HRM Toggle", cx, R.y + 18);

  // Large tap target (solid palette colours — avoid greys that dither on Bangle.js 2)
  g.setColor(on ? "#0a0" : "#000");
  g.fillRect(btnX, btnY, btnX + btnW, btnY + btnH);
  g.setColor(g.theme.fg);
  g.drawRect(btnX, btnY, btnX + btnW, btnY + btnH);
  g.setColor("#fff");
  g.setFont("Vector", 36);
  g.drawString(on ? "ON" : "OFF", cx, btnY + btnH / 2);

  g.setColor(g.theme.fg);
  g.setFont("6x8", 1);
  g.drawString(on ? "Tap to turn off" : "Tap to turn on", cx, btnY + btnH + 16);
  if (on)
    g.drawString("Auto-off after 10m idle", cx, btnY + btnH + 28);
}

function onTouch(_btn, xy) {
  if (!xy) return;
  var R = Bangle.appRect;
  var btnW = Math.min(R.w - 16, 140);
  var btnH = Math.min(Math.floor(R.h * 0.42), 70);
  var btnX = R.x + R.w / 2 - btnW / 2;
  var btnY = R.y + Math.floor(R.h * 0.32);
  if (xy.x < btnX || xy.x > btnX + btnW) return;
  if (xy.y < btnY || xy.y > btnY + btnH) return;
  Bangle.buzz(40);
  setEnabled(!loadSettings().enabled);
}

Bangle.setUI({
  mode: "custom",
  back: function() { Bangle.showLauncher(); },
  touch: onTouch
});

draw();
