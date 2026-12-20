import { expect,test } from '@playwright/test';
import { openPanel } from './tree.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const demo=pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card=p=>p.locator('homepulse-card');
const editor=p=>p.locator('homepulse-card-editor');
const panel=(p,kind='state_colors')=>editor(p).locator(`homepulse-colors [data-kind="${kind}"]`);
const row=(p,value,kind)=>panel(p,kind).locator(`[data-rule="${value}"]`);
const channel=(r,name='text')=>r.locator(`[data-channel="${name}"]`);
const hex=(r,name)=>channel(r,name).locator('[data-hex]');
const source=r=>r.locator('[data-icon-source]');

async function open(page,g,i,kind) {
  await page.goto(demo);
  await page.locator('#edit').click();
  await openPanel(page,'item','rules',g,i);
  await panel(page,kind).locator('summary').click();
}

test('Alarm colours can override inherited text and icon separately, reset and persist',async({page})=>{
  await open(page,0,1);
  const off=row(page,'off'), on=row(page,'on');
  await expect(off.locator('b')).toHaveText('Fra');
  await expect(on.locator('b')).toHaveText('Til');
  await openPanel(page,'global','rules');
  await panel(page).locator('summary').click();
  await hex(off).fill('#dd3311');
  await openPanel(page,'group','rules',0);
  await panel(page).locator('summary').click();
  await channel(off,'icon').locator('input[type=color]').fill('#5599ab');
  await openPanel(page,'item','rules',0,1);
  await panel(page).locator('summary').click();
  await expect(hex(off)).toHaveAttribute('placeholder','#dd3311');
  await expect(hex(off,'icon')).toHaveAttribute('placeholder','#5599ab');
  await hex(off).fill('AAbbCC');
  await hex(on).fill('#99dd88');
  const alarm=card(page).locator('[data-item="0:1"]');
  await expect(alarm.locator('.state')).toHaveCSS('color','rgb(170, 187, 204)');
  await expect(alarm.locator('.icon')).toHaveCSS('color','rgb(85, 153, 171)');
  await channel(off).locator('button').click();
  await expect(alarm.locator('.state')).toHaveCSS('color','rgb(221, 51, 17)');
  await page.reload();
  await alarm.click();
  await expect(alarm.locator('.state')).toHaveCSS('color','rgb(153, 221, 136)');
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[1].style.state_colors))
    .toEqual([{state:'on',text:'#99dd88'}]);
});

test('Alarm icons follow global, group and button rules independently of both colours',async({page})=>{
  await page.goto(demo);
  await page.locator('#edit').click();
  const alarm=card(page).locator('[data-item="0:1"]');
  const glyph=alarm.locator('.icon ha-icon');
  const off=row(page,'off');
  for(const [scope,icon] of [['global','mdi:home'],['group','mdi:alarm-light'],['item','mdi:lock']]){
    await openPanel(page,scope,'rules',0,1);
    await panel(page).locator('summary').click();
    await source(off).fill(icon);
    await source(off).blur();
    await expect(glyph).toHaveAttribute('icon',icon);
  }
  await hex(off).fill('#aa2200');
  await hex(off,'icon').fill('#3399dd');
  await off.locator('[data-reset-icon]').click();
  await expect(glyph).toHaveAttribute('icon','mdi:alarm-light');
  await expect(alarm.locator('.state')).toHaveCSS('color','rgb(170, 34, 0)');
  await expect(alarm.locator('.icon')).toHaveCSS('color','rgb(51, 153, 221)');
  await source(row(page,'on')).fill('mdi:lock');
  await hex(row(page,'on'),'icon').fill('#eeaa11');
  await channel(row(page,'on'),'icon').locator('button').click();
  await page.locator('#run').click();
  await alarm.click();
  await expect(glyph).toHaveAttribute('icon','mdi:lock');
  await alarm.click();
  await expect(glyph).toHaveAttribute('icon','mdi:alarm-light');
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[1].style.state_colors)).toEqual([
    {state:'off',text:'#aa2200',icon:'#3399dd'},{state:'on',icon_source:'mdi:lock'}
  ]);
});

