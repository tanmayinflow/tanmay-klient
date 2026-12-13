import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as practice from '../src/shared/product/sourcePractice.js';
import { mayEditSourceField, mergeSources, sanitizeClientSourceNote, validateCoachSources } from '../src/shared/product/sources.js';

const {appendSourceCard, sourceCards, markSourceCard, nextSourceRound, sanitizeCardReview, sourcePracticePlan} = practice;
const notes = 'A paragraph\n?? First :: One\n?? Second :: Two';
const cards = sourceCards(notes);
const [first, second] = cards;

test('practice uses existing editor lines including alignment and formatting, without exposing incomplete rows', () => {
  const text = 'Text ?? not a card :: ignore\n?? **First** :: One\r\n{^r}?? Second :: {h|plum}Two{/h}\n?? First :: One\n?? Blank :: \n?? Missing\n';
  assert.deepEqual(sourceCards(text),cards);
  assert.equal(first.question,'First');
  assert.equal(first.answer,'One');
  assert.equal(second.answer,'Two');
  assert.notEqual(first.id, second.id);
  assert.equal(sourceCards('?? First :: Changed')[0].id === first.id,false);
  assert.equal(sourceCards('?? When :: 1. 5. 2025')[0].answer,'1. 5. 2025');
  const added = appendSourceCard('Before\n\n','How ::\n far?','One\n two :: three');
  assert.equal(added.text,'Before\n\n?? How : far? :: One two :: three');
  assert.equal(sourceCards(added.text)[0].answer,'One two :: three');
  assert.deepEqual(appendSourceCard(notes,'First','One'),{error:'duplicate'});
  assert.deepEqual(appendSourceCard(notes,'Empty',' '),{error:'empty'});
  assert.deepEqual(appendSourceCard('x'.repeat(19999),'Question','Answer',true),{error:'full'});
});

test('days are local calendar dates, early review is optional, and missed cards get exactly one extra pass', () => {
  const start = '2026-03-28';
  const original = Object.freeze({});
  let state = markSourceCard(cards,original,first.id,true,start);
  assert.deepEqual(state[first.id],{level:1,due:'2026-03-29'});
  assert.deepEqual(sourcePracticePlan(cards,state,start),{due:[second.id],all:[second.id,first.id],next:'2026-03-29'});
  assert.deepEqual(markSourceCard(cards,state,first.id,true,start),state);
  state = markSourceCard(cards,state,first.id,true,'2026-03-29');
  assert.deepEqual(state[first.id],{level:2,due:'2026-04-01'});
  state = markSourceCard(cards,state,second.id,true,'2026-03-29');
  assert.deepEqual(sourcePracticePlan(cards,state,'2026-03-29').due,[]);
  assert.deepEqual(sourcePracticePlan(cards,state,'2026-04-01').due,[first.id,second.id]);
  assert.deepEqual(markSourceCard(cards,state,first.id,false,'2026-03-29'),{[second.id]:state[second.id]});
  assert.deepEqual(markSourceCard([first],state,first.id,true,'2026-03-29'),{[first.id]:state[first.id]});
  const initial = {ids:[first.id,second.id],initial:2,index:0,revealed:true};
  let round = nextSourceRound(initial,false);
  assert.equal(round.revealed,false);
  assert.deepEqual(round.ids,[first.id,second.id,first.id]);
  round = nextSourceRound(nextSourceRound(round,true),false);
  assert.equal(round.index,round.ids.length);
  assert.deepEqual(initial.ids,[first.id,second.id]);
});

test('only the private review schedule survives repeated saves on a coach source', () => {
  const original = {id:'sample',title:'Book',excerpt:'?? Coach :: excluded'};
  const doc = {sources:[original]};
  const own = {note:notes, carry:'Takeaway'};
  const [shared] = mergeSources([],doc,{sample:own});
  assert.ok(mayEditSourceField('client',shared,'cardReview'));
  assert.ok(!mayEditSourceField('coach',shared,'cardReview'));
  const scheduled = markSourceCard(cards,{},first.id,true,'2026-06-01');
  const persisted = sanitizeClientSourceNote({...own, cardReview:scheduled});
  const [restored] = mergeSources([],doc,{sample:JSON.parse(JSON.stringify(persisted))});
  const twice = sanitizeClientSourceNote({...persisted, cardReview:markSourceCard(cards,restored.cardReview,second.id,true,'2026-06-02')});
  assert.equal(twice.note,notes);
  assert.equal(twice.carry,own.carry);
  assert.deepEqual(twice.cardReview[first.id],scheduled[first.id]);
  assert.equal(twice.cardReview[second.id].due,'2026-06-03');
  assert.doesNotMatch(JSON.stringify(twice.cardReview),/First|One|Second|Two|Takeaway|Coach/);
  assert.deepEqual(sanitizeCardReview({
    invalid:{level:1,due:'2026-06-03'},
    [first.id]:{level:1,due:'2026-02-31'},
    [second.id]:{level:8,due:'2026-06-03'}
  }),{});
  assert.deepEqual(sanitizeCardReview({[first.id]:{...scheduled[first.id], note:'text'}}),scheduled);
  assert.equal(original.cardReview,undefined);
  assert.equal(validateCoachSources({sources:[{...original,cardReview:scheduled}]}).ok,false);
});

