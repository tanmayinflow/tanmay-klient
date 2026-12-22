import test from "node:test";
import assert from "node:assert/strict";
import { hexToHsv, hsvToHex, parsePigment, shadePosition } from "../src/shared/ui/lookHsv.js";

test("the paper picker accepts only complete colors, expanding short codes on commit", () => {
  assert.equal(parsePigment(" #3cF ", true), "#33CCFF");
  assert.equal(parsePigment("A12", true), "#AA1122");
  assert.equal(parsePigment(" 6a5F3C "), "#6A5F3C");
  assert.equal(parsePigment("#3cf"), undefined);
  for (const text of ["", "##888", "#abcd", "FFFFFF00", "url(bad)", "zxc", " '123' "]) {
    assert.equal(parsePigment(text, true), undefined);
  }
});

test("hue and saturation survive neutral colors and the exact red endpoint", () => {
  const prior = { h: 234, s: 68, v: 51 };
  assert.deepEqual(hexToHsv("#000000", prior), { h:234, s:68, v:0 });
  assert.deepEqual(hexToHsv("#FFFFFF", prior), { h:234, s:0, v:100 });
  assert.equal(hexToHsv("#777777", prior).h, 234);
  const corners = ["#FF0000", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000"];
  corners.forEach((value, i) => assert.equal(hsvToHex({ h:i * 60, s:100, v:100 }), value));
  assert.equal(hsvToHex({ h:0, s:50, v:100 }), "#FF8080");
  assert.equal(hsvToHex({ h:240, s:100, v:50 }), "#000080");
});

test("all color roles can be opened in the picker without a quantization shift", () => {
  const steps = [0, 1, 2, 7, 42, 63, 84, 125, 127, 128, 167, 229, 254, 255];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const hex = "#" + [r, g, b].map(c => c.toString(16).padStart(2, "0")).join("").toUpperCase();
    assert.equal(hsvToHex(hexToHsv(hex)), hex);
  }
});

test("a captured drag respects the scaled panel and clamps at each edge", () => {
  const bounds = { left: 36.5, top: 222.5, width: 202, height: 82 };
  const drag = (clientX, clientY) => shadePosition({ clientX, clientY }, bounds);
  assert.deepEqual(drag(36.5, 222.5), { s:0, v:100 });
  assert.deepEqual(drag(137.5, 263.5), { s:50, v:50 });
  assert.deepEqual(drag(350, -2), { s:100, v:100 });
  assert.deepEqual(drag(-30, 322), { s:0, v:0 });
});
