import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = ['core','clock','transfer'].map(name =>
  readFileSync(new URL('../src/'+name+'.js', import.meta.url),'utf8')).join('\n');
const {copy,paste,owners,hpResolveRules,hpVisibility,hpSecondaryColor} = runInNewContext(source +
  '\n({copy:hpCopySelection,paste:hpPasteSelection,owners:hpStyleOwners,hpResolveRules,hpVisibility,hpSecondaryColor})',
  {structuredClone});

test('A snapshot includes only the selected items and remains independent across edits and repeated pastes',()=>{
  const action = {action:'perform-action',perform_action:'script.demo_play',data:{tracks:['Jazz','Folk']}};
  const card = {title:'Unrelated',groups:[
    {items:[{name:'Sibling'},{name:'Radio',tap_action:action}]},
    {title:'Other',items:[]}
  ]};
  const clip = copy(card,0,1);
  assert.doesNotMatch(JSON.stringify(clip),/Unrelated|Sibling|Other/);
  action.data.tracks.pop();
  assert.ok(paste(card,clip,0));
  assert.ok(paste(card,clip,1));
  const first = card.groups[0].items.at(-1), second = card.groups[1].items[0];
  assert.deepEqual(first,second);
  assert.ok(!('style_parents' in first));
  first.tap_action.data.tracks[0] = 'Rock';
  assert.deepEqual(second.tap_action.data.tracks,['Jazz','Folk']);
  assert.deepEqual(clip.group.items[0].tap_action.data.tracks,['Jazz','Folk']);
  assert.deepEqual(action.data.tracks,['Jazz']);
});

test('New groups keep explicit layout, inherited spacing and visibility without touching other groups',()=>{
  const group = {layout:'lights',columns:7,half:true,title:'Bench',items:[{kind:'light'}]};
  const card = {show_group_titles:false,group_gap:0,show_primary:false,groups:[group]};
  const target = {group_gap:17,groups:[{title:'Existing',items:[{}]}]};
  const clip = copy(card,0);
  assert.ok(paste(target,clip));
  const pasted = target.groups[1];
  const {style_parents,...layout} = pasted;
  assert.deepEqual(layout,{...group,show_title:false,gap_after:0});
  assert.equal(style_parents.length,1);
  assert.equal(hpVisibility(...owners(target,pasted,pasted.items[0])).show_primary,false);
  assert.equal(target.groups[0].title,'Existing');
  assert.ok(paste(target,clip,null,false));
  assert.deepEqual(target.groups[2],group);
  assert.deepEqual(clip.group,group);
});

test('Keeping buttons preserves per-channel rule order and default tints through multiple transfers',()=>{
  const source = {style:{thresholds:[{min:60,text:'#ff0000'}],secondary2_thresholds:[{min:4,text:'#123456'}]},
    show_border:false,groups:[{style:{thresholds:[{min:10,text:'#00ff00'}]},items:[
      {icon:'/local/icons/demo.png',style:{state_colors:[{state:'on',label:'Ready'}]}},{}
    ]}]};
  const card = {style:{icon_color:'#ff6600'},groups:[{show_border:true,
    style:{thresholds:[{min:0,background:'#ffffff'}]},items:[]}]};
  const dest = card.groups[0];
  assert.ok(paste(card,copy(source,0),0));
  const layers = owners(card,dest,dest.items[0]);
  assert.deepEqual({...hpResolveRules(layers,'on',80)},{text:'#00ff00',label:'Ready'});
  assert.equal(hpSecondaryColor(layers,'secondary2','6',6),'#123456');
  assert.equal(hpVisibility(...layers).show_border,false);
  const size = JSON.stringify(dest.items[0]).length;
  for (let i=0; i<4; i++) {
    const clip = copy(card,0,0);
    dest.items.length = 0;
    assert.ok(paste(card,clip,0));
    assert.equal(JSON.stringify(dest.items[0]).length,size);
    const saved = owners(card,dest,dest.items[0]);
    assert.deepEqual({...hpResolveRules(saved,'on',80)},{text:'#00ff00',label:'Ready'});
  }
});

test('Destination colours and sizes remain live while labels, conditional images and device settings survive',()=>{
  const origin = {style:{volume_max:47,volume_orientation:'vertical',transition_ms:0,
    thresholds:[{min:20,icon_source:'mdi:volume-low'},{min:90,label:'High'}]},groups:[{
      show_name:false,style:{thresholds:[{min:70,label:'Loud'}],state_colors:[{state:'playing',label:'Music'}]},
      items:[{kind:'volume',show_media_player:true,style:{icon_size:77,
        state_colors:[{state:'playing',icon_source:'/local/icons/demo.gif',text:'#aabbcc'}]}},
        {kind:'light',entity:'light.demo',style:{slider_color:'#000000'}}]
    }]};
  const target = {style:{volume_max:100},groups:[{show_name:true,style:{
    state_colors:[{state:'playing',text:'#abcdef'}]},items:[]}]};
  assert.ok(paste(target,copy(origin,0),0,false));
  const dest = target.groups[0], [speaker,light] = dest.items;
  const layers = owners(target,dest,speaker);
  assert.equal(hpVisibility(...layers).show_name,true);
  assert.deepEqual({...hpResolveRules(layers,'playing',0)},
    {label:'Music',icon_source:'/local/icons/demo.gif',text:'#abcdef'});
  assert.deepEqual({...hpResolveRules(layers,'playing',95)},
    {label:'Loud',icon_source:'mdi:volume-low',text:'#abcdef'});
  assert.equal(speaker.style.volume_max,47);
  assert.equal(speaker.style.volume_orientation,'vertical');
  assert.equal(speaker.style.icon_size,undefined);
  assert.equal(speaker.style.transition_ms,undefined);
  assert.equal(light.style.transition_ms,0);
  assert.equal(light.style.slider_color,undefined);
  assert.equal(light.style.volume_max,undefined);
});

test('Clock content, theme images and secondary bindings survive a change of appearance',()=>{
  const clock = {time_zone:'UTC',locations:[{time_zone:'Asia/Tokyo',name:'Office'}],show_seconds:false,format:'12h'};
  const theme = {kind:'theme',theme_icon_on:'mdi:palette',theme_icon_off:'mdi:palette-outline'};
  const sensor = {entity:'sensor.demo',secondary_entity:'sensor.level',secondary2_entity:'sensor.power'};
  const group = {title:'Lab',columns:3,items:[{kind:'clock',clock:{...clock,font:'digital',date_size:25}},theme,sensor]};
  const card = {groups:[]};
  assert.ok(paste(card,copy({groups:[group]},0),null,false));
  assert.deepEqual(card.groups[0],{...group,items:[{kind:'clock',clock},theme,sensor]});
});

test('Invalid and empty transfers are atomic, and an empty group can be inserted as a new group',()=>{
  const card = {groups:[{items:[{}]},{items:[]}]};
  const initial = structuredClone(card);
  const button = copy(card,0,0);
  const empty = copy(card,1);
  assert.equal(copy(card,0,4),null);
  assert.equal(copy(card,3),null);
  assert.equal(paste(card,button),false);
  assert.equal(paste(card,empty,0),false);
  assert.equal(paste(card,button,5),false);
  assert.equal(paste(card,null,1),false);
  assert.equal(paste(card,{kind:'group',card:{},group:{items:[{},null]}},0),false);
  assert.deepEqual(card,initial);
  assert.ok(paste(card,empty));
  assert.equal(card.groups.length,3);
});
