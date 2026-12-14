// A plan row lives in a single hour slot. Calendar edits can additionally
// give it an exact start and duration. Protect both the slot and the interval.
const start = hour => parseInt(hour, 10) * 60;
const spanOf = row => Math.max(1, Math.min(24, Math.ceil(Number(row.span) || 1)));
const minutes = clock => start(clock) + Number(String(clock).split(":")[1]);
const occupied = row => !!String(row?.text || "").trim();
function interval(hour, row) {
  const exact = row.calHour === hour && /^\d{2}:[0-5]\d$/.test(row.calTime || "") &&
    start(row.calTime) === start(hour) && Math.ceil(row.calMinutes / 60) === spanOf(row);
  return {
    at: start(hour) + (exact ? Number(row.calTime.slice(3)) : 0),
    duration: exact ? Number(row.calMinutes) : spanOf(row) * 60,
    exact,
  };
}

// A move and a resize share the same check, both for the preview and against
// the latest day in the functional update. Never mutate the input on failure.
export function planChange(sched, {hour, to = hour, span, expected}, events = []) {
  const row = sched?.[hour];
  if (!occupied(row) || (expected && (row.text !== expected.text || row.gid !== expected.gid || row.span !== expected.span || row.calTime !== expected.calTime || row.calMinutes !== expected.calMinutes))) return {error:"changed"};
  const old = interval(hour, row);
  const length = span ?? spanOf(row);
  if (to === hour && length === spanOf(row)) return {};
  const at = start(to) + old.at % 60;
  const duration = old.duration + (length - spanOf(row)) * 60;
  if (!Number.isInteger(length) || length < 1 || !(at >= 0 && at + duration <= 1440)) return {error:"day"};
  if (to !== hour || length > spanOf(row)) {
    for (const [other, value] of Object.entries(sched)) {
      if (other === hour || !occupied(value)) continue;
      const slot = interval(other, value);
      // A precise calendar entry can share an hour without overlapping in
      // minutes, but two plan rows cannot be saved under the same key.
      if (start(other) === start(to) || (slot.at < at + duration && at < slot.at + slot.duration)) {
        return {error:"busy", conflict:other};
      }
    }
    // Imported events are independent rows. When extending an existing plan,
    // check only the new interval so an older overlap can still be shortened.
    const changedFrom = to === hour ? at + old.duration : at;
    for (const event of events) {
      if (minutes(event.time) < at + duration && minutes(event.endTime) > changedFrom) {
        return {error:"busy", conflict:event.time};
      }
    }
  }
  const next = {...sched}, moved = {...row, span:length};
  if (old.exact) {
    moved.calHour = to;
    moved.calTime = String(Math.floor(at / 60)).padStart(2, "0") + ":" + row.calTime.slice(3);
    moved.calMinutes = duration;
  } else {
    delete moved.calTime; delete moved.calMinutes; delete moved.calHour;
  }
  delete next[hour];
  next[to] = moved;
  return {sched:next};
}

// Attach the release and cancellation handlers before the long-press delay.
// They stay with this one finger until the gesture is committed or discarded.
export function beginPlanGesture(event, {immediate, onStart, onMove, onFinish, onCancel}) {
  const doc = event.currentTarget.ownerDocument, win = doc.defaultView;
  const touch = !!event.touches;
  if (touch ? event.touches.length !== 1 : event.button !== 0) return null;
  const first = touch ? event.touches[0] : event;
  const x = first.clientX, y = first.clientY, id = first.identifier;
  const moveType = touch ? "touchmove" : "mousemove";
  const upType = touch ? "touchend" : "mouseup";
  let active = false, closed = false, timer;
  function clear() {
    closed = true;
    win.clearTimeout(timer);
    win.removeEventListener(moveType, move, true);
    win.removeEventListener(upType, up, true);
    win.removeEventListener("touchstart", extraTouch, true);
    win.removeEventListener("touchcancel", cancel, true);
    win.removeEventListener("pointercancel", cancel, true);
    win.removeEventListener("blur", cancel);
    win.removeEventListener("pagehide", cancel);
    win.removeEventListener("keydown", escape, true);
    doc.removeEventListener("visibilitychange", visibility);
  }
  function cancel() {
    if (closed) return;
    clear();
    if (active) onCancel();
  }
  function extraTouch(e) { if (e.touches.length > 1) cancel(); }
  function visibility() { if (doc.hidden) cancel(); }
  function escape(e) { if (e.key === "Escape") { if (active) e.preventDefault(); cancel(); } }
  function move(e) {
    const p = touch ? e.touches[0] : e;
    if (touch && (e.touches.length !== 1 || p.identifier !== id)) return cancel();
    if (!active) {
      if (Math.hypot(p.clientX - x, p.clientY - y) > 9) cancel();
      return;
    }
    if (e.cancelable) e.preventDefault();
    onMove(p.clientX, p.clientY);
  }
  function up(e) {
    if (touch && e.changedTouches?.length && !Array.from(e.changedTouches).some(p => p.identifier === id)) return cancel();
    clear();
    if (!active) return;
    // Do not let a touch resize generate a second synthetic mouse resize.
    if (touch && e.cancelable) e.preventDefault();
    onFinish();
  }
  function lift() {
    if (closed) return;
    if (touch) {
      win.removeEventListener(moveType, move, true);
      win.addEventListener(moveType, move, {capture:true, passive:false});
    }
    active = true;
    onStart();
  }
  win.addEventListener(moveType, move, {capture:true, passive:touch});
  win.addEventListener(upType, up, {capture:true, passive:false});
  win.addEventListener("touchstart", extraTouch, true);
  win.addEventListener("touchcancel", cancel, true);
  win.addEventListener("pointercancel", cancel, true);
  win.addEventListener("blur", cancel);
  win.addEventListener("pagehide", cancel);
  win.addEventListener("keydown", escape, true);
  doc.addEventListener("visibilitychange", visibility);
  if (immediate) lift();
  else timer = win.setTimeout(lift, 380);
  return clear;
}
