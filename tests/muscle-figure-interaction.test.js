import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as muscleMap from '../src/training/muscleMap.js';
import * as muscleRegions from '../src/shared/ui/muscleRegions.js';
import * as femaleRegions from '../src/shared/ui/femaleMuscleRegions.js';
import * as color from '../src/shared/ui/color.js';
import * as contrast from '../src/shared/ui/contrast.js';
import { FIXED_PRESETS } from '../src/shared/ui/themeRegistry.js';

const source = fs.readFileSync('src/shared/ui/muscles.jsx', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];
function figure(initial = {}, theme = FIXED_PRESETS[0].palette) {
  const state = [], calls = []; let index, tree, profile = {accountKey:'synthetic',profile:{wording:'male'}}, props = initial;
  const hooks = {...React,useId:()=>'test-figure',useState:initial=>{const slot=index++;if(!(slot in state))state[slot]=typeof initial==='function'?initial():initial;return[state[slot],value=>{state[slot]=typeof value==='function'?value(state[slot]):value;}];}};
  const module={exports:{}};
  const dependencies = {
    react:hooks, '../../training/muscleMap.js':muscleMap, './muscleRegions.js':muscleRegions,
    './femaleMuscleRegions.js':femaleRegions, './personalProfile.jsx':{usePersonalProfile:()=>profile},
    './color.js':color, './contrast.js':contrast,
  };
  vm.runInNewContext(compiled,{module,exports:module.exports,require:id=>dependencies[id]});
  const {TmSvalyFigura}=module.exports.createMuscleFig({useT:()=>({t:theme}),L:cs=>cs});
  const render=()=>{index=0;tree=TmSvalyFigura({onToggleMuscle:key=>calls.push(['muscle',key]),onToggleRegion:key=>calls.push(['region',key]),...props});};render();
  return {calls,get all(){return nodes(tree);},get tree(){return tree;},set(next){props={...props,...next};render();},profile(wording,muscleModel,accountKey='synthetic'){profile={...profile,accountKey,profile:{wording,muscleModel}};render();},
    image(layer,event='onLoad'){const image=nodes(tree).find(node=>node.type==='image'&&node.props.href.includes(`-${layer}-`));assert.ok(image,layer);image.props[event]();render();},
    region(key){return nodes(tree).find(node=>node.props?.['data-body-area']===key);},muscle(key){return nodes(tree).find(node=>node.props?.['data-muscle']===key);},rerender:render,
  };
}

test('loading does not expose invisible muscle or body-area controls',()=>{
  const f=figure({highlightedMuscles:['che'],selectedRegions:['knees']});
  assert.equal(f.all.filter(node=>node.props?.role==='checkbox').length,0);
  assert.ok(f.all.find(node=>node.props?.role==='status'));
  f.image('original');assert.ok(f.muscle('che'));assert.ok(f.region('knees'));
});

test('both figures use the same pre-mixed body fill and readable highlights across live theme changes',()=>{
  const skin=color.mixHex('#D6C9B5','#EFE8DD',.60), ink='#121210', area='#913F28';
  assert.equal(skin,'#E5DCCD');
  const themes = [...FIXED_PRESETS.map(p=>p.palette),
    {mode:'light',bg:'#BCA58D',heading:'#271903',accent:'#FFF9EC'},
    {mode:'dark',bg:'#203049',heading:'#F4F4ED',accent:'#223344'}];
  for (const wording of ['male','female']) {
    const theme={};
    Object.assign(theme,themes[0]);
    const f=figure({mp:['che'],ms:['sho'],onToggleMuscle:undefined},theme);
    f.profile(wording);
    f.image('ink');f.image('fill');
    for (const palette of themes) {
      Object.assign(theme,{sheet:undefined,card:undefined},palette);
      f.rerender();
      const [body,lines]=f.all.filter(n=>n.type==='rect').map(n=>n.props);
      assert.equal(f.tree.props.style.background,'transparent');
      assert.equal(body.fillOpacity,'var(--look-body-opacity, 1)');
      assert.equal(body.fill,`var(--look-body-fill, ${skin})`);
      assert.equal(lines.fill,`var(--look-muscle-ink, ${ink})`);
      assert.ok(contrast.contrast(ink,skin)>=4.5);
      const primary=nodes(f.muscle('che')).find(n=>n.type==='path').props;
      const secondary=nodes(f.muscle('sho')).find(n=>n.type==='path').props;
      assert.equal(primary.stroke,`var(--look-muscle-area, ${area})`);
      assert.equal(primary.fill,primary.stroke);
      assert.equal(secondary.stroke,primary.stroke);
      assert.equal(secondary.fill,primary.fill);
      assert.ok(contrast.contrast(area,skin)>=4.5);
      assert.equal(primary.fillOpacity,'var(--look-muscle-primary, 0.70)');
      assert.equal(secondary.fillOpacity,'var(--look-muscle-secondary, 0.23)');
      const highlight=color.mixHex(skin,area,.70);
      assert.ok(contrast.contrast(highlight,skin)>=3);
      assert.ok(contrast.contrast(ink,highlight)>=4.5);
      assert.ok(secondary.strokeDasharray);
      const legend=f.all.find(n=>n.type==='circle').props.stroke;
      for (const paper of [theme.bg,theme.sheet,theme.card].filter(Boolean)) {
        assert.ok(contrast.contrast(legend,paper,theme.bg)>=4.5);
      }
    }
  }
});

