// Browser regression for the featured collection, all themes and the local studio.
// Run against isolated fixture data, never a live account.
import assert from 'node:assert/strict';
import { createServer, state } from './server.mjs';
import { APPEARANCE_PRESETS, DEFAULT_PRESET } from '../../src/shared/ui/themeRegistry.js';
import { CUSTOM_LOOK_IDS, FEATURED_LOOK_IDS, SAVED_LOOKS_KEY, normalizeLook, lookKey } from '../../src/shared/ui/lookStorage.js';
let chromium;
try { ({chromium} = await import('playwright-core')); }
catch { console.log('SKIP: playwright-core unavailable'); process.exit(0); }
const srv=createServer(), port=Number(process.env.PORT||8951);
// Klientská aplikace: zasetý prostor patří zkušebnímu účtu a uvítání už proběhlo.
// Jinak leží přes obrazovku uvítací okno a na Nastavení se nedá klepnout.
const VLASTNIK=(state.me&&state.me.owner)||'';

const button = (parent, name) => parent.getByRole('button', {name, exact:true});
const gallery = page => page.getByRole('radiogroup', {name:'Motiv aplikace', exact:true});
const choice = (page, name) => gallery(page).getByRole('radio', {name, exact:true});
const preview = page => page.locator('.tm-look-preview-sheet');
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '[]'), SAVED_LOOKS_KEY);

async function openAppearance(page, width) {
  await page.locator('.tm-page-title').first().waitFor();
  if (width <= 820) await page.getByRole('button', {name:/Nabídka Vše/}).click();
  await button(page, 'Nastavení').click();
  const section = button(page, 'Vzhled a jazyk');
  if (await section.getAttribute('aria-expanded') !== 'true') await section.click();
  await preview(page).waitFor();
}

async function assertApplied(page, raw) {
  const { preset, line, fill, head, dock } = normalizeLook(raw);
  const custom = CUSTOM_LOOK_IDS.includes(preset) || lookKey(raw) !== lookKey(preset);
  const selector = 'html[data-appearance="' + preset + '"]' +
    (custom ? '[data-tm-look="' + preset + '"]' : ':not([data-tm-look])');
  await page.locator(selector).waitFor();
  const values = await page.evaluate(() => {
    const root = document.documentElement;
    return ['line','fill','head','dock'].map(key => root.getAttribute('data-tm-' + key));
  });
  assert.deepEqual(values, custom ? [line,fill,head,dock] : [null,null,null,null]);
  // Compare independently with the persisted choice, including the ID of
  // a named theme. The preset alone cannot distinguish personal variants.
  await page.waitForFunction(({preset,id}) => {
    const active = JSON.parse(localStorage.getItem('tm-appearance-v3'));
    return active?.preset === preset && (active.lookId ?? null) === id;
  }, {preset, id:raw.id ?? null});
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tm-appearance-v3')));
  assert.deepEqual(normalizeLook(stored.look ?? stored.preset), normalizeLook(raw));
}

async function checkCollection(page, featured) {
  const presets = APPEARANCE_PRESETS.filter(p => !featured || FEATURED_LOOK_IDS.includes(p.id));
  assert.equal(presets.length, featured ? 7 : 12);
  await choice(page, presets[0].labelCs).waitFor();
  assert.equal(await gallery(page).getByRole('radio').count(), presets.length);
  const labels = await gallery(page).getByRole('radio').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
  assert.deepEqual(labels.slice(0, 7), ['Zápisník', 'Signature · Den', 'Noc', 'Monument', 'Písek a země', 'Granát a břidlice', 'Len a měď']);
  for (const p of presets) assert.equal(await choice(page, p.labelCs).count(), 1, p.labelCs);
}

