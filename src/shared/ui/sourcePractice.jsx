import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TmIcon } from './icons.jsx';
import { appendSourceCard, markSourceCard, nextSourceRound, sourceCards, sourcePracticePlan } from '../product/sourcePractice.js';

const row = {display:'flex', alignItems:'center', flexWrap:'wrap', gap:8};
const label = {fontFamily:'var(--tm-font-tag)', fontSize:11, textTransform:'uppercase', letterSpacing:'.12em'};
const action = t => ({
  ...row, justifyContent:'center', minHeight:44, borderRadius:100, border:'1px solid '+t.border,
  padding:'8px 14px', color:t.text, background:'transparent', fontFamily:'var(--tm-font-body)', fontSize:14, cursor:'pointer',
});

// The client editor stores the same line format, but has no built-in sheet.
function ClientCardForm({CenterSheet, t, L, onClose, onUloz, message}) {
  const [q,setQ] = useState('');
  const [a,setA] = useState('');
  const ready = q.trim() && a.trim();
  const field = {...label, display:'grid', gap:6, marginBottom:14, color:t.textSec};
  const input = {
    fontFamily:'var(--tm-font-body)', fontSize:16, color:t.text, background:t.sheet,
    borderRadius:8, border:'1px solid '+t.border, padding:'8px 10px', width:'100%',
    minWidth:0, boxSizing:'border-box', resize:'vertical', lineHeight:1.5,
  };
  return <CenterSheet title={L('Nová kartička','New flashcard')} onClose={onClose} vrstva={520}>
    <form onSubmit={event => {event.preventDefault(); if (ready) onUloz(q,a);}}>
      <label style={field}>{L('Otázka','Question')}<textarea autoFocus value={q} rows={2} style={input} onChange={event => setQ(event.target.value)}/></label>
      <label style={field}>{L('Odpověď','Answer')}<textarea value={a} rows={3} style={input} onChange={event => setA(event.target.value)}/></label>
      {message && <p role="status" style={{color:t.textSec}}>{message}</p>}
      <div style={{...row,justifyContent:'flex-end'}}>
        <button type="button" onClick={onClose} style={action(t)}>{L('Zrušit','Cancel')}</button>
        <button type="submit" className="tm-earth-action" disabled={!ready} style={{...action(t),opacity:ready ? 1 : .55}}>{L('Uložit','Save')}</button>
      </div>
    </form>
  </CenterSheet>;
}

