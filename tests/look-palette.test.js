import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const mirror = new URL("../src/shared/ui/lookPalette.js", import.meta.url);
const source = existsSync(mirror) ? mirror : new URL("../ui/lookPalette.js", import.meta.url);
const { lookPalette, matchingTags, legibleInk } = await import(source);
const { APPEARANCE_PRESET_IDS, DEFAULT_PRESET, resolveTheme, FUNCTIONAL } = await import(new URL("themeRegistry.js", source));
const { makeTagsFor, TAG_ALIAS } = await import(new URL("theme.js", source));
const { contrast, composite } = await import(new URL("contrast.js", source));

function readable(ink, canvas, role, threshold = 4.5) {
  const ratio = contrast(ink, canvas);
  assert.ok(ratio >= threshold, [role, ink, canvas, ratio].join(" "));
}

test("unmodified colors preserve all original palettes and tag tables", () => {
  for (const id of APPEARANCE_PRESET_IDS) {
    for (const raw of [id, {preset:id}, {preset:id, headerColor:"#000000", dockColor:"#FEDABD", surface:"veil", art:15}]) {
      assert.equal(lookPalette(raw), resolveTheme(id));
      assert.equal(matchingTags(raw), makeTagsFor(id));
    }
  }
  for (const bad of [null, 0, "#ABCDE", "red", ["#FEDABD"], "#FEDABDAA", "url(example)", "#123456;"]) {
    assert.equal(lookPalette({preset:"__proto__", accent:bad, paper:bad, ink:bad}), resolveTheme(DEFAULT_PRESET));
  }
});

test("clearly readable choices survive unchanged while only the derived color is corrected", () => {
  const raw = Object.freeze({preset:"deep-forest", paper:"#f9f8ef", ink:"#152820", accent:"#672231"});
  const palette = lookPalette(raw);
  assert.equal(palette.mode, "light");
  assert.equal(palette.bg, "#F9F8EF");
  assert.equal(palette.text, "#152820");
  assert.equal(palette.accent, "#672231");
  assert.equal(lookPalette({...raw, strength:85}), palette);
  assert.equal(lookPalette({...raw, paper:"#F9F8EF", name:"A"}), palette);
  const inverse = lookPalette({...raw, paper:"#1F1819"});
  assert.equal(inverse.mode, "dark");
  assert.notEqual(inverse.text, raw.ink);
  assert.notEqual(inverse.accent, raw.accent);
  assert.equal(lookPalette(raw), palette);
  assert.equal(lookPalette({...raw, paper:"#757575"}).polarity, "dark");
  assert.equal(lookPalette({...raw, paper:"#767676"}).polarity, "light");
  assert.equal(legibleInk("#45252E", "#FAF0E8"), "#45252E");
});

test("all custom page roles stay readable across original fields, inversions and difficult papers", () => {
  const papers = [undefined, "#000000", "#FFFFFF", "#737373", "#757575", "#767676", "#797979",
    "#0100FF", "#436144", "#96A04F", "#FF0000", "#00F0F0", "#EEF4E2"];
  for (const preset of APPEARANCE_PRESET_IDS) for (const paper of papers) {
    const raw = { preset, paper, ink:paper || "#888888", accent:paper || "#FAF0E8" };
    const t = lookPalette(raw);
    const base = resolveTheme(preset);
    assert.deepEqual(Object.keys(t).sort(), Object.keys(base).sort());
    assert.equal(t.bg, paper || base.background);
    assert.equal(t.mode, t.polarity);
    assert.equal(t.textSec, t.textSecondary);
    assert.equal(t.interactiveAccent, t.accent);
    assert.equal(t.interactiveOnAccent, t.onAccent);
    assert.equal(t.link, t.accentInk);
    assert.equal(t.sheet, t.documentSurface);
    assert.equal(t.navigation, base.navigation);
    assert.equal(t.brandCopper, base.brandCopper);
    assert.equal(t.atlasFrame, base.atlasFrame);
    const fields = new Set([t.bg, t.surface, t.card, t.sheet, t.elevatedSurface, t.surfaceRaised,
      t.sheetHover, t.cardHover, t.tableHead, t.activeNav, t.callout, t.hero]);
    for (const canvas of fields) {
      for (const role of ["text", "textSec", "textMuted", "placeholder", "heading", "accent", "link",
        "danger", "info", "warning", "success"]) readable(t[role], canvas, role);
    }
    for (const role of ["textDisabled", "borderStrong", "focusRing"]) readable(t[role], t.bg, role, 3);
    for (const role of ["interactiveAccent", "interactiveAccentHover", "interactiveAccentPressed"]) {
      readable(t.onAccent, t[role], role);
    }
    readable(t.selectionText, t.selectionSurface, "selection");
    for (const role of ["success", "warning", "error", "info"]) {
      assert.equal(t[role + "Fg"], FUNCTIONAL[t.mode][role + "Fg"]);
      readable(t[role + "Fg"], t[role + "Bg"], role);
    }
    for (let i = 1; i <= 6; i++) readable(t["chart" + i], t.chartSurface, "chart", 3);
    const tags = matchingTags(raw);
    assert.equal(tags, matchingTags(raw));
    for (const [alias, name] of Object.entries(TAG_ALIAS)) assert.equal(tags[alias], tags[name]);
    for (const chip of new Set(Object.values(tags))) {
      for (const canvas of fields) readable(chip.fg, composite(chip.bg, canvas), "tag");
    }
  }
});

test("header and dock ink correction covers every 8-bit grey including the crossover", () => {
  for (let i = 0; i <= 255; i++) {
    const grey = "#" + i.toString(16).padStart(2, "0").repeat(3);
    for (const ink of ["#FFF4E8", "#0D0E0A", "#964292", grey]) {
      readable(legibleInk(ink, grey), grey, "bar");
    }
  }
});

test("a saturated mid-tone wash keeps the same tags readable on the plain and hovered card", () => {
  const raw = {preset:"deep-forest", paper:"#E43146", ink:"#5A344B", accent:"#001F79"};
  const t = lookPalette(raw);
  for (const chip of Object.values(matchingTags(raw))) {
    for (const field of [t.card, t.cardHover, t.activeNav]) readable(chip.fg, composite(chip.bg, field), "tag");
  }
});

test("custom ink, accents and chips account for the original linen and card veils", () => {
  for (const [preset, pixel] of [["landscape-day", "#D4C4A8"], ["monument-clay", "#DCD2BB"], ["porcelain", "#E5E0D7"], ["amber", "#ECDFBD"]]) {
    const raw = {preset, ink:"#F5F5F5", accent:"#EFEFEF"};
    const t = lookPalette(raw);
    for (const role of ["text", "textSec", "textMuted", "accent", "danger", "info", "warning", "success"]) {
      readable(t[role], pixel, role);
    }
    for (const chip of Object.values(matchingTags(raw))) readable(chip.fg, composite(chip.bg, pixel), "tag");
  }
});
