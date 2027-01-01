import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const api=runInNewContext(readFileSync(new URL('../src/core.js',import.meta.url),'utf8')+
  '\n({model,hpResolveRules,hpSecondaryColor,hpSuggestedStates,hpLocalIconPath,hpVisibility})');
const item={entity:'sensor.unit',secondary_entity:'sensor.aux'};
const display=(kind,main,aux,lang='da')=>api.model({...item,kind},{
  'sensor.unit':{state:main}, 'sensor.aux':{state:aux}
},lang);
const colors=(owners,state='',n=null)=>({...api.hpResolveRules(owners,state,n)});
const red='#ee6655',green='#46cc88',yellow='#eecc44',blue='#1166ff';

test('Visibility cascades only explicit booleans and leaves inherited fields out of YAML',()=>{
  const all=Object.freeze({show_primary:false,show_secondary:false,show_secondary2:false});
  const group=Object.freeze({show_primary:true,show_secondary:true});
  const item=Object.freeze({show_primary:false,show_secondary:'false',show_secondary2:true});
  assert.deepEqual({...api.hpVisibility(all,group,item)},{show_primary:false,show_secondary:true,show_secondary2:true});
  assert.deepEqual({...api.hpVisibility(group)},{show_primary:true,show_secondary:true});
  assert.deepEqual({...api.hpVisibility({show_primary:null,show_secondary:0})},{});
});

test('Dedicated reading colours coexist with the original text fallback and threshold rules',()=>{
  const all={style:{secondary_color:blue,secondary_entity_color:green}};
  const group={style:{secondary_color:red,secondary2_entity_color:yellow}};
  const item={style:{secondary_entity_color:'bad',thresholds:[{min:80,text:red}]}};
  const text=(source,n)=>api.hpResolveRules([all,group,item],'on',n,source).text;
  assert.equal(text('primary'),red);
  assert.equal(text('secondary'),green);
  assert.equal(text('secondary2'),yellow);
  assert.equal(text('secondary',80),red);
  delete all.style.secondary_entity_color;
  assert.equal(text('secondary'),red);
});

test('Secondary thresholds use only the selected raw value and fall back per scope',()=>{
  const card={style:{secondary_entity_color:blue,secondary_thresholds:[
    {min:25,text:red},{min:-3.5,text:yellow},{min:0,text:green},{min:23,text:'invalid'},null
  ],secondary2_state_colors:[{state:false,text:red},{state:'UNAVAILABLE',text:yellow}]}};
  const group={style:{secondary_thresholds:[{min:22,text:blue}],secondary2_entity_color:green}};
  const button={style:{secondary_state_colors:[{state:'unknown',text:yellow}],
    secondary2_state_colors:[{state:'Off',text:blue}],secondary2_thresholds:'invalid'}};
  const pick=(source,state,n,...owners)=>api.hpSecondaryColor([card,...owners],source,state,n);
  for(const [n,c] of [[-4,blue],[-3.5,yellow],[0,green],[24.99,green],[25,red]]) {
    assert.equal(pick('secondary',String(n),n),c);
  }
  assert.equal(pick('secondary','25',25,group,button),blue);
  assert.equal(pick('secondary','unknown',null,group,button),yellow);
  assert.equal(pick('secondary2','off',null),red);
  assert.equal(pick('secondary2','off',null,group),green);
  assert.equal(pick('secondary2','off',null,group,button),blue);
  assert.equal(pick('secondary2','unavailable',null),yellow);
  assert.equal(pick('secondary2','25',25),undefined);
});

test('Suggested states and rule inputs come from the selected secondary entity, even when hidden',()=>{
  const button={...item,kind:'game',secondary2_entity:'select.stage',show_secondary:false};
  const data={'sensor.unit':{state:'on'},'sensor.aux':{state:'0'},'select.stage':{state:'HEATING',attributes:{options:['Cooling','Heating']}}};
  const suggestions=source=>[...api.hpSuggestedStates([button],data,source)].sort();
  assert.deepEqual(suggestions('secondary'),['unavailable','unknown']);
  assert.deepEqual(suggestions('secondary2'),['cooling','heating','unavailable','unknown']);
  for(const lang of ['da','en']){
    const {inputs}=api.model(button,data,lang);
    assert.deepEqual({...inputs.secondary},{status:'0',numeric:0});
    assert.deepEqual({...inputs.secondary2},{status:'heating',numeric:null});
  }
  delete data['select.stage'];
  assert.equal(api.model(button,data).inputs.secondary2.status,'unavailable');
});

