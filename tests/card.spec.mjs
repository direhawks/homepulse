import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

const file = pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card = page => page.locator('homepulse-card');
const button = (page,index)=>card(page).locator(`[data-item="${index}"]`);
const surface = page=>card(page).locator('ha-card');

test.beforeEach(async({page})=>{
  await page.goto(file);
  await expect(card(page).locator('.control')).toHaveCount(37);
});

test('Masonry column widths reflow without replacing or horizontally clipping controls',async({page})=>{
  for(const w of [288,320,350,375,380,412,440,492,583,736,288]){
    await page.locator('#viewport').evaluate((el,width)=>{
      el.style.width=width+'px';el.style.maxWidth='none';
    },w);
    await expect(surface(page)).toHaveCSS('width',w+'px');
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const dims=await card(page).evaluate(c=>{
      const root=c.shadowRoot, box=root.querySelector('ha-card'), buttons=[...root.querySelectorAll('.control')];
      const rect=el=>el.getBoundingClientRect();
      const clipped=buttons.filter(el=>el.clientWidth<1 || el.scrollWidth>el.clientWidth+1 ||
        rect(el).right>rect(box).right+1 || rect(el).left<rect(box).left-1);
      return [buttons.length,clipped.length,box.scrollWidth<=box.clientWidth+1,c.getCardSize(),Math.ceil(box.offsetHeight/50),
        !root.querySelector('header'),getComputedStyle(root.querySelector('main')).padding];
    });
    expect(dims,`column ${w}${JSON.stringify(dims)}`).toEqual([37,0,true,dims[4],dims[4],true,'0px']);
  }
});

test('Old default headings disappear on upgrade, custom headings and explicit choices survive',async({page})=>{
  const c=card(page);
  const stub=await c.evaluate(el=>el.constructor.getStubConfig(el.hass));
  expect(stub.title).toBeUndefined();
  for (const [title,show_title,visible] of [['Hjem',undefined,false],['Home',undefined,false],
    ['Hjem',true,true],['Mit hus',undefined,true],['Mit hus',false,false],['',true,false]]) {
    await c.evaluate((el,patch)=>el.setConfig({...el.cfg,...patch}),{title,show_title});
    await expect(c.locator('header')).toHaveCount(visible?1:0);
    if (visible) {
      await expect(c.locator('header')).toContainText(title);
      await expect(c.locator('header ha-icon')).toHaveCSS('width','22px');
      await expect(c.locator('header')).toHaveText(title);
    }
  }
});

test('Hiding headings reopens collapsed groups and preserves their names and accessible labels',async({page})=>{
  const c=card(page), first=button(page,'1:0');
  await c.locator('[data-group="1"]').click();
  await expect(first).toBeHidden();
  await c.evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.show_group_titles=false;
    cfg.groups[2].show_title=true;
    el.setConfig(cfg);
  });
  await expect(c.locator('.cap')).toHaveCount(1);
  await expect(c.locator('.cap')).toContainText('Værelse');
  await expect(first).toBeVisible();
  await expect(first).toHaveAccessibleName(/Stuen · Køkken/);
  await c.evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.show_group_titles=true;
    cfg.groups[2].show_title=false;
    el.setConfig(cfg);
  });
  await expect(c.locator('[data-group="2"]')).toHaveCount(0);
  await expect(c.locator('[data-group="1"]')).toHaveAttribute('aria-expanded','true');
  await expect(c.locator('.cap')).toHaveCount(5);
  await expect(first).toBeVisible();
});

test('Group headings only show their names through state changes and collapse',async({page})=>{
  const c=card(page);
  const titles=['Stuen','Værelse','Udendørs','Andre','Enheder','Kameraer'];
  for(const scene of ['away','evening','home']){
    await page.locator('[data-scene="'+scene+'"]').click();
    await c.locator('[data-group="5"]').click();
    await expect(c.locator('.cap')).toHaveText(titles);
    await expect(c.locator('.count')).toHaveCount(0);
    await expect(c.locator('[data-group="5"]')).toHaveAccessibleName('Enheder');
  }
});

