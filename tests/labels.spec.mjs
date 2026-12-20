import {expect, test} from '@playwright/test';
import {parse} from 'yaml';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {openPanel} from './tree.mjs';

const card = page => page.locator('homepulse-card');
const button = (page,id='1:0') => card(page).locator(`[data-item="${id}"]`);
const panel = (page,kind) => page.locator(`homepulse-colors [data-kind="${kind}"]`);
const row = (page,key,kind='state_colors') => panel(page,kind).locator(`[data-rule="${key}"]`);

async function rules(page,scope,kind='state_colors') {
  await openPanel(page,scope,'rules',1,0);
  await panel(page,kind).locator('summary').click();
}

async function setLabel(rule,label) {
  const field=rule.locator('[data-label]');
  await field.fill(label);
  await field.blur();
}

async function kitchenStatus(page,label) {
  const light=button(page);
  await expect(light.locator('.state')).toHaveText(label);
  await expect(light).toHaveAccessibleName('Stuen · Køkken, '+label);
}

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
});

test('Light labels alone survive YAML and toggles keep the original HA entity and raw states',async({page})=>{
  await rules(page,'item');
  await setLabel(row(page,'on'),'Tændt');
  await setLabel(row(page,'off'),'Slukket');
  await page.locator('#config').click();
  const yaml=parse(await page.locator('#code').inputValue());
  expect(yaml.groups[1].items[0].style.state_colors).toEqual([
    {state:'on',label:'Tændt'}, {state:'off',label:'Slukket'}
  ]);
  await page.locator('#apply').click();
  await page.reload();
  await kitchenStatus(page,'Tændt');
  const raw=()=>card(page).evaluate(c=>c.hass.states['light.demo_kitchen'].state);
  expect(await raw()).toBe('on');
  await button(page).click();
  await kitchenStatus(page,'Slukket');
  expect(await raw()).toBe('off');
  await button(page).click();
  await kitchenStatus(page,'Tændt');
  expect(await raw()).toBe('on');
  await expect(card(page).locator('[data-light="1:0"]')).toHaveValue('37');
});

test('Label resets restore inherited text without removing colours or interpreting markup',async({page})=>{
  await rules(page,'global');
  await setLabel(row(page,'on'),'I drift');
  await rules(page,'group');
  await setLabel(row(page,'on'),'Lys');
  await rules(page,'item');
  const on=row(page,'on');
  const label='<b>Mit lys</b> & "stue"';
  await setLabel(on,label);
  await on.locator('[data-channel="text"] [data-hex]').fill('#1199aa');
  await kitchenStatus(page,label);
  await expect(button(page).locator('.state b')).toHaveCount(0);
  await expect(button(page,'1:1').locator('.state')).toHaveText('Lys');
  await expect(button(page,'2:0').locator('.state')).toHaveText('I drift');
  await on.locator('[data-reset-label]').click();
  await kitchenStatus(page,'Lys');
  await rules(page,'group');
  await on.locator('[data-reset-label]').click();
  await kitchenStatus(page,'I drift');
  await rules(page,'global');
  await on.locator('[data-reset-label]').click();
  await kitchenStatus(page,'37 %');
  await expect(button(page).locator('.state')).toHaveCSS('color','rgb(17, 153, 170)');
  expect(await card(page).evaluate(c=>c.cfg.groups[1].items[0].style.state_colors))
    .toEqual([{state:'on',text:'#1199aa'}]);
});

test('Live brightness labels follow the threshold boundary before HA confirms a drag',async({page})=>{
  await rules(page,'item');
  await setLabel(row(page,'on'),'Tændt · {value}');
  const kind='thresholds';
  await panel(page,kind).locator('summary').click();
  const add=panel(page,kind).locator('[data-new]');
  await add.fill('70');
  await add.press('Enter');
  await setLabel(row(page,70,kind),'Kraftigt · {value}');
  await page.locator('#run').click();
  await card(page).evaluate(c=>{c.hass={...c.hass,callService:async()=>{}};});
  const slider=card(page).locator('[data-light="1:0"]');
  await kitchenStatus(page,'Tændt · 37 %');
  for (const [value,label] of [[70,'Kraftigt · 70 %'],[69,'Tændt · 69 %']]) {
    await slider.evaluate((el,value)=>{
      el.value=value;
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },value);
    await kitchenStatus(page,label);
    await expect(slider).toHaveAttribute('aria-valuetext',value+' %');
  }
  await slider.dispatchEvent('pointercancel');
  await kitchenStatus(page,'Tændt · 37 %');
});
