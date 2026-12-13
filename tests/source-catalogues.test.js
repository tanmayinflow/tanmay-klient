import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogueView, currentMeta, detailsPatch, findDetails, parseRating,
  siteId, sourceTitleLink,
} from '../src/shared/product/sourceCatalogues.js';
import { confidentMatch, sourceQuery } from '../src/shared/product/sourceLookup.js';

const movie = {id:'m', type:'Movie', title:'Example', text:'my note', carry:'my quote', score:'5', url:'https://example.test/stream?token=mine'};
const book = {id:'b',type:'Book', title:'A book', score:'7'};
const film = {id:'tt0133093',name:'Example',type:'movie',director:['Director'],year:'1999',description:'Secondary synopsis',imdbRating:'8.2'};
const fetchedAt = '2026-01-02T03:04:05.000Z';
const imdb = {id:film.id,title:'Example',description:'Short synopsis',rating:8.7,fetchedAt};
const csfd = {id:'9499',title:'Příklad',rating:92,fetchedAt};
const goodreads = {id:'123',title:'A book',description:'A short description.',rating:4.29,fetchedAt};
const doc = {key:'OL1W',title:'A book',id_goodreads:['123'],author_name:['Author'],isbn:['9780140328721'],ratings_average:3.85};
const update = (entry, data) => ({...entry,...detailsPatch(entry,data)});

test('one choice records both movie scales and the requested synopsis while preserving personal data', async () => {
  const calls = [];
  const data = await findDetails(movie,{fetcher: async (url, opts) => {
    calls.push(url);
    assert.doesNotMatch(url,/my note|mine|my quote|token/i);
    if (url.includes('/catalog/')) return Response.json({metas:[film]});
    if (url.includes('/meta/')) return Response.json({meta:film});
    assert.equal(url,'/api/source-catalogue?imdb=tt0133093');
    assert.equal(opts.credentials,'same-origin');
    return Response.json({imdb,csfd,goodreads});
  }});
  assert.equal(calls.length,3);
  const saved = update(movie,data);
  for (const k of ['score','title','text','carry','url']) assert.equal(saved[k],movie[k]);
  assert.equal(saved.author,'Director');
  const view = catalogueView(saved);
  assert.equal(view.imdb.rating,8.7);
  assert.equal(view.csfd.rating,92);
  assert.equal(view.goodreads,undefined);
  assert.equal(view.imdb.description,imdb.description);
  assert.equal(sourceTitleLink(saved).url,'https://www.imdb.com/title/tt0133093/');
  assert.equal(view.csfd.url,'https://www.csfd.cz/film/9499/');
  for (const patch of [{type:'Book'},{title:'Else'},{author:'Other'},{year:2000},{url:'https://www.imdb.com/title/tt1234567/'}]) {
    assert.equal(currentMeta({...saved,...patch}),null);
  }
  assert.ok(currentMeta({...saved,url:'https://example.test/second-stream'}));
});

test('Goodreads is independent of Open Library and of the user’s score', async () => {
  const data = await findDetails(book,{fetcher:async url => {
    if (url.startsWith('https://openlibrary.org/')) {
      assert.match(url,/id_goodreads/);
      return Response.json({docs:[doc]});
    }
    assert.equal(url,'/api/source-catalogue?goodreads=123');
    return Response.json({goodreads});
  }});
  const saved = update(book,data);
  assert.equal(saved.externalMeta.rating,3.85);
  assert.equal(saved.score,'7');
  assert.equal(catalogueView(saved).goodreads.rating,4.29);
  assert.equal(catalogueView(saved).goodreads.description,goodreads.description);
  assert.equal(sourceTitleLink(saved).url,'https://www.goodreads.com/book/show/123');
  assert.equal(catalogueView({...book,externalMeta:{provider:'Open Library',rating:3.85}}).goodreads.rating,null);
});

test('declining a different Goodreads title never silently approves it on refresh, including via ISBN', async () => {
  const options = {fetcher:async url => url.startsWith('https://openlibrary.org/')
    ? Response.json({docs:[doc]}) : Response.json({goodreads:{...goodreads,title:'Different work'}})};
  const first = await findDetails(book,options);
  assert.ok(first.suggestion);
  const saved = update(book,first);
  assert.equal(catalogueView(saved).goodreads.direct,false);
  const second = await findDetails(saved,options);
  assert.equal(second.suggestion.title,'Different work');
  assert.equal(second.rows,undefined);
  const accepted = update(saved,{rows:{goodreads:second.suggestion}});
  assert.equal(catalogueView(accepted).goodreads.rating,4.29);
});

