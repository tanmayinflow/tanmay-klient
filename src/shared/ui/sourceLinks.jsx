import React, { useEffect, useRef, useState } from 'react';
import { confidentMatch, lookupSource, metadataPatch, resolveMovie, safeSourceUrl, sourceQuery, sourceSearchLink } from '../product/sourceLookup.js';

export function SourceLinks({entry, onUpdate, theme: t, L, readOnly = false}) {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');
  const request = useRef(null);
  const key = JSON.stringify([entry.id, entry.type, entry.title, entry.url, readOnly]);
  const currentKey = useRef(key);
  currentKey.current = key;
  useEffect(() => {
    setResults([]);
    setBusy(false);
    return () => { request.current?.abort(); request.current = null; };
  }, [key]);

  const link = sourceSearchLink(entry);
  const query = sourceQuery(entry);
  const meta = entry.externalMeta;
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const supported = entry.type === 'Book' || entry.type === 'Movie';
  const style = {fontFamily:'var(--tm-font-body)', fontSize:13, color:t.text, background:'transparent', border:'1px solid '+t.border, borderRadius:8, padding:'8px 10px', minHeight:44};
  const notes = {
    saved: L('Údaje doplněny.', 'Details added.'),
    empty: L('Titul se nepodařilo najít. Zkus přesnější název nebo odkaz na titul.', 'No match found. Try a more specific title or a link to it.'),
    failed: L('Katalog se nepodařilo načíst. Zkus to znovu.', 'The catalogue could not be reached. Try again.'),
    offline: L('Pro hledání se připoj k internetu.', 'Go online to search.'),
  };

  async function find(chosen) {
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    const active = () => !ctrl.signal.aborted && request.current === ctrl && currentKey.current === key;
    setBusy(true);
    setStatus('');
    if (!chosen) setResults([]);
    try {
      if (!online) { setStatus('offline'); return; }
      const options = {signal:ctrl.signal, language:L('cs','en')};
      let selected = chosen;
      if (!selected) {
        const found = await lookupSource(entry, options);
        if (!active()) return;
        selected = confidentMatch(entry, found);
        if (!selected) {
          setResults(found);
          if (!found.length) setStatus('empty');
          return;
        }
      }
      const result = selected.detailId ? await resolveMovie(selected.detailId, options) : selected;
      if (!active()) return;
      if (!result) { setStatus('empty'); return; }
      const {matchedId: _matchedId, ...metadata} = result;
      // Final write reads the current record, preserving edits made while the catalogue was loading.
      onUpdate(record => metadataPatch(record, metadata));
      setResults([]);
      setStatus('saved');
    } catch { if (active()) setStatus('failed'); }
    finally { if (active()) setBusy(false); }
  }

  return <section aria-label={L('Odkazy a informace','Links and information')} style={{margin:'14px 0',fontFamily:'var(--tm-font-body)',fontSize:13}}>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {supported && <a href={link.url} target="_blank" rel="noopener noreferrer" style={{...style,textDecoration:'none',display:'inline-flex',alignItems:'center'}}>{L('Najít na ','Find on ')}{link.label}</a>}
      {!readOnly && supported && <button type="button" disabled={busy || (!query.title && !query.id)} onClick={() => find()} style={{...style,cursor:'pointer'}}>
        {busy ? L('Hledám…','Searching…') : L('Doplnit údaje','Find details')}
      </button>}
    </div>
    {!readOnly && <label style={{display:'block',marginTop:12}}>{L('Odkaz na titul, rozhovor nebo video','Link to title, interview or video')}<div style={{display:'flex',gap:8,marginTop:5}}>
      <input type="url" aria-label={L('Odkaz na obsah','Content link')} value={entry.url||''} onChange={event => {setStatus('');onUpdate({url:event.target.value});}} placeholder="https://…" style={{...style,minWidth:0,width:'100%'}}/>
      {safeSourceUrl(entry.url) && <a style={{...style,textDecoration:'none'}} target="_blank" rel="noopener noreferrer" href={safeSourceUrl(entry.url)}>{L('Otevřít','Open')}</a>}
    </div></label>}
    {readOnly && safeSourceUrl(entry.url) && <a href={safeSourceUrl(entry.url)} target="_blank" rel="noopener noreferrer">{L('Otevřít obsah','Open content')}</a>}
    {!readOnly && results.length > 0 && <div style={{marginTop:10}}>
      <p>{L('Vyber správný titul.','Choose the matching title.')}</p>
      {results.map((result,i) => <button key={result.url || i} type="button" disabled={busy} style={{...style,display:'block',width:'100%',textAlign:'left',marginTop:5,cursor:'pointer'}} onClick={() => find(result)}>
        <strong>{result.title}</strong><br/>{[result.author,result.year].filter(Boolean).join(' · ')}
      </button>)}
    </div>}
    {status && <p role="status" style={{color:t.textSec,fontSize:12}}>{notes[status]}</p>}
    {meta && <div style={{marginTop:10,lineHeight:1.6,color:t.textSec}}>
      <a href={safeSourceUrl(meta.url) || undefined} target="_blank" rel="noopener noreferrer" style={{color:'inherit'}}>{meta.provider}</a>
      {meta.rating != null && meta.rating !== '' && ' · ' + (meta.provider === 'Cinemeta' ? 'IMDb ' : '') + meta.rating + ' / ' + meta.scale}
      {meta.year && ' · ' + meta.year}{meta.duration && ' · ' + meta.duration}{meta.genre && ' · ' + meta.genre}
      {meta.isbn && <div>ISBN {meta.isbn}</div>}{meta.description && <p>{meta.description}</p>}
      {meta.fetchedAt && <div style={{fontSize:11}}>{L('Načteno ','Retrieved ')}{new Date(meta.fetchedAt).toLocaleDateString(L('cs-CZ','en-GB'))}</div>}
    </div>}
  </section>;
}