test('Group spacing follows the next visible group across columns, mobile and hidden titles',async({page})=>{
  const c=card(page);
  for(const width of [492,320]){
    await c.evaluate((el,width)=>{
      const cfg=structuredClone(el.cfg);
      cfg.width=width;
      cfg.group_gap=18;
      cfg.groups[0].gap_after=0;
      cfg.groups[1].gap_after=24;
      cfg.groups[1].show_title=false;
      cfg.groups[2].gap_after=31;
      cfg.groups.at(-1).gap_after=96;
      el.setConfig(cfg);
    },width);
    const gaps=()=>c.evaluate(el=>{
      const root=el.shadowRoot, boxes=[...root.querySelectorAll('section')].map(e=>e.getBoundingClientRect());
      const [a,b,c,d,e,f,g]=boxes;
      const distance=(first,next)=>next.top===first.top?next.left-first.right:next.top-first.bottom;
      return [b.top-a.bottom,distance(b,c),d.top-Math.max(b.bottom,c.bottom),
        distance(d,e), f.top-Math.max(d.bottom,e.bottom),g.top-f.bottom,
        root.querySelector('main').getBoundingClientRect().bottom-g.bottom].map(Math.round);
    });
    await expect.poll(gaps).toEqual([0,24,31,18,18,18,0]);
    await c.locator('[data-group="5"]').click();
    expect(await gaps()).toEqual([0,24,31,18,18,18,0]);
    await c.locator('[data-group="5"]').click();
  }
});

test('Empty groups add no space and do not break a pair or the original button indices',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.width=492;
    cfg.groups=[cfg.groups[1],{items:[],gap_after:96},cfg.groups[2],{items:[]}];
    cfg.group_gap=0;
    el.setConfig(cfg);
  });
  await expect(c.locator('section')).toHaveCount(2);
  await expect(button(page,'2:0')).toBeVisible();
  const rects=await c.locator('section').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
  expect(rects[0].right).toBeCloseTo(rects[1].left);
  expect(rects[0].top).toBe(rects[1].top);
});

test('Card margins surround all groups and Masonry uses the remaining content width',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>el.setConfig({...el.cfg,width:440,card_margin:{top:12,right:42,bottom:9,left:28}}));
  await expect(c.locator('main')).toHaveCSS('padding','12px 42px 9px 28px');
  const pair=c.locator('section.half');
  const tops=()=>pair.evaluateAll(sections=>sections.slice(0,2).map(el=>el.getBoundingClientRect().top));
  const stacked=await tops();
  expect(stacked[1]).toBeGreaterThan(stacked[0]);
  await c.evaluate(el=>el.setConfig({...el.cfg,card_margin:{left:0}}));
  await expect(c.locator('main')).toHaveCSS('padding','0px');
  const sideBySide=await tops();
  expect(sideBySide[0]).toBe(sideBySide[1]);
});

test('Global style applies field by field across groups and respects explicit zero',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.style={name_size:15,secondary_size:13,icon_size:24,name_color:'#123456',margin_left:8,padding:5,gap:6};
    cfg.groups[1].items[0].style={name_size:19,margin_left:0,padding:0,icon_color:'#ff5566'};
    el.setConfig(cfg);
  });
  const tile=id=>c.locator('.tile').filter({has:page.locator('[data-item="'+id+'"]')});
  for (const id of ['0:0','1:0','1:1','6:0']) {
    const b=button(page,id), local=id==='1:0';
    await expect(b.locator('.name')).toHaveCSS('font-size',local?'19px':'15px');
    await expect(b.locator('.name')).toHaveCSS('color','rgb(18, 52, 86)');
    await expect(b.locator('.state')).toHaveCSS('font-size','13px');
    await expect(b.locator('.icon ha-icon')).toHaveCSS('width','24px');
    await expect(tile(id)).toHaveCSS('margin-left',local?'0px':'8px');
    await expect(tile(id)).toHaveCSS('padding-top',local?'0px':'5px');
  }
  await c.evaluate(el=>el.setConfig({...el.cfg,style:{...el.cfg.style,name_size:17,icon_size:30}}));
  await expect(button(page,'1:0').locator('.name')).toHaveCSS('font-size','19px');
  await expect(button(page,'1:0').locator('.icon ha-icon')).toHaveCSS('width','30px');
  await expect(button(page,'1:1').locator('.name')).toHaveCSS('font-size','17px');
  expect(await c.evaluate(el=>el.cfg.groups[1].items[1].style)).toBeUndefined();
});

