// Derive a reading palette, never mutate the original preset or the user's
// requested colors. Returning to a paper can then restore the exact hue.
import { contrast, luminance, composite } from "./contrast.js";
import { hexA, mixHex } from "./color.js";
import { CHART, FUNCTIONAL, brandInkOn, resolvePresetId, resolveTheme } from "./themeRegistry.js";
import { MATERIAL_RECIPES } from "./themeMaterials.js";
import { TAG_ALIAS, TAG_TONES, makeTagsFor } from "./theme.js";
import { cleanHex } from "./lookStorage.js";

const black = "#000000", white = "#FFFFFF";
// At this luminance pure black and white have equal contrast against paper.
// Keep the inline, pre-React document bootstrap in step with this threshold.
const crossover = Math.sqrt(.0525) - .05;
const palettes = new Map(), tags = new WeakMap();

function pole(background) {
  return luminance(background) >= crossover ? black : white;
}

function tightestSurface(grounds, end) {
  return grounds.reduce((a, b) => contrast(end, a) < contrast(end, b) ? a : b);
}

// Keep a small reserve against the grain without stripping all hue from
// a mid-tone page where even black or white only just passes.
function target(bg, preferred) {
  return Math.min(preferred, 4.5 + .75 * (contrast(pole(bg), bg) - 4.5));
}

// A monotonic path toward black or white keeps hue, including for colors near
// the crossover where the strongest possible contrast is only about 4.58.
export function legibleInk(preferred, background, minimum = 4.5) {
  const end = pole(background);
  const ink = cleanHex(preferred);
  if (!ink) return end;
  if (contrast(ink, background) >= minimum) return ink;
  if (contrast(end, background) <= minimum) return end;
  let lo = 0, hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (contrast(mixHex(ink, end, mid), background) >= minimum) hi = mid;
    else lo = mid;
  }
  return mixHex(ink, end, hi);
}

// The editor sample and contrast checks use the same paper as the card.
export function exercisePaper(t, line, shorts) {
  const paper = t.bg || t.background;
  const plate = t.card || paper;
  // Custom ink can have the opposite polarity from the rest of the theme.
  if ((line && contrast(line, plate) < 4.5) || (shorts && contrast(shorts, plate) < 3)) return paper;
  return plate;
}

// Ease off a tint before letting selection or hover obscure its label.
function wash(canvas, hue, percent, inks) {
  const end = pole(canvas);
  for (let i = percent; i > 0; i--) {
    const bg = mixHex(canvas, hue, i / 100);
    // Tags can span the normal and hovered card. Even a small wash on a
    // mid-tone paper can otherwise flip their preferred ink polarity.
    if (pole(bg) === end && inks.every(ink => contrast(ink, bg) >= 4.5)) return bg;
  }
  return canvas;
}

// Darkest sampled linen fibre on the shared 768px grid. The original field
// and cards can have different veils, even when their flat colors agree.
function linenLimit(id, base) {
  const recipe = MATERIAL_RECIPES[id];
  if (recipe?.field !== "linen") return base.background;
  const fibre = "#D4C4A8", veil = recipe.cardVeil ?? .58;
  return tightestSurface([
    base.background,
    mixHex(fibre, recipe.fieldTint || base.background, recipe.fieldVeil),
    mixHex(fibre, base.card, veil), mixHex(fibre, base.documentSurface, veil),
  ], black);
}

