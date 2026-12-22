import React, { useEffect, useRef, useState } from "react";
import { APPEARANCE_PRESET_IDS, DEFAULT_PRESET, appearancePreset } from "./themeRegistry.js";
import {
  FEATURED_LOOK_IDS, MAX_LOOK_NAME_LENGTH, MAX_SAVED_LOOKS, SAVED_LOOKS_KEY, LOOK_COLORS,
  normalizeLook, editLook, lookKey, readLooks, saveLook, writeLooks, withBodySettings,
} from "./lookStorage.js";
import { APPEARANCE_KEY } from "./appearance.js";
import { lookVars } from "./lookDesign.js";
import { LookPreview, LookThumb } from "./lookPreview.jsx";
import { TmIcon } from "./icons.jsx";
import { Choices } from "./lookChoices.jsx";
import { LookColors, LookMaterials, LookCards, SectionPicker } from "./lookControls.jsx";
import "./lookEditor.css";
import "./lookControls.css";

const allLooks = [...FEATURED_LOOK_IDS, ...APPEARANCE_PRESET_IDS.filter(id => !FEATURED_LOOK_IDS.includes(id))];
const lines = [
  ["terrain", "Krajina", "Terrain"], ["double", "Dvě linky", "Two lines"],
  ["single", "Jeden tah", "Single line"], ["wave", "Vlna", "Wave"],
  ["ridge", "Duny", "Dunes"], ["deckle", "Trhaný papír", "Torn paper"],
  ["none", "Žádná", "None"],
];
const fills = [["none", "Bez výplně", "No fill"], ["tone", "Tón v tónu", "Tonal"], ["glass", "Vitráž", "Stained glass"]];
const headers = [["paper", "Jako stránka", "Like page"], ["soft", "Jemné", "Soft"], ["bold", "Výrazné", "Bold"]];
const docks = [["paper", "Jako stránka", "Like page"], ["contrast", "Kontrastní", "Contrasting"]];

const dockEdges = [
  ["original", "Původní", "Original"], ["match", "Podle záhlaví", "Match header"],
  ["deckle", "Trhaný papír", "Torn paper"], ["straight", "Rovná", "Straight"],
];

function Tune({ field, label, options, draft, change, L }) {
  const value = field === "dockEdge" ? draft.dockEdge || "original" : draft[field];
  return <div className="tm-tune-block">
    <h4>{label}</h4>
    <Choices kind={field} label={label}
      value={(field === "head" && draft.headerColor) || (field === "dock" && draft.dockColor) ? "" : value}
      options={options.map(([id, cs, en]) => [id, L(cs, en)])}
      onChange={value => change(field, value)}
      render={(id, name) => <>
        {field === "line" && id !== "none" && <span aria-hidden="true" className="tm-line-sample"
          style={{ "--sample-ink": "var(--look-mask-" + id + ")" }}/>}
        {field === "dockEdge" && <span aria-hidden="true" className="tm-edge-sample" data-edge={id === "match" && draft.line === "none" ? "none" : id}
          style={{ "--sample-cap": id === "match" && draft.line !== "none" ? "var(--look-cap-" + draft.line + ")" :
            id === "deckle" ? "var(--look-cap-deckle)" : "none" }}/>}
        {name}
      </>} />
  </div>;
}

function paletteName(id, L) {
  const p = appearancePreset(id);
  return L(p.labelCs, p.labelEn);
}

function activeSelection(preset, look, lookId) {
  return { ...normalizeLook(look || preset), id: lookId };
}

function changeStored(items, previous) {
  if (JSON.stringify(readLooks()) !== JSON.stringify(previous)) return "stale";
  return writeLooks(items) ? null : "storage";
}

