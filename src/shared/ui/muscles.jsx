import React, { useId, useState } from "react";
import { MUSCLE_GROUPS, resolveMuscleMap } from "../../training/muscleMap.js";
import { MUSCLE_REGIONS, MUSCLE_REGION_META } from "./muscleRegions.js";
import { FEMALE_MUSCLE_REGIONS, FEMALE_MUSCLE_REGION_META } from "./femaleMuscleRegions.js";
import { usePersonalProfile } from "./personalProfile.jsx";
import { mixHex } from "./color.js";
import { contrast } from "./contrast.js";

// Registered front/back pairs. Original figures and component are preserved.
// Separate alpha layers keep the body and linework aligned in every theme.
export const TM_SVALY_SRC = {
  original: "/svaly/david-muscles-original-8a68e0d52fd5.webp",
  ink: "/svaly/david-muscles-ink-92ad2678b610.webp",
  fill: "/svaly/david-muscles-fill-db68e39dfcd9.webp",
};
export const TM_SVALY_FEMALE_SRC = {
  original: "/svaly/venus-muscles-original-6052fbe9c62a.webp",
  ink: "/svaly/venus-muscles-ink-371fcacfb2c6.webp",
  fill: "/svaly/venus-muscles-fill-5f125fbeb121.webp",
};
const groups = Object.fromEntries(MUSCLE_GROUPS.map(group => [group.k, group]));

// The legend and the outline-only fallback sit directly on the theme paper.
// The masked figure uses a pre-mixed tone, or no fill at zero strength.
function paperMarker(t, ink) {
  const copper = mixHex(t.mode === "dark" ? "#E9AD8E" : "#873923", t.accent || ink, 0.2);
  const grounds = [t.bg, t.sheet || t.bg, t.card || t.bg];
  for (const weight of [0, 0.25, 0.5, 0.75]) {
    const marker = mixHex(copper, ink, weight);
    if (grounds.every(bg => contrast(marker, bg, t.bg) >= 4.5)) return marker;
  }
  return ink;
}
// Orientation markers registered against each existing figure. These identify
// body areas, not additional muscles or anatomical tissue boundaries.
export const BODY_AREA_LANDMARKS = {
  unified: {
    knees: [[186, 1004, 34, 36], [328, 1004, 34, 36], [691, 1008, 34, 28], [831, 1008, 34, 28]],
    feet: [[171, 1405, 54, 46], [343, 1405, 54, 46], [674, 1408, 51, 42], [848, 1408, 51, 42]],
  },
  female: {
    knees: [[193, 1007, 34, 36], [317, 1007, 34, 36], [704, 1019, 34, 28], [831, 1019, 34, 28]],
    feet: [[185, 1404, 52, 45], [326, 1404, 52, 45], [697, 1407, 51, 42], [838, 1407, 51, 42]],
  },
};

