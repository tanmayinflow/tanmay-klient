// GENERATED · SHARED PRODUCT CORE — do not edit inside an application repository.
// Canonical source: Work/web-application/Shared/product-core/ui/appearance.jsx
// Change it there, then run `npm run shared:sync` in the outer workspace.
// `npm run shared:check` fails the build when a mirror drifts from its hash.

import React, { useEffect, useState } from "react";
import { readSurfaceStyle, watchSurfaceStyle } from "./appearance.js";
import { LookEditor } from "./lookEditor.jsx";

export function createAppearanceUI(useT, L) {
  function VzhledSekce({ preset, look, lookId, onPreset, open = false, onToggle, bare = false }) {
    const { t } = useT();
    const [surface, setSurface] = useState(() => readSurfaceStyle());
    useEffect(() => watchSurfaceStyle(setSurface), []);
    const label = (extra) => ({
      fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.2em",
      fontSize: 11, color: t.sage, marginBottom: 8, marginTop: extra ? 18 : 0,
    });
    // `bare`: jen obsah. Nadpis a rozbalování pak dává sekce Nastavení, do které
    // se vzhled skládá spolu s písmem a jazykem.
    return (
      <div id="tm-vzhled" style={bare ? { padding: "0 8px" } : { marginTop: 18, paddingTop: 14, borderTop: `1px solid ${t.borderSoft}` }}>
        {!bare && <button type="button" aria-expanded={open} aria-controls="tm-vzhled-content" onClick={onToggle}
          style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 50, padding: "13px 8px", border: 0, background: "transparent", textAlign: "left", cursor: "pointer", color: t.text }}>
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" style={{ transform: open ? "rotate(90deg)" : "none", flexShrink: 0 }}><path d="M4 2 8 6 4 10" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
          <span style={{ ...label(false), marginBottom: 0 }}>{L("Vzhled", "Appearance")}</span>
        </button>}
        {(bare || open) && <div id="tm-vzhled-content" style={{paddingBottom:bare?8:24}}>
        <LookEditor preset={preset} deviceSurface={surface} look={look} lookId={lookId} onPreset={onPreset} t={t} L={L} />

        </div>}
      </div>
    );
  }

  return { VzhledSekce };
}
