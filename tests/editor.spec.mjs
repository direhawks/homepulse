import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const demo = pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const editor = page => page.locator('homepulse-card-editor');
const card = page => page.locator('homepulse-card');
const field = (page, name) => editor(page).locator(`[name="${name}"]`);
const control = (page, key) => card(page).locator(`button[data-item="${key}"]`);
const tab = (page, id) => editor(page).locator(`[data-tab="${id}"]`).click();
const command = (page, id) => editor(page).locator(`[data-cmd="${id}"]`).click();

test.beforeEach(async ({ page }) => {
  await page.goto(demo);
  await page.locator('#edit').click();
  await expect(editor(page)).toBeVisible();
  await editor(page).evaluate(el => el.selectItem(1, 0));
  await expect(field(page, 'name')).toHaveValue('Køkken');
});

test('Two labeled sensors update the chosen light only and names remain plain text', async ({page}) => {
  const name = 'A & B <strong>LED</strong>';
  await field(page, 'name').fill(name);
  await field(page, 'secondary_entity').fill('sensor.demo_temperature');
  await field(page, 'secondary_name').fill('Rum');
  await field(page, 'secondary2_entity').fill('sensor.demo_humidity');
  await field(page, 'secondary2_name').fill('Fugt');
  const first = control(page, '1:0');
  await expect(first.locator('.name')).toHaveText(name);
  await expect(first.locator('strong')).toHaveCount(0);
  await expect(first).toContainText('Rum · 21,5 °C');
  await expect(first).toContainText('Fugt · 46 %');
  await expect(control(page, '1:1')).not.toContainText('Fugt');
  await editor(page).locator('#item').selectOption('1');
  await editor(page).locator('#item').selectOption('0');
  await expect(field(page, 'secondary2_name')).toHaveValue('Fugt');
  await field(page, 'secondary_entity').fill('');
  await expect(first).not.toContainText('Rum ·');
  await expect(first).toContainText('Fugt · 46 %');
});

test('Per-button typography, icon, colors, spacing and four margins render independently', async ({page}) => {
  await field(page, 'secondary_entity').fill('sensor.demo_temperature');
  await tab(page, 'style');
  const first = control(page, '1:0');
  const peer = control(page, '1:1');
  const box = card(page).locator('.box').filter({ has:page.locator('[data-item="1:0"]') });
  const tile = box.locator('.tile');
  for (const [key, value] of Object.entries({
    name_size:18, secondary_size:15, icon_size:29, gap:7, radius:14, padding:9, min_height:89,
    margin_top:2, margin_right:4, margin_bottom:6, margin_left:8,
    name_color:'#112233', secondary_color:'#334455', icon_color:'#aabbcc'
  })) await field(page, 'style.' + key).fill(String(value));
  await expect(first.locator('.name')).toHaveCSS('font-size', '18px');
  await expect(first.locator('.name')).toHaveCSS('color', 'rgb(17, 34, 51)');
  await expect(first.locator('.state')).toHaveCSS('font-size', '15px');
  await expect(first.locator('.extra').first()).toHaveCSS('font-size', '15px');
  await expect(first.locator('.extra').first()).toHaveCSS('color', 'rgb(51, 68, 85)');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width', '29px');
  await expect(first.locator('.icon')).toHaveCSS('color', 'rgb(170, 187, 204)');
  await expect(first.locator('.labels')).toHaveCSS('gap', '7px');
  await expect(tile).toHaveCSS('border-radius', '14px');
  await expect(tile).toHaveCSS('padding-left', '9px');
  await expect(tile).toHaveCSS('min-height', '89px');
  await expect(tile).toHaveCSS('margin', '2px 4px 6px 8px');
  await expect(peer.locator('.name')).toHaveCSS('font-size', '13px');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width', '18px');
  await expect(editor(page).locator('[data-scale="style.icon_size"]')).toHaveValue('29');
  await command(page, 'copy-style');
  await editor(page).locator('#item').selectOption('1');
  await command(page, 'paste-style');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width', '29px');
  await expect(peer.locator('.name')).toHaveText('Bord');
  await command(page, 'reset-style');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width', '18px');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width', '29px');
});

test('Duplicate, reorder and remove preserve the original and allow cancellation', async ({page}) => {
  const switches = card(page).locator('button[data-item]');
  const total = await switches.count();
  await command(page, 'duplicate-item');
  await field(page, 'name').fill('Copy');
  await expect(switches).toHaveCount(total + 1);
  await expect(control(page, '1:0').locator('.name')).toHaveText('Køkken');
  await expect(control(page, '1:1').locator('.name')).toHaveText('Copy');
  await command(page, 'up-item');
  await expect(control(page, '1:0').locator('.name')).toHaveText('Copy');
  await command(page, 'remove-item');
  await command(page, 'cancel-remove');
  await expect(switches).toHaveCount(total + 1);
  await command(page, 'remove-item');
  await command(page, 'delete-item');
  await expect(switches).toHaveCount(total);
  await expect(control(page, '1:0').locator('.name')).toHaveText('Køkken');
});

