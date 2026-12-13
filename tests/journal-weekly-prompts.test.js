import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TM_PROMPTS, TM_PROMPT_OKRUH, tmPromptFor, tmJournalWeek, tmIsoWeek,
  PLAN_QS, PLAN_QS_HLOUBKA,
} from '../src/shared/product/practice.js';

test('Journal offers the requested seven prompts and leaves the fixed Practice questions in place', () => {
  assert.deepEqual(TM_PROMPTS.map(p => p.cz), [
    'Která část mé osobnosti tento týden nejvíce řídila moje jednání?',
    'Co se snažím kontrolovat, protože se bojím důvěřovat?',
    'Jakou pravdu o sobě už znám, ale stále podle ní nežiji?',
    'Kde zaměňuji disciplínu za strach ze selhání?',
    'Kterou svou potřebu se snažím uspokojit prostřednictvím výkonu?',
    'Jak by vypadal můj život, kdybych nemusel nikomu nic dokazovat?',
    'Co ode mě v této fázi života žádá svět?',
  ]);
  assert.equal(new Set(TM_PROMPTS.map(p => p.en)).size, 7);
  for (const p of TM_PROMPTS) {
    assert.ok(p.en.endsWith('?'));
    assert.ok(TM_PROMPT_OKRUH[p.k].cz && TM_PROMPT_OKRUH[p.k].en);
  }
  assert.deepEqual(PLAN_QS.map(p => p.cz), [
    'Co dnes stojí za uznání?', 'Co si chci z dneška odnést?', 'Jaký je zítřejší první krok?',
  ]);
  assert.deepEqual(PLAN_QS_HLOUBKA.map(p => p.key), ['smer', 'odvraceni']);
});

test('one question per week, all seven in order even across a 53-week year', () => {
  const mondays = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18'];
  for (const [i, date] of mondays.entries()) assert.equal(tmPromptFor(date), TM_PROMPTS[i]);
  assert.equal(tmPromptFor('2027-01-25'), TM_PROMPTS[0]);
  assert.equal(tmPromptFor('2026-12-13', 1), TM_PROMPTS[1]);
  assert.equal(tmPromptFor('2026-12-07', -1), TM_PROMPTS[6]);
  assert.equal(tmPromptFor('2026-11-30'), TM_PROMPTS[6]);
});

test('manual selection, weekly hide and automatic question share one ISO week across New Year', () => {
  for (const [monday, sunday, key] of [
    ['2025-12-29', '2026-01-04', '2026T1'],
    ['2026-12-28', '2027-01-03', '2026T53'],
    ['2027-03-22', '2027-03-28', '2027T12'],
  ]) {
    assert.equal(tmJournalWeek(monday), key);
    assert.equal(tmJournalWeek(sunday), key);
    assert.equal(tmIsoWeek(sunday), Number(key.split('T')[1]));
    assert.equal(tmPromptFor(monday), tmPromptFor(sunday));
  }
  assert.equal(tmJournalWeek('2027-01-04'), '2027T1');
});