test('turning off the body fill leaves ink, selected muscles and area controls independent',()=>{
  for (const wording of ['male','female']) {
    const f=figure({selectedMuscles:['che'],selectedRegions:['knees']});
    f.profile(wording);
    f.image('ink');f.image('fill');
    const opacityUsers=f.all.filter(n=>Object.values(n.props || {}).some(v=>
      typeof v==='string' && v.includes('--look-body-opacity')));
    assert.equal(opacityUsers.length,1);
    assert.equal(opacityUsers[0].type,'rect');
    assert.ok(opacityUsers[0].props.mask.endsWith('fill)'));
    assert.equal(f.muscle('che').props['aria-checked'],true);
    assert.equal(f.region('knees').props['aria-checked'],true);
    assert.equal(nodes(f.muscle('che')).find(n=>n.type==='path').props.fillOpacity,'var(--look-muscle-primary, 0.70)');
    assert.equal(nodes(f.region('knees')).find(n=>n.type==='ellipse').props.stroke,'var(--look-muscle-area, #913F28)');
  }
});

test('area controls switch to figure colors only after both masks are ready',()=>{
  const night=FIXED_PRESETS.find(p=>p.palette.mode==='dark').palette;
  const f=figure({selectedRegions:['knees'],highlightedMuscles:['che']},night);
  const ring=()=>nodes(f.region('knees')).find(n=>n.type==='ellipse').props.stroke;
  const muscle=()=>nodes(f.muscle('che')).find(n=>n.type==='path').props.stroke;
  f.image('original');f.image('fill');
  assert.equal(ring(),muscle());
  assert.ok(contrast.contrast(ring(),night.bg)>=4.5);
  f.image('ink');
  assert.equal(ring(),'var(--look-muscle-area, #913F28)');
  assert.equal(ring(),muscle());
});

test('the original can only supply a tinted outline during loading and on mask failure',()=>{
  for(const wording of ['male','female']){
    const night=FIXED_PRESETS.find(p=>p.palette.mode==='dark').palette;
    const f=figure({},night);f.profile(wording);f.image('original');
    const svg=f.all.find(n=>n.props?.['data-muscle-figure']);
    assert.ok(!React.Children.toArray(svg.props.children).some(n=>n.type==='image'));
    const original=f.all.find(n=>n.type==='image'&&n.props.href.includes('-original-'));
    assert.ok(original.props.filter.includes('outline'));
    f.image('ink','onError');
    const outline=f.all.find(n=>n.type==='rect').props;
    assert.ok(outline.mask.includes('original'));
    assert.equal(outline.fill,night.heading);
    assert.ok(f.muscle('che'));
  }
});

