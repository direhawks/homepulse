import { expect, test } from '@playwright/test';
import { openPanel } from './tree.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const card = page => page.locator('homepulse-card');
const surface = page => card(page).locator('ha-card');
const editor = page => page.locator('homepulse-card-editor');
const field = (page, name) => editor(page).locator(`[name="${name}"]`);
const dark = 'linear-gradient(145deg, rgb(44, 48, 55), rgb(19, 23, 28))';
const light = 'linear-gradient(145deg, rgb(244, 246, 248), rgb(226, 232, 238))';

test.beforeEach(async ({page}) => {
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
  await openPanel(page,'global','surface');
});

test('EcoPulse defaults match both themes. Opacity follows the theme without fading card content', async ({page}) => {
  const fill = () => surface(page).evaluate(el=>getComputedStyle(el).backgroundImage);
  await expect(editor(page).locator('[data-fields="surface"] select')).toHaveCount(0);
  await expect(field(page,'background_color')).toBeVisible();
  await expect(editor(page).locator('[data-background-hex]')).toBeVisible();
  await expect(field(page,'background_opacity')).toHaveValue('100');
  expect(await fill()).toBe(dark);
  await openPanel(page,'global','card');
  await field(page,'theme').selectOption('light');
  expect(await fill()).toBe(light);
  await field(page,'theme').selectOption('auto');
  await openPanel(page,'global','surface');
  await field(page,'background_opacity').fill('40');
  expect(await card(page).evaluate(c=>c.cfg)).not.toHaveProperty('background_color');
  const darkFade = await fill();
  expect(darkFade).toContain('linear-gradient(145deg');
  expect(darkFade.match(/\/ 0\.4\)/g)).toHaveLength(2);
  await card(page).evaluate(c=>{ c.hass={...c.hass,themes:{darkMode:false}}; });
  const lightFade = await fill();
  expect(lightFade).not.toBe(darkFade);
  expect(lightFade.match(/\/ 0\.4\)/g)).toHaveLength(2);
  await expect(surface(page)).toHaveCSS('opacity','1');
  await expect(card(page).locator('.tile').first()).toHaveCSS('opacity','1');
});

test('Tiles and light rows track EcoPulse statistics panels in both themes without saving overrides', async ({page}) => {
  await openPanel(page,'global','card');
  await field(page,'theme').selectOption('auto');
  await openPanel(page,'global','background');
  const before = await card(page).evaluate(c=>c.cfg);
  for (const [darkMode,alpha,edge,label,percent] of [
    [true, '0.027', '65, 74, 83', '156, 166, 178', '3'],
    [false, '0.66', '195, 206, 216', '88, 105, 120', '66']
  ]) {
    for (const part of [card(page),editor(page)]) {
      await part.evaluate((el,darkMode)=>{el.hass={...el.hass,themes:{darkMode}};},darkMode);
    }
    for (const selector of ['.tile.row','.tile:not(.row)']) {
      const tile = card(page).locator(selector).first();
      await expect(tile).toHaveCSS('background-color',`rgba(255, 255, 255, ${alpha})`);
      await expect(tile).toHaveCSS('border-top',`1px solid rgb(${edge})`);
    }
    await expect(card(page).locator('[data-tone=muted] .state').first()).toHaveCSS('color',`rgb(${label})`);
    await expect(field(page,'style.background_opacity')).toHaveValue(percent);
  }
  expect(await card(page).evaluate(c=>c.cfg)).toEqual(before);
});

test('Button background reset follows the parent and preserves unrelated local styling', async ({page}) => {
  const hex = editor(page).locator('[data-background-hex]');
  const opacity = field(page,'style.background_opacity');
  const reset = editor(page).locator('[data-cmd=reset-background]');
  await openPanel(page,'global','background');
  await hex.fill('254a67');
  await hex.blur();
  await expect(field(page,'style.background_color')).toHaveValue('#254a67');
  await expect(opacity).toHaveValue('100');
  await opacity.fill('70');
  await openPanel(page,'group','background',1);
  await opacity.fill('0');
  await openPanel(page,'item','sizes',1,0);
  await field(page,'style.name_size').fill('17');
  await openPanel(page,'item','background',1,0);
  await hex.fill('#223344');
  await expect(opacity).toHaveValue('0');
  await opacity.fill('44');
  await reset.click();
  await expect(hex).toHaveValue('#254a67');
  await expect(opacity).toHaveValue('0');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[0].style)).toEqual({name_size:17});
  await openPanel(page,'group','background',1);
  await reset.click();
  await expect(opacity).toHaveValue('70');
  await openPanel(page,'global','background');
  await reset.click();
  await expect(opacity).toHaveValue('3');
  expect(await card(page).evaluate(c=>c.cfg)).not.toHaveProperty('style');
});