test('Image upload scales a wide PNG, rejects non-images and restores the default icon', async ({page}) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    canvas.getContext('2d').fillRect(0, 0, 256, 128);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const file = editor(page).locator('#file');
  await file.setInputFiles({name:'icon.png', mimeType:'image/png', buffer:Buffer.from(png, 'base64')});
  const image = control(page, '1:0').locator('.icon img');
  await expect(image).toBeVisible();
  await image.evaluate(el => el.decode());
  expect(await image.evaluate(el => [el.naturalWidth, el.naturalHeight])).toEqual([96,48]);
  await file.setInputFiles({name:'notes.txt', mimeType:'text/plain', buffer:Buffer.from('abc')});
  await expect(editor(page).locator('#status')).toContainText('PNG');
  await expect(image).toBeVisible();
  await command(page, 'clear-icon');
  await expect(image).toHaveCount(0);
  await expect(control(page, '1:0').locator('.icon ha-icon')).toBeVisible();
});

test('Invalid data never replaces the last valid action, and gestures remain separate', async ({page}) => {
  await tab(page, 'actions');
  await editor(page).locator('[data-gesture="double_tap_action"]').click();
  await field(page, 'double_tap_action.action').selectOption('perform-action');
  await field(page, 'double_tap_action.perform_action').fill('light.turn_on');
  const data = field(page, 'double_tap_action.data');
  await data.fill('{"brightness_pct":45}');
  await data.fill('{"brightness_pct":');
  await expect(editor(page).locator('#status')).toContainText('JSON');
  await editor(page).locator('[data-gesture="tap_action"]').click();
  await expect(field(page, 'tap_action.action')).toHaveValue('');
  await editor(page).locator('[data-gesture="double_tap_action"]').click();
  expect(JSON.parse(await data.inputValue())).toEqual({brightness_pct:45});
  await expect(field(page, 'double_tap_action.perform_action')).toHaveValue('light.turn_on');
});

test('At phone widths the editor fits without horizontal scrolling on each panel', async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  for (const id of ['item','style','actions','layout']) {
    await tab(page, id);
    const section = editor(page).locator('section');
    await expect(section).toBeVisible();
    const geometry = await section.evaluate(el => ({
      left: el.getBoundingClientRect().left,
      right: el.getBoundingClientRect().right,
      overflow: el.scrollWidth - el.clientWidth
    }));
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(360);
    expect(geometry.overflow).toBeLessThanOrEqual(1);
  }
});

test('Manual size applies to the card, Auto restores the column and the editor changes language', async ({page}) => {
  await tab(page, 'layout');
  const surface = card(page).locator('ha-card');
  const initialWidth = await surface.evaluate(el => el.offsetWidth);
  await field(page, 'width').fill('280');
  await field(page, 'height').fill('345');
  await expect(surface).toHaveCSS('width','280px');
  await expect(surface).toHaveCSS('height','345px');
  expect(await surface.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await command(page, 'auto-size');
  await expect(field(page, 'width')).toHaveValue('');
  await expect(field(page, 'height')).toHaveValue('');
  await expect.poll(() => surface.evaluate(el => el.offsetWidth)).toBe(initialWidth);
  expect(await surface.evaluate(el => el.offsetHeight)).toBeGreaterThan(345);
  await field(page, 'language').selectOption('en');
  await expect(editor(page).locator('[data-tab="style"]')).toHaveText('Style');
  await expect(control(page, '2:2').locator('.state')).toHaveText('Off');
  await field(page, 'theme').selectOption('light');
  await expect(surface).toHaveCSS('color-scheme', 'light');
});

test('Picking a different button on mobile previews its actual name, style and icon',async({page})=>{
  await page.setViewportSize({width:390,height:850});
  await control(page,'1:3').click();
  await expect(field(page,'name')).toHaveValue('Sofa');
  await field(page,'name').fill('Læsehjørne');
  const preview=page.locator('#sample');
  await expect(preview.locator('.name')).toHaveText('Læsehjørne');
  await editor(page).locator('summary').click();
  await editor(page).locator('[data-icon="mdi:lamp"]').click();
  await expect(preview.locator('.icon ha-icon')).toHaveAttribute('icon','mdi:lamp');
  await tab(page,'style');
  await field(page,'style.icon_size').fill('34');
  await expect(preview.locator('.icon ha-icon')).toHaveCSS('width','34px');
  await page.locator('#run').click();
  await expect(preview).toBeHidden();
  await expect(control(page,'1:3')).toContainText('Læsehjørne');
});
