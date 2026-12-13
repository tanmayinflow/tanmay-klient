import React, { useRef, useState } from "react";
import { overviewPeriod, overviewRows, overviewWeek } from "../product/practiceOverview.js";
import { compassFocus } from "../product/areaReviews.js";
import { openPracticeJournal, practiceJournalLink } from "../product/practiceLinks.js";
import { shiftISO, practiceDayHeld, tmHabitStats } from "../product/practice.js";
import { PracticeInsights } from "./practiceInsights.jsx";
import { PracticeTrends } from "./practiceTrends.jsx";

const font = "var(--tm-font-display)";
const body = "var(--tm-font-body)";
const flex = {display:"flex",alignItems:"center",flexWrap:"wrap",gap:"4px 12px"};
const reset = {background:"transparent",border:0,cursor:"pointer",minHeight:44,minWidth:0,padding:0,font:"inherit",color:"inherit"};
const label = {fontFamily:"var(--tm-font-tag)",letterSpacing:".12em",textTransform:"uppercase",fontSize:12};
const measured = (v, key) => {
  if (typeof v!=="number" && (typeof v!=="string" || !v.trim())) return null;
  const n=Number(v);
  return Number.isFinite(n) && (key==="sleep" ? n>=0 && n<=24 : n>=1 && n<=5) ? n : null;
};
function questionText(questions,key,L) {
  const q=questions.find(item=>item.key===key);
  return q ? L(q.cz,q.en) : "";
}

function WeekGrid({period,today,stats,t,L,number,pick,formatDay,shortDays}) {
  const cells={display:"grid",alignItems:"center",gridTemplateRows:"43px 28px 26px 30px 26px 26px",gap:0};
  const ink=t.accentInk || t.accent;
  const columns=["sleep","energy","mood","well"];
  return <>
    <div role="group" aria-label={L("Vybrat den","Select a day")} style={{display:"grid",gridTemplateColumns:"clamp(54px,21%,84px) repeat(7,minmax(0,1fr))",fontSize:"clamp(11px,3vw,13px)",color:t.textSec}}>
      <div style={cells}>
        <span/><span>{L("Návyky","Habits")}</span><span>{L("Spánek","Sleep")}</span><span>{L("Energie","Energy")}</span>
        <span>{L("Nálada","Mood")}</span><span>{L("Potenciál","Potential")}</span>
      </div>
      {shortDays.map((name,i)=>{
        const date=shiftISO(period.start,i), row=stats.visible[i],selected=date===period.day;
        const disabled=date>today || !!row?.hidden;
        const value=row?.recorded ? row.day.c+"/"+row.day.n : "–";
        const scores=columns.map(k=>measured(row?.wb?.[k],k));
        const values=scores.map(n=>n==null?"–":number(n));
        const detail=[L("Návyky","Habits")+" "+value,L("Spánek","Sleep")+" "+values[0],L("Energie","Energy")+" "+values[1],L("Nálada","Mood")+" "+values[2],L("Potenciál","Potential")+" "+values[3]];
        return <button type="button" key={date} data-overview-day={date} aria-pressed={selected} disabled={disabled}
          aria-label={formatDay(date)+(disabled?"":", "+detail.join(", "))}
          onClick={()=>pick(date)} style={{...reset,...cells,background:selected?t.activeNav || t.card:"transparent",borderRadius:9,
            boxShadow:selected?"inset 0 0 0 1px "+ink:"none",color:disabled?t.textMuted:t.text,opacity:disabled ? .45 : 1,cursor:disabled?"default":"pointer",justifyItems:"center"}}>
          <span style={{color:selected?ink:t.textSec,fontSize:11,lineHeight:1.35}}>{name}<br/><span style={{fontWeight:500,fontSize:14}}>{Number(date.slice(8))}</span></span>
          <span style={{fontSize:value.length>4?10:"inherit",color:row?.recorded && row.day.c===row.day.n?t.success || ink:t.text}}>{disabled?"":value}</span>
          {values.map((v,j)=><span key={j} style={{display:"grid",justifyItems:"center",gap:2}}>
            {disabled?"":v}
            {j===1 && scores[j]!=null && <span aria-hidden="true" style={{display:"flex",gap:1}}>
              {[1,2,3,4,5].map(x=><span key={x} style={{width:3,height:4,borderRadius:1,background:x<=scores[j]?t.success || ink:t.border}}/>)}
            </span>}
          </span>)}
        </button>;
      })}
    </div>
    <div style={{fontSize:12,color:t.textSec,textAlign:"right",marginTop:8}}>
      {L("Spánek v hodinách · energie, nálada a potenciál 1–5","Hours of sleep · energy, mood and potential 1–5")}
    </div>
  </>;
}

