import { boundedRequestText } from './boundedRequestText.js';
import { deliveryIdentifier } from '../../training/delivery.js';
import { ensureDelivery } from '../../training/deliveryStore.js';
import { planQuestion } from './planAnswers.js';

const schemas = new WeakMap();

// An automatic receipt only means that a device loaded the plan. Client
// answers are explicit, per plan, and meaningful only for the current bundle.
export async function ensurePlanAcknowledgements(db) {
  await ensureDelivery(db);
  let work = schemas.get(db);
  if (!work) {
    work = db.prepare(`CREATE TABLE IF NOT EXISTS plan_acknowledgements (
      user_id TEXT NOT NULL, plan_id TEXT NOT NULL, revision INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('understood','question')),
      message TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, plan_id)
    )`).run().catch(cause => { schemas.delete(db); throw cause; });
    schemas.set(db, work);
  }
  await work;
}

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store, private' } });
const error = (code, status) => reply({ ok: false, code }, status);
const positive = value => Number.isSafeInteger(value) && value > 0 && value < Number.MAX_SAFE_INTEGER;
const inputKeys = new Set(['planId', 'revision', 'expectedUpdatedAt', 'kind', 'message']);

function valid(body) {
  if (!body || Object.keys(body).some(k => !inputKeys.has(k)) || !deliveryIdentifier(body.planId) ||
      !positive(body.revision) || (body.expectedUpdatedAt !== null && !positive(body.expectedUpdatedAt)) ||
      typeof body.message !== 'string') return false;
  if (body.kind === 'understood') return body.message === '';
  body.message = planQuestion(body.message);
  return body.kind === 'question' && !!body.message;
}

const membership = `FROM members m JOIN client_identity_bindings i
  ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
  LEFT JOIN plans p ON p.user_id=m.user_id
  WHERE m.user_id=? AND NOT EXISTS
    (SELECT 1 FROM client_access_revocations WHERE user_id=m.user_id AND blocked=1)`;
const snapshot = `SELECT p.doc, p.updated_at, i.email ${membership}`;
const list = `SELECT a.plan_id, a.kind, a.message, a.updated_at FROM plan_acknowledgements a
  JOIN plans p ON p.user_id=a.user_id AND p.updated_at=a.revision
  WHERE a.user_id=? ORDER BY a.plan_id`;

function activePlans(row) {
  const doc = row.doc ? JSON.parse(row.doc) : null;
  if (!doc?.plans?.length || !positive(row.updated_at)) return new Set();
  const ids = doc.plans.map(plan => plan.id);
  if (ids.some(id => !deliveryIdentifier(id)) || new Set(ids).size !== ids.length) throw Error('Invalid plan');
  return new Set(ids);
}

// Bind the exact document and identity read above to the same SQL statement
// as the write. A replaced plan or a second answer from another device wins.
function write(db, userId, member, body) {
  const { planId, revision, kind, message, expectedUpdatedAt } = body;
  const guard = `EXISTS(SELECT 1 ${membership} AND i.email=? AND p.updated_at=? AND p.doc=?)`;
  const args = [userId, member.email, revision, member.doc];
  const at = Math.max(Date.now(), (expectedUpdatedAt || 0) + 1);
  if (expectedUpdatedAt === null) {
    return db.prepare(`INSERT INTO plan_acknowledgements (user_id,plan_id,revision,kind,message,updated_at)
      SELECT ?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(user_id,plan_id) DO UPDATE SET revision=excluded.revision,kind=excluded.kind,
        message=excluded.message,updated_at=excluded.updated_at
      WHERE plan_acknowledgements.revision <> excluded.revision`)
      .bind(userId, planId, revision, kind, message, at, ...args);
  }
  return db.prepare(`UPDATE plan_acknowledgements SET kind=?,message=?,updated_at=?
    WHERE user_id=? AND plan_id=? AND revision=? AND updated_at=? AND ${guard}`)
    .bind(kind, message, at, userId, planId, revision, expectedUpdatedAt, ...args);
}

export async function handlePlanAcknowledgements(request, { db, userId, coach = false }) {
  if (request.method !== 'GET' && !(coach === false && request.method === 'PUT')) return error('method', 405);
  if (!db) return error('client-database-unavailable', 503);
  if (!userId) return error('not-a-member', 404);
  let body;
  if (request.method === 'PUT') {
    try {
      const raw = await boundedRequestText(request, 8192);
      if (raw === null) return error('too-large', 413);
      body = JSON.parse(raw);
    } catch { return error('bad-json', 400); }
    if (!valid(body)) return error('invalid-answer', 400);
  }
  try {
    await ensurePlanAcknowledgements(db);
    const read = db.prepare(snapshot).bind(userId);
    const rows = db.prepare(list).bind(userId);
    let member, result;
    if (body) {
      member = await read.first();
      if (!member) return error('not-a-member', 404);
      if (body.revision !== member.updated_at || !activePlans(member).has(body.planId)) return error('plan-changed', 409);
      const [, changes, after] = await db.batch([
        write(db, userId, member, body), db.prepare('SELECT changes() AS changed'), rows,
      ]);
      if (changes.results[0].changed !== 1) return error('answer-changed', 409);
      result = after;
    } else {
      const [account, after] = await db.batch([read, rows]);
      member = account.results[0];
      if (!member) return error('not-a-member', 404);
      result = after;
    }
    const ids = activePlans(member);
    const answers = result.results.filter(row => ids.has(row.plan_id)).map(row => ({
      planId: row.plan_id, kind: row.kind, message: row.message, updatedAt: row.updated_at,
    }));
    return reply({ ok: true, revision: ids.size ? member.updated_at : null, answers });
  } catch { return error('answers-unavailable', 503); }
}
