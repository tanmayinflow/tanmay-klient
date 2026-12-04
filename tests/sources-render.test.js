import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as sourcePolicy from '../src/shared/product/sources.js';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const rowSource = readFileSync(new URL('../src/shared/ui/sources.jsx', import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, {compilerOptions: {
  jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022, esModuleInterop: true,
}}).outputText;
const theme = {accent: '#654', heading: '#222'};
const noop = () => null;
const useT = () => ({t: theme});
const L = (cs) => cs;
const verified = [];
// Use the real application adapter, rather than a permissive PinDot mock.
const pinSource = app.slice(app.indexOf('function PinDot('), app.indexOf('function PinToggle('));
assert.ok(pinSource.includes('function PinDot('));
const PinDot = vm.runInNewContext(compile(pinSource) + '\nPinDot;', {
  React, useT, L,
  entryFileIds: entry => (entry.att || []).map(file => file.id),
  useVerifiedPin: (id, ids) => { verified.push({id, ids}); return [false]; },
});
const module = {exports: {}};
vm.runInNewContext(compile(rowSource), {module, exports: module.exports, require: id => {
  if (id === 'react') return React;
  if (id.endsWith('/sources.js')) return sourcePolicy;
  return {SourceLinks: noop, TmIcon: noop, SourceCover: noop, DateField: noop};
}});
const {ContentRow} = module.exports.createSourcesUI({
  useT, useStore: () => ({reorderEntry: noop}), L, LV: value => value, hexA: value => value,
  useHoldReorder: () => false, PinDot, Tag: noop, imgSrc: value => value, typeGlyph: () => noop,
  C_TYPE_LABEL: value => value, C_PROG_LABEL: value => value,
  C_TYPE_COLOR: {}, C_PROG_COLOR: {}, C_CAT_LABEL: value => value,
});

for (const origin of [sourcePolicy.SOURCE_ORIGIN.CLIENT, sourcePolicy.SOURCE_ORIGIN.COACH]) {
  test(`Sources row renders with the actual app offline indicator (${origin})`, () => {
    for (const att of [[], [{id: 'source-audio', r2: true}]]) {
      const entry = {id: 'source-regression', title: 'Test source', type: 'Book', origin, att};
      const before = JSON.stringify(entry);
      const html = renderToStaticMarkup(React.createElement(ContentRow, {e: entry, onOpen: noop, noDrag: true}));
      assert.match(html, /Test source/);
      assert.equal(verified.at(-1).id, entry.id);
      assert.deepEqual(verified.at(-1).ids, att.map(file => file.id));
      assert.equal(JSON.stringify(entry), before);
    }
  });
}

const toggleSource = app.slice(app.indexOf('function PinToggle('), app.indexOf('// One-time migration of legacy inline media'));
assert.ok(toggleSource.includes('function PinToggle('));
const fileIds = entry => [...(entry.att || []), ...(entry.attachment ? [entry.attachment] : [])].map(file => file.id);
const PinToggle = vm.runInNewContext(compile(toggleSource) + '\nPinToggle;', {
  React, useState: React.useState, useT, L, FONT_TAG: 'sans-serif', hexA: value => value,
  entryFileIds: fileIds, useVerifiedPin: () => [false, noop],
});

for (const origin of [sourcePolicy.SOURCE_ORIGIN.CLIENT, sourcePolicy.SOURCE_ORIGIN.COACH]) {
  test(`Sources normal detail exposes offline download for attached media (${origin})`, () => {
    for (const media of [false, true]) {
      const attachment = {id: 'detail-audio', r2: true};
      const entry = {id: 'detail-source', title: 'Detail source', type: 'Book', origin,
        ...(origin === sourcePolicy.SOURCE_ORIGIN.COACH ? {attachment: media ? attachment : null} : {att: media ? [attachment] : []})};
      const {ContentDetail} = module.exports.createSourcesUI({
        useT, useStore: () => ({coll: {content: [entry]}, hasCoachSources: () => true}), L,
        hexA: value => value, imgSrc: value => value, typeGlyph: () => noop, iconBtn: () => ({}),
        PinToggle, Tag: noop, Select: noop, PropRow: ({children}) => children,
        RichArea: () => React.createElement('span', null, 'note-editor'),
        AttachmentStrip: ({att}) => att?.map(file => React.createElement('span', {key: file.id}, file.id)), ClipIcon: noop,
        C_PROG_COLOR: {}, C_TYPE_COLOR: {}, C_CATS_BY_TYPE: {}, C_CATS: [],
        C_PROG_LABEL: value => value, C_TYPE_LABEL: value => value,
      });
      const html = renderToStaticMarkup(React.createElement(ContentDetail, {id: entry.id}));
      assert.equal(html.includes('Uložit offline'), media);
      assert.equal(html.includes('Google Drive'), false);
      const study = renderToStaticMarkup(React.createElement(ContentDetail, {id: entry.id, study: true}));
      for (const detail of [html, study]) {
        assert.equal(detail.split(attachment.id).length - 1, media ? 1 : 0);
        if (media) assert.ok(detail.indexOf(attachment.id) < detail.indexOf('note-editor'));
      }
      assert.ok(!html.includes('Do koše'), 'making downloads accessible must not expose edit-mode deletion');
    }
  });
}
