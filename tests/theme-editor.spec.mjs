import {test, expect} from '@playwright/test';

const editor = page => page.locator('homepulse-card-editor');
const field = (page, name) => editor(page).locator('[name="'+name+'"]');
const click = (page, selector) => editor(page).locator(selector).click();
const current = page => editor(page).evaluate(el=>el.item);

async function setup(page, language, items) {
  await page.setContent('<main style="width:340px"></main>');
  await page.addScriptTag({path:'dist/homepulse-card.js'});
  await page.evaluate(({language,items})=>{
    const el = document.createElement('homepulse-card-editor');
    el.hass = {language,states:{}};
    el.setConfig({language,groups:[{title:'Shortcuts',layout:'tiles',items}]});
    document.querySelector('main').append(el);
    el.addEventListener('config-changed',e=>el.setConfig(e.detail.config));
  },{language,items});
  await click(page,'[data-go="fold"]');
}

test('Convert a toggle in place into an entity-free selector with default gestures',async({page})=>{
  const style={name:'Theme',icon:'mdi:flower',style:{icon_size:31}};
  const other={kind:'button',name:'Lamp',entity:'light.demo_lamp',tap_action:{action:'toggle'}};
  await setup(page,'da',[{
    ...style,kind:'button',entity:'update.themepulse',tap_action:{action:'toggle'},
    hold_action:{action:'more-info'},icon_tap_action:{action:'none'},double_tap_action:{action:'toggle'}
  },other]);
  await click(page,'[data-go="item"][data-i="0"]');
  await click(page,'[data-part="item"]');
  await field(page,'kind').selectOption({label:'Temavælger'});
  await expect(field(page,'entity')).toHaveCount(0);
  await expect(editor(page)).toContainText('ThemePulse 1.2.0');
  expect(await current(page)).toEqual({...style,kind:'theme'});
  expect(await editor(page).evaluate(el=>el.group.items[1])).toEqual(other);
  await click(page,'[data-go="prev"]');
  await expect(editor(page).locator('[data-part="extra"]')).toHaveCount(0);
  await expect(editor(page).locator('[data-part="icon"]')).toBeVisible();
  await click(page,'[data-part="actions"]');
  await expect(field(page,'tap_action.action').locator('option:checked')).toHaveText('Standard · Åbn ThemePulse');
  await click(page,'[data-gesture="hold_action"]');
  await expect(field(page,'hold_action.action').locator('option:checked')).toHaveText('Standard · Kalibrér dashboard');
});

test('Add a selector without a sensor, then keep custom actions when renaming',async({page})=>{
  await setup(page,'en',[]);
  await click(page,'[data-cmd="add-item"]');
  await field(page,'kind').selectOption({label:'Theme selector'});
  expect(await current(page)).toEqual({kind:'theme'});
  await expect(editor(page).locator('.back')).toHaveText('Theme');
  await click(page,'[data-go="prev"]');
  await click(page,'[data-part="actions"]');
  await field(page,'tap_action.action').selectOption({label:'Calibrate dashboard'});
  await expect(field(page,'tap_action.entity')).toHaveCount(0);
  await click(page,'[data-go="prev"]');
  await click(page,'[data-part="item"]');
  await field(page,'name').fill('Display');
  expect(await current(page)).toEqual({kind:'theme',name:'Display',tap_action:{action:'themepulse_calibrate'}});
});

test('ThemePulse actions are available independently on ordinary buttons',async({page})=>{
  const item={kind:'button',entity:'light.demo_lamp'};
  await setup(page,'da',[item]);
  await click(page,'[data-go="item"]');
  await click(page,'[data-part="actions"]');
  await field(page,'tap_action.action').selectOption({label:'Åbn ThemePulse'});
  await expect(field(page,'tap_action.entity')).toHaveCount(0);
  await click(page,'[data-gesture="hold_action"]');
  await field(page,'hold_action.action').selectOption({label:'Kalibrér dashboard'});
  await expect(field(page,'hold_action.entity')).toHaveCount(0);
  expect(await current(page)).toEqual({
    ...item,tap_action:{action:'themepulse_menu'},hold_action:{action:'themepulse_calibrate'}
  });
});

test('A theme selector with hidden status saves and resets Til and Fra icons independently',async({page})=>{
  const item={kind:'theme',icon:'mdi:flower',show_primary:false,
    tap_action:{action:'themepulse_menu'},hold_action:{action:'themepulse_calibrate'}};
  await setup(page,'da',[item]);
  await editor(page).evaluate(el=>el.addEventListener('config-changed',event=>{
    el.lastSaved=structuredClone(event.detail.config.groups[0].items[0]);
  }));
  const saved=()=>editor(page).evaluate(el=>el.lastSaved);
  await click(page,'[data-go="item"]');
  const menu=editor(page).locator('[data-part="rules"]');
  await expect(menu).toHaveText('Tilstande');
  await menu.click();
  const panel=editor(page).locator('homepulse-colors');
  await expect(panel.locator('[data-rule]')).toHaveCount(2);
  await expect(panel.locator('[data-source],[data-kind="thresholds"],[data-new],[data-remove]')).toHaveCount(0);
  const on=panel.locator('[data-rule="on"]'), off=panel.locator('[data-rule="off"]');
  await expect(on.locator('b')).toHaveText('Til');
  await expect(off.locator('b')).toHaveText('Fra');
  const active='/local/icons/active.png', original='/local/icons/original.png';
  for (const [row,path] of [[on,active],[off,original]]) {
    const input=row.locator('[data-icon-source]');
    await input.fill(path);
    await input.blur();
  }
  expect(await saved()).toEqual({...item,theme_icon_on:active,theme_icon_off:original});
  await click(page,'[data-go="prev"]');
  await menu.click();
  await expect(on.locator('[data-icon-source]')).toHaveValue(active);
  await expect(off.locator('[data-icon-source]')).toHaveValue(original);
  await on.locator('[data-reset-icon]').click();
  expect(await saved()).toEqual({...item,theme_icon_off:original});
  await expect(on.locator('[data-reset-icon]')).toBeDisabled();
  await off.locator('[data-reset-icon]').click();
  expect(await saved()).toEqual(item);
});

test('Theme States validates icon input and lets users clear a single override',async({page})=>{
  const item={kind:'theme',theme_icon_off:'mdi:flower'};
  await setup(page,'en',[{...item,theme_icon_on:'mdi:home'}]);
  await click(page,'[data-go="item"]');
  const menu=editor(page).locator('[data-part="rules"]');
  await expect(menu).toHaveText('States');
  await menu.click();
  const panel=editor(page).locator('homepulse-colors');
  const on=panel.locator('[data-rule="on"]');
  await expect(on.locator('b')).toHaveText('On');
  await expect(panel.locator('[data-rule="off"] b')).toHaveText('Off');
  const input=on.locator('[data-icon-source]');
  await input.fill('not an icon');
  await input.press('Enter');
  await expect(on.locator('[data-error]')).not.toBeEmpty();
  expect(await current(page)).toEqual({...item,theme_icon_on:'mdi:home'});
  await input.fill('');
  await input.press('Enter');
  await expect(on.locator('[data-error]')).toBeEmpty();
  expect(await current(page)).toEqual(item);
});
