import test from "node:test";
import assert from "node:assert/strict";
import { applyDocumentTheme, selectLook, writeAppearance, readAppearance } from "../src/shared/ui/appearance.js";
import { normalizeLook, editLook, lookKey, readLooks, saveLook, writeLooks } from "../src/shared/ui/lookStorage.js";
import { lookVars } from "../src/shared/ui/lookDesign.js";
import { contrast } from "../src/shared/ui/contrast.js";

const personal = {
  preset: "notebook", paper: "#191a1c", accent: "#252525", ink: "#191a1c",
  headerColor: "#fdf1dd", dockColor: "#472635", texture: "laid", strength: 100,
  art: 0, surface: "veil", cardOpacity: 0,
};

test("a named recipe and an older one survive switching, renaming and reload", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, val) => values.set(key, val) };
  const old = { id:"old", name:"Papír", preset:"notebook", line:"terrain", fill:"none", head:"paper", dock:"contrast" };
  const { item, items } = saveLook([old], "Večer", personal);
  assert.equal(item.paper, "#191A1C");
  assert.equal(item.cardOpacity, 0);
  assert.equal(item.art, 0);
  assert.equal(writeLooks(items, storage), true);
  const renamed = saveLook(readLooks(storage), "Soumrak", item, item.id);
  assert.equal(writeLooks(renamed.items, storage), true);
  assert.deepEqual(readLooks(storage), [{ ...item, name:"Soumrak" }, old]);
  const active = selectLook(readAppearance(storage), item.preset, item, item.id);
  writeAppearance(active, storage);
  assert.deepEqual(readAppearance(storage), active);
  const alternate = selectLook(active, old.preset, old, old.id);
  writeAppearance(alternate, storage);
  assert.deepEqual(readAppearance(storage).look, normalizeLook(old));
  assert.deepEqual(readLooks(storage), renamed.items);
});

test("bad values are dropped and resetting one control preserves unrelated details", () => {
  assert.deepEqual(normalizeLook({ preset:"porcelain", paper:"#af1", ink:"url(bad)", strength:101, art:"0",
    headerColor:"#FFFFFF00", surface:"fake", texture:"oil", cardOpacity:-2 }), normalizeLook("porcelain"));
  const look = normalizeLook(personal);
  assert.equal(editLook(look, "head", "bold").headerColor, undefined);
  assert.equal(editLook(look, "dock", "paper").dockColor, undefined);
  assert.equal(editLook(look, "surface", "clear").cardOpacity, undefined);
  assert.equal(editLook(look, "texture", "plain").strength, undefined);
  assert.equal(editLook({ ...look, strength:0 }, "texture", "grain").strength, undefined);
  const changed = editLook(look, "preset", "porcelain");
  for (const key of ["paper","ink","accent","headerColor","dockColor"]) assert.equal(changed[key], undefined);
  for (const key of ["strength","texture","art","surface","cardOpacity"]) assert.equal(changed[key], look[key]);
  assert.equal(lookKey(look), lookKey(personal));
  assert.notEqual(lookKey(look), lookKey({ ...look, art:1 }));
});

test("switching without reload clears document attributes, material and applied colors", () => {
  const attrs = new Map(), props = new Map();
  const root = {
    setAttribute: (k,v) => attrs.set(k,v), removeAttribute: k => attrs.delete(k),
    style: {setProperty: (k,v) => props.set(k,v), removeProperty: k => props.delete(k)},
  };
  let meta;
  const doc = { documentElement:root, body:{style:{}}, querySelector: () => ({ setAttribute: (_, v) => { meta = v; } }) };
  applyDocumentTheme("notebook", false, doc, personal);
  assert.equal(meta, "#191A1C");
  assert.equal(attrs.get("data-color-mode"), "dark");
  assert.equal(attrs.get("data-surface-style"), "veil");
  assert.equal(attrs.get("data-tm-head"), "custom");
  assert.equal(attrs.get("data-tm-dock"), "custom");
  assert.equal(attrs.get("data-tm-art"), "0");
  assert.equal(attrs.get("data-tm-card-opacity"), "0");
  assert.ok(props.get("--land-field"));
  assert.equal(props.get("--tm-accent"), lookVars(personal)["--look-accent"]);
  applyDocumentTheme("notebook", false, doc);
  assert.equal(attrs.get("data-color-mode"), "light");
  assert.equal(attrs.has("data-tm-art"), false);
  assert.equal(attrs.has("data-tm-card-opacity"), false);
  assert.equal(props.has("--land-field"), false);
  assert.equal(props.has("--tm-accent"), false);
  applyDocumentTheme("landscape-day", false, doc);
  assert.equal(attrs.has("data-tm-look"), false);
  assert.equal(props.has("--look-paper"), false);
  assert.equal(props.has("--look-card-fill"), false);
});

test("custom colors keep the recipe and update the preview, including tonal fill", () => {
  const vars = lookVars(personal);
  for (const [bg,ink] of [["paper","text"],["paper","accent"],["head","head-ink"],["dock","dock-ink"],["dock","dock-accent"]]) {
    assert.ok(contrast(vars["--look-" + bg], vars["--look-" + ink]) >= 4.5, bg + " " + ink);
  }
  assert.equal(personal.ink, "#191a1c");
  const tone = { preset:"notebook", fill:"tone", accent:"#672344" };
  const first = lookVars(tone)["--look-glass"];
  assert.notEqual(lookVars({ ...tone, accent:"#113921" })["--look-glass"], first);
  assert.equal(lookVars(tone)["--look-glass"], first);
});
