import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const range = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)));
const engine = range('function useTmEngine(', 'const TmIcon =');
const cues = range('function tmSegCues(', 'const tmBuzz =');
const fmt = range('const tmFmt =', 'const tmFmtWords');
const shown = app.match(/const shown = isOpen [^;]+;/)[0];
const segment = dur => ({ k:dur == null ? 'open':'work', kind:'work', dur });

// Exercise the actual timer hook with explicit wall time. A late task must
// immediately catch up without replaying the intervening seconds.
function harness(segs) {
  let now = 100000, index, state, pending = null, forceCount = 0;
  let visibility, effect, cleanup, prev;
  const slots = [], calls = [], finishes = [];
  const compiled = { segs, planned:segs.reduce((n, s) => n + (s.dur || 0), 0), open:segs.some(s => s.dur == null) };
  const nothing = () => {};
  const deps = {
    useState(value) {
      const i = index++;
      if (!(i in slots)) slots[i] = value;
      return [slots[i], change => {
        if (i === 0) forceCount++;
        slots[i] = typeof change === 'function' ? change(slots[i]) : change;
      }];
    },
    React:{
      useRef(value) { const i = index++; return slots[i] ||= { current:value }; },
      useEffect(callback, [status]) { if (status !== prev) { prev=status; effect=callback; } },
    },
    Date:{now:()=>now}, tmBuzz:nothing,
    tmVoice:{set:nothing,stop:nothing},
    tmAudio:{unlock:nothing,set:nothing,go:nothing,tick:nothing,rest:nothing,finish:nothing,count:n=>calls.push(n)},
    setTimeout(fn,delay) { pending={fn,delay}; return pending; },
    clearTimeout(id) { if (id === pending) pending=null; },
    document:{
      visibilityState:'visible',
      addEventListener(_type,fn) { visibility=fn; },
      removeEventListener() { visibility=null; },
    },
  };
  const api = vm.runInNewContext(fmt + cues + engine +
    '\n({useTmEngine, display(eng) { const isOpen=eng.seg?.dur==null; ' + shown + ' return tmFmt(shown); }})', deps);
  function render() {
    index=0;
    state = api.useTmEngine(compiled, {}, result => finishes.push(result));
    if (effect) { cleanup?.(); cleanup=effect(); effect=null; }
    return api.display(state);
  }
  render(); state.start(); render();
  return {
    calls, finishes, render,
    advance(ms, visible=false) {
      now+=ms;
      if (visible) visibility();
      else { const {fn}=pending; pending=null; fn(); }
      return render();
    },
    act(cmd) { state[cmd](); return render(); },
    delay:()=>pending?.delay, frames:()=>forceCount, close:()=>cleanup?.(),
  };
}

test('countdown agrees with cues and never shows zero early', () => {
  const h=harness([segment(10)]);
  assert.equal(h.render(),'0:10');
  assert.equal(h.advance(7205),'0:03');
  assert.equal(h.delay(),795);
  assert.equal(h.advance(1000),'0:02');
  assert.equal(h.advance(1000),'0:01');
  assert.equal(h.advance(794,true),'0:01');
  assert.equal(h.delay(),1);
  assert.deepEqual(h.calls,[3,2,1]);
  h.advance(1);
  assert.equal(h.finishes.length,1);
  assert.equal(h.delay(),undefined);
});

test('stopwatch is scheduled by second and a seek or restart realigns its next wakeup', () => {
  const h=harness([segment(null),segment(10)]);
  const start=h.frames();
  assert.equal(h.advance(999,true),'0:00');
  assert.equal(h.frames(),start);
  assert.equal(h.delay(),1);
  assert.equal(h.advance(1),'0:01');
  assert.equal(h.advance(421,true),'0:01');
  assert.equal(h.delay(),579);
  assert.equal(h.act('next'),'0:10');
  assert.equal(h.delay(),1000);
  assert.equal(h.advance(2100),'0:08');
  assert.equal(h.act('restart'),'0:00');
  assert.equal(h.delay(),1000);
  h.act('pause');
  assert.equal(h.delay(),undefined);
  h.act('resume');
  assert.equal(h.advance(1000),'0:01');
  h.close();
  assert.equal(h.delay(),undefined);
});

test('a late timer resumes in the correct segment and completes only once', () => {
  const h=harness([segment(10),segment(5),segment(10)]);
  assert.equal(h.advance(22250,true),'0:03');
  assert.deepEqual(h.calls,[3]);
  assert.equal(h.delay(),750);
  h.advance(3000,true);
  assert.equal(h.finishes.length,1);
  assert.equal(h.delay(),undefined);
});
