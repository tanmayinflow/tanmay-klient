import "./sourceAudioPlayer.css";
import React, { useCallback, useEffect, useRef, useState } from "react";

function clock(seconds) {
  const n = Math.max(0, Math.floor(seconds || 0));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .slice(n >= 3600 ? 0 : 1).map((v, i) => i ? String(v).padStart(2, "0") : v).join(":");
}
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Playback is also available in private mode. */ }
}
function validPosition(n) { return Number.isFinite(n) && n >= 0; }

export function SourceAudioPlayer({ attachment, namespace, src, L }) {
  const audio = useRef(null);
  const ready = useRef(false);
  const savedAt = useRef(0);
  const key = "tm-source-audio-v1:" + namespace + ":" + attachment.id;
  const [marks, setMarks] = useState(() => {
    const value = read(key + ":chapters", []);
    return Array.isArray(value) ? value : [];
  });
  const [native, setNative] = useState([]);
  const [at, setAt] = useState(0);
  const [duration, setDuration] = useState(0);
  const [label, setLabel] = useState("");
  const [rate, setRate] = useState(() => {
    const value = read(key + ":rate", 1);
    return [0.75,1,1.25,1.5,2].includes(value) ? value : 1;
  });
  const chapters = [...(Array.isArray(attachment.chapters) ? attachment.chapters : []), ...native, ...marks]
    .filter(c => c && validPosition(c.start) && (!duration || c.start < duration))
    .sort((a,b) => a.start - b.start)
    .filter((c,i,all) => !i || Math.abs(c.start - all[i-1].start) > 0.1);
  const current = chapters.findLastIndex(c => c.start <= at + 0.1);
  const storeTime = useCallback(() => {
    const el = audio.current;
    if (ready.current && el && validPosition(el.currentTime)) save(key, el.ended ? 0 : el.currentTime);
  }, [key]);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const updateTracks = () => {
      const cues = [];
      for (const track of Array.from(el.textTracks || [])) {
        if (track.kind !== "chapters") continue;
        if (track.mode === "disabled") track.mode = "hidden";
        for (const cue of Array.from(track.cues || [])) cues.push({start:cue.startTime,title:cue.text});
      }
      setNative(cues);
    };
    el.textTracks?.addEventListener("addtrack", updateTracks);
    el.addEventListener("loadeddata", updateTracks);
    window.addEventListener("pagehide", storeTime);
    return () => {
      if (ready.current && validPosition(el.currentTime)) save(key, el.ended ? 0 : el.currentTime);
      ready.current = false;
      el.textTracks?.removeEventListener("addtrack", updateTracks);
      el.removeEventListener("loadeddata", updateTracks);
      window.removeEventListener("pagehide", storeTime);
    };
  }, [key, src, storeTime]);
  const seek = sec => {
    if (!duration || !audio.current) return;
    const next = Math.max(0, Math.min(sec, duration));
    audio.current.currentTime = next;
    setAt(next);
    storeTime();
  };
  const add = () => {
    const start = Math.floor(audio.current?.currentTime || 0);
    if (chapters.some(c => Math.abs(c.start - start) < 1)) return;
    const next = [...marks, {start,title:label.trim() || L("Kapitola", "Chapter") + " " + (chapters.length + 1)}];
    save(key + ":chapters",next);
    setMarks(next); setLabel("");
  };
  return <div className="tm-source-audio">
    <audio ref={audio} controls preload="metadata" src={src} aria-label={attachment.name}
      onLoadedMetadata={ev => {
        const el = ev.currentTarget;
        const position = read(key,0);
        if (validPosition(position) && position > 0 && position < el.duration) el.currentTime = position;
        el.playbackRate = rate; ready.current = true;
        setDuration(Number.isFinite(el.duration) ? el.duration : 0); setAt(el.currentTime);
      }}
      onDurationChange={ev => {if (Number.isFinite(ev.currentTarget.duration)) setDuration(ev.currentTarget.duration);}}
      onPause={storeTime} onSeeked={storeTime} onEnded={() => save(key,0)}
      onTimeUpdate={ev => {
        setAt(ev.currentTarget.currentTime);
        if (Date.now() - savedAt.current > 2000) { storeTime(); savedAt.current = Date.now(); }
      }} />
    <div className="tm-source-audio-tools">
      <button type="button" disabled={!duration} onClick={()=>seek(at-15)}>−15 s</button>
      <button type="button" disabled={!duration} onClick={()=>seek(at+30)}>+30 s</button>
      <label>{L("Rychlost","Speed")} <select value={rate} onChange={ev=>{
        const speed=Number(ev.target.value); audio.current.playbackRate=speed; setRate(speed); save(key+":rate",speed);
      }}>{[0.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}</select></label>
    </div>
    <details><summary>{L("Kapitoly","Chapters")}{chapters.length ? " · "+chapters.length : ""}</summary>
      {chapters.length > 0 && <>
        <div className="tm-source-audio-tools">
          <button type="button" disabled={!duration || at <= 0} onClick={()=>seek(at > (chapters[current]?.start ?? 0)+3 ? chapters[current]?.start ?? 0 : chapters[current-1]?.start ?? 0)}>{L("Předchozí","Previous")}</button>
          <button type="button" disabled={!duration || !chapters[current+1]} onClick={()=>seek(chapters[current+1].start)}>{L("Další","Next")}</button>
        </div>
        <ol>{chapters.map((c,i)=><li key={c.start}><button type="button" disabled={!duration} aria-current={i===current ? "true" : undefined} onClick={()=>seek(c.start)}>{clock(c.start)} · {c.title || L("Kapitola","Chapter")+" "+(i+1)}</button></li>)}</ol>
      </>}
      <div className="tm-source-audio-tools">
        <input aria-label={L("Název kapitoly","Chapter title")} placeholder={L("Název kapitoly","Chapter title")} value={label} onChange={e=>setLabel(e.target.value)} maxLength={150}/>
        <button type="button" disabled={!duration || chapters.some(c=>Math.abs(c.start-Math.floor(at))<1)} onClick={add}>{L("Přidat v","Add at")} {clock(at)}</button>
      </div>
    </details>
  </div>;
}
