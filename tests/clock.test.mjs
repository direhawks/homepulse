import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../src/clock.js',import.meta.url),'utf8');
const load=(intl=Intl)=>runInNewContext(
  '"use strict";\n'+source+'\n({hpClockZones,hpValidZone,hpClockReader})',{Intl:intl}
);
const {hpClockReader}=load();
const midnight=Date.parse('2025-01-01T00:00:00Z');

test('The primary clock uses HA time, with an explicit zone taking precedence even across midnight',()=>{
  const home=hpClockReader({},'da','Europe/Copenhagen');
  assert.equal(home(midnight).time,'01:00:00');
  assert.match(home(midnight).date,/^onsdag (den )?1\. januar 2025$/);
  const other=hpClockReader({time_zone:'America/New_York',locale:'en'},'da','Europe/Copenhagen');
  assert.equal(other(midnight).date,'Tuesday 31 December 2024');
  assert.equal(other(midnight).time,'19:00:00');
  const local=new Date(midnight);
  const expected=[local.getHours(),local.getMinutes(),local.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
  assert.equal(hpClockReader(null,'en')(midnight).time,expected);
});

test('Three extra clocks share a single instant, preserving custom names and fractional offsets',()=>{
  const read=hpClockReader({time_zone:'UTC',locations:[
    {time_zone:'Australia/Sydney'},
    {time_zone:'Asia/Kathmandu',name:'Mountain cabin'},
    {time_zone:'America/New_York'},
    {time_zone:'Asia/Tokyo'}
  ]},'en');
  assert.deepEqual(structuredClone(read(midnight)),{
    time:'00:00:00',date:'Wednesday 1 January 2025',locations:[
      {name:'Sydney',time:'11:00:00'},
      {name:'Mountain cabin',time:'05:45:00'},
      {name:'New York',time:'19:00:00'}
    ]
  });
});

test('12-hour clocks distinguish noon and midnight and respect date and seconds switches',()=>{
  const read=hpClockReader({time_zone:'UTC',format:'12h',show_date:false,show_seconds:false,
    locations:[{time_zone:'Pacific/Auckland'}]},'da');
  assert.equal(read(midnight).time,'12:00 AM');
  assert.equal(read(midnight).date,'');
  assert.equal(read(midnight).locations[0].time,'01:00 PM');
  assert.equal(read(midnight+12*3600_000).time,'12:00 PM');
});

test('Existing clocks follow each location through skipped and repeated daylight saving hours',()=>{
  const read=hpClockReader({time_zone:'Europe/Copenhagen',locations:[{time_zone:'UTC'}]},'en');
  for (const [instant,before,after] of [
    ['2025-03-30T01:00:00Z','01:59:59','03:00:00'],
    ['2025-10-26T01:00:00Z','02:59:59','02:00:00']
  ]) {
    const now=Date.parse(instant);
    assert.equal(read(now-1000).time,before);
    assert.equal(read(now).time,after);
    assert.equal(read(now).locations[0].time,'01:00:00');
  }
});

test('Invalid zones cannot silently substitute the local time or disable valid neighbours',()=>{
  const read=hpClockReader({time_zone:'Invalid/Zone',locations:[null,
    {time_zone:'Invalid/City',name:'Workshop'},{time_zone:'UTC'}]},'en','Asia/Tokyo');
  assert.deepEqual(structuredClone(read(midnight)),{
    time:'—',date:'',locations:[{name:'Workshop',time:'—'},{name:'UTC',time:'00:00:00'}]
  });
  assert.equal(hpClockReader({time_zone:[],locations:'invalid'},'da')(midnight).time,'—');
});

test('Zone choices also work without Intl.supportedValuesOf and ticking reuses the same formatters',()=>{
  let count=0;
  const {hpClockReader,hpClockZones,hpValidZone}=load({DateTimeFormat:class extends Intl.DateTimeFormat {
    constructor(...args){ super(...args); count++; }
  }});
  for(const name of ['UTC','Europe/Copenhagen','Australia/Sydney']){
    assert.ok(hpClockZones().includes(name));
    assert.equal(hpValidZone(name),true);
  }
  for (const invalid of ['',null,'    ','Invalid/City']) assert.equal(hpValidZone(invalid),false);
  const read=hpClockReader({time_zone:'UTC',locations:[{time_zone:'Europe/Paris'}]},'en');
  const initial=count;
  for (let i=0;i<60;i++) read(midnight+i*1000);
  assert.equal(count,initial);
});
