// The editor and the card use the same pixel ranges, including YAML overrides.
const hpTextRange = [9, 160];
const hpIconRange = [12, 512];
const hpVolumeDefaults = {
  volume_orientation:'horizontal', volume_vertical_width:56,
  volume_max:100, volume_width:50, volume_height:30, volume_radius:12,
  volume_color:'#4355b9', volume_rail_color:'#232740'
};

function hpWidthPercent(value) {
  const match=typeof value==='string' && /^([1-9]\d?|100)%$/.exec(value.trim());
  return match ? Number(match[1]) : null;
}

// Keep the original item keys and copy only explicit choices, including false.
const hpVisibilityKeys = ['show_name','show_primary','show_secondary','show_secondary2','show_volume_icon','show_volume_state','show_volume_level','show_border'];
function hpVisibility(...owners) {
  const result = {};
  for (const owner of owners) {
    for (const key of hpVisibilityKeys) {
      if (typeof owner?.[key] === 'boolean') result[key] = owner[key];
    }
  }
  return result;
}

// Home Assistant state is input only. Never write optimistic values back to hass.states.
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function hpNumber(raw) {
  const s = String(raw ?? '').trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function hpReading(entity) {
  const s = String(entity?.state ?? '').trim();
  return /^(unknown|unavailable|none|null|nan)$/i.test(s) ? '' : s;
}

function hpStatus(entity) {
  if (!entity || String(entity.state).trim().toLowerCase()==='unavailable') return 'unavailable';
  return hpReading(entity).toLowerCase() || 'unknown';
}

// Some YAML readers parse an unquoted on/off as a boolean.
function hpStateKey(value) {
  if (typeof value==='boolean') return value ? 'on' : 'off';
  return String(value ?? '').trim().toLowerCase();
}

// Home Assistant LightEntityFeature.TRANSITION, combinable with other flags.
function hpSupportsTransition(entity) {
  return Boolean(entity?.attributes?.supported_features & 32);
}

function hpMediaState(status,lang) {
  const labels={
    idle:['Inaktiv','Idle'],playing:['Afspiller','Playing'],paused:['På pause','Paused'],
    buffering:['Indlæser','Buffering'],standby:['Standby','Standby'],on:['Tændt','On'],
    off:['Slukket','Off'],unavailable:['Utilgængelig','Unavailable'],unknown:['Ukendt','Unknown']
  };
  return Object.hasOwn(labels,status) ? labels[status][lang==='en'?1:0] : status;
}

function hpVolumeLabel(item,status,pct,lang) {
  const parts=[];
  if (item.show_volume_state!==false) parts.push(hpMediaState(status,lang));
  if (item.show_volume_level!==false && pct!=null) parts.push(pct+'%');
  return parts.join(' · ');
}

function hpTimeLeft(end, now, da) {
  // Date.parse accepts bare years and malformed numeric inputs. Require an actual timestamp.
  const text = String(end ?? '').trim();
  const time = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) ? Date.parse(text) : NaN;
  if (!Number.isFinite(time)) return '';
  const minutes = Math.max(0, Math.ceil((time - now) / 60000));
  const hours = Math.floor(minutes / 60);
  return (hours ? hours + (da ? ' t ' : ' h ') : '') + minutes % 60 + ' min';
}

