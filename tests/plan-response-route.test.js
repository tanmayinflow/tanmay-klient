import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { makeEnv, req } from './helpers/env.js';
import { ensureDelivery } from '../src/training/deliveryStore.js';

test('a plan response requires the mounted owner, active membership and an exact delivery revision', async t => {
  const env = makeEnv();
  t.after(() => env.DB._raw.close());
  const path = '/api/plan/acknowledgements';
  const email = 'first@example.test', other = 'second@example.test';
  const call = (address, body, owner) => worker.fetch(req(path, {
    email: address, method: body ? 'PUT' : 'GET', body: body ?? undefined,
    headers: owner ? { 'X-Tanmay-Owner': owner } : {},
  }), env);
  assert.equal((await call(email)).status, 403);
  const owners = [];
  await ensureDelivery(env.DB);
  for (const address of [email, other]) {
    const me = await (await worker.fetch(req('/api/me', { email: address }), env)).json();
    owners.push(me.owner);
    const joined = await worker.fetch(req('/api/join', { email: address, method: 'POST', body: { word: env.INVITE_WORD } }), env);
    assert.equal(joined.status, 200);
    const member = await env.DB.prepare('SELECT user_id FROM members WHERE email=?').bind(address).first();
    await env.DB.prepare('INSERT INTO plans VALUES(?,?,?)').bind(member.user_id, JSON.stringify({ plans: [{ id: 'p' }] }), 3).run();
  }
  const input = { planId: 'p', revision: 3, expectedUpdatedAt: null, kind: 'question', message: 'What time?' };
  for (const [address, owner] of [[email, null], [other, owners[0]]]) {
    const response = await call(address, input, owner);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'account-changed');
  }
  const saved = await call(email, input, owners[0]);
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get('Cache-Control'), /no-store/);
  assert.equal((await saved.json()).answers[0].message, input.message);
  assert.equal((await call(email, input, owners[0])).status, 409);
  assert.deepEqual((await (await call(other, null, owners[1])).json()).answers, []);
  assert.equal((await call(other, null, owners[0])).status, 409);
});
