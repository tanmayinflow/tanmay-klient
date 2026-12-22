import { hexA, mixHex } from "./color.js";
import { contrast } from "./contrast.js";
import { themeMaterialVars } from "./themeMaterials.js";

export const DEFAULT_PAPER_STRENGTH = 60;

// All paper surfaces and their samples use the same 768px background grid.
// Draw the fibres in small seamless tiles. Only the paper below the ink is
// affected, never the text, controls or illustrations painted on top.
const threadsX = [1.5, 5, 7, 9.5, 12, 14.5, 17.5, 21, 24.5, 27, 30, 32, 34.5, 37, 39.5, 42, 44.5, 47];
const weave = `<pattern id="cloth" width="48" height="48" patternUnits="userSpaceOnUse">
  <g stroke-dasharray="4 2 3 6 2 1 8 4 2 5 9 2" stroke-opacity=".64" stroke-width=".93">
    ${threadsX.map((x, i) => `<path d="M${x} 0v48M0 ${threadsX[(i * 13 + 7) % threadsX.length]}h48" stroke-dashoffset="${i * 11 % 48}"/>`).join("")}
  </g>
</pattern>`;

// Laid paper retains the horizontal wires and paired chain lines of the mould.
const wires = `<pattern id="wire" width="48" height="48" patternUnits="userSpaceOnUse">
  <path d="M0 2q24 .35 48 0M0 6q26 .5 48 0M0 10h48M0 14q24 -.4 48 0M0 18h48M0 22q20 .33 48 0M0 26q23 .5 48 0M0 30h48M0 34h48M0 38q21 -.6 48 0M0 42h48M0 46q24 .42 48 0" stroke-width="1.05" stroke-opacity=".74"/>
  <path d="M7.5 0v48M9 0v48" stroke-width=".8" stroke-opacity=".5"/>
</pattern>`;

// Short bits of pulp mingle with long, bent plant fibres. Wrap every stroke
// that straddles a boundary so the cut ends meet across adjacent tiles.
function handmade() {
  let seed = 43;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const strands = ["", "", ""];
  for (let i = 0; i < 123; i++) {
    const group = i < 15 ? 0 : i < 74 ? 1 : 2;
    const length = [17, 5, .5][group] + random() * [19, 8, 3][group];
    const angle = random() * Math.PI * 2;
    const x = Math.floor(random() * 256), y = Math.floor(random() * 256);
    const dx = Math.round(length * Math.cos(angle)), dy = Math.round(length * Math.sin(angle));
    const bend = (random() - .5) * length * .35;
    const cx = Math.round(dx * .5 - bend * Math.sin(angle)), cy = Math.round(dy * .5 + bend * Math.cos(angle));
    const offsets = start => start <= length + 2 ? [0, 256] : start >= 254 - length ? [0, -256] : [0];
    for (const ox of offsets(x)) for (const oy of offsets(y)) {
      strands[group] += `M${x + ox} ${y + oy}q${cx} ${cy} ${dx} ${dy}`;
    }
  }
  return `<pattern id="bast" width="256" height="256" patternUnits="userSpaceOnUse" stroke-linecap="round">
    <path d="${strands[0]}" stroke-width="1.03" stroke-opacity=".95" stroke-dasharray="11 .7 3 .7 8"/>
    <path d="${strands[1]}" stroke-width="1.15" stroke-opacity=".72"/>
    <path d="${strands[2]}" stroke-width="1.76" stroke-opacity=".8"/>
  </pattern>`;
}

// The crossing flips every other thread. A 96px repeat has 24 strands,
// so the last weft goes under the first warp at the seam just as it
// would in the middle. Vary thickness and the lift at individual slubs.
function flax() {
  const paths = ["", "", "", ""];
  const drift = [0, .35, -.26, -.43, .14, .48, .25, -.2];
  for (let i = 0; i < 24; i++) {
    const x = 2 + i * 4 + drift[i % 8];
    const y = 2 + i * 4 + drift[(5 * i + 1) % 8];
    const bend = .4 + (i % 5) * .17;
    paths[i % 2] += `M${x.toFixed(1)} 0q${bend.toFixed(1)} 24 0 48t0 48`;
    paths[2 + i % 2] += `M0 ${y.toFixed(1)}q24 -${bend.toFixed(1)} 48 0t48 0`;
  }
  return `<pattern id="flax" width="96" height="96" patternUnits="userSpaceOnUse">
    <g stroke-width="1.3" stroke-linecap="round" stroke-dasharray="3.1 4.9">
      ${paths.map((d, i) => `<path d="${d}" stroke-dashoffset="${[-.45, -4.45, -4.45, -.45][i]}" stroke-opacity="${i < 2 ? .74 : .53}"/>`).join("")}
    </g>
    <path d="M0 10h96M0 30h96M0 58h96M0 74h96M22 0v96M34 0v96M70 0v96M90 0v96" stroke-opacity=".27" stroke-width="1.25"/>
    <path d="M8 30h13m2 0h4M53 74h24M34 11v17M70 38v8" stroke-opacity=".46" stroke-linecap="round" stroke-width="1.85"/>
  </pattern>`;
}