function model(item, states = {}, lang = 'da', now = Date.now(), themeOn = false) {
  // The selector is a local control. An update entity describes a HACS
  // release, so its availability or on/off state must never drive this tile.
  if (item.kind==='theme') {
    const status=themeOn?'on':'off';
    return {value:lang==='da'?(themeOn?'Til':'Fra'):(themeOn?'On':'Off'), valueSource:'primary',
      showValue:item.show_primary!==false, playerSuffix:'', readings:{}, inputs:{}, lines:[],
      tone:themeOn?'green':'gold', icon:item.icon || 'mdi:palette-outline',
      on:themeOn,disabled:false,brightness:0,canSlide:false,status,numeric:null};
  }
  const da = lang === 'da';
  const unknown = da ? 'Ukendt' : 'Unknown';
  const yn = yes => yes ? (da ? 'Til' : 'On') : (da ? 'Fra' : 'Off');
  const label = (name, value) => (name ? name + ' · ' : '') + value;
  const decimal = value => da ? value.replace('.', ',') : value;
  const plain = entity => {
    const raw = hpReading(entity);
    if (!raw) return unknown;
    if (/^(on|off)$/i.test(raw)) return yn(raw.toLowerCase() === 'on');
    const unit = entity.attributes?.unit_of_measurement;
    return (hpNumber(raw) === null ? raw : decimal(raw)) + (unit ? ' ' + unit : '');
  };

  const main = states[item.entity];
  const secondary = states[item.secondary_entity];
  const extra = states[item.secondary2_entity];
  const raw = hpReading(main);
  const state = raw.toLowerCase();
  // Match style rules before applying localisation, units or player counts.
  let status = hpStatus(main);
  let numeric = hpNumber(raw);
  const sub = hpReading(secondary);
  const mode = sub.toLowerCase();
  const attrs = main?.attributes || {};
  const name = item.secondary_name;
  const readings = {};
  let valueSource = 'primary';
  let playerSuffix = '';
  // Keep the sensors active for rules and actions. Visibility follows the
  // entity supplying the text, even when it occupies the main status line.
  const showPrimary = item.show_primary !== false;
  const showSecondary = item.show_secondary !== false;
  const showSecondary2 = item.show_secondary2 !== false;
  let on = state === 'on';
  let disabled = Boolean(item.entity) && !raw;
  let icon = attrs.icon || 'mdi:gesture-tap-button';
  let tone = on ? 'gold' : 'muted';
  let value = plain(main);
  let brightness = 0;
  let canSlide = false;
  let used = false;
  let used2 = false;

  switch (item.kind) {
    case 'light': {
      icon = attrs.icon || (on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline');
      disabled = !['on', 'off'].includes(state);
      const n = hpNumber(attrs.brightness);
      if (on && n !== null && n > 0 && n <= 255) brightness = Math.max(1, Math.round(100 * n / 255));
      numeric = brightness || null;
      canSlide = brightness>0;
      value = disabled ? unknown : brightness ? brightness + ' %'
        : on ? (da ? 'Tændt' : 'On') : (da ? 'Slukket' : 'Off');
      break;
    }
    case 'volume': {
      icon = attrs.icon || 'mdi:speaker';
      const level = hpNumber(attrs.volume_level);
      const available = !!raw && state!=='off' && /^media_player\.[a-z0-9_]+$/.test(item.entity);
      numeric = available && level!==null && level>=0 && level<=1 ? Math.round(level*100) : null;
      // MediaPlayerEntityFeature.VOLUME_SET. A valid level of zero is adjustable.
      canSlide = numeric!==null && (attrs.supported_features==null || !!(attrs.supported_features & 4));
      value = hpVolumeLabel(item,status,numeric,lang);
      break;
    }
    case 'power': {
      used = true;
      icon = attrs.icon || 'mdi:power-plug';
      const source = item.secondary_entity ? secondary : main;
      if (item.secondary_entity) valueSource = 'secondary';
      const n = hpNumber(hpReading(source));
      numeric = n;
      if (n === null) status = hpStatus(source);
      const unit = source?.attributes?.unit_of_measurement || 'W';
      value = label(name, (n === null ? '—' : decimal(n.toFixed(1))) + ' ' + unit);
      break;
    }
    case 'camera': {
      // The switch controls privacy, so "on" means private and "off" means live.
      disabled = !['on', 'off'].includes(state);
      icon = on ? 'mdi:cctv-off' : 'mdi:cctv';
      used = true;
      const missing = disabled || (!on && item.secondary_entity && !sub);
      status = disabled ? hpStatus(main) : missing ? hpStatus(secondary) :
        on ? 'private' : mode === 'off' ? 'detection_off' : 'active';
      if (missing) { tone = 'muted'; value = unknown; }
      else if (on) { tone = 'red'; value = da ? 'Privat' : 'Private'; }
      else if (mode === 'off') { tone = 'gold'; value = da ? 'Personfilter fra' : 'Detection off'; }
      else { tone = 'green'; value = da ? 'Aktiv' : 'Active'; }
      if (showSecondary && name && item.secondary_entity) readings.secondary = label(name, plain(secondary));
      break;
    }
    case 'alarm': {
      used = true;
      on = on || mode === 'on';
      const off = state === 'off' && (!item.secondary_entity || mode === 'off');
      disabled = !on && !off;
      status = on ? 'on' : off ? 'off' :
        hpStatus(main)==='unavailable' || (item.secondary_entity && hpStatus(secondary)==='unavailable') ? 'unavailable' : 'unknown';
      icon = on ? 'mdi:shield-check' : 'mdi:shield-alert-outline';
      value = disabled ? unknown : yn(on);
      tone = disabled ? 'muted' : on ? 'green' : 'red';
      if (showSecondary && name && item.secondary_entity) readings.secondary = label(name, plain(secondary));
      break;
    }
    case 'game': {
      used = true;
      icon = 'mdi:cube-outline';
      disabled = !['on', 'off'].includes(state);
      const players = hpNumber(sub);
      const count = Number.isSafeInteger(players) && players >= 0;
      if (state === 'starting' || state === 'stopping') {
        value = state === 'starting' ? (da ? 'Starter…' : 'Starting…') : (da ? 'Stopper…' : 'Stopping…');
        tone = 'gold';
      } else if (disabled) { value = raw || unknown; tone = 'muted'; }
      else {
        value = yn(on);
        tone = on ? 'green' : 'red';
        if (on && showSecondary && item.secondary_entity) {
          if (name) readings.secondary = label(name, count ? players : '—');
          else if (count && showPrimary) {
            playerSuffix = ' (' + players + ')';
            value += playerSuffix;
          } else if (count) readings.secondary = String(players);
        }
      }
      break;
    }
    case 'printer': {
      used = used2 = true;
      icon = 'mdi:printer-3d';
      if (!on) { value = state === 'off' ? (da ? 'Slukket' : 'Off') : unknown; break; }
      const ready = mode === 'idle' || mode === 'ready';
      status = ready ? 'idle' : hpStatus(secondary);
      const printing = mode === 'printing';
      const stage = ready ? (da ? 'Klar' : 'Ready') : printing ? (da ? 'Printer' : 'Printing')
        : mode === 'paused' ? (da ? 'På pause' : 'Paused')
        : sub ? sub.charAt(0).toUpperCase() + sub.slice(1).replaceAll('_', ' ') : unknown;
      const remaining = printing && showSecondary2 ? hpTimeLeft(hpReading(extra), now, da) : '';
      tone = ready ? 'green' : sub ? 'gold' : 'muted';
      if (item.secondary_entity) valueSource = 'secondary';
      value = label(name, stage);
      if (remaining && showSecondary && !name && !item.secondary2_name) {
        value = remaining;
        valueSource = 'secondary2';
      } else if (remaining) readings.secondary2 = label(item.secondary2_name, remaining);
      break;
    }
    case 'server': {
      icon = 'mdi:server';
      const n = hpNumber(raw);
      const valid = n !== null && n >= 0 && n <= 100;
      if (!valid) { numeric = null; if (raw) status='unknown'; }
      value = (valid ? Math.round(n) : '—') + ' %';
      tone = valid ? 'gold' : 'muted';
      disabled = !valid;
      break;
    }
    case 'ping':
      icon = 'mdi:lan-connect';
      tone = on ? 'green' : state === 'off' ? 'red' : 'muted';
      value = 'Ping ' + (on ? 'OK' : state === 'off' ? (da ? 'fejl' : 'failed') : unknown);
      break;
    case 'log': {
      icon = 'mdi:text-box-outline';
      const n = hpNumber(raw);
      if (!Number.isSafeInteger(n) || n < 0) { tone = 'muted'; value = unknown; numeric=null; if (raw) status='unknown'; }
      else { tone = n ? 'red' : 'green'; value = String(n); }
      break;
    }
    case 'backup': {
      const good = ['all good', 'ok', 'success'].includes(state);
      if (good) status = 'ok';
      icon = good ? 'mdi:cloud-check-outline' : 'mdi:cloud-alert';
      tone = !raw ? 'muted' : good ? 'green' : 'red';
      value = good ? (da ? 'Alt OK' : 'All good') : raw || unknown;
      break;
    }
    case 'lock': {
      const locked = state === 'locked';
      icon = locked ? 'mdi:lock' : 'mdi:lock-open-variant';
      if (locked) { value = da ? 'Låst' : 'Locked'; tone = 'green'; }
      else if (state === 'unlocked') { value = da ? 'Ulåst' : 'Unlocked'; tone = 'red'; }
      else if (state === 'jammed') { value = da ? 'Blokeret' : 'Jammed'; tone = 'red'; }
      else { value = raw || unknown; tone = raw ? 'gold' : 'muted'; disabled = true; }
      break;
    }
    default:
      if (!item.entity) value = '';
  }
  if (!used && showSecondary && item.secondary_entity) readings.secondary = label(name, plain(secondary));
  if (!used2 && showSecondary2 && item.secondary2_entity) readings.secondary2 = label(item.secondary2_name, plain(extra));
  if (item.icon && !(item.kind === 'camera' && item.icon === 'mdi:cctv' && on)) icon = item.icon;
  const showValue = item['show_' + valueSource] !== false && (item.kind!=='volume' || !!value);
  const inputs = {};
  for (const [source,entity] of [['secondary',secondary],['secondary2',extra]]) {
    if (item[source+'_entity']) inputs[source]={status:hpStatus(entity),numeric:hpNumber(hpReading(entity))};
  }
  return { value, valueSource, showValue, playerSuffix, readings, inputs, lines:Object.values(readings),
    tone, icon, on, disabled, brightness, canSlide, status, numeric };
}

function hpSuggestedStates(items, states, source='primary') {
  const known = {
    alarm:['on','off'],game:['on','off','starting','stopping'],light:['on','off'],
    volume:['idle','playing','paused','buffering','standby','on','off'],
    power:['on','off'],ping:['on','off'],camera:['private','active','detection_off'],
    lock:['locked','unlocked','locking','unlocking','jammed'],
    printer:['off','idle','printing','paused'],backup:['ok','error']
  };
  const result = new Set();
  const primary=source==='primary';
  for (const item of items) {
    const id=primary ? item.entity : item[source+'_entity'];
    if (!primary && !id) continue;
    const entity=states?.[id];
    const status=primary ? model(item,states).status : hpStatus(entity);
    const binary=/^(switch|binary_sensor|input_boolean|light|fan)\./.test(id) || (!primary && ['on','off'].includes(status));
    const suggestions=(primary && known[item.kind]) || (binary ? ['on','off'] : []);
    for (const key of suggestions) result.add(key);
    if (Array.isArray(entity?.attributes?.options)) {
      for (const option of entity.attributes.options) result.add(String(option).trim().toLowerCase());
    }
    if (hpNumber(status)===null && (primary || !/^\d{4}-\d{2}-\d{2}[t ]\d{2}:/.test(status))) result.add(status);
  }
  result.add('unknown');
  result.add('unavailable');
  return [...result].filter(Boolean);
}

// Validate uploaded SVGs and YAML the same way. The parsed tree is never mounted.
// Avoid reparsing the same small icons on each brightness update.
const hpCheckedSvgs = new Set();
function hpSvgImage(source) {
  if (hpCheckedSvgs.has(source)) return true;
  try {
    const data = atob(source.slice(source.indexOf(',')+1));
    const xml = new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(data,c=>c.charCodeAt(0)));
    if (/<!ENTITY|<\?xml-stylesheet/i.test(xml)) return false;
    const doc = new DOMParser().parseFromString(xml,'image/svg+xml');
    const root = doc.documentElement;
    if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || doc.querySelector('parsererror')) return false;
    for (const el of doc.getElementsByTagName('*')) {
      if (/^(script|foreignObject|iframe|object|embed)$/i.test(el.localName)) return false;
      for (const attr of el.attributes) {
        if (/^on/i.test(attr.localName) || (attr.localName==='href' && !attr.value.trim().startsWith('#'))) return false;
      }
    }
  } catch { return false; }
  if (source.length < 65536) {
    if (hpCheckedSvgs.size >= 24) hpCheckedSvgs.delete(hpCheckedSvgs.values().next().value);
    hpCheckedSvgs.add(source);
  }
  return true;
}

