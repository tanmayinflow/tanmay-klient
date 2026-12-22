import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as art from '../src/shared/ui/davidArt.js';
import { TRAINER_DAVID } from '../src/library/davidContacts.js';

const source = readFileSync(new URL('../src/shared/ui/DavidExerciseImage.jsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
} });

function viewer(drawing, size, maskSupport = true) {
  let slot;
  const state = [], exports = {};
  const react = { ...React, useEffect() {}, useRef: () => ({}), useState(initial) {
    const index = slot++;
    if (!(index in state)) state[index] = initial;
    return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
  } };
  vm.runInNewContext(outputText, { exports, CSS: { supports: () => maskSupport },
    require: name => name === 'react' ? react : art });
  const image = exports.DavidExerciseImage({ art: drawing, size, dark: true, alt: 'Cvik', fallback: 'atlas' });
  return () => {
    slot = 0;
    const root = image.type(image.props);
    if (root === 'atlas') return root;
    const children = React.Children.toArray(root.props.children).flatMap(child =>
      child.type === React.Fragment ? React.Children.toArray(child.props.children) : [child]);
    const images = children.filter(child => child.type === 'img').map(child => child.props);
    const layers = children.filter(child => child.type === 'span').map(child => child.props);
    return { images, layers, role: root.props.role };
  };
}

test('small and large exercise cards resolve the correct lazy skin on every illustration generation', () => {
  for (const drawing of [art.DAVID_ART.drep, ...['v3','v4'].map(version =>
    Object.values(TRAINER_DAVID).find(item => item.base.includes('/' + version + '/')))]) {
    for (const [size, pixels] of [[48, 256], [240, 960]]) {
      const render = viewer(drawing, size);
      const { images } = render();
      assert.equal(images.length, 3);
      assert.ok(images.every(img => img.loading === 'lazy' && existsSync('public' + img.src)));
      const stem = drawing.base.split('/').slice(-2).join('-');
      assert.equal(images[2].src, '/media/david/skin-v2/' + stem + '-skin-' + pixels + '.webp');
      images[2].onLoad();
      assert.equal(render().layers.length, 0);
      images[0].onLoad();
      images[1].onLoad();
      const { layers, role } = render();
      assert.equal(role, 'img');
      assert.equal(layers.length, 3);
      assert.ok(layers[2].style.mask.includes(images[2].src));
      assert.ok(layers[2].style.backgroundColor.includes('--look-body-fill'));
      assert.ok(layers[2].style.opacity.includes('--look-body-opacity'));
      assert.equal(layers[2].children.props.style.mask, layers[1].style.mask);
      assert.ok(layers[2].children.props.style.backgroundColor.includes('--look-body-ink'));
    }
  }
});

test('reviewed finger, grip and toe masks stay paired at thumbnail and detail sizes', () => {
  // Pin both sizes of these visually checked examples against a partial rollback.
  const examples = {
    'v3-drep': 'f51def371e68dfa3f74fe43af35979a94d6f4e523e4a54870f3d87b3ca53cd50',
    'v3-pullup': 'b0d967b78ee10758a778ad50afd68f7d7ebef0017ebc02268061c020f9950ec6',
    'v3-ex26_weighted_dip': '39ebec6cc17449162e6d86193a668849b2c6deb9574b99adfbb45610747e75cf',
    'v3-ex26_bb_lunge': '04e963519a7e6e0a38a723b74cdb469d185b972a954277eeaae0faeaf0984ba3',
    'v3-ex26_py_ankling': '9322906be669c43b7b0096467f5a8d621b4f73c55e30f9b8b0a43c2e4c7fccc1',
  };
  for (const [stem, fingerprint] of Object.entries(examples)) {
    const hash = createHash('sha256');
    for (const size of [256, 960]) {
      hash.update(readFileSync('public/media/david/skin-v2/' + stem + '-skin-' + size + '.webp'));
    }
    assert.equal(hash.digest('hex'), fingerprint, stem);
  }
});

test('slow or missing skin never hides the drawing or forces the atlas fallback', () => {
  const render = viewer(art.DAVID_ART.pullup, 80);
  const { images } = render();
  images[0].onLoad();
  images[1].onLoad();
  assert.equal(render().role, 'img');
  images[2].onError();
  assert.equal(render().layers.length, 2);
  images[1].onError();
  assert.equal(render(), 'atlas');
  const plain = viewer(art.DAVID_ART.pullup, 80, false);
  assert.equal(plain().images.length, 2);
  for (const img of plain().images) img.onLoad();
  assert.equal(plain().role, 'img');
  assert.equal(plain().images[1].style.opacity, 1);
});
