import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contourCss, contourMasks, contourVars, CONTOURS, LOOK_LINES } from "../src/shared/ui/lookContours.js";
import { customLookCss } from "../src/shared/ui/customLookCss.js";
import { FEATURED_LOOK_IDS, normalizeLook, saveLook, writeLooks, readLooks, SAVED_LOOKS_KEY } from "../src/shared/ui/lookStorage.js";
import { applyLook } from "../src/shared/ui/lookDesign.js";
import { readAppearance, APPEARANCE_KEY, DEFAULT_PRESET, writeAppearance } from "../src/shared/ui/appearance.js";

const source = name => readFileSync(new URL("../src/shared/ui/" + name, import.meta.url), "utf8");
const path = mask => decodeURIComponent(mask).split('<path d="')[1].split('"')[0];

test("a single upper path defines the fill and ink, including the first of two strokes", () => {
  for (const shape of Object.values(CONTOURS)) {
    const { cap, stroke } = contourMasks(shape);
    assert.equal(path(cap), shape.top + "V" + shape.y + "H0Z");
    assert.equal(path(stroke), shape.top + (shape.extra || ""));
    assert.ok(shape.top.startsWith("M0 "));
    assert.ok(/960 [0-9]+$/.test(shape.top));
    for (const layer of [cap, stroke]) assert.ok(decodeURIComponent(layer).includes("0 " + shape.y + " 960 " + shape.height));
  }
  assert.ok(CONTOURS.double.extra);
  assert.notEqual(CONTOURS.double.extra, CONTOURS.double.top);
  assert.ok(contourCss().includes("training-terrain-ink.svg"));
  assert.ok(!customLookCss().includes("terrain-divider.svg"));
  for (const name of ["lookPreview.css", "lookEditor.css"]) assert.ok(!source(name).includes("terrain-divider.svg"));
  assert.ok(source("lookPreview.css").includes("var(--look-contour-cap)"));
  assert.ok(customLookCss().includes("var(--look-contour-cap)"));
});

test("glass and unfilled terrain share the contour and matching dock edges always use the current curve", () => {
  for (const line of LOOK_LINES) for (const fill of ["none","tone","glass"]) {
    const look = normalizeLook({ preset:"notebook", line, fill, dockEdge:"match" });
    const vars = contourVars(look);
    assert.equal(look.fill, line === "terrain" ? fill : "none");
    assert.equal(vars["--look-contour-cap"], line === "none" ? "none" : "var(--look-cap-" + line + ")");
    assert.equal(vars["--look-dock-cap"], vars["--look-contour-cap"]);
    assert.equal(vars["--look-contour-ink"], line === "none" ? "none" : "var(--look-mask-" + line + ")");
    if (line === "none") assert.equal(vars["--look-dock-rise"], "0px");
  }
  assert.equal(contourVars({line:"single",dockEdge:"deckle"})["--look-dock-cap"],"var(--look-cap-deckle)");
  assert.equal(contourVars({line:"ridge",dockEdge:"straight"})["--look-dock-rise"],"0px");
  assert.equal(normalizeLook({dockEdge:"unknown"}).dockEdge,undefined);
});

test("switching to an unchanged theme clears a custom dock and its inline mask", () => {
  const values = new Map();
  const root = { setAttribute:(k,v)=>values.set(k,v),removeAttribute:k=>values.delete(k),
    style:{ setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k) } };
  applyLook(root,{preset:"amber",dockEdge:"match"});
  assert.equal(values.get("data-tm-dock-edge"),"match");
  assert.equal(values.get("--look-dock-cap"),"var(--look-cap-ridge)");
  applyLook(root,"notebook");
  assert.ok(!values.has("data-tm-dock-edge"));
  applyLook(root,DEFAULT_PRESET);
  assert.equal(values.size,0);
});

test("Notebook precedes all six original themes without switching the default", () => {
  assert.deepEqual(FEATURED_LOOK_IDS, [
    "notebook", "landscape-day", "landscape-night", "monument-clay",
    "sand-burnt-earth", "garnet-slate", "signature-day",
  ]);
  assert.equal(DEFAULT_PRESET, "landscape-day");
  assert.doesNotMatch(source("lookEditor.jsx"), /bez modré|without blue|Růžový sad|Šalvěj/i);
});

test("retired swatches keep named recipes, selected colors and the active id, without admitting mismatched choices", () => {
  for (const [old, preset] of [["sage","amber"],["rose-garden","porcelain"]]) {
    const data = new Map();
    const store = {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
    const recipe = {preset:old, paper:"#463986", accent:"#F1F1F1", head:"paper", line:"double", fill:"none",dock:"paper",art:0};
    const saved = {id:"ink",name:"Inkoust",...recipe};
    data.set(SAVED_LOOKS_KEY, JSON.stringify([saved]));
    data.set(APPEARANCE_KEY, JSON.stringify({preset:old,look:recipe,lookId:saved.id}));
    assert.deepEqual(readLooks(store),[{...saved,preset}]);
    const current=readAppearance(store);
    assert.equal(current.lookId,saved.id);
    assert.deepEqual(current.look,{...recipe,preset});
    writeAppearance(current,store);
    assert.deepEqual(readAppearance(store),current);
    data.set(APPEARANCE_KEY, JSON.stringify({preset:old,look:{...recipe,preset:"notebook"},lookId:saved.id}));
    assert.equal(readAppearance(store).look,undefined);
    let list=readLooks(store);
    for(const texture of ["flax","handmade","fine","grain"]) {
      const result=saveLook(list,texture,{preset,texture,dockEdge:"match",line:"wave",strength:42});
      assert.ok(writeLooks(result.items,store));
      list=readLooks(store);
      assert.deepEqual(list,result.items);
    }
  }
});

test("legacy ridge and marble themes keep their names, adjustments, active association and dock", () => {
  const old = { preset:"notebook", line:"ridge", fill:"none", head:"soft", dock:"contrast",
    dockEdge:"match", texture:"marble", strength:37, paper:"#FAF8EB", art:0 };
  const migrated = { ...old, texture:"flax" };
  const data = new Map(), store = {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  data.set(SAVED_LOOKS_KEY, JSON.stringify([{...old,name:"Podzim",id:"ochre"}]));
  data.set(APPEARANCE_KEY, JSON.stringify({preset:old.preset,look:old,lookId:"ochre"}));
  assert.deepEqual(readLooks(store), [{...migrated,name:"Podzim",id:"ochre"}]);
  assert.deepEqual(readAppearance(store).look, migrated);
  assert.equal(readAppearance(store).lookId, "ochre");
  assert.equal(writeLooks(readLooks(store), store), true);
  assert.equal(JSON.parse(data.get(SAVED_LOOKS_KEY))[0].texture, "flax");
  assert.ok(CONTOURS.ridge.sand && !CONTOURS.ridge.top.includes("L"));
  const {cap,stroke} = contourMasks(CONTOURS.deckle);
  assert.ok(CONTOURS.deckle.fringe.length > 10);
  for(const mask of [cap,stroke]) assert.ok(decodeURIComponent(mask).includes(CONTOURS.deckle.fringe));
});
