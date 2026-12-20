import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const api=runInNewContext(readFileSync(new URL('../src/core.js',import.meta.url),'utf8')+
  '\n({model,hpResolveColors,hpSuggestedStates})');
const item={entity:'sensor.unit',secondary_entity:'sensor.aux'};
const display=(kind,main,aux,lang='da')=>api.model({...item,kind},{
  'sensor.unit':{state:main}, 'sensor.aux':{state:aux}
},lang);
const colors=(owners,state='',n=null)=>({...api.hpResolveColors(owners,state,n)});
const red='#ee6655',green='#46cc88',yellow='#eecc44',blue='#1166ff';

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
