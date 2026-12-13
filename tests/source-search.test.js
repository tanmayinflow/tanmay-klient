import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceCategories, sourceSearchFilter, sourceSearchText } from '../src/shared/product/sourceSearch.js';
import { mergeSources } from '../src/shared/product/sources.js';

test('sources find titles, authors, takeaways and visible notes without accents or markup', () => {
  const entry = {
    title: 'Řeka', author: 'Karel Čáp', carry: 'Věta, kterou si nesu',
    text: '## Jak **začít**\n!img(skryty-identifikator)\nDýchání v klidu',
  };
  for (const q of [' reka ', 'Karel Cap', 'VETA', 'jak zacit', 'dychani v klidu']) {
    assert.ok(sourceSearchFilter(q)(entry), q);
  }
  assert.ok(sourceSearchText(entry).includes('Jak začít'));
  assert.equal(sourceSearchFilter('skryty-identifikator')(entry), false);
  assert.equal(sourceSearchFilter('nic')({}), false);
});

test('assigned source search uses only the visible coach fields and this reader’s note', () => {
  const doc = { sources: [{ id: 's', title: 'Shared', instruction: 'Go slowly' }] };
  const [mine] = mergeSources([], doc, { s: { note: 'Moje poznámka', carry: 'Zpomalit' } });
  const [other] = mergeSources([], doc, {});
  assert.ok(sourceSearchFilter('moje poznamka')(mine));
  assert.ok(sourceSearchFilter('zpomalit')(mine));
  assert.ok(sourceSearchFilter('go slowly')(mine));
  assert.equal(sourceSearchFilter('moje poznamka')(other), false);
  assert.equal(sourceSearchFilter('private')({ ...mine, text: 'private' }), false);
});

test('archive genre options come from archived entries even for genres absent from the live collection', () => {
  const entries = [{ category: 'Drama' }, { category: 'Science', archive: true },
    { category: 'Science', archive: true }, { archive: true }];
  assert.deepEqual(sourceCategories(entries, true), ['Science']);
  assert.deepEqual(sourceCategories(entries, false), ['Drama']);
});
