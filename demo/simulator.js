// An isolated stand-in for HA. No websocket, fetch, HA credentials or real service calls.
(() => {
  const $ = selector => document.querySelector(selector);
  class DemoIcon extends HTMLElement {
    static get observedAttributes(){return ['icon'];}
    connectedCallback(){this.paint();}
    attributeChangedCallback(){this.paint();}
    set icon(v){this.setAttribute('icon',v);}
    get icon(){return this.getAttribute('icon');}
    paint(){
      this.setAttribute('aria-hidden','true');
      const path=HP_ICONS[this.icon] || HP_ICONS['mdi:help-circle-outline'];
      this.innerHTML=`<svg viewBox="0 0 24 24" fill="currentColor" width="100%" height="100%"><path d="${path}"/></svg>`;
    }
  }
  customElements.define('ha-icon',DemoIcon);
  const card=$('homepulse-card'), editor=$('homepulse-card-editor');
  // Use the real dialog and its sizing, but never request a dashboard URL offline.
  card.popupContent=path=>{
    const body=document.createElement('div');
    body.style.cssText='display:grid;place-content:center;text-align:center;padding:16px;flex:1;overflow:auto;overflow-wrap:anywhere';
    const text=cfg.language==='en'?'Home Assistant would display this page here':'Home Assistant ville vise denne side her';
    body.textContent=text;
    const url=document.createElement('code');
    url.style.cssText='margin-top:12px;color:var(--blue)';
    url.textContent=path;
    body.append(url);
    return body;
  };
  const base=HP_FIXTURE.config.groups.flatMap(group=>group.items);
  const byKind=(kind)=>base.filter(i=>i.kind===kind);
  const [alarm]=byKind('alarm'), [game]=byKind('game'), [printer]=byKind('printer');
  const [server]=byKind('server'), [front]=byKind('camera');
  const printerPower=printer.hold_action.entity;
  const key='homepulse:'+base[0].entity;
  let cfg=structuredClone(HP_FIXTURE.config), states=structuredClone(HP_FIXTURE.states);
  let mode='run', selected=null, clock, toast, yamlDirty=false;
  const notes = txt=>{
    $('#last').textContent=txt;
    $('#live').textContent=txt;
    clearTimeout(toast);
    toast=setTimeout(()=>$('#live').textContent='',2100);
  };
  const entry=id=>states[id]?.state;
  const label=id=>states[id]?.attributes?.friendly_name || id;
  function set(id,value,attrs={}) {
    if(!id || !Object.hasOwn(states,id))return;
    states={...states,[id]:{...states[id],state:String(value),
      attributes:{...states[id].attributes,...attrs}}};
  }
  function publish() {
    const hass={states,language:cfg.language||'da',themes:{darkMode:matchMedia('(prefers-color-scheme: dark)').matches},callService};
    card.hass=hass;
    editor.hass=hass;
    $('#printer').value=entry(printer.entity)==='on'?entry(printer.secondary_entity):'off';
    $('#detection').value=entry(front.secondary_entity);
    $('#battery input').value=entry(server.entity);
    $('#battery output').textContent=entry(server.entity)+' %';
    const log=entry(byKind('log')[0].entity);
    $('#health').value=log==='unavailable'?'unknown':log==='0'?'ok':'warning';
  }
  function setPrinter(status) {
    set(printer.entity,status==='off'?'off':'on');
    set(printer.secondary_entity,status==='off'?'idle':status);
    set(printer.secondary2_entity,status==='printing'?new Date(Date.now()+84*60000).toISOString():'unknown');
    set(printerPower,({off:0,idle:8.2,printing:98.5,paused:32})[status]);
  }
  function toggle(id,desired) {
    if (!Object.hasOwn(states,id)) throw Error('Enheden findes ikke i demoen.');
    const current=entry(id), domain=id.split('.')[0];
    if(domain==='lock') {set(id,current==='locked'?'unlocked':'locked');return;}
    if(!['light','switch','input_boolean'].includes(domain))throw Error('Denne entitet kan ikke skifte tilstand i demoen.');
    const on=desired ?? current!=='on';
    if(id===printer.entity){setPrinter(on?'idle':'off');return;}
    if(domain==='light' && on && states[id].attributes.supported_color_modes) {
      set(id,'on',{brightness:states[id].attributes.brightness||153});
    } else set(id,on?'on':'off');
    const power=byKind('power').find(i=>i.entity===id);
    if(power)set(power.secondary_entity,on? [208.4,32.8,56.2][byKind('power').indexOf(power)] :0);
  }
  async function callService(domain,service,data={},target={}) {
    const action=domain+'.'+service;
    const dest=target?.entity_id ?? data.entity_id;
    const ids=Array.isArray(dest)?dest:dest?[dest]:[];
    if (action==='media_player.volume_set' && ids.length) {
      for (const id of ids) set(id,entry(id),{volume_level:data.volume_level});
      notes(label(ids[0])+' · '+Math.round(data.volume_level*100)+'%');
    } else if(action===alarm.tap_action.perform_action) {
      const active=entry(alarm.entity)==='on'||entry(alarm.secondary_entity)==='on';
      set(alarm.entity,active?'off':'on'); set(alarm.secondary_entity,'off');
      notes(active?'Alarm slået fra':'Alarm slået til');
    } else if(action===game.tap_action.perform_action) {
      if(!['OFF','ON'].includes(entry(game.entity)))return;
      const start=entry(game.entity)==='OFF';
      set(game.entity,start?'Starting':'Stopping');
      notes(game.name+(start?' starter…':' stopper…'));
      clearTimeout(clock);
      clock=setTimeout(()=>{
        set(game.entity,start?'ON':'OFF');set(game.secondary_entity,start?'2':'0');publish();
        notes(game.name+(start?' · 2 spillere online':' · stoppet'));
      },1700);
    } else if(ids.length && ['toggle','turn_on','turn_off'].includes(service)) {
      for(const id of ids){
        toggle(id,service==='toggle'?undefined:service==='turn_on');
        if(domain==='light' && service==='turn_on') {
          const pct = data.brightness_pct ?? (data.brightness==null?null:100*data.brightness/255);
          if(pct!=null && Number.isFinite(+pct)){
            set(id,+pct>0?'on':'off',{brightness:Math.round(Math.max(0,Math.min(100,+pct))*2.55)});
          }
        }
      }
      notes(label(ids[0])+' · '+(data.brightness_pct!=null ? data.brightness_pct+' %':entry(ids[0])==='on'?'Til':'Fra'));
    } else {
      dialog('Simuleret handling',action+'\n'+JSON.stringify({target,data},null,2));
      notes('Simuleret · '+action);
    }
    publish();
  }
  const modal=$('#modal');
  $('#close').onclick=()=>modal.close();
  function dialog(title,text,actions=[]) {
    $('#dialog-title').textContent=title;
    $('#dialog-txt').textContent=text;
    const choices=$('#choices');
    choices.replaceChildren();
    for(const [name,cb] of actions){
      const b=document.createElement('button');
      b.textContent=name;
      b.onclick=()=>{modal.close();cb();};
      choices.append(b);
    }
    if(!modal.open)modal.showModal();
  }
  card.addEventListener('hp-icon-disabled',()=>notes('Ikontryk er slået fra. Tryk på knappens navn.'));
  card.addEventListener('hp-navigate',e=>{
    e.preventDefault();
    const path=e.detail.path;
    const item=base.find(i=>i.tap_action?.navigation_path===path);
    const status=item ? label(item.entity)+' · '+entry(item.entity)+'\n\n':'';
    dialog(item?.name||'Navigation',status+'Home Assistant ville åbne\n'+path);
    notes('Simuleret navigation · '+path);
  });
  card.addEventListener('hass-more-info',e=>{
    const id=e.detail.entityId;
    if(id===server.tap_action.entity) {
      dialog('Genstart af server','Vælg en simuleret handling. Din server påvirkes ikke.',
        ['Genstart server','Genstart Home Assistant'].map(s=>[s,()=>notes('Simuleret · '+s)]));
      return;
    }
    const value=entry(id), attrs=states[id]?.attributes||{};
    const actions=[];
    const basic=({on:'Til',off:'Fra',locked:'Låst',unlocked:'Ulåst',unavailable:'Utilgængelig'})[value];
    if(['switch','light','input_boolean','lock'].includes(id.split('.')[0]) && value && value!=='unavailable') {
      actions.push([id.startsWith('lock.')?value==='locked'?'Lås op':'Lås døren':value==='on'?'Sluk':'Tænd',
        ()=>{toggle(id);publish();notes(label(id)+' · '+entry(id));}]);
    }
    const detail=(basic||value||'Ukendt')+' '+(attrs.unit_of_measurement||'');
    dialog(label(id),detail+(value==='on'&&attrs.brightness?' · '+Math.round(attrs.brightness/2.55)+' %':'')+'\n\n'+id,actions);
    notes(label(id)+' · '+detail);
  });
  const scene=s=>{
    clearTimeout(clock);
    states=structuredClone(HP_FIXTURE.states);
    if(s!=='home') {
      byKind('light').forEach((l,i)=>{
        const pct=s==='away'?0:([14,25,0,20,0,32,12,0,62,60][i]||0);
        set(l.entity,pct?'on':'off',{brightness:Math.round(pct*2.55)});
      });
      set(byKind('lock')[0].entity,'locked');
      set(alarm.secondary_entity,s==='away'?'on':'off');
      byKind('camera').forEach((c,i)=>set(c.entity,s==='away'||i<4?'off':'on'));
      if(s==='evening') {
        byKind('power').forEach(i=>toggle(i.entity,true));
        setPrinter('printing');set(server.entity,87);
        set(game.entity,'ON');set(game.secondary_entity,3);
      }
    }
    document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scene===s)));
    publish();
  };
  document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>{scene(b.dataset.scene);notes('Situation · '+b.textContent);});
  $('#printer').onchange=e=>{setPrinter(e.target.value);publish();notes('3D-printer · '+e.target.selectedOptions[0].textContent);};
  $('#detection').onchange=e=>{set(front.entity,'off');set(front.secondary_entity,e.target.value);publish();notes('Personregistrering · '+e.target.selectedOptions[0].textContent);};
  $('#battery input').oninput=e=>{set(server.entity,e.target.value);publish();};
  $('#health').onchange=e=>{
    const v=e.target.value;
    const setState=(i,ok,err)=>set(i.entity,v==='ok'?ok:v==='warning'?err:'unavailable');
    setState(byKind('log')[0],'0','3');setState(byKind('backup')[0],'All good','Fejl');
    byKind('ping').forEach(i=>setState(i,'on','off'));publish();notes('Systemstatus · '+e.target.selectedOptions[0].textContent);
  };
  // Keep the selected button visible while editing on a phone.
  const sample=$('#sample').attachShadow({mode:'open'});
  function showSample(){
    const node=card.shadowRoot.querySelector('[data-item="'+selected+'"]');
    $('#sample').hidden=!node || mode!=='edit';
    if(!node || mode!=='edit')return;
    const css=card.shadowRoot.querySelector('style').cloneNode(true);
    const frame=document.createElement('ha-card');
    frame.inert=true;
    frame.classList.toggle('light',card.shadowRoot.querySelector('ha-card').classList.contains('light'));
    frame.style.cssText='max-width:100%;margin:auto;border-radius:11px;width:'+node.closest('.box').offsetWidth+'px';
    const clone=node.closest('.box').cloneNode(true);
    clone.querySelector('.tile').classList.remove('selected');
    clone.querySelector('.control').removeAttribute('data-item');
    clone.querySelector('.slider')?.removeAttribute('data-light');
    clone.querySelector('.slider')?.removeAttribute('data-volume');
    frame.append(clone);
    sample.replaceChildren(css,frame);
  }
  card.addEventListener('hp-select',({detail})=>{
    editor.selectItem(detail.groupIndex,detail.itemIndex);
    if(matchMedia('(max-width:785px)').matches) $('#edit-panel').scrollIntoView({block:'start'});
  });
  editor.addEventListener('hp-editor-select',({detail})=>{
    selected=detail.scope==='item'?detail.groupIndex+':'+detail.itemIndex:null;
    card.highlight(selected);
    showSample();
  });
  const size = new ResizeObserver(()=>{
    const el=card.shadowRoot.querySelector('ha-card');
    const w=el.offsetWidth,h=el.offsetHeight;
    showSample();
    $('#dimensions').textContent=w+' × '+h+' px'+(Number(cfg.width)>w+1?' · tilpasset':'');
  });
  // Use placeholders for HA-hosted files while preserving the original paths in YAML.
  function previewIcon(source,fallback='mdi:image-outline') {
    if (typeof source!=='string') return source;
    if (source.startsWith('/affalddk/img/')) return 'mdi:recycle';
    return /^(?:\/local|\/?(?:config\/)?www)\//i.test(source) ? fallback : source;
  }
  function render(updateEditor=true) {
    const preview=structuredClone(cfg);
    const items=preview.groups.flatMap(g=>g.items);
    for (const owner of [preview,...preview.groups,...items]) {
      for (const key of ['state_colors','thresholds']) {
        const rules=owner.style?.[key];
        if (!Array.isArray(rules)) continue;
        for (const rule of rules) {
          if (rule?.icon_source) rule.icon_source=previewIcon(rule.icon_source);
        }
      }
    }
    for(const item of items) {
      if (item.icon) item.icon=previewIcon(item.icon,({game:'mdi:cube-outline',log:'mdi:file-document-outline'})[item.kind] || '');
    }
    card.setConfig(preview);
    if(updateEditor)editor.setConfig(cfg);
    size.disconnect();size.observe(card.shadowRoot.querySelector('ha-card'));
    card.editMode=mode==='edit';
    card.highlight(selected);
    showSample();
  }
  function save() {
    try { localStorage.setItem(key,JSON.stringify(cfg)); }
    catch { notes('Gem YAML for at bevare ændringerne i denne browser.'); }
  }
  editor.addEventListener('config-changed',e=>{
    cfg=e.detail.config;
    yamlDirty=false;
    render(false);
    save();
  });
  const code=$('#code');
  const serialize=()=>YAML.stringify(cfg,{lineWidth:0});
  function feedback(text,bad=false) {
    $('#feedback').textContent=text;
    $('#feedback').classList.toggle('bad',bad);
  }
  function resetCode(){
    code.value=serialize();yamlDirty=false;feedback('');
  }
  function switchMode(next){
    if(next==='run' && mode!=='run'){
      selected=null;
      editor.resetNavigation();
    }
    mode=next;
    for(const id of ['run','edit','config']){
      $('#'+id).setAttribute('aria-pressed',String(next===id));
      $('#'+id+'-panel').hidden=next!==id;
    }
    card.editMode=next==='edit';
    if(next==='edit') {
      if(card.closed.size){card.closed.clear();render(false);}
      card.highlight(selected);
      showSample();
    }
    if(next==='config' && !yamlDirty)resetCode();
    if(matchMedia('(max-width:785px)').matches) window.scrollTo({top:0});
  }
  for(const id of ['run','edit','config'])$('#'+id).onclick=()=>switchMode(id);
  $('#viewport-mode').onchange=e=>{
    $('#viewport').className=e.target.value;
    document.body.classList.toggle('wide',e.target.value==='wide');
  };
  function validate(config){
    if(config?.type!=='custom:homepulse-card' || !Array.isArray(config.groups))throw Error('Vælg en HomePulse-konfiguration med groups.');
    if(config.groups.length>100 || config.groups.some(g=>!Array.isArray(g?.items) || g.items.length>200 ||
      g.items.some(i=>!i || typeof i!=='object' || Array.isArray(i))))throw Error('Kontrollér grupper og knapper.');
    JSON.stringify(config);
    return config;
  }
  $('#undo').onclick=resetCode;
  code.oninput=()=>{yamlDirty=true;feedback('Teksten er ændret. Vælg Anvend for at opdatere kortet.');};
  $('#apply').onclick=()=>{
    const old=cfg;
    try{
      cfg=validate(YAML.parse(code.value,{maxAliasCount:10,uniqueKeys:true}));
      selected=null;editor.styleScope=editor.panel=null;render();editor.render();save();resetCode();feedback('Kortet er opdateret.');
    }catch(err){
      cfg=old;render();feedback('Kunne ikke indlæse opsætningen. '+err.message,true);
    }
  };
  $('#copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(code.value);feedback('Kopieret.');}
    catch{code.select();feedback('Kopiér den markerede tekst med ⌘C eller Ctrl+C.');}
  };
  $('#read').onclick=()=>$('#import').click();
  $('#import').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    e.target.value='';
    if(file.size>5000000)return feedback('Vælg en fil under 5 MB.',true);
    code.value=await file.text();code.oninput();
  };
  $('#download').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([mode==='config'&&yamlDirty?code.value:serialize()],{type:'text/yaml'}));
    a.download='homepulse.yaml';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
  $('#reset').onclick=()=>dialog('Nulstil demoen?','Ændringer i kortet og demotilstandene bliver erstattet af den oprindelige opsætning.',[
    ['Annuller',()=>{}],['Nulstil',()=>{
      cfg=structuredClone(HP_FIXTURE.config);
      selected=null;editor.styleScope=editor.panel=null;yamlDirty=false;
      card.closed.clear();render();editor.render();scene('home');save();switchMode('run');notes('Demoen er nulstillet.');
    }]
  ]);
  try {
    const saved=localStorage.getItem(key);
    if(saved)cfg=validate(JSON.parse(saved));
  }catch{}
  publish();
  render();
})();