test('Button, group and global styles remain separate when applied in different combinations',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const cfg=structuredClone(el.cfg);
    cfg.style={icon_size:20,secondary_size:13,name_color:'#1188ff',gap:6};
    cfg.groups[1].style={icon_size:28,secondary_size:16,gap:0};
    cfg.groups[1].items[0].style={icon_size:34};
    cfg.groups[5].style={name_color:'#f8cc44',secondary_size:14};
    el.setConfig(cfg);
  });
  for(const [id,icon,second,gap,color] of [
    ['1:0',34,16,0,'rgb(17, 136, 255)'],['1:1',28,16,0,'rgb(17, 136, 255)'],
    ['2:0',20,13,6,'rgb(17, 136, 255)'],['5:0',20,14,6,'rgb(248, 204, 68)']
  ]) {
    const b=button(page,id);
    await expect(b.locator('.icon ha-icon')).toHaveCSS('width',icon+'px');
    await expect(b.locator('.state')).toHaveCSS('font-size',second+'px');
    await expect(b.locator('.labels')).toHaveCSS('gap',gap+'px');
    await expect(b.locator('.name')).toHaveCSS('color',color);
  }
});

test('Large icons, fonts and maximum margins keep readable controls on a narrow column',async({page})=>{
  await card(page).evaluate(c=>{
    const config=structuredClone(c.cfg);
    for(const n of [0,1,5]){
      const item=config.groups[n].items[0];
      item.name='Langt navn til en knap';
      item.secondary2_name='Luftfugtighed i stuen';
      item.secondary2_entity='sensor.demo_humidity';
      item.style={name_size:36,secondary_size:36,icon_size:96,margin_top:64,margin_bottom:64,
        margin_left:64,margin_right:64,padding:64,gap:64,icon_gap:64,min_height:320,radius:64};
    }
    config.width=288;
    c.setConfig(config);
  });
  await expect.poll(()=>surface(page).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  for (const id of ['0:0','1:0','5:0']) {
    const b=button(page,id);
    expect(await b.locator('.labels').evaluate(t=>t.clientWidth>32&&t.scrollWidth<=t.clientWidth+1)).toBeTruthy();
    expect(await b.evaluate(t=>t.scrollWidth<=t.clientWidth+1)).toBeTruthy();
  }
});

test('Oversized YAML styles are bounded and wrap within auto and fixed groups on narrow cards',async({page})=>{
  const c=card(page);
  await c.evaluate(el=>{
    const item={kind:'button',name:'WWW',entity:'switch.demo_fan',secondary_entity:'switch.demo_tv'};
    el.setConfig({width:288,card_margin:{left:64,right:64},
      style:{padding:20,margin_left:20,margin_right:20,icon_size:999,name_size:999,secondary_size:999},
      groups:[{items:[item]},{columns:6,style:{name_size:80,secondary_size:80},items:Array(6).fill(item)}]});
  });
  const large=button(page,'0:0');
  await expect(large.locator('.name')).toHaveCSS('font-size','160px');
  await expect(large.locator('.extra')).toHaveCSS('font-size','160px');
  await expect(large).toHaveCSS('--icon','512px');
  expect(await c.locator('.control').evaluateAll(nodes=>nodes.every(el=>
    el.scrollWidth<=el.clientWidth+1 && el.querySelector('ha-icon').clientWidth<=el.clientWidth+1))).toBe(true);
  expect(await surface(page).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
});

test('Stacking maximum card and button margins leaves enough room for the text',async({page})=>{
  const c=card(page);
  for (const width of [288,320,440]) {
    await c.evaluate((el,width)=>el.setConfig({...el.cfg,width,
      card_margin:{top:64,right:64,bottom:64,left:64},
      style:{margin_left:64,margin_right:64,padding:64,icon_size:96,name_size:36,secondary_size:36}
    }),width);
    await expect.poll(()=>c.evaluate(el=>{
      const buttons=[...el.shadowRoot.querySelectorAll('.control')];
      return buttons.filter(b=>b.clientWidth>=44 && b.scrollWidth<=b.clientWidth+1).length;
    })).toBe(37);
    await expect(c.locator('main')).toHaveCSS('padding','64px');
    expect(await surface(page).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
  }
});

test('Brightness goes live before release and HA updates preserve the active slider',async({page})=>{
  const c=card(page),slider=c.locator('[data-light="1:0"]');
  await c.evaluate(el=>{
    window.calls=[];
    el.hass={...el.hass,callService:async(...a)=>window.calls.push(a)};
  });
  await slider.evaluate(s=>{
    s.value='66';s.dispatchEvent(new Event('input',{bubbles:true}));
    window.lastSlider=s;
  });
  const expected=[['light','turn_on',{brightness_pct:66},{entity_id:'light.demo_kitchen'}]];
  expect(await page.evaluate(()=>window.calls)).toEqual(expected);
  await c.evaluate(el=>{
    const states=el.hass.states;
    el.hass={...el.hass,states:{...states,unrelated:{state:'5'}}};
    el.hass={...el.hass,states:{...states,'light.demo_kitchen':{state:'on',attributes:{brightness:125}}}};
  });
  expect(await slider.evaluate(s=>s===window.lastSlider)).toBeTruthy();
  await expect(slider).toHaveValue('66');
  await expect(button(page,'1:0')).toContainText('66 %');
  await slider.dispatchEvent('change');
  expect(await page.evaluate(()=>window.calls)).toEqual(expected);
});

test('A tap toggles a light once, a hold shows info without switching it',async({page})=>{
  const light=button(page,'1:0');
  await light.click();await expect(light).toContainText('Slukket');
  await expect(card(page).locator('[data-group="1"]')).toHaveText('Stuen');
  await light.click({delay:620});
  await expect(page.locator('#modal')).toBeVisible();
  await expect(page.locator('#dialog-txt')).toContainText('light.demo_kitchen');
  await page.locator('#close').click();
  await expect(light).toContainText('Slukket');
  await light.click();
  await expect(light).toContainText('37 %');
});

test('Double-tap consumes the pending single tap, and edit mode sends no service calls',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    cfg.groups[1].items[0].double_tap_action={action:'more-info'};
    c.setConfig(cfg);
  });
  await button(page,'1:0').dblclick();
  await expect(page.locator('#modal')).toBeVisible();
  await page.locator('#close').click();
  await page.waitForTimeout(360);
  await expect(button(page,'1:0')).toContainText('37 %');
  await page.locator('#edit').click();
  await button(page,'0:1').click();
  await page.locator('homepulse-card-editor [data-part="item"]').click();
  await expect(page.locator('homepulse-card-editor [name="name"]')).toHaveValue('Alarm');
  await expect(button(page,'0:1')).toContainText('Fra');
});

