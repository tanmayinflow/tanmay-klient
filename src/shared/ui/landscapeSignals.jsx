import React, { useState } from "react";
import { canShowLandscapeBookings, landscapeSignals, openLandscapeSignal } from "../product/landscapeSignals.js";
import { HABIT_DEFAULTS } from "../product/practice.js";
import { areaReviewWeek } from "../product/areaReviews.js";

const labels = {
  sleep:["Spánek","Sleep"], energy:["Energie","Energy"], mood:["Nálada","Mood"],
  trenink:["Dokončené tréninky","Completed workouts"], mobilita:["Záznamy mobility","Mobility sessions"],
  lessons:["Uskutečněné lekce","Completed appointments"],
  income:["Zapsané příjmy","Recorded income"], expenses:["Zapsané výdaje","Recorded expenses"],
  liquid:["Po ruce","On hand"], commitments:["Měsíční závazky","Monthly commitments"],
};
const rowStyle = {display:"flex",alignItems:"center",justifyContent:"space-between",
  width:"100%",minHeight:44,gap:12,font:"inherit",background:"transparent",border:0,
  padding:"8px 0",textAlign:"start",lineHeight:1.4,cursor:"pointer",overflowWrap:"anywhere"};
const text = value=>typeof value==="string" ? value.trim() : "";

export function createLandscapeSignals(deps) {
  const {useStore,useT,L,role,todayISO,tmWbOf,useLandscapeBookings,financeTaxDefaults} = deps;

  function List({st,name,week,today,go,bookings}) {
    const {t}=useT();
    const [active,setActive]=useState(null);
    const rows=landscapeSignals({name,week,today,st,role,tmWbOf,bookings,financeTaxDefaults});
    if (!rows.length) return null;
    const locale=L("cs-CZ","en-GB");
    const number=(n,digits=1)=>n.toLocaleString(locale,{maximumFractionDigits:digits});
    const money=n=>number(n,2)+L(" Kč"," CZK");
    const mean=(key,n)=>{
      if (key!=="sleep") return number(n)+"/5";
      const mins=Math.round(n*60);
      return Math.floor(mins/60)+" h"+(mins%60 ? " "+(mins%60)+" min" : "");
    };
    const dateLabel=(iso,year=false)=>new Date(iso+"T12:00:00").toLocaleDateString(locale,
      {day:"numeric",month:"short",...(year ? {year:"numeric"} : {weekday:"short"})});
    const label=row=>{
      const habit=HABIT_DEFAULTS[row.habit];
      return habit ? L(habit.cz,habit.en) : L(...labels[row.id]);
    };
    const summary=row=>{
      if (row.mean!==undefined) return L("průměr ","mean ")+mean(row.id,row.mean)+" · "+row.items.length+"×";
      if (row.total!==undefined) return money(row.total);
      if (row.habit===undefined) return row.items.length+"×";
      return [row.done ? row.done+L("× provedeno","× done") : "",
        row.deferred ? row.deferred+L("× odloženo","× deferred") : ""].filter(Boolean).join(" · ");
    };
    const itemText=(row,item)=>{
      if (row.habit!==undefined) return item.value===1 ? L("Provedeno","Done") : L("Vědomě odloženo","Consciously deferred");
      if (row.mean!==undefined) return mean(row.id,item.value);
      if (row.total!==undefined) return money(item.value);
      if (row.id==="lessons") return L("Otevřít termín","Open appointment");
      return L(text(item.cz),text(item.en)) || text(item.cz) || text(item.en) || L("Otevřít trénink","Open workout");
    };
    const ink=t.accentInk || t.accent;
    return <section data-landscape-signals={week} style={{fontFamily:"var(--tm-font-body)",fontSize:14,margin:"18px 0"}}>
      <h4 style={{fontSize:12,fontFamily:"var(--tm-font-tag)",letterSpacing:".1em",textTransform:"uppercase",fontWeight:400,color:t.textSec,margin:"0 0 4px"}}>
        {L("Ze záznamů","From your records")}
      </h4>
      {rows.map(row=>{
        const open=active===row.id && !row.plan;
        const recorded=row.plan && row.items[0].date;
        const visit=item=>openLandscapeSignal(st,go,role,row,item);
        return <div key={row.id} style={{borderBottom:"1px solid "+t.borderSoft}}>
          <button type="button" aria-expanded={row.plan ? undefined : open}
            onClick={()=>row.plan ? visit(row.items[0]) : setActive(open ? null : row.id)}
            style={{...rowStyle,color:t.text}}>
            <span style={{flex:"1 1 43%"}}>{label(row)}
              {row.plan && <small style={{display:"block",fontSize:12,color:t.textSec}}>
                {recorded ? dateLabel(recorded,true) : L("Aktuálně","Current")}
              </small>}
            </span>
            <span style={{flex:"1 1 49%",textAlign:"end",fontVariantNumeric:"tabular-nums"}}>{summary(row)}</span>
            <span aria-hidden="true" style={{color:ink,fontSize:18}}>{row.plan ? "›" : open ? "−" : "+"}</span>
          </button>
          {open && <div style={{padding:"0 4px 6px 10px"}}>
            {row.items.map((item,i)=><button type="button" key={item.id || item.date}
              onClick={()=>visit(item)} style={{...rowStyle,color:ink,fontSize:13}}>
              <span style={{flexShrink:0}}>{dateLabel(item.date)}
                {(row.items[i-1]?.date===item.date || row.items[i+1]?.date===item.date) &&
                  " ("+(i+1-row.items.findIndex(x=>x.date===item.date))+")"}</span>
              <span style={{textAlign:"end"}}>{itemText(row,item)} ›</span>
            </button>)}
          </div>}
        </div>;
      })}
    </section>;
  }

  // The main app supplies an owner-only projection of completed ids and dates.
  // Mount it only on an accessible Business page, never on a client page.
  function Business(props) {
    const bookings=useLandscapeBookings(props.week);
    return <List {...props} bookings={bookings}/>;
  }
  return function LandscapeSignals({name,week,go}) {
    const st=useStore(), today=todayISO();
    if (!week || week>today || areaReviewWeek(week)!==week || !st.setOpenTarget || typeof go!=="function") return null;
    const View=name==="Business" && useLandscapeBookings && canShowLandscapeBookings(st,role) ? Business : List;
    return <View key={name+week} {...{st,name,week,today,go}}/>;
  };
}
