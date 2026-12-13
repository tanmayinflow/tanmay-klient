import React, { useState } from "react";
import { PRACTICE_GROUP_MIN, practiceInsights } from "../product/practiceInsights.js";

export function PracticeInsights({ rows, end, onPick, t, L }) {
  const [offset, setOffset] = useState(0);
  const items = practiceInsights(rows, end);
  const index = offset % (items.length || 1);
  const item = items[index];
  const ink = t.accentInk || t.accent;
  const muted = { fontSize: 13, lineHeight: 1.5, color: t.textSec };
  const flex = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 5 };
  const button = {
    font: "inherit", padding: "4px 0", border: 0, background: "transparent",
    minHeight: 44, minWidth: 44, cursor: "pointer", color: ink,
  };
  const heading = L("Souvislosti", "Connections");
  const nav = direction => <button type="button" style={{ ...button, fontSize: 24 }}
    aria-label={direction < 0 ? L("Předchozí souvislost", "Previous comparison") : L("Další souvislost", "Next comparison")}
    onClick={() => setOffset(n => (n + items.length + direction) % items.length)}>
    {direction < 0 ? "‹" : "›"}
  </button>;
  return <section data-practice-insights="" aria-label={heading} style={{
    color: t.text, fontFamily: "var(--tm-font-body)", overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums",
  }}>
    <div style={{ ...flex, flexWrap: "wrap" }}>
      <div style={{ ...muted, color: ink }}>{heading} · {L("30 dní", "30 days")}</div>
      {items.length > 1 && <div style={{ ...flex, ...muted }}>
        {nav(-1)}<span>{index + 1}/{items.length}</span>{nav(1)}
      </div>}
    </div>
    {!item ? <div style={{ ...muted, marginTop: 6 }}>
      {L(`Srovnání se zobrazí, až bude v každé skupině alespoň ${PRACTICE_GROUP_MIN} dní s oběma údaji.`,
        `Comparisons appear when both groups have at least ${PRACTICE_GROUP_MIN} days with both readings.`)}
    </div> : <Comparison key={end + item.source + item.outcome}
      {...{item, onPick, t, L, ink, muted, flex, button}}/>}
  </section>;
}

function Comparison({ item, onPick, t, L, ink, muted, flex, button }) {
  const { source, outcome, lag, median, pairs, groups } = item;
  const locale = L("cs-CZ", "en-GB");
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const avg = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" });
  const dateLabel = iso => fmt.format(new Date(iso + "T12:00:00Z"));
  const count = n => L(n + " dní", n + " days");
  const metric = {
    energy: L("Energie", "Energy"), sleep: L("Spánek", "Sleep"), mood: L("Nálada", "Mood"),
  }[outcome];
  const title = {
    sleep: outcome === "energy" ? L("Spánek a energie", "Sleep and energy") : L("Spánek a nálada", "Sleep and mood"),
    meditation: L("Meditace a nálada", "Meditation and mood"),
    training: L("Trénink a energie další den", "Training and next-day energy"),
    screens: L("Čas bez obrazovek a následující noc", "Screen-free time and the following night"),
    well: L("Potenciál dne a energie", "Daily potential and energy"),
    deferral: L("Vědomé odložení a energie", "Deliberate deferral and energy"),
  }[source];
  const xUnit = source === "sleep" ? " h" : "";
  const yUnit = outcome === "sleep" ? " h" : " / 5";
  const split = num.format(median) + xUnit;
  const labels = median != null
    ? [L("Pod ", "Below ") + split, split + L(" a víc", " or more")]
    : source === "deferral"
      ? [L("Vše provedeno", "All done"), L("Něco odloženo", "Some deferred")]
      : [L("Provedeno", "Done"), L("Vědomě odloženo", "Set aside")];
  const note = median != null
    ? (source === "sleep" ? L("Hranicí je medián délky spánku.", "Split at your median sleep duration.")
      : L("Hranicí je medián potenciálu dne.", "Split at your median daily potential."))
    : source === "deferral"
      ? L("Jen dny s označenými všemi návyky.", "Only days with all habits marked.")
      : L("Jen označená provedení a vědomá odložení.", "Explicit completions and deferrals only.");
  const pick = (date, label) => <button type="button"
    style={{ ...button, textAlign: "left", flex: 1, fontSize: 13, color: t.text }}
    aria-label={L("Otevřít den ", "Open day ") + date + " · " + label}
    onClick={() => onPick(date)}>
    <span style={{color: ink}}>{dateLabel(date)}</span> · {label}
  </button>;
  return <>
    <div aria-live="polite" aria-atomic="true">
      <div style={{fontFamily: "var(--tm-font-display)", fontSize: 20, lineHeight: 1.35, margin: "5px 0 12px"}}>{title}</div>
      <div style={{display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 12}}>
        {groups.map((group, i) => <div key={i} style={{display:"flex",flexDirection:"column"}}>
          <div style={{...muted,flex:1}}>{labels[i]}</div>
          <div style={{fontFamily: "var(--tm-font-display)", fontSize: 23, lineHeight: 1.45}}>
            {avg.format(group.mean)}{yUnit}
          </div>
          <div style={muted}>{metric} · {count(group.count)}</div>
        </div>)}
      </div>
    </div>
    <details style={{marginTop: 3}}>
      <summary style={{...muted, cursor: "pointer", color: ink, minHeight: 44, padding: "12px 0"}}>
        {L("Porovnané dny", "Compared days")} · {pairs.length}
      </summary>
      <div style={{...muted,marginBottom:8}}>
        {note} {L("Průměry popisují tvoje zápisy. Příčinu z nich určit nelze.",
          "Averages describe your entries. They cannot establish a cause.")}
      </div>
      {pairs.map(pair => {
        const x = median != null ? num.format(pair.x) + xUnit : labels[pair.x === 1 ? 0 : 1];
        const y = metric + " " + num.format(pair.y) + yUnit;
        return <div key={pair.date} style={{...flex, borderTop:"1px solid "+t.borderSoft}}>
          {lag ? <>{pick(pair.from,x)}<span aria-hidden="true" style={muted}>→</span>{pick(pair.date,y)}</>
            : pick(pair.date, x + " · " + y)}
        </div>;
      })}
    </details>
  </>;
}
