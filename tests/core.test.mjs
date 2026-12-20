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