function hpLocalIconPath(value) {
  if (typeof value !== 'string') return null;
  // AffaldDK serves category images directly from this flat directory in HA.
  if (/^\/affalddk\/img\/[\w-]+\.(?:svg|png|jpe?g|gif|webp)$/.test(value)) return value;
  // Resolve file editor paths only for rendering. Preserve the user's YAML.
  const path = value.replace(/^\/?(?:config\/)?www\//,'/local/');
  if (!/^\/local\/[^/?#]/i.test(path)) return null;
  if (/[\x00-\x1f\\"<>]|%2f|%5c|(?:^|\/)(?:\.|%2e){1,2}(?:\/|$|[?#])/i.test(path)) return null;
  return path.replaceAll(' ','%20');
}

// Keep icon_source independent of the existing "icon" HEX tint in saved rules.
function hpIconType(value) {
  if (typeof value !== 'string') return null;
  if (/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(value)) return 'icon';
  if (hpLocalIconPath(value)) return 'local';
  if (/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/i.test(value)) return 'image';
  // The base64 signatures for GIF87a and GIF89a.
  if (/^data:image\/gif;base64,R0lGOD(?:dh|lh)[a-zA-Z0-9+/]+={0,2}$/.test(value)) return 'image';
  if (/^data:image\/svg\+xml;base64,[a-zA-Z0-9+/]+={0,2}$/i.test(value) && hpSvgImage(value)) return 'image';
  return null;
}

const hpRuleKeys = ['text','icon','icon_source','label','fill','background','background_opacity'];

const hpValidColor = value => typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);

// Match raw states and inclusive numeric minima before formatting the reading.
// Secondary rules can only affect the colour of their own text.
function hpApplyRules(resolved,style,state,number,prefix='') {
  const keys=prefix ? ['text'] : hpRuleKeys;
  const accepted = (channel,value) => {
    if (channel==='label') return typeof value==='string' && value.trim();
    if (channel==='icon_source') return hpIconType(value);
    if (channel==='background_opacity') {
      const percent=hpNumber(value);
      return percent!==null && percent>=0 && percent<=100;
    }
    return hpValidColor(value);
  };
  const states=style[prefix+'state_colors'];
  if (state && Array.isArray(states)) {
    for (const rule of states) {
      if (hpStateKey(rule?.state)!==state) continue;
      for (const channel of keys) {
        if (accepted(channel,rule[channel])) resolved[channel]=rule[channel];
      }
    }
  }
  const thresholds=style[prefix+'thresholds'];
  if (!Number.isFinite(number) || !Array.isArray(thresholds)) return;
  const best={};
  for (const rule of thresholds) {
    const min=hpNumber(rule?.min);
    if (min===null || min>number) continue;
    for (const channel of keys) {
      if (min>=(best[channel] ?? -Infinity) && accepted(channel,rule[channel])) {
        resolved[channel]=rule[channel];
        best[channel]=min;
      }
    }
  }
}

function hpSecondaryColor(owners,source,state,number) {
  const resolved={};
  for (const owner of owners) {
    const style=owner?.style;
    if (!style) continue;
    const fixed=style[source+'_entity_color'];
    if (hpValidColor(fixed)) resolved.text=fixed;
    hpApplyRules(resolved,style,state,number,source+'_');
  }
  return resolved.text;
}

// Power and printer readings may occupy the main line. Keep existing main
// rules, then prefer the reading's own matching colour at the same scope.
function hpResolveRules(owners,state,number,valueSource='primary',reading) {
  const resolved={};
  const field=valueSource+'_entity_color';
  let dedicated=false;
  for (const owner of owners) {
    const s=owner?.style;
    if (!s) continue;
    if (valueSource!=='primary' && hpValidColor(s[field])) {
      dedicated=true;
      resolved.text=s[field];
    } else if (!dedicated && hpValidColor(s.secondary_color)) resolved.text=s.secondary_color;
    if (hpValidColor(s.icon_color)) resolved.icon=s.icon_color;
    if (hpValidColor(s.volume_color)) resolved.fill=s.volume_color;
    hpApplyRules(resolved,s,state,number);
    if (reading && valueSource!=='primary') {
      const match={};
      hpApplyRules(match,s,reading.status,reading.numeric,valueSource+'_');
      if (match.text) {
        dedicated=true;
        resolved.text=match.text;
      }
    }
  }
  return resolved;
}

const hpPopupSize = { min:20, max:100, width:80, height:90 };

// Keep embedded pages on the HA host. In particular, // and /\ can name another host.
function hpPopupPath(raw) {
  if (typeof raw !== 'string' || /[\\\u0000-\u001f]/.test(raw)) return null;
  const path = raw.trim();
  return /^\/(?!\/)/.test(path) ? path : null;
}

function getAction(item, gesture) {
  if (item[gesture]) return item[gesture];
  if (item.kind==='theme') {
    if (gesture==='tap_action') return {action:'themepulse_menu'};
    if (gesture==='hold_action') return {action:'themepulse_calibrate'};
    return {action:'none'};
  }
  if (item.kind==='volume' || item.kind==='clock') return {action:'none'};
  if (gesture === 'tap_action') {
    return {action: ['light', 'camera'].includes(item.kind) ? 'toggle' : 'more-info'};
  }
  if (gesture === 'hold_action') {
    if (['power', 'printer'].includes(item.kind) && item.secondary_entity) {
      return {action: 'more-info', entity: item.secondary_entity};
    }
    if (['light', 'server'].includes(item.kind)) return {action: 'more-info'};
  }
  return {action: 'none'};
}

async function executeAction(hass, host, action, item) {
  if (!action || action.action === 'none') return;
  const da = (host.lang || hass.language || 'da').startsWith('da');
  const valid = id => typeof id === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);
  const fail = () => { throw new Error(da ? 'Ugyldig handling' : 'Invalid action'); };
  const id = action.entity || item.entity;
  const fire = (type, detail) => host.dispatchEvent(new CustomEvent(type, {
    bubbles: true, composed: true, cancelable: true, detail
  }));
  const c = action.confirmation;
  if (c) {
    const prompt = (typeof c === 'string' ? c : c.text) || (da ? 'Udfør handlingen?' : 'Perform this action?');
    if (!window.confirm(prompt)) return;
  }
  switch (action.action) {
    case 'wakepulse_menu':
      if (fire('hp-navigate', {path:'/wakepulse'})) {
        throw new Error(da ? 'Installér WakePulse og genindlæs siden.' : 'Install WakePulse and reload the page.');
      }
      return;
    case 'themepulse_menu':
    case 'themepulse_calibrate': {
      // Resolve lazily so either HACS resource can load first. Use the actual
      // card as the measurement anchor even inside an HA stack or a grid.
      const ThemePulse = window.customElements?.get('themepulse-card');
      if (typeof ThemePulse?.openFromHomePulse!=='function') {
        throw new Error(da
          ? 'Installér eller opdatér ThemePulse til mindst 1.2.0 i HACS, og genindlæs siden.'
          : 'Install or update ThemePulse to 1.2.0 or later in HACS, then reload the page.');
      }
      const opened = ThemePulse.openFromHomePulse({
        anchor:host, hass, action:action.action==='themepulse_menu'?'menu':'calibrate'
      });
      if (!opened) throw new Error(da
        ? 'Luk redigering, og åbn ThemePulse på dashboardet.'
        : 'Exit edit mode and open ThemePulse on the dashboard.');
      return;
    }
    case 'more-info':
      if (!valid(id)) fail();
      fire('hass-more-info', { entityId: id });
      return;
    case 'popup': {
      const path = hpPopupPath(action.url);
      if (!path) throw new Error(da ? 'Brug en lokal sti, der begynder med /.' : 'Use a local path starting with /.');
      const size = key => {
        const n = hpNumber(action[key] ?? hpPopupSize[key]);
        if (!Number.isInteger(n) || n < hpPopupSize.min || n > hpPopupSize.max) fail();
        return n;
      };
      const title = String(action.title ?? '').trim() || item.name ||
        hass.states?.[id]?.attributes?.friendly_name || id || 'HomePulse';
      return host.openPopup({path, title, width:size('width'), height:size('height')});
    }
    case 'navigate': {
      const path = action.navigation_path;
      if (typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\\\u0000-\u001f]/.test(path)) fail();
      if (!fire('hp-navigate', {path})) return;
      window.history.pushState(null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
      return;
    }
    case 'toggle':
    case 'perform-action': {
      if (model(item, hass.states, da ? 'da' : 'en').disabled) {
        throw new Error(da ? 'Enheden er ikke klar' : 'Device is not ready');
      }
      if (action.action === 'toggle') {
        if (!valid(id)) fail();
        if (!hpReading(hass.states?.[id])) throw new Error(da ? 'Enheden svarer ikke' : 'Device unavailable');
        return hass.callService('homeassistant', 'toggle', {}, { entity_id: id });
      }
      if (!valid(action.perform_action)) fail();
      for (const arg of [action.data, action.target]) {
        if (arg != null && (typeof arg !== 'object' || Array.isArray(arg))) fail();
      }
      const [domain, service] = action.perform_action.split('.');
      return hass.callService(domain, service, action.data ?? {}, action.target ?? undefined);
    }
    default:
      fail();
  }
}
