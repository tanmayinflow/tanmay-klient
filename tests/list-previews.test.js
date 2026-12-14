import test from "node:test";
import assert from "node:assert/strict";
import { createListPreviewCache } from "../src/shared/product/listPreviews.js";

const render = (entry, text, image) => [entry.title, text, image];

test("source gallery and list skip the note body, even when an entry is edited", () => {
  const unexpected = () => assert.fail("hidden text was read");
  const items = createListPreviewCache(unexpected);
  const entry = { id:"x", title:"Source", text:"one" };
  for (const view of ["gal", "seznam"]) {
    assert.deepEqual(items([entry], view, render, unexpected), [["Source", "", null]]);
    assert.deepEqual(items([{...entry, text:"two"}], view, render, unexpected), [["Source", "", null]]);
  }
});

test("cards reuse text by ID, invalidate changed notes and refresh other fields on every render", () => {
  let calls = 0;
  const items = createListPreviewCache(raw => { calls++; return raw; }, () => assert.fail("cards never use images"));
  const first = Array.from({length:120}, (_, i) => ({id:i, title:"Title", text:" Note\n\n  " + i}));
  items(first, "cards", render);
  assert.equal(calls, 120);
  const second = first.map(entry => ({...entry})).reverse();
  second[0].title = "Renamed";
  second[1].text = "Changed";
  const result = items(second, "cards", render);
  assert.equal(calls, 121);
  assert.deepEqual(result[0], ["Renamed", "Note 119", null]);
  assert.deepEqual(result[1], ["Title", "Changed", null]);
  items([], "cards", render);
  items([first[0]], "cards", render);
  assert.equal(calls, 122);
});

test("note galleries use the first image or a short excerpt, never truncate card previews", () => {
  let texts = 0, images = 0;
  const items = createListPreviewCache(raw => { texts++; return raw; }, raw => {
    images++;
    return raw.startsWith("!img") ? "image" : null;
  });
  const original = {id:"a", title:"A", text:"!img("};
  const long = {id:"b", title:"B", text:"x".repeat(900)};
  assert.deepEqual(items([original, long], "gal", render), [["A", "", "image"], ["B", "x".repeat(260), null]]);
  items([original, {...long}], "gal", render);
  assert.deepEqual([texts, images], [1, 2]);
  assert.equal(items([long], "cards", render)[0][1].length, 900);
  assert.deepEqual([texts, images], [2, 2]);
  items([long], "seznam", render);
  assert.deepEqual([texts, images], [2, 2]);
});

test("private notes and coach fallback use the selected text and never a different list's cache", () => {
  const privateText = entry => entry.note || entry.why;
  const first = createListPreviewCache(text => text);
  const other = createListPreviewCache(text => text.toUpperCase());
  const entry = {id:"x", title:"Title", note:"mine", why:"why", text:"unrelated"};
  assert.equal(first([entry], "cards", render, privateText)[0][1], "mine");
  assert.equal(other([entry], "cards", render, privateText)[0][1], "MINE");
  assert.equal(first([{...entry, note:""}], "cards", render, privateText)[0][1], "why");
});
