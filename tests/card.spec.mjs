import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

const file = pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card = page => page.locator('homepulse-card');
const button = (page,index)=>card(page).locator(`[data-item="${index}"]`);
const surface = page=>card(page).locator('ha-card');

test.beforeEach(async({page})=>{
  await page.goto(file);
  await expect(card(page).locator('.control')).toHaveCount(37);
});

test('Masonry column widths reflow without replacing or horizontally clipping controls',async({page})=>{
  for(const w of [288,320,350,375,380,412,440,492,583,736,288]){
    await page.locator('#viewport').evaluate((el,width)=>{
      el.style.width=width+'px';el.style.maxWidth='none';
    },w);
    await expect(surface(page)).toHaveCSS('width',w+'px');
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const dims=await card(page).evaluate(c=>{
      const root=c.shadowRoot, box=root.querySelector('ha-card'), buttons=[...root.querySelectorAll('.control')];
      const rect=el=>el.getBoundingClientRect();
      const clipped=buttons.filter(el=>el.clientWidth<1 || el.scrollWidth>el.clientWidth+1 ||
        rect(el).right>rect(box).right+1 || rect(el).left<rect(box).left-1);
      return [buttons.length,clipped.length,box.scrollWidth<=box.clientWidth+1,c.getCardSize(),Math.ceil(box.offsetHeight/50),
        rect(root.querySelector('header ha-icon')).width];
    });
    expect(dims,`column ${w}${JSON.stringify(dims)}`).toEqual([37,0,true,dims[4],dims[4],22]);
  }
});

test('Maximum icon, fonts and margins keep readable controls on a narrow column',async({page})=>{
  await card(page).evaluate(c=>{
    const config=structuredClone(c.cfg);
    for(const n of [0,1,5]){
      const item=config.groups[n].items[0];
      item.name='Langt navn til en knap';
      item.secondary2_name='Luftfugtighed i stuen';
      item.secondary2_entity='sensor.demo_humidity';
      item.style={name_size:36,secondary_size:36,icon_size:96,margin_top:64,margin_bottom:64,
        margin_left:64,margin_right:64,padding:64,gap:64,icon_gap:64,min_height:320,radius:64};
    }
    config.width=288;
    c.setConfig(config);
  });
  await expect.poll(()=>surface(page).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  for (const id of ['0:0','1:0','5:0']) {
    const b=button(page,id);
    expect(await b.locator('.labels').evaluate(t=>t.clientWidth>32&&t.scrollWidth<=t.clientWidth+1)).toBeTruthy();
    expect(await b.evaluate(t=>t.scrollWidth<=t.clientWidth+1)).toBeTruthy();
  }
});

test('Only a completed brightness change calls HA, and unrelated updates preserve the slider',async({page})=>{
  const c=card(page),slider=c.locator('[data-light="1:0"]');
  await c.evaluate(el=>{
    window.calls=[];
    el.hass={...el.hass,callService:async(...a)=>window.calls.push(a)};
  });
  await slider.evaluate(s=>{
    s.value='66';s.dispatchEvent(new Event('input',{bubbles:true}));
    window.lastSlider=s;
  });
  await c.evaluate(el=>{el.hass={...el.hass,states:{...el.hass.states,unrelated:{state:'5'}}};});
  expect(await slider.evaluate(s=>s===window.lastSlider && !window.calls.length)).toBeTruthy();
  await expect(button(page,'1:0')).toContainText('66 %');
  await slider.dispatchEvent('change');
  expect(await page.evaluate(()=>window.calls)).toEqual([['light','turn_on',{brightness_pct:66},{entity_id:'light.demo_kitchen'}]]);
});

test('A tap toggles a light once, a hold shows info without switching it',async({page})=>{
  const light=button(page,'1:0');
  await light.click();await expect(light).toContainText('Slukket');
  await expect(card(page).locator('header')).toContainText('8 lys tændt');
  await light.click({delay:620});
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#dialog-txt')).toContainText('light.demo_kitchen');
  await page.locator('#close').click();
  await expect(light).toContainText('Slukket');
  await light.click();
  await expect(light).toContainText('37 %');
});

test('Double-tap consumes the pending single tap, and edit mode sends no service calls',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    cfg.groups[1].items[0].double_tap_action={action:'more-info'};
    c.setConfig(cfg);
  });
  await button(page,'1:0').dblclick();
  await expect(page.locator('#modal')).toBeVisible();
  await page.locator('#close').click();
  await page.waitForTimeout(360);
  await expect(button(page,'1:0')).toContainText('37 %');
  await page.locator('#edit').click();
  await button(page,'0:1').click();
  await expect(page.locator('homepulse-card-editor [name="name"]')).toHaveValue('Alarm');
  await expect(button(page,'0:1')).toContainText('Fra');
});

