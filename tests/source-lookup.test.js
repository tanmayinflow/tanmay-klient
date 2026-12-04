import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confidentMatch, lookupSource, metadataPatch, resolveMovie, safeSourceUrl, sourceQuery, sourceSearchLink } from '../src/shared/product/sourceLookup.js';
import { EDITOR_CHOICES, editorInk } from '../src/shared/ui/editorPalette.js';

const response = data => ({ok:true, json:async () => data});
const movie = {id:'tt0133093', type:'movie', name:'The Matrix', director:['A','B'], year:1999, runtime:'136 min', imdbRating:'8.7'};

test('source links reject active schemes, unrelated hosts, and credentials', () => {
  for (const x of ['javascript:alert(1)','data:text/html,x','https://user:pass@example.org']) assert.equal(safeSourceUrl(x),'');
  assert.equal(safeSourceUrl('https://example.org/video'),'https://example.org/video');
  assert.match(sourceSearchLink({title:'A & B',type:'Movie'}).url,/A%20%26%20B/);
  assert.equal(sourceQuery({title:'https://example.org/private?a=secret',type:'Book'}).title,'');
  assert.equal(sourceQuery({title:'X',url:'https://notimdb.com/title/tt0133093/',type:'Movie'}).id,'');
});

test('metadata preserves the score, writing, author, personal title and uploaded cover', () => {
  const p = metadataPatch({title:'My title',author:'Own',score:9,text:'Mine',icon:{r2id:'existing'}},{title:'External',author:'External',rating:4,cover:'https://example.org/cover.jpg',year:'2000'});
  for (const k of ['author','score','text','icon','title']) assert.equal(p[k],undefined);
  assert.equal(p.year,'2000');
  assert.equal(p.externalMeta.rating,4);
  const fromLink = metadataPatch({title:'https://www.imdb.com/title/tt0133093/',type:'Movie'},{title:'The Matrix'});
  assert.equal(fromLink.title,'The Matrix');
  assert.equal(fromLink.url,'https://www.imdb.com/title/tt0133093/');
});

test('Open Library lookup uses real source and scale, sending only the title', async () => {
  const found = await lookupSource({type:'Book',title:'Example',author:'My addition',text:'My notes'}, {language:'cs',fetcher:async (url,opts) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('lang'),'cs');
    assert.equal(params.get('title'),'Example');
    assert.equal(params.has('author'),false);
    assert.equal(opts.credentials,'omit');
    return response({docs:[{key:'OL1W',title:'Example',author_name:['A'],cover_i:12,ratings_average:4.234,first_publish_year:2020}]});
  }});
  assert.equal(found[0].provider,'Open Library');
  assert.equal(found[0].url,'https://openlibrary.org/works/OL1W');
  assert.equal(found[0].scale,5);
  assert.equal(found[0].rating,4.23);
  assert.match(found[0].cover,/12-M.jpg$/);
});

test('Goodreads URL is matched by its numeric ID and never fetched as a remote URL', async () => {
  const entry = {type:'Book',title:'',url:'https://www.goodreads.com/book/show/4671.The_Great_Gatsby?private=ignored'};
  const found = await lookupSource(entry,{fetcher:async url => {
    const req = new URL(url);
    assert.equal(req.hostname,'openlibrary.org');
    assert.equal(req.searchParams.get('q'),'id_goodreads:4671');
    assert.ok(!url.includes('private'));
    return response({docs:[{key:'/works/OL1W',title:'The Great Gatsby'}]});
  }});
  assert.equal(confidentMatch(entry,found).title,'The Great Gatsby');
});

test('an unavailable Open Library still permits a book lookup by a Goodreads title slug', async () => {
  const entry = {type:'Book',title:'https://www.goodreads.com/book/show/4671.The_Great_Gatsby'};
  const found = await lookupSource(entry,{language:'cs',fetcher:async url => {
    const req = new URL(url);
    if (req.hostname === 'openlibrary.org') throw Error('network');
    assert.equal(req.hostname,'itunes.apple.com');
    assert.equal(req.searchParams.get('country'),'cz');
    assert.equal(req.searchParams.get('term'),'The Great Gatsby');
    return response({results:[{trackId:1,trackName:'The Great Gatsby',artistName:'F. Scott Fitzgerald',releaseDate:'2000-01-01',trackViewUrl:'https://books.apple.com/book/id1'}]});
  }});
  assert.equal(confidentMatch(entry,found).provider,'Apple Books');
  assert.equal(found[0].author,'F. Scott Fitzgerald');
});

test('IMDb URL or ID retrieves a movie without any key, including director and external rating', async () => {
  for (const entry of [{type:'Movie',title:'tt0133093'},{type:'Movie',title:'',url:'https://www.imdb.com/title/tt0133093/?private=x'}]) {
    const rows = await lookupSource(entry,{fetcher:async url => {
      assert.equal(url,'https://v3-cinemeta.strem.io/meta/movie/tt0133093.json');
      return response({meta:movie});
    }});
    const result = confidentMatch(entry,rows);
    assert.equal(result.author,'A, B'); assert.equal(result.year,'1999');
    assert.equal(result.rating,8.7); assert.equal(result.provider,'Cinemeta');
  }
  assert.equal(await resolveMovie('tt0133093',{fetcher: async () => response({meta:{...movie,id:'tt7654321'}})}),null);
});

test('title matches distinguish releases, unambiguous exact matches fill automatically', async () => {
  const entry = {type:'Movie',title:'The Matrix'};
  const rows = await lookupSource(entry,{fetcher:async url => {
    assert.equal(url,'https://v3-cinemeta.strem.io/catalog/movie/top/search=The%20Matrix.json');
    return response({metas:[movie,{...movie,id:'tt7654321',year:'2001'}]});
  }});
  assert.equal(confidentMatch(entry,rows),null);
  assert.equal(confidentMatch({...entry,year:1999},rows)?.detailId,'tt0133093');
  assert.equal(confidentMatch({...entry,title:'The Matrix Revolutions'},[rows[0]]),null);
  assert.equal(confidentMatch(entry,[rows[0]]).detailId,'tt0133093');
});

test('no provider requests offline or for a blank title, and failures are distinct from no match', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw Error('network'); };
  assert.deepEqual(await lookupSource({type:'Book',title:'X'},{online:false,fetcher}),[]);
  assert.deepEqual(await lookupSource({type:'Movie',title:''},{fetcher}),[]);
  assert.equal(calls,0);
  await assert.rejects(lookupSource({type:'Movie',title:'X'},{fetcher}));
  assert.deepEqual(await lookupSource({type:'Movie',title:'X'},{fetcher:async () => response({metas:[]})}),[]);
});

test('four new inks remain distinct and legacy inks still render',()=>{assert.equal(EDITOR_CHOICES.length,4);for(const mode of ['light','dark']){const t={mode,material:'landscape'};assert.equal(new Set(EDITOR_CHOICES.map(x=>editorInk(x,t))).size,4);for(const x of ['sage','sand',...EDITOR_CHOICES])assert.match(editorInk(x,t),/^#[a-f\d]{6}$/i)}});
