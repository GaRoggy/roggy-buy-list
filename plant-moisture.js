import { environmentView, moistureView, WINDOW_MS } from './plant-moisture-model.mjs';

const roots = () => ['homeLiveMoisture','plantsLiveMoisture','devicesLiveMoisture'].map(id=>document.getElementById(id)).filter(Boolean);
const environmentRoots = () => ['homeEnvironmentReadings','devicesEnvironmentReadings'].map(id=>document.getElementById(id)).filter(Boolean);
const visibleRoots = () => [...roots(),...environmentRoots()];
const temperatureNumber = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const tinyTime = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const pct = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const fmtPercent = value => pct.format(value) + '%';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const roomLabel = value => value ? value.split('_').map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(' ') : 'Room not listed';
const getTransport = () => window.roggyLights;
const isOwner = () => Boolean(getTransport()?.allowed?.());
let cache = null, inFlight = null, generation = 0, interval = null;
const isVisible = root => !root.closest('[hidden]');
const viewsOf = () => cache?.sensors?.map(sensor=>moistureView(sensor)).filter(Boolean)||[];

export function graphMarkup(view) {
  const TIME = 24*60*60*1000, x = at => 43 + (at-view.left)/WINDOW_MS*417, y = value => 143 - value*1.24;
  const grid = [0,25,50,75,100].map(value=>'<line class="plant-moisture-grid" x1="43" x2="460" y1="'+y(value)+'" y2="'+y(value)+'"/><text x="36" y="'+(y(value)+4)+'" text-anchor="end">'+value+'%</text>').join('');
  const labels = ['4d ago','3d ago','2d ago','1d ago','Now'].map((label,index)=>'<text x="'+x(view.left+index*TIME)+'" y="166" text-anchor="'+(index===4?'end':'middle')+'">'+label+'</text>').join('');
  const threshold = view.threshold===null ? '' : '<line class="plant-moisture-threshold" x1="43" x2="460" y1="'+y(view.threshold)+'" y2="'+y(view.threshold)+'" />';
  const movement = view.moveEvents.map(at=>'<circle class="plant-moisture-moved" cx="'+x(at).toFixed(2)+'" cy="151" r="3.6"><title>Probe moved '+esc(tinyTime.format(at))+'</title></circle>').join('');
  const movementLabel = view.moveEvents.length ? '; probe moved '+view.moveEvents.length+' time'+(view.moveEvents.length===1?'':'s') : '';
  const segmentStrokes = view.segments.map(segment=>segment.length<2?'':'<polyline class="plant-moisture-trend" points="'+segment.map(point=>x(point.at).toFixed(2)+','+y(point.value).toFixed(2)).join(' ')+'" />').join('');
  const areas = view.segments.map(segment=>{
    if(segment.length<2)return '';
    const start = x(segment[0].at).toFixed(2), end = x(segment.at(-1).at).toFixed(2);
    return '<polygon class="plant-moisture-fill" points="'+start+',143 '+segment.map(point=>x(point.at).toFixed(2)+','+y(point.value).toFixed(2)).join(' ')+' '+end+',143"/>';
  }).join('');
  const dots = view.history.map(point=>'<circle class="plant-moisture-point'+(point===view.current?' plant-moisture-point-current':'')+'" cx="'+x(point.at).toFixed(2)+'" cy="'+y(point.value).toFixed(2)+'" r="'+(point===view.current?3.8:2)+'"><title>'+fmtPercent(point.value)+' · '+esc(tinyTime.format(point.at))+'</title></circle>').join('');
  return '<svg class="plant-moisture-chart" viewBox="0 0 474 178" role="img" aria-label="Soil moisture, past four days; '+view.history.length+' recorded readings'+(view.threshold===null?'':'; '+view.thresholdStatus+' watering check line '+fmtPercent(view.threshold))+movementLabel+'">'+grid+labels+areas+threshold+segmentStrokes+dots+movement+'</svg>';
}

