import { environmentView, moistureView } from './plant-moisture-model.mjs';
import { GRAPH_WINDOW_MS, TIMESERIES_THEMES, renderTimeseriesSvg, nearestMeasurement, measuredCurve, formatTimeseriesTooltip } from './soil-timeseries-graph.mjs?v=3';

export { measuredCurve, nearestMeasurement, formatTimeseriesTooltip, renderTimeseriesSvg };

let deviceMoistureMount;
const deviceMoisture = () => deviceMoistureMount ||= document.getElementById('devicesLiveMoisture');
const livingRoom = () => document.getElementById('smart-room-living_room');
const deviceMoistureParking = () => document.getElementById('deviceMoistureParking');
const otherDeviceDetails = room => room?.querySelector(':scope > details.other-room-devices');
let lastSoilDetails;
const roots = () => [document.getElementById('homeLiveMoisture'),document.getElementById('plantsLiveMoisture'),deviceMoisture()].filter(Boolean);
function placeDeviceMoisture(count){
  const root=deviceMoisture(), room=livingRoom(), parking=deviceMoistureParking();
  if(parking)parking.hidden=true;
  if(!root)return false;
  let details=otherDeviceDetails(room);
  if(!room||(!details&&!count)){
    root.hidden=true;
    if(parking&&root.parentElement!==parking)parking.append(root);
    if(!room)lastSoilDetails=null;
    return false;
  }
  if(!details){
    details=document.createElement('details');
    details.className='other-room-devices';
    details.dataset.soilOnly='true';
    const summary=document.createElement('summary');
    summary.append('Other devices ',document.createElement('span'));
    details.append(summary);
    room.append(details);
  }
  if(lastSoilDetails&&details!==lastSoilDetails)details.open=lastSoilDetails.open;
  lastSoilDetails=details;
  details.hidden=details.dataset.soilOnly==='true'&&!count;
  const badge=details.querySelector(':scope > summary > span');
  if(badge)badge.textContent=String((details.querySelector(':scope > .device-grid')?.children.length||0)+count);
  if(root.parentElement!==details)details.append(root);
  return !details.hidden;
}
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
const viewsOf = () => cache?.views ? (cache.retained ? cache.views.map(view=>({...view,stale:true})) : cache.views) : [];

function plantTitle(value){
  const match=String(value||'').trim().match(/^pot\s+([1-9]\d{0,2})\s*[:\u2013\u2014-]\s*(.+)$/iu);
  return match?{name:match[2].trim(),pot:match[1]}:{name:String(value||'').trim()||'Soil sensor',pot:null};
}



export const SOIL_SENSOR_THEME_BY_ID = Object.freeze({
  pothos_flame_violet: 'primary',
  solo_pothos: 'secondary',
  begonia: 'tertiary',
  begonia_maculata: 'tertiary'
});
export const SOIL_SPECIES_THEME = Object.freeze({
  'flame-violet': 'primary',
  'begonia-maculata': 'tertiary',
  pothos: 'secondary'
});

const GRAPH_ROLES = Object.freeze(['primary', 'secondary', 'tertiary']);
const GRAPH_COLOR_THEMES = Object.freeze(Object.fromEntries(GRAPH_ROLES.map(role => [role, TIMESERIES_THEMES[role]])));

function stableGraphRole(view, index = 0) {
  const byId = SOIL_SENSOR_THEME_BY_ID[view.id];
  if (byId) return byId;
  for (const species of view.speciesIds || []) {
    const role = SOIL_SPECIES_THEME[species];
    if (role) return role;
  }
  const identity = String(view.id || view.name || '').trim().toLowerCase();
  if (!identity) return GRAPH_ROLES[index % GRAPH_ROLES.length];
  let hash = 2166136261;
  for (let i = 0; i < identity.length; i++) hash = Math.imul(hash ^ identity.charCodeAt(i), 16777619);
  return GRAPH_ROLES[(hash >>> 0) % GRAPH_ROLES.length];
}

export function moistureGraphTheme(view, index = 0) {
  return GRAPH_COLOR_THEMES[stableGraphRole(view, index)];
}

export function graphThemeName(view, index = 0) {
  return stableGraphRole(view, index);
}

