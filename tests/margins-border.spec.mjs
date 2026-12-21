import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openPanel} from './tree.mjs';

const card = page => page.locator('homepulse-card');
const field = (page,name) => page.locator(`homepulse-card-editor [name="${name}"]`);
const command = (page,cmd) => page.locator(`homepulse-card-editor [data-cmd="${cmd}"]`);
const transparent = 'rgba(0, 0, 0, 0)';

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
});

test('Inner sliders and number inputs update the live card, survive YAML and reset independently',async({page})=>{
  const slider = side => page.locator(`homepulse-card-editor [data-scale="card_margin.${side}"]`);
  const main = card(page).locator('main');
  await openPanel(page,'global','card');
  await field(page,'appearance.margin_bottom').fill('13');
  for (const [side,value] of Object.entries({top:3,right:4,bottom:5,left:6})) {
    await expect(slider(side)).toHaveValue('0');
    await slider(side).press('End');
    await expect(field(page,'card_margin.'+side)).toHaveValue('64');
    await field(page,'card_margin.'+side).fill(String(value));
    await expect(slider(side)).toHaveValue(String(value));
  }
  await expect(main).toHaveCSS('padding','3px 4px 5px 6px');
  await page.locator('#config').click();
  await page.locator('#apply').click();
  await page.reload();
  await page.locator('#edit').click();
  await openPanel(page,'global','space');
  await expect(slider('bottom')).toHaveAccessibleName('Indvendig · Bund');
  await slider('bottom').press('ArrowRight');
  await expect(main).toHaveCSS('padding-bottom','6px');
  await command(page,'reset-card_margin.bottom').click();
  await expect(slider('bottom')).toHaveValue('0');
  await expect(command(page,'reset-card_margin.bottom')).toBeDisabled();
  expect(await card(page).evaluate(el=>el.cfg.card_margin)).toEqual({top:3,right:4,left:6});
  await command(page,'clear-margins').click();
  await expect(main).toHaveCSS('padding','0px');
  await expect(card(page)).toHaveCSS('padding-bottom','13px');
  await openPanel(page,'group','space');
  await expect(slider('bottom')).toHaveCount(0);
});

test('Card border and shadow are independent of transparent buttons and inherited light borders',async({page})=>{
  const surface = card(page).locator('ha-card');
  const tile = id => card(page).locator(`[data-item="${id}"]`).locator('..');
  const toggle = field(page,'show_border');
  await openPanel(page,'global','surface');
  await field(page,'background_opacity').fill('0');
  await field(page,'show_card_border').uncheck();
  await expect(surface).toHaveCSS('border-top-color',transparent);
  await expect(surface).toHaveCSS('box-shadow','none');
  await expect(tile('0:0')).not.toHaveCSS('border-top-color',transparent);
  await openPanel(page,'global','background');
  await expect(toggle).toHaveAccessibleName('Vis kantlinje');
  await field(page,'style.background_opacity').fill('0');
  await toggle.uncheck();
  await expect(tile('0:0')).toHaveCSS('border-top-color',transparent);
  await expect(tile('1:0')).toHaveCSS('border-top-color',transparent);
  await expect(tile('1:0')).toHaveCSS('border-top-width','1px');
  await openPanel(page,'group','background');
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(tile('1:0')).not.toHaveCSS('border-top-color',transparent);
  await openPanel(page,'item','background');
  await toggle.uncheck();
  await openPanel(page,'global','surface');
  await command(page,'clear-background').click();
  await expect(surface).not.toHaveCSS('border-top-color',transparent);
  await expect(surface).not.toHaveCSS('box-shadow','none');
  await expect(tile('1:0')).toHaveCSS('border-top-color',transparent);
  await expect(tile('1:1')).not.toHaveCSS('border-top-color',transparent);
  await openPanel(page,'item','background');
  await command(page,'reset-show_border').click();
  await expect(toggle).toBeChecked();
  await openPanel(page,'group','background');
  await command(page,'reset-background').click();
  await expect(toggle).not.toBeChecked();
  await expect(tile('1:0')).toHaveCSS('border-top-color',transparent);
  expect(await card(page).evaluate(el=>el.cfg.groups[1].items[0])).not.toHaveProperty('show_border');
});

test('A standalone volume control can shed its border in both themes and show its own border separately',async({page})=>{
  const surface = card(page).locator('ha-card');
  const tile = card(page).locator('.tile');
  for (const theme of ['dark','light']) {
    await card(page).evaluate((el,theme)=>el.setConfig({theme,show_card_border:false,show_border:false,
      groups:[{items:[{kind:'volume',entity:'media_player.demo_speaker'}]}]}),theme);
    await expect(surface).toHaveCSS('border-top-color',transparent);
    await expect(tile).toHaveCSS('border-top-color',transparent);
    await card(page).evaluate(el=>el.setConfig({...el.cfg,show_border:true}));
    await expect(surface).toHaveCSS('border-top-color',transparent);
    await expect(tile).not.toHaveCSS('border-top-color',transparent);
  }
});

test('Clocks inherit border visibility while keyboard users can still see the focused light and slider',async({page})=>{
  await page.locator('#run').click();
  await card(page).evaluate(el=>el.setConfig({...el.cfg,show_border:false,groups:[
    {items:[{kind:'clock'},{kind:'clock',show_border:true}]},el.cfg.groups[1]
  ]}));
  const clocks = card(page).locator('.tile[data-kind="clock"]');
  await expect(clocks.first()).toHaveCSS('border-top-color',transparent);
  await expect(clocks.nth(1)).not.toHaveCSS('border-top-color',transparent);
  await card(page).locator('[data-group="1"]').focus();
  for (const selector of ['[data-item="1:0"]','[data-light="1:0"]']) {
    const control = card(page).locator(selector);
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
    await expect(control).not.toHaveCSS('outline-style','none');
    await expect(control.locator('..')).toHaveCSS('border-top-color',transparent);
  }
});
