import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/core.js', import.meta.url), 'utf8');
const load = (window = {}) => runInNewContext(
  '"use strict";\n' + source + '\n({esc, model, getAction, executeAction})', { CustomEvent, window }
);
const { esc, model, getAction } = load();
const reading = (state, attributes = {}) => ({ state, attributes });
const item = { entity: 'switch.unit', secondary_entity: 'sensor.a', secondary2_entity: 'sensor.b' };
const states = (main, a, b) => ({
  [item.entity]: reading(main),
  [item.secondary_entity]: reading(a),
  [item.secondary2_entity]: reading(b)
});
const as = (kind, main, a, b, now) => model({ ...item, kind }, states(main, a, b), 'da', now);

test('Volume uses the player level for thresholds even when playback or percentage text is hidden', () => {
  const player = { kind: 'volume', entity: 'media_player.demo_speaker' };
  const hass = { [player.entity]: reading('playing', { volume_level: 0.396, supported_features: 12 }) };
  const volume = options => model({ ...player, ...options }, hass, 'da');
  assert.equal(volume().value, 'Afspiller · 40%');
  assert.equal(volume().canSlide, true);
  assert.equal(volume({ show_volume_state: false }).value, '40%');
  assert.equal(volume({ show_volume_level: false }).value, 'Afspiller');
  for (const options of [{ show_primary: false }, { show_volume_level: false, show_volume_state: false }]) {
    const result = volume(options);
    assert.equal(result.showValue, false);
    assert.equal(result.numeric, 40);
    assert.equal(result.status, 'playing');
    assert.equal(result.canSlide, true);
  }
  for (const key of ['tap_action', 'hold_action', 'double_tap_action', 'icon_tap_action']) {
    assert.equal(getAction(player, key).action, 'none');
    assert.equal(getAction({ ...player, [key]: { action: 'more-info' } }, key).action, 'more-info');
  }
});

test('Only usable media player levels enable volume control, including a real zero', () => {
  const volume = (volume_level, state = 'paused', entity = 'media_player.demo_speaker') =>
    model({ kind: 'volume', entity }, { [entity]: reading(state, { volume_level }) }, 'en');
  assert.equal(volume(0).value, 'Paused · 0%');
  assert.equal(volume(0).canSlide, true);
  assert.equal(volume(1).value, 'Paused · 100%');
  for (const level of [null, undefined, '', false, -0.01, 1.01, 'bad', NaN]) {
    assert.equal(volume(level).canSlide, false);
    assert.equal(volume(level).value, 'Paused');
  }
  for (const state of ['off', 'unavailable', 'unknown']) {
    assert.equal(volume(0.7, state).canSlide, false);
    assert.equal(volume(0.7, state).numeric, null);
  }
  assert.equal(volume(0.3, 'on', 'light.demo_light').canSlide, false);
});

test('Two extra readings keep independent names, zeroes, units and locale', () => {
  const button = { ...item, kind: 'button', secondary_name: 'Temp', secondary2_name: 'RH' };
  const data = states('on', '0.0', '31.5');
  data['sensor.a'].attributes.unit_of_measurement = '°C';
  data['sensor.b'].attributes.unit_of_measurement = '%';
  assert.deepEqual([...model(button, data, 'da').lines], ['Temp · 0,0 °C', 'RH · 31,5 %']);
  assert.deepEqual([...model(button, data, 'en').lines], ['Temp · 0.0 °C', 'RH · 31.5 %']);
  const other = { ...button, secondary_name: 'A', secondary2_name: 'B' };
  assert.deepEqual([...model(other, {}, 'en').lines], ['A · Unknown', 'B · Unknown']);
  assert.equal(model(button, data, 'en').lines[0], 'Temp · 0.0 °C');
});

test('Each entity can be hidden without changing status, readings or the other labels', () => {
  const data = states('1', '0', 'off');
  for (const show_primary of [true,false]) {
    for (const show_secondary of [true,false]) {
      for (const show_secondary2 of [true,false]) {
        const m = model({...item,secondary_name:'A',secondary2_name:'B',show_primary,show_secondary,show_secondary2},data,'en');
        assert.equal(m.showValue,show_primary);
        assert.deepEqual([...m.lines],[show_secondary && 'A · 0',show_secondary2 && 'B · Off'].filter(Boolean));
        assert.equal(m.numeric,1);
        assert.equal(m.status,'1');
      }
    }
  }
});

