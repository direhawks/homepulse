import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.setContent(`<style>
    .masonry {width:500px}
    .masonry > * {display:block;margin:4px 4px 8px}
    .stack {width:320px;display:flex;flex-direction:column;gap:8px}
    main > div {height:60px}
  </style><main><div></div><homepulse-card></homepulse-card><div></div></main>`);
  await page.addScriptTag({path:'dist/homepulse-card.js'});
});

for (const layout of ['masonry','stack']) {
  test(`Outer margins keep the ${layout} spacing and centre the card in the remaining width`,async({page})=>{
    await page.locator('main').evaluate((el,name)=>el.className=name,layout);
    const config=layout==='masonry'
      ? {card_margin:{bottom:17},groups:[{items:[{kind:'button',name:'Garden'}]}]}
      : {width:'75%',height:125,groups:[{items:[{kind:'volume',entity:'media_player.demo_speaker'}]}]};
    const measure=patch=>page.locator('homepulse-card').evaluate((el,cfg)=>{
      el.setConfig(cfg);
      const surface=el.shadowRoot.querySelector('ha-card').getBoundingClientRect();
      const previous=el.previousElementSibling.getBoundingClientRect();
      const next=el.nextElementSibling.getBoundingClientRect();
      return {
        before:surface.top-previous.bottom, after:next.top-surface.bottom,
        left:surface.left-previous.left, right:previous.right-surface.right,
        width:surface.width,height:surface.height,rows:el.getCardSize()
      };
    },{...config,...patch});
    const initial=await measure({});
    const column=layout==='masonry'?492:320;
    expect(initial).toMatchObject({before:8,after:8,width:layout==='masonry'?492:240});
    if (layout==='stack') expect(initial.height).toBe(125);
    const appearance={margin_top:13,margin_right:12,margin_bottom:37,margin_left:20};
    const width=layout==='masonry'?column-32:216;
    const inset=layout==='masonry'?0:36;
    const spaced=await measure({appearance});
    expect(spaced).toEqual({before:21,after:45,left:20+inset,right:12+inset,
      width,height:initial.height,rows:Math.ceil((initial.height+50)/50)});
    if (layout==='masonry') {
      expect(await measure({appearance,card_margin:{bottom:0}})).toMatchObject({
        before:21,after:45,width,height:initial.height-17
      });
    }
    const centred=(column-32-200)/2;
    expect(await measure({appearance,width:200})).toMatchObject({
      left:20+centred,right:12+centred,width:200
    });
    expect(await measure({appearance:{margin_top:-9,margin_right:120,margin_bottom:75,margin_left:-3},width:'auto'}))
      .toMatchObject({before:8,after:72,left:0,right:64,width:column-64});
    expect(await measure({appearance:{margin_top:0,margin_left:0,margin_right:0,margin_bottom:0}})).toEqual(initial);
    await measure({appearance});
    expect(await measure({})).toEqual(initial);
  });
}

test('Masonry counts both vertical margins before the card is mounted',async({page})=>{
  const rows=await page.evaluate(()=>{
    const el=document.createElement('homepulse-card');
    const groups=[{items:[{kind:'volume',entity:'media_player.demo_speaker'}]}];
    return ['auto',125].flatMap(height=>[{}, {margin_top:15,margin_bottom:20}, {margin_top:35,margin_bottom:25}].map(appearance=>{
      el.setConfig({height,groups,appearance});
      return el.getCardSize();
    }));
  });
  expect(rows).toEqual([1,2,3,3,4,4]);
});
