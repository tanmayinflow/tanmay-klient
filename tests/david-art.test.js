import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UNIFIED_ART } from "../src/library/unified-art.js";
import { LUNGE_ART } from "../src/training/lungeArt.js";
import { EXPANSION_ART } from "../src/training/expansionArt.js";
import { DAVID_ART, davidFor, davidSources, davidInk, shortsOpacity } from "../src/shared/ui/davidArt.js";
import { normalizeLook, editLook, readLooks, saveLook, writeLooks } from "../src/shared/ui/lookStorage.js";
import { lookVars, applyLook } from "../src/shared/ui/lookDesign.js";
import { contrast } from "../src/shared/ui/contrast.js";
import { mixHex } from "../src/shared/ui/color.js";
import { FIXED_PRESETS } from "../src/shared/ui/themeRegistry.js";
import { tokensCss } from "../src/shared/ui/tokens.js";

test("only the approved source of each pose opts into David", () => {
  const squat = UNIFIED_ART.drep;
  assert.equal(davidFor(squat), DAVID_ART.drep);
  for (const patch of [{suppress:true}, {unified:false}, {appId:"unknown"}, {appId:"constructor"},
    {sourceSha256:"new-audit"}, {primary: {sourceSha256:"different-pose"}}]) {
    assert.equal(davidFor({...squat, ...patch}), null);
  }
  assert.equal(davidFor(null), null);
  for (const [id, entry] of Object.entries(UNIFIED_ART)) {
    if (!Object.hasOwn(DAVID_ART,id)) assert.equal(davidFor(entry), null, id);
  }
});

test("reviewed visual sources stay bound to the exact variant across atlases", () => {
  const pools = [UNIFIED_ART, LUNGE_ART, EXPANSION_ART];
  for (const [id, art] of Object.entries(DAVID_ART)) {
    const sources = pools.map(p => p[id]).filter(Boolean);
    const approved = sources.filter(e => e.sourceSha256 === art.replaces);
    assert.ok(approved.length, id);
    for (const e of sources) {
      assert.equal(davidFor(e), approved.includes(e) ? art : null, id);
      for (const patch of [{custom:true}, {suppress:true}, {atlasId:"different"}, {primary:null}, {sourceSha256:"changed"}])
        assert.equal(davidFor({...e, ...patch}), null, id);
    }
  }
  assert.equal(davidFor(UNIFIED_ART.an_splitsquat), null);
  assert.equal(davidFor(LUNGE_ART.an_splitsquat), DAVID_ART.an_splitsquat);
});