export function cardMarkup(view, index=0) {
  const battery = view.battery ? 'Battery: '+fmtPercent(view.battery.value) : 'Battery: not reported';
  const typeNote = view.batteryType ? ' · '+esc(view.batteryType) : '';
  const rating = view.batteryRatedLifeYears === 3 ? '<p class="plant-moisture-battery-rating">Rated up to 3 years (varies with use) · <a href="https://www.thirdreality.com/products/soil-moisture-sensor-gen2-6-pack" target="_blank" rel="noopener noreferrer">Manufacturer specs</a></p>' : '';
  const batteryTime = view.battery ? '<time datetime="'+new Date(view.battery.at).toISOString()+'"> · reported '+esc(tinyTime.format(view.battery.at))+'</time>' : '';
  const current = view.current ? '<strong>'+fmtPercent(view.current.value)+'</strong><span>'+(view.stale?'Last reading':'Latest reading')+' <time datetime="'+new Date(view.current.at).toISOString()+'">'+esc(tinyTime.format(view.current.at))+'</time></span>' : '<span>No in-soil reading yet</span>';
  const empty = view.history.length===0 ? 'The graph will fill as this sensor reports.' : (view.incomplete ? 'Blank areas have no recorded readings.' : '');
  const movedAt=view.moveEvents.at(-1);
  const movedNote=movedAt===undefined?'':'<p class="plant-moisture-note plant-moisture-event"><span aria-hidden="true"></span>Probe moved <time datetime="'+new Date(movedAt).toISOString()+'">'+esc(tinyTime.format(movedAt))+'</time>.</p>';
  const hint = view.threshold===null ? 'No watering line is configured.' : '<span class="plant-moisture-key" aria-hidden="true"></span>Check soil before watering · '+fmtPercent(view.threshold)+' ('+view.thresholdStatus+').';
  const basis = view.threshold!==null&&view.thresholdBasis ? '<p class="plant-moisture-note plant-moisture-basis">'+esc(view.thresholdBasis)+'</p>' : '';
  return '<article class="plant-moisture-card" data-series="'+index%3+'"><header class="plant-moisture-card-head"><div><span class="eyebrow">'+esc(roomLabel(view.room))+'</span><h3>'+esc(view.name)+'</h3><p>'+esc(battery)+typeNote+batteryTime+'</p>'+rating+'</div><div class="plant-moisture-latest">'+current+'</div></header><figure><figcaption>Soil moisture · last 4 days <small>10-minute intervals</small></figcaption>'+graphMarkup(view)+'<p class="plant-moisture-key-row">'+hint+'</p>'+basis+(empty?'<p class="plant-moisture-note">'+esc(empty)+'</p>':'')+movedNote+'</figure></article>';
}

const environmentDate = at => '<time datetime="'+new Date(at).toISOString()+'">'+esc(tinyTime.format(at))+'</time>';
const climateLabel = data => temperatureNumber.format(data.value)+(data.unit==='%'?'% RH':' '+data.unit);

export function climateHomeMarkup(view, waiting=false){
  if(!view?.temperature&&!view?.humidity) return '<span class="home-environment-muted">'+(waiting?'Loading indoor readings…':'Indoor readings unavailable')+'</span>';
  const items = [['Temperature',view.temperature],['Humidity',view.humidity]].filter(([,value])=>value);
  const readings = items.map(([type,data])=>'<span title="'+esc(type+(data.stale?' · last known, ':' · reported ')+tinyTime.format(data.at))+'">'+esc(climateLabel(data))+'</span>').join('<span aria-hidden="true">·</span>');
  return '<span class="home-environment-muted">'+(items.some(([,data])=>data.stale)?'Last known indoor':'Indoor')+'</span>'+readings;
}

