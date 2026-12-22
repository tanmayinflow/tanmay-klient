import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceRatings, sortSite, ratingText } from '../src/shared/product/sourceRatings.js';
import { subject } from '../src/shared/product/sourceCatalogues.js';

function rated(title, values, fields = {}) {
  const entry = {title, type:'Movie', ...fields};
  const catalogues = Object.fromEntries(Object.entries(values).map(([k, rating]) => [k,{rating,manualRating:true}]));
  return Object.freeze({...entry, externalMeta:{subject:subject(entry), catalogues}});
}

const entries = [
  {title:'Missing',type:'Movie',score:10,star:true},
  rated('A',{imdb:'6,9',csfd:85},{score:9}),
  rated('B',{imdb:8.1,csfd:'75%'},{score:1}),
  rated('C',{imdb:0,csfd:0},{star:true}),
  rated('D',{goodreads:'4.25 / 5',imdb:10},{type:'Book'}),
  rated('E',{goodreads:4.7},{type:'Book'}),
  {title:'Other',type:'Podcast'},
];
function run(sort, filter) {
  const ratings = sourceRatings(entries,sort,filter);
  const items = entries.filter(ratings.matches);
  if (ratings.compare) items.sort(ratings.compare);
  return items.map(x => x.title);
}
test('catalogue order respects the original scale and always puts missing, unverified and unrelated titles last', () => {
  assert.deepEqual(run('imdb'), ['B','A','C','Missing','D','E','Other']);
  assert.deepEqual(run('imdbAsc'), ['C','A','B','Missing','D','E','Other']);
  assert.deepEqual(run('csfd').slice(0,3), ['A','B','C']);
  assert.deepEqual(run('goodreadsAsc').slice(0,2), ['D','E']);
  assert.equal(sortSite('score'),undefined);
  assert.equal(sortSite('constructor'),undefined);
});
test('a provider threshold is inclusive and independent of ordering, zero is distinct from unrated', () => {
  assert.deepEqual(run('manual',{site:'imdb',min:0}), ['A','B','C']);
  assert.deepEqual(run('imdb',{site:'csfd',min:75}), ['B','A']);
  assert.deepEqual(run('csfd',{site:'imdb',min:7}), ['B']);
  assert.deepEqual(run('goodreads',{site:'goodreads',min:4.25}), ['E','D']);
  assert.deepEqual(run('goodreads',{site:'goodreads',min:5}), []);
  assert.equal(ratingText('goodreads',4.25,'cs'),'4,25/5');
  assert.equal(ratingText('csfd',0,'cs'),'0 %');
});
test('the list uses the same validated values as the title detail and ignores a renamed title', () => {
  const old = {title:'Movie',type:'Movie',externalMeta:{title:'Movie',provider:'Cinemeta',rating:7.8}};
  const stale = {...entries[2],title:'Wrong movie'};
  const ratings = sourceRatings([old,stale],'imdb',{site:'imdb',min:7});
  assert.equal(ratings.label(old,'cs'),'IMDb 7,8/10');
  assert.ok(ratings.matches(old));
  assert.equal(ratings.matches(stale),false);
  assert.equal(ratings.label(stale,'cs'),'IMDb —');
});
