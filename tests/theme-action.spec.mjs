import {test, expect} from '@playwright/test';

test.use({hasTouch:true});

const card=page=>page.locator('homepulse-card');
const button=page=>card(page).locator('[data-item="0:0"]');
const calls=page=>page.evaluate(()=>window.sent);

async function setup(page,item={kind:'theme'},language='da') {
  await page.setContent('<main style="width:360px"><homepulse-card></homepulse-card></main>');
  await page.addScriptTag({path:'dist/homepulse-card.js'});
  await card(page).evaluate((el,{item,language})=>{
    window.sent=[];
    window.addEventListener('hass-more-info',()=>window.sent.push('more-info'));
    el.hass={language,states:{'update.themepulse':{state:'off',attributes:{friendly_name:'Update'}}},
      callService:(...args)=>window.sent.push(args)};
    el.setConfig({language,groups:[{items:[item]}]});
  },{item,language});
}

async function installBridge(page) {
  await page.evaluate(()=>{
    // The independently installed ThemePulse module may load after HomePulse.
    customElements.define('themepulse-card',class extends HTMLElement {
      static openFromHomePulse({anchor,hass,action}) {
        const host=document.querySelector('homepulse-card');
        window.sent.push(anchor===host && hass===host.hass ? action : 'wrong-host');
        return true;
      }
    });
  });
}

test('A theme tile works without an entity and one long touch only calibrates',async({page})=>{
  await setup(page);
  await installBridge(page);
  const tile=button(page);
  await expect(tile.locator('.name')).toHaveText('Tema');
  await expect(tile.locator('.icon ha-icon')).toHaveJSProperty('icon','mdi:palette-outline');
  await expect(tile).toHaveAccessibleName(/Tema/);
  await tile.tap();
  const box=await tile.boundingBox();
  const touch={x:box.x+box.width/2,y:box.y+box.height/2};
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  await page.waitForTimeout(650);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  // Allow time for the synthesized click and any delayed double-tap handling.
  await page.waitForTimeout(350);
  expect(await calls(page)).toEqual(['menu','calibrate']);
  await tile.press('Enter');
  await tile.press('Shift+Enter');
  expect(await calls(page)).toEqual(['menu','calibrate','menu','calibrate']);
});

test('A converted theme tile never displays or toggles the HACS update state',async({page})=>{
  await setup(page,{kind:'theme',entity:'update.themepulse'},'en');
  await installBridge(page);
  await expect(button(page).locator('.name')).toHaveText('Theme');
  await expect(button(page).locator('.state')).toHaveText('Off');
  await card(page).evaluate(el=>{
    el.hass={...el.hass,states:{'update.themepulse':{state:'on',attributes:{}}}};
  });
  await expect(button(page)).not.toHaveAccessibleName(/\b(on|update)\b/i);
  await button(page).click();
  expect(await calls(page)).toEqual(['menu']);
});

test('Custom gesture mapping works on ordinary buttons and stays inert when editing',async({page})=>{
  await setup(page,{kind:'button',name:'Palette',entity:'update.themepulse',
    tap_action:{action:'themepulse_calibrate'},hold_action:{action:'themepulse_menu'}});
  await installBridge(page);
  for(const key of ['editMode','preview']) {
    await card(page).evaluate((el,k)=>{el[k]=true;},key);
    await button(page).click();
    await button(page).press('Shift+Enter');
    await card(page).evaluate((el,k)=>{el[k]=false;},key);
  }
  expect(await calls(page)).toEqual([]);
  await button(page).click();
  await button(page).click({delay:620});
  expect(await calls(page)).toEqual(['calibrate','menu']);
});