export function createMuscleFig({ useT, L, resolveMap = resolveMuscleMap }) {
  function TmSvalyFigura({ ex, meta, mp = [], ms = [], size = 150, fluid = false, illustration, selectedMuscles = [], highlightedMuscles = selectedMuscles, selectedRegions = [], onToggleMuscle, onToggleRegion }) {
    const { t } = useT();
    const { profile, accountKey } = usePersonalProfile();
    // A model override never changes the language used to address the account.
    // Profiles created before this choice keep their previous figure.
    const female = !!accountKey && (profile.muscleModel === "female" ||
      (profile.muscleModel !== "male" && profile.wording === "female"));
    const variant = female ? "female" : "unified";
    const sources = female ? TM_SVALY_FEMALE_SRC : TM_SVALY_SRC;
    const regions = female ? FEMALE_MUSCLE_REGIONS : MUSCLE_REGIONS;
    const uid = useId();
    const [expanded, setExpanded] = useState(false);
    const [selected, setSelected] = useState(null);
    const [layers, setLayers] = useState({});
    const [failures, setFailures] = useState({});
    const [focusedArea, setFocusedArea] = useState(null);
    const selectionMode = typeof onToggleMuscle === 'function';
    const map = selectionMode ? { primary: highlightedMuscles.filter(key => groups[key]), secondary: [], unknown: [], mode: 'selection' } : resolveMap(ex || { mp, ms }, meta);
    const all = [...map.primary, ...map.secondary];
    const active = all.includes(selected) ? selected : null;
    const paperInk = t.heading || t.text;
    const markerInk = paperMarker(t, paperInk);
    const label = group => L(group.cz, group.en);
    const targeted = map.mode === "mobility";
    const activeGroup = active && groups[active];
    const ready = layers.variant === variant && layers.ink && layers.fill;
    const ink = ready ? "var(--look-muscle-ink, #121210)" : paperInk;
    const areaInk = ready ? "var(--look-muscle-area, #913F28)" : markerInk;
    const primaryAlpha = ready ? "var(--look-muscle-primary, 0.70)" : 0.68;
    const secondaryAlpha = ready ? "var(--look-muscle-secondary, 0.23)" : 0.23;
    const visible = ready || (layers.variant === variant && layers.original);
    const failed = !visible && failures.variant === variant && failures.original && (failures.ink || failures.fill);
    const imageFailed = layer => setFailures(prev => ({ ...(prev.variant === variant ? prev : {}), variant, [layer]: true }));
    const highlight = key => setSelected(active === key ? null : key);
    const figure = <div style={{ minWidth: 0, gridColumn: expanded && !failed ? "1 / -1" : undefined }}>
      {!failed && illustration && !selectionMode && <button type="button" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
        style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6, minHeight: 36, width: "100%", marginBottom: 4, padding: 0, border: 0, background: "transparent", color: t.text, font: "inherit", cursor: "pointer" }}>
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={expanded ? "M2 7H7V2 M13 2V7H18 M2 13H7V18 M18 13H13V18" : "M2 7V2H7 M13 2H18V7 M2 13V18H7 M18 13V18H13"} />
        </svg>
        {expanded ? L("Zmenšit mapu", "Reduce map") : L("Zvětšit mapu", "Enlarge map")}
      </button>}
      {failed ? <div role="status" style={{ padding: "20px 8px", color: t.textMuted, fontSize: 12 }}>{L("Obrázek svalové mapy se nepodařilo načíst. Svaly můžeš vybrat podle názvu.", "The muscle map image could not be loaded. Select muscles by name.")}</div> : <svg key={variant} viewBox={female ? FEMALE_MUSCLE_REGION_META.viewBox : MUSCLE_REGION_META.viewBox} aria-hidden={selectionMode ? undefined : true} aria-label={selectionMode ? L('Vybrat svaly na postavě', 'Select muscles on the figure') : undefined} focusable="false" data-muscle-figure={variant}
        style={{ display: "block", width: "100%", height: "auto", overflow: "hidden" }}>
        <defs>
          {/* Extract only the linework from the monochrome backup. Even if it
              loads first, the white original is never painted onto the page. */}
          <filter id={uid + "outline"} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -1 0 0 1 0" />
          </filter>
          {["fill", "ink", "original"].map(layer => <mask key={layer} id={uid + layer} maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1536" style={{ maskType: "alpha" }}>
            <image href={sources[layer]} width="1024" height="1536" filter={layer === "original" ? "url(#" + uid + "outline)" : undefined}
              onLoad={() => setLayers(prev => ({ ...(prev.variant === variant ? prev : {}), variant, [layer]: true }))} onError={() => imageFailed(layer)} />
          </mask>)}
        </defs>
        {ready && <rect width="1024" height="1536" fill="var(--look-body-fill, #E5DCCD)" fillOpacity="var(--look-body-opacity, 1)" mask={"url(#" + uid + "fill)"} />}
        {visible && (selectionMode ? Object.keys(groups) : [...map.secondary, ...map.primary]).map(key => <g key={key} data-muscle={key} data-role={map.primary.includes(key) ? "primary" : "secondary"} opacity={active && active !== key ? 0.2 : 1}
          role={selectionMode ? 'checkbox' : undefined} tabIndex={selectionMode ? 0 : undefined} aria-label={selectionMode ? label(groups[key]) : undefined} aria-checked={selectionMode ? selectedMuscles.includes(key) : undefined}
          style={{ cursor: 'pointer', outlineOffset: 3 }}
          onClick={() => selectionMode ? onToggleMuscle(key) : highlight(key)}
          onKeyDown={selectionMode ? event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); onToggleMuscle(key); } } : undefined}>
          <title>{label(groups[key])}</title>
          {(regions[key] || []).map((region, index) =>
            <path key={index} d={region.d} fill={areaInk} fillOpacity={map.primary.includes(key) ? primaryAlpha : selectionMode ? 0.001 : secondaryAlpha}
              stroke={selectionMode && !map.primary.includes(key) ? 'transparent' : areaInk} strokeWidth={active === key ? 5 : 2.5}
              strokeLinejoin="round" strokeDasharray={map.primary.includes(key) ? undefined : "9 6"} />
          )}
        </g>)}
        {/* Keep the anatomical lines legible over every highlight. */}
        {visible && <rect width="1024" height="1536" fill={ink} mask={"url(#" + uid + (ready ? "ink" : "original") + ")"} pointerEvents="none" />}
        {selectionMode && visible && typeof onToggleRegion === 'function' && Object.entries(BODY_AREA_LANDMARKS[variant]).map(([key, markers]) => {
          const checked = selectedRegions.includes(key), highlighted = checked || selectedRegions.includes('whole_body'), focused = focusedArea === key;
          const areaLabel = key === 'knees' ? L('Kolena', 'Knees') : L('Chodidla', 'Feet');
          return <g key={key} data-body-area={key} role="checkbox" tabIndex={0} aria-label={areaLabel} aria-checked={checked}
            style={{ cursor: 'pointer', outline: 'none' }} onFocus={() => setFocusedArea(key)} onBlur={() => setFocusedArea(null)}
            onClick={() => onToggleRegion(key)} onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); onToggleRegion(key); } }}>
            <title>{areaLabel}</title>
            {markers.map(([cx, cy, rx, ry], index) => <ellipse key={index} pointerEvents={key === 'feet' && index < 2 ? 'none' : undefined} cx={cx} cy={cy} rx={rx} ry={ry}
              fill={areaInk} fillOpacity={highlighted ? 0.12 : 0.001} stroke={highlighted || focused ? areaInk : 'transparent'} strokeWidth={focused ? 3 : 2}
              strokeDasharray={focused && !highlighted ? '4 3' : undefined} vectorEffect="non-scaling-stroke" />)}
          </g>;
        })}
      </svg>}
      {selectionMode && !failed && !visible && <div role="status" style={{ color: t.textMuted, fontSize: 12 }}>{L('Načítám postavu… Svaly lze vybrat i podle názvu.', 'Loading figure… You can also select muscles by name.')}</div>}
      {!failed && <div aria-hidden="true" style={{ display: "flex", justifyContent: "space-around", fontFamily: "var(--tm-font-body)", fontSize: 11, color: t.textMuted, marginTop: 3 }}><span>{L("Zepředu", "Front")}</span><span>{L("Zezadu", "Back")}</span></div>}
    </div>;
    const section = (keys, secondary) => keys.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "74px minmax(0,1fr)", columnGap: 8, alignItems: "baseline", marginTop: 6 }}>
      <span style={{ fontSize: 12, color: t.textMuted }}>{secondary ? L("Vedlejší", "Secondary") : targeted ? L("Zaměření", "Target areas") : L("Hlavní", "Primary")}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px" }}>{keys.map(key => <button type="button" key={key} aria-pressed={active === key} onClick={() => highlight(key)}
        title={L("Zvýraznit: ", "Highlight: ") + label(groups[key])}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: 0, padding: "4px 0", textAlign: "left", cursor: "pointer", font: "inherit", color: t.text, minHeight: 34, textDecoration: active === key ? "underline" : "none", textUnderlineOffset: "3px" }}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style={{ flexShrink: 0 }}><circle cx="5" cy="5" r="3.5" fill={secondary ? "none" : markerInk} stroke={markerInk} strokeWidth="1.5" /></svg>{label(groups[key])}
      </button>)}</div>
    </div>;
    return <div style={{ width: fluid || illustration ? "100%" : size * 1.32, maxWidth: "100%", background: "transparent", fontFamily: "var(--tm-font-body)", fontSize: 13, lineHeight: 1.5 }} data-muscle-map-mode={map.mode}>
      {illustration ? <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.12fr)", gap: 14, alignItems: "start", margin: "10px 0 6px" }}>
        <div data-exercise-plate="" hidden={expanded && !failed} style={{ minWidth: 0, border: "1px solid var(--look-exercise-border, " + t.borderSoft + ")", borderRadius: 12, padding: "8px 8px 4px" }}>{illustration}</div>{figure}
      </div> : figure}
      {!selectionMode && <div style={{ margin: "10px 0 16px" }}>
        {all.length > 0 && <><div style={{ color: t.heading, fontWeight: 500 }}>{targeted ? L("Zaměření pohybu", "Movement focus") : L("Zapojené svaly", "Muscles involved")}</div>{section(map.primary, false)}{section(map.secondary, true)}</>}
        {activeGroup && <div aria-live="polite" style={{ marginTop: 7, color: t.textMuted, fontSize: 12 }}>
          {activeGroup.anatomy}{activeGroup.region && " · " + L(activeGroup.region.cz, activeGroup.region.en)}
          {activeGroup.note && <div>{L(activeGroup.note.cz, activeGroup.note.en)}</div>}
        </div>}
        {!all.length && <div style={{ color: t.textMuted }}>{map.mode === "none" ? L("Tento cvik nemá samostatnou svalovou mapu.", "This exercise has no separate muscle map.") : L("Svalové zapojení u tohoto cviku zatím není upřesněné.", "Muscle involvement has not yet been specified for this exercise.")}</div>}
        {map.unknown.length > 0 && <div style={{ color: t.textMuted, marginTop: 5 }}>{L("Část svalových údajů nemá přiřazenou oblast v mapě.", "Some muscle data has no corresponding region on this map.")}</div>}
        {map.note && <div style={{ color: t.textMuted, fontSize: 12, marginTop: 7 }}>{L(map.note.cz, map.note.en)}</div>}
        {targeted && all.length > 0 && <div style={{ color: t.textMuted, fontSize: 12, marginTop: 7 }}>{L("Označené oblasti, na které pohyb míří. Nejde o pořadí síly svalového zapojení.", "The marked areas are the focus of the movement, not a ranking of muscle activation.")}</div>}
      </div>}
    </div>;
  }
  return { TmSvalyFigura };
}
