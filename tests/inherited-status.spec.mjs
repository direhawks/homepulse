import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const button=(page,id='1:0')=>page.locator(`homepulse-card [data-item="${id}"]`);
const field=(page,name)=>page.locator(`homepulse-card-editor [name="${name}"]`);
const reset=(page,name)=>page.locator(`homepulse-card-editor [data-cmd="reset-${name}"]`);

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
});

test('Power, printer stage, countdown and inline player count keep the colour of the source',async({page})=>{
  await page.locator('homepulse-card').evaluate(card=>{
    const config=structuredClone(card.cfg);
    config.style={secondary_entity_color:'#81caff',secondary2_entity_color:'#99dfb5'};
    config.groups[0].items[2].style={state_colors:[{state:'on',label:'Online · {value}',text:'#ffbb33'}]};
    const game=config.groups[0].items[2];
    card.setConfig(config);
    card.hass={...card.hass,states:{...card.hass.states,[game.entity]:{state:'ON'},[game.secondary_entity]:{state:'3'}}};
  });
  const first='rgb(129, 202, 255)', second='rgb(153, 223, 181)';
  const game=button(page,'0:2').locator('.state');
  await expect(game).toHaveText('Online · Til (3)');
  await expect(game).toHaveCSS('color','rgb(255, 187, 51)');
  await expect(game.locator('span')).toHaveCSS('color',first);
  await expect(button(page,'5:0').locator('.state')).toHaveCSS('color',first);
  await page.locator('#run').click();
  await page.locator('#printer').selectOption('printing');
  const printer=button(page,'5:3').locator('.state');
  await expect(printer).toHaveCSS('color',second);
  await page.locator('#printer').selectOption('paused');
  await expect(printer).toHaveText('På pause');
  await expect(printer).toHaveCSS('color',first);
});

test('Style copy and reset transfer explicit visibility without freezing global choices',async({page})=>{
  const command=cmd=>page.locator(`homepulse-card-editor [data-cmd="${cmd}"]`).click();
  await openPanel(page,'global','visibility');
  await field(page,'show_primary').uncheck();
  await openPanel(page,'group','visibility',1);
  await field(page,'show_secondary2').uncheck();
  await openPanel(page,'group','copy',1);
  await command('copy-style');
  await openPanel(page,'item','copy',2,0);
  await command('paste-style');
  await openPanel(page,'global','visibility');
  await field(page,'show_primary').check();
  await openPanel(page,'item','visibility',2,0);
  await expect(field(page,'show_primary')).toBeChecked();
  await expect(reset(page,'show_primary')).toBeDisabled();
  await expect(field(page,'show_secondary2')).not.toBeChecked();
  await openPanel(page,'item','copy',2,0);
  await command('reset-style');
  await openPanel(page,'item','visibility',2,0);
  await expect(field(page,'show_secondary2')).toBeChecked();
  await expect(reset(page,'show_secondary2')).toBeDisabled();
});

test('A group can show a globally hidden status and an item can reset to that group',async({page})=>{
  const primary=field(page,'show_primary');
  const state=id=>button(page,id).locator('.state');
  await openPanel(page,'global','visibility');
  await primary.uncheck();
  await expect(state('1:0')).toBeHidden();
  await openPanel(page,'group','visibility');
  await expect(primary).not.toBeChecked();
  await expect(reset(page,'show_primary')).toBeDisabled();
  await primary.check();
  await openPanel(page,'item','item');
  await primary.uncheck();
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.show_primary).toBe(false);
  expect(config.groups[1].show_primary).toBe(true);
  expect(config.groups[1].items[0].show_primary).toBe(false);
  expect(config.groups[1].items[1]).not.toHaveProperty('show_primary');
  expect(config.groups[2]).not.toHaveProperty('show_primary');
  await page.locator('#apply').click();
  await page.reload();
  await expect(state('1:0')).toBeHidden();
  await expect(state('1:1')).toBeVisible();
  await expect(state('2:0')).toBeHidden();
  await page.locator('#edit').click();
  for (const scope of ['item','group','global']) {
    await openPanel(page,scope,'visibility');
    await reset(page,'show_primary').click();
    await expect(reset(page,'show_primary')).toBeDisabled();
    await expect(state('1:0')).toBeVisible({visible:scope!=='group'});
  }
});

test('Secondary colours follow their own sensor across visibility changes and reload',async({page})=>{
  const tile=button(page);
  const room=tile.getByText('Rum · 21,5 °C',{exact:true});
  const humidity=tile.getByText('Fugt · 46 %',{exact:true});
  await openPanel(page,'item','extra');
  for (const [prefix,entity,name] of [['secondary','temperature','Rum'],['secondary2','humidity','Fugt']]) {
    await field(page,prefix+'_entity').fill('sensor.demo_'+entity);
    await field(page,prefix+'_name').fill(name);
  }
  await openPanel(page,'global','colors');
  await field(page,'style.secondary_entity_color').fill('#112233');
  await field(page,'style.secondary2_entity_color').fill('#445566');
  await expect(room).toHaveCSS('color','rgb(17, 34, 51)');
  await openPanel(page,'group','colors');
  await field(page,'style.secondary2_entity_color').fill('#778899');
  await openPanel(page,'item','colors');
  await expect(field(page,'style.secondary2_entity_color')).toHaveValue('#778899');
  await field(page,'style.secondary2_entity_color').fill('#abcdef');
  await openPanel(page,'global','visibility');
  await field(page,'show_secondary').uncheck();
  await openPanel(page,'group','visibility');
  await field(page,'show_secondary2').uncheck();
  await expect(tile.locator('.extra')).toBeHidden();
  await openPanel(page,'item','extra');
  await field(page,'show_secondary2').check();
  await page.reload();
  await expect(room).toBeHidden();
  await expect(humidity).toHaveCSS('color','rgb(171, 205, 239)');
  await page.locator('#edit').click();
  await openPanel(page,'item','colors');
  await reset(page,'secondary2_entity_color').click();
  await expect(humidity).toHaveCSS('color','rgb(119, 136, 153)');
  await openPanel(page,'group','colors');
  await reset(page,'secondary2_entity_color').click();
  await expect(humidity).toHaveCSS('color','rgb(68, 85, 102)');
  await openPanel(page,'group','visibility');
  await field(page,'show_secondary').check();
  await expect(room).toHaveCSS('color','rgb(17, 34, 51)');
  await expect(humidity).toHaveCSS('color','rgb(68, 85, 102)');
});