export function slideGraphMarkup(view, key = 'soil-slide', index = 0) {
  return renderTimeseriesSvg(view, {
    key: key + '-' + view.id,
    theme: moistureGraphTheme(view, index),
    axisMode: 'adaptive',
    windowMs: GRAPH_WINDOW_MS,
    unit: '%',
    lineWidth: 2.25,
    glowIntensity: 1,
    areaOpacity: 0.30,
    gridOpacity: 0.10
  });
}

export function graphMarkup(view) {
  const accessible = 'Soil moisture, past four days; ' + view.history.length + ' recorded reading' +
    (view.history.length === 1 ? '' : 's') + (view.incomplete ? '; data gaps shown' : '') +
    (view.threshold === null ? '' : '; ' + view.thresholdStatus + ' watering check line ' + fmtPercent(view.threshold));
  return renderTimeseriesSvg(view, {
    key: 'details-' + view.id,
    theme: moistureGraphTheme(view, 0),
    axisMode: 'fixed',
    axisRange: [0, 100],
    windowMs: GRAPH_WINDOW_MS,
    unit: '%',
    accessibleLabel: accessible,
    thresholdLabel: 'Watering check'
  });
}

export function cardMarkup(view, index=0) {
  const plant=plantTitle(view.name);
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
  return '<article class="plant-moisture-card" data-series="'+index%3+'" data-theme="'+esc(graphThemeName(view,index))+'"><header class="plant-moisture-card-head"><div><span class="eyebrow">'+esc(roomLabel(view.room))+(plant.pot?' · Pot '+plant.pot:'')+'</span><h3>'+esc(plant.name)+'</h3><p>'+esc(battery)+typeNote+batteryTime+'</p>'+rating+'</div><div class="plant-moisture-latest">'+current+'</div></header><figure><figcaption>Soil moisture · last 4 days <small>10-minute intervals</small></figcaption>'+graphMarkup(view)+'<p class="plant-moisture-key-row">'+hint+'</p>'+basis+(empty?'<p class="plant-moisture-note">'+esc(empty)+'</p>':'')+movedNote+'</figure></article>';
}

export function moistureDeviceStatusMarkup(view){
  const plant=plantTitle(view.name);
  const status=view.unavailable?'Unavailable':view.stale?'Stale':view.current?'Reporting':'Awaiting reading';
  const tone=view.unavailable?'offline':view.stale||!view.current?'stale':'online';
  const battery=view.battery?fmtPercent(view.battery.value):'Not reported';
  const last=view.current?dateMarkup(view.current.at):'Not reported';
  return '<article class="device-environment-card"><header class="device-card-head"><div><span class="eyebrow">'+esc(roomLabel(view.room))+' · Soil sensor</span><h3>'+esc(plant.name)+'</h3></div><span class="device-status-badge '+tone+'">'+status+'</span></header><dl><div><dt>Battery</dt><dd>'+esc(battery)+'</dd></div><div><dt>Last reading</dt><dd>'+last+'</dd></div></dl></article>';
}

