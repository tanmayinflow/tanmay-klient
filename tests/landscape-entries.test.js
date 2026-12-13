import test from "node:test";
import assert from "node:assert/strict";
import { changeEntryRefs, findLandscapeEntries, landscapeEntries, openLandscapeEntry } from "../src/shared/product/landscapeEntries.js";

const week = "2026-12-07";
function fixture() {
  const calls = [];
  const st = {
    coll:{
      journal:[{id:"1",title:"Večer",date:"2026-12-10",text:"Pozdní déšť"},{id:"2",date:"2026-12-15"}],
      notebook:[{id:"1",title:"Hudba",date:"2026-12-08",tag:"Umění"},
        {id:"2",title:"Vhled",date:"2026-12-09",tags:["Poznámky","Vhledy"]},
        {id:"3",title:"Starší",date:"2026-12-06",tag:"Umění"}],
      calendarAllDay:[{id:"1",start:"2026-12-11",end:"2026-12-12",title:"Výlet"}],
    },
    edits:{
      "2026-12-06":{calendarTimed:[{id:"1",time:"23:00",title:"Noc"}]},
      "2026-12-07":{calendarTimed:[{id:"1",time:"00:00",title:"Noc"}]},
    },
    areaMetaOf:()=>({entryRefs:[]}),
    setOpenTarget:target=>calls.push(target),
    setSelDate:date=>calls.push(date),
  };
  return {st,calls,go:room=>calls.push(room)};
}

test("landscape links persist only typed IDs and follow original changes without editing the source",()=>{
  const {st} = fixture();
  const {choices} = landscapeEntries(st,"Art",week);
  const note = choices.find(row=>row.kind==="notebook" && row.id==="1");
  const journal = choices.find(row=>row.kind==="journal" && row.id==="1");
  const refs = changeEntryRefs(changeEntryRefs([],note,true),journal,true);
  assert.deepEqual(refs,[{kind:"notebook",id:"1"},{kind:"journal",id:"1"}]);
  assert.deepEqual(changeEntryRefs(refs,note,true),refs);
  assert.deepEqual(changeEntryRefs(refs,{kind:"__proto__",id:"4"},true),refs);
  st.areaMetaOf = ()=>({entryRefs:refs});
  st.coll.notebook[0].title = "New name";
  assert.deepEqual(landscapeEntries(st,"Art",week).linked.map(row=>row.title),["Večer","New name"]);
  st.coll.journal = [];
  const missing = landscapeEntries(st,"Art",week).linked.at(-1);
  assert.equal(missing.unavailable,true);
  assert.equal(missing.title,undefined);
  assert.deepEqual(changeEntryRefs(refs,missing,false),[{kind:"notebook",id:"1"}]);
  assert.equal(st.coll.notebook[0].title,"New name");
});

test("landscape suggestions respect exact tags, selected week, link status and diacritic-insensitive search",()=>{
  const {st} = fixture();
  const {choices,suggestions} = landscapeEntries(st,"Art",week);
  assert.deepEqual(suggestions.map(row=>row.id),["1"]);
  assert.deepEqual(landscapeEntries(st,"Life mission",week).suggestions.map(row=>row.id),["2"]);
  assert.deepEqual(landscapeEntries(st,"Body",week).suggestions,[]);
  assert.equal(choices[0].title,"Výlet");
  assert.deepEqual(findLandscapeEntries(choices,"dest","denik").map(row=>row.title),["Večer"]);
  assert.deepEqual(findLandscapeEntries(choices,"9.12.2026","zapisnik").map(row=>row.title),["Vhled"]);
  assert.equal(findLandscapeEntries(choices,"hudba","praxe").length,0);
  st.areaMetaOf = ()=>({entryRefs:[{kind:"notebook",id:"1"}]});
  assert.deepEqual(landscapeEntries(st,"Art",week).suggestions,[]);
});

test("landscapes cannot enumerate or open hidden rooms, even with old links",()=>{
  const {st,calls,go} = fixture();
  const found = landscapeEntries(st,"Art",week).choices;
  st.areaMetaOf = ()=>({entryRefs:found});
  st.caps = {journal:false};
  st.landscapeRoomAvailable = room=>room==="denik";
  st.coll = new Proxy({}, {get(){throw Error("Read a hidden room");}});
  assert.deepEqual(landscapeEntries(st,"Art",week),{linked:[],choices:[],suggestions:[]});
  for (const row of found) assert.equal(openLandscapeEntry(st,go,row),false);
  assert.deepEqual(calls,[]);
});

test("unaddressable, draft, duplicate, deleted, workshop and reset records stay out of the picker",()=>{
  const {st}=fixture();
  st.coll.notebook = [{id:"x",folder:"Sociální sítě/Ukázka"},{id:"y",notebookDraft:true},{id:"z",deletedAt:1}];
  st.coll.journal = [{id:"a"},{id:"a"},{id:" "},null];
  st.coll.calendarAllDay.push({id:"gone",start:"2026-12-12",end:"2026-12-13",deleted:true});
  st.coll.praxeStart = "2026-12-12";
  assert.deepEqual(landscapeEntries(st,"Art",week).choices,[]);
});

test("landscapes route notes directly and open the correct practice day for stable multi-day and all-day event IDs",()=>{
  const {st,calls,go} = fixture();
  const {choices} = landscapeEntries(st,"Art",week);
  assert.equal(choices.filter(row=>row.kind==="timed").length,1);
  for (const kind of ["journal","notebook","timed","allDay"]) {
    assert.equal(openLandscapeEntry(st,go,choices.find(row=>row.kind===kind && row.id==="1")),true);
  }
  assert.deepEqual(calls,[
    {kind:"journal",id:"1"},"denik",{kind:"notebook",id:"1"},"zapisnik",
    week,{kind:"practice",id:week,phase:"den",schedule:true},"praxe",
    "2026-12-11",{kind:"practice",id:"2026-12-11",phase:"den",schedule:false},"praxe",
  ]);
});
