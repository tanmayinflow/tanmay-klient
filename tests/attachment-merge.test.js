import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import { updateWritingDraft } from '../src/shared/product/writingDraft.js';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
function writer(name,initial){
  let state=initial;
  const source=app.split('\n').find(line=>line.trim().startsWith(`const ${name} =`));assert.ok(source);
  const update=vm.runInNewContext(source+`;${name};`,{persistColl:fn=>{state=fn(state);}});
  return {update,read:()=>JSON.parse(JSON.stringify(state))};
}
test('real entry writer merges completed uploads into current attachments and preserves unrelated edits',()=>{
  const {update,read}=writer('updateEntry',{content:[{id:'s',title:'Before',att:[{id:'removed'}]}]});
  update('content','s',{title:'After',att:[]});
  for(const id of ['fast','slow'])update('content','s',current=>({att:[...(current.att||[]),{id}]}));
  assert.deepEqual(read().content,[{id:'s',title:'After',att:[{id:'fast'},{id:'slow'}]}]);
  update('content','missing',()=>assert.fail('an upload cannot recreate a deleted entry'));
  assert.equal(read().content.length,1);
});

for (const [kind, handler, seedName, entryName] of [
  ['notebook', 'attachToDraft', 'noteSeed', 'draft'],
  ['journal', 'attachToday', 'journalSeed', 'todayEntry'],
]) {
  test(`${kind} accepts the first file before typing and merges uploads into the same draft`, async () => {
    const seed = { id: 'target', text: '', date: '2026-12-04', folder: 'original' };
    let coll = { [kind]: [{ id: 'other', text: 'untouched' }] };
    const source = app.match(new RegExp(`const ${handler} = (async \\(files\\) => \\{[\\s\\S]*?\\n  \\});`))?.[1];
    assert.ok(source, `missing ${handler}`);
    const make = (processFiles, entry) => vm.runInNewContext('(' + source + ')', {
      filesToAtts: processFiles, updateWritingDraft, [seedName]: seed, [entryName]: entry,
      st: { persistColl: mutate => { coll = mutate(coll); } },
    });

    await make(() => assert.fail('cancelled selection was processed'))([]);
    await make(async () => [])([{ name: 'failure' }]);
    assert.equal(coll[kind].length, 1);
    await make(async files => files)([{ id: 'photo' }]);
    assert.deepEqual(coll[kind][0].att.map(a => a.id).join(','), 'photo');

    let finish;
    const pending = make(() => new Promise(resolve => { finish = resolve; }))([{ name: 'document' }]);
    coll = updateWritingDraft(coll, kind, seed, true, () => ({ text: 'typed while uploading' }));
    finish([{ id: 'document' }]);
    await pending;
    assert.equal(coll[kind].length, 2);
    assert.equal(coll[kind][0].text, 'typed while uploading');
    assert.equal(coll[kind][0].folder, 'original');
    assert.equal(coll[kind][0].att.map(a => a.id).join(','), 'photo,document');
    assert.equal(coll[kind][1].text, 'untouched');
  });
}

test('a late attachment cannot overwrite a locked entry or restore a discarded draft', () => {
  const seed = { id: 'n' };
  const patch = () => assert.fail('locked or discarded draft was modified');
  const locked = { notebook: [{ ...seed, zamek: true }] };
  const discarded = { notebook: [], trash: [{ entryKind: 'notebook', data: seed }] };
  const removed = { journal: [] };
  assert.equal(updateWritingDraft(locked, 'notebook', seed, true, patch), locked);
  assert.equal(updateWritingDraft(discarded, 'notebook', seed, true, patch), discarded);
  assert.equal(updateWritingDraft(removed, 'journal', seed, false, patch), removed);
});
for(const [name,key] of [['setGoalMeta','goalMeta'],['setAreaMeta','areaMeta']])test(`${name} preserves files added while another upload is pending`,()=>{
  const {update,read}=writer(name,{[key]:{one:{text:'Original',att:[]}}});
  update('one',{text:'Edited'});
  update('one',current=>({att:[...(current.att||[]),{id:'fast'}]}));
  update('one',current=>({att:[...(current.att||[]),{id:'slow'}]}));
  assert.deepEqual(read()[key].one,{text:'Edited',att:[{id:'fast'},{id:'slow'}]});
});
