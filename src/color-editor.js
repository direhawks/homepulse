// The same editor applies to the card, one group or one button. Suggested states
// and unfinished rows are UI only. Only explicit choices go into YAML.
class HomePulseColorEditor extends HTMLElement {
  constructor() {
    super();
    const root=this.attachShadow({mode:'open'});
    root.addEventListener('input',e=>this.input(e.target));
    root.addEventListener('change',e=>this.input(e.target,true));
    root.addEventListener('keydown',e=>{
      if (e.key!=='Enter') return;
      if (e.target.matches('[data-new]')) {
        e.preventDefault();
        this.add(e.target.closest('details'));
      } else if (e.target.matches('[data-icon-source],[data-label]')) {
        // Commit through the native change event, including its new baseline for clearing.
        e.preventDefault();
        e.target.blur();
      } else if (e.target.matches('[data-hex],[type=number]')) {
        e.preventDefault();
        this.input(e.target,true);
      }
    });
    root.addEventListener('click',e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if (button.dataset.source) return this.selectSource(button.dataset.source);
      if (button.hasAttribute('data-add')) return this.add(button.closest('details'));
      const row=button.closest('[data-rule]');
      if (button.hasAttribute('data-pick')) return this.palette(row);
      if (button.hasAttribute('data-upload')) return row.querySelector('[type=file]').click();
      if (button.dataset.icon) {
        this.palette(row);
        this.save(row,'icon_source',button.dataset.icon);
        return row.querySelector('[data-pick]').focus({preventScroll:true});
      }
      if (button.hasAttribute('data-reset-icon')) return this.save(row,'icon_source',null);
      if (button.hasAttribute('data-reset-label')) return this.save(row,'label',null);
      if (button.hasAttribute('data-remove')) return this.save(row,null,null);
      const channel=button.closest('[data-channel]')?.dataset.channel;
      if (channel) this.save(row,channel,null);
    });
  }

  setContext({owner,parents,items,states,language,iconSize,hasVolume}) {
    this.owner=owner;
    this.parents=parents;
    this.iconSize=iconSize;
    this.hasVolume=hasVolume;
    this.volumeOnly=items.length>0 && items.every(i=>i.kind==='volume');
    this.language=language;
    this.t=(da,en)=>language==='en'?en:da;
    this.items=items;
    this.states=states;
    const t=this.t;
    if (owner.kind==='theme') {
      this.shadowRoot.innerHTML=`<style>${HomePulseColorEditor.css}</style>
        <p>${t('Vælg et ikon for Til, når et tema er aktivt, og et for Fra, når du vælger Original. Dine valg har forrang for temaets ikoner.',
          'Choose an On icon for an active theme and an Off icon for Original. Your choices take priority over theme icons.')}</p>
        ${['on','off'].map(state=>`<div data-rule="${state}">
          <div class="name"><b>${this.label(state)}</b><code>${state}</code></div>
          ${this.iconFields(this.label(state))}
        </div>`).join('')}`;
      this.shadowRoot.querySelectorAll('[data-rule]').forEach(row=>this.syncThemeIcon(row));
      return;
    }
    this.shadowRoot.innerHTML=`<style>${HomePulseColorEditor.css}</style>
      <div class="sources" role="group" aria-label="${t('Vælg entitet','Choose entity')}">
        <button type="button" data-source="primary">${t('Primær','Primary')}</button>
        <button type="button" data-source="secondary">${t('Sekundær 1','Secondary 1')}</button>
        <button type="button" data-source="secondary2">${t('Sekundær 2','Secondary 2')}</button>
      </div>
      <div class="panels"></div>`;
    this.selectSource('primary');
  }

  selectSource(source) {
    const root=this.shadowRoot;
    if (root.querySelector('[aria-pressed=true][data-source]')?.dataset.source===source) return;
    for (const button of root.querySelectorAll('[data-source]')) {
      button.setAttribute('aria-pressed',String(button.dataset.source===source));
    }
    this.source=source;
    this.rulePrefix=source==='primary' ? '' : source+'_';
    this.suggested=hpSuggestedStates(this.items,this.states,source);
    const item=this.parents.length===2 ? this.items[0] : null;
    const entity=item?.[this.rulePrefix+'entity'];
    const name=item?.[this.rulePrefix+'name'] || this.states[entity]?.attributes?.friendly_name;
    const title=entity ? `<p class="entity">${name ? esc(name)+' · ' : ''}${esc(entity)}</p>` : '';
    root.querySelector('.panels').innerHTML=title+this.panel('state_colors')+this.panel('thresholds');
    root.querySelectorAll('[data-rule]').forEach(row=>this.sync(row));
  }

  key(kind,value) {
    return kind==='thresholds' ? hpNumber(String(value).replace(',','.'))
      : hpStateKey(value) || null;
  }

  rules(scope,kind) {
    const list=scope.style?.[this.rulePrefix+kind];
    return Array.isArray(list) ? list : [];
  }

  label(state) {
    const t=this.t;
    if (!this.rulePrefix && this.hasVolume && (this.volumeOnly || ['playing','buffering','standby'].includes(state))) {
      return hpMediaState(state,this.language);
    }
    const labels={
      on:t('Til','On'),off:t('Fra','Off'),starting:t('Starter','Starting'),stopping:t('Stopper','Stopping'),
      unavailable:t('Utilgængelig','Unavailable'),unknown:t('Ukendt','Unknown'),
      locked:t('Låst','Locked'),unlocked:t('Ulåst','Unlocked'),jammed:t('Blokeret','Jammed'),
      locking:t('Låser','Locking'),unlocking:t('Låser op','Unlocking'),
      private:t('Privat','Private'),active:t('Aktiv','Active'),detection_off:t('Personfilter fra','Detection off'),
      idle:t('Klar','Ready'),printing:t('Printer','Printing'),paused:t('På pause','Paused'),
      ok:'OK',error:t('Fejl','Error')
    };
    return Object.hasOwn(labels,state) ? labels[state] : state;
  }

  panel(kind) {
    const t=this.t, numeric=kind==='thresholds', key=numeric?'min':'state';
    const keys=new Set(numeric?[]:this.suggested);
    for(const scope of [...this.parents,this.owner]) {
      for(const rule of this.rules(scope,kind)) {
        const value=this.key(kind,rule?.[key]);
        if (value!==null) keys.add(value);
      }
    }
    const rows=[...keys];
    if (numeric) rows.sort((a,b)=>a-b);
    const title=numeric?t('Grænseværdier','Thresholds'):t('Tilstande','States');
    const help=this.rulePrefix ? (numeric
      ? t('Farven følger den højeste grænse, som målingen når eller overstiger.',
          'The highest minimum reached by this reading sets its colour.')
      : t('Vælg farve efter entitetens tilstand i HA, fx on eller off.',
          'Choose a colour for the raw HA state of this entity, e.g. on or off.'))
      : numeric
      ? t('Hvert felt følger den højeste opfyldte grænse. Brug {value} til at vise målingen i teksten.',
          'The highest matching minimum wins for each field. Include {value} to show the reading.')
      : t('Brug HA-værdien til egne tilstande. Skriv {value} i visningsteksten for at beholde den oprindelige værdi.',
          'Use the raw HA value for custom states. Include {value} in the display text to keep the original reading.');
    const volumeHint=numeric && !this.rulePrefix && this.hasVolume
      ? t(' Lydstyrke måles i procent fra 0 til 100.', ' Volume is measured from 0 to 100%.') : '';
    const backgroundHint=this.rulePrefix ? '' :
      t(' Vælg Baggrund og nulstil Ikonfarve for at bevare billedets egne farver.',
        ' Choose Background and reset Icon colour to keep the original image colours.');
    const hint=numeric?t('Fra og med, fx 80','Minimum, e.g. 80'):t('Egen tilstand, fx standby','Custom state, e.g. standby');
    return `<details data-kind="${kind}">
      <summary>${title}</summary><p>${help}${volumeHint}${backgroundHint}</p>
      <div class="add"><input data-new aria-label="${hint}" placeholder="${hint}" ${numeric?'inputmode="decimal"':''}>
        <button type="button" data-add>+ ${t('Tilføj','Add')}</button></div>
      <div role="status"></div>
      <div class="rows">${rows.map(value=>this.row(kind,value)).join('')}</div>
    </details>`;
  }

  iconFields(name) {
    const t=this.t;
    return `<div class="source">
        <button type="button" data-pick aria-expanded="false" aria-label="${name} · ${t('Vælg ikon','Choose icon')}">
          <span class="preview" aria-hidden="true"></span>${t('Ikon','Icon')}</button>
        <input data-icon-source title="${hpIconPathHelp(t)}" aria-label="${name} · ${t('Ikon eller lokal sti','Icon or local path')}" spellcheck="false" autocomplete="off">
        <button type="button" data-upload title="${hpIconHelp(t)}" aria-label="${name} · ${t('Upload billede','Upload image')}">${t('Billede','Image')}</button>
        <input hidden type="file" accept="${hpIconAccept}">
        <button type="button" data-reset-icon aria-label="${t('Nulstil ikon','Reset icon')} · ${name}" title="${t('Nulstil ikon','Reset icon')}">↺</button>
      </div>
      <div data-error aria-live="polite"></div>`;
  }

  row(kind,value) {
    const t=this.t, numeric=kind==='thresholds';
    const name=esc(numeric?'≥ '+String(value).replace('.',t(',','.')):this.label(value));
    const field=(channel,label)=>`<div data-channel="${channel}">
      <span>${label}</span>
      <div class="field">
        <label><input type="color" aria-label="${name} · ${label}"></label>
        <input data-hex aria-label="${name} · ${label} HEX" spellcheck="false" autocomplete="off">
        <button type="button" aria-label="${t('Nulstil','Reset')} ${name} · ${label}" title="${t('Nulstil','Reset')}">↺</button>
      </div>
    </div>`;
    const header=`<div class="name"><b>${name}</b>
      ${!numeric && this.label(value)!==value?`<code>${esc(value)}</code>`:''}
      <button type="button" data-remove aria-label="${t('Fjern','Remove')} ${name}">${t('Fjern','Remove')}</button></div>`;
    const text=field('text',t('Tekstfarve','Text colour'));
    if (this.rulePrefix) return `<div data-rule="${esc(value)}">${header}${text}</div>`;
    const opacity=t('Opacitet (%)','Opacity (%)');
    return `<div data-rule="${esc(value)}">${header}
      <div class="caption">
        <label><span>${t('Visningstekst','Display text')}</span>
          <input data-label aria-label="${name} · ${t('Visningstekst','Display text')}" autocomplete="off"></label>
        <button type="button" data-reset-label aria-label="${t('Nulstil tekst','Reset text')} · ${name}" title="${t('Nulstil tekst','Reset text')}">↺</button>
      </div>
      ${this.iconFields(name)}
      <div class="channels">
        ${text}${field('icon',t('Ikonfarve','Icon colour'))}
        ${field('background',t('Baggrund','Background'))}
        <div data-channel="background_opacity">
          <span>${opacity}</span>
          <div class="field opacity">
            <input type="range" min="0" max="100" aria-label="${name} · ${opacity}">
            <input type="number" min="0" max="100" aria-label="${name} · ${opacity}">
            <button type="button" aria-label="${t('Nulstil','Reset')} ${name} · ${opacity}" title="${t('Nulstil','Reset')}">↺</button>
          </div>
        </div>
      </div>
      ${this.hasVolume ? field('fill',t('Lydstyrkeskyder','Volume slider')) : ''}
    </div>`;
  }

  palette(row) {
    const open=this.shadowRoot.querySelector('.palette');
    if (open) {
      const previous=open.closest('[data-rule]');
      previous.querySelector('[data-pick]').setAttribute('aria-expanded','false');
      open.remove();
      if (row===previous) return;
    }
    const palette=document.createElement('div');
    palette.className='palette';
    palette.innerHTML=hpIconPalette(row.querySelector('.preview')._source);
    row.querySelector('[data-pick]').setAttribute('aria-expanded','true');
    row.querySelector('.source').after(palette);
  }

  async upload(row,input) {
    const file=input.files[0];
    if (!file) return;
    input.value='';
    const request=row.upload=Symbol();
    try {
      const image=await hpReadIcon(file,this.t,this.iconSize);
      if (row.isConnected && row.upload===request) this.save(row,'icon_source',image);
    } catch (error) {
      if (row.isConnected && row.upload===request) row.querySelector('[data-error]').textContent=error.message;
    }
  }

  add(panel) {
    const source=panel.querySelector('[data-new]'), kind=panel.dataset.kind;
    const key=this.key(kind,source.value);
    const status=panel.querySelector('[role=status]');
    if (key===null) {
      status.textContent=kind==='thresholds'?this.t('Indtast et tal.','Enter a number.'):this.t('Indtast en tilstand.','Enter a state.');
      source.focus();
      return;
    }
    const rows=panel.querySelector('.rows');
    let row=[...rows.children].find(r=>r.dataset.rule===String(key));
    if (!row) {
      if (kind==='thresholds') {
        const next=[...rows.children].find(r=>Number(r.dataset.rule)>key);
        if (next) next.insertAdjacentHTML('beforebegin',this.row(kind,key));
        else rows.insertAdjacentHTML('beforeend',this.row(kind,key));
        row=next?next.previousElementSibling:rows.lastElementChild;
      } else {
        rows.insertAdjacentHTML('afterbegin',this.row(kind,key));
        row=rows.firstElementChild;
      }
      this.sync(row);
    }
    status.textContent='';
    source.value='';
    row.querySelector('[data-label],[data-hex]').focus();
  }

  info(row) {
    const kind=row.closest('details').dataset.kind;
    const field=kind==='thresholds'?'min':'state';
    const key=this.key(kind,row.dataset.rule);
    const matches=rule=>this.key(kind,rule?.[field])===key;
    const rules=this.rules(this.owner,kind);
    const rule=rules.find(matches);
    const fixed=(field==='state' && this.suggested.includes(key)) ||
      this.parents.some(scope=>this.rules(scope,kind).some(matches));
    return {kind,field,key,rule,rules,fixed};
  }

  sync(row,active) {
    const {field,key,rule,fixed}=this.info(row);
    const owners=[...this.parents,this.owner];
    const state=field==='state' ? key : '', number=field==='min' ? key : null;
    const effective=this.rulePrefix
      ? {text:hpSecondaryColor(owners,this.source,state,number) || hpResolveRules(owners,'',null).text}
      : hpResolveRules(owners,state,number);
    row.querySelector('[data-remove]').hidden=fixed;
    if (!this.rulePrefix) this.syncPrimary(row,active,rule,effective);
    for (const cell of row.querySelectorAll('[data-channel]')) {
      const channel=cell.dataset.channel;
      const local=rule?.[channel];
      cell.querySelector('button').disabled=local==null;
      if (channel==='background_opacity') {
        const opacity=effective[channel] ?? 100;
        for (const input of cell.querySelectorAll('input')) if (input!==active) input.value=opacity;
        continue;
      }
      const hex=cell.querySelector('[data-hex]'), picker=cell.querySelector('[type=color]');
      const color=effective[channel];
      picker.value=color || '#88bbff';
      cell.classList.toggle('empty',!color);
      hex.placeholder=local?'Auto':color || 'Auto';
      if (hex!==active) {
        hex.value=local || '';
        hex.setCustomValidity('');
      }
    }
  }

  syncPrimary(row,active,rule,effective) {
    const label=row.querySelector('[data-label]');
    if (active!==label) label.value=typeof rule?.label==='string' ? rule.label : '';
    label.placeholder=rule?.label ? 'Auto' : effective.label || 'Auto';
    row.querySelector('[data-reset-label]').disabled=rule?.label==null;
    this.syncIcon(row,rule?.icon_source,effective.icon_source,effective.icon);
  }

  syncThemeIcon(row) {
    const state=row.dataset.rule;
    const local=this.owner['theme_icon_'+state];
    const rule=hpResolveRules([...this.parents,this.owner],state,null);
    this.syncIcon(row,local,local || rule.icon_source || this.owner.icon || 'mdi:palette-outline');
  }

  syncIcon(row,local,icon,tint) {
    const source=row.querySelector('[data-icon-source]');
    const type=hpIconType(icon);
    const preview=row.querySelector('.preview');
    renderIcon(preview,type==='local' && location.protocol==='file:' ? 'mdi:image-outline' : icon || 'mdi:plus');
    preview.style.color=tint || '';
    source.placeholder=type==='image' ? this.t('Eget billede','Custom image') : (!local && icon) || 'mdi:… /local/…';
    if (!row.querySelector('[data-error]').textContent) {
      source.value=local && type!=='image' && hpIconType(local) ? local : '';
    }
    row.querySelector('[data-reset-icon]').disabled=local==null;
  }

  input(input,final=false) {
    const row=input.closest('[data-rule]');
    if (!row) return;
    if (input.hasAttribute('data-label')) {
      return this.save(row,'label',input.value.trim(),final ? null : input);
    }
    if (input.type==='file') {
      if (final) this.upload(row,input);
      return;
    }
    if (input.hasAttribute('data-icon-source')) {
      row.upload=null;
      const error=row.querySelector('[data-error]');
      error.textContent='';
      if (!final) return;
      const value=input.value.trim();
      if (value && !hpIconType(value)) {
        error.textContent=hpIconPathHelp(this.t);
        return;
      }
      if (this.owner.kind==='theme' || value || this.info(row).rule?.icon_source) this.save(row,'icon_source',value);
      return;
    }
    const channel=input.closest('[data-channel]').dataset.channel;
    if (channel==='background_opacity') {
      if (input.value==='') {
        if (final) this.save(row,channel,null);
        return;
      }
      if (!final && !input.validity.valid) return;
      const opacity=Math.max(0,Math.min(100,Math.round(input.valueAsNumber)));
      return this.save(row,channel,opacity,final ? null : input);
    }
    const value=input.value.trim().replace(/^#/,'');
    if (!value) {
      if(final) this.save(row,channel,null);
      return;
    }
    const valid=/^[a-f\d]{6}$/i.test(value);
    input.setCustomValidity(valid?'':this.t('Brug seks hexadecimale cifre, fx #22AA88.','Use six hex digits, e.g. #22AA88.'));
    if (!valid) {
      if (final) input.reportValidity();
      return;
    }
    this.save(row,channel,'#'+value.toLowerCase(),final?null:input);
  }

  save(row,channel,value,active) {
    if (!this.rulePrefix && (!channel || channel==='icon_source')) {
      row.upload=null;
      row.querySelector('[data-error]').textContent='';
    }
    if (this.owner.kind==='theme') {
      // Keep the selector's own indicators independent of saved ThemePulse profiles.
      const key='theme_icon_'+row.dataset.rule;
      if (value) this.owner[key]=value;
      else delete this.owner[key];
      this.syncThemeIcon(row);
    } else this.saveRule(row,channel,value,active);
    this.dispatchEvent(new Event('hp-colors-changed',{bubbles:true,composed:true}));
  }

  saveRule(row,channel,value,active) {
    const {kind,key,field,rule,rules,fixed}=this.info(row);
    const entry=rule || {[field]:key};
    if (!channel) { for (const key of hpRuleKeys) delete entry[key]; }
    else if (value!=null && value!=='') entry[channel]=value;
    else delete entry[channel];
    const remove=!hpRuleKeys.some(key=>entry[key]!=null && entry[key]!=='');
    if (remove) {
      if (rule) rules.splice(rules.indexOf(rule),1);
      if (!rules.length && this.owner.style) {
        delete this.owner.style[this.rulePrefix+kind];
        if (!Object.keys(this.owner.style).length) delete this.owner.style;
      }
    } else if (!rule) {
      rules.push(entry);
      (this.owner.style??={})[this.rulePrefix+kind]=rules;
    }
    const rows=row.parentElement;
    // Clearing the last field may be the blur before clicking the icon picker.
    // Drop empty YAML entries but keep the draft until explicitly removed.
    if (remove && !fixed && !channel) row.remove();
    else this.sync(row,active);
    // A lower threshold can supply one channel for several higher cut-offs.
    if (kind==='thresholds') {
      for (const other of rows.children) if (Number(other.dataset.rule)>key) this.sync(other);
    }
  }

  static css=`
    :host{display:block;min-width:0;container:colors / inline-size}
    *{box-sizing:border-box;min-width:0}
    [hidden]{display:none!important}
    details{border-top:1px solid var(--edge)}
    summary{font-weight:650;cursor:pointer;padding:12px 0}
    summary::marker{color:var(--link)}
    p{margin:0 0 10px;color:var(--sub);font-size:12px}
    input,button{color:var(--fg);background:var(--field);border:1px solid var(--edge);border-radius:8px;
      padding:7px;min-height:36px;font:inherit;font-size:12px}
    button{color:var(--link);font-weight:600;cursor:pointer}
    :focus-visible{outline:2px solid var(--link);outline-offset:1px}
    .sources{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:12px}
    .sources button{padding:5px 2px;overflow-wrap:anywhere;color:var(--sub)}
    .sources [aria-pressed=true]{color:var(--link);background:var(--chosen);border-color:var(--link)}
    .entity{overflow-wrap:anywhere}
    button:hover:not(:disabled){background:var(--chosen)}
    button:disabled{color:var(--sub);opacity:.5;cursor:default}
    input:invalid,[role=status],[data-error]{color:var(--danger);font-size:12px}
    input::placeholder{color:var(--sub);opacity:.9}
    .add,.channels{display:grid;grid-template-columns:1fr auto;gap:8px}
    .channels{grid-template-columns:repeat(2,minmax(0,1fr))}
    [data-rule]{padding:10px 0;border-bottom:1px solid var(--edge)}
    [data-rule]:last-child{border:0}
    .name{display:flex;align-items:center;gap:8px;min-height:28px;overflow-wrap:anywhere}
    code,span{color:var(--sub);font-size:12px}
    [data-remove]{margin-left:auto;background:none;border:none;padding:2px 6px;min-height:28px}
    .caption{display:grid;grid-template-columns:1fr 30px;gap:4px;margin:4px 0}
    .caption label{grid-template-columns:auto minmax(0,1fr);gap:8px;justify-items:stretch}
    .caption:has(button:enabled) input{border-color:var(--link)}
    .source{display:grid;grid-template-columns:auto minmax(0,1fr) auto 30px;gap:4px;margin:4px 0 7px}
    .source button{display:flex;align-items:center;justify-content:center;gap:5px;padding:4px}
    [data-pick][aria-expanded=true],.palette [aria-pressed=true]{background:var(--chosen);border-color:var(--link)}
    [data-reset-icon],[data-reset-label]{font-size:17px;border:none;background:none;padding:0}
    .preview{display:grid;place-items:center;color:inherit}
    ha-icon,.preview img{display:block;width:20px;height:20px;--mdc-icon-size:20px;object-fit:contain}
    .palette{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:4px;margin-bottom:8px}
    .palette button{display:grid;place-items:center;padding:3px}
    .source:has([data-reset-icon]:enabled) [data-icon-source]{border-color:var(--link)}
    .field{display:grid;grid-template-columns:28px 1fr 30px;align-items:center;margin-top:3px;
      background:var(--field);border:1px solid var(--edge);border-radius:8px;padding:0 2px}
    .field:has(button:enabled){border-color:var(--link)}
    .field:has(input:focus-visible){outline:2px solid var(--link);outline-offset:1px}
    .field input:focus-visible{outline:none}
    .field button{border:0;padding:0;font-size:17px}
    .field.opacity{grid-template-columns:1fr 44px 30px}
    .opacity input{width:100%;margin:0;padding:2px;border:0;accent-color:var(--link)}
    .opacity [type=range]{cursor:pointer}
    label{display:grid;place-items:center;position:relative}
    [type=color]{padding:0;cursor:pointer;width:100%;border:0}
    [type=color]::-webkit-color-swatch{border:0;border-radius:5px}
    [type=color]::-moz-color-swatch{border:0;border-radius:5px}
    .empty [type=color]{opacity:0}
    .empty label::after{content:'+';position:absolute;pointer-events:none;display:grid;place-items:center;
      inset:5px 1px;border-radius:6px;background:var(--field);border:1px dashed var(--sub);color:var(--sub)}
    [data-hex]{font-family:ui-monospace,monospace;width:100%;border:0;padding:2px}
    @container colors (max-width:290px){.channels{grid-template-columns:1fr}}
    @media(pointer:coarse){input,button{min-height:42px}}
  `;
}
