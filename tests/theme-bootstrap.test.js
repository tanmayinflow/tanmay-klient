// GENERATED · SHARED PRODUCT CORE — do not edit inside an application repository.
// Canonical source: Work/web-application/repo-tests/theme-bootstrap.test.js
// Change it there, then run `npm run shared:sync` in the outer workspace.
// `npm run shared:check` fails the build when a mirror drifts from its hash.

// PŘED PRVNÍM VYKRESLENÍM.
//
// Vložený skript v `index.html` nastaví pole, barvu lišty, polaritu a ŘEČ
// RÁMŮ dřív, než React vůbec začne. Nese vlastní kopie map z rejstříku —
// a právě proto se tu každá z nich kontroluje proti živému rejstříku:
// pole, lišta (Monument má tmavý plášť), noční seznam, gramatiky, migrační
// tabulka zrušených palet V2 i rodin V1. A CSP otisk, bez kterého by se
// aplikace vůbec neotevřela.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXED_PRESET_IDS, PRESET_FIELDS, PRESET_THEME_COLORS, PRESET_GRAMMARS, appearancePreset } from "../src/shared/ui/themeRegistry.js";


const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const worker = readFileSync(join(root, "worker/index.js"), "utf8");

const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];

test("index.html má právě jeden vložený skript a CSP na něj sedí", () => {
  assert.equal(inline.length, 1);
  const hash = "sha256-" + createHash("sha256").update(inline[0][1], "utf8").digest("base64");
  const inCsp = worker.match(/INDEX_INLINE_SCRIPT_HASH = "([^"]+)"/);
  assert.ok(inCsp, "Worker musí otisk nést");
  assert.ok(readFileSync(join(root, "public/_headers"), "utf8").includes(hash), "statická CSP musí nést stejný otisk");
  assert.equal(inCsp[1], hash, "otisk v CSP nesedí na skript · aplikace by se neotevřela");
});

test("mapa polí sedí na rejstřík, vzhled po vzhledu", () => {
  const src = inline[0][1];
  for (const id of FIXED_PRESET_IDS) {
    const m = src.match(new RegExp(`"${id}"\\s*:\\s*"(#[0-9A-Fa-f]{6})"`));
    assert.ok(m, `pre-paint nezná vzhled ${id}`);
    assert.equal(m[1].toUpperCase(), PRESET_FIELDS[id].toUpperCase(), `${id}: pole se rozešlo`);
  }
});

test("lišta prohlížeče: kde se liší od pole, pre-paint to ví", () => {
  const src = inline[0][1];
  const tc = src.match(/var TC = \{([^}]*)\}/);
  assert.ok(tc, "pre-paint nemá mapu lišty");
  for (const id of FIXED_PRESET_IDS) {
    if (PRESET_THEME_COLORS[id] !== PRESET_FIELDS[id]) {
      assert.match(tc[1], new RegExp(`"${id}"\\s*:\\s*"${PRESET_THEME_COLORS[id]}"`, "i"), id);
    } else {
      assert.ok(!tc[1].includes(`"${id}"`), `${id} v mapě lišty nemá co dělat`);
    }
  }
});

test("noční seznam a gramatiky sedí na rejstřík", () => {
  const src = inline[0][1];
  const dark = FIXED_PRESET_IDS.filter((id) => appearancePreset(id).polarity === "dark");
  const list = src.match(/var N = \[([^\]]*)\]/);
  assert.ok(list);
  const claimed = list[1].split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean);
  assert.deepEqual(claimed.sort(), [...dark].sort());
  const g = src.match(/var G = \{([^}]*)\}/);
  assert.ok(g, "pre-paint nezná řeči rámů");
  for (const id of FIXED_PRESET_IDS) {
    if (PRESET_GRAMMARS[id] !== "none") {
      assert.match(g[1], new RegExp(`"${id}"\\s*:\\s*"${PRESET_GRAMMARS[id]}"`), id);
    }
  }
  assert.match(src, /data-frame-grammar/, "gramatika se musí nastavit před prvním paintem");
});



test("skript nesahá na nic, co v tu chvíli ještě neexistuje", () => {
  const src = inline[0][1];
  assert.ok(!/\bimport\b/.test(src));
  assert.ok(!/=>/.test(src), "pre-paint zůstává v ES5");
});

