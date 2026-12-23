import {test,expect} from '@playwright/test';

const host=page=>page.locator('homepulse-card');
const player=page=>host(page).locator('hui-media-control-card');
const track=page=>host(page).locator('input[data-volume]');
const speaker='media_player.demo_music';

test.beforeEach(async({page})=>{
  await page.setContent('<div id="column" style="width:492px"><homepulse-card></homepulse-card></div>');
  await page.addScriptTag({path:'dist/homepulse-card.js'});
  await host(page).evaluate((el,entity)=>{
    window.calls=[];
    window.created=[];
    window.helpers={
      createCardElement(config){
        window.created.push(config);
        const child=document.createElement('hui-media-control-card');
        child.style.height='160px';
        return child;
      }
    };
    window.loadCardHelpers=async()=>window.helpers;
    const items=Array.from({length:6},(_,i)=>({kind:'button',name:'Mix '+i,entity:'input_boolean.demo_'+i,tap_action:{action:'toggle'}}));
    window.config={language:'da',group_gap:8,groups:[
      {columns:6,show_primary:false,items},
      {items:[{kind:'volume',entity,show_media_player:true,show_name:false,show_volume_state:false,
        style:{volume_orientation:'vertical',volume_vertical_width:54,volume_height:29}}]}
    ]};
    el.hass={callService:(...args)=>window.calls.push(args),states:{
      [entity]:{state:'playing',attributes:{volume_level:0.3,supported_features:4}},
      ...Object.fromEntries(items.map(i=>[i.entity,{state:'off',attributes:{}}]))
    }};
    el.setConfig(window.config);
  },speaker);
});

test('The native player and all six shortcuts share the space next to a full-height volume slider',async({page})=>{
  const card=host(page);
  await expect(player(page)).toBeVisible();
  expect(await page.evaluate(()=>window.created)).toEqual([{type:'media-control',entity:speaker}]);
  const volume=card.locator('[data-kind=volume]');
  for(const [width,height] of [[492,160],[320,196],[620,122]]) {
    await page.locator('#column').evaluate((el,n)=>el.style.width=n+'px',width);
    await player(page).evaluate((el,n)=>el.style.height=n+'px',height);
    const buttons=await card.locator('[data-kind=button]').evaluateAll(tiles=>tiles.map(t=>t.getBoundingClientRect()));
    expect(buttons).toHaveLength(6);
    expect(new Set(buttons.map(b=>b.y)).size).toBe(1);
    const side=await volume.boundingBox(), media=await player(page).boundingBox();
    expect(side.width).toBe(54);
    expect(side.x+side.width).toBeCloseTo((await card.boundingBox()).x+width,0);
    expect(media.x+media.width+8).toBeCloseTo(side.x,0);
    expect(side.y+side.height).toBeCloseTo(media.y+media.height,0);
    expect(buttons[0].y-side.y).toBeLessThan(3);
    expect(buttons.at(-1).right).toBeLessThan(side.x);
    expect(buttons[0].bottom).toBeLessThan(media.y);
    await expect(card.locator('[data-item="0:1"]')).toHaveAccessibleName('Mix 1');
    expect(await card.locator('[data-item="0:1"] .name').isVisible()).toBe(width!==320);
  }
  await card.locator('[data-item="0:1"]').click();
  await track(page).press('ArrowUp');
  expect(await page.evaluate(()=>window.calls)).toEqual([
    ['homeassistant','toggle',{}, {entity_id:'input_boolean.demo_1'}],
    ['media_player','volume_set',{volume_level:0.31},{entity_id:speaker}]
  ]);
});

test('Profile changes, HA updates and lazy rebuilding retain the correct player and disarm the preview',async({page})=>{
  const card=host(page);
  await expect(player(page)).toHaveCount(1);
  await card.evaluate((el,key)=>{
    el.hass={...el.hass,states:{[key]:{state:'paused',attributes:{volume_level:0.8}}}};
  },speaker);
  await expect(track(page)).toHaveValue('80');
  expect(await player(page).evaluate((el,k)=>el.hass.states[k].state,speaker)).toBe('paused');
  expect(await page.evaluate(()=>window.created.length)).toBe(1);
  await player(page).dispatchEvent('ll-rebuild');
  await expect(player(page)).toHaveCount(1);
  expect(await page.evaluate(()=>window.created.length)).toBe(2);
  for (const key of ['editMode','preview']) {
    await card.evaluate((el,k)=>{el[k]=true;},key);
    expect(await player(page).evaluate(el=>el.parentElement.inert)).toBe(true);
    await card.evaluate((el,k)=>{el[k]=false;},key);
    expect(await player(page).evaluate(el=>el.parentElement.inert)).toBe(false);
  }
  await card.evaluate(el=>{
    window.loadCardHelpers=()=>new Promise(resolve=>{window.finish=resolve;});
    el.setConfig(window.config);
    const cfg=structuredClone(window.config);
    cfg.groups[1].items[0].style.volume_orientation='horizontal';
    el.setConfig(cfg);
    window.finish(window.helpers);
  });
  await expect(player(page)).toHaveCount(0);
  expect(await page.evaluate(()=>window.created.length)).toBe(2);
  await expect(track(page)).not.toHaveAttribute('aria-orientation','vertical');
  expect(await page.evaluate(()=>window.calls)).toEqual([]);
});

test('Missing helpers leave the slider usable and mixed groups never lose their other items',async({page})=>{
  const card=host(page);
  await card.evaluate(el=>{delete window.loadCardHelpers;el.setConfig(window.config);});
  await expect(card).toContainText('Kunne ikke indlæse afspilleren');
  await expect(track(page)).toBeEnabled();
  await card.evaluate(el=>{
    window.loadCardHelpers=async()=>window.helpers;
    const cfg=structuredClone(window.config);
    cfg.groups[1].items.push(cfg.groups[0].items.pop());
    el.setConfig(cfg);
  });
  await expect(player(page)).toHaveCount(0);
  await expect(card.locator('[data-kind=button]')).toHaveCount(6);
  await expect(track(page)).toBeEnabled();
});
