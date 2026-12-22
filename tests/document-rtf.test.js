import test from 'node:test';
import assert from 'node:assert/strict';
import { readRtfText } from '../src/shared/product/documentRtf.js';
import { DOCUMENT_TEXT_LIMIT } from '../src/shared/product/documentText.js';

const read = source => readRtfText(Buffer.from(source, 'latin1'));

test('RTF reads Czech raw bytes, hex escapes and the active font encoding', () => {
  const bytes = Uint8Array.from(Buffer.from("{\\rtf1\\ansi\\ansicpg1250 P\\'f8\xedli\\'9a \\u382?lu\\'9dou\\'e8k\\'fd}", 'latin1'));
  assert.equal(readRtfText(bytes.buffer), 'Příliš žluťoučký');
  assert.equal(read("{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fcharset238 Serif;}{\\f1\\fcharset0 Sans;}}\\'f8{\\f1\\'f8}\\'f8}"), 'řøř');
});

test('RTF respects scoped Unicode fallback counts, escaped symbols and surrogate pairs', () => {
  assert.equal(read("{\\rtf1\\uc1 \\u344\\'d8eka {\\uc0\\u269}te {\\uc2\\u345?\\~}\\u237?\\u269?ku \\u-10179?\\u-8704?}"), 'Řeka čte říčku 😀');
  assert.equal(read("{\\rtf1 A\\tab \\{B\\}\\\\C\\line D\\emdash E\\par F\\cell G\\cell\\row}"), 'A\t{B}\\C\nD—E\nF\tG');
});

test('RTF omits metadata, hidden revisions, instructions, pictures, objects and arbitrary binary bytes', () => {
  const source = '{\\rtf1{\\info{\\author secret}}{\\header X}{\\*\\unknown X}{\\pict\\bin4 }{\\x}' +
    '{\\object{\\objdata X}}{\\deleted X}\\v X\\v0 A {\\field{\\fldinst HYPERLINK "https://example.test"}{\\fldrslt link}}}';
  assert.equal(read(source), 'A link');
});

test('RTF rejects malformed, empty and oversized documents without returning partial text', () => {
  for (const source of ['not RTF', '{\\rtf1 broken', '{\\rtf1 A}B', "{\\rtf1 X\\'xz}", '{\\rtf1\\bin20 x}', '{\\rtf1\\uc-1 X}', '{\\rtf1\\u X}']) {
    assert.throws(() => read(source), /document-invalid/);
  }
  assert.throws(() => read('{\\rtf1{\\pict 1234}}'), /document-empty/);
  assert.throws(() => read('{\\rtf1' + '{'.repeat(128)), /document-limit/);
  assert.throws(() => read('{\\rtf1 ' + 'x'.repeat(DOCUMENT_TEXT_LIMIT + 1) + '}'), /document-limit/);
});