export function compactMoistureMarkup(view, index = 0, scope = 'soil', animate = false) {
  const plant = plantTitle(view.name);
  const value = view.current ? esc(pct.format(view.current.value)) + '<span class="soil-slide-unit">%</span>' : '—';
  const coverage = !view.history.length ? 'empty' : view.history.length === 1 ? 'single' : 'series';
  const readable = view.current ? (view.stale ? 'last known ' : 'current ') + fmtPercent(view.current.value) : 'no soil reading yet';
  const status = !view.current ? 'No soil reading yet' : view.unavailable ? 'Sensor unavailable · last known' : view.stale ? 'Last known reading' : 'Latest reading';
  const update = view.current ? ' · ' + tinyTime.format(view.current.at) : '';
  const check = view.threshold === null
    ? '<span class="soil-slide-threshold-note">No watering check line configured</span>'
    : '<span class="soil-slide-threshold-note"><span>Watering check</span><strong>' + fmtPercent(view.threshold) + '</strong><small>' + esc(view.thresholdStatus) + '</small></span>';
  const historyNote = !view.history.length ? 'Waiting for readings' : view.incomplete ? 'History gaps shown' : 'Four-day history';
  const moveNote = view.moveEvents.length ? ' · Probe moved ' + view.moveEvents.length + (view.moveEvents.length === 1 ? ' time' : ' times') : '';
  const accessible = 'Soil moisture for ' + plant.name + '; ' + readable + update + '; use left and right arrow keys to inspect recorded measurements';
  const graphKey = scope + '-' + index;
  return '<article class="plant-moisture-card plant-moisture-compact' + (animate ? ' soil-slide-enter' : '') + '" data-series="' + index % 3 + '" data-theme="' + esc(graphThemeName(view, index)) + '" data-coverage="' + coverage + '">' +
    '<button type="button" class="plant-moisture-open soil-slide-detail-button" aria-label="' + esc(plant.name + ', ' + readable + update + '; open soil sensor details') + '" aria-haspopup="dialog" data-moisture-details="' + esc(view.id) + '">' +
      '<span class="soil-slide-heading"><strong>' + esc(plant.name) + '</strong><span class="plant-moisture-compact-value' + (view.stale ? ' is-stale' : '') + '">' + value + '</span></span>' +
      '<span class="soil-slide-reading-state">' + esc(status + update) + '</span>' +
    '</button>' +
    '<div class="soil-slide-plot-wrap" role="group" tabindex="0" data-soil-graph="' + esc(view.id) + '" data-graph-key="' + esc(graphKey) + '" aria-label="' + esc(accessible) + '" aria-keyshortcuts="ArrowLeft ArrowRight Home End">' +
      slideGraphMarkup(view, graphKey, index) +
      '<div class="soil-slide-tooltip" role="tooltip" hidden></div>' +
      '<span class="plant-moisture-sr-only" data-soil-live aria-live="polite"></span>' +
    '</div>' +
    '<footer class="soil-slide-footer">' + check + '<span class="soil-slide-coverage">' + esc(historyNote + moveNote) + '</span></footer>' +
  '</article>';
}

const soilDialog=()=>document.getElementById('soilMoistureDialog');
let lastMoistureButton;
const dateMarkup=at=>'<time datetime="'+new Date(at).toISOString()+'">'+esc(tinyTime.format(at))+'</time>';

export function moistureDetailsMarkup(view){
  const plant=plantTitle(view.name);
  const details=[
    ['Pot',plant.pot?'Pot '+plant.pot:'Not listed'],
    ['Location',esc(roomLabel(view.room))],
    [view.stale?'Last known moisture':'Latest moisture',view.current?fmtPercent(view.current.value)+' · '+dateMarkup(view.current.at):'No in-soil reading yet'],
    ['Graph','Last four days · 10-minute intervals · '+view.history.length+' recorded reading'+(view.history.length===1?'':'s')],
    ['Watering line',view.threshold===null?'Not set':fmtPercent(view.threshold)+' ('+esc(view.thresholdStatus)+') · Check soil before watering'],
    ['Battery',(view.battery?fmtPercent(view.battery.value):'Not reported')+(view.batteryType?' · '+esc(view.batteryType):'')+(view.battery?' · '+dateMarkup(view.battery.at):'')],
  ];
  if(view.batteryRatedLifeYears===3)details.push(['Battery rating','Up to 3 years (varies with use) · <a href="https://www.thirdreality.com/products/soil-moisture-sensor-gen2-6-pack" target="_blank" rel="noopener noreferrer">Manufacturer specs</a>']);
  if(view.moveEvents.length)details.push(['Probe moved',dateMarkup(view.moveEvents.at(-1))]);
  const basis=view.threshold!==null&&view.thresholdBasis?'<p class="soil-moisture-dialog-note">'+esc(view.thresholdBasis)+'</p>':'';
  const gaps=!view.history.length?'The graph will fill as this sensor reports.':view.incomplete?'Blank areas have no recorded readings.':'';
  return '<div class="soil-moisture-dialog-body"><div class="soil-moisture-dialog-header"><div><span class="eyebrow">SOIL SENSOR</span><h2 id="soilMoistureDialogTitle">'+esc(plant.name)+'</h2></div><form method="dialog"><button type="submit" aria-label="Close soil sensor details" autofocus>×</button></form></div><dl>'+details.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'+basis+(gaps?'<p class="soil-moisture-dialog-note">'+esc(gaps)+'</p>':'')+'</div>';
}

