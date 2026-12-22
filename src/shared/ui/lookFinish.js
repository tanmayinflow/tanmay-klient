import { hexA, mixHex } from "./color.js";
import { contrast, luminance } from "./contrast.js";
import { LANDSCAPE_ART } from "./landscape.js";

// The mobile drawings have different amounts of built-in shading.
const ROOM_WEIGHT = {
  praxe: 47, "praxe-client": 47, denik: 84, trenink: 79, zapisnik: 86,
  kompas: 55, oblasti: 55, cile: 55, prameny: 52, klienti: 82,
  hospodareni: 61, socsite: 64, kos: 47,
};

export function defaultArtPercent(room) {
  return Object.hasOwn(ROOM_WEIGHT, room) ? ROOM_WEIGHT[room] : 80;
}

export function defaultCardOpacity(surface, palette) {
  if (surface === "original") return 100;
  if (surface === "clear") return 0;
  if (palette.polarity === "dark") return 68;
  return surface === "veil" ? 42 : 38;
}

function percentage(value, fallback) {
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : fallback;
}

// Many themes use the paper itself as the card color. On a flat page the
// opacity slider needs a distinct wash. Protect secondary text and links too,
// especially with custom papers close to the light / dark crossover.
function wash(palette) {
  const { card, background, text, heading, textSec, textMuted, link, accentInk } = palette;
  if (card !== background) return card;
  const dark = palette.polarity === "dark";
  const lightness = luminance(background);
  if (lightness < .07 || lightness > .72) {
    const tint = mixHex(background, text, .08);
    const inks = [text, heading, textSec, textMuted, link, accentInk, palette.sage,
      palette.success, palette.warning, palette.danger, palette.info];
    if (inks.every(ink => !ink || contrast(ink, tint) >= 4.5)) return tint;
  }
  // Move away from the ink if moving toward it would compromise contrast.
  return mixHex(background, dark ? "#000000" : "#FFFFFF", .32);
}

// The sample card is local to the editor. Resolve its border and shadow from
// the draft's palette rather than inheriting the active document's colors.
function cardEdges(surface, p) {
  if (surface === "original") return [p.borderSoft, p.shadow || "none"];
  const dark = p.polarity === "dark";
  const clear = surface === "clear";
  const border = dark
    ? hexA(p.text, clear ? .12 : .11)
    : `color-mix(in srgb, ${p.borderSoft} ${clear ? 55 : 65}%, transparent)`;
  if (clear) return [border, "none"];
  const ink = p.shadowInk || p.heading;
  const edge = hexA(dark ? p.text : p.card, dark ? .05 : .28);
  const soft = hexA(ink, dark ? .28 : .08);
  const shadow = surface === "veil"
    ? `0 1px 2px ${hexA(ink, dark ? .2 : .05)}, 0 4px 10px -5px ${soft}`
    : `0 1px 3px ${soft}, 0 5px 12px -4px ${hexA(ink, dark ? .42 : .14)}`;
  return [border, `inset 0 1px ${edge}, ${shadow}`];
}

export function lookFinishVars(look, palette, room) {
  const { art, surface, cardOpacity } = look;
  const [border, shadow] = cardEdges(surface, palette);
  const opacity = percentage(cardOpacity, null);
  const alpha = opacity ?? defaultCardOpacity(surface, palette);
  return {
    "--look-art-opacity": String(percentage(art, defaultArtPercent(room)) / 100),
    "--look-card-fill": hexA(opacity === null ? palette.card : wash(palette), alpha / 100),
    "--look-card-shadow": shadow,
    "--look-card-border": border,
  };
}

export function lookFinishCss() {
  // Limit opacity to the decorative pseudo-element. The adjacent heading,
  // room icon, interactive moon and the terrain edge are independent.
  const drawings = [...Object.keys(LANDSCAPE_ART), "hospodareni"]
    .map(room => `[data-art-room="${room}"]`).join(",");
  const elements = ':is([data-tm-surface="card"],[data-tm-surface="row"])';
  // Match each exclusion with its own :not() to retain the specificity
  // of the existing surface rules, even if a mobile sheet loads last.
  const idle = ':not([data-tm-surface-active="true"]):not([data-tm-surface-editor="true"]):not([aria-disabled="true"]):not([aria-invalid="true"]):not(:disabled)';
  const outer = ':not(.tm-calcard,.tm-select-menu,[data-tm-surface="card"] *,[data-tm-surface="row"] *)';
  return `
@media screen {
  html[data-frame-grammar][data-tm-art] .tm-page[data-room] .tm-page-title:is(${drawings})::before {
    opacity: var(--look-art-opacity) !important;
  }
  /* The legacy roles own shadows, hairlines and nested faces. Only the
     actual backing changes, even when the Original style is in use. */
  html[data-tm-card-opacity][data-surface-style] ${elements}${idle}${outer} {
    /* The original card's opaque paper would hide the slider underneath.
       Suppress its material only here. Keep covers and other imagery intact. */
    --land-card-material: none;
    background-color: var(--look-card-fill) !important;
  }
}
`;
}
