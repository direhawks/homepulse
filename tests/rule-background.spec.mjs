import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'yaml';
import {openPanel} from './tree.mjs';

const demo=pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card=page=>page.locator('homepulse-card');
const panel=(page,kind)=>page.locator(`homepulse-colors [data-kind="${kind}"]`);
const orange='rgb(255, 152, 0)';
const transparent=/\/ 0\)$|^rgba\(0, 0, 0, 0\)$/;

test('A group rule highlights only the active buttons, preserving PNG artwork and the player animation',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setContent('<homepulse-card style="width:430px"></homepulse-card>');
  await page.addScriptTag({path:resolve('dist/homepulse-card.js')});
  const c=card(page);
  const {png,gif}=await c.evaluate(el=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=12;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#22ccaa';
    ctx.fillRect(0,0,6,12);
    ctx.fillStyle='#5533cc';
    ctx.fillRect(6,0,6,12);
    const png=canvas.toDataURL();
    const gif='data:image/gif;base64,R0lGODlhAQABAPAAAIfe7AAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAFwAAACwAAAAAAQABAAACAkQBACH5BAAXAAAALAAAAAABAAEAgGYzmQAAAAICRAEAOw==';
    const player={kind:'button',entity:'media_player.demo_music',icon:png,show_name:false,
      style:{state_colors:[{state:'playing',icon_source:gif},{state:'on',background_opacity:0}]}};
    const buttons=Array.from({length:5},(_,i)=>({kind:'button',name:'Mix '+i,
      entity:'input_boolean.demo_mix_'+i,icon:png,tap_action:{action:'toggle'}}));
    const states=Object.fromEntries(buttons.map(b=>[b.entity,{state:'off'}]));
    states[player.entity]={state:'playing'};
    el.hass={states,callService:async(domain,service,data,{entity_id:id})=>{
      if (domain!=='homeassistant' || service!=='toggle') throw Error('Unexpected service');
      const current=el.hass.states;
      el.hass={...el.hass,states:{...current,[id]:{state:current[id].state==='on'?'off':'on'}}};
    }};
    el.setConfig({style:{background_opacity:0},groups:[{columns:6,show_primary:false,
      style:{state_colors:[{state:'on',background:'#FF9800'}]},items:[player,...buttons]}]});
    return {png,gif};
  });
  const tiles=c.locator('.tile');
  const fills=()=>tiles.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
  const before=await fills();
  expect(before).toEqual(Array(6).fill(expect.stringMatching(transparent)));
  const player=tiles.first().locator('.icon img');
  await expect(player).toHaveAttribute('src',gif);
  for(let i=1;i<=5;i++){
    const tile=tiles.nth(i);
    await tile.locator('.control').click();
    await page.mouse.move(0,0);
    expect(await fills()).toEqual(before.map((color,n)=>n===i?orange:color));
    await expect(tile.locator('.icon img')).toHaveAttribute('src',png);
    await expect(tile.locator('.icon img')).toBeVisible();
    await expect(tile.locator('.image-mask')).toBeHidden();
    await expect(player).toHaveAttribute('src',gif);
    await tile.locator('.control').click();
    await page.mouse.move(0,0);
    expect(await fills()).toEqual(before);
  }
  await c.evaluate(el=>{
    const id=el.cfg.groups[0].items[0].entity;
    el.hass={...el.hass,states:{...el.hass.states,[id]:{state:'paused'}}};
  });
  await expect(player).toHaveAttribute('src',png);
  await c.evaluate(el=>{
    const id=el.cfg.groups[0].items[0].entity;
    el.hass={...el.hass,states:{...el.hass.states,[id]:{state:'on'}}};
  });
  await expect(tiles.first()).toHaveCSS('background-color',transparent);
  await expect(player).toHaveAttribute('src',png);
});

test('State fill and zero opacity survive YAML and can reset separately without losing the text rule',async({page})=>{
  await page.goto(demo);
  const open=async()=>{
    await page.locator('#edit').click();
    await openPanel(page,'item','rules',0,1);
    await panel(page,'state_colors').locator('summary').click();
  };
  await open();
  const alarm=card(page).locator('.tile:has([data-item="0:1"])');
  const initial=await alarm.evaluate(el=>getComputedStyle(el).backgroundColor);
  const off=panel(page,'state_colors').locator('[data-rule="off"]');
  const bg=off.locator('[data-channel="background"]');
  const alpha=off.locator('[data-channel="background_opacity"]');
  const number=alpha.locator('input[type=number]');
  const slider=alpha.locator('input[type=range]');
  await off.locator('[data-channel=text] [data-hex]').fill('#aaddbb');
  await bg.locator('[data-hex]').fill('#ff9800');
  await expect(alarm).toHaveCSS('background-color',orange);
  await number.fill('35');
  await expect(slider).toHaveValue('35');
  await expect(alarm).toHaveCSS('background-color',/\/ 0\.35\)$/);
  await slider.press('Home');
  await expect(number).toHaveValue('0');
  await expect(alarm).toHaveCSS('background-color',transparent);
  await page.locator('#config').click();
  const config=parse(await page.locator('#code').inputValue());
  expect(config.groups[0].items[1].style.state_colors)
    .toEqual([{state:'off',text:'#aaddbb',background:'#ff9800',background_opacity:0}]);
  await page.locator('#apply').click();
  await page.reload();
  await expect(alarm).toHaveCSS('background-color',transparent);
  await open();
  await expect(slider).toHaveValue('0');
  await alpha.locator('button').click();
  await expect(alarm).toHaveCSS('background-color',orange);
  await bg.locator('button').click();
  await expect(alarm).toHaveCSS('background-color',initial);
  expect(await card(page).evaluate(el=>el.cfg.groups[0].items[1].style.state_colors))
    .toEqual([{state:'off',text:'#aaddbb'}]);
});

test('A numeric fill reverts to the regular tile background when a reading drops below its threshold',async({page})=>{
  await page.goto(demo);
  await page.locator('#edit').click();
  await openPanel(page,'item','rules',5,2);
  const thresholds=panel(page,'thresholds');
  await thresholds.locator('summary').click();
  const tile=card(page).locator('.tile:has([data-item="5:2"])');
  const initial=await tile.evaluate(el=>getComputedStyle(el).backgroundColor);
  await thresholds.locator('[data-new]').fill('80');
  await thresholds.locator('[data-add]').click();
  await thresholds.locator('[data-rule="80"] [data-channel=background] input[type=color]').fill('#ff9800');
  await expect(tile).toHaveCSS('background-color',orange);
  await card(page).evaluate(el=>{
    const id=el.cfg.groups[5].items[2].entity;
    el.hass={...el.hass,states:{...el.hass.states,[id]:{state:'79'}}};
  });
  await expect(tile).toHaveCSS('background-color',initial);
});