test('Secondary rules on the main line cannot replace icons, labels or the primary status',()=>{
  const owner={style:{state_colors:[{state:'on',icon:blue,label:'Active',text:yellow}],
    secondary_thresholds:[{min:2,text:green,icon:red,label:'Other',icon_source:'mdi:alarm'}]}};
  const resolve=(state,number)=>({...api.hpResolveRules([owner],'on',80,'secondary',{status:state,numeric:number})});
  assert.deepEqual(resolve('2',2),{icon:blue,label:'Active',text:green});
  assert.deepEqual(resolve('unknown',null),{icon:blue,label:'Active',text:yellow});
  const group={style:{secondary_color:red}};
  assert.equal(api.hpResolveRules([owner,group],'on',80,'secondary',{status:'2',numeric:2}).text,green);
  assert.equal(api.hpResolveRules([owner,group],'on',80,'secondary',{status:'1',numeric:1}).text,red);
  assert.deepEqual(colors([owner],'on',80),{icon:blue,label:'Active',text:yellow});
});

test('Alarm merges the two inputs and game phases do not depend on translation or player count',()=>{
  assert.equal(display('alarm','off','on').status,'on');
  assert.equal(display('alarm','off','off').status,'off');
  assert.equal(display('alarm','unavailable','off').status,'unavailable');
  assert.equal(display('alarm','unknown','off').status,'unknown');
  assert.equal(display('alarm','unavailable','on').status,'on');
  for(const lang of ['da','en']){
    for(const state of ['ON','OFF','Starting','Stopping','Updating','unavailable']){
      const m=display('game',state,'3',lang);
      assert.equal(m.status,state.toLowerCase());
      assert.equal(m.numeric,null);
    }
    assert.equal(display('game','ON','0',lang).status,'on');
  }
});

test('Suggested states include HA options, custom states and the relevant lifecycle phases',()=>{
  const keys=api.hpSuggestedStates([{...item,kind:'game'}],{'sensor.unit':{state:'Paused',attributes:{options:['ON','Updating']}}});
  assert.deepEqual([...keys].sort(),['off','on','paused','starting','stopping','unavailable','unknown','updating']);
  assert.ok(!api.hpSuggestedStates([{...item,kind:'server'}],{'sensor.unit':{state:'80'}}).includes('80'));
  assert.equal(display('camera','off','on').status,'active');
  assert.equal(display('camera','on','on').status,'private');
  assert.equal(display('camera','off','off').status,'detection_off');
  assert.equal(display('printer','on','Printing').status,'printing');
});

test('Thresholds follow the actual reading, including power meters, negative temperatures and zero',()=>{
  assert.equal(display('power','off','0').numeric,0);
  assert.equal(display('power','on','47.75').numeric,47.75);
  assert.equal(display('power','on','unavailable').status,'unavailable');
  assert.equal(display('button','-4.2','51').numeric,-4.2);
  assert.equal(display('server','0','').numeric,0);
  for(const n of ['-1','101','unavailable','unknown','0%','NaN','']){
    assert.equal(display('server',n,'').numeric,null);
  }
  assert.equal(display('log','-1','').numeric,null);
  assert.equal(display('log','2.1','').numeric,null);
  const owners=[{style:{thresholds:[{min:80,text:green},{min:0,text:red},{min:30,text:yellow},{min:-5.5,text:blue}]}}];
  for(const [n,c] of [[-5.5,blue],[-0.1,blue],[0,red],[29.99,red],[30,yellow],[79.99,yellow],[80,green],[100,green]]){
    assert.deepEqual(colors(owners,'',n),{text:c});
  }
  for(const n of [null,NaN,Infinity,-10]) assert.deepEqual(colors(owners,'',n),{});
});