test('The colour picker works immediately and opacity round-trips through YAML, including zero', async ({page}) => {
  const colour = field(page,'background_color');
  const opacity = field(page,'background_opacity');
  const range = editor(page).locator('[data-scale="background_opacity"]');
  await colour.fill('#5599dd');
  await expect(editor(page).locator('[data-background-hex]')).toHaveValue(/^#5599dd$/i);
  await expect(surface(page)).toHaveCSS('background-image','none');
  await expect(surface(page)).toHaveCSS('background-color','rgb(85, 153, 221)');
  await opacity.fill('60');
  await expect(range).toHaveValue('60');
  await expect(surface(page)).toHaveCSS('background-color',/\/ 0\.6\)$/);
  await range.press('Home');
  await expect(opacity).toHaveValue('0');
  await expect(surface(page)).toHaveCSS('background-color',/\/ 0\)$/);
  await page.locator('#config').click();
  const config = parse(await page.locator('#code').inputValue());
  expect(config).toMatchObject({background_color:'#5599dd',background_opacity:0});
  expect(config).not.toHaveProperty('background_mode');
  await page.locator('#apply').click();
  await page.locator('#edit').click();
  await openPanel(page,'global','surface');
  await expect(colour).toHaveValue('#5599dd');
  await expect(opacity).toHaveValue('0');
  await expect(field(page,'background_mode')).toHaveCount(0);
});

test('A partial HEX entry preserves the last valid colour and reset affects only the card fill', async ({page}) => {
  await openPanel(page,'global','background');
  await field(page,'style.background_color').fill('#413855');
  await openPanel(page,'group','background',1);
  await field(page,'style.background_opacity').fill('42');
  await openPanel(page,'global','surface');
  const saved = () => card(page).evaluate(c=>c.cfg);
  const before = await saved();
  const hex = editor(page).locator('[data-background-hex]');
  const colour = field(page,'background_color');
  const opacity = field(page,'background_opacity');
  await hex.fill('#aabbcc');
  await hex.blur();
  await expect(colour).toHaveValue('#aabbcc');
  await expect(surface(page)).toHaveCSS('background-color','rgb(170, 187, 204)');
  await opacity.fill('52');
  const valid = await saved();
  expect(valid.background_color.toLowerCase()).toBe('#aabbcc');
  for (const invalid of ['#44', '#eexx00']) {
    await hex.fill(invalid);
    expect(await saved()).toEqual(valid);
    await hex.blur();
    expect(await saved()).toEqual(valid);
  }
  const reset = editor(page).locator('[data-cmd="clear-background"]');
  await expect(reset).toHaveText('Nulstil til standard');
  await reset.click();
  await expect(colour).toBeVisible();
  await expect(hex).toBeVisible();
  await expect(opacity).toHaveValue('100');
  await expect(surface(page)).toHaveCSS('background-image',dark);
  expect(await saved()).toEqual(before);
  await colour.fill('#334455');
  await expect(surface(page)).toHaveCSS('background-color','rgb(51, 68, 85)');
});

test('Malformed colours cannot replace the gradient, and opacity is clamped for manual YAML', async ({page}) => {
  for (const invalid of ['#ff003300','url(https://invalid.example/image)', ['#abcdef']]) {
    await card(page).evaluate((c,color)=>{
      c.setConfig({...c.cfg,background_color:color,background_opacity:120});
    },invalid);
    await expect(surface(page)).toHaveCSS('background-image',dark);
  }
  await card(page).evaluate(c=>c.setConfig({...c.cfg,background_color:'#ff8040',background_opacity:-9}));
  await expect(surface(page)).toHaveCSS('background-color',/\/ 0\)$/);
  await card(page).evaluate(c=>c.setConfig({...c.cfg,background_opacity:'broken'}));
  await expect(surface(page)).toHaveCSS('background-color','rgb(255, 128, 64)');
});
