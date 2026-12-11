import React,{useEffect,useRef,useState} from 'react';
// A tap that does not depend on "click". In the installed iPhone app a tap next
// to the open keyboard can lose its click, or deliver it elsewhere; the pointer
// always arrives. Mouse and keyboard still go through click. One tap, one call.
function useTap(){
  const ref=useRef({down:null,fired:0});
  return fn=>({
    onPointerDown:e=>{ref.current.down=e.pointerType==='mouse'?null:{id:e.pointerId,x:e.clientX,y:e.clientY};},
    onPointerUp:e=>{const d=ref.current.down;ref.current.down=null;if(!d||d.id!==e.pointerId||Math.abs(e.clientX-d.x)>10||Math.abs(e.clientY-d.y)>10)return;ref.current.fired=Date.now();if(fn)fn();},
    onPointerCancel:()=>{ref.current.down=null;},
    onClick:()=>{if(Date.now()-ref.current.fired<800)return;if(fn)fn();},
  });
}
export function RecordingStatus({state,onStart,onStop,onCancel,onRetry,onDownload,t,lang='cs'}){
  const [tick,setTick]=useState(Date.now());
  const tap=useTap();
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
    {state.phase==='limit'?<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{onStart&&<button type="button" {...tap(onStart)} style={button}>{L('Nahrát další část','Record another part')}</button>}<button type="button" {...tap(onCancel)} style={button}>{L('Hotovo','Done')}</button></div>:state.phase==='failed'?<div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button type="button" {...tap(onRetry)} style={button}>{L('Zkusit uložit znovu','Retry saving')}</button><button type="button" {...tap(onDownload)} style={button}>{L('Stáhnout nahrávku','Download recording')}</button></div>:state.phase!=='saving'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{recording&&<button type="button" {...tap(onStop)} style={button}>{L('Zastavit a vložit','Stop and insert')}</button>}<button type="button" {...tap(onCancel)} style={{...button,borderColor:'transparent'}}>{L('Zrušit','Cancel')}</button></div>}
  </div>;
}
