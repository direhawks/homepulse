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
const scope = (page, id) => editor(page).locator(`[data-scope="${id}"]`).click();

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

test('Global settings stay live except for individual overrides, including zero and reset', async ({page}) => {
  const first = control(page,'1:0'), peer = control(page,'1:1');
  const local = () => card(page).evaluate(c => c.cfg.groups[1].items[0].style);
  const tile = card(page).locator('.tile').filter({ has:page.locator('[data-item="1:0"]') });
  await tab(page,'style');
  await scope(page,'global');
  const global = {name_size:16, secondary_size:14, icon_size:24, icon_color:'#aabbcc',
    padding:7, radius:12, min_height:62, gap:3, margin_left:7, margin_top:6};
  for (const [k,v] of Object.entries(global)) await field(page,'style.' + k).fill(String(v));
  // The selected scope must stay visible after focus moves to an input.
  await page.mouse.move(0,0);
  for (const key of ['tab','scope']) {
    const active = editor(page).locator(`[data-${key}][aria-pressed="true"]`);
    const other = editor(page).locator(`[data-${key}][aria-pressed="false"]`).first();
    await expect(active).not.toHaveCSS('background-color',await other.evaluate(el=>getComputedStyle(el).backgroundColor));
  }
  expect(await card(page).evaluate(c=>c.cfg.style)).toEqual(global);
  expect(await local()).toBeUndefined();
  await expect(first.locator('.name')).toHaveCSS('font-size','16px');
  await expect(control(page,'5:0').locator('.state')).toHaveCSS('font-size','14px');
  await scope(page,'item');
  await expect(field(page,'style.icon_color')).toHaveValue('#aabbcc');
  await expect(field(page,'style.margin_left')).toHaveValue('7');
  await expect(editor(page).locator('[data-cmd="reset-name_size"]')).toBeDisabled();
  await field(page,'style.margin_left').fill('0');
  await field(page,'style.icon_size').fill('28');
  expect(await local()).toEqual({margin_left:0,icon_size:28});
  await scope(page,'global');
  await field(page,'style.margin_left').fill('10');
  await field(page,'style.icon_size').fill('22');
  await field(page,'style.name_size').fill('18');
  await expect(first.locator('.name')).toHaveCSS('font-size','18px');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width','28px');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width','22px');
  await expect(tile).toHaveCSS('margin-left','0px');
  await expect(tile).toHaveCSS('margin-top','6px');
  await scope(page,'item');
  await command(page,'reset-icon_size');
  await expect(field(page,'style.icon_size')).toHaveValue('22');
  expect(await local()).toEqual({margin_left:0});
  await command(page,'copy-style');
  await editor(page).locator('#item').selectOption('1');
  await command(page,'paste-style');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[1].style)).toEqual({margin_left:0});
  await editor(page).locator('#item').selectOption('0');
  await command(page,'reset-style');
  await expect(tile).toHaveCSS('margin-left','10px');
  expect(await local()).toBeUndefined();
  await scope(page,'global');
  await command(page,'reset-style');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width','18px');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[1].style)).toEqual({margin_left:0});
});

test('Group names can follow the card or override either global visibility setting', async ({page}) => {
  const caps = card(page).locator('[data-group]');
  const first = card(page).locator('[data-group="1"]');
  await tab(page,'layout');
  await expect(field(page,'show_group_titles')).toBeChecked();
  await field(page,'show_group_titles').uncheck();
  await expect(caps).toHaveCount(0);
  await expect(control(page,'1:0')).toBeVisible();
  await tab(page,'group');
  await field(page,'group.show_title').selectOption('true');
  await expect(caps).toHaveCount(1);
  await expect(first).toContainText('Stuen');
  await field(page,'group.show_title').selectOption('false');
  await tab(page,'layout');
  await field(page,'show_group_titles').check();
  await expect(caps).toHaveCount(5);
  await expect(first).toHaveCount(0);
  await tab(page,'group');
  await field(page,'group.show_title').selectOption('');
  await expect(first).toContainText('Stuen');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].show_title)).toBeUndefined();
});

test('A saved group can be renamed, hidden and restored after reloading the editor', async ({page}) => {
  const picker = editor(page).locator('#group');
  const name = field(page,'group.title');
  const title = card(page).locator('[data-group="1"]');
  await tab(page,'group');
  await name.fill('Musik & <b>film</b>');
  await expect(title).toHaveText('Musik & <b>film</b>');
  await expect(title.locator('b')).toHaveCount(0);
  await field(page,'group.show_title').selectOption('false');
  await expect(title).toHaveCount(0);
  await expect(control(page,'1:0')).toBeVisible();
  await page.reload();
  await page.locator('#edit').click();
  await picker.selectOption('2');
  await tab(page,'group');
  await picker.selectOption('1');
  await expect(picker.locator('option:checked')).toHaveText('Musik & <b>film</b>');
  await expect(name).toHaveValue('Musik & <b>film</b>');
  await expect(field(page,'group.show_title')).toHaveValue('false');
  await name.fill('Musikrum');
  await expect(title).toHaveCount(0);
  await field(page,'group.show_title').selectOption('true');
  await expect(title).toHaveText('Musikrum');
  await command(page,'duplicate-group');
  await expect(name).toBeFocused();
  await name.fill('Musikrum 2');
  await expect(title).toHaveText('Musikrum');
  await expect(card(page).locator('[data-group="2"]')).toHaveText('Musikrum 2');
});

