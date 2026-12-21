import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const editor=page=>page.locator('homepulse-card-editor');
const field=(page,name)=>editor(page).locator(`[name="clock.${name}"]`);
const clock=page=>page.locator('homepulse-card .tile[data-kind="clock"]');

test.beforeEach(async({page})=>{
  await page.clock.setFixedTime(new Date('2026-01-15T14:05:06Z'));
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
  await openPanel(page,'item','item');
  await editor(page).locator('[name="kind"]').selectOption('clock');
  await editor(page).locator('[data-go="slice"][data-part="clock"]').click();
});

test('A clock replaces a light and keeps its time zone, face and display options through YAML and reload',async({page})=>{
  const time=clock(page).locator('.clock-time');
  const date=clock(page).locator('.clock-date');
  await field(page,'time_zone').fill('Europe/Berlin');
  await field(page,'locale').selectOption('en');
  await expect(time).toHaveText('15:05:06');
  await expect(date).toHaveText('Thursday 15 January 2026');
  await field(page,'time_zone').fill('Europe/Unknown');
  await field(page,'time_zone').blur();
  await expect(editor(page).locator('#status')).toContainText('gyldig tidszone');
  await expect(time).toHaveText('15:05:06');
  await field(page,'time_zone').fill('Europe/Berlin');
  const initialFont=await time.evaluate(el=>getComputedStyle(el).fontFamily);
  await field(page,'font').selectOption('mono');
  await expect(time).not.toHaveCSS('font-family',initialFont);
  await field(page,'format').selectOption('12h');
  await field(page,'show_seconds').uncheck();
  await field(page,'show_date').uncheck();
  await expect(time).toHaveText('03:05 PM');
  await expect(date).toBeHidden();
  await page.locator('#config').click();
  expect(parse(await page.locator('#code').inputValue()).groups[1].items[0]).toMatchObject({
    kind:'clock',clock:{time_zone:'Europe/Berlin',locale:'en',font:'mono',format:'12h',show_seconds:false,show_date:false}
  });
  await page.locator('#apply').click();
  await page.reload();
  await expect(time).toHaveText('03:05 PM');
  await expect(date).toBeHidden();
  await page.locator('#edit').click();
  await openPanel(page,'item','clock');
  await expect(field(page,'font')).toHaveValue('mono');
  await field(page,'show_date').check();
  await expect(date).toHaveText('Thursday 15 January 2026');
});

test('Three extra clocks can be named, removed in the middle and replaced without mixing time zones',async({page})=>{
  const add=editor(page).locator('[data-cmd="clock-add"]');
  const locations=clock(page).locator('.clock-location');
  async function addPlace(i,name,zone) {
    await add.click();
    await field(page,`locations.${i}.time_zone`).fill(zone);
    await field(page,`locations.${i}.name`).fill(name);
  }
  await addPlace(0,'East','Asia/Tokyo');
  await addPlace(1,'West','America/New_York');
  await addPlace(2,'South','Pacific/Auckland');
  await expect(add).toBeDisabled();
  await expect(locations).toHaveCount(3);
  await expect(locations.nth(1)).toContainText('09:05:06');
  await editor(page).locator('[data-cmd="clock-remove"][data-index="1"]').click();
  await expect(add).toBeEnabled();
  await expect(field(page,'locations.1.time_zone')).toHaveValue('Pacific/Auckland');
  await field(page,'locations.1.name').fill('Harbour');
  await addPlace(2,'Hills','Asia/Kathmandu');
  await expect(add).toBeDisabled();
  await page.reload();
  await expect(locations).toHaveCount(3);
  await expect(locations).toContainText(['East','Harbour','Hills']);
  await expect(locations).toContainText(['23:05:06','03:05:06','19:50:06']);
});

test('Narrow clock controls have accessible names and independent size and colour resets',async({page})=>{
  await page.setViewportSize({width:360,height:800});
  const root=editor(page);
  const scale=root.locator('[data-scale="clock.time_size"]');
  const reset=key=>root.locator(`[data-cmd="reset-clock.${key}"]`);
  const time=clock(page).locator('.clock-time');
  await root.locator('[data-cmd="clock-add"]').click();
  for (const control of [scale,field(page,'time_size'),field(page,'time_color'),reset('time_size'),
    field(page,'locations.0.name'),field(page,'locations.0.time_zone'),root.locator('[data-cmd="clock-remove"]')]) {
    await expect(control).toHaveAccessibleName(/\S/);
  }
  expect(await root.locator('section').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const original=await scale.inputValue();
  const color=await time.evaluate(el=>getComputedStyle(el).color);
  await field(page,'time_size').fill('44');
  await expect(scale).toHaveValue('44');
  await scale.press('ArrowRight');
  await expect(field(page,'time_size')).toHaveValue('45');
  await field(page,'time_color').fill('#cc7733');
  await expect(time).toHaveCSS('color','rgb(204, 119, 51)');
  await reset('time_size').click();
  await expect(scale).toHaveValue(original);
  await expect(time).toHaveCSS('color','rgb(204, 119, 51)');
  await reset('time_color').click();
  await expect(time).toHaveCSS('color',color);
  await expect(reset('time_size')).toBeDisabled();
  await expect(reset('time_color')).toBeDisabled();
});

test('Copy and reset a clock face without changing the target time zone or date options',async({page})=>{
  const cmd=name=>editor(page).locator('[data-cmd="'+name+'"]');
  await field(page,'font').selectOption('digital');
  await field(page,'time_size').fill('72');
  await field(page,'date_color').fill('#66ccaa');
  await openPanel(page,'item','copy');
  await cmd('copy-style').click();
  await openPanel(page,'item','item',1,1);
  await editor(page).locator('[name="kind"]').selectOption('clock');
  await openPanel(page,'item','clock',1,1);
  await field(page,'time_zone').fill('Asia/Singapore');
  await field(page,'show_date').uncheck();
  await openPanel(page,'item','copy',1,1);
  await cmd('paste-style').click();
  const options=()=>page.locator('homepulse-card').evaluate(el=>el.cfg.groups[1].items[1].clock);
  expect(await options()).toEqual({time_zone:'Asia/Singapore',show_date:false,font:'digital',time_size:72,date_color:'#66ccaa'});
  await cmd('reset-style').click();
  expect(await options()).toEqual({time_zone:'Asia/Singapore',show_date:false});
});

test('Theme changes update inherited clock colours without overwriting an explicit colour',async({page})=>{
  const root=editor(page);
  await root.evaluate(el=>{
    el.setConfig({theme:'auto',groups:[{items:[{kind:'clock'}]}]});
    el.selectItem(0,0);
    el.hass={...el.hass,themes:{darkMode:true}};
  });
  await root.locator('[data-part="clock"]').click();
  await field(page,'time_color').fill('#cc7733');
  await expect(field(page,'date_color')).toHaveValue('#9ca6b2');
  await root.evaluate(el=>{el.hass={...el.hass,themes:{darkMode:false}};});
  await expect(field(page,'time_color')).toHaveValue('#cc7733');
  await expect(field(page,'date_color')).toHaveValue('#586978');
  await expect(field(page,'location_color')).toHaveValue('#586978');
});
