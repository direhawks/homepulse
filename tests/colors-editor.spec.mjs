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
    await expect(p.locator('summary')).toHaveText(kind==='state_colors'?'State colours':'Thresholds');
    await p.locator('[data-new]').fill(kind==='state_colors'?'a_very_long_custom_state_to_test_the_narrow_view':'80');
    await p.locator('[data-add]').click();
    expect(await p.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  }
});
