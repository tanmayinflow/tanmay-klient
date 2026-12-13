import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceOverview } from '../src/shared/product/sourceOverview.js';
import {
  forkSource, mayEditSourceField, mergeSources, sanitizeClientSourceNote, validateCoachSources,
} from '../src/shared/product/sources.js';

const today = '2026-03-15';
const overview = (entries, options) => sourceOverview(entries, { today, ...options });
const done = (id, dateFinished, extra) => Object.freeze({ id, type:'Book', progress:'Finished', dateFinished, ...extra });
const ids = result => [...result.groups.values()].flat().map(({entry}) => entry.id);

test('completion timeline includes archived and legacy titles, grouped newest first without changing the shelf', () => {
  const shelf = Object.freeze([
    done('old', '2024-02-29', {archive:true}),
    done('year', '2026-01-01', {type:'Podcast'}),
    done('early', '2026-03-01', {progress:'Hotovo'}),
    done('archived', today, {archive:true, type:'Movie'}),
    done('reading', today, {progress:'In progress'}),
    done('waiting', today, {progress:'Odloženo'}),
  ]);
  const all = overview(shelf);
  assert.deepEqual(all.counts, {month:2, year:3, all:4});
  assert.deepEqual([...all.groups.keys()], ['2026-03', '2026-01', '2024-02']);
  assert.deepEqual(ids(all), ['archived', 'early', 'year', 'old']);
  assert.deepEqual(ids(overview(shelf, {period:'year'})), ['archived', 'early', 'year']);
  assert.deepEqual(ids(overview(shelf, {period:'month'})), ['archived', 'early']);
  assert.deepEqual(overview(shelf, {today:'2027-01-01'}).counts, {month:0, year:0, all:4});
});

test('missing, corrupt and future dates belong only to the undated group and never manufacture a completion this year', () => {
  const unknown = [undefined, '', null, 123, '2026-02-29', '2026-03-32', '15.03.2026', '2026-03-16', '2027-01-01'];
  const shelf = [...unknown.map((date,i) => done(String(i),date)), done('known', today)];
  const all = overview(shelf);
  assert.deepEqual(all.counts, {month:1, year:1, all:shelf.length});
  assert.deepEqual([...all.groups.keys()], ['2026-03','']);
  assert.deepEqual(all.groups.get('').map(({entry}) => entry.dateFinished), unknown);
  assert.ok(all.groups.get('').every(item => item.date === ''));
  for (const period of ['month', 'year']) assert.deepEqual(ids(overview(shelf,{period})), ['known']);
});

test('type filters and pagination narrow the displayed timeline while preserving totals for the other controls', () => {
  const shelf = [
    done('older', '2025-12-31', {type:'Podcast'}),
    done('book1', '2026-03-01'),
    done('film', '2026-03-02', {type:'Movie'}),
    done('book2', '2026-03-03'),
    done('misc', '2026-03-04', {type:''}),
  ];
  const result = overview(shelf, {period:'month', type:'Book', limit:1});
  assert.deepEqual(result.counts, {month:4, year:4, all:5});
  assert.deepEqual(Object.fromEntries(result.types), {Book:2, Movie:1, other:1});
  assert.equal(result.total, 2);
  assert.deepEqual(ids(result), ['book2']);
  assert.deepEqual(ids(overview(shelf, {type:'other'})), ['misc']);
  assert.deepEqual(ids(overview(shelf, {type:'Podcast',period:'month'})), []);
  assert.equal(overview([], {period:'year'}).groups.size, 0);
});

test('revisit includes marked titles at any stage in shelf order, including archives, independently of time filters', () => {
  const shelf = [
    done('waiting', '', {progress:'Ready to start',revisit:true}),
    done('plain', today, {revisit:false}),
    done('archive', '2020-01-03', {archive:true,revisit:true,type:'Movie'}),
    done('reading', '', {progress:'Reading',revisit:true,type:'Podcast'}),
    done('current', today, {revisit:true}),
  ];
  const marked = overview(shelf,{pane:'revisit',period:'month'});
  assert.deepEqual([...marked.groups.keys()], ['revisit']);
  assert.deepEqual(ids(marked), ['waiting','archive','reading','current']);
  assert.equal(marked.total, 4);
  assert.deepEqual(ids(overview(shelf,{pane:'revisit',type:'Movie'})), ['archive']);
  assert.deepEqual(ids(overview(shelf,{pane:'revisit',limit:1})), ['waiting']);
  assert.deepEqual(ids(overview(shelf)), ['plain','current','archive']);
});

