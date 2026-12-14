import test from 'node:test';
import assert from 'node:assert/strict';
import { attachHoldSelection } from '../src/shared/ui/holdSelection.js';

class Events {
  listeners = new Map();
  addEventListener(name, fn) { const set = this.listeners.get(name) || new Set(); set.add(fn); this.listeners.set(name, set); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  emit(name, value = {}) { const event = { cancelable: true, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...value }; for (const fn of [...(this.listeners.get(name) || [])]) fn(event); return event; }
  count() { return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0); }
}
class Element extends Events {
  constructor(tag = 'div', attrs = {}, parent = null) { super(); this.tag = tag; this.attrs = attrs; this.parent = parent; this.style = {}; const names = new Set(); this.classList = { add: value => names.add(value), remove: value => names.delete(value), contains: value => names.has(value) }; }
  get parentElement() { return this.parent; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  contains(node) { return node === this || !!node?.parent && this.contains(node.parent); }
  closest(query) { const match = query.split(',').some(part => { part = part.trim(); if (part.startsWith('.')) return this.classList.contains(part.slice(1)); if (part.startsWith('[')) { const [key, value] = part.slice(1, -1).split('='); return value ? this.attrs[key] === value.replaceAll('"', '') : key in this.attrs; } return part === this.tag; }); return match ? this : this.parent?.closest(query); }
}
function fixture(selected = false, grid = false, single = null) {
  const win = new Events(), doc = new Events(), body = new Element(), root = new Element('div', {}, body);
  const a = new Element('button', { 'data-pick': 'a' }, root), b = new Element('button', { 'data-pick': 'b' }, root), tab = new Element('button', { 'data-tab': 'B' }, body);
  const mark = new Element('span', {}, a); mark.classList.add('tm-selmark');
  let seq = 0, removed = 0, ghostCount = 0;
  const timers = new Map(), intervals = new Map(), calls = { entered: [], paint: [], dropped: [], reordered: [], gesture: [], dragging: [] };
  Object.assign(win, { setTimeout(fn) { const id = ++seq; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); }, setInterval(fn) { const id = ++seq; intervals.set(id, fn); return id; }, clearInterval(id) { intervals.delete(id); }, navigator: {} });
  Object.assign(doc, { defaultView: win, body, hidden: false, elementFromPoint: (x, y) => x > 200 ? tab : y > 50 ? b : a, querySelector: () => null, querySelectorAll: () => [a, b, tab].filter(el => el.classList.contains('tm-drop')) });
  root.ownerDocument = doc;
  root.querySelectorAll = () => [a,b].filter(row => root.contains(row));
  const stateRef = { current: { selecting: selected, sel: selected ? ['a'] : [], sortManual: true } };
  const actionsRef = { current: {
    label: id => id, enter(id) { calls.entered.push(id); stateRef.current.selecting = true; stateRef.current.sel = [id]; },
    paint(id, add) { calls.paint.push([id, add]); const prev = stateRef.current.sel; stateRef.current.sel = add ? [...new Set([...prev, id])] : prev.filter(x => x !== id); },
    dropTab: (ids, dest) => calls.dropped.push([ids, dest]), reorder: (...args) => calls.reordered.push(args),
  } };
  if (grid) actionsRef.current.dropRow = (...args) => calls.dropped.push(args);
  const host = single ? a : root;
  host.ownerDocument = doc;
  const singleRow = single && { onOverRef: { current: id => calls.reordered.push(id) }, ...single };
  const dispose = attachHoldSelection({ root: host, attr: 'data-pick', tabAttr: 'data-tab', stateRef, actionsRef,
    singleRow, isHaptics: () => !!single?.haptics,
    makeGhost: () => { ghostCount++; return { style: {}, remove() { removed++; } }; },
    onGesture: value => calls.gesture.push(value), onDragging: value => calls.dragging.push(value),
  });
  const touch = (x = 10, y = 10, identifier = 1) => ({ clientX: x, clientY: y, identifier });
  return { win, doc, body, root, a, b, tab, mark, calls, stateRef, dispose, timers, intervals, touch, counts: () => ({ ghostCount, removed }),
    hold(target = a) { host.emit('touchstart', { target, touches: [touch()] }); for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } },
    move(x, y) { return win.emit('touchmove', { touches: [touch(x, y)] }); },
    end(x, y) { return win.emit('touchend', { changedTouches: [touch(x, y)] }); },
  };
}

