import React, { useState } from 'react';
import { guideSteps, setSeconds, completeGuidedSet, GUIDE_PREPARATION_SEC, guidedWorkElapsed } from '../../training/guide.js';

// Shared visual/session flow; adapters supply the role-safe exercise catalog,
// existing clock engine and write only the current person's actual session.
export function createTrainingGuideUI(deps) {
  const { useT, useStore, L, TL, TV, FONT_BODY, FONT_TAG, FONT_DISPLAY,
    hexA, tvQuiet, FamilyIcon, TrainingSourceText, TExArt, TvField,
    tmCompile, useTmEngine, useWakeLock, tmAudio,
    exerciseRow, exercisePolicy, GuideMedia, allowsAddedWeight, TvLocoSide, TvLocoLegacy, blockName, isCzech, landingRecording, TvLandingNotice, TvLandingSet } = deps;
  const tvCz = isCzech;
  const tvFmtA = (mt, a) => TV.fmtActual(mt, a, tvCz());
  const tvFmtP = (mt, p) => TV.fmtPlanned(mt, p, tvCz());

// „3 × 8–10 · 60 kg" · jeden řádek, ze kterého je jasné, co dnes čeká.
function tvPlanText(block) {
  const sets = block.sets || [];
  const work = sets.filter((s) => TV.isWorkingSet(s));
  const warm = sets.filter((s) => s.type === "warmup");
  // Příprava nemá pracovní série, ale předpis má: „1 × 60 s", ne „bez plánu".
  const prep = !work.length ? sets.filter((s) => s.type === "technique") : [];
  const texts = (work.length ? work : prep).map((s) => tvPlanShort(block.measurementType, s.planned) || "—");
  const same = texts.length && texts.every((x) => x === texts[0]);
  const main = !texts.length ? L("bez plánu", "no plan") : same ? `${texts.length} × ${texts[0]}` : texts.join(" · ");
  return { main, warm: warm.length, work: work.length, prep: prep.length > 0 };
}

// Krátký zápis cíle bez úvodního „×": „10", „8–10 · 60 kg", „40 s", „+10 kg × 8".
// `fmtPlanned` píše „60 kg × 8" nebo „10×" — pro řádek „3 × …" to musí být holé.
function tvPlanShort(mt, p) {
  if (!p) return "";
  const cz = tvCz();
  const reps = p.targetRepsMin != null && p.targetRepsMax != null && p.targetRepsMin !== p.targetRepsMax
    ? p.targetRepsMin + "–" + p.targetRepsMax
    : p.targetReps != null ? String(p.targetReps) : p.targetRepsMin != null ? String(p.targetRepsMin) : "";
  const w = p.targetWeight != null && Number.isFinite(Number(p.targetWeight)) ? Number(p.targetWeight) : null;
  const dur = p.targetDurationSec != null ? TV.fmtDuration(p.targetDurationSec, cz) : "";
  const dist = p.targetDistanceM != null ? TV.fmtDistance(p.targetDistanceM, cz) : "";
  switch (mt) {
    case "WEIGHT_REPS": return [reps, w != null ? TV.fmtWeight(w, cz) : ""].filter(Boolean).join(" · ");
    case "ADDED_WEIGHT_REPS": return [reps, w != null ? "+" + TV.fmtWeight(w, cz) : ""].filter(Boolean).join(" · ");
    case "ASSISTED_REPS": return [reps, p.targetAssistance != null ? "−" + TV.fmtWeight(p.targetAssistance, cz) : ""].filter(Boolean).join(" · ");
    case "DURATION": return dur;
    case "WEIGHT_DURATION": return [dur || dist, w != null ? TV.fmtWeight(w, cz) : ""].filter(Boolean).join(" · ");
    case "DISTANCE_DURATION": return [dist, dur].filter(Boolean).join(" · ");
    case "DISTANCE": return dist;
    case "ROUNDS": return [p.targetRounds != null ? p.targetRounds + " " + (cz ? "kol" : "rounds") : "", dur].filter(Boolean).join(" · ");
    case "HEIGHT_REPS": return [reps, p.targetHeight != null ? p.targetHeight + " cm" : ""].filter(Boolean).join(" · ");
    default: return reps;
  }
}

// Je série „na čas"? Pak má průvodce spustit odpočet místo čekání na číslo.
// ---- přehled dne · co čeká, cvik po cviku ----------------------------------
function TvPlanOverview({ session, onStart, onList, onClose, onOpenEx }) {
  const { t } = useT();
  const st = useStore();
  const labels = TV.blockLabels(session);
  const blocks = session.blocks || [];
  const counts = TV.countSets(session);
  const totalRest = blocks.reduce((n, b) => n + (b.restSec || 0) * Math.max(0, (b.sets || []).length - 1), 0);
  const timed = blocks.some((b) => (b.sets || []).some((s) => setSeconds(b, s) > 0));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.14em", textTransform: "uppercase", color: t.textMuted }}>
            {L("Dnes na programu", "Today's session")}
          </div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: t.heading, lineHeight: 1.2, marginTop: 4 }}>{L(session.cz, session.en) || L("Trénink", "Workout")}</div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.textMuted, marginTop: 4 }}>
            {blocks.length} {L(blocks.length === 1 ? "cvik" : blocks.length < 5 ? "cviky" : "cviků", blocks.length === 1 ? "exercise" : "exercises")} · {counts.working} {L("pracovních sérií", "working sets")}
            {totalRest ? " · " + L("pauzy ", "rest ") + TV.fmtDuration(totalRest, tvCz()) : ""}
          </div>
        </div>
        <button onClick={onClose} style={{ ...tvQuiet(t), flexShrink: 0 }}>{L("Zavřít", "Close")}</button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {blocks.map((b, bi) => {
          const row = exerciseRow(st, b.exId);
          const plan = tvPlanText(b);
          // Série bez pracovní zátěže před první prací jsou příprava, po ní závěr.
          const afterWork = blocks.slice(0, bi).some((x) => (x.sets || []).some((s) => TV.isWorkingSet(s)));
          const done = (b.sets || []).filter((s) => s.completed).length;
          return (
            <button key={b.id} type="button" className="tm-tvplan tm-exercise-list" onClick={() => onOpenEx && onOpenEx(b.exId)} aria-label={blockName(b, st)} style={{ display: "grid", width: "100%", textAlign: "left", gridTemplateColumns: "64px minmax(0,1fr) auto", alignItems: "center", gap: 14, border: 0, background: "transparent", padding: "10px 0", minHeight: 84, cursor: onOpenEx ? "pointer" : "default" }}>
              <span data-exercise-round-image="" aria-hidden="true"
                style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: '50%', overflow: 'hidden', padding: 6, boxSizing: 'border-box', color: t.sand, width: 64, height: 64, display: "grid", placeItems: "center" }}>
                {row ? <TExArt ex={row} fluid stroke="currentColor" showDot={false} /> : null}
              </span>
              <span style={{ minWidth: 0, borderBottom: `1px solid ${t.borderSoft}`, paddingBottom: 8 }}>
                <span style={{ display: "flex", alignItems: "baseline", gap: 7, minWidth: 0 }}>
                  {labels[b.id] ? <span style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.1em", color: b.groupId ? t.accent : t.textMuted, flexShrink: 0 }}>{labels[b.id]}</span> : null}
                  <span style={{ fontFamily: FONT_BODY, fontSize: 16, color: t.heading, lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{blockName(b, st)}</span>
                </span>
                <span style={{ display: "block", fontFamily: FONT_BODY, fontSize: 13, color: t.textSec, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>
                  {plan.main}
                </span>
                <span style={{ display: "block", fontFamily: FONT_TAG, fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: t.textMuted, marginTop: 3 }}>
                  {plan.prep && !b.restSec ? (afterWork ? L("závěr", "finish") : L("příprava", "preparation")) : <>{plan.warm ? `${plan.warm} ${L("rozehř.", "warm-up")}${b.restSec ? " · " : ""}` : ""}{b.restSec ? L("pauza ", "rest ") + TV.fmtDuration(b.restSec, tvCz()) : ""}</>}
                  {done ? ` · ${done}/${(b.sets || []).length} ${L("hotovo", "done")}` : ""}
                </span>
              </span>
              <span aria-hidden="true" style={{ fontFamily: FONT_TAG, fontSize: 12, color: t.textMuted }}><FamilyIcon id="forward" size={12} label={L("Dále","Next")} style={{ display: "inline-block", verticalAlign: "middle" }} /></span>
            </button>
          );
        })}
      </div>

      <button onClick={onStart} className="tm-cta"
        style={{ background: t.accent, color: t.onAccent, border: "none", borderRadius: 14, padding: "15px 20px", cursor: "pointer", fontFamily: FONT_BODY, fontSize: 16, minHeight: 56, marginTop: 4 }}>
        {counts.completed ? L("Pokračovat v průvodci", "Continue the guide") : L("Spustit trénink", "Start the workout")}
      </button>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
        <button onClick={onList} style={tvQuiet(t)}>{L("Zapisovat v seznamu", "Log in the list view")}</button>
        {timed ? <span style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: t.textMuted }}>{L("Série na čas mají v průvodci odpočet.", "Timed sets get a countdown in the guide.")}</span> : null}
      </div>
    </div>
  );
}

