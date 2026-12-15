import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {environmentView, moistureView, WINDOW_MS, SAMPLE_MS} from '../../plant-moisture-model.mjs';
import {measuredCurve,nearestMeasurement,formatTimeseriesTooltip,graphMarkup,cardMarkup,compactMoistureMarkup,moistureDetailsMarkup,climateHomeMarkup,climateDevicesMarkup,moistureGraphTheme,graphThemeName} from '../../plant-moisture.js';
import {adaptiveAxis,renderTimeseriesSvg,TIMESERIES_THEMES} from '../../soil-timeseries-graph.mjs';

const now=Date.parse('2026-12-05T04:00:00Z'), at=h=>new Date(now+h*3600000).toISOString();
const fixture={id:'test_shared_pot',name:'Shared test pot',room:'living_room',placementAt:at(-18),wateringThreshold:30,
  battery:{at:at(-20),percent:100},batteryType:'1 AA',batteryRatedLifeYears:3,samples:[
    {at:at(-92),moisture:55},{at:at(-19),moisture:0},{at:at(-18),moisture:65},{at:at(-17.8),moisture:61},
    {at:at(-10),moisture:80,quality:'suspect'},{at:at(-5),moisture:40},{at:at(-1),moisture:0},
    {at:at(1),moisture:9},{at:'invalid',moisture:34},{at:at(-7),moisture:'30'}],
  current:{at:at(-5),moisture:42}};

test('96h window excludes airborne, suspect, future, malformed readings and preserves real in-soil zero',()=>{
  const v=moistureView(fixture,now);
  assert.equal(v.left,now-WINDOW_MS);
  assert.deepEqual(v.history.map(p=>p.value),[65,61,42,0]);
  assert.deepEqual(v.segments.map(group=>group.length),[2,1,1]);
  assert.equal(v.current.value,0);
  assert.equal(v.battery.value,100);
  assert.equal(v.batteryType,'1 AA');
  assert.equal(v.batteryRatedLifeYears,3);
  assert.ok(v.incomplete);
});

test('missing placement, battery or threshold is not substituted; sparse sensors do not bridge holes',()=>{
  const v=moistureView({...fixture,placementAt:null,battery:{at:at(-1),percent:null},batteryType:'wrong',wateringThreshold:null},now);
  assert.equal(v.history.length,0);
  assert.equal(v.current,null);
  assert.equal(v.battery,null);
  assert.equal(v.batteryType,null);
  assert.equal(v.batteryRatedLifeYears,null);
  assert.equal(moistureView({...fixture,batteryRatedLifeYears:'3'},now).batteryRatedLifeYears,null);
  assert.doesNotMatch(graphMarkup(v),/class="plant-moisture-threshold"/);
  const s=moistureView({...fixture,current:null,samples:[{at:at(-4),moisture:68}]},now);
  assert.ok(s.stale);
  assert.ok(s.incomplete);
  assert.doesNotMatch(graphMarkup(s),/<polyline/);
});

test('explicit unavailable reports separate close samples and never become a fake zero',()=>{
  const v=moistureView({...fixture,current:null,samples:[{at:at(-3),moisture:62},{at:at(-2.5),moisture:null},{at:at(-2),moisture:58},{at:at(-1),moisture:null}]},now);
  assert.deepEqual(v.history.map(p=>p.value),[62,58]);
  assert.deepEqual(v.segments.map(group=>group.length),[1,1]);
  assert.ok(v.unavailable);
  assert.ok(v.stale);
  assert.match(cardMarkup(v),/Last reading/);
  assert.doesNotMatch(graphMarkup(v),/<polyline/);
});

