// Home Assistant and the offline demo share the same visual editor.
const hpIcons = [
  'mdi:check-circle','mdi:close-circle','mdi:alert','mdi:help-circle-outline',
  'mdi:shield-check','mdi:shield-off-outline','mdi:lock','mdi:lock-open-variant',
  'mdi:play-circle','mdi:stop-circle','mdi:timer-sand','mdi:progress-clock',
  'mdi:speaker','mdi:speaker-multiple','mdi:volume-off','mdi:volume-low','mdi:volume-medium','mdi:volume-high',
  'mdi:server','mdi:server-off','mdi:lightbulb-on','mdi:lightbulb-outline',
  'mdi:lightbulb','mdi:lamp','mdi:floor-lamp','mdi:sofa','mdi:bed','mdi:ceiling-light',
  'mdi:television','mdi:desk','mdi:alarm-light','mdi:desktop-classic','mdi:power-socket-eu',
  'mdi:printer-3d','mdi:fan','mdi:fan-off','mdi:fridge','mdi:cctv','mdi:cctv-off',
  'mdi:cloud-check','mdi:home','mdi:tree','mdi:weather-night','mdi:shower-head','mdi:palette-outline'
];

function hpIconPalette(selected) {
  return hpIcons.map(icon => `<button type="button" aria-label="${icon}" title="${icon}" data-icon="${icon}"
    aria-pressed="${selected === icon}"><ha-icon icon="${icon}" aria-hidden="true"></ha-icon></button>`).join('');
}

const hpIconFormats = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',svg:'image/svg+xml',webp:'image/webp'};
const hpIconAccept = [...new Set(Object.values(hpIconFormats))].join(',');
const hpIconPathHelp = t=>t('Brug et HA-ikon eller en sti under /local/, /config/www/ eller /affalddk/img/.',
  'Use an HA icon or a path under /local/, /config/www/ or /affalddk/img/.');
const hpIconHelp = t=>t('PNG, JPG, GIF, SVG eller WebP · maks. 4 MB','PNG, JPG, GIF, SVG or WebP · max. 4 MB');

