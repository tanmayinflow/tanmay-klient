import { deliveryIssues } from './delivery.js';

const schemas = new WeakMap();
export async function ensureDelivery(db) {
  let work = schemas.get(db);
  if (!work) {
    work = db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS plans (user_id TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)'),
      db.prepare('CREATE TABLE IF NOT EXISTS plan_receipts (user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, received_at INTEGER NOT NULL)'),
    ]).catch(error => { schemas.delete(db); throw error; });
    schemas.set(db, work);
  }
  await work;
}
export async function readDelivery(db,userId) {
  await ensureDelivery(db);
  const row = await db.prepare(`SELECT p.doc, p.updated_at, r.received_at FROM plans p
    LEFT JOIN plan_receipts r ON r.user_id=p.user_id AND r.revision=p.updated_at
    WHERE p.user_id=?`).bind(userId).first();
  return {doc:row?JSON.parse(row.doc):null,updated_at:row?.updated_at??null,received_at:row?.received_at??null};
}
export async function writeDelivery(db,userId,body,{ requireMember = false } = {}) {
  await ensureDelivery(db);
  if(!body||!Object.hasOwn(body,'doc')) return {status:400,error:'missing_doc'};
  const doc=body.doc;
  const raw=JSON.stringify(doc);
  if(raw.length>400000) return {status:413,error:'bundle_too_large'};
  const issues=deliveryIssues(doc); if(issues.length) return {status:400,error:issues.join(', ')};
  const current=await db.prepare('SELECT updated_at FROM plans WHERE user_id = ?').bind(userId).first();
  const expected=body.expectedUpdatedAt;
  if(Object.hasOwn(body,'expectedUpdatedAt') && (current?.updated_at??null)!==expected) return {status:409,error:'plan_changed'};
  const before=current?.updated_at||0;
  const revision=Math.max(Date.now(),before+1);
  // Recheck membership in the mutation itself, even if the request handler
  // already checked it before reading the current revision.
  const member = `EXISTS (SELECT 1 FROM members m JOIN client_identity_bindings i
    ON i.user_id=m.user_id AND i.email=lower(trim(m.email))
    WHERE m.user_id=? AND NOT EXISTS(SELECT 1 FROM client_access_revocations WHERE user_id=m.user_id AND blocked=1))`;
  const args = requireMember ? [userId] : [];
  // A tombstone retains revision ordering when a plan is withdrawn.
  const result=current
    ? await db.prepare('UPDATE plans SET doc = ?, updated_at = ? WHERE user_id = ? AND updated_at = ?' + (requireMember ? ' AND ' + member : '')).bind(raw,revision,userId,before,...args).run()
    : await db.prepare('INSERT OR IGNORE INTO plans (user_id, doc, updated_at) SELECT ?, ?, ?' + (requireMember ? ' WHERE ' + member : '')).bind(userId,raw,revision,...args).run();
  if(result.meta?.changes!==1) return {status:409,error:'plan_changed'};
  return {status:200,ok:true,updated_at:revision,cleared:doc==null,size:raw.length};
}
export async function receiveDelivery(db,userId,revision) {
  await ensureDelivery(db);
  if(!Number.isSafeInteger(revision)) return {status:400,error:'invalid_revision'};
  // A retry or a second device must report the first acknowledgement of this
  // revision. Reading the receipt in the same transaction rejects stale retries.
  const [, result] = await db.batch([
    db.prepare(`INSERT INTO plan_receipts (user_id, revision, received_at)
      SELECT user_id, updated_at, ? FROM plans WHERE user_id = ? AND updated_at = ?
      ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision, received_at = excluded.received_at
      WHERE plan_receipts.revision <> excluded.revision`).bind(Date.now(),userId,revision),
    db.prepare(`SELECT r.received_at FROM plan_receipts r JOIN plans p
      ON p.user_id=r.user_id AND p.updated_at=r.revision
      WHERE r.user_id=? AND r.revision=?`).bind(userId,revision),
  ]);
  const receipt = result.results?.[0];
  return receipt ? {status:200,ok:true,received_at:receipt.received_at} : {status:409,error:'plan_changed'};
}
