#!/usr/bin/env node
/*
 * Emulator tests for HRM Toggle: toggle UI, widget width, HRM updates, 10m auto-off.
 */
const fs = require('fs');
const path = require('path');

const BASE_DIR = path.join(__dirname, '..');
const DIR_IDE = path.join(__dirname, 'EspruinoWebIDE');
const OUTPUT_DIR = path.join(__dirname, 'screenshots');

if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
if (!fs.existsSync(DIR_IDE)) {
  console.error(`EspruinoWebIDE not found at ${DIR_IDE}`);
  process.exit(1);
}

const emuModulePath = path.join(BASE_DIR, 'core', 'lib', 'emulator.js');
let emuModule = fs.readFileSync(emuModulePath, 'utf8');
emuModule = emuModule.replace(
  'var DIR_IDE =  BASE_DIR + "/../EspruinoWebIDE";',
  `var DIR_IDE = "${DIR_IDE.replace(/\\/g, '/')}";`
);
emuModule = emuModule.replace(
  'function onConsoleOutput(txt) {',
  `var consoleOutputCallback = null;
exports.setConsoleCallback = function(cb) { consoleOutputCallback = cb; };
function onConsoleOutput(txt) {
  if (consoleOutputCallback) consoleOutputCallback(txt);`
);
const tempEmuPath = path.join(__dirname, 'emulator-temp-hrmtoggle.js');
fs.writeFileSync(tempEmuPath, emuModule);

const apploader = require(path.join(BASE_DIR, 'core', 'lib', 'apploader.js'));
const emu = require(tempEmuPath);

const EMULATOR = 'banglejs2';
const DEVICEID = 'BANGLEJS2';
let consoleLog = '';
let failures = 0;

