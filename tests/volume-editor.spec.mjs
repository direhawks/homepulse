import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const card=page=>page.locator('homepulse-card');
const editor=page=>page.locator('homepulse-card-editor');
const field=(page,name)=>editor(page).locator(`[name="${name}"]`);
const volume=page=>card(page).locator('[data-volume="1:0"]');
const reset=(page,key)=>editor(page).locator(`[data-cmd="reset-${key}"]`).click();
const fill=slider=>slider.evaluate(el=>getComputedStyle(el).getPropertyValue('--fill').trim());

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
});

async function selectSpeaker(page) {
  await openPanel(page,'item','item');
  await field(page,'kind').selectOption('volume');
  await field(page,'entity').fill('media_player.demo_speaker');
  await expect(volume(page)).toHaveValue('30');
}

test('Switching to a speaker inherits volume limits and visibility with independent resets',async({page})=>{
  await selectSpeaker(page);
  const status=card(page).locator('[data-item="1:0"] .state');
  await expect(status).toHaveText('Inaktiv · 30%');
  await openPanel(page,'global','volume');
  await field(page,'style.volume_max').fill('80');
  await field(page,'show_volume_state').uncheck();
  await expect(status).toHaveText('30%');
  await openPanel(page,'group','volume');
  await expect(field(page,'style.volume_max')).toHaveValue('80');
  await field(page,'style.volume_max').fill('60');
  await field(page,'show_volume_level').uncheck();
  await expect(status).toBeHidden();
  await expect(volume(page)).toBeVisible();
  await openPanel(page,'item','volume');
  await field(page,'show_volume_state').check();
  await field(page,'style.volume_max').fill('40');
  await expect(status).toHaveText('Inaktiv');
  await expect(volume(page)).toHaveAttribute('max','40');
  await reset(page,'volume_max');
  await reset(page,'show_volume_state');
  await expect(status).toBeHidden();
  await expect(volume(page)).toHaveAttribute('max','60');
  await openPanel(page,'group','volume');
  await reset(page,'volume_max');
  await reset(page,'show_volume_level');
  await expect(volume(page)).toHaveAttribute('max','80');
  await expect(status).toHaveText('30%');
  await page.reload();
  await expect(volume(page)).toHaveAttribute('max','80');
  await expect(status).toHaveText('30%');
  await page.locator('#edit').click();
  await openPanel(page,'item','item');
  await field(page,'entity').fill('light.demo_kitchen');
  await field(page,'kind').selectOption('light');
  await editor(page).locator('[data-go=prev]').click();
  await expect(editor(page).locator('[data-part=volume]')).toHaveCount(0);
  await expect(volume(page)).toHaveCount(0);
  await expect(card(page).locator('[data-light="1:0"]')).toHaveAttribute('max','100');
});

test('An editor threshold colours the volume fill at the boundary without tinting a neighbouring light',async({page})=>{
  await selectSpeaker(page);
  const light=card(page).locator('[data-light="1:1"]');
  const original=await fill(light);
  await openPanel(page,'group','volume');
  await field(page,'style.volume_color').fill('#225599');
  await openPanel(page,'group','rules');
  const rules=editor(page).locator('homepulse-colors');
  const panel=rules.locator('[data-kind=thresholds]');
  await panel.locator('summary').click();
  await panel.locator('[data-new]').fill('30');
  await panel.locator('[data-add]').click();
  await panel.locator('[data-rule="30"] [data-channel=fill] [data-hex]').fill('#cc6633');
  await expect.poll(()=>fill(volume(page))).toBe('#cc6633');
  expect(await fill(light)).toBe(original);
  await rules.locator('[data-source=secondary]').click();
  await expect(rules.locator('[data-channel=fill]')).toHaveCount(0);
  await openPanel(page,'item','rules',1,1);
  await expect(rules.locator('[data-channel=fill]')).toHaveCount(0);
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.groups[1].style.thresholds).toEqual([{min:30,fill:'#cc6633'}]);
  await page.locator('#apply').click();
  await page.locator('#run').click();
  await volume(page).press('ArrowLeft');
  await expect.poll(()=>fill(volume(page))).toBe('#225599');
  await volume(page).press('ArrowRight');
  await expect.poll(()=>fill(volume(page))).toBe('#cc6633');
  expect(await fill(light)).toBe(original);
});

test('Card width accepts percentages, rejects malformed values and still saves pixels as numbers',async({page})=>{
  await openPanel(page,'global','card');
  const width=field(page,'width');
  const surface=card(page).locator('ha-card');
  const pixels=()=>surface.evaluate(el=>el.getBoundingClientRect().width);
  const full=await pixels();
  await width.fill('75%');
  expect(await pixels()).toBeCloseTo(full*.75,1);
  await width.fill('101%');
  await width.blur();
  await expect(width).toHaveValue('75%');
  await page.locator('#config').click();
  expect(parse(await page.locator('#code').inputValue()).width).toBe('75%');
  await page.locator('#apply').click();
  await page.reload();
  expect(await pixels()).toBeCloseTo(full*.75,1);
  await page.locator('#edit').click();
  await openPanel(page,'global','card');
  await expect(width).toHaveValue('75%');
  await width.fill('320');
  expect(await card(page).evaluate(c=>c.cfg.width)).toBe(320);
  await editor(page).locator('[data-cmd=auto-size]').click();
  await expect(width).toHaveValue('');
  expect(await pixels()).toBe(full);
});
