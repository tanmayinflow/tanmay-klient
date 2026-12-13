import test from "node:test";
import assert from "node:assert/strict";
import { sourceProgressPatch, sourceProgressChanges, undoSourceProgress } from "../src/shared/product/sourceCompletion.js";
import { todayISO } from "../src/shared/product/practice.js";

const day = "2026-12-13";
const progress = "In progress";
const finished = "Finished";

test("only a real completion sets a local date and existing dates survive rereading", () => {
  for (const origin of [undefined, "client", "coach"]) {
    const source = Object.freeze({ origin, progress, dateFinished: "" });
    const done = sourceProgressPatch(source, finished);
    assert.deepEqual(done, { progress: finished, dateFinished: todayISO() });
    assert.deepEqual(sourceProgressPatch({ ...source, ...done }, "Ready to start"), { progress: "Ready to start" });
    assert.deepEqual(sourceProgressPatch({ ...source, dateFinished: "2025-05-01" }, finished), { progress: finished });
    for (const status of [finished, "Hotovo"]) {
      assert.deepEqual(sourceProgressPatch({ ...source, progress: status }, finished), { progress: finished });
    }
  }
});

test("bulk and drag updates set only missing dates and undo restores exactly the affected fields", () => {
  const sources = [
    { id: "client", origin: "client", progress, dateFinished: "" },
    { id: "coach", origin: "coach", progress },
    { id: "historical", progress: finished, dateFinished: "" },
    { id: "prior", progress, dateFinished: "2021-02-13" },
    { id: "excluded", progress },
  ];
  const ids = ["client", "coach", "client", "historical", "prior", "missing"];
  const changes = sourceProgressChanges(sources, ids, finished, day);
  assert.deepEqual(changes.map(c => c.id), ["client", "coach", "prior"]);
  for (const change of changes) {
    const old = sources.find(entry => entry.id === change.id);
    const current = { ...old, ...change.patch };
    assert.equal(current.dateFinished, old.dateFinished || day);
    assert.equal(current.origin, old.origin);
    const undo = undoSourceProgress(current, change);
    assert.deepEqual(undo, old.dateFinished ? { progress } : { progress, dateFinished: "" });
    assert.deepEqual(undoSourceProgress({ ...current, dateFinished: "2020-03-05" }, change), { progress });
    assert.deepEqual(undoSourceProgress({ ...current, dateFinished: "" }, change), { progress });
    assert.equal(undoSourceProgress({ ...current, progress: "Ready to start" }, change), null);
    assert.equal(undoSourceProgress({ ...current, origin: "different" }, change), null);
    assert.equal(undoSourceProgress(null, change), null);
  }
  assert.deepEqual(sourceProgressChanges(sources, ids, "invalid"), []);
  assert.deepEqual(sourceProgressChanges(sources, ["historical"], finished), []);
});

test("dragging a finished source back to in progress never drops the recorded finish date", () => {
  const old = { id: "entry", progress: finished, dateFinished: day };
  const [change] = sourceProgressChanges([old], ["entry"], progress);
  assert.deepEqual(change.patch, { progress });
  assert.deepEqual(undoSourceProgress({ ...old, ...change.patch }, change), { progress: finished });
});
