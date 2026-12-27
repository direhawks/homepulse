import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const demo=pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const slider=page=>page.locator('homepulse-card [data-light="1:0"]');
const calls=page=>page.evaluate(()=>window.sent);

test('Dragging a real slider sends intermediate values while held and supports the keyboard',async({page})=>{
  await page.goto(demo);
  const control=slider(page);
  const {x,y,width,height}=await control.boundingBox();
  await page.mouse.move(x+width*.2,y+height/2);
  await page.mouse.down();
  const first=await control.inputValue();
  await expect(page.locator('#last')).toContainText(first+' %');
  await page.mouse.move(x+width*.8,y+height/2);
  const second=await control.inputValue();
  expect(+second).toBeGreaterThan(+first);
  await expect(page.locator('#last')).toContainText(second+' %');
  await page.mouse.up();
  await control.press('Home');
  await expect(page.locator('#last')).toContainText('1 %');
  await expect(control).toHaveValue('1');
});

// Freeze the clock so load on a runner cannot alter the size of an input burst.
async function setup(page) {
  await page.clock.install({time:new Date('2026-01-01T10:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T10:00:05Z'));
  await page.goto(demo);
  await page.locator('homepulse-card').evaluate(card=>{
    window.sent=[];
    card.hass={...card.hass,callService:async(_domain,_action,data)=>window.sent.push(data.brightness_pct)};
    window.moveToPct=value=>{
      const input=card.shadowRoot.querySelector('[data-light="1:0"]');
      input.value=value;
      input.dispatchEvent(new Event('input',{bubbles:true}));
    };
  });
}

test('Rapid changes are coalesced and release immediately flushes only the last percentage',async({page})=>{
  await setup(page);
  await page.evaluate(()=>{for(let n=40;n<=80;n++) window.moveToPct(n);});
  await page.clock.runFor(90);
  expect(await calls(page)).toEqual([40]);
  await page.clock.runFor(40);
  expect(await calls(page)).toEqual([40,80]);
  await page.evaluate(()=>{window.moveToPct(75);window.moveToPct(68);});
  await slider(page).dispatchEvent('change');
  expect(await calls(page)).toEqual([40,80,68]);
  await page.clock.runFor(300);
  expect(await calls(page)).toEqual([40,80,68]);
});

test('Native fades use the lamp feature flag, honour per-light opt-out and keep the last value',async({page})=>{
  await setup(page);
  for (const [features,duration,seconds] of [
    [32,undefined,0.1], [36,200,0.2], [32,0,null], [4,200,null], [undefined,100,null]
  ]) {
    await page.locator('homepulse-card').evaluate((card,{features,duration})=>{
      window.sent=[];
      const cfg=structuredClone(card.cfg);
      const light=cfg.groups[1].items[0];
      if (duration!==undefined) light.style={transition_ms:duration};
      else delete light.style;
      const states=structuredClone(card.hass.states);
      states[light.entity].attributes.supported_features=features;
      card.hass={...card.hass,states,callService:async(...args)=>window.sent.push(args)};
      card.setConfig(cfg);
      window.moveToPct(40);
      window.moveToPct(60);
    },{features,duration});
    const request=brightness_pct=>['light','turn_on',
      seconds===null ? {brightness_pct} : {brightness_pct,transition:seconds},
      {entity_id:'light.demo_kitchen'}];
    await page.clock.runFor(110);
    expect(await calls(page)).toEqual([request(40)]);
    await page.clock.runFor(20);
    expect(await calls(page)).toEqual([request(40),request(60)]);
    await page.evaluate(()=>window.moveToPct(76));
    await slider(page).dispatchEvent('change');
    expect(await calls(page)).toEqual([request(40),request(60),request(76)]);
    await page.clock.runFor(250);
    expect(await calls(page)).toHaveLength(3);
  }
});

test('Slow HA calls are serialised per slider and a final error restores the actual reading',async({page})=>{
  await setup(page);
  await page.locator('homepulse-card').evaluate(card=>{
    card.hass={...card.hass,callService:(_domain,_action,data,target)=>{
      window.sent.push([target.entity_id,data.brightness_pct]);
      return new Promise((ok,fail)=>{
        if (target.entity_id!=='light.demo_kitchen') ok();
        else if(data.brightness_pct===42) window.done=ok;
        else fail(Error('Light failed'));
      });
    }};
    window.moveToPct(42);
    window.moveToPct(67);
    window.moveToPct(85);
    const other=card.shadowRoot.querySelector('[data-light="1:1"]');
    other.value=53;
    other.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await slider(page).dispatchEvent('change');
  await page.clock.runFor(500);
  const pending=[['light.demo_kitchen',42],['light.demo_dining',53]];
  expect(await calls(page)).toEqual(pending);
  await page.evaluate(()=>window.done());
  expect(await calls(page)).toEqual([...pending,['light.demo_kitchen',85]]);
  await expect(page.locator('homepulse-card [role="alert"]')).toContainText('Light failed');
  await expect(slider(page)).toHaveValue('37');
});

test('A pending brightness update cannot reactivate a light or outlive a cancelled drag',async({page})=>{
  await setup(page);
  for (const reason of ['off','unavailable','cancel','edit','preview','reconfigure','disconnect']) {
    await page.locator('homepulse-card').evaluate(async(card,reason)=>{
      window.sent=[];
      const hass=card.hass;
      window.moveToPct(60);
      await Promise.resolve(); // Let HA acknowledge the first call before scheduling the next.
      window.moveToPct(80);
      if (reason==='off'||reason==='unavailable') {
        card.hass={...hass,states:{...hass.states,'light.demo_kitchen':{state:reason}}};
        card.hass=hass;
      } else if (reason==='cancel') {
        card.shadowRoot.querySelector('[data-light="1:0"]').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}));
      } else if (reason==='edit') {
        card.editMode=true;
        window.moveToPct(71);
        card.editMode=false;
      } else if (reason==='preview') card.preview=true;
      else if (reason==='reconfigure') card.setConfig(card.cfg);
      else card.remove();
    },reason);
    await page.clock.runFor(300);
    expect(await calls(page),reason).toEqual([60]);
    if(reason==='preview') await page.locator('homepulse-card').evaluate(card=>{card.preview=false;});
  }
});

test('Tablet dimming follows reversals even when the finger leaves the rail vertically',async({page})=>{
  await page.goto(demo);
  const input=slider(page);
  await input.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await input.boundingBox();
  const client=await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await page.locator('homepulse-card').evaluate(el=>{
    window.sent=[];
    el.hass={...el.hass,callService:async(_,action,data)=>window.sent.push(data.brightness_pct)};
  });
  const drag=(type,pct,dy)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:pct==null?[]:[
    {x:x+3.5+(width-7)*(pct-1)/99,y:y+height/2+dy}
  ]});
  await drag('touchStart',30,0);
  for(const [pct,dy] of [[32,26],[80,34],[20,-25],[72,10],[35,0]]){
    await drag('touchMove',pct,dy);
    await expect.poll(async()=>Math.abs(Number(await input.inputValue())-pct)).toBeLessThanOrEqual(1);
  }
  await drag('touchEnd');
  expect((await calls(page)).at(-1)).toBe(Number(await input.inputValue()));
});
