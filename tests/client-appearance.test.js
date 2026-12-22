import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { readClientAppearance } from "../src/clientAppearance.js";
import { readAppearance, writeAppearance } from "../src/shared/ui/appearance.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const boot = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const storage = (values = {}) => ({
  getItem: key => values[key] ?? null,
  setItem: (key, value) => { values[key] = value; },
});

function firstPaint(localStorage) {
  const attrs = {};
  const documentElement = {
    style: { setProperty() {} },
    setAttribute: (key, value) => { attrs[key] = value; },
  };
  runInNewContext(boot, {
    localStorage, window: { location: { hostname: "klient.tanmaypractice.com" } },
    document: { documentElement, body: { style: {} }, querySelector: () => null },
  });
  return { id: attrs["data-appearance"], paper: documentElement.style.backgroundColor };
}

test("a fresh client starts in Notebook with the same paper as the shared loading screen", () => {
  for (const store of [storage(), storage({ "tm-surface-style-v1": "clear" }),
    { getItem() { throw Error("Storage blocked"); } }]) {
    assert.equal(firstPaint(store).paper, "#E5D8C4");
    assert.equal(readClientAppearance(store).preset, "notebook");
  }
  const store = storage();
  const initial = readClientAppearance(store);
  writeAppearance(initial, store);
  assert.deepEqual(readClientAppearance(store), initial);
});

test("saved themes, custom looks and legacy choices take precedence over Notebook", () => {
  for (const values of [
    { "tm-appearance-v3": JSON.stringify({ preset: "landscape-day" }) },
    { "tm-appearance-v3": JSON.stringify({ preset: "amber", lookId: "mine", look: { preset: "amber", paper: "#123456" } }) },
    { "tm-appearance-v2": JSON.stringify({ family: "signature", mode: "light" }) },
    { "tm-theme": "dark" }, { "tm-theme": "light" },
    { "tm-appearance-v3": "bad json" },
  ]) {
    const store = storage(values);
    const expected = readAppearance(store);
    assert.equal(firstPaint(store).id, expected.preset);
    assert.deepEqual(readClientAppearance(store), expected);
  }
});