test('a stationary long press enters selection without a floating copy; sweep adds notes', () => {
  const f = fixture(); f.hold();
  assert.deepEqual(f.calls.entered, ['a']); assert.equal(f.counts().ghostCount, 0);
  assert.equal(f.move(10, 80).defaultPrevented, true); assert.deepEqual(f.stateRef.current.sel, ['a', 'b']);
  f.end(); assert.equal(f.body.classList.contains('tm-nosel'), false); assert.deepEqual(f.calls.gesture, [true, false]);
  assert.equal(f.root.emit('click', { target: f.b }).defaultPrevented, false, 'another note can be selected immediately');
  assert.equal(f.root.emit('click', { target: f.a }).defaultPrevented, true, 'synthetic click must not undo the hold');
  f.dispose();
});

test('selected note lifts only after movement; window release cleans up even when touched row was replaced', () => {
  const f = fixture(true); f.hold(); assert.equal(f.counts().ghostCount, 0);
  f.move(240, 10); assert.equal(f.counts().ghostCount, 1); f.a.parent = null;
  f.root.querySelectorAll = () => [new Element('button', { 'data-pick':'a' }, f.root), f.b];
  f.end(240,10); assert.deepEqual(f.calls.dropped, [[['a'], 'B']]); assert.equal(f.counts().removed, 1); assert.equal(f.win.count(), 0);
  f.end(); assert.equal(f.calls.dropped.length, 1); f.dispose();
});

for (const signal of ['touchcancel', 'pointercancel', 'blur', 'pagehide', 'visibilitychange', 'Escape']) {
  test(signal + ' clears the ghost and never commits the hovered destination', () => {
    const f = fixture(true); f.hold(); f.move(240, 10);
    if (signal === 'visibilitychange') { f.doc.hidden = true; f.doc.emit(signal); }
    else if (signal === 'Escape') f.win.emit('keydown', { key: 'Escape' });
    else f.win.emit(signal);
    assert.equal(f.counts().removed, 1); assert.deepEqual(f.calls.dropped, []); assert.equal(f.win.count(), 0); assert.equal(f.body.classList.contains('tm-nosel'), false);
    f.dispose();
  });
}

test('unmount cancels a pending hold and cannot arm a detached note later', () => {
  const f = fixture(); f.root.emit('touchstart', { target: f.a, touches: [f.touch()] });
  assert.equal(f.timers.size, 1); f.dispose(); assert.equal(f.timers.size, 0); assert.equal(f.win.count(), 0); assert.equal(f.root.count(), 0); assert.deepEqual(f.calls.entered, []);
});

test('unmount removes an active ghost and returns the host gesture state', () => {
  const f = fixture(true); f.hold(); f.move(30, 20); f.dispose();
  assert.equal(f.counts().removed, 1); assert.deepEqual(f.calls.gesture, [true, false]); assert.equal(f.root.count(), 0);
});

test('scroll before hold does not select or prevent native scrolling', () => {
  const f = fixture(); f.root.emit('touchstart', { target: f.a, touches: [f.touch()] });
  assert.equal(f.move(10, 40).defaultPrevented, false); assert.equal(f.timers.size, 0); assert.deepEqual(f.calls.entered, []); f.dispose();
});

