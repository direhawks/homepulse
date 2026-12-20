import {test,expect} from '@playwright/test';
import {openPanel} from './tree.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const demo=pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card=p=>p.locator('homepulse-card');
const editor=p=>p.locator('homepulse-card-editor');
const button=(p,id)=>card(p).locator('[data-item="'+id+'"]');
const slider=(p,id='1:0')=>card(p).locator('[data-light="'+id+'"]');
const field=(p,name)=>editor(p).locator('[name="style.'+name+'"]');

test.beforeEach(async({page})=>{
  await page.goto(demo);
});

test('Slider fill, track, thumb, height and fade inherit and reset separately without shrinking the hit target',async({page})=>{
  await page.locator('#edit').click();
  await openPanel(page,'global','slider');
  for(const [name,value] of Object.entries({
    slider_height:6,slider_color:'#11bb99',slider_rail_color:'#354151',slider_thumb_color:'#ddff11',transition_ms:160
  })) await field(page,name).fill(String(value));
  await openPanel(page,'group','slider',1);
  await field(page,'slider_height').fill('15');
  await field(page,'slider_color').fill('#cc22ee');
  await openPanel(page,'item','slider',1,0);
  await expect(field(page,'slider_height')).toHaveValue('15');
  await field(page,'slider_color').fill('#11ccee');
  await field(page,'transition_ms').fill('0');
  const css=id=>slider(page,id).evaluate(el=>{
    const css=getComputedStyle(el);
    return ['--track-height','--fill','--rail','--thumb'].map(k=>css.getPropertyValue(k).trim());
  });
  expect(await css('1:0')).toEqual(['15px','#11ccee','#354151','#ddff11']);
  expect(await css('1:1')).toEqual(['15px','#cc22ee','#354151','#ddff11']);
  expect(await css('2:0')).toEqual(['6px','#11bb99','#354151','#ddff11']);
  expect(await slider(page).evaluate(el=>el.clientHeight)).toBeGreaterThanOrEqual(40);
  expect(await card(page).evaluate(c=>c.entries.get('1:0').transitionMs)).toBe(0);
  await editor(page).locator('[data-cmd=reset-transition_ms]').click();
  expect(await card(page).evaluate(c=>c.entries.get('1:0').transitionMs)).toBe(160);
  await editor(page).locator('[data-cmd=reset-slider_color]').click();
  expect(await css('1:0')).toEqual(await css('1:1'));
  await button(page,'0:1').click();
  await expect(editor(page).locator('[data-go=slice][data-part=rules]')).toBeVisible();
  await expect(editor(page).locator('[data-go=slice][data-part=slider]')).toHaveCount(0);
  await expect(field(page,'slider_height')).toHaveCount(0);
});

test('The editor reports transition capability from the active light only',async({page})=>{
  await page.locator('#edit').click();
  await openPanel(page,'item','slider',1,0);
  const badge=editor(page).locator('[data-fade-support]');
  for(const [flag,message] of [[36,'understøtter overgange'],[4,'ingen understøttelse'],[undefined,'ukendt']]){
    await editor(page).evaluate((el,flag)=>{
      const hass=document.querySelector('homepulse-card').hass;
      const states=structuredClone(hass.states);
      states[el.item.entity].attributes.supported_features=flag;
      el.hass={...hass,states};
    },flag);
    await expect(badge).toContainText(message);
  }
  await openPanel(page,'group','slider',1);
  await expect(badge).toHaveCount(0);
});

test('Game state colours follow underlying phases regardless of label and player count',async({page})=>{
  const game=button(page,'0:2');
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    cfg.groups[0].items[2].style={state_colors:[
      {state:'on',text:'#00ff00'},{state:'off',text:'#ff0000'},
      {state:'starting',text:'#ffff00'},{state:'stopping',text:'#ff8800'},
      {state:'unavailable',text:'#aaaaaa'}]};
    c.setConfig(cfg);
  });
  for (const [phase,players,label,color] of [
    ['OFF',0,'Fra','255, 0, 0'],['Starting',0,'Starter…','255, 255, 0'],
    ['ON',3,'Til (3)','0, 255, 0'],['ON',0,'Til (0)','0, 255, 0'],
    ['Stopping',0,'Stopper…','255, 136, 0'],['unavailable',0,'Ukendt','170, 170, 170']
  ]) {
    await card(page).evaluate((c,[phase,players])=>{
      const item=c.cfg.groups[0].items[2];
      c.hass={...c.hass,states:{...c.hass.states,[item.entity]:{state:phase},[item.secondary_entity]:{state:String(players)}}};
    },[phase,players]);
    await expect(game.locator('.state')).toHaveText(label);
    await expect(game.locator('.state')).toHaveCSS('color','rgb('+color+')');
  }
});