test('Hiding a secondary reading preserves the underlying meter, alarm and camera logic', () => {
  const hidden = {...item,secondary_name:'Sensor',show_secondary:false,show_secondary2:false};
  const power = model({...hidden,kind:'power'},states('on','15.7'));
  assert.equal(power.showValue,false);
  assert.equal(power.numeric,15.7);
  assert.equal(model({...hidden,kind:'power',secondary_entity:''},states('42')).showValue,true);
  for (const [kind,second,status] of [['alarm','on','on'],['camera','off','detection_off']]) {
    const m = model({...hidden,kind},states('off',second));
    assert.equal(m.status,status);
    assert.equal(m.showValue,true);
    assert.equal(m.lines.length,0);
  }
});

test('Player count and server status can each stand alone, including zero players', () => {
  const game = {...item,kind:'game',show_secondary2:false};
  const data = states('ON','0');
  const count = model({...game,show_primary:false},data);
  assert.equal(count.showValue,false);
  assert.deepEqual([...count.lines],['0']);
  const status = model({...game,show_secondary:false},data);
  assert.equal(status.value,'Til');
  assert.equal(status.lines.length,0);
  assert.equal(model({...game,show_primary:false},states('OFF','2')).lines.length,0);
});

test('Hiding an unnamed printer countdown restores the stage and never shows stale data while off', () => {
  const printer = {...item,kind:'printer',show_primary:false};
  const now = Date.parse('2026-03-01T10:00:00Z');
  const end = '2026-03-01T10:30:00Z';
  const data = states('on','printing',end);
  const stage = model({...printer,show_secondary2:false},data,'en',now);
  assert.equal(stage.showValue,true);
  assert.equal(stage.value,'Printing');
  const time = model({...printer,show_secondary:false},data,'en',now);
  assert.equal(time.showValue,false);
  assert.deepEqual([...time.lines],['30 min']);
  const off = model(printer,states('off','printing',end),'en',now);
  assert.equal(off.showValue,false);
  assert.equal(off.status,'off');
  assert.equal(off.lines.length,0);
});