test('selection marks paint once and suppress only the resulting click', () => {
  const f = fixture(true); f.root.emit('touchstart', { target: f.mark, touches: [f.touch()] }); f.move(10, 80); f.end();
  assert.deepEqual(f.calls.paint, [['a', false], ['b', false]]);
  assert.equal(f.root.emit('click', { target: f.a }).defaultPrevented, true); assert.equal(f.root.emit('click', { target: f.a }).defaultPrevented, false); f.dispose();
});

test('unrelated touch end does not finish the selected finger; a second finger cancels safely', () => {
  const f = fixture(true); f.hold(); f.move(240, 10);
  f.win.emit('touchend', { changedTouches: [f.touch(10, 10, 2)] }); assert.equal(f.counts().removed, 0);
  f.win.emit('touchmove', { touches: [f.touch(), f.touch(20, 20, 2)] }); assert.equal(f.counts().removed, 1); assert.deepEqual(f.calls.dropped, []); f.dispose();
});

test('mouse release outside the window is recovered when the next move has no pressed button', () => {
  const f = fixture(); f.root.emit('mousedown', { target: f.a, button: 0, buttons: 1, clientX: 10, clientY: 10 });
  f.win.emit('mousemove', { buttons: 1, clientX: 240, clientY: 10 }); assert.equal(f.counts().ghostCount, 1);
  f.win.emit('mousemove', { buttons: 0, clientX: 240, clientY: 10 }); assert.equal(f.counts().removed, 1); assert.deepEqual(f.calls.dropped, []); f.dispose();
});

test('editing controls never arm a row gesture', () => {
  const f = fixture(), editor = new Element('div', { contenteditable: 'true' }, f.a);
  f.root.emit('touchstart', { target: editor, touches: [f.touch()] }); assert.equal(f.timers.size, 0); assert.equal(f.win.count(), 0); f.dispose();
});

test('a new physical tap of the same note is not swallowed when the browser emitted no synthetic click', () => {
  const f = fixture(); f.hold(); f.end();
  f.root.emit('touchstart', { target: f.a, touches: [f.touch()] }); f.end();
  assert.equal(f.root.emit('click', { target: f.a }).defaultPrevented, false); f.dispose();
});

test('a held gallery thumbnail commits once on release, without entering note selection', () => {
  const f = fixture(false, true);
  f.hold();
  assert.deepEqual(f.calls.entered, []);
  assert.deepEqual(f.calls.dragging, ['a']);
  assert.equal(f.move(10, 80).defaultPrevented, true);
  assert.equal(f.b.classList.contains('tm-drop'), true);
  assert.deepEqual(f.calls.dropped, []);
  f.win.emit('touchend', { changedTouches: [f.touch(10, 80)] });
  assert.deepEqual(f.calls.dropped, [['a', 'b']]);
  assert.equal(f.b.classList.contains('tm-drop'), false);
  assert.equal(f.root.emit('click', { target: f.b, detail: 0 }).defaultPrevented, false);
  assert.equal(f.root.emit('click', { target: f.root }).defaultPrevented, true);
  f.dispose();
});

test('cancel or release outside the image grid leaves its original order intact', () => {
  const f = fixture(false, true);
  f.hold(); f.move(10, 80); f.win.emit('blur');
  f.hold(); f.move(10, 80);
  f.win.emit('touchend', { changedTouches: [f.touch(250, 10)] });
  assert.deepEqual(f.calls.dropped, []);
  assert.equal(f.b.classList.contains('tm-drop'), false);
  f.dispose();
});

test('manual row preview remains temporary until the actual release; release commits just once', () => {
  const f = fixture(true);
  f.hold(); f.move(10,80); f.move(10,90);
  assert.deepEqual(f.calls.reordered, []);
  assert.equal(f.b.classList.contains('tm-drop'), true);
  f.end(10,90); f.end(10,90);
  assert.deepEqual(f.calls.reordered, [['a','b']]);
  assert.equal(f.b.classList.contains('tm-drop'), false);
  assert.deepEqual(f.calls.dropped, []);
  f.dispose();
});

