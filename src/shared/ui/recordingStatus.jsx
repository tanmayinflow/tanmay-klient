import React,{useEffect,useState} from 'react';
export function RecordingStatus({state,onStart,onStop,onCancel,onRetry,onDownload,t,lang='cs'}){
  const [tick,setTick]=useState(Date.now());
  useEffect(()=>{if(state?.phase!=='recording')return;setTick(Date.now());const id=setInterval(()=>setTick(Date.now()),500);return()=>clearInterval(id);},[state?.phase,state?.startedAt]);
  if(!state)return null;
  const L=(cs,en)=>lang==='en'?en:cs, recording=state.phase==='recording', seconds=Math.max(0,Math.floor((tick-state.startedAt)/1000));
  const button={background:'transparent',border:`1px solid ${t.border}`,color:t.text,borderRadius:6,minHeight:44,padding:'7px 10px',font:'inherit',cursor:'pointer'};
  return <div className="tm-recording-status" style={{background:t.card,color:t.text,border:`1px solid ${t.accent}`,borderRadius:12,padding:'10px 12px',fontFamily:'var(--tm-font-body, "DM Sans", sans-serif)',fontSize:13,boxShadow:t.shadowLift}}>
    <style>{`@keyframes tm-recording-breathe{50%{opacity:.35}}.tm-recording-dot{animation:tm-recording-breathe 1.2s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.tm-recording-dot{animation:none}}`}</style>
    <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:recording?8:0}}>
      <span aria-hidden="true" className={recording?'tm-recording-dot':undefined} style={{width:10,height:10,borderRadius:'50%',background:t.accent,flexShrink:0}}/>
      <strong role="status">{recording?L('Nahrávám hlas','Recording your voice'):state.phase==='saving'?L('Ukládám nahrávku…','Saving recording…'):state.phase==='limit'?L('Část nahrávky je uložená','Recording part saved'):state.phase==='failed'?L('Nahrávka čeká na uložení','Recording is waiting to be saved'):L('Čekám na mikrofon…','Waiting for microphone…')}</strong>
      {recording&&<span aria-label={L('Délka nahrávky','Recording duration')} style={{marginLeft:'auto',fontVariantNumeric:'tabular-nums'}}>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>}
    </div>
    {(recording||state.limitReached||state.phase==='limit')&&<p style={{margin:'8px 0',lineHeight:1.5}}>{state.phase==='limit'?L('Nahrávání se zastavilo u hranice velikosti. Můžeš pokračovat další částí.','Recording stopped at the size threshold. You can continue with another part.'):L('Jedna uložená část má nejvýše 15 MB. Delší nahrávání se samo zastaví.','Each saved part has a 15 MB limit. Longer recordings stop automatically.')}</p>}
    {state.phase==='limit'?<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{onStart&&<button type="button" onClick={onStart} style={button}>{L('Nahrát další část','Record another part')}</button>}<button type="button" onClick={onCancel} style={button}>{L('Hotovo','Done')}</button></div>:state.phase==='failed'?<div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" onClick={onRetry} style={button}>{L('Zkusit uložit znovu','Retry saving')}</button><button type="button" onClick={onDownload} style={button}>{L('Stáhnout nahrávku','Download recording')}</button></div>:state.phase!=='saving'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{recording&&<button type="button" onClick={onStop} style={button}>{L('Zastavit a vložit','Stop and insert')}</button>}<button type="button" onClick={onCancel} style={{...button,borderColor:'transparent'}}>{L('Zrušit','Cancel')}</button></div>}
  </div>;
}
