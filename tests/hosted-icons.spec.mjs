import {test, expect} from '@playwright/test';
import {openPanel} from './tree.mjs';

async function openHost(page,paths) {
  const host='http://ha.test:8123';
  // Host the release bundle directly. The offline demo intentionally blocks HA images.
  await page.addInitScript({path:'dist/homepulse-card.js'});
  await page.route('**/*',route=>{
    const url=route.request().url();
    if (url===host+'/lovelace/home') return route.fulfill({contentType:'text/html',body:`
      <homepulse-card></homepulse-card><homepulse-card-editor></homepulse-card-editor>
      <script>
        const card=document.querySelector('homepulse-card'), editor=document.querySelector('homepulse-card-editor');
        const config=JSON.parse(localStorage.getItem('config')) || {groups:[{title:'Bins',items:[{kind:'button',entity:'sensor.bin'}]}]};
        card.hass=editor.hass={states:{'sensor.bin':{state:'papir'}}};
        card.setConfig(config);
        editor.setConfig(config);
        editor.addEventListener('config-changed',e=>{
          localStorage.setItem('config',JSON.stringify(e.detail.config));
          card.setConfig(e.detail.config);
        });
      </script>`});
    if (paths.some(path=>url===host+path)) return route.fulfill({
      contentType:'image/svg+xml',
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15"/></svg>'
    });
    return route.abort();
  });
  await page.goto(host+'/lovelace/home');
  const card=page.locator('homepulse-card'), image=card.locator('.icon img');
  const check=async path=>{
    await expect(image).toHaveAttribute('src',path);
    await image.evaluate(el=>el.decode());
    await expect(image).toBeVisible();
  };
  return {card,check};
}

async function setRule(page,kind,value,path,src=path) {
  const panel=page.locator(`homepulse-colors [data-kind="${kind}"]`);
  await panel.locator('summary').click();
  if (kind==='thresholds') {
    await panel.locator('[data-new]').fill(value);
    await panel.locator('[data-new]').press('Enter');
  }
  const row=panel.locator(`[data-rule="${value}"]`);
  await row.locator('[data-icon-source]').fill(path);
  await row.locator('[data-icon-source]').blur();
  await expect(row.locator('.preview img')).toHaveAttribute('src',src);
}

test('AffaldDK icons load from the HA host and follow saved state and threshold rules',async({page})=>{
  const base='/affalddk/img/restaffaldmadaffald.svg';
  const paper='/affalddk/img/papir.svg', glass='/affalddk/img/glas.svg';
  const {card,check}=await openHost(page,[base,paper,glass]);
  await openPanel(page,'item','icon',0);
  await page.locator('homepulse-card-editor [name="icon"]').fill(base);
  await check(base);
  await openPanel(page,'item','rules',0);
  await setRule(page,'state_colors','papir',paper);
  await setRule(page,'thresholds','7',glass);
  await page.reload();
  await check(paper);
  for (const [state,path] of [['7',glass],['6',base]]) {
    await card.evaluate((el,state)=>{el.hass={states:{'sensor.bin':{state}}};},state);
    await check(path);
  }
});

test('Pasted www paths render under /local/ and keep their original spelling after reload',async({page})=>{
  const base='/local/icons/bin.svg', paper='/local/icons/paper.svg';
  const icon='/config/www/icons/bin.svg', source='www/icons/paper.svg';
  const {card,check}=await openHost(page,[base,paper]);
  await openPanel(page,'item','icon',0);
  await page.locator('homepulse-card-editor [name="icon"]').fill(icon);
  await check(base);
  await openPanel(page,'item','rules',0);
  await setRule(page,'state_colors','papir',source,paper);
  await page.reload();
  await check(paper);
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('config')).groups[0].items[0]);
  expect(stored).toMatchObject({icon,style:{state_colors:[{state:'papir',icon_source:source}]}});
  await card.evaluate(el=>{el.hass={states:{'sensor.bin':{state:'glas'}}};});
  await check(base);
});