test('Camera privacy wins over detection and system faults never look healthy',async({page})=>{
  const camera=button(page,'6:0');
  await page.locator('#detection').selectOption('off');
  await expect(camera).toContainText('Personfilter fra');
  await camera.click();
  await expect(camera).toContainText('Privat');
  await expect(card(page).locator('[data-group="6"]')).toHaveText('Kameraer');
  await page.locator('#detection').selectOption('unavailable');
  await expect(camera).toContainText('Ukendt');
  await page.locator('#health').selectOption('warning');
  await expect(button(page,'0:3')).toContainText('3');
  await expect(button(page,'0:4')).toContainText('Fejl');
  await expect(button(page,'5:7')).toContainText('Ping fejl');
  await page.locator('#health').selectOption('unknown');
  await expect(button(page,'0:4')).toContainText('Ukendt');
});

test('Script transition, real countdown, battery, hold target and local navigation',async({page})=>{
  const game=button(page,'0:2');
  await game.click();
  await expect(game).toContainText('Starter…');
  await game.click();
  await expect(game).toContainText('Til (2)');
  await page.locator('#printer').selectOption('printing');
  await expect(button(page,'5:3')).toContainText(/1 t 2[34] min/);
  await button(page,'5:3').click({delay:610});
  await expect(page.locator('#dialog-txt')).toContainText('98.5 W');
  await page.locator('#close').click();
  await page.locator('#battery input').press('Home');
  await expect(button(page,'5:2')).toContainText('0 %');
  await button(page,'0:3').click();
  await expect(page.locator('#dialog-txt')).toContainText('/config/logs');
  expect(page.url()).toEqual(file);
});

