# HRM Toggle

A simple ON/OFF control for the Bangle.js 2 heart rate monitor. It runs **independently of the Health app** — you do not need Health's "HRM Interval" for continuous readings.

## App

Open **HRM Toggle** from the launcher. Tap the large ON/OFF control to enable or disable continuous heart rate monitoring.

## Widget

When ON, a small BPM widget appears in the top-left widget bar, positioned next to the steps/pedometer widget (`area: "tl"`, `sortorder: 1`).

When OFF, the widget takes no space (width 0) and HRM power requested by this app is released (`Bangle.setHRMPower(0, "hrmtoggle")`).

## Power management

On every app/clock load, `hrmtoggle.boot.js` re-reads `hrmtoggle.json` and re-asserts `Bangle.setHRMPower(..., "hrmtoggle")`. That is required because a full `load()` clears `Bangle._PWR` (where power requests live). The app and widget also claim/release power when you toggle.

## Auto-off

If there is no valid heart rate reading (BPM with confidence ≥ 50%) for more than 10 minutes — for example when the watch is off-wrist — HRM Toggle turns itself OFF, hides the widget, and saves that state.

Enabled state and the last valid reading timestamp are stored in `hrmtoggle.json` so the timeout still works after switching between apps/clocks (Bangle.js reloads JavaScript on each app change).
