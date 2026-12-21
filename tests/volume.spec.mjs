import {test,expect} from '@playwright/test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const card=page=>page.locator('homepulse-card');
const slider=page=>card(page).locator('input[type="range"][data-volume="0:0"]');
const label=page=>card(page).locator('[data-item="0:0"] .state');
const calls=page=>page.evaluate(()=>window.sent);
const request=volume_level=>['media_player','volume_set',{volume_level},{entity_id:'media_player.demo_speaker'}];

async function report(page,volume_level,state='idle',supported_features=4) {
  await card(page).evaluate((el,speaker)=>{
    const id=el.cfg.groups[0].items[0].entity;
    el.hass={...el.hass,states:{[id]:speaker}};
  },{state,attributes:{volume_level,supported_features}});
}

async function drag(page,...values) {
  await slider(page).evaluate((el,values)=>{
    for (const value of values) {
      el.value=value;
      el.dispatchEvent(new Event('input',{bubbles:true}));
    }
  },values);
}

test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await card(page).evaluate(el=>{
    window.sent=[];
    el.hass={...el.hass,callService:async(...args)=>window.sent.push(args)};
    el.setConfig({language:'en',groups:[{items:[
      {kind:'volume',entity:'media_player.demo_speaker',name:'Volume'}
    ]}]});
  });
  await report(page,0.3);
});

test('Volume follows external changes and sends zero without toggling or unmuting the speaker',async({page})=>{
  const range=slider(page);
  await expect(range).toBeVisible();
  await expect(range).toHaveAttribute('min','0');
  await expect(range).toHaveAttribute('max','100');
  await expect(range).toHaveValue('30');
  await expect(label(page)).toHaveText('Idle · 30%');
  await card(page).locator('[data-item="0:0"] .name').click();
  await report(page,0.46,'playing');
  await expect(range).toHaveValue('46');
  expect(await calls(page)).toEqual([]);
  await range.press('Home');
  await report(page,0);
  await expect(label(page)).toHaveText('Idle · 0%');
  await expect(range).toBeEnabled();
  await range.press('ArrowRight');
  expect(await calls(page)).toEqual([request(0),request(0.01)]);
});

test('Volume is live during drag and only the latest pending value follows a slow HA response',async({page})=>{
  await card(page).evaluate(el=>{
    el.hass={...el.hass,callService:(...args)=>{
      window.sent.push(args);
      if (window.sent.length===1) return new Promise(resolve=>{window.finish=resolve;});
    }};
  });
  await drag(page,41,53,62);
  expect(await calls(page)).toEqual([request(0.41)]);
  await report(page,0.41);
  await expect(slider(page)).toHaveValue('62');
  await expect(label(page)).toHaveText('Idle · 62%');
  await slider(page).dispatchEvent('change');
  await page.evaluate(()=>window.finish());
  await expect.poll(()=>calls(page)).toEqual([request(0.41),request(0.62)]);
});

test('A group volume limit bounds outgoing commands without rewriting a higher external reading',async({page})=>{
  await report(page,0.8);
  await card(page).evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.style={volume_max:70};
    cfg.groups[0].style={volume_max:55};
    el.setConfig(cfg);
  });
  await expect(slider(page)).toHaveAttribute('max','55');
  await expect(label(page)).toHaveText('Idle · 80%');
  await expect(slider(page)).toHaveAttribute('aria-valuetext','80 %');
  expect(await calls(page)).toEqual([]);
  await report(page,0.2);
  await slider(page).press('End');
  expect(await calls(page)).toEqual([request(0.55)]);
});

test('Single speaker follows Masonry width and keeps one 50px row with a usable touch area',async({page})=>{
  await card(page).evaluate(el=>el.setConfig({...el.cfg,width:'75%'}));
  const surface=card(page).locator('ha-card');
  for(const column of [492,440,355,288,200]) {
    await page.locator('#viewport').evaluate((el,w)=>el.style.width=w+'px',column);
    const bounds=await surface.boundingBox();
    expect(bounds.width).toBeCloseTo(column*0.75,0);
    expect(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const track=await slider(page).boundingBox();
    expect(track.width).toBeGreaterThanOrEqual(60);
    expect(track.height).toBeGreaterThanOrEqual(44);
    expect(track.x+track.width).toBeLessThanOrEqual(bounds.x+bounds.width);
    if (column>=288) {
      expect(bounds.height).toBe(50);
      expect(track.x).toBeGreaterThan((await label(page).boundingBox()).x);
    } else {
      expect(track.y).toBeGreaterThan((await label(page).boundingBox()).y);
    }
  }
});

test('Volume colours and icons follow the live percentage and revert at the inclusive boundary',async({page})=>{
  await card(page).evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.style={volume_color:'#1282de',thresholds:[{min:60,fill:'#fac254',icon_source:'mdi:volume-high'}]};
    cfg.groups[0].style={volume_rail_color:'#123456',volume_radius:0};
    cfg.groups[0].items[0].style={volume_height:18,thresholds:[{min:80,fill:'#ed5623'}]};
    el.setConfig(cfg);
  });
  const range=slider(page);
  const colour=()=>range.evaluate(el=>getComputedStyle(el).getPropertyValue('--fill'));
  expect(await range.evaluate(el=>['--rail','--track-height','--track-radius'].map(
    key=>getComputedStyle(el).getPropertyValue(key)))).toEqual(['#123456','18px','0px']);
  const icon=card(page).locator('[data-item="0:0"] ha-icon');
  expect(await colour()).toBe('#1282de');
  await drag(page,60);
  expect(await colour()).toBe('#fac254');
  await expect(icon).toHaveAttribute('icon','mdi:volume-high');
  await drag(page,82);
  expect(await colour()).toBe('#ed5623');
  await drag(page,59);
  expect(await colour()).toBe('#1282de');
  await expect(icon).toHaveAttribute('icon','mdi:speaker');
});

test('Unavailable, unsupported and editing states block even synthetic volume changes',async({page})=>{
  for (const [state,features] of [['unavailable',4],['idle',8]]) {
    await report(page,0.3,state,features);
    await expect(slider(page)).toBeDisabled();
    await drag(page,90);
    await slider(page).dispatchEvent('change');
  }
  await report(page,0.3);
  await expect(slider(page)).toBeEnabled();
  await card(page).evaluate(el=>{el.editMode=true;});
  await expect(slider(page)).toBeDisabled();
  await drag(page,95);
  await slider(page).dispatchEvent('change');
  expect(await calls(page)).toEqual([]);
});

test('A failed volume command restores the last confirmed reading and reports the error',async({page})=>{
  await card(page).evaluate(el=>{
    el.hass={...el.hass,callService:async()=>{throw Error('Speaker unavailable');}};
  });
  await drag(page,68);
  await expect(card(page).locator('[role="alert"]')).toContainText('Speaker unavailable');
  await expect(slider(page)).toHaveValue('30');
  await expect(label(page)).toHaveText('Idle · 30%');
});
