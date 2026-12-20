// One card instance owns its listeners, gesture timers and Masonry height estimate.
const units = (raw, fallback, min, max) => {
  const num = hpNumber(raw);
  return num == null ? fallback : Math.min(max, Math.max(min, num));
};
const hpKeys = ['entity', 'secondary_entity', 'secondary2_entity'];

function applyAppearance(box, item) {
  const s = item.style || {}, light = item.kind === 'light';
  const values = {
    name: ['name_size',13,9,36], second: ['secondary_size',12,9,36],
    icon: ['icon_size',light ? 18 : 22,12,96], pad: ['padding',8],
    gap: ['gap',4], radius: ['radius',11], 'icon-gap': ['icon_gap',3],
    height: ['min_height',light ? 52 : 80,32,320]
  };
  for (const [k,[key,d,min=0,max=64]] of Object.entries(values)) {
    box.style.setProperty('--'+k, units(s[key],d,min,max)+'px');
  }
  for (const [which,key] of [['name','name_color'],['second','secondary_color'],['icon','icon_color']]) {
    if (/^#[0-9a-f]{6}$/i.test(s[key])) box.style.setProperty('--'+which+'-color',s[key]);
  }
  const tile = box.querySelector('.tile');
  for (const side of ['top','right','bottom','left']) {
    const gap = units(s['margin_'+side],0,0,64)+'px';
    tile.style.setProperty('margin-'+side, ['left','right'].includes(side) ? 'min('+gap+', 12cqi)' : gap);
  }
  if (s.padding != null) tile.style.padding = 'min('+units(s.padding,8,0,64)+'px, 12cqi)';
}

function renderIcon(el, source) {
  if (el._source === source) return;
  el._source = source;
  const path = String(source || '');
  if (/^\/local\/[^\s\\]+$/i.test(path) || /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/i.test(path)) {
    const img = document.createElement('img');
    img.alt = '';
    img.onerror = () => { if (el.contains(img)) renderIcon(el,'mdi:image-off-outline'); };
    img.src = path;
    el.replaceChildren(img);
  } else {
    const icon = document.createElement('ha-icon');
    icon.icon = /^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(path) ? path : 'mdi:help-circle-outline';
    el.replaceChildren(icon);
  }
}

class HomePulseCard extends HTMLElement {
  static getConfigElement() { return document.createElement('homepulse-card-editor'); }
  static getStubConfig(hass) {
    const language = hass?.language?.startsWith('da') ? 'da' : 'en';
    const lights = Object.keys(hass?.states || {}).filter(id=>id.startsWith('light.')).slice(0,4);
    return {type:'custom:homepulse-card',title:language==='da'?'Hjem':'Home',language,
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
    root.addEventListener('pointercancel',()=>{ this.press=null; });
    root.addEventListener('pointerup',e=>{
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
    root.addEventListener('input',e=>this.dimmer(e.target,false));
    root.addEventListener('change',e=>this.dimmer(e.target,true));
  }
  connectedCallback() {
    this.scheme.addEventListener('change',this.syncTheme);
    this.syncTheme();
    this.watch();
  }
  disconnectedCallback() {
    this.scheme.removeEventListener('change',this.syncTheme);
    this.cleanup();
  }
  cleanup() {
    this.measure.disconnect();
    clearInterval(this.minute);
    clearTimeout(this.errorTimeout);
    for (const key of this.schedule.keys()) this.cancelTap(key);
    this.press = this.suppress = null;
    for (const entry of this.entries.values()) {
      clearTimeout(entry.revert);
      entry.dragging = false;
    }
  }
  watch() {
    if (!this.isConnected || !this.cfg) return;
    this.shadowRoot.querySelectorAll('.group').forEach(el=>{
      this.fit(el,el.clientWidth);
      this.measure.observe(el);
    });
    clearInterval(this.minute);
    if ([...this.entries.values()].some(e=>e.item.kind==='printer')) {
      this.minute = setInterval(()=>this.refresh(null,true),60000);
    }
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
    grid.classList.toggle('balanced',count===3 && n===5);
    count = Math.max(1, Math.min(n,count));
    if (group.style.getPropertyValue('--cols') !== String(count)) group.style.setProperty('--cols',count);
  }
  getCardSize() {
    const h = this.surface?.offsetHeight || hpNumber(this.cfg?.height);
    if (h) return Math.max(1,Math.ceil(h/50));
    // HA can ask before the element has a parent or any measurable width.
    let rows = this.cfg?.title ? 1 : 0;
    for (const g of this.cfg?.groups || []) {
      const cols = units(g.columns,g.layout==='lights'?1:4,1,8);
      rows += (g.title ? .7 : 0) + Math.ceil(g.items.length / cols)*(g.layout==='lights'?1.1:1.75)*(g.half ? .5 : 1);
    }
    return Math.max(1,Math.ceil(rows));
  }
  set hass(value) {
    const prev = this._hass?.states;
    this._hass = value;
    if (!this.cfg) return;
    this.syncTheme();
    this.refresh(prev);
  }
  get hass() { return this._hass; }
  set editMode(v) {
    this._editing = Boolean(v);
    this.surface?.classList.toggle('edit',this._editing);
    for (const e of this.entries.values()) if(e.slider) e.slider.disabled = this._editing;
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
    this.lang = config.language==='en'?'en':'da';
    this.entries.clear();
    const style = document.createElement('style');
    style.textContent = HP_CSS;
    const surface = this.surface = document.createElement('ha-card');
    surface.style.width = hpNumber(config.width)>0 ? Math.max(120,Number(config.width))+'px' : '100%';
    surface.style.height = hpNumber(config.height)>0 ? Math.max(100,Number(config.height))+'px' : 'auto';
    surface.classList.toggle('edit',!!this._editing);
    const main = document.createElement('main');
    surface.append(main);
    if (config.title) {
      main.innerHTML = `<header><ha-icon icon="mdi:home-variant-outline"></ha-icon><span>${esc(config.title)}</span><span class="count"></span></header>`;
    }
    config.groups.forEach((g,gi)=>{
      if (!g.items.length) return;
      const section = document.createElement('section');
      if (g.half) section.classList.add('half');
      const rows = g.layout==='lights';
      const open = !g.title || !this.closed.has(gi);
      const cols = Math.round(units(g.columns,rows?1:4,1,8));
      section.innerHTML = (g.title ? `<button type="button" class="cap" data-group="${gi}" aria-expanded="${open}">
        <span>${esc(g.title)}</span><span class="count"></span><ha-icon icon="mdi:chevron-down"></ha-icon></button>`:'')+
        `<div class="group" data-cols="${cols}" ${open?'':'hidden'}><div class="items ${rows?'rows':''}"></div></div>`;
      const grid = section.querySelector('.items');
      let minimum = 78;
      g.items.forEach((item,ii)=>{
        const id = gi+':'+ii, light = item.kind==='light';
        const box = document.createElement('div');
        box.className='box';
        box.innerHTML = `<div class="tile ${rows?'row':''}">
          <button type="button" data-item="${id}" class="control">
            <span class="icon" aria-hidden="true"></span>
            <span class="labels"><span class="name"></span><span class="state"></span><span class="extra"></span></span>
          </button>
          ${light?`<input type="range" class="slider" min="1" max="100" step="1" data-light="${id}" hidden>`:''}
          </div>`;
        applyAppearance(box,item);
        const px = key=>parseFloat(box.style.getPropertyValue('--'+key));
        minimum = Math.max(minimum,3*px('name'),3*px('second'),1.4*px('icon'),4*px('pad'));
        const tile = box.querySelector('.tile');
        tile.dataset.kind=item.kind || 'button';
        const entry = {item,button:box.querySelector('button'),slider:box.querySelector('input'),tile,
          name:box.querySelector('.name'),icon:box.querySelector('.icon'),state:box.querySelector('.state'),
          extra:box.querySelector('.extra'),group:g.title, index:gi};
        if(entry.slider) entry.slider.disabled=!!this._editing;
        this.entries.set(id,entry);
        grid.append(box);
      });
      grid.dataset.minimum=minimum;
      main.append(section);
    });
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
  }
  refresh(previous,clock=false) {
    const states = this._hass?.states || {};
    const da = this.lang==='da';
    let changed = !previous;
    for(const e of this.entries.values()) {
      const i=e.item;
      if (clock && i.kind!=='printer') continue;
      if (previous && hpKeys.every(k=>previous[i[k]]===states[i[k]])) continue;
      changed=true;
      const m = e.model = model(i,states,this.lang);
      const name = i.name || states[i.entity]?.attributes?.friendly_name || i.entity || (da?'Knap':'Button');
      e.tile.dataset.tone=m.tone;
      renderIcon(e.icon,m.icon);
      e.name.textContent=name;
      if(!e.dragging) {
        e.state.textContent=m.value;
        e.state.hidden = !m.value;
      }
      e.extra.replaceChildren(...m.lines.map(text=>{
        const line = document.createElement('div');
        line.textContent=text;
        return line;
      }));
      e.extra.hidden = !m.lines.length;
      const prefix=e.group?e.group+' · ':'';
      e.button.setAttribute('aria-label',[prefix+name,m.value,...m.lines].filter(Boolean).join(', '));
      if (i.kind==='light' || i.kind==='camera') e.button.setAttribute('aria-pressed',String(m.on));
      if (e.slider) {
        e.slider.setAttribute('aria-label',prefix+name+(da?' lysstyrke':' brightness'));
        if(!e.dragging) {
          e.slider.hidden = !m.brightness;
          e.slider.value = m.brightness || 1;
          this.progress(e,m.brightness);
        }
      }
    }
    if (!changed) return;
    const all=[...this.entries.values()];
    const byKind=(list,k)=>list.filter(e=>e.item.kind===k);
    const lights = byKind(all,'light');
    const summary = this.shadowRoot.querySelector('header .count');
    if (summary) {
      summary.hidden=!lights.length;
      summary.textContent=new Set(lights.filter(e=>e.model.on).map(e=>e.item.entity)).size+(da?' lys tændt':' lights on');
    }
    this.shadowRoot.querySelectorAll('[data-group]').forEach(b=>{
      const list=all.filter(e=>e.index===Number(b.dataset.group)), ls=byKind(list,'light'), cams=byKind(list,'camera');
      const active=a=>a.filter(e=>e.model.on).length;
      b.querySelector('.count').textContent=ls.length ? active(ls)+(da?' af ':' of ')+ls.length+(da?' tændt':' on')
        : cams.length ? active(cams)+(da?' private':' private')
        : list.length+(da?(list.length===1?' enhed':' enheder'):(list.length===1?' device':' devices'));
    });
  }
  progress(e,n) {
    e.slider.style.setProperty('--progress',n+'%');
    e.slider.setAttribute('aria-valuetext',n+' %');
  }
  async dimmer(slider,commit) {
    const key=slider.dataset?.light,e=this.entries.get(key);
    if (!e || this._editing || this.preview || !this._hass || e.model.disabled) return;
    const pct=Number(slider.value);
    this.progress(e,pct);
    e.state.textContent=pct+' %';
    e.dragging=true;
    clearTimeout(e.revert);
    if (!commit) return;
    e.dragging=false;
    try {
      await this._hass.callService('light','turn_on',{brightness_pct:pct},{entity_id:e.item.entity});
      if (this.entries.get(key)!==e || !this.isConnected) return;
      e.revert=setTimeout(()=>{if(!e.dragging)this.refresh();},2500);
    } catch (error) {
      this.refresh();
      this.error(error);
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
      this.fit(group,group.clientWidth);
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
    if (e.item.icon_tap_action && event.detail) {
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
  error(err) {
    const box=this.surface.querySelector('.error');
    box.textContent=err?.message || String(err);
    box.hidden=false;
    clearTimeout(this.errorTimeout);
    this.errorTimeout=setTimeout(()=>{box.hidden=true;},4500);
  }
}

if (!customElements.get('homepulse-card-editor')) customElements.define('homepulse-card-editor',HomePulseEditor);
if (!customElements.get('homepulse-card')) customElements.define('homepulse-card',HomePulseCard);
window.customCards ??= [];
if (!window.customCards.some(card=>card.type==='homepulse-card')) window.customCards.push({
  type:'homepulse-card',name:'HomePulse',preview:true,
  description:'Lights, controls and sensor readings with a visual editor.'
});
