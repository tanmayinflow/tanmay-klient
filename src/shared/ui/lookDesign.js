import { contourVars } from "./lookContours.js";
import { contrast } from "./contrast.js";
import { mixHex } from "./color.js";
import { lookPalette, legibleInk, exercisePaper } from "./lookPalette.js";
import { lookPaperVars } from "./lookPaper.js";
import { lookFinishVars } from "./lookFinish.js";
import { davidInk, shortsOpacity } from "./davidArt.js";
import { normalizeLook, lookKey, CUSTOM_LOOK_IDS, DEFAULT_BODY_OPACITY } from "./lookStorage.js";
import { GLASS_TEMPLATE } from "./lookGlass.js";

// Soft and bold headers, followed by the four panes in SVG order.
const signature = ["#e6ceaf", "#24211f", "#607e8b", "#c9a15f", "#ae705e", "#718977"];
const tones = {
  notebook: ["#e1c9aa", "#292622", "#8f7456", "#c99455", "#985844", "#919069"],
  porcelain: ["#cddbee", "#253c63", "#476796", "#c79b5a", "#aa6e52", "#76a094"],
  amber: ["#f2d38a", "#503516", "#8d6a43", "#d59421", "#aa5a28", "#918b58"],
  terracotta: ["#e4bc9e", "#823c28", "#a45a39", "#e1b368", "#9c3d2e", "#a38a55"],
  blackberry: ["#482c3f", "#21131d", "#b37984", "#dea786", "#a74b68", "#866078"],
  "deep-forest": ["#2a4032", "#142119", "#6d8355", "#d2a162", "#b7613a", "#8e9a60"],
  "landscape-day": signature,
  "landscape-night": ["#37322b", "#1c1c1a", ...signature.slice(2)],
  "monument-clay": ["#d4c9bd", "#262f38", "#4d6b8e", "#c4a584", "#a7634b", "#7898a5"],
  "sand-burnt-earth": ["#e6d3ac", "#233044", "#4b6688", "#c8ab78", "#9b5947", "#7c7859"],
  "garnet-slate": ["#eac7b4", "#303e48", "#5f788e", "#cd967e", "#954343", "#84687a"],
  "signature-day": ["#dfcfbb", "#25231f", "#58717a", "#c08445", "#84505a", "#7c8c6e"],
};

