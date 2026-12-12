import { storedCoachShare } from './coachShare.js';
import { boundedRequestText } from './boundedRequestText.js';
import { deliveryIdentifier } from '../../training/delivery.js';
import { ensureTrainingHistory, historyJoin } from './trainingHistoryServer.js';

const schemas = new WeakMap();
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
const error = (code, status) => reply({ ok: false, code }, status);
const targetKeys = ['sessionId', 'planId', 'planSessionId', 'templateId'];
const fields = new Set([...targetKeys, 'endedAt', 'message', 'expectedUpdatedAt']);
const targetOf = value => [...targetKeys.map(key => value[key]), value.endedAt];
const keyOf = value => JSON.stringify(targetOf(value));
const completed = value => Number.isSafeInteger(value) && value > 0;

async function ensureFeedback(db) {
  let work = schemas.get(db);
  if (!work) {
    work = db.prepare(`CREATE TABLE IF NOT EXISTS training_feedback (
      user_id TEXT NOT NULL, session_id TEXT NOT NULL, plan_id TEXT NOT NULL,
      plan_session_id TEXT NOT NULL, template_id TEXT NOT NULL,
      ended_at INTEGER NOT NULL, message TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY(user_id, session_id, plan_id, plan_session_id, template_id, ended_at)
    )`).run().catch(cause => { schemas.delete(db); throw cause; });
    schemas.set(db, work);
  }
  await work;
}

// Use only the same results the coach is currently allowed to see. This
// projection carries endedAt, not the private session state or personal notes.
function completedKeys(rawShare, rawPlan, targets) {
  const training = storedCoachShare(rawShare, rawPlan)?.training;
  const sessions = training?.sessions || [];
  const keys = new Set(sessions.filter(s => completed(s.endedAt)).map(s =>
    JSON.stringify([s.id, s.planId, s.planSessionId, s.templateId, s.endedAt])));
  if (targets && training) {
    for (const key of JSON.parse(targets)) keys.add(JSON.stringify(key));
  }
  return keys;
}

// Rows must already be scoped to one verified member. Backups and live views
// use the same allowlist, including after a plan or sharing is withdrawn.
export function visibleTrainingFeedback(rows, rawShare, rawPlan, targets) {
  const allowed = completedKeys(rawShare, rawPlan, targets);
  return rows.map(row => ({
    sessionId: row.session_id, planId: row.plan_id, planSessionId: row.plan_session_id,
    templateId: row.template_id, endedAt: row.ended_at, message: row.message, updatedAt: row.updated_at,
  })).filter(item => allowed.has(keyOf(item)));
}

function validInput(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).some(k => !fields.has(k)) ||
      !targetKeys.every(k => deliveryIdentifier(body[k])) || !completed(body.endedAt) || typeof body.message !== 'string') return false;
  const expected = body.expectedUpdatedAt;
  if (expected !== null && !(Number.isSafeInteger(expected) && expected > 0 && expected < Number.MAX_SAFE_INTEGER)) return false;
  const text = body.message.replace(/\r\n?/g, '\n').trim();
  if (!text || [...text].length > 1500 || /<\/?[a-z][^>]*>/i.test(text) ||
      (text.isWellFormed && !text.isWellFormed())) return false;
  for (const char of text) {
    const code = char.codePointAt(0);
    if ((code < 32 && char !== '\n' && char !== '\t') || (code >= 127 && code <= 159)) return false;
  }
  body.message = text;
  return true;
}

const activeMember = `FROM members m JOIN client_identity_bindings i
  ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
  LEFT JOIN plans p ON p.user_id=m.user_id
  ${historyJoin}
  WHERE m.user_id=? AND NOT EXISTS
    (SELECT 1 FROM client_access_revocations WHERE user_id=m.user_id AND blocked=1)`;
const snapshot = `SELECT i.email, m.share, p.doc, p.updated_at, h.targets, h.token AS history_token ${activeMember}`;
const list = `SELECT session_id, plan_id, plan_session_id, template_id, ended_at, message, updated_at
  FROM training_feedback WHERE user_id=? ORDER BY updated_at DESC, session_id`;

// The projection is checked in JS. Pin the exact inputs of that check again
// inside the SQL mutation, so a concurrent revocation or replacement wins.
const current = `EXISTS(SELECT 1 ${activeMember} AND i.email=? AND m.share=? AND p.updated_at=? AND p.doc=? AND h.token IS ?)`;
function mutation(db, userId, member, body) {
  const target = [userId, ...targetOf(body)];
  const guard = [userId, member.email, member.share, member.updated_at, member.doc, member.history_token];
  const expected = body.expectedUpdatedAt;
  const updatedAt = Math.max(Date.now(), (expected ?? 0) + 1);
  if (expected === null) {
    return db.prepare(`INSERT INTO training_feedback
      (user_id, session_id, plan_id, plan_session_id, template_id, ended_at, message, updated_at)
      SELECT ?,?,?,?,?,?,?,? WHERE ${current} ON CONFLICT DO NOTHING`)
      .bind(...target, body.message, updatedAt, ...guard);
  }
  return db.prepare(`UPDATE training_feedback SET message=?, updated_at=?
    WHERE user_id=? AND session_id=? AND plan_id=? AND plan_session_id=? AND template_id=?
    AND ended_at=? AND updated_at=? AND ${current}`).bind(body.message, updatedAt, ...target, expected, ...guard);
}

// The two Workers supply the authenticated role and subject, never the body.
export async function handleTrainingFeedback(request, { db, userId, coach = false }) {
  if (request.method !== 'GET' && !(coach === true && request.method === 'PUT')) return error('method', 405);
  if (!db) return error('client-database-unavailable', 503);
  if (!userId) return error('not-a-member', 404);
  let body;
  if (request.method === 'PUT') {
    try {
      const raw = await boundedRequestText(request, 24 * 1024);
      if (raw === null) return error('too-large', 413);
      body = JSON.parse(raw);
    } catch { return error('bad-json', 400); }
    if (!validInput(body)) return error('invalid-feedback', 400);
  }
  try {
    await ensureFeedback(db);
    await ensureTrainingHistory(db);
    const read = db.prepare(snapshot).bind(userId);
    const rows = db.prepare(list).bind(userId);
    let member, comments;
    if (body) {
      member = await read.first();
      if (!member) return error('not-a-member', 404);
      if (!completedKeys(member.share, member.doc, member.targets).has(keyOf(body))) return error('feedback-changed', 409);
      const [, write, result] = await db.batch([
        mutation(db, userId, member, body), db.prepare('SELECT changes() AS changed'), rows,
      ]);
      if (write.results[0].changed !== 1) return error('feedback-changed', 409);
      comments = result.results;
    } else {
      const [account, result] = await db.batch([read, rows]);
      member = account.results[0];
      if (!member) return error('not-a-member', 404);
      comments = result.results;
    }
    return reply({ ok: true, feedback: visibleTrainingFeedback(comments, member.share, member.doc, member.targets) });
  } catch { return error('feedback-unavailable', 503); }
}
