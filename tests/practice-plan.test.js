import test from "node:test";
import assert from "node:assert/strict";
import { beginPlanGesture, planChange } from "../src/shared/product/practicePlan.js";

test("plan moves and extensions protect entire blocks and reject overflow past midnight", () => {
  const a = Object.freeze({text:"A", span:2, done:true, src:"test", gid:"1"});
  const b = Object.freeze({text:"B", span:3});
  const sched = Object.freeze({"8:00":a, "11:00":b});
  const change = data => planChange(sched, {hour:"8:00", ...data});
  for (const to of ["10:00","11:00","13:00"]) {
    assert.equal(change({to}).error, "busy");
    assert.equal(change({to}).sched, undefined);
  }
  assert.equal(change({span:4}).error,"busy");
  assert.equal(change({span:3}).sched["8:00"].span,3);
  assert.equal(change({to:"23:00"}).error,"day");
  assert.equal(change({to:"22:00"}).sched["22:00"].span,2);
  assert.deepEqual(change({to:"9:00"}).sched, {"9:00":a, "11:00":b});
  assert.deepEqual(sched, {"8:00":a, "11:00":b});
});

test("plan preserves exact calendar minutes and checks conflicts at row and interval boundaries", () => {
  const hour = "8:00";
  const a = {text:"A", span:1, calHour:hour, calTime:"08:30", calMinutes:45};
  const b = {text:"B", span:1, calHour:"9:00", calTime:"09:00", calMinutes:15};
  const taken = {[hour]:a, "9:00":b};
  assert.equal(planChange(taken,{hour,to:"9:00"}).error,"busy");
  const moved = planChange(taken,{hour,to:"10:00"}).sched;
  assert.deepEqual(moved["10:00"],{...a,calHour:"10:00",calTime:"10:30"});
  assert.equal(planChange(moved,{hour:"10:00",span:2}).sched["10:00"].calMinutes,105);
  assert.equal(planChange(taken,{hour,to:"23:00"}).error,"day");
  assert.equal(planChange(taken,{hour,to:"11:00"},[{time:"12:14",endTime:"12:50"}]).error,"busy");
  assert.equal(planChange(taken,{hour,to:"11:00"},[{time:"12:15",endTime:"12:50"}]).sched["11:00"].calMinutes,45);
});

test("a stale gesture cannot replace a fresh task at either end", () => {
  const hour = "8:00", to = "9:00", expected = {text:"A"};
  const request = {hour,to,expected};
  assert.equal(planChange({[hour]:expected,[to]:{text:"B"}}, request).error,"busy");
  assert.equal(planChange({[hour]:{text:"C"}}, request).error,"changed");
  assert.equal(planChange({}, request).error,"changed");
  const next = planChange({[hour]:{...expected,done:true},[to]:{text:"",calHour:to,calTime:"09:15"}}, request).sched;
  assert.deepEqual(next[to],{text:"A",span:1,done:true});
});

function gesture(immediate=false) {
  const listeners = new Map(), calls = [];
  let delayed;
  const target = {
    addEventListener(type, cb) { listeners.set(type,cb); },
    removeEventListener(type, cb) { if (listeners.get(type) === cb) listeners.delete(type); },
    setTimeout(cb) { delayed = cb; return 3; },
    clearTimeout(id) { if (id === 3) delayed = null; },
  };
  const doc = {...target,defaultView:target};
  const touch = {identifier:1,clientX:12,clientY:45};
  const release = beginPlanGesture({currentTarget:{ownerDocument:doc},touches:[touch]}, {
    immediate,
    onStart:()=>calls.push("lift"),
    onMove:()=>calls.push("drag"),
    onFinish:()=>calls.push("commit"),
    onCancel:()=>calls.push("cancel"),
  });
  const emit = (type,event={}) => listeners.get(type)?.(event);
  return {emit,release,doc,touch,calls,listeners,lift:()=>delayed?.()};
}

test("plan gestures release all listeners on cancellation before and after the long press", () => {
  for (const event of ["touchcancel","pointercancel","blur","pagehide","keydown","visibilitychange","touchstart"]) {
    for (const active of [false,true]) {
      const probe = gesture();
      if (active) probe.lift();
      probe.doc.hidden = true;
      probe.emit(event,{key:"Escape",touches:[probe.touch,probe.touch],preventDefault(){}});
      probe.lift();
      probe.emit("touchend");
      assert.deepEqual(probe.calls, active ? ["lift","cancel"] : []);
      assert.equal(probe.listeners.size,0);
    }
  }
});

test("scroll or unmount before lift cannot start a drag; release commits only once", () => {
  const pending = gesture();
  pending.emit("touchmove",{touches:[{...pending.touch,clientX:28}]});
  pending.lift();
  assert.deepEqual(pending.calls,[]);
  assert.equal(pending.listeners.size,0);
  const leaving = gesture();
  leaving.release();
  leaving.lift();
  assert.deepEqual(leaving.calls,[]);
  assert.equal(leaving.listeners.size,0);
  const drag = gesture(true);
  drag.emit("touchmove",{touches:[{...drag.touch,clientY:95}]});
  let prevented = false;
  drag.emit("touchend",{changedTouches:[drag.touch],cancelable:true,preventDefault(){ prevented=true; }});
  drag.emit("mouseup");
  assert.equal(prevented,true);
  assert.deepEqual(drag.calls,["lift","drag","commit"]);
  assert.equal(drag.listeners.size,0);
});