async function checkStudio(page, width) {
  const editor = page.locator('.tm-look-editor');
  const click = name => button(editor, name).click();
  const tune = (group, name) => editor.getByRole('radiogroup', {name:group, exact:true})
    .getByRole('radio', {name, exact:true}).click();
  const submitName = async name => {
    await editor.locator('form').getByRole('textbox').fill(name);
    await click('Uložit a použít');
  };
  await checkCollection(page, true);
  await click('Další motivy');
  await checkCollection(page, false);
  await click('Méně motivů');
  await choice(page, 'Zápisník').click();
  assert.equal(await choice(page, 'Zápisník').getAttribute('aria-checked'), 'true');
  assert.equal(await preview(page).getAttribute('data-fill'), 'none');
  assert.equal(await preview(page).getAttribute('data-head'), 'paper');
  for (const room of ['Deník', 'Trénink', 'Praxe']) {
    await button(preview(page), room).click();
    assert.equal(await button(preview(page), room).getAttribute('aria-pressed'), 'true');
  }
  // Browsing, comparing and changing sample pages should leave the current
  // page and the stored selection alone until the user applies a recipe.
  await click('Porovnat');
  assert.equal(await preview(page).getAttribute('data-fill'), 'glass');
  await click('Zpět k návrhu');
  assert.equal(await preview(page).getAttribute('data-fill'), 'none');
  await assertApplied(page, DEFAULT_PRESET);
  assert.deepEqual(await saved(page), []);
  await click('Použít');
  await assertApplied(page, 'notebook');

  await click('Doladit');
  await tune('Paleta', 'Jantar');
  await click('Linky');
  await tune('Výplň krajiny', 'Tón v tónu');
  await tune('Linka pod záhlavím', 'Dvě linky');
  assert.equal(await editor.getByRole('radiogroup', {name:'Výplň krajiny'}).count(), 0);
  assert.equal(await preview(page).getAttribute('data-fill'), 'none');
  for (const [label, id] of [['Vlna','wave'],['Trhaný papír','deckle'],['Duny','ridge']]) {
    await tune('Linka pod záhlavím', label);
    assert.equal(await preview(page).getAttribute('data-line'), id);
    assert.notEqual(await preview(page).locator('.tm-look-preview-cap').evaluate(el => getComputedStyle(el).maskImage), 'none');
  }
  await tune('Hrana spodní lišty', 'Podle záhlaví');
  assert.equal(await preview(page).getAttribute('data-edge'), 'match');
  await tune('Hrana spodní lišty', 'Původní');
  await tune('Linka pod záhlavím', 'Krajina');
  assert.equal(await preview(page).getAttribute('data-fill'), 'tone');
  await tune('Záhlaví', 'Jemné');
  await tune('Spodní lišta', 'Jako stránka');
  await assertApplied(page, 'notebook');
  await click('Uložit jako…');
  await submitName('Ranní ticho');
  const [first] = await saved(page);
  assert.ok(first.id);
  assert.deepEqual(first, {id:first.id, name:'Ranní ticho', preset:'amber',
    line:'terrain', fill:'tone', head:'soft', dock:'paper'});
  await assertApplied(page, first);
  await button(editor, 'Moje (1)').waitFor();

  // Two variants of the same palette must survive a reload independently.
  await click('Doladit');
  await click('Linky');
  await tune('Linka pod záhlavím', 'Žádná');
  await click('Uložit jako…');
  await submitName('RANNÍ TICHO');
  await editor.getByRole('alert').waitFor();
  assert.deepEqual(await saved(page), [first]);
  await submitName('Bez linek');
  const [second] = await saved(page);
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second, {...first, id:second.id, name:'Bez linek', line:'none', fill:'none'});
  await assertApplied(page, second);
  await page.reload({waitUntil:'domcontentloaded'});
  await openAppearance(page, width);
  await assertApplied(page, second);
  await click('Moje (2)');
  await click('Ranní ticho');
  await assertApplied(page, second);
  await click('Použít');
  await assertApplied(page, first);
  await click('Přejmenovat');
  await editor.getByRole('textbox').fill('Ranní louka');
  await click('Přejmenovat');
  const renamed = {...first, name:'Ranní louka'};
  assert.deepEqual(await saved(page), [second, renamed]);
  await click('Odebrat');
  assert.deepEqual(await saved(page), [second]);
  await assertApplied(page, normalizeLook(first));
  await click('Vrátit změnu');
  assert.deepEqual(await saved(page), [second, renamed]);
  await assertApplied(page, renamed);
  await click('Doladit');
  await click('Linky');
  await tune('Záhlaví', 'Výrazné');
  await click('Uložit a použít změny v motivu „Ranní louka“');
  const updated = {...renamed, head:'bold'};
  assert.deepEqual(await saved(page), [second, updated]);
  await assertApplied(page, updated);
  await click('Vrátit změnu');
  assert.deepEqual(await saved(page), [second, renamed]);
  await assertApplied(page, renamed);
  await click('Doladit');
  await click('Barvy');
  const hex = editor.getByRole('textbox', {name:'Kód barvy HEX pro Akcent'});
  await hex.fill('#874');
  await hex.press('Enter');
  assert.equal(await hex.inputValue(), '#887744');
  await click('Papír');
  await tune('Povrch papíru', 'Hladký');
  const slider = name => editor.getByRole('slider', {name});
  assert.ok(await slider('Síla textury').isDisabled());
  await tune('Povrch papíru', 'Ruční papír');
  await tune('Povrch papíru', 'Len');
  await tune('Povrch papíru', 'Zrno');
  await tune('Povrch papíru', 'Akvarel');
  await slider('Síla textury').press('End');
  await slider('Výraznost rytin').press('Home');
  await click('Karty');
  await tune('Podklady a hloubka', 'Měkký stín');
  await slider('Průhlednost karet').press('End');
  await click('Zpět o krok');
  assert.notEqual(await slider('Průhlednost karet').inputValue(), '100');
  await slider('Průhlednost karet').press('End');
  await assertApplied(page, renamed);
  await click('Uložit a použít změny v motivu „Ranní louka“');
  const tuned = {...renamed, accent:'#887744', texture:'grain', strength:100, art:0, surface:'shadow', cardOpacity:0};
  await assertApplied(page, tuned);
  assert.deepEqual(await saved(page), [second, tuned]);
  await page.reload({waitUntil:'domcontentloaded'});
  await openAppearance(page, width);
  await assertApplied(page, tuned);
  await page.locator('html[data-tm-art="0"][data-tm-card-opacity="0"]').waitFor();
  assert.ok(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
}