// ---- odpočet série · jeden segment práce, 3·2·1 a mísa na konci ------------
function TvSetClock({ sec, autoStart, onDone, onCancel }) {
  const { t } = useT();
  const st = useStore();
  const cfg = st.tmCfg();
  const compiled = React.useMemo(() => tmCompile([{ id: "tv_set", k: "work", dur: Math.max(1, sec) }], { countIn: GUIDE_PREPARATION_SEC, endCue: "go" }), [sec]);
  const fired = React.useRef(false);
  const eng = useTmEngine(compiled, cfg, () => { if (!fired.current) { fired.current = true; onDone?.(sec); } });
  React.useEffect(() => { if (autoStart) eng.start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useWakeLock(cfg.wake && eng.status === "running");
  const preparing = eng.status !== "idle" && eng.seg?.kind === "prep";
  const left = eng.status === "idle" ? sec : Math.max(0, Math.ceil(eng.segLeft == null ? sec : eng.segLeft));
  const pct = eng.status === "idle" ? 0 : Math.min(1, eng.segProgress);
  const R = 54, C = 2 * Math.PI * R;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 12px", border: `1px solid ${hexA(t.accent, 0.35)}`, borderRadius: 14, background: hexA(t.accent, 0.06) }}>
      <div style={{ position: "relative", width: 124, height: 124, flexShrink: 0 }}>
        <svg viewBox="0 0 124 124" width="124" height="124" aria-hidden="true">
          <circle cx="62" cy="62" r={R} fill="none" stroke={hexA(t.accent, 0.18)} strokeWidth="6" />
          <circle cx="62" cy="62" r={R} fill="none" stroke={t.accent} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 62 62)" style={{ transition: "stroke-dashoffset 300ms linear" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontFamily: FONT_DISPLAY, fontSize: 34, fontVariantNumeric: "tabular-nums", color: t.heading }}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.12em", textTransform: "uppercase", color: t.textMuted }}>
          {eng.status === "idle" ? L("Výdrž · odpočet", "Hold · countdown") : eng.status === "paused" ? L("Pozastaveno", "Paused")  : preparing ? L("Připrav se", "Get ready") : L("Drž", "Hold")}
        </div>
        {eng.status === "idle" ? (
          <button onClick={() => { tmAudio.unlock(); eng.start(); }} className="tm-cta"
            style={{ background: t.accent, color: t.onAccent, border: "none", borderRadius: 12, padding: "12px 16px", cursor: "pointer", fontFamily: FONT_BODY, fontSize: 15, minHeight: 46 }}>
            {L("Spustit čas", "Start the clock")}
          </button>
        ) : (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => { tmAudio.unlock(); eng.toggle(); }} style={tvQuiet(t)}>{eng.status === "paused" ? L("Pokračovat", "Resume") : L("Pozastavit", "Pause")}</button>
            <button disabled={preparing} onClick={() => { fired.current = true; onDone?.(guidedWorkElapsed(eng.elapsed, sec)); }} style={tvQuiet(t)}>{L("Hotovo dřív", "Done early")}</button>
            <button onClick={() => { eng.stop(); onCancel?.(); }} style={tvQuiet(t)}>{L("Zrušit", "Cancel")}</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- pauza mezi sériemi · přes celou plochu průvodce ----------------------
function TvRestStage({ sec, reason, next, onDone, onSkip }) {
  const { t } = useT();
  const st = useStore();
  const cfg = st.tmCfg();
  const compiled = React.useMemo(() => tmCompile([{ id: "tv_rest", k: "rest", dur: Math.max(1, sec) }], { countIn: 0, endCue: "go" }), [sec]);
  const fired = React.useRef(false);
  const eng = useTmEngine(compiled, cfg, () => { if (!fired.current) { fired.current = true; onDone?.(); } });
  React.useEffect(() => { eng.start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useWakeLock(cfg.wake && eng.status === "running");
  const left = Math.max(0, Math.ceil(eng.left == null ? sec : eng.left));
  const pct = Math.min(1, eng.progress);
  const R = 84, C = 2 * Math.PI * R;
  return (
    <div role="status" aria-live="polite" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, padding: "24px 12px", flex: 1, justifyContent: "center", minHeight: "60vh" }}>
      <div style={{ fontFamily: FONT_TAG, fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", color: t.textMuted }}>
        {reason === "transition" ? L("Přechod na další cvik", "Moving to the next exercise")
          : reason === "warmup" ? L("Krátká pauza po rozehřátí", "A short rest after the warm-up")
          : L("Pauza běží", "Rest is running")}
      </div>
      <div style={{ position: "relative", width: 200, height: 200 }}>
        <svg viewBox="0 0 200 200" width="200" height="200" aria-hidden="true">
          <circle cx="100" cy="100" r={R} fill="none" stroke={hexA(t.accent, 0.16)} strokeWidth="7" />
          <circle cx="100" cy="100" r={R} fill="none" stroke={t.accent} strokeWidth="7" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 100 100)" style={{ transition: "stroke-dashoffset 300ms linear" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontFamily: FONT_DISPLAY, fontSize: 54, fontVariantNumeric: "tabular-nums", color: t.heading, lineHeight: 1 }}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </div>
      </div>
      {next ? (
        <div style={{ textAlign: "center", maxWidth: 420 }}>
          <div style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.14em", textTransform: "uppercase", color: t.textMuted }}>{L("Další", "Next")}</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.heading, marginTop: 4 }}>{next.name}</div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.sand, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{next.detail}</div>
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => { tmAudio.unlock(); eng.toggle(); }} style={tvQuiet(t)}>{eng.status === "paused" ? L("Pokračovat", "Resume") : L("Pozastavit", "Pause")}</button>
        <button onClick={() => { fired.current = true; onSkip?.(); }} className="tm-cta"
          style={{ background: t.accent, color: t.onAccent, border: "none", borderRadius: 12, padding: "10px 18px", cursor: "pointer", fontFamily: FONT_BODY, fontSize: 14.5, minHeight: 44 }}>
          {L("Přeskočit pauzu", "Skip the rest")}
        </button>
      </div>
    </div>
  );
}

// ---- lišta cviků · kde jsem a kam můžu skočit ------------------------------
function TvExStrip({ session, currentBlockId, onJump }) {
  const { t } = useT();
  const st = useStore();
  const labels = TV.blockLabels(session);
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current && ref.current.querySelector("[data-cur='1']");
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: "nearest", inline: "center", behavior: typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } catch {} }
  }, [currentBlockId]);
  return (
    <div ref={ref} style={{ display: "flex", gap: 6, overflowX: "auto", WebkitOverflowScrolling: "touch", padding: "2px 2px 6px", scrollbarWidth: "none" }}>
      {(session.blocks || []).map((b) => {
        const sets = b.sets || [];
        const done = sets.filter((s) => s.completed).length;
        const cur = b.id === currentBlockId;
        const all = sets.length && done === sets.length;
        return (
          <button key={b.id} data-cur={cur ? "1" : "0"} onClick={() => onJump(b.id)} aria-current={cur ? "step" : undefined}
            style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6, background: cur ? hexA(t.accent, 0.14) : "transparent", border: `1px solid ${cur ? t.accent : all ? hexA(t.accent, 0.4) : t.borderSoft}`, borderRadius: 999, padding: "6px 11px", cursor: "pointer", color: cur ? t.accent : all ? t.sand : t.textSec, fontFamily: FONT_BODY, fontSize: 12.5, minHeight: 34, maxWidth: 200 }}>
            {labels[b.id] ? <span style={{ fontFamily: FONT_TAG, fontSize: 10, letterSpacing: "0.08em" }}>{labels[b.id]}</span> : null}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{blockName(b, st)}</span>
            <span style={{ fontFamily: FONT_TAG, fontSize: 10, color: cur ? t.accent : t.textMuted, fontVariantNumeric: "tabular-nums" }}>{done}/{sets.length}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---- průvodce ---------------------------------------------------------------
function TvGuide({ session, onSession, onOpenEx, onFinish, onList, onClose, prevFor }) {
  const { t } = useT();
  const st = useStore();
  const cfg = st.tmCfg();
  const steps = React.useMemo(() => guideSteps(session), [session]);
  const firstOpen = steps.findIndex((x) => !x.set.completed);
  const [pos, setPos] = useState(firstOpen < 0 ? 0 : firstOpen);
  const [rest, setRest] = useState(null);           // { sec, reason, nonce, next }
  const [clock, setClock] = useState(null);         // { nonce, auto } · běžící odpočet série
  const [auto, setAuto] = useState(!!cfg.guideAuto);
  const [navigation, setNavigation] = useState(false);
  const nonce = React.useRef(0);
  const [pending, setPending] = useState(null);
  const pendingRef = React.useRef(null);
  const acknowledged = React.useRef(null);
  const labels = TV.blockLabels(session);
  const counts = TV.countSets(session);

  const step = steps[Math.min(pos, Math.max(0, steps.length - 1))] || null;
  const block = step ? step.block : null;
  const set = step ? step.set : null;
  const m = block ? TV.measurementOf(block.measurementType) : null;
  const policy = block && exercisePolicy ? exercisePolicy(st,block.exId,block) : null;
  const fields = m ? m.fields.concat(m.secondary && !policy?.noAddedWeight && (!allowsAddedWeight || allowsAddedWeight(st, block)) ? [m.secondary] : []) : [];
  const row = block ? exerciseRow(st, block.exId) : null;
  const prev = block && prevFor ? prevFor(block.exId) : null;
  const sideOf = x => x?.side === "L" ? "L" : x?.side === "R" ? "R" : "unspecified";
  const prevSet = landingRecording && !landingRecording.canCopy(st,block,prev) ? null : policy?.sideMode === "perSide" ? (prev?.sets||[]).filter(x=>sideOf(x)===sideOf(set))[(block?.sets||[]).slice(0,step.setIndex).filter(x=>sideOf(x)===sideOf(set)).length] || null : prev && prev.sets ? prev.sets[Math.min(step.setIndex, prev.sets.length - 1)] : null;
  const seconds = block ? setSeconds(block, set) : 0;
  const anyTimed = React.useMemo(() => steps.some((x) => setSeconds(x.block, x.set) > 0), [steps]);
  const setsInBlock = block ? (block.sets || []).length : 0;

  const stepName = (x) => blockName(x.block, st);
  const stepDetail = (x) => `${L("série", "set")} ${x.setIndex + 1}/${(x.block.sets || []).length} · ${tvFmtP(x.block.measurementType, x.set.planned) || "—"}`;

  const patchActual = (patch, rir) => onSession((s) => {
    let next = s;
    if (patch) next = landingRecording ? landingRecording.setActual(st,next,block.id,set.id,patch,(...args)=>TV.locomotionSetActual(...args,policy)) : TV.locomotionSetActual(next,block.id,set.id,patch,policy);
    if (rir !== undefined) next = TV.setRir(next, block.id, set.id, rir);
    return next;
  });

  // A queued React update may reject the current state. Navigation waits for
  // the exact accepted session/set result, outside the pure state updater.
  const cancelPending = () => { pendingRef.current=null; setPending(null); };
  React.useEffect(() => {
    if (!pending || pendingRef.current !== pending || acknowledged.current === pending) return;
    const currentBlock=session.blocks?.find(b=>b.id===pending.blockId);
    const currentSet=currentBlock?.sets?.find(s=>s.id===pending.setId);
    if(session.id!==pending.sessionId||!currentSet||(landingRecording&&!landingRecording.canRecord(st,currentBlock,currentSet))){cancelPending();return;}
    if(!currentSet.completed||currentSet.completedAt!==pending.at){
      if(JSON.stringify({...currentBlock,sets:undefined,set:currentSet})!==pending.fingerprint)cancelPending();
      return;
    }
    acknowledged.current=pending;
    cancelPending();
    setClock(null);
    const acceptedSteps=guideSteps(session),index=acceptedSteps.findIndex(x=>x.block.id===pending.blockId&&x.set.id===pending.setId),nextStep=acceptedSteps[index+1];
    if(index<0)return;
    if(!nextStep){onFinish();return;}
    setPos(index+1);
    const restInfo=TV.restAfterSet(session,pending.blockId,pending.setId);
    if(restInfo?.sec>0){
      nonce.current+=1;setRest({sec:restInfo.sec,reason:restInfo.reason,nonce:nonce.current,next:{name:stepName(nextStep),detail:stepDetail(nextStep)}});
    }else if(auto&&!nextStep.set.completed&&setSeconds(nextStep.block,nextStep.set)>0){
      nonce.current+=1;setClock({nonce:nonce.current,auto:true});
    }
  }, [session,pending,st,auto,onFinish]);
  const complete = (extra) => {
    if(pendingRef.current||!block||!set||set.completed||landingRecording&&!landingRecording.canRecord(st,block,set))return;
    tmAudio.unlock();
    const request={sessionId:session.id,blockId:block.id,setId:set.id,at:Date.now(),before:session};
    // No interpretation of a newly changed task/actual is borrowed from the render.
    const fingerprint=(b,s)=>JSON.stringify({...b,sets:undefined,set:s});
    const expected=fingerprint(block,set);
    request.fingerprint=expected;
    const nativeComplete = (s) => {
      const currentBlock=s.blocks?.find(b=>b.id===request.blockId),original=currentBlock?.sets?.find(x=>x.id===request.setId);
      if(s.id!==request.sessionId||!original||original.completed||fingerprint(currentBlock,original)!==expected)return s;
      const currentPolicy=exercisePolicy?exercisePolicy(st,currentBlock.exId,currentBlock):null;
      const protectedKeys=[...new Set([...TV.locomotionProtectedLoadKeys(currentPolicy),...(landingRecording?.protectedActual(st,currentBlock,true)||[])])];
      const skipPrevious=currentPolicy?.sideMode==='perSide'||currentPolicy?.noAddedWeight;
      const previousActual=skipPrevious?{}:Object.fromEntries(Object.entries(prevSet?.actual||{}).filter(([key])=>!protectedKeys.includes(key)));
      const next=completeGuidedSet(s,request.blockId,request.setId,{previousActual,extra,now:request.at});
      if(!protectedKeys.length)return next;
      return {...next,blocks:next.blocks.map(b=>b.id!==request.blockId?b:{...b,sets:b.sets.map(x=>{
        if(x.id!==request.setId)return x;const actual={...x.actual};
        for(const k of protectedKeys){delete actual[k];if(Object.prototype.hasOwnProperty.call(original.actual||{},k))actual[k]=original.actual[k];}
        return {...x,actual};
      })})};
    };
    const applyComplete=s=>landingRecording?landingRecording.guideApply(st,s,request.blockId,request.setId,nativeComplete):nativeComplete(s);
    pendingRef.current=request;setPending(request);
    onSession(applyComplete);
  };

  const skip = () => { cancelPending(); setClock(null); setRest(null); if (pos + 1 < steps.length) setPos(pos + 1); else onFinish(); };
  const back = () => { cancelPending(); setClock(null); setRest(null); setPos(Math.max(0, pos - 1)); };
  const jump = (blockId) => {
    cancelPending(); setClock(null); setRest(null); setNavigation(false);
    const i = steps.findIndex((x) => x.block.id === blockId && !x.set.completed);
    const j = i >= 0 ? i : steps.findIndex((x) => x.block.id === blockId);
    if (j >= 0) setPos(j);
  };
  const restDone = () => {
    setRest(null);
    const nx = steps[pos];
    if (auto && nx && setSeconds(nx.block, nx.set) > 0 && !nx.set.completed) { nonce.current += 1; setClock({ nonce: nonce.current, auto: true }); }
  };
  const toggleAuto = () => { const v = !auto; setAuto(v); st.setTmCfg({ guideAuto: v }); };

  if (!step) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
        <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.textSec }}>{L("Tenhle trénink nemá žádné série.", "This session has no sets.")}</div>
        <button onClick={onClose} style={tvQuiet(t)}>{L("Zavřít", "Close")}</button>
      </div>
    );
  }

  const doneSteps = steps.filter((x) => x.set.completed).length;
  const header = (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <button onClick={onClose} aria-label={L("Zavřít průvodce", "Close the guide")} style={{ ...tvQuiet(t), padding: "6px 10px" }}><FamilyIcon id="close" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
      <button onClick={() => setNavigation(v => !v)} aria-expanded={navigation} aria-label={L("Cviky v tréninku", "Exercises in this workout")} style={{ minWidth: 0, flex: 1, textAlign: "center", background: "transparent", border: 0, padding: "4px 0", cursor: "pointer" }}>
        <div style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.14em", textTransform: "uppercase", color: t.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {L(session.cz, session.en) || L("Trénink", "Workout")}
        </div>
        <div style={{ fontFamily: FONT_BODY, fontSize: 12.5, color: t.textSec, fontVariantNumeric: "tabular-nums" }}>
          {doneSteps}/{steps.length} {L("sérií", "sets")}
        </div>
      </button>
      <button onClick={onList} style={{ ...tvQuiet(t), padding: "6px 10px" }} aria-label={L("Seznam", "List")}><FamilyIcon id="menu" size={16} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
    </div>
  );
  const bar = (
    <div aria-hidden="true" style={{ height: 3, borderRadius: 2, background: t.borderSoft, overflow: "hidden" }}>
      <div style={{ height: "100%", width: `${Math.round((doneSteps / Math.max(1, steps.length)) * 100)}%`, background: t.accent, transition: "width 300ms" }} />
    </div>
  );

  if (rest) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: "100%" }}>
        {header}{bar}
        <TvRestStage key={rest.nonce} sec={rest.sec} reason={rest.reason} next={rest.next} onDone={restDone} onSkip={restDone} />
      </div>
    );
  }

  return (
    <div className="tm-guide" style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1, minHeight: "calc(100dvh - 36px - env(safe-area-inset-top) - env(safe-area-inset-bottom))" }}>
      {header}{bar}
      {navigation && <TvExStrip session={session} currentBlockId={block.id} onJump={jump} />}

      <div className="tm-guide-hero" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center", marginTop: "auto" }}>
        {GuideMedia ? <GuideMedia exercise={row} block={block} /> : <button onClick={() => onOpenEx && onOpenEx(block.exId)} aria-label={blockName(block, st)}
          style={{ background: "transparent", border: "none", padding: 0, cursor: onOpenEx ? "pointer" : "default", color: t.sand, width: "min(78vw, 330px, 30dvh)" }}>
          {row ? <TExArt ex={row} fluid stroke="currentColor" showDot={false} /> : null}
        </button>}
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, justifyContent: "center", flexWrap: "wrap", maxWidth: "100%" }}>
          {labels[block.id] ? <span style={{ fontFamily: FONT_TAG, fontSize: 11, letterSpacing: "0.12em", color: block.groupId ? t.accent : t.textMuted }}>{labels[block.id]}</span> : null}
          <button className="tm-exercise-title" onClick={() => onOpenEx && onOpenEx(block.exId)} style={{ background: "transparent", border: 0, padding: "2px 0", cursor: "pointer", fontFamily: FONT_DISPLAY, fontSize: 26, color: t.heading, lineHeight: 1.15 }}>{blockName(block, st)}</button>
        </div>
        {TL(block.coachNote) ? <div style={{ textAlign: "center", fontFamily: FONT_BODY, fontSize: 13.5, lineHeight: 1.5, color: t.textSec, maxWidth: 480 }}><TrainingSourceText text={TL(block.coachNote)} color={t.accentInk || t.accent}/></div> : null}
      </div>

      <div className="tm-guide-series" style={{ padding: "0 0 10px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontFamily: FONT_TAG, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: t.accent }}>
            {L("Série", "Set")} {step.setIndex + 1} {L("z", "of")} {setsInBlock}{landingRecording ? (()=>{const label=landingRecording.sideSummary(st,block,set,policy,tvCz()?"cs":"en");return label?" · "+label:"";})() : set.side === "L" ? L(" · Levá strana", " · Left side") : set.side === "R" ? L(" · Pravá strana", " · Right side") : ""}
          </span>
          {set.type !== "work" ? <span style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.1em", textTransform: "uppercase", color: set.type === "warmup" ? t.sage : t.accent }}>{TL(TV.SET_TYPE_LABEL[set.type] || ["", ""])}</span> : null}
          {set.completed ? <span style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.1em", textTransform: "uppercase", color: t.sage }}><FamilyIcon id="check" size={16} label={L("Hotovo","Done")} style={{ display: "inline-block", verticalAlign: "middle" }} />{L("hotová", "done")}</span> : null}
        </div>

        {TvLandingNotice?<TvLandingNotice st={st} block={block} policy={policy}/>:null}
        <div className="tm-guide-comparison" style={{ display: "flex", justifyContent: "center", gap: 28, alignItems: "baseline", textAlign: "center" }}>
          <div>
            <div style={{ fontFamily: FONT_TAG, fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: t.textMuted }}>{L("Cíl", "Target")}</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: t.heading, fontVariantNumeric: "tabular-nums", lineHeight: 1.15, marginTop: 2 }}>{tvFmtP(block.measurementType, set.planned) || "—"}</div>
          </div>
          <div>
            <div style={{ fontFamily: FONT_TAG, fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: t.textMuted }}>{L("Minule", "Last time")}</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 17, color: t.sand, fontVariantNumeric: "tabular-nums", marginTop: 6 }}>
              {prevSet ? tvFmtA(block.measurementType, prevSet.actual) : "—"}
            </div>
            {prev && prev.date ? <div style={{ fontFamily: FONT_TAG, fontSize: 10, color: t.textMuted }}>{prev.date}</div> : null}
            {TV.previousVariantLabel(prev,tvCz()) ? <div style={{fontFamily:FONT_BODY,fontSize:12,color:t.textMuted,marginTop:4,overflowWrap:"anywhere"}}>{TV.previousVariantLabel(prev,tvCz())}</div> : null}
          </div>
        </div>

        {seconds > 0 && !set.completed ? (
          clock ? (
            <TvSetClock key={clock.nonce} sec={seconds} autoStart={clock.auto}
              onDone={(actualSeconds) => complete({ durationSec: actualSeconds })}
              onCancel={() => setClock(null)} />
          ) : (
            <button onClick={() => { tmAudio.unlock(); nonce.current += 1; setClock({ nonce: nonce.current, auto: true }); }}
              style={{ ...tvQuiet(t), padding: "10px 14px", minHeight: 44, fontSize: 14, borderColor: hexA(t.accent, 0.45), color: t.accent }}>
              <FamilyIcon id="timer" size={16} /> {L("Spustit odpočet", "Start the countdown")} · {TV.fmtDuration(seconds, tvCz())}
            </button>
          )
        ) : null}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          {TvLocoSide&&(!landingRecording||['none','legacy'].includes(landingRecording.view(st,block,set).kind))?<TvLocoSide set={set} policy={landingRecording?landingRecording.sidePolicy(st,block,policy):policy} onChange={side=>onSession(s=>TV.locomotionSetSide(s,block.id,set.id,side,policy))}/>:null}
          {TvLandingSet?<TvLandingSet st={st} block={block} set={set} onChange={p=>onSession(s=>landingRecording.setParameters(st,s,block.id,set.id,p))}/>:null}
          {TvLocoLegacy?<TvLocoLegacy set={set} policy={policy}/>:null}
          {fields.map((f) => (
            <TvField key={f} field={f} label={landingRecording?.fieldLabel(st,block,f,tvCz()?"cs":"en")} disabled={!!landingRecording&&(!landingRecording.canRecord(st,block,set)||landingRecording.protectedActual(st,block).includes(f))} value={set.actual[f] == null ? null : set.actual[f]} onChange={(v) => patchActual({ [f]: v })} />
          ))}
          {block.rirEnabled ? (
            <label style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontFamily: FONT_TAG, fontSize: 9.5, letterSpacing: "0.1em", textTransform: "uppercase", color: t.textMuted }}>RIR</span>
              <input inputMode="numeric" aria-label="RIR" value={set.rir == null ? "" : String(set.rir)}
                onChange={(e) => patchActual(null, e.target.value === "" ? null : Number(e.target.value))}
                style={{ width: 56, background: "transparent", border: `1px solid ${t.borderSoft}`, borderRadius: 12, padding: 8, color: t.heading, fontFamily: FONT_BODY, fontSize: 16, textAlign: "center", minHeight: 40 }} />
            </label>
          ) : null}
        </div>
      </div>

      <div className="tm-guide-footer" style={{ position: "sticky", bottom: 0, marginTop: "auto", padding: "12px 0 0", background: t.bg, zIndex: 2 }}>
      <div style={{ display: "grid", gridTemplateColumns: "44px 1fr auto", gap: 8, alignItems: "stretch" }}>
        <button onClick={back} disabled={pos === 0} aria-label={L("Předchozí série", "Previous set")}
          style={{ ...tvQuiet(t), minHeight: 56, fontSize: 18, opacity: pos === 0 ? 0.4 : 1 }}><FamilyIcon id="back" size={12} style={{ display: "inline-block", verticalAlign: "middle" }} /></button>
        {set.completed ? (
          <button onClick={() => { if (pos + 1 < steps.length) setPos(pos + 1); else onFinish(); }}
            style={{ background: hexA(t.accent, 0.14), color: t.accentInk || t.accent, border: "none", borderRadius: 14, padding: "14px 16px", cursor: "pointer", fontFamily: FONT_BODY, fontSize: 16, minHeight: 56 }}>
            {pos + 1 < steps.length ? L("Další série", "Next set") : L("Dokončit trénink", "Finish the workout")}
          </button>
        ) : (
          <button disabled={!!pending||!!landingRecording&&!landingRecording.canRecord(st,block,set)} onClick={() => complete()} aria-label={L("Série hotová", "Set done")}
            style={{ background: hexA(t.accent, 0.14), color: t.accentInk || t.accent, border: "none", borderRadius: 14, padding: "14px 16px", cursor: "pointer", fontFamily: FONT_BODY, fontSize: 16, minHeight: 56 }}>
            {L("Hotovo", "Done")}{pos + 1 < steps.length ? " · " + L("další", "next") : ""}
          </button>
        )}
        <button onClick={skip} style={{ ...tvQuiet(t), minHeight: 56 }}>{L("Přeskočit", "Skip")}</button>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontFamily: FONT_TAG, fontSize: 10.5, letterSpacing: "0.1em", color: t.textMuted }}>
          {L("pauza po sérii ", "rest after the set ")}{TV.fmtDuration(set.restSec == null ? block.restSec : set.restSec, tvCz())}
        </span>
        {anyTimed ? (
          <button onClick={toggleAuto} role="switch" aria-checked={auto}
            style={{ display: "inline-flex", alignItems: "center", gap: 9, background: "transparent", border: `1px solid ${auto ? t.accent : t.borderSoft}`, borderRadius: 999, cursor: "pointer", padding: "6px 12px 6px 8px", minHeight: 40, color: auto ? t.accent : t.textSec, fontFamily: FONT_BODY, fontSize: 13 }}>
            <span aria-hidden="true" style={{ width: 30, height: 18, borderRadius: 10, background: auto ? hexA(t.accent, 0.28) : "transparent", border: `1px solid ${auto ? t.accent : t.border}`, position: "relative", flexShrink: 0 }}>
              <span style={{ position: "absolute", top: 2, left: auto ? 13 : 2, width: 12, height: 12, borderRadius: "50%", background: auto ? t.accent : t.textMuted, transition: "left .18s ease" }} />
            </span>
            {L("Automaticky · odpočty a pauzy jedou samy", "Automatic · countdowns and rests run by themselves")}
          </button>
        ) : null}
        {counts.completed > 0 ? <button onClick={onFinish} style={tvQuiet(t)}>{L("Ukončit dřív", "Finish early")}</button> : null}
      </div>
      </div>
    </div>
  );
}


return { TvPlanOverview, TvGuide };
}
