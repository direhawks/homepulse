// The seven-segment face is drawn locally, so it works without a web font.
function hpDigitalFace(parent, text) {
  const segments = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
  const paths = ['M3 1H11','M13 3V11','M13 15V23','M3 25H11','M1 15V23','M1 3V11','M3 13H11'];
  const digits=[];
  let suffix;
  const face=document.createElement('span');
  face.className='clock-digital';
  face.setAttribute('aria-hidden','true');
  for (const [index,char] of [...text].entries()) {
    if (char===' ') {
      suffix=document.createElement('span');
      face.append(suffix);
      break;
    }
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const colon=char===':';
    svg.setAttribute('viewBox',colon?'0 0 4 26':'0 0 14 26');
    const path=document.createElementNS(svg.namespaceURI,'path');
    if (colon) path.setAttribute('d','M2 8v.4 M2 18v.4');
    else digits.push({index,path});
    svg.append(path);
    face.append(svg);
  }
  parent.append(face);
  return value=>{
    if (suffix) suffix.textContent=value.slice(-2);
    for (const {index,path} of digits) {
      const parts=segments[value[index]];
      path.setAttribute('d',paths.filter((_,i)=>parts.includes('abcdefg'[i])).join(''));
    }
  };
}

function hpClockView({item,button},language) {
  const options={...hpClockDefaults,...item.clock};
  button.dataset.font=options.font;
  for (const key of ['time','date','location']) {
    const size=key+'_size', color=options[key+'_color'];
    const px=units(options[size],hpClockDefaults[size],...(key==='time'?[12,256]:hpTextRange));
    button.style.setProperty('--'+key+'-size',px+'px');
    if (hpValidColor(color)) button.style.setProperty('--'+key+'-color',color);
  }
  const line=className=>{
    const span=document.createElement('span');
    span.className=className;
    button.append(span);
    return span;
  };
  if (item.name) line(item.show_name===false?'clock-hidden':'name').textContent=item.name;
  const face=line('clock-face');
  const time=document.createElement('span');
  time.className='clock-time';
  time.setAttribute('aria-live','off');
  face.append(time);
  const date=line('clock-date');
  let alarm;
  function indicate(states){
    const show=options.show_alarm!==false && states?.['binary_sensor.wakepulse_alarm']?.state==='on';
    if(show===!!alarm)return;
    face.classList.toggle('wake-anchor',show);
    if(!show){
      alarm.remove();
      alarm=null;
      return;
    }
    alarm=document.createElement('ha-icon');
    alarm.icon='mdi:alarm';
    alarm.className='wake-icon';
    alarm.setAttribute('aria-label',language==='da'?'Alarm aktiv':'Alarm active');
    alarm.setAttribute('role','img');
    if(options.alarm_side==='left') alarm.classList.add('wake-left');
    if(options.alarm_align==='top'||options.alarm_align==='bottom') alarm.classList.add('wake-'+options.alarm_align);
    if(hpValidColor(options.alarm_color)) alarm.style.color=options.alarm_color;
    if(item.clock?.alarm_size!=null) {
      const px=units(options.alarm_size,22,10,48);
      face.style.setProperty('--wake-size','min('+px+'px,12cqi,1em)');
      face.classList.add('wake-sized');
    }
    face.append(alarm);
  }
  const locations=[];
  const interval=options.show_seconds===false?60000:1000;
  let zone,read,previous,draw;
  return {interval,indicate,update(now,haZone) {
    const tick=Math.floor(now/interval);
    if (!read || zone!==haZone) {
      zone=haZone;
      read=hpClockReader(options,language,zone);
    } else if (previous===tick) return;
    previous=tick;
    const value=read(now);
    if (time.textContent!==value.time) {
      time.textContent=value.time;
      // Cap long times on narrow tiles while respecting the selected pixel size.
      face.style.setProperty('--fit',Math.floor(153/value.time.length)+'cqi');
      if (options.font==='digital' && value.time!=='—') {
        draw ??= hpDigitalFace(face,value.time);
        draw(value.time);
      } else if (draw) {
        face.querySelector('.clock-digital')?.remove();
        draw=null;
      }
    }
    if (date.textContent!==value.date) date.textContent=value.date;
    date.hidden=!value.date;
    value.locations.forEach((place,i)=>{
      const row=locations[i] ??= line('clock-location');
      const label=place.time+' '+place.name;
      if (row.textContent!==label) row.textContent=label;
    });
  }};
}