test('Camera privacy wins over detection and system faults never look healthy',async({page})=>{
  const camera=button(page,'6:0');
  await page.locator('#detection').selectOption('off');
  await expect(camera).toContainText('Personfilter fra');
  await camera.click();
  await expect(camera).toContainText('Privat');
  await expect(card(page).locator('[data-group="6"]')).toContainText('3 private');
  await page.locator('#detection').selectOption('unavailable');
  await expect(camera).toContainText('Ukendt');
  await page.locator('#health').selectOption('warning');
  await expect(button(page,'0:3')).toContainText('3');
  await expect(button(page,'0:4')).toContainText('Fejl');
  await expect(button(page,'5:7')).toContainText('Ping fejl');
  await page.locator('#health').selectOption('unknown');
  await expect(button(page,'0:4')).toContainText('Ukendt');
});

test('Script transition, real countdown, battery, hold target and local navigation',async({page})=>{
  const game=button(page,'0:2');
  await game.click();
  await expect(game).toContainText('Starter…');
  await game.click();
  await expect(game).toContainText('Til (2)');
  await page.locator('#printer').selectOption('printing');
  await expect(button(page,'5:3')).toContainText(/1 t 2[34] min/);
  await button(page,'5:3').click({delay:610});
  await expect(page.locator('#dialog-txt')).toContainText('98.5 W');
  await page.locator('#close').click();
  await page.locator('#battery input').press('Home');
  await expect(button(page,'5:2')).toContainText('0 %');
  await button(page,'0:3').click();
  await expect(page.locator('#dialog-txt')).toContainText('/config/logs');
  expect(page.url()).toEqual(file);
});

test('YAML export, validation and restore are local and keep the last valid card',async({page})=>{
  const traffic=[];
  page.on('request',req=>{if(/^https?:/.test(req.url()))traffic.push(req.url());});
  await page.locator('#config').click();
  const code=page.locator('#code');
  const original=await code.inputValue();
  expect(parse(original).groups).toHaveLength(7);
  await code.fill('groups: [');
  await page.locator('#apply').click();
  await expect(page.locator('#feedback')).toHaveClass('bad');
  await expect(card(page).locator('.control')).toHaveCount(37);
  await code.fill(original.replace('title: Hjem','title: Mit hus'));
  await page.locator('#apply').click();
  await expect(card(page).locator('header')).toContainText('Mit hus');
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const contents=await readFile(await file.path(),'utf8');
  expect(parse(contents).title).toEqual('Mit hus');
  await page.reload();
  await expect(card(page).locator('header')).toContainText('Mit hus');
  await page.locator('#reset').click();await page.locator('#choices').getByText('Nulstil').click();
  await expect(card(page).locator('header')).toContainText('Hjem');
  expect(traffic).toEqual([]);
});

test('Mobile and laptop demos keep their tools inside the viewport in each layout',async({page})=>{
  for(const width of [320,375,430,768,786,820,960,1280]){
    await page.setViewportSize({width,height:820});
    for(const mode of ['narrow','masonry','wide']){
      await page.locator('#viewport-mode').selectOption(mode);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),{timeout:1000}).toBeLessThan(2);
      await expect.poll(()=>surface(page).evaluate(el=>el.scrollWidth-el.clientWidth),{timeout:1000}).toBeLessThan(2);
    }
  }
});

test('Collapse and restore groups while a scenario changes, then switch the alarm via its script',async({page})=>{
  const c=card(page);
  await c.locator('[data-group="1"]').click();
  await expect(button(page,'1:0')).toBeHidden();
  await page.locator('[data-scene=away]').click();
  await expect(c.locator('header')).toContainText('0 lys tændt');
  await expect(button(page,'0:1')).toContainText('Til');
  await button(page,'0:1').click();
  await expect(button(page,'0:1')).toContainText('Fra');
  await c.locator('[data-group="1"]').click();
  await expect(button(page,'1:0')).toContainText('Slukket');
  await page.locator('[data-scene=evening]').click();
  await expect(button(page,'5:0')).toContainText('208,4 W');
  await expect(button(page,'1:0')).toContainText('14 %');
  await page.locator('[data-scene=home]').click();
  await expect(button(page,'1:0')).toContainText('37 %');
});

test('An explicitly disabled icon does not trigger a script, but the button name still works',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    cfg.groups[0].items[1].icon_tap_action={action:'none'};
    c.setConfig(cfg);
  });
  const alarm=button(page,'0:1');
  const box=await alarm.locator('.icon').boundingBox();
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await expect(page.locator('#last')).toContainText('Ikontryk er slået fra');
  await expect(alarm).toContainText('Fra');
  await alarm.locator('.name').click();
  await expect(alarm).toContainText('Til');
});
