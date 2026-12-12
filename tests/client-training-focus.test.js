import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { clientTrainingFocus } from "../src/clientTrainingFocus.js";
import { calendarDays, clientSchedule, recordForPlanSession } from "../src/training/clientSchedule.js";

const today = "2026-12-12";
const record = (slot, date, state = "running") => ({ id: "r" + slot, planId: "p", planSessionId: slot, templateId: "a", date, state });
const slot = (id, date = "", templateId = "a") => ({ id, date, templateId });
const delivery = slots => ({
  plans: [{ id: "p", cz: "Síla", en: "Strength", sessions: slots }],
  templates: [{ id: "a", cz: "Den A", en: "Day A", blocks: [] }],
});
const focus = (slots, sessions = [], schedule = {}) => clientTrainingFocus({ delivery: delivery(slots), sessions, schedule, today });

test("the shortcut respects the client's calendar, including deliberately cleared dates", () => {
  const slots = [slot("one", today), slot("two", "2026-12-16"), slot("three", "2026-12-14")];
  assert.equal(focus(slots).kind, "today");
  assert.equal(focus(slots, [], { p: { one: "" } }).row.planned.id, "three");
  assert.equal(focus(slots, [], { p: { one: "", two: today } }).row.planned.id, "two");
  assert.equal(focus(slots, [], { p: { one: "", two: "", three: "" } }).kind, "schedule");
  assert.equal(focus([slot("one", "2026-12-01")]).kind, "reschedule");
  assert.equal(slots[0].date, today);
});

test("resume uses the existing record and never revives a withdrawn or replaced assignment", () => {
  const slots = [slot("one", "2026-12-19"), slot("two", today)];
  const running = record("one", today);
  const result = focus(slots, [running]);
  assert.equal(result.kind, "resume");
  assert.equal(result.row.record, running);
  assert.equal(focus(slots, [record("one", "2026-12-11")]).kind, "today");
  assert.equal(focus(slots.slice(0, 1), [record("other", today)]).kind, "next");
  assert.equal(focus([slot("one", today)], [{ ...running, state: "done", templateId: "old" }]).kind, "today");
  assert.equal(focus([slot("one")], [{ ...running, state: "done" }]).kind, "complete");
  assert.equal(focus([slot("one", today, "missing")]).kind, "unavailable");
  assert.equal(clientTrainingFocus({ delivery: null, sessions: [running], today }).kind, "empty");
});

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const calendar = readFileSync(new URL("../src/shared/ui/clientTrainingCalendar.jsx", import.meta.url), "utf8");
const components = [
  app.slice(app.indexOf("function ClientPracticeTitle("), app.indexOf("const PageHabit =")),
  app.slice(app.indexOf("function ClientTrainingNext("), app.indexOf("function TvClientHistory(")),
  calendar.slice(calendar.indexOf("export function ClientTrainingCalendar")).replace("export function", "function"),
].join("\n");
const code = ts.transpileModule(components, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;

function render(slots, sessions = [], lang = "cs") {
  const data = delivery(slots);
  const store = {
    tvDelivered: () => data, tvSessions: () => sessions, tvSched: () => ({}),
    tvTemplateOf: id => data.templates.find(row => row.id === id),
  };
  const empty = () => null;
  const scope = vm.createContext({
    React, ...React, clientTrainingFocus, recordForPlanSession, clientSchedule, calendarDays,
    useT: () => ({t:{}}), useStore: () => store, todayISO: () => today, LANG: lang,
    L: (cs, en) => lang === "cs" ? cs : en, TL: value => value, tvar: () => "cviků",
    tvQuiet: () => ({}), FONT_BODY: "", FONT_TAG: "", FONT_DISPLAY: "", EmptyRoomArt: empty,
    FamilyIcon: empty, TmIcon: empty, PageTitle: empty, ProgressBar: empty, DateField: empty,
  });
  vm.runInContext(code, scope);
  const element = React.createElement;
  const props = { ...data, t: {}, sessions, lang, schedule: {} };
  return {
    calendar: (custom = true) => renderToStaticMarkup(element(scope.ClientTrainingCalendar, {
      ...props, emptyToday: custom ? element(scope.ClientTrainingNext, {onPlan: empty, onRun: empty}) : null,
    })),
    practice: enabled => {
      store.openTraining = enabled ? empty : null;
      return renderToStaticMarkup(element(scope.ClientPracticeTitle));
    },
    plan: () => renderToStaticMarkup(element(scope.TvClientPlan)),
  };
}

test("Practice respects hidden Training, the calendar keeps its original fallback and the plan needs no extra acceptance", () => {
  const view = render([slot("one")]);
  assert.equal(view.practice(false), "");
  assert.match(view.practice(true), /Plán od trenéra.*Den A/);
  assert.match(view.calendar(), /Vybrat termíny/);
  assert.doesNotMatch(view.calendar(), /Na tento den nemáš/);
  assert.match(view.calendar(false), /Na tento den nemáš/);
  assert.match(view.plan(), /Plán se přidal automaticky/);
  const english = render([slot("one", "2026-12-21")], [], "en");
  assert.match(english.calendar(), /Next workout.*Day A/);
  assert.match(english.practice(true), /Next workout.*Day A/);
});

test("today retains one start button and running plans offer resume in both views", () => {
  const day = render([slot("one", today)]);
  assert.equal((day.calendar().match(/Začít/g) || []).length, 1);
  const running = render([slot("one", today)], [record("one", "2026-12-11")]);
  assert.match(running.calendar(), /Pokračovat/);
  assert.match(running.plan(), /Pokračovat/);
  assert.doesNotMatch(running.plan(), /Začít/);
});

test("a stale plan response releases refresh without saving or acknowledging an older plan", async () => {
  const start = app.indexOf("// Delivered plans refresh independently");
  const source = app.slice(start, app.indexOf("},[ownerId,stateHydrated,member,!!conflict]);", start) + "},[ownerId,stateHydrated,member,!!conflict]);".length);
  const events = [], calls = [], writes = [];
  const bus = new EventTarget();
  bus.addEventListener("tm-plan-status", e => events.push(e.detail.state));
  let version = 3, stop;
  vm.runInNewContext(source, {
    React: { useEffect(fn) { stop = fn(); } }, member: true, ownerId: "a", stateHydrated: true, conflict: false,
    _collRef: {current:{}}, window: bus, document: new EventTarget(), CustomEvent,
    TV: {deliveryIssues: () => [], trainingOf: () => ({deliveredRevision:4}), planContent: () => "same"},
    clientFetch: async url => { calls.push(url); return {ok:true, json:async () => ({doc:{}, updated_at:version})}; },
    persistColl: change => writes.push(change),
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ["loading","error"]);
  assert.deepEqual(calls, ["/api/plan"]);
  assert.equal(writes.length, 0);
  version = 4;
  bus.dispatchEvent(new Event("tm-plan-refresh"));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events.slice(-2), ["loading","ready"]);
  assert.equal(calls.at(-1), "/api/plan/received");
  assert.equal(writes.length, 0);
  stop();
});