// Existing presets retain their exact twelve gradient stops in the preview.
const classicStops = {
  "landscape-day": "#4c6978 #728d96 #5d7784 #aa793e #d4af69 #bc904f #985b4d #b97e6c #aa6b5b #566f61 #819582 #677e6d",
  "monument-clay": "#3e5c82 #5c82a0 #4d6b8e #b08f72 #dec39e #c4a584 #95533d #b6765c #a7634b #6a8797 #8fb1bb #7898a5",
  "garnet-slate": "#4f6a82 #728fa0 #5f788e #b8806f #e9b495 #cd967e #833336 #a55651 #954343 #765968 #9a8094 #84687a",
  "sand-burnt-earth": "#3c587c #5a7d9b #4b6688 #b69466 #e0ca93 #c8ab78 #894939 #aa6c57 #9b5947 #6a6a4c #978e70 #7c7859",
  "signature-day": "#47636e #6e868c #58717a #ad6d36 #d9a35d #c08445 #73414c #936269 #84505a #697d62 #98a383 #7c8c6e",
};
const panes = new Map();
function glassImage(preset, fill, colors, accent) {
  if (fill === "none") return "none";
  const key = preset + "-" + fill + (fill === "tone" ? accent : "");
  if (!panes.has(key)) {
    const fixed = fill === "glass" && classicStops[preset === "landscape-night" ? "landscape-day" : preset];
    const stops = fixed ? fixed.split(" ") : colors.flatMap(color => {
      const hue = fill === "tone" ? accent : color;
      return [mixHex(hue, "#190e09", .22), mixHex(hue, "#fff5e6", .25), hue];
    });
    let index = 0;
    const svg = GLASS_TEMPLATE.replace(/stop-color="#[a-f0-9]{6}"/gi, () => 'stop-color="' + stops[index++] + '"');
    if (panes.size >= 32) panes.delete(panes.keys().next().value);
    panes.set(key, 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
  }
  return panes.get(key);
}

function ink(bg, ...choices) {
  return choices.find(c => c && contrast(c, bg) >= 4.5) ||
    (contrast("#000000", bg) > contrast("#ffffff", bg) ? "#000000" : "#ffffff");
}

// Both figures use a fixed ground. Blending with each theme's paper would
// change the selected tone at night. Zero leaves only the original drawing.
export function bodyVars(t, look = {}, line, fabric, fabricAlpha) {
  const dark = t.mode === "dark";
  const tone = look.muscleSkin || "#EFE8DD";
  const coverage = look.bodyOpacity ?? DEFAULT_BODY_OPACITY;
  const fill = mixHex("#D6C9B5", tone, coverage / 100);
  const skin = coverage ? fill : t.background || t.bg;
  const lightSkin = contrast("#000000", skin) >= contrast("#FFFFFF", skin);
  const outline = legibleInk(lightSkin ? "#121210" : "#FFF8EB", skin, 7);
  const muscle = legibleInk(lightSkin ? "#913F28" : "#F2A986", skin);
  // Keep the anatomy visible through highlights on mid-tone skin.
  let primary = .70;
  while (primary > .2 && contrast(outline, mixHex(skin, muscle, primary)) < 3) primary -= .04;
  const preferred = look.exerciseInk || davidInk(dark);
  const pencil = contrast(preferred, skin) >= 4.5 ? preferred : davidInk(!lightSkin);
  const shorts = coverage ? legibleInk(look.exerciseShorts || (dark ? "#48423D" : davidInk(false)), skin, 3) : fabric;
  let opacity = coverage ? (dark ? 1 : shortsOpacity(false)) : fabricAlpha;
  while (coverage && opacity < 1 && contrast(mixHex(skin, shorts, opacity), skin) < 3) {
    opacity = Math.min(1, opacity + .05);
  }
  return {
    "--look-body-fill": fill, "--look-body-opacity": coverage ? "1" : "0",
    "--look-body-ink": coverage ? legibleInk(pencil, skin) : line,
    "--look-body-shorts": shorts, "--look-body-shorts-opacity": opacity.toFixed(2),
    "--look-muscle-skin": tone, "--look-muscle-ink": outline, "--look-muscle-area": muscle,
    "--look-muscle-primary": primary.toFixed(2), "--look-muscle-secondary": (primary / 3).toFixed(2),
  };
}

// Use the same resolved colors in the sample pages and the real mobile layout.
export function lookVars(raw) {
  const look = normalizeLook(raw);
  const { preset, fill, head, dock } = look;
  const t = lookPalette(look);
  const [soft, bold, slate, ochre, clay, sage] = tones[preset];
  const paper = t.background;
  const figure = davidInk(t.mode === "dark");
  const exerciseInk = legibleInk(look.exerciseInk || figure, paper);
  const shorts = legibleInk(look.exerciseShorts || figure, paper, 3);
  const plate = exercisePaper(t, exerciseInk, shorts);
  let shortsAlpha = shortsOpacity(t.mode === "dark");
  while (shortsAlpha < 1 && [paper, plate].some(bg => contrast(mixHex(bg, shorts, shortsAlpha), bg) < 3)) {
    shortsAlpha = Math.min(1, shortsAlpha + .05);
  }
  // Only back the drawing with solid paper when the translucent card
  // could wash out a custom color. Normal drawings share the card's grain.
  const needsBacking = [t.sheet || paper, t.card || paper, mixHex(paper, t.text, .08)].some(bg =>
    contrast(exerciseInk, bg) < 4.5 || contrast(mixHex(bg, shorts, shortsAlpha), bg) < 3);
  const accent = ink(paper, t.interactiveAccent, t.text);
  const strong = CUSTOM_LOOK_IDS.includes(preset) ? bold : t.navigation;
  const gentle = look.paper ? mixHex(paper, accent, .14) : soft;
  const header = look.headerColor || (head === "paper" ? paper : head === "soft" ? gentle : strong);
  const bar = look.dockColor || (dock === "paper" ? paper : t.navigation);
  const line = preset === "notebook" && !look.paper && !look.ink
    ? "#67472e" : legibleInk(mixHex(t.text, slate, .32), paper, 3);
  const light = "#fff4e5";
  return {
    ...contourVars(look),
    "--look-paper": paper, "--look-text": t.text, "--look-accent": accent,
    "--look-exercise-ink": exerciseInk,
    "--look-exercise-shorts": shorts,
    "--look-exercise-paper": plate,
    ...(needsBacking ? { "--look-exercise-backing": paper } : {}),
    "--look-shorts-opacity": shortsAlpha.toFixed(2),
    ...bodyVars(t, look, exerciseInk, shorts, shortsAlpha),
    "--look-head": header, "--look-head-ink": ink(header, t.heading, t.navText, light, t.text),
    "--look-line": line,
    "--look-dock": bar, "--look-dock-ink": ink(bar, dock === "paper" ? t.text : t.navText, light, t.text),
    "--look-dock-accent": look.accent || look.dockColor
      ? legibleInk(accent, bar) : ink(bar, accent, mixHex(ochre, light, .52), light, t.text),
    "--look-glass": glassImage(preset, fill, [slate, ochre, clay, sage], accent),
    "--look-glass-opacity": fill === "tone" ? "0.22" : fill === "none" ? "0" : "1",
    "--look-c1": slate, "--look-c2": sage, "--look-c3": ochre, "--look-c4": clay,
  };
}

function documentVars(look, surface) {
  const vars = lookVars(look);
  const t = lookPalette(look);
  const bg = vars["--look-paper"], text = vars["--look-text"];
  const accent = vars["--look-accent"];
  return {
    ...vars,
    ...lookPaperVars(look, t),
    ...lookFinishVars({ ...look, surface: look.surface || surface }, t),
    ...(look.paper || look.ink || look.accent ? {
      "--tm-accent": accent, "--tm-mobile-action": accent,
      "--tm-on-accent": t.interactiveOnAccent, "--tm-mobile-on-action": t.interactiveOnAccent,
      "--tm-action-material": "none", "--tm-earth": accent, "--tm-on-earth": t.interactiveOnAccent,
      "--land-art-ink": t.heading,
      "--tm-mobile-card-wash": "color-mix(in srgb, " + text + " 6%, transparent)",
      "--tm-mobile-control-wash": "color-mix(in srgb, " + text + " 9%, transparent)",
      "--tm-mobile-soft-stroke": "color-mix(in srgb, " + text + " 22%, transparent)",
    } : {}),
    "--tm-mobile-glass-slate": vars["--look-c1"], "--tm-mobile-glass-sage": vars["--look-c2"],
    "--tm-mobile-glass-ochre": vars["--look-c3"], "--tm-mobile-glass-clay": vars["--look-c4"],
    "--tm-mobile-glass-lead": vars["--look-line"], "--tm-mobile-glass-image": "var(--look-glass)",
    "--tm-mobile-status-slate-ink": ink(bg, mixHex(text, vars["--look-c1"], .35), text),
    "--tm-mobile-status-sage-ink": ink(bg, mixHex(text, vars["--look-c2"], .35), text),
    "--tm-mobile-edge-shadow": "color-mix(in srgb, " + text + " 16%, transparent)",
  };
}

// Do not leave an inline color, texture or illustration override behind
// when moving from a customized recipe to a different or unedited one.
const previous = new WeakMap();
export function applyLook(root, raw, surface = "shadow") {
  if (!root) return;
  const look = normalizeLook(raw);
  const enabled = CUSTOM_LOOK_IDS.includes(look.preset) || lookKey(look) !== lookKey(look.preset);
  const old = previous.get(root);
  if (!enabled && !old && !root.hasAttribute?.("data-tm-look")) return;
  const attributes = {
    "data-tm-look": look.preset, "data-tm-line": look.line, "data-tm-fill": look.fill,
    "data-tm-head": look.headerColor ? "custom" : look.head,
    "data-tm-dock": look.dockColor ? "custom" : look.dock,
    "data-tm-dock-edge": look.dockEdge,
    "data-tm-art": look.art, "data-tm-card-opacity": look.cardOpacity,
  };
  for (const [key, value] of Object.entries(attributes)) {
    if (enabled && value != null) root.setAttribute(key, String(value));
    else root.removeAttribute?.(key);
  }
  const vars = enabled ? documentVars(look, surface) : {};
  for (const key of old || []) {
    if (!(key in vars)) root.style.removeProperty?.(key);
  }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  if (enabled) previous.set(root, Object.keys(vars));
  else previous.delete(root);
}
