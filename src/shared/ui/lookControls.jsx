import React from "react";
import { Choices } from "./lookChoices.jsx";
import { DAVID_ART } from "./davidArt.js";
import { DavidExerciseImage } from "./DavidExerciseImage.jsx";
import { TM_SVALY_SRC, TM_SVALY_FEMALE_SRC } from "./muscles.jsx";
import { LookPigment } from "./lookPigment.jsx";
import { lookPalette } from "./lookPalette.js";
import { lookVars } from "./lookDesign.js";
import { DEFAULT_BODY_OPACITY } from "./lookStorage.js";
import { lookPaperVars, paperSample, DEFAULT_PAPER_STRENGTH } from "./lookPaper.js";
import { themeMaterialVars } from "./themeMaterials.js";
import { defaultArtPercent, defaultCardOpacity, lookFinishVars } from "./lookFinish.js";

const fields = [
  ["paper", "Papír", "Paper", "--look-paper"],
  ["ink", "Písmo", "Ink", "--look-text"],
  ["accent", "Akcent", "Accent", "--look-accent"],
  ["headerColor", "Záhlaví", "Header", "--look-head"],
  ["dockColor", "Lišta", "Dock", "--look-dock"],
  ["exerciseInk", "Linky cviků", "Exercise lines", "--look-exercise-ink"],
  ["exerciseShorts", "Trenky", "Shorts", "--look-exercise-shorts"],
  ["muscleSkin", "Pokožka", "Skin", "--look-muscle-skin"],
];
const skinTones = [
  ["#EFE8DD", "Len", "Linen"], ["#F4F0EB", "Porcelán", "Porcelain"],
  ["#E8CFB2", "Pískovec", "Sandstone"], ["#D7B699", "Hlína", "Clay"],
  ["#E1D8C8", "Kámen", "Stone"],
];
const materials = [
  ["linen", "Plátno", "Canvas"], ["fine", "Zrno", "Fine grain"],
  ["grain", "Akvarel", "Watercolor"], ["laid", "Žebrovaný", "Laid"],
  ["handmade", "Ruční papír", "Handmade"], ["flax", "Len", "Flax linen"],
  ["plain", "Hladký", "Plain"],
];
const cards = [
  ["original", "Původní", "Original"], ["veil", "Lehký závoj", "Light veil"],
  ["shadow", "Měkký stín", "Soft shadow"], ["clear", "Téměř průhledné", "Nearly transparent"],
];
const panes = [
  ["colors","Barvy","Colors"], ["paper","Papír","Paper"],
  ["lines","Linky","Lines"], ["cards","Karty","Cards"],
];
const localized = (choices, L) => choices.map(([key, cs, en]) => [key, L(cs, en)]);

export function SectionPicker({ pane, setPane, L }) {
  return <div className="tm-adjust-nav" role="group" aria-label={L("Část motivu", "Theme section")}>
    {localized(panes, L).map(([id, label]) => <button key={id} type="button" aria-pressed={id === pane}
      onClick={() => setPane(id)}>{label}</button>)}
  </div>;
}

function figureStyles(vars) {
  return Object.fromEntries(Object.entries(vars).filter(([key]) =>
    key.startsWith("--look-body-") || key.startsWith("--look-exercise-") || key === "--look-shorts-opacity"));
}

function ExerciseSample({ look, L }) {
  const dark = lookPalette(look).mode === "dark";
  const vars = lookVars(look);
  return <div className="tm-exercise-sample" style={{
    ...figureStyles(vars),
    color: vars["--look-text"], backgroundColor: vars["--look-exercise-paper"],
  }}>
    <DavidExerciseImage art={DAVID_ART.drep} alt={L("Dřep", "Squat")} size={136} dark={dark}/>
    <div><DavidExerciseImage art={DAVID_ART.drep} size={42} dark={dark}/>{L("Plán", "Plan")}</div>
    <div><DavidExerciseImage art={DAVID_ART.drep} size={50} dark={dark}/>{L("Knihovna", "Library")}</div>
  </div>;
}

