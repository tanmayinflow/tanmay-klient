import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import {finishEditorText} from "../src/shared/ui/editorInteraction.js";
import { renderToStaticMarkup } from "react-dom/server";

// Execute the actual editor serializer, editor renderer and reading renderer.
const source = readFileSync("src/App.tsx", "utf8").replace(/\r\n/g, "\n");
function extract(name) {
  const start = source.indexOf("\nfunction " + name + "(") + 1;
  assert.ok(start > 0, name);
  return source.slice(start, source.indexOf("\n}", start) + 2);
}
const code = ts.transpileModule(["htmlToMd","mdToHtml","richInline","tmSetCaret"].map(extract).join("\n"), {
  compilerOptions: { jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022 }
}).outputText;
const none = /(?!)/;
const ctx = {
  React, finishEditorText, inkName:()=>null, tmZarov:text=>({text}),
  TG_RE:none, CARD_RE:none, IMG_RE:none, GD_RE:none, CHK_RE:none,
  HR_RE:none, OL_RE:none, UL_RE:none, QT_RE:none,
};
vm.runInNewContext(code, ctx);
const text = nodeValue => ({nodeType:3,nodeValue});
const el = (tagName,...childNodes) => ({ nodeType:1, tagName, childNodes, firstChild:childNodes[0], getAttribute:()=>null });

test("bold and italic survive saving with the same markers, in the editor and reading mode",()=>{
  for (const [body, markdown, expected] of [
    [el("B",el("I",text("příliš"))), "***příliš***", "<b><i>příliš</i></b>"],
    [el("I",el("B",text("obojí"))), "***obojí***", "<b><i>obojí</i></b>"],
    [el("B",text("a "),el("I",text("b"))), "**a *b***", "<b>a <i>b</i></b>"],
    [el("I",text("a "),el("B",text("b")),text(" c")), "*a **b** c*", "<i>a <b>b</b> c</i>"],
    [el("B",text("3*5")), "**3*5**", "<b>3*5</b>"],
    [el("I",text("a < b")), "*a < b*", "<i>a &lt; b</i>"],
  ]) {
    const saved = ctx.htmlToMd(el("ROOT",el("DIV",body)));
    assert.equal(saved,markdown);
    assert.equal(ctx.mdToHtml(saved,{}),"<div>"+expected+"</div>");
    const shown = renderToStaticMarkup(ctx.richInline(saved,{}))
      .replace(/<strong[^>]*>/g,"<b>").replaceAll("</strong>","</b>")
      .replaceAll("<em>","<i>").replaceAll("</em>","</i>");
    assert.equal(shown,expected);
  }
  assert.equal(ctx.mdToHtml("**one** and *two*",{}),"<div><b>one</b> and <i>two</i></div>");
});

test("placing the caret after pasted text respects inline formatting, list markers and empty lines",()=>{
  let location;
  const marker = {...el("SPAN",text("1.")), getAttribute:key=>key==="contenteditable" ? "false" : null};
  const first = text("one "), last = text("two");
  const block = el("DIV", marker, first, el("B",el("I",last)), text(""), el("BR"));
  ctx.tmIsMarker = n=>n===marker;
  ctx.window = { getSelection:()=>({removeAllRanges(){}, addRange(){}}) };
  ctx.document = { createRange:()=>({setStart:(n,i)=>{location=[n,i];}, collapse:toStart=>assert.ok(toStart)}) };
  ctx.tmSetCaret(block,null);
  assert.deepEqual(location,[last,3]);
  ctx.tmSetCaret(block,0);
  assert.deepEqual(location,[first,0]);
  ctx.tmSetCaret(block,5);
  assert.deepEqual(location,[last,1]);
  const empty = el("DIV",marker,el("BR"));
  ctx.tmSetCaret(empty,null);
  assert.deepEqual(location,[empty,1]);
});