test('Rules cascade per channel and reject invalid colours, incomplete rows and empty minima',()=>{
  const global={style:{state_colors:[{state:'ON',text:red,icon:blue}],thresholds:[{min:0,text:blue}]}};
  const group={style:{thresholds:[{min:25,text:green},{min:80,icon:yellow},{min:90,text:'url(invalid)'},null]}};
  const button={style:{state_colors:[{state:'on',icon:red}],thresholds:[{min:'',text:yellow}]}};
  assert.deepEqual(colors([global,group,button],'on'),{text:red,icon:red});
  assert.deepEqual(colors([{style:{state_colors:[{state:false,text:red}]}}],'off'),{text:red});
  assert.deepEqual(colors([global,group],'on',95),{text:green,icon:yellow});
  assert.deepEqual(colors([global,group,button],'on',95),{text:green,icon:red});
  assert.deepEqual(colors([global,group,button],'on',0),{text:blue,icon:red});
  assert.deepEqual(colors([global,group,{style:{secondary_color:yellow}}],'on',40),{text:yellow,icon:blue});
  assert.deepEqual(colors([{style:{thresholds:'bad',state_colors:[null,{state:'x',text:'#12345678',icon:'red'}]}}],'x',10),{});
});

test('State icons follow combined and custom statuses independently of text and tint',()=>{
  const global={style:{state_colors:[
    {state:true,icon_source:'mdi:shield-check',text:green},
    {state:'Updating',icon_source:'/local/icons/patch.png'}
  ]}};
  const group={style:{state_colors:[{state:'on',icon_source:'custom:lamp',icon:blue}]}};
  const button={style:{state_colors:[{state:'on',text:yellow}]}};
  const status=display('alarm','off','on').status;
  assert.deepEqual(colors([global],status),{icon_source:'mdi:shield-check',text:green});
  assert.deepEqual(colors([global,group,button],status),{icon_source:'custom:lamp',text:yellow,icon:blue});
  button.style.state_colors[0].icon_source='mdi:alarm-light';
  assert.deepEqual(colors([global,group,button],status),{icon_source:'mdi:alarm-light',text:yellow,icon:blue});
  assert.deepEqual(colors([global,group,button],display('alarm','off','off').status),{});
  for(const lang of ['da','en']){
    assert.deepEqual(colors([global],display('game','UPDATING','5',lang).status),{icon_source:'/local/icons/patch.png'});
  }
});

test('Each threshold updates only its own channels at inclusive boundaries',()=>{
  const owners=[{style:{state_colors:[{state:'on',icon_source:'mdi:lightbulb'}],thresholds:[
    {min:80,icon:green},{min:30.5,icon_source:'mdi:brightness-6'},
    {min:0,icon_source:'mdi:brightness-4',icon:red},{min:50,text:yellow}
  ]}}];
  assert.deepEqual(colors(owners,'on',null),{icon_source:'mdi:lightbulb'});
  assert.deepEqual(colors(owners,'on',0),{icon_source:'mdi:brightness-4',icon:red});
  assert.deepEqual(colors(owners,'on',30.49),{icon_source:'mdi:brightness-4',icon:red});
  assert.deepEqual(colors(owners,'on',30.5),{icon_source:'mdi:brightness-6',icon:red});
  assert.deepEqual(colors(owners,'on',80),{icon_source:'mdi:brightness-6',icon:green,text:yellow});
});

test('Display labels match raw status in either language, independently of threshold tints',()=>{
  const global={style:{state_colors:[{state:false,label:'Slukket'},{state:'on',label:'Tændt'}]}};
  const item={style:{state_colors:[{state:'on',label:'  ',icon:green},{state:'off',label:['bad']}],
    thresholds:[{min:80,text:red},{min:60,label:'Kraftigt · {value}'}]}};
  for (const lang of ['da','en']) {
    const off=display('light','off','',lang);
    const on=display('light','on','',lang);
    assert.deepEqual(colors([global,item],off.status),{label:'Slukket'});
    assert.deepEqual(colors([global,item],on.status,59),{label:'Tændt',icon:green});
    assert.deepEqual(colors([global,item],on.status,80),{label:'Kraftigt · {value}',icon:green,text:red});
  }
});