test('hovered rows are not reordered by interrupted gestures', () => {
  for (const signal of ['touchcancel','pointercancel','blur','pagehide','visibilitychange','Escape','dispose','second touch']) {
    const f = fixture(true);
    f.hold(); f.move(10,80);
    if (signal === 'visibilitychange') { f.doc.hidden = true; f.doc.emit(signal); }
    else if (signal === 'Escape') f.win.emit('keydown', { key:'Escape' });
    else if (signal === 'second touch') f.win.emit('touchstart', { touches:[f.touch(), f.touch(40,40,2)] });
    else if (signal === 'dispose') f.dispose();
    else f.win.emit(signal);
    f.end(10,80);
    assert.deepEqual(f.calls.reordered, [], signal);
    assert.deepEqual(f.calls.dropped, [], signal);
    assert.equal(f.b.classList.contains('tm-drop'), false, signal);
    assert.equal(f.win.count(),0,signal);
    assert.deepEqual(f.counts(),{ghostCount:1,removed:1},signal);
    f.dispose();
  }
});

test('releasing over a tag or moving back to the original row never commits an intermediate reorder', () => {
  const f = fixture(true);
  f.hold(); f.move(10,80); f.end(240,10);
  assert.deepEqual(f.calls.dropped, [[['a'],'B']]);
  f.hold(); f.move(240,10); f.end(10,10);
  f.hold(); f.move(10,80); f.doc.elementFromPoint = () => null; f.end(10,110);
  assert.deepEqual(f.calls.reordered, []);
  assert.equal(f.calls.dropped.length,1);
  f.dispose();
});

test('tiny movement, sorting changes and removed tiles cannot save a row order', () => {
  const f = fixture(true);
  f.hold(); f.move(14,15); f.end(10,80);
  assert.equal(f.counts().ghostCount,0);
  f.hold(); f.move(10,80); f.stateRef.current.sortManual = false; f.end(10,80);
  f.stateRef.current.sortManual = true;
  f.hold(); f.move(10,80); f.b.parent = null; f.end(10,80);
  f.b.parent = f.root;
  f.hold(); f.move(10,80); f.a.parent = null; f.end(10,80);
  assert.deepEqual(f.calls.reordered, []);
  assert.deepEqual(f.calls.dropped, []);
  f.dispose();
});

test('a multi-selection can move to a tab without reordering a single row', () => {
  const f = fixture(true);
  f.stateRef.current.sel = ['a','b'];
  f.hold(); f.move(10,80); f.end(10,80);
  f.hold(); f.move(240,10); f.end(240,10);
  assert.deepEqual(f.calls.reordered, []);
  assert.deepEqual(f.calls.dropped, [[['a','b'],'B']]);
  f.dispose();
});

