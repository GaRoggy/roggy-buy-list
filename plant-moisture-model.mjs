export const WINDOW_MS = 96 * 60 * 60 * 1000;
export const SAMPLE_MS = 10 * 60 * 1000;
export const GAP_MS = 2 * SAMPLE_MS;
export const STALE_MS = 2 * 60 * 60 * 1000;
const BATTERY_TYPE = /^(?:1|2|3|4) (?:AA|AAA|CR2032|CR2450)$/;
const TIME_FORMAT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
const time = value => typeof value === 'string' && TIME_FORMAT.test(value) ? Date.parse(value) : NaN;
const percent = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;

function reading(input, key, from, now) {
  const at = time(input?.at), value = percent(input?.[key]);
  if (input?.quality && input.quality !== 'valid') return null;
  return Number.isFinite(at) && at >= from && at <= now && value !== null ? {at, value} : null;
}

export function moistureView(raw, now = Date.now()) {
  if (!raw || !/^[a-z][a-z0-9_-]{0,63}$/.test(raw.id || '') || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const left = now - WINDOW_MS, placed = time(raw.placementAt);
  const start = Number.isFinite(placed) && placed <= now ? Math.max(left, placed) : Infinity;
  const samples = Array.isArray(raw.samples) ? raw.samples.slice(-3000) : [];
  const points = new Map();
  for (const sample of [...samples, raw.current]) {
    const point = reading(sample, 'moisture', start, now);
    if (point) points.set(point.at, point);
    else if (sample?.moisture === null) {
      const at = time(sample.at);
      if (Number.isFinite(at) && at >= start && at <= now) points.set(at,{at,value:null});
    }
  }
  const timeline = [...points.values()].sort((a, b) => a.at - b.at);
  const moved = new Set();
  for(const event of Array.isArray(raw.events) ? raw.events.slice(-128) : []){
    const at = time(event?.at);
    if(event?.kind==='sensor_moved' && Number.isFinite(at) && at>=start && at<=now) moved.add(at);
  }
  const moveEvents = [...moved].sort((a,b)=>a-b);
  const segments = [];
  let broken = false, moveIndex = 0;
  for (const point of timeline) {
    while(moveIndex<moveEvents.length && moveEvents[moveIndex]<=point.at){broken=true;moveIndex++;}
    if (point.value === null){broken=true;continue;}
    const previous = segments.at(-1)?.at(-1);
    const slot = Math.floor(point.at / SAMPLE_MS), earlier = previous ? Math.floor(previous.at / SAMPLE_MS) : null;
    if (broken || !previous || slot - earlier > 1) segments.push([point]);
    else if(slot === earlier) segments.at(-1)[segments.at(-1).length - 1] = point;
    else segments.at(-1).push(point);
    broken = false;
  }
  const history = segments.flat();
  const current = history.at(-1) || null;
  const unavailable = timeline.at(-1)?.value === null;
  const battery = reading(raw.battery, 'percent', 0, now);
  const threshold = percent(raw.wateringThreshold);
  const basis = raw.wateringThresholdBasis;
  const thresholdStatus = basis?.status === 'calibrated' ? 'calibrated' : 'provisional';
  const thresholdBasis = typeof basis?.text==='string' ? basis.text.trim().slice(0,320) : '';
  return {
    id: raw.id, name: raw.name.trim().slice(0, 100), room: /^([a-z]+_?)+$/.test(raw.room || '') ? raw.room : null,
    left, now, history, segments, current, battery, threshold, thresholdStatus, thresholdBasis, moveEvents,
    batteryType: typeof raw.batteryType === 'string' && BATTERY_TYPE.test(raw.batteryType) ? raw.batteryType : null,
    speciesIds: Array.isArray(raw.speciesIds) ? [...new Set(raw.speciesIds.filter(id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(id)))].slice(0,16) : [],
    batteryRatedLifeYears: raw.batteryType === '1 AA' && raw.batteryRatedLifeYears === 3 ? 3 : null,
    stale: Boolean(current && (unavailable || now - current.at > STALE_MS)), unavailable,
    incomplete: !history.length || history[0].at > left + GAP_MS || current.at < now - GAP_MS || segments.length > 1,
  };
}

function environmentMetric(input, kind, now) {
  if(!input)return null;
  const at = time(input.at), raw = kind==='battery'?input.percent:input.value;
  if(!Number.isFinite(at)||at>now||typeof raw!=='number'||!Number.isFinite(raw))return null;
  let value=raw, unit=String(input.unit??'').trim().toUpperCase();
  if(kind==='temperature'){
    if(unit==='C'||unit==='°C')value=raw*9/5+32;
    else if(unit!=='F'&&unit!=='°F')return null;
    if(value < -100 || value > 185)return null;
    unit='°F';
  }else{
    if(percent(raw)===null||(kind==='humidity'&&unit!=='%'))return null;
    unit='%';
  }
  return {value,unit,at,stale:now-at>(kind==='battery'?24*STALE_MS:STALE_MS)};
}

export function environmentView(raw, now=Date.now()){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const name = typeof raw.name==='string' && raw.name.trim() ? raw.name.trim().slice(0,100) : null;
  const room = typeof raw.room==='string'&&/^[a-z]+(?:_[a-z]+)*$/.test(raw.room) ? raw.room : null;
  return {name,room,temperature:environmentMetric(raw.temperature,'temperature',now),
    humidity:environmentMetric(raw.humidity,'humidity',now),battery:environmentMetric(raw.battery,'battery',now)};
}