test("small list and plan illustrations do not request the 960px plate", () => {
  const app = readFileSync(new URL("../src/App.tsx",import.meta.url), "utf8");
  const rows = app.split("\n").filter(l => l.includes("<ExerciseLibraryRowContent ") && l.includes("illustration="));
  assert.ok(rows.length >= 2);
  for (const row of rows) assert.match(row, /illustration=\{<(?:TExArt|TvClientGuideArt) .*size=\{50\}/);
  const guide=readFileSync(new URL("../src/shared/ui/trainingGuide.jsx",import.meta.url),"utf8");
  assert.match(guide, /data-exercise-round-image[^]*?<TExArt ex=\{row\} size=\{50\}/);
});

test("exercise masks are local, lossless WebPs with alpha and the right resolution", () => {
  for (const [id, art] of Object.entries(DAVID_ART)) {
    assert.equal(art.base.split("/").at(-1), id);
    for (const [size,fluid,expected] of [[42,false,256],[50,false,256],[128,false,256],[129,false,960],[42,true,960]]) {
      const pair = davidSources(art, size, fluid);
      assert.notEqual(pair.ink, pair.shorts);
      for (const src of Object.values(pair)) {
        assert.match(src, /^\/media\/david\/v\d+\/[a-z0-9_-]+\.webp$/);
        const bytes = readFileSync(new URL("../public"+src, import.meta.url));
        assert.equal(bytes.toString("ascii",8,16),"WEBPVP8L");
        const header = bytes.readUInt32LE(21);
        assert.equal((header & 16383)+1, expected);
        assert.equal(((header >>> 14) & 16383)+1, expected);
        assert.equal((header >>> 28) & 1, 1);
      }
    }
  }
});

test("exercise colors are independent, survive local reload, reset with the palette and never change text", () => {
  const base = normalizeLook("landscape-day"), original = lookVars(base);
  const line = editLook(base,"exerciseInk","#384758");
  const both = editLook(line,"exerciseShorts","#824326");
  const vars = lookVars(both);
  assert.equal(vars["--look-exercise-ink"], "#384758");
  assert.equal(vars["--look-exercise-shorts"], "#824326");
  assert.equal(lookVars(line)["--look-exercise-shorts"], original["--look-exercise-shorts"]);
  assert.equal(vars["--look-text"], original["--look-text"]);
  assert.deepEqual(editLook(both,"exerciseShorts",undefined), line);
  assert.deepEqual(editLook(both,"preset","porcelain"), {...base, preset:"porcelain"});
  assert.deepEqual(normalizeLook({...base,exerciseInk:"url(bad)",exerciseShorts:"#1234"}),base);
  const memory = new Map(), store = {getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const {items} = saveLook([], "David", both);
  assert.ok(writeLooks(items,store));
  assert.deepEqual(normalizeLook(readLooks(store)[0]),both);
  const root = {style:{setProperty:(k,v)=>memory.set(k,v),removeProperty:k=>memory.delete(k)},setAttribute(){},removeAttribute(){}};
  applyLook(root,both);
  assert.equal(memory.get("--look-exercise-ink"),"#384758");
  assert.equal(memory.get("--look-exercise-shorts"),"#824326");
  applyLook(root,base);
  assert.equal(memory.has("--look-exercise-ink"),false);
  assert.equal(memory.has("--look-exercise-shorts"),false);
});

test("exercise ink adapts to custom paper and preserves the approved day and night defaults", () => {
  for (const [preset,dark,opacity] of [["landscape-day",false,.75],["landscape-night",true,.60]]) {
    assert.equal(shortsOpacity(dark),opacity);
    assert.equal(lookVars(preset)["--look-exercise-ink"],davidInk(dark));
    for (const paper of ["#FAFAFA","#151515","#757575"]) {
      const vars=lookVars({preset,paper,exerciseInk:paper,exerciseShorts:paper});
      assert.ok(contrast(vars["--look-exercise-ink"],paper)>=4.5);
      assert.ok(contrast(vars["--look-exercise-shorts"],paper)>=3);
    }
  }
});

test("library plates and muscle colors remain readable independently of the card material", () => {
  for (const { id, palette } of FIXED_PRESETS) {
    const defaults = lookVars(id);
    const css = tokensCss(palette, "cs");
    assert.ok(css.includes("--look-exercise-paper: " + defaults["--look-exercise-paper"] + ";"));
    assert.equal(defaults["--look-exercise-paper"], palette.card);
    assert.equal(defaults["--look-exercise-backing"], undefined);
    assert.doesNotMatch(css, /\.tm-exercise-card-art::after|linear-gradient\(var\(--look-exercise-paper\)/);
    assert.match(css, /\.tm-exercise-card-art\s*\{[^}]*var\(--look-exercise-backing, transparent\)/);
    assert.match(css, /\[data-exercise-plate\]\s*\{[^}]*var\(--tm-depth-card-fill, var\(--tm-card\)\)/);
    assert.equal(defaults["--look-muscle-skin"], "#EFE8DD");
    assert.equal(defaults["--look-body-fill"], "#E5DCCD");
    assert.equal(defaults["--look-body-opacity"], "1");
    assert.equal(defaults["--look-body-ink"], "#292620");
    assert.equal(defaults["--look-body-shorts"], palette.mode === "dark" ? "#48423D" : "#292620");
    assert.equal(defaults["--look-muscle-ink"], "#121210");
    assert.equal(defaults["--look-muscle-area"], "#913F28");
    for (const [key, val] of Object.entries(defaults)) {
      if (key.startsWith("--look-body-") || key.startsWith("--look-muscle-")) assert.ok(css.includes(key + ": " + val + ";"));
    }
    for (const paper of [undefined, "#000000", "#FFFFFF", "#757575", "#B59276", "#453952"]) {
      const v = lookVars({preset:id,paper,exerciseInk:paper,exerciseShorts:paper,cardOpacity:0});
      const plate = v["--look-exercise-paper"];
      if (paper === "#757575") assert.equal(v["--look-exercise-backing"],paper);
      const shorts = mixHex(plate, v["--look-exercise-shorts"], Number(v["--look-shorts-opacity"]));
      assert.ok(contrast(v["--look-exercise-ink"], plate) >= 4.5);
      assert.ok(contrast(shorts, plate) >= 3);
    }
  }
});

test("a skin tone follows the models across palettes and can be reset independently", () => {
  for (const skin of ["#EFE8DD","#F4F0EB","#E8CFB2","#D7B699","#E1D8C8","#171510","#777777","#855342"]) {
    const look = editLook("notebook", "muscleSkin", skin);
    const night = editLook(look, "preset", "landscape-night");
    const v = lookVars(night);
    assert.equal(v["--look-muscle-skin"], skin);
    assert.equal(lookVars(editLook(night, "muscleSkin"))["--look-muscle-skin"], "#EFE8DD");
    for (const bodyOpacity of [0, 1, 25, 60, 75, 100]) {
      const sample = lookVars({ ...night, bodyOpacity });
      assert.equal(sample["--look-body-fill"], mixHex("#D6C9B5", skin, bodyOpacity / 100));
      assert.equal(sample["--look-body-opacity"], bodyOpacity ? "1" : "0");
      const ground = bodyOpacity ? sample["--look-body-fill"] : sample["--look-paper"];
      const ink = sample["--look-muscle-ink"], area = sample["--look-muscle-area"];
      assert.ok(contrast(ink,ground) >= 4.5 && contrast(area,ground) >= 4.5);
      assert.ok(contrast(ink,mixHex(ground,area,Number(sample["--look-muscle-primary"]))) >= 3);
      assert.ok(Number(sample["--look-muscle-primary"]) > Number(sample["--look-muscle-secondary"]));
      assert.ok(contrast(sample["--look-body-ink"], ground) >= 4.5);
      const cloth = mixHex(ground, sample["--look-body-shorts"], Number(sample["--look-body-shorts-opacity"]));
      assert.ok(contrast(cloth, ground) >= 3);
    }
  }
  assert.equal(lookVars({preset:"notebook",muscleSkin:"url(bad)"})["--look-muscle-skin"], "#EFE8DD");
});

test("custom lines and shorts retain their chosen colors when readable, including outline-only mode", () => {
  const look = { preset: "landscape-night", exerciseInk: "#384758", exerciseShorts: "#824326" };
  const filled = lookVars(look);
  assert.equal(filled["--look-body-ink"], look.exerciseInk);
  assert.equal(filled["--look-body-shorts"], look.exerciseShorts);
  const empty = lookVars({ ...look, bodyOpacity: 0 });
  assert.equal(empty["--look-body-ink"], empty["--look-exercise-ink"]);
  assert.equal(empty["--look-body-shorts"], empty["--look-exercise-shorts"]);
  assert.equal(empty["--look-body-shorts-opacity"], empty["--look-shorts-opacity"]);
});
