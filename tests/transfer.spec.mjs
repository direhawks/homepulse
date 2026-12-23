import {test, expect} from '@playwright/test';
import {openPanel, toTree} from './tree.mjs';

const icon='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const buttons=[
  {kind:'button',name:'Jazz',entity:'input_boolean.demo_jazz',icon,
    tap_action:{action:'toggle'},hold_action:{action:'popup',url:'/demo/music',width:77},
    secondary_entity:'sensor.demo_listeners',secondary_name:'Lyttere',
    style:{icon_size:31,state_colors:[{state:'on',label:'Spiller'}]}},
  {kind:'button',name:'Folk',entity:'input_boolean.demo_folk',
    tap_action:{action:'perform-action',perform_action:'script.demo_mix',data:{mix:'folk'}}}
];
const source={language:'da',show_border:false,style:{name_size:17,secondary_thresholds:[{min:2,text:'#aa6600'}]},
  groups:[{title:'Radio <b>FM</b>',layout:'tiles',columns:2,gap_after:12,show_title:false,
    style:{name_color:'#00aa77',state_colors:[{state:'on',background:'#112233'}]},items:buttons}]};
const target={language:'en',style:{name_size:12},groups:[
  {title:'Studio',columns:3,style:{name_color:'#996633',icon_size:22},
    items:[{kind:'button',name:'TV',entity:'switch.demo_tv'}]}
]};

const editor=page=>page.locator('homepulse-card-editor');
const card=page=>page.locator('homepulse-card');
const button=(page,id)=>card(page).locator(`button[data-item="${id}"]`);
const cmd=(root,name)=>root.locator(`[data-cmd="${name}"]`);
const group=(page,g)=>editor(page).locator(`[data-go="group"][data-g="${g}"]`).click();
const changes=page=>page.evaluate(()=>window.changes);

test.beforeEach(async({page})=>{
  await page.setViewportSize({width:336,height:800});
  await page.route('http://ha.test/dashboard',route=>route.fulfill({
    contentType:'text/html',body:'<main style="width:320px"></main>'
  }));
  await page.addInitScript({path:'dist/homepulse-card.js'});
  await page.goto('http://ha.test/dashboard');
});

// Model HA closing one editor, creating another and echoing each saved config.
async function openCard(page,config,user='demo') {
  await page.evaluate(({config,user})=>{
    const column=document.querySelector('main');
    const preview=document.createElement('homepulse-card');
    const editor=preview.constructor.getConfigElement();
    window.changes=[];
    window.calls=[];
    const hass={user:{id:user},callService:(...args)=>window.calls.push(args),states:{
      'input_boolean.demo_jazz':{state:'on'},'input_boolean.demo_folk':{state:'off'},
      'sensor.demo_listeners':{state:'3'},'switch.demo_tv':{state:'off'}
    }};
    editor.hass=preview.hass=hass;
    editor.addEventListener('config-changed',({detail})=>{
      window.changes.push(detail.config);
      editor.setConfig(structuredClone(detail.config));
      preview.setConfig(detail.config);
    });
    column.replaceChildren(editor,preview);
    editor.setConfig(config);
    preview.setConfig(config);
  },{config,user});
}

