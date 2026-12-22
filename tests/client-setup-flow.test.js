import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as setup from '../src/clientSetup.js';
import * as guide from '../src/clientGuide.js';
import * as nav from '../src/shared/product/navigation.js';
import * as themes from '../src/shared/ui/themeRegistry.js';
import * as looks from '../src/shared/ui/lookStorage.js';
import { CLIENT_ALWAYS, CLIENT_OPTIONAL } from '../src/shared/product/roles.js';
import { createPersonalProfileClient } from '../src/shared/product/personalProfileClient.js';
import { createAccountFixture } from './browser/account-fixture.mjs';

const compile = name => ts.transpileModule(readFileSync(new URL('../src/' + name, import.meta.url), 'utf8'),
  { compilerOptions: { jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true } }).outputText;
const components = [compile('ClientSetup.jsx'), compile('ClientGuide.jsx')];

// Exercise the real portal routing and child components with the same lightweight
// hook model as the guide tests. The profile request runs through the test Worker.
function flow(options = {}) {
  const calls = [];
  const profile = {status:'ready', revision:1, accountKey:'A', profile:{name:'Eva'}, ...options.profile};
  const props = {rooms:[...CLIENT_ALWAYS,'nastaveni'], firstRun:true, lang:'cs', home:'praxe',
    t:{}, appearance:{preset:'landscape-day'}, icons:{}, canSave:true,
    modules:CLIENT_OPTIONAL.map(key=>({key,dcs:'Popis',den:'Description'})),
    onLanguage:()=>{props.lang=props.lang==='cs'?'en':'cs';}, onExit:()=>calls.push('exit'),
    onApply:async selection=>{
      if (selection.saveName) await selection.saveName();
      calls.push(selection);
      props.firstRun=false;
      props.replay=true;
      props.home=selection.home;
    }, ...options.props};
  let index, state, tree, previous;
  const root=[], child=[];
  const hooks={...React,useRef:()=>({current:null}),useLayoutEffect:()=>{}, useState(initial) {
    const i=index++;
    if (!(i in state)) state[i]=initial;
    const target=state;
    return [state[i], value=>{target[i]=typeof value==='function'?value(target[i]):value;}];
  }};
  const modules = {react:hooks,'react-dom':{createPortal:x=>x},'./clientGuide.js':guide,'./clientSetup.js':setup,
    './shared/ui/personalProfile.jsx':{usePersonalProfile:()=>profile},'./shared/ui/overlay.jsx':{useVrstva:()=>{}},
    './shared/product/navigation.js':nav,'./shared/ui/themeRegistry.js':themes,'./shared/ui/lookStorage.js':looks,
    './shared/ui/roomArt.js':{ROOM_ART:{}},'./shared/ui/lookDesign.js':{lookVars:()=>({})},
    './shared/ui/icons.jsx':{TmIcon:'svg'},'./shared/ui/lookPreview.jsx':{LookPreview:'preview'}};
  const [steps,guideUI]=components.map((code,i)=>{
    const exports={};
    vm.runInNewContext(code,{document:{}, exports,require:key=>modules[key] || {}});
    if (i===0) modules['./ClientSetup.jsx']=exports;
    return exports;
  });
  const nodes=el=>Array.isArray(el)?el.flatMap(nodes):!el?.props?[]:[el,...nodes(el.props.children)];
  const label=el=>Array.isArray(el)?el.map(label).join(''):el?.props?label(el.props.children)
    : typeof el==='string'||typeof el==='number'?String(el):'';
  function render() {
    state=root;index=0;
    const view=nodes(guideUI.ClientGuide(props)).find(el=>[steps.SetupSteps,guideUI.GuideContent].includes(el.type));
    if (view.type!==previous) child.length=0;
    previous=view.type;state=child;index=0;
    tree=view.type(view.props);
  }
  render();
  const field=type=>nodes(tree).find(el=>el.type===type)?.props;
  return {calls, profile, text:()=>label(tree), field, render,
    change(type,value){field(type).onChange({target:{value}});render();},
    async click(name) {
      const match=nodes(tree).filter(el=>el.type==='button' && (el.props['aria-label']||label(el))===name);
      assert.equal(match.length,1,name+' in '+label(tree));
      assert.ok(!match[0].props.disabled);
      await match[0].props.onClick();render();
    }};
}

test('first opening, direct replay and help replay all start with a name, not a workout', async()=>{
  for (const props of [{}, {firstRun:false,replay:true}, {firstRun:false}]) {
    const ui=flow({props});
    if (props.firstRun===false && !props.replay) await ui.click('Spustit úvod znovu');
    assert.match(ui.text(),/Jak ti mám říkat/);
    assert.equal(ui.field('input').value,'Eva');
    ui.change('input','Different');
    await ui.click('Vybrat vzhled');
    await ui.click('Hvozd');
    await ui.click('Přeskočit nastavení');
    assert.match(ui.text(),/Zkus si zapsat sérii/);
    assert.deepEqual(ui.calls,[]);
  }
});

test('first setup commits the name through the real profile Worker only on confirmation', async t=>{
  const fixture=createAccountFixture();
  t.after(()=>fixture.close());
  const url=path=>new URL(path,'http://fixture.test');
  await fixture.handle(url('/__owner?tag=aaaaaaaaaa202612'),{});
  const personal=createPersonalProfileClient((path,init)=>fixture.handle(url(path),{
    method:init.method,headers:{},async *[Symbol.asyncIterator](){ if(init.body) yield Buffer.from(init.body); },
  }));
  await personal.refresh();
  const ui=flow({profile:{...personal.getSnapshot(),updateProfile:personal.update}});
  ui.change('input','  Anežka  ');
  await ui.click('Vybrat vzhled');
  await ui.click('Jantar');
  await ui.click('Zpět');
  assert.equal(ui.field('input').value,'  Anežka  ');
  await ui.click('Switch to English');
  await ui.click('Choose a theme');
  assert.equal(ui.field('preview').look.preset,'amber');
  await ui.click('Choose pages');
  await ui.click('JournalDescription');
  ui.change('select','denik');
  assert.equal(personal.getSnapshot().profile.name,'');
  assert.equal(ui.calls.length,0);
  await ui.click('Save settings');
  await personal.refresh();
  assert.equal(personal.getSnapshot().profile.name,'Anežka');
  const next=setup.applySetup({modules:null},ui.calls[0]);
  assert.equal(next.ui.home,'denik');
  assert.deepEqual(next.modules,['denik']);
  assert.equal(next.share.training,false);
  assert.equal(ui.calls[0].look.preset,'amber');
  assert.match(ui.text(),/Your app will open on Journal/);
});

test('a concurrent profile update prevents stale changes, and unchanged custom appearances are retained', async()=>{
  const ui=flow({props:{firstRun:false,replay:true,appearance:{preset:'amber',look:{preset:'amber',line:'double'}}}});
  ui.change('input','Ada');
  await ui.click('Vybrat vzhled');
  await ui.click('Vybrat stránky');
  ui.profile.revision++;
  await ui.click('Uložit nastavení');
  assert.match(ui.text(),/Profil se změnil/);
  assert.deepEqual(ui.calls,[]);
  ui.change('input','Eva');
  await ui.click('Vybrat vzhled');
  await ui.click('Vybrat stránky');
  await ui.click('Uložit nastavení');
  assert.equal(ui.calls[0].look,null);
  assert.equal(ui.calls[0].saveName,null);
});