const tooltipDate = new Intl.DateTimeFormat(undefined, {weekday:'short',month:'short',day:'numeric'});
const tooltipTime = new Intl.DateTimeFormat(undefined, {hour:'numeric',minute:'2-digit'});
const exactPct = new Intl.NumberFormat(undefined, {maximumFractionDigits:20});
const graphPointerFrames = new WeakMap();

function graphView(graph){return viewsOf().find(view=>view.id===graph.dataset.soilGraph)||null;}
function boundedGraph(value,min,max){return Math.max(min,Math.min(max,value));}

function clearGraphSelection(graph){
  graph.querySelector('.soil-slide-selection')?.setAttribute('hidden','');
  const tooltip=graph.querySelector('.soil-slide-tooltip');
  if(tooltip){tooltip.hidden=true;tooltip.replaceChildren();}
  const live=graph.querySelector('[data-soil-live]');if(live)live.textContent='';
  delete graph.dataset.selectedIndex;delete graph.dataset.interaction;
}

function showGraphMeasurement(graph,view,point,source){
  if(!point){clearGraphSelection(graph);return;}
  const pointIndex=view.history.indexOf(point);
  if(graph.dataset.selectedIndex===String(pointIndex)&&graph.dataset.interaction===source)return;
  const svg=graph.querySelector('svg'),selection=svg?.querySelector('.soil-slide-selection'),tooltip=graph.querySelector('.soil-slide-tooltip');
  if(!svg||!selection||!tooltip)return;
  const axisMin=Number(svg.dataset.axisMin),axisMax=Number(svg.dataset.axisMax),width=Number(svg.viewBox?.baseVal?.width)||480,height=Number(svg.viewBox?.baseVal?.height)||220;
  const left=Number(svg.dataset.plotLeft),right=Number(svg.dataset.plotRight),top=Number(svg.dataset.plotTop),bottom=Number(svg.dataset.plotBottom);
  const x=left+(point.at-view.left)/Number(svg.dataset.windowMs)*(right-left);
  const y=bottom-(point.value-axisMin)/(axisMax-axisMin||1)*(bottom-top);
  const line=selection.querySelector('.soil-slide-crosshair'),halo=selection.querySelector('.soil-slide-selection-halo'),marker=selection.querySelector('.soil-slide-selection-point');
  line?.setAttribute('x1',String(x));line?.setAttribute('x2',String(x));
  halo?.setAttribute('cx',String(x));halo?.setAttribute('cy',String(y));marker?.setAttribute('cx',String(x));marker?.setAttribute('cy',String(y));
  selection.removeAttribute('hidden');
  const measurement=formatTimeseriesTooltip(point,{label:plantTitle(view.name).name,unit:'%',formatValue:value=>exactPct.format(value)+'%',dateFormatter:tooltipDate,timeFormatter:tooltipTime});
  const plant=measurement.label,delta=view.threshold===null?null:Math.abs(point.value-view.threshold);
  const relation=view.threshold===null?'':point.value===view.threshold?'At the watering check line':exactPct.format(delta)+' percentage points '+(point.value>view.threshold?'above':'below')+' the watering check line';
  tooltip.innerHTML='<strong>'+esc(plant)+'</strong><span class="soil-slide-tooltip-value">'+esc(measurement.value)+'</span><span>'+esc(measurement.date)+' · '+esc(measurement.time)+'</span>'+
    (view.threshold===null?'':'<span class="soil-slide-tooltip-threshold">'+esc(relation)+' · '+esc(fmtPercent(view.threshold))+' ('+esc(view.thresholdStatus)+')</span>');
  tooltip.hidden=false;graph.dataset.interaction=source;graph.dataset.selectedIndex=String(pointIndex);
  const svgRect=svg.getBoundingClientRect(),graphRect=graph.getBoundingClientRect();
  const xPixel=svgRect.left-graphRect.left+x/width*svgRect.width,yPixel=svgRect.top-graphRect.top+y/height*svgRect.height;
  const tipWidth=tooltip.offsetWidth||Math.min(240,graph.clientWidth-12),tipHeight=tooltip.offsetHeight||64;
  const tipLeft=boundedGraph(xPixel-tipWidth/2,6,Math.max(6,graph.clientWidth-tipWidth-6));
  let tipTop=yPixel-tipHeight-10;if(tipTop<6)tipTop=yPixel+10;
  tooltip.style.left=tipLeft+'px';tooltip.style.top=boundedGraph(tipTop,6,Math.max(6,graph.clientHeight-tipHeight-6))+'px';
  if(source==='keyboard'){
    const live=graph.querySelector('[data-soil-live]');
    if(live)live.textContent=plant+', '+measurement.value+', '+measurement.date+' at '+measurement.time+(relation?', '+relation:'');
  }
}

