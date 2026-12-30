const storage = require("Storage");
const dataFile = "quicktimer.json";
const maxHistory = 30;
let history = storage.readJSON(dataFile, 1);
if (typeof history === "number") history = [history];
if (!Array.isArray(history)) history = [];
let lastDuration = history.length ? history[history.length - 1] : 0;
// last page (null) shows the history of run timers instead of buttons
const pages = [[1, 2, 3, "nxt"], [5, 10, 21, 30], null];
let page = 0;
let cancelTimeout;

let endTime = 0;
let finished = false;
let runningHistoryEntry;
let timerInterval;
let finishTimeout;
let lastTick;
let alertTimeouts = [];

function draw() {
  const R = Bangle.appRect;
  const width = R.w;
  const height = R.h;
  const margin = 8;
  const gap = 6;
  const buttonTop = Math.floor(height * 0.48);
  const buttonWidth = Math.floor((width - margin * 2 - gap) / 2);
  const buttonHeight = Math.floor((height - buttonTop - margin - gap) / 2);

  g.reset().clearRect(R);
  g.setColor(g.theme.fg);
  g.setFontAlign(0, 0);
  g.setFont("6x8", 2);
  g.drawString(lastDuration ? `Last: ${lastDuration} min` : "Last: none", R.x + width / 2, R.y + 16);

  if (endTime) {
    const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    g.setFont("Vector", 40);
    const timerText = `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
    const timerX = R.x + width / 2;
    const timerY = R.y + height * 0.33;
    const timerWidth = g.stringWidth(timerText);
    g.drawString(timerText, timerX, timerY);
    g.setFont("6x8");
    g.setFontAlign(-1, 0);
    g.drawString(`/${lastDuration}`, timerX + timerWidth / 2 + 2, timerY);
    g.setFontAlign(0, 0);
  } else {
    if (finished) {
      g.setFont("6x8", 2);
      g.drawString("Time's up!", R.x + width / 2, R.y + height * 0.33);
    }
  }

  g.setFont("6x8", 2);
  if (!pages[page]) {
    g.setFontAlign(-1, -1);
    g.drawString(g.wrapString(history.join(",") || "No history", width - margin * 2).join("\n"), R.x + margin, R.y + buttonTop);
    return;
  }
  for (let i = 0; i < 4; i++) {
    const x = R.x + margin + (i % 2) * (buttonWidth + gap);
    const y = R.y + buttonTop + Math.floor(i / 2) * (buttonHeight + gap);
    g.drawRect(x, y, x + buttonWidth, y + buttonHeight);
    const duration = pages[page][i];
    g.drawString(duration === "nxt" ? duration : `${duration} m`, x + buttonWidth / 2, y + buttonHeight / 2);
  }
}

function clearAlert() {
  alertTimeouts.forEach(clearTimeout);
  alertTimeouts = [];
}

function alert() {
  Bangle.buzz(825);
  for (let i = 1; i < 5; i++) {
    alertTimeouts.push(setTimeout(() => Bangle.buzz(825), i * 1000));
  }
}

function stopTimers() {
  if (timerInterval !== undefined) clearInterval(timerInterval);
  if (finishTimeout !== undefined) clearTimeout(finishTimeout);
  if (cancelTimeout !== undefined) clearTimeout(cancelTimeout);
  timerInterval = finishTimeout = cancelTimeout = undefined;
}

function finishTimer() {
  if (!endTime) return;
  endTime = 0;
  stopTimers();
  finished = true;
  alert();
  history.push(runningHistoryEntry);
  if (history.length > maxHistory) history.shift();
  draw();
  storage.writeJSON(dataFile, history);
}

function updateTimer() {
  if (!endTime) return;
  lastTick = Date.now();
  if (lastTick >= endTime) finishTimer();
  else draw();
}

function scheduleFinish() {
  const remaining = endTime - Date.now();
  if (remaining > 0) {
    finishTimeout = setTimeout(scheduleFinish, Math.max(1, Math.ceil(remaining)));
  } else {
    finishTimer();
  }
}

function scheduleTimer() {
  lastTick = Date.now();
  timerInterval = setInterval(updateTimer, 1000);
  scheduleFinish();
  draw();
}

// User input still reaches the app if the countdown callbacks stop.
function checkTimer() {
  if (!endTime) return;
  const now = Date.now();
  if (now >= endTime) {
    finishTimer();
  } else if (now - lastTick > 2000) {
    stopTimers();
    scheduleTimer();
  }
}

function startTimer(minutes, historyEntry) {
  stopTimers();
  clearAlert();
  lastDuration = minutes;
  runningHistoryEntry = historyEntry === undefined ? minutes : historyEntry;
  endTime = Date.now() + minutes * 60000;
  finished = false;
  scheduleTimer();
}

function cancelTimer() {
  stopTimers();
  clearAlert();
  endTime = 0;
  finished = false;
  Bangle.buzz(100);
  draw();
}

function onDrag(e) {
  checkTimer();
  const R = Bangle.appRect;
  if (e.b && !cancelTimeout) {
    if (endTime && e.y < R.y + Math.floor(R.h * 0.48)) {
      cancelTimeout = setTimeout(() => { cancelTimeout = undefined; cancelTimer(); }, 1500);
    }
  } else if (!e.b && cancelTimeout) {
    clearTimeout(cancelTimeout);
    cancelTimeout = undefined;
  }
}

function onButton() {
  checkTimer();
  page = (page + 1) % pages.length;
  draw();
}

function onTouch(_button, point) {
  checkTimer();
  const R = Bangle.appRect;
  const width = R.w;
  const height = R.h;
  const margin = 8;
  const gap = 6;
  const buttonTop = Math.floor(height * 0.48);
  const buttonWidth = Math.floor((width - margin * 2 - gap) / 2);
  const buttonHeight = Math.floor((height - buttonTop - margin - gap) / 2);

  if (!pages[page] || point.y < R.y + buttonTop) return;
  const column = Math.floor((point.x - R.x - margin) / (buttonWidth + gap));
  const row = Math.floor((point.y - R.y - buttonTop) / (buttonHeight + gap));
  if (column < 0 || column > 1 || row < 0 || row > 1) return;

  const x = R.x + margin + column * (buttonWidth + gap);
  const y = R.y + buttonTop + row * (buttonHeight + gap);
  if (point.x > x + buttonWidth || point.y > y + buttonHeight) return;
  const duration = pages[page][row * 2 + column];
  if (duration === "nxt") startTimer(2, "|");
  else startTimer(duration);
}

Bangle.loadWidgets();
Bangle.drawWidgets();
Bangle.setUI({mode: "custom", touch: onTouch, drag: onDrag, btn: onButton});
draw();
