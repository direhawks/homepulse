import {test,expect} from '@playwright/test';

test.use({hasTouch:true});

const card=page=>page.locator('homepulse-card');
const slider=page=>card(page).locator('input[data-volume]');
const calls=page=>page.evaluate(()=>window.sent);
const request=volume_level=>['media_player','volume_set',{volume_level},{entity_id:'media_player.demo_receiver'}];

test.beforeEach(async({page})=>{
  await page.setContent(`<main style="width:430px;display:grid;grid-template-columns:1fr 56px;gap:8px">
    <div id="music" style="height:260px"></div><homepulse-card></homepulse-card>
  </main>`);
  await page.addScriptTag({path:'dist/homepulse-card.js'});
  await card(page).evaluate(el=>{
    window.sent=[];
    el.hass={callService:async(...args)=>window.sent.push(args),states:{
      'media_player.demo_receiver':{state:'playing',attributes:{volume_level:0.3,supported_features:4}}
    }};
    el.setConfig({language:'da',width:'auto',height:'auto',show_name:false,
      show_volume_state:false,show_volume_level:true,style:{volume_orientation:'vertical',
        volume_color:'#40a5d7',volume_rail_color:'#434552',volume_radius:8,volume_height:26},
      groups:[{style:{volume_max:80},items:[
        {kind:'volume',name:'Radio',entity:'media_player.demo_receiver'}
      ]}]});
  });
});

test('A slim volume control tracks its neighbour as the player grows and shrinks',async({page})=>{
  const surface=card(page).locator('ha-card'), range=slider(page);
  await expect(range).toHaveAttribute('aria-orientation','vertical');
  await expect(range).toHaveAccessibleName(/Radio/);
  await expect(card(page).locator('.state')).toHaveText('30%');
  expect(await range.evaluate(input=>['--fill','--rail','--track-radius','--track-height'].map(
    key=>getComputedStyle(input).getPropertyValue(key)))).toEqual(['#40a5d7','#434552','8px','26px']);
  const lengths=[];
  for (const height of [260,390,220]) {
    await page.locator('#music').evaluate((el,h)=>el.style.height=h+'px',height);
    await expect.poll(async()=>(await surface.boundingBox()).height).toBe(height);
    const frame=await surface.boundingBox(), track=await range.boundingBox();
    const icon=await card(page).locator('.icon').boundingBox();
    const status=await card(page).locator('.state').boundingBox();
    expect(frame.width).toBe(56);
    expect(track.width).toBeGreaterThanOrEqual(44);
    expect(track.x).toBeGreaterThanOrEqual(frame.x);
    expect(track.x+track.width).toBeLessThanOrEqual(frame.x+frame.width);
    expect(track.y).toBeGreaterThanOrEqual(icon.y+icon.height);
    expect(track.y+track.height).toBeLessThanOrEqual(status.y);
    expect(status.y+status.height).toBeLessThanOrEqual(frame.y+height);
    expect(await surface.evaluate(el=>[el,...el.querySelectorAll('.group,.tile')].every(
      node=>node.scrollWidth<=node.clientWidth && node.scrollHeight<=node.clientHeight))).toBe(true);
    lengths.push(track.height);
  }
  expect(lengths[1]-lengths[0]).toBeCloseTo(130,0);
  expect(lengths[1]-lengths[2]).toBeCloseTo(170,0);
  expect(await calls(page)).toEqual([]);
});

test('Vertical clicks increase from bottom to top and keyboard volume respects the group limit',async({page})=>{
  const range=slider(page);
  await expect(range).toHaveAttribute('max','80');
  const {width,height}=await range.boundingBox();
  for (const fraction of [0.25,0.75]) {
    await range.click({position:{x:width/2,y:height*(1-fraction)}});
    const value=Number(await range.inputValue());
    expect(Math.abs(value-80*fraction)).toBeLessThanOrEqual(1);
    expect((await calls(page)).at(-1)).toEqual(request(value/100));
  }
  for (const key of ['End','ArrowDown','ArrowUp','Home']) await range.press(key);
  await expect(range).toHaveValue('0');
  expect((await calls(page)).slice(2)).toEqual([request(0.8),request(0.79),request(0.8),request(0)]);
});

test('A real upward touch drag sends live volume without an accidental toggle or page scroll',async({page})=>{
  await page.evaluate(()=>document.body.style.height='200vh');
  const range=slider(page),box=await range.boundingBox();
  const session=await page.context().newCDPSession(page);
  const touch=(type,y)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:y==null?[]:[{x:box.x+box.width/2,y:box.y+box.height*y}]
  });
  await touch('touchStart',0.625);
  await touch('touchMove',0.35);
  await expect.poll(async()=>Number(await range.inputValue())).toBeGreaterThan(45);
  await expect.poll(async()=>(await calls(page)).at(-1)?.[2].volume_level).toBeGreaterThan(0.45);
  await touch('touchMove',0.1);
  await touch('touchEnd');
  const final=Number(await range.inputValue());
  expect(Math.abs(final-72)).toBeLessThanOrEqual(1);
  await expect.poll(async()=>(await calls(page)).at(-1)).toEqual(request(final/100));
  for (const call of await calls(page)) {
    expect(call).toEqual(request(call[2].volume_level));
    expect(call[2].volume_level).toBeLessThanOrEqual(0.8);
  }
  expect(await page.evaluate(()=>scrollY)).toBe(0);
});

test('Hiding the speaker and restoring the horizontal layout leave the range usable',async({page})=>{
  await card(page).evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.groups[0].show_volume_icon=false;
    cfg.groups[0].items[0].style={volume_vertical_width:52};
    el.setConfig(cfg);
  });
  await expect(card(page).locator('.icon')).toBeHidden();
  await expect(card(page).locator('.state')).toBeVisible();
  await expect(slider(page)).toBeEnabled();
  await page.locator('body > main').evaluate(el=>el.style.gridTemplateColumns='1fr 350px');
  await card(page).evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    delete cfg.style.volume_orientation;
    delete cfg.groups[0].show_volume_icon;
    el.setConfig(cfg);
  });
  await expect(card(page).locator('.icon')).toBeVisible();
  await expect(slider(page)).not.toHaveAttribute('aria-orientation','vertical');
  const track=await slider(page).boundingBox();
  expect(track.width).toBeGreaterThan(track.height);
  await slider(page).press('ArrowRight');
  expect(await calls(page)).toEqual([request(0.31)]);
});

test('Preview and unavailable speakers cannot send vertical volume commands',async({page})=>{
  const change=()=>slider(page).evaluate(el=>{
    el.value='70';
    for (const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
  });
  await card(page).evaluate(el=>{el.preview=true;});
  await change();
  await card(page).evaluate(el=>{
    el.preview=false;
    el.hass={...el.hass,states:{'media_player.demo_receiver':{state:'unavailable',attributes:{}}}};
  });
  await expect(slider(page)).toBeDisabled();
  await change();
  expect(await calls(page)).toEqual([]);
});