function graphFromEvent(event,root){const graph=event.target.closest?.('[data-soil-graph]');return graph&&root.contains(graph)?graph:null;}
function graphTimestamp(event,graph){
  const svg=graph.querySelector('svg'),rect=svg?.getBoundingClientRect(),view=graphView(graph);
  if(!svg||!rect?.width||!view?.history.length)return null;
  const svgX=(event.clientX-rect.left)/rect.width*(Number(svg.viewBox?.baseVal?.width)||480);
  return view.left+(svgX-Number(svg.dataset.plotLeft))/(Number(svg.dataset.plotRight)-Number(svg.dataset.plotLeft))*Number(svg.dataset.windowMs);
}
function graphPointerMove(event,root){
  const graph=graphFromEvent(event,root);if(!graph||event.pointerType==='touch')return;
  graph.dataset.pointerX=String(event.clientX);graph.dataset.pointerInside='true';
  if(graphPointerFrames.has(graph))return;
  const schedule=globalThis.requestAnimationFrame||((callback)=>setTimeout(callback,16));
  const frame=schedule(()=>{
    graphPointerFrames.delete(graph);
    if(graph.dataset.pointerInside!=='true'||!graph.isConnected)return;
    const view=graphView(graph),timestamp=graphTimestamp({clientX:Number(graph.dataset.pointerX)},graph);
    if(view&&timestamp!==null)showGraphMeasurement(graph,view,nearestMeasurement(view,timestamp),'pointer');
  });
  graphPointerFrames.set(graph,frame);
}
function graphPointerOut(event,root){
  const graph=graphFromEvent(event,root);
  if(graph&&!graph.contains(event.relatedTarget)){graph.dataset.pointerInside='false';if(graph.dataset.interaction==='pointer')clearGraphSelection(graph);}
}
function graphPointerDown(event,root){
  if(event.pointerType!=='touch')return;
  const graph=graphFromEvent(event,root),view=graph&&graphView(graph),timestamp=graph&&graphTimestamp(event,graph);
  if(!graph||!view||timestamp===null)return;
  graph.dataset.interaction='touch';graph.focus({preventScroll:true});
  showGraphMeasurement(graph,view,nearestMeasurement(view,timestamp),'touch');
}
function graphKeyDown(event,root){
  const graph=graphFromEvent(event,root);if(!graph)return;
  const view=graphView(graph);if(!view?.history.length)return;
  let index=Number(graph.dataset.selectedIndex);if(!Number.isFinite(index))index=view.history.length-1;
  if(event.key==='Escape'){clearGraphSelection(graph);return;}
  if(event.key==='ArrowLeft')index=Math.max(0,index-1);
  else if(event.key==='ArrowRight')index=Math.min(view.history.length-1,index+1);
  else if(event.key==='Home')index=0;
  else if(event.key==='End')index=view.history.length-1;
  else return;
  event.preventDefault();showGraphMeasurement(graph,view,view.history[index],'keyboard');
}
function graphFocusIn(event,root){
  const graph=graphFromEvent(event,root);if(!graph||graph.dataset.interaction==='touch')return;
  const view=graphView(graph);if(view?.history.length)showGraphMeasurement(graph,view,view.history.at(-1),'keyboard');
}
function graphFocusOut(event,root){const graph=graphFromEvent(event,root);if(graph&&!graph.contains(event.relatedTarget))clearGraphSelection(graph);}
function installGraphInteractions(root){
  root.addEventListener?.('pointermove',event=>graphPointerMove(event,root));
  root.addEventListener?.('pointerout',event=>graphPointerOut(event,root));
  root.addEventListener?.('pointerdown',event=>graphPointerDown(event,root));
  root.addEventListener?.('keydown',event=>graphKeyDown(event,root));
  root.addEventListener?.('focusin',event=>graphFocusIn(event,root));
  root.addEventListener?.('focusout',event=>graphFocusOut(event,root));
}

