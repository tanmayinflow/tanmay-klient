import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPEARANCE_KEY, APPEARANCE_KEYS, readAppearance, writeAppearance,
  selectLook, applyDocumentTheme,
} from "../src/shared/ui/appearance.js";
import { APPEARANCE_PRESET_IDS, DEFAULT_PRESET, STUDIO_PRESET_IDS } from "../src/shared/ui/themeRegistry.js";
import { CUSTOM_LOOK_IDS, SAVED_LOOKS_KEY, normalizeLook, withBodySettings, editLook } from "../src/shared/ui/lookStorage.js";
import { lookVars } from "../src/shared/ui/lookDesign.js";
import { contrast } from "../src/shared/ui/contrast.js";
import { GLASS_TEMPLATE } from "../src/shared/ui/lookGlass.js";

function memory() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test("skin and coverage follow each theme, survive reload and reset independently", () => {
  const store = memory();
  for (const bad of [false, -1, 101, 2.5, "0", null]) {
    assert.equal(normalizeLook({ bodyOpacity: bad }).bodyOpacity, undefined);
  }
  for (const percent of [0, 60, 93, 100]) {
    const tone = "#D7B699";
    let active = selectLook(readAppearance(store), "notebook", {preset:"notebook", muscleSkin:tone, bodyOpacity:percent});
    for (const preset of APPEARANCE_PRESET_IDS) {
      const next = withBodySettings(preset, active.look);
      assert.equal(editLook(active.look, "preset", preset).bodyOpacity, percent);
      writeAppearance(selectLook(active, preset, next), store);
      active = readAppearance(store);
      assert.equal(active.look.muscleSkin, tone);
      assert.equal(active.look.bodyOpacity, percent);
      assert.equal(lookVars(active.look)["--look-body-opacity"], percent ? "1" : "0");
    }
    const custom = withBodySettings({ preset:"porcelain", paper:"#FFFFFF", bodyOpacity:37, muscleSkin:"#AABBCC" }, active.look);
    assert.equal(custom.paper, "#FFFFFF");
    assert.equal(custom.bodyOpacity, percent);
    assert.equal(custom.muscleSkin, tone);
    const reset = editLook(custom, "bodyOpacity");
    assert.equal(reset.bodyOpacity, undefined);
    assert.equal(reset.muscleSkin, tone);
    assert.equal(lookVars(reset)["--look-body-fill"], lookVars({...custom, bodyOpacity:60})["--look-body-fill"]);
    assert.equal(lookVars(editLook(reset, "muscleSkin"))["--look-body-fill"], "#E5DCCD");
  }
});

test("all studio headers, dock labels and active actions stay legible on their own color", () => {
  assert.deepEqual(CUSTOM_LOOK_IDS, STUDIO_PRESET_IDS);
  for (const preset of APPEARANCE_PRESET_IDS) {
    for (const head of ["soft", "bold", "paper"]) for (const dock of ["paper", "contrast"]) {
      const v = lookVars({ preset, head, dock });
      for (const [ink, paper] of [
        ["head-ink", "head"], ["text", "paper"], ["accent", "paper"],
        ["dock-ink", "dock"], ["dock-accent", "dock"],
      ]) {
        assert.ok(contrast(v["--look-" + ink], v["--look-" + paper]) >= 4.5, [preset,head,dock,ink].join("/"));
      }
      if (head === "paper") assert.equal(v["--look-head"], v["--look-paper"]);
      if (dock === "paper") assert.equal(v["--look-dock"], v["--look-paper"]);
    }
  }
});

test("glass shares the actual landscape drawing, hidden fills never paint", () => {
  const svg = readFileSync(new URL("../public/media/landscape/training-terrain-glass.svg", import.meta.url), "utf8");
  assert.equal(GLASS_TEMPLATE, svg.trim().replace(/>\s+</g, "><"));
  const v = lookVars("notebook");
  assert.equal(v["--look-glass"], "none");
  assert.equal(v["--look-head"], v["--look-paper"]);
  assert.equal(v["--look-line"], "#67472e");
  for (const line of ["none", "single", "double"]) {
    assert.equal(lookVars({preset:"deep-forest", line, fill:"glass"})["--look-glass"], "none");
  }
  for (const preset of APPEARANCE_PRESET_IDS) for (const fill of ["tone","glass"]) {
    const glass = lookVars({preset, line:"terrain", fill})["--look-glass"];
    const drawing = decodeURIComponent(glass.slice('url("data:image/svg+xml,'.length,-2));
    assert.equal((drawing.match(/stop-color="#[a-f0-9]{6}"/ig) || []).length, 12);
    assert.equal(drawing.slice(drawing.indexOf("</defs>")), GLASS_TEMPLATE.slice(GLASS_TEMPLATE.indexOf("</defs>")));
  }
});

test("named variants round-trip independently from gallery names, obsolete or invalid fields are ignored", () => {
  const store = memory();
  const base = readAppearance(store);
  const look = normalizeLook({preset:"amber", head:"bold", line:"terrain", fill:"tone"});
  const one = selectLook(base, "amber", {...look, name:"Private label"}, "saved_1");
  assert.ok(APPEARANCE_KEYS.includes(SAVED_LOOKS_KEY));
  assert.deepEqual(writeAppearance(one, store), one);
  assert.deepEqual(readAppearance(store), {...one, look, lookId:"saved_1"});
  assert.ok(!store.getItem(APPEARANCE_KEY).includes("Private label"));
  assert.equal(store.getItem(SAVED_LOOKS_KEY), null);
  const classic = selectLook(one, DEFAULT_PRESET, normalizeLook(DEFAULT_PRESET));
  assert.equal("look" in classic, false);
  assert.equal("lookId" in classic, false);
  store.setItem(APPEARANCE_KEY, JSON.stringify({...classic, look, lookId:"saved_1"}));
  assert.deepEqual(readAppearance(store), classic);
  store.setItem(APPEARANCE_KEY, JSON.stringify({...one, look:{...look, head:"url(bad)"}, lookId:"<bad>"}));
  const result = readAppearance(store);
  assert.equal(result.look.head, "soft");
  assert.equal("lookId" in result, false);
});

test("changing only a header repaints the root and returning to an original restores its own CSS", () => {
  const attrs = new Map(), props = new Map();
  const doc = { body:{style:{}}, querySelector:()=>null, documentElement:{
    setAttribute:(name,value)=>attrs.set(name,value), hasAttribute:name=>attrs.has(name),
    removeAttribute:name=>attrs.delete(name),
    style:{ setProperty:(name,value)=>props.set(name,value), removeProperty:name=>props.delete(name) },
  }};
  applyDocumentTheme("notebook", false, doc);
  assert.equal(attrs.get("data-tm-fill"), "none");
  assert.equal(props.get("--look-glass"), "none");
  applyDocumentTheme("notebook", false, doc, {preset:"notebook", head:"soft"});
  assert.equal(attrs.get("data-tm-head"), "soft");
  assert.notEqual(props.get("--look-head"), props.get("--look-paper"));
  applyDocumentTheme(DEFAULT_PRESET, false, doc, {preset:DEFAULT_PRESET, line:"single"});
  assert.equal(attrs.get("data-tm-line"), "single");
  applyDocumentTheme(DEFAULT_PRESET, false, doc);
  assert.ok(![...attrs.keys()].some(name => name.startsWith("data-tm-")));
  assert.deepEqual([...props.keys()], ["color-scheme"]);
});