function firstPaint(values, hostname = "example.test", search = "") {
  const attrs = {}, body = {}, style = {}, metadata = {};
  runInNewContext(inline[0][1], {
    localStorage: { getItem: key => values[key] ?? null },
    window: { location: { hostname, search } },
    URLSearchParams,
    document: {
      documentElement: {
        setAttribute: (key, value) => { attrs[key] = value; },
        style: Object.assign(style, { setProperty: (key, value) => { style[key] = value; } }),
      },
      body: { style: body },
      querySelector: () => ({ setAttribute: (key, value) => { metadata[key] = value; } }),
    },
  });
  assert.equal(style.backgroundColor, body.background);
  assert.equal(style["color-scheme"], attrs["data-color-mode"]);
  return { preset: attrs["data-appearance"], surface: attrs["data-surface-style"], mode: attrs["data-color-mode"],
    paper: body.background, tint: metadata.content };
}

test("Vlastní papír určuje pole a režim před prvním vykreslením, inkoust režim nepřepíná", () => {
  for (const [paper, mode] of [["#111111", "dark"], ["#FFFCFA", "light"], ["#757575", "dark"],
    ["#767676", "light"], ["#00FF00", "light"], ["#0000FF", "dark"]]) {
    const preset = mode === "dark" ? "landscape-day" : "deep-forest";
    const look = { preset, paper: paper.toLowerCase(), ink: paper, surface: "clear" };
    const storage = { "tm-appearance-v3": JSON.stringify({ preset, look }), "tm-surface-style-v1": "shadow" };
    assert.deepEqual(firstPaint(storage), { preset, surface: "clear", mode, paper, tint: paper });
  }
});

test("Náhled předlohy, stará data a neplatné barvy nemění výchozí papír", () => {
  const preset = "landscape-day";
  const expected = { preset, mode: "light", surface: "veil", paper: PRESET_FIELDS[preset], tint: PRESET_THEME_COLORS[preset] };
  const make = (outer, look, key = "tm-appearance-v3") => ({
    [key]: JSON.stringify({ preset: outer, look }), "tm-surface-style-v1": "veil",
  });
  const look = { preset, paper: "#181712", surface: "original" };
  assert.deepEqual(firstPaint(make("old-id", look)), expected);
  assert.deepEqual(firstPaint(make("old-id", { ...look, preset: "old-id" })), expected);
  assert.deepEqual(firstPaint(make(preset, { ...look, preset: "amber" })), expected);
  assert.deepEqual(firstPaint(make(preset, look, "tm-appearance-v2")), expected);
  assert.deepEqual(firstPaint(make(preset, look), "localhost", "?previewAppearance=" + preset), expected);
  for (const paper of ["red", "#fff", "#00000000", "#000000 ", "url(bad)", ["#000000"], null]) {
    assert.deepEqual(firstPaint(make(preset, { preset, ink: "#FFFFFF", paper, surface: "invalid" })), expected);
  }
  const production = firstPaint(make(preset, look), "example.test", "?previewAppearance=amber");
  assert.deepEqual(production, { preset, mode: "dark", surface: "original", paper: look.paper, tint: look.paper });
});

test("Uložené odstíny zůstanou jen u shodných starších předloh", () => {
  for (const [retired, preset] of [["rose-garden", "porcelain"], ["sage", "amber"]]) {
    const paint = (outer, inner) => firstPaint({
      "tm-appearance-v3": JSON.stringify({ preset: outer, look: { preset: inner, paper: "#181712", surface: "clear" } }),
    });
    const standard = { preset, mode: "light", surface: "shadow", paper: PRESET_FIELDS[preset], tint: PRESET_THEME_COLORS[preset] };
    const custom = { preset, mode: "dark", surface: "clear", paper: "#181712", tint: "#181712" };
    assert.deepEqual(paint(retired, retired), custom);
    assert.deepEqual(paint(preset, preset), custom);
    assert.deepEqual(paint(retired, preset), standard);
    assert.deepEqual(paint(preset, retired), standard);
    assert.deepEqual(paint(retired, undefined), standard);
  }
});