test('overview search combines with filters and finds only the reader’s displayed notes, even without accents', () => {
  const entries = mergeSources([
    done('private', today, {text:'## Živá **voda**', carry:'Příští krok', author:'Karel Říha', note:'hidden field'}),
    done('unmarked', '2025-01-01', {title:'Jiný titul'}),
  ], {sources:[{id:'shared',title:'Kniha',type:'Movie',excerpt:'Živá voda'}]}, {
    shared:{progress:'Finished',dateFinished:'2026-03-02',note:'Vlastní otázka',revisit:true},
  });
  const result = overview(entries,{query:'  ziva voda ',period:'month',type:'Movie'});
  assert.deepEqual(ids(result), ['shared']);
  assert.deepEqual(result.counts, {month:2,year:2,all:2});
  assert.deepEqual(Object.fromEntries(result.types), {Book:1, Movie:1});
  for (const query of ['pristi krok', 'RIHA']) assert.deepEqual(ids(overview(entries,{query})), ['private']);
  assert.deepEqual(ids(overview(entries,{pane:'revisit',query:'vlastni otazka'})), ['shared']);
  assert.deepEqual(ids(overview(entries,{query:'jiny titul'})), ['unmarked']);
  assert.equal(overview(entries,{query:'hidden field'}).total, 0);
  assert.equal(overview(entries,{query:'   '}).total, 3);
});

test('completion date and revisit on assigned sources stay private to the current reader', () => {
  const original = Object.freeze({id:'s',title:'Assigned'});
  const doc = {sources:[original]};
  const fields = {dateFinished:today,revisit:true};
  const notes = sanitizeClientSourceNote({...fields,progress:'Finished',title:'not writable'});
  const [mine] = mergeSources([],doc,{s:notes});
  const [another] = mergeSources([],doc,{});
  const copy = forkSource(original,notes,'copy');
  assert.equal(mine.title,original.title);
  assert.equal(mine.locked,true);
  for (const [field,value] of Object.entries(fields)) {
    assert.equal(mine[field],value);
    assert.equal(copy[field],value);
    assert.equal(another[field],undefined);
    assert.equal(mayEditSourceField('client',mine,field),true);
    assert.equal(mayEditSourceField('coach',mine,field),false);
    const rejected = validateCoachSources({sources:[{...original,[field]:value}]});
    assert.equal(rejected.ok,false);
    assert.equal(Object.hasOwn(rejected.doc.sources[0],field),false);
  }
  assert.equal(overview([mine],{pane:'revisit'}).total,1);
  assert.equal(overview([another],{pane:'revisit'}).total,0);
  assert.equal(overview([another]).counts.all,0);
  assert.equal(validateCoachSources(doc).ok,true);
});

test('clearing a date or unmarking a return survives sanitization, invalid private fields are discarded', () => {
  const cleared = {dateFinished:'', revisit:false};
  assert.deepEqual(sanitizeClientSourceNote(cleared),cleared);
  for (const input of [{dateFinished:'2026-02-29',revisit:'false'}, {dateFinished:123,revisit:1}, {dateFinished:null,revisit:[]}]) {
    assert.deepEqual(sanitizeClientSourceNote(input),{});
  }
  const doc = {sources:[{id:'s',title:'Assigned'}]};
  const [entry] = mergeSources([],doc,{s:{progress:'Finished',dateFinished:today,revisit:true,...sanitizeClientSourceNote(cleared)}});
  assert.equal(overview([entry],{pane:'revisit'}).total,0);
  assert.deepEqual(overview([entry]).counts,{month:0,year:0,all:1});
});