// Use the same SVG sampling as the full muscle map. With CSS mask-size
// at thumbnail scale the thin anatomical strokes can turn into dots.
function FigureSample({ model, vars }) {
  const uid = React.useId();
  return <svg viewBox="0 0 512 1536" focusable="false">
    <defs>
      {["fill", "ink"].map(layer => <mask key={layer} id={uid + layer} maskUnits="userSpaceOnUse"
        x="0" y="0" width="512" height="1536" style={{ maskType: "alpha" }}>
        <image href={model[layer]} width="1024" height="1536"/>
      </mask>)}
    </defs>
    <rect width="512" height="1536" mask={"url(#" + uid + "fill)"}
      fill={vars["--look-body-fill"]} fillOpacity={vars["--look-body-opacity"]}/>
    <rect width="512" height="1536" mask={"url(#" + uid + "ink)"} fill={vars["--look-muscle-ink"]}/>
  </svg>;
}

function SkinSample({ look, draft, color, change, L }) {
  const vars = lookVars(look);
  return <>
    <div className="tm-skin-sample" aria-hidden="true" style={{ ...figureStyles(vars), backgroundColor: vars["--look-paper"] }}>
      <DavidExerciseImage art={DAVID_ART.drep} size={116} dark={lookPalette(look).mode === "dark"}/>
      <FigureSample model={TM_SVALY_SRC} vars={vars}/>
      <FigureSample model={TM_SVALY_FEMALE_SRC} vars={vars}/>
    </div>
    <Choices kind="skin" label={L("Odstín pokožky", "Skin tone")}
      value={color} options={localized(skinTones, L)} onChange={value => change("muscleSkin", value)}
      render={(id, label) => <span className="tm-color-chip" title={label} style={{ backgroundColor: id }}/>}/>
    <Slider label={L("Krytí postavy", "Body fill")} value={draft.bodyOpacity ?? DEFAULT_BODY_OPACITY} L={L}
      reset={draft.bodyOpacity != null && (() => change("bodyOpacity"))}
      change={v => change("bodyOpacity", v, true)}/>
    <p className="tm-look-hint">{L("Odstín i krytí platí pro cviky a mapu svalů ve všech motivech. Při 0 % zůstanou jen linky.",
      "Tone and fill apply to exercises and muscle maps in every theme. At 0% only the outlines remain.")}</p>
  </>;
}

export function LookColors({ draft, preview = draft, change, L, field = "accent", setField }) {
  const vars = lookVars(draft);
  const [, cs, en, key] = fields.find(f => f[0] === field);
  const shown = vars[key].toUpperCase();
  const color = draft[field] || shown;
  const name = L(cs, en);
  const adjusted = fields.filter(([id,,,token]) => draft[id] && draft[id] !== vars[token].toUpperCase());
  return <div className="tm-tune-block tm-custom-color">
    <div className="tm-edit-row">
      <h4>{L("Vlastní barvy", "Custom colors")}</h4>
      <button type="button" className="tm-edit-link" disabled={!draft[field]} onClick={() => change(field)}>
        {L("Původní odstín", "Reset color")}
      </button>
    </div>
    <Choices kind="pigments" label={L("Barva prvku", "Color role")} value={field}
      options={localized(fields, L)} onChange={setField}
      render={(id, label) => {
        const token = fields.find(item => item[0] === id)[3];
        return <><span className="tm-color-chip" style={{ background: vars[token] }}/>{label}</>;
      }}/>
    {(field === "exerciseInk" || field === "exerciseShorts") && <ExerciseSample look={preview} L={L}/>}
    {field === "muscleSkin" && <SkinSample look={preview} draft={draft} color={color} change={change} L={L}/>}
    <LookPigment key={field + draft.preset} name={name} color={color} override={draft[field]} L={L} onPick={value => change(field, value, true)}/>
    {adjusted.length > 0 && <p className="tm-look-hint" role="status">
      {L("Kvůli čitelnosti se zobrazí ", "For readability, the preview uses ")}
      {adjusted.map(([, cz, eng, token]) => L(cz, eng).toLowerCase() + " " + vars[token].toUpperCase()).join(", ")}.
    </p>}
  </div>;
}

