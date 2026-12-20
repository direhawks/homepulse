// Home Assistant and the offline demo share the same visual editor.
class HomePulseEditor extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({mode: 'open'});
    this.g = this.i = 0;
    this.tab = 'item';
    this.styleScope = 'item';
    this.gesture = 'tap_action';
    root.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (button && !button.disabled) this.command(button.dataset);
    });
    root.addEventListener('focusin', e => {
      if (e.target.hasAttribute('data-entity')) this.suggest('');
    });
    root.addEventListener('input', e => {
      const field = e.target;
      if (!field.matches('select,[type=checkbox],[type=file]')) this.update(field, false);
    });
    root.addEventListener('change', e => this.update(e.target, true));
    root.addEventListener('submit', e => e.preventDefault());
  }

  get group() { return this.config?.groups[this.g]; }
  get item() { return this.group?.items[this.i]; }
  get styleTarget() {
    if (this.styleScope === 'global' || !this.group) return this.config;
    return this.styleScope === 'group' || !this.item ? this.group : this.item;
  }
  get language() { return this.config?.language === 'en' ? 'en' : 'da'; }
  get theme() {
    const theme = this.config?.theme;
    if (theme === 'light' || theme === 'dark') return theme;
    const dark = this._hass?.themes?.darkMode;
    return dark == null ? 'auto' : dark ? 'dark' : 'light';
  }
  tr(da, en) { return this.language === 'da' ? da : en; }
  set hass(value) {
    const previous = this.theme;
    this._hass = value;
    if (this.config && previous !== this.theme) this.shadowRoot.querySelector('section').dataset.theme = this.theme;
  }

  setConfig(config) {
    // The host may echo config-changed immediately. Do not rebuild active inputs.
    const signature = JSON.stringify(config);
    if (signature === this.signature) return;
    this.config = structuredClone(config);
    this.config.groups ??= [];
    for (const group of this.config.groups) group.items ??= [];
    this.signature = signature;
    this.render();
  }

  selectItem(groupIndex, itemIndex) {
    if (!this.config?.groups[groupIndex]?.items[itemIndex]) return;
    this.g = groupIndex;
    this.i = itemIndex;
    this.styleScope = 'item';
    if (this.tab === 'layout' || this.tab === 'group') this.tab = 'item';
    this.render();
  }

  notifySelection() {
    this.dispatchEvent(new CustomEvent('hp-editor-select', {
      detail: {groupIndex: this.g, itemIndex: this.i}, bubbles: true, composed: true
    }));
  }

  commit(redraw = false, selection = false) {
    const signature = JSON.stringify(this.config);
    const changed = signature !== this.signature;
    this.signature = signature;
    if (redraw) this.render();
    if (changed) {
      this.dispatchEvent(new CustomEvent('config-changed', {
        detail: {config: structuredClone(this.config)}, bubbles: true, composed: true
      }));
    }
    if (selection) this.notifySelection();
  }

  suggest(query) {
    const list = this.shadowRoot.getElementById('entities');
    if (!list) return;
    const search = query.trim().toLowerCase();
    const results = [];
    // A Home Assistant instance may have thousands of entities.
    for (const [id, state] of Object.entries(this._hass?.states || {})) {
      const label = String(state?.attributes?.friendly_name || '');
      if (search && !id.includes(search) && !label.toLowerCase().includes(search)) continue;
      results.push(`<option value="${esc(id)}">${esc(label)}</option>`);
      if (results.length >= 100) break;
    }
    list.innerHTML = results.join('');
  }

  itemLabel(item, i) {
    return item.name || this._hass?.states?.[item.entity]?.attributes?.friendly_name ||
      item.entity || this.tr('Knap ', 'Button ') + (i + 1);
  }
  groupLabel(group, i) {
    return String(group.title || '').trim() || this.tr('Gruppe ', 'Group ') + (i + 1);
  }

  render() {
    const t = this.tr.bind(this), config = this.config;
    const root = this.shadowRoot;
    const focused = root.activeElement;
    const key = focused?.id ? '#' + focused.id
      : ['name', 'data-tab', 'data-cmd', 'data-gesture', 'data-scope'].find(k => focused?.hasAttribute(k));
    const selector = !key ? null : key.startsWith('#') ? key : `[${key}="${CSS.escape(focused.getAttribute(key))}"]`;
    this.g = Math.max(0, Math.min(this.g, config.groups.length - 1));
    this.i = Math.max(0, Math.min(this.i, (this.group?.items.length || 0) - 1));
    const g = this.group, item = this.item;
    const opt = (value, label, active) =>
      `<option value="${esc(value)}"${String(value) === String(active) ? ' selected' : ''}>${esc(label)}</option>`;
    const button = (cmd, label, disabled = false, cls = '') =>
      `<button type="button" class="${cls}" data-cmd="${cmd}"${disabled ? ' disabled' : ''}>${label}</button>`;
    const field = (name, label, value, attrs = '') =>
      `<label>${label}<input name="${name}" value="${esc(value ?? '')}" ${attrs}></label>`;
    const entity = (name, label, value, placeholder = 'sensor.…') => field(name, label, value,
      `data-entity list="entities" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}"`);
    const select = (name, label, options, value) =>
      `<label>${label}<select name="${name}">${Object.entries(options).map(([v, text]) => opt(v, text, value)).join('')}</select></label>`;
    const groupOptions = () => config.groups.map((group, n) => opt(n, this.groupLabel(group, n), this.g)).join('');
    const manage = (scope, n, size) => `<div class="manage">
      ${button('up-' + scope, '↑ ' + t('Op', 'Up'), n === 0)}
      ${button('down-' + scope, '↓ ' + t('Ned', 'Down'), n + 1 >= size)}
      ${button('duplicate-' + scope, t('Duplikér', 'Duplicate'))}
      ${button('remove-' + scope, t('Fjern', 'Remove'), false, 'danger')}
    </div>`;
    const tabs = {item: t('Knap', 'Button'), group:t('Gruppe', 'Group'), style: t('Udseende', 'Style'),
      actions: t('Handlinger', 'Actions'), layout: t('Kort', 'Card')};
    const nav = (attr, selected, labels) => `<div class="tabs ${attr}">${Object.entries(labels).map(([id, label]) =>
      `<button type="button" data-${attr}="${id}" aria-pressed="${selected === id}">${label}</button>`).join('')}</div>`;
    const sides = {top:t('Top','Top'), right:t('Højre','Right'), bottom:t('Bund','Bottom'), left:t('Venstre','Left')};
    const gapField = (name, label, value, reset, fallback = 'Auto') =>
      `<div class="gap-field">${field(name,label,value,
        `type="number" min="0" max="96" placeholder="${esc(fallback)}"`)}
        ${button('clear-' + name,reset,value == null)}</div>`;

    const layoutPanel = () => {
      const pixels = (name, label, min) => field(name, label, config[name] === 'auto' ? '' : config[name],
        `type="number" min="${min}" max="4096" placeholder="Auto"`);
      const heading = config.show_title === true || hpShowTitle(config);
      const titles = config.show_group_titles !== false;
      return `<h3>${t('Hele kortet', 'Whole card')}</h3>
        <label class="check"><input name="show_title" type="checkbox" ${heading ? 'checked' : ''}>${t('Vis overskrift', 'Show card heading')}</label>
        ${heading ? field('title', t('Overskrift', 'Heading'), config.title) : ''}
        <label class="check"><input name="show_group_titles" type="checkbox" ${titles ? 'checked' : ''}>${t('Vis gruppenavne', 'Show group names')}</label>
        ${gapField('group_gap',t('Afstand mellem grupper i px','Space between groups in px'),config.group_gap,'Auto')}
        <div class="two">
          ${select('language', t('Sprog', 'Language'), {da:'Dansk', en:'English'}, this.language)}
          ${select('theme', t('Tema', 'Theme'), {auto:'Auto', dark:t('Mørkt','Dark'), light:t('Lyst','Light')}, config.theme || 'auto')}
          ${pixels('width', t('Bredde i px', 'Width in px'), 120)}
          ${pixels('height', t('Højde i px', 'Height in px'), 100)}
        </div>
        <div class="line"><small>${t('Tomme felter følger kolonnen og indholdet.', 'Empty fields follow the column and content.')}</small>${button('auto-size', 'Auto')}</div>
        <h3>${t('Kortets marginer i px','Card margins in px')}</h3>
        <div class="four">${Object.entries(sides).map(([side,label]) =>
          field('card_margin.' + side, label, config.card_margin?.[side] ?? 0, 'type="number" min="0" max="64"')).join('')}</div>
        <div class="line"><small>${t('Afstand fra kortets kant til knapperne.', 'Space between the card edge and the buttons.')}</small>
          ${button('clear-margins',t('Nulstil','Reset'))}</div>`;
    };

    const groupPanel = () => {
      if (!g) return button('add-group',t('Tilføj en gruppe','Add a group'));
      const visibility = {
        '': config.show_group_titles === false ? t('Følg kortet (skjul)','Follow card (hide)') : t('Følg kortet (vis)','Follow card (show)'),
        true:t('Vis','Show'), false:t('Skjul','Hide')
      };
      return `${field('group.title', t('Gruppenavn', 'Group name'), g.title)}
        ${select('group.show_title', t('Visning af gruppenavn', 'Group name visibility'), visibility, g.show_title ?? '')}
        <small>${t('Navnet bevares i editoren, også når det er skjult på kortet.',
          'The name stays in the editor even when hidden on the card.')}</small>
        ${button('group-style',t('Tilpas gruppens knapper','Style group buttons'))}
        <div class="two">
          ${select('group.layout', t('Visning', 'Layout'), {tiles:t('Knapper','Tiles'), lights:t('Lysrækker','Light rows')}, g.layout || 'tiles')}
          ${field('group.columns', t('Maks. kolonner', 'Max columns'), g.columns, 'type="number" min="1" max="8" placeholder="Auto"')}
        </div>
        <label class="check"><input name="group.half" type="checkbox" ${g.half ? 'checked' : ''}>${t('Halv bredde, når der er plads', 'Half width when space allows')}</label>
        ${gapField('group.gap_after',t('Afstand efter gruppen i px','Space after group in px'),
          g.gap_after,t('Følg kortet','Follow card'),config.group_gap)}
        <small>${t('Gælder frem til næste gruppe, enten til højre eller nedenunder.',
          'Sets the space to the next group, to the right or below.')}</small>
        ${manage('group', this.g, config.groups.length)}`;
    };

    const itemPanel = () => {
      const kinds = {
        button:t('Knap','Button'), light:t('Lampe','Light'), power:t('Elforbrug','Power'),
        camera:t('Kamera','Camera'), ping:'Ping', alarm:'Alarm', game:t('Spilserver','Game server'),
        printer:t('3D-printer','3D printer'), server:t('Serverbatteri','Server battery'),
        log:t('Logfejl','Log errors'), backup:'Backup', lock:t('Lås','Lock')
      };
      const extra = {
        power:t('Forbrug','Power'), camera:t('Personregistrering','Person detection'),
        alarm:t('Vagthund','Watchdog'), game:t('Spillere','Players'), printer:t('Printerstatus','Printer status')
      };
      const image = /^data:image\/(?:png|webp|jpeg);base64,[a-zA-Z0-9+/=]+$/i.test(item.icon || '');
      const icons = ['lightbulb','lamp','floor-lamp','sofa','bed','ceiling-light','television','desk',
        'alarm-light','lock','desktop-classic','power-socket-eu','server','printer-3d','fan','fridge',
        'cctv','cloud-check','home','tree','weather-night','shower-head'];
      const secondary = n => {
        const key = n === 1 ? 'secondary' : 'secondary2';
        const label = n === 1 ? extra[item.kind] : item.kind === 'printer' ? t('Sluttid','End time') : null;
        return `<div class="secondary">
          ${entity(key + '_entity', label || t('Entitet ', 'Entity ') + n, item[key + '_entity'])}
          ${field(key + '_name', t('Navn ', 'Name ') + n, item[key + '_name'], 'placeholder="' + t('Valgfrit','Optional') + '"')}
        </div>`;
      };
      return `<div class="two">
          ${field('name', t('Knapnavn','Button name'), item.name, 'placeholder="Auto"')}
          ${select('kind', t('Type','Type'), kinds, item.kind || 'button')}
        </div>
        ${entity('entity', t('Primær entitet','Primary entity'), item.entity, 'light.…')}
        <div class="icon-line">
          ${field('icon', t('Ikon eller lokal sti','Icon or local path'), image ? '' : item.icon,
            'list="icons" spellcheck="false" placeholder="' + (image ? t('Eget billede','Custom image') : 'mdi:… /local/…') + '"')}
          ${image ? `<img alt="" src="${esc(item.icon)}">` : ''}
          ${button('picture', t('Billede','Image'))}
          ${image ? button('clear-icon',t('Fjern','Remove'),false,'danger') : ''}
        </div>
        <input hidden type="file" id="file" accept="image/png,image/webp,image/jpeg">
        <datalist id="icons">${icons.map(icon => opt('mdi:' + icon, '', '')).join('')}</datalist>
        <details><summary>${t('Vælg ikon','Choose icon')}</summary>
          <div class="palette">${icons.map(icon => `<button type="button" aria-label="mdi:${icon}" data-icon="mdi:${icon}"
            aria-pressed="${item.icon === 'mdi:' + icon}"><ha-icon icon="mdi:${icon}" aria-hidden="true"></ha-icon></button>`).join('')}</div>
        </details>
        <h3>${t('Sekundære entiteter','Secondary entities')}</h3>
        ${secondary(1)}${secondary(2)}
        <h3>${t('Placering','Position')}</h3>
        ${config.groups.length > 1 ? `<label>${t('Flyt til gruppe','Move to group')}<select id="move">${groupOptions()}</select></label>` : ''}
        ${manage('item', this.i, g.items.length)}`;
    };

    const stylePanel = () => {
      const target = this.styleTarget, all = target === config, group = target === g;
      const own = target.style || {}, light = item?.kind === 'light';
      const style = all ? own : hpStyle(group ? null : item, config, g);
      const resetLabel = all ? t('Brug standard','Use default') : group
        ? t('Følg alle knapper','Use global setting') : t('Følg gruppen','Use group setting');
      const reset = (key,label) => `<button type="button" class="restore" data-cmd="reset-${key}"
        aria-label="${resetLabel} · ${label}" title="${resetLabel}" ${own[key] == null ? 'disabled' : ''}>↺</button>`;
      const number = (key, label, value, min = 0, max = 64, slider = false) => {
        // Light rows and tiles use different icon sizes and minimum heights by default.
        const auto = (all || group) && (key === 'min_height' || key === 'icon_size') && style[key] == null;
        const current = esc(style[key] ?? value);
        const bounds = `min="${min}" max="${max}"`;
        const input = `<input type="number" ${bounds} value="${auto ? '' : current}" placeholder="Auto"
          name="style.${key}" aria-label="${label} (px)">`;
        return slider ? `<div class="scale"><span>${label}</span>
          <input type="range" ${bounds} value="${current}" data-scale="style.${key}" aria-label="${label}">
          ${input}${reset(key,label)}</div>`
          : `<div class="property"><label>${label}${input}</label>${reset(key,label)}</div>`;
      };
      const color = (key, label, value) => `<div class="property">
        <label>${label}<input name="style.${key}" type="color" value="${esc(style[key] || value)}"></label>
        ${reset(key,label)}</div>`;
      return `${g ? nav('scope', all ? 'global' : group ? 'group' : 'item', {
          ...(item && {item:t('Valgt knap','Selected button')}),
          group:t('Valgt gruppe','Selected group'), global:t('Alle knapper','All buttons')
        }) : `<h3>${t('Alle knapper','All buttons')}</h3>`}
        <small>${all
          ? t('Gælder alle knapper undtagen de felter, du har ændret for en gruppe eller knap.',
            'Applies to all buttons except fields changed for a group or a button.')
          : group ? t('Ændringer gælder kun denne gruppe. Knapper med egne værdier beholder dem.',
            'Changes apply to this group only. Buttons keep their individual overrides.')
          : t('Knappen følger gruppens indstillinger. Brug ↺ for at fjerne en lokal ændring.',
            'The button follows its group settings. Use ↺ to remove an override.')}</small>
        <div class="tools">${all ? '' : button('copy-style',t('Kopiér stil','Copy style')) +
          button('paste-style',t('Indsæt stil','Paste style'), !this.clipboard)}
          ${button('reset-style',all ? t('Nulstil globale værdier','Reset global settings') : t('Nulstil','Reset'))}</div>
        <h3>${t('Størrelser i px','Sizes in px')}</h3>
        ${number('name_size', t('Knapnavn','Button name'), 13, 9, 36, true)}
        ${number('secondary_size', t('Sekundær tekst','Secondary text'), 12, 9, 36, true)}
        ${number('icon_size', t('Ikon','Icon'), light ? 18 : 22, 12, 96, true)}
        <h3>${t('Farver','Colors')}</h3>
        <div class="three">
          ${color('name_color',t('Knapnavn','Name'),'#e9eef4')}
          ${color('secondary_color',t('Sekundær','Secondary'),'#a6b1bd')}
          ${color('icon_color',t('Ikon','Icon'),'#dfb974')}
        </div>
        <h3>${t('Afstand og form i px','Spacing and shape in px')}</h3>
        <div class="two">
          ${number('min_height',t('Min. højde','Min height'),light ? 52 : 80,32,320)}
          ${number('radius',t('Hjørneradius','Corner radius'),11)}
          ${number('padding',t('Indvendig afstand','Inner padding'),8)}
          ${number('gap',t('Mellemrum','Gap'),4)}
          ${number('icon_gap',t('Luft efter ikon','Gap after icon'),3)}
        </div>
        <h3>${t('Ydre marginer i px','Outer margins in px')}</h3>
        <div class="two">${Object.entries(sides).map(([side,label]) => number('margin_' + side,label,0)).join('')}</div>`;
    };

    const actionPanel = () => {
      const key = this.gesture, action = item[key] || {};
      const automatic = getAction({...item,[key]:undefined}, key==='icon_tap_action'?'tap_action':key);
      const choices = {
        'more-info':t('Vis oplysninger','More info'), toggle:t('Skift tilstand','Toggle'),
        'perform-action':t('Kør handling','Perform action'), navigate:t('Åbn side','Navigate'),
        none:t('Ingen handling','No action')
      };
      const json = (name, label) => `<label>${label}<textarea name="${key}.${name}" spellcheck="false"
        placeholder="{}" rows="2">${esc(action[name] ? JSON.stringify(action[name], null, 2) : '')}</textarea></label>`;
      const confirm = typeof action.confirmation === 'string' ? action.confirmation : action.confirmation?.text;
      return `${nav('gesture', key, {
          tap_action:t('Tryk','Tap'), hold_action:t('Hold inde','Hold'), double_tap_action:t('Dobbelttryk','Double tap'),icon_tap_action:t('Ikontryk','Icon tap')
        })}
        ${select(key + '.action', t('Handling','Action'),
          {'':t('Standard','Default') + ' · ' + (choices[automatic?.action] || choices.none), ...choices}, action.action || '')}
        ${['toggle','more-info'].includes(action.action) ? entity(key + '.entity', t('Entitet','Entity'), action.entity, item.entity || 'Auto') : ''}
        ${action.action === 'navigate' ? field(key + '.navigation_path', t('Lokal sti','Local path'), action.navigation_path, 'placeholder="/lovelace/…"') : ''}
        ${action.action === 'perform-action' ? `
          ${field(key + '.perform_action', t('Handling eller script','Action or script'), action.perform_action, 'list="entities" data-entity placeholder="script.…"')}
          ${json('target',t('Mål (JSON)','Target (JSON)'))}${json('data','Data (JSON)')}` : ''}
        ${action.action && action.action !== 'none' ? `
          <label class="check"><input name="${key}.confirmation" type="checkbox" ${action.confirmation ? 'checked' : ''}>${t('Kræv bekræftelse','Ask for confirmation')}</label>
          ${action.confirmation ? field(key + '.confirmation_text',t('Besked','Message'),confirm) : ''}` : ''}`;
    };

    const body = this.tab === 'layout' ? layoutPanel() : this.tab === 'group' ? groupPanel()
      : this.tab === 'style' ? stylePanel() : !item
      ? button(g ? 'add-item' : 'add-group', g ? t('Tilføj en knap','Add a button') : t('Tilføj en gruppe','Add a group'))
      : this.tab === 'actions' ? actionPanel() : itemPanel();
    root.innerHTML = `<style>${HomePulseEditor.css}</style>
      <section lang="${this.language}" data-theme="${this.theme}">
        <div class="picker">
          <label>${t('Gruppe','Group')}<select id="group"${g ? '' : ' disabled'}>${groupOptions()}</select></label>
          ${button('add-group','+ ' + t('Gruppe','Group'))}
        </div>
        ${g ? `<div class="picker"><label>${t('Knap','Button')}<select id="item"${item ? '' : ' disabled'}>
          ${g.items.map((it,n) => opt(n,this.itemLabel(it,n),this.i)).join('')}</select></label>
          ${button('add-item','+ ' + t('Knap','Button'))}</div>` : ''}
        ${nav('tab', this.tab, tabs)}
        <div id="status" role="status" aria-live="polite"></div>
        ${body}
        <datalist id="entities"></datalist>
      </section>`;
    if (selector) root.querySelector(selector)?.focus({preventScroll:true});
  }

  message(text = '', error = false) {
    const status = this.shadowRoot.getElementById('status');
    status.classList.toggle('error', error);
    status.textContent = text;
  }

  update(field, final) {
    const root = this.shadowRoot;
    if (field.id === 'file') return this.image(field);
    if (field.id === 'item' || field.id === 'group') {
      if (field.id === 'item') {
        this.i = Number(field.value);
        this.styleScope = 'item';
        if (this.tab === 'layout' || this.tab === 'group') this.tab = 'item';
      } else {
        this.styleScope = this.styleTarget === this.group ? 'group' : 'item';
        this.g = Number(field.value);
        this.i = 0;
      }
      this.render();
      return this.notifySelection();
    }
    if (field.id === 'move') {
      const [moved] = this.group.items.splice(this.i, 1);
      this.g = Number(field.value);
      this.i = this.group.items.push(moved) - 1;
      return this.commit(true, true);
    }
    const path = field.dataset.scale || field.name;
    if (!path) return;
    if (field.hasAttribute('data-entity') && !final) this.suggest(field.value);
    const [scope, key] = path.split('.');
    const isAction = ['tap_action','hold_action','double_tap_action','icon_tap_action'].includes(scope);
    const isCard = ['title','show_title','show_group_titles','group_gap','theme','language','height','width'].includes(scope);
    let value = field.value;
    if (field.type === 'checkbox') value = field.checked;
    if (path === 'group.show_title') value = value === '' ? undefined : value === 'true';
    if (field.type === 'number' || field.type === 'range') {
      if (value === '') {
        if (!final) return;
        value = path === 'height' || path === 'width' ? 'auto' : undefined;
      } else {
        if (!final && !field.validity.valid) return;
        value = Math.max(Number(field.min), Math.min(Number(field.max), Math.round(Number(value))));
        if (final) field.value = value;
      }
      const pair = root.querySelector(field.dataset.scale ? `[name="${path}"]` : `[data-scale="${path}"]`);
      if (pair && value !== undefined) pair.value = value;
    }
    if (field.tagName === 'TEXTAREA') {
      try {
        value = value.trim() ? JSON.parse(value) : undefined;
        if (value !== undefined && (!value || Array.isArray(value) || typeof value !== 'object')) throw Error();
        field.setCustomValidity('');
        this.message();
      } catch {
        const warning = this.tr('Brug et gyldigt JSON-objekt. Seneste gyldige værdi er bevaret.',
          'Enter a JSON object. The last valid value was kept.');
        field.setCustomValidity(warning);
        this.message(warning, true);
        return;
      }
    }

    if (isAction && key === 'action') {
      if (value) this.item[scope] = {action: value};
      else delete this.item[scope];
      return this.commit(true);
    }
    if (isAction && key === 'confirmation_text') {
      this.item[scope].confirmation = value ? {text:value} : true;
      return this.commit();
    }
    if (scope === 'style' || scope === 'card_margin') {
      // Only save the changed field. Copying effective values would freeze inherited settings.
      const owner = scope === 'style' ? this.styleTarget : this.config;
      const settings = owner[scope] ??= {};
      if (value === undefined) {
        delete settings[key];
        if (!Object.keys(settings).length) delete owner[scope];
        return this.commit(true);
      }
      settings[key] = value;
      if (scope === 'style') root.querySelector(`[data-cmd="reset-${key}"]`).disabled = false;
      return this.commit();
    }
    const target = isCard ? this.config : scope === 'group' ? this.group
      : isAction ? this.item[scope] : this.item;
    const prop = key || scope;
    if (value === undefined || (value === '' && prop !== 'title') || (key === 'confirmation' && !value)) {
      delete target[prop];
    } else {
      target[prop] = value;
    }
    if (path === 'name' || path === 'entity') {
      root.getElementById('item').options[this.i].textContent = this.itemLabel(this.item, this.i);
    }
    if (path === 'group.title') {
      root.getElementById('group').options[this.g].textContent = this.groupLabel(this.group, this.g);
    }
    if (path === 'group_gap' || path === 'group.gap_after') {
      root.querySelector(`[data-cmd="clear-${path}"]`).disabled = value === undefined;
    }
    if (path === 'icon') {
      root.querySelectorAll('[data-icon]').forEach(b => b.setAttribute('aria-pressed', b.dataset.icon === value));
      root.querySelector('.icon-line img')?.remove();
      root.querySelector('[data-cmd="clear-icon"]')?.remove();
    }
    const redraw = ['kind', 'theme', 'language', 'show_title'].includes(path) || key === 'confirmation';
    this.commit(redraw);
  }

  command({cmd, tab, gesture, icon, scope:styleScope}) {
    if (styleScope || cmd === 'group-style') {
      this.styleScope = styleScope || 'group';
      this.tab = 'style';
      return this.render();
    }
    if (tab || gesture) {
      if (tab === 'style' && this.tab !== 'style') this.styleScope = this.tab === 'group' ? 'group' : 'item';
      this.tab = tab || this.tab;
      this.gesture = gesture || this.gesture;
      return this.render();
    }
    if (cmd === 'auto-size') {
      this.config.width = this.config.height = 'auto';
      return this.commit(true);
    }
    if (cmd === 'clear-margins') {
      delete this.config.card_margin;
      return this.commit(true);
    }
    if (cmd === 'clear-group_gap' || cmd === 'clear-group.gap_after') {
      if (cmd === 'clear-group_gap') delete this.config.group_gap;
      else delete this.group.gap_after;
      return this.commit(true);
    }
    if (cmd === 'picture') return this.shadowRoot.getElementById('file').click();
    if (icon) {
      const field = this.shadowRoot.querySelector('[name="icon"]');
      field.value = icon;
      this.update(field, true);
      this.shadowRoot.querySelector('details').open = false;
      field.focus({preventScroll:true});
      return;
    }
    if (cmd === 'copy-style') {
      this.clipboard = structuredClone(this.styleTarget.style || {});
      this.shadowRoot.querySelector('[data-cmd="paste-style"]').disabled = false;
      return this.message(this.tr('Stilen er kopieret.', 'Style copied.'));
    }
    if (cmd === 'clear-icon') {
      delete this.item.icon;
      return this.commit(true);
    }
    if (cmd === 'paste-style' || cmd.startsWith('reset-')) {
      const owner = this.styleTarget;
      if (cmd === 'paste-style') owner.style = structuredClone(this.clipboard);
      else if (cmd === 'reset-style') delete owner.style;
      else if (owner.style) delete owner.style[cmd.slice(6)];
      if (owner.style && !Object.keys(owner.style).length) delete owner.style;
      return this.commit(true);
    }
    if (cmd === 'cancel-remove') return this.render();
    if (cmd.startsWith('remove-')) {
      const question = cmd === 'remove-group'
        ? this.tr('Fjern gruppen og alle dens knapper?', 'Remove this group and all its buttons?')
        : this.tr('Fjern knappen?', 'Remove this button?');
      const status = this.shadowRoot.getElementById('status');
      status.innerHTML = `<div>${question}</div><div class="tools">
        <button type="button" data-cmd="cancel-remove">${this.tr('Annuller','Cancel')}</button>
        <button type="button" class="danger" data-cmd="delete-${cmd.slice(7)}">${this.tr('Fjern','Remove')}</button></div>`;
      status.querySelector('button').focus();
      return;
    }
    const [action, scope] = cmd.split('-');
    const group = scope === 'group', list = group ? this.config.groups : this.group.items;
    const pos = group ? 'g' : 'i', n = this[pos];
    if (action === 'add') {
      this.styleScope = group ? 'group' : 'item';
      const entry = group
        ? {title:this.tr('Ny gruppe','New group'), layout:'tiles', items:[]}
        : {kind:this.group.layout === 'lights' ? 'light' : 'button', entity:''};
      this[pos] = list.push(entry) - 1;
      this.tab = group ? 'group' : 'item';
    } else if (action === 'duplicate') {
      list.splice(n + 1, 0, structuredClone(list[n]));
      this[pos] = n + 1;
    } else if (action === 'up' || action === 'down') {
      const to = n + (action === 'up' ? -1 : 1);
      if (to < 0 || to >= list.length) return;
      [list[n], list[to]] = [list[to], list[n]];
      this[pos] = to;
    } else if (action === 'delete') {
      list.splice(n, 1);
    } else return;
    if (group && action !== 'up' && action !== 'down') this.i = 0;
    this.commit(true, true);
    if (action === 'add' || action === 'duplicate') {
      const input = this.shadowRoot.querySelector(group ? '[name="group.title"]' : '[name="name"]');
      input?.focus();
      input?.select();
    }
  }

  async image(input) {
    const file = input.files[0], selected = this.item;
    if (!file) return;
    input.value = '';
    if (file.size > 4 * 1024 * 1024 || !['image/png','image/webp','image/jpeg'].includes(file.type)) {
      return this.message(this.tr('Vælg PNG, JPG eller WebP på højst 4 MB.', 'Choose PNG, JPG or WebP up to 4 MB.'), true);
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!input.isConnected || selected !== this.item) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 96 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      selected.icon = canvas.toDataURL('image/png');
      this.commit(true);
      this.message(this.tr('Ikonet gemmes i kortets konfiguration.', 'The icon is stored in the card configuration.'));
    } catch {
      if (input.isConnected) this.message(this.tr('Billedet kunne ikke læses.', 'Unable to read this image.'), true);
    } finally { URL.revokeObjectURL(url); }
  }

  static css = `
    :host{display:block;width:100%;min-width:0;container:editor / inline-size}
    *{box-sizing:border-box;min-width:0}
    [hidden]{display:none!important}
    section{
      color-scheme:light dark;
      --fg:light-dark(#1f2b37,#edf2f8);--sub:light-dark(#526575,#a6b4c2);
      --bg:light-dark(#f4f6f8,#22272e);--field:light-dark(#fff,#13191f);
      --edge:light-dark(#b4c1ce,#424d59);--link:light-dark(#006cae,#8fceff);
      --chosen:light-dark(#e2f1ff,#233d54);--danger:light-dark(#ad3137,#ffaaaa);
      font:500 13px/1.35 system-ui,-apple-system,sans-serif;
      color:var(--fg);background:var(--bg);border:1px solid var(--edge);
      border-radius:16px;padding:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;
      overflow-wrap:anywhere
    }
    section[data-theme=dark]{color-scheme:dark}
    section[data-theme=light]{color-scheme:light}
    h3{margin:5px 0 0;padding-top:12px;border-top:1px solid var(--edge);font-size:13px;font-weight:650}
    label,small{font-size:12px;color:var(--sub)}
    label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;align-content:end}
    select,input,button,textarea{
      display:block;max-width:100%;margin:0;font:500 13px/1.3 system-ui,-apple-system,sans-serif;
      padding:7px 8px;min-height:36px;border:1px solid var(--edge);border-radius:8px;
      background:var(--field);color:var(--fg);accent-color:var(--link)
    }
    select,input,textarea{width:100%}
    input::placeholder,textarea::placeholder{color:var(--sub);opacity:.85}
    textarea{font:12px/1.4 ui-monospace,monospace;resize:vertical}
    button,select,input[type=color],input[type=range],input[type=checkbox]{cursor:pointer}
    button{font-weight:550;touch-action:manipulation}
    button:disabled{opacity:.52;cursor:default}
    button:not(:disabled):hover,button[aria-pressed=true],.tabs button[aria-pressed=true]{color:var(--link);background:var(--chosen)}
    button[aria-pressed=true]{border-color:var(--link)}
    .danger,.error,textarea:invalid{color:var(--danger)}
    :focus-visible{outline:2px solid var(--link);outline-offset:1px}
    .two,.three,.four,.secondary,.tabs,.tools,.manage,.picker,.icon-line,.scale,.line,.check,.property{display:grid;gap:8px;align-items:end}
    .picker{grid-template-columns:minmax(0,1fr) 88px}
    .gap-field{display:grid;grid-template-columns:1fr auto;align-items:end;gap:8px}
    .picker button{color:var(--link)}
    .secondary{grid-template-columns:1.55fr 1fr}
    .two{grid-template-columns:repeat(2,minmax(0,1fr))}
    .three{grid-template-columns:repeat(3,minmax(0,1fr))}
    .four{grid-template-columns:repeat(4,minmax(0,1fr))}
    .tools,.tabs{grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:stretch;gap:4px}
    .tabs{padding:3px;border-radius:11px;background:var(--field);margin:2px 0}
    .tabs.tab{grid-auto-columns:auto}
    .tabs button,.tools button,.manage button{font-size:12px;padding:5px 3px}
    .tabs button{border-color:transparent;background:transparent;color:var(--sub)}
    .manage{grid-template-columns:1fr 1fr 1.35fr 1fr;gap:5px;align-items:stretch}
    .icon-line{grid-template-columns:minmax(0,1fr);grid-auto-flow:column;grid-auto-columns:auto}
    .icon-line img{width:32px;height:32px;object-fit:contain;align-self:end;margin-bottom:2px}
    summary{cursor:pointer;color:var(--link);font-size:12px;padding:4px 0}
    .palette{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:5px;margin-top:7px}
    .palette ha-icon{display:inline-flex;width:21px;height:21px}
    .palette button{display:grid;place-items:center;min-height:40px;padding:0;--mdc-icon-size:21px}
    .line,.check{align-items:center;grid-template-columns:1fr auto}
    .check{grid-template-columns:auto 1fr;min-height:36px}
    .check input{width:19px;height:19px;min-height:0}
    .scale{grid-template-columns:1fr minmax(44px,1.05fr) 72px 32px;align-items:center;font-size:12px;color:var(--sub);gap:5px}
    input[type=range]{padding:0;background:transparent;border:none}
    .property{grid-template-columns:1fr 32px;gap:4px}
    input[type=color]{padding:3px}
    .restore{font-size:18px;padding:0;color:var(--link)}
    .restore:disabled{background:transparent;color:var(--sub);border-color:transparent}
    :is(.property,.scale):has(.restore:enabled) :is(input[type=number],input[type=color]){border-color:var(--link)}
    #status:empty{display:none}
    #status{font-size:12px}
    #status .tools{margin-top:5px}
    @container editor (max-width:350px){
      section{padding:10px;gap:8px}
      .tabs,.tools{gap:2px}
      .tabs button{padding-inline:1px}
      .picker{grid-template-columns:minmax(0,1fr) 80px}
      .icon-line button{font-size:12px;padding:4px}
    }
    @container editor (max-width:292px){
      .tabs,.manage,.four{grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))}
      .tabs button:last-child:nth-child(odd){grid-column:1/-1}
      .three{grid-template-columns:1fr}
      .scale{grid-template-columns:1fr 72px 32px}
      .scale span{grid-column:1/-1}
      .icon-line,.secondary{grid-auto-flow:row;grid-template-columns:minmax(0,1fr)}
    }
    @media(pointer:coarse){
      button,select,input:not([type=checkbox]){min-height:44px}
      select,input:not([type=color]),textarea{font-size:16px}
    }`;
}