test('AffaldDK icons work in inherited rules without allowing other HA routes',()=>{
  const icon_source='/affalddk/img/restaffaldmadaffald.svg';
  const parent={style:{state_colors:[{state:'on',icon_source}]}};
  const threshold=path=>({style:{thresholds:[{min:1,icon_source:path}]}});
  assert.deepEqual(colors([parent],'on'),{icon_source});
  const paper='/affalddk/img/papir.svg';
  assert.deepEqual(colors([parent,threshold(paper)],'on',1),{icon_source:paper});
  for (const path of ['/affalddk/img/','/affalddk/images/papir.svg','/affalddk/img/../other.svg',
    '/affalddk/img/%2e%2e%2fother.svg','/affalddk/img/sub/papir.svg','/api/papir.svg',
    '//affalddk/img/papir.svg','https://example.org/affalddk/img/papir.svg']) {
    assert.deepEqual(colors([parent,threshold(path)],'on',1),{icon_source},path);
  }
});

test('Only www file paths map to HA local URLs, including subfolders and animated images',()=>{
  for (const root of ['/config/www/','config/www/','/www/','www/','/local/']) {
    for (const file of ['fan.gif','power.png','sensor.jpg','lamp.svg']) {
      assert.equal(api.hpLocalIconPath(root+'icons/'+file),'/local/icons/'+file);
    }
    assert.equal(api.hpLocalIconPath(root+'icons/small/a b.webp'),'/local/icons/small/a%20b.webp');
    assert.equal(api.hpLocalIconPath(root+'icons/living room/a  b c.webp'),
      '/local/icons/living%20room/a%20%20b%20c.webp');
    for (const file of ['','../settings','icons/./lamp.png','icons/%2E./lamp.png',
      'icons/..%2flamp.svg','icons\\lamp.gif','icons/"lamp.png']) {
      assert.equal(api.hpLocalIconPath(root+file),null,root+file);
    }
  }
  for (const path of ['/config/icons/lamp.png','/config/www-other/lamp.png','//www/icons/lamp.png',
    'file:///config/www/icons/lamp.png','https://example.org/local/lamp.png']) {
    assert.equal(api.hpLocalIconPath(path),null,path);
  }
});

test('Uploaded bitmaps survive malformed or remote sources in more specific rules',()=>{
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const base={style:{state_colors:[{state:'unavailable',icon_source:png}]}};
  for(const icon_source of ['https://example.org/a.png','//example.org/a.png','<img src=x>',
    'data:image/svg+xml;base64,PHN2Zy8+',['mdi:lamp'],null,'']){
    const local={style:{state_colors:[{state:'unavailable',icon_source,text:red}],thresholds:[{min:0,icon_source}]}};
    assert.deepEqual(colors([base,local],'unavailable'),{icon_source:png,text:red});
    assert.deepEqual(colors([local],'on',1),{});
  }
});

test('Rule backgrounds cascade independently of icon, text and zero opacity',()=>{
  const all={style:{state_colors:[{state:'on',background:blue,background_opacity:40,text:green}]}};
  const group={style:{state_colors:[{state:true,background:yellow}]}};
  const button={style:{state_colors:[{state:'on',background_opacity:0,icon_source:'mdi:music'}]}};
  assert.deepEqual(colors([all,group],'on'),{background:yellow,background_opacity:40,text:green});
  assert.deepEqual(colors([all,group,button],'on'),{background:yellow,background_opacity:0,text:green,icon_source:'mdi:music'});
  assert.deepEqual(colors([all,group,button],'off'),{});
});

test('Background thresholds choose each valid channel and ignore invalid overrides and secondary backgrounds',()=>{
  const owner={style:{thresholds:[
    {min:0,background:green,background_opacity:75},
    {min:50,background:yellow},
    {min:70,background_opacity:0},
    {min:90,background:'var(--bad)',background_opacity:120}
  ],secondary_state_colors:[{state:'on',background:red,background_opacity:15,text:blue}]}};
  assert.deepEqual(colors([owner],'',49),{background:green,background_opacity:75});
  assert.deepEqual(colors([owner],'',50),{background:yellow,background_opacity:75});
  assert.deepEqual(colors([owner],'',90),{background:yellow,background_opacity:0});
  assert.deepEqual({...api.hpResolveRules([owner],'',null,'secondary',{status:'on'})},{text:blue});
  for (const invalid of [-1,101,'',false,NaN,null,'0.5; color:red']) {
    assert.deepEqual(colors([{style:{state_colors:[{state:'on',background_opacity:invalid}]}}],'on'),{});
  }
});