export function SourcePractice({entry, noteText, shared, onUpdate, theme:t, L, CenterSheet, CardForm}) {
  const cards = useMemo(() => sourceCards(noteText), [noteText]);
  const [creating, setCreating] = useState(false);
  const [message,setMessage] = useState('');
  const [round,setRound] = useState(null);
  const heading = useRef(null);
  const answer = useRef(null);
  const plan = sourcePracticePlan(cards, entry.cardReview);
  const current = round && cards.find(card => card.id === round.ids[round.index]);
  const date = plan.next ? new Date(plan.next + 'T12:00:00').toLocaleDateString(L('cs-CZ','en-GB'),{day:'numeric',month:'long'}) : '';
  const next = L('Další opakování','Next review') + ' · ' + date;
  const control = action(t);
  const primary = {...control, flex:'1 1 95px',color:t.accentInk || t.accent};
  const closeForm = () => {setMessage('');setCreating(false);};

  useEffect(() => {
    if (!round) return;
    if (round.revealed) {
      answer.current?.focus({preventScroll:true});
      answer.current?.scrollIntoView?.({block:'nearest'});
    } else {
      const dialog = heading.current?.closest?.('[role="dialog"]');
      if (dialog) dialog.scrollTop = 0;
      heading.current?.focus({preventScroll:true});
    }
  },[round]);

  function add(question, response) {
    const result = appendSourceCard(noteText, question, response, shared);
    if (result.error) {
      setMessage(result.error === 'full'
        ? L('Kartička se do postřehů nevejde. Zkrať ji prosím.', 'The notes are full. Try a shorter card.')
        : result.error === 'duplicate' ? L('Tuhle kartičku už máš v postřezích.', 'This card is already in your notes.')
        : L('Doplň otázku i odpověď.', 'Enter both the question and the answer.'));
      if (CardForm) setCreating(false);
      return;
    }
    if (shared) onUpdate({note:result.text});
    else onUpdate(record => {
      const latest = appendSourceCard(record.text, question, response);
      return latest.error ? {} : {text:latest.text};
    });
    closeForm();
  }

  function start(ids) {
    setMessage('');
    setRound({ids, index:0, initial:ids.length, revealed:false});
  }

  function mark(known) {
    if (!current || !round.revealed) return;
    if (shared) onUpdate({cardReview:markSourceCard(cards,entry.cardReview,current.id,known)});
    else onUpdate(record => {
      const latest = record.text === noteText ? cards : sourceCards(record.text);
      if (!latest.some(card => card.id === current.id)) return {};
      return {cardReview:markSourceCard(latest,record.cardReview,current.id,known)};
    });
    setRound(nextSourceRound(round,known));
  }

  const title = L('Procvičit','Practice');
  return <section aria-label={L('Kartičky','Flashcards')} style={{margin:'8px 0 16px',fontFamily:'var(--tm-font-body)',fontSize:13,color:t.text}}>
    <div style={row}>
      {cards.length > 0 && <button type="button" style={control} onClick={() => start(plan.due.length ? plan.due : plan.all)}>
        {title} · {plan.due.length || cards.length}
      </button>}
      {plan.due.length > 0 && plan.due.length < cards.length && <button type="button" style={{...control,paddingInline:6,border:'none',color:t.textSec}} onClick={() => start(plan.all)}>
        {L('Všechny','All')} · {cards.length}
      </button>}
      <button type="button" style={{...control,paddingInline:6,border:'none',color:t.accentInk || t.accent}} onClick={() => {setMessage('');setCreating(true);}}>
        <TmIcon id="add" size={16}/>{L('Přidat kartičku','Add a flashcard')}
      </button>
    </div>
    {!plan.due.length && date && <div style={{color:t.textSec,marginTop:4}}>{next}</div>}
    {!creating && message && <p role="status" style={{color:t.textSec}}>{message}</p>}
    {creating && (CardForm
      ? <CardForm pocatek={{q:'',a:''}} onClose={closeForm} onUloz={add}/>
      : <ClientCardForm CenterSheet={CenterSheet} t={t} L={L} onClose={closeForm} onUloz={add} message={message}/>)}
    {round && <CenterSheet center title={L('Kartičky','Flashcards')} onClose={() => setRound(null)}>
      <div style={{maxWidth:540,margin:'0 auto',fontFamily:'var(--tm-font-body)',lineHeight:1.55,overflowWrap:'anywhere',color:t.text}}>
        {current ? <>
          <div style={{...label, color:t.sage}}>{round.index >= round.initial ? L('Ještě jednou','Try again') : L('Otázka','Question')} · {round.index + 1} / {round.ids.length}</div>
          <h2 key={current.id} ref={heading} tabIndex={-1} style={{fontWeight:400,fontFamily:'var(--tm-font-display)',fontSize:'clamp(22px,5vw,28px)',lineHeight:1.3,margin:'10px 0 22px',color:t.heading}}>{current.question}</h2>
          {round.revealed ? <>
            <div ref={answer} tabIndex={-1}>
              <div style={{...label,color:t.sage}}>{L('Odpověď','Answer')}</div>
              <p style={{fontSize:17,margin:'8px 0 24px'}}>{current.answer}</p>
            </div>
            <div style={row}>
              <button type="button" style={{...control,flex:'1 1 95px'}} onClick={() => mark(false)}>{L('Znovu','Again')}</button>
              <button type="button" className="tm-earth-action" style={primary} onClick={() => mark(true)}>{L('Umím','Got it')}</button>
            </div>
          </> : <button type="button" className="tm-earth-action" style={{...primary,width:'100%'}} onClick={() => setRound({...round,revealed:true})}>
            {L('Ukázat odpověď','Show answer')}
          </button>}
        </> : <>
          <h2 ref={heading} tabIndex={-1} style={{color:t.heading,fontFamily:'var(--tm-font-display)',fontWeight:400,margin:'0 0 10px'}}>{L('Konec kola','Round complete')}</h2>
          <p style={{color:t.textSec}}>{plan.due.length ? L('K zopakování','To review') + ' · ' + plan.due.length : date ? next : ''}</p>
          <div style={row}>
            {plan.due.length > 0 && <button type="button" style={control} onClick={() => start(plan.due)}>{L('Zopakovat','Review again')}</button>}
            <button type="button" className="tm-earth-action" style={primary} onClick={() => setRound(null)}>{L('Hotovo','Done')}</button>
          </div>
        </>}
      </div>
    </CenterSheet>}
  </section>;
}