function loadingMarkup(){
  return '<p class="plant-moisture-note soil-slide-loading-status" role="status">Loading live soil sensor data…</p>'+
    '<div class="soil-slide-skeleton-grid" aria-hidden="true">'+Array.from({length:3},()=>
      '<article class="plant-moisture-card plant-moisture-compact soil-slide-skeleton"><div class="soil-slide-skeleton-heading"><i></i><i></i></div><div class="soil-slide-skeleton-plot"><span></span></div><div class="soil-slide-skeleton-footer"><i></i><i></i></div></article>'
    ).join('')+'</div>';
}

function moistureConnectionDiagnostic(error,elapsedMs){
  const status=Number.isInteger(error?.status)&&error.status>=100&&error.status<=599?error.status:null;
  let category='Request failed';
  if(status===401)category='Authentication required';
  else if(status===403)category='Access denied';
  else if(status===404)category='Route not found';
  else if(status===408||status===504||error?.name==='AbortError'||error?.name==='TimeoutError')category='Timed out';
  else if(status===503)category='Service unavailable';
  else if(error?.name==='TypeError'||!status)category='Network or bridge unavailable';
  else if(status)category='HTTP error';
  return {category,status,elapsedMs:Math.max(0,Math.round(elapsedMs/100)*100)};
}

function moistureConnectionDetails(diagnostic){
  if(!diagnostic)return '';
  const elapsed=(diagnostic.elapsedMs/1000).toFixed(1);
  const status=diagnostic.status?'; HTTP '+diagnostic.status:'';
  return '<details class="plant-moisture-connection-details"><summary>Connection details</summary><p>'+esc(diagnostic.category+status+' · '+elapsed+' s')+'</p></details>';
}

function openMoistureDetails(event,root){
  const trigger=event.target.closest?.('[data-moisture-details]');
  if(!trigger||!isOwner())return;
  const view=viewsOf().find(item=>item.id===trigger.dataset.moistureDetails),dialog=soilDialog();
  if(!view||!dialog||dialog.open)return;
  lastMoistureButton={root,id:view.id,element:trigger};
  dialog.innerHTML=moistureDetailsMarkup(view);
  dialog.showModal();
}

function closeMoistureDetails(){
  const dialog=soilDialog();if(!dialog)return;
  if(dialog.open)dialog.close();
  dialog.replaceChildren();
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
  const livingRoomViews=views.filter(view=>view.room==='living_room');
  const roomDevicesReady=placeDeviceMoisture(livingRoomViews.length);
  renderEnvironment(visible);
  for(const root of roots()){
    const roomReady=root.id!=='devicesLiveMoisture'||roomDevicesReady;
    root.hidden = !visible||!roomReady;
    if(root.hidden){root.replaceChildren();continue;}
    const title=root.id==='homeLiveMoisture'?'<h3 class="plant-moisture-sr-only" id="homeLiveMoistureTitle">Soil moisture</h3>':'';
    const focused=document.activeElement,restore=root.contains?.(focused)?focused?.dataset?.moistureDetails:null;
    const isDeviceRoom=root.id==='devicesLiveMoisture';
    const roomViews=isDeviceRoom?livingRoomViews:views;
    const renderCard=isDeviceRoom?moistureDeviceStatusMarkup:compactMoistureMarkup;
    const animate=roomViews.length>0&&!root.dataset?.soilGraphsReady;
    root.innerHTML=title+(roomViews.length?roomViews.map((view,index)=>isDeviceRoom?renderCard(view,index,root.id):renderCard(view,index,root.id,animate)).join(''):!cache?.failed&&!cache?loadingMarkup():'<p class="plant-moisture-note" role="status">'+(cache?.failed?'Live soil sensor data is unavailable right now.':'No live soil sensors are reporting.')+'</p>'+(cache?.failed?moistureConnectionDetails(cache.diagnostic):''));
    if(roomViews.length&&!isDeviceRoom&&root.dataset)root.dataset.soilGraphsReady='true';
    if(restore&&!soilDialog()?.open)[...(root.querySelectorAll?.('[data-moisture-details]')||[])].find(button=>button.dataset.moistureDetails===restore)?.focus({preventScroll:true});
  }
}


