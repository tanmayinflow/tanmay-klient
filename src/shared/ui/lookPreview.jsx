import React from "react";
import { lookVars } from "./lookDesign.js";
import { ROOM_ART } from "./roomArt.js";
import { lookPalette } from "./lookPalette.js";
import { lookPaperVars } from "./lookPaper.js";
import { lookFinishVars } from "./lookFinish.js";
import { themeMaterialVars } from "./themeMaterials.js";
import "./lookPreview.css";

// Keep the samples independent of private entries, workout plans and the live
// room. Previewing a different page must never navigate away from Settings.
const rooms = {
  praxe: {
    name: ["Praxe", "Practice"],
    icon: "practice-icon-small-v1.png",
    quote: ["Ráno záměr. Přes den praxe. Večer ohlédnutí.", "Morning intention. Daily practice. Evening reflection."],
    tabs: [["Ráno", "Morning"], ["Den", "Day"], ["Večer", "Evening"]],
    active: 2,
    items: [["Ztišení", "Stillness"], ["Pohyb", "Movement"]],
  },
  denik: {
    name: ["Deník", "Journal"],
    icon: "journal-icon-small-v1.png",
    quote: ["Co si z dneška chci uchovat?", "What would I like to remember about today?"],
    tabs: [["Zápisy", "Entries"], ["Kalendář", "Calendar"]],
    active: 0,
    excerpt: ["Cestou domů jsem se na chvíli zastavil u řeky.", "On the way home I stopped by the river for a moment."],
  },
  trenink: {
    name: ["Trénink", "Training"],
    icon: "training-icon-small-v2.png",
    quote: ["Síla, pohyblivost a pozornost.", "Strength, mobility and attention."],
    tabs: [["Plán", "Plan"], ["Provedení", "Session"], ["Záznam", "Log"]],
    active: 0,
    items: [["Příprava", "Warm-up"], ["Síla", "Strength"]],
  },
};

const cs = text => text;

function sampleProps(look, room, deviceSurface) {
  const palette = lookPalette(look);
  const materials = lookPaperVars(look, palette);
  const finish = { ...look, surface: look.surface || deviceSurface };
  return {
    "data-line": look.line,
    "data-edge": look.dockEdge || "original",
    "data-fill": look.fill,
    "data-head": look.headerColor ? "custom" : look.head,
    "data-dock": look.dockColor ? "custom" : look.dock,
    style: {
      ...lookVars(look),
      ...lookFinishVars(finish, palette, room),
      "--preview-field": materials["--land-field"] ?? themeMaterialVars(look.preset, palette)["--land-field"],
    },
  };
}

function Divider() {
  return (
    <span className="tm-look-preview-ridge" aria-hidden="true">
      <span className="tm-look-preview-cap" />
      <span className="tm-look-preview-fill" />
      <span className="tm-look-preview-stroke" />
    </span>
  );
}

// Only the surrounding editor button is interactive or announced.
export function LookThumb({ look, deviceSurface = "shadow", room = "praxe", L = cs }) {
  const sample = rooms[room] || rooms.praxe;
  return (
    <span aria-hidden="true" className="tm-look-preview-thumb" {...sampleProps(look, room, deviceSurface)}>
      <span className="tm-look-preview-heading">{L(...sample.name)}</span>
      <Divider />
      <span className="tm-look-preview-copy" />
      <span className="tm-look-preview-foot" />
    </span>
  );
}

export function LookPreview({ look, deviceSurface = "shadow", room = "praxe", onRoom, L = cs, compact = false }) {
  const sample = rooms[room] || rooms.praxe;
  return (
    <section className="tm-look-preview-sheet" data-compact={compact}
      aria-label={L("Náhled stránky", "Page preview")} {...sampleProps(look, room, deviceSurface)}>
      <div className="tm-look-preview-heading">
        <div className="tm-look-preview-title">
          <span className="tm-look-preview-icon" aria-hidden="true"
            style={{ "--preview-image": `url('/media/icons/${sample.icon}')` }} />
          <span>{L(...sample.name)}</span>
          <span className="tm-look-preview-art" aria-hidden="true"
            style={{ "--preview-image": `url('/media/icons/${ROOM_ART[room] || ROOM_ART.praxe}')` }} />
        </div>
        <div className="tm-look-preview-quote">{L(...sample.quote)}</div>
      </div>
      <Divider />
      {compact ? <div className="tm-look-preview-strip" aria-hidden="true">
        <div className="tm-look-preview-items">
          <span>{sample.items ? L(...sample.items[0]) : L("Zápis dne", "Journal entry")}</span>
          <strong>{L(...sample.tabs[sample.active])}</strong>
        </div>
      </div> : (
        <div className="tm-look-preview-body" aria-hidden="true">
          <div className="tm-look-preview-tabs">
            {sample.tabs.map((label, index) => (
              <span key={label[0]} data-active={index === sample.active}>{L(...label)}</span>
            ))}
          </div>
          <div className="tm-look-preview-card">{sample.excerpt
            ? <div className="tm-look-preview-excerpt">{L(...sample.excerpt)}</div>
            : <div className="tm-look-preview-items">
              {sample.items.map(label => <span key={label[0]}>{L(...label)}</span>)}
            </div>}</div>
        </div>
      )}
      <div className="tm-look-preview-dock" role="group" aria-label={L("Stránka v náhledu", "Preview page")}>
        {Object.entries(rooms).map(([id, page]) => (
          <button type="button" key={id} aria-pressed={page === sample} onClick={() => onRoom(id)}>
            {L(...page.name)}
          </button>
        ))}
      </div>
    </section>
  );
}