test('a broad area highlights muscles without claiming that each muscle checkbox is checked',()=>{
  const f=figure({highlightedMuscles:['che'],selectedMuscles:[]});f.image('original');
  assert.equal(f.muscle('che').props['aria-checked'],false);assert.equal(f.muscle('che').props['data-role'],'primary');
  let prevented=false;f.muscle('che').props.onKeyDown({key:' ',preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.deepEqual(f.calls,[['muscle','che']]);
  f.set({selectedMuscles:['che']});assert.equal(f.muscle('che').props['aria-checked'],true);
});

test('knees and feet are distinct accessible region controls, never fake muscle identities',()=>{
  const f=figure({selectedRegions:['knees']});f.image('original');
  assert.equal(f.region('knees').props['aria-checked'],true);assert.equal(f.region('feet').props['aria-checked'],false);
  assert.equal(f.region('knees').props['aria-label'],'Kolena');assert.equal(f.region('feet').props['aria-label'],'Chodidla');
  assert.equal(f.muscle('knees'),undefined);assert.equal(f.muscle('feet'),undefined);
  for(const key of ['knees','feet']){assert.equal(nodes(f.region(key)).filter(node=>node.type==='ellipse').length,4);f.region(key).props.onKeyDown({key:'Enter',preventDefault(){}});}
  assert.deepEqual(f.calls,[['region','knees'],['region','feet']]);
  f.region('feet').props.onFocus();f.rerender();assert.ok(nodes(f.region('feet')).filter(node=>node.type==='ellipse').every(node=>node.props.stroke!=='transparent'&&node.props.strokeWidth===3));
});

test('whole-body marks knee and foot areas without falsely checking individual choices',()=>{
  const f=figure({selectedRegions:['whole_body']});f.image('original');
  for(const key of ['knees','feet']){assert.equal(f.region(key).props['aria-checked'],false);assert.ok(nodes(f.region(key)).filter(node=>node.type==='ellipse').every(node=>node.props.stroke!=='transparent'));}
});

test('female markers use registered female landmarks and wait for the new figure',()=>{
  const f=figure({selectedRegions:['knees']});f.image('original');const male=nodes(f.region('knees')).find(node=>node.type==='ellipse').props.cy;
  f.profile('female');assert.equal(f.region('knees'),undefined);f.image('original');
  const female=nodes(f.region('knees')).find(node=>node.type==='ellipse').props.cy;assert.equal(male,1004);assert.equal(female,1007);
});

test('a failed original keeps loading mask layers and a successful composite remains interactive',()=>{
  const f=figure();f.image('original','onError');assert.ok(f.all.find(node=>node.type==='svg'));assert.equal(f.region('knees'),undefined);
  f.image('ink');f.image('fill');assert.ok(f.region('knees'));assert.equal(f.all.filter(node=>node.props?.role==='status').length,0);
});

test('a failed mask uses the original while failure of both usable routes exposes only the textual fallback',()=>{
  const f=figure();f.image('ink','onError');f.image('original');assert.ok(f.region('knees'));
  const broken=figure();broken.image('original','onError');broken.image('fill','onError');
  assert.equal(broken.all.filter(node=>node.props?.role==='checkbox').length,0);assert.ok(broken.all.find(node=>node.props?.role==='status'));assert.equal(broken.all.filter(node=>node.type==='svg').length,0);
});

test('exercise detail keeps its highlights separate from library filters with no added area controls',()=>{
  const f=figure({mp:['qua'],onToggleMuscle:undefined,onToggleRegion:undefined});f.image('original');
  assert.equal(f.all.filter(node=>node.props?.role==='checkbox').length,0);assert.equal(f.region('knees'),undefined);
});

test('saved model overrides wording only for the current account and falls back on sign-out',()=>{
  const f=figure();
  const model=()=>f.all.find(node=>node.props?.['data-muscle-figure']).props['data-muscle-figure'];
  for(const [wording,choice,expected] of [
    ['male','female','female'],['female','male','unified'],['female','auto','female'],
    ['male','auto','unified'],['neutral','female','female'],['female',undefined,'female'],
  ]){
    f.profile(wording,choice);assert.equal(model(),expected);
    const images=f.all.filter(node=>node.type==='image');
    assert.equal(images.length,3);
    for(const {props:{href}} of images){
      assert.ok(href.startsWith('/svaly/'+(expected==='female'?'venus':'david')+'-muscles-'));
      assert.ok(fs.existsSync('public'+href));
    }
  }
  f.profile('female','female',null);assert.equal(model(),'unified');
});

test('front feet target muscles and rear feet can still select the broader area',()=>{
  const f=figure();f.image('original');
  assert.deepEqual(nodes(f.region('feet')).filter(node=>node.type==='ellipse').map(node=>node.props.pointerEvents),['none','none',undefined,undefined]);
  f.muscle('foot').props.onClick();f.region('feet').props.onClick();
  assert.deepEqual(f.calls,[['muscle','foot'],['region','feet']]);
});

test('a card can expand and highlight a named muscle without changing assignments',()=>{
  const f=figure({mp:['qua'],ms:['glu'],illustration:'art',onToggleMuscle:undefined,onToggleRegion:undefined});
  assert.equal(f.muscle('qua'),undefined);f.image('original');
  const plate=()=>f.all.find(node=>node.props?.['data-exercise-plate']!==undefined);
  assert.equal(plate().props.style.background,undefined, 'detail uses the shared card material');
  assert.ok(!plate().props.hidden);
  const expand=()=>f.all.find(node=>node.props?.['aria-expanded']!==undefined);
  expand().props.onClick();f.rerender();assert.equal(expand().props['aria-expanded'],true);
  assert.equal(plate().props.hidden,true);
  f.muscle('glu').props.onClick();f.rerender();
  assert.equal(f.muscle('qua').props.opacity,0.2);assert.equal(f.muscle('glu').props['data-role'],'secondary');
  f.all.find(node=>node.props?.['aria-pressed']===true).props.onClick();f.rerender();
  assert.equal(f.muscle('qua').props.opacity,1);assert.deepEqual(f.calls,[]);
});
