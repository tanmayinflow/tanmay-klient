import { DateField } from './DateField.jsx';
import { SourceLinks, sourceTitleLink } from "./sourceLinks.jsx";
import { TmIcon as FamilyIcon } from "./icons.jsx";
import { SourceOverview } from "./sourceOverview.jsx";
import { SourcePractice } from "./sourcePractice.jsx";
import { sourceGenre } from "../product/sourceArtwork.js";
import { ratingSites, ratingText, sortSite, sourceRatings } from "../product/sourceRatings.js";
import { sites } from "../product/sourceCatalogues.js";
import { SourceCover } from "./sourceCover.jsx";
// ----------------------------------------------------------------------
// PRAMENY · dva původy, jedna místnost
// ----------------------------------------------------------------------
// Knihovna, řádek, detail. Dosud to byly dvě implementace a klientská byla
// o generaci pozadu: bez hledání, bez přepínače zobrazení, bez dlouhého
// stisku, bez hromadných akcí, bez „věty, kterou si nesu".
//
// Rozdíl role se řeší tím, co se do továrny předá:
//   · `ExportBtn`   sdílení hotového dokumentu · zatím jen osobní aplikace
//   · adaptér dat   `st.allSources()` a `st.updateSourceNote()` rozhodují,
//                   jestli je pramen klientův, nebo od Kryštofa
//
// MŮJ PRAMEN    celý jeho. Trenér ho nevidí.
// OD TANMAYE    trenér drží název, autora, výňatek, pokyn a to, proč na něm
//               záleží. Klient k němu píše svoje: poznámku, „co si nést dál"
//               a stav. To trenér nečte. Odebrání ze sdílení jeho poznámku
//               nemaže; kdo chce pramen po svém, udělá si kopii.
//
// Písmo se bere z CSS proměnných (--tm-font-*).
import React, { useState } from "react";
import { SOURCE_ORIGIN, mayEditSourceField, sourceOriginLabel } from "../product/sources.js";
import { todayISO } from "../product/practice.js";
import { createListPreviewCache } from "../product/listPreviews.js";
import { sourceSearchFilter, sourceCategories } from "../product/sourceSearch.js";
import { sourceProgressPatch, sourceProgressChanges, undoSourceProgress } from "../product/sourceCompletion.js";

const shelfView = { k: "shelf", cz: "Knihovna", en: "Bookshelf", icon: <FamilyIcon id="book" size={18} /> };