test('An icon-only custom game phase survives YAML and reload, falling back to the configured icon',async({page})=>{
  await open(page,0,2);
  const add=panel(page).locator('[data-new]');
  await add.fill(' Paused ');
  await add.press('Enter');
  const paused=row(page,'paused');
  await source(paused).fill('mdi:timer-sand');
  await source(paused).press('Enter');
  await source(paused).fill('');
  await paused.locator('[data-pick]').click();
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[2].style)).toBeUndefined();
  await paused.locator('[data-icon="mdi:server"]').click();
  await page.locator('#config').click();
  await expect(page.locator('#code')).toHaveValue(/icon_source: ["']?mdi:server/);
  await page.locator('#apply').click();
  await page.reload();
  const game=card(page).locator('[data-item="0:2"] .icon ha-icon');
  for(const [state,icon] of [['PAUSED','mdi:server'],['Starting','mdi:cube-outline']]){
    await card(page).evaluate((c,state)=>{
      const entity=c.cfg.groups[0].items[2].entity;
      c.hass={...c.hass,states:{...c.hass.states,[entity]:{state}}};
    },state);
    await expect(game).toHaveAttribute('icon',icon);
  }
});

test('Threshold icons change while dragging and revert when the light drag is cancelled',async({page})=>{
  const kind='thresholds';
  await open(page,1,0,kind);
  const add=panel(page,kind).locator('[data-new]');
  for(const [min,icon] of [['80','mdi:lightbulb-on'],['50','mdi:lamp']]){
    await add.fill(min);
    await add.press('Enter');
    await source(row(page,min,kind)).fill(icon);
    await source(row(page,min,kind)).blur();
  }
  await page.locator('#run').click();
  // Hold back HA feedback so an icon change must come from the live input.
  await card(page).evaluate(c=>{c.hass={...c.hass,callService:async()=>{}};});
  const range=card(page).locator('[data-light="1:0"]');
  const glyph=card(page).locator('[data-item="1:0"] .icon ha-icon');
  await expect(glyph).toHaveAttribute('icon','mdi:faucet');
  for(const [pct,icon] of [[50,'mdi:lamp'],[80,'mdi:lightbulb-on'],[79,'mdi:lamp']]){
    await range.evaluate((el,pct)=>{
      el.value=pct;
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },pct);
    await expect(glyph).toHaveAttribute('icon',icon);
  }
  await range.dispatchEvent('pointercancel');
  await expect(glyph).toHaveAttribute('icon','mdi:faucet');
});

test('A state bitmap is scaled, saved and restored when the rule matches again',async({page})=>{
  await open(page,0,1);
  const off=row(page,'off');
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=320;
    canvas.height=160;
    canvas.getContext('2d').fillRect(0,0,160,160);
    return canvas.toDataURL().split(',')[1];
  });
  const upload=off.locator('[type=file]');
  const chooser=page.waitForEvent('filechooser');
  await off.locator('[data-upload]').click();
  await (await chooser).setFiles({name:'alarm.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  const alarm=card(page).locator('[data-item="0:1"]');
  const image=alarm.locator('.icon img');
  await expect(image).toBeVisible();
  await image.evaluate(el=>el.decode());
  expect(await image.evaluate(el=>[el.naturalWidth,el.naturalHeight])).toEqual([96,48]);
  const saved=await image.getAttribute('src');
  await expect(off.locator('.preview img')).toHaveAttribute('src',saved);
  await expect(source(off)).toHaveValue('');
  await upload.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('bad')});
  await expect(off.locator('[data-error]')).toContainText('kunne ikke læses');
  await expect(image).toHaveAttribute('src',saved);
  await page.reload();
  await alarm.click();
  await expect(alarm.locator('.icon ha-icon')).toHaveAttribute('icon','mdi:shield-check');
  await alarm.click();
  await expect(image).toHaveAttribute('src',saved);
});

