import React, { useMemo, useState } from "react";
import { changeEntryRefs, entryRefKey, findLandscapeEntries, landscapeEntries,
  landscapeEntryRooms, openLandscapeEntry } from "../product/landscapeEntries.js";

export function createLandscapeEntries({ useT, useStore, L, fmtCZ, fieldStyle }) {
  function EntryList({ st, name, week, go, rooms }) {
    const { t } = useT();
    const [picker,setPicker] = useState(false);
    const [query,setQuery] = useState("");
    const [filter,setFilter] = useState("");
    const [limit,setLimit] = useState(6);
    const [linkedLimit,setLinkedLimit] = useState(6);
    const { linked, choices, suggestions } = useMemo(() => landscapeEntries(st,name,week),[st,name,week]);
    const options = [
      rooms.journal && ["denik",L("Deník","Journal")],
      rooms.notebook && ["zapisnik",L("Zápisník","Notebook")],
      rooms.allDay && ["praxe",L("Kalendář","Calendar")],
    ].filter(Boolean);
    const scope = options.some(([key]) => key === filter) ? filter : "";
    const matches = picker ? findLandscapeEntries(choices,query,scope) : [];
    const reset = () => { setPicker(false); setQuery(""); setFilter(""); setLimit(6); };
    const update = (row,link) => {
      st.setAreaMeta(name, current => ({entryRefs:changeEntryRefs(current.entryRefs,row,link)}));
      if (link) {
        setLinkedLimit(Math.max(linked.length+1,6));
        reset();
      }
    };
    const action = { display:"inline-flex",alignItems:"center",justifyContent:"center",minHeight:44,
      background:"transparent",border:0,cursor:"pointer",color:t.accentInk || t.accent,padding:"4px 0",font:"inherit" };
    const rowStyle = { display:"flex",alignItems:"center",gap:12,borderBottom:"1px solid "+t.borderSoft,padding:"4px 0" };
    const field = { ...fieldStyle(t),minHeight:44,minWidth:0,width:"100%",boxSizing:"border-box",fontSize:16,color:t.text,background:t.card };
    const renderRow = (row,linkedRow) => {
      const room = row.kind === "journal" ? L("Deník","Journal") : row.kind === "notebook" ? L("Zápisník","Notebook")
        : row.kind === "allDay" ? L("Celý den","All day") : L("Plán","Plan");
      const title = row.unavailable ? L("Zápis není dostupný","Entry unavailable") : row.title || L("Bez názvu","Untitled");
      const meta = [room,row.date && fmtCZ(row.date),row.time].filter(Boolean).join(" · ");
      const label = linkedRow ? L("Odpojit","Unlink") : L("Propojit","Link");
      return <div key={entryRefKey(row)} style={rowStyle}>
        <button type="button" disabled={row.unavailable} onClick={()=>openLandscapeEntry(st,go,row)}
          style={{...action,color:t.text,display:"block",textAlign:"left",flex:1,minWidth:0,overflowWrap:"anywhere",
            cursor:row.unavailable ? "default" : "pointer"}}>
          <span style={{display:"block",fontSize:12,color:t.textSec}}>{meta}</span>
          <span style={{fontSize:15}}>{title}{!row.unavailable && " ›"}</span>
        </button>
        <button type="button" aria-label={label+" · "+meta+" · "+title}
          style={{...action,fontSize:13}} onClick={()=>update(row,!linkedRow)}>{label}</button>
      </div>;
    };
    return <div style={{fontFamily:"var(--tm-font-body)",fontSize:14,lineHeight:1.55,overflowWrap:"anywhere"}}>
      {linked.slice(0,linkedLimit).map(row=>renderRow(row,true))}
      {linked.length>linkedLimit && <button type="button" style={action} onClick={()=>setLinkedLimit(linkedLimit+6)}>
        {L("Další propojené zápisy","More linked entries")}</button>}
      {!picker && suggestions.length>0 && <>
        <p style={{margin:"12px 0 0",fontSize:13,color:t.textSec}}>{L("Ze Zápisníku v tomto týdnu","From the Notebook this week")}</p>
        {suggestions.map(row=>renderRow(row,false))}
      </>}
      {!picker && (choices.length ? <button type="button" style={{...action,display:"flex"}} onClick={()=>setPicker(true)}>
        {L("Vybrat zápis nebo událost","Choose an entry or event")}</button>
        : !linked.length && <p style={{margin:"0 0 8px",color:t.textSec}}>{L("Zatím tu není co propojit.","Nothing to link yet.")}</p>)}
      {picker && <>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
          <span>{L("Propojit s krajinou","Link to landscape")}</span>
          <button type="button" style={action} onClick={reset}>{L("Zrušit","Cancel")}</button>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
          {options.length>1 && <select aria-label={L("Zdroj zápisu","Entry source")} value={scope}
            onChange={e=>{setFilter(e.target.value); setLimit(6);}} style={{...field,flex:"1 0 110px"}}>
            <option value="">{L("Vše","All")}</option>
            {options.map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select>}
          <input type="search" value={query} aria-label={L("Hledat zápisy a události","Search entries and events")}
            onChange={e=>{setQuery(e.target.value); setLimit(6);}} placeholder={L("Hledat…","Search…")} style={{...field,flex:"2 0 140px"}}/>
        </div>
        {matches.slice(0,limit).map(row=>renderRow(row,false))}
        {matches.length===0 && <p role="status">{L("Nic tu neodpovídá výběru.","No matches.")}</p>}
        {matches.length>limit && <button type="button" style={action} onClick={()=>setLimit(limit+6)}>{L("Zobrazit další","Show more")}</button>}
      </>}
    </div>;
  }

  return function LandscapeEntries({ name, week, go }) {
    const { t } = useT();
    const st = useStore();
    const [open,setOpen] = useState(false);
    const rooms = landscapeEntryRooms(st);
    if (!Object.values(rooms).some(Boolean) || typeof go !== "function" ||
        typeof st.setAreaMeta !== "function" || typeof st.setOpenTarget !== "function") return null;
    return <details data-landscape-entries="" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary style={{fontFamily:"var(--tm-font-tag)",fontSize:12,letterSpacing:".1em",textTransform:"uppercase",
        color:t.sage,minHeight:44,alignContent:"center",cursor:"pointer"}}>{L("Související zápisy","Related entries")}</summary>
      {open && <EntryList key={name+week} st={st} name={name} week={week} go={go} rooms={rooms}/>}
    </details>;
  };
}
