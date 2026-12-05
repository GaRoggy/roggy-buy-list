const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, amount) => Math.round(a + (b - a) * amount);
const hex = value => Math.round(value).toString(16).padStart(2, '0');

export function interpolateColor(stops, value) {
  if (!Number.isFinite(value) || !Array.isArray(stops) || !stops.length) return '#9ca3af';
  const ordered = [...stops].sort((a, b) => a.at - b.at);
  if (value <= ordered[0].at) return ordered[0].color;
  if (value >= ordered.at(-1).at) return ordered.at(-1).color;
  for (let index = 1; index < ordered.length; index += 1) {
    const right = ordered[index], left = ordered[index - 1];
    if (value > right.at) continue;
    const t = clamp((value - left.at) / (right.at - left.at || 1), 0, 1);
    const a = left.color.match(/[a-f\d]{2}/gi).map(part => parseInt(part, 16));
    const b = right.color.match(/[a-f\d]{2}/gi).map(part => parseInt(part, 16));
    return `#${hex(mix(a[0], b[0], t))}${hex(mix(a[1], b[1], t))}${hex(mix(a[2], b[2], t))}`;
  }
  return ordered.at(-1).color;
}

export function deriveAvailableWaterDepletion(reading, calibration) {
  if (!reading || !calibration || reading.calibrated_vwc_percent == null || !Number.isFinite(Number(reading.calibrated_vwc_percent))) return null;
  const fieldCapacity = Number(calibration.field_capacity_vwc_percent);
  const dryVwc = Number(calibration.vwc_dry_percent);
  if (!Number.isFinite(fieldCapacity) || !Number.isFinite(dryVwc) || fieldCapacity <= dryVwc) return null;
  const value = 100 * (fieldCapacity - Number(reading.calibrated_vwc_percent)) / (fieldCapacity - dryVwc);
  return Number.isFinite(value) ? value : null;
}

export function classifyMoisture({ sensor, reading, calibration, target, lastWateredAt, now = Date.now(), staleAfterMs = 24 * 60 * 60 * 1000 }) {
  const neutral = (status, detail = status) => ({ status, detail, color: '#9ca3af', value: null, unit: null, calibrated: false });
  if (!sensor) return neutral('No sensor connected');
  if (sensor.availability === 'offline') return neutral('Sensor offline', 'Waiting for the sensor to reconnect.');
  if (!reading) return neutral('No current data', 'Sensor is linked, but it has not reported a reading.');
  if (reading.quality === 'invalid' || reading.quality === 'suspect') return neutral('Check sensor data', 'The latest measurement is marked invalid or suspect.');
  const observed = Date.parse(reading.observed_at || '');
  if (reading.quality === 'stale' || !Number.isFinite(observed) || now - observed > staleAfterMs || observed - now > 5 * 60 * 1000) {
    return neutral('Reading is stale', 'Waiting for a fresh sensor measurement.');
  }
  if (!calibration) return neutral('Calibration required', 'Raw output is available; plant-specific moisture status needs calibration.');
  const thresholdMin = Number(target?.target_min);
  const thresholdMax = Number(target?.target_max ?? target?.trigger_value);
  if (!Number.isFinite(thresholdMin) || !Number.isFinite(thresholdMax)) return neutral('Target needed', 'A plant-specific calibrated watering threshold is not defined.');
  let depletion = reading.available_water_depletion_percent == null || reading.available_water_depletion_percent === '' ? NaN : Number(reading.available_water_depletion_percent);
  if (!Number.isFinite(depletion)) depletion = deriveAvailableWaterDepletion(reading, calibration);
  if (!Number.isFinite(depletion)) return neutral('Calibration required', 'No calibrated available-water depletion is available for this reading.');
  const lastWatered = Date.parse(lastWateredAt || '');
  const recentlyLogged = Number.isFinite(lastWatered) && now - lastWatered >= 0 && now - lastWatered <= 6 * 60 * 60 * 1000;
  const excessWet = depletion <= 0;
  let status;
  if (excessWet && recentlyLogged && depletion >= -5) status = 'Recently watered';
  else if (excessWet) status = 'Excessively wet';
  else if (depletion < thresholdMin - 10) status = 'Healthy moisture';
  else if (depletion < thresholdMin) status = 'Beginning to dry';
  else if (depletion < thresholdMax) status = 'Approaching watering threshold';
  else if (depletion < thresholdMax + 10) status = 'Watering recommended soon';
  else if (depletion < thresholdMax + 30) status = 'Water required';
  else status = 'Critically dry';
  const color = interpolateColor([
    { at: 0, color: '#4298cf' }, { at: Math.max(3, thresholdMin - 20), color: '#45a66f' },
    { at: Math.max(5, thresholdMin - 10), color: '#9ab54a' }, { at: thresholdMin, color: '#ddc94d' },
    { at: thresholdMax, color: '#e9ad35' }, { at: thresholdMax + 10, color: '#e87c28' },
    { at: thresholdMax + 30, color: '#cf3434' }, { at: Math.max(100, thresholdMax + 45), color: '#751f2b' },
  ], depletion);
  const raw = Number(reading.raw_value);
  const rawLabel = Number.isFinite(raw) ? `${raw} ${reading.raw_unit || 'raw units'}` : null;
  const vwcLabel = Number.isFinite(Number(reading.calibrated_vwc_percent)) ? `${Number(reading.calibrated_vwc_percent).toFixed(1)}% VWC` : null;
  const detail = [
    `${depletion.toFixed(0)}% available-water depletion`,
    vwcLabel,
    rawLabel && (!vwcLabel || rawLabel !== vwcLabel) ? `raw ${rawLabel}` : null,
  ].filter(Boolean).join(' · ');
  return { status, detail, color, value: depletion, unit: '% available-water depletion', calibrated: true, observedAt: reading.observed_at };
}