test('A missing or incompatible ThemePulse module gives a localized error and never toggles HA',async({page})=>{
  await setup(page);
  const alert=card(page).getByRole('alert');
  await button(page).click();
  await expect(alert).toContainText('ThemePulse');
  const danish=await alert.textContent();
  await card(page).evaluate(el=>el.setConfig({...el.cfg,language:'en'}));
  await button(page).click();
  await expect(alert).toContainText('ThemePulse');
  expect(await alert.textContent()).not.toBe(danish);
  await installBridge(page);
  await card(page).evaluate(el=>{
    el.setConfig(el.cfg);
    customElements.get('themepulse-card').openFromHomePulse=()=>false;
  });
  await button(page).click();
  await expect(alert).toBeVisible();
  expect(await calls(page)).toEqual([]);
});

test('selector reflects the active profile in Danish without calling HA',async({page})=>{
  await setup(page);
  for(const on of [false,true,false]){
    await card(page).evaluate((el,on)=>el.setThemePulseState(on),on);
    await expect(button(page)).toContainText(on?'Til':'Fra');
    await expect(button(page)).toHaveAttribute('aria-pressed',String(on));
  }
  expect(await calls(page)).toEqual([]);
});

test('Theme indicators follow profile updates without text, even under a theme icon pack',async({page})=>{
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await setup(page,{kind:'theme',show_primary:false,theme_icon_on:png,
    theme_icon_off:'mdi:palette-outline',style:{icon_color:'#ff9800'}});
  await installBridge(page);
  await card(page).evaluate(el=>{
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(`
      .tile:not([data-kind=lock]) [data-item] .icon{background:red!important}
      .tile:not([data-kind=lock]) [data-item] .icon>*{opacity:0!important}
      .tile:not([data-kind=lock]) [data-item] .icon::before{content:""}
    `);
    el.shadowRoot.adoptedStyleSheets=[sheet];
  });
  const tile=button(page), icon=tile.locator('.icon');
  await expect(icon.locator('ha-icon')).toHaveJSProperty('icon','mdi:palette-outline');
  await expect(tile.locator('.state')).toBeHidden();
  for (const active of [true,false,true]) {
    await card(page).evaluate((el,on)=>el.setThemePulseState(on),active);
    await expect(tile).toHaveAttribute('aria-pressed',String(active));
    await expect(tile.locator('.state')).toBeHidden();
    await expect(icon).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    expect(await icon.evaluate(el=>getComputedStyle(el,'::before').content)).toBe('none');
    const child=icon.locator(active?'img':'ha-icon');
    await expect(child).toHaveCSS('opacity','1');
    if (active) {
      await expect(child).toBeVisible();
      await expect(child).toHaveJSProperty('naturalWidth',1);
      await expect(child).toHaveAttribute('src',png);
    } else await expect(child).toHaveJSProperty('icon','mdi:palette-outline');
  }
  await tile.press('Enter');
  await tile.press('Shift+Enter');
  expect(await calls(page)).toEqual(['menu','calibrate']);
});

test('An unset theme state follows existing rules or the normal icon and skin',async({page})=>{
  const item={kind:'theme',icon:'mdi:flower',theme_icon_on:'mdi:palette',
    style:{state_colors:[{state:'on',icon_source:'mdi:star'}]}};
  await setup(page,item);
  const icon=button(page).locator('.icon');
  await expect(icon.locator('ha-icon')).toHaveJSProperty('icon','mdi:flower');
  await expect(icon).not.toHaveAttribute('data-theme-icon');
  await card(page).evaluate(el=>el.setThemePulseState(true));
  await expect(icon.locator('ha-icon')).toHaveJSProperty('icon','mdi:palette');
  await card(page).evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    delete cfg.groups[0].items[0].theme_icon_on;
    el.setConfig(cfg);
  });
  await expect(icon.locator('ha-icon')).toHaveJSProperty('icon','mdi:star');
  await card(page).evaluate(el=>el.setThemePulseState(false));
  await expect(icon.locator('ha-icon')).toHaveJSProperty('icon','mdi:flower');
  await expect(icon).not.toHaveAttribute('data-theme-icon');
});
