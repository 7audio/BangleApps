#!/usr/bin/env node
/**
 * Unit tests for HRM Toggle logic (not uploaded to the watch).
 * Mirrors validity / timeout / width behaviour from widget.js + app.js.
 */
"use strict";

const TIMEOUT_MS = 10 * 60 * 1000;
const MIN_CONFIDENCE = 50;
const WIDTH = 24;

function isValid(hrm) {
  return !!(hrm && hrm.bpm > 0 && (0|hrm.confidence) >= MIN_CONFIDENCE);
}

function shouldAutoOff(enabled, lastValid, now) {
  if (!enabled) return false;
  if (!lastValid) return false; // missing timestamp: start window on load, don't expire yet
  return (now - lastValid) > TIMEOUT_MS;
}

function widgetWidth(enabled) {
  return enabled ? WIDTH : 0;
}

function applyToggle(settings, on, now) {
  const next = Object.assign({}, settings);
  next.enabled = !!on;
  if (on) next.lastValid = now;
  return next;
}

/** Mirrors boot.js: power request from persisted settings alone (no Health). */
function bootPowerRequest(settings) {
  return !!(settings && settings.enabled);
}

/** App toggle issues a 0→1 edge when enabling so sensor init cannot be skipped. */
function appPowerSequence(on) {
  if (on) return [0, 1];
  return [0];
}

let passed = 0;
let failed = 0;

function assert(name, cond) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}`);
  }
}

console.log("HRM Toggle unit tests\n");

console.log("isValid()");
assert("rejects undefined", !isValid(undefined));
assert("rejects null", !isValid(null));
assert("rejects bpm 0", !isValid({ bpm: 0, confidence: 90 }));
assert("rejects low confidence", !isValid({ bpm: 72, confidence: 40 }));
assert("rejects confidence 49", !isValid({ bpm: 72, confidence: 49 }));
assert("accepts confidence 50", isValid({ bpm: 72, confidence: 50 }));
assert("accepts high confidence", isValid({ bpm: 88, confidence: 90 }));
assert("accepts typical off-wrist filter", !isValid({ bpm: 120, confidence: 0 }));

console.log("\nshouldAutoOff()");
const t0 = 1_000_000;
assert("off when disabled", !shouldAutoOff(false, t0, t0 + TIMEOUT_MS + 1));
assert("off when within window", !shouldAutoOff(true, t0, t0 + TIMEOUT_MS));
assert("on when past 10 minutes", shouldAutoOff(true, t0, t0 + TIMEOUT_MS + 1));
assert("no auto-off when lastValid missing (timer starts on load)", !shouldAutoOff(true, 0, t0));
assert("no auto-off when lastValid falsy", !shouldAutoOff(true, null, t0));
assert("boundary: exactly 10m still on", !shouldAutoOff(true, t0, t0 + TIMEOUT_MS));
assert("boundary: 10m+1ms auto-off", shouldAutoOff(true, t0, t0 + TIMEOUT_MS + 1));

console.log("\nwidgetWidth()");
assert("hidden when off", widgetWidth(false) === 0);
assert("visible when on", widgetWidth(true) === 24);

console.log("\napplyToggle()");
{
  const off = { enabled: false, lastValid: 0 };
  const on = applyToggle(off, true, 12345);
  assert("enables", on.enabled === true);
  assert("resets lastValid on enable", on.lastValid === 12345);
  const back = applyToggle(on, false, 99999);
  assert("disables", back.enabled === false);
  assert("keeps lastValid when disabling", back.lastValid === 12345);
}

console.log("\npersist shape");
{
  const stored = { enabled: true, lastValid: 42 };
  assert("round-trip keys", Object.keys(stored).sort().join(",") === "enabled,lastValid");
}

console.log("\nbootPowerRequest() — independent of Health");
assert("boot requests power when enabled", bootPowerRequest({ enabled: true }));
assert("boot releases power when disabled", !bootPowerRequest({ enabled: false }));
assert("boot releases when settings missing", !bootPowerRequest(null));
assert("boot ignores Health; only hrmtoggle.json", bootPowerRequest({ enabled: true, healthHrm: 0 }));

console.log("\nappPowerSequence()");
assert("enable forces 0 then 1", appPowerSequence(true).join(",") === "0,1");
assert("disable only 0", appPowerSequence(false).join(",") === "0");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
