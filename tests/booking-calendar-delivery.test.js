// A fake Google Calendar that distinguishes inserting a resource from updating it.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './helpers/env.js';
import { seedBooking, givePackage, at, FIXED_NOW as now } from './helpers/seed.js';
import { createBooking, transitionBooking } from '../worker/booking/engine.js';
import { handleCoach } from '../worker/booking/api.js';
import * as G from '../worker/booking/google.js';
import * as R from '../worker/booking/repo.js';

beforeEach(t => t.mock.timers.enable({ apis:['Date'], now }));
const env = {
  GOOGLE_CLIENT_ID:'example.test', GOOGLE_CLIENT_SECRET:'fixture',
  GOOGLE_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),
  GOOGLE_REDIRECT_URI:'https://example.test/callback',
};
const reply=(status,reason)=>Response.json(reason?{error:{errors:[{reason}]}}:{},{status});

async function setup(t, respond) {
  const db=makeD1();
  await seedBooking(db);
  await givePackage(db,'cl_a',5);
  const sealed=await G.sealToken(env,'fixture-refresh');
  await db.prepare(`INSERT INTO google_connections
    (id,owner_id,token_ciphertext,token_iv,write_calendar_id,status,created_at,updated_at)
    VALUES('gc','primary',?,?,'sessions','CONNECTED',?,?)`).bind(sealed.ciphertext,sealed.iv,now,now).run();
  const booking=await createBooking(db,{clientId:'cl_a',serviceId:'svc_pt',locationId:'loc_studio',
    startsAt:at('2025-08-18','10:00'),now,actor:'COACH',clientNote:'Only this client',coachNote:'Only this coach'});
  const writes=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url===G.TOKEN_ENDPOINT)return Response.json({access_token:'fixture',expires_in:3600});
    if(url===G.CAL_API+'/calendars/sessions')return Response.json({id:'sessions'});
    const write={path:new URL(url).pathname,method:options.method,body:JSON.parse(options.body)};
    writes.push(write);
    return respond(write,writes.length,db,booking);
  });
  t.after(()=>G.forgetAccessToken());
  return {db,booking,writes};
}

for(const duplicate of [false,true])test('a missing event uses the same ID when inserted'+(duplicate?' and retried after a duplicate':''),async t=>{
  const {db,booking,writes}=await setup(t,(_,i)=>i===1?reply(404,'notFound'):i===2&&duplicate?reply(409,'duplicate'):reply(200));
  const result=await G.drainOutbox(db,env);
  assert.equal(result.drained,1);
  assert.deepEqual(writes.map(w=>w.method),duplicate?['PUT','POST','PUT']:['PUT','POST']);
  const gid=G.base32hex('bk'+booking.id);
  assert.equal(writes[1].body.id,gid);
  assert.equal(writes[1].path,'/calendar/v3/calendars/sessions/events');
  for(const w of writes.filter(w=>w.method==='PUT'))assert.equal(w.path,writes[1].path+'/'+gid);
  assert.ok(!/Only this client|Only this coach|credit_cost_units|a@example.test/.test(JSON.stringify(writes)));
  assert.equal((await R.getBooking(db,booking.id)).google_event_id,gid);
  assert.equal((await G.drainOutbox(db,env)).considered,0);
});

test('editing a note before the initial delivery preserves the job and changing a meeting link refreshes it',async t=>{
  const {db,booking,writes}=await setup(t,()=>reply(200));
  const url=new URL('https://example.test/api/booking/bookings/'+booking.id);
  const patch=body=>handleCoach(new Request(url,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),{KLIENT_DB:db},url,{});
  assert.equal((await patch({coachNote:'Only this coach, edited'})).status,200);
  await G.drainOutbox(db,env);
  assert.equal(writes.length,1);
  assert.ok(!JSON.stringify(writes).includes('Only this'));
  assert.equal(writes[0].body.extendedProperties.private.tmBookingVersion,'2');
  assert.equal((await patch({meetingUrl:'https://example.test/session'})).status,200);
  await G.drainOutbox(db,env);
  assert.equal(writes.length,2);
  assert.ok(writes[1].body.description.includes('https://example.test/session'));
  assert.equal((await patch({coachNote:'Another private note'})).status,200);
  assert.equal((await G.drainOutbox(db,env)).considered,0);
});

test('a missing cancelled event is already gone, never recreated',async t=>{
  const {db,booking,writes}=await setup(t,()=>reply(404,'notFound'));
  await transitionBooking(db,booking.id,'cancel',{actor:'COACH',now});
  await G.drainOutbox(db,env);
  assert.deepEqual(writes.map(w=>w.method),['PATCH']);
  assert.equal((await R.getBooking(db,booking.id)).sync_status,'SYNCED');
});

test('a cancellation during an in-flight write cannot be marked delivered by the older response',async t=>{
  const {db,booking,writes}=await setup(t,async (_,i,current,b)=>{
    if(i===1)await transitionBooking(current,b.id,'cancel',{actor:'COACH',now});
    return reply(200);
  });
  await G.drainOutbox(db,env);
  assert.equal((await R.getBooking(db,booking.id)).sync_status,'PENDING');
  await G.drainOutbox(db,env);
  assert.deepEqual(writes.map(w=>w.method),['PUT','PATCH']);
  assert.equal((await R.getBooking(db,booking.id)).sync_status,'SYNCED');
});

test('a late successful write requeues a cancellation that already reached Google',async t=>{
  const {db,booking,writes}=await setup(t,async (_,i,current,b)=>{
    if(i===1){
      await transitionBooking(current,b.id,'cancel',{actor:'COACH',now});
      const cancel=(await R.dueOutbox(current,now,5)).find(row=>row.action==='CANCEL');
      await G.runOutboxJob(current,env,cancel);
    }
    return reply(200);
  });
  await G.drainOutbox(db,env);
  const pending=await R.dueOutbox(db,now,5);
  assert.deepEqual(pending.map(job=>job.action),['CANCEL']);
  await G.drainOutbox(db,env);
  assert.deepEqual(writes.map(w=>w.method),['PUT','PATCH','PATCH']);
  assert.equal((await R.getBooking(db,booking.id)).sync_status,'SYNCED');
});

test('a previously delivered event removed in Google is not re-inserted by an ordinary edit',async t=>{
  const {db,booking,writes}=await setup(t,(_,i)=>i===1?reply(200):reply(404,'notFound'));
  await G.drainOutbox(db,env);
  const url=new URL('https://example.test/api/booking/bookings/'+booking.id);
  await handleCoach(new Request(url,{method:'PATCH',headers:{'content-type':'application/json'},
    body:JSON.stringify({meetingUrl:'https://example.test/changed'})}),{KLIENT_DB:db},url,{});
  await G.drainOutbox(db,env);
  assert.deepEqual(writes.map(w=>w.method),['PUT','PUT']);
  assert.equal((await R.getBooking(db,booking.id)).status,'CONFIRMED');
});
