import React, { useEffect, useRef, useState } from 'react';
import { safeSourceUrl, sourceQuery } from '../product/sourceLookup.js';
import {
  catalogueView, currentMeta, detailsPatch, findDetails, parseRating,
  siteId, siteKeys, sites, siteUrl, subject,
} from '../product/sourceCatalogues.js';
export { sourceTitleLink } from '../product/sourceCatalogues.js';

const outbound = {target:'_blank', rel:'noopener noreferrer'};
const flex = {display:'flex', alignItems:'center', gap:8, flexWrap:'wrap'};
const excerpt = text => {
  const clean = String(text || '').replace(/\s+/g,' ').trim();
  return clean.length <= 320 ? clean : clean.slice(0,319).replace(/\s+\S*$/, '') + '…';
};

export function SourceLinks({entry, onUpdate, theme: t, L, readOnly = false}) {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [suggestion, setSuggestion] = useState(null);
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState(null);
  const request = useRef(null);
  const identity = subject(entry);
  const key = JSON.stringify([entry.id, identity, entry.url, readOnly]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const ownWrite = useRef(null);
  useEffect(() => {
    if (ownWrite.current !== key) { setStatus(''); setSuggestion(null); }
    ownWrite.current = null;
    setResults([]);
    setBusy(false);
    setDraft(null);
    return () => { request.current?.abort(); request.current = null; };
  }, [key]);

  const keys = siteKeys(entry.type);
  const query = sourceQuery(entry);
  const meta = currentMeta(entry);
  const view = catalogueView(entry);
  const primary = keys[0];
  const summary = view[primary]?.description || (meta?.provider === 'Cinemeta' ? meta.description : '');
  const locale = L('cs-CZ','en-GB');
  const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString(locale) : '';
  const style = {boxSizing:'border-box',fontFamily:'var(--tm-font-body)',fontSize:13,color:t.text,background:'transparent',border:'1px solid '+t.border,borderRadius:8,padding:'8px 10px',minHeight:44};
  const action = {...style,cursor:'pointer'};
  const field = {...style,fontSize:16,minWidth:0,width:'100%',marginTop:4};
  const subtle = {...action,border:'none',color:t.textSec};
  const metaLine = [meta?.year,meta?.duration,meta?.genre,meta?.isbn && 'ISBN ' + meta.isbn].filter(Boolean).join(' · ');
  const notes = {
    saved: L('Údaje doplněny.', 'Details saved.'),
    film: L('ČSFD neposkytla hodnocení. Otevři odkaz výše a přes „Upravit“ doplň procenta.', 'ČSFD did not return a rating. Open the link above and use Edit to add the percentage.'),
    partial: L('Některé údaje chybí. Přes „Upravit“ můžeš vložit přesný odkaz nebo je doplnit ručně.', 'Some details are missing. Use Edit to add a direct link or fill them in.'),
    empty: L('Titul se nepodařilo najít. Zkus přesnější název nebo odkaz na titul.', 'No match found. Try a more specific title or a link to it.'),
    retained: L('Část údajů se nepodařilo obnovit. Zůstávají u nich původní data načtení.', 'Some details could not be refreshed and still show their original dates.'),
    failed: L('Katalog teď není dostupný. Uložené údaje zůstaly beze změny.', 'The catalogue is unavailable. Saved details are unchanged.'),
    offline: L('Pro hledání se připoj k internetu.', 'Go online to search.'),
    invalid: L('Zkontroluj odkaz a rozsah hodnocení.', 'Check the link and the rating range.'),
  };

  function apply(data) {
    const patch = detailsPatch(entry, data);
    const next = {...entry, ...patch};
    ownWrite.current = JSON.stringify([entry.id, subject(next), next.url, readOnly]);
    onUpdate(record => subject(record) === identity && record.url === entry.url ? detailsPatch(record, data) : {});
    setResults([]);
    setDraft(null);
    setSuggestion(data.suggestion || null);
    const updated = catalogueView(next);
    const complete = keys.every(k => updated[k].rating != null) && updated[primary]?.description;
    const refreshed = keys.every(k => data.rows?.[k]?.rating != null) && data.rows?.[primary]?.description;
    const manual = Object.values(data.rows || {}).some(row => row.manualRating || row.manualDescription);
    const retained = data.requested && !refreshed && !manual;
    const partial = updated.csfd?.direct && updated.csfd.rating == null && updated.imdb?.rating != null ? 'film' : 'partial';
    setStatus(data.suggestion ? '' : !complete ? partial : retained ? 'retained' : 'saved');
  }

  async function find(chosen, override) {
    if (readOnly || busy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return; }
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    const active = () => !ctrl.signal.aborted && request.current === ctrl && currentKey.current === key;
    setBusy(true);
    setStatus('');
    setSuggestion(null);
    if (!chosen) setResults([]);
    try {
      const data = await findDetails(entry, {signal:ctrl.signal, language:L('cs','en'), chosen, override});
      if (!active()) return;
      if (data.choices) {
        setResults(data.choices);
        if (!data.choices.length) setStatus('empty');
      } else if (data.suggestion && !data.base) {
        setSuggestion(data.suggestion);
      } else if (override && !data.rows?.[override.site] && !(override.site === 'imdb' && data.base)) {
        setStatus('failed');
      } else if (data.base || Object.keys(data.rows || {}).length) apply(data);
      else setStatus('failed');
    } catch { if (active()) setStatus('failed'); }
    finally { if (active()) setBusy(false); }
  }

  function edit(site) {
    setResults([]);
    setStatus('');
    setSuggestion(null);
    setDraft(site ? {site, url:siteUrl(site,view[site].id), rating:'', description:''} : null);
  }

  function saveDraft() {
    const {site, url, rating, description} = draft;
    const id = siteId(site, url);
    const number = parseRating(site, rating);
    if ((url.trim() && !id) || (rating.trim() && number == null)) { setStatus('invalid'); return; }
    if (!rating.trim() && !description.trim()) {
      if (id) return find(null,{site,id});
      setStatus('invalid');
      return;
    }
    const row = {id, rating:number, description:description.trim(), manualRating:number != null,
      manualDescription:!!description.trim(), fetchedAt:new Date().toISOString()};
    apply({rows:{[site]:row}, requested:site, id});
  }

  return <section aria-label={L('Odkazy a informace','Links and information')} style={{margin:'14px 0',fontFamily:'var(--tm-font-body)',fontSize:13,color:t.text,overflowWrap:'anywhere'}}>
    {keys.length > 0 && <>
      <div style={{display:'grid',gridTemplateColumns:'repeat('+keys.length+', minmax(0,1fr))',gap:12}}>
        {keys.map(site => {
          const row = view[site];
          const info = sites[site];
          const value = row.rating == null ? '—' : row.rating.toLocaleString(locale,{maximumFractionDigits:2}) + (site === 'csfd' ? ' %' : ' / ' + info.scale);
          const hint = (row.direct ? L('Otevřít na ', 'Open on ') : L('Najít na ','Find on ')) + info.name;
          return <a key={site} href={row.url} {...outbound} title={hint} aria-label={hint + ' · ' + value} style={{display:'block',textDecoration:'none',color:t.textSec,minHeight:44,padding:'4px 0'}}>
            <span>{info.name} <span aria-hidden="true">↗</span></span>
            <strong style={{display:'block',fontFamily:'var(--tm-font-display)',fontSize:21,fontWeight:500,color:t.heading,marginTop:3,fontVariantNumeric:'tabular-nums'}}>{value}</strong>
            {row.rating != null && <span style={{fontSize:11}}>{[row.manualRating ? L('Ručně','Manual') : row.viaCinemeta ? 'Cinemeta' : '', date(row.ratingAt || row.fetchedAt || meta?.fetchedAt)].filter(Boolean).join(' · ')}</span>}
          </a>;
        })}
      </div>
      {summary && <p style={{margin:'10px 0',fontSize:14,lineHeight:1.55}}>
        {excerpt(summary)}{' '}
        <span style={{fontSize:12,color:t.textSec}}>· {view[primary].description ? sites[primary].name : 'Cinemeta'}{view[primary].manualDescription ? L(' (ručně)',' (manual)') : ''}</span>
      </p>}
      {meta?.provider && <div style={{fontSize:12,lineHeight:1.55,color:t.textSec,margin:'6px 0 10px'}}>
        {metaLine && <div>{metaLine}</div>}
        {meta.provider !== 'Cinemeta' && <a href={safeSourceUrl(meta.url) || undefined} {...outbound} style={{color:'inherit'}}>{meta.provider}{meta.rating != null && ' · ' + meta.rating.toLocaleString(locale) + ' / ' + meta.scale}</a>}
      </div>}
      {!readOnly && !draft && <div style={{...flex,marginTop:8}}>
        <button type="button" disabled={busy || (!query.title && !query.id && !query.csfdId && !entry.isbn && !keys.some(k => view[k].id))} onClick={() => find()} style={action}>
          {busy ? L('Hledám…','Searching…') : meta ? L('Aktualizovat údaje','Refresh details') : L('Doplnit údaje','Find details')}
        </button>
        <button type="button" disabled={busy} onClick={() => edit(view.csfd?.direct && view.csfd.rating == null && view.imdb?.rating != null ? 'csfd' : primary)} style={subtle}>{L('Upravit','Edit')}</button>
      </div>}
      {!readOnly && draft && <div style={{marginTop:8,display:'grid',gap:10}}>
        {keys.length > 1 && <div style={flex}>{keys.map(site => <button key={site} type="button" disabled={busy} aria-pressed={draft.site === site} onClick={() => {if (draft.site !== site) edit(site);}} style={{...action,borderColor:draft.site === site ? t.accent : t.border}}>{sites[site].name}</button>)}</div>}
        <label>{L('Přímý odkaz na ','Direct link on ')}{sites[draft.site].name}
          <input type="url" disabled={busy} value={draft.url} onChange={event => setDraft({...draft,url:event.target.value})} placeholder={sites[draft.site].path+'…'} style={field}/>
        </label>
        <label>{L('Hodnocení','Rating')} {draft.site === 'csfd' ? '(%)' : '/ ' + sites[draft.site].scale}
          <input inputMode="decimal" disabled={busy} value={draft.rating} placeholder={view[draft.site].rating?.toLocaleString(locale) ?? '—'} onChange={event => setDraft({...draft,rating:event.target.value})} style={field}/>
        </label>
        {draft.site !== 'csfd' && <label>{L('Krátký popis','Short description')}
          <textarea maxLength={320} rows={3} disabled={busy} value={draft.description} onChange={event => setDraft({...draft,description:event.target.value})} placeholder={L('Volitelně','Optional')} style={{...field,resize:'vertical'}}/>
        </label>}
        <div style={flex}>
          <button type="button" disabled={busy} style={action} onClick={saveDraft}>{busy ? L('Hledám…','Searching…') : draft.rating.trim() || draft.description.trim() ? L('Uložit','Save') : L('Načíst z odkazu','Load from link')}</button>
          <button type="button" style={subtle} onClick={() => {request.current?.abort();setBusy(false);edit(null);}}>{L('Zrušit','Cancel')}</button>
        </div>
      </div>}
    </>}
    {!readOnly && results.length > 0 && <div style={{marginTop:10}}>
      <p>{L('Vyber správný titul.','Choose the matching title.')}</p>
      {results.map((result,i) => <button key={result.url || i} type="button" disabled={busy} style={{...action,display:'block',width:'100%',textAlign:'left',marginTop:5}} onClick={() => find(result)}>
        <strong>{result.title}</strong><br/>{[result.author,result.year].filter(Boolean).join(' · ')}
      </button>)}
    </div>}
    {!readOnly && suggestion && <div style={{marginTop:10}}>
      <p>{L('Je to stejná kniha na Goodreads?', 'Is this the same book on Goodreads?')}</p>
      <a style={{color:t.textSec,display:"block",marginBottom:8}} {...outbound} href={siteUrl("goodreads",suggestion.id)}>{suggestion.title} ↗</a>
      {suggestion.rating != null && <span>{suggestion.rating.toLocaleString(locale)} / 5</span>}
      {suggestion.description && <p style={{lineHeight:1.55}}>{excerpt(suggestion.description)}</p>}
      <button type="button" style={action} onClick={() => apply({rows:{goodreads:suggestion}})}>{L('Přiřadit','Match')}</button>
      <button type="button" style={subtle} onClick={() => setSuggestion(null)}>{L('Ne','No')}</button>
    </div>}
    {status && <p role="status" style={{color:t.textSec,fontSize:12,lineHeight:1.5}}>{notes[status]}</p>}
    {!readOnly && <label style={{display:'block',marginTop:12}}>{L('Odkaz na titul, rozhovor nebo video','Link to title, interview or video')}<div style={{display:'flex',gap:8,marginTop:5}}>
      <input type="url" aria-label={L('Odkaz na obsah','Content link')} value={entry.url||''} onChange={event => {setStatus('');onUpdate({url:event.target.value});}} placeholder="https://…" style={{...field,marginTop:0}}/>
      {safeSourceUrl(entry.url) && <a style={{...action,textDecoration:'none',display:'inline-flex',alignItems:'center'}} {...outbound} href={safeSourceUrl(entry.url)}>{L('Otevřít','Open')}</a>}
    </div></label>}
    {readOnly && safeSourceUrl(entry.url) && <a href={safeSourceUrl(entry.url)} {...outbound}>{L('Otevřít obsah','Open content')}</a>}
  </section>;
}