function HabitBreakdown({stats,shortDays,period,pick,t,L,formatDay,HabitGlyph,hexA}) {
  const dayMarks=stats.visible.map(r=>new Map(r.habits.map(item=>[item.slot,item.value])));
  const ink=t.accentInk || t.accent;
  const green=t.success || t.sage || ink;
  const shade=(color,opacity)=>hexA ? hexA(color,opacity) : t.borderSoft;
  const square=value=><span aria-hidden="true" className="tm-cellpop" style={{
    display:"inline-flex",alignItems:"center",justifyContent:"center",width:17,height:17,borderRadius:4,flexShrink:0,
    background:value===1 ? green : value===2 ? shade(green,.24) : shade(t.text,.065),
  }}>{value===2 && <span style={{width:9,height:2,borderRadius:1,background:t.text}}/>}</span>;
  return <section data-habits-by-day="" style={{containerType:"inline-size",padding:"12px 0"}}>
    <style>{`
      [data-habits-by-day] .tm-habit-week {display:grid;align-items:center;grid-template-columns:minmax(0,1fr) repeat(7,clamp(24px,7cqi,36px)) 40px;font-size:12px}
      @container (max-width:310px) {
        [data-habits-by-day] .tm-habit-week {grid-template-columns:repeat(7,minmax(0,1fr)) 40px}
        [data-habits-by-day] .tm-habit-name {grid-column:1/-1}
      }
    `}</style>
    <div style={{fontFamily:font,fontSize:19,marginBottom:10}}>{L("Návyky po dnech","Habits by day")}</div>
    <div className="tm-habit-week" style={{color:t.textSec}}>
      <span className="tm-habit-name"/>
      {shortDays.map(d=><span key={d} style={{textAlign:"center",fontSize:11}}>{d}</span>)}
      <span style={{textAlign:"right",fontSize:11}}>{L("V kuse","Streak")}</span>
    </div>
    {stats.habits.map(h=>{
      const name=h.name || L("Dřívější návyk","Former habit")+" "+(h.slot+1);
      const totals=L("Provedeno ","Done ")+h.done+L(" · vědomě odloženo "," · deliberately deferred ")+h.deferred;
      return <div key={h.slot} className="tm-habit-week" style={{padding:"5px 0",borderTop:"1px solid "+t.borderSoft}}>
        <div className="tm-habit-name" style={{display:"flex",alignItems:"center",gap:6,paddingRight:4}}>
          {HabitGlyph && <HabitGlyph slot={h.slot} icon={h.icon} iconId={h.iconId} size={16}/>}
          <div style={{minWidth:0}}>
            <div style={{fontSize:13}}>{name}</div>
            <div style={{color:t.textSec,fontSize:12}} aria-label={totals} title={totals}>{h.done}×{h.deferred>0 && <span> · {h.deferred} {L("odloženo","deferred")}</span>}</div>
          </div>
        </div>
        {shortDays.map((d,i)=>{
          const v=dayMarks[i]?.get(h.slot);
          if(v==null) return <span key={d}/>;
          const date=shiftISO(period.start,i);
          const title=v===1?L("provedeno","done"):v===2?L("vědomě odloženo","deliberately deferred"):L("bez záznamu","no entry");
          return <button key={d} type="button" aria-label={name+" · "+formatDay(date)+" · "+title}
            aria-pressed={period.day===date} data-habit-mark={v} title={formatDay(date)+" · "+title}
            style={{...reset,display:"grid",placeItems:"center",width:"100%",borderRadius:5,background:period.day===date ? shade(t.text,.04) : "transparent"}}
            onClick={()=>pick(date,true)}>{square(v)}</button>;
        })}
        <span style={{fontSize:13,textAlign:"right",color:ink}}>{h.streak}</span>
      </div>;
    })}
    <div style={{...flex,color:t.textSec,fontSize:12,marginTop:8}}>
      {[1,2,0].map((v,i)=><span key={v} style={{display:"inline-flex",alignItems:"center",gap:5}}>
        {square(v)}{[L("Provedeno","Done"),L("Vědomě odloženo","Deferred"),L("Bez záznamu","No entry")][i]}
      </span>)}
    </div>
    <p style={{fontSize:12,color:t.textSec,margin:"8px 0 0"}}>
      {L("Den držíš, když každý návyk splníš nebo vědomě odložíš. Prázdné místo znamená den mimo plán.",
      "A day counts when every habit is done or deliberately deferred. A blank means the habit was not scheduled.")}
    </p>
  </section>;
}