export function createSourcesUI(deps) {
  const {
    useT, useStore, L, LV, hexA, uid, getLang,
    Tag, Select, PropRow,
    PageTitle, Prazdno, CenterSheet, RichArea, AttachmentStrip, filesToAtts,
    ViewCycle, HdrIcon, HdrSearch, HdrLbl, FiltrPill, UndoBar, useHoldSelect, RoomView, TmIcFiltr, tmViewOk,
    useHoldReorder, PinDot, PinToggle, isEntryPinned, entryFileIds, imgSrc, r2Put, r2Del, resizeImageToBlob,
    TmIcPrameny, TmIcLupa, TmIcKniha, ClipIcon, TmArtKapka,
    // glyf typu se bere až za běhu · v osobní aplikaci vzniká pozdě ve zdroji
    typeGlyph,
    iconBtn, fieldStyle, tmPlain, tmToTop,
    C_TYPES, C_TYPE_LABEL, C_TYPE_COLOR, C_PROGRESS, C_PROG_LABEL, C_PROG_COLOR,
    C_CATS, C_CATS_BY_TYPE, C_CAT_LABEL, tmDocPramene,
    // volitelné · osobní aplikace je má, klientská zatím ne
    ExportBtn = null, NotesReader = null, RecentEntries = null, SourceStudy = null, CardForm = null,
    // hlasová nahrávka u postřehů · aplikace předá svůj háček, bez něj pole jen píše
    useVoiceNote = null,
  } = deps;
  const useVoice = useVoiceNote || (() => null);

  const glyfTypu = typeGlyph || (() => TmIcKniha);
  const lang = () => (getLang ? getLang() : "cs");
  const nextProgress = e => sourceProgressPatch(e, C_PROGRESS[(C_PROGRESS.indexOf(e.progress) + 1) % C_PROGRESS.length]);
  const writeProgress = (st, e, patch) => e.origin === SOURCE_ORIGIN.COACH
    ? st.updateSourceNote(e.id, patch) : st.updateEntry("content", e.id, patch);
  /** Prameny z adaptéru dat. Osobní dům vrací svou kolekci, klient sloučený seznam. */
  const sourcesOf = (st) => (typeof st.allSources === "function" ? st.allSources() : (st.coll.content || []));

  // Můj / Od Kryštofa · klidný štítek, ne zámek. U vlastního se ukáže jen tam,
  // kde obě třídy současně existují — jinak by „Můj" byl šum.
  function OriginBadge({ s }) {
    const { t } = useT();
    const st = useStore();
    const coach = s && s.origin === SOURCE_ORIGIN.COACH;
    const obe = typeof st.hasCoachSources === "function" ? st.hasCoachSources() : false;
    if (!coach && !obe) return null;
    return (
      <span style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, padding: "2px 8px", borderRadius: "var(--tm-r-tag)", whiteSpace: "nowrap", flexShrink: 0, color: coach ? (t.accentInk || t.accent) : t.sage, background: hexA(coach ? t.accent : t.sage, 0.1), border: `1px solid ${hexA(coach ? t.accent : t.sage, 0.28)}` }}>
        {sourceOriginLabel(s, lang())}
      </span>
    );
  }

  /* POSTŘEHY · psací pole pramene. Soubor i hlasová nahrávka jdou přidat
     přímo z lišty u textu, stejně jako v Deníku a Zápisníku — dřív lišta
     u pramene uměla jen obrázek. U pramene od trenéra klient přílohy
     nepřidává (`attach` chybí), tam zůstává jen text. */
  function NotesField({ entryId, value, onChange, attach }) {
    const voice = useVoice({ entryId, kind: "content", attach: attach || null });
    return (
      <>
        <RichArea value={value} onChange={onChange} placeholder={L("Poznámky, citace, otázky…", "Notes, quotes, questions…")}
          onPasteFiles={attach || undefined} naPrilohu={voice ? voice.start : undefined} recordingStatus={voice ? voice.status : null} />
        {voice ? voice.recovery : null}
      </>
    );
  }

  function ContentDetail({ id, onClose, onExpand, wide, study = false, showDate = false, showCovers = true, onStudy }) {
    const { t } = useT();
    const st = useStore();
    const e = sourcesOf(st).find((x) => x.id === id);
    const [openedForDate] = useState(showDate);
    const coverRef = React.useRef(null);
    const fileRef = React.useRef(null);
    const taRef = React.useRef(null);
    const autosize = () => { const el = taRef.current; if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + 2 + "px"; } };
    React.useEffect(() => { autosize(); }, [id, e?.title, st.editMode]);
    const [reading, setReading] = useState(false);
    const [coverMenuOpen, setCoverMenuOpen] = useState(false);
    const coverMenu = React.useRef(null);
    React.useEffect(() => { setReading(false); setCoverMenuOpen(false); }, [id]);
    React.useEffect(() => {
      if (!coverMenuOpen) return;
      const outside = ev => { if (!coverMenu.current?.contains(ev.target)) setCoverMenuOpen(false); };
      const escape = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); setCoverMenuOpen(false); coverMenu.current?.querySelector("button")?.focus(); } };
      document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape, true);
      return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
    }, [coverMenuOpen]);
    if (!e) return null;
    const odTanmaye = e.origin === SOURCE_ORIGIN.COACH;
    // Zápis prochází jedinou tabulkou pravomocí (product/sources.js). Kanonický
    // obsah od trenéra klient nepřepíše; svou poznámku, zvýraznění, stav
    // a „co si nést dál" ano — a to trenér nečte.
    const upd = (patch) => {
      if (!odTanmaye) return st.updateEntry("content", e.id, patch);
      const dovolene = {};
      for (const k of Object.keys(patch || {})) if (mayEditSourceField("client", e, k)) dovolene[k] = patch[k];
      if (Object.keys(dovolene).length) st.updateSourceNote(e.id, dovolene);
    };
    const cycleType = () => upd({ type: C_TYPES[(C_TYPES.indexOf(e.type) + 1) % C_TYPES.length] });
    const pickCover = async (file) => {
      if (!file) return;
      try {
        const old = e.icon;
        const blob = await resizeImageToBlob(file, 360);
        const id = uid() + "i";
        await r2Put(id, blob, blob.name || file.name);
        upd({ icon: { r2id: id } });
        if (old && old.r2id) r2Del(old.r2id);
      } catch (err) {}
      if (coverRef.current) coverRef.current.value = "";
    };
    const findCover = () => {
      const q = ((e.title || "") + " " + (e.author || "")).trim() || L("obálka", "cover");
      window.open("https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(q + " cover"), "_blank", "noopener,noreferrer");
    };
    const sourceLink = () => {
      const q = encodeURIComponent(((e.title || "") + " " + (e.author || "")).trim());
      if ((e.type === "Movie" || e.type === "Book") && sourceTitleLink) return sourceTitleLink(e);
      if (e.type === "Podcast" || e.type === "Feed") return { url: "https://www.google.com/search?q=" + q, label: "Google" };
      return { url: "https://www.goodreads.com/search?q=" + q, label: "Goodreads" };
    };
    const attach = async (fileList) => {
      const added = await filesToAtts(fileList, st.ask, { audioChapters: true });
      if (added.length && !odTanmaye) st.updateEntry("content", e.id, current => ({ att: [...(current.att || []).filter(a => !added.some(n => n.id === a.id)), ...added] }));
      if (fileRef.current) fileRef.current.value = "";
      return added;
    };
    const sourceAttachments = <AttachmentStrip sourceMedia att={odTanmaye ? (e.attachment ? [e.attachment] : []) : e.att} onRemove={odTanmaye ? undefined : (aid => st.updateEntry("content", e.id, current => ({ att: (current.att || []).filter(x => x.id !== aid) })))} />;
    const scoreN = e.score === "" || e.score == null ? null : +e.score;
    const noteText = odTanmaye ? (e.note || "") : (e.text || "");
    const personalNotes = <NotesField entryId={e.id} value={noteText} onChange={v=>upd(odTanmaye?{note:v}:{text:v})} attach={odTanmaye ? undefined : attach}/>;
    const reader = reading && SourceStudy && e.studyId ? <CenterSheet center title={e.title} onClose={()=>setReading(false)}><SourceStudy entry={e} paged notes={personalNotes}/></CenterSheet> : reading && NotesReader ? <NotesReader entry={{id:e.id,title:e.title,text:noteText,rezim:"stranky"}} settings={false} pagingControls onChange={v=>upd(odTanmaye?{note:v}:{text:v})} onZavri={()=>setReading(false)} onPsat={()=>setReading(false)}/> : null;
    const readingActionStyle = {...iconBtn(t),width:"auto",height:"auto",minHeight:44,padding:"6px 10px",gap:6,fontFamily:"var(--tm-font-body)",fontSize:12};
    const readButton = ((NotesReader && noteText.trim()) || (SourceStudy && e.studyId)) ? <button type="button" onClick={()=>setReading(true)} style={readingActionStyle}><FamilyIcon id="book" size={15}/>{L("Číst po stránkách", "Read by page")}</button> : null;
    const guide = SourceStudy && e.studyId ? <SourceStudy key={e.id} entry={e} /> : null;
    const takeaway = (
      <label style={{display:"block",margin:"12px 0 16px",fontFamily:"var(--tm-font-body)",color:t.textSec}}>
        <span style={{display:"flex",alignItems:"center",gap:6,fontSize:14,lineHeight:1.45}}>
          <FamilyIcon id="highlight" size={16}/>{L("Co z toho chci přenést do svého života?", "What do I want to bring into my life?")}
        </span>
        <textarea rows={e.carry ? 2 : 1} maxLength={4000} value={e.carry || ""} onChange={(ev) => upd({carry:ev.target.value})}
          placeholder={L("Věta, kterou si nesu…", "A line I carry…")}
          style={{display:"block",boxSizing:"border-box",width:"100%",padding:"10px 0",minHeight:46,maxHeight:240,resize:"vertical",fieldSizing:"content",background:"transparent",border:"none",borderBottom:"1px solid "+t.borderSoft,borderRadius:0,color:t.text,fontFamily:"var(--tm-font-body)",fontSize:16,lineHeight:1.5}}/>
      </label>
    );
    if (study) return <>{reader}<article style={{maxWidth:720,margin:"0 auto",paddingBottom:80,overflowWrap:"anywhere"}}>
      <h1 style={{fontFamily:"var(--tm-font-display)",fontWeight:400,fontSize:30,lineHeight:1.2}}>{e.title}</h1>
      <p style={{color:t.textSec,fontFamily:"var(--tm-font-body)",fontSize:13}}>{[e.author,L("Postřehy ke studiu","Study notes")].filter(Boolean).join(" · ")}</p>
      {sourceAttachments}{readButton}
      {SourcePractice && <SourcePractice key={e.id} entry={e} noteText={noteText} onUpdate={upd} theme={t} L={L} shared={odTanmaye} CenterSheet={CenterSheet} CardForm={CardForm}/>}
      {takeaway}{guide}{personalNotes}
    </article></>;
    return (
      <div data-tm-reading="source" style={wide ? { maxWidth: 640 } : undefined}>
        {reader}
        <input ref={coverRef} type="file" accept="image/*" onChange={(ev) => pickCover(ev.target.files && ev.target.files[0])} style={{ display: "none" }} />
        {odTanmaye && <div style={{ marginBottom: 10 }}><OriginBadge s={e} /></div>}
        <div className="tm-source-heading" style={{ display: "grid", gridTemplateColumns: "clamp(72px, 22vw, 92px) minmax(0, 1fr)", gap: 16, alignItems: "start", marginBottom: 12 }}>
        <button title={L("Nahrát obálku", "Upload cover")} disabled={odTanmaye} onClick={() => { if (!odTanmaye && coverRef.current) coverRef.current.click(); }} style={{ background: "transparent", border: "none", cursor: odTanmaye ? "default" : "pointer", padding: 0, display: "block" }}>
          <span style={{ width: "100%", aspectRatio: "92 / 128", borderRadius: 8, border: `1px solid ${t.border}`, display: "block", overflow: "hidden" }}>
            <SourceCover src={showCovers ? imgSrc(e.icon) : null} entry={e} theme={t} glyph={glyfTypu(e.type)} variant="detail" />
          </span>
        </button>
        <div style={{ minWidth: 0, paddingTop: 2 }}>
          {st.editMode && !odTanmaye
            ? <textarea ref={taRef} rows={1} value={e.title} aria-label={L("Název pramene", "Source title")} onChange={(ev) => { upd({ title: ev.target.value }); autosize(); }} placeholder={L("Název…", "Title…")} style={{ width: "100%", boxSizing: "border-box", resize: "none", overflow: "hidden", background: "transparent", border: "none", fontFamily: "var(--tm-font-display)", fontSize: "clamp(22px, 4vw, 28px)", fontWeight: 500, color: t.heading, padding: 0, lineHeight: 1.2 }} />
            : (() => { const s = sourceLink(); return <a href={e.title ? s.url : undefined} target="_blank" rel="noopener noreferrer" title={e.title ? L("Otevřít · ", "Open · ") + s.label : ""} onMouseOver={(ev) => { if (e.title) ev.currentTarget.style.color = t.accent; }} onMouseOut={(ev) => { ev.currentTarget.style.color = t.heading; }} style={{ display: "block", overflowWrap: "anywhere", fontFamily: "var(--tm-font-display)", fontSize: "clamp(22px, 4vw, 28px)", fontWeight: 500, color: t.heading, lineHeight: 1.2, textDecoration: "none", cursor: e.title ? "pointer" : "default", transition: "color .18s ease" }}>{e.title || L("Bez názvu", "Untitled")}</a>; })()}
          <div style={{ marginTop: 10, color: t.textSec }}>
            {odTanmaye
              ? <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 15, overflowWrap: "anywhere" }}>{e.author || "—"}</span>
              : <input value={e.author || ""} onChange={(ev) => upd({ author: ev.target.value })} placeholder={L("Autor", "Author")} aria-label={L("Autor", "Author")} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", background: "transparent", border: "none", padding: "6px 0", color: t.textSec, fontFamily: "var(--tm-font-body)", fontSize: 16 }} />}
          </div>
          <button type="button" aria-pressed={!!e.revisit} onClick={() => upd({revisit:!e.revisit})}
            style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:4,minHeight:44,padding:"0 2px",cursor:"pointer",background:"transparent",border:0,color:e.revisit ? t.accentInk || t.accent : t.textSec,fontFamily:"var(--tm-font-body)",fontSize:14}}>
            <FamilyIcon id={e.revisit ? "check" : "flag"} size={16}/>{L("K návratu","Revisit")}
          </button>
        </div>
        </div>
        {sourceAttachments}
        {!odTanmaye && <div ref={coverMenu} className="tm-source-cover-actions" style={{ position:"relative", width:"fit-content", marginBottom:12 }}>
          <button type="button" aria-expanded={coverMenuOpen} onClick={()=>setCoverMenuOpen(open=>!open)} style={{ background:"transparent",border:"none",cursor:"pointer",color:t.textSec,fontFamily:"var(--tm-font-body)",fontSize:12,minHeight:32,display:"inline-flex",alignItems:"center",gap:6,padding:"4px 6px" }}>{L("Obálka", "Cover")}<FamilyIcon id="expand" size={12}/></button>
          {coverMenuOpen && <div role="group" aria-label={L("Možnosti obálky", "Cover options")} style={{position:"absolute",zIndex:5,top:"100%",left:0,minWidth:180,padding:4,border:`1px solid ${t.borderSoft}`,borderRadius:10,background:t.bg,boxShadow:t.shadowSheet||"0 5px 18px #0002",display:"flex",flexDirection:"column"}}>
            <button type="button" onClick={()=>{setCoverMenuOpen(false);coverRef.current?.click();}} style={{background:"transparent",border:0,cursor:"pointer",color:t.text,textAlign:"left",padding:"10px 12px",minHeight:44,fontFamily:"var(--tm-font-body)",fontSize:13}}>{L("Nahrát obálku", "Upload cover")}</button>
            <button type="button" onClick={()=>{setCoverMenuOpen(false);findCover();}} title={L("Otevře Google obrázky s názvem", "Opens Google Images for the title")} style={{background:"transparent",border:0,cursor:"pointer",color:t.text,textAlign:"left",padding:"10px 12px",minHeight:44,fontFamily:"var(--tm-font-body)",fontSize:13}}>{L("Najít obálku", "Find cover")}</button>
            {e.icon && <button type="button" onClick={()=>{setCoverMenuOpen(false);st.ask(L("Odebrat obálku tohoto titulu?","Remove the cover of this title?"),()=>{upd({icon:null});if(e.icon.r2id)r2Del(e.icon.r2id);});}} style={{background:"transparent",border:0,cursor:"pointer",color:t.textSec,textAlign:"left",padding:"10px 12px",minHeight:44,fontFamily:"var(--tm-font-body)",fontSize:13}}>{L("Odebrat obálku", "Remove cover")}</button>}
          </div>}
        </div>}
        <PropRow icon={<FamilyIcon id="progress" size={16} />} label={L("Stav", "Progress")}><button type="button" onClick={() => upd(nextProgress(e))} aria-label={L("Změnit stav", "Change progress")} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0, minHeight: 44 }}><Tag status={e.progress} label={C_PROG_LABEL(e.progress, e.type)} color={C_PROG_COLOR[e.progress] || "default"} /></button></PropRow>
        {!odTanmaye && <PropRow icon={<FamilyIcon id="star" size={16} />} label={L("Moje skóre /10", "My score /10")}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => upd({ score: String(Math.max(0, (scoreN == null ? 5 : scoreN) - 1)) })} aria-label={L("Ubrat bod", "Remove a point")} style={{ ...iconBtn(t), width: 40, height: 44 }}>−</button>
            <span style={{ fontFamily: "var(--tm-font-display)", fontSize: 17, color: scoreN != null ? t.heading : t.textMuted, minWidth: 26, textAlign: "center" }}>{scoreN != null ? scoreN : "—"}</span>
            <button onClick={() => upd({ score: String(Math.min(10, (scoreN == null ? 5 : scoreN) + 1)) })} aria-label={L("Přidat bod", "Add a point")} style={{ ...iconBtn(t), width: 40, height: 44 }}><FamilyIcon id="add" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
          </span>
        </PropRow>}
        <details open={openedForDate || undefined} style={{marginTop:12}}><summary style={{cursor:"pointer",fontFamily:"var(--tm-font-body)",fontSize:13,padding:"10px 0",color:t.textSec}}>{L("Další údaje a možnosti", "More details and options")}</summary>
        <PropRow icon={<FamilyIcon id="calendar" size={16} />} label={L("Dokončeno dne", "Date finished")}><DateField type="date" max={todayISO?.()} aria-label={L("Dokončeno dne", "Date finished")} value={e.dateFinished || ""} onChange={(ev) => upd({ dateFinished: ev.target.value })} style={{ background: "transparent", border: "none", color: t.text, fontFamily: "var(--tm-font-body)", fontSize: 16, paddingLeft: 0, colorScheme: t.mode === "light" ? "light" : "dark" }} /></PropRow>
        {!odTanmaye && <PropRow icon={React.createElement(glyfTypu(e.type), { size: 16 })} label={L("Typ", "Type")}><button onClick={cycleType} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0 }}><Tag label={e.type ? C_TYPE_LABEL(e.type) : "—"} color={C_TYPE_COLOR[e.type] || "default"} /></button></PropRow>}
        {!odTanmaye && <PropRow icon={<FamilyIcon id="folder" size={16} />} label={L("Žánr", "Genre")}><Select small value={e.category || ""} onChange={(v) => upd({ category: v })} placeholder="—" style={{ maxWidth: 170, width: "100%" }} options={[{ v:"", label:e.type === "Movie" ? L("Podle katalogu","From catalogue") : L("Bez žánru","No genre") },
          ...(C_CATS_BY_TYPE[e.type] || C_CATS).map((c) => ({ v: c, label: C_CAT_LABEL(c) }))]} /></PropRow>}
        {!odTanmaye && (
        <PropRow icon={<FamilyIcon id="archive" size={16} />} label={L("Archiv", "Archive")}>
          <button onClick={() => upd({ archive: !e.archive })} title={e.archive ? L("Vrátit z archivu", "Restore from archive") : L("Archivovat", "Archive")} aria-label={e.archive ? L("Vrátit z archivu", "Restore from archive") : L("Archivovat", "Archive")} style={{ width: 26, height: 26, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 4, border: `1.5px solid ${e.archive ? t.accent : t.border}`, background: e.archive ? t.accent : "transparent", cursor: "pointer", color: t.bg, fontSize: 12, lineHeight: 1, padding: 0 }}>{e.archive ? <FamilyIcon id="check" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /> : ""}</button>
        </PropRow>)}

        <SourceLinks key={e.id} entry={e} onUpdate={upd} theme={t} L={L} readOnly={odTanmaye}/>
        </details>
        {odTanmaye && (e.why || e.instruction || e.excerpt) && (
          <div style={{ margin: "14px 0 4px" }}>
            {e.why && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 14, color: t.textSec, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{e.why}</div>}
            {e.instruction && <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text, lineHeight: 1.6, whiteSpace: "pre-wrap", marginTop: 8 }}>{e.instruction}</div>}
            {e.excerpt && <div style={{ fontFamily: "var(--tm-font-display)", fontStyle: "italic", fontSize: 16, color: t.heading, lineHeight: 1.6, whiteSpace: "pre-wrap", marginTop: 10 }}>{e.excerpt}</div>}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "12px 0 6px", flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" multiple onChange={(ev) => attach(ev.target.files)} style={{ display: "none" }} />
          {!odTanmaye && <button onClick={() => fileRef.current && fileRef.current.click()} style={{ background: "transparent", border: `1px solid transparent`, borderRadius: 8, padding: "8px 12px", minHeight: 38, cursor: "pointer", color: t.inkSand || t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 7 }}><ClipIcon size={13} />{L("Přidat audio, knihu nebo soubor", "Add audio, book or file")}</button>}
          <PinToggle entry={e} />
          <span style={{ flex: 1 }} />
          {odTanmaye && <button onClick={() => { const nid = st.forkCoachSource(e.id); if (nid) { onClose && onClose(); } }} title={L("Udělá kopii, která je od té chvíle tvoje", "Makes a copy that is yours from then on")} style={{ background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: 14, padding: "8px 14px", minHeight: 38, cursor: "pointer", color: t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{L("Udělat vlastní kopii", "Make my own copy")}</button>}
          {!odTanmaye && (st.editMode || wide) && <button onClick={() => st.ask(L(`Přesunout „${e.title}" do koše?`, `Move "${e.title}" to trash?`), () => { st.removeEntry("content", e.id); onClose && onClose(); }, { soft: true })} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 14, padding: "4px 14px", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{L("Do koše", "To trash")}</button>}
        </div>

        <div style={{ borderTop: `1px solid ${t.borderSoft}`, marginTop: 14, paddingTop: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
            <div style={{ flex: 1, fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, color: t.sage }}>{L("Postřehy", "Notes")}</div>
            {readButton}
            {onStudy && <button type="button" onClick={onStudy} style={readingActionStyle}><FamilyIcon id="expand" size={15}/>{L("Studovat", "Study")}</button>}
            {ExportBtn && <ExportBtn small doc={() => ({
              title: e.title || L("Titul", "Title"),
              sub: [e.author, C_TYPE_LABEL(e.type)].filter(Boolean).join(" · "),
              date: e.dateFinished || "",
              room: L("Prameny", "Sources"),
              text: (e.carry ? "> " + e.carry + "\n\n" : "") + (e.text || ""),
            })} />}
          </div>
          {takeaway}
          {guide}
          {odTanmaye && <div style={{ fontFamily: "var(--tm-font-body)", fontStyle: "italic", fontSize: 12, color: t.textMuted, margin: "-2px 0 8px", lineHeight: 1.55 }}>{L("Tvoje. Kryštof to nečte.", "Yours. Kryštof does not read this.")}</div>}
          {personalNotes}
        </div>
      </div>
    );
  }

  function SourceShelf({ entries, ratingLabel, showCovers = true, selecting, selectedIds, onOpen, onSelect }) {
    const { t } = useT();
    return (
      <div data-source-shelf="" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, clamp(94px, 17vw, 138px)), 1fr))", gap: "20px 14px", padding: "14px 6px" }}>
        {entries.map(entry => {
          const selected = selecting && selectedIds.includes(entry.id);
          const rating = ratingLabel(entry);
          return (
            <button type="button" key={entry.id} data-pick={entry.id} aria-pressed={selecting ? selected : undefined}
              onClick={() => selecting ? onSelect(entry.id) : onOpen(entry.id)}
              style={{ display: "grid", alignContent: "start", minWidth: 0, gap: 8, padding: 0, border: 0, cursor: "pointer", background: "transparent", color: t.heading, textAlign: "left" }}>
              <span style={{ display: "block", position: "relative", width: "100%", aspectRatio: "2 / 3", outline: selected ? `2px solid ${t.accent}` : undefined, outlineOffset: 3 }}>
                <SourceCover src={showCovers ? imgSrc(entry.icon) : null} entry={entry} theme={t} glyph={glyfTypu(entry.type)} variant="shelf" />
                {selected && <span aria-hidden="true" style={{ position: "absolute", right: 3, top: 3, borderRadius: "50%", background: t.accent, color: t.onAccent, padding: 3, display: "flex" }}><FamilyIcon id="check" size={14} /></span>}
              </span>
              <span style={{ fontFamily: "var(--tm-font-display)", fontSize: 15, lineHeight: 1.24, overflowWrap: "anywhere" }}>{entry.title || L("Bez názvu", "Untitled")}</span>
              {rating && <RatingCaption text={rating} />}
            </button>
          );
        })}
      </div>
    );
  }

  function ContentRow({ e, rating, cols, last, onOpen, noDrag, selecting, selected, onToggleSel, holdManaged, showCovers = true }) {
    const { t } = useT();
    const st = useStore();
    const rootRef = React.useRef(null);
    const onOverRef = React.useRef(null);
    onOverRef.current = (overId) => st.reorderEntry("content", e.id, overId);
    const odTanmaye = e.origin === SOURCE_ORIGIN.COACH;
    // Sdílený pramen se nepřeuspořádává mezi vlastními · pořadí drží trenér.
    const disRef = React.useRef(false); disRef.current = !!noDrag || !!selecting || !!holdManaged || odTanmaye;
    const dragging = useHoldReorder(rootRef, e.id, "data-cid", onOverRef, disRef);
    return (
      <div
        ref={rootRef}
        data-cid={e.id}
        data-pick={e.id}
        data-tm-surface="row"
        data-tm-surface-active={!!(selected || dragging)}
        draggable={!noDrag && !selecting && !odTanmaye}
        onDragStart={!noDrag && !selecting && !odTanmaye ? (ev) => { ev.dataTransfer.setData("text/plain", "cid:" + e.id); ev.dataTransfer.effectAllowed = "move"; } : undefined}
        onDragOver={(ev) => ev.preventDefault()}
        onDrop={(ev) => { ev.preventDefault(); const d = (ev.dataTransfer.getData("text/plain") || "").split(":"); if (d[0] === "cid" && d[1] && d[1] !== e.id) st.reorderEntry("content", d[1], e.id); }}
        className="tm-nav-item"
        onClick={selecting ? () => onToggleSel(e.id) : () => onOpen(e.id)}
        style={{ display: "flex", alignItems: "center", gap: 12, border: `1px solid ${selected || dragging ? t.accent : t.borderSoft}`, borderRadius: 10, margin: "8px 0", padding: "10px 12px", cursor: "pointer", background: selected ? hexA(t.accent, 0.07) : dragging ? hexA(t.accent, 0.08) : t.card, boxShadow: dragging ? t.shadowLift : t.shadow, transform: dragging ? "scale(1.008)" : "none", transition: "transform .12s ease, box-shadow .12s ease", userSelect: dragging ? "none" : "auto" }}
      >
        {selecting && <span className="tm-selmark" style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 7, border: `1.5px solid ${selected ? t.accent : t.border}`, background: selected ? t.accent : "transparent", color: t.onAccent, fontSize: 12, lineHeight: "19px", textAlign: "center", touchAction: "none" }}>{selected ? <FamilyIcon id="check" size={16} label={L("Hotovo","Done")} style={{ display: "inline-block", verticalAlign: "middle" }} /> : ""}</span>}
        <span style={{ width: 40, height: 48, borderRadius: 5, flexShrink: 0, overflow: "hidden" }}>
          <SourceCover src={showCovers ? imgSrc(e.icon) : null} entry={e} theme={t} glyph={glyfTypu(e.type)} variant="row" />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span style={{ fontFamily: "var(--tm-font-display)", fontSize: 17, color: t.heading, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.title}</span>
            <PinDot entry={e} />
            <OriginBadge s={e} />
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 4, flexWrap: "wrap" }} onClick={(ev) => ev.stopPropagation()}>
            <button type="button" onClick={() => writeProgress(st, e, nextProgress(e))} title={L("Klikni a přepínej", "Click to cycle")} aria-label={L("Změnit stav", "Change progress")} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0, minHeight: 44 }}>
              <Tag status={e.progress} label={C_PROG_LABEL(e.progress, e.type)} color={C_PROG_COLOR[e.progress] || "default"} />
            </button>
            {e.category ? <Tag label={C_CAT_LABEL(e.category)} color="default" /> : null}
            {e.author ? <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 180 }}>{e.author}</span> : null}
          </span>
        </span>
        {rating ? <span style={{maxWidth:"36%",textAlign:"right"}}><RatingCaption text={rating} /></span> : e.score
          ? <span style={{ flexShrink: 0, fontFamily: "var(--tm-font-display)", fontSize: 17, color: t.sand, whiteSpace: "nowrap" }}>{e.score}<span style={{ fontFamily: "var(--tm-font-body)", fontSize: 12, color: t.textMuted }}> /10</span></span>
          : <span style={{ flexShrink: 0, fontFamily: "var(--tm-font-display)", fontSize: 17, color: t.textMuted }}>—</span>}
      </div>
    );
  }

  function RatingCaption({ text }) {
    const { t } = useT();
    return <span data-source-rating="" style={{ fontFamily:"var(--tm-font-body)", fontSize:12, lineHeight:1.35,
      fontVariantNumeric:"tabular-nums", color:t.textSec, maxWidth:"100%", overflowWrap:"anywhere" }}>{text}</span>;
  }

  const initialOverview = {period:"all",type:"",limit:24};
  function PageContent() {
    const { t } = useT();
    const st = useStore();
    React.useEffect(() => { st.importContent(); st.migrateContentSchema(); }, []);
    // Display aliases and a verified catalogue genre without touching saved entries.
    const savedSources = sourcesOf(st);
    const all = React.useMemo(() => savedSources.map(e => {
      const category = sourceGenre(e);
      return category && category !== e.category ? { ...e, category } : e;
    }), [savedSources]);
    const [pane, setPane] = useState("library");
    const [overview, setOverview] = useState(initialOverview);
    const [view, setView] = useState("Vše");
    const [fProg, setFProg] = useState("Vše");
    const [selectedCat, setFCat] = useState("Vše");
    const [offlineOnly, setOfflineOnly] = useState(false);
    const [ratingFilter, setRatingFilter] = useState(null);
    const [moreOpen, setMoreOpen] = useState(false);
    const moreButton = React.useRef(null);
    const menuId = React.useId();
    const dismissMore = ev => {
      if (moreOpen && ev.key === "Escape") {
        ev.stopPropagation();
        setMoreOpen(false);
        moreButton.current?.focus();
      }
    };
    // zobrazení a řazení si místnost pamatuje sama · přežije zavření aplikace
    const meta = st.pageMetaOf("prameny");
    // Prameny mají obálky · knihovna se prohlíží očima, ne po řádcích
    const showCovers = meta.showCovers !== false;
    const [previewItems] = useState(() => createListPreviewCache(tmPlain));
    const vw = meta.view === shelfView.k ? shelfView.k : tmViewOk(meta.view || "gal");
    const setVw = (v) => st.setPageMeta("prameny", { view: v });
    const sortBy = meta.sort || "manual";
    const setSortBy = (v) => st.setPageMeta("prameny", { sort: v });
    const [sel, setSel] = useState(null);   // drawer id
    React.useEffect(() => {
      if (RecentEntries && sel && all.some((entry) => entry.id === sel)) st.pushRecent(sel, "content");
    }, [sel]);
    const [full, setFull] = useState(null); // full-page id
    const [study,setStudy] = useState(false);
    const returnScroll = React.useRef(null);
    const openFull = (id, practice) => {
      if (typeof window !== "undefined") {
        const top = parseFloat(document.body.style.top);
        returnScroll.current = {y:top < 0 ? -top : window.scrollY, list:listRefC.current?.scrollTop || 0};
      }
      if (!sel && RecentEntries) st.pushRecent(id, "content");
      setFull(id); setStudy(practice); setSel(null);
    };
    React.useEffect(() => {
      if (full) { tmToTop(); return; }
      if (!returnScroll.current) return;
      const frame = requestAnimationFrame(() => {
        const position = returnScroll.current;
        if (!position) return;
        returnScroll.current = null;
        if (listRefC.current) listRefC.current.scrollTop = position.list;
        window.scrollTo(0,position.y);
      });
      return () => cancelAnimationFrame(frame);
    }, [full]);
    // Prameny, které Kryštof odebral ze sdílení · poznámka po nich zůstává.
    const sirotci = typeof st.orphanSourceNotes === "function" ? st.orphanSourceNotes() : [];
    const [adding, setAdding] = useState(false);
    const [newTitle, setNewTitle] = useState("");
    const [newType, setNewType] = useState("Book");
    const [q, setQ] = useState("");
    const [qOpen, setQOpen] = useState(false);
    const [fOpen, setFOpen] = useState(false);
    const [selecting, setSelecting] = useState(false);
    const [selIds, setSelIds] = useState([]);
    const toggleSelC = (id) => setSelIds((xs) => xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]);
    // přišlo se sem z hledání · otevři přesně ten titul
    React.useEffect(() => {
      const tgt = st.openTarget;
      if (tgt && tgt.kind === "content") { setPane("library"); setFull(null); setStudy(false); setView("Vše"); setSel(tgt.id); st.setOpenTarget(null); }
    }, [st.openTarget]);
    const exitSelectC = () => { setSelecting(false); setSelIds([]); };
    // ——— dlouhý stisk · výběr a přeuspořádání ———
    // Puštění na dlaždici tady zatím nic nedělá: v Pramenech jsou dlaždice typy
    // a přetáhnout knihu na „Podcast" nedává smysl. V dávce 5 z nich budou stavy.
    const listRefC = React.useRef(null);
    const [undoBarC, setUndoBarC] = useState(null);
    const latestSources = React.useRef(all);
    latestSources.current = all;
    const holdStateC = React.useRef({});
    const holdActC = React.useRef({});
    const holdingC = useHoldSelect({ active: !full && pane === "library", rootRef: listRefC, attr: "data-pick", tabAttr: "data-cstat", stateRef: holdStateC, actionsRef: holdActC });

    const closeSearch = () => { setQ(""); setQOpen(false); };
    const switchPane = next => {
      setMoreOpen(false);
      setPane(next === pane ? "library" : next);
      setOverview(initialOverview);
      closeSearch();
    };
    const catOpts = sourceCategories(all, view === "Archiv").sort((a, b) => C_CAT_LABEL(a).localeCompare(C_CAT_LABEL(b), lang()));
    const fCat = catOpts.includes(selectedCat) ? selectedCat : "Vše";
    const ratingSite = sortSite(sortBy);
    const ratingOrder = ratingSite && sites[ratingSite].name + (sortBy === ratingSite ? " ↓" : " ↑");
    const ratingSummary = ratingFilter && sites[ratingFilter.site].name + (ratingFilter.min
      ? " ≥ " + ratingText(ratingFilter.site, ratingFilter.min, lang()) : L(" · hodnocené", " · rated"));
    const filters = [
      ratingSummary,
      q.trim() && '„' + q.trim() + '“',
      view !== "Vše" && (C_TYPES.includes(view) ? C_TYPE_LABEL(view) : LV(view)),
      fProg !== "Vše" && C_PROG_LABEL(fProg),
      fCat !== "Vše" && C_CAT_LABEL(fCat),
      offlineOnly && L("Pouze offline", "Offline only"),
    ].filter(Boolean);
    const clearFilters = () => {
      setQ(""); setView("Vše"); setFProg("Vše"); setFCat("Vše"); setOfflineOnly(false); setRatingFilter(null);
      exitSelectC();
    };
    const TABS = ["Vše", ...C_TYPES];
    const live = all.filter((e) => !e.archive);
    let shown = view === "Archiv" ? all.filter((e) => e.archive) : view === "Vše" ? live : live.filter((e) => e.type === view);
    if (fCat !== "Vše") shown = shown.filter((e) => e.category === fCat);
    if (q.trim()) shown = shown.filter(sourceSearchFilter(q));
    if (offlineOnly) shown = shown.filter((e) => isEntryPinned(e.id, entryFileIds(e)));
    const ratings = sourceRatings(shown, sortBy, ratingFilter);
    const ratingLabel = e => ratings.label(e, lang());
    if (ratingFilter) shown = shown.filter(ratings.matches);
    const progBase = shown;
    if (fProg !== "Vše") shown = shown.filter((e) => e.progress === fProg);
    const sorters = {
      score: (a, b) => (+(b.score || -1)) - (+(a.score || -1)),
      dateDesc: (a, b) => (b.dateFinished || "").localeCompare(a.dateFinished || ""),
      name: (a, b) => (a.title || "").localeCompare(b.title || "", "cs"),
      cat: (a, b) => (a.category || "").localeCompare(b.category || "") || (+(b.score || -1)) - (+(a.score || -1)),
    };
    // A catalogue ranking is numeric throughout, even for starred titles.
    if (ratings.compare) shown = [...shown].sort(ratings.compare);
    else {
      if (sortBy !== "manual") shown = [...shown].sort(sorters[sortBy] || sorters.score);
      shown = [...shown.filter((e) => e.star), ...shown.filter((e) => !e.star)];
    }
    const counts = { "Vše": live.length, "Archiv": all.length - live.length };
    C_TYPES.forEach((x) => { counts[x] = live.filter((e) => e.type === x).length; });
    const progCounts = {};
    C_PROGRESS.forEach((p) => { progCounts[p] = progBase.filter((e) => e.progress === p).length; });

    const addNew = () => {
      const v = newTitle.trim();
      if (!v) return;
      const id = uid();
      st.addEntry("content", { id, title: v, author: "", score: "", type: newType, progress: "Ready to start", category: "", dateFinished: "", text: "", icon: null });
      setNewTitle(""); setAdding(false); setSel(id);
    };

    if (full) {
      return (
        <>
          <button onClick={() => {setFull(null);setStudy(false);}} style={{ minHeight:44, background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13, padding: "0 0 16px", display: "inline-flex", alignItems: "center", gap: 6 }}><FamilyIcon id="back" size={12} label={L("Zpět","Back")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("Prameny", "Sources")}</button>
          <ContentDetail showCovers={showCovers} id={full} wide study={study} onStudy={()=>{setStudy(true);tmToTop();}} onClose={() => setFull(null)} />
        </>
      );
    }

    const cols = "minmax(200px, 1fr) 118px 112px 42px 128px";
    const noDragC = sortBy !== "manual" || filters.length > 0;
    const moveProgress = (ids, status) => {
      const changes = sourceProgressChanges(all, ids, status);
      exitSelectC();
      if (!changes.length) return;
      changes.forEach(change => writeProgress(st, change, change.patch));
      setUndoBarC({
        text: (changes.length > 1 ? changes.length + " → " : L("Posunuto na ", "Moved to ")) + C_PROG_LABEL(status),
        fn: () => {
          const current = new Map(latestSources.current.map(e => [e.id, e]));
          for (const change of changes) {
            const patch = undoSourceProgress(current.get(change.id), change);
            if (patch) writeProgress(st, change, patch);
          }
        },
      });
    };
    holdStateC.current = { selecting, sel: selIds, sortManual: !noDragC };
    holdActC.current = {
      label: (id) => { const e = all.find((x) => x.id === id); return (e && e.title) || L("Titul", "Title"); },
      paint: (id, add) => setSelIds((xs) => add ? (xs.includes(id) ? xs : [...xs, id]) : xs.filter((x) => x !== id)),
      enter: (id) => { setSelecting(true); setSelIds([id]); },
      reorder: (dragId, overId) => st.reorderEntry("content", dragId, overId),
      // v Pramenech dlaždice nesou stav · pustit knihu na „Čtu" je celá věta
      dropTab: moveProgress,
    };
    const selectAllC = () => setSelIds(shown.map((e) => e.id));
    const bulkProgC = (status) => moveProgress(selIds, status);
    // Žánr, archiv a koš patří jen vlastním pramenům. Sdílené se z výběru
    // tiše vynechají — mazat cizí zadání není klientova věc.
    const vlastniIds = () => selIds.filter((id) => { const e = all.find((x) => x.id === id); return e && e.origin !== SOURCE_ORIGIN.COACH; });
    const bulkCatC = (cat) => {
      const ids = vlastniIds();
      const before = ids.map((id) => { const e = savedSources.find((x) => x.id === id); return e ? { id, category: e.category } : null; }).filter(Boolean);
      before.forEach((b) => st.updateEntry("content", b.id, { category: cat }));
      exitSelectC();
      setUndoBarC({ text: ids.length + " → " + C_CAT_LABEL(cat), fn: () => before.forEach((b) => st.updateEntry("content", b.id, { category: b.category })) });
    };
    const bulkArchC = (on) => {
      const ids = vlastniIds();
      const before = ids.map((id) => { const e = all.find((x) => x.id === id); return e ? { id, archive: !!e.archive } : null; }).filter(Boolean);
      before.forEach((b) => st.updateEntry("content", b.id, { archive: on }));
      exitSelectC();
      setUndoBarC({ text: ids.length + " · " + (on ? L("do archivu", "archived") : L("z archivu", "unarchived")), fn: () => before.forEach((b) => st.updateEntry("content", b.id, { archive: b.archive })) });
    };
    const bulkTrashC = () => {
      const ids = vlastniIds();
      st.removeEntries("content", ids);
      exitSelectC();
      setUndoBarC({ text: L("Přesunuto do koše · ", "Moved to trash · ") + ids.length, fn: () => st.restoreEntries("content", ids) });
    };
    const returnCount = all.filter(entry => entry.revisit).length;
    const navStyle = (on = false) => ({
      display:"inline-flex",alignItems:"center",justifyContent:"center",gap:4,minHeight:44,padding:"0 2px",cursor:"pointer",
      background:"transparent",border:0,borderBottom:"2px solid " + (on ? t.accentInk || t.accent : "transparent"),
      fontFamily:"var(--tm-font-body)",fontSize:"clamp(13px,3.55vw,15px)",color:on ? t.accentInk || t.accent : t.textSec
    });
    // titul v jiném zobrazení · obálka je tvář, jinak glyf typu
    const previewText = e => e.origin === SOURCE_ORIGIN.COACH ? (e.note || e.why || "") : e.text;
    const cItem = (e, plain) => {
      const rating = ratingLabel(e);
      return {
        id: e.id,
        title: e.title || L("Bez názvu", "Untitled"),
        date: rating || (e.score ? e.score + "/10" : ""),
        thumbnail: (vw === "cards" || vw === "seznam") && <span style={{width:36,height:42,display:"block",flexShrink:0,overflow:"hidden",borderRadius:5}}>
          <SourceCover src={showCovers ? imgSrc(e.icon) : null} entry={e} theme={t} glyph={glyfTypu(e.type)} variant="row" />
        </span>,
        preview: vw === "cards" ? [e.author, plain].filter(Boolean).join(" · ") : "",
        star: !!e.star,
        meta: vw === "cards" && <>
          <Tag status={e.progress} label={C_PROG_LABEL(e.progress, e.type)} color={C_PROG_COLOR[e.progress] || "default"} />
          {e.category ? <Tag label={C_CAT_LABEL(e.category)} color="default" /> : null}
          {e.origin === SOURCE_ORIGIN.COACH ? <OriginBadge s={e} /> : null}
        </>,
        metaGal: vw === "gal" && <>
          <span style={{display:"inline-flex",color:t.textSec}}>{React.createElement(glyfTypu(e.type),{size:14})}</span>
          <Tag status={e.progress} label={C_PROG_LABEL(e.progress, e.type)} color={C_PROG_COLOR[e.progress] || "default"} />
          {e.origin === SOURCE_ORIGIN.COACH ? <OriginBadge s={e} /> : null}
          {rating ? <RatingCaption text={rating} /> : e.score !== "" && e.score != null && <span style={{marginLeft:"auto",whiteSpace:"nowrap",fontFamily:"var(--tm-font-display)",fontSize:15,color:t.textSec}}>{e.score}<small style={{fontSize:10}}> /10</small></span>}
        </>,
        face: vw === "gal" && {
          noDivider: true,
          cover: <SourceCover src={showCovers ? imgSrc(e.icon) : null} entry={e} theme={t} glyph={glyfTypu(e.type)} />,
        },
      };
    };

    return (
      <>
        <PageTitle icon={<span style={{ color: t.sand, display: "inline-flex" }}><TmIcPrameny size={38} /></span>} pageKey="prameny" kicker={L("Co si nést dál", "What to carry forward")}
          right={<HdrIcon on={qOpen || !!q} title={L("Hledat v pramenech", "Search the sources")} onClick={() => qOpen ? closeSearch() : setQOpen(true)}><TmIcLupa size={17} /></HdrIcon>}>{L("Prameny", "Sources")}</PageTitle>

        {qOpen && <HdrSearch value={q} onChange={setQ} onClose={closeSearch} placeholder={L("Hledat v pramenech…", "Search the sources…")} />}

        {pane !== "library" && <nav aria-label={L("Prameny","Sources")} style={{display:"flex",alignItems:"center",gap:6,justifyContent:"space-between",flexWrap:"wrap",marginBottom:8}}>
          <button type="button" onClick={() => switchPane("library")} style={navStyle()}><FamilyIcon id="back" size={15}/>{L("Tituly","Titles")}</button>
          <button type="button" aria-pressed={pane === "revisit"} onClick={() => switchPane("revisit")} style={navStyle(pane === "revisit")}>
            <FamilyIcon id="flag" size={15}/>{L("K návratu","Revisit")}{returnCount > 0 && <span style={{opacity:.8,fontSize:12}}>{returnCount}</span>}
          </button>
          <button type="button" aria-pressed={pane === "overview"} onClick={() => switchPane("overview")} style={navStyle(pane === "overview")}>
            <FamilyIcon id="trend" size={16}/>{L("Přehled","Overview")}
          </button>
        </nav>}
        {pane !== "library" ? <SourceOverview entries={all} pane={pane} filters={overview} onFilter={setOverview} query={q}
          clearSearch={closeSearch} onOpen={setSel} onStudy={id => openFull(id,true)} theme={t} L={L} typeLabel={C_TYPE_LABEL}
          glyph={glyfTypu} imgSrc={imgSrc} showCovers={showCovers}/> : <>
        <div data-guide="prameny.filters" className="tm-tabsrow" style={{ borderBottom: `1px solid ${t.border}`, marginBottom: 3 }}>
          <div className="tm-typerow" style={{ display: "flex", gap: 2, alignItems: "center", flex: 1, minWidth: 0 }}>
            {/* prázdné typy mlčí · záložka se ukáže, až když má co nést */}
            {TABS.filter((v) => v === "Vše" || v === view || (counts[v] || 0) > 0).map((v) => (
              <button key={v} onClick={() => setView(v)} style={{ background: "transparent", border: "none", cursor: "pointer", padding: "8px 10px 9px", fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.08em", fontSize: 12, color: view === v ? t.accent : t.textMuted, borderBottom: view === v ? `2px solid ${t.accent}` : "2px solid transparent", marginBottom: -1, flexShrink: 0 }}>
                {C_TYPES.includes(v) ? C_TYPE_LABEL(v) : LV(v)}<span style={{ marginLeft: 5, opacity: 0.6, fontSize: 12 }}>{counts[v] || 0}</span>
              </button>
            ))}
          </div>
          <div className="tm-tabsctrl">
            <ViewCycle value={vw} onChange={setVw} extraView={shelfView} />
            <HdrIcon on={fOpen || sortBy !== "manual" || fProg !== "Vše" || fCat !== "Vše" || offlineOnly || !!ratingFilter} title={L("Filtry, řazení a nastavení", "Filters, sorting and settings")} onClick={() => {setMoreOpen(false); setFOpen((x) => !x);}}><TmIcFiltr /></HdrIcon>
          </div>
        </div>

        <div data-source-status="" style={{ display:"flex", gap:4, alignItems:"center", margin:"0 0 7px", containerType:"inline-size" }}
          onKeyDown={dismissMore}>
          <style>{`
            [data-source-status] [data-cstat] { padding: 5px 11px; gap:5px; letter-spacing:.06em; white-space:nowrap; }
            @container (max-width: 380px) { [data-source-status] [data-cstat] { padding-inline:6px; gap:3px; letter-spacing:.02em; } }
            @container (max-width: 333px) { [data-source-status] [data-cstat] { padding-inline:5px; } [data-source-count] { display:none; } }
            @container (max-width: 280px) { [data-source-status] [data-cstat] { padding-inline:3px; font-size:11px; letter-spacing:0; } }
          `}</style>
          <div style={{ display:"flex", gap:4, overflowX:"auto", scrollbarWidth:"none", alignItems:"center", minWidth:0 }}>
            {C_PROGRESS.map(p => (
              <button type="button" key={p} data-cstat={p} aria-pressed={fProg === p} onClick={() => setFProg(fProg === p ? "Vše" : p)}
                title={L("Filtr · sem se dá i přetáhnout", "Filter · you can also drag here")}
                style={{ display:"inline-flex", alignItems:"center", background:fProg === p ? hexA(t.accent, .14) : "transparent",
                  border:`1px solid ${fProg === p ? t.accent : t.borderSoft}`, cursor:"pointer", borderRadius:999, minHeight:34,
                  fontFamily:"var(--tm-font-tag)", textTransform:"uppercase", fontSize:"clamp(11px,3.55cqw,12px)", color:fProg === p ? t.accent : t.textSec, flexShrink:0 }}>
                {C_PROG_LABEL(p)}<span data-source-count="" style={{ opacity:.72 }}>{progCounts[p] || 0}</span>
              </button>
            ))}
          </div>
          {!selecting && !adding && <div style={{display:"flex", marginLeft:"auto", flexShrink:0, gap:1}}>
            <button type="button" data-guide="prameny.library" aria-label={L("Nový titul","New title")} title={L("Nový titul","New title")}
              onClick={() => {setMoreOpen(false);setFOpen(false);setNewType(C_TYPES.includes(view) ? view : "Book");setAdding(true);}}
              style={{...navStyle(),width:36,color:t.accentInk || t.accent}}><FamilyIcon id="add" size={20}/></button>
            <button type="button" ref={moreButton} aria-label={L("Další možnosti pramenů","More source options")} title={L("K návratu a přehled","Revisit and overview")}
              aria-expanded={moreOpen} aria-controls={moreOpen ? menuId : undefined}
              onClick={()=>{setFOpen(false);setMoreOpen(x=>!x);}} style={{...navStyle(moreOpen),width:36}}>
              <FamilyIcon id="more" size={20}/>
            </button>
          </div>}
        </div>
        {moreOpen && !selecting && !adding && <nav id={menuId} aria-label={L("Prameny","Sources")}
          onKeyDown={dismissMore}
          style={{display:"flex",justifyContent:"flex-end",alignItems:"center",gap:22,margin:"-6px 0 10px"}}>
          <button type="button" onClick={()=>switchPane("revisit")} style={navStyle()}>
            <FamilyIcon id="flag" size={16}/>{L("K návratu","Revisit")}{returnCount > 0 && <span style={{opacity:.8,fontSize:12}}>{returnCount}</span>}
          </button>
          <button type="button" onClick={()=>switchPane("overview")} style={navStyle()}>
            <FamilyIcon id="trend" size={16}/>{L("Přehled","Overview")}
          </button>
        </nav>}

        {!fOpen && (ratingOrder || ratingSummary) && <div style={{display:"flex", gap:6, flexWrap:"wrap", marginBottom:8}}>
          {ratingOrder && <button type="button" aria-label={L("Zrušit řazení","Clear sorting") + " " + ratingOrder} style={{...navStyle(true),minHeight:32,border:0}}
            onClick={()=>setSortBy("manual")}>{ratingOrder}<FamilyIcon id="close" size={13}/></button>}
          {ratingSummary && <button type="button" aria-label={L("Zrušit filtr","Clear filter") + " " + ratingSummary} style={{...navStyle(true),minHeight:32,border:0}}
            onClick={()=>setRatingFilter(null)}>{ratingSummary}<FamilyIcon id="close" size={13}/></button>}
        </div>}
        {fOpen && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: "2px 2px 0", margin: "0 0 14px" }}>
            <HdrLbl>{L("Řazení", "Sorting")}</HdrLbl>
            {[{ v: "manual", label: L("vlastní pořadí", "custom order") }, { v: "score", label: L("moje skóre", "my score") }, { v: "dateDesc", label: L("nejnovější", "newest") }, { v: "cat", label: L("žánr", "genre") }, { v: "name", label: "A–Z" }].map((so) => (
              <FiltrPill key={so.v} on={sortBy === so.v} onClick={() => setSortBy(so.v)}>{so.label}</FiltrPill>
            ))}
            {ratingSites.map(site => (
              <FiltrPill key={site} on={ratingSite === site} aria-pressed={ratingSite === site}
                onClick={()=>setSortBy(sortBy === site ? site + "Asc" : site)}>
                {ratingSite === site ? ratingOrder : sites[site].name}
              </FiltrPill>
            ))}
            <HdrLbl>{L("Filtr podle hodnocení","Filter by rating")}</HdrLbl>
            <Select small label={L("Zdroj hodnocení","Rating source")} value={ratingFilter?.site || ""}
              onChange={site=>setRatingFilter(site ? {site,min:0} : null)}
              options={[{v:"",label:L("Bez omezení","Any rating")}, ...ratingSites.map(site=>({v:site,label:sites[site].name}))]}/>
            {ratingFilter && <Select small label={L("Minimální hodnocení","Minimum rating")} value={ratingFilter.min}
              onChange={min=>setRatingFilter({...ratingFilter,min})}
              options={[{v:0,label:L("S hodnocením","Rated only")}, ...Array.from({length:20},(_,i)=>{
                const min = (20-i)*sites[ratingFilter.site].scale/20;
                return {v:min,label:"≥ " + ratingText(ratingFilter.site,min,lang())};
              })]}/>}
            {(ratingSite || ratingFilter) && <span style={{width:"100%",color:t.textSec,fontFamily:"var(--tm-font-body)",fontSize:13}}>
              {L("Hodnocení doplníš v detailu titulu.", "Add ratings in the title details.")}
              {ratingSite && L(" Dalším klepnutím na název katalogu obrátíš pořadí.", " Tap the catalogue name again to reverse the order.")}
            </span>}
            <HdrLbl>{L("Filtr", "Filter")}</HdrLbl>
            {catOpts.length > 0 && <Select ghost value={fCat} onChange={setFCat} style={{ width: "auto" }} options={[{ v: "Vše", label: L("žánr: vše", "genre: all") }, ...catOpts.map((c) => ({ v: c, label: C_CAT_LABEL(c) }))]} />}
            <FiltrPill on={offlineOnly} onClick={() => setOfflineOnly((x) => !x)}><span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor", display: "inline-block", marginRight: 5 }} />offline</FiltrPill>
            <FiltrPill on={view === "Archiv"} onClick={() => setView(view === "Archiv" ? "Vše" : "Archiv")}>{LV("Archiv")} {counts["Archiv"] || 0}</FiltrPill>
            <HdrLbl>{L("Nastavení", "Settings")}</HdrLbl>
            <FiltrPill aria-pressed={showCovers} onClick={()=>st.setPageMeta("prameny",{showCovers: !showCovers})}>{showCovers ? L("Skrýt obálky","Hide covers") : L("Ukázat obálky","Show covers")}</FiltrPill>
            <FiltrPill on={selecting} onClick={() => selecting ? exitSelectC() : setSelecting(true)}>{selecting ? L("Zrušit výběr", "Cancel selection") : L("☑ Vybrat", "☑ Select")}</FiltrPill>
            {RecentEntries && !selecting && <RecentEntries items={live} kind="content" onOpen={setSel} inFilters />}
          </div>
        )}

        {adding && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", background: t.callout, border: `1px solid ${t.border}`, borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <input autoFocus value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addNew(); }} placeholder={L("Název titulu…", "Title name…")} style={{ ...fieldStyle(t), flex: 1, minWidth: 180 }} />
            <Select value={newType} onChange={setNewType} style={{ maxWidth: 130, width: 130 }} options={C_TYPES.map((x) => ({ v: x, label: C_TYPE_LABEL(x) }))} />
            <button onClick={addNew} style={{ background: t.accent, color: t.onAccent, border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{L("Přidat", "Add")}</button>
            <button onClick={() => setAdding(false)} style={{ background: "transparent", color: t.textSec, border: `1px solid ${t.border}`, borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{L("Zrušit", "Cancel")}</button>
          </div>
        )}

        <div ref={listRefC} className="tm-scroll tm-dnolist" style={{ marginTop: 6, maxHeight: "min(620px, calc(62 * var(--tm-vh)))", overflowY: "auto", border: `1px solid ${holdingC ? t.accent : t.borderSoft}`, borderRadius: 20, padding: "4px 10px 10px", transition: "border-color .15s ease" }}>
          <div>
            {vw === "rows" && shown.map((e, i) => (
              <ContentRow rating={ratingLabel(e)} showCovers={showCovers} key={e.id} e={e} cols={cols} last={i === shown.length - 1} onOpen={setSel} noDrag={noDragC} selecting={selecting} selected={selIds.includes(e.id)} onToggleSel={toggleSelC} holdManaged />
            ))}
            {vw === shelfView.k && shown.length > 0 && (
              <SourceShelf entries={shown} ratingLabel={ratingLabel} showCovers={showCovers} selecting={selecting} selectedIds={selIds} onOpen={setSel} onSelect={toggleSelC} />
            )}
            {vw !== "rows" && vw !== shelfView.k && shown.length > 0 && (
              <RoomView view={vw} items={previewItems(shown, vw, cItem, previewText)} selecting={selecting} selIds={selIds} onToggleSel={toggleSelC} onOpen={setSel} />
            )}
            {shown.length === 0 && filters.length > 0 && (
              <div style={{ textAlign: "center", padding: "24px 14px" }}>
                <p role="status">{L("Žádný odpovídající pramen", "No matching sources")} · {filters.join(" · ")}</p>
                <button type="button" style={{...fieldStyle(t), width:"auto", minHeight:44, cursor:"pointer"}} onClick={clearFilters}>{L("Zrušit filtry", "Clear filters")}</button>
              </div>
            )}
            {shown.length === 0 && !filters.length && all.length > 0 && (
              <button type="button" style={{...fieldStyle(t), minHeight:44, cursor:"pointer"}} onClick={()=>setView("Archiv")}>{L("Otevřít archiv", "Open archive")} · {counts["Archiv"]}</button>
            )}
            {shown.length === 0 && !filters.length && !all.length && (
              <div style={{ textAlign: "center", padding: "30px 14px 26px", animation: "tmsettle .4s ease-out" }}>
                <TmArtKapka size={130} color={t.sand} />
                <Prazdno kind="prvni"
                  fakt={L("Zatím žádný pramen.", "No sources yet.")}
                  pozvani={L("Knihy, filmy, podcasty a tvoje poznámky.", "Books, films, podcasts and your notes.")}
                  uvolneni={L("Ulož, co tě čeká nebo co už znáš. Poznamenej si, co si z toho odnášíš.", "Save what you plan to explore or already know. Note what you want to take from it.")} />
              </div>
            )}
          </div>
        </div>

        {sirotci.length > 0 && (
          <div style={{ marginTop: 12, border: `1px solid ${t.borderSoft}`, borderRadius: 12, padding: "12px 14px", background: t.callout }}>
            <div style={{ fontFamily: "var(--tm-font-tag)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: 12, color: t.sage, marginBottom: 6 }}>{L("Tvoje poznámky k odebraným pramenům", "Your notes on sources no longer shared")}</div>
            <div style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.textSec, lineHeight: 1.6, marginBottom: 8 }}>{L("Kryštof tyhle prameny přestal sdílet. Tvoje poznámky k nim zůstaly u tebe.", "Kryštof stopped sharing these. What you wrote about them stayed yours.")}</div>
            {sirotci.map((o) => (
              <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: `1px solid ${t.borderSoft}` }}>
                <span style={{ flex: 1, minWidth: 0, fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tmPlain(o.note || o.carry || "").slice(0, 90) || L("(bez textu)", "(no text)")}</span>
                <button onClick={() => st.keepOrphanNote(o.id)} style={{ background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: 999, minHeight: 34, padding: "5px 13px", cursor: "pointer", color: t.sand, fontFamily: "var(--tm-font-body)", fontSize: 12, flexShrink: 0 }}>{L("Nechat si to", "Keep it")}</button>
              </div>
            ))}
          </div>
        )}

        {selecting && (
          <div className="tm-selbar" style={{ position: "sticky", bottom: 16, display: "flex", alignItems: "center", gap: 8, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 12, padding: "10px 14px", boxShadow: "0 10px 30px rgba(0,0,0,0.3)", zIndex: 50, flexWrap: "wrap", marginTop: 10 }}>
            <span style={{ fontFamily: "var(--tm-font-body)", fontSize: 13, color: t.heading }}>{selIds.length} {L("vybráno", "selected")}</span>
            <button onClick={() => selIds.length === shown.length ? setSelIds([]) : selectAllC()} style={{ background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: 999, minHeight: 32, padding: "4px 12px", cursor: "pointer", color: t.textSec, fontFamily: "var(--tm-font-body)", fontSize: 12 }}>{selIds.length === shown.length && shown.length > 0 ? L("Zrušit vše", "Clear all") : L("Vybrat vše", "Select all")}</button>
            <span style={{ flex: 1 }} />
            {selIds.length > 0 && <Select small value="" onChange={bulkProgC} placeholder={L("Stav…", "Status…")} style={{ maxWidth: 130, width: 130 }} options={C_PROGRESS.map((p) => ({ v: p, label: C_PROG_LABEL(p) }))} />}
            {selIds.length > 0 && catOpts.length > 0 && <Select small value="" onChange={bulkCatC} placeholder={L("Žánr…", "Genre…")} style={{ maxWidth: 130, width: 130 }} options={catOpts.map((c) => ({ v: c, label: C_CAT_LABEL(c) }))} />}
            {ExportBtn && selIds.length > 0 && <ExportBtn label={L("Sdílet", "Share")} pocet={selIds.length} jmeno={L("prameny-vyber", "sources-selection")} docs={() => sourcesOf(st).filter((e) => selIds.includes(e.id)).map(tmDocPramene)} />}
            {selIds.length > 0 && <button onClick={() => bulkArchC(view !== "Archiv")} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 8, minHeight: 32, padding: "6px 14px", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{view === "Archiv" ? L("Z archivu", "Unarchive") : L("Do archivu", "Archive")}</button>}
            {selIds.length > 0 && <button onClick={() => st.ask(L(`Přesunout ${selIds.length} titulů do koše?`, `Move ${selIds.length} titles to trash?`), bulkTrashC)} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 8, minHeight: 32, padding: "6px 14px", cursor: "pointer", color: t.textMuted, fontFamily: "var(--tm-font-body)", fontSize: 13 }}>{L("Do koše", "To trash")}</button>}
            <button onClick={exitSelectC} title={L("Zrušit výběr", "Cancel selection")} style={{ background: "transparent", border: "none", cursor: "pointer", color: t.textMuted, fontSize: 15, width: 30, height: 32 }}><FamilyIcon id="close" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
          </div>
        )}
        </>}
        {!selecting && <UndoBar bar={undoBarC} onClose={() => setUndoBarC(null)} />}

        {sel && (
          <CenterSheet center title={((sourcesOf(st).find((x) => x.id === sel) || {}).title) || L("Titul", "Title")} onClose={() => setSel(null)}>
            <ContentDetail key={sel} showCovers={showCovers} id={sel} showDate={pane === "overview" && !all.find(e => e.id === sel)?.dateFinished} onStudy={()=>openFull(sel,true)} onClose={() => setSel(null)} onExpand={() => openFull(sel,false)} />
          </CenterSheet>
        )}
      </>
    );
  }

  return { OriginBadge, ContentDetail, ContentRow, PageContent };
}
