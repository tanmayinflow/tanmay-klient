import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const mirror = new URL("../src/shared/ui/lookPaper.js", import.meta.url);
const source = existsSync(mirror) ? mirror : new URL("../ui/lookPaper.js", import.meta.url);
const { lookPaperVars, paperSample, DEFAULT_PAPER_STRENGTH } = await import(source);
const { APPEARANCE_PRESET_IDS, resolveTheme } = await import(new URL("themeRegistry.js", source));
const { lookPalette } = await import(new URL("lookPalette.js", source));
const { themeMaterialVars } = await import(new URL("themeMaterials.js", source));
const { contrast, composite, parseColor } = await import(new URL("contrast.js", source));

const surfaces = ["--land-field", "--land-card-material", "--land-panel-material"];
const fibres = ["linen", "fine", "grain", "laid", "handmade", "flax"];
const svg = layer => decodeURIComponent(layer.match(/data:image\/svg\+xml,([^"]+)/)[1]);
const wash = layer => layer.match(/rgba\([^)]+\)/)[0];
const opacity = layer => Number(svg(layer).match(/<rect [^>]+ opacity="([\d.]+)"/)[1]);
const inks = ["text", "textSec", "textMuted", "link", "danger", "info", "success", "warning"];

test("untouched paper preserves each preset, zero and plain remove all three materials", () => {
  for (const preset of APPEARANCE_PRESET_IDS) {
    const p = resolveTheme(preset);
    assert.deepEqual(lookPaperVars({ preset }, p), {});
    assert.deepEqual(lookPaperVars({ preset, texture: "linen", strength: DEFAULT_PAPER_STRENGTH }, p), {});
    const flat = Object.fromEntries(surfaces.map(k => [k, "none"]));
    for (const texture of fibres) {
      assert.deepEqual(lookPaperVars({ preset, texture, strength: 0 }, p), flat);
    }
    assert.deepEqual(lookPaperVars({ preset, texture: "plain", strength: 100 }, p), flat);
  }
});

test("linen lightens the wash up to the preset and intensifies threads beyond it", () => {
  for (const preset of APPEARANCE_PRESET_IDS) {
    const p = resolveTheme(preset);
    const original = themeMaterialVars(preset, p);
    const [faint, medium, bold, full] = [1, 45, 70, 100].map(strength => lookPaperVars({ preset, strength }, p));
    for (const key of surfaces) {
      for (const layers of [faint, medium, bold, full]) assert.ok(layers[key].endsWith(original[key]));
      assert.ok(parseColor(wash(faint[key])).a > parseColor(wash(medium[key])).a);
      assert.ok(opacity(bold[key]) < opacity(full[key]));
    }
  }
});

test("custom paper keeps its color and reuses a distinct seamless tile per texture across slider movement", () => {
  const look = { preset: "landscape-night", paper: "#FAEDE3" };
  const p = lookPalette(look);
  const tiles = new Set();
  for (const texture of fibres) {
    const full = lookPaperVars({ ...look, texture, strength: 100 }, p);
    const faint = lookPaperVars({ ...look, texture, strength: 15 }, p);
    const tile = svg(full["--land-field"]);
    tiles.add(tile);
    assert.match(tile, /stitchTiles="stitch"/);
    assert.doesNotMatch(tile, /<image|<script|<animate|href=/);
    for (const key of surfaces) {
      assert.equal(svg(faint[key]), tile);
      assert.equal(full[key], full["--land-field"]);
      assert.doesNotMatch(full[key], /\.webp/);
      assert.ok(parseColor(wash(faint[key])).a > parseColor(wash(full[key])).a);
      assert.equal(composite(wash(full[key]), look.paper), look.paper);
    }
  }
  assert.equal(tiles.size, fibres.length);
  assert.deepEqual(lookPaperVars(look, p), lookPaperVars({ ...look, texture: "linen" }, p));
});

test("even opaque fibres protect ink on either side of the light/dark paper crossover", () => {
  for (const paper of ["#FAEDE3", "#777777", "#767676", "#737373", "#796F94", "#192129"]) {
    const look = { preset: "notebook", paper, ink: "#887170", accent: "#AD6C57" };
    const p = lookPalette(look);
    for (const texture of fibres) {
      const field = lookPaperVars({ ...look, texture, strength: 100 }, p)["--land-field"];
      const endpoint = svg(field).includes('values="0 0 0 0 1 ') ? "#FFFFFF" : "#000000";
      const limit = composite(wash(field), endpoint);
      for (const role of inks) {
        assert.ok(contrast(p[role], limit) >= 4.5, [paper, texture, role, limit].join(" "));
      }
    }
  }
});

test("bright threads on the lightest ash fibres leave room for fitted ink", () => {
  for (const preset of APPEARANCE_PRESET_IDS) {
    const look = { preset, ink: "#887170", accent: "#AD6C57", strength: 100 };
    const p = lookPalette(look);
    if (p.polarity !== "dark") continue;
    const original = themeMaterialVars(preset, p);
    const full = lookPaperVars(look, p);
    for (const key of surfaces) {
      const brightest = "#2C2928"; // Lightest ash pixel when painted at 768px.
      const base = original[key].includes("rgba") ? composite(wash(original[key]), brightest) : brightest;
      const limit = composite("rgba(255,255,255," + opacity(full[key]) + ")", base);
      for (const role of inks) assert.ok(contrast(p[role], limit) >= 4.5, [preset, key, role].join(" "));
    }
  }
});

test("plant fibres, laid wire, pressed grain and plain weave tile the field without external artwork", () => {
  for (const preset of ["notebook", "deep-forest"]) {
    const p = resolveTheme(preset);
    for (const texture of ["handmade", "flax", "fine", "grain", "laid"]) {
      const field = lookPaperVars({ preset, texture, strength: 100 }, p)["--land-field"];
      const source = svg(field);
      assert.ok(field.length < 7000);
      assert.doesNotMatch(field, /\.webp|\.png/);
      const sizes = [...source.matchAll(/<pattern [^>]+width="(\d+)" height="(\d+)"/g)];
      assert.ok(sizes.length > 0);
      for (const [, width, height] of sizes) {
        assert.equal(768 % Number(width), 0);
        assert.equal(768 % Number(height), 0);
      }
      if (texture === "handmade") {
        assert.match(source, /<pattern id="bast"/);
        assert.match(source, /M-\d+/);
      } else if (texture === "flax") {
        assert.match(source, /<pattern id="flax"/);
        assert.ok(source.includes('stroke-dashoffset="-4.45"'));
        assert.ok(source.includes('stroke-dashoffset="-0.45"'));
        assert.equal((source.match(/<feTurbulence /g) || []).length, 3);
      } else if (texture === "laid") {
        assert.match(source, /<pattern id="wire"/);
      } else if (texture === "fine") {
        assert.match(source, /baseFrequency="\.67"/);
        assert.match(source, /2\.1 \.6 0 0 -1\.08/);
        assert.equal((source.match(/<feTurbulence /g) || []).length, 1);
      } else {
        assert.match(source, /baseFrequency="\.21 \.26"/);
        assert.match(source, /baseFrequency="\.58"/);
        assert.match(source, /baseFrequency="\.062 \.074"/);
      }
    }
  }
});

test("zoomed samples show the same material independently of the strength currently being edited", () => {
  for (const preset of ["notebook", "blackberry"]) {
    const palette = resolveTheme(preset);
    for (const texture of ["plain", ...fibres]) {
      const sample = strength => paperSample({preset, texture, strength}, palette);
      assert.equal(sample(0), sample(100));
      if (texture === "plain") assert.equal(sample(60), "none");
      else if (texture === "linen") {
        assert.match(svg(sample(60)), /<pattern id="cloth"/);
        assert.ok(sample(60).endsWith(themeMaterialVars(preset, palette)["--land-field"]));
      }
      else assert.equal(svg(sample(60)), svg(lookPaperVars({preset, texture}, palette)["--land-field"]));
    }
  }
});