test('exact ČSFD and Goodreads URLs resolve independently of other providers and strip user parameters', async () => {
  for (const [type,title,parameter,rows] of [
    ['Movie','https://www.csfd.cz/film/9499-matrix/prehled/?user=secret','csfd=9499',{csfd,imdb}],
    ['Book','https://www.goodreads.com/book/show/123.A_Book?user=secret','goodreads=123',{goodreads}],
  ]) {
    const source = {type,title};
    const data = await findDetails(source,{fetcher:async url => {
      assert.ok(!url.includes('secret'));
      if (url.startsWith('https://openlibrary.org/')) throw Error('offline');
      assert.equal(url,'/api/source-catalogue?'+parameter);
      return Response.json(rows);
    }});
    const saved = update(source,data);
    assert.equal(saved.title,type==='Movie' ? imdb.title : goodreads.title);
    assert.ok(!saved.url.includes('secret'));
    assert.equal(catalogueView(saved)[type==='Movie'?'csfd':'goodreads'].direct,true);
  }
  assert.equal(sourceQuery({type:'Movie',title:'https://notcsfd.cz/film/9499/'}).csfdId,'');
  assert.equal(siteId('csfd','https://www.imdb.com/title/tt0133093/'),'');
});

test('partial results, manual corrections and old Cinemeta entries retain provenance', () => {
  const saved = update(movie,{rows:{imdb,csfd}});
  const newer = '2026-02-02T03:04:05.000Z';
  const refresh = update(saved,{rows:{imdb:{...imdb,rating:null,description:'New',fetchedAt:newer}}});
  const view = catalogueView(refresh);
  assert.equal(view.imdb.rating,8.7);
  assert.equal(view.imdb.ratingAt,fetchedAt);
  assert.equal(view.imdb.description,'New');
  assert.equal(view.csfd.rating,92);
  const revised = update(refresh,{rows:{csfd:{id:'789',rating:83,manualRating:true,fetchedAt:newer}}});
  assert.equal(catalogueView(revised).imdb.rating,8.7);
  assert.equal(catalogueView(revised).csfd.manualRating,true);
  const different = update(revised,{rows:{imdb:{...imdb,id:'tt1111111'}}});
  assert.equal(catalogueView(different).csfd.rating,null);
  const legacy = catalogueView({...movie,externalMeta:{provider:'Cinemeta',rating:8.2,description:'Cinemeta only'}});
  assert.equal(legacy.imdb.viaCinemeta,true);
  assert.equal(legacy.imdb.description,undefined);
  assert.equal(legacy.imdb.rating,8.2);
});

test('ambiguous works, out-of-range values and cancelled or offline lookups never auto-fill', async () => {
  assert.equal(confidentMatch({...movie,author:'Someone else'},[{title:'Example',author:'Director'}]),null);
  for (const [site,raw] of [['imdb','10.1'],['csfd',101],['goodreads','5.1'],['csfd','2.1'],['imdb',''],['imdb',null]]) {
    assert.equal(parseRating(site,raw),null);
  }
  assert.equal(parseRating('goodreads','4,21'),4.21);
  assert.equal(parseRating('csfd','0'),0);
  let calls = 0;
  const fetcher = async () => { calls++; throw Error('network'); };
  await findDetails(movie,{online:false,fetcher});
  await findDetails(movie,{signal:AbortSignal.abort(),fetcher});
  await findDetails({type:'Podcast',title:'Example'},{fetcher});
  assert.equal(calls,0);
});

test('unavailable previews keep the cross-link and the separate Cinemeta fallback, including on refresh', async () => {
  const linked = {imdb:film.id,csfd:'9499'};
  const source = {...movie,url:'https://www.csfd.cz/film/9499/'};
  const fetcher = async url => url.startsWith('/api/') ? Response.json({linked}) : Response.json({meta:film});
  const entry = update(source, await findDetails(source,{fetcher}));
  const view = catalogueView(entry);
  assert.equal(view.imdb.rating,8.2);
  assert.equal(view.imdb.viaCinemeta,true);
  assert.equal(view.csfd.rating,null);
  assert.equal(view.csfd.url,source.url);
  const corrected = update(entry,{rows:{csfd:{id:'9499',rating:90,manualRating:true}}});
  const refreshed = update(corrected,await findDetails(corrected,{fetcher}));
  assert.equal(catalogueView(refreshed).csfd.rating,90);
  assert.equal(parseRating('csfd','90 %'),90);
  assert.equal(parseRating('imdb','8,7 / 10'),8.7);
  assert.equal(parseRating('goodreads','4.21 / 5'),4.21);
});

test('a different edition with exactly the same title still requires reader confirmation', async () => {
  const entry = {...book,url:'https://www.goodreads.com/book/show/111'};
  const data = await findDetails(entry,{fetcher:async url => url.startsWith('/api/')
    ? Response.json({candidate:{...goodreads,candidateFor:'111'}}) : Response.json({docs:[]})});
  assert.equal(data.suggestion.id,'123');
  assert.equal(data.rows,undefined);
  const saved = update(entry,{rows:{goodreads:data.suggestion}});
  assert.equal(catalogueView(saved).goodreads.rating,4.29);
  assert.equal(sourceTitleLink(saved).url,'https://www.goodreads.com/book/show/123');
});
