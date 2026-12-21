import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const button=(page,id)=>page.locator(`homepulse-card [data-item="${id}"]`);
const field=(page,name)=>page.locator(`homepulse-card-editor [name="${name}"]`);

async function onlyName(tile,accessibleName) {
  await expect(tile.locator('.state')).toBeHidden();
  await expect(tile.locator('.extra')).toBeHidden();
  await expect(tile.locator('.labels')).toHaveText(accessibleName.split(' · ').at(-1));
  await expect(tile).toHaveAccessibleName(accessibleName);
}

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
});

test('Camera status stays hidden after YAML and reload while privacy and detection still work',async({page})=>{
  const camera=button(page,'6:0'), icon=camera.locator('.icon ha-icon');
  await expect(camera.locator('.state')).toHaveText('Aktiv');
  await openPanel(page,'item','item',6,0);
  await expect(field(page,'show_primary')).toBeChecked();
  await field(page,'show_primary').uncheck();
  await onlyName(camera,'Kameraer · Forside');
  await expect(button(page,'6:1').locator('.state')).toHaveText('Aktiv');
  await page.locator('#config').click();
  const item=parse(await page.locator('#code').inputValue()).groups[6].items[0];
  expect(item).toMatchObject({show_primary:false,entity:'switch.demo_privacy_1',secondary_entity:'select.demo_people_1'});
  await page.locator('#apply').click();
  await page.reload();
  await expect(icon).toHaveAttribute('icon','mdi:cctv');
  await camera.click();
  await expect(icon).toHaveAttribute('icon','mdi:cctv-off');
  await expect(camera).toHaveAttribute('aria-pressed','true');
  await onlyName(camera,'Kameraer · Forside');
  await page.locator('#detection').selectOption('off');
  await onlyName(camera,'Kameraer · Forside');
  await page.locator('#edit').click();
  await openPanel(page,'item','item',6,0);
  await field(page,'show_primary').check();
  await expect(camera.locator('.state')).toHaveText('Personfilter fra');
});

test('Printer power, stage and remaining time can be hidden and restored independently',async({page})=>{
  const printer=button(page,'5:3');
  await expect(printer.locator('.state')).toHaveText('Slukket');
  await openPanel(page,'item','item',5,3);
  await field(page,'show_primary').uncheck();
  await onlyName(printer,'Enheder · 3D Printer');
  await openPanel(page,'item','extra',5,3);
  const stage=field(page,'show_secondary'), time=field(page,'show_secondary2');
  await expect(stage).toBeChecked();
  await expect(time).toBeChecked();
  await field(page,'secondary_name').fill('Fase');
  await field(page,'secondary2_name').fill('Tid');
  await stage.uncheck();
  await page.reload();
  await page.locator('#printer').selectOption('printing');
  await expect(printer).toHaveAccessibleName(/^Enheder · 3D Printer, Tid · 1 t 2[34] min$/);
  await page.locator('#edit').click();
  await openPanel(page,'item','extra',5,3);
  await expect(stage).not.toBeChecked();
  await time.uncheck();
  await onlyName(printer,'Enheder · 3D Printer');
  await stage.check();
  await expect(printer).toHaveAccessibleName('Enheder · 3D Printer, Fase · Printer');
  await time.check();
  await expect(printer).toHaveAccessibleName(/^Enheder · 3D Printer, Fase · Printer, Tid · 1 t 2[34] min$/);
});

test('Hidden brightness stays hidden during a drag while threshold icons and slider feedback update',async({page})=>{
  await page.locator('homepulse-card').evaluate(card=>{
    const config=structuredClone(card.cfg);
    const item=config.groups[1].items[0];
    item.show_primary=false;
    item.style={thresholds:[{min:70,label:'Kraftigt · {value}',icon_source:'mdi:lamp'}]};
    card.setConfig(config);
    card.hass={...card.hass,callService:async()=>{}};
  });
  await page.locator('#run').click();
  const light=button(page,'1:0'), slider=page.locator('homepulse-card [data-light="1:0"]');
  await onlyName(light,'Stuen · Køkken');
  await slider.evaluate(el=>{el.value='80';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(slider).toHaveAttribute('aria-valuetext','80 %');
  await expect(light.locator('.icon ha-icon')).toHaveAttribute('icon','mdi:lamp');
  await onlyName(light,'Stuen · Køkken');
  await slider.dispatchEvent('pointercancel');
  await expect(light.locator('.icon ha-icon')).toHaveAttribute('icon','mdi:faucet');
  await onlyName(light,'Stuen · Køkken');
});