function ReviewArchive({rows,questions,L,t,formatDay,pick}) {
  const [filter,setFilter]=useState("");
  const found=rows.filter(r=>r.answers.length);
  const keys=new Set(found.flatMap(r=>r.answers.map(a=>a.key)));
  const active=keys.has(filter)?filter:"";
  const list=found.filter(r=>!active || r.answers.some(a=>a.key===active));
  return <details data-practice-review-overview="">
    <summary style={{...reset,display:"list-item",padding:"12px 0",fontFamily:font,fontSize:18}}>
      {L("Ohlédnutí podle otázky","Reviews by question")}
      <span style={{fontFamily:body,color:t.textSec,fontSize:12}}> · {L("30 dní","30 days")}</span>
    </summary>
    {found.length===0 ? <p style={{fontSize:13,color:t.textSec}}>{L("Za toto období tu nejsou večerní odpovědi.","No evening answers in this period.")}</p>:<>
      <label style={{fontSize:13,color:t.textSec,display:"block"}}>
        {L("Otázka","Question")}
        <select value={active} onChange={e=>setFilter(e.target.value)}
          style={{display:"block",fontFamily:body,width:"100%",maxWidth:"100%",minWidth:0,margin:"5px 0 10px",padding:8,background:t.card,color:t.text,border:"1px solid "+t.border,borderRadius:8,fontSize:16,minHeight:44}}>
          <option value="">{L("Všechny otázky","All questions")}</option>
          {questions.filter(q=>keys.has(q.key) || ["uznani","odnest","next","smer","odvraceni"].includes(q.key)).map(q=>
            <option key={q.key} value={q.key} disabled={!keys.has(q.key)}>{L(q.cz,q.en)}</option>)}
        </select>
      </label>
      {active && <div style={{fontFamily:font,fontSize:18}}>{questionText(questions,active,L)}</div>}
      <div style={{fontSize:12,color:t.textSec,margin:"6px 0"}}>{L("Dny s odpovědí","Days with answers")} · {list.length}</div>
      {list.map(row=><div key={row.date} style={{borderTop:"1px solid "+t.borderSoft,paddingBottom:10}}>
        <button type="button" data-review-day={row.date} onClick={()=>pick(row.date,true)}
          style={{...reset,fontSize:13,color:t.accentInk||t.accent,width:"100%",textAlign:"left"}}>{formatDay(row.date)} ›</button>
        {row.answers.filter(answer=>!active || answer.key===active).map(a=><div key={a.key} style={{marginBottom:8}}>
          {!active && <div style={{color:t.textSec,fontSize:13}}>{questionText(questions,a.key,L)}</div>}
          <div style={{fontFamily:font,fontSize:17,fontStyle:"italic",lineHeight:1.5,whiteSpace:"pre-wrap"}}>{a.text}</div>
        </div>)}
      </div>)}
    </>}
  </details>;
}

