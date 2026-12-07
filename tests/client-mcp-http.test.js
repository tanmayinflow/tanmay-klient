import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";
import { makeEnv, req } from "./helpers/env.js";
import { startClientAiBridge } from "../src/ai/bridge.js";

test("the public MCP SDK and authenticated app bridge round-trip client notes through the real Worker",async()=>{
  const env=makeEnv();
  const app=(email,path,body,method=body ? "POST" : "GET")=>worker.fetch(req(path,{email,method,body}),env);
  async function connect(email,permission) {
    await app(email,"/api/me");
    assert.equal((await app(email,"/api/join",{word:"otevri se"})).status,200);
    const coll={modules:["zapisnik"],notebook:[{id:"local",text:"local note"},{id:"locked",text:"secret",zamek:true}]};
    assert.equal((await app(email,"/api/state",{doc:{coll,edits:{}},modules:["zapisnik"]},"PUT")).status,200);
    const response=await app(email,"/api/ai/admin/connections",{name:"SDK test",perms:{zapisnik:permission}});
    const {connection}=await response.json();
    return {email,connection,coll};
  }
  const owner=await connect("client-one@example.test","write"), other=await connect("client-two@example.test","read");
  let nextId=0;
  async function rpc(actor,method,params,modern=false) {
    const headers={Authorization:"Bearer "+actor.connection.token,Accept:"application/json, text/event-stream","Content-Type":"application/json"};
    if (modern) {
      Object.assign(headers,{"Mcp-Method":method,"MCP-Protocol-Version":"2026-07-28",...(params.name ? {"Mcp-Name":params.name} : {})});
      params={...params,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{name:"test",version:"1"}}};
    }
    const response=await worker.fetch(new Request("https://klient.example.test/api/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:++nextId,method,params})}),env);
    const text=await response.text();
    const data=response.headers.get("Content-Type")?.includes("event-stream") ? JSON.parse(text.split("\n").filter(l=>l.startsWith("data: ")).at(-1).slice(6)) : JSON.parse(text);
    return {status:response.status,data};
  }
  async function call(actor,name,args) {
    const {status,data}=await rpc(actor,"tools/call",{name,arguments:args},true);
    assert.equal(status,200,JSON.stringify(data)); assert.ok(data.result,JSON.stringify(data));
    if (data.result.isError) return {error:data.result.content[0].text};
    return JSON.parse(data.result.content[0].text);
  }
  const initialized=await rpc(owner,"initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"QA",version:"1"}});
  assert.equal(initialized.status,200,JSON.stringify(initialized.data));
  assert.equal(initialized.data.result?.serverInfo.name,"tanmay-klient",JSON.stringify(initialized.data));
  const tools=(await rpc(owner,"tools/list",{},true)).data.result.tools.map(t=>t.name);
  assert.deepEqual(tools.sort(),["app_overview","change_undo","changes_list","create_record","list_records","read_record","search","update_record"]);
  const {rooms}=await call(owner,"app_overview",{});
  assert.deepEqual(rooms,[{room:"zapisnik",permission:"write",synced:false}]);
  let wake, dirty=false;
  const win=new EventTarget(), doc=new EventTarget();
  Object.assign(win,{setInterval:()=>1,clearInterval:()=>{},setTimeout:cb=>{wake=cb;return 1;},clearTimeout:()=>{}});
  const stop=startClientAiBridge({
    current:()=>true,available:room=>room==="zapisnik",synced:()=>!dirty,latest:async()=>true,view:()=>owner.coll,
    persist:update=>{owner.coll=update(owner.coll);dirty=true;},
    fetcher:(path,init)=>app(owner.email,path,init.body ? JSON.parse(init.body) : undefined),
  },{win,doc});
  async function tick() {win.dispatchEvent(new Event("tm-ai-connections-changed"));await wake();}
  async function save() {
    assert.equal((await app(owner.email,"/api/state",{doc:{coll:owner.coll,edits:{}},modules:["zapisnik"]},"PUT")).status,200);
    dirty=false;await tick();
  }
  try {
    await tick();
    assert.equal((await call(owner,"read_record",{room:"zapisnik",id:"local"})).record.text,"local note");
    assert.equal((await call(owner,"read_record",{room:"zapisnik",id:"locked"})).error,"missing");
    assert.equal((await call(owner,"list_records",{room:"zapisnik"})).records.length,1);
    assert.equal((await call(other,"read_record",{room:"zapisnik",id:"local"})).error,"open-app-to-sync");
    assert.equal((await call(other,"create_record",{room:"zapisnik",fields:{text:"no"}})).error,"read-only");
    const result=await call(owner,"create_record",{room:"zapisnik",fields:{title:"SDK created",text:"scoped"}});
    assert.ok(result.seq>0);await tick();assert.equal(owner.coll.notebook[0].id,result.id);await save();
    assert.equal((await call(owner,"read_record",{room:"zapisnik",id:result.id})).record.text,"scoped");
    assert.equal((await call(owner,"search",{query:"scoped"})).records[0].id,result.id);
    assert.equal((await call(owner,"changes_list",{})).changes[0].status,"applied");
    const changed=await call(owner,"update_record",{room:"zapisnik",id:result.id,fields:{text:"changed"}});
    assert.ok(changed.seq>result.seq);await tick();await save();
    assert.equal((await call(owner,"read_record",{room:"zapisnik",id:result.id})).record.text,"changed");
    await call(owner,"change_undo",{seq:changed.seq});await tick();await save();
    assert.equal((await call(owner,"read_record",{room:"zapisnik",id:result.id})).record.text,"scoped");
    assert.equal((await app(owner.email,"/api/ai/admin/connections/"+owner.connection.id,{revoke:true})).status,200);
    assert.equal((await rpc(owner,"tools/list",{})).status,401);
  } finally { stop(); }
});