async function hpReadIcon(file,t,iconSize) {
  const extension = file.name.split('.').pop().toLowerCase();
  const type = !file.type || file.type==='application/octet-stream' || file.type==='image/jpg'
    ? hpIconFormats[extension] : file.type;
  if (file.size > 4 * 1024 * 1024 || !Object.values(hpIconFormats).includes(type)) {
    throw Error(hpIconHelp(t));
  }
  const blob = file.type===type ? file : file.slice(0,file.size,type);
  let url;
  try {
    const image = new Image();
    // Canvas freezes animation at one frame. Preserve GIF frames and SVG vectors.
    if (type==='image/gif' || type==='image/svg+xml') {
      const source = await new Promise((resolve,reject)=>{
        const reader = new FileReader();
        reader.onload = ()=>resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      if (hpIconType(source)!=='image') throw Error();
      image.src = source;
      await image.decode();
      return source;
    }
    url = URL.createObjectURL(blob);
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const side = units(iconSize,96,96,hpIconRange[1]);
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    throw Error(t('Billedet kunne ikke læses.', 'Unable to read this image.'));
  } finally { if (url) URL.revokeObjectURL(url); }
}

// A card dialog is normally destroyed before the next one opens. Keep just
// one in-memory snapshot in this tab, separate from the editor's style copy.
const hpCopyEvents = new EventTarget();
let hpCopied = null;

class HomePulseEditor extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({mode: 'open'});
    this.resetNavigation();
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
    root.addEventListener('hp-colors-changed', () => this.commit());
    root.addEventListener('submit', e => e.preventDefault());
  }

  resetNavigation() {
    this.pendingPaste = null;
    this.g = this.i = 0;
    this.expanded = -1;
    this.styleScope = this.panel = null;
    this.gesture = 'tap_action';
    if (this.config) this.render();
  }

  connectedCallback() {
    hpCopyEvents.addEventListener('change',this.refreshCopy);
    // A host can reopen the same editor. Config and state updates within a
    // session must leave the active folder and focused input alone.
    if (this.config) this.resetNavigation();
  }

  disconnectedCallback() {
    hpCopyEvents.removeEventListener('change',this.refreshCopy);
    this.pendingPaste = null;
  }

  get copied() {
    return hpCopied && hpCopied.user === this._hass?.user?.id ? hpCopied : null;
  }

  refreshCopy = () => {
    this.pendingPaste = null;
    // Never rebuild a form while another editor is typing in it.
    if (this.config && (!this.panel || this.panel === 'move' || this.panel === 'order')) this.render();
  };

  get group() { return this.config?.groups[this.g]; }
  get item() { return this.group?.items[this.i]; }
  get styleTarget() {
    if (this.styleScope === 'global' || !this.group) return this.config;
    return this.styleScope === 'group' || !this.item ? this.group : this.item;
  }
  get effectiveStyle() {
    const owner = this.styleTarget;
    return hpStyle(owner === this.item ? owner : null, this.config, owner === this.config ? null : this.group);
  }
  get hasVolume() {
    const owner = this.styleTarget;
    return owner === this.config || (owner === this.group
      ? owner.items.some(i=>i.kind==='volume') : owner.kind==='volume');
  }
  get clockColors() {
    const style=this.effectiveStyle;
    const time_color=style.name_color || (this.lightTheme?'#202e3a':'#e9eef4');
    const secondary=style.secondary_color || (this.lightTheme?'#586978':'#9ca6b2');
    return {time_color,date_color:secondary,location_color:secondary};
  }
  get volumeRail() { return this.lightTheme ? '#dce1f6' : hpVolumeDefaults.volume_rail_color; }
  get language() { return this.config?.language === 'en' ? 'en' : 'da'; }
  get theme() {
    const theme = this.config?.theme;
    if (theme === 'light' || theme === 'dark') return theme;
    const dark = this._hass?.themes?.darkMode;
    return dark == null ? 'auto' : dark ? 'dark' : 'light';
  }
  get lightTheme() {
    return this.theme === 'light' || (this.theme === 'auto' && !matchMedia('(prefers-color-scheme: dark)').matches);
  }
  tr(da, en) { return this.language === 'da' ? da : en; }
  set hass(value) {
    const previous = this.theme;
    const user = this._hass?.user?.id;
    this._hass = value;
    if (user !== value?.user?.id) this.refreshCopy();
    if (this.config && previous !== this.theme) {
      this.shadowRoot.querySelector('section').dataset.theme = this.theme;
      if (this.panel === 'background' && !this.effectiveStyle.background_color) {
        const hex = this.shadowRoot.querySelector('[data-background-hex]');
        this.shadowRoot.querySelector('[name="style.background_color"]').value = this.tileBase;
        if (hex !== this.shadowRoot.activeElement) hex.value = this.tileBase;
      }
      if (this.panel === 'clock') {
        for (const [key,color] of Object.entries(this.clockColors)) {
          if (!hpValidColor(this.item.clock?.[key])) this.shadowRoot.querySelector(`[name="clock.${key}"]`).value=color;
        }
      }
      if (this.panel === 'volume' && !this.effectiveStyle.volume_rail_color) {
        this.shadowRoot.querySelector('[name="style.volume_rail_color"]').value = this.volumeRail;
      }
    }
    this.showFadeSupport();
  }

  // Opaque equivalents of the EcoPulse panel over the midpoint of each gradient.
  get tileBase() { return this.lightTheme ? '#f8fafb' : '#262a2f'; }

  showFadeSupport() {
    const info=this.shadowRoot.querySelector('[data-fade-support]');
    if (!info) return;
    const entity=this._hass?.states?.[this.item.entity];
    const msg=entity?.attributes?.supported_features == null || !hpReading(entity)
      ? this.tr('Lampens understøttelse er ukendt.','Transition support is unknown.')
      : hpSupportsTransition(entity)
        ? this.tr('Denne lampe understøtter overgange.','This light supports transitions.')
        : this.tr('Denne lampe melder ingen understøttelse af overgange.','This light does not report transition support.');
    if (info.textContent!==msg) info.textContent=msg;
  }

  setConfig(config) {
    // The host may echo config-changed immediately. Do not rebuild active inputs.
    const signature = JSON.stringify(config);
    if (signature === this.signature) return;
    this.pendingPaste = null;
    this.config = structuredClone(config);
    this.config.groups ??= [];
    for (const group of this.config.groups) group.items ??= [];
    if ((!this.group && this.styleScope === 'group') || (!this.item && this.styleScope === 'item')) {
      this.styleScope = this.panel = null;
    }
    this.signature = signature;
    this.render();
  }

  selectItem(groupIndex, itemIndex) {
    if (!this.config?.groups[groupIndex]?.items[itemIndex]) return;
    this.navigate({go:'item',g:groupIndex,i:itemIndex});
  }

  notifySelection() {
    this.dispatchEvent(new CustomEvent('hp-editor-select', {
      detail: {groupIndex: this.g, itemIndex: this.i, scope: this.styleScope}, bubbles: true, composed: true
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
    if (item.kind === 'theme') return item.name || this.tr('Tema','Theme');
    if (item.kind === 'clock') return item.name || item.clock?.time_zone || this.tr('Ur ', 'Clock ') + (i + 1);
    return item.name || this._hass?.states?.[item.entity]?.attributes?.friendly_name ||
      item.entity || this.tr('Knap ', 'Button ') + (i + 1);
  }
  groupLabel(group, i) {
    return String(group.title || '').trim() || this.tr('Gruppe ', 'Group ') + (i + 1);
  }

  copiedLabel() {
    const {name,kind,group} = this.copied;
    const n = group.items.length;
    return esc(name) + (kind==='item' ? '' : ' · '+n+' '+(n===1 ? this.tr('knap','button') : this.tr('knapper','buttons')));
  }

  pasteLabel() {
    return this.copied.kind==='group' ? this.tr('Indsæt knapper i gruppen','Paste buttons into group')
      : this.tr('Indsæt knap','Paste button');
  }

  copyActions(icon) {
    const group = this.styleScope==='group';
    const name = group ? this.tr('Kopiér gruppe','Copy group') : this.tr('Kopiér knap','Copy button');
    const paste = group && this.copied?.group.items.length;
    return `<div class="copy-actions">
      <button type="button" class="copy" data-cmd="copy-${this.styleScope}">${icon('mdi:content-copy')}${name}</button>
      ${paste ? `<button type="button" class="paste" data-cmd="paste-items">
        ${icon('mdi:content-paste')}<span>${this.pasteLabel()}<small>${this.copiedLabel()}</small></span></button>` : ''}
    </div>`;
  }

  pastePanel(icon) {
    const t=this.tr.bind(this);
    const {index,clip}=this.pendingPaste;
    const fresh=index===null;
    const target=fresh ? null : this.config.groups[index];
    const label=fresh ? t('Indsæt som ny gruppe','Paste as new group') : this.pasteLabel();
    const destination=fresh ? t('Ny gruppe sidst på kortet','New group at the end of this card') : this.groupLabel(target,index);
    const hint=fresh ? t('Gruppens navn, layout og knapper følger med.','The group keeps its name, layout and buttons.')
      : t('Knapperne tilføjes til sidst. Gruppens layout og eksisterende knapper bevares.',
        'Buttons are appended. The group keeps its layout and existing buttons.');
    const playerWarning=target && (target.items.length+clip.group.items.length>1) &&
      [...target.items,...clip.group.items].some(i=>i.kind==='volume' && i.show_media_player);
    const choice=(cmd,symbol,title,body)=>`<button type="button" class="goto" data-cmd="${cmd}">
      ${icon(symbol)}<span><strong>${title}</strong><small>${body}</small></span>${icon('mdi:chevron-right')}</button>`;
    return `<button type="button" class="back" data-cmd="cancel-paste">${icon('mdi:arrow-left')}${t('Annuller','Cancel')}</button>
      <div class="stitle">${icon('mdi:content-paste')}<strong>${label}</strong></div>
      <div class="copied"><strong>${this.copiedLabel()}</strong>
        <div>${icon('mdi:arrow-right')}${esc(destination)}</div><small>${hint}</small>
        ${playerWarning ? `<strong>${t('Medieafspilleren er kun synlig, når lydstyrkeknappen står alene i en gruppe.',
          'The media player is only visible when the volume button is alone in its group.')}</strong>` : ''}</div>
      <div class="list choices">
        ${choice('paste-keep','mdi:palette-outline',t('Behold udseende','Keep appearance'),
          t('Bevar også farver, størrelser og synlighed fra den oprindelige gruppe og kortet.',
            'Keep colours, sizes and visibility inherited from the original group and card.'))}
        ${choice('paste-inherit','mdi:layers-outline',fresh?t('Brug kortets stil','Use card style'):t('Brug gruppens stil','Use group style'),
          t('Følg de nye indstillinger. Behold entiteter, ikoner, tekster og handlinger.',
            'Follow the new defaults. Keep entities, icons, labels and actions.'))}
      </div>`;
  }

  transfer(cmd,g) {
    const t=this.tr.bind(this);
    if (cmd==='copy-group' || cmd==='copy-item') {
      const group=cmd==='copy-group';
      const selection=hpCopySelection(this.config,this.g,group?null:this.i);
      if (!selection) return;
      const name=group ? this.groupLabel(this.group,this.g) : this.itemLabel(this.item,this.i);
      hpCopied={...selection,name,user:this._hass?.user?.id};
      hpCopyEvents.dispatchEvent(new Event('change'));
      this.message(t(`“${name}” er kopieret. Åbn gruppetræet på dette eller et andet kort i samme fane.`,
        `“${name}” copied. Open the group tree on this card or another card in the same tab.`));
      return;
    }
    if (cmd==='clear-clipboard') {
      hpCopied=null;
      hpCopyEvents.dispatchEvent(new Event('change'));
      this.shadowRoot.querySelector('[data-cmd="add-group"]')?.focus();
      return;
    }
    const clip=this.copied;
    if (!clip) return;
    if (cmd==='paste-group' || cmd==='paste-items' || cmd==='paste-here') {
      const index=cmd==='paste-group' ? null : cmd==='paste-here' ? Number(g) : this.g;
      if (index===null ? clip.kind!=='group' : !this.config.groups[index]) return;
      this.pendingPaste={clip,index,cmd};
      this.render();
      this.shadowRoot.querySelector('.back').focus();
      return;
    }
    const pending=this.pendingPaste;
    if (!pending || pending.clip!==clip) return;
    this.pendingPaste=null;
    if (cmd==='cancel-paste') {
      this.render();
      this.shadowRoot.querySelector(`[data-cmd="${pending.cmd}"]`)?.focus();
      return;
    }
    if (!hpPasteSelection(this.config,clip,pending.index,cmd==='paste-keep')) {
      this.render();
      return this.message(t('Kunne ikke indsætte kopien.','Could not paste this copy.'),true);
    }
    this.g=this.expanded=pending.index ?? this.config.groups.length-1;
    this.i=this.group.items.length-clip.group.items.length;
    this.styleScope='group';
    this.panel=null;
    this.commit(true,true);
    this.shadowRoot.querySelector('.back')?.focus();
    const n=clip.group.items.length;
    this.message(pending.index===null ? t('Gruppen er indsat.','Group pasted.') :
      n===1 ? t('Én knap er tilføjet.','One button added.') : t(`${n} knapper er tilføjet.`,`${n} buttons added.`));
  }

  // Navigation belongs to this editor instance, never to the saved card.
  navigate({go, g, i, part}) {
    this.pendingPaste = null;
    const previous = this.panel;
    let focus = '.back';
    if (go === 'fold') {
      this.expanded = this.expanded === +g ? -1 : +g;
      focus = `[data-go="fold"][data-g="${g}"]`;
    } else if (go === 'home' || go === 'members') {
      focus = this.styleScope === 'global' ? '[data-go="global"]'
        : this.styleScope === 'item' ? `[data-go="item"][data-g="${this.g}"][data-i="${this.i}"]`
        : `[data-go="group"][data-g="${this.g}"]`;
      this.styleScope = null;
      this.panel = null;
    } else if (go === 'slice') {
      this.panel = part;
    } else if (go === 'prev') {
      this.panel = null;
      focus = `[data-part="${previous}"]`;
    } else {
      this.styleScope = go;
      this.panel = null;
      if (go !== 'global') {
        if (g != null) this.expanded = this.g = +g;
        this.i = i == null ? 0 : +i;
      }
    }
    this.render();
    this.shadowRoot.querySelector(focus)?.focus();
    this.notifySelection();
  }

  tree(icon) {
    const t = this.tr.bind(this);
    const arrow = icon('mdi:chevron-right');
    const leaves = (group, n) => `<div class="leaves" id="items-${n}">
      ${group.items.map((item,k) => {
        const m = model(item,this._hass?.states);
        const source = hpResolveRules(hpStyleOwners(this.config,group,item),m.status,m.numeric).icon_source || m.icon;
        const symbol = item.kind === 'clock' ? 'mdi:clock-outline' : hpIconType(source) === 'icon' ? source : 'mdi:image-outline';
        return `<button type="button" class="leaf" data-go="item" data-g="${n}" data-i="${k}">
          ${icon(symbol)}<span>${esc(this.itemLabel(item,k))}</span>${arrow}</button>`;
      }).join('')}
      <button type="button" class="leaf add" data-cmd="add-item" data-g="${n}">
        ${icon('mdi:plus')}<span>${t('Tilføj knap','Add button')}</span></button>
      ${this.copied?.group.items.length ? `<button type="button" class="leaf paste" data-cmd="paste-here" data-g="${n}">
        ${icon('mdi:content-paste')}<span>${this.pasteLabel()}</span></button>` : ''}
    </div>`;
    const groups = this.config.groups.map((group,n) => {
      const open = this.expanded === n;
      const title = esc(this.groupLabel(group,n));
      return `<div class="node${open?' opened':''}">
        <div class="folder">
          <button type="button" data-go="fold" data-g="${n}" aria-expanded="${open}" ${open?`aria-controls="items-${n}"`:''}>
            ${open?icon('mdi:chevron-down'):arrow}${icon(open?'mdi:folder-open-outline':'mdi:folder-outline')}
            <span>${title}</span>${hpShowGroup(this.config,group)?'':icon('mdi:eye-off-outline')}
          </button>
          <button type="button" data-go="group" data-g="${n}" aria-label="${t('Redigér gruppe','Edit group')} · ${title}">
            ${icon('mdi:tune-variant')}<span>${t('Redigér','Edit')}</span></button>
        </div>${open?leaves(group,n):''}
      </div>`;
    }).join('');
    return `<button type="button" class="subtop" data-go="global">${icon('mdi:card-outline')}
        <span>${t('Kort og fælles indstillinger','Card and defaults')}</span>${arrow}</button>
      <div class="titlebar"><div class="kicker">${t('Grupper og knapper','Groups and buttons')}</div>
        <button type="button" class="add" data-cmd="add-group">${icon('mdi:plus')}${t('Gruppe','Group')}</button></div>
      ${this.copied ? `<div class="copied">
        <div class="titlebar"><div>${icon('mdi:clipboard-check-outline')}<strong>${this.copiedLabel()}</strong></div>
          <button type="button" data-cmd="clear-clipboard">${t('Ryd','Clear')}</button></div>
        ${this.copied.kind==='group' ? `<button type="button" class="paste" data-cmd="paste-group">
          ${icon('mdi:folder-plus-outline')}${t('Indsæt som ny gruppe','Paste as new group')}</button>` : ''}
        ${this.copied.group.items.length ? `<small>${t('Åbn en gruppe for at indsætte kopien dér.','Open a group to paste into it.')}</small>` : ''}
      </div>` : ''}
      ${groups ? `<div class="tree">${groups}</div>` : `<small>${t('Opret din første gruppe.','Add your first group.')}</small>`}`;
  }

  menu(panels) {
    const t = this.tr.bind(this);
    const icon = name => `<ha-icon icon="${esc(name)}" aria-hidden="true"></ha-icon>`;
    if (this.pendingPaste) return this.pastePanel(icon);
    if (!this.styleScope) return this.tree(icon);
    const all = this.styleScope === 'global', group = this.styleScope === 'group';
    const clock = !all && !group && this.item.kind === 'clock';
    const theme = !all && !group && this.item.kind === 'theme';
    const name = all ? t('Hele kortet','Whole card') : group ? this.groupLabel(this.group,this.g) : this.itemLabel(this.item,this.i);
    const title = all ? t('Kort','Card') : group ? t('Gruppe','Group') : t('Knap','Button');
    const description = all ? t('Standard for alle knapper','Defaults for all buttons') :
      group ? t('Stil for gruppens knapper','Group button style') : t('Denne knaps stil','Button style');
    const labels = {
      card: ['mdi:card-outline',t('Kortets indstillinger','Card settings')],
      surface: ['mdi:invert-colors',t('Kortets baggrund','Card background')],
      group: ['mdi:form-textbox',t('Navn og synlighed','Name and visibility')],
      layout: ['mdi:view-grid-outline',t('Layout og afstand','Layout and spacing')],
      order: ['mdi:sort-variant',t('Flyt, kopiér eller fjern gruppen','Move, copy or remove group')],
      item: ['mdi:gesture-tap-button',clock || theme ? t('Navn og type','Name and type') : t('Navn og entitet','Name and entity')],
      clock: ['mdi:clock-outline',t('Ur og tidszoner','Clock and time zones')],
      icon: ['mdi:image-outline',t('Ikon og billede','Icon and image')],
      extra: ['mdi:link-variant',t('Sekundære entiteter','Secondary entities')],
      actions: ['mdi:gesture-double-tap',t('Tryk og handlinger','Tap actions')],
      move: ['mdi:swap-vertical',t('Flyt, kopiér eller fjern knappen','Move, copy or remove button')],
      background: ['mdi:format-color-fill',t('Knapbaggrund og opacitet','Button background and opacity')],
      visibility: ['mdi:eye-outline',t('Visning af navn og status','Name and status visibility')],
      sizes: ['mdi:format-size',t('Tekst- og ikonstørrelse','Text and icon sizes')],
      colors: ['mdi:palette-outline',t('Faste farver','Base colours')],
      rules: ['mdi:palette-swatch-outline',theme ? t('Tilstande','States') : t('Tilstande og grænseværdier','States and thresholds')],
      slider: ['mdi:tune-variant',t('Lysskyder og overgang','Light slider and fade')],
      volume: ['mdi:volume-high',t('Lydstyrke','Volume')],
      space: ['mdi:border-outside',t('Form, afstand og marginer','Shape, spacing and margins')],
      copy: ['mdi:content-copy',all ? t('Nulstil fælles stil','Reset global style') : t('Kopiér eller nulstil stil','Copy or reset style')]
    };
    const basics = all ? ['card','surface'] : group ? ['group','layout','order'] :
      clock ? ['item','clock','move','actions'] : theme ? ['item','icon','move','actions'] : ['item','icon','extra','move','actions'];
    const hasLights = all || (group ? this.group.layout === 'lights' || this.group.items.some(i=>i.kind==='light') : this.item.kind==='light');
    const style = clock ? ['background','space','copy'] : theme ? ['background','sizes','colors','rules','space','copy'] :
      ['visibility','background','sizes','colors','rules',...(hasLights?['slider']:[]),
      ...(this.hasVolume?['volume']:[]),'space','copy'];
    const back = (go,text) => `<button type="button" class="back" data-go="${go}">${icon('mdi:arrow-left')}<span>${esc(text)}</span></button>`;
    const key = this.panel;
    if (basics.includes(key) || style.includes(key)) {
      const [symbol,label] = labels[key];
      const hint = this.styleTarget.style_parents ?
        t('Bruger kopierede indstillinger. Skift tilbage under Kopiér eller nulstil stil.',
          'Using copied defaults. Switch back under Copy or reset style.')
        : all ? t('Grupper og knapper kan have egne værdier.','Groups and buttons can override these settings.')
        : group ? t('Gælder kun her. Knapper med egne værdier beholder dem.','Only applies here. Buttons retain individual settings.')
        : t('Følger gruppen, indtil du ændrer et felt.','Inherits group settings until a field is changed.');
      return `${back('prev',name)}<div class="stitle">${icon(symbol)}<strong>${label}</strong></div>
        ${style.includes(key) && !(all && key==='space') && !(theme && key==='rules')?`<small>${hint}</small>`:''}
        <div class="area" data-fields="${key}">${style.includes(key)?panels.style(key):panels[key]()}
          ${key==='move'||key==='order' ? this.copyActions(icon) : ''}</div>`;
    }
    this.panel = null;
    const list = keys => `<div class="list">${keys.map(k=>`<button type="button" class="goto" data-go="slice" data-part="${k}">
      ${icon(labels[k][0])}<span>${labels[k][1]}</span>${icon('mdi:chevron-right')}</button>`).join('')}</div>`;
    const caption = !all && !group ? esc(this.groupLabel(this.group,this.g))+' <b>/</b> ' : '';
    const related = all ? '' : group
      ? `<button type="button" class="subtop" data-go="members">${icon('mdi:gesture-tap-button')}<span>${t('Knapper i gruppen','Group buttons')}</span>${icon('mdi:chevron-right')}</button>`
      : `<button type="button" class="subtop" data-go="group" data-g="${this.g}">${icon('mdi:layers-outline')}<span>${t('Redigér gruppen','Edit group')} · ${esc(this.groupLabel(this.group,this.g))}</span>${icon('mdi:chevron-right')}</button>`;
    const remove = all ? '' : `<button type="button" class="danger quick-remove" data-cmd="remove-${this.styleScope}">
      ${icon('mdi:trash-can-outline')}${group ? t('Fjern gruppe','Remove group') : t('Fjern knap','Remove button')}</button>`;
    return `${back('home',t('Gruppetræ','Group tree'))}
      <div class="identity">${icon(all?'mdi:card-outline':group?'mdi:layers-outline':clock?'mdi:clock-outline':'mdi:gesture-tap-button')}
        <div><small>${title}</small><strong>${caption}${esc(name)}</strong></div></div>
      ${all ? '' : this.copyActions(icon)}
      ${list(basics)}<div class="groupblock"><div class="kicker">${description}</div>${list(style)}</div>${related}${remove}`;
  }


  render() {
    const t = this.tr.bind(this), config = this.config;
    const root = this.shadowRoot;
    const focused = root.activeElement;
    const key = focused?.id ? '#' + focused.id
      : ['name', 'data-cmd', 'data-gesture'].find(k => focused?.hasAttribute(k));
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
    const nav = (attr, selected, labels) => `<div class="tabs ${attr}">${Object.entries(labels).map(([id, label]) =>
      `<button type="button" data-${attr}="${id}" aria-pressed="${selected === id}">${label}</button>`).join('')}</div>`;
    const sides = {top:t('Top','Top'), right:t('Højre','Right'), bottom:t('Bund','Bottom'), left:t('Venstre','Left')};
    const gapField = (name, label, value, reset, fallback = 'Auto') =>
      `<div class="gap-field">${field(name,label,value,
        `type="number" min="0" max="96" placeholder="${esc(fallback)}"`)}
        ${button('clear-' + name,reset,value == null)}</div>`;

    const resetBackground = t('Nulstil til standard','Reset to default');
    const backgroundPicker = (name, color, reset = '') => {
      const gradient = !color && name === 'background_color';
      const value = color || (gradient ? (this.lightTheme ? '#e2e8ee' : '#13171c') : this.tileBase);
      return `<div class="background-picker${reset ? ' with-reset' : ''}">
        ${field(name,t('Farve','Colour'),value,`type="color" class="${gradient ? 'gradient' : ''}"`)}
        <label>HEX<input data-background-hex autocomplete="off" spellcheck="false"
          placeholder="EcoPulse" value="${gradient ? '' : value}"></label>
        ${reset}
      </div>`;
    };
    const surfacePanel = () => {
      const {color,opacity} = hpBackground(config);
      const opacityLabel = t('Opacitet (%)','Opacity (%)');
      return `${backgroundPicker('background_color',color)}
          <div class="opacity">
            <label for="alpha">${opacityLabel}</label>
            <input id="alpha" type="range" min="0" max="100" value="${opacity}" data-scale="background_opacity">
            <input type="number" min="0" max="100" name="background_opacity" aria-label="${opacityLabel}" value="${opacity}">
          </div>
          <label class="check"><input name="show_card_border" type="checkbox" ${config.show_card_border !== false ? 'checked' : ''}>${t('Vis kantlinje','Show border')}</label>
          <small>${t('Gælder selve kortet. Vælg Knapbaggrund og opacitet for at ændre knapper og lysrækker.',
            'Applies to the card itself. Use Button background and opacity to change buttons and light rows.')}</small>
          ${button('clear-background',resetBackground)}`;
    };

    const layoutPanel = () => {
      const heading = config.show_title === true || hpShowTitle(config);
      const titles = config.show_group_titles !== false;
      return `<label class="check"><input name="show_title" type="checkbox" ${heading ? 'checked' : ''}>${t('Vis overskrift', 'Show card heading')}</label>
        ${heading ? field('title', t('Overskrift', 'Heading'), config.title) : ''}
        <label class="check"><input name="show_group_titles" type="checkbox" ${titles ? 'checked' : ''}>${t('Vis gruppenavne', 'Show group names')}</label>
        ${gapField('group_gap',t('Afstand mellem grupper i px','Space between groups in px'),config.group_gap,'Auto')}
        <div class="two">
          ${select('language', t('Sprog', 'Language'), {da:'Dansk', en:'English'}, this.language)}
          ${select('theme', t('Tema', 'Theme'), {auto:'Auto', dark:t('Mørkt','Dark'), light:t('Lyst','Light')}, config.theme || 'auto')}
          ${field('width', t('Bredde i px eller %','Width in px or %'), config.width === 'auto' ? '' : config.width,
            'placeholder="Auto" autocomplete="off" spellcheck="false"')}
          ${field('height', t('Højde i px','Height in px'), config.height === 'auto' ? '' : config.height,
            'type="number" min="100" max="4096" placeholder="Auto"')}
        </div>
        <div class="line"><small>${t('Tomme felter følger kolonnen og indholdet.', 'Empty fields follow the column and content.')}</small>${button('auto-size', 'Auto')}</div>
        ${cardMargins()}`;
    };

    const groupPanel = () => {
      const visibility = {
        '': config.show_group_titles === false ? t('Følg kortet (skjul)','Follow card (hide)') : t('Følg kortet (vis)','Follow card (show)'),
        true:t('Vis','Show'), false:t('Skjul','Hide')
      };
      return `${field('group.title', t('Gruppenavn', 'Group name'), g.title)}
        ${select('group.show_title', t('Visning af gruppenavn', 'Group name visibility'), visibility, g.show_title ?? '')}
        <small>${t('Navnet bevares i editoren, også når det er skjult på kortet.',
          'The name stays in the editor even when hidden on the card.')}</small>`;
    };

    const groupLayout = () => `<div class="two">
          ${select('group.layout', t('Visning', 'Layout'), {tiles:t('Knapper','Tiles'), lights:t('Lysrækker','Light rows'), duo:t('DUO kompakt','Compact DUO'), trio:t('TRIO kompakt','Compact TRIO')}, g.layout || 'tiles')}
          <div class="gap-field">
            ${field('group.columns', t('Kolonner', 'Columns'), hpFixedColumns(g), 'type="number" min="1" step="1" placeholder="Auto"')}
            ${button('clear-group.columns','Auto',hpFixedColumns(g)==null)}
          </div>
        </div>
        <small>${t('Angiv et fast antal kolonner, eller vælg Auto for at tilpasse antallet til bredden.',
          'Enter a fixed column count or choose Auto to fit the available width.')}</small>
        ${['duo','trio'].includes(g.layout) ? `
          <label class="check"><input name="group.duo_shared" type="checkbox" ${g.duo_shared===true?'checked':''}>${t('Fælles baggrund','Shared background')}</label>
          <label class="check"><input name="group.duo_divider" type="checkbox" ${g.duo_divider===true?'checked':''}>${t('Skillelinje mellem knapper','Divider between buttons')}</label>
          ${field('group.duo_gap',t('Afstand mellem kasser i px','Space between boxes in px'),g.duo_gap ?? 4,'type="number" min="0" max="64"')}
          ${g.duo_shared===true?`<div class="two">
            ${field('group.duo_background_color',t('Fælles baggrundsfarve','Shared background colour'),g.duo_background_color || this.tileBase,'type="color"')}
            ${field('group.duo_background_opacity',t('Opacitet (%)','Opacity (%)'),g.duo_background_opacity ?? 100,'type="number" min="0" max="100"')}
            ${field('group.duo_radius',t('Fælles hjørneradius','Shared corner radius'),g.duo_radius ?? 8,'type="number" min="0" max="64"')}
          </div>`:''}` : ''}
        <label class="check"><input name="group.half" type="checkbox" ${g.half ? 'checked' : ''}>${t('Halv bredde, når der er plads', 'Half width when space allows')}</label>
        ${gapField('group.gap_after',t('Afstand efter gruppen i px','Space after group in px'),
          g.gap_after,t('Følg kortet','Follow card'),config.group_gap)}
        <small>${t('Gælder frem til næste gruppe, enten til højre eller nedenunder.',
          'Sets the space to the next group, to the right or below.')}</small>`;

    const target = this.styleTarget, all = target === config, group = target === g;
    const owners = hpStyleOwners(config,all ? null : g,all || group ? null : item);
    const visible = hpVisibility(...owners);
    const resetLabel = target.style_parents ? t('Brug kopieret værdi','Use copied default') : all ? t('Brug standard','Use default') : group
      ? t('Følg alle knapper','Use global setting') : t('Følg gruppen','Use group setting');
    const reset = (key,label,settings=target.style,command=key,help=resetLabel) => `<button type="button" class="restore" data-cmd="reset-${command}"
      aria-label="${help} · ${label}" title="${help}" ${settings?.[key] == null ? 'disabled' : ''}>↺</button>`;
    const marginRows = scope => Object.entries(sides).map(([side,label])=>{
      const outer = scope === 'appearance';
      const key = outer ? 'margin_'+side : side, path = scope+'.'+key;
      const value = outer ? hpOuterMargin(config,side) : units(config.card_margin?.[side],0,0,64);
      const bounds = `min="0" max="64" value="${value}"`;
      const name = (outer ? t('Kort','Card') : t('Indvendig','Inner'))+' · '+label;
      return `<div class="scale"><span>${label}</span>
        <input type="range" ${bounds} data-scale="${path}" aria-label="${name}">
        <input type="number" ${bounds} name="${path}" aria-label="${name} (px)">
        ${reset(key,name,config[scope] || {},path)}</div>`;
    }).join('');
    const cardMargins = () => `<h3>${t('Kortets ydre marginer i px','Outer card margins in px')}</h3>
      <small>${t('Ekstra luft omkring kortet. Bund giver mere plads til det næste kort.',
        'Extra space around the card. Bottom adds space before the next card.')}</small>
      ${marginRows('appearance')}
      <h3>${t('Kortets indvendige marginer i px','Inner card margins in px')}</h3>
      <div class="line"><small>${t('Afstand fra kortets kant til knapperne.', 'Space between the card edge and the buttons.')}</small>
        ${button('clear-margins',t('Nulstil','Reset'))}</div>
      ${marginRows('card_margin')}`;
    const showInfo = (key, label) => `<div class="property info-toggle">
      <label class="check"><input type="checkbox" name="${key}" ${visible[key] !== false ? 'checked' : ''}>${label}</label>
      ${reset(key,label,target)}</div>`;
    const themeHelp = () => `<small>${t('Kræver ThemePulse 1.2.0 eller nyere i HACS. Du behøver hverken en entitet eller et separat ThemePulse-kort.',
      'Requires ThemePulse 1.2.0 or later in HACS. No entity or separate ThemePulse card is needed.')}</small>`;
    const itemPanel = () => {
      const kinds = {
        button:t('Knap','Button'), light:t('Lampe','Light'), volume:t('Lydstyrke','Volume'), clock:t('Ur','Clock'), power:t('Elforbrug','Power'),
        camera:t('Kamera','Camera'), ping:'Ping', alarm:'Alarm', game:t('Spilserver','Game server'),
        printer:t('3D-printer','3D printer'), server:t('Serverbatteri','Server battery'),
        log:t('Logfejl','Log errors'), backup:'Backup', lock:t('Lås','Lock'), theme:t('Temavælger','Theme selector')
      };
      const clock = item.kind === 'clock';
      const identity = `<div class="two">
          ${field('name', t('Knapnavn','Button name'), item.name, clock ? `placeholder="${t('Valgfrit','Optional')}"` : 'placeholder="Auto"')}
          ${select('kind', t('Type','Type'), kinds, item.kind || 'button')}
        </div>`;
      if (item.kind==='theme') return `${identity}
        ${showInfo('show_name',t('Vis knapnavn','Show button name'))}
        ${showInfo('show_primary',t('Vis Til/Fra','Show On/Off'))}
        <small>${t('Som standard åbner et tryk temavælgeren. Hold inde for at kalibrere dashboardet.',
          'By default, tap to open the theme selector or hold to calibrate the dashboard.')}</small>
        ${themeHelp()}`;
      if (clock) return `${identity}
        ${showInfo('show_name',t('Vis knapnavn','Show button name'))}
        <small>${t('Uret kræver ingen entitet. Vælg tidszoner, skrifttype og farver herunder.',
          'No entity is needed. Choose time zones, font and colours below.')}</small>
        <button type="button" class="subtop" data-go="slice" data-part="clock">
          <ha-icon icon="mdi:clock-outline"></ha-icon><span>${t('Ur og tidszoner','Clock and time zones')}</span>
          <ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
      return `${identity}
        ${entity('entity', t('Primær entitet','Primary entity'), item.entity, item.kind==='volume'?'media_player.…':'light.…')}
        ${item.kind==='volume' ? `<small>${t('Vælg en media_player, der understøtter justering af lydstyrken.',
          'Choose a media_player that supports setting the volume.')}</small>` : ''}
        ${showInfo('show_name',t('Vis knapnavn','Show button name'))}
        ${showInfo('show_primary',t('Vis primær status','Show primary status'))}
        <small>${item.kind==='printer'
          ? t('Skjul fx Slukket her. Printerstatus og resttid styres under Sekundære entiteter.',
              'Hide Off here. Manage printer status and time remaining under Secondary entities.')
          : t('Ikon, farver og handlinger følger stadig entiteten, når status er skjult.',
              'The icon, colours and actions still follow the entity when its status is hidden.')}</small>`;
    };

    const iconPanel = () => {
      const image = hpIconType(item.icon) === 'image';
      return `<div class="icon-line">
          ${field('icon', t('Ikon eller lokal sti','Icon or local path'), image ? '' : item.icon,
            'list="icons" spellcheck="false" placeholder="' + (image ? t('Eget billede','Custom image') : 'mdi:… /local/…') + '"')}
          ${image ? `<img alt="" src="${esc(item.icon)}">` : ''}
          ${button('picture', t('Billede','Image'))}
          ${image ? button('clear-icon',t('Fjern','Remove'),false,'danger') : ''}
        </div>
        <input hidden type="file" id="file" accept="${hpIconAccept}">
        <small>${hpIconPathHelp(t)}<br>${hpIconHelp(t)}</small>
        <datalist id="icons">${hpIcons.map(icon => opt(icon, '', '')).join('')}</datalist>
        <details><summary>${t('Vælg ikon','Choose icon')}</summary>
          <div class="palette">${hpIconPalette(item.icon)}</div>
        </details>`;
    };

    const extraPanel = () => {
      const extra = {
        power:t('Forbrug','Power'), camera:t('Personregistrering','Person detection'),
        alarm:t('Vagthund','Watchdog'), game:t('Spillere','Players'), printer:t('Printerstatus','Printer status')
      };
      const secondary = n => {
        const key = n === 1 ? 'secondary' : 'secondary2';
        const label = n === 1 ? extra[item.kind] : item.kind === 'printer' ? t('Sluttid','End time') : null;
        const title = label || t('Entitet ', 'Entity ') + n;
        const info = item.kind==='printer' && n===2 ? t('Resttid','Time remaining') : title;
        return `<div class="secondary">
          ${entity(key + '_entity', title, item[key + '_entity'])}
          ${field(key + '_name', t('Navn ', 'Name ') + n, item[key + '_name'], 'placeholder="' + t('Valgfrit','Optional') + '"')}
          ${showInfo('show_' + key, t('Vis ','Show ') + info.toLowerCase())}
        </div>`;
      };
      return `${secondary(1)}${secondary(2)}
        <small>${['camera','alarm'].includes(item.kind)
          ? t('Giv den første entitet et navn for at vise den på sin egen linje. Den indgår altid i status.',
              'Name the first entity to show it on its own line. It always contributes to the status.')
          : t('Skjulte værdier bruges stadig til ikoner, farver og handlinger.',
              'Hidden readings still drive icons, colours and actions.')}</small>`;
    };

    const clockPanel = () => {
      const saved = item.clock || {}, clock = {...hpClockDefaults,...saved};
      const locations = Array.isArray(clock.locations) ? clock.locations.slice(0,3) : [];
      const zone = (path,label,value,example) => field(path,label,value,
        `list="clock-zones" autocomplete="off" spellcheck="false" placeholder="${esc(example)}"`);
      const check = (key,label) => `<label class="check">
        <input type="checkbox" name="clock.${key}" ${clock[key] !== false ? 'checked' : ''}>${label}</label>`;
      const restore = (key,label) => reset(key,label,saved,'clock.'+key,t('Brug standard','Use default'));
      const size = (key,label,min=9,max=160) => {
        const bounds = `min="${min}" max="${max}" value="${units(clock[key],hpClockDefaults[key],min,max)}"`;
        return `<div class="scale"><span>${label}</span>
          <input type="range" ${bounds} data-scale="clock.${key}" aria-label="${label}">
          <input type="number" ${bounds} name="clock.${key}" aria-label="${label} (px)">
          ${restore(key,label+' (px)')}</div>`;
      };
      const colors = this.clockColors;
      const color = (key,label) => `<div class="property">
        ${field('clock.'+key,label,hpValidColor(clock[key]) ? clock[key] : (key==='alarm_color'?'#ffda75':colors[key]),'type="color"')}
        ${restore(key,label+' · '+t('Farve','Colour'))}</div>`;
      const time = t('Klokkeslæt','Time'), date = t('Dato','Date'), places = t('Lokationer','Locations');
      return `${zone('clock.time_zone',t('Primær tidszone','Primary time zone'),clock.time_zone,
          this._hass?.config?.time_zone || 'Auto')}
        <datalist id="clock-zones">${hpClockZones().map(id=>
          `<option value="${esc(id)}">${esc(id.split('/').pop().replaceAll('_',' '))}</option>`).join('')}</datalist>
        <small>${t('Søg efter en by, eller lad feltet stå tomt for at følge Home Assistant.',
          'Search for a city or leave blank to follow Home Assistant.')}</small>
        <div class="two">
          ${select('clock.format',t('Tidsformat','Time format'),{'24h':'24 h','12h':'12 h'},clock.format)}
          ${select('clock.locale',t('Datosprog','Date language'),{auto:t('Følg kortet','Use card language'),da:'Dansk',en:'English'},clock.locale)}
          ${check('show_seconds',t('Vis sekunder','Show seconds'))}
          ${check('show_date',t('Vis dato','Show date'))}
        </div>
        ${check('show_alarm',t('Vis ikon ved aktiv WakePulse-alarm','Show active WakePulse alarm icon'))}
        <div class="two">
          ${select('clock.alarm_side',t('Ikonplacering','Icon position'),{left:t('Venstre','Left'),right:t('Højre','Right')},clock.alarm_side)}
          ${select('clock.alarm_align',t('Lodret placering','Vertical alignment'),{top:t('Øverst','Top'),center:t('Midt','Centre'),bottom:t('Nederst','Bottom')},clock.alarm_align)}
        </div>
        ${size('alarm_size',t('Alarmikon','Alarm icon'),10,48)}
        ${color('alarm_color',t('Ikonfarve','Icon colour'))}
        <h3>${t('Ekstra lokationer','Extra locations')} · ${locations.length}/3</h3>
        ${locations.map((location,i)=>`<div class="two clock-location">
          ${zone(`clock.locations.${i}.time_zone`,t('Tidszone ','Time zone ')+(i+1),location?.time_zone,'Australia/Sydney')}
          <div class="gap-field">
            ${field(`clock.locations.${i}.name`,t('Navn (valgfrit)','Name (optional)'),location?.name,
              `placeholder="Auto" aria-label="${t('Navn på lokation ','Location name ')+(i+1)}"`)}
            <button type="button" class="danger" data-cmd="clock-remove" data-index="${i}"
              aria-label="${t('Fjern lokation ','Remove location ')+(i+1)}"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>
          </div></div>`).join('')}
        ${button('clock-add',t('+ Tilføj lokation','+ Add location'),locations.length >= 3,'add')}
        <h3>${t('Skrifttype og størrelse i px','Font and size in px')}</h3>
        ${select('clock.font',t('Skrifttype','Font'),{
          sans:'Sans serif',rounded:t('Afrundet','Rounded'),serif:'Serif',mono:'Monospace',
          condensed:t('Smal','Condensed'),digital:'Digital'
        },clock.font)}
        ${size('time_size',time,12,256)}
        ${size('date_size',date)}
        ${size('location_size',places)}
        <h3>${t('Farver','Colours')}</h3>
        <div class="three">
          ${color('time_color',time)}
          ${color('date_color',date)}
          ${color('location_color',places)}
        </div>`;
    };

    const movePanel = () => `${config.groups.length > 1 ? `<label>${t('Flyt til gruppe','Move to group')}<select id="move">${groupOptions()}</select></label>` : ''}
        ${manage('item', this.i, g.items.length)}`;

    const stylePanel = key => {
      const light = item?.kind === 'light';
      const theme = !all && !group && item?.kind==='theme';
      const volume = !all && !group && item?.kind === 'volume';
      const style = this.effectiveStyle;
      const duo = !all && ['duo','trio'].includes(g.layout) && (group || !['light','volume','clock'].includes(item.kind));
      if (key === 'visibility') return `
        ${showInfo('show_name',t('Vis knapnavn','Show button name'))}
        ${showInfo('show_primary',t('Vis primær status','Show primary status'))}
        ${showInfo('show_secondary',t('Vis sekundær entitet 1','Show secondary entity 1'))}
        ${showInfo('show_secondary2',t('Vis sekundær entitet 2','Show secondary entity 2'))}
        <small>${t('Skjul kun teksten. Ikoner, farver og handlinger følger stadig entiteterne.',
          'Only the text is hidden. Icons, colours and actions still follow the entities.')}</small>`;
      const number = (key, label, value, min = 0, max = 64, slider = false, unit = 'px') => {
        // Light rows and tiles use different icon sizes and minimum heights by default.
        const auto = (key === 'duo_width' || key === 'min_height' || ((all || group) && key === 'icon_size')) && style[key] == null;
        const current = units(style[key],value,min,max);
        const bounds = `min="${min}" max="${max}"`;
        const input = `<input type="number" ${bounds} value="${auto ? '' : current}" placeholder="Auto"
          name="style.${key}" aria-label="${label} (${unit})">`;
        return slider ? `<div class="scale"><span>${label}</span>
          <input type="range" ${bounds} value="${current}" data-scale="style.${key}" aria-label="${label}">
          ${input}${reset(key,label)}</div>`
          : `<div class="property"><label>${label}${input}</label>${reset(key,label)}</div>`;
      };
      const color = (key, label, value) => `<div class="property">
        <label>${label}<input name="style.${key}" type="color" value="${esc(style[key] || value)}"></label>
        ${reset(key,label)}</div>`;
      if (key === 'copy') return `<div class="tools">${all ? '' : button('copy-style',t('Kopiér stil','Copy style')) +
          button('paste-style',t('Indsæt stil','Paste style'), !this.clipboard)}
          ${button('reset-style',all ? t('Nulstil globale værdier','Reset global settings') : t('Nulstil','Reset'))}</div>
          ${!all && target.style_parents ? button('follow-parent',group ? t('Følg kortet igen','Follow card again') : t('Følg gruppen igen','Follow group again')) +
            '<small>'+t('Fjerner kopierede standarder og bevarer egne ændringer.','Remove copied defaults and keep individual overrides.')+'</small>' : ''}`;
      if (key === 'sizes') return `${number('name_size', t('Knapnavn','Button name'), 13, ...hpTextRange, true)}
        ${theme ? '' : number('secondary_size', t('Sekundær tekst','Secondary text'), volume ? 11 : 12, ...hpTextRange, true)}
        ${number('icon_size', t('Ikon','Icon'), light || volume ? 18 : duo ? 36 : 22, ...hpIconRange, true)}
        <small>${t(`Tekst op til ${hpTextRange[1]} px og ikoner op til ${hpIconRange[1]} px. Ikonet tilpasses knappens bredde.`,
          `Text up to ${hpTextRange[1]} px and icons up to ${hpIconRange[1]} px. Icons scale down to fit the button.`)}</small>`;
      if (key === 'colors') {
        if (theme) return `<div class="two">
          ${color('name_color',t('Knapnavn','Name'),this.lightTheme?'#202e3a':'#e9eef4')}
          ${color('icon_color',t('Ikon','Icon'),'#dfb974')}</div>`;
        const status = this.lightTheme ? '#586978' : '#9ca6b2';
        return `<div class="three">
          ${color('name_color',t('Knapnavn','Name'),this.lightTheme?'#202e3a':'#e9eef4')}
          ${color('secondary_color','Status',status)}
          ${color('icon_color',t('Ikon','Icon'),'#dfb974')}
        </div>
        <h3>${t('Sekundære entiteter','Secondary entities')}</h3>
        <div class="two">
          ${color('secondary_entity_color',t('Entitet 1','Entity 1'),style.secondary_color || status)}
          ${color('secondary2_entity_color',t('Entitet 2','Entity 2'),style.secondary_color || status)}
        </div>
        <small>${t('Hver entitet bruger statusfarven, indtil du vælger en anden farve.',
          'Each reading uses the status text colour until you choose its own colour.')}</small>`;
      }
      if (key === 'rules') return `<homepulse-colors></homepulse-colors>`;
      if (key === 'background') return `<div class="tile-background">
          ${backgroundPicker('style.background_color',style.background_color,reset('background_color',t('Farve','Colour')))}
          ${number('background_opacity',t('Opacitet (%)','Opacity (%)'),hpBackground(style).opacity,0,100,true,'%')}
          ${showInfo('show_border',t('Vis kantlinje','Show border'))}
          <small>${t('Under 100 % skinner kortets baggrund igennem. Kortets egen kant styres under Kortets baggrund.',
            'Below 100%, the card background shows through. Set the outer border under Card background.')}</small>
          ${button('reset-background',all ? resetBackground : resetLabel)}
        </div>`;
      if (key === 'slider') return `${number('slider_height',t('Tykkelse i px','Thickness in px'),11,2,24,true)}
          <div class="three">
            ${color('slider_color',t('Aktiv','Fill'),'#edb259')}
            ${color('slider_rail_color',t('Baggrund','Track'),'#353d46')}
            ${color('slider_thumb_color',t('Greb','Thumb'),'#efbc6a')}
          </div>
          ${number('transition_ms',t('Overgang i ms','Fade in ms'),100,0,500,true,'ms')}
          <small>${!group && !all ? '<b data-fade-support></b> ' : ''}
            ${t('Vælg 0 for at bruge lampens normale indstilling.','Set 0 to use the usual device settings.')}</small>`;
      if (key === 'volume') {
        const orientation = style.volume_orientation ?? hpVolumeDefaults.volume_orientation;
        const direction = t('Retning','Orientation');
        const vertical = orientation === 'vertical';
        const player = vertical && volume ? `
          ${g.items.length===1 && !g.half ? `<label class="check">
            <input type="checkbox" name="show_media_player" ${item.show_media_player===true ? 'checked' : ''}>
            ${t('Vis medieafspiller til venstre','Show media player on the left')}</label>` : ''}
          <small>${t('For at vise afspilleren skal højttaleren stå alene i en gruppe med fuld bredde. De øvrige grupper vises over afspilleren.',
            'To show the player, keep the speaker alone in a full-width group. The other groups appear above the player.')}</small>` : '';
        return `
          ${number('volume_max',t('Maks. lydstyrke (%)','Max volume (%)'),hpVolumeDefaults.volume_max,1,100,true,'%')}
          <small>${t('Grænsen gælder kun for lydstyrkeskyderen i HomePulse.',
            'This limit only applies to the volume slider in HomePulse.')}</small>
          <h3>${t('Visning','Display')}</h3>
          ${showInfo('show_volume_icon',t('Vis ikon','Show icon'))}
          ${showInfo('show_volume_state',t('Vis afspilningsstatus','Show playback state'))}
          ${showInfo('show_volume_level',t('Vis lydstyrke i procent','Show volume percentage'))}
          ${visible.show_primary === false ? `<small>${t('Slå Vis primær status til under Visning af status for at se teksten.',
            'Enable Show primary status under Status visibility to see the text.')}</small>` : ''}
          <h3>${t('Skyder','Slider')}</h3>
          <div class="property">
            ${select('style.volume_orientation',direction,{
              horizontal:t('Vandret','Horizontal'),vertical:t('Lodret','Vertical')
            },orientation)}
            ${reset('volume_orientation',direction)}
          </div>
          ${player}
          ${vertical
            ? number('volume_vertical_width',t('Bredde i px','Width in px'),hpVolumeDefaults.volume_vertical_width,44,160,true)
            : number('volume_width',t('Bredde (%)','Width (%)'),hpVolumeDefaults.volume_width,15,85,true,'%')}
          ${number('volume_height',t('Tykkelse i px','Thickness in px'),hpVolumeDefaults.volume_height,2,40,true)}
          ${number('volume_radius',t('Hjørneradius i px','Corner radius in px'),hpVolumeDefaults.volume_radius,0,32,true)}
          <div class="two">
            ${color('volume_color',t('Aktiv','Fill'),hpVolumeDefaults.volume_color)}
            ${color('volume_rail_color',t('Baggrund','Track'),this.volumeRail)}
          </div>
          <small>${t('Under Tilstande og grænseværdier kan du ændre skyderens farve efter lydstyrken.',
            'Use States and thresholds to change the slider colour with the volume.')}</small>`;
      }
      const alignment=(key,label,vertical=false)=>`<div class="property">
        ${select('style.'+key,label,{start:vertical?t('Top','Top'):t('Venstre','Left'),center:t('Midt','Centre'),end:vertical?t('Bund','Bottom'):t('Højre','Right')},style[key] || 'center')}
        ${reset(key,label)}</div>`;
      return `${all ? cardMargins() : ''}
        ${duo?`<h3>${g.layout==='trio'?'TRIO':'DUO'}</h3>
          ${alignment('duo_align',t('Vandret placering','Horizontal alignment'))}
          ${alignment('duo_vertical_align',t('Lodret placering','Vertical alignment'),true)}
          ${number('duo_width',t('Maks. kassebredde i px','Max box width in px'),180,40,4096,true)}
          <small>${t('Auto fylder hele kolonnen. Knapper kan tilsidesætte gruppens placering.','Auto fills the column. Buttons can override group alignment.')}</small>`:''}
        <h3>${t('Knappernes afstand og form i px','Button spacing and shape in px')}</h3>
        <div class="two">
          ${number('min_height',t('Min. højde','Min height'),volume ? 48 : light ? 52 : duo ? 48 : 80,32,320)}
          ${number('radius',t('Hjørneradius','Corner radius'),11)}
          ${number('padding',volume ? t('Luft i siderne','Side padding') : t('Indvendig afstand','Inner padding'),volume ? 20 : duo ? 4 : 8)}
          ${number('gap',t('Mellemrum','Gap'),volume ? 2 : duo ? 2 : 4)}
          ${!all && !group && item.kind==='clock' ? '' : number('icon_gap',t('Luft efter ikon','Gap after icon'),volume ? 5 : duo ? 6 : 3)}
        </div>
        <h3>${t('Knappernes ydre marginer i px','Outer button margins in px')}</h3>
        ${Object.entries(sides).map(([side,label]) => number('margin_' + side,label,0,0,64,true)).join('')}`;
    };

    const actionPanel = () => {
      if (item.kind === 'clock' && this.gesture === 'icon_tap_action') this.gesture = 'tap_action';
      const key = this.gesture, action = item[key] || {};
      const automatic = getAction({...item,[key]:undefined}, key==='icon_tap_action'?'tap_action':key);
      const choices = {
        'more-info':t('Vis oplysninger','More info'), toggle:t('Skift tilstand','Toggle'),
        'perform-action':t('Kør handling','Perform action'), navigate:t('Åbn side','Navigate'),
        popup:t('Åbn i popup','Open in popup'),
        wakepulse_menu:t('Åbn WakePulse','Open WakePulse'),
        themepulse_menu:t('Åbn ThemePulse','Open ThemePulse'),
        themepulse_calibrate:t('Kalibrér dashboard','Calibrate dashboard'), none:t('Ingen handling','No action')
      };
      const json = (name, label) => `<label>${label}<textarea name="${key}.${name}" spellcheck="false"
        placeholder="{}" rows="2">${esc(action[name] ? JSON.stringify(action[name], null, 2) : '')}</textarea></label>`;
      const popupSize = (name,label) => {
        const {min,max} = hpPopupSize;
        const size = Math.round(units(action[name],hpPopupSize[name],min,max));
        const bounds = `min="${min}" max="${max}" value="${size}"`;
        return `<div class="opacity">
          <label for="popup-${name}">${label}</label>
          <input type="range" id="popup-${name}" data-scale="${key}.${name}" ${bounds}>
          <input type="number" name="${key}.${name}" aria-label="${label}" ${bounds}>
        </div>`;
      };
      const confirm = typeof action.confirmation === 'string' ? action.confirmation : action.confirmation?.text;
      return `${nav('gesture', key, {
          tap_action:t('Tryk','Tap'), hold_action:t('Hold inde','Hold'), double_tap_action:t('Dobbelttryk','Double tap'),
          ...(item.kind==='clock' ? {} : {icon_tap_action:t('Ikontryk','Icon tap')})
        })}
        ${select(key + '.action', t('Handling','Action'),
          {'':t('Standard','Default') + ' · ' + (choices[automatic?.action] || choices.none), ...choices}, action.action || '')}
        ${['themepulse_menu','themepulse_calibrate'].includes(action.action || automatic?.action) ? themeHelp() : ''}
        ${['toggle','more-info'].includes(action.action) ? entity(key + '.entity', t('Entitet','Entity'), action.entity, item.entity || 'Auto') : ''}
        ${action.action === 'navigate' ? field(key + '.navigation_path', t('Lokal sti','Local path'), action.navigation_path, 'placeholder="/lovelace/…"') : ''}
        ${action.action === 'popup' ? `
          ${field(key + '.url', t('Lokal sti','Local path'), action.url,
            'required placeholder="/lovelace/…" autocomplete="off" spellcheck="false"')}
          <small>${t('Kopiér den del af adressen, der står efter dit Home Assistant-domæne, inklusive første skråstreg.',
            'Copy the path after your Home Assistant domain, including the first slash.')}</small>
          ${field(key + '.title', t('Titel (valgfri)','Title (optional)'), action.title,
            `placeholder="${esc(this.itemLabel(item,this.i))}"`)}
          ${popupSize('width', t('Bredde (%)','Width (%)'))}
          ${popupSize('height', t('Højde (%)','Height (%)'))}
          <small>${t('Størrelsen følger skærmen på den enhed, du trykker på.',
            'The popup is sized relative to the screen you tap on.')}</small>` : ''}
        ${action.action === 'perform-action' ? `
          ${field(key + '.perform_action', t('Handling eller script','Action or script'), action.perform_action, 'list="entities" data-entity placeholder="script.…"')}
          ${json('target',t('Mål (JSON)','Target (JSON)'))}${json('data','Data (JSON)')}` : ''}
        ${action.action && action.action !== 'none' ? `
          <label class="check"><input name="${key}.confirmation" type="checkbox" ${action.confirmation ? 'checked' : ''}>${t('Kræv bekræftelse','Ask for confirmation')}</label>
          ${action.confirmation ? field(key + '.confirmation_text',t('Besked','Message'),confirm) : ''}` : ''}`;
    };

    const body = this.menu({
      card: layoutPanel, surface: surfacePanel, group: groupPanel, layout: groupLayout,
      order: () => manage('group', this.g, config.groups.length), item: itemPanel, clock: clockPanel,
      icon: iconPanel, extra: extraPanel, move: movePanel, actions: actionPanel, style: stylePanel
    });
    root.innerHTML = `<style>${HomePulseEditor.css}</style>
      <section lang="${this.language}" data-theme="${this.theme}">
        <div id="status" role="status" aria-live="polite"></div>
        ${body}
        <datalist id="entities"></datalist>
      </section>`;
    this.showFadeSupport();
    const colors = root.querySelector('homepulse-colors');
    if (colors) {
      const owner=this.styleTarget;
      colors.setContext({
        owner, parents:owners.slice(0,-1),
        items:owner===config ? config.groups.flatMap(group=>group.items) : owner===g ? g.items : [item],
        states:this._hass?.states || {}, language:this.language, iconSize:this.effectiveStyle.icon_size,
        hasVolume:this.hasVolume
      });
    }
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
    if (field.id === 'move') {
      const [moved] = this.group.items.splice(this.i, 1);
      this.expanded = this.g = Number(field.value);
      this.i = this.group.items.push(moved) - 1;
      return this.commit(true, true);
    }
    if (field.hasAttribute('data-background-hex')) {
      const picker = root.querySelector('.background-picker input[type=color]');
      const match = /^#?([a-f0-9]{6})$/i.exec(field.value.trim());
      if (!match) {
        if (final) field.value = picker.classList.contains('gradient') ? '' : picker.value;
        return;
      }
      picker.value = '#' + match[1];
      field = picker;
    }
    const path = field.dataset.scale || field.name;
    if (!path) return;
    if (hpVisibilityKeys.includes(path)) {
      this.styleTarget[path] = field.checked;
      root.querySelector(`[data-cmd="reset-${path}"]`).disabled = false;
      return this.commit();
    }
    if (field.hasAttribute('data-entity') && !final) this.suggest(field.value);
    const [scope, key, index, part] = path.split('.');
    const isAction = ['tap_action','hold_action','double_tap_action','icon_tap_action'].includes(scope);
    const isCard = ['title','show_title','show_group_titles','group_gap','theme','language','height','width',
      'background_color','background_opacity','show_card_border'].includes(scope);
    if (path === 'background_color' || path === 'style.background_color') {
      field.classList.remove('gradient');
      const hex = root.querySelector('[data-background-hex]');
      if (final || root.activeElement !== hex) hex.value = field.value;
    }
    let value = field.value;
    if (field.type === 'checkbox') value = field.checked;
    if (isAction && key === 'url') {
      value = hpPopupPath(value);
      const error = value ? '' : this.tr('Brug en lokal sti, der begynder med én skråstreg, fx /lovelace/lys.',
        'Use a local path starting with one slash, e.g. /lovelace/lights.');
      field.setCustomValidity(error);
      this.message(error,!!error);
      if (!value) return;
      if (final) field.value = value;
    }
    if (path === 'group.show_title') value = value === '' ? undefined : value === 'true';
    if (path === 'show_media_player' && !value) value = undefined;
    if (path === 'width') {
      const raw=value.trim(), percent=hpWidthPercent(raw);
      this.message();
      if (percent!=null) value=percent+'%';
      else if (!raw || raw.toLowerCase()==='auto') {
        if (!final) return;
        value='auto';
      } else if (/^\d+$/.test(raw)) {
        // A short value can still become a percentage while typing.
        if (!final && (+raw<120 || +raw>4096)) return;
        value=Math.max(120,Math.min(4096,Number(raw)));
      } else {
        if (final) {
          field.value=this.config.width==='auto' ? '' : this.config.width ?? '';
          this.message(this.tr('Brug 120–4096 px eller 1–100 %, fx 320 eller 75%.',
            'Use 120–4096 px or 1–100%, e.g. 320 or 75%.'),true);
        }
        return;
      }
      if (final) field.value=value==='auto' ? '' : value;
    }
    if (field.type === 'number' || field.type === 'range') {
      if (value === '') {
        if (!final && (path !== 'group.columns' || field.validity.badInput)) return;
        value = path === 'height' ? 'auto' : undefined;
      } else {
        if (!final && !field.validity.valid) return;
        const max = field.max === '' ? Number.MAX_SAFE_INTEGER : Number(field.max);
        value = Math.max(Number(field.min), Math.min(max, Math.round(Number(value))));
        if (final) field.value = value;
      }
      const pair = root.querySelector(field.dataset.scale ? `[name="${path}"]` : `[data-scale="${path}"]`);
      if (isAction && value === undefined && pair) field.value = pair.value = hpPopupSize[key];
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

    if (scope === 'clock') {
      const location = key === 'locations';
      const prop = location ? part : key;
      if (prop === 'time_zone') {
        value = value.trim();
        const invalid = !!value && !hpValidZone(value);
        const warning = invalid ? this.tr('Vælg en gyldig tidszone, fx Europe/Copenhagen. Den seneste gyldige værdi er bevaret.',
          'Choose a valid time zone, e.g. Europe/London. The last valid value was kept.') : '';
        field.setCustomValidity(warning);
        this.message(final ? warning : '',final && invalid);
        if (invalid) return;
        if (final) field.value = value;
      }
      const clock = this.item.clock ??= {};
      const owner = location ? (clock.locations[index] ??= {}) : clock;
      if (value === undefined || value === '') {
        delete owner[prop];
        if (!Object.keys(clock).length) delete this.item.clock;
        if (value === undefined) return this.commit(true);
      } else owner[prop] = value;
      if (key === 'time_zone') root.querySelector('.back span').textContent = this.itemLabel(this.item,this.i);
      const reset = root.querySelector(`[data-cmd="reset-${path}"]`);
      if (reset) reset.disabled = false;
      return this.commit();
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
    if (scope === 'style' || scope === 'card_margin' || scope === 'appearance') {
      // Only save the changed field. Copying effective values would freeze inherited settings.
      const owner = scope === 'style' ? this.styleTarget : this.config;
      const settings = owner[scope] ??= {};
      if (value === undefined) {
        delete settings[key];
        if (!Object.keys(settings).length) delete owner[scope];
        return this.commit(true);
      }
      settings[key] = value;
      if (path === 'style.secondary_color') {
        const effective=this.effectiveStyle;
        for (const key of ['secondary_entity_color','secondary2_entity_color']) {
          if (!effective[key]) root.querySelector(`[name="style.${key}"]`).value=value;
        }
      }
      root.querySelector(`[data-cmd="reset-${scope==='style' ? key : path}"]`).disabled = false;
      return this.commit(path === 'style.volume_orientation');
    }
    if (path === 'kind' && value === 'theme' && this.item.kind !== 'theme') {
      // Only an explicit conversion resets the bindings. Loading a saved selector
      // or editing another property must keep custom gestures and styling.
      for (const prop of ['entity','secondary_entity','secondary2_entity','tap_action','hold_action','double_tap_action','icon_tap_action']) {
        delete this.item[prop];
      }
      this.gesture='tap_action';
    }
    if (path === 'kind' && value === 'clock' && !this.item.entity) delete this.item.entity;
    const target = isCard ? this.config : scope === 'group' ? this.group
      : isAction ? this.item[scope] : this.item;
    const prop = key || scope;
    if (value === undefined || (value === '' && (prop !== 'title' || isAction)) || (key === 'confirmation' && !value)) {
      delete target[prop];
    } else {
      target[prop] = value;
    }
    if (path === 'name' || path === 'entity' || path === 'group.title') {
      root.querySelector('.back span').textContent = path === 'group.title'
        ? this.groupLabel(this.group, this.g) : this.itemLabel(this.item, this.i);
    }
    if (path === 'group_gap' || path === 'group.gap_after' || path === 'group.columns') {
      root.querySelector(`[data-cmd="clear-${path}"]`).disabled = value === undefined;
    }
    if (path === 'icon') {
      root.querySelectorAll('[data-icon]').forEach(b => b.setAttribute('aria-pressed', b.dataset.icon === value));
      root.querySelector('.icon-line img')?.remove();
      root.querySelector('[data-cmd="clear-icon"]')?.remove();
    }
    const redraw = ['kind', 'theme', 'language', 'show_title', 'group.layout', 'group.duo_shared'].includes(path) || key === 'confirmation'
      || (path === 'background_opacity' && value === undefined);
    this.commit(redraw);
  }

  command(data) {
    if (data.go) return this.navigate(data);
    const {cmd,gesture,icon} = data;
    if (['copy-group','copy-item','paste-group','paste-items','paste-here','cancel-paste',
         'paste-keep','paste-inherit','clear-clipboard'].includes(cmd)) return this.transfer(cmd,data.g);
    if (cmd==='follow-parent') {
      delete this.styleTarget.style_parents;
      return this.commit(true);
    }
    if (gesture) {
      this.gesture = gesture;
      return this.render();
    }
    if (cmd === 'clock-add' || cmd === 'clock-remove' || cmd?.startsWith('reset-clock.')) {
      const clock = this.item.clock ??= {};
      if (cmd === 'clock-add') {
        if (!Array.isArray(clock.locations)) clock.locations = [];
        if (clock.locations.length >= 3) return;
        const index = clock.locations.push({}) - 1;
        this.commit(true);
        this.shadowRoot.querySelector(`[name="clock.locations.${index}.time_zone"]`)?.focus();
        return;
      }
      if (cmd === 'clock-remove') {
        clock.locations.splice(Number(data.index),1);
        if (!clock.locations.length) delete clock.locations;
      } else delete clock[cmd.split('.')[1]];
      if (!Object.keys(clock).length) delete this.item.clock;
      return this.commit(true);
    }
    if (cmd === 'auto-size') {
      this.config.width = this.config.height = 'auto';
      return this.commit(true);
    }
    if (cmd === 'clear-background') {
      delete this.config.background_color;
      delete this.config.background_opacity;
      delete this.config.show_card_border;
      return this.commit(true);
    }
    if (cmd === 'clear-margins') {
      delete this.config.card_margin;
      return this.commit(true);
    }
    if (cmd?.startsWith('reset-appearance.') || cmd?.startsWith('reset-card_margin.')) {
      const [scope,key] = cmd.slice(6).split('.');
      delete this.config[scope][key];
      if (!Object.keys(this.config[scope]).length) delete this.config[scope];
      return this.commit(true);
    }
    if (cmd === 'clear-group.columns') {
      delete this.group.columns;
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
      const source=this.styleTarget;
      this.clipboard = {style:structuredClone(source.style || {}),...hpVisibility(source)};
      this.clockStyle = source.kind==='clock'
        ? Object.fromEntries(hpClockStyleKeys.filter(key=>source.clock?.[key]!=null).map(key=>[key,source.clock[key]]))
        : null;
      this.shadowRoot.querySelector('[data-cmd="paste-style"]').disabled = false;
      return this.message(this.tr('Stilen er kopieret.', 'Style copied.'));
    }
    if (cmd === 'clear-icon') {
      delete this.item.icon;
      return this.commit(true);
    }
    if (cmd === 'paste-style' || cmd.startsWith('reset-')) {
      const owner = this.styleTarget;
      if (cmd === 'paste-style' || cmd === 'reset-style') {
        delete owner.style;
        delete owner.style_parents;
        for (const key of hpVisibilityKeys) delete owner[key];
        if (cmd === 'paste-style') Object.assign(owner,structuredClone(this.clipboard));
        // A pasted face never replaces the clock's locations, date or time format.
        if (owner.kind==='clock' && (cmd==='reset-style' || this.clockStyle)) {
          const clock = owner.clock ??= {};
          for (const key of hpClockStyleKeys) delete clock[key];
          if (cmd==='paste-style') Object.assign(clock,this.clockStyle);
          if (!Object.keys(clock).length) delete owner.clock;
        }
      } else if (hpVisibilityKeys.includes(cmd.slice(6))) delete owner[cmd.slice(6)];
      else if (cmd === 'reset-background') {
        delete owner.show_border;
        delete owner.style?.background_color;
        delete owner.style?.background_opacity;
      } else if (owner.style) delete owner.style[cmd.slice(6)];
      if (owner.style && !Object.keys(owner.style).length) delete owner.style;
      return this.commit(true);
    }
    if (cmd === 'cancel-remove') {
      this.render();
      this.shadowRoot.querySelector(`[data-cmd="remove-${this.styleScope}"]`)?.focus();
      return;
    }
    if (cmd.startsWith('remove-')) {
      const group = cmd === 'remove-group';
      const name = group ? this.groupLabel(this.group,this.g) : this.itemLabel(this.item,this.i);
      const question = group
        ? this.tr(`Fjern gruppen “${name}” og alle dens knapper?`, `Remove the group “${name}” and all its buttons?`)
        : this.tr(`Fjern knappen “${name}”?`, `Remove the button “${name}”?`);
      const status = this.shadowRoot.getElementById('status');
      // Keep confirmation next to the shortcut in long menus.
      this.shadowRoot.querySelector('.quick-remove')?.replaceWith(status);
      status.innerHTML = `<div>${esc(question)}</div><div class="tools">
        <button type="button" data-cmd="cancel-remove">${this.tr('Annuller','Cancel')}</button>
        <button type="button" class="danger" data-cmd="delete-${cmd.slice(7)}">${this.tr('Fjern','Remove')}</button></div>`;
      status.querySelector('button').focus();
      return;
    }
    if (cmd === 'add-item') this.g = Number(data.g);
    const [action, scope] = cmd.split('-');
    const group = scope === 'group', list = group ? this.config.groups : this.group.items;
    const pos = group ? 'g' : 'i', n = this[pos];
    if (action === 'add') {
      const entry = group
        ? {title:this.tr('Ny gruppe','New group'), layout:'tiles', items:[]}
        : {kind:this.group.layout === 'lights' ? 'light' : 'button', entity:''};
      this[pos] = list.push(entry) - 1;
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
    this.expanded = this.g;
    if (action === 'add' || action === 'duplicate') this.panel = this.styleScope = scope;
    if (action === 'delete') this.panel = this.styleScope = null;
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
    try {
      const image = await hpReadIcon(file,this.tr.bind(this),this.effectiveStyle.icon_size);
      if (!input.isConnected || selected !== this.item) return;
      selected.icon = image;
      this.commit(true);
      this.message(this.tr('Ikonet gemmes i kortets konfiguration.', 'The icon is stored in the card configuration.'));
    } catch (error) {
      if (input.isConnected) this.message(error.message,true);
    }
  }

  static css = `
    :host{display:block;width:100%;min-width:0;container:editor / inline-size}
    *{box-sizing:border-box;min-width:0}
    [hidden]{display:none!important}
    section{
      color-scheme:light dark;
      --fg:light-dark(#192e40,#eaf0f6);--sub:light-dark(#50677b,#a4b4c6);
      --bg:light-dark(#f3f6fc,#19232e);--field:light-dark(#fff,#101923);
      --edge:light-dark(#c2cedb,#364555);--link:light-dark(#006a58,#7cdec5);
      --chosen:color-mix(in srgb,var(--link) 14%,var(--field));--danger:light-dark(#ad3137,#ffaaaa);
      font:500 13px/1.35 system-ui,-apple-system,sans-serif;
      color:var(--fg);background:var(--bg);border:1px solid var(--edge);
      border-radius:16px;padding:16px;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;
      --surface:color-mix(in srgb,var(--field) 58%,var(--bg));--hair:color-mix(in srgb,var(--edge) 62%,transparent);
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
    .danger,.error,textarea:invalid,input[list=clock-zones]:invalid{color:var(--danger)}
    .quick-remove{display:flex;align-items:center;justify-content:center;gap:7px;min-height:42px;
      background:#b3303d;color:#fff;border-color:transparent}
    button.quick-remove:not(:disabled):hover{background:#9e2431;color:#fff}
    button.danger:not(.quick-remove):not(:disabled):hover{color:var(--danger);background:color-mix(in srgb,var(--danger) 14%,var(--field))}
    :focus-visible{outline:2px solid var(--link);outline-offset:1px}
    .two,.three,.secondary,.tabs,.tools,.manage,.icon-line,.scale,.line,.check,.property{display:grid;gap:8px;align-items:end}
    .gap-field{display:grid;grid-template-columns:1fr auto;align-items:end;gap:8px}
    .tile-background{display:grid;gap:11px}
    .background-picker{display:grid;grid-template-columns:1fr 1fr;gap:5px;align-items:end}
    .background-picker.with-reset{grid-template-columns:1fr 1fr 32px}
    .background-picker input{height:38px;min-width:0}
    [data-background-hex]{font-family:ui-monospace,monospace}
    .gradient{--gradient:linear-gradient(145deg,#2c3037,#13171c)}
    [data-theme=light] .gradient{--gradient:linear-gradient(145deg,#f4f6f8,#e2e8ee)}
    @media(prefers-color-scheme:light){[data-theme=auto] .gradient{--gradient:linear-gradient(145deg,#f4f6f8,#e2e8ee)}}
    .gradient::-webkit-color-swatch{background:var(--gradient)!important}
    .gradient::-moz-color-swatch{background:var(--gradient)!important}
    .opacity{display:grid;grid-template-columns:auto minmax(36px,1fr) 68px;align-items:center;gap:8px}
    .secondary{grid-template-columns:1.55fr 1fr}
    .secondary+.secondary{padding-top:12px;border-top:1px solid var(--hair)}
    .info-toggle{grid-column:1/-1;align-items:center}
    .info-toggle .check{align-content:center;cursor:pointer;color:var(--fg)}
    .two{grid-template-columns:repeat(2,minmax(0,1fr))}
    .three{grid-template-columns:repeat(3,minmax(0,1fr))}
    .tools,.tabs{grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:stretch;gap:4px}
    .tabs{padding:3px;border-radius:11px;background:var(--field);margin:2px 0}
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
    :is(.property,.scale):has(.restore:enabled) :is(input[type=number],input[type=color],select){border-color:var(--link)}
    #status:empty{display:none}
    #status{font-size:12px}
    #status .tools{margin-top:5px}
    button:focus-visible,summary:focus-visible{outline-offset:-2px}
    ha-icon{--mdc-icon-size:18px;display:inline-flex;flex:none;width:18px;height:18px;pointer-events:none}
    #status:not(:empty){border-radius:8px;background:var(--field);padding:12px;line-height:1.55;border:1px solid var(--edge)}
    .kicker{font-size:12px;font-weight:650;line-height:1.5;color:var(--sub);padding-inline-start:2px}
    .groupblock{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
    .titlebar button,.subtop,.leaf,.folder button,.back,.stitle{display:flex;align-items:center;justify-content:center;gap:7px}
    .back,.subtop{color:var(--link)}
    .subtop,.back{justify-content:flex-start}
    .back{background:none;border:none;padding:0 6px;min-height:30px;font-weight:600;justify-self:start;margin-left:-3px}
    .subtop{padding:11px 12px;text-align:left;background:var(--surface)}
    .subtop span,.goto span:nth-child(2),.leaf span{flex:1}
    .subtop ha-icon:last-child,.goto>ha-icon:last-child,.leaf>ha-icon:last-child{color:var(--sub);width:16px;height:16px}
    .list,.tree{border:1px solid var(--hair);border-radius:12px;overflow:hidden;background:var(--surface)}
    .list>*+*,.node+.node{border-top:1px solid var(--hair)}
    .goto{display:flex;align-items:center;gap:11px;min-height:45px;padding:9px 13px;color:var(--fg);font-size:13.5px;font-weight:540;user-select:none;transition:background .13s}
    .goto{width:100%;background:transparent;text-align:left;border-radius:0;border-left:none;border-right:none;border-bottom:0}
    .goto:first-child{border-top:0}
    .area{display:grid;grid-template-columns:minmax(0,1fr);gap:11px}
    .area h3:first-child{margin:0;border-top:0;padding:0}
    .area input[type=color]{height:38px}
    .area[data-fields=layout] small:last-child{margin-top:-4px}
    .area small{line-height:1.5}
    .area .gap-field button{min-height:38px;color:var(--link)}
    .area .clock-location .danger{color:var(--danger)}
    .area .manage button{min-height:38px}
    .titlebar,.folder,.identity{display:flex;align-items:center;gap:8px}
    .titlebar,.folder{justify-content:space-between}
    .folder{padding:4px 8px 4px 4px;gap:2px}
    .folder button{background:transparent;border:none;min-height:39px}
    .folder button:first-child{flex:1;justify-content:flex-start;text-align:left;gap:9px;font-weight:600}
    .folder button:first-child ha-icon{color:var(--sub)}
    .folder button:first-child ha-icon:nth-child(2){color:var(--link);width:20px;height:20px}
    .folder button:last-child{font-size:12px;color:var(--sub);min-height:32px}
    .opened .folder{background:var(--chosen)}
    .opened .folder button{color:var(--link)}
    .leaves{margin:6px 10px 6px 21px;position:relative;padding-left:17px}
    .leaves:before{content:'';position:absolute;left:0;top:0;bottom:19px;width:1px;background:var(--edge)}
    .leaf{position:relative;background:transparent;border:0;text-align:left;gap:10px;padding:7px 8px;min-height:38px;width:100%}
    .leaf:before{content:'';position:absolute;left:-17px;top:50%;width:14px;height:1px;background:var(--edge)}
    .goto>ha-icon:first-child,.leaf:not(.add)>ha-icon:first-child,.identity>ha-icon,.stitle ha-icon{color:var(--link)}
    button.add{width:fit-content;gap:6px;padding:8px 14px;border:0;font-weight:650;
      background:light-dark(#1167a4,#86caff);color:light-dark(#fff,#092840)}
    button.add:not(:disabled):hover{background:light-dark(#0a558c,#abd9ff);color:light-dark(#fff,#092840)}
    button.add:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
    .add ha-icon{--mdc-icon-size:20px;width:20px;height:20px}
    .leaf.add{margin:5px 0 10px}
    .copy-actions{display:flex;flex-wrap:wrap;gap:8px}
    .copy-actions button,.copied .titlebar>div,.copied>div,.copied .paste{
      display:flex;gap:8px;align-items:center;text-align:left}
    .copy-actions button{justify-content:center;flex:1 1 124px}
    .copy-actions .paste{flex-grow:2}
    .copy,.paste,.copied .titlebar>div{color:var(--link)}
    .paste,.copied{background:var(--chosen);border:1px solid color-mix(in srgb,var(--link) 42%,transparent)}
    .copied{display:grid;gap:9px;padding:10px 12px;border-radius:12px}
    .copied .paste{justify-content:center;background:var(--surface)}
    .copied .titlebar button{flex:none;font-size:12px}
    .leaf.paste{margin:5px 0 10px}
    .paste small,.choices small{display:block;margin-top:3px;line-height:1.45;font-weight:450}
    .choices button{padding-block:14px}
    .choices strong{font-weight:620}
    .stitle{justify-content:flex-start;font-size:16px;gap:9px;letter-spacing:-.3px}
    .stitle ha-icon{height:20px;width:20px}
    .identity{gap:11px;padding:3px 1px}
    .identity>ha-icon{--mdc-icon-size:24px;background:var(--chosen);padding:10px;width:44px;height:44px;border-radius:12px}
    .identity small{font-size:11px;font-weight:550;display:block;margin-bottom:1px}
    .identity strong{font-size:17px;letter-spacing:-.45px;font-weight:640}
    .identity strong b{margin-inline:2px;color:var(--sub);font-weight:400}
    @container editor (max-width:395px){
      .area[data-fields=layout] .two,.clock-location{grid-template-columns:minmax(0,1fr)}
      .folder button:last-child span{display:none}
      .folder button:first-child{gap:6px}

      section{padding:10px;gap:8px}
      .tabs,.tools{gap:2px}
      .tabs button{padding-inline:1px}
      .icon-line button{font-size:12px;padding:4px}
    }
    @container editor (max-width:292px){
      .tabs,.manage{grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))}
      .tabs button:last-child:nth-child(odd){grid-column:1/-1}
      .three{grid-template-columns:1fr}
      .scale{grid-template-columns:1fr 72px 32px}
      .scale span{grid-column:1/-1}
      .icon-line,.secondary{grid-auto-flow:row;grid-template-columns:minmax(0,1fr)}
    }
    @media(pointer:coarse){
      button,.folder button,.folder button:last-child,.leaf,.back,select,input:not([type=checkbox]){min-height:44px}
      select,input:not([type=color]),textarea{font-size:16px}
    }`;
}