test('User text is escaped for both text and attribute contexts', () => {
  assert.equal(esc(`<img src=x onerror="x">&'`), '&lt;img src=x onerror=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(esc(0), '0');
  assert.equal(esc(null), '');
});

test('Light scales Home Assistant 0–255 brightness, hides stale values when off and preserves non-dimmable on', () => {
  const light = (state, n) => model({ kind: 'light', entity: 'light.unit' },
    { 'light.unit': reading(state, { brightness: n }) }, 'da');
  for (const [level, pct] of [[255, 100], [128, 50], [95, 37], [1, 1]]) {
    assert.equal(light('on', level).value, pct + ' %');
    assert.equal(light('on', level).brightness, pct);
  }
  assert.equal(light('off', 255).value, 'Slukket');
  assert.equal(light('off', 255).brightness, 0);
  assert.equal(light('on').value, 'Tændt');
  assert.equal(light('on', '9999').brightness, 0);
  assert.equal(light('unavailable').disabled, true);
});

test('Power follows the meter even when the switch is off, without duplicating consumed fields', () => {
  const button = { ...item, kind: 'power', secondary_name: 'Power', secondary2_name: 'Aux' };
  const display = model(button, states('off', '0', 'on'), 'en');
  assert.equal(display.value, 'Power · 0.0 W');
  assert.equal(display.tone, 'muted');
  assert.deepEqual([...display.lines], ['Aux · On']);
  assert.equal(as('power', 'on', '123.47').value, '123,5 W');
  for (const invalid of ['', 'NaN', '12 volts', 'unknown', '1e500', null]) {
    assert.equal(as('power', 'on', invalid).value, '— W');
  }
});

test('Battery input rejects missing or out-of-range data instead of reporting 0%', () => {
  for (const n of ['', '100.1', '-1', 'unavailable', null, undefined]) {
    assert.equal(as('server', n).value, '— %');
    assert.equal(as('server', n).disabled, true);
  }
  assert.equal(as('server', '0').value, '0 %');
  assert.equal(as('server', '99.8').value, '100 %');
});

test('Alarm is armed if either source is on, disarmed only when both are off', () => {
  for (const [a, b, status] of [
    ['on', 'off', 'Til'], ['off', 'on', 'Til'], ['unknown', 'on', 'Til'],
    ['on', 'unavailable', 'Til'], ['off', 'off', 'Fra'],
    ['off', 'unknown', 'Ukendt'], ['unavailable', 'off', 'Ukendt']
  ]) assert.equal(as('alarm', a, b).value, status);
  assert.equal(as('alarm', 'off', 'unknown').disabled, true);
});

test('Camera privacy wins over detection and missing data never becomes a green signal', () => {
  for (const [privacy, detector, tone] of [
    ['on', 'off', 'red'], ['on', 'unknown', 'red'], ['off', 'OFF', 'gold'],
    ['off', 'high', 'green'], ['off', 'unavailable', 'muted'], ['unknown', 'on', 'muted']
  ]) assert.equal(as('camera', privacy, detector).tone, tone);
  assert.equal(as('camera', 'on').icon, 'mdi:cctv-off');
  assert.equal(as('camera', 'off', 'on').icon, 'mdi:cctv');
  assert.equal(model({ ...item, kind: 'camera', icon: '/local/custom.png' }, states('on')).icon, '/local/custom.png');
});

test('Game transitions block re-entry. Player count appears only while running, including zero', () => {
  for (const phase of ['Starting', 'Stopping', 'unavailable', 'crashed']) {
    assert.equal(as('game', phase, '1').disabled, true);
  }
  assert.equal(as('game', 'OFF', '12').value, 'Fra');
  assert.equal(as('game', 'ON', '0').value, 'Til (0)');
  assert.equal(as('game', 'on', '-1').value, 'Til');
  assert.equal(as('game', 'on', 'unknown').disabled, false);
  assert.equal(as('game', 'ON', 'unknown').value, 'Til');
});

test('Printer countdown rounds up, uses time zone, ticks without sensor updates and stops at zero', () => {
  const now = Date.parse('2026-03-01T10:00:00Z');
  const end = '2026-03-01T12:00:01+01:00';
  const display = tick => as('printer', 'on', 'printing', end, now + tick).value;
  assert.equal(display(0), '1 t 1 min');
  assert.equal(display(60000), '1 t 0 min');
  assert.equal(display(120000), '59 min');
  assert.equal(display(3700000), '0 min');
  assert.equal(as('printer', 'on', 'printing', 'bad', now).value, 'Printer');
  assert.equal(as('printer', 'on', 'printing', '1234', now).value, 'Printer');
  assert.equal(as('printer', 'off', 'printing', end, now).value, 'Slukket');
  assert.equal(as('printer', 'on', 'idle', end, now).tone, 'green');
  const named = model({ ...item, kind: 'printer', secondary_name: 'State', secondary2_name: 'Left' },
    states('on', 'printing', end), 'en', now);
  assert.equal(named.value, 'State · Printing');
  assert.deepEqual([...named.lines], ['Left · 1 h 1 min']);
});

test('Health indicators distinguish problems from unknown data', () => {
  for (const [kind, good, bad] of [
    ['lock', 'locked', 'unlocked'], ['ping', 'on', 'off'], ['log', '0', '2'], ['backup', 'All good', 'error']
  ]) {
    assert.equal(as(kind, good).tone, 'green');
    assert.equal(as(kind, bad).tone, 'red');
    assert.equal(as(kind, 'unavailable').tone, 'muted');
  }
  assert.equal(as('log', 'not a number').value, 'Ukendt');
});

test('Gesture defaults and explicit none never fall through to an unintended toggle', () => {
  const light = { ...item, kind: 'light' };
  assert.equal(getAction(light, 'tap_action').action, 'toggle');
  assert.equal(getAction(light, 'hold_action').action, 'more-info');
  assert.equal(getAction(light, 'double_tap_action').action, 'none');
  assert.equal(getAction({ ...light, tap_action: {action:'none'} }, 'tap_action').action, 'none');
  assert.equal(getAction({ ...item, kind: 'power' }, 'hold_action').entity, item.secondary_entity);
  assert.equal(getAction({ ...item, kind: 'lock' }, 'tap_action').action, 'more-info');
});

function harness() {
  const host = new EventTarget();
  const window = new EventTarget();
  const calls = [];
  const paths = [];
  const prompts = [];
  const hass = {
    language: 'en', states: states('on', '0', '1'),
    callService: async (...args) => { calls.push(structuredClone(args)); }
  };
  window.history = { pushState: (_, __, path) => paths.push(path) };
  window.confirm = text => { prompts.push(text); return false; };
  const { executeAction } = load(window);
  const run = (action, config = item) => executeAction(hass, host, action, config);
  return { host, window, hass, calls, paths, prompts, run };
}

test('Popup actions work without an entity, honour confirmation and never navigate or call a service',async()=>{
  const {host,run,calls,paths,prompts}=harness();
  const opened=[];
  host.openPopup=options=>opened.push(structuredClone(options));
  const button={kind:'button',name:'Greenhouse',show_name:false};
  const action={action:'popup',url:' /garden?mode=light#day '};
  await run({...action,confirmation:'Open controls?'},button);
  assert.deepEqual(prompts,['Open controls?']);
  await run(action,button);
  await run({...action,title:'Humidity',width:100,height:20},button);
  assert.deepEqual(opened,[
    {path:'/garden?mode=light#day',title:'Greenhouse',width:80,height:90},
    {path:'/garden?mode=light#day',title:'Humidity',width:100,height:20}
  ]);
  assert.deepEqual(calls,[]);
  assert.deepEqual(paths,[]);
});

test('Popup paths and dimensions are validated before the frame is built from YAML',async()=>{
  const {host,run}=harness();
  let opened=0;
  host.openPopup=()=>opened++;
  for (const url of [undefined,{},'','https://example.org','//example.org','/\\example.org','/\t/example.org','javascript:void(0)','data:text/html,test']) {
    await assert.rejects(run({action:'popup',url}),/local path/);
  }
  for (const invalid of [{width:19},{width:100.1},{height:101},{height:'20px'}]) {
    await assert.rejects(run({action:'popup',url:'/garden',...invalid}),/Invalid action/);
  }
  assert.equal(opened,0);
});

test('More-info targets the configured sensor or script and does not execute it', async () => {
  const { host, calls, run } = harness();
  const opened = [];
  host.addEventListener('hass-more-info', event => {
    opened.push([event.detail.entityId, event.bubbles, event.composed]);
  });
  await run({action: 'more-info', entity: 'script.control'});
  await run(getAction({ ...item, kind:'power' }, 'hold_action'));
  await run({action: 'none'});
  assert.deepEqual(opened, [['script.control', true, true], ['sensor.a', true, true]]);
  assert.equal(calls.length, 0);
});

test('Toggle and action requests send the intended entity, data and target exactly once', async () => {
  const { run, calls } = harness();
  await run({action:'toggle'});
  const request = {action:'perform-action', perform_action:'light.turn_on',
    data:{brightness_pct:38}, target:{entity_id:'light.zone'}};
  await run(request);
  assert.deepEqual(calls, [
    ['homeassistant', 'toggle', {}, {entity_id:item.entity}],
    ['light', 'turn_on', {brightness_pct:38}, {entity_id:'light.zone'}]
  ]);
});

test('Service calls stop on canceled confirmation, unknown state, busy server or invalid operation', async () => {
  const { run, calls, prompts, hass } = harness();
  await run({ action:'toggle', confirmation:{text:'Continue?'} });
  assert.deepEqual(prompts, ['Continue?']);
  await assert.rejects(run({action:'javascript'}), /Invalid action/);
  await assert.rejects(run({action:'perform-action', perform_action:'not.a.service'}), /Invalid action/);
  await assert.rejects(run({action:'perform-action', perform_action:'test.run', data:'oops'}), /Invalid action/);
  hass.states = states('starting');
  await assert.rejects(run({action:'perform-action', perform_action:'script.run'}, { ...item, kind:'game' }), /not ready/);
  hass.states = states('unavailable');
  await assert.rejects(run({action:'toggle'}), /not ready/);
  assert.equal(calls.length, 0);
});

test('Service failures propagate to the card for display', async () => {
  const { run, hass } = harness();
  hass.callService = async () => { throw new Error('device offline'); };
  await assert.rejects(run({action:'toggle'}), /device offline/);
});

test('Internal navigation notifies the HA router. A simulator can cancel without changing history', async () => {
  const { run, host, window, paths } = harness();
  let changed = 0;
  window.addEventListener('location-changed', () => { changed++; });
  const action = {action:'navigate', navigation_path:'/dashboard/status?tab=errors'};
  await run(action);
  host.addEventListener('hp-navigate', event => event.preventDefault());
  await run(action);
  assert.deepEqual(paths, ['/dashboard/status?tab=errors']);
  assert.equal(changed, 1);
  for (const invalid of ['https://example.org', '//example.org', '/\\example.org', '/\t/example.org', 'javascript:void(0)']) {
    await assert.rejects(run({...action, navigation_path:invalid}), /Invalid action/);
  }
});

test('WakePulse opens on this clock without changing route or hold action', async () => {
  const {executeAction}=load();
  const clock={kind:'clock',tap_action:{action:'wakepulse_menu'},hold_action:{action:'perform-action',perform_action:'script.demo'}};
  const host=new EventTarget();
  host.lang='da';
  const tap=getAction(clock,'tap_action');
  await assert.rejects(executeAction({},host,tap,clock),/Installér WakePulse/);
  let path;
  host.addEventListener('hp-navigate',e=>{path=e.detail.path;e.preventDefault()});
  await executeAction({},host,tap,clock);
  assert.equal(path,'/wakepulse');
  assert.equal(getAction(clock,'hold_action').perform_action,'script.demo');
});
