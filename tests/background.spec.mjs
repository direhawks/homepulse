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
  const mode = field(page,'background_mode');
  await expect(mode).toHaveValue('eco');
  await expect(field(page,'background_opacity')).toHaveValue('100');
  expect(await fill()).toBe(dark);
  await openPanel(page,'global','card');
  await field(page,'theme').selectOption('light');
  expect(await fill()).toBe(light);
  await field(page,'theme').selectOption('auto');
  await openPanel(page,'global','surface');
  await field(page,'background_opacity').fill('40');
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

test('Solid colour and opacity round-trip through YAML, including zero and independent reset', async ({page}) => {
  const mode = field(page,'background_mode');
  const colour = field(page,'background_color');
  const opacity = field(page,'background_opacity');
  const range = editor(page).locator('[data-scale="background_opacity"]');
  await mode.selectOption('solid');
  await colour.fill('#5599dd');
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
  await mode.selectOption('eco');
  await expect(colour).toHaveCount(0);
  await expect(opacity).toHaveValue('0');
  await mode.selectOption('solid');
  await editor(page).locator('[data-cmd="clear-background"]').click();
  await expect(mode).toHaveValue('eco');
  await expect(opacity).toHaveValue('100');
  await expect(surface(page)).toHaveCSS('background-image',dark);
  const saved = await card(page).evaluate(c=>c.cfg);
  expect(saved).not.toHaveProperty('background_color');
  expect(saved).not.toHaveProperty('background_opacity');
  expect(saved.groups).toEqual(config.groups);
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