test('YAML export, validation and restore are local and keep the last valid card',async({page})=>{
  const traffic=[];
  page.on('request',req=>{if(/^https?:/.test(req.url()))traffic.push(req.url());});
  await page.locator('#config').click();
  const code=page.locator('#code');
  const original=await code.inputValue();
  expect(parse(original).groups).toHaveLength(7);
  await code.fill('groups: [');
  await page.locator('#apply').click();
  await expect(page.locator('#feedback')).toHaveClass('bad');
  await expect(card(page).locator('.control')).toHaveCount(37);
  await code.fill('title: Mit hus\n'+original);
  await page.locator('#apply').click();
  await expect(card(page).locator('header')).toContainText('Mit hus');
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  const contents=await readFile(await file.path(),'utf8');
  expect(parse(contents).title).toEqual('Mit hus');
  await page.reload();
  await expect(card(page).locator('header')).toContainText('Mit hus');
  await page.locator('#reset').click();await page.locator('#choices').getByText('Nulstil').click();
  await expect(card(page).locator('header')).toHaveCount(0);
  expect(traffic).toEqual([]);
});

test('Mobile and laptop demos keep their tools inside the viewport in each layout',async({page})=>{
  for(const width of [320,375,430,768,786,820,960,1280]){
    await page.setViewportSize({width,height:820});
    for(const mode of ['narrow','masonry','wide']){
      await page.locator('#viewport-mode').selectOption(mode);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),{timeout:1000}).toBeLessThan(2);
      await expect.poll(()=>surface(page).evaluate(el=>el.scrollWidth-el.clientWidth),{timeout:1000}).toBeLessThan(2);
    }
  }
});

test('Collapse and restore groups while a scenario changes, then switch the alarm via its script',async({page})=>{
  const c=card(page);
  await c.locator('[data-group="1"]').click();
  await expect(button(page,'1:0')).toBeHidden();
  await page.locator('[data-scene=away]').click();
  await expect(c.locator('[data-group="1"]')).toHaveText('Stuen');
  await expect(button(page,'0:1')).toContainText('Til');
  await button(page,'0:1').click();
  await expect(button(page,'0:1')).toContainText('Fra');
  await c.locator('[data-group="1"]').click();
  await expect(button(page,'1:0')).toContainText('Slukket');
  await page.locator('[data-scene=evening]').click();
  await expect(button(page,'5:0')).toContainText('208,4 W');
  await expect(button(page,'1:0')).toContainText('14 %');
  await page.locator('[data-scene=home]').click();
  await expect(button(page,'1:0')).toContainText('37 %');
});

test('An explicitly disabled icon does not trigger a script, but the button name still works',async({page})=>{
  await card(page).evaluate(c=>{
    const cfg=structuredClone(c.cfg);
    cfg.groups[0].items[1].icon_tap_action={action:'none'};
    c.setConfig(cfg);
  });
  const alarm=button(page,'0:1');
  const box=await alarm.locator('.icon').boundingBox();
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await expect(page.locator('#last')).toContainText('Ikontryk er slået fra');
  await expect(alarm).toContainText('Fra');
  await alarm.locator('.name').click();
  await expect(alarm).toContainText('Til');
});
