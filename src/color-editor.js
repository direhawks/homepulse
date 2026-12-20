// The same editor applies to the card, one group or one button. Suggested states
// and unfinished rows are UI only. Only explicit colour choices go into YAML.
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
      } else if (e.target.matches('[data-hex]')) {
        e.preventDefault();
        this.input(e.target,true);
      }
    });
    root.addEventListener('click',e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-add')) return this.add(button.closest('details'));
      const row=button.closest('[data-rule]');
      this.save(row,button.closest('[data-channel]')?.dataset.channel,null);
    });
  }

  setContext({owner,parents,items,states,language}) {
    this.owner=owner;
    this.parents=parents;
    this.t=(da,en)=>language==='en'?en:da;
    this.suggested=hpSuggestedStates(items,states);
    this.shadowRoot.innerHTML='<style>'+HomePulseColorEditor.css+'</style>'+
      this.panel('state_colors')+this.panel('thresholds');
    this.refresh();
  }

  refresh() {
    this.shadowRoot.querySelectorAll('[data-rule]').forEach(row=>this.sync(row));
  }

  key(kind,value) {
    return kind==='thresholds' ? hpNumber(String(value).replace(',','.'))
      : hpStateKey(value) || null;
  }

  rules(scope,kind) {
    const list=scope.style?.[kind];
    return Array.isArray(list) ? list : [];
  }

  label(state) {
    const t=this.t;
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
    const title=numeric?t('Grænseværdier','Thresholds'):t('Tilstandsfarver','State colours');
    const help=numeric
      ? t('Farven gælder fra og med tallet. Vælg f.eks. rød fra 0, gul fra 30 og grøn fra 80.',
          'Each colour starts at its minimum. Try red from 0, yellow from 30 and green from 80.')
      : t('Vælg tekstfarve og ikonfarve hver for sig. Brug den rå HA-værdi til egne tilstande.',
          'Set text and icon separately. Use the raw HA value for custom states.');
    const hint=numeric?t('Fra og med, fx 80','Minimum, e.g. 80'):t('Egen tilstand, fx standby','Custom state, e.g. standby');
    return `<details data-kind="${kind}">
      <summary>${title}</summary><p>${help}</p>
      <div class="add"><input data-new aria-label="${hint}" placeholder="${hint}" ${numeric?'inputmode="decimal"':''}>
        <button type="button" data-add>+ ${t('Tilføj','Add')}</button></div>
      <div role="status"></div>
      <div class="rows">${rows.map(value=>this.row(kind,value)).join('')}</div>
    </details>`;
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
    return `<div data-rule="${esc(value)}">
      <div class="name"><b>${name}</b>
      ${!numeric && this.label(value)!==value?`<code>${esc(value)}</code>`:''}
      <button type="button" data-remove aria-label="${t('Fjern','Remove')} ${name}">${t('Fjern','Remove')}</button></div>
      <div class="channels">${field('text',t('Tekst','Text'))}${field('icon',t('Ikon','Icon'))}</div>
    </div>`;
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
    row.querySelector('[data-hex]').focus();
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
    const effective=hpResolveColors([...this.parents,this.owner],field==='state'?key:'',field==='min'?key:null);
    row.querySelector('[data-remove]').hidden=fixed;
    for (const cell of row.querySelectorAll('[data-channel]')) {
      const channel=cell.dataset.channel, hex=cell.querySelector('[data-hex]');
      const picker=cell.querySelector('[type=color]');
      const local=rule?.[channel];
      const color=effective[channel];
      cell.querySelector('button').disabled=local==null;
      picker.value=color || '#88bbff';
      cell.classList.toggle('empty',!color);
      hex.placeholder=local?'Auto':color || 'Auto';
      if (hex!==active) {
        hex.value=local || '';
        hex.setCustomValidity('');
      }
    }
  }

  input(input,final=false) {
    const row=input.closest('[data-rule]');
    if (!row) return;
    const channel=input.closest('[data-channel]').dataset.channel;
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
    const {kind,key,field,rule,rules,fixed}=this.info(row);
    const entry=rule || {[field]:key};
    if (!channel) { delete entry.icon; delete entry.text; }
    else if (value) entry[channel]=value;
    else delete entry[channel];
    const remove=!entry.text && !entry.icon;
    if (remove) {
      if (rule) rules.splice(rules.indexOf(rule),1);
      if (!rules.length && this.owner.style) {
        delete this.owner.style[kind];
        if (!Object.keys(this.owner.style).length) delete this.owner.style;
      }
    } else if (!rule) {
      rules.push(entry);
      (this.owner.style??={})[kind]=rules;
    }
    const rows=row.parentElement;
    if (remove && !fixed) row.remove();
    else this.sync(row,active);
    // A lower threshold can supply one channel for several higher cut-offs.
    if (kind==='thresholds') {
      for (const other of rows.children) if (Number(other.dataset.rule)>key) this.sync(other);
    }
    this.dispatchEvent(new Event('hp-colors-changed',{bubbles:true,composed:true}));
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
    button:hover:not(:disabled){background:var(--chosen)}
    button:disabled{color:var(--sub);opacity:.5;cursor:default}
    input:invalid,[role=status]{color:var(--danger)}
    input::placeholder{color:var(--sub);opacity:.9}
    .add,.channels{display:grid;grid-template-columns:1fr auto;gap:8px}
    .channels{grid-template-columns:repeat(2,minmax(0,1fr))}
    [data-rule]{padding:10px 0;border-bottom:1px solid var(--edge)}
    [data-rule]:last-child{border:0}
    .name{display:flex;align-items:center;gap:8px;min-height:28px;overflow-wrap:anywhere}
    code,span{color:var(--sub);font-size:12px}
    [data-remove]{margin-left:auto;background:none;border:none;padding:2px 6px;min-height:28px}
    .field{display:grid;grid-template-columns:28px 1fr 30px;align-items:center;margin-top:3px;
      background:var(--field);border:1px solid var(--edge);border-radius:8px;padding:0 2px}
    .field:has(button:enabled){border-color:var(--link)}
    .field:has(input:focus-visible){outline:2px solid var(--link);outline-offset:1px}
    .field input:focus-visible{outline:none}
    .field button{border:0;padding:0;font-size:17px}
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