async function fits(page) {
  for (const host of [editor(page).locator('section'),card(page).locator('ha-card')]) {
    expect(await host.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
}

async function copiedLook(page,id) {
  const first=button(page,id);
  await expect(first.locator('.name')).toHaveCSS('font-size','17px');
  await expect(first.locator('.name')).toHaveCSS('color','rgb(0, 170, 119)');
  await expect(first.locator('.state')).toHaveText('Spiller');
  await expect(first.locator('.extra div')).toHaveCSS('color','rgb(170, 102, 0)');
  await expect(first.locator('.icon img')).toHaveCSS('width','31px');
  await expect(first.locator('..')).toHaveClass(/no-border/);
  await expect(first.locator('..')).toHaveCSS('background-color','rgb(17, 34, 51)');
}

test('A group transfers to another card as an independent group with working actions and inherited appearance',async({page})=>{
  await openCard(page,source);
  await group(page,0);
  await cmd(page,'copy-group').press('Enter');
  expect(await changes(page)).toEqual([]);
  await openCard(page,target);
  await fits(page);
  await cmd(page,'paste-group').click();
  await fits(page);
  expect(await changes(page)).toEqual([]);
  await cmd(page,'paste-keep').click();
  const saved=await changes(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].groups).toHaveLength(2);
  expect(saved[0].groups[0]).toEqual(target.groups[0]);
  expect(saved[0].groups[1]).toMatchObject(source.groups[0]);
  await expect(editor(page).locator('.identity')).toContainText('Radio <b>FM</b>');
  await expect(editor(page).locator('.identity strong b')).toHaveCount(0);
  await expect(card(page).locator('[data-group="1"]')).toHaveCount(0);
  await copiedLook(page,'1:0');
  await fits(page);
  // A fresh frontend has the saved result, but never the old clipboard.
  await page.reload();
  await openCard(page,saved[0]);
  await expect(cmd(page,'paste-group')).toHaveCount(0);
  await copiedLook(page,'1:0');
  await button(page,'1:0').click();
  await expect.poll(()=>page.evaluate(()=>window.calls)).toEqual([
    ['homeassistant','toggle',{}, {entity_id:'input_boolean.demo_jazz'}]
  ]);
  await openPanel(page,'group','background',1);
  await expect(editor(page).locator('[name="show_border"]')).not.toBeChecked();
  await openPanel(page,'group','copy',1);
  await cmd(page,'follow-parent').click();
  const jazz=button(page,'1:0');
  await expect(jazz.locator('..')).not.toHaveClass(/no-border/);
  await expect(jazz.locator('.name')).toHaveCSS('font-size','12px');
  await expect(jazz.locator('.name')).toHaveCSS('color','rgb(0, 170, 119)');
  await expect(jazz.locator('.icon img')).toHaveCSS('width','31px');
});

test('Merging appends in order and leaves the original group and the earlier buttons untouched',async({page})=>{
  const config={...source,groups:[...source.groups,...target.groups]};
  await openCard(page,config);
  await group(page,0);
  await cmd(page,'copy-group').click();
  await toTree(page);
  await group(page,1);
  await cmd(page,'paste-items').click();
  await fits(page);
  await cmd(page,'cancel-paste').click();
  expect(await changes(page)).toEqual([]);
  await expect(button(page,'1:1')).toHaveCount(0);
  await cmd(page,'paste-items').click();
  await cmd(page,'paste-keep').click();
  const saved=await changes(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].groups).toHaveLength(2);
  const [original,merged]=saved[0].groups;
  expect(original).toEqual(source.groups[0]);
  expect({...merged,items:merged.items.slice(0,1)}).toEqual(target.groups[0]);
  expect(merged.items.slice(1)).toMatchObject(buttons);
  await copiedLook(page,'1:1');
  await openPanel(page,'item','item',1,1);
  await editor(page).locator('[name="name"]').fill('Blues');
  await expect(button(page,'1:1').locator('.name')).toHaveText('Blues');
  await expect(button(page,'0:0').locator('.name')).toHaveText('Jazz');
  await openPanel(page,'item','copy',1,1);
  await cmd(page,'follow-parent').click();
  await expect(button(page,'1:1').locator('.name')).toHaveCSS('color','rgb(153, 102, 51)');
  await expect(button(page,'1:1').locator('.icon img')).toHaveCSS('width','31px');
  await copiedLook(page,'0:0');
  expect((await changes(page)).at(-1).groups[0]).toEqual(source.groups[0]);
});

