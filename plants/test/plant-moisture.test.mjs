import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moistureView, WINDOW_MS} from '../../plant-moisture-model.mjs';
import {graphMarkup,cardMarkup} from '../../plant-moisture.js';

const now=Date.parse('2026-12-05T04:00:00Z'), at=h=>new Date(now+h*3600000).toISOString();
const fixture={id:'test_shared_pot',name:'Shared test pot',room:'living_room',placementAt:at(-18),wateringThreshold:30,
  battery:{at:at(-20),percent:100},batteryType:'1 AA',batteryRatedLifeYears:3,samples:[
    {at:at(-92),moisture:55},{at:at(-19),moisture:0},{at:at(-18),moisture:65},{at:at(-17),moisture:61},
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

test('probe movement is marked without classifying it as watering or connecting unlike placements',()=>{
  const v=moistureView({...fixture,current:{at:at(-1),moisture:13.59},samples:[{at:at(-2),moisture:5.77},{at:at(-1),moisture:13.59}],events:[{at:at(-1),kind:'sensor_moved'},{at:at(-1),kind:'sensor_moved'},{at:at(-2),kind:'watering'},{at:at(3),kind:'sensor_moved'}]},now);
  assert.deepEqual(v.history.map(p=>p.value),[5.77,13.59]);
  assert.deepEqual(v.segments.map(group=>group.length),[1,1]);
  assert.deepEqual(v.moveEvents,[Date.parse(at(-1))]);
  const html=cardMarkup(v);
  assert.match(html,/Probe moved <time/);
  assert.match(html,/class="plant-moisture-moved"/);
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
  assert.match(graph,/x1="43" x2="460" y1="105.8" y2="105.8"/);
  assert.match(graph,/4d ago.*3d ago.*2d ago.*1d ago.*Now/);
  assert.equal(graph.match(/<polyline/g).length,1);
});

test('actual site includes one Plants mount, one Devices mount, one shared module and the static PWA wires',async()=>{
  const open=path=>readFile(new URL(path,import.meta.url),'utf8');
  const [html,sw,files,css]=await Promise.all([open('../../index.html'),open('../../sw.js'),open('../../scripts/static-files.mjs'),open('../../plant-moisture.css')]);
  assert.match(html,/<section id="devicesPage"[^>]*>.*<section id="devicesLiveMoisture"[^>]*hidden/s);
  assert.match(html,/<section id="plantsPage"[^>]*>.*<section id="plantsLiveMoisture"[^>]*hidden/s);
  assert.equal(html.match(/src="plant-moisture.js\?v=1"/g).length,1);
  assert.match(css,/--moisture-threshold:#b22130/);
  assert.match(css,/\.plant-moisture-threshold\{stroke:var\(--moisture-threshold\)/);
  for(const f of ['plant-moisture.js','plant-moisture.css','plant-moisture-model.mjs']){assert.ok(sw.includes(f));assert.ok(files.includes(f));}
  assert.doesNotMatch(html,/test_shared_pot/);
});

test('owner gate opens real endpoint once for both views, clears data and ignores late results on sign-out',async()=>{
  const listeners=new Map();
  let signedIn=false, requests=[];
  function node(active){
    return {active,hidden:true,innerHTML:'',replaceChildren(){this.innerHTML='';},
      closest(selector){return !this.active || (selector==='section[hidden]'&&this.hidden) ? {}:null;}};
  }
  const plants=node(true), devices=node(false);
  globalThis.window={addEventListener:(event,fn)=>listeners.set(event,fn),roggyLights:{allowed:()=>signedIn,fetch:(path,options)=>new Promise(resolve=>requests.push({path,options,resolve}))}};
  globalThis.document={hidden:false,getElementById:id=>id==='plantsLiveMoisture'?plants:id==='devicesLiveMoisture'?devices:null,addEventListener:()=>{}};
  const drain=()=>new Promise(resolve=>setImmediate(resolve));
  try{
    await import('../../plant-moisture.js?mount=synthetic');
    assert.equal(requests.length,0);
    signedIn=true; listeners.get('roggy-auth')(); listeners.get('roggy-page')();
    assert.equal(requests.length,1);
    assert.equal(requests[0].path,'/api/plants/moisture');
    const liveNow=Date.now();
    const otherSensor={...fixture,id:'other_pot',name:'Separate test pot',speciesIds:['begonia-maculata'],placementAt:new Date(liveNow-9000).toISOString(),samples:[],current:null,battery:null};
    requests[0].resolve({success:true,sensors:[{...fixture,placementAt:new Date(liveNow-9000).toISOString(),current:{at:new Date(liveNow-1000).toISOString(),moisture:63},battery:{at:new Date(liveNow-1000).toISOString(),percent:98},speciesIds:['pothos','flame-violet']},otherSensor]});
    await drain();
    assert.equal(plants.innerHTML,devices.innerHTML);
    assert.match(plants.innerHTML,/Battery: 98%/);
    assert.match(plants.innerHTML,/63%/);
    assert.match(plants.innerHTML,/Separate test pot/);
    assert.match(plants.innerHTML,/No in-soil reading yet/);
    assert.equal(window.roggyLivePlantSensorSummary('pothos').id,window.roggyLivePlantSensorSummary('flame-violet').id);
    assert.equal(window.roggyLivePlantSensorSummary('begonia-maculata').id,'other_pot');
    listeners.get('roggy-page')();
    signedIn=false; listeners.get('roggy-auth')();
    assert.ok(plants.hidden&&devices.hidden);
    requests[1].resolve({success:true,sensors:[fixture]});
    await drain();
    assert.equal(plants.innerHTML,'');
    assert.equal(devices.innerHTML,'');
  } finally {
    signedIn=false;listeners.get('roggy-auth')?.();
    delete globalThis.window;delete globalThis.document;
  }
});
