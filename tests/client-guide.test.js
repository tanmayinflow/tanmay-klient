import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as guide from '../src/clientGuide.js';
import { CLIENT_ALWAYS, migrateClientModules } from '../src/shared/product/roles.js';

const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const app = source('App.tsx');
const jsx = source('ClientGuide.jsx');
const rooms = [...CLIENT_ALWAYS, 'nastaveni'];
const delivery = {plans:[{id:'p', cz:'Základ síly', en:'Strength basics'}]};

test('a private start preserves the delivered plan and an already configured account', () => {
  const first = Object.freeze({ training: {delivered:delivery}, journal:[], modules:null });
  const result = guide.startPrivately(first);
  assert.deepEqual(migrateClientModules(result.modules), []);
  assert.equal(first.modules, null);
  assert.equal(result.training, first.training);
  assert.equal(result.journal, first.journal);
  assert.deepEqual(result.share, { habits:false, goals:false, training:false, trainingHistory:false });
  for (const modules of [[], ['denik']]) {
    const existing = {modules, share:{training:true}};
    assert.equal(guide.startPrivately(existing), existing);
  }
  assert.doesNotMatch(app, /tmGuideVidel|TM_GUIDE_AUTOSHOW|function TmGuide\(/);
});

test('plan names are localised, never guessed and omitted when ambiguous or hidden', () => {
  assert.equal(guide.guidePlan(delivery, rooms, 'cs').title, 'Základ síly');
  assert.equal(guide.guidePlan(delivery, rooms, 'en').title, 'Strength basics');
  assert.equal(guide.guidePlan({plans:[{cz:'Plán'}]}, rooms, 'en').title, 'Plán');
  assert.deepEqual(guide.guidePlan({plans:[{},{}]}, rooms, 'en'), {count:2,title:''});
  for (const doc of [null, {}, {plans:[]}, {plans:[null]}]) assert.equal(guide.guidePlan(doc, rooms,'cs'), null);
  assert.equal(guide.guidePlan(delivery, ['praxe'], 'en'), null);
});

test('only visible views are valid, no booking, response or training can be submitted by navigation', () => {
  for (const name of ['start','save','confirm','__proto__','constructor','klienti','sharing','tour']) {
    assert.equal(guide.guideDestination(name, rooms), null);
  }
  for (const key of ['plan','library','progress']) {
    assert.equal(guide.guideDestination(key, ['terminy']), null);
    assert.ok(app.includes('"' + guide.guideDestination(key, rooms).action + '"'));
  }
  assert.deepEqual(guide.guideDestination('sessions',rooms), {room:'terminy'});
  const topics = guide.guideTopics(['praxe'],false,true);
  assert.deepEqual(topics.map(t=>t.id), ['privacy','practice']);
  for (const cs of [true,false]) {
    const all = guide.guideTopics(rooms, true, cs);
    assert.equal(new Set(all.map(t=>t.id)).size, 13);
    const extended = guide.guideTopics([...rooms,'prameny','denik','zapisnik'], true, cs);
    assert.equal(extended.length,16);
    assert.equal(extended.flatMap(item=>item.steps).length,61);
    for (const item of extended) assert.ok(item.title && item.label && item.tip && item.steps.length>=3 && item.steps.every(Boolean));
  }
  assert.doesNotMatch(jsx, /fetch\(|localStorage|sessionStorage|persistColl|sendBeacon|\.dispatchEvent/);
});

// Drive the shipped JSX with local hooks, using the same transpiler as the
// existing client UI tests. No DOM, account, persistence or network required.
const compiled = ts.transpileModule(jsx, {compilerOptions: {
  jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true,
}}).outputText;
function harness(options={}) {
  const state = [], calls = [], exports = {};
  let i, tree;
  const props = {rooms, firstRun:true, lang:'cs', onExit:()=>calls.push('exit'), onTour:()=>calls.push('tour'),
    onReplay:()=>calls.push('setup'), onDestination:key=>calls.push(key), onLanguage:()=>{props.lang=props.lang==='cs'?'en':'cs';}, ...options};
  const hooks = {...React, useRef:()=>({current:null}), useLayoutEffect:()=>{},
    useState(value) {
      const index=i++;
      if (!(index in state)) state[index]=value;
      return [state[index], v=>{state[index]=typeof v==='function'?v(state[index]):v;}];
    }};
  const modules = {'react':hooks,'./clientGuide.js':guide,'./shared/ui/icons.jsx':{TmIcon:'svg'},'react-dom':{createPortal:x=>x},
    './shared/ui/DavidExerciseImage.jsx':{DavidExerciseImage:'img'}};
  vm.runInNewContext(compiled, {exports,document:{},require:key=>modules[key] || {}});
  const render = () => {i=0;tree=options.topic ? exports.ClientWalk({...props,onClose:props.onExit,onTopics:()=>calls.push('topics')}) : exports.GuideContent(props);};
  const nodes = el => Array.isArray(el) ? el.flatMap(nodes) : !el?.props ? [] : [el,...nodes(el.props.children)];
  const label = el => Array.isArray(el) ? el.map(label).join('') : el?.props ? label(el.props.children)
    : typeof el==='string'||typeof el==='number' ? String(el) : '';
  function click(name) {
    const hits = nodes(tree).filter(el=>el.type==='button' && (el.props['aria-label']||label(el))===name);
    assert.equal(hits.length,1,name+' in '+label(tree));
    assert.ok(!hits[0].props.disabled);
    hits[0].props.onClick();
    render();
  }
  render();
  return {calls, click, text:()=>label(tree), output:()=>label(nodes(tree).find(el=>el.type==='output')),
    patch:values=>{ Object.assign(props,values);render(); }};
}

test('try a set before setup, handle a late plan, switch language and edit without any side effect', () => {
  const ui=harness();
  assert.equal(ui.output(),'8');
  ui.click('O jedno méně');
  ui.patch({delivery});
  assert.equal(ui.output(),'7');
  ui.click('Switch to English');
  ui.click('Try logging this set');
  assert.match(ui.text(),/Logged7/);
  ui.click('Edit example');
  assert.equal(ui.output(),'7');
  ui.click('One more');
  ui.click('Try logging this set');
  assert.match(ui.text(),/Logged8/);
  assert.deepEqual(ui.calls,[]);
  ui.click('Open My plan');
  assert.deepEqual(ui.calls,['plan']);
  assert.equal(guide.changeSample(0,-1),0);
  assert.equal(guide.changeSample(99,1),99);
});

test('first visit with a plan leads to preview and can be skipped without a second tour', () => {
  const ui=harness({delivery});
  assert.match(ui.text(),/Základ síly/);
  ui.click('Otevřít Můj plán');
  assert.deepEqual(ui.calls,['plan']);
  const skip=harness();
  skip.click('Vstoupit bez sdílení');
  assert.deepEqual(skip.calls,['exit']);
  const settings=harness();
  settings.click('Sdílení s trenérem');
  assert.deepEqual(settings.calls,['sharing']);
});

test('sessions and private sharing are explained before any navigation', () => {
  const ui=harness();
  ui.click('Chci si domluvit termín');
  assert.match(ui.text(),/až po potvrzení/);
  ui.click('Zpět');
  ui.click('Ukázat konkrétní kroky');
  ui.click('Co uvidí trenér?');
  assert.match(ui.text(),/Ukázat, co přesně odejde/);
  assert.deepEqual(ui.calls,[]);
  ui.click('Zpět');
  ui.click('Jak si domluvím termín?');
  ui.click('Otevřít Termíny');
  assert.deepEqual(ui.calls,['sessions']);
});

test('manual guide respects sharing, includes the existing anchored tour and has no setup gate', () => {
  const ui=harness({firstRun:false,lang:'en',sharing:false});
  assert.doesNotMatch(ui.text(),/Enter without sharing|Signed in/);
  ui.click('How do I ask my coach?');
  assert.match(ui.text(),/results are private/);
  ui.patch({sharing:true});
  assert.match(ui.text(),/Message to your coach/);
  ui.click('Back');
  ui.click('Show me around the app');
  const prefs=harness({firstRun:false, lang:'cs'});
  prefs.click('Jak si aplikaci upravím?');
  prefs.click('Vzhled a jazyk');
  assert.deepEqual(prefs.calls,['appearance']);
  assert.deepEqual(ui.calls,['tour']);
  const limited=harness({firstRun:false,lang:'en',rooms:['praxe'],delivery});
  assert.doesNotMatch(limited.text(),/Strength basics|Try logging|How do I book/);
});

test('returning clients can open setup from the guide and skip to the optional example', () => {
  const menu=harness({firstRun:false,sharing:true});
  assert.ok(menu.text().indexOf('Spustit úvod znovu') < menu.text().indexOf('Kde najdu svůj plán?'));
  menu.click('Spustit úvod znovu');
  assert.deepEqual(menu.calls, ['setup']);
  const ui=harness({firstRun:false,sharing:true,replay:true});
  assert.match(ui.text(), /Úvod do aplikace/);
  assert.doesNotMatch(ui.text(), /Vstoupit bez sdílení|Sdílení výsledků je vypnuté|Jméno, místnosti/);
  ui.click('O jedno méně');
  ui.click('Zapsat nanečisto');
  assert.match(ui.text(),/Zapsáno7/);
  assert.deepEqual(ui.calls, []);
  ui.click('Zavřít úvod');
  assert.deepEqual(ui.calls, ['exit']);
});

test('skipping setup opens the real plan welcome and never offers to reset an existing account', () => {
  const ui=harness({firstRun:false,replay:true,lang:'en',delivery});
  assert.match(ui.text(), /Your plan is here/);
  assert.match(ui.text(), /Strength basics/);
  assert.doesNotMatch(ui.text(), /Enter without sharing|Result sharing is off/);
  ui.click('Show step-by-step guides');
  assert.doesNotMatch(ui.text(), /Replay introduction/);
  ui.click('Back');
  ui.click('Open My plan');
  assert.deepEqual(ui.calls,['plan']);
});

test('intro link waits for verified readiness and consumes only its own query flag once', () => {
  const code=app.slice(app.indexOf('if (!introReady) return;'),app.indexOf('}, [introReady, setupComplete]'));
  function open(ready, configured, url='https://example.test/?other=kept&onboarding=1#focus') {
    const location={href:url};
    const history={state:{tmOverlay:'preserve'},replaceState(state,_,next) {
      assert.equal(state,this.state);
      location.href=next.href;
    }};
    const calls=[];
    const context={URL,location,history,introReady:ready,setupComplete:configured,setGuideOpen:key=>calls.push(key)};
    for (let n=0;n<2;n++) vm.runInNewContext('(()=>{'+code+'})()', context);
    return {href:location.href,calls};
  }
  assert.deepEqual(open(true,true),{href:'https://example.test/?other=kept#focus',calls:['intro']});
  assert.deepEqual(open(true,false).calls,[]);
  assert.deepEqual(open(false,true).calls,[]);
  assert.match(open(false,true).href,/onboarding=1/);
  assert.deepEqual(open(true,true,'https://example.test/?onboarding=0').calls,[]);
  assert.deepEqual(open(true,true,'https://example.test/?onboarding=kroky').calls,['help']);
  assert.deepEqual(open(true,false,'https://example.test/?onboarding=kroky').calls,[]);
  assert.deepEqual(open(true,true,'https://example.test/?onboarding=nahled').calls,['preview']);
  assert.deepEqual(open(true,false,'https://example.test/?onboarding=nahled').calls,['preview']);
  assert.match(app,/if \(!enabledModules\) persistColl\(startPrivately\)/);
});

test('filtering by goal can start the real page companion and keeps the overview non-mutating',()=>{
  const walks=[];
  const ui=harness({firstRun:false,onWalk:id=>walks.push(id)});
  ui.click('Termíny');
  assert.doesNotMatch(ui.text(),/Jak zapíšu trénink/);
  ui.click('Jak si domluvím termín?');
  ui.click('Provést krok za krokem');
  assert.deepEqual(walks,['sessions']);
  assert.deepEqual(ui.calls,[]);
  ui.click('Zpět');
  ui.click('Vše');
  ui.click('Co uvidí trenér?');
  assert.doesNotMatch(ui.text(),/Provést krok za krokem/);
});

test('page companion supports every step, fold, back, close, and never submits a result',()=>{
  for (const lang of ['cs','en']) {
    const cs=lang==='cs';
    const topics=guide.guideTopics([...rooms,'prameny','denik','zapisnik'],false,cs);
    for (const topic of topics.filter(t=>!['pages','sharing'].includes(t.link))) {
      const ui=harness({topic,lang});
      const initial=(cs?'Krok ':'Step ')+'1 / '+topic.steps.length;
      ui.click((cs?'Sbalit':'Collapse')+' · '+initial);
      assert.equal(ui.text().includes(topic.steps[0]),false);
      ui.click((cs?'Rozbalit':'Expand')+' · '+initial);
      ui.click(cs?'Další krok':'Next step');
      ui.click(cs?'Zpět':'Back');
      for (let i=0;i<topic.steps.length;i++) {
        if (i) ui.click(cs?'Další krok':'Next step');
        assert.ok(ui.text().includes(topic.steps[i]),topic.id);
      }
      assert.ok(ui.text().includes(topic.tip));
      assert.deepEqual(ui.calls,[]);
      ui.click(cs?'Ukončit návod':'End guide');
      assert.deepEqual(ui.calls,['exit']);
    }
  }
});
