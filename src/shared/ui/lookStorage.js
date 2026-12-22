// Only the visual recipe is portable between presets and the local gallery.
// In particular, keep the current selection independent of saved names and IDs.
import { DEFAULT_PRESET, resolvePresetId } from "./themeRegistry.js";
import { LOOK_LINES } from "./lookContours.js";

export const SAVED_LOOKS_KEY = "tm-saved-looks-v1";
export const MAX_SAVED_LOOKS = 30;
export const MAX_LOOK_NAME_LENGTH = 30;
export const DEFAULT_BODY_OPACITY = 60;

const classic = { line: "terrain", fill: "glass", head: "bold", dock: "contrast" };
const designs = {
  notebook: { line: "terrain", fill: "none", head: "paper", dock: "contrast" },
  porcelain: { line: "wave", fill: "none", head: "soft", dock: "paper" },
  amber: { line: "ridge", fill: "none", head: "soft", dock: "paper" },
  terracotta: { line: "terrain", fill: "tone", head: "bold", dock: "contrast" },
  blackberry: { line: "terrain", fill: "tone", head: "soft", dock: "paper" },
  "deep-forest": classic,
};
export const CUSTOM_LOOK_IDS = Object.freeze(Object.keys(designs));

// Keep the original collection in its familiar order after the unfilled notebook.
// The first tile is independent of the installed or default theme.
export const FEATURED_LOOK_IDS = Object.freeze([
  "notebook", "landscape-day", "landscape-night", "monument-clay",
  "sand-burnt-earth", "garnet-slate", "signature-day",
]);

export const LOOK_COLORS = Object.freeze(["paper", "ink", "accent", "headerColor", "dockColor", "exerciseInk", "exerciseShorts", "muscleSkin"]);
export const LOOK_SURFACES = Object.freeze(["original", "veil", "shadow", "clear"]);

export function cleanHex(raw) {
  return typeof raw === "string" && /^#[a-f0-9]{6}$/i.test(raw) ? raw.toUpperCase() : undefined;
}

export function normalizeLook(raw) {
  const id = typeof raw === "string" ? raw : raw?.preset;
  const preset = typeof id === "string" ? resolvePresetId(id) : DEFAULT_PRESET;
  const base = designs[preset] || classic;
  const line = LOOK_LINES.includes(raw?.line) ? raw.line : base.line;
  // The colored panes follow only the three contours of the terrain.
  const fill = ["glass", "tone", "none"].includes(raw?.fill) ? raw.fill : base.fill;
  const head = ["paper", "soft", "bold"].includes(raw?.head) ? raw.head : base.head;
  const dock = ["paper", "contrast"].includes(raw?.dock) ? raw.dock : base.dock;
  // Omitted values inherit the original materials, room artwork and device
  // surface style. Preserve this distinction in old saves, including exact 0.
  const look = { preset, line, fill: line === "terrain" ? fill : "none", head, dock };
  for (const key of LOOK_COLORS) {
    const color = cleanHex(raw?.[key]);
    if (color) look[key] = color;
  }
  if (["match", "deckle", "straight"].includes(raw?.dockEdge)) look.dockEdge = raw.dockEdge;
  const texture = raw?.texture === "marble" ? "flax" : raw?.texture;
  if (["plain", "linen", "fine", "grain", "laid", "handmade", "flax"].includes(texture)) look.texture = texture;
  for (const key of ["strength", "art", "cardOpacity", "bodyOpacity"]) {
    const value = raw?.[key];
    if (Number.isInteger(value) && value >= 0 && value <= 100) look[key] = value;
  }
  if (LOOK_SURFACES.includes(raw?.surface)) look.surface = raw.surface;
  if (look.texture === "plain") delete look.strength;
  return look;
}

export function lookKey(raw) {
  return JSON.stringify(normalizeLook(raw));
}