// Exercise the component with the same functional patch shape used in the two apps.
function harness(shared, english) {
  const jsx = readFileSync(new URL('../src/shared/ui/sourcePractice.jsx',import.meta.url),'utf8');
  const code = ts.transpileModule(jsx,{compilerOptions:{
    jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true,
  }}).outputText;
  const state = [], mod = {exports:{}};
  let slot;
  const hooks = {...React,useMemo:fn=>fn(),useEffect:()=>{},useRef:value=>({current:value}),useState:value=>{
    const i = slot++;
    if (i >= state.length) state[i]=value;
    return [state[i],next=>{state[i]=next;}];
  }};
  vm.runInNewContext(code,{module:mod,exports:mod.exports,require:id=>id==='react'?hooks:id.endsWith('sourcePractice.js')?practice:{TmIcon:()=>null}});
  const entry = {id:'example', text:shared ? '?? Canonical :: must remain absent' : notes, note:shared ? notes : '', studyProgress:{chapter:3}};
  const patches = [];
  const render = () => {
    slot=0;
    const tree = mod.exports.SourcePractice({entry,noteText:shared?entry.note:entry.text,shared,
      theme:{}, L:(cs,en)=>english ? en : cs, CenterSheet:()=>null, CardForm:()=>null,
      onUpdate:change=>{
        const patch = typeof change === 'function' ? change(entry) : change;
        patches.push(patch);
        Object.assign(entry,patch);
      }});
    const buttons = [];
    let save;
    function inspect(el) {
      if (!el) return '';
      if (Array.isArray(el)) return el.map(inspect).join('');
      if (typeof el !== 'object') return String(el);
      const content = inspect(el.props.children);
      if (el.type==='button') buttons.push({text:content,click:el.props.onClick});
      if (el.props.onUloz) save=el.props.onUloz;
      return content;
    }
    const text=inspect(tree);
    return {text,save,click:name=>{
      const target = buttons.find(btn=>btn.text===name);
      assert.ok(target,'missing button '+name);
      target.click();
    }};
  };
  return {render,entry,patches};
}

for (const shared of [false,true]) test('answers stay hidden until requested and grading saves only review dates · '+(shared?'shared':'own'), () => {
  const {render,entry,patches} = harness(shared,shared);
  const title = shared?'Practice':'Procvičit';
  render().click(title+' · 2');
  const firstView = render();
  assert.match(firstView.text,/First/);
  assert.doesNotMatch(firstView.text,/One|Two|Canonical/);
  firstView.click(shared?'Show answer':'Ukázat odpověď');
  assert.match(render().text,/One/);
  assert.equal(patches.length,0);
  render().click(shared?'Got it':'Umím');
  assert.doesNotMatch(render().text,/One|Two/);
  assert.match(render().text,/Second/);
  render().click(shared?'Show answer':'Ukázat odpověď');
  render().click(shared?'Got it':'Umím');
  assert.match(render().text,shared?/Round complete/:/Konec kola/);
  assert.equal(patches.length,2);
  assert.equal(Object.keys(entry.cardReview).length,2);
  for (const patch of patches) assert.deepEqual(Object.keys(patch),['cardReview']);
  assert.deepEqual(entry.studyProgress,{chapter:3});
  assert.equal(shared ? entry.note : entry.text,notes);
});

for (const shared of [false,true]) test('adding a card appends only to the current personal text · '+(shared?'shared':'own'), () => {
  const {render,entry,patches} = harness(shared,false);
  const field = shared ? 'note' : 'text';
  render().click('Přidat kartičku');
  const form = render();
  if (!shared) entry.text += '\nNew paragraph';
  const previous = entry[field];
  form.save('Question','Answer');
  assert.equal(entry[field],previous+'\n?? Question :: Answer');
  assert.equal(patches.length,1);
  assert.deepEqual(Object.keys(patches[0]),[field]);
  assert.match(render().text,/Procvičit · 3/);
  render().click('Přidat kartičku');
  render().save('Question','Answer');
  assert.equal(patches.length,1);
  if (shared) assert.match(entry.text,/Canonical/);
});
