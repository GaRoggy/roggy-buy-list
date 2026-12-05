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

function plantTitle(value){
  const match=String(value||'').trim().match(/^pot\s+([1-9]\d{0,2})\s*[:\u2013\u2014-]\s*(.+)$/iu);
  return match?{name:match[2].trim(),pot:match[1]}:{name:String(value||'').trim()||'Soil sensor',pot:null};
}

export function graphMarkup(view, compact=false) {
  const TIME = 24*60*60*1000, x = at => 43 + (at-view.left)/WINDOW_MS*417, y = value => 143 - value*1.24;
  const grid = [0,25,50,75,100].map(value=>'<line class="plant-moisture-grid" x1="43" x2="460" y1="'+y(value)+'" y2="'+y(value)+'"/>'+(!compact||value%50===0?'<text x="36" y="'+(y(value)+4)+'" text-anchor="end">'+value+'%</text>':'')).join('');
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
  return '<svg class="plant-moisture-chart" viewBox="0 0 474 178" role="img" aria-label="Soil moisture, past four days; '+view.history.length+' recorded reading'+(view.history.length===1?'':'s')+(view.threshold===null?'':'; '+view.thresholdStatus+' watering check line '+fmtPercent(view.threshold))+movementLabel+'">'+grid+labels+areas+threshold+segmentStrokes+dots+movement+'</svg>';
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
  return '<article class="plant-moisture-card" data-series="'+index%3+'"><header class="plant-moisture-card-head"><div><span class="eyebrow">'+esc(roomLabel(view.room))+(plant.pot?' · Pot '+plant.pot:'')+'</span><h3>'+esc(plant.name)+'</h3><p>'+esc(battery)+typeNote+batteryTime+'</p>'+rating+'</div><div class="plant-moisture-latest">'+current+'</div></header><figure><figcaption>Soil moisture · last 4 days <small>10-minute intervals</small></figcaption>'+graphMarkup(view)+'<p class="plant-moisture-key-row">'+hint+'</p>'+basis+(empty?'<p class="plant-moisture-note">'+esc(empty)+'</p>':'')+movedNote+'</figure></article>';
}

export function compactMoistureMarkup(view,index=0){
  const plant=plantTitle(view.name);
  const value=view.current?fmtPercent(view.current.value):'—';
  const readable=view.current?(view.stale?'last known ':'current ')+value:'no soil reading yet';
  return '<article class="plant-moisture-card plant-moisture-compact" data-series="'+index%3+'"><button type="button" class="plant-moisture-open" aria-label="'+esc(plant.name+', '+readable+'; open soil sensor details')+'" aria-haspopup="dialog" data-moisture-details="'+esc(view.id)+'"><span class="plant-moisture-compact-head"><strong>'+esc(plant.name)+'</strong><span class="plant-moisture-compact-value'+(view.stale?' is-stale':'')+'">'+esc(value)+'</span></span>'+graphMarkup(view,true)+'</button></article>';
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
  renderEnvironment(visible);
  for(const root of roots()){
    root.hidden = !visible;
    if(!visible){root.replaceChildren();continue;}
    const title=root.id==='homeLiveMoisture'?'<h3 class="plant-moisture-sr-only" id="homeLiveMoistureTitle">Soil moisture</h3>':'';
    const focused=document.activeElement,restore=root.contains?.(focused)?focused?.dataset?.moistureDetails:null;
    const renderCard=root.id==='devicesLiveMoisture'?cardMarkup:compactMoistureMarkup;
    root.innerHTML=title+(views.length?views.map(renderCard).join(''):'<p class="plant-moisture-note" role="status">'+(cache?.failed?'Live soil sensor data is unavailable right now.':cache?'No live soil sensors are reporting.':'Loading live soil sensor data.')+'</p>');
    if(restore&&!soilDialog()?.open)[...(root.querySelectorAll?.('[data-moisture-details]')||[])].find(button=>button.dataset.moistureDetails===restore)?.focus({preventScroll:true});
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
  for(const root of roots())root.addEventListener?.('click',event=>openMoistureDetails(event,root));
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
    if(!isOwner()){generation++;cache=null;inFlight=null;lastMoistureButton=null;closeMoistureDetails();window.renderPlantShelfLiveSummary?.();}
    applyView();
  });
  window.addEventListener('roggy-page', applyView);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)applyView();});
  document.getElementById('plantsRefresh')?.addEventListener('click',()=>refresh());
  applyView();
}