test('one frame at a time scrolls the actual list and cancellation stops scrolling', () => {
  const f = fixture(true), frames = new Map();
  let id = 0;
  Object.assign(f.win, {
    innerHeight:200, getComputedStyle:() => ({overflowY:'auto'}),
    requestAnimationFrame(fn) { frames.set(++id,fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  });
  Object.assign(f.root, {
    scrollHeight:460, clientHeight:180, scrollTop:0,
    getBoundingClientRect:()=>({left:0,top:10,right:200,bottom:190}),
  });
  f.hold(); f.move(10,15); f.move(10,180); f.move(10,183);
  assert.equal(frames.size,1);
  const draw = frames.get(id); frames.delete(id); draw(100);
  assert.ok(f.root.scrollTop>0);
  assert.equal(frames.size,1);
  assert.deepEqual(f.calls.reordered,[]);
  f.win.emit('touchcancel'); assert.equal(frames.size,0);
  assert.equal(f.win.count(),0);
  f.hold(); f.move(10,185); f.end(10,185);
  assert.equal(frames.size,0);
  assert.deepEqual(f.calls.reordered,[['a','b']]);
  f.dispose();
});

test('mouse drags commit only when the primary button is released', () => {
  const f = fixture();
  f.root.emit('mousedown', { target: f.a, button: 0, buttons: 1, clientX: 10, clientY: 10 });
  f.win.emit('mousemove', { buttons: 1, clientX: 10, clientY: 80 });
  f.win.emit('mouseup', { button: 2, clientX: 10, clientY: 80 });
  assert.deepEqual(f.calls.reordered, []);
  f.win.emit('mouseup', { button: 0, clientX: 10, clientY: 85 });
  assert.deepEqual(f.calls.reordered, [['a', 'b']]);
  assert.equal(f.win.count(), 0);
  f.dispose();
});

test('standalone rows preserve desktop drag and commit only once at touch release', () => {
  const f = fixture(false, false, { allowSelf: true, haptics: true });
  let vibrations = 0;
  f.win.navigator.vibrate = () => vibrations++;
  f.a.emit('mousedown', { target: f.a, button: 0, clientX: 10, clientY: 10 });
  assert.equal(f.a.emit('dragstart', { target: f.a }).defaultPrevented, false);
  assert.equal(f.win.count(), 0);
  assert.equal(f.timers.size, 0);
  f.hold();
  assert.equal(vibrations, 1);
  assert.equal(f.a.emit('dragstart', { target: f.a }).defaultPrevented, true);
  f.move(10, 80); f.move(10, 90);
  assert.equal(f.b.classList.contains('tm-drop'), true);
  assert.deepEqual(f.calls.reordered, []);
  f.end(10, 90); f.end(10, 90);
  assert.deepEqual(f.calls.reordered, ['b']);
  assert.deepEqual(f.calls.gesture, [true, false]);
  assert.deepEqual(f.calls.dragging, ['a', null]);
  assert.equal(f.a.emit('click', { target: f.a, detail: 1 }).defaultPrevented, true);
  assert.equal(f.win.count(), 0);
  assert.equal(f.doc.count(), 0);
  f.dispose();
});

test('disabled rows, nested controls and buttons without allowSelf never claim a gesture', () => {
  const disabledRef = { current: false };
  const f = fixture(false, false, { disabledRef });
  f.hold();
  f.a.tag = 'div';
  for (const tag of ['button', 'a', 'input', 'textarea', 'select']) f.hold(new Element(tag, {}, f.a));
  disabledRef.current = true;
  f.hold();
  assert.equal(f.win.count(), 0);
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.calls.gesture, []);
  disabledRef.current = false;
  let vibrations = 0;
  f.win.navigator.vibrate = () => vibrations++;
  f.hold(new Element('button', { 'data-pickmain': '' }, f.a));
  f.move(10, 80); f.end(10, 80);
  assert.equal(vibrations, 0);
  assert.deepEqual(f.calls.reordered, ['b']);
  f.dispose();
});

test('standalone gestures ignore cancellations, disabled destinations and rows outside this group', () => {
  const disabledRef = { current: false };
  const f = fixture(false, false, { allowSelf: true, disabledRef });
  for (const signal of ['touchcancel', 'pointercancel', 'blur', 'Escape', 'disabled', 'unmount']) {
    f.hold(); f.move(10, 80);
    if (signal === 'disabled') disabledRef.current = true;
    else if (signal === 'Escape') f.win.emit('keydown', { key: 'Escape' });
    else if (signal === 'unmount') f.a.isConnected = false;
    else f.win.emit(signal);
    f.end(10, 80);
    disabledRef.current = false;
    f.a.isConnected = true;
    assert.equal(f.win.count(), 0);
    assert.equal(f.b.classList.contains('tm-drop'), false);
  }
  f.b.attrs.draggable = 'false';
  f.hold(); f.move(10, 80); f.end(10, 80);
  delete f.b.attrs.draggable;
  f.b.parent = f.body;
  f.hold(); f.move(10, 80); f.end(10, 80);
  assert.deepEqual(f.calls.reordered, []);
  f.dispose();
});
