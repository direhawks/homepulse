import { expect, test } from '@playwright/test';
import { openPanel, toTree } from './tree.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const demo = pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const editor = page => page.locator('homepulse-card-editor');
const card = page => page.locator('homepulse-card');
const field = (page, name) => editor(page).locator(`[name="${name}"]`);
const control = (page, key) => card(page).locator(`button[data-item="${key}"]`);
const go = (page, action) => editor(page).locator(`[data-go="${action}"]`).click();
const part = (page, key) => editor(page).locator(`[data-go="slice"][data-part="${key}"]`).click();
async function nextPanel(page, key) {
  await go(page, 'prev');
  await part(page, key);
}
const command = (page, id) => editor(page).locator(`[data-cmd="${id}"]`).click();
async function fillStyle(page, values) {
  for (const [k,v] of Object.entries(values)) await field(page, 'style.' + k).fill(String(v));
}

test.beforeEach(async ({ page }) => {
  await page.goto(demo);
  await page.locator('#edit').click();
  await expect(editor(page)).toBeVisible();
});

test('New and reattached HA editors start collapsed even with hidden group headings', async ({page}) => {
  const result = await card(page).evaluate(c => {
    const config = structuredClone(c.cfg);
    config.show_group_titles = false;
    for (const group of config.groups) group.show_title = false;
    const editor = c.constructor.getConfigElement();
    let changes = 0;
    editor.addEventListener('config-changed', () => changes++);
    editor.hass = c.hass;
    editor.setConfig(config);
    document.body.append(editor);
    const root = editor.shadowRoot;
    const closed = () => root.querySelectorAll('[data-go="fold"][aria-expanded="false"]').length;
    const initial = closed();
    root.querySelector('[data-go="fold"]').click();
    editor.setConfig(structuredClone(config));
    editor.hass = {...c.hass};
    const open = root.querySelector('[data-go="fold"][aria-expanded="true"]')?.dataset.g;
    editor.remove();
    document.body.append(editor);
    const reopened = closed();
    editor.remove();
    return {initial,open,reopened,changes};
  });
  const count = await card(page).evaluate(c => c.cfg.groups.length);
  expect(result).toEqual({initial:count,open:'0',reopened:count,changes:0});
});

test('Returning to edit starts at the collapsed tree and preserves saved changes', async ({page}) => {
  const root = editor(page);
  const count = await card(page).evaluate(c => c.cfg.groups.length);
  const collapsed = async () => {
    await expect(root.locator('[data-go="fold"][aria-expanded="false"]')).toHaveCount(count);
    await expect(root.locator('[data-go="item"], [data-cmd="add-item"]')).toHaveCount(0);
    await expect(card(page).locator('.tile.selected')).toHaveCount(0);
    await expect(control(page,'1:0')).toBeVisible();
  };
  await collapsed();
  await openPanel(page,'item','item');
  await field(page,'name').fill('Nyt lys');
  await page.locator('#run').click();
  await page.locator('#edit').click();
  await collapsed();
  await root.locator('[data-go="fold"][data-g="1"]').click();
  await expect(root.locator('[data-go="item"][data-g="1"]').first()).toHaveText('Nyt lys');
  await page.reload();
  await page.locator('#edit').click();
  await collapsed();
  await expect(control(page,'1:0')).toContainText('Nyt lys');
});

