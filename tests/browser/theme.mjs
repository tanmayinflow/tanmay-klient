// Browser regression for the eight themes sharing Landscape construction.
// Run against isolated fixture data, never a live account.
import assert from 'node:assert/strict';
import { createServer, state } from './server.mjs';
import { APPEARANCE_PRESETS, DEFAULT_PRESET } from '../../src/shared/ui/themeRegistry.js';
let chromium;
try { ({chromium} = await import('playwright-core')); }
catch { console.log('SKIP: playwright-core unavailable'); process.exit(0); }
const srv=createServer(), port=Number(process.env.PORT||8951);
// Klientská aplikace: zasetý prostor patří zkušebnímu účtu a uvítání už proběhlo.
// Jinak leží přes obrazovku uvítací okno a na Nastavení se nedá klepnout.
const VLASTNIK=(state.me&&state.me.owner)||'';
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
        localStorage.setItem('tm-appearance-v3',JSON.stringify({version:5,preset:id,signature:'signature-day'}));
        localStorage.setItem('tmGuideVersion','999');localStorage.setItem('tm-lang','cs');
        if(vlastnik){localStorage.setItem('tm_owner_v1',vlastnik);if(!localStorage.getItem('tanmay_coll_v1'))localStorage.setItem('tanmay_coll_v1',JSON.stringify({modules:[]}));}
      },[preset.id,VLASTNIK]);
      await page.goto('http://localhost:'+port);
      await page.locator('.tm-page-title').waitFor();
      const before=await page.evaluate(()=>({id:document.documentElement.dataset.appearance,grammar:document.documentElement.dataset.frameGrammar,
        width:innerWidth,scroll:document.documentElement.scrollWidth,art:getComputedStyle(document.querySelector('.tm-page-title'),'::before').maskImage}));
      assert.equal(before.id,preset.id);assert.equal(before.grammar,'landscape');assert.ok(before.scroll<=before.width);
      assert.notEqual(before.art,'none');
      if(width<=820) await page.getByRole('button',{name:/Nabídka Vše/}).click();
      await page.getByRole('button',{name:'Nastavení',exact:true}).click();
      await page.getByRole('button',{name:'Vzhled a jazyk',exact:true}).click();
      // list Vzhled nese i druhou skupinu voleb (povrch panelů) · počítají se jen motivy
      assert.equal(await page.getByRole('radiogroup',{name:/Motiv aplikace|App theme/}).getByRole('radio').count(),APPEARANCE_PRESETS.length);
      const sheet=await page.locator('.tm-cs').boundingBox();assert.ok(sheet.x>=-1 && sheet.x+sheet.width<=width+1);
      // hlava listu nese materiál krajiny přímo ve svém pozadí · trhaný okraj už nemá
      const head=await page.locator('.tm-cs-head').evaluate(el=>({field:getComputedStyle(el).backgroundImage,edge:getComputedStyle(el,'::after').content}));
      assert.notEqual(head.field,'none');assert.equal(head.edge,'none');
      if(preset.id!==DEFAULT_PRESET) {
        await page.getByRole('button',{name:/Použít výchozí motiv|Use default theme/}).click();
        await page.locator('html[data-appearance="landscape-day"]').waitFor();
      }
      assert.deepEqual(errors,[]);console.log('PASS',width,preset.id);
    } finally { await context.close(); }
  }
} finally { if(browser)await browser.close(); await new Promise(r=>srv.close(r)); }
