import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { centerDock, tmMotionMode, tmScrollBehavior } from '../src/shared/product/motion.js';
import { motionCss } from '../src/shared/ui/motionCss.js';

function preference(t, mode, reduce = false) {
  const prior = {window:globalThis.window, document:globalThis.document};
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  globalThis.window = { matchMedia: () => ({matches:reduce}) };
  globalThis.document = { documentElement: {getAttribute: key => key === 'data-tm-motion' ? mode : null} };
}

function dock() {
  const listeners = new Map(), calls = [];
  const el = { scrollWidth:1500, clientWidth:300, scrollLeft:500,
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name); },
    scrollTo(options) { calls.push(options); this.scrollLeft = options.left; },
  };
  return {el, listeners, calls, active:{current:false}, first:{current:true}};
}

test('motion defaults to full and explicit instant scroll takes priority', () => {
  assert.equal(tmMotionMode(), 'full');
  assert.equal(tmScrollBehavior(), 'smooth');
  assert.equal(tmScrollBehavior(false), 'auto');
});

for (const [mode, reduced, expected] of [['calm',false,'calm'], ['off',false,'off'], ['full',true,'off'], ['calm',true,'off']]) {
  test('dock and scrolling respect motion ' + mode + ' with OS reduce ' + reduced, t => {
    preference(t, mode, reduced);
    assert.equal(tmMotionMode(), expected);
    assert.equal(tmScrollBehavior(), 'auto');
    const {el, active, first, calls, listeners} = dock();
    centerDock(el, 5, 0, active, first);
    centerDock(el, 5, 3, active, first);
    assert.equal(el.scrollLeft, 700);
    assert.equal(calls.length, 0);
    assert.equal(listeners.size, 0);
    assert.equal(active.current, false);
  });
}

test('repeated navigation, handoff to a finger and an interrupted dock release the lock', () => {
  const {el, active, first, calls, listeners} = dock();
  centerDock(el, 5, 1, active, first);
  assert.equal(calls.length, 0);
  const stop = centerDock(el, 5, 2, active, first);
  assert.deepEqual(calls, [{left:600, behavior:'smooth'}]);
  assert.equal(active.current, true);
  listeners.get('pointerdown')();
  assert.equal(active.current, false);
  assert.equal(listeners.size, 0);
  stop();
  centerDock(el, 5, 4, active, first);
  listeners.get('scrollend')();
  assert.equal(active.current, false);
  assert.equal(listeners.size, 0);
  const interrupt = centerDock(el, 5, 1, active, first);
  interrupt();
  centerDock(el, 5, -1, active, first);
  assert.equal(listeners.size, 0);
  assert.equal(active.current, false);
});

test('both shells share a single room entrance and respect quick taps and native pinch', () => {
  const app = readFileSync(new URL('../src/App.tsx',import.meta.url), 'utf8');
  assert.ok(app.includes('${motionCss}'));
  assert.doesNotMatch(app, /tm-page tm-reveal|@keyframes tmReveal|n - last < 320|maximum-scale=|minimum-scale=/);
  assert.doesNotMatch(motionCss, /animation-duration:\s*\.17s/);
  assert.match(motionCss, /prefers-reduced-motion: reduce/);
  assert.match(motionCss, /touch-action: manipulation/);
});