// In a cold-pressed sheet the recesses are larger than the fine tooth on
// their edges. In linen the density varies predominantly along each yarn.
function fibreTile(type, white) {
  const c = white ? 1 : 0;
  const color = white ? "#fff" : "#000";
  const repeat = type === "handmade" ? 256 : 192;
  const shape = { handmade, laid: () => wires, flax, linen: () => weave }[type]?.() || "";
  const pattern = { handmade: "bast", laid: "wire", flax: "flax", linen: "cloth" }[type];
  const layers = {
    fine: [[".67", 1]],
    grain: [[".21 .26", .68], [".58", .6], [".062 .074", .19]],
    flax: [[".39 .021", .68], [".016 .42", .59], [".6", .29]],
    handmade: [[".032 .043", .27], [".39 .34", .32]],
    laid: [[".024 .32", .45], [".45 .59", .4]],
    linen: [[".56", .5]],
  }[type];
  // The earlier single-frequency grain is a separate finish. Keep the
  // watercolor recipe under its existing key so named looks don't change.
  const alpha = type === "fine" ? "2.1 .6 0 0 -1.08" : "3.2 .6 0 0 -1.65";
  const noise = layers.map(([freq, opacity], i) => `
    <filter id="f${i}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${41 + i * 12}" stitchTiles="stitch"/>
      <feColorMatrix values="0 0 0 0 ${c} 0 0 0 0 ${c} 0 0 0 0 ${c} ${alpha}"/>
    </filter>
    <pattern id="pulp${i}" width="${repeat}" height="${repeat}" patternUnits="userSpaceOnUse">
      <rect width="${repeat}" height="${repeat}" filter="url(#f${i})" opacity="${opacity}"/>
    </pattern>`).join("");
  const fill = id => `<rect width="768" height="768" fill="url(#${id})"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768">
    <defs>${noise}<g fill="none" stroke="${color}">${shape}</g></defs>
    ${pattern ? fill(pattern) : ""}${layers.map((_, i) => fill("pulp" + i)).join("")}
  </svg>`;
}

function svgUrl(source) {
  return 'url("data:image/svg+xml,' + encodeURIComponent(source.replace(/>\s+</g, "><")) + '")';
}

// No filter in the layer that adds extra threads above the original photo.
function threads(alpha, color = "#fff") {
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768">
    <defs><g stroke="${color}">${weave}</g></defs>
    <rect width="768" height="768" fill="url(#cloth)" opacity="${alpha.toFixed(3)}"/>
  </svg>`);
}

const tiles = new Map();
function tint(color, weight) {
  const wash = hexA(color, Number(weight.toFixed(4)));
  return "linear-gradient(" + wash + "," + wash + ")";
}

function relief(base, palette) {
  // On mid-tones a small change towards the ink can erase the remaining
  // contrast. In that case emboss towards the opposite end of the range.
  const dark = palette.polarity === "dark";
  const inks = [palette.text, palette.textSec, palette.textMuted, palette.link,
    palette.info, palette.success, palette.warning, palette.danger].filter(Boolean);
  for (const weight of [.1, .075, .05, .04, .03]) {
    const limit = mixHex(base, dark ? "#FFFFFF" : "#000000", weight);
    if (inks.every(ink => contrast(ink, limit) >= 4.54)) return { white: dark, weight };
  }
  return { white: !dark, weight: .22 };
}

function neutralPaper(type, base, palette, strength, swatch = false) {
  const { white, weight } = swatch
    ? { white: palette.polarity === "dark", weight: type === "handmade" ? .22 : .16 }
    : relief(base, palette);
  const key = type + (white ? "-light" : "-dark");
  if (!tiles.has(key)) tiles.set(key, svgUrl(fibreTile(type, white)));
  // A solid last layer prevents the same field being multiplied on html,
  // body, fixed ground and drawers. Slider movement only changes the wash.
  return [tint(base, 1 - weight * strength / 100), tiles.get(key), tint(base, 1)].join(", ");
}

// Enlarged, high-relief samples have no overlaid text. The live preview
// always uses the actual strength and the palette-specific contrast limit.
export function paperSample(look, palette) {
  if (look.texture === "plain") return "none";
  if (look.texture === "linen" && !look.paper) {
    const photo = themeMaterialVars(look.preset, palette)["--land-field"];
    return threads(.16, palette.polarity === "dark" ? "#fff" : "#000") + ", " + photo;
  }
  return neutralPaper(look.texture, palette.background, palette, 100, true);
}

export function lookPaperVars(look, palette) {
  const { paper, texture, strength = DEFAULT_PAPER_STRENGTH } = look;
  const flat = texture === "plain" || strength === 0;
  const type = ["fine", "grain", "laid", "handmade", "flax"].includes(texture) ? texture : "linen";
  const native = !paper && type === "linen";
  if (native && !flat && strength === DEFAULT_PAPER_STRENGTH) return {};

  const original = native && !flat ? themeMaterialVars(look.preset, palette) : null;
  const factor = (strength - DEFAULT_PAPER_STRENGTH) / (100 - DEFAULT_PAPER_STRENGTH);
  // The lightest ash fibres under the blackberry wash can take 3% white
  // before the weakest fitted ink drops below 4.5:1.
  const extra = original && factor > 0 ? threads(factor * (palette.polarity === "dark" ? .03 : .46)) : null;
  function layer(key, base) {
    if (flat) return "none";
    if (!original) return neutralPaper(type, base, palette, strength);
    // Keep the approved photograph intact at the default setting, even in
    // presets with no veil left to remove. Intensify those with a fine weave.
    return (extra || tint(base, 1 - strength / DEFAULT_PAPER_STRENGTH)) + ", " + original[key];
  }
  return {
    "--land-field": layer("--land-field", palette.background),
    "--land-card-material": layer("--land-card-material", palette.card),
    "--land-panel-material": layer("--land-panel-material", palette.documentSurface),
  };
}
