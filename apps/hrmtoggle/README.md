# HRM Toggle

A simple ON/OFF control for the Bangle.js 2 heart rate monitor.

## App

Open **HRM Toggle** from the launcher. Tap the large ON/OFF control to enable or disable continuous heart rate monitoring.

## Widget

When ON, a small BPM widget appears in the top-left widget bar, positioned next to the steps/pedometer widget (`area: "tl"`, `sortorder: 1`).

When OFF, the widget takes no space (width 0) and HRM power requested by this app is released.

## Auto-off

If there is no valid heart rate reading (BPM with confidence ≥ 50%) for more than 10 minutes — for example when the watch is off-wrist — HRM Toggle turns itself OFF, hides the widget, and saves that state.

Enabled state and the last valid reading timestamp are stored in `hrmtoggle.json` so the timeout still works after switching between apps/clocks (Bangle.js reloads JavaScript on each app change).
