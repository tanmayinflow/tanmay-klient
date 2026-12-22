import { attachHoldSelection } from "./holdSelection.js";
import { TmIcon as FamilyIcon } from "./icons.jsx";
import { TmIcon } from "./icons.jsx";
// ----------------------------------------------------------------------
// SEZNAMY MÍSTNOSTÍ · jedna generace pro oba domy
// ----------------------------------------------------------------------
// Přepínač zobrazení, hledání v hlavičce, filtrační pilulky, pruh „vrátit"
// a dlouhý stisk pro výběr a přeuspořádání. Osobní aplikace je měla, klientská
// ne — a bez nich vypadala její Praxe, Prameny i Zápisník o generaci starší.
//
// Nic z toho není role-specifické. Rozdíl role se řeší v místnosti, ne tady.
//
// Písmo se bere z CSS proměnných (--tm-font-*).
import React, { useState } from "react";

export function createListUI(deps) {
  const { useT, L, hexA, TmIcLupa } = deps;
  const onGesture = deps.onGesture || (() => {});
  // Hosts without the custom drag label still need a visible, non-interactive
  // preview. Use the same theme values as the row it was lifted from.
  const makeGhost = deps.makeGhost || ((label, count, x, y) => {
    const node = document.createElement('div');
    node.setAttribute('aria-hidden', 'true');
    const title = String(label || '');
    node.textContent = title.slice(0, 22) + (title.length > 22 ? '…' : '') + (count > 1 ? ' · ' + count : '');
    Object.assign(node.style, {
      position:'fixed', zIndex:900, pointerEvents:'none', left:x+'px', top:y+'px',
      transform:'translate(-50%, -160%)', padding:'6px 13px', borderRadius:'999px',
      color:'var(--tm-heading)', background:'var(--tm-card)', border:'1px solid var(--tm-accent)',
      boxShadow:'var(--tm-shadow-lift)', fontFamily:'var(--tm-font-body)', fontSize:'13px', whiteSpace:'nowrap',
    });
    document.body.appendChild(node);
    return node;
  });
  const isHaptics = deps.isHaptics || (() => false);
  // Gesture state is owned here; the host may also suppress its room swipe.
  let gesture = 0;

  // ————————————————————————————————————————————————————————————
  // ZOBRAZENÍ MÍSTNOSTI · jedno tlačítko, čtyři hustoty
  // Od obsahu knihy (Seznam) po obrazy (Galerie). Přepíná se stejně jako
  // světlo a tma — jedním klepnutím; ikona se otočí a ukáže, kde jsi.
  // Volba se pamatuje zvlášť pro každou místnost: Zápisník má jiný rytmus
  // než Prameny a nutit je do jednoho by byla úspora na špatném místě.
  // ————————————————————————————————————————————————————————————
  const TM_VW_IC = {"seznam": <TmIcon id="view-list" size={18} />,"rows": <TmIcon id="view-rows" size={18} />,"cards": <TmIcon id="view-cards" size={18} />,"gal": <TmIcon id="view-gallery" size={18} />};
  const TmIcFiltr = ({ size = 17 }) => <TmIcon id="filter" size={size} />;
  const TM_VIEWS = [{ k: "seznam", cz: "Seznam", en: "List" }, { k: "rows", cz: "Řádky", en: "Rows" }, { k: "cards", cz: "Karty", en: "Cards" }, { k: "gal", cz: "Galerie", en: "Gallery" }];
  const tmViewOk = (k, views = TM_VIEWS) => views.some((v) => v.k === k) ? k : "rows";
  const tmViewLabel = (k, views = TM_VIEWS) => { const v = views.find((x) => x.k === tmViewOk(k, views)); return L(v.cz, v.en); };
  const tmNextView = (k, views = TM_VIEWS) => views[(views.findIndex((x) => x.k === tmViewOk(k, views)) + 1) % views.length].k;

  function ViewCycle({ value, onChange, extraView }) {
    const { t } = useT();
    const views = extraView ? [...TM_VIEWS, extraView] : TM_VIEWS;
    const cur = tmViewOk(value, views), nx = tmNextView(cur, views);
    return (
      <button type="button" data-tm-surface="control" onClick={() => onChange(nx)} aria-label={L("Zobrazení: ", "View: ") + tmViewLabel(cur, views)}
        title={L("Zobrazení · ", "View · ") + tmViewLabel(cur, views) + " → " + tmViewLabel(nx, views)}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, flexShrink: 0, background: "transparent", border: "none", borderRadius: 9, cursor: "pointer", color: t.textMuted }}>
        <span key={cur} className="tm-turn" style={{ display: "inline-flex" }}>{cur === extraView?.k ? extraView.icon : TM_VW_IC[cur]}</span>
      </button>
    );
  }


  // zaškrtnutí ve výběru · v každém zobrazení sedí jinde, proto vlastní kousek
  function VwMark({ on, corner }) {
    const { t } = useT();
    const base = { touchAction: "none", width: 18, height: 18, borderRadius: 6, flexShrink: 0, border: `1.5px solid ${on ? t.accent : t.border}`, background: on ? t.accent : hexA(t.bg, 0.7), color: t.bg, fontSize: 12, lineHeight: "16px", textAlign: "center" };
    if (corner) return <span className="tm-selmark" style={{ ...base, position: "absolute", top: 8, right: 8, zIndex: 2 }}>{on ? <FamilyIcon id="check" size={16} label={L("Hotovo","Done")} style={{ display: "inline-block", verticalAlign: "middle" }} /> : ""}</span>;
    return <span className="tm-selmark" style={base}>{on ? <FamilyIcon id="check" size={16} label={L("Hotovo","Done")} style={{ display: "inline-block", verticalAlign: "middle" }} /> : ""}</span>;
  }

  // Seznam / Karty / Galerie nad normalizovanou položkou. „Řádky" si obě
  // místnosti kreslí po svém — mají tam ruční pořadí a úpravy na místě.
  function RoomView({ view, items, selecting, selIds, onToggleSel, onOpen, current }) {
    const { t } = useT();
    const on = (id) => (selIds || []).includes(id);
    const cur = (id) => current && id === current;
    const hit = (id) => (ev) => { if (selecting) onToggleSel(id, ev && ev.shiftKey); else onOpen(id); };
    const cardBase = (id) => ({ position: "relative", background: on(id) ? hexA(t.accent, 0.07) : cur(id) ? hexA(t.sage, 0.09) : t.card, border: `1px solid ${on(id) ? t.accent : cur(id) ? t.sage : t.borderSoft}`, borderRadius: 12, cursor: "pointer", textAlign: "left", color: "inherit", fontFamily: "var(--tm-font-body)", padding: 0, overflow: "hidden" });

    if (view === "seznam") return (
      <div style={{ borderTop: `1px solid ${t.borderSoft}` }}>
        {items.map((it) => (
          <button key={it.id} data-pick={it.id} data-tm-surface="row" data-tm-surface-active={on(it.id) || cur(it.id) ? "true" : undefined} onClick={hit(it.id)}
            className="tm-nav-item tm-row" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 46, background: on(it.id) ? hexA(t.accent, 0.07) : cur(it.id) ? hexA(t.sage, 0.09) : "transparent", border: "none", borderRadius: 8, padding: "7px 8px", cursor: "pointer", textAlign: "left", color: "inherit", fontFamily: "var(--tm-font-body)" }}>
            {selecting && <VwMark on={on(it.id)} />}
            {it.thumbnail}
            {it.star && <span style={{ color: t.accent, fontSize: 12, flexShrink: 0 }}>★</span>}
            <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--tm-font-display)", fontSize: 15, color: t.textSec, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</span>
            {it.date && <span style={{ flexShrink: 0, fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, fontVariantNumeric: "tabular-nums", ...(it.thumbnail ? {maxWidth:"40%",textAlign:"right"} : {}) }}>{it.date}</span>}
          </button>
        ))}
      </div>
    );

    if (view === "cards") return (
      <div className="tm-vgrid">
        {items.map((it) => (
          <button key={it.id} data-pick={it.id} data-tm-surface="card" data-tm-surface-active={on(it.id) || cur(it.id) ? "true" : undefined} onClick={hit(it.id)} className="tm-lift" style={{ ...cardBase(it.id), display: "flex", flexDirection: "column", minHeight: 130, padding: "13px 13px 11px" }}>
            {selecting && <VwMark on={on(it.id)} corner />}
            <span style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
              {it.thumbnail}
              {it.star && <span style={{ color: t.accent, fontSize: 12, marginTop: 3 }}>★</span>}
              <span className="tm-clamp2" style={{ fontFamily: "var(--tm-font-display)", fontSize: 15, color: t.heading, lineHeight: 1.25, paddingRight: selecting ? 20 : 0 }}>{it.title}</span>
            </span>
            {it.preview && <span className="tm-clamp3" style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, lineHeight: 1.55, marginTop: 6, flex: 1 }}>{it.preview}</span>}
            {(it.meta || it.date) && <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 8 }}>{it.meta}{it.date && <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, fontVariantNumeric: "tabular-nums" }}>{it.date}</span>}</span>}
          </button>
        ))}
      </div>
    );

    if (view === "gal") return (
      <div className="tm-vgrid">
        {items.map((it) => {
          const f = it.face || {};
          return (
            <button key={it.id} data-pick={it.id} data-tm-surface="card" data-tm-surface-active={on(it.id) || cur(it.id) ? "true" : undefined} onClick={hit(it.id)} className="tm-lift" style={cardBase(it.id)}>
              {selecting && <VwMark on={on(it.id)} corner />}
              {/* tvář · obrázek, jinak útržek stránky, jinak iniciála. Nikdy
                  dvakrát tentýž glyf — z toho se nedá nic vyčíst. */}
              <span data-tm-surface="inset" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", height: 108, borderBottom: f.noDivider ? "none" : `1px solid ${t.borderSoft}`, background: t.callout, overflow: "hidden" }}>
                {f.cover || (f.img
                  ? <img src={f.img} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  : f.text
                    ? <><span className="tm-clamp5" style={{ alignSelf: "stretch", width: "100%", padding: "10px 11px 0", fontFamily: "var(--tm-font-body)", fontSize: 12, lineHeight: 1.62, color: t.textMuted, textAlign: "left" }}>{f.text}</span>
                      <span data-tm-surface="fade" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 26, background: `linear-gradient(${hexA(t.callout, 0)}, ${t.callout})` }} /></>
                    : <span style={{ fontFamily: "var(--tm-font-display)", fontSize: 36, color: t.sand, opacity: 0.5, lineHeight: 1 }}>{f.ini || "·"}</span>)}
                {f.glyph && <span style={{ position: "absolute", left: 8, bottom: 7, color: t.sand, opacity: 0.5, display: "inline-flex" }}>{React.createElement(f.glyph, { size: 15 })}</span>}
                {f.badge && <span style={{ position: "absolute", right: 9, bottom: 5, fontFamily: "var(--tm-font-display)", fontSize: 15, color: t.sand }}>{f.badge}</span>}
              </span>
              <span style={{ display: "block", padding: "9px 11px 11px" }}>
                <span style={{ display: "flex", alignItems: "flex-start", gap: 5 }}>
                  {it.star && <span style={{ color: t.accent, fontSize: 12, marginTop: 2 }}>★</span>}
                  <span className="tm-clamp2" style={{ fontFamily: "var(--tm-font-display)", fontSize: 15, color: t.heading, lineHeight: 1.25 }}>{it.title}</span>
                </span>
                {(it.metaGal || it.meta) && <span style={{ display: "flex", alignItems: "center", gap: 5, overflow: "hidden", marginTop: 5, ...(it.metaGal ? {flexWrap:"wrap",minHeight:20} : {height:20}) }}>{it.metaGal || it.meta}</span>}
              </span>
            </button>
          );
        })}
      </div>
    );
    return null;
  }

  function HdrIcon({ on, title, onClick, children }) {
    const { t } = useT();
    return (
      <button type="button" data-tm-surface="control" data-tm-surface-active={on ? "true" : undefined} title={title} aria-label={title} onClick={onClick}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 36, height: 38, flexShrink: 0, background: on ? hexA(t.accent, 0.12) : "transparent", border: "none", borderRadius: 9, cursor: "pointer", color: on ? t.accent : t.textMuted }}>{children}</button>
    );
  }
  // Quiet search line, with no second card around the field.
  function HdrSearch({ value, onChange, onClose, placeholder }) {
    const { t } = useT();
    return (
      <div className="tm-hdr-search" role="search" style={{ display: "flex", alignItems: "center", gap: 8, borderBottom: `1px solid ${t.border}`, minHeight: 44, margin: "4px 0 16px", maxWidth: 640 }}>
        <span style={{ color: t.sand, display: "inline-flex", flexShrink: 0 }}><TmIcLupa size={15} /></span>
        <input type="search" aria-label={placeholder} autoFocus value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { if (value) onChange(""); else onClose(); } }} placeholder={placeholder}
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "6px 0", background: "transparent", border: "none", borderRadius: 0, color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 16 }} />
        <button type="button" aria-label={L("Zavřít hledání", "Close search")} onClick={() => { onChange(""); onClose(); }} style={{ display: "grid", placeItems: "center", background: "transparent", border: "none", cursor: "pointer", color: t.accentInk || t.accent, flexShrink: 0, width: 44, height: 44 }}><FamilyIcon id="close" size={18} /></button>
      </div>
    );
  }
  function HdrLbl({ children }) {
    const { t } = useT();
    return <span style={{ width: "100%", fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.14em", fontSize: 12, lineHeight: 1.5, color: t.sage, margin: "2px 0 -2px" }}>{children}</span>;
  }

  function FiltrPill({ on, onClick, children, "aria-pressed": pressed }) {
    const { t } = useT();
    return (
      <button type="button" aria-pressed={pressed} data-tm-surface="chip" data-tm-surface-active={on ? "true" : undefined} onClick={onClick} style={{ display: "inline-flex", alignItems: "center", minHeight: 34, background: on ? hexA(t.accent, 0.12) : "transparent", border: `1px solid ${on ? t.accent : t.borderSoft}`, borderRadius: 999, padding: "5px 13px", cursor: "pointer", color: on ? t.accent : t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{children}</button>
    );
  }

  function UndoBar({ bar, onClose }) {
    const { t } = useT();
    React.useEffect(() => {
      if (!bar) return;
      const id = setTimeout(onClose, 8000);
      return () => clearTimeout(id);
    }, [bar]);
    if (!bar) return null;
    return (
      <div className="tm-selbar" style={{ position: "sticky", bottom: 16, display: "flex", alignItems: "center", gap: 10, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 12, padding: "10px 14px", boxShadow: "0 10px 30px rgba(0,0,0,0.3)", zIndex: 50, marginTop: 10, animation: "tmsettle .3s ease-out" }}>
        <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{bar.text}</span>
        <button onClick={() => { bar.fn(); onClose(); }} style={{ background: "transparent", border: `1px solid ${t.accent}`, borderRadius: 999, minHeight: 32, padding: "5px 15px", cursor: "pointer", color: t.accent, fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, flexShrink: 0 }}>{L("Vrátit", "Undo")}</button>
        <button onClick={onClose} title={L("Zavřít", "Close")} style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontSize: 15, width: 28, height: 32, flexShrink: 0 }}><FamilyIcon id="close" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
      </div>
    );
  }

  function trackGesture() {
    let owned = null;
    return active => {
      if (active) { owned = {}; gesture = owned; onGesture(1); }
      else {
        const finished = owned; owned = null;
        // Leave the host's touchend handler blocked through this event turn.
        setTimeout(() => { if (gesture === finished) { gesture = 0; onGesture(0); } }, 0);
      }
    };
  }

  function useHoldReorder(ref, id, attr, onOverRef, disabledRef, allowSelf = false) {
    const [dragging, setDragging] = useState(false);
    React.useEffect(() => {
      const root = ref.current;
      if (!root) return;
      return attachHoldSelection({
        root, attr, singleRow: { onOverRef, disabledRef, allowSelf }, makeGhost, isHaptics,
        onDragging: source => setDragging(source != null), onGesture: trackGesture(),
      });
    }, [ref, id, attr, onOverRef, disabledRef, allowSelf]);
    return dragging;
  }

  function useHoldSelect({ rootRef, attr, tabAttr, stateRef, actionsRef, mouseAny, active = true }) {
    const [dragging, setDragging] = useState(null);
    React.useEffect(() => {
      const root = rootRef.current;
      if (!active || !root) return;
      return attachHoldSelection({ root, attr, tabAttr, stateRef, actionsRef, mouseAny, makeGhost, isHaptics,
        onDragging: setDragging, onGesture: trackGesture(),
      });
    }, [rootRef, attr, tabAttr, stateRef, actionsRef, mouseAny, active]);
    return dragging;
  }

  return {
    TM_VIEWS, tmViewOk, tmViewLabel, tmNextView, TM_VW_IC, TmIcFiltr,
    ViewCycle, VwMark, RoomView, HdrIcon, HdrSearch, HdrLbl, FiltrPill, UndoBar, useHoldSelect, useHoldReorder,
  };
}