await new Promise(r=>srv.listen(port,r));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome',args:['--no-sandbox']});
  for(const width of [390,440,1440]) for(const preset of APPEARANCE_PRESETS) {
    const context=await browser.newContext({viewport:{width,height:956}});
    try {
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(([id,vlastnik])=>{
        if (!localStorage.getItem('tm-appearance-v3')) localStorage.setItem('tm-appearance-v3',JSON.stringify({version:5,preset:id,signature:'signature-day'}));
        localStorage.setItem('tmGuideVersion','999');localStorage.setItem('tm-lang','cs');
        if(vlastnik){localStorage.setItem('tm_owner_v1',vlastnik);if(!localStorage.getItem('tanmay_coll_v1'))localStorage.setItem('tanmay_coll_v1',JSON.stringify({modules:[]}));}
      },[preset.id,VLASTNIK]);
      await page.goto('http://localhost:'+port);
      await page.locator('.tm-page-title').first().waitFor();
      const before=await page.evaluate(()=>({id:document.documentElement.dataset.appearance,grammar:document.documentElement.dataset.frameGrammar,
        width:innerWidth,scroll:document.documentElement.scrollWidth,art:getComputedStyle(document.querySelector('.tm-page-title'),'::before').maskImage}));
      assert.equal(before.id,preset.id);assert.equal(before.grammar,'landscape');assert.ok(before.scroll<=before.width);
      assert.notEqual(before.art,'none');
      await assertApplied(page, preset.id);
      await openAppearance(page, width);
      assert.equal(await gallery(page).getByRole('radio').count(), FEATURED_LOOK_IDS.includes(preset.id) ? 7 : 12);
      const sheet=await page.locator('.tm-cs').boundingBox();assert.ok(sheet.x>=-1 && sheet.x+sheet.width<=width+1);
      // hlava listu nese materiál krajiny přímo ve svém pozadí · trhaný okraj už nemá
      const head=await page.locator('.tm-cs-head').evaluate(el=>({field:getComputedStyle(el).backgroundImage,edge:getComputedStyle(el,'::after').content}));
      assert.notEqual(head.field,'none');assert.equal(head.edge,'none');
      if (preset.id === DEFAULT_PRESET) await checkStudio(page, width);
      await button(page, 'Použít výchozí motiv').click();
      await assertApplied(page, DEFAULT_PRESET);
      assert.deepEqual(errors,[]);console.log('PASS',width,preset.id);
    } finally { await context.close(); }
  }
} finally { if(browser)await browser.close(); await new Promise(r=>srv.close(r)); }
