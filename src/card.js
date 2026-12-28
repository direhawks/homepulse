// One card instance owns its listeners, gesture timers and Masonry height estimate.
const units = (raw, fallback, min, max) => {
  const num = hpNumber(raw);
  return num == null ? fallback : Math.min(max, Math.max(min, num));
};
const hpKeys = ['entity', 'secondary_entity', 'secondary2_entity'];
const hpSliderKey = el => el.dataset?.volume ?? el.dataset?.light;

function hpBackground(config) {
  const color = config.background_color;
  return {
    color: typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
    opacity: Math.round(units(config.background_opacity,100,0,100))
  };
}

const hpTint = (color, opacity) => opacity === 100 ? color : `color-mix(in srgb,${color} ${opacity}%,transparent)`;

// Inherit each field independently. Never copy inherited values back to the saved button.
function hpStyle(item, config, group) {
  const style = Object.create(null);
  for (const {style:source} of hpStyleOwners(config,group,item)) {
    for (const [key,value] of Object.entries(source || {})) {
      if (Array.isArray(value)) continue;
      if (key==='duo_align' || key==='duo_vertical_align') {
        if (['start','center','end'].includes(value)) style[key]=value;
      } else if (key==='volume_orientation') {
        if (value==='vertical' || value==='horizontal') style[key]=value;
      } else if (key.endsWith('_color') ? /^#[0-9a-f]{6}$/i.test(value) : hpNumber(value) != null) {
        style[key] = value;
      }
    }
  }
  return style;
}

function hpShowTitle(config) {
  const title = String(config.title || '').trim();
  // Hide the starter headings from v1.0 even for dashboards that already saved them.
  return !!title && (config.show_title ?? !/^(hjem|home)$/i.test(title));
}

function hpShowGroup(config, group) {
  return !!String(group.title || '').trim() && (group.show_title ?? config.show_group_titles ?? true);
}

// Keep original indices for editor selection. Empty groups consume neither space nor a column.
function hpGroupRows(groups) {
  const rows = [];
  groups.forEach((g, index)=>{
    if (!g.items.length) return;
    const last = rows.at(-1);
    if (g.half && last?.length===1 && groups[last[0]].half) last.push(index);
    else rows.push([index]);
  });
  return rows;
}

function hpGap(config, group, fallback) {
  return units(group.gap_after,units(config.group_gap,fallback,0,96),0,96);
}

// The card's outside spacing is independent of inner card_margin and button styles.
const hpOuterMargin = (config,side) => Math.round(units(config?.appearance?.['margin_'+side],0,0,64));

// A number is an explicit grid. Missing or "auto" keeps the responsive layout.
function hpFixedColumns(group) {
  const count = hpNumber(group.columns);
  return Number.isSafeInteger(count) && count > 0 ? count : null;
}

const hpAutoColumns = group => group.layout === 'lights' || group.items.every(item=>item.kind==='volume' || item.kind==='clock') ? 1 : group.layout==='trio' ? 3 : group.layout==='duo' ? 2 : 4;

const hpVerticalWidth = style => units(style.volume_vertical_width,hpVolumeDefaults.volume_vertical_width,44,160);

const hpSides = ['top','right','bottom','left'];
// Icon-only tiles with inherited automatic height need no reserved text space.
// Explicit minimum heights, row controls, clocks and sliders keep their layout.
function hpDuoDividers(grid,cols) {
  if (!grid.classList.contains('duo-divider')) return;
  Array.from(grid.children).forEach((box,i)=>box.classList.toggle('duo-first',i%cols===0));
}

function hpCompactTile(item, group, style) {
  return group.layout!=='lights' && !['duo','trio'].includes(group.layout) && !['light','volume','clock'].includes(item.kind)
    && hpNumber(style.min_height)==null && item.show_name===false && item.show_primary===false
    && (item.show_secondary===false || !item.secondary_entity)
    && (item.show_secondary2===false || !item.secondary2_entity);
}

