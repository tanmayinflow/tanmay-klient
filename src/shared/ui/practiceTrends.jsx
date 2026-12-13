import React, { useState } from "react";
import { practiceTrends } from "../product/practiceTrends.js";

// Each lane uses the same horizontal axis. A single cursor follows the date
// across all measurements. Gaps and isolated points remain visible.
function TrendLane({ series, selected, ink, t }) {
  const { values, runs, max } = series;
  const step = 360 / values.length;
  const x = i => (i + .5) * step;
  const y = v => 40 - 36 * v / max;
  return <svg viewBox="0 0 360 44" preserveAspectRatio="none" aria-hidden="true"
    style={{ display:"block", width:"100%", height:44 }}>
    <path d="M0 4H360 M0 40H360" stroke={t.borderSoft} fill="none" />
    {!runs ? values.map((v,i)=>v===null ? null :
      <rect key={i} x={i*step + 1} y={y(v)} width={step-2} height={40-y(v)}
        fill={ink} opacity={i===selected ? 1 : .65} rx={1} />)
      : runs.map(run=>run.length===1
        ? <circle key={run[0][0]} cx={x(run[0][0])} cy={y(run[0][1])} r={2.2} fill={ink}/>
        : <polyline key={run[0][0]} points={run.map(([i,v])=>x(i)+","+y(v)).join(" ")}
            fill="none" stroke={ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />)}
    <line x1={x(selected)} x2={x(selected)} y1="0" y2="44" stroke={t.text} opacity={.55} />
    {values[selected]!==null && <circle cx={x(selected)} cy={y(values[selected])} r={3.1} fill={t.text} />}
  </svg>;
}

export function PracticeTrends({ rows, t, L, end, onPick }) {
  const [period, setPeriod] = useState(30);
  const [picked, setPicked] = useState(null);
  const { days, series, seals, reviews } = practiceTrends(rows, end, period);
  const ink = t.accentInk || t.accent || t.text;
  const dateIndex = days.findIndex(row=>row.date===picked);
  const first = Math.max(0, days.findIndex(row=>!row.hidden));
  const selected = dateIndex<first ? period-1 : dateIndex;
  const current = days[selected].date;
  const locale = L("cs-CZ","en-GB");
  const number = new Intl.NumberFormat(locale,{ maximumFractionDigits:1 });
  const date = new Intl.DateTimeFormat(locale,{ day:"numeric",month:"numeric",year:"numeric",timeZone:"UTC" });
  const format = iso=>date.format(new Date(iso+"T12:00:00Z"));
  const names = {
    habits:L("Návyky","Habits"), sleep:L("Spánek","Sleep"), energy:L("Energie","Energy"),
    mood:L("Nálada","Mood"), well:L("Potenciál","Potential"),
  };
  const value = (key,n)=>n===null ? "—" : key==="habits" ? Math.round(n)+" %"
    : number.format(n)+(key==="sleep" ? " h" : "/5");
  const active = Object.entries(series).filter(([,s])=>s.count);
  const controls = { display:"flex", gap:"4px 12px", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap" };
  const quiet = { fontSize:12, color:t.textSec };
  const button = { background:"transparent", color:ink, border:0, minHeight:44, font:"inherit", cursor:"pointer", padding:0 };
  const columns = { display:"grid", gridTemplateColumns:"minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr)", gap:5, alignItems:"baseline" };
  const inspect = e => {
    // Keyboard activation opens the displayed day. The slider lets keyboard
    // and screen reader users inspect each individual day before opening it.
    if (!e.detail) { onPick(current); return; }
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width) {
      const i = Math.floor((e.clientX-box.left)*period/box.width);
      setPicked(days[Math.max(first,Math.min(period-1,i))].date);
    }
  };
  const changePeriod = n => {
    if (selected < period-n) setPicked(null);
    setPeriod(n);
  };
  return <details data-practice-trends="" style={{ borderTop:"1px solid "+t.borderSoft, color:t.text,
    fontFamily:"var(--tm-font-body)", fontSize:13, fontVariantNumeric:"tabular-nums", overflowWrap:"anywhere" }}>
    <summary style={{ cursor:"pointer", fontFamily:"var(--tm-font-display)", fontSize:19, padding:"12px 0" }}>
      {L("Vývoj v čase","Over time")}
    </summary>
    <div style={{ ...controls, justifyContent:"flex-start", marginBottom:6 }}>
      {[30,90].map(n=><button type="button" key={n} aria-pressed={period===n} onClick={()=>changePeriod(n)}
        style={{ ...button, padding:"4px 14px", borderRadius:10, border:"1px solid "+(period===n ? ink : t.borderSoft),
          background:period===n ? t.activeNav : "transparent", color:period===n ? ink : t.textSec }}>
        {n}{L(" dní"," days")}
      </button>)}
    </div>
    <div style={{ ...controls, ...quiet }}><span>{format(days[0].date)} – {format(end)}</span>
      <span>{L("Ohlédnutí","Reviews")} {reviews}/{period}</span></div>
    {active.length ? <>
      <div style={{ ...columns, ...quiet, marginTop:14 }}>
        <span>{L("Dny se záznamem","Days logged")}</span>
        <span style={{textAlign:"right"}}>{L("Období","Period")}</span>
        <span style={{textAlign:"right"}}>{L("Vybraný den","Chosen day")}</span>
      </div>
      {active.map(([key,s])=><div key={key} style={{ marginTop:10 }}>
        <div style={columns}>
          <span>{names[key]} <span style={quiet}>{s.count}/{period}</span></span>
          <span style={{textAlign:"right"}}>{value(key,s.average)}</span>
          <span style={{textAlign:"right",color:ink}}>{value(key,s.values[selected])}</span>
        </div>
        <button type="button" style={{ ...button, display:"block", width:"100%" }} onClick={inspect}
          aria-label={names[key]+" · "+format(current)+" · "+value(key,s.values[selected])+" · "+L("Otevřít den","Open day")}>
          <TrendLane series={s} selected={selected} t={t} ink={ink}/>
        </button>
      </div>)}
      <input type="range" min={first} max={period-1} step="1" value={selected}
        aria-label={L("Procházet dny","Browse days")} aria-valuetext={format(current)}
        style={{display:"block", width:"100%", margin:0, height:44, accentColor:ink}}
        onChange={e=>setPicked(days[Math.max(first,Number(e.target.value))].date)} />
      <button type="button" style={{...button,...controls,width:"100%"}} onClick={()=>onPick(current)}>
        <span aria-live="polite">{format(current)}</span><span>{L("Otevřít den ›","Open day ›")}</span>
      </button>
      <p style={{ ...quiet, lineHeight:1.55, margin:"4px 0 12px" }}>
        {L("U návyků vidíš podíl splněných, u těla průměr. Mezery označují chybějící údaje.",
          "Habits show the share kept. Body readings show averages. Gaps mark missing data.")}
      </p>
    </> : <p style={quiet}>{L("V tomto období nemáš zapsané návyky ani měření těla.","No habits or body readings logged for this period.")}</p>}
    {Object.values(seals).some(Boolean) && <div style={{ ...controls, ...quiet, marginBottom:14 }}>
      <span>{L("Přijímám","I accept")} {seals.grat}</span><span>{L("Probouzím","I awaken")} {seals.bodhi}</span>
      <span>{L("Konám","I act")} {seals.wild}</span>
    </div>}
  </details>;
}