const transientMoistureError = error => error?.name==='AbortError'||error?.name==='TimeoutError'||error instanceof TypeError||error?.status===408||error?.status===429||error?.status>=500;
const canRefresh = () => isOwner()&&!document.hidden&&visibleRoots().some(isVisible);
function stopMoistureRefresh(){
  generation++;
  inFlight?.controller.abort();
  inFlight?.cancelWait?.();
  inFlight=null;
}
async function refresh() {
  if(!canRefresh())return;
  if(inFlight)return inFlight.work;
  const job={controller:new AbortController(),cancelWait:null,work:null}, thisGen=generation, transport=getTransport();
  inFlight=job;
  const current=()=>thisGen===generation&&isOwner()&&!job.controller.signal.aborted;
  job.work=(async()=>{
    for(let attempt=0;attempt<2;attempt++){
      const attemptController=new AbortController();
      const abort=()=>attemptController.abort();
      job.controller.signal.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(abort,8500);
      const requestStarted=performance.now();
      try{
        const result=await transport.fetch('/api/plants/moisture',{timeoutMs:8500,signal:attemptController.signal});
        if(!current())return;
        if(result?.success!==true||!Array.isArray(result.sensors))throw new Error('Unexpected soil sensor response');
        const sensors=result.sensors.slice(0,32), refreshedAt=Date.now();
        cache={sensors,views:sensors.map(sensor=>moistureView(sensor,refreshedAt)).filter(Boolean),environment:result.environment??null};
        break;
      }catch(error){
        if(!current())return;
        const transient=transientMoistureError(error);
        const diagnostic=moistureConnectionDiagnostic(error,performance.now()-requestStarted);
        cache=error?.status===401||error?.status===403 ? {failed:true,diagnostic} : cache?.sensors ? {...cache,retained:true,diagnostic} : attempt===0&&transient ? null : {failed:true,diagnostic};
        if(attempt!==0||!transient)break;
        if(cache?.retained){render();window.renderPlantShelfLiveSummary?.();}
      }finally{
        clearTimeout(timer);
        job.controller.signal.removeEventListener('abort',abort);
      }
      await new Promise(resolve=>{
        const timer=setTimeout(()=>{job.cancelWait=null;resolve();},650);
        job.cancelWait=()=>{clearTimeout(timer);job.cancelWait=null;resolve();};
      });
      if(!current()||!canRefresh())return;
    }
    if(current()){render();window.renderPlantShelfLiveSummary?.();}
  })();
  try{await job.work;}finally{if(inFlight===job)inFlight=null;}
}

function applyView(){
  render();
  if(canRefresh()){
    refresh();
    if(interval===null)interval=setInterval(()=>{if(!document.hidden)refresh();},5*60*1000);
  }else {if(inFlight)stopMoistureRefresh();if(interval!==null){clearInterval(interval);interval=null;}}
}

if(typeof window!=='undefined'){
  for(const root of roots()){
    root.addEventListener?.('click',event=>openMoistureDetails(event,root));
    installGraphInteractions(root);
  }
  const dialog=soilDialog();
  dialog?.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  dialog?.addEventListener('close',()=>{
    dialog.replaceChildren();
    const previous=lastMoistureButton;lastMoistureButton=null;
    if(!previous||!isOwner()||!isVisible(previous.root))return;
    const button=previous.element.isConnected?previous.element:[...previous.root.querySelectorAll('[data-moisture-details]')].find(item=>item.dataset.moistureDetails===previous.id);
    button?.focus({preventScroll:true});
  });
  window.roggyLivePlantSensorSummaries = speciesId => isOwner() ? viewsOf().filter(view=>view.speciesIds.includes(speciesId)) : [];
  window.addEventListener('roggy-auth',()=>{
    if(!isOwner()){stopMoistureRefresh();cache=null;lastMoistureButton=null;closeMoistureDetails();window.renderPlantShelfLiveSummary?.();}
    applyView();
  });
  window.addEventListener('roggy-page', applyView);
  const roomList=document.getElementById('deviceRooms');
  if(roomList&&typeof MutationObserver!=='undefined'){
    new MutationObserver(()=>{
      const mount=deviceMoisture();
      if(mount)render();
    }).observe(roomList,{childList:true});
  }
  document.addEventListener('visibilitychange',applyView);
  document.getElementById('plantsRefresh')?.addEventListener('click',()=>refresh());
  applyView();
}
