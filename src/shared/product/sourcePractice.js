import { tmPlain } from '../lang/text.js';
import { shiftDate, validDate } from './dateField.js';
import { todayISO } from './practice.js';

// Cards live only in the reader's existing notes. A content key lets them
// move with edits while a changed question or answer starts fresh.
const intervals = [1, 3, 7, 14, 30];
function cardKey(question, answer) {
  const value = JSON.stringify([question, answer]);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ value.charCodeAt(i);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

function cardText(value) {
  // Avoid interpreting an answer such as "1. 5. 2025" as a numbered list.
  return tmPlain(' ' + value.replace(/\{([ch])\|(?:copper|sage|sand|burgundy|slate|plum)\}(.+?)\{\/\1\}/g, '$2')).trim();
}

export function sourceCards(text) {
  const cards = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const row = line.match(/^(?:\{\^[crj]\})?\?\?\s(.+?)\s::\s(.+)$/);
    if (!row) continue;
    const question = cardText(row[1]), answer = cardText(row[2]);
    if (!question || !answer) continue;
    const id = cardKey(question, answer);
    if (!cards.has(id)) cards.set(id, {id, question, answer});
  }
  return [...cards.values()];
}

export function appendSourceCard(text, question, answer, shared = false) {
  const previous = String(text || '');
  const singleLine = value => String(value || '').replace(/\s*[\r\n]+\s*/g, ' ').trim();
  const q = singleLine(question).replace(/\s::\s/g, ' : '), a = singleLine(answer);
  const line = '?? ' + q + ' :: ' + a;
  const [card] = sourceCards(line);
  if (!card) return {error:'empty'};
  if (sourceCards(previous).some(old => old.id === card.id)) return {error:'duplicate'};
  const updated = previous + (previous && !previous.endsWith('\n') ? '\n' : '') + line;
  // The client's private note adapter caps text at 20,000 characters.
  if (shared && updated.length > 20000) return {error:'full'};
  return {text:updated};
}

export function sanitizeCardReview(value) {
  const result = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [id, state] of Object.entries(value).slice(0, 2048)) {
    if (!/^[a-f0-9]{16}$/.test(id) || !Number.isInteger(state?.level) ||
        state.level < 1 || state.level > intervals.length ||
        typeof state.due !== 'string' || !validDate(state.due)) continue;
    result[id] = {level:state.level, due:state.due};
  }
  return result;
}

export function sourcePracticePlan(cards, previous, day = todayISO()) {
  const states = sanitizeCardReview(previous);
  const due = [], upcoming = [];
  for (const card of cards) {
    const date = states[card.id]?.due;
    if (!date || date <= day) due.push(card.id);
    else upcoming.push(card.id);
  }
  upcoming.sort((a,b) => states[a].due.localeCompare(states[b].due));
  return {due, all:[...due,...upcoming], next:states[upcoming[0]]?.due || ''};
}

export function markSourceCard(cards, previous, id, known, day = todayISO()) {
  const states = sanitizeCardReview(previous);
  const current = new Set(cards.map(card => card.id));
  const result = {};
  for (const key of Object.keys(states)) if (current.has(key)) result[key] = states[key];
  if (!current.has(id)) return result;
  if (!known) {
    delete result[id];
    return result;
  }
  const old = result[id];
  if (!old || old.due <= day) {
    const level = Math.min(intervals.length, (old?.level || 0) + 1);
    result[id] = {level, due:shiftDate(day,intervals[level - 1])};
  }
  return result;
}

// A missed card returns once after the others. If it is missed twice it
// remains ready for the next round, without trapping anyone in a loop.
export function nextSourceRound(round, known) {
  const {ids, index, initial} = round;
  const repeat = !known && index < initial && ids[index] != null;
  return {ids:repeat ? [...ids, ids[index]] : ids, initial, index:index+1, revealed:false};
}