test('Group styles inherit only global defaults and preserve button overrides on reset', async ({page}) => {
  const first = control(page,'1:0'), peer = control(page,'1:1'), other = control(page,'2:0');
  const groupStyle = () => card(page).evaluate(c=>c.cfg.groups[1].style);
  await tab(page,'style');
  await scope(page,'global');
  await field(page,'style.margin_top').fill('7');
  await field(page,'style.name_size').fill('15');
  await scope(page,'item');
  await field(page,'style.name_size').fill('19');
  await scope(page,'group');
  await expect(field(page,'style.name_size')).toHaveValue('15');
  await field(page,'style.name_size').fill('16');
  await field(page,'style.margin_top').fill('0');
  await field(page,'style.icon_color').fill('#335577');
  expect(await groupStyle()).toEqual({name_size:16,margin_top:0,icon_color:'#335577'});
  await expect(first.locator('.name')).toHaveCSS('font-size','19px');
  await expect(peer.locator('.name')).toHaveCSS('font-size','16px');
  await expect(other.locator('.name')).toHaveCSS('font-size','15px');
  await expect(first.locator('.icon')).toHaveCSS('color','rgb(51, 85, 119)');
  await editor(page).locator('#group').selectOption('2');
  await expect(editor(page).locator('[data-scope=group]')).toHaveAttribute('aria-pressed','true');
  await expect(field(page,'style.margin_top')).toHaveValue('7');
  await field(page,'style.name_size').fill('21');
  await editor(page).locator('#group').selectOption('1');
  await expect(field(page,'style.margin_top')).toHaveValue('0');
  await command(page,'reset-margin_top');
  await expect(field(page,'style.margin_top')).toHaveValue('7');
  await scope(page,'global');
  await field(page,'style.name_size').fill('14');
  await scope(page,'group');
  await command(page,'reset-style');
  expect(await groupStyle()).toBeUndefined();
  await expect(first.locator('.name')).toHaveCSS('font-size','19px');
  await expect(peer.locator('.name')).toHaveCSS('font-size','14px');
  await expect(other.locator('.name')).toHaveCSS('font-size','21px');
  await scope(page,'item');
  await command(page,'reset-name_size');
  await expect(first.locator('.name')).toHaveCSS('font-size','14px');
});

test('Empty groups can be styled before adding their first button', async ({page}) => {
  await command(page,'add-group');
  await expect(field(page,'group.title')).toBeFocused();
  await field(page,'group.title').fill('Atelier');
  await command(page,'group-style');
  await expect(editor(page).locator('[data-scope=group]')).toHaveAttribute('aria-pressed','true');
  await field(page,'style.icon_size').fill('28');
  await command(page,'add-item');
  await field(page,'name').fill('Pensler');
  const added = card(page).locator('.control').filter({hasText:'Pensler'});
  await expect(added.locator('.icon ha-icon')).toHaveCSS('width','28px');
  await tab(page,'style');
  await expect(field(page,'style.icon_size')).toHaveValue('28');
  await field(page,'style.icon_size').fill('23');
  await command(page,'reset-icon_size');
  await expect(field(page,'style.icon_size')).toHaveValue('28');
  await expect(control(page,'1:0').locator('.icon ha-icon')).toHaveCSS('width','18px');
});

test('Group spacing accepts zero, keeps per-group overrides, and returns to automatic spacing', async ({page}) => {
  const gap = field(page,'group_gap'), after = field(page,'group.gap_after');
  const config = () => card(page).evaluate(c=>[c.cfg.group_gap,c.cfg.groups[1].gap_after,c.cfg.groups[2].gap_after]);
  const spacing = () => card(page).evaluate(c=>{
    const [left,right] = [...c.shadowRoot.querySelector('.pair').children].map(el=>el.getBoundingClientRect());
    return right.left - left.right;
  });
  const automatic = await spacing();
  await tab(page,'layout');
  await expect(gap).toHaveAttribute('placeholder','Auto');
  await gap.fill('18');
  expect(await spacing()).toBe(18);
  await tab(page,'group');
  await expect(after).toHaveAttribute('placeholder','18');
  await after.fill('0');
  expect(await config()).toEqual([18,0,undefined]);
  expect(await spacing()).toBe(0);
  await editor(page).locator('#group').selectOption('2');
  await expect(after).toHaveValue('');
  await after.fill('12');
  await editor(page).locator('#group').selectOption('1');
  await expect(after).toHaveValue('0');
  await command(page,'clear-group.gap_after');
  expect(await config()).toEqual([18,undefined,12]);
  expect(await spacing()).toBe(18);
  await tab(page,'layout');
  await gap.fill('0');
  expect(await config()).toEqual([0,undefined,12]);
  await command(page,'clear-group_gap');
  expect(await config()).toEqual([undefined,undefined,12]);
  expect(await spacing()).toBe(automatic);
});

test('Card margins start at zero and the optional card title can be enabled or hidden', async ({page}) => {
  const main = card(page).locator('main');
  const title = card(page).locator('header');
  await tab(page,'layout');
  await expect(title).toHaveCount(0);
  await expect(field(page,'show_title')).not.toBeChecked();
  await field(page,'show_title').check();
  await field(page,'title').fill('Hjem');
  await expect(title).toContainText('Hjem');
  await field(page,'show_title').uncheck();
  await expect(title).toHaveCount(0);
  await expect(main).toHaveCSS('padding','0px');
  for (const [side,value] of Object.entries({top:2,right:3,bottom:4,left:5})) {
    await expect(field(page,'card_margin.' + side)).toHaveValue('0');
    await field(page,'card_margin.' + side).fill(String(value));
  }
  await expect(main).toHaveCSS('padding','2px 3px 4px 5px');
  await command(page,'clear-margins');
  await expect(main).toHaveCSS('padding','0px');
  expect(await card(page).evaluate(c=>c.cfg.card_margin)).toBeUndefined();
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
  for (const id of ['item','group','style','actions','layout']) {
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