test('10-minute buckets use actual newest points, skip missing slots, and retain a relocation break within a slot',()=>{
  const base=Date.parse('2026-12-05T03:00:00Z'), stamp=m=>new Date(base+m*60000).toISOString();
  const v=moistureView({...fixture,placementAt:stamp(0),current:null,samples:[{at:stamp(1),moisture:70},{at:stamp(8),moisture:65},{at:stamp(9),moisture:43},{at:stamp(17),moisture:41},{at:stamp(36),moisture:38},{at:stamp(37),moisture:37}],events:[{at:stamp(9),kind:'sensor_moved'}]},now);
  assert.equal(SAMPLE_MS,600000);
  assert.deepEqual(v.history.map(p=>[p.at,p.value]),[[base+8*60000,65],[base+9*60000,43],[base+17*60000,41],[base+37*60000,37]]);
  assert.deepEqual(v.segments.map(s=>s.length),[1,2,1]);
  assert.equal(graphMarkup(v).match(/<circle class="plant-moisture-point/g).length,1);
});

test('each pot uses its own threshold metadata and untrusted evidence prose is escaped',()=>{
  const raw=moistureView({...fixture,wateringThreshold:29,wateringThresholdBasis:{status:'provisional',text:'Uncalibrated <note>'}},now);
  const calibrated=moistureView({...fixture,wateringThreshold:37,wateringThresholdBasis:{status:'calibrated',text:'Observed dry-down'}},now);
  assert.match(cardMarkup(raw),/29% \(provisional\)/);
  assert.match(cardMarkup(raw),/Uncalibrated &lt;note&gt;/);
  assert.match(cardMarkup(calibrated),/37% \(calibrated\)/);
  assert.match(graphMarkup(calibrated),/calibrated watering check line 37%/);
});

test('probe movement is marked without classifying it as watering or connecting unlike placements',()=>{
  const v=moistureView({...fixture,current:{at:at(-1),moisture:13.59},samples:[{at:at(-2),moisture:5.77},{at:at(-1),moisture:13.59}],events:[{at:at(-1),kind:'sensor_moved'},{at:at(-1),kind:'sensor_moved'},{at:at(-2),kind:'watering'},{at:at(3),kind:'sensor_moved'}]},now);
  assert.deepEqual(v.history.map(p=>p.value),[5.77,13.59]);
  assert.deepEqual(v.segments.map(group=>group.length),[1,1]);
  assert.deepEqual(v.moveEvents,[Date.parse(at(-1))]);
  const html=cardMarkup(v);
  assert.match(html,/Probe moved <time/);
  assert.match(html,/class="plant-moisture-moved soil-slide-move"/);
  assert.match(html,/probe moved 1 time/);
  assert.doesNotMatch(html,/watered|watering event|<polyline/);
});

test('shared pot card shows escaped title, accessible 4d graph, red provisional threshold text and battery description',()=>{
  const v=moistureView({...fixture,name:'Pothos & violet <strong>'},now);
  const html=cardMarkup(v), graph=graphMarkup(v);
  assert.match(html,/Pothos &amp; violet &lt;strong&gt;/);
  assert.match(html,/Living Room/);
  assert.match(html,/Battery: 100% · 1 AA/);
  assert.match(html,/Rated up to 3 years \(varies with use\)/);
  assert.match(html,/https:\/\/www\.thirdreality\.com\/products\/soil-moisture-sensor-gen2-6-pack/);
  assert.doesNotMatch(html,/remaining life|years remaining/);
  assert.match(html,/Check soil before watering · 30% \(provisional\)/);
  assert.match(graph,/role="img"/);
  assert.match(graph,/x1="46" x2="462" y1="135.700" y2="135.700"/);
  assert.match(graph,/4d ago.*3d ago.*2d ago.*1d ago.*Now/);
  assert.equal(graph.match(/<polyline/g)?.length||0,0);
  assert.equal((graph.match(/class="soil-slide-area"/g)||[]).length,0);
});

test('sensor identities use stable adaptive graph roles and CSS-token gradient stops',()=>{
  assert.equal(graphThemeName({id:'pothos_flame_violet'},0),'primary');
  assert.equal(graphThemeName({id:'solo_pothos'},1),'secondary');
  assert.equal(graphThemeName({id:'begonia_maculata'},0),'tertiary');
  const unknown={id:'sensor_future_4',name:'Future sensor'};
  assert.equal(graphThemeName(unknown,0),graphThemeName(unknown,2));
  assert.ok(moistureGraphTheme(unknown).role);
  const html=cardMarkup(moistureView({...fixture,id:'pothos_flame_violet'},now));
  assert.match(html,/data-theme="primary"/);
  assert.match(html,/stop-color="var\(--chart-primary-gradient-start,/);
  assert.match(html,/stop-color="var\(--chart-primary-area,/);
});

test('actual site includes one Home, one Plants, and one Devices mount, one shared module and the static PWA wires',async()=>{
  const open=path=>readFile(new URL(path,import.meta.url),'utf8');
  const [html,sw,files,css]=await Promise.all([open('../../index.html'),open('../../sw.js'),open('../../scripts/static-files.mjs'),open('../../plant-moisture.css')]);
  assert.match(html,/<div id="homeTranscriptHost"[^>]*>.*<section id="homeLiveMoisture"[^>]*hidden><\/section>\s*<\/main>/s);
  assert.match(html,/<section id="devicesPage"[^>]*>.*<section id="devicesLiveMoisture"[^>]*hidden/s);
  assert.match(html,/id="deviceMoistureFallbackTitle">Living Room<\/h3>/);
  assert.match(html,/<section id="plantsPage"[^>]*>.*<section id="plantsLiveMoisture"[^>]*hidden/s);
  assert.equal(html.match(/src="visualization-theme.js\?v=1"/g).length,1);
  assert.ok(html.indexOf('visualization-theme.js')<html.indexOf('styles.css'));
  assert.equal(html.match(/href="plant-moisture.css\?v=10"/g).length,1);
  assert.equal(html.match(/href="lighting.css\?v=2"/g).length,1);
  assert.equal(html.match(/src="plant-moisture.js\?v=12"/g).length,1);
  assert.match(css,/--soil-coral:var\(--status-watering,#FB7185\)/i);
  assert.match(css,/\.plant-moisture-threshold\{stroke:var\(--soil-threshold-color/);
  for(const f of ['plant-moisture.js','plant-moisture.css','plant-moisture-model.mjs','soil-timeseries-graph.mjs']){assert.ok(sw.includes(f));assert.ok(files.includes(f));}
  assert.doesNotMatch(html,/test_shared_pot/);
  assert.match(html,/<p id="homeDate"><\/p><p id="homeEnvironmentReadings"[^>]*hidden>/);
  assert.match(html,/<section id="devicesEnvironmentReadings"[^>]*hidden>/);
  assert.match(html,/<dialog id="soilMoistureDialog"[^>]+aria-labelledby="soilMoistureDialogTitle"/);
  assert.match(sw,/"plant-moisture.js\?v=12"/);
  assert.match(sw,/"plant-moisture.css\?v=10"/);
  assert.match(sw,/"soil-timeseries-graph.mjs\?v=3"/);
  assert.match(sw,/roggy-lists-v128/);
});

test('owner gate opens real endpoint once for both views, clears data and ignores late results on sign-out',async()=>{
  const listeners=new Map();
  let signedIn=false, requests=[];
  function node(active){
    return {active,hidden:true,innerHTML:'',replaceChildren(){this.innerHTML='';},
      closest(selector){return !this.active || (selector==='section[hidden]'&&this.hidden) ? {}:null;}};
  }
  const plantTriggers=new Map(), dialogEvents=new Map();
  const dialog={innerHTML:'',open:false,addEventListener:(type,listener)=>dialogEvents.set(type,listener),
    replaceChildren(){this.innerHTML='';},showModal(){this.open=true;},close(){this.open=false;dialogEvents.get('close')?.();}};
  const plants=Object.assign(node(false),{addEventListener:(type,fn)=>plantTriggers.set(type,fn)}), devices=Object.assign(node(false),{id:'devicesLiveMoisture'}), home=Object.assign(node(true),{id:'homeLiveMoisture'});
  const homeClimate=Object.assign(node(true),{id:'homeEnvironmentReadings'}), devicesClimate=Object.assign(node(false),{id:'devicesEnvironmentReadings'});
  globalThis.window={addEventListener:(event,fn)=>listeners.set(event,fn),roggyLights:{allowed:()=>signedIn,fetch:(path,options)=>new Promise(resolve=>requests.push({path,options,resolve}))}};
  let living={querySelector(){return null;},append(root){root.parentElement=this;}};
  const roomList={},parking={hidden:true,append(root){root.parentElement=this;}};
  let notifyRoomChange;
  globalThis.MutationObserver=class {constructor(cb){notifyRoomChange=cb;} observe(target){assert.equal(target,roomList);}};
  globalThis.document={hidden:false,getElementById:id=>id==='smart-room-living_room'?living:id==='deviceRooms'?roomList:id==='deviceMoistureParking'?parking:id==='plantsLiveMoisture'?plants:id==='devicesLiveMoisture'?devices:id==='homeLiveMoisture'?home:id==='homeEnvironmentReadings'?homeClimate:id==='devicesEnvironmentReadings'?devicesClimate:id==='soilMoistureDialog'?dialog:null,createElement:tag=>({tagName:tag,dataset:{},children:[],append(...items){this.children.push(...items);for(const item of items)if(item&&typeof item==='object')item.parentElement=this;},querySelector(){return null;}}),addEventListener:()=>{}};
  const drain=()=>new Promise(resolve=>setImmediate(resolve));
  try{
    await import('../../plant-moisture.js?mount=synthetic');
    assert.equal(requests.length,0);
    signedIn=true; listeners.get('roggy-auth')(); listeners.get('roggy-page')();
    assert.equal(requests.length,1);
    assert.equal(requests[0].path,'/api/plants/moisture');
    const liveNow=Date.now();
    const soloPothos={...fixture,id:'solo_pothos',name:'Solo Pothos test pot',speciesIds:['pothos'],placementAt:new Date(liveNow-9000).toISOString(),samples:[],current:{at:new Date(liveNow-1000).toISOString(),moisture:43},battery:null};
    const otherSensor={...fixture,id:'other_pot',name:'Separate test pot',speciesIds:['begonia-maculata'],placementAt:new Date(liveNow-9000).toISOString(),samples:[],current:null,battery:null};
    requests[0].resolve({success:true,environment:{name:'Test indoor climate',temperature:{value:21,unit:'°C',at:new Date(liveNow-1000).toISOString()},humidity:{value:48,unit:'%',at:new Date(liveNow-1000).toISOString()},battery:{percent:73,at:new Date(liveNow-1000).toISOString()}},sensors:[{...fixture,placementAt:new Date(liveNow-9000).toISOString(),current:{at:new Date(liveNow-1000).toISOString(),moisture:63},battery:{at:new Date(liveNow-1000).toISOString(),percent:98},speciesIds:['pothos','flame-violet']},otherSensor,soloPothos]});
    await drain();
    assert.notEqual(plants.innerHTML,devices.innerHTML);
    assert.doesNotMatch(plants.innerHTML,/Battery:|Manufacturer specs|Check soil before watering/);
    assert.match(home.innerHTML,/id="homeLiveMoistureTitle">Soil moisture/);
    assert.equal(home.innerHTML.split('</h3>').at(-1).replaceAll('homeLiveMoisture-', 'soil-'),plants.innerHTML);
    assert.match(devices.innerHTML,/<dt>Battery<\/dt><dd>98%/);
    assert.match(homeClimate.innerHTML,/69.8 °F/);
    assert.match(homeClimate.innerHTML,/48% RH/);
    assert.doesNotMatch(homeClimate.innerHTML,/Test indoor climate|Battery/);
    assert.match(devicesClimate.innerHTML,/Test indoor climate/);
    assert.match(devicesClimate.innerHTML,/73%/);
    assert.match(devicesClimate.innerHTML,/<time datetime=/);
    assert.match(plants.innerHTML,/63%/);
    assert.match(plants.innerHTML,/Separate test pot/);
    assert.match(plants.innerHTML,/no soil reading yet/);
    assert.match(plants.innerHTML,/Solo Pothos test pot/);
    assert.equal((plants.innerHTML.match(/aria-haspopup="dialog"/g)||[]).length,3);
    assert.equal((devices.innerHTML.match(/class="device-environment-card"/g)||[]).length,3);
    assert.match(devices.innerHTML,/Reporting/);
    assert.match(devices.innerHTML,/Awaiting reading/);
    assert.equal(devices.parentElement.parentElement,living);
    living=null; notifyRoomChange();
    assert.equal(devices.parentElement,parking);
    assert.ok(parking.hidden);
    assert.ok(devices.hidden);
    assert.equal(devices.innerHTML,'');
    living={querySelector(){return null;},append(root){root.parentElement=this;}}; notifyRoomChange();
    assert.equal(devices.parentElement.parentElement,living);
    assert.ok(parking.hidden);
    assert.ok(!devices.hidden);
    assert.match(devices.innerHTML,/Reporting/);
    assert.doesNotMatch(devices.innerHTML,/<svg|<figure|63%|data-moisture-details/);
    assert.deepEqual(window.roggyLivePlantSensorSummaries('pothos').map(v=>v.id),['test_shared_pot','solo_pothos']);
    assert.deepEqual(window.roggyLivePlantSensorSummaries('flame-violet').map(v=>v.id),['test_shared_pot']);
    assert.deepEqual(window.roggyLivePlantSensorSummaries('begonia-maculata').map(v=>v.id),['other_pot']);
    const trigger={dataset:{moistureDetails:'test_shared_pot'},isConnected:true,focus(){}};
    plants.active=true;plantTriggers.get('click')({target:{closest:()=>trigger}});
    assert.ok(dialog.open);
    assert.match(dialog.innerHTML,/Battery<\/dt><dd>98%/);
    dialog.close();
    assert.equal(dialog.innerHTML,'');
    plantTriggers.get('click')({target:{closest:()=>trigger}});
    assert.ok(dialog.open);
    listeners.get('roggy-page')();
    signedIn=false; listeners.get('roggy-auth')();
    assert.ok(home.hidden&&plants.hidden&&devices.hidden);
    requests[1].resolve({success:true,sensors:[fixture]});
    await drain();
    assert.equal(plants.innerHTML,'');
    assert.equal(devices.innerHTML,'');
    assert.equal(home.innerHTML,'');
    assert.ok(homeClimate.hidden&&devicesClimate.hidden);
    assert.equal(homeClimate.innerHTML,'');
    assert.equal(devicesClimate.innerHTML,'');
    assert.equal(dialog.innerHTML,'');
    assert.equal(dialog.open,false);
    assert.deepEqual(window.roggyLivePlantSensorSummaries('pothos'),[]);
  } finally {
    signedIn=false;listeners.get('roggy-auth')?.();
    delete globalThis.window;delete globalThis.document;
  }
});

test('signed-in Plants renderer hides chrysanthemum cards and care lookups without deleting records',async()=>{
  const shelf={innerHTML:'',addEventListener:()=>{}}, status={dataset:{},textContent:''};
  const species=[
    {id:'pothos',common_name:'Pothos',scientific_name:'Epipremnum aureum',image_path:'assets/plants/pothos.jpg',knowledge:{}},
    {id:'chrysanthemum',common_name:'Chrysanthemum',scientific_name:'Chrysanthemum morifolium',image_path:'assets/plants/chrysanthemum.jpg',knowledge:{}},
  ];
  const pots=[{id:'keep_pot',species_id:'pothos',nickname:'Pothos pot'},{id:'hide_pot',species_id:'chrysanthemum',nickname:'Chrysanthemum pot'}];
  const queries=[];
  const source={from(table){
    const rows=table==='plant_species'?species:table==='plants'?pots:[];
    const q={select(){return q},eq(){return q},order(){return q},is(){return q},limit(){return q},
      in(column,ids){queries.push([table,column,ids]);return q},then(resolve){return Promise.resolve({data:[...rows],error:null}).then(resolve)}};
    return q;
  },auth:{onAuthStateChange:()=>{}}};
  globalThis.window={roggySupabase:source,roggyGetSession:async()=>({data:{session:{user:{id:'test-owner'}}}}),roggyLivePlantSensorSummaries:()=>[]};
  globalThis.document={getElementById:id=>id==='plantsShelf'?shelf:id==='plantsStatus'?status:null};
  try{
    await import('../../plants.js?visible-catalog=synthetic');
    assert.equal(await window.renderPlantsPage(),true);
    assert.match(shelf.innerHTML,/Pothos pot/);
    assert.doesNotMatch(shelf.innerHTML,/Chrysanthemum|hide_pot/i);
    assert.equal((shelf.innerHTML.match(/class="plants-shelf-card"/g)||[]).length,1);
    assert.ok(queries.length>0);
    assert.ok(queries.every(([,column,ids])=>column!=='plant_id'||!ids.includes('hide_pot')));
    const context=await window.roggyPlantQuestionContext('What should I know about my plants?');
    assert.match(context,/Epipremnum aureum/);
    assert.doesNotMatch(context,/Chrysanthemum|hide_pot/i);
    assert.equal(pots.length,2);
  }finally{delete globalThis.MutationObserver;delete globalThis.window;delete globalThis.document;}
});

test('owner-only numbered inventory groups physical pots and keeps independently named plants',async()=>{
  const root={id:'numberedPlantPots',innerHTML:'',hidden:true,addEventListener:()=>{},replaceChildren(){this.innerHTML='';}};
  const shelf={innerHTML:'',addEventListener:()=>{}}, status={dataset:{},textContent:''};
  const species=[
    {id:'example-a',common_name:'Example alpha',scientific_name:'Alpha example',image_path:null,knowledge:{}},
    {id:'example-b',common_name:'Example beta',scientific_name:'Beta example',image_path:null,knowledge:{}},
  ];
  const pots=[
    {id:'a1',species_id:'example-a',nickname:'Pot 10: Twin A',notes:'Private <note>'},
    {id:'a2',species_id:'example-a',nickname:'Pot 10: Twin B'},
    {id:'a3',species_id:'example-a',nickname:'Pot 3: Alpha'},
    {id:'b1',species_id:'example-b',nickname:'Pot 3: Beta'},
    {id:'c1',species_id:'example-b',nickname:'An unnumbered tray'},
  ];
  const listeners=new Map();
  let owner=true;
  const source={from(table){
    const rows=table==='plant_species'?species:table==='plants'?pots:[];
    const q={select(){return q},eq(){return q},order(){return q},is(){return q},limit(){return q},in(){return q},
      then(resolve){return Promise.resolve({data:[...rows],error:null}).then(resolve)}};
    return q;
  },auth:{onAuthStateChange:()=>{}}};
  const sensor={id:'demo_pot_3',name:'Pot 3: Synthetic shared sensor',current:{value:58}};
  const notAssigned={id:'other_sensor',name:'Other room',current:{value:99}};
  globalThis.window={
    addEventListener:(name,fn)=>listeners.set(name,fn),
    roggySupabase:source,
    roggyGetSession:async()=>({data:{session:{user:{id:'demo-owner'}}}}),
    roggyLights:{allowed:()=>owner},
    roggyLivePlantSensorSummaries:()=>[sensor,notAssigned],
  };
  globalThis.document={getElementById:id=>id==='plantsShelf'?shelf:id==='plantsStatus'?status:id==='numberedPlantPots'?root:null};
  try{
    await import('../../plants.js?numbered-pots=synthetic');
    assert.equal(await window.renderPlantsPage(),true);
    assert.equal(root.hidden,false);
    assert.match(root.innerHTML,/2 pots · 4 plants/);
    assert.match(root.innerHTML,/<h4>Pot 3<\/h4>.*Alpha.*Beta.*<h4>Pot 10<\/h4>.*Twin A.*Twin B/s);
    assert.equal((root.innerHTML.match(/58.0% raw moisture/g)||[]).length,1);
    assert.doesNotMatch(root.innerHTML,/99|unnumbered tray|<note>/);
    assert.match(root.innerHTML,/Private &lt;note&gt;/);
    assert.doesNotMatch(shelf.innerHTML,/<img src=""/);
    assert.match(shelf.innerHTML,/No photo/);
    assert.match(shelf.innerHTML,/<b>Pot 3: Beta<\/b><small>[^<]*58.0% raw moisture<\/small><\/span><div[^>]*>.*?Live soil sensor/s);
    assert.match(shelf.innerHTML,/<b>Pot 10: Twin A<\/b><small>[^<]*No soil reading<\/small><\/span><div[^>]*>.*?No sensor connected/s);
    const context=await window.roggyPlantQuestionContext('What should I know about my plants?');
    assert.match(context,/Pot 3: Beta: sensor Pot 3: Synthetic shared sensor; soil moisture 58.0% raw moisture/);
    assert.doesNotMatch(context,/58.0% calibrated/);
    owner=false;listeners.get('roggy-auth')({detail:{signedIn:false}});
    assert.equal(root.innerHTML,'');
    assert.equal(root.hidden,true);
    await window.renderPlantsPage();
    assert.equal(root.innerHTML,'');
  } finally{delete globalThis.window; delete globalThis.document;}
});

test('climate display validates source units, retains real zeros and does not invent unavailable values',()=>{
  const v=environmentView({name:'Sensor <demo>',room:'example_room',
    temperature:{value:0,unit:'°C',at:at(-1)},humidity:{value:0,unit:'%',at:at(-4)},battery:{percent:0,at:at(-2)}},now);
  assert.equal(v.temperature.value,32);
  assert.equal(v.humidity.value,0);
  assert.ok(v.humidity.stale);
  assert.equal(v.battery.value,0);
  assert.match(climateHomeMarkup(v),/Last known indoor/);
  assert.match(climateHomeMarkup(v),/32 °F/);
  assert.match(climateHomeMarkup(v),/0% RH/);
  assert.match(climateDevicesMarkup(v),/Sensor &lt;demo&gt;/);
  assert.match(climateDevicesMarkup(v),/<dt>Battery<\/dt><dd>0%<\/dd>/);
  assert.match(climateDevicesMarkup(v),/Last known · <time datetime=/);
  const invalid=environmentView({temperature:{value:80,unit:'Kelvin',at:at(-1)},humidity:{value:null,unit:'%',at:at(-1)},battery:{percent:75,at:at(1)}},now);
  assert.equal(invalid.temperature,null);
  assert.equal(invalid.humidity,null);
  assert.equal(invalid.battery,null);
  assert.match(climateHomeMarkup(invalid),/Indoor readings unavailable/);
  assert.doesNotMatch(climateHomeMarkup(invalid),/0%|0 °F/);
});

test('compact soil graph has no inline metadata or pot number; dialog contains original facts and safety context',()=>{
  const view=moistureView({...fixture,name:'Pot 12: Example shared plants',wateringThresholdBasis:{status:'provisional',text:'Example basis <detail>'},events:[{at:at(-1),kind:'sensor_moved'}]},now);
  const compact=compactMoistureMarkup(view), popup=moistureDetailsMarkup(view), device=cardMarkup(view);
  assert.match(compact,/aria-haspopup="dialog"/);
  assert.match(compact,/<strong>Example shared plants<\/strong>/);
  assert.match(compact,/plant-moisture-compact-value">0<span class="soil-slide-unit">%/);
  assert.match(compact,/class="plant-moisture-threshold soil-slide-threshold"/);
  assert.match(compact,/4d ago.*3d ago.*2d ago.*1d ago.*Now/);
  assert.match(compact,/role="group" tabindex="0" data-soil-graph/);
  assert.match(compact,/class="soil-slide-tooltip" role="tooltip"/);
  assert.match(compact,/class="plant-moisture-open[^>]*>[\s\S]*?<\/button><div class="soil-slide-plot-wrap"/);
  assert.doesNotMatch(compact,/Pot 12|Battery|Living Room|10-minute intervals|Example basis|Check soil before watering/);
  assert.match(popup,/<h2 id="soilMoistureDialogTitle">Example shared plants<\/h2>/);
  assert.match(popup,/<form method="dialog">/);
  assert.match(popup,/<dt>Pot<\/dt><dd>Pot 12<\/dd>/);
  for(const fact of ['Living Room','Latest moisture','10-minute intervals','30% (provisional)','Example basis &lt;detail&gt;','1 AA','Manufacturer specs','Probe moved','Blank areas'])assert.ok(popup.includes(fact),fact);
  assert.match(device,/<h3>Example shared plants<\/h3>/);
  assert.match(device,/Living Room · Pot 12/);
  assert.match(device,/Battery: 100%/);
});

test('presentation plots preserve real gaps, sparse points, distinct gradients and threshold semantics',()=>{
  const render=(input,key='home-0')=>compactMoistureMarkup(moistureView(input,now),0,key);
  const split=render({...fixture,name:'Pot 9: Example',events:[{at:at(-1),kind:'sensor_moved'}]});
  assert.equal((split.match(/class="plant-moisture-trend soil-slide-trend"/g)||[]).length,1);
  assert.equal((split.match(/class="soil-slide-area"/g)||[]).length,0);
  assert.doesNotMatch(split,/soil-slide-pillar|<rect[^>]+height="[\d.]+"[^>]*class="soil-slide/);
  assert.equal((split.match(/class="soil-slide-latest-halo"/g)||[]).length,1);
  assert.match(split,/data gaps shown.*provisional watering check line 30%.*probe moved 1 time/);
  assert.doesNotMatch(split,/Pot 9/);
  assert.match(split,/4d ago.*3d ago.*2d ago.*1d ago.*Now/);
  assert.doesNotMatch(split,/url\(#soil-area-home-0-0-test_shared_pot\)/);
  assert.doesNotMatch(render(fixture,'plants-0'),/url\(#soil-area-plants-0-0-test_shared_pot\)/);
  const sparse=render({...fixture,current:null,samples:[{at:at(-4),moisture:62}]});
  assert.match(sparse,/data-coverage="single".*last known 62%/);
  assert.doesNotMatch(sparse,/soil-slide-trend/);
  const empty=render({...fixture,current:null,samples:[]});
  assert.match(empty,/data-coverage="empty".*no soil reading yet/);
  assert.doesNotMatch(empty,/soil-slide-trend|soil-slide-pillar|soil-slide-end/);
});

test('initial transient retry stays quiet, retained data becomes stale, and sign-out cancels retry',async()=>{
  const listeners=new Map();
  const requests=[];
  const home={id:'homeLiveMoisture',hidden:true,innerHTML:'',closest(){return this.hidden?{}:null},replaceChildren(){this.innerHTML=''}};
  let owner=true;
  globalThis.document={hidden:false,getElementById:id=>id===home.id?home:null,addEventListener:()=>{}};
  globalThis.window={addEventListener:(type,fn)=>listeners.set(type,fn),roggyLights:{allowed:()=>owner,fetch:(path,options)=>new Promise((resolve,reject)=>requests.push({options,resolve,reject}))}};
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  try{
    await import('../../plant-moisture.js?retry=synthetic');
    const t=Date.now(), sensor={id:'fresh',name:'Synthetic live',placementAt:new Date(t-5000).toISOString(),current:{at:new Date(t-1000).toISOString(),moisture:37}};
    requests[0].reject(Object.assign(new Error('gateway'),{status:503}));
    await delay(30);
    assert.match(home.innerHTML,/Loading live soil sensor data/);
    await delay(675);
    assert.equal(requests.length,2);
    requests[1].resolve({success:true,sensors:[sensor]});
    await delay(20);
    assert.match(home.innerHTML,/current 37%/);
    listeners.get('roggy-page')();
    requests[2].reject(new TypeError('network'));
    await delay(30);
    assert.match(home.innerHTML,/last known 37%/);
    assert.doesNotMatch(home.innerHTML,/unavailable right now/);
    owner=false;
    listeners.get('roggy-auth')();
    await delay(675);
    assert.equal(home.innerHTML,'');
    assert.equal(home.hidden,true);
    assert.equal(requests.length,3);
    owner=true;listeners.get('roggy-auth')();
    requests[3].reject(Object.assign(new Error('unauthorized'),{status:401}));
    await delay(675);
    assert.equal(requests.length,4);
    assert.match(home.innerHTML,/unavailable right now/);
  }finally{owner=false;listeners.get('roggy-auth')?.();delete globalThis.window;delete globalThis.document;}
});

test('successful empty response remains distinct from an unavailable route',async()=>{
  const listeners=new Map(),home={id:'homeLiveMoisture',hidden:false,innerHTML:'',closest(){return this.hidden?{}:null},replaceChildren(){this.innerHTML='';}};
  let owner=true,requests=0;
  globalThis.document={hidden:false,activeElement:null,getElementById:id=>id===home.id?home:null,addEventListener:()=>{}};
  globalThis.window={addEventListener:(type,fn)=>listeners.set(type,fn),roggyLights:{allowed:()=>owner,fetch:async()=>{requests++;return {success:true,sensors:[],environment:null};}}};
  try{
    await import('../../plant-moisture.js?empty-response=synthetic');
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(requests,1);
    assert.match(home.innerHTML,/No live soil sensors are reporting/);
    assert.doesNotMatch(home.innerHTML,/unavailable right now|plant-moisture-connection-details/);
  }finally{owner=false;listeners.get('roggy-auth')?.();delete globalThis.window;delete globalThis.document;}
});

test('unavailable route exposes only sanitized status category and elapsed time',async()=>{
  const listeners=new Map(),home={id:'homeLiveMoisture',hidden:false,innerHTML:'',closest(){return this.hidden?{}:null},replaceChildren(){this.innerHTML='';}};
  let owner=true,requests=0;
  globalThis.document={hidden:false,activeElement:null,getElementById:id=>id===home.id?home:null,addEventListener:()=>{}};
  globalThis.window={addEventListener:(type,fn)=>listeners.set(type,fn),roggyLights:{allowed:()=>owner,fetch:async()=>{requests++;throw Object.assign(new Error('sensitive upstream body'),{status:404,code:'SMART_HOME_ROUTE_NOT_FOUND'});}}};
  try{
    await import('../../plant-moisture.js?route-diagnostic=synthetic');
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(requests,1);
    assert.match(home.innerHTML,/Live soil sensor data is unavailable right now/);
    assert.match(home.innerHTML,/<summary>Connection details<\/summary>/);
    assert.match(home.innerHTML,/Route not found; HTTP 404 · \d+\.\d s/);
    assert.doesNotMatch(home.innerHTML,/SMART_HOME_ROUTE_NOT_FOUND|sensitive upstream body|Bearer|\/api\/plants\/moisture/);
  }finally{owner=false;listeners.get('roggy-auth')?.();delete globalThis.window;delete globalThis.document;}
});

test('monotone trend hits every actual observation without overshooting a local rise, fall or flat',()=>{
  const input=[[0,60],[1,30],[13,25],[14,25],[17,70],[18,40],[100,80]];
  const svg=measuredCurve(input);
  assert.match(svg,/^M0\.000 60\.000/);
  const segments=[...svg.matchAll(/C([\d. -]+)/g)].map(x=>x[1].trim().split(' ').map(Number));
  assert.equal(segments.length,input.length-1);
  segments.forEach(([x1,y1,x2,y2,x,y],i)=>{
    const [ax,ay]=input[i], [bx,by]=input[i+1], lo=Math.min(ay,by),hi=Math.max(ay,by);
    assert.deepEqual([x,y],[bx,by]); assert.ok(ax<=x1&&x1<=x2&&x2<=bx);
    assert.ok(lo<=y1&&y1<=hi&&lo<=y2&&y2<=hi);
    assert.ok(ay<=by?y1<=y2:y1>=y2);
  });
});

test('dense four-day history renders one closed segment fill and a fixed number of stroke layers',()=>{
  const samples=Array.from({length:574},(_,i)=>({at:new Date(now-(574-i)*SAMPLE_MS).toISOString(),moisture:(i*3)%92+3}));
  const view=moistureView({...fixture,placementAt:at(-96),current:null,samples},now);
  const html=compactMoistureMarkup(view);
  assert.doesNotMatch(html,/soil-slide-pillar/);
  assert.equal((html.match(/class="soil-slide-area"/g)||[]).length,1);
  assert.equal((html.match(/class="plant-moisture-trend soil-slide-trend"/g)||[]).length,1);
  assert.equal((html.match(/class="soil-slide-glow soil-slide-/g)||[]).length,3);
  assert.equal((html.match(/class="plant-moisture-point soil-slide-end"/g)||[]).length,1);
  assert.equal((html.match(/class="soil-slide-selection-halo"/g)||[]).length,1);
  assert.ok(view.history.length>=570);
});

test('short gap-separated segments do not render vertical fill columns',()=>{
  const left=now-WINDOW_MS, points=[{at:left,value:51},{at:left+SAMPLE_MS,value:52}];
  const view={id:'narrow-segment',left,history:points,segments:[points],threshold:30,thresholdStatus:'provisional',incomplete:true,moveEvents:[]};
  const compact=renderTimeseriesSvg(view,{key:'narrow-segment'});
  assert.doesNotMatch(compact,/class="soil-slide-area"/);
  assert.match(compact,/class="plant-moisture-trend soil-slide-trend"/);
  const configurable=renderTimeseriesSvg(view,{key:'narrow-segment-fill',minimumAreaWidth:0});
  assert.match(configurable,/class="soil-slide-area"/);
});

test('adaptive and fixed axes keep real values and thresholds inside bounded, readable ranges',()=>{
  const history=[{value:49},{value:51},{value:53}];
  const adaptive=adaptiveAxis(history,44);
  assert.ok(adaptive.min>=0&&adaptive.max<=100);
  assert.ok(adaptive.max-adaptive.min>=28);
  assert.ok(adaptive.min<=44&&adaptive.max>=53);
  assert.ok(adaptive.ticks.length>=4&&adaptive.ticks.length<=6);
  const fixed=adaptiveAxis(history,44,{axisMode:'fixed'});
  assert.deepEqual([fixed.min,fixed.max], [0,100]);
  assert.deepEqual(fixed.ticks,[0,25,50,75,100]);
  assert.deepEqual([adaptiveAxis(history,44,{axisRange:[20,80]}).min,adaptiveAxis(history,44,{axisRange:[20,80]}).max],[20,80]);
  assert.deepEqual([adaptiveAxis([{value:0},{value:100}],50).min,adaptiveAxis([{value:0},{value:100}],50).max],[0,100]);
});

test('time placement follows actual timestamps and the tooltip lookup returns an original sample',()=>{
  const left=now-WINDOW_MS;
  const points=[{at:left,value:41},{at:left+WINDOW_MS*.37,value:52.75},{at:left+WINDOW_MS,value:63}];
  const view={id:'position-test',left,history:points,segments:[points],threshold:35,thresholdStatus:'provisional',incomplete:true,moveEvents:[]};
  const html=renderTimeseriesSvg(view,{key:'time-check',theme:TIMESERIES_THEMES.primary,axisMode:'fixed',accessibleLabel:'test graph'});
  assert.match(html,/M46\.000 /);
  assert.match(html,/C[\d. -]+462\.000 /);
  assert.match(html,/class="soil-slide-area"/);
  assert.strictEqual(nearestMeasurement(view,left+WINDOW_MS*.40),points[1]);
  assert.strictEqual(nearestMeasurement(view,left+WINDOW_MS*1.2),points[2]);
  assert.strictEqual(nearestMeasurement(view,left-WINDOW_MS),points[0]);
  const tooltip=formatTimeseriesTooltip(points[1],{label:'Test sensor',unit:'%',formatValue:value=>value+'%',dateFormatter:{format:()=> 'Dec 5'},timeFormatter:{format:()=> '9:10 AM'}});
  assert.deepEqual(tooltip,{label:'Test sensor',value:'52.75%',date:'Dec 5',time:'9:10 AM',at:points[1].at});
});

test('sensor theme mapping, gradient stops, and chart configuration are reusable',()=>{
  const render=(id,speciesIds=[],index=0)=>compactMoistureMarkup(moistureView({...fixture,id,speciesIds},now),index,'theme-test');
  assert.match(render('pothos_flame_violet'),/data-theme="primary"/);
  assert.match(render('sensor_begonia',['begonia-maculata']),/data-theme="tertiary"/);
  assert.match(render('solo_pothos'),/data-theme="secondary"/);
  const custom=renderTimeseriesSvg({...moistureView(fixture,now),id:'custom'}, {key:'custom',theme:TIMESERIES_THEMES.tertiary,areaOpacity:.22,areaStops:[{offset:0,color:'#CCFBF1',opacity:.5},{offset:100,color:'#0F766E',opacity:0}],strokeStops:[{offset:0,color:'#0F766E'},{offset:100,color:'#5EEAD4'}],lineWidth:2.5,gridOpacity:.08,gridColor:'#778899',thresholdColor:'#F87171',thresholdLabel:'Watering'});
  assert.match(custom,/stop-color="#0F766E"/);
  assert.match(custom,/stop-color="#CCFBF1".*stop-opacity="0\.110"/);
  assert.match(custom,/--soil-line-width:2\.5px/);
  assert.match(custom,/--soil-grid-color:#778899/);
  assert.match(custom,/Watering · 30%/);
});

test('Plants moisture shelf uses three readable desktop columns and stays viewport-bounded on mobile',async()=>{
  const css=await readFile(new URL('../../plant-moisture.css',import.meta.url),'utf8');
  assert.match(css,/#plantsLiveMoisture:not\(\[hidden\]\)\s*\{\s*position:relative;\s*left:50%;\s*width:min\(1200px,calc\(100vw - 40px\)\);\s*transform:translateX\(-50%\);/);
  assert.match(css,/@media\(min-width:640px\)\s*and\s*\(max-width:940px\)\s*\{\s*#plantsLiveMoisture>\.plant-moisture-card:last-child:nth-child\(3\)\s*\{\s*grid-column:1\/-1;\s*justify-self:center;/);
});