function Slider({ label, value, reset, change, L, disabled = false }) {
  return <div className="tm-look-slider">
    <div className="tm-edit-row">
      <h4>{label}</h4>
      {reset && <button className="tm-edit-link" type="button" onClick={reset}
        aria-label={L("Obnovit ", "Reset ") + label.toLowerCase()}>{L("Obnovit", "Reset")}</button>}
      <span className="tm-range-output" aria-hidden="true">{value} %</span>
    </div>
    <input type="range" min="0" max="100" step="1" value={value}
      disabled={disabled} aria-label={label} aria-valuetext={value + " %"}
      style={{ "--range-fill": value + "%" }} onChange={e => change(Number(e.target.value))}/>
  </div>;
}

export function LookMaterials({ draft, change, room, L }) {
  const palette = lookPalette(draft);
  const texture = draft.texture || "linen";
  return <>
    <div className="tm-tune-block">
      <h4>{L("Povrch papíru", "Paper finish")}</h4>
      <Choices kind="texture" label={L("Povrch papíru", "Paper finish")} value={texture}
        options={localized(materials, L)} onChange={value => change("texture", value === "linen" ? undefined : value)}
        render={(id, name) => {
          const image = paperSample({ ...draft, texture: id }, palette);
          return <><span aria-hidden="true" className="tm-paper-sample" data-material={id}
            style={{ backgroundColor: palette.background, backgroundImage: image }}/>{name}</>;
        }}/>
    </div>
    <Slider label={L("Síla textury", "Texture strength")} value={texture === "plain" ? 0 : draft.strength ?? DEFAULT_PAPER_STRENGTH}
      L={L} disabled={texture === "plain"} reset={draft.strength != null && (() => change("strength"))}
      change={v => change("strength", v, true)}/>
    <Slider label={L("Výraznost rytin", "Engraving opacity")} value={draft.art ?? defaultArtPercent(room)}
      L={L} reset={draft.art != null && (() => change("art"))} change={v => change("art", v, true)}/>
    <p className="tm-look-hint">{draft.art == null
      ? L("Každá rytina má vlastní výchozí sílu. Posuvníkem ji sjednotíš pro všechny stránky.", "Each drawing has its own default. Set one level for all pages with the slider.")
      : L("Při 0 % rytiny zmizí. Ikony zůstanou viditelné.", "At 0% the artwork disappears. Icons stay visible.")}</p>
  </>;
}

export function LookCards({ draft, change, deviceSurface, L }) {
  const palette = lookPalette(draft);
  const surface = draft.surface || deviceSurface;
  const opacity = draft.cardOpacity ?? defaultCardOpacity(surface, palette);
  const paper = lookPaperVars(draft, palette)["--land-field"] ?? themeMaterialVars(draft.preset, palette)["--land-field"];
  return <>
    <div className="tm-tune-block">
      <h4>{L("Podklady a hloubka", "Surfaces and depth")}</h4>
      <Choices kind="surfaces" label={L("Podklady a hloubka", "Surfaces and depth")}
        options={localized(cards, L)} value={surface} onChange={id => change("surface", id)}
        render={(id, label) => <><span aria-hidden="true" className="tm-card-sample"
          style={{ ...lookFinishVars({ surface: id }, palette), backgroundColor: palette.background,
            backgroundImage: paper, color: palette.text }}>
          <span><i/><i/></span></span>{label}</>}/>
    </div>
    <Slider label={L("Průhlednost karet", "Card transparency")} value={100 - opacity} L={L}
      reset={draft.cardOpacity != null && (() => change("cardOpacity"))}
      change={v => change("cardOpacity", 100 - v, true)}/>
    <p className="tm-look-hint">{L("Mění se jen pozadí karet. Při 100 % je vidět samotný papír.", "Only the card background changes. At 100% the paper shows through.")}</p>
  </>;
}