test('The palette, local path and manual reset affect only the chosen state',async({page})=>{
  await page.setViewportSize({width:320,height:820});
  await open(page,0,2);
  const off=row(page,'off');
  const glyph=card(page).locator('[data-item="0:2"] .icon ha-icon');
  await off.locator('[data-pick]').click();
  expect(await off.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  await off.locator('[data-icon="mdi:server-off"]').click();
  await expect(glyph).toHaveAttribute('icon','mdi:server-off');
  await expect(source(off)).toHaveValue('mdi:server-off');
  await expect(off.locator('.palette')).toHaveCount(0);
  await source(off).fill('https://invalid.example/test.png');
  await source(off).blur();
  await expect(off.locator('[data-error]')).toContainText('/local/');
  await expect(glyph).toHaveAttribute('icon','mdi:server-off');
  await source(off).fill('/local/icons/paused.png');
  await source(off).blur();
  // The simulator must preserve the HA path in YAML without requesting local files.
  await expect(glyph).toHaveAttribute('icon','mdi:image-outline');
  await page.locator('#config').click();
  await expect(page.locator('#code')).toHaveValue(/icon_source: ["']?\/local\/icons\/paused\.png/);
  await page.locator('#edit').click();
  await off.locator('[data-reset-icon]').click();
  await expect(glyph).toHaveAttribute('icon','mdi:cube-outline');
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[2].style)).toBeUndefined();
});

test('Game suggestions, custom values and invalid HEX never generate unsafe or duplicate rules',async({page})=>{
  await open(page,0,2);
  for(const name of ['on','off','starting','stopping','unknown','unavailable']) {
    await expect(row(page,name)).toHaveCount(1);
  }
  const input=panel(page).locator('[data-new]');
  await input.fill(' Paused ');
  await input.press('Enter');
  const paused=row(page,'paused');
  await hex(paused).fill('#661122');
  await hex(paused).fill('#xx');
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[2].style.state_colors))
    .toEqual([{state:'paused',text:'#661122'}]);
  await hex(paused).fill('#661122');
  await input.fill('paused');
  await panel(page).locator('[data-add]').click();
  await expect(paused).toHaveCount(1);
  await paused.locator('[data-remove]').click();
  expect(await card(page).evaluate(c=>c.cfg.groups[0].items[2].style)).toBeUndefined();
  await input.fill('test"><img src=x>');
  await input.press('Enter');
  await expect(panel(page).locator('img')).toHaveCount(0);
  await expect(panel(page)).toContainText('test"><img src=x>');
});

test('Signed decimal thresholds support the Danish comma and independent channel resets',async({page})=>{
  const kind='thresholds';
  await open(page,5,2,kind);
  const input=panel(page,kind).locator('[data-new]');
  const battery=card(page).locator('[data-item="5:2"] .state');
  await input.fill('not a number');
  await input.press('Enter');
  await expect(panel(page,kind).locator('[role=status]')).toHaveText('Indtast et tal.');
  for(const [min,color] of [['-1,5','#bb1111'],['80','#11bb11'],['30,5','#dd9911']]){
    await input.fill(min);
    await input.press('Enter');
    await hex(row(page,min.replace(',','.'),kind)).fill(color);
  }
  await expect(battery).toHaveCSS('color','rgb(17, 187, 17)');
  const high=row(page,'80',kind);
  await hex(high,'icon').fill('#cc33cc');
  await channel(high).locator('button').click();
  await expect(battery).toHaveCSS('color','rgb(221, 153, 17)');
  await expect(hex(high)).toHaveAttribute('placeholder','#dd9911');
  await hex(row(page,'30.5',kind)).fill('#99aabb');
  await expect(hex(high)).toHaveAttribute('placeholder','#99aabb');
  await expect(battery).toHaveCSS('color','rgb(153, 170, 187)');
  await high.locator('[data-remove]').click();
  await expect(high).toHaveCount(0);
  expect(await card(page).evaluate(c=>c.cfg.groups[5].items[2].style.thresholds))
    .toEqual([{min:-1.5,text:'#bb1111'},{min:30.5,text:'#99aabb'}]);
});

test('Both colour panels fit a narrow phone and expose English labels',async({page})=>{
  await page.setViewportSize({width:320,height:820});
  await open(page,0,1);
  await openPanel(page,'global','card');
  await editor(page).locator('[name=language]').selectOption('en');
  await openPanel(page,'item','rules',0,1);
  for(const kind of ['state_colors','thresholds']){
    const p=panel(page,kind);
    await p.locator('summary').click();
    await expect(p.locator('summary')).toHaveText(kind==='state_colors'?'States':'Thresholds');
    await p.locator('[data-new]').fill(kind==='state_colors'?'a_very_long_custom_state_to_test_the_narrow_view':'80');
    await p.locator('[data-add]').click();
    expect(await p.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  }
});
