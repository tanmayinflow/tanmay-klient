import "./landscapeDetails.css";
import { createLandscapeEntries } from "./landscapeEntries.jsx";
import { createLandscapeSignals } from "./landscapeSignals.jsx";
import { landscapeOverview } from "../product/landscapeOverview.js";
import { landscapePatterns } from "../product/landscapePatterns.js";
import { isRestLandscape } from "../product/practice.js";
import { landscapeIntention, landscapeQuestion, roomDescription, quickDraft, quickReady, saveQuickReviews } from "../product/landscapeCheckin.js";
import { tvar } from "../lang/lang.js";
import businessIllustration from "../../artwork/compass-bee.png";
import { DateField } from './DateField.jsx';
import {useGuideAction} from "./guideNavigation.jsx";
import { TmIcon as FamilyIcon } from "./icons.jsx";
import { EmptyRoomArt } from "./states.jsx";
// ----------------------------------------------------------------------
// KOMPAS · jedna orientace pro oba domy
// ----------------------------------------------------------------------
// Krajina, cíle, dílna, detail cíle i detail krajiny. Dosud to byly dvě
// implementace a klientská byla o generaci pozadu: emoji místo rytin,
// natvrdo anglické popisky („Achievability", „Target Date", „Comments"),
// žádní čekající, žádný spouštěč, žádný výběr krajiny v detailu.
//
// Rozdíl role se řeší tím, co se do továrny předá:
//   · `sideSlot`    druhý sloupec dnešního kroku · sdílené Pomodoro
//   · `hasCoachGoals` má tenhle dům cíle od trenéra? · rozhoduje o štítku
//
// Dvě třídy cíle se v rozhraní jmenují Moje a Od Kryštofa. Nikde „locked",
// nikde „admin goal", nikde „system-owned". Co smí kdo měnit, neříká
// tahle vrstva — ptá se `mayEditGoalField` v product/compass.js.
//
// Písmo se bere z CSS proměnných (--tm-font-*).
import React, { useState } from "react";
import { TmIcon, tmIconId, createIconUI } from "./icons.jsx";
import { GOAL_OWNER, TM_UTEK, tmOtocFor, mayEditGoalField, goalOwnerLabel, G_VIEWS } from "../product/compass.js";
import { areaReviewWeek, areaReviewWeekEnd, shiftAreaReviewWeek, areaReviewFor, areaReviewDraft, areaReviewRow, changeAreaRating, canSaveAreaReview, areaImportanceDue, compassFocus, sameCompassFocus, saveCompassFocus, saveLandscapeWeek } from "../product/areaReviews.js";
import { landscapeLongTermGoals, saveLongTermGoal, archiveLongTermGoal, deleteLongTermGoal, goalLandscape, goalLongTermGoal, linkGoalToLongTerm } from "../product/longTermGoals.js";