export function climateDevicesMarkup(view, waiting=false){
  const temperature = view?.temperature, humidity = view?.humidity, battery = view?.battery;
  const metrics = [['Temperature',temperature],['Humidity',humidity],['Battery',battery]];
  const facts = metrics.map(([name,data])=>'<div><dt>'+name+'</dt><dd>'+(data?esc(name==='Battery'?fmtPercent(data.value):climateLabel(data)):'Unavailable')+'</dd>'+(data?'<dd class="device-environment-time">'+(data.stale?'Last known · ':'Reported ')+environmentDate(data.at)+'</dd>':'')+'</div>').join('');
  return '<article class="device-environment-card"><header><div><span class="eyebrow">'+(view?.room?esc(roomLabel(view.room)):'ENVIRONMENT')+'</span><h3>'+esc(view?.name||'Temperature & humidity')+'</h3></div></header><dl>'+facts+'</dl>'+(!temperature&&!humidity?'<p class="device-environment-note">'+(waiting?'Checking the sensor…':'No current indoor measurements were reported.')+'</p>':'')+'</article>';
}

function renderEnvironment(owner){
  const view = owner ? environmentView(cache?.environment) : null;
  const waiting = cache===null;
  for(const root of environmentRoots()){
    root.hidden = !owner;
    if(!owner){root.replaceChildren();continue;}
    root.innerHTML = root.id==='homeEnvironmentReadings' ? climateHomeMarkup(view,waiting) : climateDevicesMarkup(view,waiting);
  }
}

function render() {
  const visible = isOwner(), views = visible ? viewsOf() : [];
  renderEnvironment(visible);
  for(const root of roots()){
    root.hidden = !visible;
    if(!visible){root.replaceChildren();continue;}
    const title = root.id==='homeLiveMoisture' ? '<header class="plant-moisture-home-head"><div><span class="eyebrow">PLANT TRACKING</span><h3 id="homeLiveMoistureTitle">Soil moisture</h3></div><span>4 days · 10-minute intervals</span></header>' : '';
    root.innerHTML = title+(views.length ? views.map(cardMarkup).join('') : '<p class="plant-moisture-note" role="status">'+(cache?.failed?'Live soil sensor data is unavailable right now.':cache?'No live soil sensors are reporting.':'Loading live soil sensor data.')+'</p>');
  }
}

async function refresh() {
  if(!isOwner()||!visibleRoots().some(root=>!root.closest('section[hidden]'))) return;
  if(inFlight) return inFlight;
  const thisGen=generation, transport=getTransport();
  const work=(async()=>{
    try{
      const result=await transport.fetch('/api/plants/moisture',{timeoutMs:8500});
      if(thisGen===generation&&isOwner()) cache = result?.success===true&&Array.isArray(result.sensors)?{sensors:result.sensors.slice(0,32),environment:result.environment??null}:{failed:true};
    }catch{
      if(thisGen===generation&&isOwner()) cache={failed:true};
    }finally{
      if(thisGen===generation&&isOwner()){render();window.renderPlantShelfLiveSummary?.();}
    }
  })();
  inFlight=work;
  try{await work;}finally{if(inFlight===work)inFlight=null;}
}

function applyView(){
  render();
  if(isOwner()&&visibleRoots().some(isVisible)){
    refresh();
    if(interval===null)interval=setInterval(()=>{if(!document.hidden)refresh();},5*60*1000);
  }else if(interval!==null){clearInterval(interval);interval=null;}
}

if(typeof window!=='undefined'){
  window.roggyLivePlantSensorSummaries = speciesId => isOwner() ? viewsOf().filter(view=>view.speciesIds.includes(speciesId)) : [];
  window.addEventListener('roggy-auth',()=>{
    if(!isOwner()){generation++;cache=null;inFlight=null;window.renderPlantShelfLiveSummary?.();}
    applyView();
  });
  window.addEventListener('roggy-page', applyView);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)applyView();});
  document.getElementById('plantsRefresh')?.addEventListener('click',()=>refresh());
  applyView();
}
