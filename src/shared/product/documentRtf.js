import { DOCUMENT_TEXT_LIMIT } from './documentText.js';

// A text reader, not a renderer. Ignore non-body destinations, including
// field instructions, but keep the visible field result (e.g. a link label).
const excluded = new Set((
  'fonttbl colortbl stylesheet filetbl listtable listoverridetable revtbl rsidtbl info generator ' +
  'header headerl headerr headerf footer footerl footerr footerf footnote annotation atnauthor atnid ' +
  'pict nonshppict shppict shp object objdata datafield fldinst xmlopen xmlattrname xmlattrvalue ' +
  'themedata datastore colorschememapping docvar private comment indexentry xe tc pn'
).split(' '));
const symbols = new Map(Object.entries({
  par: '\n', line: '\n', page: '\n\n', sect: '\n\n', tab: '\t', cell: '\t', row: '\n',
  emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”',
  emspace: ' ', enspace: ' ', qmspace: ' ', '~': '\u00a0', '_': '‑', '\\': '\\', '{': '{', '}': '}',
  '\n': '\n', '\r': '\n',
}));
const charsets = { 238: 1250, 204: 1251, 161: 1253, 162: 1254, 177: 1255, 178: 1256, 186: 1257, 163: 1258 };
const letter = b => (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
const digit = b => b >= 48 && b <= 57;
const invalid = () => { throw new Error('document-invalid'); };
const limit = () => { throw new Error('document-limit'); };

export function readRtfText(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length > 40 * 1024 * 1024) limit();
  let i = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
  while ([9, 10, 13, 32].includes(bytes[i])) i++;
  if (!/^\{\\rtf1(?!\d)/.test(String.fromCharCode(...bytes.subarray(i, i + 7)))) invalid();

  const stack = [], fonts = new Map(), encodings = new Map(), parts = [];
  let state = { uc: 1, codePage: 1252 }, fallback = 0, size = 0, controls = 0;
  // Avoid millions of tiny concatenations near the reader's text limit.
  const chunk = new Uint16Array(8192);
  let used = 0;
  function write(value) {
    if (state.skip || state.hidden || state.deleted) return;
    size += value.length;
    if (size > DOCUMENT_TEXT_LIMIT) limit();
    for (let j = 0; j < value.length; j++) {
      chunk[used++] = value.charCodeAt(j);
      if (used === chunk.length) { parts.push(String.fromCharCode(...chunk)); used = 0; }
    }
  }
  // Hex escapes and literal bytes use the same single-byte font encoding.
  function byte(b) {
    if (fallback) { fallback--; return; }
    if (state.skip || state.hidden || state.deleted || b === 0) return;
    if (b < 128) { write(String.fromCharCode(b)); return; }
    const page = fonts.get(state.font) || state.codePage;
    if (!encodings.has(page)) {
      const label = page === 10000 ? 'macintosh' : 'windows-' + page;
      encodings.set(page, new TextDecoder(label).decode(Uint8Array.from({ length: 128 }, (_, n) => n + 128)));
    }
    write(encodings.get(page)[b - 128]);
  }

  while (i < bytes.length) {
    const b = bytes[i++];
    if (b === 123 || b === 125) {
      fallback = 0;
      if (b === 123) {
        if (stack.length >= 128) limit();
        stack.push(state); state = { ...state };
      } else {
        state = stack.pop();
        if (!stack.length) break;
      }
      continue;
    }
    if (b === 10 || b === 13) continue;
    if (b !== 92) { byte(b); continue; }
    if (++controls > DOCUMENT_TEXT_LIMIT) limit();
    if (i >= bytes.length) invalid();
    const start = i++;
    let word = String.fromCharCode(bytes[start]), n;
    if (word === "'") {
      const hex = String.fromCharCode(bytes[i++], bytes[i++]);
      if (!/^[\da-f]{2}$/i.test(hex)) invalid();
      byte(parseInt(hex, 16)); continue;
    }
    if (letter(bytes[start])) {
      while (letter(bytes[i])) i++;
      if (i - start > 32) invalid();
      word = String.fromCharCode(...bytes.subarray(start, i));
      const sign = bytes[i] === 45 && digit(bytes[i + 1]) ? -1 : 1;
      if (sign < 0) i++;
      if (digit(bytes[i])) {
        n = 0;
        while (digit(bytes[i])) { n = n * 10 + bytes[i++] - 48; if (n > 2147483648) invalid(); }
        n *= sign;
      }
      if (bytes[i] === 32) i++;
    }
    // Binary bytes may contain literal braces even in a skipped destination.
    if (word === 'bin') {
      if (!(n >= 0) || i + n > bytes.length) invalid();
      i += n;
    }
    if (fallback) { fallback--; continue; }
    if (word === 'fonttbl' && !state.skip) state.fontTable = true;
    if (word === '*' || excluded.has(word)) state.skip = true;
    if (word === 'f' || word === 'deff') state.font = n;
    if (word === 'deff') state.defaultFont = n;
    if (state.fontTable && (word === 'fcharset' || word === 'cpg')) {
      const page = word === 'fcharset' ? charsets[n] : n;
      if (page >= 1250 && page <= 1258) fonts.set(state.font, page);
      if (fonts.size > 4096) limit();
    }
    if (state.skip) continue;
    if (word === 'ansicpg' && n >= 1250 && n <= 1258) state.codePage = n;
    else if (word === 'mac') state.codePage = 10000;
    else if (word === 'v') state.hidden = n !== 0;
    else if (word === 'deleted') state.deleted = n !== 0;
    else if (word === 'plain') { state.hidden = false; state.font = state.defaultFont; }
    else if (word === 'uc') { if (!(n >= 0 && n <= 255)) invalid(); state.uc = n; }
    else if (word === 'u') {
      if (!(n >= -32768 && n <= 65535)) invalid();
      write(String.fromCharCode(n)); fallback = state.uc;
    } else if (symbols.has(word)) write(symbols.get(word));
  }
  if (stack.length) invalid();
  while (i < bytes.length) if (![0, 9, 10, 13, 32].includes(bytes[i++])) invalid();
  parts.push(String.fromCharCode(...chunk.subarray(0, used)));
  const text = parts.join('').replace(/\t\n/g, '\n').trim();
  if (!text) throw new Error('document-empty');
  return text;
}
