import test from "node:test";
import assert from "node:assert/strict";
import { editorBuffer, editorBlockShortcut, editorMenuPosition, editorRangeInside, finishEditorText, focusEditorRange } from "../src/shared/ui/editorInteraction.js";

test("the physical digit row works on shifted layouts and AltGr and composition are left alone",()=>{
  const keys={ctrlKey:true,shiftKey:true,code:"Digit3",key:"#"};
  assert.equal(editorBlockShortcut(keys),"h3");
  assert.equal(editorBlockShortcut({...keys,key:"š",code:"Digit2",ctrlKey:false,metaKey:true}),"h2");
  assert.equal(editorBlockShortcut({...keys,altKey:true}),null);
  assert.equal(editorBlockShortcut({...keys,isComposing:true}),null);
  assert.equal(editorBlockShortcut({...keys,code:undefined,key:"9"}),"chk");
});

test("editor menu fits above the keyboard even with a zoomed and offset viewport",()=>{
  for (const width of [250,320,390,1280]) {
    const view={width,height:361,offsetTop:84,offsetLeft:17};
    const box=editorMenuPosition({left:width-4,top:330,bottom:350},view,60);
    assert.ok(box.left>=view.offsetLeft+8 && box.left+box.width<=view.offsetLeft+width-8);
    assert.ok(box.top>=view.offsetTop+8 && box.top+box.maxHeight<=330);
    assert.equal(editorMenuPosition({left:14,top:90,bottom:106},view,60).top,112);
  }
});

test("a range remembered before focus wins over a fresh caret and cannot span another note",()=>{
  const inner={},outside={};
  let pos=null;
  const editor={ contains:n=>n===inner,focus(){pos={startContainer:inner,endContainer:inner,startOffset:0,endOffset:0};} };
  const saved={ startContainer:inner,endContainer:inner,startOffset:1,endOffset:6 };
  const sel={ get rangeCount(){return Number(!!pos)},getRangeAt:()=>pos,removeAllRanges(){pos=null},addRange(r){pos=r} };
  focusEditorRange(editor,saved,sel);
  assert.equal(pos,saved);
  assert.equal(editorRangeInside(editor,{...saved,endContainer:outside}),false);
  assert.equal(editorRangeInside(editor,{...saved,startContainer:outside}),false);
});

test("typing in a long text serializes one paragraph, falling back immediately on structural edits", t=>{
  let pending=[], closed=false, normalized=0, rendered=0;
  const old=globalThis.MutationObserver;
  t.after(()=>{ if(old)globalThis.MutationObserver=old;else delete globalThis.MutationObserver; });
  globalThis.MutationObserver=class {
    observe(){}
    takeRecords(){return pending.splice(0)}
    disconnect(){closed=true}
  };
  const root={childNodes:[],querySelector:()=>null};
  root.childNodes=Array.from({length:500},(_,index)=>({parentNode:root,text:String(index)}));
  const toLines=(node,map)=>{
    rendered+=node.childNodes.length;
    return node.childNodes.map((child,i)=>{map?.set(child,i);return child.text;});
  };
  const tracker=editorBuffer(root,toLines);
  const read=()=>tracker.read(true,()=>normalized++);
  read();
  for(let i=0;i<60;i++){
    const block=root.childNodes[i];
    block.text+="á";
    pending.push({type:"characterData",target:{parentNode:block}});
    assert.equal(read(),root.childNodes.map(c=>c.text).join("\n"));
  }
  assert.equal(rendered,560);
  assert.equal(normalized,1);
  root.childNodes.shift();
  pending.push({type:"childList",target:root});
  assert.equal(read(),root.childNodes.map(c=>c.text).join("\n"));
  assert.equal(normalized,2);
  tracker.close();
  assert.ok(closed);
  assert.equal(finishEditorText(["a","",""]),"a\n");
});
