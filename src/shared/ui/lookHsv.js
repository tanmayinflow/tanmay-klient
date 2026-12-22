import { cleanHex } from "./lookStorage.js";

export function parsePigment(text, allowShort = false) {
  const digits = text.trim().replace(/^#/, "");
  const full = allowShort && digits.length === 3 ? digits.replace(/./g, "$&$&") : digits;
  return cleanHex("#" + full);
}

// Keep the angle on the neutral axis and the saturation at black. Otherwise
// the first drag back out of white or black unexpectedly turns the paint red.
export function hexToHsv(hex, last = {}) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const high = Math.max(r, g, b);
  const span = high - Math.min(r, g, b);
  let h = last.h ?? 0;
  if (span) {
    const sector = high === r ? (g - b) / span :
      high === g ? 2 + (b - r) / span : 4 + (r - g) / span;
    h = (sector * 60 + 360) % 360;
  }
  return { h, s: high ? 100 * span / high : last.s ?? 0, v: 100 * high / 255 };
}

const clamp = n => Math.min(100, Math.max(0, n));

export function hsvToHex({ h, s, v }) {
  const value = clamp(v) / 100;
  const chroma = value * clamp(s) / 100;
  const sector = ((h % 360) + 360) % 360 / 60;
  const slope = chroma * (1 - Math.abs(sector % 2 - 1));
  const channels = [
    [chroma, slope, 0], [slope, chroma, 0], [0, chroma, slope],
    [0, slope, chroma], [slope, 0, chroma], [chroma, 0, slope],
  ][Math.floor(sector)];
  const floor = value - chroma;
  const byte = n => Math.round((floor + n) * 255).toString(16).padStart(2, "0");
  return "#" + channels.map(byte).join("").toUpperCase();
}

// Client coordinates and the bounding rect share the same scale, including
// when the phone preview has been shrunk to fit a narrow desktop pane.
export function shadePosition({ clientX, clientY }, rect) {
  return {
    s: clamp(100 * (clientX - rect.left) / rect.width),
    v: clamp(100 * (1 - (clientY - rect.top) / rect.height)),
  };
}