test('Tree folders separate group settings from their buttons and preserve the selected branch', async ({page}) => {
  const root = editor(page);
  const group = root.locator('[data-go="fold"][data-g="2"]');
  const child = root.locator('[data-go="item"][data-g="2"][data-i="0"]');
  const before = await card(page).evaluate(c => c.cfg);
  await expect(root.locator('[data-go="fold"]')).toHaveCount(before.groups.length);
  await expect(group).toHaveAttribute('aria-expanded','false');
  await expect(child).toBeHidden();
  await group.press('Enter');
  await expect(group).toHaveAttribute('aria-expanded','true');
  await expect(child).toHaveText('Bord');
  await child.click();
  await expect(root.locator('.identity')).toContainText('Værelse');
  await expect(root.locator('.identity')).toContainText('Bord');
  await expect(root.locator('[data-part="layout"]')).toHaveCount(0);
  await part(page,'item');
  await expect(field(page,'entity')).toHaveValue('light.demo_desk');
  await toTree(page);
  await expect(group).toHaveAttribute('aria-expanded','true');
  await root.locator('[data-go="group"][data-g="2"]').click();
  await expect(root.locator('[data-part="actions"]')).toHaveCount(0);
  await part(page,'group');
  await expect(field(page,'group.title')).toHaveValue('Værelse');
  await expect(field(page,'entity')).toHaveCount(0);
  expect(await card(page).evaluate(c => c.cfg)).toEqual(before);
});

test('Two labeled sensors update the chosen light only and names remain plain text', async ({page}) => {
  await openPanel(page, 'item', 'item');
  await expect(field(page, 'name')).toHaveValue('Køkken');
  const name = 'A & B <strong>LED</strong>';
  await field(page, 'name').fill(name);
  await nextPanel(page, 'extra');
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
  await openPanel(page,'item','extra',1,1);
  await expect(field(page, 'secondary_entity')).toHaveValue('');
  await openPanel(page,'item','extra');
  await expect(field(page, 'secondary2_name')).toHaveValue('Fugt');
  await field(page, 'secondary_entity').fill('');
  await expect(first).not.toContainText('Rum ·');
  await expect(first).toContainText('Fugt · 46 %');
});

test('Per-button typography, icon, colors, spacing and four margins render independently', async ({page}) => {
  await openPanel(page,'item','extra');
  await field(page, 'secondary_entity').fill('sensor.demo_temperature');
  const first = control(page, '1:0');
  const peer = control(page, '1:1');
  const box = card(page).locator('.box').filter({ has:page.locator('[data-item="1:0"]') });
  const tile = box.locator('.tile');
  await nextPanel(page, 'sizes');
  await fillStyle(page,{name_size:18, secondary_size:15, icon_size:29});
  await nextPanel(page, 'space');
  await fillStyle(page,{gap:7, radius:14, padding:9, min_height:89,
    margin_top:2, margin_right:4, margin_bottom:6, margin_left:8});
  await nextPanel(page,'colors');
  await fillStyle(page,{name_color:'#112233', secondary_color:'#334455', icon_color:'#aabbcc'});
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
  await nextPanel(page,'sizes');
  await expect(editor(page).locator('[data-scale="style.icon_size"]')).toHaveValue('29');
  await nextPanel(page,'copy');
  await command(page, 'copy-style');
  await openPanel(page,'item','copy',1,1);
  await command(page, 'paste-style');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width', '29px');
  await expect(peer.locator('.name')).toHaveText('Bord');
  await command(page, 'reset-style');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width', '18px');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width', '29px');
});

test('Large text and icons follow the sliders, number inputs and inherited sizes through YAML', async ({page}) => {
  await page.locator('#config').click();
  await page.locator('#code').fill(`type: custom:homepulse-card
groups:
  - title: Lys
    layout: lights
    items: [{kind: light, entity: light.demo_kitchen, name: Spot}]`);
  await page.locator('#apply').click();
  await page.locator('#viewport-mode').selectOption('wide');
  await page.locator('#edit').click();
  const lamp = control(page,'0:0');
  const check = async (name,secondary,icon) => {
    await expect(lamp.locator('.name')).toHaveCSS('font-size',name+'px');
    await expect(lamp.locator('.state')).toHaveCSS('font-size',secondary+'px');
    await expect(lamp.locator('.icon ha-icon')).toHaveCSS('width',icon+'px');
  };
  for (const [scope,name,secondary,icon] of [['global',48,42,128],['group',80,72,256],['item',160,160,512]]) {
    await openPanel(page,scope,'sizes',0);
    for (const [key,value] of Object.entries({name_size:name,secondary_size:secondary,icon_size:icon})) {
      const input = field(page,'style.'+key);
      const slider = editor(page).locator(`[data-scale="style.${key}"]`);
      if (scope === 'item') await slider.press('End');
      else await input.fill(String(value));
      await expect(input).toHaveValue(String(value));
      await expect(slider).toHaveValue(String(value));
    }
    await check(name,secondary,icon);
  }
  await page.locator('#config').click();
  await page.locator('#apply').click();
  await page.reload();
  await page.locator('#viewport-mode').selectOption('wide');
  await check(160,160,512);
  await page.locator('#edit').click();
  await openPanel(page,'item','sizes',0);
  await command(page,'reset-icon_size');
  await check(160,160,256);
  await openPanel(page,'group','sizes',0);
  await command(page,'reset-icon_size');
  await check(160,160,128);
});

