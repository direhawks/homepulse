import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';

const card=page=>page.locator('homepulse-card');
test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date('2026-03-28T22:59:58Z')});
  await page.clock.pauseAt(new Date('2026-03-28T22:59:59.600Z'));
  await page.setContent('<main style="width:360px"><homepulse-card></homepulse-card></main>');
  await page.addScriptTag({path:resolve('dist/homepulse-card.js')});
});

test('All clocks use one aligned tick, track HA time zone changes and resume after reconnect',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    el.setConfig({language:'en',groups:[{items:[
      {kind:'clock',clock:{time_zone:'Europe/Paris',locations:[{time_zone:'Asia/Tokyo'}]}},
      {kind:'clock',clock:{show_seconds:false}}
    ]}]});
    el.hass={states:{},config:{time_zone:'UTC'}};
  });
  const times=c.locator('.clock-time');
  await expect(times).toHaveText(['23:59:59','22:59']);
  await page.clock.runFor(410);
  await expect(times).toHaveText(['00:00:00','23:00']);
  await expect(c.locator('.clock-date')).toHaveText(['Sunday 29 March 2026','Saturday 28 March 2026']);
  await expect(c.locator('.clock-location')).toHaveText('08:00:00 Tokyo');
  await c.evaluate(el=>{el.hass={states:{},config:{time_zone:'Asia/Kathmandu'}};});
  await expect(times).toHaveText(['00:00:00','04:45']);
  const handle=await c.elementHandle();
  await handle.evaluate(el=>el.remove());
  await page.clock.fastForward(62100);
  expect(await handle.evaluate(el=>el.shadowRoot.querySelector('.clock-time').textContent)).toBe('00:00:00');
  await handle.evaluate(el=>document.querySelector('main').append(el));
  await expect(times).toHaveText(['00:01:02','04:46']);
  await c.evaluate(el=>el.setConfig({groups:[{items:[{kind:'clock',clock:{show_seconds:false}}]}]}));
  await page.clock.runFor(58000);
  await expect(times).toHaveText(['04:47']);
});

test('Six faces stay inside narrow tiles and the locally drawn face keeps its accessible time',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const faces=['sans','rounded','serif','mono','condensed','digital'];
    el.setConfig({groups:[{layout:'lights',items:faces.map(font=>({kind:'clock',clock:{
      font,time_zone:'Europe/Paris',time_size:240,date_size:100,location_size:80,format:'12h',
      locations:[{time_zone:'Pacific/Auckland',name:'Aotearoa New Zealand'}]
    }}))}]});
  });
  await expect(c.locator('.clock-digital svg')).toHaveCount(8);
  await expect(c.locator('.control').last()).toHaveAccessibleName(/11:59:59 PM/);
  await expect(c.locator('.clock-digital span')).toHaveText('PM');
  const old=await c.locator('.clock-digital path').last().getAttribute('d');
  await page.clock.runFor(500);
  await expect(c.locator('.clock-digital path').last()).not.toHaveAttribute('d',old);
  await expect(c.locator('.clock-digital span')).toHaveText('AM');
  for (const width of [288,360,492,810]) {
    await c.evaluate((el,w)=>el.parentElement.style.width=w+'px',width);
    expect(await c.locator('.tile,.control,.group,.clock-face').evaluateAll(nodes=>
      nodes.filter(node=>node.scrollWidth>node.clientWidth+1).map(node=>node.className)
    )).toEqual([]);
  }
});

test('Entity-free clocks honour captions, preserve explicit actions and ignore stale entity defaults',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    window.actions=[];
    el.hass={states:{},callService:()=>window.actions.push('service')};
    el.addEventListener('hass-more-info',e=>window.actions.push(e.detail.entityId));
    el.setConfig({show_name:false,groups:[{items:[
      {kind:'clock',entity:'light.demo_reading',name:'Old lamp',icon_tap_action:{action:'toggle'}},
      {kind:'clock',name:'Studio',show_name:true,tap_action:{action:'more-info',entity:'sensor.demo_time'}}
    ]}]});
  });
  await expect(c.locator('.name:visible')).toHaveText(['Studio']);
  await c.locator('.control').first().click();
  await c.locator('.control').last().click();
  expect(await page.evaluate(()=>window.actions)).toEqual(['sensor.demo_time']);
});

test('Masonry allows for clock faces and their extra rows before measuring the card',async({page})=>{
  const heights=await card(page).evaluate(()=>{
    const el=document.createElement('homepulse-card');
    const locations=['Europe/Paris','Africa/Cairo','Asia/Tokyo'].map(time_zone=>({time_zone}));
    return [{show_date:false},{locations},{locations,time_size:130}].map(clock=>{
      el.setConfig({groups:[{items:[{kind:'clock',clock}]}]});
      return el.getCardSize();
    });
  });
  expect(heights[0]).toBeLessThan(heights[1]);
  expect(heights[1]).toBeLessThan(heights[2]);
});

test('WakePulse indicator follows the active state, respects opt-out and fits narrow clocks',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    el.setConfig({language:'da',groups:[{columns:1,items:[{kind:'clock'},{kind:'clock',clock:{show_alarm:false}}]}]});
    el.hass={states:{},config:{time_zone:'UTC'}};
  });
  const icons=c.locator('.wake-icon');
  await expect(icons).toHaveCount(0);
  for(const state of ['on','off','on','unavailable']){
    await c.evaluate((el,state)=>{el.hass={...el.hass,states:{'binary_sensor.wakepulse_alarm':{state}}}},state);
    await expect(icons).toHaveCount(state==='on'?1:0);
    if(state==='on'){
      await expect(icons).toHaveJSProperty('icon','mdi:alarm');
      expect(await icons.evaluate(i=>i.getBoundingClientRect().right<=i.closest('.control').getBoundingClientRect().right+1)).toBe(true);
    }
  }
});

test('WakePulse custom style stays inside a narrow clock',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const clock={alarm_side:'left',alarm_align:'bottom',alarm_color:'#00ff00',alarm_size:28};
    el.setConfig({groups:[{columns:1,items:[{kind:'clock',clock}]}]});
    el.hass={states:{'binary_sensor.wakepulse_alarm':{state:'on'}},config:{time_zone:'UTC'}};
  });
  const icon=c.locator('.wake-icon');
  await expect(icon).toHaveCSS('color','rgb(0, 255, 0)');
  await expect(icon).toHaveCSS('width','28px');
  expect(await icon.evaluate(i=>{
    const r=i.getBoundingClientRect(), f=i.parentElement.getBoundingClientRect();
    return r.left>=i.closest('.control').getBoundingClientRect().left && r.right<=f.left && Math.abs(r.bottom-f.bottom)<1;
  })).toBe(true);
});
