import {test,expect} from '@playwright/test';
import {openPanel} from './tree.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const demo=pathToFileURL(resolve('dist/homepulse-demo.html')).href;
const card=p=>p.locator('homepulse-card');
const editor=p=>p.locator('homepulse-card-editor');
const group={layout:'duo',columns:2,show_title:false,duo_shared:true,duo_divider:true,duo_gap:0,
  duo_background_color:'#19292f',duo_radius:8,style:{min_height:50,icon_size:36,name_size:12,secondary_size:11,padding:4,gap:0},
  items:[
    {kind:'button',name:'Primary',entity:'sensor.demo_primary',icon:'mdi:router-wireless',
      style:{state_colors:[{state:'active',text:'#4cdb87',label:'● Active',icon_source:'mdi:check-circle'},{state:'offline',text:'#ff6268',label:'● Offline',icon_source:'mdi:alert-circle'}]}},
    {kind:'button',name:'Reserve',entity:'sensor.demo_reserve',icon:'mdi:satellite-dish',
      style:{state_colors:[{state:'standby',text:'#69aaf8',label:'● Standby'}]}}
  ]};
const config={type:'custom:homepulse-card',show_card_border:false,groups:[group]};
async function mount(page,width=320,patch={}){
  await page.goto(demo);
  await card(page).evaluate((c,{config,width,patch})=>{
    c.hass={...c.hass,states:{'sensor.demo_primary':{state:'active'},'sensor.demo_reserve':{state:'standby'}}};
    c.setConfig({...config,width,...patch});
  },{config,width,patch});
}
function measure(c){
  return [...c.shadowRoot.querySelectorAll('.tile')].map(t=>{
    const a=t.getBoundingClientRect(),i=t.querySelector('.icon').getBoundingClientRect(),l=t.querySelector('.labels').getBoundingClientRect();
    const box=t.parentElement.getBoundingClientRect();
    return {height:a.height,width:a.width,inside:a.left>=box.left-.1&&a.right<=box.right+.1, iconLeft:i.left,labelLeft:l.left,iconRight:i.right,
      dx:(i.left+l.right-a.left-a.right)/2,dy:(Math.min(i.top,l.top)+Math.max(i.bottom,l.bottom)-a.top-a.bottom)/2,
      top:i.top-a.top,boxWidth:box.width};
  });
}
for(const width of [320,492]){
  test('DUO centres each icon and label as one block at '+width+'px',async({page})=>{
    await mount(page,width);
    await expect(card(page).locator('.duo')).toHaveCount(2);
    for(const t of await card(page).evaluate(measure)){
      expect(t.height).toBeLessThanOrEqual(56);
      expect(t.iconRight).toBeLessThanOrEqual(t.labelLeft);
      expect(Math.abs(t.dx)).toBeLessThan(1);
      expect(Math.abs(t.dy)).toBeLessThan(1);
      expect(t.inside).toBe(true);
    }
    await expect(card(page).locator('.duo-grid')).toHaveCSS('background-color','rgb(25, 41, 47)');
    await expect(card(page).locator('.duo-grid')).toHaveCSS('column-gap','0px');
    await expect(card(page).locator('.duo-first')).toHaveCount(1);
    await expect(card(page).locator('.state').first()).toHaveCSS('color','rgb(76, 219, 135)');
    await expect(card(page).locator('.state').last()).toHaveCSS('color','rgb(105, 170, 248)');
    await card(page).evaluate(c=>c.hass={...c.hass,states:{...c.hass.states,'sensor.demo_primary':{state:'offline'}}});
    await expect(card(page).locator('.state').first()).toHaveText('● Offline');
    await expect(card(page).locator('.state').first()).toHaveCSS('color','rgb(255, 98, 104)');
    await expect(card(page).locator('[data-item="0:0"] ha-icon')).toHaveAttribute('icon','mdi:alert-circle');
  });
}
test('Individual alignment and width override group settings and retain margins',async({page})=>{
  await mount(page,492,{groups:[{...group,duo_shared:false,style:{...group.style,duo_align:'start',min_height:90,duo_vertical_align:'start',margin_left:8,margin_right:8},
    items:[group.items[0],{...group.items[1],style:{...group.items[1].style,duo_align:'end',duo_vertical_align:'end',duo_width:130}}]}]});
  const [a,b]=await card(page).evaluate(measure);
  expect(a.dx).toBeLessThan(-10);expect(b.dx).toBeGreaterThan(5);
  expect(a.dy).toBeLessThan(-10);expect(b.dy).toBeGreaterThan(10);
  expect(b.width).toBeCloseTo(130,0);
  expect(a.inside&&b.inside).toBe(true);
});
test('Auto columns remove vertical divider when wrapping to one column',async({page})=>{
  const g={...group};delete g.columns;
  await mount(page,320,{groups:[g]});
  await expect(card(page).locator('.duo-first')).toHaveCount(1);
  await card(page).evaluate(c=>c.setConfig({...c.cfg,width:180}));
  await expect(card(page).locator('.duo-first')).toHaveCount(2);
});
test('Editor switches layout, saves group and item overrides and resets to inheritance',async({page})=>{
  await page.goto(demo);
  await page.locator('#edit').click();
  await openPanel(page,'group','layout',0);
  const field=name=>editor(page).locator('[name="'+name+'"]');
  await field('group.layout').selectOption('duo');
  await field('group.duo_shared').check();
  await field('group.duo_divider').check();
  await field('group.duo_gap').fill('0');
  await expect(card(page).locator('.duo-grid')).toHaveClass(/duo-shared/);
  await openPanel(page,'group','space',0);
  await field('style.duo_align').selectOption('end');
  await openPanel(page,'item','space',0,0);
  await expect(field('style.duo_align')).toHaveValue('end');
  await field('style.duo_align').selectOption('center');
  await expect(card(page).locator('.duo .control').first()).toHaveCSS('justify-content','center');
  await editor(page).locator('[data-cmd="reset-duo_align"]').click();
  await expect(field('style.duo_align')).toHaveValue('end');
  await expect(card(page).locator('.duo .control').first()).toHaveCSS('justify-content','end');
  await openPanel(page,'group','layout',0);
  await field('group.layout').selectOption('tiles');
  await expect(card(page).locator('.duo')).toHaveCount(0);
});