test('Global settings stay live except for individual overrides, including zero and reset', async ({page}) => {
  const first = control(page,'1:0'), peer = control(page,'1:1');
  const local = () => card(page).evaluate(c => c.cfg.groups[1].items[0].style);
  const tile = card(page).locator('.tile').filter({ has:page.locator('[data-item="1:0"]') });
  const sizes={name_size:16, secondary_size:14, icon_size:24}, colors={icon_color:'#aabbcc'};
  const space={padding:7, radius:12, min_height:62, gap:3, margin_left:7, margin_top:6};
  await openPanel(page,'global','sizes');
  await fillStyle(page,sizes);
  await nextPanel(page,'colors');
  await fillStyle(page,colors);
  await nextPanel(page,'space');
  await fillStyle(page,space);
  // The selected scope must stay visible after focus moves to an input.
  await expect(editor(page).locator('[data-go="prev"]')).toBeVisible();
  await expect(editor(page).locator('[data-go="prev"]')).toContainText('Hele kortet');
  expect(await card(page).evaluate(c=>c.cfg.style)).toEqual({...sizes,...colors,...space});
  expect(await local()).toBeUndefined();
  await expect(first.locator('.name')).toHaveCSS('font-size','16px');
  await expect(control(page,'5:0').locator('.state')).toHaveCSS('font-size','14px');
  await openPanel(page,'item','colors');
  await expect(field(page,'style.icon_color')).toHaveValue('#aabbcc');
  await nextPanel(page,'space');
  await expect(field(page,'style.margin_left')).toHaveValue('7');
  await field(page,'style.margin_left').fill('0');
  await nextPanel(page,'sizes');
  await expect(editor(page).locator('[data-cmd="reset-name_size"]')).toBeDisabled();
  await field(page,'style.icon_size').fill('28');
  expect(await local()).toEqual({margin_left:0,icon_size:28});
  await openPanel(page,'global','space');
  await field(page,'style.margin_left').fill('10');
  await nextPanel(page,'sizes');
  await field(page,'style.icon_size').fill('22');
  await field(page,'style.name_size').fill('18');
  await expect(first.locator('.name')).toHaveCSS('font-size','18px');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width','28px');
  await expect(peer.locator('.icon ha-icon')).toHaveCSS('width','22px');
  await expect(tile).toHaveCSS('margin-left','0px');
  await expect(tile).toHaveCSS('margin-top','6px');
  await openPanel(page,'item','sizes');
  await command(page,'reset-icon_size');
  await expect(field(page,'style.icon_size')).toHaveValue('22');
  expect(await local()).toEqual({margin_left:0});
  await nextPanel(page,'copy');
  await command(page,'copy-style');
  await openPanel(page,'item','copy',1,1);
  await command(page,'paste-style');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[1].style)).toEqual({margin_left:0});
  await openPanel(page,'item','copy');
  await command(page,'reset-style');
  await expect(tile).toHaveCSS('margin-left','10px');
  expect(await local()).toBeUndefined();
  await openPanel(page,'global','copy');
  await command(page,'reset-style');
  await expect(first.locator('.icon ha-icon')).toHaveCSS('width','18px');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[1].style)).toEqual({margin_left:0});
});

