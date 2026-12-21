import {expect, test} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const card = page => page.locator('homepulse-card');
const field = (page,name) => page.locator(`homepulse-card-editor [name="${name}"]`);
const columns = page => field(page,'group.columns');

async function resize(page,width) {
  await page.locator('#viewport').evaluate((el,w)=>{el.style.width=w+'px';},width);
  await expect(card(page).locator('ha-card')).toHaveCSS('width',width+'px');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
}

// Count actual buttons on each row. The editor used to keep the number while
// the width observer silently rendered fewer columns.
function rows(page,group) {
  return card(page).locator('.box').filter({has:page.locator(`[data-item^="${group}:"]`)}).evaluateAll(boxes=>{
    const counts=new Map();
    for (const box of boxes) {
      const {top,width,height}=box.getBoundingClientRect();
      if (width && height) counts.set(top,(counts.get(top) || 0)+1);
    }
    return [...counts.values()];
  });
}

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await resize(page,408);
  await page.locator('#edit').click();
});

test('Six columns fit twelve devices and six cameras as selected, even after style changes and reopening',async({page})=>{
  for (const group of [5,6]) {
    await openPanel(page,'group','layout',group);
    await columns(page).fill('5');
    await columns(page).press('ArrowUp');
    await columns(page).blur();
    await expect(columns(page)).toHaveValue('6');
    expect(await rows(page,group)).toEqual(group===5 ? [6,6] : [6]);
    expect(await card(page).locator('.group').nth(group).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  }
  await openPanel(page,'group','sizes',5);
  await field(page,'style.icon_size').fill('32');
  await field(page,'style.name_size').fill('16');
  await expect(card(page).locator('[data-item="5:0"] .name')).toHaveCSS('font-size','16px');
  await page.locator('#run').click();
  const heading=card(page).locator('[data-group="6"]');
  await heading.click();
  expect(await rows(page,6)).toEqual([]);
  await resize(page,320);
  await heading.click();
  expect(await rows(page,6)).toEqual([6]);
  expect(await rows(page,5)).toEqual([6,6]);
});

test('Ten columns survive editor navigation, YAML, reload and a Masonry resize',async({page})=>{
  await openPanel(page,'group','layout',5);
  await columns(page).fill('10');
  await columns(page).blur();
  await expect(columns(page)).toHaveValue('10');
  expect(await rows(page,5)).toEqual([10,2]);
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.groups[5].columns).toBe(10);
  await page.locator('#apply').click();
  await page.reload();
  await resize(page,355);
  expect(await rows(page,5)).toEqual([10,2]);
  await page.locator('#edit').click();
  await openPanel(page,'group','layout',5);
  await expect(columns(page)).toHaveValue('10');
});

test('Clearing columns restores responsive layout only for that group',async({page})=>{
  await openPanel(page,'group','layout',5);
  await columns(page).fill('');
  await columns(page).blur();
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.groups[5]).not.toHaveProperty('columns');
  expect(config.groups[6].columns).toBe(6);
  const wider=await rows(page,5);
  await resize(page,210);
  expect((await rows(page,5))[0]).toBeLessThan(wider[0]);
  expect(await rows(page,6)).toEqual([6]);
  await resize(page,408);
  expect(await rows(page,5)).toEqual(wider);
});

test('Light rows keep six columns in a half-width group and when stacked, with working dimmers',async({page})=>{
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  config.groups[1].items.push(...config.groups[2].items.splice(0,2));
  await page.locator('#code').fill(JSON.stringify(config));
  await page.locator('#apply').click();
  await page.locator('#edit').click();
  await openPanel(page,'group','layout',1);
  await columns(page).fill('6');
  await page.locator('#run').click();
  const group=card(page).locator('.group').nth(1);
  for (const width of [408,355]) {
    await resize(page,width);
    expect(await rows(page,1)).toEqual([6]);
    expect(await group.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
    const adjacent=card(page).locator('.group').nth(2);
    expect((await group.boundingBox()).y===(await adjacent.boundingBox()).y).toBe(width===408);
    await expect(card(page).locator('[data-item="1:0"] .icon ha-icon')).toHaveCSS('width','18px');
    const slider=card(page).locator('[data-light="1:0"]');
    await expect(slider).toBeVisible();
    const before=Number(await slider.inputValue());
    await slider.press('ArrowRight');
    await expect(card(page).locator('[data-item="1:0"] .state')).toHaveText((before+1)+' %');
  }
});

test('A short group and the last row use the same column widths as a full row',async({page})=>{
  await card(page).evaluate(c=>{
    const groups=structuredClone([c.cfg.groups[0],c.cfg.groups[6]]);
    for(const g of groups) g.columns=3;
    groups.push({...groups[0],items:groups[0].items.slice(0,2)});
    c.setConfig({groups});
  });
  expect(await rows(page,0)).toEqual([3,2]);
  expect(await rows(page,1)).toEqual([3,3]);
  expect(await rows(page,2)).toEqual([2]);
  const widths=await card(page).locator('.box').evaluateAll(boxes=>boxes.map(b=>b.getBoundingClientRect().width));
  expect(Math.max(...widths)-Math.min(...widths)).toBeLessThan(1);
});

test('Auto resets a fixed count and the Masonry height estimate uses the full count before mounting',async({page})=>{
  await openPanel(page,'group','layout',5);
  await columns(page).fill('12');
  await columns(page).blur();
  expect(await rows(page,5)).toEqual([12]);
  expect(await card(page).evaluate(c=>{
    const detached=document.createElement('homepulse-card');
    detached.setConfig({groups:[{...c.cfg.groups[5],show_title:false}]});
    return detached.getCardSize();
  })).toBe(2);
  const auto=page.locator('homepulse-card-editor [data-cmd="clear-group.columns"]');
  await auto.click();
  await expect(columns(page)).toHaveValue('');
  await expect(auto).toBeDisabled();
  expect(await rows(page,5)).toEqual([4,4,4]);
  await columns(page).press('9');
  await columns(page).press('Backspace');
  await expect(auto).toBeDisabled();
  expect(await rows(page,5)).toEqual([4,4,4]);
  expect(await rows(page,6)).toEqual([6]);
});