export function createCompassUI(deps) {
  const {
    useT, useStore, L, LV, GS, PL, hexA, uid, getLang,
    // atomy
    Tag, Select, ProgressBar, MetaSection, PropRow,
    // stavební prvky domu
    PageTitle, Divider, Eyebrow, Prazdno, LinkPill, Drawer, CenterSheet, DayTasks,
    // ikony
    TmIcKompas, TmIcOblasti, TmIcCile, TmIcPraxe, TmRyt,
    // styly
    iconBtn, fieldStyle, metaLabel, pProse, twoCol,
    // konstanty domu
    PRIO_ORDER, PRIOS, PRIO_COLOR, GSTATUS_COLOR, GOAL_STATUSES,
    AREA_COLOR, AREA_ICON, AREAS, ACHIEVES, ACH_SHORT,
    areaClean, areaLabel,
    // čas
    todayISO, fmtCZ, tmToTop,
    // role
    sideSlot = null,
    role = "owner",
  } = deps;

  const LandscapeEntries = createLandscapeEntries(deps);
  const LandscapeSignals = createLandscapeSignals(deps);

  // Ikonový systém · glyfy cílů a krajin, výběr vlastní ikony
  const { TmObjIcon, TmIconPickerButton } = createIconUI({ useT, L });

  function CompassDetailSheet({open,onClose,children}) {
    if (!open) return null;
    return <CenterSheet className="tm-compass-surface" title={L("Kompas", "Compass")} vrstva={190} onClose={onClose}>{children}</CenterSheet>;
  }

  const lang = () => (getLang ? getLang() : "cs");

  function useReviewDay() {
    const [date, setDate] = useState(todayISO);
    React.useEffect(() => {
      const refresh = () => setDate(todayISO());
      const timer = setInterval(refresh, 60000);
      window.addEventListener("focus", refresh);
      return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
    }, []);
    return date;
  }

  const reviewDateLabel = date => new Intl.DateTimeFormat(lang() === "en" ? "en-GB" : "cs-CZ", { day: "numeric", month: "numeric" }).format(new Date(date + "T12:00:00"));
  const reviewPeriodLabel = (first,last) => {
    const year = last.slice(0,4);
    return [reviewDateLabel(first), first.startsWith(year) ? null : first.slice(0,4), L("až","to"), reviewDateLabel(last), year].filter(Boolean).join(" ");
  };
  const reviewWeekLabel = week => reviewPeriodLabel(week,areaReviewWeekEnd(week));

  // ---- rytiny krajin ------------------------------------------------------
  // Rytina má přednost před emoji vždycky, když pro krajinu existuje. Dřív se
  // brala jen při přesné shodě uložené ikony se zárodečnou — a u Business se
  // pak ukázala dračí hlava, která do tohohle domu nepatří.
  const areaIconIds = {
    "Body":"body", "General health":"leaf", "Mental Health":"heart",
    "Partnership":"repetition", "Blood Family wellfear":"family", "Friendship":"campfire",
    "Finances":"coin", "Business":"enterprise", "Adventure":"travel",
    "Art":"music", "Life mission":"bindu", "Rest and play":"moon",
  };
  const landscapeKey = name => isRestLandscape(name) ? "Rest and play" : areaClean(name);
  const TmGeoAch = (s) => <TmIcon id="achievement" size={s} />;
  const TmGeoStav = (s) => <TmIcon id="state" size={s} />;
  const TmGeoTerm = (s) => <TmIcon id="appointment" size={s} />;
  const TmGeoArch = (s) => <TmIcon id="archetype" size={s} />;
  const TmGeoCil = (s) => <TmIcon id="relationship" size={s} />;
  // Komentář · z jednoho bodu se šíří dva oblouky. Řeč jako kruhy na vodě.
  const TmGeoSlovo = (s) => <TmIcon id="comment" size={s} />;

  const landscapeArt = {
    "Body": "rings-ornament",
    "General health": "sage-sprig",
    "Mental Health": "pool",
    "Partnership": "eagles",
    "Blood Family wellfear": "oak-ornament",
    "Friendship": "embers",
    "Finances": "coin-study",
    "Business": "honeybee",
    "Rest and play": "sauna",
    "Adventure": "alpine-trail",
    "Art": "guitar",
    "Life mission": "north-star-ornament",
  };
  function LandscapeIllustration({ name }) {
    const motif = landscapeArt[landscapeKey(name)] || "field-map";
    const source = motif === "honeybee" ? businessIllustration : `/media/landscapes/${motif}.webp`;
    if (motif === "rings-ornament") {
      return <span className="tm-area-ring-pair" aria-hidden="true">
        <img className="tm-area-engraving" src={source} alt="" />
        <img className="tm-area-engraving" src={source} alt="" />
      </span>;
    }
    if (motif === "sauna" || motif === "honeybee") {
      const url = motif === "sauna" ? source + "?v=2" : source;
      return <span aria-hidden="true" className="tm-area-engraving tm-area-ink" data-engraving={motif}
        style={{ "--engraving-mask":`url("${url}")` }}/>;
    }
    return <img className="tm-area-engraving" src={source} alt="" />;
  }

  function AreaGlyph({ name, size = 15 }) {
    const { t } = useT();
    const st = useStore();
    const a = st.listAreas().find((x) => x.name === name);
    // 1. vybraná ikona · 2. rytina osiva · 3. starý znak (známý se překreslí)
    const id = tmIconId(a?.iconId) || areaIconIds[landscapeKey(name)];
    return <span style={{ display:"inline-flex", color:t.sand, flexShrink:0 }}>
      {id ? <TmIcon id={id} size={size} /> : <TmObjIcon obj={{ icon:a?.icon || AREA_ICON[name] || "" }} kind="area" size={size+1} />}
    </span>;
  }

  // ---- Moje / Od Kryštofa --------------------------------------------------
  // Klidný štítek, ne zámek. Ukáže se u cíle od trenéra vždy; u vlastního jen
  // v domě, kde obě třídy současně existují — jinak by „Moje" bylo šumem.
  function OwnerBadge({ g }) {
    const { t } = useT();
    const st = useStore();
    const coach = g && g.owner === GOAL_OWNER.COACH;
    const both = typeof st.hasCoachGoals === "function" ? st.hasCoachGoals() : false;
    if (!coach && !both) return null;
    return (
      <span style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, padding: "2px 8px", borderRadius: "var(--tm-r-tag)", whiteSpace: "nowrap", flexShrink: 0, color: coach ? (t.accentInk || t.accent) : t.sage, background: hexA(coach ? t.accent : t.sage, 0.1), border: `1px solid ${hexA(coach ? t.accent : t.sage, 0.28)}` }}>
        {goalOwnerLabel(g, lang())}
      </span>
    );
  }

  const smim = (g, field) => mayEditGoalField(role === "coach" ? "coach" : "client", g, field);

  // ---- karta cíle ---------------------------------------------------------
  function GoalCard({ g, onOpen }) {
    const { t, tags } = useT();
    const st = useStore();
    const today = todayISO();
    const overdue = g.target && g.target < today && g.status !== "Completed";
    const inToday = st.getDay(today).tasks.some((task) => task.text === g.name);
    const fmtT = (iso) => { if (!iso) return null; const [y, m, d] = iso.split("-"); return (+d) + ". " + (+m) + ". " + y; };
    return (
      <div data-tm-surface="card" onClick={() => onOpen && onOpen(g.name)} style={{ background: t.card, border: `1px solid ${t.borderSoft}`, borderRadius: "var(--tm-r-md)", padding: "12px 14px", marginBottom: 10, cursor: "pointer", boxShadow: t.shadow }} className="tm-nav-item tm-lift">
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 8 }}>
          <span style={{ color: t.textMuted, fontSize: 13, lineHeight: "20px" }}>◎</span>
          <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--tm-font-body)", fontSize: 15, fontWeight: 500, color: g.status === "Completed" ? t.textMuted : t.heading, textDecoration: g.status === "Completed" ? "line-through" : "none", lineHeight: 1.4 }}>{g.name}</span>
          <OwnerBadge g={g} />
          {smim(g, "id") && <button type="button" aria-label={`${L("Přesunout cíl do koše", "Move goal to trash")}: ${g.name}`} title={L("Do koše", "To trash")} onClick={event => { event.stopPropagation(); st.ask(L(`Přesunout „${g.name}" do koše?`, `Move "${g.name}" to trash?`), () => { if (g.user) st.removeUserGoal(g.id); else st.trashBuiltinGoal(g.name); }); }} style={{ ...iconBtn(t), minWidth: 40, minHeight: 40, border: "none", color: t.textMuted, flexShrink: 0 }}><FamilyIcon id="trash" size={16}/></button>}
        </div>
        {g.area && (
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
            <AreaGlyph name={g.area} size={14} />
            <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textSec, borderBottom: `1px solid ${t.border}` }}>{areaLabel(g.area)}</span>
          </div>
        )}
        {g.target && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: overdue ? tags.red.fg : t.textMuted, marginBottom: 7 }}>{fmtT(g.target)}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {g.prio && <Tag label={PL(g.prio)} color={PRIO_COLOR[g.prio] || "default"} />}
          {g.status !== "Completed" && (
            inToday
              ? <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.sage, marginLeft: "auto" }}>{L("✓ dnes", "✓ today")}</span>
              : <button onClick={(e) => { e.stopPropagation(); st.pushGoalToDay(g.name); }} title={L("Přidat do dnešních cílů", "Add to today's goals")} style={{ marginLeft: "auto", background: "transparent", border: `1px solid transparent`, borderRadius: "var(--tm-r-pill)", padding: "1px 9px", cursor: "pointer", color: t.inkSand || t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{L("→ dnes", "→ today")}</button>
          )}
        </div>
      </div>
    );
  }

  // ---- sloupcová deska ----------------------------------------------------
  function Board({ groups, onOpen, onMove }) {
    const { t, tags } = useT();
    const [overCol, setOverCol] = useState(null);
    const dnd = !!onMove;
    const getName = (e) => { const d = (e.dataTransfer.getData("text/plain") || "").split(":"); return d[0] === "goal" ? d.slice(1).join(":") : null; };
    return (
      <div style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 8, WebkitOverflowScrolling: "touch" }}>
        {groups.map(([title, color, items, dropVal]) => {
          const c = (tags[color] || tags.default).fg;
          const colOver = overCol === title;
          return (
            <div
              key={title}
              onDragOver={dnd ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOverCol(title); } : undefined}
              onDragLeave={dnd ? () => setOverCol((x) => (x === title ? null : x)) : undefined}
              onDrop={dnd ? (e) => {
                e.preventDefault(); setOverCol(null);
                const n = getName(e); if (!n) return;
                onMove(n, dropVal, null); // tělo sloupce → na konec
              } : undefined}
              className="tm-bcol"
              style={{ minWidth: 240, maxWidth: 285, flex: "1 0 240px", display: "flex", flexDirection: "column", maxHeight: "min(560px, calc(64 * var(--tm-vh)))", background: hexA(c, colOver ? 0.12 : 0.055), border: `1px solid ${hexA(c, colOver ? 0.4 : 0.14)}`, borderRadius: "var(--tm-r-md)", padding: "10px 6px 4px 10px", transition: "background .15s ease, border-color .15s ease" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, paddingLeft: 2, flexShrink: 0 }}>
                <Tag label={title} color={color} />
                <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}>{items.length}</span>
              </div>
              <div className="tm-bcol-in" style={{ overflowY: "auto", flex: 1, minHeight: 0, paddingRight: 4 }}>
                {items.map((g) => {
                  // Cíl od trenéra se nepřetahuje mezi krajinami ani prioritami —
                  // ty pole píše on. Stav a krok zůstávají klientovi.
                  const drag = dnd && smim(g, "status");
                  return (
                    <div
                      key={g.name}
                      draggable={drag}
                      onDragStart={drag ? (e) => { e.dataTransfer.setData("text/plain", "goal:" + g.name); e.dataTransfer.effectAllowed = "move"; } : undefined}
                      onDragOver={dnd ? (e) => { e.preventDefault(); e.stopPropagation(); setOverCol(title); } : undefined}
                      onDrop={dnd ? (e) => {
                        e.preventDefault(); e.stopPropagation(); setOverCol(null);
                        const n = getName(e); if (!n || n === g.name) return;
                        onMove(n, dropVal, g.name);
                      } : undefined}
                      style={drag ? { cursor: "grab" } : undefined}
                    >
                      <GoalCard g={g} onOpen={onOpen} />
                    </div>
                  );
                })}
                {items.length === 0 && <div style={{ fontFamily: "var(--tm-font-body)", fontStyle: "italic", fontSize: 12, color: t.textMuted, padding: "2px 4px 8px" }}>—</div>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // ---- nový cíl -----------------------------------------------------------
  function AddGoalForm({ initiallyOpen = false, fixedArea, onDone } = {}) {
    const { t } = useT();
    const st = useStore();
    const areas = st.listAreas();
    const [open, setOpen] = useState(initiallyOpen);
    const [name, setName] = useState("");
    const [selected, setArea] = useState(areas[0]?.name || "");
    const area = fixedArea ?? selected;
    const title = name.trim();
    const duplicate = open && title && (st.coll?.goalEdits?.[title]?.trashed || st.allGoals().some(g => g.name?.trim() === title));
    const valid = !!title && !duplicate && (!area || areas.some(a => a.name === area));
    const [prio, setPrio] = useState("Normal");
    const [target, setTarget] = useState("");
    const otoc = tmOtocFor(name);
    const otocLbl = otoc ? L(otoc.cz, otoc.en) : null;
    const ulozit = () => {
      if (!valid) return;
      st.addGoal({ id: uid(), name: title, area, areas: area ? [area] : [], status: "Not started", prio, ach: "", target });
      setName(""); setTarget(""); setOpen(false); onDone?.();
    };
    if (!open) return <button onClick={() => setOpen(true)} style={{ background: "transparent", border: `1px solid transparent`, borderRadius: "var(--tm-r-sm)", padding: "10px 14px", cursor: "pointer", color: t.inkSand || t.sand, fontFamily: "var(--tm-font-body)", fontSize: 13, width: "100%", textAlign: "left", marginBottom: 12 }}><FamilyIcon id="add" size={16} label={L("Přidat","Add")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("Nový cíl", "New goal")}</button>;
    return (
      <div style={{ background: t.callout, border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-md)", padding: 12, marginBottom: 12, boxShadow: t.shadow }}>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent?.isComposing) { e.preventDefault(); ulozit(); } }} aria-label={L("Název cíle","Goal name")} placeholder={L("Název cíle…", "Goal name…")} style={{ ...fieldStyle(t), marginBottom: 8 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          {fixedArea == null && <Select value={area} onChange={setArea} style={{ maxWidth: 220, width: 220 }} options={areas.map((a) => ({ v: a.name, label: areaLabel(a.name) }))} />}
          <Select value={prio} onChange={setPrio} style={{ maxWidth: 130, width: 130 }} options={PRIOS.map((x) => ({ v: x, label: PL(x) }))} />
          <DateField type="date" value={target} onChange={(e) => setTarget(e.target.value)} style={{ ...fieldStyle(t), maxWidth: 170, colorScheme: t.mode === "light" ? "light" : "dark" }} />
        </div>
        {duplicate && <div role="status" style={{ fontSize:13, color:t.textSec, marginBottom:10 }}>{L("Cíl s tímto názvem už existuje. Zvol jiný název nebo se podívej do koše.", "This goal name is already in use. Choose another name or check the trash.")}</div>}
        {TM_UTEK.test(name) && (
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", margin: "-4px 0 12px" }}>
            <span style={{ flex: 1, minWidth: 200, fontFamily: "var(--tm-font-body)", fontStyle: "italic", fontSize: 13, color: t.textMuted, lineHeight: 1.55 }}>{L("Napiš to jako to, k čemu jdeš, ne jako to, od čeho utíkáš.", "Write it as what you are moving toward, not what you are running from.")}</span>
            {otocLbl && (
              <button onClick={() => setName(otocLbl)} style={{ background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: "var(--tm-r-pill)", padding: "5px 13px", cursor: "pointer", color: t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12, whiteSpace: "nowrap" }}>{otocLbl}</button>
            )}
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" disabled={!valid} onClick={ulozit} style={{ minHeight:44, opacity:valid ? 1 : .55, background: t.accent, color: t.onAccent || t.bg, border: "none", borderRadius: "var(--tm-r-sm)", padding: "8px 16px", cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13, fontWeight: 500 }}>{L("Uložit", "Save")}</button>
          <button type="button" onClick={() => { setOpen(false); onDone?.(); }} style={{ minHeight:44, background: "transparent", color: t.textSec, border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-sm)", padding: "8px 16px", cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{L("Zrušit", "Cancel")}</button>
        </div>
      </div>
    );
  }

  // ---- nová krajina -------------------------------------------------------
  function AddAreaForm({ onDone }) {
    const { t } = useT();
    const st = useStore();
    const [name, setName] = useState("");
    const [iconId, setIconId] = useState(null);
    const save = () => {
      const v = name.trim();
      if (!v) return;
      if (st.listAreas().some((a) => a.name.toLowerCase() === v.toLowerCase() || (isRestLandscape(a.name) && isRestLandscape(v)))) { st.ask(L("Krajina s tímto jménem už existuje.", "A landscape with this name already exists."), null); return; }
      st.addArea({ name: v, icon: "▦", iconId: iconId || undefined });
      onDone && onDone();
    };
    return (
      <div style={{ background: t.callout, border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-md)", padding: 12, marginBottom: 14, boxShadow: t.shadow }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          <TmIconPickerButton obj={{ iconId }} kind="area" onPick={setIconId} />
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} placeholder={L("Název krajiny…", "Landscape name…")} style={{ ...fieldStyle(t), flex: 1, minWidth: 180 }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={save} disabled={!name.trim()} style={primaryAction(t)}>{L("Vytvořit", "Create")}</button>
          <button onClick={onDone} style={{ background: "transparent", color: t.textSec, border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-sm)", padding: "7px 15px", cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{L("Zrušit", "Cancel")}</button>
        </div>
        <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, fontStyle: "italic", marginTop: 8 }}>{L("Vyber si ikonu. Krajina se objeví ve všech filtrech a odznacích.", "Choose an icon. The landscape appears in all filters and chips.")}</div>
      </div>
    );
  }

  const quietAction = t => ({
    display:"inline-flex", alignItems:"center", justifyContent:"center", minHeight:44,
    padding:"5px 0", color:t.accentInk || t.accent, background:"transparent", border:0,
    cursor:"pointer", fontFamily:"var(--tm-font-body)", fontSize:13,
  });
  const primaryAction = t => ({ ...quietAction(t), border:"1px solid " + t.border, borderRadius:10, padding:"7px 15px" });
  const actionRow = { display:"flex", gap:"4px 16px", alignItems:"center", flexWrap:"wrap" };
  const roomLabel = key => ({
    less:L("Méně","Less"), same:L("Stejně","The same"), more:L("Více","More"),
  })[key];

  function StepInput({ label, value, onChange }) {
    const { t } = useT();
    return <label style={{ display:"block", marginTop:12, fontFamily:"var(--tm-font-body)", fontSize:13, color:t.textSec }}>
      {label} <span style={{color:t.textMuted}}>{L("(nepovinné)","(optional)")}</span>
      <textarea value={value} maxLength={600} rows={2} onChange={e=>onChange(e.target.value)}
        placeholder={L("Až …, udělám …","When …, I will …")}
        style={{...fieldStyle(t),display:"block",width:"100%",boxSizing:"border-box",resize:"vertical",marginTop:6,background:"transparent"}} />
    </label>;
  }

  function ThisWeek({ onOpen }) {
    const st = useStore();
    const date = useReviewDay();
    const week = areaReviewWeek(date);
    const areas = st.listAreas();
    if (!areas.length) return null;
    return <WeekChoice key={week} week={week} areas={areas} onOpen={onOpen} />;
  }

  function WeekChoice({ week, areas, onOpen }) {
    const { t } = useT();
    const st = useStore();
    const current = compassFocus(st.coll, week, areas);
    const stored = compassFocus(st.coll, week);
    const previous = shiftAreaReviewWeek(week,-1);
    const last = compassFocus(st.coll,previous,areas);
    const [draft,setDraft] = useState(null);
    const editing = !!draft || !current;
    const question = L("Které krajině chci věnovat pozornost?","Which landscape needs my attention?");
    const valid = draft && (!draft.area || areas.some(a=>a.name===draft.area));
    const stale = draft && (!valid || !sameCompassFocus(draft.before,stored));
    const begin = area => {
      const proposed = areaReviewFor(st.areaVlqOf?.(area),previous)?.nextStep;
      const step = current?.area === area ? current.step : typeof proposed === "string" ? proposed : "";
      setDraft({area,step,before:stored});
    };
    const save = () => {
      if (!draft || stale || areaReviewWeek(todayISO()) !== week) return;
      st.persistColl(c=>saveCompassFocus(c,week,draft.area ? draft : null,draft.before));
      setDraft(null);
    };
    const ink = t.accentInk || t.accent;
    return <section data-compass-week={week} style={{ marginTop:30, fontFamily:"var(--tm-font-body)", fontSize:14, color:t.text, overflowWrap:"anywhere" }}>
      <Eyebrow>{L("Tento týden","This week")}</Eyebrow>
      <div style={{ borderTop:"1px solid "+t.borderSoft, paddingTop:10 }}>
        {editing ? <>
          <div style={{lineHeight:1.55,marginBottom:8}}>{question}</div>
          <Select label={question} value={draft?.area || ""} placeholder={L("Vybrat krajinu","Choose a landscape")}
            onChange={area=>{ if (area!==draft?.area) begin(area); }}
            style={{ width:"100%", background:"transparent", borderRadius:10, textAlign:"left" }}
            options={[
              ...(current ? [{ v:"", label:L("Bez vybrané krajiny","No landscape this week") }] : []),
              ...areas.map(({name})=>({
                v:name,
                label:<span style={{ display:"inline-flex", alignItems:"center", gap:9, maxWidth:"100%", verticalAlign:"middle" }}>
                  <AreaGlyph name={name} size={17}/>
                  <span style={{ minWidth:0, overflow:"hidden", textOverflow:"ellipsis" }}>{areaLabel(name)}</span>
                </span>,
              })),
            ]}/>
          {draft?.area && <StepInput label={L("Jeden krok na tento týden","One step this week")} value={draft.step} onChange={step=>setDraft({...draft,step})}/>}
          {draft && <>
            {stale && <p role="status">{L("Výběr se mezitím změnil. Zruš úpravu a zkontroluj ho.","The selection has changed. Cancel and review it again.")}</p>}
            {current && draft.area!==current.area && !stale && <p style={{fontSize:13,color:t.textSec}}>
              {L("Původní volba","Previous choice")} · {areaLabel(current.area)}{current.step && " · "+current.step}
            </p>}
            <div style={{...actionRow,marginTop:8}}>
              <button type="button" disabled={!!stale} onClick={save} style={primaryAction(t)}>
                {!draft.area ? L("Zrušit výběr","Clear choice") : current && draft.area!==current.area ? L("Nahradit výběr","Replace choice") : L("Uložit","Save")}
              </button>
              <button type="button" onClick={()=>setDraft(null)} style={quietAction(t)}>{L("Zpět","Cancel")}</button>
            </div>
          </>}
        </> : <>
          <div style={{...actionRow,justifyContent:"space-between"}}>
            <button type="button" style={{...quietAction(t),gap:9,textAlign:"left",fontFamily:"var(--tm-font-display)",fontSize:20,color:t.heading}}
              onClick={()=>onOpen(current.area)}>
              <AreaGlyph name={current.area} size={18}/>{areaLabel(current.area)}
            </button>
            <button type="button" onClick={()=>begin(current.area)} style={quietAction(t)}>{L("Upravit","Edit")}</button>
          </div>
          {current.step && <p style={{margin:"4px 0",fontFamily:"var(--tm-font-display)",fontSize:19,whiteSpace:"pre-wrap",lineHeight:1.5}}>{current.step}</p>}
          <button type="button" style={{...quietAction(t),color:ink}} onClick={()=>onOpen(current.area)}>{L("Ohlédnout se za týdnem ›","Review this week ›")}</button>
        </>}
        {last?.step && <p style={{fontSize:13,color:t.textSec,lineHeight:1.5,margin:"10px 0 0",whiteSpace:"pre-wrap"}}>
          {L("Minulý krok","Last week’s step")} · {areaLabel(last.area)} · {last.step}
        </p>}
      </div>
    </section>;
  }

  // ---- odznaky krajin -----------------------------------------------------
  function AreaChips({ onOpen, onAdd }) {
    const { t } = useT();
    const st = useStore();
    const date = useReviewDay();
    const [overview, setOverview] = useState(false);
    const [quick,setQuick]=useState(false);
    const start=React.useRef(null);
    const areas = st.listAreas();
    const all = st.allGoals();
    if (quick) return <div ref={start}><QuickRatings date={date} areas={areas} onDone={saved=>{
      setQuick(false);
      if (saved) setOverview(true);
      requestAnimationFrame(()=>start.current?.scrollIntoView?.({block:"start"}));
    }}/></div>;
    return (
      <div ref={start}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 10, fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textSec }}>
          {!overview && !!areas.length && <button type="button" onClick={()=>setQuick(true)} style={quietAction(t)}>{L("Rychlé hodnocení","Quick review")}</button>}
          <button onClick={() => setOverview(!overview)} aria-expanded={overview} style={{ background: "transparent", border: "none", padding: "8px 0", minHeight: 44, color: t.accentInk || t.accent, font: "inherit", cursor: "pointer" }}>{overview ? L("Zavřít přehled", "Close overview") : L("Přehled Kompasu", "Compass overview")}</button>
        </div>
        {overview ? <div style={{ marginBottom: 14 }}><AreaTable onOpen={onOpen} /></div> :
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {areas.map((a) => {
          const gs = all.filter((g) => g.area === a.name || (g.areas || []).includes(a.name));
          const done = gs.filter((g) => g.status === "Completed").length;
          const weekReview = areaReviewFor(st.areaVlqOf?.(a.name), date);
          const status = weekReview ? L("Tento týden zhodnoceno", "Reviewed this week") : L("Tento týden ještě nezhodnoceno", "Not reviewed this week yet");
          return (
            <button key={a.name} data-tm-surface="chip" onClick={() => onOpen(a.name)} title={`${status} · ${done} / ${gs.length} ${L("cílů", "goals")}`} aria-label={`${areaLabel(a.name)} · ${status}`} className="tm-nav-item tm-lift tm-landscape-chip" style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: 10, padding: "6px 13px", minHeight: 44, maxWidth: "100%", cursor: "pointer" }}>
              <AreaGlyph name={a.name} size={15} />
              <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text }}>{areaLabel(a.name)}</span>
              {weekReview ? <FamilyIcon id="check" size={13} style={{ color: t.accentInk || t.accent, flexShrink: 0 }} /> : <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", border: `1px solid ${t.textMuted}`, opacity: .6, flexShrink: 0 }} />}
              {gs.length > 0 && <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, fontVariantNumeric: "tabular-nums" }}>{done}/{gs.length}</span>}
            </button>
          );
        })}
        {onAdd && <button data-tm-surface="control" onClick={onAdd} title={L("Nová krajina", "New landscape")} aria-label={L("Nová krajina", "New landscape")} className="tm-nav-item tm-landscape-chip" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "transparent", border: `1px solid transparent`, borderRadius: 10, minWidth: 44, minHeight: 44, padding: "0 13px", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13 }}><FamilyIcon id="add" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>}
      </div>}
      </div>
    );
  }

  // ---- tabulka krajin -----------------------------------------------------
  const summaryStyle = {cursor:"pointer",minHeight:44,alignContent:"center",fontFamily:"var(--tm-font-body)",fontSize:14,lineHeight:1.55};
  function QuickRatings({date,areas,onDone}) {
    const {t} = useT();
    const st = useStore();
    const [week] = useState(()=>areaReviewWeek(date));
    const [drafts,setDrafts] = useState({});
    const changes = Object.entries(drafts).map(([name,draft])=>({name,draft}));
    const partial = changes.some(c=>!c.draft.withdraw && !canSaveAreaReview(c.draft));
    const current = week === areaReviewWeek(date);
    const ready = current && quickReady(st.coll,week,changes,areas);
    const save = () => {
      const now = todayISO();
      if (!ready || areaReviewWeek(now)!==week) return;
      const at = Date.now();
      st.persistColl(c=>saveQuickReviews(c,week,changes,areas,now,at));
      onDone(true);
    };
    return <section data-quick-landscapes="" style={{fontFamily:"var(--tm-font-body)",fontSize:14,color:t.text}}>
      <p style={{margin:"6px 0 12px",lineHeight:1.55}}>{L("Dostala krajina tolik prostoru, kolik jsem potřeboval?","Did each landscape get as much room as I needed?")}</p>
      <p style={{fontSize:13,color:t.textSec}}>{L("1 téměř žádný · 5 právě tolik","1 almost none · 5 just enough")}</p>
      {areas.map(({name})=>{
        const value = st.areaVlqOf(name);
        const base = quickDraft(value,week);
        const touched = Object.hasOwn(drafts,name);
        const item = touched ? drafts[name] : base;
        const due = areaImportanceDue(value,week);
        const update = patch => setDrafts(prev=>{
          const next = {...prev};
          if (!patch) delete next[name];
          else next[name] = {...(Object.hasOwn(prev,name) ? prev[name] : base),...patch};
          return next;
        });
        return <div key={name} data-quick-area={name} style={{borderTop:"1px solid "+t.borderSoft,paddingBlock:8}}>
          <div style={{...actionRow,justifyContent:"space-between"}}>
            <span style={{...actionRow,flex:1,minWidth:0,gap:8,overflowWrap:"anywhere",fontFamily:"var(--tm-font-display)",fontSize:18}}><AreaGlyph name={name}/>{areaLabel(name)}</span>
            {touched ? <button type="button" onClick={()=>update(null)} style={quietAction(t)}>{L("Vrátit","Undo")}</button>
              : !!base.zit && <button type="button" onClick={()=>update({withdraw:true,zit:0})} style={quietAction(t)}>{L("Vzít zpět","Withdraw")}</button>}
          </div>
          {due && <AreaScore compact label={L("Důležitost","Importance")} area={areaLabel(name)}
            value={item.dulezitost} onChange={n=>update({dulezitost:n})} color={t.accentInk || t.accent} />}
          <AreaScore compact room label={L("Prostor","Room")} area={areaLabel(name)}
            value={item.zit} onChange={n=>update(n===item.zit ? (base.zit ? {withdraw:true,zit:0} : null) : {withdraw:false,zit:n})} color={t.accentInk || t.accent} />
          {item.withdraw && <span role="status" style={{color:t.textSec,fontSize:12}}>{L("Po uložení bude týden bez hodnocení.","Saving will remove this rating.")}</span>}
          {touched && !item.withdraw && !canSaveAreaReview(item) && <span style={{color:t.textSec,fontSize:12}}>{item.zit ? L("Doplň důležitost.","Choose importance.") : L("Doplň prostor.","Choose room.")}</span>}
        </div>;
      })}
      <div data-quick-actions="" style={{paddingBlock:8}}>
        {!current ? <p role="status">{L("Začal nový týden. Otevři hodnocení znovu.","A new week has started. Reopen the review.")}</p>
          : changes.length>0 && !ready && <p role="status">{partial ? L("Doplň obě hodnoty u rozpracované krajiny nebo zvol Vrátit.","Complete both ratings or select Undo.") : L("Hodnocení se mezitím změnilo. Otevři ho znovu.","A review changed. Reopen the list.")}</p>}
        <div style={{...actionRow,justifyContent:"space-between"}}>
          <button type="button" onClick={()=>onDone(false)} style={quietAction(t)}>{L("Zrušit","Cancel")}</button>
          <button type="button" onClick={save} disabled={!ready} style={{...primaryAction(t),opacity:ready?1:.5}}>{L("Uložit hodnocení","Save ratings")}</button>
        </div>
      </div>
    </section>;
  }

  function LandscapeTimeline({ areas, week, span, onOpen, guide }) {
    const { t } = useT();
    const st = useStore();
    const [expanded, setExpanded] = useState(null);
    const [limit, setLimit] = useState(8);
    const { rows } = landscapeOverview({ areas, coll:st.coll, week, span });
    const accent = t.accentInk || t.accent;
    const format = new Intl.NumberFormat(lang() === "en" ? "en-GB" : "cs-CZ", { maximumFractionDigits:1 });
    const line = { display:"flex", gap:8, justifyContent:"space-between", alignItems:"center", flexWrap:"wrap" };
    const btn = { ...quietAction(t), display:"block", width:"100%", textAlign:"left", padding:"10px 0", color:t.text };
    return <div style={{ fontFamily:"var(--tm-font-body)", color:t.textSec, fontSize:13 }}>
      <p style={{ margin:"6px 0 10px", lineHeight:1.55 }}>
        {L("Kolik prostoru dostala každá krajina? Sloupce ukazují týdny od nejstaršího. Do průměru se počítají jen hodnocené týdny.",
           "How much room did each landscape get? Bars start with the oldest week. Only reviewed weeks count towards the average.")}
      </p>
      {rows.map(row => {
        const open = expanded === row.name;
        const history = row.points.filter(p => p.score != null || p.focus).reverse();
        return <div key={row.name} style={{ borderBottom:"1px solid "+t.borderSoft }}>
          <button type="button" className="tm-nav-item" data-guide={guide} aria-expanded={open} style={btn}
            onClick={()=>{ setExpanded(open ? null : row.name); setLimit(8); }}>
            <span style={{ ...line, flexWrap:"nowrap" }}>
              <span style={{ display:"flex", gap:7, alignItems:"center", minWidth:0 }}>
                <AreaGlyph name={row.name} size={16}/>
                <span style={{ overflowWrap:"anywhere", fontSize:14 }}>{areaLabel(row.name)}</span>
              </span>
              <span style={{ whiteSpace:"nowrap", fontVariantNumeric:"tabular-nums", color:t.textSec, fontSize:12 }}>
                {row.count ? <>{row.count} {L("hodnocení",row.count===1 ? "review" : "reviews")} · <strong style={{ color:accent, fontWeight:500 }}>{format.format(row.mean)}/5</strong></> : L("Bez hodnocení","Not reviewed")}
                <span aria-hidden="true" style={{ display:"inline-block", marginLeft:9, fontSize:18, transform:open ? "rotate(90deg)" : "none" }}>›</span>
              </span>
            </span>
            {row.count > 0 && <span aria-hidden="true" style={{ display:"flex", alignItems:"end", gap:span>13 ? 2 : 4, height:26, marginTop:5 }}>
              {row.points.map(point => <span key={point.week} style={{ flex:1, height:point.score ? point.score*20+"%" : 2,
                background:point.score ? accent : t.border, opacity:point.score ? .8 : 1, borderRadius:2 }}/>)}
            </span>}
          </button>
          {open && <div style={{ padding:"0 2px 8px" }}>
            {!!row.focus && <div style={{ marginBlock:6 }}>{L("Krajina týdne","Weekly focus")} · {row.focus}×</div>}
            {!!(row.more+row.same+row.less) && <div style={{ marginBlock:6, lineHeight:1.55 }}>
              {L("Přání na další týden","Next week’s preference")} · {["more","same","less"].filter(k=>row[k]).map(k=>roomLabel(k)+" "+row[k]+"×").join(" · ")}
            </div>}
            <button type="button" style={quietAction(t)} onClick={()=>onOpen?.(row.name)}>{L("Otevřít krajinu","Open landscape")} ›</button>
            {history.slice(0,limit).map(p => <button key={p.week} type="button" className="tm-nav-item" style={{ ...btn, ...line, fontSize:12, padding:"6px 0" }} onClick={()=>onOpen?.(row.name,p.week)}>
              <span>{reviewWeekLabel(p.week)}</span>
              <span style={{ color:accent }}>{[p.focus && L("Krajina týdne","Weekly focus"), p.score && p.score+"/5", roomLabel(p.choice)].filter(Boolean).join(" · ")} ›</span>
            </button>)}
            {history.length>limit && <button type="button" style={quietAction(t)} onClick={()=>setLimit(n=>n+8)}>{L("Další týdny","More weeks")}</button>}
          </div>}
        </div>;
      })}
    </div>;
  }

  function AreaTable({ onOpen, guide }) {
    const { t } = useT();
    const st = useStore();
    const date = useReviewDay();
    const currentWeek = areaReviewWeek(date);
    const [chosenWeek, setChosenWeek] = useState(null);
    const [span,setSpan] = useState(1);
    const [mode,setMode] = useState("list");
    const [savedWeek,setSavedWeek] = useState(null);
    const start = React.useRef(null);
    const week = chosenWeek && chosenWeek<currentWeek ? chosenWeek : currentWeek;
    const next = shiftAreaReviewWeek(week,span);
    const areas = st.listAreas();
    const cols = "minmax(0, 1fr) minmax(70px, .6fr) minmax(56px, .5fr) 18px";
    const leave = saved => {
      setMode("list");
      setSavedWeek(saved ? currentWeek : null);
      requestAnimationFrame(()=>start.current?.scrollIntoView?.({block:"start"}));
    };
    if (mode==="quick") return <div ref={start}><QuickRatings date={date} areas={areas} onDone={leave}/></div>;
    const th = { fontFamily:"var(--tm-font-body)", fontSize:12, color:t.textSec, padding:"10px 2px", textAlign:"center", borderBottom:"1px solid "+t.border };
    const number = { textAlign:"center", fontSize:13, fontVariantNumeric:"tabular-nums", color:t.textSec };
    const nav = { background: "transparent", border: "none", color: t.textSec, minWidth: 44, minHeight: 44, cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 };
    return (
      <section ref={start} aria-label={L("Přehled Kompasu", "Compass overview")} className="tm-area-overview">
        <div role="group" aria-label={L("Období", "Period")} style={{ display:"grid", gridTemplateColumns:"repeat(4,minmax(0,1fr))", gap:2 }}>
          {[1,4,13,52].map(n => <button key={n} type="button" aria-pressed={span===n}
            onClick={()=>setSpan(n)}
            style={{ ...nav, padding:"4px 2px", fontSize:12, borderRadius:9, background:span===n ? t.activeNav || t.callout : "transparent",
              border:span===n ? "1px solid "+t.border : "1px solid transparent", color:span===n ? t.accentInk || t.accent : t.textSec }}>
            {n===1 ? L("Týden","Week") : n+" "+L(n===4 ? "týdny" : "týdnů","weeks")}
          </button>)}
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:4, flexWrap:"wrap", marginBottom:4 }}>
          <button type="button" aria-label={span===1 ? L("Předchozí týden","Previous week") : L("Předchozí období","Previous period")}
            onClick={()=>setChosenWeek(shiftAreaReviewWeek(week,-span))} style={{...nav,fontSize:21}}>‹</button>
          <span aria-live="polite" style={{ flex:1, fontFamily:"var(--tm-font-body)", fontSize:12, color:t.textSec, textAlign:"center" }}>
            {reviewPeriodLabel(shiftAreaReviewWeek(week,1-span),areaReviewWeekEnd(week))}
          </span>
          <button type="button" aria-label={span===1 ? L("Následující týden","Next week") : L("Následující období","Next period")}
            disabled={week>=currentWeek} onClick={()=>setChosenWeek(next>=currentWeek ? null : next)} style={{ ...nav, fontSize:21, opacity:week>=currentWeek ? .3 : 1 }}>›</button>
          {week!==currentWeek && <button type="button" onClick={()=>setChosenWeek(null)} style={nav}>{span===1 ? L("Tento týden","This week") : L("Aktuálně","Latest")}</button>}
        </div>
        {span>1 ? <LandscapeTimeline key={week+":"+span} areas={areas} week={week} span={span} onOpen={onOpen} guide={guide}/> : <>
        {week===currentWeek && !!areas.length && <div style={{...actionRow,marginBottom:10}}>
          <button type="button" onClick={()=>setMode("quick")} style={primaryAction(t)}>{L("Rychlé hodnocení","Quick review")}</button>
          {savedWeek===currentWeek && <span role="status" style={{fontSize:13,color:t.textSec}}>{L("Uloženo","Saved")}</span>}
        </div>}
        <div style={{ border: `1px solid ${t.border}`, borderRadius: 10, overflow: "hidden" }}>
          <div data-guide={areas.length ? undefined : guide} style={{ display: "grid", gridTemplateColumns: cols }}>
            <div style={{ ...th, textAlign:"left", paddingLeft:8 }}>{L("Krajina","Landscape")}</div>
            <div style={th}>{L("Důležitost","Importance")}</div>
            <div style={th}>{L("Prostor","Room")}</div><div style={th}/>
          </div>
          {areas.map(a => {
            const review = areaReviewFor(st.areaVlqOf?.(a.name), week);
            return <button key={a.name} data-guide={guide} data-tm-surface="row" onClick={() => onOpen?.(a.name, week)} className="tm-nav-item" style={{ display: "grid", width: "100%", gridTemplateColumns: cols, alignItems: "center", minHeight: 56, padding: 0, background: "transparent", border: "none", borderBottom: `1px solid ${t.borderSoft}`, cursor: "pointer", textAlign: "left" }}>
              <span style={{ padding: "10px 8px", display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}><AreaGlyph name={a.name} size={15} /><span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.text, overflowWrap: "anywhere" }}>{areaLabel(a.name)}</span></span>
              {review ? <>
                <span style={number}>{review.dulezitost}/5</span>
                <span style={{ ...number, color:t.accentInk || t.accent }}>{review.zit}/5</span>
              </> : <span style={{ ...number, fontSize:12, gridColumn:"span 2" }}>{L("Bez hodnocení","Not reviewed")}</span>}
              <span aria-hidden="true" style={{fontSize:20,color:t.textSec}}>›</span>
            </button>;
          })}
        </div>
        </>}
      </section>
    );
  }

  // A review becomes a dated record only after the person saves both answers.
  function AreaScore({ label, hint, value, onChange, color, room=false, compact=false, area }) {
    const { t } = useT();
    return <fieldset style={{ border: "none", margin: 0, padding: 0, minWidth: 0 }}>
      <legend style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text, marginBottom: 3 }}>{label}</legend>
      {hint && <p style={{ margin: "0 0 6px", fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}>{hint}</p>}
      <div style={{ display: "flex", gap: 2, justifyContent:compact?"space-between":"flex-start",maxWidth:340 }}>
        {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" title={room ? L(...roomDescription(n)) : undefined} aria-label={`${area?area+" · ":""}${label} · ${n} ${L("z 5", "of 5")}${room?" · "+L(...roomDescription(n)):""}`} aria-pressed={n === value} onClick={() => onChange(n)} style={{ width: 44, height: 44, padding: 0, background: "transparent", border: "none", color: n === value ? color : t.textMuted, cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 }}><span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: "50%", border: `1px solid ${n === value ? color : t.border}`, background: n === value ? color : "transparent", color: n === value ? t.bg : t.textMuted, fontWeight: n === value ? 600 : 400 }}>{n}</span></button>)}
      </div>
    </fieldset>;
  }

  function LandscapeIntention({name}) {
    const {t}=useT();
    const st=useStore();
    const saved=landscapeIntention(name,st.areaMetaOf(name),lang());
    const [edit,setEdit]=useState(null);
    const stale=edit && edit.before!==saved;
    const save=()=>{
      if (!edit || stale) return;
      const text=edit.text.trim().slice(0,320);
      st.setAreaMeta(name,prev=>landscapeIntention(name,prev,lang())===edit.before ? {intention:text} : {});
      setEdit(null);
    };
    return <section style={{paddingBlock:"4px 16px",marginBottom:14}}>
      <div style={{...actionRow,justifyContent:"space-between"}}>
        <Eyebrow>{L("Můj záměr","My intention")}</Eyebrow>
        {!edit && <button type="button" style={quietAction(t)} onClick={()=>setEdit({before:saved,text:saved})}>
          {saved?L("Upravit","Edit"):L("Přidat záměr","Add intention")}
        </button>}
      </div>
      {edit ? <>
        <label style={{display:"block",fontFamily:"var(--tm-font-body)",fontSize:14,color:t.text}}>
          {L("Jak chci v této krajině žít?","How do I want to live in this landscape?")}
          <textarea maxLength={320} rows={3} value={edit.text} onChange={e=>setEdit({...edit,text:e.target.value})}
            style={{...fieldStyle(t),display:"block",width:"100%",boxSizing:"border-box",marginBlock:8,fontSize:16,resize:"vertical"}}/>
        </label>
        {stale && <p role="status">{L("Záměr se mezitím změnil. Zruš úpravu a zkontroluj ho.","The intention changed. Cancel and review it again.")}</p>}
        <div style={actionRow}>
          <button type="button" style={primaryAction(t)} disabled={!!stale || saved===edit.text.trim()} onClick={save}>
            {saved && !edit.text.trim()?L("Odstranit záměr","Remove intention"):L("Uložit záměr","Save intention")}</button>
          <button type="button" style={quietAction(t)} onClick={()=>setEdit(null)}>{L("Zrušit","Cancel")}</button>
        </div>
      </> : saved && <p style={{margin:0,fontFamily:"var(--tm-font-display)",color:t.heading,fontSize:20,lineHeight:1.45,overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}>{saved}</p>}
    </section>;
  }

  function LandscapeInsights({name,current,select}) {
    const st=useStore();
    const {t}=useT();
    const [index,setIndex]=useState(0);
    const observations=React.useMemo(()=>landscapePatterns({
      name, week:current, areas:st.listAreas(), coll:st.coll, reviewOf:key=>st.areaVlqOf(key),
      dayAt:st.landscapeRoomAvailable?.("praxe")!==false && deps.tmWbOf ? date=>({wb:deps.tmWbOf(st,date)}) : null,
    }),[st,current,name]);
    if (!observations.length) return null;
    const position=index%observations.length;
    const item=observations[position];
    return <section style={{marginTop:16,fontFamily:"var(--tm-font-body)",fontSize:14,color:t.text,lineHeight:1.55}}>
      <div style={{...actionRow,justifyContent:"space-between"}}>
        <Eyebrow>{L("Čeho si všimnout","Patterns")}</Eyebrow>
        {observations.length>1 && <button type="button" onClick={()=>setIndex(position+1)} style={quietAction(t)}>
          {position+1} / {observations.length} · {L("Další","Next")} ›
        </button>}
      </div>
      <p aria-live="polite" style={{marginBlock:"6px 0"}}>{L(item.cs,item.en).replace("{other}",()=>areaLabel(item.other))}</p>
      {["together","sleep","energy"].includes(item.id) && <small style={{color:t.textSec}}>{L("Srovnání týdnů neukazuje příčinu.","This comparison does not establish cause.")}</small>}
      <details key={item.id}>
        <summary style={{...summaryStyle,color:t.accentInk || t.accent,fontSize:13}}>{L("Prohlédnout týdny","View weeks")} · {item.weeks.length}</summary>
        {item.weeks.map(week=>{
          const row=areaReviewFor(st.areaVlqOf(name),week);
          const related=item.other && areaReviewFor(st.areaVlqOf(item.other),week);
          return <button type="button" key={week} onClick={()=>select(week)}
            style={{...quietAction(t),display:"flex",gap:6,width:"100%",justifyContent:"space-between",textAlign:"left",borderTop:"1px solid "+t.borderSoft}}>
            <span>{reviewWeekLabel(week)}</span>
            <span>{row && row.zit+"/5"} {related ? areaLabel(item.other)+" · "+roomLabel(related.spaceNext) : roomLabel(row?.spaceNext)} ›</span>
          </button>;
        })}
      </details>
    </section>;
  }

  function RatingAction({name, date, row}) {
    const st=useStore();
    const {t}=useT();
    if (!row) return null;
    const restore=!!row.withdrawnAt;
    const apply=()=>{
      const now=Date.now();
      st.persistColl(coll=>changeAreaRating(coll,name,date,row,now,!restore));
    };
    return <button type="button" style={quietAction(t)} onClick={apply}>
      {restore ? L("Obnovit hodnocení","Restore rating") : L("Vzít hodnocení zpět","Withdraw rating")}
    </button>;
  }

  function AreaWeekEditor({ name, value, date, linked }) {
    const { t } = useT();
    const st = useStore();
    const week = areaReviewWeek(date);
    const following = shiftAreaReviewWeek(week,1);
    const areas = st.listAreas();
    const thisWeek = compassFocus(st.coll,week,areas);
    const selected = compassFocus(st.coll,following,areas);
    const stored = compassFocus(st.coll,following);
    const saved = areaReviewFor(value,date);
    const row = areaReviewRow(value,date);
    const revision = row?.withdrawnAt || row?.reviewedAt;
    const due = areaImportanceDue(value,date);
    const [draft,setDraft] = useState(()=>areaReviewDraft(value,date));
    const [dirty,setDirty] = useState(false);
    const [showImportance,setShowImportance] = useState(false);
    const [showAnswer,setShowAnswer] = useState(false);
    const [baseline,setBaseline] = useState(revision);
    const conflict = dirty && baseline !== revision;
    const [focusEdit,setFocusEdit] = useState(null);
    const expanded = due || showImportance || !draft.dulezitost;
    const picked = focusEdit ? focusEdit.picked : selected?.area === name;
    const initialStep = selected?.area===name ? selected.step : draft.nextStep;
    const step = focusEdit?.step ?? initialStep;
    const replacing = picked && selected && selected.area !== name;
    const planChanged = !!focusEdit && (picked ? selected?.area!==name || selected.step!==step : selected?.area===name);
    const stale = planChanged && !sameCompassFocus(focusEdit.before,stored);
    const savedImportance = areaReviewDraft(value,date).dulezitost;
    React.useEffect(() => {
      if (!dirty) setDraft(areaReviewDraft(value,date));
    }, [saved,savedImportance,revision,dirty,date]);
    const change = patch => {
      if(!dirty) setBaseline(revision);
      setDraft(d=>({...d,...patch})); setDirty(true);
    };
    const plan = (chosen,text) => setFocusEdit({picked:chosen,step:text,before:focusEdit ? focusEdit.before : stored});
    const complete = canSaveAreaReview(draft);
    const disabled = !complete || conflict || !!stale || (!!saved && !dirty && !planChanged);
    const save = () => {
      const now = todayISO();
      if (disabled || areaReviewWeek(now) !== week) return;
      const at = Date.now();
      const update = planChanged ? {
        before:focusEdit.before, choice:picked ? {area:name,step} : null,
      } : undefined;
      st.persistColl(coll=>{
        const current=areaReviewRow(coll.areaVlq?.[name],now);
        return (current?.withdrawnAt || current?.reviewedAt)===revision
          ? saveLandscapeWeek(coll,name,now,draft,at,update) : coll;
      });
      setDirty(false);
      setFocusEdit(null);
      setShowImportance(false);
    };
    const subtle = {fontFamily:"var(--tm-font-body)",fontSize:13,lineHeight:1.55,color:t.textSec};
    const hint = !draft.dulezitost ? L("Vyber důležitost.","Choose the importance.")
      : !draft.zit ? L("Vyber, kolik prostoru krajina dostala.","Choose how much room this landscape received.")
      : dirty || planChanged ? L("Neuložené změny","Unsaved changes") : L("Uloženo","Saved");
    return <div className="tm-area-week-editor" style={{overflowWrap:"anywhere"}}>
      {thisWeek?.area===name && thisWeek.step && <p style={{...subtle,whiteSpace:"pre-wrap",margin:"0 0 14px"}}>
        {L("Krok na tento týden","This week’s step")} · {thisWeek.step}
      </p>}
      <div className="tm-area-rating-layout">
        <div className="tm-area-rating-controls" style={{ display:"grid", gap:14 }}>
          {expanded ? <AreaScore label={L("Jak moc mi na této krajině záleží?", "How much does this landscape matter to me?")}
            hint={L("1 málo · 5 velmi. Stačí jednou za čtvrtletí nebo při změně.","1 a little · 5 a lot. Once a quarter or whenever this changes.")}
            value={draft.dulezitost} onChange={n=>change({dulezitost:n===draft.dulezitost ? 0 : n})} color={t.accentInk || t.accent}/>
          : <div style={{...actionRow,...subtle}}>
              <span>{L("Důležitost","Importance")} · {draft.dulezitost}/5</span>
              <button type="button" onClick={()=>setShowImportance(true)} style={quietAction(t)}>{L("Změnit","Change")}</button>
            </div>}
          <AreaScore room label={L("Dostala tato krajina tento týden tolik prostoru, kolik jsem potřeboval?", "Did this landscape get as much room as I needed this week?")}
            hint={L("1 téměř žádný · 5 právě tolik, kolik jsem potřeboval", "1 almost none · 5 as much as I needed")}
            value={draft.zit} onChange={n=>change({zit:n===draft.zit ? 0 : n})} color={t.accentInk || t.accent}/>
        </div>
      </div>
      <div style={{marginBlock:"12px 4px",paddingTop:4}}>
        <div style={{fontFamily:"var(--tm-font-display)",color:t.heading,lineHeight:1.45,fontSize:19}}>{L(...landscapeQuestion(name))}</div>
        {showAnswer || draft.reflection ? <textarea aria-label={L("Ohlédnutí za týdnem","Weekly reflection")}
          style={{...fieldStyle(t),display:"block",width:"100%",boxSizing:"border-box",marginTop:8,fontSize:16,resize:"vertical"}}
          placeholder={L("Pár slov, pokud chceš…","A few words if you like…")} rows={2} maxLength={600}
          value={draft.reflection || ""} onChange={e=>{setShowAnswer(true);change({reflection:e.target.value});}}/> :
          <button type="button" style={{...quietAction(t),marginRight:18}} onClick={()=>setShowAnswer(true)}>{L("Odpovědět","Answer")}</button>}
        {linked && <button type="button" style={quietAction(t)} onClick={event=>{
          const el=event.currentTarget.closest(".tm-area-review")?.querySelector("[data-landscape-entries]");
          if(el){el.open=true;el.scrollIntoView?.({block:"start"});el.querySelector("summary")?.focus({preventScroll:true});}
        }}>{L("Související zápisy ›","Related entries ›")}</button>}
      </div>
      {conflict && <p role="status" style={subtle}>
        {L("Hodnocení se mezitím změnilo. Tvoje rozepsaná odpověď zůstává nahoře.","The review changed. Your draft is still above.")}
        <button type="button" style={quietAction(t)} onClick={()=>{setDraft(areaReviewDraft(value,date));setDirty(false);}}>{L("Načíst uložené hodnocení","Reload saved review")}</button>
      </p>}
      {complete && <fieldset style={{border:0,minWidth:0,padding:0,margin:"16px 0"}}>
        <legend style={{...subtle,padding:0,color:t.text}}>{L("Kolik prostoru jí chci dát příští týden?","How much room do I want to give it next week?")}</legend>
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:7}}>
          {["less","same","more"].map(key=>{
            const active = draft.spaceNext===key;
            return <button key={key} type="button" aria-pressed={active} onClick={()=>change({spaceNext:active ? null : key})}
              style={{...primaryAction(t),flex:"1 0 auto",padding:"7px 10px",color:active ? t.accentInk||t.accent : t.textSec,
                background:active ? t.activeNav : "transparent",borderColor:active ? t.accent : t.border}}>
              {roomLabel(key)}
            </button>;
          })}
        </div>
      </fieldset>}
      {complete && <div style={{...subtle,borderTop:"1px solid "+t.borderSoft,paddingTop:6,marginBottom:12}}>
        {selected && selected.area!==name && <p style={{margin:"6px 0"}}>
          {L("Na příští týden je vybráno","Selected for next week")} · {areaLabel(selected.area)}
          {selected.step && " · "+selected.step}
        </p>}
        <label style={{display:"flex",alignItems:"center",gap:10,minHeight:44,cursor:"pointer"}}>
          <input type="checkbox" checked={picked} disabled={!!stale} onChange={e=>{
            if (e.target.checked === (selected?.area===name) && step === initialStep) setFocusEdit(null);
            else plan(e.target.checked,step);
          }} style={{width:18,height:18,flexShrink:0,accentColor:t.accent}}/>
          {L("Na příští týden vybírám tuto krajinu","Choose this landscape for next week")}
        </label>
        {picked && <StepInput label={L("Jeden krok na příští týden","One step for next week")} value={step} onChange={v=>plan(true,v)}/>}
        {!picked && draft.nextStep && <p style={{margin:"8px 0",whiteSpace:"pre-wrap"}}>{L("Dřívější zápis","Earlier note")} · {draft.nextStep}</p>}
        {stale && <button type="button" style={quietAction(t)} onClick={()=>setFocusEdit(null)}>
          {L("Výběr se změnil. Načíst aktuální volbu","Selection changed. Load current choice")}
        </button>}
      </div>}
      <div style={{...actionRow,marginTop:12}}>
        <button type="button" onClick={save} disabled={disabled} style={{...primaryAction(t),opacity:disabled ? .5 : 1,cursor:disabled ? "default":"pointer"}}>
          {replacing ? L("Uložit a nahradit výběr","Save and replace choice") :
            saved ? L("Uložit úpravu","Save changes") : L("Uložit hodnocení týdne","Save weekly review")}
        </button>
        {dirty || planChanged ? <button type="button" style={quietAction(t)} onClick={()=>{
          setDraft(areaReviewDraft(value,date));setDirty(false);setFocusEdit(null);setShowImportance(false);
        }}>{L("Zrušit změny","Cancel changes")}</button> : <RatingAction name={name} date={date} row={row}/>}
        <span aria-live="polite" style={{...subtle,fontSize:12,color:t.textMuted}}>{hint}</span>
      </div>
    </div>;
  }

  function AreaVlq({ name, initialWeek, go }) {
    const { t } = useT();
    const st = useStore();
    const date = useReviewDay();
    const current = areaReviewWeek(date);
    const heading=React.useRef(null);
    const [selected, setSelected] = useState(()=>areaReviewWeek(initialWeek) || null);
    const [historyPage, setHistoryPage] = useState(()=>selected && selected<current ? Math.floor((Date.parse(current)-Date.parse(selected))/(56*86400000)) : 0);
    const week = selected && selected <= current ? selected : current;
    const value = st.areaVlqOf?.(name) || {};
    const review = areaReviewFor(value, week);
    const focus = compassFocus(st.coll,week);
    const select=key=>{
      setSelected(key===current?null:key);
      setHistoryPage(Math.max(0,Math.floor((Date.parse(current)-Date.parse(key))/(56*86400000))));
      requestAnimationFrame(()=>heading.current?.scrollIntoView?.({block:"start"}));
    };
    const linked=typeof st.setOpenTarget==="function" && typeof go==="function" && ["denik","zapisnik","praxe"].some(k=>st.landscapeRoomAvailable?.(k)!==false);
    const savedCurrent = areaReviewFor(value, date);
    const nextStep = typeof review?.plannedStep === "string" ? review.plannedStep : "";
    const selectedRow=areaReviewRow(value,week);
    const savedWeeks = Object.keys(value.weeks || {}).filter(w=>w<=current && areaReviewWeek(w)===w && areaReviewRow(value,w)).sort().reverse();
    const oldest = savedWeeks.at(-1) || current;
    const firstShown = shiftAreaReviewWeek(current, -historyPage * 8);
    const shown = Array.from({ length: 8 }, (_, i) => shiftAreaReviewWeek(firstShown, i-7));
    const button = { background: "transparent", border: "none", minHeight: 44, padding: "6px 0", fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.accentInk || t.accent, cursor: "pointer" };
    return <section ref={heading} className="tm-area-review" aria-label={L("Týdenní hodnocení krajiny", "Weekly landscape review")}>
      {week===current && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: savedCurrent ? t.accentInk || t.accent : t.textMuted, marginBottom: 8 }} aria-live="polite">{savedCurrent ? L("Tento týden zhodnoceno", "Reviewed this week") : L("Tento týden ještě nezhodnoceno", "Not reviewed this week yet")}</div>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <h3 style={{ flex: 1, margin: 0, fontFamily: "var(--tm-font-display)", fontSize: 21, fontWeight: 400, color: t.heading }}>{reviewWeekLabel(week)}</h3>
        {week !== current && <button onClick={() => { setSelected(null); setHistoryPage(0); }} style={button}>{L("Tento týden", "This week")}</button>}
      </div>
      <div hidden={week !== current}><AreaWeekEditor linked={linked} key={name + current} name={name} value={value} date={date} /></div>
      {week!==current && focus?.area===name && <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontFamily:"var(--tm-font-body)",fontSize:14,color:t.textSec}}>
        {L("Krajina týdne","Focus for this week")} · {focus.step || areaLabel(name)}
      </p>}
      {week !== current && (review ? <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, lineHeight: 1.7, color: t.textSec }}>
        <div>{L("Důležitost", "Importance")} · {review.dulezitost} {L("z 5", "of 5")}</div>
        <div>{L("Prostor", "Room")} · {review.zit} {L("z 5", "of 5")}</div>
        {!!review.reflection && <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontFamily:"var(--tm-font-display)",fontSize:18,color:t.heading}}>{review.reflection}</p>}
        {roomLabel(review.spaceNext) && <div>{L("Příští týden","Next week")} · {roomLabel(review.spaceNext)}</div>}
        {nextStep && <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{L("Krok na další týden","Step for the following week")} · {nextStep}</p>}
        {typeof review.nextStep === "string" && review.nextStep && review.nextStep!==nextStep && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><span style={{ color: t.textMuted }}>{L("Zvolený další krok", "Chosen next step")} · </span>{review.nextStep}</p>}
        <p style={{ fontSize: 12, color: t.textMuted }}>{L("Uloženo", "Saved")} {new Intl.DateTimeFormat(lang() === "en" ? "en-GB" : "cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(review.reviewedAt))}</p>
      </div> : <p style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textMuted }}>{L("Pro tento týden tu hodnocení není.", "There is no review for this week.")}</p>)}
      {week!==current && selectedRow?.withdrawnAt && selectedRow.reflection &&
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",color:t.text}}>{selectedRow.reflection}</p>}
      {week!==current && <RatingAction name={name} date={week} row={selectedRow}/>}
      <LandscapeSignals name={name} week={week} go={go}/>
      <LandscapeEntries name={name} week={week} go={go}/>
      <div style={{ marginTop: 22 }}>
        <div style={{ fontFamily: "var(--tm-font-tag)", fontSize: 12, letterSpacing: ".1em", textTransform: "uppercase", color: t.textMuted, marginBottom: 9 }}>{L("Přehled týdnů", "Weekly history")}</div>
        <div className="tm-landscape-history">
          {shown.map((key, index) => {
            const r = areaReviewFor(value, key);
            return <button key={key} type="button" data-glass-tone={["ochre","clay","slate","sage"][index%4]} onClick={()=>select(key)}
              aria-pressed={week===key} aria-label={reviewWeekLabel(key)+" · "+(r ? L("prostor ","room ")+r.zit+L(" z 5"," of 5") : L("bez hodnocení","not reviewed"))}
              style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:6,minWidth:0,padding:"8px 0",fontFamily:"var(--tm-font-body)",fontSize:12,
                color:week===key ? t.accentInk || t.accent : t.textSec,background:"transparent",border:"1px solid "+(week===key?t.accentInk||t.accent:t.borderSoft),borderRadius:8,cursor:"pointer"}}>
              <span style={{fontSize:11,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{Number(key.slice(8))}.{Number(key.slice(5,7))}.</span>
              <span aria-hidden="true" style={{display:"flex",flexDirection:"column-reverse",gap:3,width:"56%",maxWidth:22,height:37,justifyContent:"flex-start"}}>
                {r && [1,2,3,4,5].map(level=><span key={level} style={{height:5,borderRadius:2,background:level<=r.zit ? t.accentInk || t.accent : t.borderSoft}}/>)}
              </span>
              <span style={{fontSize:14}}>{r ? r.zit : "·"}</span>
            </button>;
          })}
        </div>
        <p style={{ fontFamily: "var(--tm-font-body)", fontSize: 11, lineHeight: 1.5, color: t.textMuted, margin: "7px 0 0" }}>{L("Číslo ukazuje, nakolik ti prostor stačil. Tečka znamená týden bez hodnocení.", "The number shows how well the space met your needs. A dot marks a week without a review.")}</p>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          {shown[0] > oldest ? <button onClick={() => setHistoryPage(n => n + 1)} style={button}>{L("Starší týdny", "Older weeks")}</button> : <span />}
          {historyPage > 0 && <button onClick={() => setHistoryPage(n => Math.max(0, n - 1))} style={button}>{L("Novější týdny", "Newer weeks")}</button>}
        </div>
      </div>
      {week===current && <LandscapeInsights name={name} current={current} select={select}/>}
    </section>;
  }

  function LongTermGoalField({ goal, openArea }) {
    const { t } = useT();
    const st = useStore();
    const area = goalLandscape(goal), areas = st.listAreas();
    const exists = areas.some(item => item.name === area);
    const choices = exists ? landscapeLongTermGoals(st.coll, area) : [];
    const current = goalLongTermGoal(st.coll, goal, areas);
    return <PropRow icon={TmGeoCil(15)} label={L("Dlouhodobý cíl", "Long-term goal")}>
      <div style={{ minWidth: 0, maxWidth: "100%" }}>
        <Select value={current?.id || ""} ghost small label={L("Dlouhodobý cíl", "Long-term goal")}
          style={{ width: "100%", maxWidth: 230 }}
          onChange={id => st.persistColl(coll => linkGoalToLongTerm(coll, goal, id, st.listAreas()))}
          options={[{ v: "", label: L("Bez přiřazení", "Not linked") },
            ...(current?.archivedAt ? [{ v: current.id, label: `${current.name} (${L("archiv", "archived")})` }] : []),
            ...choices.map(item => ({ v: item.id, label: item.name }))]} />
        {!exists && <span style={{ display: "block", fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}>{L("Nejdřív vyber krajinu.", "Choose a landscape first.")}</span>}
        {exists && !choices.length && !current && <button onClick={() => openArea?.(area)} style={{ background: "transparent", border: "none", color: t.inkSand || t.accent, cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 12, padding: "8px 0", minHeight: 44, textAlign: "left" }}>{L("Přidat dlouhodobý cíl v krajině", "Add a long-term goal in this landscape")}</button>}
        {!!current?.archivedAt && <span style={{ display: "block", fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}>{L("Tento dlouhodobý cíl je v archivu. Můžeš přiřazení změnit nebo zrušit.", "This long-term goal is archived. You can change or remove the link.")}</span>}
      </div>
    </PropRow>;
  }

  function LandscapeLongTermGoals({ area, goals, openGoal }) {
    const { t } = useT();
    const st = useStore();
    const [draft, setDraft] = useState(null);
    const all = landscapeLongTermGoals(st.coll, area, { includeArchived: true, includeDeleted: true });
    const active = all.filter(item => !item.archivedAt && !item.deletedAt), archived = all.filter(item => item.archivedAt && !item.deletedAt), deleted = all.filter(item => item.deletedAt);
    const areas = st.listAreas();
    const button = { background: "transparent", border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-sm)", color: t.text, cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13, minHeight: 44, padding: "7px 12px" };
    const field = { ...fieldStyle(t), width: "100%", boxSizing: "border-box", fontSize: 16 };
    const save = event => {
      event.preventDefault();
      if (!draft?.name.trim()) return;
      const entry = { ...draft, id: draft.id || uid() };
      st.persistColl(coll => saveLongTermGoal(coll, area, entry));
      setDraft(null);
    };
    return <section aria-label={L("Dlouhodobé cíle", "Long-term goals")} style={{ margin: "22px 0" }}>
      <h3 style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, fontWeight: 400, color: t.accentInk || t.accent, margin: "0 0 6px" }}>{L("Dlouhodobé cíle", "Long-term goals")} · {active.length}</h3>
      {!active.length && <p style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, lineHeight: 1.6, color: t.textMuted, margin: "0 0 10px" }}>{L("Kam chceš v této krajině dojít? K dlouhodobému cíli pak můžeš přiřadit jednotlivé cíle.", "Where would you like to go in this landscape? You can link individual goals to a long-term goal.")}</p>}
      {active.map(item => {
        const linked = goals.filter(goal => goalLongTermGoal(st.coll, goal, areas)?.id === item.id);
        return <div key={item.id} className="tm-row" data-tm-surface="row" style={{ padding: "9px 6px", margin: "0 -6px", minHeight: 40, background: "transparent", border: "none", textAlign: "left" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
            <button aria-label={`${item.completed ? L("Znovu otevřít", "Reopen") : L("Označit jako hotové", "Mark as completed")}: ${item.name}`} aria-pressed={item.completed}
              onClick={() => st.persistColl(coll => saveLongTermGoal(coll, area, { ...item, completed: !item.completed }))}
              style={{ ...button, border: "none", flexShrink: 0, padding: "0 2px", minWidth: 24, minHeight: 40, color: item.completed ? t.sage : t.textMuted }}><FamilyIcon id={item.completed ? "check" : "relationship"} size={12} /></button>
            <div style={{ flex: 1, minWidth: 0, paddingTop: 6 }}>
              <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: item.completed ? t.textMuted : t.text, textDecoration: item.completed ? "line-through" : "none", overflowWrap: "anywhere" }}>{item.name}</div>
              {item.target && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, marginTop: 4 }}>{L("Termín", "Target date")}: {fmtCZ(item.target)}</div>}
              {item.note && <p style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6, margin: "6px 0" }}>{item.note}</p>}
              <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, marginTop: 6 }}>{L("Přiřazené cíle", "Linked goals")}: {linked.length ? `${linked.filter(goal => goal.status === "Completed").length} / ${linked.length} ${L("hotovo", "complete")}` : L("zatím žádné", "none yet")}</div>
            </div>
            <button style={{ ...button, border: "none", padding: "7px 4px", flexShrink: 0 }} aria-label={`${L("Upravit dlouhodobý cíl", "Edit long-term goal")}: ${item.name}`} onClick={() => setDraft(item)}>{L("Upravit", "Edit")}</button>
            <button type="button" style={{ ...button, border: "none", padding: "7px 8px", flexShrink: 0 }} aria-label={`${L("Smazat dlouhodobý cíl", "Delete long-term goal")}: ${item.name}`} title={L("Smazat", "Delete")} onClick={() => st.ask(L(`Smazat „${item.name}"? Obnovíš ho v sekci Smazané dlouhodobé cíle. Přiřazené cíle zůstanou.`, `Delete "${item.name}"? You can restore it under Deleted long-term goals. Linked goals will stay.`), () => { st.persistColl(coll => deleteLongTermGoal(coll, area, item.id)); if (draft?.id === item.id) setDraft(null); })}><FamilyIcon id="trash" size={16}/></button>
          </div>
          {linked.length > 0 && <details style={{ marginLeft: 33, fontFamily: "var(--tm-font-body)", fontSize: 13 }}><summary style={{ cursor: "pointer", minHeight: 44, alignContent: "center", color: t.textMuted }}>{L("Zobrazit přiřazené cíle", "Show linked goals")}</summary>{linked.map(goal => <button key={goal.id || goal.name} onClick={() => openGoal?.(goal.name)} style={{ ...button, display: "block", width: "100%", border: "none", textAlign: "left", overflowWrap: "anywhere", color: goal.status === "Completed" ? t.textMuted : t.text }}>{goal.name}</button>)}</details>}
        </div>;
      })}
      {draft ? <form onSubmit={save} aria-label={draft.id ? L("Upravit dlouhodobý cíl", "Edit long-term goal") : L("Nový dlouhodobý cíl", "New long-term goal")} style={{ marginTop: 14 }}>
        <label style={{ display: "block", fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, marginBottom: 10 }}>{L("Název dlouhodobého cíle", "Long-term goal name")}<input autoFocus required maxLength={240} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} style={{ ...field, marginTop: 5 }} /></label>
        <label style={{ display: "block", fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, marginBottom: 10 }}>{L("Co pro tebe znamená (nepovinné)", "What it means to you (optional)")}<textarea maxLength={4000} rows={3} value={draft.note || ""} onChange={event => setDraft({ ...draft, note: event.target.value })} style={{ ...field, marginTop: 5, resize: "vertical" }} /></label>
        <label style={{ display: "block", fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, marginBottom: 12 }}>{L("Termín (nepovinný)", "Target date (optional)")}<DateField type="date" value={draft.target || ""} onChange={event => setDraft({ ...draft, target: event.target.value })} style={{ ...field, marginTop: 5, colorScheme: t.mode === "light" ? "light" : "dark" }} /></label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="submit" disabled={!draft.name.trim()} style={{ ...button, color: t.inkSand || t.accent, opacity: draft.name.trim() ? 1 : 0.5 }}>{L("Uložit dlouhodobý cíl", "Save long-term goal")}</button>
          <button type="button" style={button} onClick={() => setDraft(null)}>{L("Zrušit", "Cancel")}</button>
          {draft.id && <button type="button" style={button} onClick={() => { st.persistColl(coll => archiveLongTermGoal(coll, area, draft.id, true)); setDraft(null); }}>{L("Archivovat", "Archive")}</button>}
        </div>
      </form> : <button style={{ ...button, border: "none", color: t.inkSand || t.accent, display: "inline-flex", alignItems: "center", gap: 7, marginTop: 8 }} onClick={() => setDraft({ name: "", note: "", target: "" })}><FamilyIcon id="add" size={16} />{L("Přidat dlouhodobý cíl", "Add a long-term goal")}</button>}
      {archived.length > 0 && <details style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, marginTop: 8 }}><summary style={{ minHeight: 44, alignContent: "center", cursor: "pointer", color: t.textMuted }}>{L("Archiv dlouhodobých cílů", "Archived long-term goals")} · {archived.length}</summary>{archived.map(item => <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}><span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", color: t.textMuted }}>{item.name}</span><button style={button} onClick={() => st.persistColl(coll => archiveLongTermGoal(coll, area, item.id, false))}>{L("Obnovit", "Restore")}</button></div>)}</details>}
      {deleted.length > 0 && <details style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, marginTop: 8 }}><summary style={{ minHeight: 44, alignContent: "center", cursor: "pointer", color: t.textMuted }}>{L("Smazané dlouhodobé cíle", "Deleted long-term goals")} · {deleted.length}</summary>{deleted.map(item => <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}><span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", color: t.textMuted }}>{item.name}</span><button type="button" style={button} onClick={() => st.persistColl(coll => deleteLongTermGoal(coll, area, item.id, false))}>{L("Obnovit", "Restore")}</button></div>)}</details>}
    </section>;
  }

  // ---- detail cíle --------------------------------------------------------
  function GoalDetail({ name, openArea, onClose, onExpand, wide }) {
    const { t } = useT();
    const st = useStore();
    const g = st.allGoals().find((x) => x.name === name);
    const [note, setNote] = useState("");
    if (!g) return null;
    const cycle = (list, cur, apply) => apply(list[(list.indexOf(cur) + 1) % list.length]);
    const pill = (label, color, onClick, title) => (
      onClick
        ? <button onClick={onClick} title={title || L("Klikni a přepínej", "Click to cycle")} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0 }}><Tag label={label} color={color} /></button>
        : <Tag label={label} color={color} />
    );
    const notes = st.goalNotes(g.name);
    const addNote = () => { const v = note.trim(); if (!v) return; st.addGoalNote(g.name, v); setNote(""); };
    const today = todayISO();
    const inToday = st.getDay(today).tasks.some((task) => task.text === g.name);
    const odTanmaye = g.owner === GOAL_OWNER.COACH;
    const smiSmazat = smim(g, "id");
    return (
      <div>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
          <div style={{ color: t.sand, display: "inline-flex" }}>{TmGeoCil(30)}</div>
          {onExpand && <button title={L("Otevřít jako stránku", "Open as page")} aria-label={L("Otevřít jako stránku", "Open as page")} onClick={onExpand} style={{ ...iconBtn(t), border: "none", color: t.textMuted, fontSize: 13 }}>⤢</button>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}><OwnerBadge g={g} /></div>
        <h2 style={{ fontFamily: "var(--tm-font-display)", fontSize: wide ? 34 : 30, fontWeight: 500, color: t.heading, margin: "0 0 18px", lineHeight: 1.2, maxWidth: wide ? 720 : "none" }}>{g.name}</h2>
        {odTanmaye && (g.intent || g.target) && (
          <div style={{ margin: "0 0 16px" }}>
            {g.intent && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 14, color: t.textSec, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{g.intent}</div>}
            <div style={{ fontFamily: "var(--tm-font-body)", fontStyle: "italic", fontSize: 12, color: t.textMuted, marginTop: 6 }}>{L("Zadání píše Kryštof. Postup, krok a poznámka jsou tvoje.", "Kryštof writes the assignment. The progress, the step and the note are yours.")}</div>
          </div>
        )}
        {!odTanmaye && (
          <PropRow icon={TmGeoAch(15)} label={L("Dosažitelnost", "Achievability")}>
            {pill(g.ach ? ACH_SHORT[g.ach] || g.ach : "—", "default", () => cycle(ACHIEVES, g.ach, (v) => st.editGoal(g.name, { ach: v })))}
          </PropRow>
        )}
        <PropRow icon={TmGeoStav(15)} label={L("Stav", "Status")}>
          {pill(GS(g.status), GSTATUS_COLOR[g.status] || "default", smim(g, "status") ? () => cycle(GOAL_STATUSES, g.status, (v) => st.editGoal(g.name, { status: v })) : null)}
        </PropRow>
        {!odTanmaye && (
          <PropRow icon={<span style={{ fontSize: 17, lineHeight: 1 }}>⊙</span>} label={L("Priorita", "Priority")}>
            {pill(g.prio || "—", PRIO_COLOR[g.prio] || "default", () => cycle(PRIOS, g.prio, (v) => st.editGoal(g.name, { prio: v })))}
          </PropRow>
        )}
        <PropRow icon={<span style={{ fontSize: 17, lineHeight: 1 }}>⌖</span>} label={L("Krajina", "Landscape")}>
          {/* Krajina byla jen ke čtení: cíl založený z dnešního úkolu žádnou
              neměl a nešlo mu ji dát. Teď se vybírá tady, ze skutečných krajin
              uživatele. Ukládá se `area` i `areas`, jak to dělá formulář nového
              cíle — schopnost více oblastí se tím neztrácí a nic se nemigruje. */}
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <AreaGlyph name={g.area} size={15} />
            {smim(g, "area") ? (
              <Select
                value={g.area || ""}
                onChange={(v) => st.editGoal(g.name, { area: v, areas: v ? [v] : [] })}
                ghost small
                style={{ maxWidth: 230 }}
                options={[{ v: "", label: L("Bez krajiny", "No landscape") }, ...st.listAreas().map((a) => ({ v: a.name, label: areaLabel(a.name) }))]}
              />
            ) : (
              <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: g.area ? t.text : t.textMuted }}>{g.area ? areaLabel(g.area) : L("Bez krajiny", "No landscape")}</span>
            )}
            {g.area && openArea && (
              <button onClick={() => openArea(g.area)} title={L("Otevřít krajinu", "Open the landscape")} aria-label={L("Otevřít krajinu", "Open the landscape")}
                style={{ background: "transparent", border: "none", cursor: "pointer", padding: "2px 4px", color: t.textMuted, fontSize: 13, lineHeight: 1 }}><FamilyIcon id="forward" size={12} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
            )}
          </div>
        </PropRow>
        <LongTermGoalField goal={g} openArea={openArea} />
        <PropRow icon={TmGeoTerm(15)} label={L("Termín", "Target date")}>
          {smim(g, "target")
            ? <DateField type="date" value={g.target || ""} onChange={(e) => st.editGoal(g.name, { target: e.target.value })} aria-label={L("Termín", "Target date")} style={{ background: "transparent", border: "none", color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 13, outline: "none", colorScheme: t.mode === "light" ? "light" : "dark" }} />
            : <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: g.target ? t.text : t.textMuted }}>{g.target ? fmtCZ(g.target) : "—"}</span>}
        </PropRow>
        {odTanmaye && (
          <div style={{ margin: "12px 0 4px" }}>
            <div style={{ ...metaLabel(t), marginBottom: 5 }}>{L("Můj krok", "My step")}</div>
            <input value={g.step || ""} onChange={(e) => st.editGoal(g.name, { step: e.target.value })}
              placeholder={L("Co je nejbližší krok…", "What is the nearest step…")}
              style={{ width: "100%", boxSizing: "border-box", background: "transparent", border: "none", borderBottom: `1px solid ${t.borderSoft}`, color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 15, padding: "3px 2px 8px", outline: "none" }} />
          </div>
        )}
        {!odTanmaye && (
          <>
            {/* SPOUŠTĚČ · podmínkový tvar „až — pak" vyšel v přehledu 642 testů
                d = 0,43 proti d = 0,29 u rozvrhu (Sheeran a kol. 2025), a účinek se
                násobí s tím, jak moc je ten cíl vlastní (Koestner a kol. 2002).
                Kolonka na dobu tu schválně není: dopsat „a budu to dělat dvacet minut"
                srazí účinek skoro na půl (0,46 → 0,24). Tvar je součást účinku. */}
            <div style={{ margin: "12px 0 4px" }}>
              <div style={{ ...metaLabel(t), marginBottom: 5 }}>{L("Spouštěč", "Trigger")}</div>
              <input value={g.azpak || ""} onChange={(e) => st.editGoal(g.name, { azpak: e.target.value })}
                placeholder={L("Až ___, udělám ___", "When ___, I will ___")}
                aria-label={L("Spouštěč", "Trigger")}
                style={{ width: "100%", boxSizing: "border-box", background: "transparent", border: "none", borderBottom: `1px solid ${t.borderSoft}`, color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 15, padding: "3px 2px 8px", outline: "none" }} />
              <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, marginTop: 6, lineHeight: 1.5 }}>{L("Místo nebo chvíle, ne hodina. Bez údaje, jak dlouho. Ten účinek srazí.", "A cue or a moment, not a clock hour. No duration. That halves the effect.")}</div>
            </div>
            <PropRow icon={TmGeoArch(15)} label={L("Archiv", "Archive")}>
              <button onClick={() => st.editGoal(g.name, { archive: !g.archive })} title={L("Archivovat / vrátit", "Archive / restore")} aria-label={L("Archivovat / vrátit", "Archive / restore")} style={{ width: 26, height: 26, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 4, border: `1.5px solid ${g.archive ? t.accent : t.border}`, background: g.archive ? t.accent : "transparent", cursor: "pointer", color: t.bg, fontSize: 12, lineHeight: 1, padding: 0 }}>{g.archive ? <FamilyIcon id="check" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /> : ""}</button>
            </PropRow>
          </>
        )}
        <div style={{ padding: "10px 0 4px" }}>
          {g.status !== "Completed" && !inToday && (
            <button onClick={() => st.pushGoalToDay(g.name)} style={{ background: "transparent", border: `1px solid transparent`, borderRadius: "var(--tm-r-pill)", padding: "6px 14px", minHeight: 38, cursor: "pointer", color: t.inkSand || t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{L("→ poslat do dnešních cílů", "→ send to today's goals")}</button>
          )}
          {inToday && <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.sage }}><FamilyIcon id="check" size={16} label={L("Hotovo","Done")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("v dnešním plánu", "in today's plan")}</span>}
          {odTanmaye && g.status !== "Completed" && (
            <button onClick={() => st.editGoal(g.name, { requestDone: !g.requestDone })} style={{ marginLeft: 12, background: g.requestDone ? hexA(t.sage, 0.14) : "transparent", border: `1px solid ${g.requestDone ? hexA(t.sage, 0.5) : t.border}`, borderRadius: "var(--tm-r-pill)", padding: "6px 14px", minHeight: 38, cursor: "pointer", color: g.requestDone ? t.sage : t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>
              {g.requestDone ? L("✓ označeno jako hotové · čeká na Kryštofa", "✓ marked done · waiting for Kryštof") : L("Označit jako hotové", "Mark as done")}
            </button>
          )}
          {smiSmazat && (
            <button
              onClick={() => st.ask(L(`Přesunout „${g.name}" do koše?`, `Move "${g.name}" to trash?`), () => { if (g.user) st.removeUserGoal(g.id); else st.trashBuiltinGoal(g.name); onClose && onClose(); })}
              style={{ marginLeft: 12, background: "transparent", border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-pill)", padding: "6px 14px", minHeight: 38, cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12 }}
            >{L("Do koše", "To trash")}</button>
          )}
        </div>
        <MetaSection meta={st.goalMetaOf(g.name)} onPatch={(p) => st.setGoalMeta(g.name, p)} placeholder={L("Poznámky k tomuto cíli…", "Notes on this goal…")} />
        <div style={{ borderTop: `1px solid ${t.borderSoft}`, marginTop: 14, paddingTop: 14 }}>
          <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textMuted, marginBottom: 8 }}>{L("Komentáře", "Comments")}</div>
          {notes.map((n) => (
            <div key={n.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
              <span style={{ width: 26, height: 26, borderRadius: "50%", background: t.card, border: `1px solid ${t.border}`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}><span style={{ color: t.sand, display: "inline-flex" }}>{TmGeoSlovo(14)}</span></span>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}>{fmtCZ(n.date)}</div>
                <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{n.text}</div>
              </div>
              <button onClick={() => st.ask(L("Smazat komentář?", "Delete comment?"), () => st.removeGoalNote(g.name, n.id))} title={L("Smazat", "Delete")} aria-label={L("Smazat komentář", "Delete comment")} style={{ ...iconBtn(t), border: "none", color: t.textMuted, fontSize: 12 }}><FamilyIcon id="close" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 6 }}>
            <span style={{ width: 26, height: 26, borderRadius: "50%", background: t.card, border: `1px solid ${t.border}`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}><span style={{ color: t.sand, display: "inline-flex" }}>{TmGeoSlovo(14)}</span></span>
            <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addNote(); }} placeholder={L("Napiš komentář…", "Add a comment…")} aria-label={L("Napiš komentář", "Add a comment")} style={{ flex: 1, background: "transparent", border: "none", borderBottom: `1px solid ${t.borderSoft}`, color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "4px 2px 7px", outline: "none" }} />
          </div>
        </div>
      </div>
    );
  }

  // ---- detail krajiny -----------------------------------------------------
  function LandscapeGoalHeader({ area, done, count, eyebrow }) {
    const { t } = useT();
    const [adding, setAdding] = useState(false);
    return <>
      <div style={{ ...actionRow, justifyContent:"space-between", marginBottom:6 }}>
        <h3 style={{ ...eyebrow, fontWeight:400, margin:0 }}>{L("Cíle","Goals")}{count>0 && " · "+done+"/"+count}</h3>
        {!adding && <button type="button" style={{...quietAction(t),gap:5}} onClick={()=>setAdding(true)}>
          <FamilyIcon id="add" size={16} />{L("Přidat cíl","Add goal")}
        </button>}
      </div>
      {adding && <AddGoalForm initiallyOpen fixedArea={area} onDone={()=>setAdding(false)} />}
    </>;
  }

  function AreaDetail({ name, openGoal, onClose, onExpand, initialWeek, go }) {
    const { t } = useT();
    const st = useStore();
    const a = st.listAreas().find((x) => x.name === name);
    if (!a) return null;
    const gs = st.allGoals().filter((g) => g.area === name || (g.areas || []).includes(name));
    const done = gs.filter((g) => g.status === "Completed").length;
    const eyebrow = { fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, color: t.sage };
    return (
      <div className="tm-area-detail">
        <div className="tm-area-heading">
          <div>
            <AreaGlyph name={a.name} size={34} />
            <h2 style={{ fontFamily: "var(--tm-font-display)", fontSize: 28, fontWeight: 500, color: t.heading, margin: "8px 0 0", lineHeight: 1.2 }}>{areaLabel(a.name)}</h2>
          </div>
          <div>
            {onExpand && <button title={L("Otevřít jako stránku", "Open as page")} aria-label={L("Otevřít jako stránku", "Open as page")} onClick={onExpand} style={{ ...iconBtn(t), border: "none", color: t.textMuted, fontSize: 13 }}>⤢</button>}
            <LandscapeIllustration name={a.name} />
          </div>
        </div>
        <LandscapeIntention key={"intention:"+a.name} name={a.name}/>
        <div style={{ ...eyebrow, marginBottom: 10 }}>{L("Jak to teď stojí", "Where this stands")}</div>
        <AreaVlq key={"review:"+a.name} name={a.name} initialWeek={initialWeek} go={go}/>
        <section aria-label={L("Cíle","Goals")} style={{marginTop:22}}>
          <LandscapeGoalHeader key={a.name} area={a.name} count={gs.length} done={done} eyebrow={eyebrow} />
          {gs.length>0 && <div className="tm-area-goal-progress"><ProgressBar value={done / gs.length}/></div>}
        {gs.map((g) => (
          <button key={g.name} className="tm-row" data-tm-surface="row" onClick={() => openGoal && openGoal(g.name)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 9, padding: "9px 6px", margin: "0 -6px", minHeight: 40, background: "transparent", border: "none", cursor: "pointer", textAlign: "left" }}>
            <span style={{ color: t.textMuted, fontSize: 12 }}>◎</span>
            <span style={{ flex: 1, fontFamily: "var(--tm-font-body)", fontSize: 13, color: g.status === "Completed" ? t.textMuted : t.text, textDecoration: g.status === "Completed" ? "line-through" : "none" }}>{g.name}</span>
            <OwnerBadge g={g} />
            <Tag label={GS(g.status)} color={GSTATUS_COLOR[g.status] || "default"} />
          </button>
        ))}
        </section>
        <LandscapeLongTermGoals key={"goals:"+a.name} area={a.name} goals={gs} openGoal={openGoal} />
        <details className="tm-landscape-notes">
          <summary style={{...summaryStyle,...eyebrow,textAlign:"center",listStylePosition:"inside"}}>{L("Poznámky a přílohy","Notes and attachments")}</summary>
          <MetaSection centered meta={st.areaMetaOf(a.name)} onPatch={(p) => st.setAreaMeta(a.name, p)} placeholder={L("Piš k této krajině…", "Write about this landscape…")} />
        </details>
        <div style={{ marginTop: 18 }}>
          {st.editMode && (
            <button
              onClick={() => { const msg = gs.length ? L(`Přesunout „${a.name}" do koše? ${gs.length} ${tvar(gs.length, "cíl", "cíle", "cílů")} v této krajině tam ${gs.length >= 2 && gs.length <= 4 ? "zůstanou" : "zůstane"}, jen ztratí přiřazení.`, `Move "${a.name}" to trash? ${gs.length} ${gs.length === 1 ? "goal" : "goals"} in this landscape will stay, only the assignment is lost.`) : L(`Přesunout „${a.name}" do koše?`, `Move "${a.name}" to trash?`); st.ask(msg, () => { st.removeArea(a.name); onClose && onClose(); }); }}
              style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: "var(--tm-r-pill)", padding: "6px 14px", minHeight: 38, cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12 }}
            >{L("Přesunout krajinu do koše", "Move landscape to trash")}</button>
          )}
        </div>
      </div>
    );
  }

  // ---- dílna --------------------------------------------------------------
  function GoalWorkspace({ withAreas, go }) {
    const { t } = useT();
    const st = useStore();
    // pohled a filtry si Kompas pamatuje · po návratu stojí tam, kde se odešlo
    const gmeta = st.pageMetaOf("cile");
    const view = gmeta.view || "Status";
    const fArea = gmeta.fArea || "Vše";
    const fPrio = gmeta.fPrio || "Vše";
    const sortBy = gmeta.sort || "prio";
    const setView = (v) => st.setPageMeta("cile", { view: v });
    const setFArea = (v) => st.setPageMeta("cile", { fArea: v });
    const setFPrio = (v) => st.setPageMeta("cile", { fPrio: v });
    const setSortBy = (v) => st.setPageMeta("cile", { sort: v });
    const [sel, setSel] = useState(null); // {type:'goal'|'area', id}
    const [full, setFull] = useState(null); // {type, id} · celostránkový detail
    const [addingArea, setAddingArea] = useState(false);
    useGuideAction("cile", () => { setSel(null); setFull(null); setAddingArea(false); });
    React.useEffect(() => { if (full) tmToTop(); }, [full && full.id]);

    const openGoal = (name) => setSel({ type: "goal", id: name });
    // přišlo se sem odjinud · otevři přesně ten cíl a nech ho nahoře
    React.useEffect(() => {
      const tgt = st.openTarget;
      if (!tgt) return;
      if (tgt.kind === "goal") { st.setPageMeta("cile", { view: "Status", fArea: "Vše", fPrio: "Vše" }); setSel({ type: "goal", id: tgt.id }); st.setOpenTarget(null); }
      else if (tgt.kind === "area") { setSel({ type: "area", id: tgt.id, week: tgt.week }); st.setOpenTarget(null); }
    }, [st.openTarget]);
    const applyMove = (patchOf) => (n, v, over) => { st.dragGoal(n, over, patchOf(v)); if (sortBy !== "manual") setSortBy("manual"); };
    const openArea = (name, week) => setSel({ type: "area", id: name, week });

    const all = st.allGoals();
    const areaNames = st.listAreas().map((a) => a.name);
    const sorters = {
      prio: (a, b) => (PRIO_ORDER[a.prio] ?? 9) - (PRIO_ORDER[b.prio] ?? 9) || (a.target || "9999").localeCompare(b.target || "9999"),
      dateAsc: (a, b) => (a.target || "9999").localeCompare(b.target || "9999"),
      dateDesc: (a, b) => (b.target || "0000").localeCompare(a.target || "0000"),
      name: (a, b) => a.name.localeCompare(b.name, "cs"),
    };
    let rows = st.orderGoals(all.filter((g) => {
      if (fArea !== "Vše" && g.area !== fArea && !(g.areas || []).includes(fArea)) return false;
      if (fPrio !== "Vše" && g.prio !== fPrio) return false;
      return true;
    }));
    if (sortBy !== "manual") rows = [...rows].sort(sorters[sortBy] || sorters.prio);
    const nonArch = rows.filter((g) => !g.archive);
    const archived = rows.filter((g) => g.archive);
    const completed = nonArch.filter((g) => g.status === "Completed");

    const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 10 };

    if (full) {
      return (
        <>
          <button onClick={() => setFull(null)} className="tm-tap-c" style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "8px 0 16px", minHeight: 34, display: "inline-flex", alignItems: "center", gap: 6 }}>{L("‹ Zpět", "‹ Back")}</button>
          {full.type === "area"
            ? <AreaDetail go={go} initialWeek={full.week} name={full.id} openGoal={(n) => setFull({ type: "goal", id: n })} onClose={() => setFull(null)} />
            : <GoalDetail name={full.id} wide openArea={(n) => setFull({ type: "area", id: n })} onClose={() => setFull(null)} />}
        </>
      );
    }
    return (
      <>
        {withAreas && (
          <div style={{ marginBottom: 14 }}>
            {addingArea && <AddAreaForm onDone={() => setAddingArea(false)} />}
            <AreaChips onOpen={openArea} onAdd={() => setAddingArea(true)} />
          </div>
        )}
        <div data-guide="cile.overview" className="tm-tab-rail" style={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", borderBottom: `1px solid ${t.border}` }}>
          {G_VIEWS.map((v) => (
            <button key={v} onClick={() => setView(v)} style={{ background: "transparent", border: "none", cursor: "pointer", padding: "10px 11px 11px", minHeight: 40, fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, color: view === v ? t.accent : t.textMuted, borderBottom: view === v ? `2px solid ${t.accent}` : "2px solid transparent", marginBottom: -1 }}>{LV(v)}</button>
          ))}
          <span style={{ flex: 1 }} />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0" }}>
          <Select small value={fArea} onChange={setFArea} style={{ flex: "1 1 0", minWidth: 0, maxWidth: 180 }} options={[{ v: "Vše", label: L("Vše", "All") }, ...areaNames.map(name => ({ v: name, label: areaLabel(name) }))]} />
          <Select small value={fPrio} onChange={setFPrio} style={{ flex: "1 1 0", minWidth: 0, maxWidth: 140 }} options={[{ v: "Vše", label: L("Vše", "All") }, ...PRIOS.map((x) => ({ v: x, label: PL(x) }))]} />
          <Select small value={sortBy} onChange={setSortBy} style={{ flex: "1 1 0", minWidth: 0, maxWidth: 150 }} options={[{ v: "manual", label: L("vlastní pořadí", "custom order") }, { v: "prio", label: L("priorita", "priority") }, { v: "dateAsc", label: L("datum ↑", "date ↑") }, { v: "dateDesc", label: L("datum ↓", "date ↓") }, { v: "name", label: "A–Z" }]} />
        </div>

        <AddGoalForm />

        {view === "Status" && (
          <Board onOpen={openGoal} onMove={applyMove((v) => ({ status: v }))} groups={GOAL_STATUSES.map((sx) => [GS(sx), GSTATUS_COLOR[sx], nonArch.filter((g) => g.status === sx), sx])} />
        )}
        {view === "Area" && (
          <Board onOpen={openGoal} onMove={applyMove((v) => ({ area: v, areas: v ? [v] : [] }))} groups={[...areaNames, ""].map((n) => [n ? areaLabel(n) : L("Bez krajiny", "No landscape"), n ? (AREA_COLOR[n] || "default") : "default", nonArch.filter((g) => (g.area || "") === n), n]).filter(([, , items]) => items.length > 0)} />
        )}
        {view === "Priority" && (
          <Board onOpen={openGoal} onMove={applyMove((v) => ({ prio: v }))} groups={PRIOS.map((p) => [PL(p), PRIO_COLOR[p], nonArch.filter((g) => g.prio === p), p])} />
        )}
        {view === "Completed" && (completed.length ? <div style={grid}>{completed.map((g) => <GoalCard key={g.name} g={g} onOpen={openGoal} />)}</div> : <Prazdno kind="hotovo" plain compact fakt={L("V tomhle výběru zatím nic dokončeného.", "Nothing completed in this selection yet.")} />)}
        {view === "Archiv" && (archived.length ? <div style={grid}>{archived.map((g) => <GoalCard key={g.name} g={g} onOpen={openGoal} />)}</div> : <Prazdno kind="hotovo" plain compact fakt={L("Archiv je prázdný.", "The archive is empty.")} />)}

        <CompassDetailSheet open={!!sel} onClose={() => setSel(null)}>
          {sel && sel.type === "goal" && <GoalDetail name={sel.id} openArea={openArea} onClose={() => setSel(null)} onExpand={() => { setFull(sel); setSel(null); }} />}
          {sel && sel.type === "area" && <AreaDetail go={go} initialWeek={sel.week} name={sel.id} openGoal={openGoal} onClose={() => setSel(null)} onExpand={() => { setFull(sel); setSel(null); }} />}
        </CompassDetailSheet>
      </>
    );
  }

  // ---- Kompas -------------------------------------------------------------
  // Kompas se čte, dílna se navštěvuje. Nejdřív ten jeden pohyb na dnešek,
  // pak co je rozjeté, teprve pak krajina. Kompas, který se otevírá dvanácti
  // stejnými oblastmi, je mapa — a mapa neříká, kudy teď.
  function PageDivine({ go }) {
    const { t } = useT();
    const st = useStore();
    const [dilna, setDilna] = useState(false);
    const [addingFirstGoal, setAddingFirstGoal] = useState(false);
    useGuideAction("kompas",()=>{setDilna(false);setSel(null);});
    const [sel, setSel] = useState(null); // {type:'goal'|'area', id}
    const [addingArea, setAddingArea] = useState(false);
    // The client routes search and day tasks to Compass, not to the workshop.
    React.useEffect(() => {
      const target = st.openTarget;
      if (dilna || !target || !["goal","area"].includes(target.kind)) return;
      const items = target.kind === "area" ? st.listAreas() : st.allGoals();
      if (items.some(item => item.name === target.id)) {
        setSel({ type: target.kind, id: target.id, week: target.week });
      }
      st.setOpenTarget(null);
    }, [st, dilna]);
    const live = st.allGoals().filter((g) => !g.archive);
    const moving = [...live.filter((g) => g.status === "In progress")].sort((a, b) => (PRIO_ORDER[a.prio] ?? 9) - (PRIO_ORDER[b.prio] ?? 9) || (a.target || "9999").localeCompare(b.target || "9999"));
    const shown = moving.slice(0, 6);
    // čekající cíle · když nic neběží, kompas nabídne tři nejbližší k zvednutí —
    // jeden dotek místo výpravy do dílny
    const waiting = [...live.filter((g) => g.status === "Not started" || g.status === "On Hold")].sort((a, b) => (PRIO_ORDER[a.prio] ?? 9) - (PRIO_ORDER[b.prio] ?? 9));
    const prioDot = (p) => (p === "High" ? t.accent : p === "Normal" ? t.sand : t.sage);
    const [waitN, setWaitN] = useState(3);
    const todayNames = (st.getDay(todayISO()).tasks || []).map((x) => x.text);
    return (
      <>
        <PageTitle icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcKompas size={40} /></span>} pageKey="kompas" kicker={L("Orientace", "Orientation")}
          caption={L("Dnešní krok. Širší směr. Celá krajina.", "Today's step. The wider direction. The whole landscape.")} captionStyle={pProse(t)}>{L("Kompas", "Compass")}</PageTitle>
        <Divider className="tm-compass-divider" />
        <Eyebrow><span data-guide="kompas.direction">{L("Dnešní krok", "Today's step")}</span></Eyebrow>
        <div style={twoCol}>
          <div>
            {/* „Dnešní cíle · datum" se sneslo · nadpis stránky ho už řekl */}
            <div className="tm-compass-daytasks" style={{ borderTop: `1px solid ${t.borderSoft}`, paddingTop: 10 }}>
              <DayTasks date={todayISO()} onOpenGoal={(n) => setSel({ type: "goal", id: n })} />
            </div>
            <div style={{ height: 10 }} />
            <LinkPill icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcPraxe size={13} /></span>} label={L("Dnešní praxe", "Today's practice")} onClick={() => { st.setSelDate(todayISO()); go("praxe"); }} />
          </div>
          {sideSlot ? <div>{sideSlot}</div> : null}
        </div>
        <span style={{ display: "block", height: 30 }} />
        <Eyebrow>{L("V pohybu", "In motion")}</Eyebrow>
        {addingFirstGoal ? <AddGoalForm initiallyOpen onDone={() => setAddingFirstGoal(false)} /> : shown.length === 0 && waiting.length === 0 ? (
          <Prazdno kind="prvni" mark={<EmptyRoomArt room="kompas" color={t.textMuted} />}
            fakt={L("Kompas zatím nikam neukazuje.", "The compass doesn't point anywhere yet.")}
            pozvani={L("Napiš jednu věc, ke které se chceš vracet.", "Write one thing you want to keep returning to.")}
            uvolneni={L("Nemusí to být velké. Musí to být tvoje.", "It doesn't have to be big. It has to be yours.")}
            action={() => setAddingFirstGoal(true)} actionLabel={live.length ? L("Přidat cíl", "Add a goal") : L("Přidat první cíl", "Add your first goal")} />
        ) : (
          <>
            {shown.length > 0 && (
              <div style={{ borderTop: `1px solid ${t.borderSoft}`, padding: "6px 0 0", animation: "tmsettle .24s ease-out" }}>
                {shown.map((g) => {
                  const inToday = todayNames.includes(g.name);
                  return (
                    <div key={g.name} className="tm-motionrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 6px", margin: "0 -6px", borderRadius: 8, borderBottom: "none" }}>
                      <span title={PL(g.prio)} style={{ width: 8, height: 8, borderRadius: "50%", background: prioDot(g.prio), flexShrink: 0 }} />
                      <button onClick={() => setSel({ type: "goal", id: g.name })} style={{ flex: 1, minWidth: 0, minHeight: 34, textAlign: "left", background: "transparent", border: "none", cursor: "pointer", padding: "4px 0", display: "flex", alignItems: "baseline", gap: 10 }}>
                        <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</span>
                        {g.area && <span style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, color: t.sage, flexShrink: 0 }}>{areaLabel(g.area)}</span>}
                        {g.target && <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, flexShrink: 0 }}>{g.target}</span>}
                      </button>
                      <OwnerBadge g={g} />
                      {/* položit zpátky · zvednutí musí jít vzít zpět, jinak je to jednosměrka */}
                      <button title={L("Položit zpět mezi čekající", "Put back among the waiting")} aria-label={L("Položit zpět mezi čekající", "Put back among the waiting")} onClick={() => st.editGoal(g.name, { status: "Not started" })}
                        style={{ background: "transparent", border: "none", color: t.textMuted, cursor: "pointer", fontSize: 15, minWidth: 40, minHeight: 40, margin: "-6px 0", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, opacity: 0.75 }}><FamilyIcon id="download" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
                      {/* přepínač · druhé klepnutí cíl z dneška zase sundá */}
                      <button data-tm-surface="control" data-tm-surface-active={inToday} title={inToday ? L("Je v dnešním plánu · klepnutím odebrat", "In today's plan · tap to remove") : L("→ do dneška · pošle cíl do dnešního plánu", "→ into today · sends the goal into today's plan")}
                        aria-label={inToday ? L("Odebrat z dnešního plánu", "Remove from today's plan") : L("Poslat do dnešního plánu", "Send into today's plan")}
                        onClick={() => inToday ? st.pullGoalFromDay(g.name) : st.pushGoalToDay(g.name)}
                        style={{ background: inToday ? hexA(t.sage, 0.16) : "transparent", border: `1px solid ${inToday ? hexA(t.sage, 0.5) : t.borderSoft}`, borderRadius: "var(--tm-r-pill)", color: inToday ? t.sage : t.sand, cursor: "pointer", fontSize: 13, minWidth: 44, minHeight: 40, margin: "-6px 0", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "border-color .2s ease, color .2s ease, background .2s ease" }}>{inToday ? <FamilyIcon id="check" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /> : <FamilyIcon id="forward" size={12} style={{ display: "inline-block", verticalAlign: "middle" }} />}</button>
                    </div>
                  );
                })}
              </div>
            )}
            {/* Čekající zůstávají po ruce i tehdy, když už něco běží · zvednout se
                dá kdykoliv další, ne jen dokud je prázdno. */}
            {waiting.length > 0 && (
              <div style={{ marginTop: shown.length > 0 ? 18 : 0, borderTop: `1px solid ${t.borderSoft}`, padding: "6px 0 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <span style={{ flex: 1, fontFamily: "var(--tm-font-body)", fontStyle: "italic", fontSize: 12, color: t.textMuted }}>
                    {shown.length > 0 ? L("Čekají · zvedni další, kdykoliv chceš", "Waiting · lift another whenever you want") : L("Nic není v pohybu. Tyhle čekají. Zvedni jeden.", "Nothing is in motion. These are waiting. Lift one.")}
                  </span>
                  {waiting.length > waitN && <button onClick={() => setWaitN(waiting.length)} className="tm-tap-c" style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12, padding: "6px 0", minHeight: 30, flexShrink: 0 }}>{L("všech", "all")} {waiting.length} <FamilyIcon id="forward" size={12} label={L("Dále","Next")} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>}
                </div>
                {waiting.slice(0, waitN).map((g, i) => (
                  <div key={g.name} className="tm-motionrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 6px", margin: "0 -6px", borderRadius: 8, borderBottom: i < Math.min(waiting.length, waitN) - 1 ? `1px solid ${t.borderSoft}` : "none" }}>
                    <span title={PL(g.prio)} style={{ width: 8, height: 8, borderRadius: "50%", background: prioDot(g.prio), flexShrink: 0, opacity: 0.7 }} />
                    <button onClick={() => setSel({ type: "goal", id: g.name })} style={{ flex: 1, minWidth: 0, minHeight: 34, textAlign: "left", background: "transparent", border: "none", cursor: "pointer", padding: "4px 0", fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</button>
                    <OwnerBadge g={g} />
                    <button data-tm-surface="control" onClick={() => st.editGoal(g.name, { status: "In progress" })} style={{ background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: "var(--tm-r-pill)", color: t.sand, cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 12, minHeight: 38, padding: "0 14px", flexShrink: 0, transition: "border-color .2s ease, color .2s ease" }}>{L("zvednout", "lift")}</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <div style={{ marginTop: 8 }}>
          <button onClick={() => setDilna(true)} className="tm-tap-c" style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "6px 0", minHeight: 30 }}>{L("všech", "all")} {live.length} {L("cílů ›", "goals ›")}</button>
        </div>
        <ThisWeek onOpen={name=>setSel({type:"area", id:name})} />
        <span style={{ display: "block", height: 30 }} />
        <Eyebrow>{L("Krajina", "The landscape")}</Eyebrow>
        {addingArea && <AddAreaForm onDone={() => setAddingArea(false)} />}
        <AreaChips onOpen={(name, week) => setSel({ type: "area", id: name, week })} onAdd={() => setAddingArea(true)} />
        <Divider />
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
          <span style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.22em", fontSize: 12, lineHeight: 1.5, color: t.accentInk || t.accent }}>{L("Dílna", "The workshop")}</span>
          <span style={{ flex: 1 }} />
          <span data-guide="kompas.goals" style={{display:"inline-block"}}><LinkPill icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcCile size={13} /></span>} label={L("Otevřít dílnu", "Open the workshop")} onClick={() => setDilna(true)} /></span>
        </div>
        {dilna && (
          <CenterSheet className="tm-compass-surface" title={L("Dílna · cíle a krajiny", "Workshop · goals and landscapes")} onClose={() => setDilna(false)}>
            <GoalWorkspace go={go} withAreas />
          </CenterSheet>
        )}
        <CompassDetailSheet open={!!sel} onClose={() => setSel(null)}>
          {sel && sel.type === "goal" && <GoalDetail name={sel.id} openArea={(n) => setSel({ type: "area", id: n })} onClose={() => setSel(null)} />}
          {sel && sel.type === "area" && <AreaDetail go={go} initialWeek={sel.week} name={sel.id} openGoal={(n) => setSel({ type: "goal", id: n })} onClose={() => setSel(null)} />}
        </CompassDetailSheet>
      </>
    );
  }

  // ---- Krajiny ------------------------------------------------------------
  function PageAreas({ go }) {
    const { t } = useT();
    const st = useStore();
    const [sel, setSel] = useState(null);
    const [full, setFull] = useState(null); // {type, id} · celostránkový detail
    const [adding, setAdding] = useState(false);
    useGuideAction("oblasti", () => { setSel(null); setFull(null); setAdding(false); });
    React.useEffect(() => { if (full) tmToTop(); }, [full && full.id]);
    if (full) {
      return (
        <>
          <button onClick={() => setFull(null)} style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "0 0 16px", display: "inline-flex", alignItems: "center", gap: 6 }}>{L("‹ Zpět", "‹ Back")}</button>
          {full.type === "area"
            ? <AreaDetail go={go} initialWeek={full.week} name={full.id} openGoal={(n) => setFull({ type: "goal", id: n })} onClose={() => setFull(null)} />
            : <GoalDetail name={full.id} wide openArea={(n) => setFull({ type: "area", id: n })} onClose={() => setFull(null)} />}
        </>
      );
    }
    return (
      <>
        {go && <button onClick={() => go("kompas")} className="tm-nav-item" style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "0 8px 14px 0", display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8 }}><FamilyIcon id="back" size={12} label={L("Zpět","Back")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("Kompas", "Compass")}</button>}
        <PageTitle icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcOblasti size={34} /></span>} pageKey="oblasti" kicker={L("Kompas", "Compass")}>{L("Krajiny", "Landscapes")}</PageTitle>
        <p className="tm-prose" style={pProse(t)}>{st.listAreas().length} {L("krajin života. Můžeš se zastavit jen u jedné.", "life landscapes. Feel free to pause at just one.")}{st.editMode && <span style={{ color: t.textMuted }}>{L(" Klepnutím na krajinu otevřeš její hodnocení.", " Tap a landscape to open its reviews.")}</span>}</p>
        {adding ? <AddAreaForm onDone={() => setAdding(false)} /> : (
          <button onClick={() => setAdding(true)} style={{ background: "transparent", border: `1px solid transparent`, borderRadius: "var(--tm-r-sm)", padding: "11px 13px", minHeight: 40, cursor: "pointer", color: t.inkSand || t.sand, fontFamily: "var(--tm-font-body)", fontSize: 13, marginBottom: 12 }}><FamilyIcon id="add" size={16} label={L("Přidat","Add")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("Nová krajina", "New landscape")}</button>
        )}
        <AreaTable guide="oblasti.overview" onOpen={(name, week) => setSel({ type: "area", id: name, week })} />
        <CompassDetailSheet open={!!sel} onClose={() => setSel(null)}>
          {sel && sel.type === "area" && <AreaDetail go={go} initialWeek={sel.week} name={sel.id} openGoal={(n) => setSel({ type: "goal", id: n })} onClose={() => setSel(null)} onExpand={() => { setFull(sel); setSel(null); }} />}
          {sel && sel.type === "goal" && <GoalDetail name={sel.id} openArea={(n) => setSel({ type: "area", id: n })} onClose={() => setSel(null)} onExpand={() => { setFull(sel); setSel(null); }} />}
        </CompassDetailSheet>
      </>
    );
  }

  // ---- Cíle ---------------------------------------------------------------
  function PageGoals({ go }) {
    const { t } = useT();
    const st = useStore();
    const live = st.allGoals().filter((g) => !g.archive);
    const nProg = live.filter((g) => g.status === "In progress").length;
    const nDone = live.filter((g) => g.status === "Completed").length;
    return (
      <>
        {go && <button onClick={() => go("kompas")} className="tm-nav-item" style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "0 8px 14px 0", display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8 }}><FamilyIcon id="back" size={12} label={L("Zpět","Back")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("Kompas", "Compass")}</button>}
        <PageTitle icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcCile size={34} /></span>} pageKey="cile" kicker={L("Kompas", "Compass")}>{L("Cíle", "Goals")}</PageTitle>
        <p className="tm-prose" style={pProse(t)}>{live.length} {L(tvar(live.length, "cíl", "cíle", "cílů"), live.length === 1 ? "goal" : "goals")} · {nProg} {L(tvar(nProg, "rozpracovaný", "rozpracované", "rozpracovaných"), "in progress")} · {nDone} {L(tvar(nDone, "hotový.", "hotové.", "hotových."), "done.")}{st.editMode && <span style={{ color: t.textMuted }}>{L(" Klikni na kartu a otevři detail.", " Click a card to open its detail.")}</span>}</p>
        <GoalWorkspace go={go} />
      </>
    );
  }

  return {
    AreaGlyph, OwnerBadge, GoalCard, Board, AddGoalForm, AddAreaForm, AreaChips, AreaTable,
    AreaVlq, GoalDetail, AreaDetail, GoalWorkspace, PageDivine, PageAreas, PageGoals,
  };
}
