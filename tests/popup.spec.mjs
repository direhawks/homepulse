import {test, expect} from '@playwright/test';

const dashboard='http://ha.test/dashboard/greenhouse';
const app='/demo-panel?view=controls#settings';
const card=page=>page.locator('homepulse-card');
const opener=page=>card(page).locator('[data-item="0:0"]');
const dialog=page=>card(page).locator('dialog.popup');

async function setup(page,options={}) {
  // Serve a real child document on the dashboard origin, without any HA plugins.
  await page.route('**/*',route=>{
    const url=route.request().url();
    if (url===dashboard) return route.fulfill({contentType:'text/html',body:'<!doctype html><main></main>'});
    if (url.split('#')[0]==='http://ha.test/demo-panel?view=controls') {
      return route.fulfill({contentType:'text/html',body:'<!doctype html><label>Filter <input></label>'});
    }
    return route.abort();
  });
  await page.goto(dashboard);
  await page.addScriptTag({path:'dist/homepulse-card.js'});
  await page.evaluate(action=>{
    const el=document.createElement('homepulse-card');
    document.querySelector('main').append(el);
    window.sent=[];
    window.startLength=history.length;
    for (const type of ['ll-custom','hass-more-info','location-changed']) {
      window.addEventListener(type,()=>window.sent.push(type));
    }
    const switches=Array.from({length:5},(_,i)=>({
      kind:'button',name:'Zone '+i,entity:'input_boolean.demo_zone_'+i,tap_action:{action:'toggle'}
    }));
    el.hass={language:'en',callService:(...args)=>window.sent.push(args),
      states:Object.fromEntries(switches.map(({entity})=>[entity,{state:'off',attributes:{}}]))};
    el.setConfig({language:'en',groups:[{
      title:'Garden',show_title:false,columns:6,show_primary:false,items:[
        {kind:'button',name:'Controls',icon:'mdi:flower',show_name:false,tap_action:action},
        ...switches
      ]
    }]});
  },{action:'popup',url:app,...options});
}

async function checkSize(page,width,height) {
  await expect(dialog(page)).toBeVisible();
  const box=await dialog(page).boundingBox();
  const viewport=page.viewportSize();
  expect(box.width).toBeCloseTo(viewport.width*width/100,0);
  expect(box.height).toBeCloseTo(viewport.height*height/100,0);
}

test('A local panel opens above six Masonry tiles and keeps its state when HA updates',async({page})=>{
  await setup(page);
  const tiles=card(page).locator('.tile');
  await expect(tiles).toHaveCount(6);
  for (const width of [492,360]) {
    await page.locator('body > main').evaluate((el,w)=>el.style.width=w+'px',width);
    const positions=await tiles.evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().top));
    expect(new Set(positions).size).toBe(1);
    expect(await card(page).locator('.group').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  }
  await expect(opener(page)).toHaveAccessibleName('Garden · Controls');
  await expect(opener(page).locator('.name')).toBeHidden();
  await expect(card(page).locator('.name:visible')).toHaveCount(5);
  await opener(page).click();
  await expect(dialog(page)).toHaveAccessibleName('Controls');
  await checkSize(page,80,90);
  const filter=dialog(page).frameLocator('iframe').getByRole('textbox');
  await filter.fill('mint');
  expect(await filter.evaluate(el=>el.ownerDocument.location.href)).toBe('http://ha.test'+app);
  await card(page).evaluate(el=>{
    const id=el.cfg.groups[0].items[1].entity;
    el.hass={...el.hass,states:{...el.hass.states,[id]:{...el.hass.states[id],state:'on'}}};
  });
  await expect(tiles.nth(1)).toHaveAttribute('data-tone','gold');
  await expect(filter).toHaveValue('mint');
  await dialog(page).locator('.popup-close').click();
  await expect(card(page).locator('iframe')).toHaveCount(0);
  await expect(page).toHaveURL(dashboard);
  expect(await page.evaluate(()=>history.length-window.startLength)).toBe(0);
  expect(await page.evaluate(()=>window.sent)).toEqual([]);
  await card(page).locator('[data-item="0:1"]').click();
  expect(await page.evaluate(()=>window.sent)).toEqual([
    ['homeassistant','toggle',{},{entity_id:'input_boolean.demo_zone_0'}]
  ]);
});

test('Resizing, keyboard dismissal and backdrop clicks work on a reopened popup',async({page})=>{
  await setup(page,{title:'Plant <b>settings</b>',width:72,height:66});
  await opener(page).press('Enter');
  await expect(dialog(page)).toHaveAccessibleName('Plant <b>settings</b>');
  await checkSize(page,72,66);
  await page.setViewportSize({width:390,height:844});
  await checkSize(page,72,66);
  const filter=dialog(page).frameLocator('iframe').getByRole('textbox');
  await filter.click();
  await expect(filter).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card(page).locator('iframe')).toHaveCount(0);
  await opener(page).click();
  await expect(dialog(page).locator('iframe')).toBeVisible();
  await page.mouse.click(5,5);
  await expect(dialog(page)).toBeHidden();
  await expect(card(page).locator('iframe')).toHaveCount(0);
  expect(await page.evaluate(()=>window.sent)).toEqual([]);
});

test('Preview and editing never load a panel, teardown discards the embedded page',async({page})=>{
  await setup(page);
  let requests=0;
  page.on('request',req=>{if(req.url().includes('/demo-panel'))requests++;});
  for (const mode of ['editMode','preview']) {
    await card(page).evaluate((el,key)=>{el[key]=true;},mode);
    await opener(page).click();
    await expect(card(page).locator('iframe')).toHaveCount(0);
    await card(page).evaluate((el,key)=>{el[key]=false;},mode);
  }
  expect(requests).toBe(0);
  await opener(page).click();
  await expect(dialog(page).locator('iframe')).toBeVisible();
  await card(page).evaluate(el=>el.setConfig({...el.cfg,title:'Updated'}));
  await expect(card(page).locator('iframe')).toHaveCount(0);
  await opener(page).click();
  await expect(dialog(page).locator('iframe')).toBeVisible();
  await card(page).evaluate(el=>{el.remove();document.querySelector('main').append(el);});
  await expect(card(page).locator('iframe')).toHaveCount(0);
  await expect(dialog(page)).toBeHidden();
});
