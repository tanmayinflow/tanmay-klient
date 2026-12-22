import {
  APPEARANCE_KEY, LEGACY_APPEARANCE_KEY, LEGACY_THEME_KEY,
  localPreviewAppearance, readAppearance,
} from "./shared/ui/appearance.js";
import { normalizeAppearance } from "./shared/ui/themeRegistry.js";

const themeKeys = [APPEARANCE_KEY, LEGACY_APPEARANCE_KEY, LEGACY_THEME_KEY];

// Keep the shared migration and custom looks intact, including a deliberate
// choice of Landscape Day. Only a fresh client gets Notebook.
export function readClientAppearance(store) {
  const preview = !store && localPreviewAppearance();
  if (preview) return normalizeAppearance(preview);
  try {
    const storage = store || globalThis.localStorage;
    if (storage && themeKeys.some(key => storage.getItem(key))) return readAppearance(storage);
  } catch { /* Storage can be blocked even before the first read. */ }
  return normalizeAppearance("notebook");
}
