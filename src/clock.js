const hpClockDefaults = {
  time_zone:'', font:'sans', format:'24h', locale:'auto', show_seconds:true, show_date:true,
  time_size:64, date_size:22, location_size:18, alarm_size:22, alarm_side:'right', alarm_align:'center'
};

const hpClockStyleKeys=['font','time_size','date_size','location_size','time_color','date_color','location_color','alarm_size','alarm_side','alarm_align','alarm_color'];

function hpClockFormat(zone,locale,options) {
  // Only an absent primary time zone should use the browser's own time.
  if (zone !== undefined && (typeof zone !== 'string' || !zone.trim())) return null;
  try {
    return new Intl.DateTimeFormat(locale,{...options,timeZone:zone?.trim()});
  } catch {
    return null;
  }
}

function hpValidZone(zone) {
  return typeof zone === 'string' && !!hpClockFormat(zone,'en-GB');
}

let hpZoneList;
function hpClockZones() {
  if (!hpZoneList) {
    // Intl may list a city's older spelling. Keep common aliases searchable too.
    const additional = ['UTC','Europe/Copenhagen','Europe/London','Europe/Paris','Europe/Kyiv',
      'America/Nuuk','America/New_York','America/Los_Angeles','Asia/Kathmandu','Asia/Kolkata',
      'Asia/Tokyo','Asia/Singapore','Australia/Sydney','Pacific/Auckland','Africa/Cairo'];
    const zones = new Set(Intl.supportedValuesOf?.('timeZone') || []);
    for (const zone of additional) if (!zones.has(zone) && hpValidZone(zone)) zones.add(zone);
    hpZoneList = Object.freeze([...zones].sort());
  }
  return hpZoneList;
}

function hpClockReader(options,language,haZone) {
  const locale = ['da','en'].includes(options?.locale) ? options.locale : language;
  const english = String(locale).startsWith('en');
  const twelve = options?.format === '12h';
  const timeOptions = {hour:'2-digit',minute:'2-digit',hourCycle:twelve?'h12':'h23'};
  if (options?.show_seconds !== false) timeOptions.second='2-digit';
  // Use consistent digits and colon separators across all clock faces.
  const time = zone=>hpClockFormat(zone,twelve?'en-US':'en-GB',timeOptions);
  const optional = zone=>typeof zone==='string' ? zone.trim() || undefined : zone ?? undefined;
  const zone = optional(options?.time_zone) ?? optional(haZone);
  const main = time(zone);
  const date = main && options?.show_date !== false && hpClockFormat(zone,english?'en-GB':'da-DK',{
    weekday:'long',day:'numeric',month:'long',year:'numeric'
  });
  const locations = [];
  if (Array.isArray(options?.locations)) {
    for (const entry of options.locations.slice(0,3)) {
      const id = typeof entry?.time_zone === 'string' && entry.time_zone.trim();
      if (!id) continue;
      const name = typeof entry.name === 'string' && entry.name.trim();
      locations.push({name:name || id.split('/').pop().replaceAll('_',' '),formatter:time(id)});
    }
  }
  // Construct all formatters once per clock, then read the same instant in every zone.
  return (now=Date.now())=>{
    const read = formatter=>formatter ? formatter.format(now).replace(/\s+/g,' ') : '—';
    return {
      time:read(main),
      date:date ? date.format(now).replace(',','') : '',
      locations:locations.map(({name,formatter})=>({name,time:read(formatter)}))
    };
  };
}
