import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCompleteLibrary} from '../scripts/lib/exercise-library.mjs';
import {reviewLibraryCollection} from '../src/training/libraryReview.js';
import {lungeArtworkFor} from '../src/training/lungeArtwork.js';

const row = loadCompleteLibrary().rows.find(ex => ex.id === 'an_splitsquat');
const reviewed = reviewLibraryCollection({tEx: [row]}).tEx[0];

test('the original and plain-copy unloaded split squat resolve to the same reviewed plate', () => {
  assert.notDeepEqual(reviewed.pos, row.pos);
  assert.notDeepEqual(reviewed.exe, row.exe);
  const plate = lungeArtworkFor(row);
  assert.equal(plate?.appId, 'an_splitsquat');
  assert.equal(plate.primary.sourceSha256, '9fda77073e200ba2acab20f45dbef72aaf7fa69b713b9b3432387fbf2057ba66');
  assert.equal(plate.sourceSha256, plate.primary.sourceSha256);
  assert.equal(lungeArtworkFor(reviewed), plate);
  assert.equal(lungeArtworkFor({...reviewed, note: 'Personal note'}), plate);
  assert.equal(lungeArtworkFor({...row, pos: reviewed.pos}), null);
  assert.equal(lungeArtworkFor({...reviewed, pos: row.pos}), null);
});

test('different identities, coaching and added load never borrow the unloaded split squat', () => {
  for (const ex of [row, reviewed]) {
    const patches = [
      {id: 'kb26_goblet_split'}, {id: 'constructor'}, {custom: true}, {source: 'mine'},
      {cz: 'Vlastní výpad'}, {displayEn: 'Weighted split squat'}, {variantKey: 'bulgsplit'},
      {pos: [ex.pos[0], 'Feet elevated']}, {exe: ['S činkou', ex.exe[1]]},
      {eq: ['dumbbell_pair']}, {taxonomy: {...ex.taxonomy, equipmentRequirements: [['kettlebell']]}},
      {load: 'external'}, {loadMode: 'external'}, {measurementType: 'WEIGHT_REPS'},
    ];
    for (const patch of patches) {
      const altered = {...ex, ...patch};
      assert.equal(lungeArtworkFor(altered), null, JSON.stringify(patch));
      assert.equal(lungeArtworkFor(reviewLibraryCollection({tEx: [altered]}).tEx[0]), null, JSON.stringify(patch));
    }
  }
  for (const input of [null, undefined, {}, {id: 'an_splitsquat'}]) assert.equal(lungeArtworkFor(input), null);
});

test('delivered illustrations require the exact matching pair and unloaded metadata', () => {
  for (const ex of [row, reviewed]) {
    const card = {id: ex.id, cz: ex.cz, en: ex.en, eq: ex.eq, pat: 'drep', measurementType: 'BODYWEIGHT_REPS',
      startPosition: ex.pos, execution: ex.exe};
    const before = structuredClone(card);
    assert.equal(lungeArtworkFor(card), lungeArtworkFor(row));
    assert.deepEqual(card, before);
    for (const mutation of [{custom: true}, {loadMode: 'external'}, {eq: ['dumbbell_pair']},
      {measurementType: 'WEIGHT_REPS'}, {pat: 'tah'}, {startPosition: null}, {execution: undefined},
      {execution: ex === row ? reviewed.exe : row.exe}, {exe: ex.exe}, {pos: ex.pos}]) {
      assert.equal(lungeArtworkFor({...card, ...mutation}), null, JSON.stringify(mutation));
    }
  }
});