function applyAppearance(box, item, s) {
  const duo=box.classList.contains('duo-box');
  const light = item.kind === 'light', volume = item.kind === 'volume';
  const values = {
    name: ['name_size',13,...hpTextRange], second: ['secondary_size',volume ? 11 : 12,...hpTextRange],
    icon: ['icon_size',light || volume ? 18 : duo ? 36 : 22,...hpIconRange], pad: ['padding',volume ? 20 : duo ? 4 : 8],
    gap: ['gap',volume ? 2 : duo ? 2 : 4], radius: ['radius',11], 'icon-gap': ['icon_gap',volume ? 5 : duo ? 6 : 3],
    height: ['min_height',volume && s.volume_orientation==='vertical' ? 158 : volume ? 48 : light ? 52 : duo ? 48 : 80,32,320]
  };
  for (const [k,[key,d,min=0,max=64]] of Object.entries(values)) {
    box.style.setProperty('--'+k, units(s[key],d,min,max)+'px');
  }
  for (const [which,key] of [['name','name_color'],['second','secondary_color'],['icon','icon_color']]) {
    if (/^#[0-9a-f]{6}$/i.test(s[key])) box.style.setProperty('--'+which+'-color',s[key]);
  }
  const tile = box.querySelector('.tile');
  if (duo) {
    tile.style.setProperty('--duo-align',s.duo_align || 'center');
    tile.style.setProperty('--duo-vertical',s.duo_vertical_align || 'center');
    tile.style.setProperty('--duo-width',hpNumber(s.duo_width)>0 ? units(s.duo_width,320,40,4096)+'px' : '100%');
  }
  const fill = hpBackground(s);
  // Only an explicit button opacity should let the card show through.
  if (fill.color || s.background_opacity != null) {
    tile.style.setProperty('--tile-fill',hpTint(fill.color || 'var(--tile-base)',fill.opacity));
  }
  if (light) {
    const slider = box.querySelector('.slider');
    slider.style.setProperty('--track-height',units(s.slider_height,11,2,24)+'px');
    for (const [css,key] of [['fill','slider_color'],['rail','slider_rail_color'],['thumb','slider_thumb_color']]) {
      if (s[key]) slider.style.setProperty('--'+css,s[key]);
    }
  }
  if (volume) {
    const defaults=hpVolumeDefaults;
    tile.style.setProperty('--volume-width',units(s.volume_width,defaults.volume_width,15,85)+'%');
    const slider=box.querySelector('.slider');
    slider.style.setProperty('--track-height',units(s.volume_height,defaults.volume_height,2,40)+'px');
    slider.style.setProperty('--track-radius',units(s.volume_radius,defaults.volume_radius,0,32)+'px');
    if (s.volume_rail_color) slider.style.setProperty('--rail',s.volume_rail_color);
    if (s.volume_orientation==='vertical') {
      tile.classList.remove('row');
      tile.classList.add('vertical-volume');
      tile.style.setProperty('--vertical-width',hpVerticalWidth(s)+'px');
      slider.setAttribute('aria-orientation','vertical');
    }
  }
  const margins = hpSides.map(side=>units(s['margin_'+side],0,0,64));
  // Keep the requested margins unless they would squeeze out the label on a narrow tile.
  for (const [i,side] of hpSides.entries()) {
    const gap = margins[i]+'px';
    const margin=i%2
      ? 'min('+gap+', max(0px, 50cqi - min(var(--pad), 12cqi) - max(25px, 0.6 * max(var(--name), var(--second)))))'
      : gap;
    tile.style.setProperty('margin-'+side,margin);
    if (duo && i%2) tile.style.setProperty('--duo-margin-'+side,margin);
  }
  if (!volume && s.padding != null) tile.style.padding = 'var(--pad) min(var(--pad), 12cqi)';
  return margins[1] + margins[3];
}

function renderIcon(el, source) {
  if (el._source === source) return;
  el._source = source;
  const type = hpIconType(source);
  if (type === 'local' || type === 'image') {
    const img = document.createElement('img');
    img.alt = '';
    img.onerror = () => { if (el.contains(img)) renderIcon(el,'mdi:image-off-outline'); };
    img.src = type === 'local' ? hpLocalIconPath(source) : source;
    // Keep uploaded images in their original colours until the user chooses a tint.
    const mask = document.createElement('span');
    mask.className = 'image-mask';
    mask.style.maskImage = 'url("' + img.src + '")';
    el.replaceChildren(img,mask);
  } else {
    const icon = document.createElement('ha-icon');
    icon.icon = type === 'icon' ? source : 'mdi:help-circle-outline';
    el.replaceChildren(icon);
  }
}

class HomePulseCard extends HTMLElement {
  static getConfigElement() { return document.createElement('homepulse-card-editor'); }
  static getStubConfig(hass) {
    const language = hass?.language?.startsWith('da') ? 'da' : 'en';
    const lights = Object.keys(hass?.states || {}).filter(id=>id.startsWith('light.')).slice(0,4);
    return {type:'custom:homepulse-card',language,
      width:'auto',height:'auto',theme:'auto',groups:[{title:language==='da'?'Lys':'Lights',layout:'lights',
        columns:1,items:lights.map(entity=>({kind:'light',entity}))}]};
  }
  constructor() {
    super();
    const root = this.attachShadow({mode:'open'});
    this.closed = new Set();
    this.entries = new Map();
    this.schedule = new Map();
    this.measure = new ResizeObserver(changes=>{
      for (const {target, contentRect} of changes) this.fit(target,contentRect.width);
    });
    this.scheme = matchMedia('(prefers-color-scheme: dark)');
    this.syncTheme = () => {
      const mode = this.cfg?.theme;
      const light = mode==='light' || (mode!=='dark' && !(this._hass?.themes?.darkMode ?? this.scheme.matches));
      this.surface?.classList.toggle('light',light);
    };
    root.addEventListener('click',e=>this.clickHandler(e));
    root.addEventListener('pointerdown',e=>{
      const button = e.target.closest('button[data-item]');
      this.suppress = null;
      this.press = button && e.button===0 && e.isPrimary ? {button,t:performance.now(),x:e.clientX,y:e.clientY} : null;
    });
    root.addEventListener('pointermove',e=>{
      if (this.press && Math.hypot(e.clientX-this.press.x,e.clientY-this.press.y)>12) {
        this.suppress = this.press.button;
        this.press = null;
      }
    });
    root.addEventListener('pointercancel',e=>{
      this.press=null;
      const entry=this.entries.get(hpSliderKey(e.target));
      if (entry?.adjustment) this.syncValue(entry);
    });
    root.addEventListener('pointerup',e=>{
      // Some range inputs omit change when the thumb returns to its starting point.
      const entry=this.entries.get(hpSliderKey(e.target));
      if (entry?.adjustment && !entry.touch) this.adjustSlider(e.target,true);
      const p = this.press;
      this.press = null;
      if (!p || performance.now()-p.t<500 || p.button!==e.target.closest('button[data-item]') || this._editing) return;
      this.suppress = p.button;
      this.cancelTap(p.button.dataset.item);
      this.perform(p.button.dataset.item,'hold_action');
    });
    root.addEventListener('contextmenu',e=>{ if(e.target.closest('[data-item]')) e.preventDefault(); });
    root.addEventListener('keydown',e=>{
      const key = e.target.dataset?.item;
      if (!key || this._editing || e.key!=='Enter' || !(e.shiftKey || e.altKey)) return;
      e.preventDefault();
      if (!e.repeat) this.perform(key,e.shiftKey?'hold_action':'double_tap_action');
    });
    root.addEventListener('input',e=>this.adjustSlider(e.target,false));
    root.addEventListener('change',e=>this.adjustSlider(e.target,true));
  }
  connectedCallback() {
    this.scheme.addEventListener('change',this.syncTheme);
    this.syncTheme();
    this.watch();
    this.connectThemes();
  }
  connectThemes(){
    if(!this.isConnected || !this._hass || !this.cfg?.groups.some(g=>g.items.some(i=>i.kind==='theme')))return;
    if(this.waitingTheme)return;
    this.waitingTheme=true;
    customElements.whenDefined('themepulse-card').then(()=>{
      this.waitingTheme=false;
      if(this.isConnected && this.cfg?.groups.some(g=>g.items.some(i=>i.kind==='theme')))
        customElements.get('themepulse-card')?.attachSelector?.(this);
    });
  }
  setThemePulseState(active){
    if(this.themeOn===active)return;
    this.themeOn=active;
    this.refresh(null,false,true);
  }
  disconnectedCallback() {
    customElements.get("themepulse-card")?.detachSelector?.(this);
    this.scheme.removeEventListener('change',this.syncTheme);
    this.cleanup();
  }
  cleanup() {
    this.closePopup();
    this.measure.disconnect();
    clearInterval(this.minute);
    clearTimeout(this.errorTimeout);
    clearTimeout(this.clockTimer);
    for (const key of this.schedule.keys()) this.cancelTap(key);
    this.press = this.suppress = null;
    for (const entry of this.entries.values()) if (entry.adjustment || entry.touch) this.syncValue(entry);
  }
  watch() {
    if (!this.isConnected || !this.cfg) return;
    this.shadowRoot.querySelectorAll('.group[data-auto]').forEach(el=>{
      this.fit(el,el.clientWidth);
      this.measure.observe(el);
    });
    this.syncClocks();
    clearInterval(this.minute);
    if ([...this.entries.values()].some(e=>e.item.kind==='printer')) {
      this.minute = setInterval(()=>this.refresh(null,true),60000);
    }
  }
  syncClocks() {
    clearTimeout(this.clockTimer);
    if (!this.isConnected || !this.clocks?.length) return;
    const now=Date.now();
    let interval=60000;
    for (const clock of this.clocks) {
      clock.indicate(this._hass?.states);
      clock.update(now,this._hass?.config?.time_zone);
      interval=Math.min(interval,clock.interval);
    }
    // One timer for the card. Align it to wall time, even after a suspended tab wakes.
    this.clockTimer=setTimeout(()=>this.syncClocks(),interval-now%interval);
  }
  fit(group,width) {
    if (!width) return;
    const grid = group.querySelector('.items');
    const pref = Number(group.dataset.cols);
    const minimum = grid.classList.contains('rows') ? 208 : Number(grid.dataset.minimum);
    let count = Math.min(pref,Math.max(1,Math.floor((width+5)/minimum)));
    const n = grid.childElementCount;
    if (pref>count && count>2 && n%count>0) {
      if(n===5 || n===6) count=3;
      else if(n%(count-1)===0) count--;
    }
    grid.classList.toggle('balanced',!grid.classList.contains('duo-grid') && count===3 && n===5);
    count = Math.max(1, Math.min(n,count));
    if (grid.classList.contains('duo-grid')) hpDuoDividers(grid,count);
    if (group.style.getPropertyValue('--cols') !== String(count)) group.style.setProperty('--cols',count);
  }
  getCardSize() {
    const gap = hpOuterMargin(this.cfg,'top') + hpOuterMargin(this.cfg,'bottom');
    const h = this.surface?.offsetHeight || hpNumber(this.cfg?.height);
    if (h) return Math.max(1,Math.ceil((h+gap)/50));
    // HA can ask before the element has a parent or any measurable width.
    let rows = this.cfg && hpShowTitle(this.cfg) ? 1 : 0;
    for (const side of ['top','bottom']) rows += units(this.cfg?.card_margin?.[side],0,0,64) / 50;
    const layout = hpGroupRows(this.cfg?.groups || []);
    for (const [index,row] of layout.entries()) {
      rows += Math.max(...row.map(gi=>{
        const g=this.cfg.groups[gi];
        const cols=hpFixedColumns(g) ?? hpAutoColumns(g);
        const rowHeight=g.items.every(item=>item.kind==='volume') ? 1 : g.layout==='lights' ? 1.1 : 1.75;
        let size=hpShowGroup(this.cfg,g) ? .7 : 0;
        for (let i=0;i<g.items.length;i+=cols) {
          let tallest=0;
          for (const item of g.items.slice(i,i+cols)) {
            const style=hpStyle(item,this.cfg,g);
            const effective={...item,...hpVisibility(...hpStyleOwners(this.cfg,g,item))};
            const estimated=g.layout==='duo' && !['light','volume','clock'].includes(item.kind)
              ? Math.max(units(style.min_height,48,32,320),units(style.icon_size,36,...hpIconRange)+2*units(style.padding,4,0,64)+2,
                (effective.show_name===false?0:1.22*units(style.name_size,13,...hpTextRange))+(effective.show_primary===false?0:1.22*units(style.secondary_size,12,...hpTextRange))+2*units(style.padding,4,0,64)+4)
                + units(style.margin_top,0,0,64)+units(style.margin_bottom,0,0,64)
              : hpCompactTile(effective,g,style)
              ? Math.max(44,units(style.icon_size,22,...hpIconRange)+2*units(style.padding,8,0,64)+2)
                + units(style.margin_top,0,0,64)+units(style.margin_bottom,0,0,64)
              : rowHeight*50;
            tallest=Math.max(tallest,estimated/50);
            if (item.kind==='volume') {
              if (style.volume_orientation==='vertical') {
                tallest=Math.max(tallest,units(style.min_height,158,32,320)/50);
              }
            }
            if (item.kind!=='clock') continue;
            const options={...hpClockDefaults,...item.clock};
            const count=Array.isArray(options.locations) ? Math.min(3,options.locations.length) : 0;
            const date=options.show_date===false ? 0 : units(options.date_size,hpClockDefaults.date_size,...hpTextRange);
            const cities=units(options.location_size,hpClockDefaults.location_size,...hpTextRange)*count;
            tallest=Math.max(tallest,(units(options.time_size,hpClockDefaults.time_size,12,256)+1.2*(date+cities)+24)/50);
          }
          size+=tallest;
        }
        return size;
      }));
      if (index < layout.length-1) rows += hpGap(this.cfg,this.cfg.groups[row.at(-1)],9)/50;
    }
    return Math.max(1,Math.ceil(rows+gap/50));
  }
  set hass(value) {
    const prev = this._hass?.states;
    const zoneChanged = value?.config?.time_zone !== this._hass?.config?.time_zone;
    if (value?.user?.id !== this._hass?.user?.id || value?.connection !== this._hass?.connection) {
      const dialog = this.shadowRoot?.querySelector('themepulse-card');
      if (dialog) dialog.hass = value;
    }
    const reconnect=!this._hass || this._hass.user?.id!==value?.user?.id || this._hass.connection!==value?.connection;
    this._hass = value;
    if(prev?.['binary_sensor.wakepulse_alarm']!==value?.states?.['binary_sensor.wakepulse_alarm'])
      for(const clock of this.clocks||[])clock.indicate(value?.states);
    if (this.player) this.player.hass=value;
    if(reconnect)this.connectThemes();
    if (!this.cfg) return;
    this.syncTheme();
    if (zoneChanged) this.syncClocks();
    this.refresh(prev);
  }
  get hass() { return this._hass; }
  set preview(value) {
    this._preview=Boolean(value);
    this.updatePlayerMode();
  }
  get preview() { return this._preview; }
  updatePlayerMode() {
    if (this.playerSlot) this.playerSlot.inert=!!(this._editing || this.preview);
  }
  set editMode(v) {
    this._editing = Boolean(v);
    this.updatePlayerMode();
    if (this._editing) this.closePopup();
    this.surface?.classList.toggle('edit',this._editing);
    for (const e of this.entries.values()) if(e.slider) {
      if (this._editing && (e.adjustment || e.touch)) this.syncValue(e);
      e.slider.disabled = this._editing || !e.model.canSlide;
    }
    this.highlight(this._selected);
  }
  get editMode() { return this._editing; }
  highlight(key) {
    this._selected = key;
    for (const [id,e] of this.entries) e.tile.classList.toggle('selected',this._editing && id===key);
  }
  setConfig(config) {
    if (!Array.isArray(config?.groups) || config.groups.some(g=>!Array.isArray(g?.items) ||
      g.items.some(i=>!i || typeof i!=='object' || Array.isArray(i)))) {
      throw new Error('HomePulse: groups and items must be lists of objects');
    }
    const root = this.shadowRoot;
    const scroll = this.surface?.scrollTop || 0;
    this.cleanup();
    this.cfg = config;
    this.playerSlot=this.player=null;
    this.lang = config.language==='en'?'en':'da';
    this.entries.clear();
    this.clocks=[];
    const style = document.createElement('style');
    const margins = hpSides.map(side=>hpOuterMargin(config,side));
    this.style.setProperty('--hp-outer-margins',margins.join('px ')+'px');
    style.textContent = HP_CSS;
    const surface = this.surface = document.createElement('ha-card');
    surface.classList.toggle('no-border',config.show_card_border === false);
    // Apply alpha to the fill alone. Gradient stops still follow live theme changes.
    const {color,opacity} = hpBackground(config);
    if (color || opacity !== 100) {
      const tint = stop => hpTint(stop,opacity);
      surface.style.background = color ? tint(color)
        : `linear-gradient(145deg,${tint('var(--top)')},${tint('var(--base)')})`;
    }
    const percent=hpWidthPercent(config.width);
    surface.style.width = percent ? percent+'%' : hpNumber(config.width)>0 ? Math.max(120,Number(config.width))+'px' : '100%';
    surface.style.height = hpNumber(config.height)>0 ? Math.max(100,Number(config.height))+'px' : 'auto';
    surface.classList.toggle('edit',!!this._editing);
    const main = document.createElement('main');
    for (const [i,side] of hpSides.entries()) {
      const gap = units(config.card_margin?.[side],0,0,64)+'px';
      main.style.setProperty('padding-'+side,i%2 ? 'min('+gap+', max(0px, 50cqi - 60px))' : gap);
    }
    surface.append(main);
    if (hpShowTitle(config)) {
      main.innerHTML = `<header><ha-icon icon="mdi:home-variant-outline"></ha-icon><span>${esc(config.title)}</span></header>`;
    }
    const playerGroup=config.groups.findIndex(g=>{
      const item=g.items[0];
      return !g.half && g.items.length===1 && item.kind==='volume' && item.show_media_player===true &&
        /^media_player\.[a-z0-9_]+$/.test(item.entity) && hpStyle(item,config,g).volume_orientation==='vertical';
    });
    const renderGroup = gi=>{
      const g = config.groups[gi];
      const section = document.createElement('section');
      if (g.half) section.classList.add('half');
      const rows = g.layout==='lights', duo = ['duo','trio'].includes(g.layout);
      const show = hpShowGroup(config,g);
      if (!show) this.closed.delete(gi);
      const open = !this.closed.has(gi);
      const fixed = hpFixedColumns(g);
      const cols = fixed ?? hpAutoColumns(g);
      section.innerHTML = (show ? `<button type="button" class="cap" data-group="${gi}" aria-expanded="${open}">
        <span>${esc(g.title)}</span><ha-icon icon="mdi:chevron-down"></ha-icon></button>`:'')+
        `<div class="group" data-cols="${cols}" ${fixed?'':'data-auto'} ${open?'':'hidden'}><div class="items ${rows?'rows':''}"></div></div>`;
      const grid = section.querySelector('.items');
      if (duo) {
        grid.classList.add('duo-grid');
        grid.style.setProperty('--grid-gap',units(g.duo_gap,4,0,64)+'px');
        grid.classList.toggle('duo-divider',g.duo_divider===true);
        if (g.duo_shared===true) {
          grid.classList.add('duo-shared');
          const bg=hpBackground({background_color:g.duo_background_color,background_opacity:g.duo_background_opacity});
          grid.style.setProperty('--duo-fill',hpTint(bg.color || 'var(--tile-base)',bg.opacity));
          grid.style.setProperty('--duo-radius',units(g.duo_radius,8,0,64)+'px');
        }
      }
      let minimum = 78, largestText = 0;
      g.items.forEach((item,ii)=>{
        const id = gi+':'+ii, light = item.kind==='light', volume = item.kind==='volume';
        const clock = item.kind==='clock';
        const box = document.createElement('div');
        const compact=duo && !light && !volume && !clock;
        box.className=compact?'box duo-box':'box';
        box.innerHTML = `<div class="tile ${compact?(g.layout==='trio'?'duo trio':'duo'):(rows && !clock) || volume || (duo && light)?'row':''}">
          <button type="button" data-item="${id}" class="control">
            ${clock?'':`<span class="icon" aria-hidden="true"></span>
            <span class="labels"><span class="name"></span><span class="state"></span><span class="extra"></span></span>`}
          </button>
          ${light || volume?`<input type="range" class="slider" min="${volume?0:1}" max="100" step="1" data-${volume?'volume':'light'}="${id}" hidden>`:''}
          </div>`;
        const appearance = hpStyle(item,config,g);
        const margins = applyAppearance(box,item,appearance);
        const px = key=>parseFloat(box.style.getPropertyValue('--'+key));
        const text = Math.max(px('name'),px('second'));
        largestText = Math.max(largestText,text);
        if (!fixed) minimum = Math.max(minimum,margins+Math.max(volume || clock ? 208 : 78,3*text,1.4*px('icon'),4*px('pad')));
        const tile = box.querySelector('.tile');
        tile.dataset.kind=item.kind || 'button';
        const owners=hpStyleOwners(config,g,item);
        const entry = {item:{...item,...hpVisibility(...owners)},
          button:box.querySelector('button'),slider:box.querySelector('input'),tile,baseColor:appearance.background_color,
          name:box.querySelector('.name'),icon:box.querySelector('.icon'),state:box.querySelector('.state'),
          extra:box.querySelector('.extra'),group:g.title,owners};
        tile.classList.toggle('no-border',entry.item.show_border === false || (compact && g.duo_shared===true && entry.item.show_border!==true));
        if (compact && g.duo_shared===true && appearance.background_color==null && appearance.background_opacity==null) tile.style.setProperty('--tile-fill','transparent');
        tile.classList.toggle('compact-auto',hpCompactTile(entry.item,g,appearance));
        if (playerGroup>=0 && entry.item.kind==='button' && entry.item.show_name==null && entry.item.show_primary===false) {
          tile.classList.add('auto-music-name');
        }
        const tap=getAction(item,'tap_action').action;
        if (tap==='themepulse_menu' || tap==='themepulse_calibrate') {
          entry.button.setAttribute('aria-haspopup','dialog');
          if (getAction(item,'hold_action').action==='themepulse_calibrate') {
            entry.button.setAttribute('aria-keyshortcuts','Shift+Enter');
            entry.button.setAttribute('aria-description',this.lang==='da'
              ? 'Hold inde eller brug Skift+Enter for at kalibrere.'
              : 'Hold or press Shift+Enter to calibrate.');
          }
        }
        if (clock) this.clocks.push(hpClockView(entry,this.lang));
        if (entry.slider) {
          entry.slider.disabled=!!this._editing;
          if (volume) {
            entry.icon.hidden=entry.item.show_volume_icon===false;
            const vertical=appearance.volume_orientation==='vertical';
            if (vertical && g.items.length===1 && !g.half) {
              section.classList.add('volume-column');
              section.style.setProperty('--vertical-width',hpVerticalWidth(appearance)+'px');
              if (config.groups.length===1 && !hpShowTitle(config) && gi!==playerGroup) {
                surface.classList.add('vertical-only');
                surface.style.maxWidth='min(100%, '+hpVerticalWidth(appearance)+'px)';
                if (!(hpNumber(config.height)>0)) surface.style.height='100%';
              }
            }
            entry.maxVolume=Math.floor(units(appearance.volume_max,hpVolumeDefaults.volume_max,1,100));
            entry.slider.max=String(entry.maxVolume);
            if (!show && !g.half && gi!==playerGroup && !hpShowTitle(config) && config.groups.length===1 && g.items.length===1) {
              surface.classList.add('single-volume');
              tile.classList.toggle('with-border',entry.item.show_border === true);
              surface.style.borderRadius=px('radius')+'px';
            }
          } else {
            entry.transitionMs=units(appearance.transition_ms,100,0,500);
            this.bindDimmerTouch(entry);
          }
        }
        this.entries.set(id,entry);
        grid.append(box);
      });
      // Leave room for a single glyph and side padding at extreme densities.
      grid.style.setProperty('--cell-min',Math.ceil(largestText*1.7)+'px');
      if (fixed) {
        // Keep manual rows intact, even in a half-width group. Only create tracks
        // for actual items, reserving any unused space at the end of a short row.
        grid.parentElement.style.setProperty('--cols',fixed);
        if (fixed > g.items.length) grid.style.setProperty('--tracks',g.items.length);
      } else grid.dataset.minimum=duo && g.layout!=='trio'?Math.max(minimum,125):minimum;
      if (duo) hpDuoDividers(grid,cols);
      return section;
    };
    // Only a dedicated group can own the side column. Keep item indices and
    // events identical to the editor, even when the groups are reordered.
    let lastGroup;
    for (const row of hpGroupRows(config.groups)) {
      if (row[0]===playerGroup) continue;
      const first=config.groups[row[0]];
      let block;
      if (first.half) {
        block=document.createElement('div');
        block.className='pair';
        const between=hpGap(config,first,null);
        if (row.length===2 && between!=null) block.style.setProperty('--between',between+'px');
        block.append(...row.map(renderGroup));
      } else {
        block=renderGroup(row[0]);
      }
      lastGroup=config.groups[row.at(-1)];
      const after=hpGap(config,lastGroup,null);
      if (after!=null) block.style.setProperty('--after',after+'px');
      main.append(block);
    }
    if (playerGroup>=0) {
      const side=renderGroup(playerGroup);
      const left=document.createElement('div');
      left.className='music-left';
      if (main.childElementCount) {
        const controls=document.createElement('div');
        controls.className='music-controls';
        controls.style.background=surface.style.background;
        controls.append(...main.children);
        left.append(controls);
      }
      surface.classList.add('with-player');
      surface.style.background='transparent';
      const slot=this.playerSlot=document.createElement('div');
      slot.className='music-player';
      left.append(slot);
      main.append(left,side);
      main.style.setProperty('--side-width',side.style.getPropertyValue('--vertical-width'));
      main.style.setProperty('--music-gap',units(config.group_gap,8,0,96)+'px');
      if (lastGroup) left.style.gap=hpGap(config,lastGroup,8)+'px';
      this.updatePlayerMode();
      this.mountPlayer(slot,config.groups[playerGroup].items[0].entity);
    }
    if (!this.entries.size) {
      main.insertAdjacentHTML('beforeend','<div class="empty">'+(this.lang==='da'?'Tilføj en knap i kortets editor.':'Add a button in the card editor.')+'</div>');
    }
    surface.insertAdjacentHTML('beforeend','<div role="alert" class="error" hidden></div>');
    root.replaceChildren(style,surface);
    this.syncTheme();
    this.refresh();
    this.highlight(this._selected);
    this.watch();
    surface.scrollTop = scroll;
    this.connectThemes();
  }
  async mountPlayer(slot,entity) {
    // HA loads media-control lazily. Its placeholder requests a rebuild once
    // registered. Ignore a late response if the editor replaced the layout.
    try {
      const helpers=await window.loadCardHelpers();
      if (slot!==this.playerSlot) return;
      const mount=()=>{
        if (slot!==this.playerSlot) return;
        const player=helpers.createCardElement({type:'media-control',entity});
        player.addEventListener('ll-rebuild',event=>{
          event.stopPropagation();
          if (slot===this.playerSlot && this.player===player) mount();
        },{once:true});
        this.player=player;
        if (this.hass) player.hass=this.hass;
        slot.replaceChildren(player);
      };
      mount();
    } catch {
      if (slot===this.playerSlot) slot.textContent=this.lang==='da'
        ? 'Kunne ikke indlæse afspilleren i Home Assistant.' : 'Could not load the Home Assistant media player.';
    }
  }
  refresh(previous,clock=false,onlyTheme=false) {
    const states = this._hass?.states || {};
    const da = this.lang==='da';
    for(const e of this.entries.values()) {
      const i=e.item;
      if (onlyTheme && i.kind!=='theme')continue;
      if (i.kind==='clock' || (clock && i.kind!=='printer')) continue;
      if (previous && hpKeys.every(k=>previous[i[k]]===states[i[k]])) continue;
      const m = e.model = model(i,states,this.lang,Date.now(),!!this.themeOn);
      e.tile.dataset.state=m.status;
      if(i.kind==='theme')e.button.setAttribute('aria-pressed',String(m.on));
      e.readingColors={};
      for (const [source,input] of Object.entries(m.inputs)) {
        if (source!==m.valueSource) e.readingColors[source]=hpSecondaryColor(e.owners,source,input.status,input.numeric);
      }
      const name = i.name || (i.kind==='theme' ? (da?'Tema':'Theme') :
        states[i.entity]?.attributes?.friendly_name || i.entity || (da?'Knap':'Button'));
      e.tile.dataset.tone=m.tone;
      e.name.textContent=name;
      e.name.hidden=i.show_name===false;
      e.accessibleName=e.group ? e.group+' · '+name : name;
      // Keep the local drag position until HA confirms it or the control stops being available.
      const d=e.adjustment;
      if ((!d && !e.touch) || !m.canSlide || (d?.commit && !d.busy && d.value===d.sent && d.sent===m.numeric)) this.syncValue(e);
      else this.applyRules(e,d?.value ?? Number(e.slider.value));
      e.extra.replaceChildren(...Object.entries(m.readings).map(([source,text])=>{
        const line = document.createElement('div');
        const speed=source==='secondary' && e.button.closest('.trio') && String(text).match(/^(.+?)\s*(Mbit\/s|Mbps)$/i);
        if (speed) {
          const unit=document.createElement('span');
          unit.className='unit';
          unit.textContent=speed[2];
          line.append(speed[1],unit);
        } else line.textContent=text;
        line.style.color=e.readingColors[source] || '';
        return line;
      }));
      e.extra.hidden = !m.lines.length;
      if (i.kind==='light' || i.kind==='camera') e.button.setAttribute('aria-pressed',String(m.on));
      if (e.slider) {
        const label=i.kind==='volume' ? (da?'lydstyrke':'volume') : (da?'lysstyrke':'brightness');
        e.slider.setAttribute('aria-label',e.accessibleName.toLowerCase()===label ? e.accessibleName : e.accessibleName+' · '+label);
      }
    }
  }
  applyRules(e,level) {
    const {valueSource,inputs}=e.model;
    const rule=hpResolveRules(e.owners,e.model.status,level ?? e.model.numeric,valueSource,inputs[valueSource]);
    // A matched colour must also work on normally transparent buttons. Removing
    // this override restores the original fill, including theme and opacity.
    if (rule.background || rule.background_opacity!=null) {
      const color=rule.background || e.baseColor || 'var(--tile-base)';
      e.tile.style.setProperty('--hp-rule-background',hpTint(color,Math.round(rule.background_opacity ?? 100)));
    } else e.tile.style.removeProperty('--hp-rule-background');
    // Display labels never change the raw state, numeric thresholds or actions.
    const volume=e.item.kind==='volume';
    if (volume) e.slider.style.setProperty('--fill',rule.fill || hpVolumeDefaults.volume_color);
    const original=level==null ? e.model.value : volume
      ? hpVolumeLabel(e.item,e.model.status,level,this.lang) : level+' %';
    const template=e.model.showValue ? rule.label || '{value}' : '';
    const suffix=e.model.playerSuffix, playerColor=e.readingColors.secondary;
    if (suffix && playerColor) {
      // Colour just the inline player count, including inside a custom label.
      const [first,...parts]=template.split('{value}');
      e.state.textContent=first;
      for (const part of parts) {
        const count=document.createElement('span');
        count.textContent=suffix;
        count.style.color=playerColor;
        e.state.append(original.slice(0,-suffix.length),count,part);
      }
    } else e.state.textContent=template.replaceAll('{value}',()=>original);
    const label=e.state.textContent;
    e.state.hidden=!label;
    e.name.parentElement.hidden=e.name.hidden && !label && !e.model.lines.length;
    if (volume) e.button.hidden=e.icon.hidden && e.name.parentElement.hidden;
    e.button.setAttribute('aria-label',[e.accessibleName,label,...e.model.lines].filter(Boolean).join(', '));
    const theme=e.item.kind==='theme';
    const choice=theme && e.item['theme_icon_'+e.model.status];
    const selected=choice && hpIconType(choice);
    const tint=selected && selected!=='icon' ? '' : rule.icon;
    if (theme) e.icon.toggleAttribute('data-theme-icon',!!(selected || rule.icon_source));
    renderIcon(e.icon,selected ? choice : rule.icon_source || e.model.icon);
    e.state.style.color=rule.text || '';
    e.icon.style.setProperty('--icon-color',tint || '');
    e.icon.classList.toggle('tinted',!!tint);
  }
  progress(e,n) {
    const progress=n==null ? 0 : e.maxVolume ? Math.min(100,n*100/e.maxVolume) : n;
    e.slider.style.setProperty('--progress',progress+'%');
    e.slider.setAttribute('aria-valuetext',n==null ? hpMediaState(e.model.status,this.lang) : n+' %');
  }
  syncValue(e) {
    e.touch=null;
    if (e.adjustment) {
      clearTimeout(e.adjustment.timer);
      e.adjustment=null;
    }
    const m=e.model;
    this.applyRules(e);
    if (e.slider) {
      e.slider.hidden=e.item.kind==='light' && !m.canSlide;
      e.slider.disabled=!!this._editing || !m.canSlide;
      e.slider.value=m.numeric ?? e.slider.min;
      this.progress(e,m.numeric);
    }
  }
  bindDimmerTouch(entry) {
    // Android range controls can abandon a horizontal drag after vertical drift.
    // Track the original finger on the light rail only. Mouse and keys stay native.
    const {slider}=entry;
    const update=(touch,commit)=>{
      const {left,width}=entry.touch;
      const fraction=(touch.clientX-left-3.5)/Math.max(1,width-7);
      slider.value=String(Math.round(1+99*Math.min(1,Math.max(0,fraction))));
      this.adjustSlider(slider,commit);
    };
    slider.addEventListener('touchstart',event=>{
      if (slider.disabled || this.preview || !event.cancelable || event.touches.length!==1) return;
      event.preventDefault();
      const finger=event.changedTouches[0];
      const {left,width}=slider.getBoundingClientRect();
      entry.touch={id:finger.identifier,left,width};
      update(finger,false);
    },{passive:false});
    const follow=event=>{
      if (!entry.touch) return;
      const finger=Array.from(event.changedTouches).find(t=>t.identifier===entry.touch.id);
      if (!finger) return;
      if (event.type==='touchcancel') return this.syncValue(entry);
      const end=event.type==='touchend';
      update(finger,end);
      if (end) entry.touch=null;
    };
    for (const type of ['touchmove','touchend','touchcancel']) slider.addEventListener(type,follow,{passive:true});
  }
  adjustSlider(slider,commit) {
    const e=this.entries.get(hpSliderKey(slider));
    if (!e || e.slider!==slider || !e.model.canSlide || this._editing || this.preview || !this.isConnected) return;
    const pct=Math.min(e.maxVolume ?? 100,Number(slider.value));
    if (!e.adjustment && pct===e.model.numeric) return;
    this.progress(e,pct);
    this.applyRules(e,pct);
    const d=e.adjustment ??= {};
    clearTimeout(d.timer);
    d.value=pct;
    d.commit=commit;
    this.sendLevel(e,d);
  }
  async sendLevel(e,d) {
    // At most one service call per slider in flight. Keep only the newest input.
    if (d.busy || e.adjustment!==d) return;
    if (!this.isConnected || this._editing || this.preview || !this._hass) return this.syncValue(e);
    if (d.sent!==d.value) {
      const now=performance.now();
      if (!d.commit && d.next>now) {
        d.timer=setTimeout(()=>this.sendLevel(e,d),d.next-now);
        return;
      }
      d.next=now+120;
      d.sent=d.value;
      d.busy=true;
      try {
        const entity_id=e.item.entity;
        if (e.item.kind==='volume') {
          await this._hass.callService('media_player','volume_set',{volume_level:d.sent/100},{entity_id});
        } else {
          const data={brightness_pct:d.sent};
          if (e.transitionMs>0 && hpSupportsTransition(this._hass.states[entity_id])) data.transition=e.transitionMs/1000;
          await this._hass.callService('light','turn_on',data,{entity_id});
        }
      } catch (error) {
        if (e.adjustment!==d) return;
        if (d.value===d.sent) {
          this.syncValue(e);
          this.error(error);
          return;
        }
      }
      d.busy=false;
      if (e.adjustment!==d) return;
      if (d.sent!==d.value) return this.sendLevel(e,d);
    }
    if (d.commit) {
      if (e.model.numeric===d.value) this.syncValue(e);
      else d.timer=setTimeout(()=>this.syncValue(e),2500);
    }
  }
  cancelTap(key) {
    clearTimeout(this.schedule.get(key));
    this.schedule.delete(key);
  }
  clickHandler(event) {
    const b=event.target.closest('button');
    if (!b) return;
    if (b.dataset.group!=null) {
      const gi=+b.dataset.group;
      const group=b.nextElementSibling;
      group.hidden=!group.hidden;
      if(group.hidden) this.closed.add(gi); else this.closed.delete(gi);
      b.setAttribute('aria-expanded',String(!group.hidden));
      if (group.hasAttribute('data-auto')) this.fit(group,group.clientWidth);
      return;
    }
    const key=b.dataset.item;
    const e=this.entries.get(key);
    if(!e) return;
    if (this._editing) {
      this.highlight(key);
      const [groupIndex,itemIndex]=key.split(':').map(Number);
      this.dispatchEvent(new CustomEvent('hp-select',{bubbles:true,composed:true,detail:{groupIndex,itemIndex}}));
      return;
    }
    if(this.suppress===b && event.detail){ this.suppress=null;return; }
    if (e.icon && e.item.icon_tap_action && event.detail) {
      // The hit area also covers the tile padding. Restrict explicit icon actions to the glyph.
      const r=e.icon.getBoundingClientRect();
      if(event.clientX>=r.left && event.clientX<=r.right && event.clientY>=r.top && event.clientY<=r.bottom){
        this.cancelTap(key);
        if(e.item.icon_tap_action.action==='none') this.dispatchEvent(new CustomEvent('hp-icon-disabled'));
        else this.perform(key,'icon_tap_action');
        return;
      }
    }
    if (getAction(e.item,'double_tap_action').action!=='none' && event.detail) {
      if (this.schedule.has(key)) {
        this.cancelTap(key);
        this.perform(key,'double_tap_action');
      } else {
        this.schedule.set(key,setTimeout(()=>{this.schedule.delete(key);this.perform(key,'tap_action');},300));
      }
    } else this.perform(key,'tap_action');
  }
  async perform(key,gesture) {
    const entry=this.entries.get(key);
    if (!entry || this._editing || this.preview || !this._hass || entry.busy) return;
    entry.busy=true;
    try { await executeAction(this._hass,this,getAction(entry.item,gesture),entry.item); }
    catch (error) { this.error(error); }
    finally { entry.busy=false; }
  }
  // Keep the frame alive across state updates, but unload the page on dismissal.
  popupContent(path,title) {
    const frame=document.createElement('iframe');
    frame.title=title;
    frame.allow='autoplay; fullscreen';
    frame.src=path;
    frame.addEventListener('load',()=>{
      // Escape in a local document doesn't bubble to the enclosing dashboard.
      frame.contentDocument?.addEventListener('keydown',event=>{
        if (event.key==='Escape' && !event.defaultPrevented) this.closePopup();
      });
    });
    return frame;
  }
  openPopup({path,title,width,height}) {
    this.closePopup();
    const dialog=document.createElement('dialog');
    dialog.className='popup';
    dialog.setAttribute('aria-labelledby','hp-popup-title');
    dialog.style.width=width+'vw';
    dialog.style.height=height+(CSS.supports('height','1dvh')?'dvh':'vh');
    dialog.innerHTML='<div class="popup-head"><h2 id="hp-popup-title"></h2>'+
      '<button class="popup-close" type="button" autofocus><ha-icon icon="mdi:close"></ha-icon></button></div>';
    dialog.querySelector('h2').textContent=title;
    const close=dialog.querySelector('.popup-close');
    close.setAttribute('aria-label',this.lang==='da'?'Luk':'Close');
    close.onclick=()=>this.closePopup();
    dialog.onclick=event=>{
      event.stopPropagation();
      if (event.target===dialog) this.closePopup();
    };
    dialog.onclose=()=>{
      if (this.popup===dialog) this.closePopup();
    };
    dialog.append(this.popupContent(path,title));
    this.surface.append(dialog);
    this.popup=dialog;
    dialog.showModal();
  }
  closePopup() {
    if (!this.popup) return;
    const dialog=this.popup;
    this.popup=null;
    dialog.close();
    dialog.remove();
  }
  error(err) {
    const box=this.surface.querySelector('.error');
    box.textContent=err?.message || String(err);
    box.hidden=false;
    clearTimeout(this.errorTimeout);
    this.errorTimeout=setTimeout(()=>{box.hidden=true;},4500);
  }
}

if (!customElements.get('homepulse-colors')) customElements.define('homepulse-colors',HomePulseColorEditor);
if (!customElements.get('homepulse-card-editor')) customElements.define('homepulse-card-editor',HomePulseEditor);
if (!customElements.get('homepulse-card')) customElements.define('homepulse-card',HomePulseCard);
window.customCards ??= [];
if (!window.customCards.some(card=>card.type==='homepulse-card')) window.customCards.push({
  type:'homepulse-card',name:'HomePulse',preview:true,
  description:'Lights, controls, clocks and sensor readings with a visual editor.'
});
