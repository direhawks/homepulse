import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const card=page=>page.locator('homepulse-card');
const tile=page=>card(page).locator('[data-item="1:0"]');
const editor=page=>page.locator('homepulse-card-editor');
const field=(page,name)=>editor(page).locator(`[name="${name}"]`);
const reading=(page,index)=>tile(page).locator('.extra div').nth(index);
const row=(panel,key)=>panel.locator(`[data-rule="${key}"] [data-channel="text"]`);

async function setup(page,first,second){
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
  await openPanel(page,'item','extra');
  await field(page,'secondary_entity').fill(first);
  await field(page,'secondary2_entity').fill(second);
}

async function rules(page,scope,source,kind){
  await openPanel(page,scope,'rules');
  const colors=editor(page).locator('homepulse-colors');
  await colors.locator(`[data-source="${source}"]`).click();
  const panel=colors.locator(`[data-kind="${kind}"]`);
  await panel.locator('summary').click();
  return panel;
}

async function setColor(panel,key,color){
  const add=panel.locator('[data-new]');
  await add.fill(key);
  await add.press('Enter');
  await row(panel,key.replace(',','.')).locator('[data-hex]').fill(color);
}

test('Each secondary colour follows its own raw state or decimal threshold after YAML and reload',async({page})=>{
  await setup(page,'sensor.demo_temperature','binary_sensor.demo_web');
  const primary=tile(page).locator('.state');
  const original=await primary.evaluate(node=>getComputedStyle(node).color);
  const temperature=await rules(page,'global','secondary','thresholds');
  await setColor(temperature,'21,5','#bb3300');
  await setColor(temperature,'0','#3388dd');
  const online=await rules(page,'group','secondary2','state_colors');
  await setColor(online,'on','#44cc88');
  await setColor(online,'off','#aa5500');
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.style.secondary_thresholds).toContainEqual({min:21.5,text:'#bb3300'});
  expect(config.groups[1].style.secondary2_state_colors).toContainEqual({state:'off',text:'#aa5500'});
  await page.locator('#apply').click();
  await page.reload();
  await expect(reading(page,0)).toHaveText('21,5 °C');
  await expect(reading(page,0)).toHaveCSS('color','rgb(187, 51, 0)');
  await expect(reading(page,1)).toHaveCSS('color','rgb(68, 204, 136)');
  await page.locator('#health').selectOption('warning');
  await expect(reading(page,1)).toHaveText('Fra');
  await expect(reading(page,1)).toHaveCSS('color','rgb(170, 85, 0)');
  await card(page).evaluate(c=>{
    const id=c.cfg.groups[1].items[0].secondary_entity;
    c.hass={...c.hass,states:{...c.hass.states,[id]:{...c.hass.states[id],state:'21.49'}}};
  });
  await expect(reading(page,0)).toHaveCSS('color','rgb(51, 136, 221)');
  await expect(reading(page,1)).toHaveCSS('color','rgb(170, 85, 0)');
  await expect(primary).toHaveCSS('color',original);
});

test('Secondary rules fit a phone and reset per source even when the first row is hidden',async({page})=>{
  await page.setViewportSize({width:320,height:820});
  await setup(page,'binary_sensor.demo_web','sensor.demo_humidity');
  const web=await rules(page,'item','secondary','state_colors');
  await setColor(web,'on','#4477aa');
  expect(await web.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  await expect(reading(page,0)).toHaveCSS('color','rgb(68, 119, 170)');
  for(const [scope,color] of [['global','#448811'],['group','#bb6622'],['item','#9933cc']]){
    const panel=await rules(page,scope,'secondary2','thresholds');
    await setColor(panel,'46',color);
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  }
  await expect(reading(page,1)).toHaveCSS('color','rgb(153, 51, 204)');
  await openPanel(page,'item','visibility');
  await field(page,'show_secondary').uncheck();
  await expect(reading(page,0)).toHaveText('46 %');
  await expect(reading(page,0)).toHaveCSS('color','rgb(153, 51, 204)');
  for(const [scope,expected] of [['item','rgb(187, 102, 34)'],['group','rgb(68, 136, 17)']]){
    const panel=await rules(page,scope,'secondary2','thresholds');
    await row(panel,'46').locator('button').click();
    await expect(reading(page,0)).toHaveCSS('color',expected);
  }
  await openPanel(page,'item','visibility');
  await field(page,'show_secondary').check();
  await expect(reading(page,0)).toHaveCSS('color','rgb(68, 119, 170)');
  await expect(reading(page,1)).toHaveCSS('color','rgb(68, 136, 17)');
});

test('Power, printer stage and inline player counts use their own rule inputs',async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await card(page).evaluate(c=>{
    const config=structuredClone(c.cfg);
    config.style={secondary_entity_color:'#aaccee',secondary2_entity_color:'#99bbcc',
      secondary_thresholds:[{min:3,text:'#99dd22'},{min:100,text:'#cc3344'}],
      secondary_state_colors:[{state:'paused',text:'#ccaa55'},{state:'printing',text:'#ffee11'}]};
    config.groups[0].items[2].style={state_colors:[{state:'on',label:'Online · {value}',text:'#ffaabb'}]};
    c.setConfig(config);
  });
  const state=id=>card(page).locator(`[data-item="${id}"] .state`);
  await page.locator('[data-scene=evening]').click();
  await expect(state('5:0')).toHaveCSS('color','rgb(204, 51, 68)');
  await expect(state('0:2')).toHaveText('Online · Til (3)');
  await expect(state('0:2')).toHaveCSS('color','rgb(255, 170, 187)');
  await expect(state('0:2').locator('span')).toHaveCSS('color','rgb(153, 221, 34)');
  // The printer's end timestamp replaces the stage while it is printing.
  await expect(state('5:3')).toHaveCSS('color','rgb(153, 187, 204)');
  await page.locator('#printer').selectOption('paused');
  await expect(state('5:3')).toHaveCSS('color','rgb(204, 170, 85)');
  await page.locator('[data-scene=home]').click();
  await expect(state('5:0')).toHaveCSS('color','rgb(170, 204, 238)');
});