export function LookEditor({ preset, look, lookId, onPreset, L, t, deviceSurface = "shadow" }) {
  const active = activeSelection(preset, look, lookId);
  const [draft, setDraft] = useState(active);
  const [saved, setSaved] = useState(() => readLooks());
  const [tab, setTab] = useState("themes");
  const [pane, setPane] = useState("colors");
  const [pigment, setPigment] = useState("accent");
  const [history, setHistory] = useState([]);
  const [expanded, setExpanded] = useState(() => !FEATURED_LOOK_IDS.includes(active.preset));
  const [room, setRoom] = useState("praxe");
  const [compare, setCompare] = useState(false);
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const input = useRef(null);
  const editor = useRef(null);
  const lastFill = useRef(draft.fill);
  const dirty = lookKey(draft) !== lookKey(active);
  const changed = dirty || draft.id !== active.id;
  const selected = saved.find(s => s.id === draft.id);
  const sameTheme = (item, value) => lookKey(withBodySettings(item, value)) === lookKey(value);
  const chosen = selected && sameTheme(selected, draft);
  const customized = !sameTheme(draft.preset, draft);

  const colors = allLooks.map(id => [id, paletteName(id, L)]);
  const gallery = expanded ? colors : colors.slice(0, FEATURED_LOOK_IDS.length);
  const preview = compare ? active : draft;
  const named = saved.find(s => s.id === preview.id && sameTheme(s, preview));
  const title = named?.name || paletteName(preview.preset, L);
  const errors = {
    name: L("Zadej název motivu.", "Enter a theme name."),
    duplicate: L("Tento název už používáš. Zkus jiný.", "This name is taken. Try another."),
    missing: L("Tento motiv už není uložený.", "This theme is no longer saved."),
    limit: L("Máš už " + MAX_SAVED_LOOKS + " motivů. Nejdřív jeden odeber.", "You already have " + MAX_SAVED_LOOKS + " themes. Remove one first."),
    storage: L("Motiv se nepodařilo uložit. Zkontroluj volné místo a oprávnění prohlížeče.", "Could not save your theme. Check browser storage and permissions."),
    stale: L("Seznam se mezitím změnil. Zkontroluj ho a zkus to znovu.", "The list has changed. Check it and try again."),
  };

  useEffect(() => {
    function refresh(e) {
      if (e.key === null || e.key === SAVED_LOOKS_KEY) {
        setSaved(readLooks());
        setNotice(null);
      }
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  useEffect(() => {
    if (form?.mode) {
      input.current?.focus();
      input.current?.select();
    }
  }, [form?.mode]);

  function reveal() {
    // Scroll only the enclosing sheet. Keep focus and the app underneath intact.
    const node = editor.current;
    if (node && node.getBoundingClientRect().top < 48) node.scrollIntoView({ block: "start" });
  }
  function switchTab(next) {
    setTab(next);
    setCompare(false);
    setForm(null);
    if (next === "themes" && !FEATURED_LOOK_IDS.includes(draft.preset)) setExpanded(true);
    reveal();
  }
  function choose(value) {
    const next = normalizeLook(value);
    lastFill.current = next.fill;
    setDraft({ ...next, id: value?.id });
    setHistory([]);
    setPigment("accent");
    setCompare(false);
    setNotice(null);
    setForm(null);
  }
  function chooseTheme(value) {
    choose({ ...withBodySettings(value, draft), id: value?.id });
  }
  function change(field, value, continuous = false) {
    const next = editLook(draft, field, value);
    if (field === "fill") lastFill.current = value;
    if (field === "line" && value === "terrain") next.fill = lastFill.current;
    if (lookKey(next) !== lookKey(draft)) {
      // Group input events of the same color or slider into a single step.
      setHistory(stack => continuous && stack.at(-1)?.field === field ? stack :
        [...stack.slice(-19), { field, draft }]);
      setDraft({ ...next, id: draft.id });
    }
    setForm(null);
    setCompare(false);
    setNotice(null);
  }
  function restoreDraft() {
    setHistory(stack => [...stack.slice(-19), { field: "restore", draft }]);
    const next = withBodySettings(draft.preset, draft);
    lastFill.current = next.fill;
    setDraft({ ...next, id: draft.id });
    setCompare(false);
    setForm(null);
    setNotice(null);
  }
  function undoDraft() {
    const entry = history.at(-1);
    if (!entry) return;
    if (entry.draft.line === "terrain") lastFill.current = entry.draft.fill;
    setDraft(entry.draft);
    setHistory(history.slice(0, -1));
    setForm(null);
    setCompare(false);
    setNotice(null);
  }
  function commit(value, message, undo = true) {
    const next = normalizeLook(value);
    const id = value?.id;
    const prior = { ...active, id: saved.some(s => s.id === active.id) ? active.id : undefined };
    onPreset(next.preset, next, id);
    choose(value);
    setNotice({ message, revert: undo && (lookKey(next) !== lookKey(prior) || id !== prior.id) ? prior : null });
    // The host persists the active selection in its layout effect. A blocked
    // browser store must not be presented as a durable preference.
    window.requestAnimationFrame(() => {
      try {
        const pref = JSON.parse(window.localStorage.getItem(APPEARANCE_KEY));
        if (pref?.preset === next.preset && lookKey(pref.look || pref.preset) === lookKey(next) && pref.lookId === id) return;
      } catch { /* private mode */ }
      setNotice({ message: L("Vzhled platí jen do obnovení stránky. Prohlížeč volbu neuložil.", "Only active until reload. Your browser did not save this selection.") });
    });
  }
  function persist(items) {
    const error = changeStored(items, saved);
    if (error) {
      if (error === "stale") setSaved(readLooks());
      if (form) setForm({ ...form, error });
      else setNotice({ message: errors[error] });
      return false;
    }
    setSaved(items);
    return true;
  }
  function start(mode) {
    setForm({ mode, name: mode === "rename" ? selected.name : "" });
    setNotice(null);
    setCompare(false);
  }
  function submit(e) {
    e.preventDefault();
    const rename = form.mode === "rename";
    if (rename && !selected) { setForm({ ...form, error: "missing" }); return; }
    const result = saveLook(saved, form.name, rename ? selected : draft, rename ? draft.id : undefined);
    if (result.error) {
      setForm({ ...form, error: result.error });
      input.current?.focus();
      return;
    }
    if (!persist(result.items)) return;
    setForm(null);
    if (rename) setNotice({ message: L("Název změněn.", "Theme renamed.") });
    else {
      setTab("mine");
      commit(result.item, L("Motiv uložen a použit.", "Theme saved and applied."));
    }
  }
  function updateSelected() {
    const result = saveLook(saved, selected.name, draft, selected.id);
    if (result.error) { setNotice({ message: errors[result.error] }); return; }
    if (!persist(result.items)) return;
    commit(result.item, L("Změny uloženy a použity.", "Changes saved and applied."));
    setNotice(current => ({ ...current, replaced: selected, revert: active }));
  }
  function remove() {
    const position = saved.indexOf(selected);
    if (!persist(saved.filter(item => item !== selected))) return;
    if (selected.id === active.id) onPreset(active.preset, normalizeLook(active));
    setDraft({ ...draft, id: undefined });
    setHistory([]);
    setCompare(false);
    setNotice({ message: L("Motiv odebrán.", "Theme removed."), removed: selected, position, wasActive: selected.id === active.id });
  }
  function undo() {
    if (notice.removed) {
      const items = saved.slice();
      items.splice(notice.position, 0, notice.removed);
      if (!persist(items)) return;
      choose(notice.removed);
      if (notice.wasActive) onPreset(active.preset, normalizeLook(active), notice.removed.id);
      setNotice({ message: L("Motiv obnoven.", "Theme restored.") });
    } else {
      const prior = notice.replaced;
      if (prior && !persist(saved.map(item => item.id === prior.id ? prior : item))) return;
      commit(notice.revert, L("Původní vzhled obnoven.", "Previous theme restored."), false);
    }
  }
  const tuneProps = { draft, change, L };
  const editorVars = {
    "--edit-text": t.text, "--edit-muted": t.textSec, "--edit-border": t.border,
    "--edit-accent": t.interactiveAccent, "--edit-on-accent": t.interactiveOnAccent,
    "--edit-paper": t.background || t.bg, "--edit-focus": t.focusRing || t.interactiveAccent,
  };
  return <section className="tm-look-editor" aria-label={L("Můj vzhled", "My appearance")} style={editorVars} ref={editor}>
    <div className="tm-edit-top">
      <h3>{L("Můj vzhled", "My appearance")}</h3>
      <button type="button" className="tm-edit-link" aria-pressed={compare} disabled={!dirty}
        onClick={() => setCompare(!compare)}>
        {compare ? L("Zpět k návrhu", "Back to draft") : L("Porovnat", "Compare")}
      </button>
    </div>
    <div className="tm-edit-preview">
      <LookPreview look={preview} deviceSurface={deviceSurface} room={room} L={L} onRoom={setRoom} compact={tab === "adjust"} />
      <div className="tm-edit-caption" aria-live="polite">
        <span>{compare || !changed ? L("Používáš", "In use") : L("Náhled", "Preview")}</span>
        <strong>{title}{!named && !sameTheme(preview.preset, preview) ? L(" · upraveno", " · edited") : ""}</strong>
      </div>
    </div>
    <div role="group" className="tm-edit-tabs" aria-label={L("Výběr a tvorba motivu", "Theme editor")}>
      {[["themes", L("Motivy", "Themes")], ["adjust", L("Doladit", "Customize")], ["mine", L("Moje", "Mine") + (saved.length ? " (" + saved.length + ")" : "")]].map(([key, text]) =>
        <button key={key} type="button" aria-pressed={tab === key} onClick={() => switchTab(key)}>{text}</button>)}
    </div>
    {tab === "themes" && <div className="tm-edit-gallery" data-expanded={expanded}>
      <Choices label={L("Motiv aplikace", "App theme")} kind="tiles" options={gallery}
        value={!customized && !chosen ? draft.preset : ""} onChange={chooseTheme}
        render={(id, name, checked) => <>
          <LookThumb deviceSurface={deviceSurface} look={normalizeLook(id)} room={room} L={L} />
          <span>{name}</span>
          {checked && <span className="tm-tile-check" aria-hidden="true"><TmIcon id="check" size={13} /></span>}
        </>} />
      <button className="tm-edit-link tm-edit-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {!expanded && <span className="tm-more-colors" aria-hidden="true">
          {allLooks.slice(FEATURED_LOOK_IDS.length).map(id => {
            const { background, navigation } = appearancePreset(id).preview;
            return <span key={id} style={{ background: "linear-gradient(155deg," + background + " 55%," + navigation + " 55%)" }} />;
          })}
        </span>}
        {expanded ? L("Méně motivů", "Show fewer themes") : L("Další motivy", "More themes")}
      </button>
    </div>}
    {tab === "adjust" && <div className="tm-look-adjust">
      <SectionPicker pane={pane} setPane={key => { setPane(key); setCompare(false); setForm(null); reveal(); }} L={L} />
      {pane === "colors" && <>
      <div className="tm-tune-block">
        <div className="tm-edit-row">
          <h4>{L("Paleta", "Palette")}</h4>
          <span className="tm-palette-name">{paletteName(draft.preset, L)}</span>
        </div>
        <Choices label={L("Paleta", "Palette")} kind="palette" options={colors}
          value={draft.preset} onChange={id => change("preset", id)}
          render={(id, name, checked) => {
            const vars = lookVars(id);
            return <span title={name} style={{ background: "linear-gradient(135deg," + vars["--look-paper"] + " 47%," +
              vars["--look-accent"] + " 47% 73%," + (vars["--look-dock"] === vars["--look-paper"] ? vars["--look-text"] : vars["--look-dock"]) + " 73%)" }}>
              {checked && <span aria-hidden="true"><TmIcon id="check" size={13} /></span>}
            </span>;
          }} />
      </div>
      <LookColors {...tuneProps} preview={preview} field={pigment} setField={setPigment}/>
      {LOOK_COLORS.some(key => key !== "muscleSkin" && draft[key]) && <p className="tm-look-hint">
        {L("Změna palety zachová odstín pokožky a nahradí ostatní vlastní barvy.", "Changing the palette keeps the skin tone and replaces other custom colors.")}
      </p>}
      </>}
      {pane === "paper" && <LookMaterials {...tuneProps} room={room}/>}
      {pane === "cards" && <LookCards {...tuneProps} deviceSurface={deviceSurface}/>}
      {pane === "lines" && <>
      <Tune {...tuneProps} field="line" options={lines} label={L("Linka pod záhlavím", "Header divider")} />
      {draft.line === "terrain" && <Tune {...tuneProps} field="fill" options={fills} label={L("Výplň krajiny", "Terrain fill")} />}
      <Tune {...tuneProps} field="head" options={headers} label={L("Záhlaví", "Header")} />
      <Tune {...tuneProps} field="dock" options={docks} label={L("Spodní lišta", "Bottom bar")} />
      <Tune {...tuneProps} field="dockEdge" options={dockEdges} label={L("Hrana spodní lišty", "Bottom bar edge")} />
      {(draft.headerColor || draft.dockColor) && <p className="tm-look-hint">
        {L("Vlastní odstín zůstane, dokud pro tuto část nevybereš jiný styl.", "Your custom color stays until you choose a different style for that part.")}
      </p>}
      </>}
      {selected && !chosen && !form && <button type="button" className="tm-edit-link tm-edit-more"
        disabled={compare} onClick={updateSelected}>
        {L("Uložit a použít změny v motivu „" + selected.name + "“", "Update and apply “" + selected.name + "”")}
      </button>}
      <div className="tm-edit-row tm-look-history">
        <button type="button" className="tm-edit-link" disabled={!history.length} onClick={undoDraft}>
          {L("Zpět o krok", "Undo edit")}
        </button>
        <button type="button" className="tm-edit-link" disabled={!customized}
          onClick={restoreDraft}>{L("Obnovit předlohu", "Reset to preset")}</button>
      </div>
    </div>}
    {tab === "mine" && <div className="tm-edit-mine">
      {!saved.length && <div className="tm-edit-empty">
        <p>{L("Vyber si motiv, dolaď ho a ulož si ho pod vlastním názvem.", "Choose a theme, fine-tune it and save it under your own name.")}</p>
        <button type="button" className="tm-edit-link" onClick={() => switchTab("adjust")}>{L("Vytvořit vlastní motiv", "Create a theme")}</button>
      </div>}
      {saved.map(item => <React.Fragment key={item.id}>
      <button type="button" className="tm-edit-saved" aria-pressed={!!chosen && draft.id === item.id}
        onClick={() => { chooseTheme(item); reveal(); }}>
        <LookThumb deviceSurface={deviceSurface} look={item} room={room} L={L}/>
        <span>{item.name}{item.id === active.id && sameTheme(item, active) && <small>{L("Používáš", "In use")}</small>}</span>
        {chosen && draft.id === item.id && <TmIcon id="check" size={16}/>}
      </button>
      {chosen && draft.id === item.id && !form && <div className="tm-edit-row">
        <button type="button" className="tm-edit-link" onClick={() => start("rename")}>{L("Přejmenovat", "Rename")}</button>
        <button type="button" className="tm-edit-link" onClick={remove}>{L("Odebrat", "Remove")}</button>
      </div>}
      </React.Fragment>)}
    </div>}
    <div className="tm-edit-footer" data-sticky={!!(changed || form || notice)}>
      {notice && <div className="tm-edit-notice" role="status">
        <span>{notice.message}</span>
        {(notice.revert || notice.removed) && <button type="button" className="tm-edit-link" onClick={undo}>
          {L("Vrátit změnu", "Undo")}
        </button>}
      </div>}
      {form ? <form onSubmit={submit} onKeyDown={e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setForm(null); }
      }}>
        <label>{form.mode === "rename" ? L("Nový název motivu", "New theme name") : L("Jak se bude tvůj motiv jmenovat?", "What will you call your theme?")}
          <input ref={input} value={form.name} maxLength={MAX_LOOK_NAME_LENGTH} autoComplete="off"
            aria-invalid={!!form.error} onChange={e => setForm({ ...form, name: e.target.value, error: null })} />
        </label>
        {form.error && <div role="alert">{errors[form.error]}</div>}
        <div className="tm-edit-actions">
          <button type="button" onClick={() => setForm(null)}>{L("Zpět", "Back")}</button>
          <button type="submit">{form.mode === "rename" ? L("Přejmenovat", "Rename") : L("Uložit a použít", "Save and apply")}</button>
        </div>
      </form> : <div className="tm-edit-actions">
        <button type="button" disabled={compare} onClick={() => start("save")}>{L("Uložit jako…", "Save as…")}</button>
        <button type="button" disabled={!changed || compare}
          onClick={() => commit(chosen ? draft : normalizeLook(draft), L("Motiv použit.", "Theme applied."))}>{L("Použít", "Apply")}</button>
      </div>}
    </div>
    <p className="tm-edit-local">{L("Motivy se ukládají jen v tomto prohlížeči.", "Themes are saved only in this browser.")}</p>
    <button className="tm-edit-link tm-edit-more" type="button" disabled={preset === DEFAULT_PRESET && !lookId && !customized && !changed}
      onClick={() => commit(withBodySettings(DEFAULT_PRESET, draft), L("Výchozí motiv obnoven.", "Default theme restored."))}>
      {L("Použít výchozí motiv", "Use default theme")}
    </button>
  </section>;
}
