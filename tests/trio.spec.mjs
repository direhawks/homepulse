import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';

test('TRIO keeps readings and actions together at Masonry widths', async ({page})=>{
  await page.goto(pathToFileURL('dist/homepulse-demo.html').href);
  const card=page.locator('homepulse-card');
  await card.evaluate(el=>{
    const items=['North','East','West'].map(name=>({kind:'button',name,entity:'sensor.demo_link',
      secondary_entity:'sensor.demo_rate',tap_action:{action:'more-info'}}));
    el.hass={...el.hass,states:{'sensor.demo_link':{state:'Online',attributes:{}},
      'sensor.demo_rate':{state:'↓ 123 ↑ 45 Mbit/s',attributes:{}}}};
    el.setConfig({groups:[{layout:'trio',items}]});
    el.addEventListener('hass-more-info',()=>el.dataset.clicked='yes');
  });
  const units=card.locator('.trio .unit');
  await expect(units).toHaveCount(3);
  for(const width of [360,492]){
    await card.evaluate((el,w)=>el.style.width=w+'px',width);
    await expect.poll(()=>units.evaluateAll(nodes=>new Set(nodes.map(n=>n.getBoundingClientRect().top)).size)).toBe(1);
    expect(await card.locator('.trio .control').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1))).toBe(true);
  }
  await units.first().click();
  await expect(card).toHaveAttribute('data-clicked','yes');
});