// Skin and coverage belong to the figures, independent of the selected paper.
// Keep the saved theme untouched while previewing or applying another palette.
export function withBodySettings(target, current) {
  const { muscleSkin, bodyOpacity } = normalizeLook(current);
  return normalizeLook({ ...normalizeLook(target), muscleSkin, bodyOpacity });
}

// A color override is independent from the underlying preset. Picking a
// new palette replaces its colors together, keeping the other adjustments.
export function editLook(raw, field, value) {
  const next = { ...normalizeLook(raw), [field]: value };
  if (field === "preset") for (const key of LOOK_COLORS) if (key !== "muscleSkin") delete next[key];
  if (field === "head") delete next.headerColor;
  if (field === "dock") delete next.dockColor;
  if (field === "surface") delete next.cardOpacity;
  if (field === "texture" && value !== "plain" && next.strength === 0) delete next.strength;
  return normalizeLook(next);
}

function cleanName(value) {
  if (typeof value !== "string") return "";
  const name = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (name.length > MAX_LOOK_NAME_LENGTH || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return "";
  // Exclude malformed text and invisible directional overrides in a one-line label.
  return /[\p{Cc}\p{Cs}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/u.test(name) ? "" : name;
}

function validItems(list) {
  const result = [], ids = new Set(), names = new Set();
  for (const raw of list) {
    if (result.length === MAX_SAVED_LOOKS) break;
    const id = raw?.id, name = cleanName(raw?.name);
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) || !name) continue;
    if (ids.has(id.toLowerCase()) || names.has(name.toLowerCase())) continue;
    const look = normalizeLook(raw);
    // Retired studio palettes keep the saved layout, name and custom colors.
    const migrated = raw.preset === "rose-garden" || raw.preset === "sage";
    if (Object.keys(look).some(field => raw[field] !== look[field] &&
      !(migrated && field === "preset") &&
      !(field === "texture" && raw.texture === "marble" && look.texture === "flax"))) continue;
    result.push({ id, name, ...look });
    ids.add(id.toLowerCase());
    names.add(name.toLowerCase());
  }
  return result;
}

export function readLooks(store) {
  try {
    const list = JSON.parse((store ?? globalThis.localStorage).getItem(SAVED_LOOKS_KEY));
    return Array.isArray(list) ? validItems(list) : [];
  } catch { return []; }
}

export function writeLooks(list, store) {
  if (!Array.isArray(list) || list.length > MAX_SAVED_LOOKS) return false;
  try {
    const items = validItems(list);
    // Refuse the entire change rather than silently dropping a saved theme.
    if (items.length !== list.length) return false;
    const target = store ?? globalThis.localStorage;
    const json = JSON.stringify(items);
    // A failed read must not turn a gallery we cannot access into an empty one.
    if (target.getItem(SAVED_LOOKS_KEY) === json) return true;
    target.setItem(SAVED_LOOKS_KEY, json);
    return target.getItem(SAVED_LOOKS_KEY) === json;
  } catch { return false; }
}

function newId(items) {
  const base = globalThis.crypto?.randomUUID?.() || "look-" + Date.now().toString(36);
  let id = base, n = 0;
  while (items.some(item => item.id.toLowerCase() === id)) id = base + "-" + (++n);
  return id;
}

// Stage the change first. The editor commits it to React state only after the
// complete collection was successfully persisted by writeLooks.
export function saveLook(list, name, look, id) {
  const label = cleanName(name);
  if (!label) return { error: "name" };
  const index = id == null ? -1 : list.findIndex(item => item.id === id);
  if (id != null && index < 0) return { error: "missing" };
  if (list.some((item, i) => i !== index && item.name.toLowerCase() === label.toLowerCase())) {
    return { error: "duplicate" };
  }
  if (index < 0 && list.length >= MAX_SAVED_LOOKS) return { error: "limit" };
  const item = { id: id ?? newId(list), name: label, ...normalizeLook(look) };
  const items = list.slice();
  if (index < 0) items.unshift(item);
  else items[index] = item;
  return { items, item };
}