export function predictWateringTime(history, trigger, now = Date.now()) {
  if (!Array.isArray(history) || history.length < 3 || !Number.isFinite(Number(trigger))) return null;
  const points = history.map(item => ({
    t: Date.parse(item.observed_at || ''),
    y: Number(item.available_water_depletion_percent),
    quality: item.quality || 'valid',
  })).filter(item => item.quality === 'valid' && Number.isFinite(item.t) && Number.isFinite(item.y) && now - item.t <= 24 * 60 * 60 * 1000 && item.t <= now + 300000).sort((a, b) => a.t - b.t);
  if (points.length < 3 || points.at(-1).t - points[0].t < 12 * 60 * 60 * 1000) return null;
  const meanT = points.reduce((sum, item) => sum + item.t, 0) / points.length;
  const meanY = points.reduce((sum, item) => sum + item.y, 0) / points.length;
  const numerator = points.reduce((sum, item) => sum + (item.t - meanT) * (item.y - meanY), 0);
  const denominator = points.reduce((sum, item) => sum + (item.t - meanT) ** 2, 0);
  const slopePerMs = denominator ? numerator / denominator : 0;
  const slopePerHour = slopePerMs * 3600000;
  const current = points.at(-1).y;
  if (slopePerHour <= 0.015) return null;
  if (current >= Number(trigger)) return 0;
  const hours = (Number(trigger) - current) / slopePerHour;
  if (!Number.isFinite(hours) || hours > 14 * 24) return null;
  return { hours: Math.max(0, hours), slopePercentPerHour: slopePerHour, points: points.length };
}

export function relativeTime(value, now = Date.now()) {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time)) return 'No watering logged';
  const minutes = Math.max(0, Math.floor((now - time) / 60000));
  if (minutes < 1) return 'Just watered';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function numberedPot(nickname){
  if(typeof nickname!=='string')return null;
  const match=nickname.trim().match(/^pot\s+([1-9]\d{0,2})\s*[:\u2013\u2014-]\s*(\S.{0,119})$/iu);
  return match ? {number:Number(match[1]),label:match[2].trim()} : null;
}

export function groupNumberedPots(plants, species){
  const catalog=new Set(species.map(entry=>entry.id));
  const grouped=new Map();
  for(const plant of plants){
    if(!catalog.has(plant.species_id)||plant.active===false)continue;
    const pot=numberedPot(plant.nickname);if(!pot)continue;
    if(!grouped.has(pot.number))grouped.set(pot.number,[]);
    grouped.get(pot.number).push({speciesId:plant.species_id,label:pot.label,note:typeof plant.notes==='string'?plant.notes.trim().slice(0,240):''});
  }
  return [...grouped.entries()].sort(([a],[b])=>a-b).map(([number,occupants])=>({number,occupants}));
}
