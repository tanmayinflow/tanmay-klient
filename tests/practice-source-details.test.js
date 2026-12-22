import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url), cache = new Map();
function jsxModule(file) {
  const full = path.resolve(file);
  if (cache.has(full)) return cache.get(full);
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: {
    jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  new vm.Script(`(function(require,module,exports){${code}\n})`, { filename: full }).runInThisContext()(
    id => id.startsWith('.') ? jsxModule(path.resolve(path.dirname(full), id)) : require(id), module, module.exports);
  cache.set(full, module.exports);
  return module.exports;
}
const { TmIcon } = jsxModule('src/shared/ui/icons.jsx');
const { createSourcesUI } = jsxModule('src/shared/ui/sources.jsx');
const { createPracticeUI } = jsxModule('src/shared/ui/practice.jsx');
const { createAtoms } = jsxModule('src/shared/ui/atoms.jsx');
const { makeWbZnameni } = jsxModule('src/shared/product/practice.js');
const t = { text: '#222', heading: '#222', textSec: '#444', textMuted: '#666', sand: '#754437', border: '#999', mode: 'light' };
const useT = () => ({ t });
const icon = id => ({ size }) => React.createElement(TmIcon, { id, size });
const sealIcons = { TmWbMiska: icon('gratitude'), TmWbDiamant: icon('bodhicitta'), TmWbKruh: icon('world-practice') };
const WB_ZNAMENI = makeWbZnameni(sealIcons);
const nothing = () => null;

test('Practice calendar browses across January before recorded history and selects a past day', () => {
  for (const flow of [null, [{ d: '2026-01-01' }]]) {
    const picked = [];
    const store = {
      activeHabits: () => [], getDay: () => ({ c: 0 }), has: () => false,
      selDate: '2026-01-15', setSelDate: date => picked.push(date),
    };
    const { HabitCalendar } = createPracticeUI({
      useT, useStore: () => store, L: (_cs, en) => en, flow, todayISO: () => '2026-01-15',
      subLabel: () => ({}), calBtn: () => ({}), hexA: color => color,
    });
    const steps = [
      ['January 2026', 'back'], ['December 2025', 'back'], ['November 2025', 'pick and forward'],
      ['December 2025', 'forward'], ['January 2026', 'forward'], ['February 2026', 'today'],
      ['January 2026', 'finish'],
    ];
    // A render-phase click drives the component's real React state to the next step.
    function CalendarSession() {
      const view = HabitCalendar();
      const [header, grid] = view.props.children.props.children;
      const [caption, controls] = header.props.children;
      const [previous, next, today] = controls.props.children;
      const [month, action] = steps.shift();
      assert.equal(caption.props.children.join(''), month);
      assert.ok(!previous.props.disabled, 'previous month must be accessible before recorded history');
      assert.equal(previous.props['aria-label'], 'Previous month');
      assert.equal(next.props['aria-label'], 'Next month');
      if (action === 'pick and forward') {
        assert.deepEqual(picked, [], 'browsing months must preserve the selected day');
        const day = React.Children.toArray(grid.props.children).find(child => child.props.title === '30.');
        day.props.onClick();
      }
      if (action === 'back') previous.props.onClick();
      if (action === 'forward' || action === 'pick and forward') next.props.onClick();
      if (action === 'today') today.props.onClick();
      return view;
    }
    renderToStaticMarkup(React.createElement(CalendarSession));
    assert.equal(steps.length, 0);
    assert.deepEqual(picked, ['2025-11-30']);
  }
});

test('Seals expose their current meaning and write only the same stable boolean key', () => {
  for (const lang of ['cs', 'en']) {
    const L = (cs, en) => lang === 'cs' ? cs : en;
    const { ZnameniDne } = createPracticeUI({ useT, L, WB_ZNAMENI, metaLabel: () => ({}), ...sealIcons });
    const cur = Object.freeze({ grat: true, bodhi: false, wild: true, well: 4 });
    const writes = [], hints = [];
    const tree = ZnameniDne({ cur, set: value => writes.push(value), rekni: value => hints.push(value) });
    const html = renderToStaticMarkup(tree);
    assert.ok(html.includes(L('Pečetě', 'Seals')));
    const buttons = tree.props.children[1].props.children;
    assert.equal(buttons.length, 3);
    for (const [index, button] of buttons.entries()) {
      const seal = WB_ZNAMENI[index];
      assert.equal(button.props['aria-pressed'], cur[seal.k]);
      assert.equal(button.props.title, L(seal.cz, seal.en) + ' · ' + L(seal.pCz, seal.pEn));
      button.props.onClick();
      assert.deepEqual(writes.at(-1), { [seal.k]: !cur[seal.k] });
      assert.equal(hints.at(-1), button.props.title);
    }
    assert.equal(cur.well, 4);
  }
});

test('source detail properties render small canonical icons with labels for every medium in both languages', () => {
  const mediums = { Book: 'book', Movie: 'film', Podcast: 'listen', Feed: 'stream', Article: 'article' };
  for (const lang of ['cs', 'en']) for (const [type, typeIcon] of Object.entries(mediums)) for (const origin of ['client', 'coach']) {
    const L = (cs, en) => lang === 'cs' ? cs : en;
    const entry = Object.freeze({ id: 'synthetic', title: 'Synthetic source', author: 'Synthetic author', type, category: '', score: '8', progress: 'Finished', origin });
    const before = JSON.stringify(entry);
    const rows = [];
    const { PropRow: BasePropRow } = createAtoms({ useT, L });
    const PropRow = props => { rows.push(props); return React.createElement(BasePropRow, props); };
    const deps = {
      useT, useStore: () => ({ allSources: () => [entry], editMode: false }), L, getLang: () => lang,
      hexA: value => value, PropRow, Tag: ({ label }) => React.createElement('span', null, label),
      Select: nothing, RichArea: nothing, AttachmentStrip: nothing, PinToggle: nothing, imgSrc: () => null,
      typeGlyph: medium => icon(mediums[medium] || 'book'), TmIcKniha: icon('book'), ClipIcon: icon('link'),
      iconBtn: () => ({}), C_PROGRESS: ['Finished'], C_PROG_LABEL: value => value, C_PROG_COLOR: {},
      C_TYPES: Object.keys(mediums), C_TYPE_LABEL: value => value, C_TYPE_COLOR: {},
      C_CATS_BY_TYPE: {}, C_CATS: [], C_CAT_LABEL: value => value,
    };
    const { ContentDetail } = createSourcesUI(deps);
    const html = renderToStaticMarkup(React.createElement(ContentDetail, { id: entry.id }));
    // Author now lives beside the cover and title, rather than in the property list.
    assert.ok(html.includes('tm-source-heading'));
    assert.ok(html.includes('Synthetic author'));
    assert.ok(html.includes('data-tm-icon="highlight"'));
    assert.ok(html.includes(L('Co z toho chci přenést do svého života?', 'What do I want to bring into my life?')));
    assert.ok(html.includes(L('K návratu','Revisit')));
    if (origin !== 'coach') assert.ok(html.includes(`aria-label="${L('Autor', 'Author')}"`));
    const expected = origin === 'coach' ? ['progress', 'calendar'] : ['progress', 'star', 'calendar', typeIcon, 'folder', 'archive'];
    assert.equal(rows.length, expected.length, `${lang}/${type}/${origin}`);
    for (const [index, row] of rows.entries()) {
      const art = renderToStaticMarkup(row.icon);
      assert.ok(art.includes(`data-tm-icon="${expected[index]}"`), row.label);
      assert.ok(art.includes('data-icon-variant="small"'));
      assert.ok(art.includes('aria-hidden="true"'));
      assert.equal(row.icon.props.size, 16);
      assert.ok(html.includes(row.label));
    }
    assert.equal(JSON.stringify(entry), before, 'rendering icons must not rewrite scores or source data');
  }
});

test('the source bookshelf follows Gallery, survives a new render, and contains only cover and title', () => {
  const {createListUI} = jsxModule('src/shared/ui/lists.jsx');
  const L = (cs, en) => en;
  const lists = createListUI({useT, L, hexA: value => value, TmIcLupa: nothing});
  const entry = {id: 'shelf-book', title: 'The river', type: 'Book', category: '', icon: '/uploaded.jpg', author: 'Hidden author', text: 'Hidden excerpt', score: '9'};
  const meta = {view: 'gal'};
  const store = {
    allSources: () => [entry],
    pageMetaOf: room => { assert.equal(room, 'prameny'); return meta; },
    setPageMeta: (room, patch) => { assert.equal(room, 'prameny'); Object.assign(meta, patch); },
  };
  let clickView;
  function captureView(props) {
    const node = lists.ViewCycle(props);
    clickView = node.props.onClick;
    return node;
  }
  const {PageContent} = createSourcesUI({
    ...lists, ViewCycle: captureView,
    useT, L, LV: value => value, useStore: () => store, hexA: value => value, tmPlain: value => value || '',
    C_TYPES: ['Book'], C_PROGRESS: [], C_TYPE_LABEL: value => value, C_PROG_LABEL: value => value,
    C_PROG_COLOR: {}, C_CAT_LABEL: value => value,
    PageTitle: nothing, TmIcPrameny: nothing, TmIcLupa: nothing, typeGlyph: () => nothing,
    Tag: nothing, imgSrc: value => value,
  });
  let html = renderToStaticMarkup(React.createElement(PageContent));
  assert.match(html, /aria-label="View: Gallery"/);
  clickView();
  assert.equal(meta.view, 'shelf');
  html = renderToStaticMarkup(React.createElement(PageContent));
  assert.match(html, /aria-label="View: Bookshelf"/);
  assert.match(html, /data-source-shelf/);
  assert.match(html, /<button[^>]+data-pick="shelf-book"/);
  assert.match(html, /src="\/uploaded.jpg"/);
  assert.match(html, /The river/);
  assert.doesNotMatch(html, /Hidden author|Hidden excerpt|9\/10/);
  clickView();
  assert.equal(meta.view, 'seznam');
  assert.equal(lists.tmNextView('gal'), 'seznam', 'other rooms keep their normal cycle');
});

test('return list shows only personal cues, counts due cards and keeps their answers concealed', () => {
  const {SourceOverview} = jsxModule('src/shared/ui/sourceOverview.jsx');
  const source = {
    id:'shared',title:'A shared book',type:'Book',origin:'coach',revisit:true,
    carry:'Keep this line',note:'?? Private question :: Hidden answer',text:'Not a personal note',
  };
  const entries = [
    source, {id:'other',type:'Movie',title:'Not marked',progress:'Finished',archive:true},
  ];
  for (const english of [false,true]) {
    const L = (cs,en) => english ? en : cs;
    const render = pane => renderToStaticMarkup(React.createElement(SourceOverview,{
      entries, pane, theme:t, L, typeLabel:v=>v, glyph:()=>nothing, imgSrc:()=>null,
      filters:{period:'all',type:'',limit:24}, query:'',
    }));
    const saved = render('revisit');
    assert.match(saved,/Keep this line/);
    assert.match(saved,/Private question/);
    assert.ok(saved.includes(L('K zopakování','To review') + ' · 1'));
    assert.doesNotMatch(saved,/Hidden answer|Not a personal note|Not marked/);
    const history = render('overview');
    assert.match(history,/Not marked/);
    assert.ok(history.includes(L('Bez data','Undated')));
    assert.doesNotMatch(history,/A shared book|Private question|Hidden answer/);
  }
});

test('Sources renders matching art and external ratings across five views with compact actions next to progress', () => {
  const {createListUI} = jsxModule('src/shared/ui/lists.jsx');
  const content = [
    {id:'unrated', type:'Movie', title:'Unrated film', category:'', star:true},
    {id:'rated', type:'Movie', title:'Animated short', category:'Animace', externalMeta:{provider:'Cinemeta',rating:7.8}},
  ];
  const before = JSON.stringify(content);
  for (const view of ['gal','rows','shelf','cards','seznam']) {
    const L = (cs) => cs, base = {
      useT, L, LV:x=>x, useStore:()=>({coll:{content}, pageMetaOf:()=>({view,sort:'imdb'})}),
      hexA:color=>color, C_TYPES:['Book','Movie'], C_TYPE_LABEL:x=>x, C_CATS:[], C_CATS_BY_TYPE:{},
      C_PROGRESS:['Ready to start','In progress','Finished'], C_PROG_LABEL:x=>x, C_PROG_COLOR:{}, C_CAT_LABEL:x=>x,
      imgSrc:nothing, tmPlain:()=>'', typeGlyph:()=>nothing, Tag:nothing, PinDot:nothing, PageTitle:nothing, TmIcPrameny:nothing,
    };
    const { PageContent } = createSourcesUI({...base,...createListUI(base)});
    const html = renderToStaticMarkup(React.createElement(PageContent));
    assert.match(html,/data-source-status=""[\s\S]*data-cstat="Finished"[\s\S]*aria-label="Nový titul"[\s\S]*aria-label="Další možnosti pramenů"/);
    assert.doesNotMatch(html,/>K návratu<|>Přehled</);
    assert.match(html,/animation-v2\.webp/);
    assert.match(html,/film-v3\.webp/);
    assert.match(html,/IMDb 7,8\/10/);
    assert.ok(html.indexOf('data-pick="rated"') < html.indexOf('data-pick="unrated"'),view);
  }
  assert.equal(JSON.stringify(content),before);
});