test('Group names can follow the card or override either global visibility setting', async ({page}) => {
  const caps = card(page).locator('[data-group]');
  const first = card(page).locator('[data-group="1"]');
  await openPanel(page,'global','card');
  await expect(field(page,'show_group_titles')).toBeChecked();
  await field(page,'show_group_titles').uncheck();
  await expect(caps).toHaveCount(0);
  await expect(control(page,'1:0')).toBeVisible();
  await openPanel(page,'group','group');
  await field(page,'group.show_title').selectOption('true');
  await expect(caps).toHaveCount(1);
  await expect(first).toContainText('Stuen');
  await field(page,'group.show_title').selectOption('false');
  await openPanel(page,'global','card');
  await field(page,'show_group_titles').check();
  await expect(caps).toHaveCount(5);
  await expect(first).toHaveCount(0);
  await openPanel(page,'group','group');
  await field(page,'group.show_title').selectOption('');
  await expect(first).toContainText('Stuen');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].show_title)).toBeUndefined();
});

test('A saved group can be renamed, hidden and restored after reloading the editor', async ({page}) => {
  const picker = editor(page).locator('[data-go="fold"][data-g="1"]');
  const name = field(page,'group.title');
  const title = card(page).locator('[data-group="1"]');
  await openPanel(page,'group','group');
  await name.fill('Musik & <b>film</b>');
  await expect(title).toHaveText('Musik & <b>film</b>');
  await expect(title.locator('b')).toHaveCount(0);
  await field(page,'group.show_title').selectOption('false');
  await expect(title).toHaveCount(0);
  await expect(control(page,'1:0')).toBeVisible();
  await page.reload();
  await page.locator('#edit').click();
  await openPanel(page,'group','group',2);
  await expect(name).toHaveValue('Værelse');
  await toTree(page);
  await expect(picker).toContainText('Musik & <b>film</b>');
  await expect(picker.locator('b')).toHaveCount(0);
  await openPanel(page,'group','group');
  await expect(name).toHaveValue('Musik & <b>film</b>');
  await expect(field(page,'group.show_title')).toHaveValue('false');
  await name.fill('Musikrum');
  await expect(title).toHaveCount(0);
  await field(page,'group.show_title').selectOption('true');
  await expect(title).toHaveText('Musikrum');
  await nextPanel(page,'order');
  await command(page,'duplicate-group');
  await expect(name).toBeFocused();
  await name.fill('Musikrum 2');
  await expect(title).toHaveText('Musikrum');
  await expect(card(page).locator('[data-group="2"]')).toHaveText('Musikrum 2');
});

test('Group styles inherit only global defaults and preserve button overrides on reset', async ({page}) => {
  const first = control(page,'1:0'), peer = control(page,'1:1'), other = control(page,'2:0');
  const groupStyle = () => card(page).evaluate(c=>c.cfg.groups[1].style);
  await openPanel(page,'global','space');
  await field(page,'style.margin_top').fill('7');
  await nextPanel(page,'sizes');
  await field(page,'style.name_size').fill('15');
  await openPanel(page,'item','sizes');
  await field(page,'style.name_size').fill('19');
  await openPanel(page,'group','sizes');
  await expect(field(page,'style.name_size')).toHaveValue('15');
  await field(page,'style.name_size').fill('16');
  await nextPanel(page,'space');
  await field(page,'style.margin_top').fill('0');
  await nextPanel(page,'colors');
  await field(page,'style.icon_color').fill('#335577');
  expect(await groupStyle()).toEqual({name_size:16,margin_top:0,icon_color:'#335577'});
  await expect(first.locator('.name')).toHaveCSS('font-size','19px');
  await expect(peer.locator('.name')).toHaveCSS('font-size','16px');
  await expect(other.locator('.name')).toHaveCSS('font-size','15px');
  await expect(first.locator('.icon')).toHaveCSS('color','rgb(51, 85, 119)');
  await openPanel(page,'group','space',2);
  await expect(editor(page).locator('[data-go="prev"]')).toContainText('Værelse');
  await expect(field(page,'style.margin_top')).toHaveValue('7');
  await nextPanel(page,'sizes');
  await field(page,'style.name_size').fill('21');
  await openPanel(page,'group','space');
  await expect(field(page,'style.margin_top')).toHaveValue('0');
  await command(page,'reset-margin_top');
  await expect(field(page,'style.margin_top')).toHaveValue('7');
  await openPanel(page,'global','sizes');
  await field(page,'style.name_size').fill('14');
  await openPanel(page,'group','copy');
  await command(page,'reset-style');
  expect(await groupStyle()).toBeUndefined();
  await expect(first.locator('.name')).toHaveCSS('font-size','19px');
  await expect(peer.locator('.name')).toHaveCSS('font-size','14px');
  await expect(other.locator('.name')).toHaveCSS('font-size','21px');
  await openPanel(page,'item','sizes');
  await command(page,'reset-name_size');
  await expect(first.locator('.name')).toHaveCSS('font-size','14px');
});

