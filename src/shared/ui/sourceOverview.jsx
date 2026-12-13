import React from 'react';
import { sourceOverview } from '../product/sourceOverview.js';
import { sourceCards, sourcePracticePlan } from '../product/sourcePractice.js';
import { SOURCE_ORIGIN } from '../product/sources.js';
import { tmPlain } from '../lang/text.js';
import { TmIcon } from './icons.jsx';
import { SourceCover } from './sourceCover.jsx';

const body = 'var(--tm-font-body)';
const display = 'var(--tm-font-display)';
const clamp = {display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden', overflowWrap:'anywhere'};
const small = {fontFamily:'var(--tm-font-tag)', textTransform:'uppercase', letterSpacing:'.08em', fontSize:12};
const button = {border:0, background:'transparent', fontFamily:body, cursor:'pointer', padding:0, minHeight:44};

// Keep the period and pagination in the room so a study session can return
// to the same group of titles. The library's own filters stay untouched.
export function SourceOverview({entries, pane, filters, onFilter, query, clearSearch, onOpen, onStudy,
  theme:t, L, typeLabel, glyph, imgSrc, showCovers}) {
  const returns = pane === 'revisit';
  const {period, type, limit} = filters;
  const {counts, types, groups, total} = sourceOverview(entries, {...filters, pane, query});
  const ink = t.accentInk || t.accent;
  const periods = [['month',L('Tento měsíc','This month')], ['year',L('Letos','This year')], ['all',L('Celkem','All time')]];
  const label = kind => kind === 'other' ? L('Ostatní','Other') : typeLabel(kind) || kind;
  const monthLabel = key => !key ? L('Bez data','Undated') :
    new Date(key + '-01T12:00:00').toLocaleDateString(L('cs-CZ','en-GB'), {month:'long',year:'numeric'}).replace(/^./, c => c.toUpperCase());
  const sectionName = returns ? L('K návratu','Revisit') : L('Dokončené tituly','Finished titles');
  return <section aria-label={sectionName} style={{maxWidth:760, margin:'0 auto',fontFamily:body,color:t.text}}>
    {!returns && <>
      <h2 style={{...small, fontWeight:500, color:t.textSec, margin:'12px 0 0'}}>{sectionName}</h2>
      <div role="group" aria-label={L('Období','Period')} style={{display:'grid', gridTemplateColumns:'repeat(3,minmax(0,1fr))',borderBottom:'1px solid ' + t.border}}>
        {periods.map(([id,name]) => <button type="button" key={id} aria-pressed={id === period}
          onClick={() => onFilter({period:id, type:'', limit:24})}
          style={{...button, color:id === period ? ink : t.textSec, padding:'10px 0', fontSize:13,
            borderBottom:'2px solid ' + (id === period ? ink : 'transparent')}}>
          <span style={{display:'block',fontFamily:display,fontSize:30,lineHeight:1.3,fontVariantNumeric:'tabular-nums'}}>{counts[id]}</span>
          {name}
        </button>)}
      </div>
    </>}
    {(types.size > 1 || type) && <div role="group" aria-label={L('Druh pramene','Source type')} style={{display:'flex',flexWrap:'wrap',gap:'0 12px',marginTop:4}}>
      {[['',L('Vše','All')], ...[...types.keys()].map(kind => [kind,label(kind)])].map(([kind,name]) =>
        <button type="button" key={kind} aria-pressed={kind === type}
          style={{...button,...small, color:kind === type ? ink : t.textSec}}
          onClick={() => onFilter({...filters,type:kind === type ? '' : kind,limit:24})}>
          {name}{kind && <span style={{marginLeft:5,opacity:.8}}>{types.get(kind)}</span>}
        </button>)}
    </div>}
    {!total && <div role="status" style={{padding:'22px 4px',color:t.textSec,fontSize:15,lineHeight:1.6}}>
      {query.trim() || type ? L('Žádný odpovídající pramen.','No matching sources.') :
        returns ? L('V detailu titulu klepni na „K návratu“. Tady pak najdeš titul, svou větu i postřehy.',
          'Tap “Revisit” in a title to find it here with your takeaway and notes.') :
        period === 'all' ? L('Tady se objeví tituly označené jako dokončené.','Titles marked as finished will appear here.') :
          L('Za toto období tu zatím nic není.','No titles for this period yet.')}
      {(query.trim() || type) && <button type="button" style={{...button,color:ink,display:'block'}} onClick={() => {clearSearch();onFilter({...filters,type:'',limit:24});}}>{L('Zrušit filtry','Clear filters')}</button>}
    </div>}
    {[...groups].map(([key, rows]) => <div key={key}>
      {!returns && <h3 style={{fontWeight:400,fontFamily:display,fontSize:21,color:t.heading,margin:'18px 0 2px'}}>
        {monthLabel(key)}
      </h3>}
      {!key && <div style={{fontSize:13,lineHeight:1.45,color:t.textSec,margin:'4px 0 8px'}}>
        {L('Otevři titul a doplň datum dokončení v dalších údajích.','Open a title to add its completion date under More details.')}
      </div>}
      {rows.map(({entry:e,date}) => {
        const shared = e.origin === SOURCE_ORIGIN.COACH;
        const title = e.title || L('Bez názvu','Untitled');
        const carry = returns && String(e.carry || '').trim();
        const text = (shared ? e.note : e.text) || '';
        const due = returns && sourcePracticePlan(sourceCards(text), e.cardReview).due.length;
        const note = returns && tmPlain(text).replace(/\s+/g,' ').trim();
        const meta = [label(e.type || 'other'), e.author, shared && L('Od Tanmaye','From Tanmay'), e.archive && L('Archiv','Archive')].filter(Boolean).join(' · ');
        return <div key={e.id} style={{borderBottom:'1px solid ' + t.borderSoft}}>
          <button type="button" onClick={() => onOpen(e.id)}
            style={{...button,display:'grid',width:'100%',gridTemplateColumns:'46px minmax(0,1fr) auto',alignItems:'center',columnGap:12,padding:'12px 0',color:t.text,textAlign:'left'}}>
            <span style={{display:'block',width:46,height:64,overflow:'hidden',borderRadius:5,border:'1px solid ' + t.borderSoft}}>
              <SourceCover src={showCovers ? imgSrc(e.icon) : null} category={e.category} type={e.type} theme={t} glyph={glyph(e.type)} variant="row"/>
            </span>
            <span>
              <span style={{...clamp,fontFamily:display,fontSize:18,lineHeight:1.28,color:t.heading}}>{title}</span>
              <span style={{...clamp,fontSize:13,lineHeight:1.45,marginTop:4,color:t.textSec}}>{meta}</span>
            </span>
            {date && !returns ? <time dateTime={date} style={{fontSize:13,color:t.textSec}}>
              {L(Number(date.slice(8)) + '. ' + Number(date.slice(5,7)) + '.',date.slice(8) + '/' + date.slice(5,7))}
            </time> : <TmIcon id="forward" size={14}/>}
            {carry && <span style={{...clamp,gridColumn:'1/-1',marginTop:10,color:t.heading,fontFamily:display,fontStyle:'italic',fontSize:17,lineHeight:1.4}}>{carry}</span>}
            {note && note !== carry && <span style={{...clamp,gridColumn:'1/-1',fontSize:14,color:t.textSec,lineHeight:1.5,marginTop:6}}>{note}</span>}
          </button>
          {returns && <div style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}}>
            {due > 0 && <span style={{fontSize:13,color:t.textSec}}>{L('K zopakování','To review')} · {due}</span>}
            <button type="button" aria-label={L('Studovat','Study') + ' · ' + title} onClick={() => onStudy(e.id)}
            style={{...button,display:'flex',alignItems:'center',gap:6,margin:'-4px 0 6px auto',color:ink,fontSize:14,paddingInline:6}}>
            <TmIcon id="book" size={16}/>{L('Studovat','Study')}
            </button>
          </div>}
        </div>;
      })}
    </div>)}
    {total > limit && <button type="button" style={{...button,width:'100%',color:ink,fontSize:14,marginTop:10}} onClick={() => onFilter({...filters,limit:limit+24})}>
      {L('Zobrazit další','Show more')} · {total - limit}
    </button>}
  </section>;
}