test('A single copied button can follow live destination settings without losing its image, label or actions',async({page})=>{
  await openCard(page,source);
  await editor(page).locator('[data-go="fold"]').click();
  await editor(page).locator('[data-go="item"][data-i="0"]').click();
  await cmd(page,'copy-item').click();
  expect(await changes(page)).toEqual([]);
  await openCard(page,target);
  await expect(cmd(page,'paste-group')).toHaveCount(0);
  await group(page,0);
  await cmd(page,'paste-items').click();
  await cmd(page,'paste-inherit').click();
  const saved=await changes(page);
  expect(saved).toHaveLength(1);
  const items=saved[0].groups[0].items;
  expect(items).toHaveLength(2);
  expect(items[0]).toEqual(target.groups[0].items[0]);
  const {style,...content}=buttons[0];
  expect(items[1]).toMatchObject(content);
  const first=button(page,'0:1');
  await expect(first.locator('.icon img')).toHaveAttribute('src',icon);
  await expect(first.locator('.icon img')).toHaveCSS('width','22px');
  await expect(first.locator('.name')).toHaveCSS('font-size','12px');
  await expect(first.locator('.name')).toHaveCSS('color','rgb(153, 102, 51)');
  await expect(first.locator('.state')).toHaveText('Spiller');
  await expect(first.locator('..')).not.toHaveClass(/no-border/);
  await openPanel(page,'group','sizes',0);
  await editor(page).locator('[name="style.icon_size"]').fill('26');
  await expect(first.locator('.icon img')).toHaveCSS('width','26px');
});

test('Clearing a copy or opening the editor as another HA user cannot paste or change the card',async({page})=>{
  await openCard(page,source);
  await group(page,0);
  await cmd(page,'copy-group').click();
  await toTree(page);
  await expect(cmd(page,'paste-group')).toBeVisible();
  await cmd(page,'clear-clipboard').click();
  await expect(cmd(page,'paste-group')).toHaveCount(0);
  await group(page,0);
  await expect(cmd(page,'paste-items')).toHaveCount(0);
  await cmd(page,'copy-group').click();
  expect(await changes(page)).toEqual([]);
  await openCard(page,target,'other');
  await expect(cmd(page,'paste-group')).toHaveCount(0);
  await group(page,0);
  await expect(cmd(page,'paste-items')).toHaveCount(0);
  expect(await changes(page)).toEqual([]);
});

test('A concurrent editor sees copies immediately and drops pending choices on replacement or account change',async({page})=>{
  await openCard(page,source);
  await group(page,0);
  await page.evaluate(config=>{
    const preview=document.querySelector('homepulse-card');
    const peer=preview.constructor.getConfigElement();
    peer.id='peer';
    peer.hass=preview.hass;
    peer.setConfig(config);
    peer.addEventListener('config-changed',({detail})=>window.changes.push(detail.config));
    document.body.append(peer);
  },target);
  const first=page.locator('main'),peer=page.locator('#peer');
  await expect(cmd(peer,'paste-group')).toHaveCount(0);
  await cmd(first,'copy-group').click();
  await cmd(peer,'paste-group').click();
  await expect(cmd(peer,'paste-keep')).toBeVisible();
  await toTree(first);
  await first.locator('[data-go="item"][data-i="1"]').click();
  await cmd(first,'copy-item').click();
  await expect(cmd(peer,'paste-keep')).toHaveCount(0);
  await expect(cmd(peer,'paste-group')).toHaveCount(0);
  await peer.locator('[data-go="fold"]').click();
  await cmd(peer,'paste-here').click();
  await expect(cmd(peer,'paste-keep')).toBeVisible();
  await peer.evaluate(el=>{el.hass={user:{id:'other'},states:{}};});
  await expect(cmd(peer,'paste-keep')).toHaveCount(0);
  await expect(cmd(peer,'paste-here')).toHaveCount(0);
  await expect(peer).not.toContainText('Folk');
  expect(await changes(page)).toEqual([]);
});