test('Numeric rules track live brightness while unrelated text remains unchanged',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    const item=cfg.groups[1].items[0];
    item.secondary_entity='sensor.demo_temperature';
    item.style={secondary_color:'#aabbcc',thresholds:[{min:0,text:'#ff0000'},{min:80,text:'#00ff00'}]};
    c.setConfig(cfg);
    c.hass={...c.hass,callService:async()=>{}};
  });
  const lamp=button(page,'1:0');
  await expect(lamp.locator('.state')).toHaveCSS('color','rgb(255, 0, 0)');
  await slider(page).evaluate(el=>{el.value=80;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(lamp.locator('.state')).toHaveCSS('color','rgb(0, 255, 0)');
  await expect(lamp.locator('.extra')).toHaveCSS('color','rgb(170, 187, 204)');
  await slider(page).dispatchEvent('pointercancel');
  await expect(lamp.locator('.state')).toHaveCSS('color','rgb(255, 0, 0)');
});

test('Alarm preserves an uploaded PNG until an icon rule applies and restores it afterwards',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    const alarm=cfg.groups[0].items[1],canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');ctx.fillStyle='yellow';ctx.fillRect(0,0,20,20);
    alarm.icon=canvas.toDataURL();
    alarm.style={state_colors:[{state:'on',icon:'#ffaa33'},{state:'off',text:'#ffee11'}]};
    c.setConfig(cfg);
  });
  const alarm=button(page,'0:1');
  await expect(alarm.locator('img')).toBeVisible();
  await expect(alarm.locator('.state')).toHaveCSS('color','rgb(255, 238, 17)');
  await alarm.click();
  await expect(alarm.locator('.image-mask')).toBeVisible();
  await expect(alarm.locator('.icon')).toHaveCSS('color','rgb(255, 170, 51)');
  await expect(alarm.locator('.state')).not.toHaveCSS('color','rgb(255, 238, 17)');
  await alarm.click();
  await expect(alarm.locator('img')).toBeVisible();
  await expect(alarm.locator('.image-mask')).toBeHidden();
});

test('Button opacity changes just the fill on every tile and light row',async({page})=>{
  await page.mouse.move(0,0);
  const tiles=card(page).locator('.tile');
  const content=()=>tiles.evaluateAll(nodes=>nodes.map(tile=>
    [tile,...tile.querySelectorAll('.control,.name,.state,.icon,.slider')].map(el=>{
      const css=getComputedStyle(el);
      return [css.color,css.opacity,css.getPropertyValue('--fill')];
    })));
  const before=await content();
  await page.locator('#edit').click();
  await openPanel(page,'global','background');
  await field(page,'background_color').fill('#00ff00');
  await field(page,'background_opacity').fill('40');
  await page.locator('#run').click();
  await page.mouse.move(0,0);
  const expected=await card(page).evaluate(c=>c.cfg.groups.flatMap(g=>g.items.map(i=>i.kind)));
  expect(await tiles.evaluateAll(nodes=>nodes.map(tile=>tile.dataset.kind))).toEqual(expected);
  await expect(card(page).locator('.tile.row').first()).toBeVisible();
  await expect(card(page).locator('.tile:not(.row)').first()).toBeVisible();
  await expect.poll(()=>tiles.evaluateAll(nodes=>[...new Set(nodes.map(el=>getComputedStyle(el).backgroundColor))]))
    .toEqual(['color(srgb 0 1 0 / 0.4)']);
  expect(await content()).toEqual(before);
});

test('Button colour and opacity inherit independently, including a transparent override and separate resets',async({page})=>{
  const edit=async level=>{
    await page.locator('#edit').click();
    await openPanel(page,level,'background',1,0);
  };
  const reset=key=>editor(page).locator('[data-cmd="reset-background_'+key+'"]').click();
  const check=async (first,second,other)=>{
    await page.locator('#run').click();
    await page.mouse.move(0,0);
    for(const [id,fill] of [['1:0',first],['1:1',second],['2:0',other]]){
      const tile=card(page).locator('.tile').filter({has:page.locator('[data-item="'+id+'"]')});
      await expect(tile).toHaveCSS('background-color',fill);
    }
  };
  const global='color(srgb 1 0 0 / 0.6)', group='color(srgb 0 1 0 / 0.8)';
  await edit('global');
  await field(page,'background_color').fill('#ff0000');
  await field(page,'background_opacity').fill('60');
  await openPanel(page,'group','background',1);
  await field(page,'background_color').fill('#00ff00');
  await field(page,'background_opacity').fill('80');
  await openPanel(page,'item','background',1,0);
  await field(page,'background_color').fill('#0000ff');
  await editor(page).locator('[data-scale="style.background_opacity"]').press('Home');
  await expect(field(page,'background_opacity')).toHaveValue('0');
  await check(/\/ 0\)$/,group,global);
  await edit('item');
  await reset('opacity');
  await check('color(srgb 0 0 1 / 0.8)',group,global);
  await edit('item');
  await reset('color');
  await check(group,group,global);
  await edit('group');
  await reset('color');
  await check('color(srgb 1 0 0 / 0.8)','color(srgb 1 0 0 / 0.8)',global);
  await edit('group');
  await reset('opacity');
  await check(global,global,global);
  await edit('global');
  await reset('color');
  await reset('opacity');
  await check('rgb(20, 25, 31)','rgb(20, 25, 31)','rgb(20, 25, 31)');
});
