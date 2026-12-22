import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";

const mirror = new URL("../src/shared/ui/lookFinish.js", import.meta.url);
const source = existsSync(mirror) ? mirror : new URL("../ui/lookFinish.js", import.meta.url);
const { defaultArtPercent, defaultCardOpacity, lookFinishVars, lookFinishCss } = await import(source);
const { parseColor, contrast, composite } = await import(new URL("contrast.js", source));
const { APPEARANCE_PRESETS, resolveTheme } = await import(new URL("themeRegistry.js", source));
const { lookPalette } = await import(new URL("lookPalette.js", source));

test("decorative strength has per-room mobile defaults and explicit zero survives", () => {
  const p = resolveTheme("notebook");
  for (const [room, value] of [["praxe", 47], ["denik", 84], ["trenink", 79]]) {
    assert.equal(defaultArtPercent(room), value);
    for (const art of [undefined, 0, 1, 50, 100, -1, 101, "0.5", NaN]) {
      const expected = Number.isInteger(art) && art >= 0 && art <= 100 ? art : value;
      assert.equal(lookFinishVars({ art }, p, room)["--look-art-opacity"], String(expected / 100));
    }
  }
});

test("card depth and opacity work independently for every palette", () => {
  for (const { id, palette } of APPEARANCE_PRESETS) {
    const dark = palette.polarity === "dark";
    for (const [surface, fallback] of [["original", 100], ["veil", dark ? 68 : 42],
      ["shadow", dark ? 68 : 38], ["clear", 0]]) {
      assert.equal(defaultCardOpacity(surface, palette), fallback, id);
      const initial = lookFinishVars({ surface }, palette);
      assert.equal(parseColor(initial["--look-card-fill"]).a, fallback / 100);
      assert.equal(initial["--look-card-shadow"] === "none", surface === "clear");
      for (const cardOpacity of [0, 1, 25, 68, 100, "25", -1, Infinity]) {
        const vars = lookFinishVars({ surface, cardOpacity }, palette);
        const expected = [0, 1, 25, 68, 100].includes(cardOpacity) ? cardOpacity : fallback;
        assert.equal(parseColor(vars["--look-card-fill"]).a, expected / 100);
        assert.equal(vars["--look-card-shadow"], initial["--look-card-shadow"]);
        assert.equal(vars["--look-card-border"], initial["--look-card-border"]);
      }
    }
    const solid = lookFinishVars({ cardOpacity: 100 }, palette)["--look-card-fill"];
    assert.notEqual(composite(solid, palette.background), palette.background, id);
  }
});

test("a wash on paper preserves reading contrast, including custom middle grays", () => {
  const custom = ["#000000", "#FFFFFF", "#737373", "#757575", "#767676",
    "#777777", "#826B95", "#794215", "#DF95AD", "#D7FFE4"].map(paper =>
    lookPalette({ preset: "notebook", paper, ink: paper, accent: "#EEFABF" }));
  for (const p of [...APPEARANCE_PRESETS.map(s => s.palette), ...custom]) {
    for (const cardOpacity of [0, 10, 25, 40, 50, 60, 75, 90, 100]) {
      const fill = lookFinishVars({ cardOpacity }, p)["--look-card-fill"];
      const card = composite(fill, p.background);
      for (const role of ["text", "heading", "textSec", "textMuted", "link", "accentInk", "sage"]) {
        assert.ok(contrast(p[role], card) >= 4.5, [p.background, role, cardOpacity].join(" "));
      }
    }
  }
});

test("only opted-in decorative masks and idle outer card backgrounds are adjusted", () => {
  const css = lookFinishCss();
  const [ink, card] = css.split("html[data-tm-card-opacity]");
  assert.ok(ink.includes("[data-tm-art]") && ink.includes(".tm-page-title") && ink.includes("::before"));
  assert.ok(ink.includes("opacity: var(--look-art-opacity) !important;"));
  for (const target of ['data-tm-surface="card"', 'data-tm-surface="row"']) assert.ok(card.includes(target));
  for (const flag of ["data-tm-surface-active", "data-tm-surface-editor", "aria-disabled", "aria-invalid"]) {
    assert.ok(card.includes(`:not([${flag}="true"])`));
  }
  assert.ok(card.includes("--land-card-material: none;"));
  assert.ok(card.includes("background-color: var(--look-card-fill) !important;"));
  assert.doesNotMatch(card, /(?:opacity|filter|box-shadow|background-image)\s*:/);
  assert.doesNotMatch(css, /\.tm-page-icon|\.tg-moon|::after|data-source-cover|data-tm-surface="control"/);
});