function assert(name, cond) {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    console.error(`  ✗ ${name}`);
    failures++;
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function takeScreenshot(filename) {
  const filepath = path.join(OUTPUT_DIR, filename);
  try {
    await emu.writeScreenshot(filepath);
    console.log(`  screenshot: ${filename}`);
  } catch (err) {
    console.error(`  screenshot failed: ${err}`);
  }
}

function evalExpr(js) {
  const marker = 'HRMTOGGLE_RESULT:';
  const before = consoleLog.length;
  emu.tx(`print("${marker}"+JSON.stringify((function(){${js}})()))\n`);
  emu.idle();
  const chunk = consoleLog.slice(before);
  const line = chunk.split('\n').find(l => l.includes(marker));
  if (!line) return undefined;
  const idx = line.indexOf(marker);
  try {
    return JSON.parse(line.slice(idx + marker.length));
  } catch (e) {
    return undefined;
  }
}

function reloadWidgets() {
  // Bangle.loadWidgets() is a no-op if WIDGETS already exists
  emu.tx('global.WIDGETS=undefined;Bangle.loadWidgets();\n');
  emu.idle();
}

apploader.init({ DEVICEID });

async function run() {
  console.log('\n=================================');
  console.log('Testing hrmtoggle');
  console.log('=================================\n');

  const app = apploader.apps.find(a => a.id === 'hrmtoggle');
  if (!app) throw new Error('hrmtoggle not found');

  // Also load widpedom so we can reason about placement next to steps
  const pedom = apploader.apps.find(a => a.id === 'widpedom');

  console.log('Uploading apps...');
  const hrmFiles = await apploader.getAppFilesString(app);
  const pedomFiles = pedom ? await apploader.getAppFilesString(pedom) : '';

  emu.factoryReset();
  if (pedomFiles) {
    emu.tx(pedomFiles);
    emu.idle();
  }
  emu.tx(hrmFiles);
  emu.idle();

  emu.tx('reset()\n');
  emu.idle();
  await sleep(200);

  // --- Widget OFF by default ---
  console.log('\n1) Default OFF state');
  reloadWidgets();
  await sleep(200);
  let state = evalExpr(`
    var w = WIDGETS.hrmtoggle;
    return {
      hasWidget: !!w,
      width: w && w.width,
      area: w && w.area,
      sortorder: w && w.sortorder,
      settings: require("Storage").readJSON("hrmtoggle.json",1)||{}
    };
  `);
  assert('widget registered', state && state.hasWidget);
  assert('width 0 when off', state && state.width === 0);
  assert('area tl', state && state.area === 'tl');
  assert('sortorder 1 (beside steps)', state && state.sortorder === 1);
  assert('enabled false', state && !state.settings.enabled);

  // Emulator firmware builds often stub setHRMPower (no HEARTRATE) so Bangle._PWR
  // stays empty — wrap it to record app-id claims for assertions.
  function installPowerSpy() {
    emu.tx(`
      global.__hrmPowerLog = [];
      if (!Bangle.__hrmtoggleOrigSetHRMPower) {
        Bangle.__hrmtoggleOrigSetHRMPower = Bangle.setHRMPower;
        Bangle.setHRMPower = function(on, id) {
          __hrmPowerLog.push({on:!!on, id:""+id});
          try { return Bangle.__hrmtoggleOrigSetHRMPower.apply(Bangle, arguments); }
          catch(e) { return !!on; }
        };
      }
      __hrmPowerLog = [];
    \n`);
    emu.idle();
  }

  // --- Enable via settings + reload (as app does) ---
  console.log('\n2) Enable HRM + show widget');
  installPowerSpy();
  emu.tx(`
    require("Storage").writeJSON("hrmtoggle.json",{enabled:true,lastValid:Date.now()});
    if (WIDGETS.hrmtoggle) WIDGETS.hrmtoggle.reload();
  \n`);
  emu.idle();
  await sleep(200);
  state = evalExpr(`
    var w = WIDGETS.hrmtoggle;
    var log = __hrmPowerLog || [];
    var claimed = log.some(function(e){ return e.on && e.id==="hrmtoggle"; });
    return {
      width: w && w.width,
      hrmOn: Bangle.isHRMOn && Bangle.isHRMOn(),
      claimed: claimed,
      log: log,
      settings: require("Storage").readJSON("hrmtoggle.json",1)||{}
    };
  `);
  assert('width 24 when on', state && state.width === 24);
  assert('enabled true', state && state.settings.enabled === true);
  assert('widget reload calls setHRMPower(1,"hrmtoggle")', state && state.claimed === true);
  // Emulator may not report isHRMOn(); power claim is verified via spy above
  if (state && state.hrmOn === false)
    console.log('  · note: Bangle.isHRMOn() is false in emulator (expected); setHRMPower spy checked');
  else
    assert('HRM powered', state && state.hrmOn === true);

  // --- boot.js re-asserts power without Health (Health interval off) ---
  console.log('\n2b) boot.js power claim with Health HRM off');
  installPowerSpy();
  emu.tx(`
    require("Storage").writeJSON("health.json",{hrm:0});
    require("Storage").writeJSON("hrmtoggle.json",{enabled:true,lastValid:Date.now()});
    eval(require("Storage").read("hrmtoggle.boot.js"));
  \n`);
  emu.idle();
  await sleep(100);
  state = evalExpr(`
    var log = __hrmPowerLog || [];
    var claimed = log.some(function(e){ return e.on && e.id==="hrmtoggle"; });
    return {
      claimed: claimed,
      log: log,
      healthHrm: (require("Storage").readJSON("health.json",1)||{}).hrm,
      hasBoot: !!require("Storage").read("hrmtoggle.boot.js")
    };
  `);
  assert('boot.js file present on watch', state && state.hasBoot === true);
  assert('Health HRM interval is off', state && state.healthHrm === 0);
  assert('boot.js calls setHRMPower(1,"hrmtoggle") without Health', state && state.claimed === true);

  // --- Simulated valid HRM reading ---
  console.log('\n3) Valid HRM reading updates lastValid');
  const beforeValid = evalExpr(`return (require("Storage").readJSON("hrmtoggle.json",1)||{}).lastValid|0;`);
  emu.tx(`
    // Force persist path via kill-style save after event
    Bangle.emit("HRM", {bpm:72, confidence:80});
  \n`);
  emu.idle();
  await sleep(100);
  // Persist via kill handler (mirrors app switch)
  emu.tx(`E.emit("kill");\n`);
  emu.idle();
  reloadWidgets();
  await sleep(200);
  // Re-enable since kill saved state; ensure still on
  state = evalExpr(`return require("Storage").readJSON("hrmtoggle.json",1)||{};`);
  assert('still enabled after HRM+kill', state && state.enabled === true);
  assert('lastValid updated', state && state.lastValid >= beforeValid);

  // Feed another HRM and check draw doesn't crash
  emu.tx(`Bangle.emit("HRM", {bpm:85, confidence:90});\n`);
  emu.idle();
  assert('HRM emit without crash', !consoleLog.includes('Uncaught'));

  // --- Invalid / off-wrist reading does not refresh timer ---
  console.log('\n4) Invalid readings do not count');
  emu.tx(`
    require("Storage").writeJSON("hrmtoggle.json",{enabled:true,lastValid:Date.now()-1000});
    WIDGETS.hrmtoggle.reload();
    Bangle.emit("HRM", {bpm:60, confidence:10});
    E.emit("kill");
  \n`);
  emu.idle();
  reloadWidgets();
  await sleep(200);
  state = evalExpr(`
    var s = require("Storage").readJSON("hrmtoggle.json",1)||{};
    return { enabled:s.enabled, age: Date.now()-s.lastValid };
  `);
  assert('stays enabled after low confidence', state && state.enabled === true);
  assert('lastValid not refreshed by invalid HRM', state && state.age >= 500);

  // --- Auto-off after >10 minutes ---
  console.log('\n5) Auto-off after >10 minutes without valid reading');
  emu.tx(`
    require("Storage").writeJSON("hrmtoggle.json",{
      enabled:true,
      lastValid: Date.now() - (10*60*1000 + 1000)
    });
  \n`);
  emu.idle();
  reloadWidgets();
  await sleep(300);
  state = evalExpr(`
    var w = WIDGETS.hrmtoggle;
    var s = require("Storage").readJSON("hrmtoggle.json",1)||{};
    return {
      width: w && w.width,
      enabled: s.enabled,
      hrmOn: Bangle.isHRMOn && Bangle.isHRMOn()
    };
  `);
  assert('auto-off sets enabled false', state && state.enabled === false);
  assert('auto-off hides widget (width 0)', state && state.width === 0);

  // --- App UI toggle ---
  console.log('\n6) App UI toggle');
  emu.tx('load("hrmtoggle.app.js")\n');
  emu.idle();
  await sleep(400);
  await takeScreenshot('hrmtoggle-app-off.png');
  assert('app load without crash', !consoleLog.includes('Uncaught'));

  // Tap center of toggle button (approx with widgets: appRect.y~24)
  // btnY = R.y + floor(R.h * 0.32), R≈{0,24,176,152} → btnY≈24+48=72, btnH≈63 → center ~103
  installPowerSpy();
  emu.tx(`Bangle.emit("touch", 1, {x:88, y:103, type:1});\n`);
  emu.idle();
  await sleep(300);
  await takeScreenshot('hrmtoggle-app-on.png');
  state = evalExpr(`
    var s = require("Storage").readJSON("hrmtoggle.json",1)||{};
    var log = __hrmPowerLog || [];
    // App enable uses a 0→1 edge (widget reload may append another on=1 after)
    var edge = false;
    for (var i=0;i<log.length-1;i++) {
      if (!log[i].on && log[i+1].on && log[i].id==="hrmtoggle" && log[i+1].id==="hrmtoggle")
        edge = true;
    }
    var claimed = log.some(function(e){ return e.on && e.id==="hrmtoggle"; });
    return { enabled:s.enabled, lastValid:s.lastValid, claimed:claimed, edge:edge, log:log };
  `);
  assert('tap enables', state && state.enabled === true);
  assert('tap resets lastValid', state && state.lastValid > 0);
  assert('tap claims HRM via setHRMPower', state && state.claimed === true);
  assert('tap uses 0→1 power edge', state && state.edge === true);

  installPowerSpy();
  emu.tx(`Bangle.emit("touch", 1, {x:88, y:103, type:1});\n`);
  emu.idle();
  await sleep(300);
  await takeScreenshot('hrmtoggle-app-off-again.png');
  state = evalExpr(`
    var s = require("Storage").readJSON("hrmtoggle.json",1)||{};
    var log = __hrmPowerLog || [];
    var released = log.some(function(e){ return !e.on && e.id==="hrmtoggle"; });
    var stillOn = log.some(function(e){ return e.on && e.id==="hrmtoggle"; });
    return { enabled:s.enabled, released:released, stillOn:stillOn, log:log };
  `);
  assert('second tap disables', state && state.enabled === false);
  assert('second tap releases HRM via setHRMPower(0)', state && state.released === true);

  // clearInterval(undefined) guard smoke test — widget startChecker
  assert('no clearInterval(undefined) errors', !consoleLog.includes('clearInterval(undefined)'));
  assert('no clearTimeout(undefined) errors', !consoleLog.includes('clearTimeout(undefined)'));

  console.log('\n=================================');
  if (failures) {
    console.error(`✗ ${failures} assertion(s) failed`);
    process.exit(1);
  }
  console.log('✓ All hrmtoggle emulator checks passed');
  console.log('=================================\n');
}

console.log('Initializing Bangle.js 2 emulator...');
emu.init({ EMULATOR, DEVICEID }).then(async () => {
  console.log('✓ Emulator ready!\n');
  emu.setConsoleCallback((txt) => {
    consoleLog += txt + '\n';
    if (txt.includes('Uncaught') || txt.includes('not allowed'))
      console.error('[Emulator]', txt);
  });
  await run();
  try { fs.unlinkSync(tempEmuPath); } catch (e) { /* ignore */ }
  process.exit(failures ? 1 : 0);
}).catch(err => {
  console.error('Failed to initialize emulator:', err);
  process.exit(1);
});
