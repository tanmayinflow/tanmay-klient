import assert from "node:assert/strict";
import test from "node:test";
import { audioChapters } from "../src/shared/product/audioChapters.js";

const int = value => { const out=Buffer.alloc(4); out.writeUInt32BE(value); return out; };
const sync = n => Buffer.from([(n>>21)&127,(n>>14)&127,(n>>7)&127,n&127]);
function frame(type, data, size) {return Buffer.concat([Buffer.from(type),size(data.length),Buffer.alloc(2),data]);}
for (const version of [3,4]) test("ID3v2."+version+" chapter markers preserve time and title", async()=>{
  const size = version===4 ? sync : int;
  const title=frame("TIT2",Buffer.concat([Buffer.from([3]),Buffer.from("Úvod")]),size);
  const ch=frame("CHAP",Buffer.concat([Buffer.from("ch1\0"),int(45000),int(65000),Buffer.alloc(8),title]),size);
  const blob=new Blob([Buffer.from("ID3"),Buffer.from([version,0,0]),sync(ch.length),ch]);
  assert.deepEqual(await audioChapters(blob),[{start:45,title:"Úvod"}]);
});
test("MP4 audiobook chapter list reads hundred-nanosecond timestamps", async()=>{
  const atom=(name,data)=>Buffer.concat([int(data.length+8),Buffer.from(name),data]);
  const title=Buffer.from("Druhá");
  const ch=atom("chpl",Buffer.concat([Buffer.from([1,0,0,0,0,0,0,0,1]),int(0),int(605000000),Buffer.from([title.length]),title]));
  const file=new Blob([atom("ftyp",Buffer.from("M4B ")),atom("moov",atom("udta",ch))]);
  assert.deepEqual(await audioChapters(file),[{start:60.5,title:"Druhá"}]);
});
test("missing and truncated chapter tags leave the audio playable", async()=>{
  for (const data of [Buffer.from("no chapters"),Buffer.from([73,68,51,3,0,0,127,127,127,127])])
    assert.deepEqual(await audioChapters(new Blob([data])),[]);
});
