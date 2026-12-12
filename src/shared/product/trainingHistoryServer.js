import { assignedTrainingShare } from '../../training/coachShare.js';
import { ensureStateStorage } from './stateStorage.js';

const schemas = new WeakMap();
const encoder = new TextEncoder();
const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))),
  byte => byte.toString(16).padStart(2, '0')).join('');
const validDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const fail = (status = 409) => Object.assign(new Error('history-incomplete'), { code: 'history-incomplete', status });
const reply = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store, private' } });

// Only filtered results are stored. No page is readable through the coach API
// until its pointer and the state receipt are published in one transaction.
export async function ensureTrainingHistory(db) {
  let work = schemas.get(db);
  if (!work) {
    work = ensureStateStorage(db).then(() => db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS training_history (
        user_id TEXT PRIMARY KEY, token TEXT NOT NULL, revision INTEGER NOT NULL,
        digest TEXT NOT NULL, pages INTEGER NOT NULL, write_token TEXT NOT NULL,
        targets TEXT NOT NULL, dates TEXT NOT NULL)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS training_history_pages (
        user_id TEXT NOT NULL, token TEXT NOT NULL, page INTEGER NOT NULL,
        hash TEXT NOT NULL, sessions TEXT NOT NULL, targets TEXT NOT NULL, dates TEXT NOT NULL,
        PRIMARY KEY(user_id,token,page))`),
    ])).catch(error => { schemas.delete(db); throw error; });
    schemas.set(db, work);
  }
  await work;
}

// Caller supplies the active, authenticated m(embers) and p(lans) rows.
export const historyJoin = `LEFT JOIN training_history h ON h.user_id=m.user_id
  AND h.revision=p.updated_at AND p.doc IS NOT NULL
  AND json_type(CASE WHEN json_valid(m.share) THEN m.share END,'$.training')='object'
  AND EXISTS(SELECT 1 FROM state_documents hd WHERE hd.user_id=h.user_id AND hd.write_token=h.write_token)`;

export async function prepareTrainingHistory(db, userId, request, shareValue) {
  if (!request || !shareValue || !JSON.parse(shareValue).training || !positive(request.revision) ||
      !positive(request.pages) || request.pages > 128 || !validDigest(request.digest)) return null;
  const { revision, pages, digest } = request;
  const row = await db.prepare(`SELECT h.token FROM plans p JOIN members m ON m.user_id=p.user_id
    ${historyJoin} AND h.digest=? AND h.pages=?
    WHERE p.user_id=? AND p.updated_at=? AND p.doc IS NOT NULL`).bind(digest, pages, userId, revision).first();
  return row ? { revision, pages, digest, reuse: row.token || null } : null;
}

export async function stageHistoryPage(db, userId, { uploadId, page, sessions }) {
  if (typeof uploadId !== 'string' || !Number.isInteger(page) || page < 0 ||
      !Array.isArray(sessions) || !sessions.length || sessions.length > 32) throw fail(400);
  const row = await db.prepare(`SELECT u.metadata,p.updated_at,p.doc FROM state_uploads u
    LEFT JOIN plans p ON p.user_id=u.user_id WHERE u.user_id=? AND u.token=?`).bind(userId, uploadId).first();
  const info = row && JSON.parse(row.metadata).trainingHistory;
  if (!info || info.reuse || page >= info.pages) throw fail();
  // A plan changed in flight. Its history will be omitted at commit. A
  // private document save never needs to resurrect an old assignment.
  if (!row.doc || row.updated_at !== info.revision) return { page, uploadId };
  const clean = assignedTrainingShare({ sessions }, JSON.parse(row.doc)).sessions;
  if (clean.length !== sessions.length || clean.some(s => !positive(s.endedAt))) throw fail(400);
  const targets = clean.map(s => [s.id, s.planId, s.planSessionId, s.templateId, s.endedAt]);
  const hash = await digest(JSON.stringify(sessions));
  const guard = 'EXISTS(SELECT 1 FROM state_uploads WHERE user_id=? AND token=?)';
  const results = await db.batch([
    ...(page === 0 ? [db.prepare(`DELETE FROM training_history_pages WHERE user_id=? AND token<>?
      AND NOT EXISTS(SELECT 1 FROM training_history h WHERE h.user_id=? AND h.token=training_history_pages.token)
      AND ${guard}`).bind(userId, uploadId, userId, userId, uploadId)] : []),
    db.prepare(`INSERT INTO training_history_pages(user_id,token,page,hash,sessions,targets,dates)
      SELECT ?,?,?,?,?,?,? WHERE ${guard} ON CONFLICT DO NOTHING`)
      .bind(userId, uploadId, page, hash, JSON.stringify(clean), JSON.stringify(targets),
        JSON.stringify(clean.map(s => s.date)), userId, uploadId),
    db.prepare('SELECT hash FROM training_history_pages WHERE user_id=? AND token=? AND page=?')
      .bind(userId, uploadId, page),
  ]);
  if (results.at(-1)?.results?.[0]?.hash !== hash) throw fail();
  return { page, uploadId };
}

export function forgetHistory(db, guard, userId, token) {
  return ['training_history_pages', 'training_history'].map(table =>
    db.prepare(`DELETE FROM ${table} WHERE user_id=? AND ${guard}`).bind(userId, userId, token));
}

export async function historyCommit(db, guard, userId, token, uploadId, info, shareValue) {
  if (!info || !shareValue || !JSON.parse(shareValue).training) return forgetHistory(db, guard, userId, token);
  const plan = await db.prepare('SELECT updated_at FROM plans WHERE user_id=? AND doc IS NOT NULL').bind(userId).first();
  if (plan?.updated_at !== info.revision) return forgetHistory(db, guard, userId, token);
  const source = info.reuse || uploadId;
  if (info.reuse) {
    return [db.prepare(`UPDATE training_history SET write_token=? WHERE user_id=? AND token=? AND revision=?
      AND digest=? AND pages=? AND ${guard}`).bind(token, userId, source, info.revision, info.digest, info.pages, userId, token)];
  }
  const pages = (await db.prepare(`SELECT page,hash,targets,dates FROM training_history_pages
    WHERE user_id=? AND token=? ORDER BY page`).bind(userId, source).all()).results;
  if (pages.length !== info.pages || pages.some((p, i) => p.page !== i) ||
      await digest(pages.map(p => p.hash).join('')) !== info.digest) throw fail();
  const targets = pages.flatMap(p => JSON.parse(p.targets));
  if (new Set(targets.map(key => key[0])).size !== targets.length) throw fail(400);
  const dates = pages.flatMap(p => JSON.parse(p.dates));
  const keys = JSON.stringify(targets);
  if (encoder.encode(keys).length > 1_500_000) throw fail(413);
  return [
    db.prepare(`INSERT INTO training_history(user_id,token,revision,digest,pages,write_token,targets,dates)
      SELECT ?,?,?,?,?,?,?,? WHERE ${guard} AND EXISTS(SELECT 1 FROM plans WHERE user_id=? AND updated_at=?)
      ON CONFLICT(user_id) DO UPDATE SET token=excluded.token,revision=excluded.revision,digest=excluded.digest,
      pages=excluded.pages,write_token=excluded.write_token,targets=excluded.targets,dates=excluded.dates`)
      .bind(userId, source, info.revision, info.digest, info.pages, token, keys, JSON.stringify(dates),
        userId, token, userId, info.revision),
    db.prepare(`DELETE FROM training_history_pages WHERE user_id=? AND token<>? AND ${guard}`)
      .bind(userId, source, userId, token),
  ];
}

export function historyWindow(row, now = Date.now()) {
  if (!row.history_digest || !row.history_dates) return null;
  const through = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(now);
  const from = new Date(Date.parse(through + 'T12:00:00Z') - 13 * 86400000).toISOString().slice(0, 10);
  const dates = JSON.parse(row.history_dates);
  const known = dates.filter(day => day && day <= through);
  return { revision: row.plan_updated_at, digest: row.history_digest, pages: row.history_pages,
    total: dates.length, latest: known.sort().at(-1) || null, from, through, week: known.filter(d => d >= from) };
}

export async function readTrainingHistory(request, db, userId) {
  if (request.method !== 'GET') return reply({ ok: false, code: 'method' }, 405);
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page')), revision = Number(params.get('revision')), fingerprint = params.get('digest');
  if (!params.has('page') || !Number.isSafeInteger(page) || page < 0 || page >= 128 ||
      !positive(revision) || !validDigest(fingerprint)) return reply({ ok: false, code: 'invalid-page' }, 400);
  try {
    await ensureTrainingHistory(db);
    const row = await db.prepare(`SELECT h.pages,json_array_length(h.dates) AS total,pg.sessions,p.doc
      FROM members m JOIN client_identity_bindings i ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
      JOIN plans p ON p.user_id=m.user_id ${historyJoin}
      JOIN training_history_pages pg ON pg.user_id=m.user_id AND pg.token=h.token AND pg.page=?
      WHERE m.user_id=? AND h.digest=? AND h.revision=? AND NOT EXISTS
        (SELECT 1 FROM client_access_revocations WHERE user_id=m.user_id AND blocked=1)`)
      .bind(page, userId, fingerprint, revision).first();
    if (!row) return reply({ ok: false, code: 'history-changed' }, 409);
    const raw = JSON.parse(row.sessions);
    const sessions = assignedTrainingShare({ sessions: raw }, JSON.parse(row.doc)).sessions;
    if (sessions.length !== raw.length) return reply({ ok: false, code: 'history-changed' }, 409);
    return reply({ ok: true, digest: fingerprint, revision, page, pages: row.pages, total: row.total, sessions });
  } catch { return reply({ ok: false, code: 'history-unavailable' }, 503); }
}
