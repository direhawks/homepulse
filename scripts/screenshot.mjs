import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';

// Tie the screenshot to the public renderer and example rather than a runner's installed fonts.
if (process.env.HOMEPULSE_FIXTURE) throw Error('A README screenshot must use the public example.');
const html = 'dist/homepulse-demo.html';
const fixture=JSON.parse(readFileSync('demo/fixture.json','utf8'));
assert.ok(readFileSync(html,'utf8').includes('const HP_FIXTURE='+JSON.stringify(fixture)+','));
assert.ok(Object.keys(fixture.states).every(key=>key.split('.')[1].startsWith('demo_')));
// The public README uses its own fictional greenhouse, independent of the test dashboard.
const showcase=JSON.parse(readFileSync('demo/showcase.json','utf8'));
const items=showcase.config.groups.flatMap(group=>group.items);
assert.ok(Object.keys(showcase.states).every(key=>key.split('.')[1].startsWith('demo_')));
assert.ok(items.every(item=>['clock','theme'].includes(item.kind) ? !item.entity : Object.hasOwn(showcase.states,item.entity)));
const png='assets/homepulse.png';
const readme=readFileSync('README.md','utf8');
const digest=()=>createHash('sha256').update(readFileSync(html)).update(JSON.stringify(showcase)).update(readFileSync(png)).digest('hex');
const marker=/<!-- preview-digest: (?:pending|[0-9a-f]{64}) -->/;
assert.match(readme,marker);
assert.ok(readme.includes('src="'+png+'"'));
if(process.argv.includes('--check')){
  console.log("Preview digest",digest());
  assert.ok(readme.includes('<!-- preview-digest: '+digest()+' -->'),'Refresh the card preview with npm run screenshot.');
  console.log('README preview matches this demo and the saved image.');
} else {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const page=await browser.newPage({viewport:{width:1250,height:1200},deviceScaleFactor:1.5,colorScheme:'dark'});
    await page.clock.setFixedTime(new Date('2026-03-05T14:28:30Z'));
    await page.goto(pathToFileURL(resolve(html)).href);
    const card=page.locator('homepulse-card');
    await card.evaluate((el,{config,states})=>{
      el.hass={...el.hass,states};
      el.setConfig(config);
      const frame=document.createElement('div');
      frame.id='example';
      frame.style.cssText='display:grid;grid-template-columns:492px 408px;gap:16px;align-items:start;width:max-content';
      const editor=document.createElement('homepulse-card-editor');
      editor.hass=el.hass;
      editor.setConfig(config);
      frame.append(el,editor);
      document.body.prepend(frame);
    },showcase);
    assert.equal(await card.locator('[data-item]').count(),items.length);
    assert.ok(await card.locator('ha-icon').evaluateAll(icons=>icons.every(icon=>HP_ICONS[icon.icon])),
      'A showcase icon is missing from the offline build.');
    const editor=page.locator('#example homepulse-card-editor');
    assert.equal(await editor.locator('[data-go="fold"][aria-expanded="false"]').count(),showcase.config.groups.length);
    assert.equal(await editor.locator('[data-go="item"]').count(),0);
    await editor.locator('[data-go="group"][data-g="1"]').click();
    await editor.locator('[data-cmd="copy-group"]').click();
    await editor.locator('[data-go="home"]').click();
    await editor.locator('[data-go="fold"][data-g="4"]').click();
    assert.ok(await editor.locator('[data-cmd="paste-group"]').isVisible());
    assert.ok(await editor.locator('[data-cmd="paste-here"]').isVisible());
    await page.mouse.move(0,0);
    await editor.evaluate(el=>el.shadowRoot.activeElement?.blur());
    assert.ok(await editor.locator('ha-icon').evaluateAll(icons=>icons.every(icon=>HP_ICONS[icon.icon])));
    await page.evaluate(()=>document.fonts.ready);
    await page.locator('#example').screenshot({path:png,animations:'disabled',omitBackground:true});
    writeFileSync('README.md',readme.replace(marker,'<!-- preview-digest: '+digest()+' -->'));
    console.log('Updated',png);
  } finally {await browser.close();}
}
