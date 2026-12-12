// One database, two views of the same lesson. All fixtures are synthetic.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { seedBooking, givePackage, at, FIXED_NOW as now } from './helpers/seed.js';
import { handleClient, handleCoach } from '../worker/booking/api.js';
import { createBooking, creditSummary } from '../worker/booking/engine.js';
import { bookingRevision } from '../src/booking/index.js';

beforeEach(t => t.mock.timers.enable({ apis: ['Date'], now }));
const start = at('2025-08-18', '10:00');
const input = extra => ({ actor: 'COACH', clientId: 'cl_a', serviceId: 'svc_pt', locationId: 'loc_studio', startsAt: start, now, ...extra });

async function setup() {
  const db = makeD1();
  await seedBooking(db);
  await db.prepare('CREATE TABLE members(user_id TEXT PRIMARY KEY,email TEXT)').run();
  await db.prepare("INSERT INTO members VALUES('a-example-test','a@example.test'),('b-example-test','b@example.test')").run();
  await db.prepare("UPDATE booking_services SET buffer_before_min=0, buffer_after_min=0 WHERE id='svc_pt'").run();
  for (const id of ['cl_a','cl_b']) await givePackage(db, id, 5);
  return db;
}

async function call(db, path, body, account='a-example-test') {
  const url = new URL('https://example.test/api/' + path);
  const request = new Request(url, body === undefined ? {} : {
    method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body),
  });
  const response = path.startsWith('client/')
    ? await handleClient(request, { DB:db }, url, account, {})
    : await handleCoach(request, { KLIENT_DB:db }, url, {});
  return { status:response.status, ...await response.json() };
}
const expected = b => bookingRevision(b);

test('a moved request cannot be approved or cancelled on a stale screen, and confirmation reaches both roles', async () => {
  const db = await setup();
  const first = await call(db, 'client/bookings', { serviceId:'svc_req', locationId:'loc_studio', startsAt:start });
  assert.equal(first.status,200);
  const b = first.booking;
  assert.equal(b.status,'REQUESTED');
  const path = 'booking/bookings/' + b.id;
  const moved = await call(db, path+'/reschedule', { ...expected(b), startsAt:start+7200000 });
  assert.equal(moved.status,200);
  for (const action of [path+'/confirm',path+'/reject',path+'/cancel','client/bookings/'+b.id+'/cancel']) {
    const stale = await call(db, action, expected(b));
    assert.equal(stale.status,409,action);
    assert.equal(stale.error,'BOOKING_CHANGED');
  }
  const invalid = await call(db,path+'/confirm',{expectedVersion:'1'});
  assert.equal(invalid.status,400);
  const confirmed = await call(db,path+'/confirm',expected(moved.booking));
  assert.equal(confirmed.booking.status,'CONFIRMED');
  const own = (await call(db,'client/bookings')).upcoming[0];
  assert.deepEqual(expected(own),expected(confirmed.booking));
  assert.equal(own.startsAt,start+7200000);
  assert.equal(own.status,'CONFIRMED');
  assert.equal((await creditSummary(db,'cl_a')).balance.reserved,1);
  assert.equal((await call(db,'client/bookings/'+b.id+'/cancel',expected(own))).status,200);
  assert.equal((await creditSummary(db,'cl_a')).balance.available,5);
  assert.equal((await call(db,'booking/clients')).clients.find(c=>c.id==='cl_a').nextBooking,null);
});

test('each coach profile follows its own group attendance, note, payment and next appointment beyond this week', async () => {
  const db = await setup();
  await db.prepare("UPDATE booking_services SET capacity=2,price_minor=50000 WHERE id='svc_pt'").run();
  const shared = await createBooking(db,input({clientIds:['cl_a','cl_b'],clientNote:'Only A'}));
  const later = await createBooking(db,input({clientId:'cl_b',serviceId:'svc_req',startsAt:at('2025-09-10','10:00')}));
  const roster = async () => new Map((await call(db,'booking/clients')).clients.map(c=>[c.id,c]));
  const first = await roster();
  for (const id of ['cl_a','cl_b']) {
    assert.equal(first.get(id).nextBooking.id,shared.id);
    assert.equal(first.get(id).nextBooking.clientId,id);
    assert.deepEqual(first.get(id).balance,(await creditSummary(db,id)).balance);
  }
  const cancel = await call(db,'client/bookings/'+shared.id+'/cancel',{},'b-example-test');
  assert.equal(cancel.status,200);
  const second = await roster();
  assert.equal(second.get('cl_a').nextBooking.id,shared.id);
  assert.equal(second.get('cl_b').nextBooking.id,later.id);
  assert.equal(second.get('cl_b').nextBooking.status,'REQUESTED');
  const history = (await call(db,'booking/clients/cl_b/bookings')).bookings.find(x=>x.id===shared.id);
  assert.equal(history.clientId,'cl_b');
  assert.equal(history.status,'CANCELLED_CLIENT');
  assert.equal(history.clientNote,'');
  const mine = await call(db,'client/bookings',undefined,'b-example-test');
  assert.deepEqual(mine.upcoming.map(b=>b.id),[later.id]);
  assert.equal(mine.past[0].historyOnly,true);
  assert.ok(!JSON.stringify(mine).includes('Only A'));
  assert.ok(!JSON.stringify(mine).includes('a@example.test'));
});

test('client history and calendar list keep nearest appointments and fetch related data in batches', async () => {
  const db=await setup();
  for (let i=0;i<102;i++) {
    const ms=start+i*3600000;
    await db.prepare(`INSERT INTO bookings(id,client_id,service_id,location_id,starts_at_utc,ends_at_utc,local_date,status,created_at,updated_at)
      VALUES(?,'cl_a','svc_pt','loc_studio',?,?,?,'CONFIRMED',?,?)`)
      .bind('many_'+i,ms,ms+3600000,new Date(ms+7200000).toISOString().slice(0,10),now,now).run();
  }
  let queries=0;
  const prepare=db.prepare;
  db.prepare=sql=>{queries++;return prepare(sql);};
  const mine=await call(db,'client/bookings');
  assert.equal(mine.upcoming.length,100);
  assert.equal(mine.upcoming[0].id,'many_0');
  assert.ok(queries<=10,'client list used '+queries+' queries');
  assert.ok(!JSON.stringify(mine).includes('cl_a'));
  queries=0;
  const calendar=await call(db,'booking/calendar?from=2025-08-18&days=7');
  assert.equal(calendar.bookings.length,102);
  assert.equal(calendar.bookings[0].participants[0].email,'a@example.test');
  assert.equal(calendar.bookings[0].clientName,'Klient A');
  assert.ok(queries<=12,'coach calendar used '+queries+' queries');
});

test('moving an online appointment to the studio clears the old meeting link on both sides', async () => {
  const db = await setup();
  const original=await createBooking(db,input({locationId:'loc_online'}));
  assert.ok(original.meeting_url);
  const moved=await call(db,'booking/bookings/'+original.id+'/reschedule',{startsAt:start,locationId:'loc_studio'});
  assert.equal(moved.booking.meetingUrl,'');
  const mine=await call(db,'client/bookings/'+original.id);
  assert.equal(mine.booking.meetingUrl,'');
  assert.equal(mine.booking.location.id,'loc_studio');
});