function derive(id, base, paper, ink, accent) {
  const bg = paper || base.background;
  const end = pole(bg);
  const mode = end === black ? "light" : "dark";
  const card = paper || base.card;
  const sheet = paper || base.documentSurface;
  // Fixed themes can have a brighter sheet on dark paper. Fit to the
  // least favorable surface and reserve margin for the actual grain.
  const surfaces = paper ? [paper] : [bg, card, sheet, base.surface, base.elevatedSurface];
  const field = tightestSurface(surfaces, end);
  // Convert the measured contrast requirement to the flat field. Keep a
  // small rounding margin without darkening custom paper unnecessarily.
  const limit = paper || (mode === "light" ? linenLimit(id, base) : field);
  const minimum = target(field, Math.max(5.25, 4.55 * contrast(field, limit)));
  const fit = value => legibleInk(value, field, minimum);
  const suggested = mode === base.mode ? base.text : mixHex(base.text, end, .88);
  const text = ink ? fit(ink) : legibleInk(suggested, field, target(field, 7));
  const secondary = fit(mixHex(text, bg, .23));
  const muted = fit(mixHex(text, bg, .38));
  const disabled = legibleInk(mixHex(text, bg, .54), field, 3);
  const action = fit(accent || base.interactiveAccent);
  const onAction = legibleInk(brandInkOn(action), action);
  const status = FUNCTIONAL[mode];
  const danger = fit(status.errorFg), info = fit(status.infoFg);
  const success = fit(status.successFg), warning = fit(status.warningFg);
  const inks = [text, secondary, muted, action, danger, info, success, warning];
  const hover = wash(bg, action, 6, inks);
  const selection = wash(bg, action, 22, [text]);
  const active = wash(bg, action, 10, inks);
  const hair = hexA(text, .16);
  const chart = CHART[mode].series.map(c => legibleInk(c, bg, 3));

  // Sidebar and brand roles remain bound to the preset. The mobile header
  // and dock use their own foreground/background pairs in lookDesign.
  return Object.freeze({
    ...base, ...status,
    mode, polarity: mode,
    background: bg, bg, card, sheet, documentSurface: sheet,
    surface: paper || base.surface, surfaceMuted: hover,
    surfaceRaised: paper || base.surfaceRaised, elevatedSurface: paper || base.elevatedSurface,
    text, heading: text, textSec: secondary, textSecondary: secondary, textMuted: muted,
    placeholder: muted, placeholderText: muted, placeholderStrong: secondary,
    textDisabled: disabled, sage: secondary, sand: secondary, inkSand: secondary,
    border: hexA(text, .30), borderStrong: disabled, borderSoft: hair, divider: hair,
    interactiveAccent: action, interactiveAccentHover: action, interactiveAccentPressed: action,
    interactiveOnAccent: onAction, accent: action, onAccent: onAction, focusRing: action,
    accentInk: action, link: action, linkHover: action,
    cardHover: hover, sheetHover: hover, callout: hover, tableHead: hover,
    activeNav: active, selectionSurface: selection, selectionText: text,
    hero: active, heroInk: text, heroInkSoft: secondary, heroLine: hexA(action, .42),
    frameOuter: secondary, frameInner: bg, frameRail: action, frameHighlight: action,
    danger, info, success, warning,
    chart1: chart[0], chart2: chart[1], chart3: chart[2], chart4: chart[3],
    chart5: chart[4], chart6: chart[5], chartSurface: bg, grid: hair, axis: secondary,
  });
}

function presetOf(raw) {
  const id = typeof raw === "string" ? raw : raw?.preset;
  return resolvePresetId(typeof id === "string" ? id : undefined);
}

export function lookPalette(raw) {
  const id = presetOf(raw);
  const base = resolveTheme(id);
  const paper = cleanHex(raw?.paper), ink = cleanHex(raw?.ink), accent = cleanHex(raw?.accent);
  if (!paper && !ink && !accent) return base;
  const key = [id, paper, ink, accent].join(":");
  if (palettes.has(key)) return palettes.get(key);
  const palette = derive(id, base, paper, ink, accent);
  // Dragging a color picker can produce hundreds of intermediate shades.
  if (palettes.size >= 48) palettes.delete(palettes.keys().next().value);
  palettes.set(key, palette);
  return palette;
}

export function matchingTags(raw) {
  const t = lookPalette(raw), id = presetOf(raw);
  if (t === resolveTheme(id)) return makeTagsFor(id);
  if (tags.has(t)) return tags.get(t);
  const grounds = [...new Set([t.bg, t.card, t.sheet, t.elevatedSurface, t.cardHover, t.activeNav])];
  if (!cleanHex(raw?.paper)) grounds.push(linenLimit(id, t));
  const poleColor = t.mode === "light" ? black : white;
  const field = tightestSurface(grounds, poleColor);
  const minimum = target(field, 5.5);
  const chips = {};
  for (const [name, hue] of Object.entries(TAG_TONES[t.mode])) {
    const fg = legibleInk(hue, field, minimum);
    let alpha = t.mode === "light" ? 10 : 12;
    while (alpha > 0 && !grounds.every(canvas => contrast(fg, composite(hexA(fg, alpha / 100), canvas)) >= 4.5)) alpha--;
    chips[name] = Object.freeze({ fg, bg: hexA(fg, alpha / 100) });
  }
  for (const [alias, name] of Object.entries(TAG_ALIAS)) chips[alias] = chips[name];
  tags.set(t, Object.freeze(chips));
  return chips;
}