// Inspection is local to the sheet. No record is created until the person
// actually edits a day in Practice or writes in their journal.
export function PracticeOverviewContent(props) {
  const {st,t,L,HabitGlyph,hexA,stats,questions,seals,plain,wbOf,wbDates,go,onDay}=props;
  const {end:today,dny}=stats;
  const [selected,setSelected]=useState(null);
  const marker=useRef(null);
  const since=st.coll?.praxeStart;
  const initial=st.selDate && (!since || st.selDate>=since) ? st.selDate : today;
  const period=overviewPeriod(selected && (!since || selected>=since) ? selected : initial,today);
  const {day,start,sunday,end}=period;
  const definitions=st.habitDefs();
  const rows=overviewRows(st,end,definitions,questions,wbOf,plain);
  const week=overviewWeek(dny,rows,period,today);
  const current=week.visible.find(r=>r.date===day);
  const shortDays=L(["Po","Út","St","Čt","Pá","So","Ne"],["Mo","Tu","We","Th","Fr","Sa","Su"]);
  const locale=L("cs-CZ","en-GB");
  const decimal=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  const number=n=>decimal.format(n);
  const dateLabel=(iso,options)=>new Intl.DateTimeFormat(locale,options).format(new Date(iso+"T12:00:00"));
  const formatDay=iso=>dateLabel(iso,{weekday:"short",day:"numeric",month:"numeric",year:"numeric"});
  const brief=iso=>dateLabel(iso,{day:"numeric",month:"numeric",...(iso.slice(0,4)!==today.slice(0,4)?{year:"numeric"}:{})});
  const pick=(date,reveal=false)=>{
    if (!date || date>today || (since && date<since)) return;
    setSelected(date);
    if(reveal && typeof requestAnimationFrame==="function") requestAnimationFrame(()=>{
      marker.current?.scrollIntoView?.({block:"start"});
      marker.current?.focus?.({preventScroll:true});
    });
  };
  const hasPrevious=[...Object.keys(st.edits || {}),...wbDates(st),dny[0]?.d, ...(st.coll?.journal || []).map(x=>x.date)]
    .some(date=>date && date<start && (!since || date>=since));
  const move=direction=>{
    const d=shiftISO(day,direction*7);
    pick(d>today ? today : since && d<since ? since : d);
  };
  const ink=t.accentInk || t.accent;
  const muted={fontSize:13,color:t.textSec,lineHeight:1.55};
  const link={...reset,textAlign:"left",color:ink,fontSize:14};
  const dividing={borderTop:"1px solid "+t.borderSoft};
  const large={fontFamily:font,fontSize:32,color:ink,lineHeight:1.2};
  const wb=current?.wb;
  const marked=seals.filter(s=>wb?.[s.k]===true);
  const deferred=current?.habits.filter(h=>h.value===2) || [];
  // The live count belongs to today, even when inspecting another week.
  const count=stats.perfectStreak ?? tmHabitStats(dny,[],today).perfectStreak;
  const now=st.getDay(today);
  const held=practiceDayHeld(now);
  const yesterday=shiftISO(today,-1);
  const previous=(!since || yesterday>=since) ? st.getDay(yesterday) : null;
  const gap=previous?.n>0 && !practiceDayHeld(previous) && (dny.length>0 || previous.c>0);
  const runText=L(count===1?"den":count>=2&&count<=4?"dny":"dní",count===1?"day":"days");
  const theme=String(wb?.theme || "").trim();
  const answers=current?.answers || [];
  const focus=st.caps?.compass!==false && st.compassAvailable!==false && st.listAreas ?
    compassFocus(st.coll,day,st.listAreas()) : null;
  const canJournal=practiceJournalLink(st,day,today);
  const isEmpty=!current?.recorded && !answers.length && !theme && !marked.length &&
    !["sleep","energy","mood","well"].some(key=>measured(wb?.[key],key)!=null);
  const answer=a=><div key={a.key} style={{marginTop:8}}>
    <div style={muted}>{questionText(questions,a.key,L)}</div>
    <div style={{fontFamily:font,fontStyle:"italic",fontSize:18,lineHeight:1.5,whiteSpace:"pre-wrap"}}>{a.text}</div>
  </div>;
  const primary=answers.find(a=>a.key==="odnest") || answers[0];
  return <section data-practice-overview="" style={{minWidth:0,maxWidth:560,margin:"0 auto",fontFamily:body,color:t.text,fontSize:14,fontVariantNumeric:"tabular-nums",overflowWrap:"anywhere"}}>
    <div ref={marker} tabIndex={-1} style={{scrollMarginTop:56}}>
      <div data-current-hold="" style={{padding:"5px 0 12px",borderBottom:"1px solid "+t.borderSoft}}>
        <div style={{...flex,justifyContent:"space-between"}}>
          <span style={{...large,fontSize:26}}>{count} {runText} {L("v kuse","in a row")}</span>
          <button type="button" onClick={()=>pick(today)} style={{...link,fontSize:15}}>
            {L("Dnes","Today")}{now.n>0 && " · "+now.c+"/"+now.n} ›
          </button>
        </div>
        {count>0 ? <div style={muted}>
          {held ? L("Den držen.","The day held.") : L("Do včerejška. Dnešek máš ještě otevřený.","Through yesterday. Today is still open.")}
          {count>1 && <span> · {brief(shiftISO(today,(held?1:0)-count))} – {brief(held?today:yesterday)}</span>}
        </div> : gap ?
          <button type="button" style={{...link,...muted}} onClick={()=>pick(yesterday)}>
            {L("Včera","Yesterday")} ({brief(yesterday)}) · {previous.c ? previous.c+"/"+previous.n+" "+L("splněno","kept") : L("bez záznamu návyků","no habits recorded")} ›
          </button> :
          <div style={muted}>{L("Den držíš, když každý návyk splníš nebo vědomě odložíš.","A day counts when every habit is done or deliberately deferred.")}</div>}
      </div>
      <div style={{display:"grid",alignItems:"center",gridTemplateColumns:"44px minmax(0,1fr) 44px",textAlign:"center"}}>
        <button type="button" aria-label={L("Předchozí týden","Previous week")} disabled={!hasPrevious}
          onClick={()=>move(-1)} style={{...reset,color:ink,fontSize:24,opacity:hasPrevious?1:.3}}>‹</button>
        <span aria-live="polite" style={{fontFamily:font,fontSize:18}}>{brief(start)} – {brief(sunday)}</span>
        <button type="button" aria-label={L("Následující týden","Next week")} disabled={end===today}
          onClick={()=>move(1)} style={{...reset,color:ink,fontSize:24,opacity:end===today ? .3 : 1}}>›</button>
      </div>
      {day!==today && <div style={{textAlign:"center"}}><button type="button" style={link} onClick={()=>pick(today)}>{L("Zpět na dnešek","Back to today")}</button></div>}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",margin:"8px 0",gap:10}}>
        <div><div style={large}>{week.perfect}/{week.possible}</div><div style={muted}>{L("Udržené dny","Days held")}</div></div>
        <div>
          <div style={large}>{week.days?week.avg+" %":"—"}</div><div style={muted}>{L("Splněno v zapsaných dnech","Kept on recorded days")}</div>
        </div>
      </div>
      <div style={{...muted,...flex,marginBottom:14}}>
        <span>{L("Dny se záznamem návyků","Habit days")} {week.days}/{week.possible}</span>
      </div>
      <div style={{...dividing,paddingTop:12}}><WeekGrid {...{period,today,stats:week,t,L,number,pick,formatDay,shortDays}}/></div>
    </div>
    <section aria-live="polite" data-overview-selected={day} style={{margin:"14px 0 6px"}}>
      <div style={{...flex,justifyContent:"space-between"}}>
        <span style={{...label,color:ink}}>{formatDay(day)}</span>
        {day!==today && practiceDayHeld(current?.day) && <span style={{fontFamily:font,fontStyle:"italic",fontSize:17,color:ink}}>{L("Den držen.","The day held.")}</span>}
      </div>
      {theme && <div style={{fontFamily:font,fontSize:21,margin:"4px 0",whiteSpace:"pre-wrap"}}>{theme}</div>}
      {current?.recorded && <div style={{margin:"6px 0",fontSize:14,lineHeight:1.55}}>
        {current.day.c}/{current.day.n} · {L("provedeno","done")} {current.day.c-deferred.length} · {L("vědomě odloženo","deferred")} {deferred.length}
        {deferred.length>0 && <div style={muted}>{deferred.map(h=>h.name || "#"+(h.slot+1)).join(" · ")}</div>}
      </div>}
      {marked.length>0 && <div style={{...flex,...muted,margin:"5px 0"}}>{marked.map(({k,cz,en,Ic})=>
        <span key={k} style={{display:"inline-flex",alignItems:"center",gap:5}}>{Ic && <Ic size={15}/>}{L(cz,en)}</span>)}</div>}
      {isEmpty && <div style={muted}>{L("Pro tento den tu nejsou údaje do přehledu.","No overview data for this day.")}</div>}
      {primary && answer(primary)}
      {answers.length>1 && <details key={day}>
        <summary style={{...link,display:"list-item",padding:"12px 0"}}>{L("Další odpovědi","More answers")} · {answers.length-1}</summary>
        {answers.filter(a=>a!==primary).map(answer)}
      </details>}
      <div style={flex}>
        <button type="button" data-open-practice="den" style={link} onClick={()=>onDay(day,"den")}>{L("Otevřít den","Open day")} ›</button>
        <button type="button" data-open-practice="vecer" style={link} onClick={()=>onDay(day,"vecer")}>{L("Ohlédnutí","Evening review")} ›</button>
        {canJournal && <button type="button" style={link} onClick={()=>openPracticeJournal(st,go,day,today)}>{L("Deník","Journal")} ›</button>}
      </div>
    </section>
    {focus && <button type="button" data-open-landscape="" style={{...link,...dividing,width:"100%",padding:"10px 0",lineHeight:1.55,overflowWrap:"anywhere"}}
      onClick={()=>{st.setOpenTarget({kind:"area",id:focus.area,week:start});go("kompas");}}>
      {L("Kompas","Compass")} · {focus.area} ›{focus.step && <span style={{...muted,display:"block",whiteSpace:"pre-wrap"}}>{focus.step}</span>}
    </button>}
    {week.habits.length>0 && <div style={dividing}><HabitBreakdown {...{HabitGlyph,hexA,stats:week,shortDays,period,pick,t,L,formatDay}}/></div>}
    <div style={{...dividing,padding:"14px 0 8px"}}>
      <div style={{...muted,marginBottom:8}}>{L("Období končí","Period ending")} {brief(end)}</div>
      <PracticeInsights rows={rows.slice(-31)} end={end} onPick={date=>pick(date,true)} t={t} L={L}/>
    </div>
    <PracticeTrends rows={rows} end={end} onPick={date=>pick(date,true)} t={t} L={L}/>
    <div style={{...dividing,minWidth:0}}><ReviewArchive {...{rows:rows.slice(-30),questions,L,t,formatDay,pick}}/></div>
    <div style={dividing}><button type="button" style={link} onClick={()=>go("atomic")}>{L("Atomic Habits · výpisek","Atomic Habits · notes")} ›</button></div>
  </section>;
}