test('Both add actions stay distinct and readable on a narrow tree in either theme', async ({page}) => {
  await page.setViewportSize({width:320,height:750});
  const root=editor(page);
  await root.locator('[data-go="fold"][data-g="1"]').click();
  for (const theme of ['light','dark']) {
    await root.evaluate((el,theme)=>el.setConfig({...el.config,theme}),theme);
    const buttons=root.locator('[data-cmd="add-group"], [data-cmd="add-item"]');
    await expect(buttons).toHaveCount(2);
    const fills=new Set();
    for (const button of await buttons.all()) {
      await expect(button).toBeVisible();
      const measure=()=>button.evaluate(el=>{
        const {backgroundColor:fill,color}=getComputedStyle(el);
        const luminance=rgb=>{
          const [r,g,b]=rgb.match(/\d+/g).map(v=>v/255).map(v=>v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
          return 0.2126*r+0.7152*g+0.0722*b;
        };
        const a=luminance(fill), b=luminance(color);
        return {fill,contrast:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),
          iconMatches:getComputedStyle(el.querySelector('ha-icon')).color===color,
          fits:el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth};
      });
      for (const hover of [false,true]) {
        if (hover) await button.hover();
        else await page.mouse.move(0,0);
        const result=await measure();
        expect(result).toMatchObject({fits:true,iconMatches:true});
        expect(result.fill).toMatch(/^rgb\(/);
        expect(result.contrast).toBeGreaterThanOrEqual(4.5);
        if (!hover) fills.add(result.fill);
      }
    }
    expect(fills.size).toBe(1);
    expect(fills.has(await root.locator('.opened .folder').evaluate(el=>getComputedStyle(el).backgroundColor))).toBe(false);
  }
});

test('Empty groups can be styled before adding their first button', async ({page}) => {
  await command(page,'add-group');
  await expect(field(page,'group.title')).toBeFocused();
  await field(page,'group.title').fill('Atelier');
  await nextPanel(page,'sizes');
  await expect(editor(page).locator('[data-go="prev"]')).toContainText('Atelier');
  await field(page,'style.icon_size').fill('28');
  await toTree(page);
  const branch = editor(page).locator('[data-go="fold"]').filter({hasText:'Atelier'});
  if (await branch.getAttribute('aria-expanded') !== 'true') await branch.click();
  const g = await branch.getAttribute('data-g');
  await editor(page).locator(`[data-cmd="add-item"][data-g="${g}"]`).click();
  await field(page,'name').fill('Pensler');
  const added = card(page).locator('.control').filter({hasText:'Pensler'});
  await expect(added.locator('.icon ha-icon')).toHaveCSS('width','28px');
  await nextPanel(page,'sizes');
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
  await openPanel(page,'global','card');
  await expect(gap).toHaveAttribute('placeholder','Auto');
  await gap.fill('18');
  expect(await spacing()).toBe(18);
  await openPanel(page,'group','layout');
  await expect(after).toHaveAttribute('placeholder','18');
  await after.fill('0');
  expect(await config()).toEqual([18,0,undefined]);
  expect(await spacing()).toBe(0);
  await openPanel(page,'group','layout',2);
  await expect(after).toHaveValue('');
  await after.fill('12');
  await openPanel(page,'group','layout');
  await expect(after).toHaveValue('0');
  await command(page,'clear-group.gap_after');
  expect(await config()).toEqual([18,undefined,12]);
  expect(await spacing()).toBe(18);
  await openPanel(page,'global','card');
  await gap.fill('0');
  expect(await config()).toEqual([0,undefined,12]);
  await command(page,'clear-group_gap');
  expect(await config()).toEqual([undefined,undefined,12]);
  expect(await spacing()).toBe(automatic);
});

test('Four outer margins share values across panels, survive YAML and reset without changing inner spacing', async ({page}) => {
  const scale = key => editor(page).locator(`[data-scale="appearance.margin_${key}"]`);
  const number = key => field(page,'appearance.margin_'+key);
  const reset = key => command(page,'reset-appearance.margin_'+key);
  const saved = () => card(page).evaluate(el=>el.cfg.appearance);
  await openPanel(page,'global','card');
  const sides=['top','right','bottom','left'];
  for (const side of sides) {
    await expect(scale(side)).toHaveValue('0');
    await expect(number(side)).toHaveValue('0');
  }
  await field(page,'card_margin.bottom').fill('7');
  await scale('bottom').press('ArrowRight');
  await expect(number('bottom')).toHaveValue('1');
  for (const [i,side] of sides.entries()) {
    await number(side).fill(String(5+i));
    await expect(scale(side)).toHaveValue(String(5+i));
  }
  await expect(card(page)).toHaveCSS('padding','5px 6px 7px 8px');
  await scale('bottom').press('End');
  await expect(number('bottom')).toHaveValue('64');
  await page.locator('#config').click();
  await expect(page.locator('#code')).toHaveValue(/^  margin_bottom: 64$/m);
  await page.locator('#apply').click();
  await page.reload();
  await expect(card(page)).toHaveCSS('padding','5px 6px 64px 8px');
  await page.locator('#edit').click();
  await openPanel(page,'global','space');
  await expect(scale('bottom')).toHaveAccessibleName('Kort · Bund');
  await expect(number('bottom')).toHaveValue('64');
  await reset('bottom');
  expect(await saved()).toEqual({margin_top:5,margin_right:6,margin_left:8});
  await openPanel(page,'global','card');
  await field(page,'language').selectOption('en');
  await expect(scale('bottom')).toHaveAccessibleName('Card · Bottom');
  await expect(number('bottom')).toHaveValue('0');
  await number('top').fill('');
  await number('top').blur();
  await expect(scale('top')).toHaveValue('0');
  await reset('left');
  await reset('right');
  expect(await saved()).toBeUndefined();
  await expect(field(page,'card_margin.bottom')).toHaveValue('7');
});

test('Button margin sliders inherit on each side and never change the outer card margins',async({page})=>{
  const slider=editor(page).locator('[data-scale="style.margin_bottom"]');
  await openPanel(page,'global','space');
  await field(page,'appearance.margin_bottom').fill('19');
  await field(page,'style.margin_bottom').fill('6');
  await openPanel(page,'group','space');
  await expect(editor(page).locator('[data-scale^="appearance."]')).toHaveCount(0);
  await expect(slider).toHaveValue('6');
  await slider.press('ArrowRight');
  await openPanel(page,'item','space');
  await expect(slider).toHaveValue('7');
  await slider.press('Home');
  await expect(field(page,'style.margin_bottom')).toHaveValue('0');
  await expect(control(page,'1:0').locator('..')).toHaveCSS('margin-bottom','0px');
  await command(page,'reset-margin_bottom');
  await expect(slider).toHaveValue('7');
  await expect(control(page,'1:0').locator('..')).toHaveCSS('margin-bottom','7px');
  await expect(card(page)).toHaveCSS('padding-bottom','19px');
});

test('Card margins start at zero and the optional card title can be enabled or hidden', async ({page}) => {
  const main = card(page).locator('main');
  const title = card(page).locator('header');
  await openPanel(page,'global','card');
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

for (const [scope,panel,label] of [['item','move','Fjern knap'],['group','order','Fjern gruppe']]) {
  test(`The ${scope} menu ends with a removal shortcut that confirms only the selected ${scope}`, async ({page}) => {
    const root = editor(page);
    const groups = () => card(page).evaluate(c => c.cfg.groups);
    const before = await groups();
    const remove = root.locator(`[data-cmd="remove-${scope}"]`);
    await expect(remove).toHaveCount(0);
    await go(page,'global');
    await expect(remove).toHaveCount(0);
    await openPanel(page,scope,panel,2,1);
    await expect(remove).toBeVisible();
    await go(page,'prev');
    await expect(root.locator('button:visible').last()).toHaveAccessibleName(label);
    await expect(remove).toHaveClass(/danger/);
    await remove.click();
    await expect(root.locator('#status')).toContainText(scope==='item' ? before[2].items[1].name : before[2].title);
    await expect(root.locator('[data-cmd="cancel-remove"]')).toBeFocused();
    await command(page,'cancel-remove');
    await expect(remove).toBeFocused();
    expect(await groups()).toEqual(before);
    await remove.click();
    await command(page,'delete-'+scope);
    if (scope === 'item') before[2].items.splice(1,1);
    else before.splice(2,1);
    expect(await groups()).toEqual(before);
    await expect(root.locator('.tree')).toBeVisible();
  });
}

test('Duplicate, reorder and remove preserve the original and allow cancellation', async ({page}) => {
  const switches = card(page).locator('button[data-item]');
  const total = await switches.count();
  await openPanel(page,'item','move');
  await command(page, 'duplicate-item');
  await field(page, 'name').fill('Copy');
  await expect(switches).toHaveCount(total + 1);
  await expect(control(page, '1:0').locator('.name')).toHaveText('Køkken');
  await expect(control(page, '1:1').locator('.name')).toHaveText('Copy');
  await nextPanel(page,'move');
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
  await openPanel(page,'item','icon');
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
  await openPanel(page,'item','actions');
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

test('Popup editor keeps a valid path and independent gestures through reload', async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  await openPanel(page,'item','actions');
  await field(page,'tap_action.action').selectOption('popup');
  const path=field(page,'tap_action.url');
  await expect(field(page,'tap_action.width')).toHaveValue('80');
  await expect(field(page,'tap_action.height')).toHaveValue('90');
  await path.fill('/garden/panel?view=overview');
  await field(page,'tap_action.title').fill('Garden');
  await field(page,'tap_action.width').fill('76');
  await expect(editor(page).locator('[data-scale="tap_action.width"]')).toHaveValue('76');
  await editor(page).locator('[data-scale="tap_action.height"]').press('ArrowLeft');
  await expect(field(page,'tap_action.height')).toHaveValue('89');
  const section=editor(page).locator('section');
  expect(await section.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await path.fill('//invalid.test');
  await expect(editor(page).locator('#status')).toContainText('lokal sti');
  await editor(page).locator('[data-gesture="hold_action"]').click();
  await field(page,'hold_action.action').selectOption('navigate');
  await field(page,'hold_action.navigation_path').fill('/garden/full');
  await page.reload();
  const saved=await card(page).evaluate(el=>el.cfg.groups[1].items[0]);
  expect(saved.tap_action).toEqual({action:'popup',url:'/garden/panel?view=overview',title:'Garden',width:76,height:89});
  expect(saved.hold_action).toEqual({action:'navigate',navigation_path:'/garden/full'});
  await control(page,'1:0').click();
  const popup=card(page).locator('dialog.popup');
  await expect(popup).toHaveAccessibleName('Garden');
  await expect(popup).toContainText('/garden/panel?view=overview');
  await expect(popup.locator('iframe')).toHaveCount(0);
});

test('Button names inherit independently of state, keep their accessible text and reset to group settings',async({page})=>{
  const first=control(page,'1:0');
  const name=first.locator('.name');
  await openPanel(page,'global','visibility');
  await field(page,'show_name').uncheck();
  await expect(name).toBeHidden();
  await expect(first.locator('.state')).toBeVisible();
  await expect(first).toHaveAccessibleName(/^Stuen · Køkken,/);
  await openPanel(page,'group','visibility');
  await field(page,'show_name').check();
  await expect(name).toBeVisible();
  await openPanel(page,'item','item');
  await field(page,'show_name').uncheck();
  await field(page,'show_primary').uncheck();
  await expect(first.locator('.labels')).toBeHidden();
  await expect(first).toHaveAccessibleName('Stuen · Køkken');
  await expect(control(page,'1:1').locator('.name')).toBeVisible();
  await command(page,'reset-show_name');
  await expect(name).toBeVisible();
  await expect(first.locator('.state')).toBeHidden();
});

test('At phone widths the editor fits without horizontal scrolling on each panel', async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  for (const [scope,key] of [
    ['item','item'], ['item','icon'], ['item','extra'], ['item','move'], ['item','actions'],
    ['group','group'], ['group','layout'], ['group','order'], ['group','sizes'],
    ['global','card'], ['global','surface'], ['item','space'], ['item','slider'], ['item','background'],
    ['global','visibility'], ['group','colors'], ['item','visibility']
  ]) {
    await openPanel(page,scope,key);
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
  await openPanel(page,'global','card');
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
  await expect(field(page,'language').locator('option:checked')).toHaveText('English');
  await expect(control(page, '2:2').locator('.state')).toHaveText('Off');
  await field(page, 'theme').selectOption('light');
  await expect(surface).toHaveCSS('color-scheme', 'light');
  await go(page,'prev');
  await expect(editor(page).locator('[data-part="card"]')).toContainText('Card');
  await go(page,'home');
  await expect(editor(page).locator('[data-cmd="add-group"]')).toContainText('Group');
});

test('Picking a different button on mobile previews its actual name, style and icon',async({page})=>{
  await page.setViewportSize({width:390,height:850});
  await control(page,'1:3').click();
  await part(page,'item');
  await expect(field(page,'name')).toHaveValue('Sofa');
  await field(page,'name').fill('Læsehjørne');
  const preview=page.locator('#sample');
  await expect(preview.locator('.name')).toHaveText('Læsehjørne');
  await nextPanel(page,'icon');
  await editor(page).locator('summary').click();
  await editor(page).locator('[data-icon="mdi:lamp"]').click();
  await expect(preview.locator('.icon ha-icon')).toHaveAttribute('icon','mdi:lamp');
  await nextPanel(page,'sizes');
  await field(page,'style.icon_size').fill('34');
  await expect(preview.locator('.icon ha-icon')).toHaveCSS('width','34px');
  await page.locator('#run').click();
  await expect(preview).toBeHidden();
  await expect(control(page,'1:3')).toContainText('Læsehjørne');
});

test('Moving a button keeps its style and opens its destination without changing neighbouring buttons', async ({page}) => {
  await openPanel(page,'item','background',1,0);
  await field(page,'style.background_opacity').fill('24');
  const before = await card(page).evaluate(c=>c.cfg.groups);
  await nextPanel(page,'move');
  await editor(page).locator('#move').selectOption('2');
  await go(page,'prev');
  await expect(editor(page).locator('.identity')).toContainText('Værelse / Køkken');
  await go(page,'home');
  await expect(editor(page).locator('[data-go="fold"][data-g="2"]')).toHaveAttribute('aria-expanded','true');
  await editor(page).locator('[data-go="item"][data-g="2"]').last().click();
  await part(page,'background');
  await expect(field(page,'style.background_opacity')).toHaveValue('24');
  before[2].items.push(before[1].items.shift());
  expect(await card(page).evaluate(c=>c.cfg.groups)).toEqual(before);
});
