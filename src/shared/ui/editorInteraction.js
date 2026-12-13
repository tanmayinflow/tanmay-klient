// Track only text mutations within a previously serialized paragraph.
// Any structural edit, style change or unrecognized mutation takes the full path.
// Both paths emit the same Markdown synchronously, including on the last keystroke.
export function editorBuffer(root, serialize) {
  let index, lines, dirty = null, rebuild = true;
  const inspect = records => {
    for (const change of records) {
      if (change.target === root && change.attributeName === "data-empty") continue;
      if (change.type !== "characterData") { rebuild = true; break; }
      let node = change.target;
      while (node && node.parentNode !== root) node = node.parentNode;
      if (!index?.has(node) || (dirty && node !== dirty)) { rebuild = true; break; }
      dirty = node;
    }
  };
  const observer = typeof MutationObserver === "function" ? new MutationObserver(inspect) : null;
  observer?.observe(root,{childList:true, attributes:true, subtree:true, characterData:true});
  function read(typing, normalize) {
    if (observer) inspect(observer.takeRecords());
    // Changing an empty separator can renumber a whole list. Rebuild such documents.
    if (typing && !rebuild && dirty && index?.has(dirty)) {
      const updated = serialize({childNodes:[dirty]}, null, true);
      if (updated.length === 1) {
        lines[index.get(dirty)] = updated[0];
        dirty = null;
        return finishEditorText(lines);
      }
    }
    normalize(root);
    index = observer && root.childNodes.length >= 16 && !root.querySelector("[data-ol]") ? new WeakMap() : null;
    lines = serialize(root,index,true);
    observer?.takeRecords();
    dirty = null;
    rebuild = false;
    return finishEditorText(lines);
  }
  return { root, read, close:()=>observer?.disconnect() };
}

export function finishEditorText(lines) {
  const text = lines.join("\n");
  return text.trim() === "" ? "" : text.endsWith("\n") ? text.slice(0,-1) : text;
}

export function editorBlockShortcut(event) {
  if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey || event.isComposing) return null;
  const key = /^Digit\d$/.test(event.code) ? event.code.slice(-1) : event.key;
  return ({ "1":"h1", "2":"h2", "3":"h3", "0":"p", "8":"ul", "7":"ol", "9":"chk" })[key] || null;
}

export function editorRangeInside(el, range) {
  return !!(el && range && el.contains(range.startContainer) && el.contains(range.endContainer));
}

// Focusing a contenteditable on iOS may create a new, empty range at its start.
// Capture the intended selection before focus and restore it only in the same editor.
export function focusEditorRange(el, saved, selection) {
  const live = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const range = editorRangeInside(el,live) ? live.cloneRange() : saved;
  el.focus();
  if (!selection || !editorRangeInside(el,range)) return;
  const active = selection.rangeCount ? selection.getRangeAt(0) : null;
  if (active && active.startContainer === range.startContainer && active.startOffset === range.startOffset &&
      active.endContainer === range.endContainer && active.endOffset === range.endOffset) return;
  try { selection.removeAllRanges(); selection.addRange(range); } catch {}
}

// Leave room for the keyboard and the writing toolbar on narrow screens.
export function editorMenuPosition(rect, viewport, toolbar = 0) {
  const left = viewport.offsetLeft || 0, top = viewport.offsetTop || 0;
  const width = Math.min(276, Math.max(1,viewport.width - 16));
  const bottom = top + viewport.height - toolbar;
  const below = bottom - rect.bottom - 14, above = rect.top - top - 14;
  const up = below < 200 && above > below;
  const maxHeight = Math.min(292, Math.max(44, up ? above : below), Math.max(1,bottom - top - 16));
  return {
    left:Math.max(left+8,Math.min(rect.left,left+viewport.width-width-8)),
    top:Math.max(top+8,Math.min(up ? rect.top - 6 - maxHeight : rect.bottom+6,bottom-maxHeight-8)),
    width, maxHeight,
  };
}

export function editorBookmark(root, range, findBlock) {
  if (!editorRangeInside(root,range)) return null;
  const point = (node,offset) => {
    const block = findBlock(root,node);
    if (!block || block.tagName === "FIGURE") return null;
    const index = Array.prototype.indexOf.call(root.children,block);
    if (index < 0) return null;
    const before = root.ownerDocument.createRange();
    before.selectNodeContents(block);
    before.setEnd(node,offset);
    return {index,offset:before.toString().length};
  };
  const start = point(range.startContainer,range.startOffset);
  const end = range.collapsed ? start : point(range.endContainer,range.endOffset);
  return start && end ? { start,end } : null;
}

export function restoreEditorBookmark(root, saved) {
  const doc = root.ownerDocument;
  const locate = ({index,offset}) => {
    const block = root.children[index];
    if (!block || block.tagName === "FIGURE") return null;
    const walker = doc.createTreeWalker(block,4); // SHOW_TEXT
    let node;
    while ((node=walker.nextNode())) {
      const length = node.nodeValue.length;
      if (offset <= length && !node.parentElement.closest('[contenteditable="false"]'))
        return [node,Math.max(0,offset)];
      offset -= length;
    }
    return [block,block.firstElementChild?.getAttribute("contenteditable")==="false" ? 1 : 0];
  };
  const start = locate(saved.start), end = locate(saved.end);
  if (!start || !end) return;
  const selection = doc.getSelection();
  if (!selection) return;
  const range = doc.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  selection.removeAllRanges();
  selection.addRange(range);
}
