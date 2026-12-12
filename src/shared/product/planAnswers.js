import { deliveryIdentifier } from '../../training/delivery.js';

export const PLAN_QUESTION_LIMIT = 500;

export function planQuestion(value) {
  if (typeof value !== 'string') return '';
  const message = value.replace(/\r\n?/g, '\n').trim();
  if (!message || message.length > PLAN_QUESTION_LIMIT || /<\/?[a-z][^>]*>/i.test(message) ||
      (message.isWellFormed && !message.isWellFormed())) return '';
  for (const char of message) {
    const n = char.codePointAt(0);
    if ((n < 32 && char !== '\n' && char !== '\t') || (n >= 127 && n <= 159)) return '';
  }
  return message;
}

// Both applications reject a stale revision. A successful response must
// include the exact answer we submitted, not just a successful HTTP status.
export async function planAnswers(response, revision, sent) {
  if (response.status === 409) throw Error('conflict');
  if (!response.ok || response.redirected) throw Error('unavailable');
  const body = await response.json();
  if (body?.ok !== true || !Array.isArray(body.answers) || !Number.isSafeInteger(revision) || revision <= 0) throw Error('unavailable');
  if (body.revision !== revision) throw Error('conflict');
  const answers = new Map();
  for (const row of body.answers) {
    if (!deliveryIdentifier(row?.planId) || answers.has(row.planId) || !Number.isSafeInteger(row.updatedAt) || row.updatedAt <= 0 ||
        !(row.kind === 'understood' && row.message === '' ||
          row.kind === 'question' && row.message && planQuestion(row.message) === row.message)) throw Error('unavailable');
    answers.set(row.planId, row);
  }
  if (sent) {
    const row = answers.get(sent.planId);
    if (!row || row.kind !== sent.kind || row.message !== sent.message || row.updatedAt <= (sent.expectedUpdatedAt || 0))
      throw Error('unconfirmed');
  }
  return answers;
}
