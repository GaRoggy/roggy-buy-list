const SUPABASE_URL="https://dplvxsniyqkwlmdzqbyg.supabase.co";
const SUPABASE_KEY="sb_publishable_4WYS4v4U7PSgXesYNNJUfA_69lJaBX1";
const KEY="roggy-lists-v1";
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{flowType:"pkce",detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}});
window.roggySupabase=sb;
const $=id=>document.getElementById(id);
const PROJECT_KEY="roggy-projects-v1";
let projects=JSON.parse(localStorage.getItem(PROJECT_KEY)||"[]");
function saveProjects(){localStorage.setItem(PROJECT_KEY,JSON.stringify(projects))}
async function recordActivityEvent(event){
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!isOwnerSession(session))return false;
    const {error}=await sb.from("monitor_event_outbox").insert({user_id:session.user.id,event:{...event,source:"website",timestamp:event.timestamp||new Date().toISOString()}});
    if(error)console.warn("activity_event_enqueue_failed",error.code||"unknown");
    return !error;
  }catch(error){console.warn("activity_event_enqueue_failed",error?.name||"unknown");return false}
}

/* The primary navigation order is the contract shared by tabs, swipe panels,
   page indicators, and the panorama. Secondary shelves (including Groceries)
   intentionally do not belong here. */
const PRIMARY_PAGES=Object.freeze([
 {id:"home",label:"Home",elementId:"homePage",title:"Roggy",subtitle:"Your command center."},
 {id:"devices",label:"Devices",elementId:"devicesPage",title:"Devices",subtitle:"Live smart-home control."},
 {id:"todos",label:"Tasks",elementId:"todosPage",title:"Tasks",subtitle:"Things that need doing."},
 {id:"buy",label:"Buy",elementId:"listsPage",title:"Buy List",subtitle:"Needs first. Luxuries later."}
]);
const PRIMARY_PAGE_IDS=Object.freeze(PRIMARY_PAGES.map(page=>page.id));
const PRIMARY_PAGE_BY_ID=new Map(PRIMARY_PAGES.map(page=>[page.id,page]));
const primaryPageIndex=page=>PRIMARY_PAGE_IDS.indexOf(page);
const isPrimaryPage=page=>PRIMARY_PAGE_BY_ID.has(page);
function primaryPageElement(page){const definition=PRIMARY_PAGE_BY_ID.get(page);return definition?document.getElementById(definition.elementId):null}
function renderPrimaryTabs(){
 const root=$("primaryPageTabs");if(!root)return;
 root.style.setProperty("--primary-page-count",PRIMARY_PAGES.length);
 root.innerHTML=PRIMARY_PAGES.map(page=>`<button class="page-tab" data-page="${page.id}" type="button">${page.label}</button>`).join("");
 root.querySelectorAll(".page-tab").forEach(button=>button.onclick=()=>setPage(button.dataset.page));
}
const DRAWER_OPEN_KEY="roggy-drawer-open-v2";
function drawerGroups(){return [...document.querySelectorAll("[data-drawer-category]")]}
function savedDrawerGroups(){
 try{return new Set(JSON.parse(localStorage.getItem(DRAWER_OPEN_KEY)||"[]"))}catch{return new Set()}
}
function saveDrawerGroups(){
 try{localStorage.setItem(DRAWER_OPEN_KEY,JSON.stringify(drawerGroups().filter(group=>group.classList.contains("open")).map(group=>group.dataset.categoryKey).filter(Boolean)))}catch{}
}
function refreshDrawerCollapseControl(){
 const collapse=$("drawerCollapseAll");
 if(collapse)collapse.hidden=!drawerGroups().some(group=>group.classList.contains("open"));
}
function setDrawerCategoryState(group,open,{persist=true}={}){
 const toggle=group?.querySelector(".drawer-category-toggle"),panel=group?.querySelector(".drawer-category-items");
 if(!toggle||!panel)return;
 toggle.setAttribute("aria-expanded",open?"true":"false");
 group.classList.toggle("open",open);
 panel.hidden=!open;
 if(persist)saveDrawerGroups();
 refreshDrawerCollapseControl();
}
function restoreDrawerCategoryState(){
 let hasSaved=false,saved=new Set();
 try{
  const raw=localStorage.getItem(DRAWER_OPEN_KEY);
  hasSaved=raw!==null;
  if(hasSaved)saved=new Set(JSON.parse(raw)||[]);
 }catch{}
 drawerGroups().forEach(group=>{
  const open=hasSaved?saved.has(group.dataset.categoryKey):group.dataset.categoryKey==="everyday";
  setDrawerCategoryState(group,open,{persist:false});
 });
}
function setShelvesOpen(open,focusTarget){
 const flag=$("moreToggle"),trigger=$("shelvesToggle"),drawer=$("shelvesDrawer");
 if(!flag||!trigger||!drawer)return;
 flag.checked=open;
 trigger.setAttribute("aria-expanded",String(open));
 drawer.inert=!open;
 if(focusTarget)$(focusTarget)?.focus({preventScroll:true});
}
function initDrawerCategories(){
 restoreDrawerCategoryState();
 drawerGroups().forEach(group=>{
  const toggle=group.querySelector(".drawer-category-toggle");
  if(!toggle)return;
  toggle.onclick=()=>setDrawerCategoryState(group,toggle.getAttribute("aria-expanded")!=="true");
 });
 const collapse=$("drawerCollapseAll"),more=$("moreToggle");
 $("shelvesToggle").onclick=()=>setShelvesOpen(!more.checked,more.checked?"shelvesToggle":"shelvesClose");
 $("shelvesClose").onclick=()=>setShelvesOpen(false,"shelvesToggle");
 more.addEventListener("change",()=>setShelvesOpen(more.checked,more.checked?"shelvesClose":"shelvesToggle"));
 setShelvesOpen(more.checked);
 if(collapse)collapse.onclick=()=>{
  const restoreFocus=document.activeElement===collapse;
  drawerGroups().forEach(group=>setDrawerCategoryState(group,false,{persist:false}));
  saveDrawerGroups();refreshDrawerCollapseControl();
  if(restoreFocus)drawerGroups()[0]?.querySelector(".drawer-category-toggle")?.focus();
 };
 document.addEventListener("keydown",event=>{
  if(event.key!=="Escape"||!more.checked||document.querySelector("dialog[open]"))return;
  setShelvesOpen(false,"shelvesToggle");
 });
}
function syncPageNavigation(page=currentPage){
 document.querySelectorAll(".page-tab").forEach(button=>{
  const active=button.dataset.page===page;
  button.classList.toggle("active",active);
  if(button.closest("#primaryPageTabs")){if(active)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current")}
 });
 document.querySelectorAll(".side-drawer .drawer-page-tab[data-page]").forEach(button=>{
  const active=button.dataset.page===page;
  if(active)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
 });
 drawerGroups().forEach(group=>{if(group.querySelector(".drawer-page-tab.active"))setDrawerCategoryState(group,true,{persist:false})});
 PRIMARY_PAGES.forEach(definition=>primaryPageElement(definition.id)?.classList.add("primary-page"));
 syncLayneChatFab(page);
}

const seed={buy:[
["Indoor doormat","Home","Need"],["Outdoor doormat","Home","Need"],["Extended small mirror for office","Office","Want"],["Soft light for office meetings","Office","Want"],["Indoor mood lighting — lamps, LEDs, etc.","Home / Decoration","Eventually"],["Outdoor Christmas lights","Decoration","Eventually"],["Blackout curtains","Home","Need"],["Curtain rods x3","Home","Need"],["Fruit bowl","Kitchen","Want"],["Glass food storage container set","Kitchen","Need"],["Hard reusable ice packs for keeping food cold","Kitchen","Need"],["Soft reusable ice packs for injuries","Health / First Aid","Need"],["Flexible silicone ice trays","Kitchen","Need"]
].map((x,i)=>({id:"b"+(i+1),item:x[0],category:x[1],priority:x[2],quantity:x[0].includes("x3")?"3":"",status:"Looking",notes:"",deleted:false,created:"2026-09-17"})),
groceries:[{id:"g1",item:"Cuties oranges",category:"Produce",priority:"Need",quantity:"1",status:"Looking",notes:"",deleted:false,created:"2026-09-17"}]};

const FALLBACK_BASELINE=[
{dimension:"Race",category:"White",count:16},{dimension:"Race",category:"Black",count:4},{dimension:"Race",category:"Asian",count:6},{dimension:"Race",category:"Unknown",count:0},
{dimension:"Gender",category:"Woman",count:17},{dimension:"Gender",category:"Man",count:9},{dimension:"Gender",category:"Unknown",count:0},
{dimension:"Age",category:"14-25",count:1},{dimension:"Age",category:"25-39",count:17},{dimension:"Age",category:"40-59",count:3},{dimension:"Age",category:"60+",count:5},
{dimension:"Obese",category:"Yes",count:11},{dimension:"Obese",category:"No",count:15},{dimension:"Obese",category:"Unknown",count:0}
];

const IOWA={
Race:{White:87.7,Black:4.9,Asian:2.7},
Gender:{Woman:50.2,Man:49.8},
Age:{"14-25":18.45,"25-39":22.84,"40-59":28.00,"60+":30.71},
Obese:{Yes:37.5,No:62.5}
};

let data={buy:[],groceries:[]},currentPage="reminders",currentView="active",currentFilter="all";
let baseline=FALLBACK_BASELINE,drivers=[],driverView="overview",charts={};
let reminders=[],reminderView="today",remindersLoaded=false,reminderSessionVersion=0,lastPrimaryPage="home",shelfReturnPage="home";
let monitorEmails=[],monitorEmailMessage="Sign in to view monitored email.";
const EMAIL_QUEUE_MAX=10,EMAIL_QUEUE_PAGE_SIZE=16,EMAIL_QUEUE_WINDOW_DAYS=21;
let emailQueues={dashboard:[],finance:[],mail:[]},emailQueueMessages={dashboard:"Sign in to view monitored email.",finance:"Sign in to view financial email.",mail:"Sign in to view mail."};
let emailQueuePages={dashboard:{cursor:null,exhausted:false,loading:false,loaded:false},finance:{cursor:null,exhausted:false,loading:false,loaded:false},mail:{cursor:null,exhausted:false,loading:false,loaded:false}};
let emailQueuesLoaded=false,emailQueueSessionVersion=0;
let digestibles=[],digestView="books",digestStatusView="queue";
const DOUGH_IDEAS=Object.freeze([
 {id:"gps-route-posters",name:"GPS Route Posters",sub:"GPX / Strava activity → polished map art",qaRisk:2,strategy:"Sell polished route posters built from customer GPS activity data such as GPX, FIT, TCX, or exported Strava routes. The customer supplies an activity file plus basic preferences such as title, date, colors, and poster style; the pipeline parses the route, distance, elevation, pace or speed data, generates the route map and elevation profile, places statistics and typography into a fixed design system, and exports print-ready files in multiple sizes. Differentiate from generic route prints with higher-value variations such as race-day memory posters, 3D elevation-style artwork, multi-day trip maps, hiking achievement posters, and annual adventure summaries. The market is proven but competitive, so the advantage should come from better personalization, cleaner data-driven design, and fast automated turnaround rather than simply offering another generic map print."},
 {id:"kdp",name:"KDP",sub:"Amazon books · build once, sell repeatedly",qaRisk:3,strategy:"Use KDP as a catalog business rather than a one-off book hustle. The system should continuously research narrow consumer niches with real purchase intent, then use reusable product-family templates to manufacture genuinely useful books such as maintenance logs, hobby journals, structured trackers, reference workbooks, and other repeatable formats. Agents handle niche research, content planning, copy, covers, metadata, and quality checks, while deterministic templates handle page layout so every interior stays consistent and printable. Publish a small number of strong titles first, monitor which topics actually earn sales and visibility, then use that data to create adjacent versions of proven winners instead of flooding Amazon with generic AI books. Amazon handles the storefront, printing, payment, and shipping, so the long-term goal is a growing catalog of intellectual inventory that can continue selling without manufacturing each order again."},
 {id:"etsy",name:"Etsy",sub:"Personalized digital products · automate each order",qaRisk:4,strategy:"Use Etsy for high-margin personalized digital products sold directly to normal consumers, with the customer providing the unique raw material that makes each order difficult to commoditize: a pet photo, car, house, trip, relationship milestone, hobby achievement, or similar personal input. Build standardized product families with fixed layouts and style choices, then automate the order pipeline from structured intake through image generation or editing, template-based composition, spelling and visual QA, export into the required print sizes, and final delivery. Let Etsy provide organic marketplace discovery instead of depending on paid ads, test several tightly defined products, and expand only the designs that earn clicks and purchases. The advantage is not generic AI art; it is a fast customization factory that can turn personal customer inputs into polished, repeatable products with very little manual work."},
 {id:"recipes",name:"Fridge / Pantry → Recipes",sub:"Ingredients or food photos → practical meal ideas",qaRisk:4,strategy:"Sell a convenience-focused recipe service where the customer gives you ingredients they need to use, a pantry or fridge photo, dietary preferences, and optional constraints such as time, cooking equipment, budget, or serving count. The system inventories the usable ingredients, proposes several realistic meals, generates quantities and step-by-step instructions, suggests sensible substitutions, identifies only the missing ingredients that are actually needed, and can package everything into a clean recipe set plus shopping list. Keep the offer broad enough to solve the common problem of not knowing what to cook, but make the deliverable more useful than a single AI prompt by combining image interpretation, constraint handling, multiple recipe options, and polished organization. Use deterministic food-safety checks and avoid medical nutrition claims. The value is saving the customer the hassle of figuring out how to turn random food they already own into actual meals."},
 {id:"home-inventory",name:"Photo → Home Inventory",sub:"Room photos → organized insurance / moving inventory",qaRisk:5,strategy:"Sell a service that turns room photos into a structured home inventory for moving, organization, or insurance documentation. The customer uploads photos of each room; computer vision identifies visible items, groups them by room and category, detects obvious brands or model information when legible, links each inventory row back to source photos, and flags uncertain identifications for review instead of inventing details. The production pipeline then generates a clean spreadsheet plus optional PDF summary and indexed photo set. Do not fabricate serial numbers, purchase prices, or replacement values when they are not visible or supplied by the customer. This is attractive because the manual task is tedious, the deliverable is practical, competition appears relatively light compared with generic spreadsheet services, and AI vision can eliminate most of the item-by-item data entry while leaving only a short human verification pass."},
 {id:"conlang",name:"Fantasy Language / Conlang",sub:"Worldbuilding brief → coherent language, custom alphabet, and usable script",qaRisk:5,strategy:"Use Fiverr to sell custom fictional languages for fantasy authors, game developers, filmmakers, and tabletop creators. The customer supplies the culture, history, geography, species, tone, and aesthetic they want; the pipeline then builds a coherent sound system, syllable rules, grammar, sentence structure, naming conventions, vocabulary roots, derivation patterns, number system, sample dialogue, and optionally a fully custom writing system with unique symbols. The script can include a complete alphabet or other symbol system, numerals, punctuation, writing direction, pronunciation mapping, and a keyboard mapping so the customer can actually type the fictional language. Higher-tier packages can also include clean vector glyphs and a usable font file built from the approved symbols. The key is to generate from explicit linguistic rules rather than inventing isolated fantasy-sounding words, then run consistency checks so new names, vocabulary, and written forms obey the language’s phonology, morphology, and symbol mapping. Package the output as a polished reference guide with pronunciation help and examples. Offer smaller naming-language packages, mid-tier story languages, and larger conlangs with expanded vocabulary, custom alphabets, keyboard mappings, fonts, sister dialects, or proto-languages as upsells. The value is giving writers a usable, internally consistent language and writing system without requiring them to learn linguistics, typography, or build one manually."},
 {id:"fiverr-games",name:"Fiverr — Custom Video Games",sub:"Personalized browser games · reusable engines, custom content",qaRisk:6,strategy:"Use Fiverr to sell tightly scoped personalized HTML5 browser games rather than open-ended game development. Build a small library of reusable game engines such as an endless runner, arcade shooter, simple platformer, trivia game, or top-down survival game, then let each customer customize the same underlying machinery with their own photos, names, inside jokes, event theme, dialogue, enemies, backgrounds, and ending message. The automated pipeline should take the customer intake, prepare or stylize uploaded images, generate game-specific text and assets, inject everything into the selected template, run automated browser tests and basic visual QA, deploy the finished game to a hosted link, and package the delivery for Fiverr. Keep the product boundaries strict so buyers are purchasing a personalized interactive experience rather than unlimited custom software work. The advantage is that the customer perceives a bespoke game that would normally require hours of development, while most of the actual manufacturing can be handled by reusable code, agents, and deterministic build steps."},
 {id:"party-games",name:"Personalized Party Games",sub:"Murder mysteries, escape rooms, scavenger hunts · printable + browser hybrid",qaRisk:7,strategy:"Sell personalized party-game kits that feel custom-built for a specific group but are produced from reusable frameworks. The customer provides names, photos, inside jokes, occasion, group size, and a few preferences; agents then generate the story, roles, clues, puzzles, character cards, fake evidence, score sheets, and event-specific humor. A deterministic layout system turns those outputs into polished printable PDFs, while an optional lightweight browser companion can handle QR-code clue reveals, timers, scoring, branching puzzles, or the final solution. Focus on murder mysteries, escape-room kits, scavenger hunts, wedding or birthday games, and other social experiences that people can run themselves. Keep the product digital-first so there is no inventory or shipping, and only consider print-on-demand physical cards later if a specific game proves demand. The value is personalization plus convenience: the buyer gets a complete game night built around their own people without having to design any of it."},
 {id:"dnd",name:"D&D / TTRPG Content",sub:"Monster cards, NPCs, subclasses, items, encounters · Fiverr-ready",qaRisk:8,strategy:"Use Fiverr to sell tightly scoped custom tabletop RPG content that can be generated from structured templates and then reviewed for mechanical consistency. Strong products include monster cards, NPC packs, magic-item decks, boss encounters, subclasses, faction packs, towns, loot tables, and character trading cards. The customer provides system, party level, theme, tone, and any required mechanics; agents create the concept, rules text, lore, tactics, and supporting artwork, while a rules-checking pass compares damage, defenses, action economy, resource usage, and progression against appropriate system baselines. Deterministic templates then format the result into polished printable PDFs or cards. Market the output as balance-reviewed rather than perfectly balanced, keep each gig narrowly defined, and reuse the same generation and QA pipeline across many orders so most of the work becomes structured automation instead of bespoke manual writing."}
]);
const SMART_HOME_API=(window.ROGGY_SMART_HOME_API||window.ROGGY_AI_CONFIG?.smartHomeUrl||"").replace(/\/$/,"");
const CAMERA_API=(window.ROGGY_AI_CONFIG?.bridgeUrl||"").replace(/\/$/,"");
let smartHomeState={devices:[],rooms:[],events:[],diagnostics:null,voice:null},smartHomeLoaded=false,smartHomeUnavailable=false,smartHomeFailure=null,smartHomeLoading=null,smartHomeRefreshTimer=null,smartHomeRefreshQueued=false,smartHomeLastRefreshAt=0,smartHomeStreamPromise=null,smartHomeStreamAbort=null,smartHomeStreamRetry=null,smartHomeStreamRetryDelayMs=15000,smartHomeLastEventId="",smartHomeStreamStatus="disconnected",smartHomeTranscriptStreamPromise=null,smartHomeTranscriptStreamAbort=null,smartHomeTranscriptStreamRetry=null,smartHomeTranscriptStreamRetryDelayMs=1000,smartHomeTranscriptStreamGeneration=0,smartHomeTranscriptLastEventId="",smartHomeTranscriptStreamStatus="disconnected",smartHomeControlAllowed=false,smartHomeAccessToken="",smartHomePendingActions=new Map(),smartHomeActionSequence=0;
let layneChatMessages=[],layneChatBusy=false,layneChatError="",laynePendingAction=null,layneSessionId=null;
let frontDoorEvents=[],frontDoorAdaptations=[],frontDoorView="active",frontDoorLoaded=false,frontDoorLoading=null,frontDoorLoadError="",frontDoorFrameBusy=false,frontDoorFrameUrls=new Map(),frontDoorThumbnailUrls=new Map(),frontDoorThumbnailLoads=new Map(),frontDoorThumbnailQueue=[],frontDoorThumbnailQueued=new Set(),frontDoorThumbnailObserver=null,frontDoorThumbnailActive=0,frontDoorThumbnailToken=0,frontDoorRenderSignature="",frontDoorDeepLinkKey="",frontDoorDetailImageUrl="",frontDoorDetailRequestToken=0,frontDoorState=null,frontDoorStateLoading=null,frontDoorStateAttempted=false,frontDoorStateRetryTimer=null,frontDoorStateRetryDelayMs=5000,frontDoorAnalyzeBusy=false,frontDoorAnalyzeError="",frontDoorAdaptationsLoadedAt=0;
const FRONT_DOOR_THUMBNAIL_CONCURRENCY=3,FRONT_DOOR_THUMBNAIL_CACHE_LIMIT=60;


function esc(s=""){return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
function showErr(e,target="status"){const el=$(target);if(el)el.textContent="Sync error: "+(e?.message||e)}
function deviceOnline(device){return device?.availability==="online"}
function deviceFresh(device){return device?.freshness!=="stale"}
function deviceUsable(device){return deviceOnline(device)&&deviceFresh(device)}
function smartStateLabel(value){return String(value??"unknown").replaceAll("_"," ").toLowerCase().replace(/\b\w/g,m=>m.toUpperCase())}
function smartTime(value){if(!value)return "";const date=new Date(value);return Number.isNaN(date.getTime())?"":date.toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}
function smartClock(value){if(!value)return "";const date=new Date(value);return Number.isNaN(date.getTime())?"":date.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}
function smartRelative(value){if(!value)return "";const age=Math.max(0,Date.now()-new Date(value).getTime());if(!Number.isFinite(age))return "";const seconds=Math.round(age/1000);if(seconds<10)return "just now";if(seconds<60)return `${seconds} sec ago`;const minutes=Math.round(seconds/60);if(minutes<60)return `${minutes} min ago`;const hours=Math.round(minutes/60);if(hours<24)return `${hours} hr ago`;const days=Math.round(hours/24);return `${days} day${days===1?"":"s"} ago`}
function smartErrorDetail(error){const payload=error?.payload||{};const value=payload.error_detail||payload.error;return value&&typeof value==="object"?value:null}
function payloadErrorCode(error){const value=error?.payload?.error;return typeof value==="string"?value:value?.error_code||value?.code||error?.payload?.error_detail?.error_code||error?.payload?.error_detail?.code}
function smartErrorMessage(error){if(error?.name==="AbortError")return "request timed out";const detail=smartErrorDetail(error);return detail?.message||error?.message||detail?.code||payloadErrorCode(error)||error?.code||"Smart-home service unavailable."}
async function smartHomeFetch(path,options={}){
 if(!SMART_HOME_API)throw Object.assign(new Error("Smart-home bridge is not configured"),{code:"bridge_not_configured",status:0});
 const {timeoutMs=12000,signal:externalSignal,...requestOptions}=options,controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);
 let response;try{response=await fetch(SMART_HOME_API+path,{cache:"no-store",...requestOptions,signal:externalSignal||controller.signal,headers:{Accept:"application/json",...(smartHomeAccessToken?{Authorization:`Bearer ${smartHomeAccessToken}`}:{ }),...(requestOptions.headers||{})}})}finally{clearTimeout(timeout)}
 let payload=null;try{payload=await response.json()}catch{}
 if(!response.ok)throw Object.assign(new Error(smartErrorMessage({payload})),{payload,status:response.status,code:payloadErrorCode({payload})});
 return payload||{};
}
async function cameraBinary(path){
 if(!CAMERA_API)throw Object.assign(new Error("Camera bridge is not configured"),{code:"bridge_not_configured"});
 if(!smartHomeAccessToken)throw Object.assign(new Error("Sign in to view the private camera"),{code:"authentication_required",status:401});
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);let response;
 try{response=await fetch(CAMERA_API+path,{cache:"no-store",headers:{Accept:"image/*",Authorization:`Bearer ${smartHomeAccessToken}`},signal:controller.signal})}
 catch(error){if(error?.name==="AbortError")throw Object.assign(new Error("Camera image request timed out"),{code:"camera_timeout",status:504});throw Object.assign(new Error("Secure camera bridge could not be reached"),{code:"camera_connection_failed",cause:error?.name})}
 finally{clearTimeout(timeout)}
 if(!response.ok){console.warn("camera_frontend_image_error",{stage:"camera_image_request",status:response.status});throw Object.assign(new Error(`Camera request failed (${response.status})`),{status:response.status,code:"camera_image_request_failed"});}
 return response.blob();
}
async function cameraJson(path,options={}){
 if(!CAMERA_API)throw Object.assign(new Error("Camera bridge is not configured"),{code:"bridge_not_configured"});
 if(!smartHomeAccessToken)throw Object.assign(new Error("Sign in to view the private camera"),{code:"authentication_required",status:401});
 const {timeoutMs=15000,...requestOptions}=options,controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);
 let response;try{response=await fetch(CAMERA_API+path,{cache:"no-store",...requestOptions,headers:{Accept:"application/json",Authorization:`Bearer ${smartHomeAccessToken}`,...(requestOptions.headers||{})},signal:controller.signal})}finally{clearTimeout(timeout)}
 let payload=null;try{payload=await response.json()}catch{}
 if(!response.ok)throw Object.assign(new Error(smartErrorMessage({payload})),{payload,status:response.status,code:payloadErrorCode({payload})||"camera_request_failed"});
 return payload||{};
}
function frontDoorCameraOnline(){return !!frontDoorState&&frontDoorState.detector_status==="ready"&&frontDoorState.live_stream_connected===true&&!frontDoorState.detector_error}
function frontDoorDetectionLabel(){if(frontDoorState?.current_person_detected===true)return "Person detected";if(frontDoorState?.current_person_detected===false)return "Clear";return "Unknown"}
function cameraLocationLabel(value){return canonicalRoomId(value)==="porch"?"Front Door / Porch":smartStateLabel(value||"Front Door / Porch")}
function frontDoorAnalysis(){return frontDoorState?.last_analysis||null}
function frontDoorAnalysisTimestamp(){return frontDoorAnalysis()?.analysis_completed_at||frontDoorState?.last_analysis_at||frontDoorState?.last_snapshot_captured_at||null}
function frontDoorCameraDevice(){
 if(!frontDoorState)return null;
 const timestamp=frontDoorAnalysisTimestamp();
 return {device_id:"front_door_cam",friendly_name:"Front Door Cam",type:"camera",room:"porch",capabilities:["camera","vision","status"],availability:frontDoorCameraOnline()?"online":"offline",online:frontDoorCameraOnline(),state:frontDoorDetectionLabel().toLowerCase().replaceAll(" ","_"),freshness:timestamp&&Date.now()-new Date(timestamp).getTime()<14*86400000?"fresh":"stale",last_seen:timestamp,last_state_changed_at:frontDoorState.last_person_detection_at||timestamp,attributes:{location:"front_door",last_analysis_at:frontDoorState.last_analysis_at,last_event_received:frontDoorState.listener_last_event_at,analysis_description:frontDoorAnalysis()?.short_description||"No analysis available."}};
}
function mergeFrontDoorDevice(devices){
 const camera=frontDoorCameraDevice();if(!camera)return devices;
 const without=devices.filter(device=>!isFrontDoorCamera(device));
 return [...without,camera];
}
function frontDoorStatusMarkup(prefix="frontDoor"){
 const analysis=frontDoorAnalysis(),online=frontDoorCameraOnline(),tone=online?"online":"offline";
 const description=analysis?.short_description||"No analysis available yet.";
 const stamp=frontDoorAnalysisTimestamp();
 const detectorStatus=frontDoorState?.detector_status==="ready"?`CPU person detector · ${Number(frontDoorState.live_stream_fps||0).toFixed(1)} stream fps`:"Person detector unavailable";
 return `<div class="front-door-summary-grid"><div><span class="eyebrow">STATUS</span><b class="front-door-summary-status ${tone}">${online?"Online":"Offline"}</b></div><div><span class="eyebrow">PERSON</span><b>${esc(frontDoorDetectionLabel())}</b></div><div><span class="eyebrow">LAST ANALYSIS</span><b>${esc(stamp?smartTime(stamp):"—")}</b></div></div><p class="front-door-summary-description">${esc(description)}</p><p class="quiet-state">${esc(detectorStatus)}</p>${analysis?.full_description?`<details class="front-door-full-description"><summary>Full description</summary><p>${esc(analysis.full_description)}</p></details>`:""}`;
}
function clearFrontDoorStateRetry(){
 if(frontDoorStateRetryTimer){clearTimeout(frontDoorStateRetryTimer);frontDoorStateRetryTimer=null}
}
function mergeLoadedFrontDoorState(){
 smartHomeState.devices=mergeFrontDoorDevice(smartHomeState.devices);
 renderHomeDeviceStatus();renderDevicesPage();
}
function scheduleFrontDoorStateRetry(){
 if(frontDoorStateRetryTimer||!smartHomeControlAllowed||document.hidden)return;
 if(currentPage!=="home"&&currentPage!=="devices"&&currentPage!=="front-door")return;
 const delay=frontDoorStateRetryDelayMs;
 frontDoorStateRetryDelayMs=Math.min(delay*2,60000);
 frontDoorStateRetryTimer=setTimeout(()=>{
  frontDoorStateRetryTimer=null;
  if(!smartHomeControlAllowed||document.hidden)return;
  loadFrontDoorState({silent:true,force:true}).then(loaded=>{if(loaded)mergeLoadedFrontDoorState()}).catch(()=>{});
 },delay);
}
function maybeLoadFrontDoorState(){
 // A failed one-shot attempt resolves immediately on later calls. Do not
 // attach a render callback unless this function actually starts the request.
 if(!smartHomeControlAllowed||frontDoorState||frontDoorStateLoading||frontDoorStateAttempted)return;
 loadFrontDoorState({silent:true}).then(loaded=>{if(loaded)mergeLoadedFrontDoorState()}).catch(()=>{});
}
function renderFrontDoorSummary(){
 const page=$("frontDoorSummary"),homeDescription=$("homeFrontDoorDescription"),homeState=$("homeFrontDoorState"),homeStamp=$("homeFrontDoorAnalysisTime"),live=$("frontDoorLiveStatus"),analyze=$("frontDoorAnalyze"),analyzeStatus=$("frontDoorAnalyzeStatus");
 if(page)page.innerHTML=smartHomeControlAllowed?(frontDoorState?frontDoorStatusMarkup():"<p class=quiet-state>Loading camera status…</p>"):'<p class="quiet-state">Sign in to view the private camera.</p>';
 if(homeDescription)homeDescription.textContent=frontDoorAnalysis()?.short_description||"No analysis available yet.";
 if(homeState)homeState.textContent=frontDoorCameraOnline()?frontDoorDetectionLabel():"Offline";
 if(homeStamp)homeStamp.textContent=frontDoorAnalysisTimestamp()?`Updated ${smartRelative(frontDoorAnalysisTimestamp())}`:"No analysis yet";
 if(live&&frontDoorState)live.textContent=frontDoorCameraOnline()?frontDoorDetectionLabel():"Offline";
 if(analyze){analyze.disabled=!smartHomeControlAllowed||frontDoorAnalyzeBusy||!frontDoorCameraOnline();analyze.textContent=frontDoorAnalyzeBusy?"Analyzing…":"Analyze now"}
 if(analyzeStatus)analyzeStatus.textContent=frontDoorAnalyzeBusy?"Layne is analyzing one fresh snapshot…":frontDoorAnalyzeError;
}
async function loadFrontDoorState({silent=true,force=false}={}){
 if(frontDoorStateLoading)return frontDoorStateLoading;
 if(!smartHomeControlAllowed){frontDoorState=null;renderFrontDoorSummary();return false}
 if(!force&&frontDoorStateAttempted)return !!frontDoorState;
 if(force)clearFrontDoorStateRetry();
 frontDoorStateAttempted=true;
 frontDoorStateLoading=(async()=>{try{frontDoorState=await cameraJson("/camera/front-door");frontDoorAnalyzeError="";frontDoorStateRetryDelayMs=5000;clearFrontDoorStateRetry();renderFrontDoorSummary();return true}catch(error){frontDoorState=null;if(!silent)frontDoorAnalyzeError="Camera status unavailable: "+smartErrorMessage(error);renderFrontDoorSummary();scheduleFrontDoorStateRetry();return false}})().finally(()=>{frontDoorStateLoading=null});
 return frontDoorStateLoading;
}
async function analyzeFrontDoor(){
 if(frontDoorAnalyzeBusy||!smartHomeControlAllowed)return;
 frontDoorAnalyzeBusy=true;frontDoorAnalyzeError="";renderFrontDoorSummary();
  try{await cameraJson("/camera/front-door/analyze",{method:"POST",timeoutMs:185000});await loadFrontDoorState({silent:true,force:true});await refreshFrontDoorFrame();await loadFrontDoorEvents({runCleanup:false});renderFrontDoorSummary()}
 catch(error){frontDoorAnalyzeError="Manual analysis failed: "+smartErrorMessage(error);renderFrontDoorSummary()}
 finally{frontDoorAnalyzeBusy=false;renderFrontDoorSummary()}
}
function frontDoorHasVerifiedPersonEvidence(analysis,snapshotName,capturedAt){
 return typeof FrontDoorEvidence!=="undefined"&&FrontDoorEvidence.hasVerifiedPerson(analysis,snapshotName,capturedAt);
}
function frontDoorHasSupportedHumanPresence(analysis,snapshotName,capturedAt){
 return typeof FrontDoorEvidence!=="undefined"&&FrontDoorEvidence.hasSupportedHumanPresence(analysis,snapshotName,capturedAt);
}
function frontDoorRowIsNoteworthy(row){
 const analysis=row?.analysis&&typeof row.analysis==="object"?row.analysis:{};
 const snapshotName=frontDoorSnapshotName(row?.snapshot_name||row?.event_key||"");
 return !!snapshotName&&frontDoorHasVerifiedPersonEvidence(analysis,snapshotName,row?.captured_at);
}
function frontDoorRows(){
 const cutoff=Date.now()-14*86400000,now=Date.now();
 return frontDoorEvents.filter(row=>{
  if(!frontDoorSnapshotName(row?.snapshot_name||row?.event_key||""))return false;
  const captured=new Date(row.captured_at||0).getTime();if(!Number.isFinite(captured)||captured<cutoff)return false;
  if(frontDoorView==="trash")return !!row.deleted_at&&new Date(row.trash_expires_at||0).getTime()>now;
  if(row.deleted_at)return false;
  if(frontDoorView==="diagnostics")return row.publication_status!=="verified_human";
  return row.publication_status==="verified_human"||(!row.publication_status&&frontDoorHasSupportedHumanPresence(row.analysis||{},row.snapshot_name,row.captured_at));
 }).sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
}
function frontDoorReviewGroupKey(row){
 if(row?.publication_status!=="verified_human"){
  const scene=String(row?.analysis?.scene_signature||"").toLowerCase();
  if(/^[0-9a-f]{16}$/.test(scene))return `front_door:scene:${scene}`;
 }
 return String(row?.review_group_key||row?.analysis?.detector_pattern_key||row?.event_key||"");
}
function frontDoorSnapshotName(value){
 const name=String(value||"").split(/[/\\]/).pop()||"";
 return /^front_door_[0-9_-]+\.jpg$/.test(name)?name:"";
}
function frontDoorLocalRows(payload){
 const events=Array.isArray(payload?.events)?payload.events:[];
 return events.map(event=>{
  const data=event?.data&&typeof event.data==="object"?event.data:{};
  const snapshotName=frontDoorSnapshotName(data.snapshot_name||data.snapshot_path);
  const capturedAt=data.timestamp||event.timestamp;
  if(!snapshotName||!capturedAt||typeof FrontDoorEvidence==="undefined"||!FrontDoorEvidence.shouldIncludeLocalEvent(event?.type,data,snapshotName,capturedAt))return null;
  return {id:`local-camera:${snapshotName}`,event_key:snapshotName,camera_id:"front_door",camera_name:String(data.camera_name||"Front Door Cam"),location:String(data.location||"front_door"),captured_at:capturedAt,analysis_completed_at:data.analysis_completed_at||null,short_description:String(data.short_description||"Front door scene"),full_description:String(data.full_description||data.summary||"No description available."),summary:String(data.summary||data.full_description||"No description available."),snapshot_name:snapshotName,analysis:data,publication_status:data.publication_status||(FrontDoorEvidence.hasSupportedHumanPresence(data,snapshotName,capturedAt)?"verified_human":"diagnostic"),review_group_key:String(data.detector_pattern_key||data.review_group_key||`${data.trigger||event.type}:front_door`),deleted_at:null,trash_expires_at:null,source:"local_runtime"};
 }).filter(Boolean);
}
async function attachFrontDoorFeedbackMetadata(session,rows){
 const cloudRows=rows.filter(row=>row.source!=="local_runtime"&&/^[0-9a-f-]{36}$/i.test(String(row.id||"")));
 if(!cloudRows.length)return rows;
 try{
  const eventIds=cloudRows.map(row=>row.id);
  const {data:imageRows,error:imageError}=await sb.from("camera_images").select("image_id,activity_event_id,camera_event_record_id,frame_id,snapshot_name,source_event_id,content_sha256,original_image_timestamp,capture_requested_at,frame_selection_timestamp,selection_method").eq("user_id",session.user.id).in("camera_event_record_id",eventIds);
  if(imageError||!Array.isArray(imageRows))return rows;
  const imageIds=imageRows.map(item=>item.image_id),activityIds=[...new Set(imageRows.map(item=>item.activity_event_id))];
  if(!imageIds.length)return rows;
  const [imageFeedbackResult,eventFeedbackResult]=await Promise.all([
   sb.from("camera_image_feedback_current").select("id,image_id,activity_event_id,revision,person_visibility,description_accuracy,description_comment,capture_effectiveness,capture_comment,interpretation_status,created_at").eq("user_id",session.user.id).in("image_id",imageIds),
   activityIds.length?sb.from("camera_event_feedback_current").select("id,activity_event_id,revision,person_presence,detector_correctness,event_comment,created_at").eq("user_id",session.user.id).in("activity_event_id",activityIds):Promise.resolve({data:[],error:null}),
  ]);
  const imageFeedback=Array.isArray(imageFeedbackResult.data)?imageFeedbackResult.data:[];
  const eventFeedback=Array.isArray(eventFeedbackResult.data)?eventFeedbackResult.data:[];
  const revisionIds=imageFeedback.map(item=>item.id);
  const [interpretationResult,examplesResult]=await Promise.all([
   revisionIds.length?sb.from("camera_feedback_interpretations").select("id,feedback_revision_id,result,status,model_name,model_version,created_at").eq("user_id",session.user.id).in("feedback_revision_id",revisionIds):Promise.resolve({data:[],error:null}),
   revisionIds.length?sb.from("camera_learning_examples").select("id,feedback_revision_id,example_kind,label,lifecycle_status,created_at").eq("user_id",session.user.id).in("feedback_revision_id",revisionIds).in("lifecycle_status",["candidate","validated","deployed"]):Promise.resolve({data:[],error:null}),
  ]);
  const interpretationByRevision=new Map((interpretationResult.data||[]).map(item=>[item.feedback_revision_id,item]));
  const feedbackByImage=new Map(imageFeedback.map(item=>[item.image_id,item]));
  const eventFeedbackByActivity=new Map(eventFeedback.map(item=>[item.activity_event_id,item]));
  const examplesByRevision=new Map();
  for(const item of examplesResult.data||[]){const group=examplesByRevision.get(item.feedback_revision_id)||[];group.push(item);examplesByRevision.set(item.feedback_revision_id,group)}
  const imageByRecord=new Map(imageRows.map(item=>[item.camera_event_record_id,item]));
  return rows.map(row=>{
   const image=imageByRecord.get(row.id);if(!image)return row;
   const feedback=feedbackByImage.get(image.image_id)||null;
   return {...row,camera_image:image,camera_feedback:feedback,camera_event_feedback:eventFeedbackByActivity.get(image.activity_event_id)||null,
    camera_interpretation:feedback?interpretationByRevision.get(feedback.id)||null:null,
    camera_learning_examples:feedback?examplesByRevision.get(feedback.id)||[]:[]};
  });
 }catch(error){console.warn("camera_feedback_metadata_unavailable",error?.message||"unknown");return rows}
}
function frontDoorThumbnailPlaceholder(row,message){
 return `<span class="front-door-event-thumb-placeholder">${esc(message|| (row.snapshot_name?"Loading snapshot…":"Snapshot unavailable"))}</span>`;
}
function cameraImageErrorMessage(error){
 const status=Number(error?.status)||0;
 if(error?.code==="camera_timeout")return "The camera image request timed out. Check the secure camera connection and retry.";
 if(status===401||status===403)return "The secure camera session was rejected. Sign in again, then retry.";
 if(status===404)return "The camera host could not find this saved image.";
 if(status===502||status===503||status===504)return "The camera image service is temporarily unavailable. Retry in a moment.";
 if(error?.code==="camera_connection_failed")return "The secure camera bridge could not be reached. Check the connection and retry.";
 return status?`The snapshot could not be loaded (HTTP ${status}).` : "The secure camera connection failed. Retry when it is available.";
}
function revokeFrontDoorThumbnailImages(){
 frontDoorThumbnailObserver?.disconnect();frontDoorThumbnailObserver=null;frontDoorThumbnailQueue=[];frontDoorThumbnailQueued.clear();frontDoorThumbnailLoads.clear();
 frontDoorThumbnailUrls.forEach(url=>URL.revokeObjectURL(url));frontDoorThumbnailUrls.clear();frontDoorThumbnailToken++;frontDoorRenderSignature="";
}
function frontDoorThumbnailTarget(rowId){return [...document.querySelectorAll("[data-front-door-thumbnail]")].find(node=>node.dataset.frontDoorThumbnail===String(rowId))||null}
function frontDoorThumbnailUrl(snapshotName){
 const url=frontDoorThumbnailUrls.get(snapshotName);if(!url)return null;
 frontDoorThumbnailUrls.delete(snapshotName);frontDoorThumbnailUrls.set(snapshotName,url);return url;
}
function cacheFrontDoorThumbnail(snapshotName,url){
 const prior=frontDoorThumbnailUrls.get(snapshotName);if(prior&&prior!==url)URL.revokeObjectURL(prior);
 frontDoorThumbnailUrls.delete(snapshotName);frontDoorThumbnailUrls.set(snapshotName,url);
 while(frontDoorThumbnailUrls.size>FRONT_DOOR_THUMBNAIL_CACHE_LIMIT){const [oldName,oldUrl]=frontDoorThumbnailUrls.entries().next().value;frontDoorThumbnailUrls.delete(oldName);URL.revokeObjectURL(oldUrl)}
}
function showFrontDoorThumbnail(target,row,url){
 const image=new Image();image.className="front-door-event-thumb-image";image.alt=`${row.short_description||"Front Door event"} snapshot`;
 image.onerror=()=>{if(frontDoorThumbnailUrls.get(row.snapshot_name)===url){frontDoorThumbnailUrls.delete(row.snapshot_name);URL.revokeObjectURL(url)};target.innerHTML=frontDoorThumbnailPlaceholder(row,"Preview could not be displayed. Open the event to retry.")};
 image.src=url;target.replaceChildren(image);
}
function pumpFrontDoorThumbnailQueue(){
 while(frontDoorThumbnailActive<FRONT_DOOR_THUMBNAIL_CONCURRENCY&&frontDoorThumbnailQueue.length){
  const job=frontDoorThumbnailQueue.shift();frontDoorThumbnailQueued.delete(job.snapshotName);
  if(job.token!==frontDoorThumbnailToken||!frontDoorThumbnailTarget(job.row.id))continue;
  frontDoorThumbnailActive++;let task;
  task=(async()=>{
   try{
    const blob=await cameraBinary(`/camera/front-door/image/${encodeURIComponent(job.snapshotName)}`);
    if(job.token!==frontDoorThumbnailToken)return;
    const url=URL.createObjectURL(blob);cacheFrontDoorThumbnail(job.snapshotName,url);
    const target=frontDoorThumbnailTarget(job.row.id);if(target)showFrontDoorThumbnail(target,job.row,url);
   }catch(error){
    if(job.token!==frontDoorThumbnailToken)return;
    const target=frontDoorThumbnailTarget(job.row.id);if(target)target.innerHTML=frontDoorThumbnailPlaceholder(job.row,"Preview could not load. Open the event to retry.");
    console.warn("camera_frontend_image_error",{stage:"camera_thumbnail_request",status:error?.status||0,code:error?.code||"request_failed"});
   }
  })().finally(()=>{if(frontDoorThumbnailLoads.get(job.snapshotName)===task)frontDoorThumbnailLoads.delete(job.snapshotName);frontDoorThumbnailActive=Math.max(0,frontDoorThumbnailActive-1);pumpFrontDoorThumbnailQueue()});
  frontDoorThumbnailLoads.set(job.snapshotName,task);
 }
}
function queueFrontDoorThumbnail(row,token){
 const snapshotName=String(row?.snapshot_name||"");if(!snapshotName||token!==frontDoorThumbnailToken)return;
 const target=frontDoorThumbnailTarget(row.id);if(!target)return;
 const cached=frontDoorThumbnailUrl(snapshotName);if(cached){showFrontDoorThumbnail(target,row,cached);return}
 if(frontDoorThumbnailLoads.has(snapshotName)||frontDoorThumbnailQueued.has(snapshotName))return;
 frontDoorThumbnailQueue.push({row,snapshotName,token});frontDoorThumbnailQueued.add(snapshotName);pumpFrontDoorThumbnailQueue();
}
function hydrateFrontDoorThumbnails(rows,token){
 frontDoorThumbnailObserver?.disconnect();frontDoorThumbnailObserver=null;
 const candidates=rows.filter(row=>row.snapshot_name&&frontDoorThumbnailTarget(row.id));
 if("IntersectionObserver" in window){
  frontDoorThumbnailObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{if(!entry.isIntersecting)return;const row=candidates.find(item=>String(item.id)===entry.target.dataset.frontDoorThumbnail);frontDoorThumbnailObserver?.unobserve(entry.target);if(row)queueFrontDoorThumbnail(row,token)}),{rootMargin:"320px 0px"});
 }
 candidates.forEach(row=>{
  const target=frontDoorThumbnailTarget(row.id),cached=frontDoorThumbnailUrl(row.snapshot_name);
  if(cached){showFrontDoorThumbnail(target,row,cached);return}
  if(frontDoorThumbnailObserver)frontDoorThumbnailObserver.observe(target);else queueFrontDoorThumbnail(row,token);
 });
}
function ensureFrontDoorReviewUi(){
 const tabs=document.querySelector(".front-door-view-tabs");
 if(tabs&&!tabs.querySelector('[data-front-door-view="diagnostics"]')){const button=document.createElement("button");button.type="button";button.className="front-door-view-tab";button.dataset.frontDoorView="diagnostics";button.textContent="Diagnostics";button.onclick=()=>{frontDoorView="diagnostics";renderFrontDoorEvents()};tabs.append(button)}
 const toolbar=document.querySelector(".front-door-event-toolbar");
 if(toolbar&&!$("frontDoorAdaptationReview")){const section=document.createElement("section");section.id="frontDoorAdaptationReview";section.className="front-door-adaptation-review";toolbar.before(section)}
}
async function loadFrontDoorAdaptations(session){
 if(Date.now()-frontDoorAdaptationsLoadedAt<300000)return;
 const {data,error}=await sb.from("camera_detection_adaptation_revisions").select("rule_key,revision,lifecycle_status,rule,evidence,explanation,created_at").eq("user_id",session.user.id).eq("camera_id","front_door").order("revision",{ascending:false}).limit(200);
 if(error)return;const latest=new Map();for(const row of data||[])if(!latest.has(row.rule_key))latest.set(row.rule_key,row);
 frontDoorAdaptations=[...latest.values()];frontDoorAdaptationsLoadedAt=Date.now();
}
function renderFrontDoorAdaptations(){
 const root=$("frontDoorAdaptationReview");if(!root)return;
 const pending=frontDoorAdaptations.filter(item=>["proposed","approved","deployed"].includes(item.lifecycle_status));
 root.replaceChildren();
 const head=document.createElement("div");head.className="front-door-adaptation-head";head.innerHTML='<div><span class="eyebrow">CAMERA LEARNING</span><h3>How Layne learns porch patterns</h3></div><p>These rules recognize repeated porch backgrounds. Layne checks saved images of people before a rule can become active.</p>';root.append(head);
 if(!pending.length){const empty=document.createElement("p");empty.className="quiet-state";empty.textContent="No camera-specific adaptation is waiting for review.";root.append(empty);return}
 for(const item of pending){const evidence=item.evidence||{},validation=evidence.positive_validation||{},card=document.createElement("article");card.className="front-door-adaptation-card";
  const title=document.createElement("div"),key=document.createElement("b"),state=document.createElement("span");
  const isPorchReflection=/reflective_porch|empty_porch/i.test(String(item.rule_key||""));
  key.textContent=isPorchReflection?"Porch reflection pattern":"Front-door background pattern";
  const statusLabel={proposed:"Review needed",approved:"Safety check in progress",deployed:"Active"}[item.lifecycle_status]||"Review needed";
  state.textContent=`${statusLabel} · version ${Number(item.revision)||1}`;title.append(key,state);
  const explanation=document.createElement("p");
  explanation.textContent=isPorchReflection
   ?"Recognizes the reviewed empty-porch reflection pattern. Human detection stays enabled, and saved images of people are checked before this rule is used."
   :item.explanation||"This rule describes a repeated background pattern from the front-door camera.";
  const details=document.createElement("small"),patternCount=Number(evidence.false_feedback_member_count||evidence.retained_false_candidate_count||0);
  const sampleCount=Number(validation.sample_count||0),suppressedCount=Number(validation.false_suppressions||0);
  const evidenceParts=[];
  if(patternCount)evidenceParts.push(`Similar images reviewed: ${patternCount}`);
  if(validation.status==="passed"&&sampleCount)evidenceParts.push(`Safety check passed: ${suppressedCount} of ${sampleCount} saved person images hidden`);
  else if(validation.status==="pending"||item.lifecycle_status==="proposed"||item.lifecycle_status==="approved")evidenceParts.push("Safety check required before activation");
  details.textContent=evidenceParts.join(" · ")||"No person images have been hidden by this rule.";
  const actions=document.createElement("div"),makeButton=(action,label,style="secondary")=>{const button=document.createElement("button");button.type="button";button.className=style;button.dataset.adaptationAction=action;button.dataset.adaptationKey=item.rule_key;button.textContent=label;button.onclick=()=>reviewFrontDoorAdaptation(item.rule_key,action);return button};
  if(item.lifecycle_status==="proposed"){actions.append(makeButton("approve","Approve safety check"),makeButton("reject","Dismiss suggestion","front-door-review-action"))}else actions.append(makeButton("rollback","Turn off rule"));
  card.append(title,explanation,details,actions);root.append(card);
 }
}
async function reviewFrontDoorAdaptation(ruleKey,action){
 const response=await sb.functions.invoke("push-notifications",{body:{action:"camera_adaptation_review",adaptation:{rule_key:ruleKey,action,request_id:crypto.randomUUID()}}});
 if(response.error||!response.data?.ok){$("frontDoorEventStatus").textContent="Could not save this adaptation review.";return}
 frontDoorAdaptationsLoadedAt=0;const {data:{session}}=await sb.auth.getSession();if(session)await loadFrontDoorAdaptations(session);renderFrontDoorAdaptations();
 $("frontDoorEventStatus").textContent=action==="approve"?"Saved. Layne will check this rule against saved images of people before using it.":action==="reject"?"Suggestion dismissed; its history is retained.":"Rule turned off; its history is retained.";
}
async function saveFrontDoorGroupFeedback(groupKey,label){
 const note=document.querySelector(`[data-group-explanation="${CSS.escape(groupKey)}"]`)?.value?.trim()||"";
 const members=frontDoorEvents.filter(row=>row.publication_status!=="verified_human"&&frontDoorReviewGroupKey(row)===String(groupKey)&&row.camera_image?.activity_event_id);
 if(!members.length){$("frontDoorEventStatus").textContent="This local diagnostic pattern has no cloud review record yet.";return}
 if(label==="uncertain"&&!note){$("frontDoorEventStatus").textContent="Add a correction or explanation before saving.";return}
 const response=await sb.functions.invoke("push-notifications",{body:{action:"camera_feedback_group",feedback_group:{group_key:groupKey,label,explanation:note||null,request_id:crypto.randomUUID()}}});
 if(response.error||!response.data?.ok){$("frontDoorEventStatus").textContent="Could not save grouped camera feedback.";return}
 $("frontDoorEventStatus").textContent=label==="no_person_present"?`Marked ${response.data.group_image_count||response.data.image_feedback_count||members.length} similar captures as false detections. They remain in diagnostics.`:"Saved Layne’s corrected explanation for this group.";
 frontDoorAdaptationsLoadedAt=0;await loadFrontDoorEvents({runCleanup:false});
}
function renderFrontDoorEvents(){
 const root=$("frontDoorEventList"),status=$("frontDoorEventStatus");if(!root)return;
 ensureFrontDoorReviewUi();
 document.querySelectorAll(".front-door-view-tab").forEach(button=>button.classList.toggle("active",button.dataset.frontDoorView===frontDoorView));
 if(!smartHomeControlAllowed){revokeFrontDoorThumbnailImages();revokeFrontDoorDetailImage();if($("frontDoorDetailDialog")?.open)$("frontDoorDetailDialog").close();root.innerHTML='<div class="system-card"><b>Sign in to view Front Door events.</b><p>Camera metadata and snapshots stay owner-only.</p></div>';if(status)status.textContent="";if(typeof CameraFeedback!=="undefined"){CameraFeedback.renderSummary([]);CameraFeedback.clear?.()}return}
 if(!frontDoorLoaded){frontDoorRenderSignature="";root.innerHTML='<div class="system-card"><b>Loading Front Door events…</b></div>';if(typeof CameraFeedback!=="undefined")CameraFeedback.renderSummary([]);return}
 if(frontDoorLoadError&&!frontDoorEvents.length){frontDoorRenderSignature="";root.innerHTML=`<div class="system-card front-door-event-error"><b>Front Door events are unavailable.</b><p>${esc(frontDoorLoadError)}</p><button type="button" class="secondary" data-front-door-retry>Try again</button></div>`;root.querySelector("[data-front-door-retry]").onclick=()=>{frontDoorLoaded=false;frontDoorLoadError="";renderFrontDoorEvents();loadFrontDoorEvents({runCleanup:false}).catch(()=>{})};if(status)status.textContent="";renderFrontDoorSummary();if(typeof CameraFeedback!=="undefined")CameraFeedback.renderSummary([]);return}
 const rows=frontDoorRows();
 const signature=JSON.stringify([frontDoorView,frontDoorLoadError,rows.map(row=>[row.id,row.event_key,row.captured_at,row.snapshot_name,row.short_description,row.full_description,row.publication_status,row.review_group_key,row.deleted_at,row.trash_expires_at,row.analysis,row.camera_image,row.camera_feedback,row.camera_event_feedback,row.camera_interpretation])]);
 if(signature===frontDoorRenderSignature){renderFrontDoorSummary();return}
 frontDoorRenderSignature=signature;
 const thumbnailToken=frontDoorThumbnailToken;
 const grouped=new Map();
 if(frontDoorView==="diagnostics")for(const row of rows){const key=frontDoorReviewGroupKey(row);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row)}
 const displayRows=frontDoorView==="diagnostics"?[...grouped.entries()].map(([key,members])=>({key,members,row:members[0]})):rows.map(row=>({key:"",members:[row],row}));
 root.innerHTML=displayRows.length?displayRows.map(({key,members,row})=>{const feedback=row.camera_feedback,status=feedback?(row.camera_interpretation?"Review saved · candidate lesson":"Review saved · interpretation pending"):"Not reviewed";const groupActions=frontDoorView==="diagnostics"?`<div class="front-door-group-review"><small>Visual pattern cluster · ${members.length} similar captures in this view</small><label>Correct Layne’s explanation <textarea data-group-explanation="${esc(key)}" maxlength="1200" placeholder="What is causing this pattern?"></textarea></label><button type="button" class="secondary" data-group-note="${esc(key)}">Save explanation</button><button type="button" class="front-door-review-action" data-group-false="${esc(key)}">Mark group as false detections</button><button type="button" class="front-door-review-action" data-front-door-review="${esc(row.id)}">Inspect representative image</button></div>`:"";return `<article class="front-door-diagnostic-group"><div class="front-door-event-row"><button type="button" class="front-door-event-card" data-front-door-event="${esc(row.id)}"><span class="front-door-event-thumb" data-front-door-thumbnail="${esc(row.id)}">${frontDoorThumbnailPlaceholder(row)}</span><span class="front-door-event-copy"><b>${esc(row.short_description||"Front door scene")}</b><small>${esc(row.camera_name||"Front Door Cam")} · ${esc(cameraLocationLabel(row.location))} · ${esc(status)} · ${members.length} similar captures shown</small></span><time>${esc(smartTime(row.captured_at))}</time></button><button type="button" class="front-door-review-action" data-front-door-review="${esc(row.id)}">${feedback?"Review":"Add feedback"}</button></div>${groupActions}</article>`}).join(""):'<div class="system-card"><b>'+ (frontDoorView==="trash"?'Recently Deleted is empty.':frontDoorView==="diagnostics"?'No diagnostic captures need review.':'No verified human-presence events in the last 14 days.')+'</b><p>Uncertain captures are held separately for bounded diagnostic review.</p></div>';
 root.querySelectorAll("[data-front-door-event],[data-front-door-review]").forEach(button=>button.onclick=()=>openFrontDoorDetail(button.dataset.frontDoorEvent||button.dataset.frontDoorReview));
 root.querySelectorAll("[data-group-false]").forEach(button=>button.onclick=()=>saveFrontDoorGroupFeedback(button.dataset.groupFalse,"no_person_present"));
 root.querySelectorAll("[data-group-note]").forEach(button=>button.onclick=()=>saveFrontDoorGroupFeedback(button.dataset.groupNote,"uncertain"));
 renderFrontDoorAdaptations();
 if(status)status.textContent=frontDoorLoadError?"Cloud history unavailable; showing the local camera event stream.":frontDoorView==="trash"?"Trash expires at the earlier of 7 days after deletion or 14 days after capture.":frontDoorView==="diagnostics"?"Similar uncertain captures are grouped; diagnostic images expire after 14 days.":"Verified human-presence events · images retained for 14 days.";
 if(rows.length){
  try{hydrateFrontDoorThumbnails(rows,thumbnailToken)}
  catch(error){console.warn("camera_frontend_thumbnail_setup_error",{message:error?.message||"unknown"})}
 }
 renderFrontDoorSummary();
 if(typeof CameraFeedback!=="undefined")CameraFeedback.renderSummary(frontDoorEvents);
}
async function loadFrontDoorEvents({runCleanup=true}={}){
 if(frontDoorLoading)return frontDoorLoading;
 frontDoorLoading=(async()=>{
  try{
   const {data:{session}}=await sb.auth.getSession();
   if(!isOwnerSession(session)){frontDoorEvents=[];frontDoorLoadError="";frontDoorLoaded=true;renderFrontDoorEvents();return false}
   frontDoorLoadError="";
   if(runCleanup)sb.functions.invoke("push-notifications",{body:{action:"cleanup_camera_events"}}).catch(error=>console.warn("camera_event_cleanup_failed",error?.message||"unknown"));
   const {data,error}=await sb.from("camera_events").select("id,event_key,camera_id,camera_name,location,captured_at,analysis_completed_at,short_description,full_description,summary,snapshot_name,analysis,publication_status,review_group_key,diagnostic_expires_at,deleted_at,trash_expires_at").eq("user_id",session.user.id).eq("camera_id","front_door").order("captured_at",{ascending:false}).limit(500);
   let cloudRows=Array.isArray(data)?data:[];
   if(error)frontDoorLoadError="Cloud event history could not be reached.";
   try{
    const localPayload=await cameraJson("/camera/front-door/events");
    const localRows=frontDoorLocalRows(localPayload);
    const known=new Set(cloudRows.map(row=>row.event_key));
    cloudRows=[...cloudRows,...localRows.filter(row=>!known.has(row.event_key))];
   }catch(error){if(!cloudRows.length&&!frontDoorLoadError)frontDoorLoadError=`Camera event service unavailable: ${smartErrorMessage(error)}`}
   frontDoorEvents=await attachFrontDoorFeedbackMetadata(session,cloudRows);frontDoorLoaded=true;await loadFrontDoorAdaptations(session);renderFrontDoorEvents();
   if(frontDoorDeepLinkKey){const match=frontDoorEvents.find(row=>row.event_key===frontDoorDeepLinkKey);frontDoorDeepLinkKey="";if(match)openFrontDoorDetail(match.id)}
   return !error;
  }catch(error){frontDoorEvents=[];frontDoorLoadError=smartErrorMessage(error)||"The camera event service could not be reached.";frontDoorLoaded=true;renderFrontDoorEvents();return false}
 })().finally(()=>{frontDoorLoading=null});
 return frontDoorLoading;
}
function revokeFrontDoorDetailImage(){frontDoorDetailRequestToken++;if(frontDoorDetailImageUrl){URL.revokeObjectURL(frontDoorDetailImageUrl);frontDoorDetailImageUrl=""}}
async function loadFrontDoorDetailImage(row){
 const dialog=$("frontDoorDetailDialog"),image=$("frontDoorDetailImage"),imageStatus=$("frontDoorDetailImageStatus"),retry=$("frontDoorDetailImageRetry");if(!dialog||!image||!imageStatus)return;
 const token=++frontDoorDetailRequestToken;image.hidden=true;imageStatus.hidden=false;imageStatus.textContent="Loading private snapshot…";if(retry)retry.hidden=true;
 try{
  const blob=await cameraBinary(`/camera/front-door/image/${encodeURIComponent(row.snapshot_name)}`);
  if(token!==frontDoorDetailRequestToken||dialog.dataset.frontDoorEventId!==String(row.id))return;
  frontDoorDetailImageUrl=URL.createObjectURL(blob);image.onload=null;image.onerror=()=>{if(token!==frontDoorDetailRequestToken)return;if(frontDoorDetailImageUrl){URL.revokeObjectURL(frontDoorDetailImageUrl);frontDoorDetailImageUrl=""}image.hidden=true;imageStatus.hidden=false;imageStatus.textContent="The camera returned a file that is not a readable photo.";if(retry)retry.hidden=false};image.src=frontDoorDetailImageUrl;image.hidden=false;imageStatus.hidden=true;
 }catch(error){
  if(token!==frontDoorDetailRequestToken||dialog.dataset.frontDoorEventId!==String(row.id))return;
  console.warn("camera_frontend_image_error",{stage:"camera_detail_request",status:error?.status||0,code:error?.code||"request_failed"});imageStatus.textContent=cameraImageErrorMessage(error);imageStatus.hidden=false;if(retry)retry.hidden=false;
 }
}
function revokeFrontDoorFrameImages(){frontDoorFrameUrls.forEach(url=>URL.revokeObjectURL(url));frontDoorFrameUrls.clear()}
function frontDoorEventFacts(row){
 const analysis=row.analysis&&typeof row.analysis==="object"?row.analysis:{};
 const people=analysis.people_count??(analysis.person_detected?1:0),person=analysis.person_detected===true?"Detected in this image":analysis.person_detected===false?"Not detected in this image":"Unknown";
 const eventPresence=row.camera_event_feedback?.person_presence||"unknown",detectorCorrectness=row.camera_event_feedback?.detector_correctness||"unknown";
 const objects=Array.isArray(analysis.objects_near_door)&&analysis.objects_near_door.length?analysis.objects_near_door.map(item=>typeof item==="string"?item:item?.object).filter(Boolean):Array.isArray(analysis.objects)?analysis.objects.filter(Boolean):[];
 return `<div class="front-door-detail-facts"><div><span>Layne’s person detection in this image</span><b>${esc(person)}</b></div><div><span>People reported in image</span><b>${esc(people)}</b></div><div><span>Person present during event</span><b>${esc(smartStateLabel(eventPresence))}</b></div><div><span>Event detector review</span><b>${esc(smartStateLabel(detectorCorrectness))}</b></div><div><span>Activity description</span><b>${esc(smartStateLabel(analysis.activity||"unknown"))}</b></div><div><span>Objects</span><b>${esc(objects.length?objects.slice(0,5).join(", "):"None reported")}</b></div><div><span>Confidence</span><b>${esc(smartStateLabel(analysis.confidence||"unknown"))}</b></div></div>`;
}
function frontDoorEventDiagnostics(row){
 const analysis=row.analysis&&typeof row.analysis==="object"?row.analysis:{};
 const details=[analysis.analysis_status&&`Analysis: ${smartStateLabel(analysis.analysis_status)}`,analysis.scene_quality&&`Scene quality: ${smartStateLabel(analysis.scene_quality)}`,analysis.vision_mode&&`Vision mode: ${smartStateLabel(analysis.vision_mode)}`,analysis.inference_duration_ms!=null&&`Duration: ${Math.round(Number(analysis.inference_duration_ms))} ms`].filter(Boolean);
 return details.length?`<details class="front-door-detail-diagnostics"><summary>Diagnostics</summary><p>${esc(details.join(" · "))}</p></details>`:"";
}
async function openFrontDoorDetail(id){
 const row=frontDoorEvents.find(item=>String(item.id)===String(id));if(!row)return;
 const dialog=$("frontDoorDetailDialog"),restore=$("frontDoorDetailRestore"),remove=$("frontDoorDetailDelete"),retry=$("frontDoorDetailImageRetry");if(!dialog)return;
 revokeFrontDoorDetailImage();$('frontDoorDetailTitle').textContent=row.short_description||"Front Door event";$('frontDoorDetailMeta').innerHTML=`<span>${esc(smartTime(row.captured_at))}</span><span>${esc(row.camera_name||"Front Door Cam")}</span><span>${esc(cameraLocationLabel(row.location))}</span>`;$('frontDoorDetailDescription').textContent=row.full_description||row.summary||"No description available.";$('frontDoorDetailFacts').innerHTML=frontDoorEventFacts(row);$('frontDoorDetailDiagnostics').innerHTML=frontDoorEventDiagnostics(row);restore.hidden=!row.deleted_at;remove.hidden=!!row.deleted_at;dialog.dataset.frontDoorEventId=row.id;if(retry)retry.onclick=()=>loadFrontDoorDetailImage(row);dialog.showModal();loadFrontDoorDetailImage(row).catch(()=>{});if(typeof CameraFeedback!=="undefined")CameraFeedback.open(row);
 if(row.source==="local_runtime"){restore.hidden=true;remove.hidden=true}
 restore.onclick=()=>updateFrontDoorDeletion(row,false);remove.onclick=()=>updateFrontDoorDeletion(row,true);
}
async function updateFrontDoorDeletion(row,deleted){
 if(row.source==="local_runtime")return;
 const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session))return;
 const value=deleted?new Date().toISOString():null;
 const {error}=await sb.from("camera_events").update({deleted_at:value}).eq("id",row.id).eq("user_id",session.user.id);
 if(error){$("frontDoorDetailImageStatus").hidden=false;$("frontDoorDetailImageStatus").textContent="Could not update this event.";return}
 const fresh=frontDoorEvents.find(item=>String(item.id)===String(row.id));if(fresh){fresh.deleted_at=value;fresh.trash_expires_at=deleted?new Date(Math.min(Date.now()+7*86400000,new Date(fresh.captured_at).getTime()+14*86400000)).toISOString():null}
 await recordActivityEvent({event_id:`website:camera_event:${row.id}:${deleted?"deleted":"restored"}:${Date.now()}`,event_type:deleted?"camera_event_deleted":"camera_event_restored",category:"camera",title:deleted?"A camera event was moved to trash":"A camera event was restored",summary:deleted?"A front-door camera event was moved to the private trash view.":"A front-door camera event was restored from the private trash view.",importance:.38,room:"porch",device_id:"front_door_cam",related_entity:String(row.id),metadata:{action:deleted?"delete":"restore"}});
 revokeFrontDoorDetailImage();$("frontDoorDetailDialog").close();renderFrontDoorEvents();
}
async function refreshFrontDoorFrame(){
 const emptyHome=$("homeFrontDoorFrameEmpty"),emptyPage=$("frontDoorFrameEmpty"),home=$("homeFrontDoorFrame"),page=$("frontDoorFrame"),status=$("homeFrontDoorStatus"),live=$("frontDoorLiveStatus");
 if(!home&&!page)return;if(!smartHomeControlAllowed){[home,page].filter(Boolean).forEach(image=>{image.hidden=true});[emptyHome,emptyPage].filter(Boolean).forEach(node=>{node.hidden=false;node.textContent="Sign in to view the private camera."});return}
 if(frontDoorFrameBusy)return;frontDoorFrameBusy=true;
 try{const blob=await cameraBinary("/camera/front-door/frame"),next=[home,page].filter(Boolean).map(()=>URL.createObjectURL(blob));[home,page].filter(Boolean).forEach((image,index)=>{if(frontDoorFrameUrls.has(image.id))URL.revokeObjectURL(frontDoorFrameUrls.get(image.id));image.src=next[index];frontDoorFrameUrls.set(image.id,next[index]);image.hidden=false});[emptyHome,emptyPage].filter(Boolean).forEach(node=>{node.hidden=true});const stamp=new Date().toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});if(status)status.textContent=`Private preview updated ${stamp}.`;if(live)live.textContent=`Updated ${stamp}`}
 catch(error){[home,page].filter(Boolean).forEach(image=>{image.hidden=true});[emptyHome,emptyPage].filter(Boolean).forEach(node=>{node.hidden=false;node.textContent="Camera preview unavailable."});if(status)status.textContent="The secure camera bridge is unavailable.";if(live)live.textContent="Unavailable"}
 finally{frontDoorFrameBusy=false}
}
setInterval(()=>{if(!document.hidden&&smartHomeControlAllowed&&(currentPage==="home"||currentPage==="front-door"))refreshFrontDoorFrame().catch(()=>{})},10000);
setInterval(()=>{if(!document.hidden&&smartHomeControlAllowed&&currentPage==="front-door"&&!frontDoorLoading)loadFrontDoorEvents({runCleanup:false}).catch(()=>{})},15000);
function smartFailureKind(error){if(!SMART_HOME_API||error?.code==="bridge_not_configured")return "bridge";if([401,403].includes(error?.status)||["UNAUTHORIZED","FORBIDDEN","authentication_required","authentication_failed"].includes(error?.payload?.error?.code))return "authentication";if(error?.status>=500)return "service";return "network"}
function diagnosticTone(status){return ["online","authenticated"].includes(status)?"online":status==="degraded"?"stale":"offline"}
function diagnosticLabel(status){return ["online","authenticated"].includes(status)?"Online":status==="degraded"?"Degraded":status==="unknown"?"Unknown":"Offline"}
function renderDeviceDiagnostics(){
 const root=$("deviceDiagnostics");if(!root)return;
 const diagnostics=smartHomeState.diagnostics||{},failure=smartHomeFailure;
 const rows=[
  ["Bridge",diagnostics.bridge?.status||(!SMART_HOME_API||failure==="bridge"?"offline":"unknown"),diagnostics.bridge?.transport==="private_tailscale"?"Private Tailscale HTTPS":"Secure bridge path"],
  ["Authentication",diagnostics.authentication?.status||(failure==="authentication"?"offline":"unknown"),failure==="authentication"?"Owner session rejected":"Owner session"],
  ["Layne",diagnostics.layne?.status||"unknown",diagnostics.layne?.reason==="not_configured"?"Health check not configured":"Local agent health"],
  ["Smart-home service",diagnostics.smart_home?.status||(failure==="service"?"offline":"unknown"),diagnostics.smart_home?.reason==="network_error"?"Bridge cannot reach PC service":"PC service / registry"]
 ];
 const voice=diagnostics.voice||{}, microphones=Array.isArray(voice.microphones)?voice.microphones:[], whisper=voice.whisper||{};
 const microphoneRows=microphones.map(microphone=>{
  const connected=Boolean(microphone.connected), streaming=Boolean(microphone.audio_stream_healthy), vad=Boolean(microphone.vad_loaded);
  const age=microphone.last_audio_age_seconds==null?"—":`${Math.max(0,Math.round(Number(microphone.last_audio_age_seconds)*1000))} ms ago`;
  const state=connected?(streaming?"Connected":"Connected · stalled"):"Disconnected";
  return `<article class="device-diagnostic-card"><div><span>${esc(microphone.friendly_name||microphone.microphone_id||"Microphone")}</span><small>${esc(microphone.room||"unassigned")} · ${esc(microphone.microphone_id||"")}</small></div><b class="device-status-badge ${diagnosticTone(streaming?"online":connected?"degraded":"offline")}">${esc(state)}</b><small>Streaming: ${streaming?"yes":"no"} · VAD: ${vad?"ready":"not ready"} · Last packet: ${esc(age)}</small></article>`;
 }).join("");
 const whisperMarkup=`<section class="device-diagnostics-voice"><div class="section-head"><div><span class="eyebrow">VOICE INPUTS</span><h3>Microphone lanes</h3></div><small>${esc(voice.connected_microphone_count??0)}/${esc(voice.microphone_count??microphones.length)} connected</small></div>${microphoneRows||'<p class="quiet-state">No microphone lanes reported.</p>'}<div class="device-diagnostics-whisper"><span>WHISPER</span><b>${esc(whisper.model||"large-v3")}</b><small>${whisper.ready===false?"Unavailable":"Ready"} · Active jobs: ${esc(whisper.active_jobs??0)} · Queue: ${esc(whisper.queue??0)}</small></div></section>`;
 root.innerHTML=`<div class="device-diagnostics-grid">${rows.map(([name,status,detail])=>`<article class="device-diagnostic-card"><div><span>${esc(name)}</span><small>${esc(detail)}</small></div><b class="device-status-badge ${diagnosticTone(status)}">${diagnosticLabel(status)}</b></article>`).join("")}</div>${whisperMarkup}${failure?`<p class="device-diagnostics-error">API: ${esc(failure==="authentication"?"Authentication failed":failure==="bridge"?"Bridge unavailable":failure==="service"?"Smart-home service unavailable":"Network/API request failed")} · ${esc(smartErrorMessage({code:failure}))}</p>`:""}`;
}
function deviceTypeLabel(device){return smartStateLabel(device?.type||"device")}
function deviceSubcategoryLabel(device){const value=device?.subcategory||device?.category;return value?smartStateLabel(value):""}
function deviceSubcategoryId(device){return String(device?.subcategory||device?.category||"").trim().toLowerCase().replace(/[\s-]+/g,"_").replace(/[^a-z0-9_]/g,"")}
function deviceBrightness(device){const value=device?.attributes?.brightness;return Number.isFinite(Number(value))?Math.max(0,Math.min(100,Math.round(Number(value)))):null}
function devicePowerState(device){
 const raw=device?.state??device?.attributes?.power;
 if(raw===true||["on","true","1","active"].includes(String(raw).toLowerCase()))return "on";
 if(raw===false||["off","false","0","inactive"].includes(String(raw).toLowerCase()))return "off";
 return String(raw??"unknown").toLowerCase();
}
function deviceLastActivity(device){const attrs=device?.attributes||{};return device?.last_state_changed_at||attrs.last_state_change||attrs.last_event_received||attrs.last_detected_at||attrs.last_detected||attrs.last_audio_at||device?.last_seen}
function deviceFreshnessLine(device){if(!deviceOnline(device))return deviceLastActivity(device)?`Last seen ${smartRelative(deviceLastActivity(device))}`:"Offline";if(!deviceFresh(device))return `State stale${deviceLastActivity(device)?` · ${smartRelative(deviceLastActivity(device))}`:""}`;const relative=smartRelative(deviceLastActivity(device));return relative?`Updated ${relative}`:"Updated just now"}
function deviceStatusTone(device){if(!deviceOnline(device))return "offline";if(!deviceFresh(device))return "stale";return "online"}
function devicePowerStatusLabel(device){if(!deviceOnline(device))return "Offline";if(!deviceFresh(device))return "Stale";const state=devicePowerState(device);return state==="on"?"On":state==="off"?"Off":smartStateLabel(state)}
function deviceStatusLine(device){
 if(!deviceOnline(device))return "Offline";
 if(!deviceFresh(device))return "Stale";
 const capabilities=device.capabilities||[],state=devicePowerState(device);
 if(capabilities.includes("power")){
   const brightness=deviceBrightness(device);
   return state==="on"?(brightness==null?"On":`On · ${brightness}%`):state==="off"?"Off":smartStateLabel(state);
 }
 if(capabilities.includes("presence"))return smartStateLabel(device.state);
 if(capabilities.some(x=>["audio_input","microphone_status","status","health"].includes(x)))return `Online · ${smartStateLabel(device.state)}`;
 return state==="unknown"?"Online":smartStateLabel(device.state);
}
function isFrontDoorCamera(device){return device?.device_id==="front_door_cam"||String(device?.type||"").toLowerCase()==="camera"&&canonicalRoomId(device?.room)==="porch"}
function capabilityLabel(capability){return smartStateLabel(capability)}
function presenceLastDetected(device){const attrs=device?.attributes||{};return attrs.last_detected_at||attrs.last_detected||attrs.last_state_change||attrs.last_event_received||device?.last_seen}
function unknownCapabilityMarkup(device){
 const known=new Set(["power","brightness","presence","audio_input","microphone_status","status","health"]);
 return (device.capabilities||[]).filter(capability=>!known.has(capability)).map(capability=>`<span class="device-capability">${esc(capabilityLabel(capability))}</span>`).join("");
}
function deviceControlsMarkup(device){
 const capabilities=device.capabilities||[],online=deviceUsable(device),id=esc(device.device_id),locked=!smartHomeControlAllowed;
 let html="";
 if(capabilities.includes("power")){
   const state=devicePowerState(device);
   html+=`<div class="device-control-group"><span class="device-control-label">Power</span><div class="device-toggle"><button type="button" class="device-action ${state==="on"?"selected":""}" data-device-id="${id}" data-device-action="power" data-device-value="on" ${!online||locked?"disabled":""}>On</button><button type="button" class="device-action ${state==="off"?"selected":""}" data-device-id="${id}" data-device-action="power" data-device-value="off" ${!online||locked?"disabled":""}>Off</button></div></div>`;
 }
 if(capabilities.includes("brightness")){
   const brightness=deviceBrightness(device),value=brightness==null?0:brightness;
   html+=`<div class="device-control-group"><div class="device-control-heading"><span class="device-control-label">Brightness</span><b data-device-brightness-output="${id}">${brightness==null?"—":brightness+"%"}</b></div><input class="device-range" type="range" min="0" max="100" step="1" value="${value}" data-device-id="${id}" data-device-action="brightness" aria-label="${esc(device.friendly_name||"Device")} brightness" ${!online||locked?"disabled":""}></div>`;
 }
 if(capabilities.includes("presence")){
   const detected=presenceLastDetected(device);
   const attrs=device.attributes||{},metadata=attrs.metadata||{};
   html+=`<div class="device-info-row"><span>Presence</span><b>${esc(deviceStatusLine(device)==="Stale"?"Stale":online?smartStateLabel(device.state):"Offline")}</b></div>${detected?`<div class="device-info-row"><span>Last detected</span><b>${esc(smartTime(detected)||"Available")}</b></div>`:""}${metadata.illumination!=null?`<div class="device-info-row"><span>Illumination</span><b>${esc(metadata.illumination)}</b></div>`:""}${metadata.linkquality!=null?`<div class="device-info-row"><span>Link quality</span><b>${esc(metadata.linkquality)}</b></div>`:""}`;
 }
 if(capabilities.some(x=>["audio_input","microphone_status","status","health"].includes(x)))html+=`<div class="device-info-row"><span>Status</span><b>${esc(online?smartStateLabel(device.state):"Offline")}</b></div>`;
 const future=unknownCapabilityMarkup(device);if(future)html+=`<div class="device-capabilities"><span class="device-control-label">Capabilities</span><div>${future}</div></div>`;
 if(locked&&capabilities.some(x=>["power","brightness"].includes(x)))html+=`<p class="device-control-note">Sign in to control devices.</p>`;
 return html||`<div class="device-info-row"><span>State</span><b>${esc(deviceOnline(device)?smartStateLabel(device.state):"Offline")}</b></div>`;
}
function deviceCardMarkup(device,{showSubcategory=true}={}){
 const tone=deviceStatusTone(device),id=esc(device.device_id);
 if(isFrontDoorCamera(device))return `<article class="device-card camera-device-card ${tone!=="online"?"device-offline":""}" id="device-card-${id}" data-device-card="${id}"><button type="button" class="camera-device-open" data-camera-open="front-door"><div class="device-card-head"><div><h3>Front Door Cam</h3><p>Camera · Front Door / Porch</p></div><span class="device-status-badge ${tone}">${tone==="online"?"Online":tone==="stale"?"Stale":"Offline"}</span></div><div class="device-current-state"><span>Person status</span><b>${esc(deviceStatusLine(device))}</b></div><div class="device-updated">${esc(device.attributes?.analysis_description||deviceFreshnessLine(device))}</div><span class="camera-device-link">Open camera shelf →</span></button></article>`;
 const subcategory=showSubcategory?deviceSubcategoryLabel(device):"",labels=[deviceTypeLabel(device),subcategory,smartStateLabel(deviceRoomId(device))].filter(Boolean);
 return `<article class="device-card ${tone!=="online"?"device-offline":""}" id="device-card-${id}" data-device-card="${id}"><div class="device-card-head"><div><h3>${esc(device.friendly_name||device.device_id)}</h3><p>${labels.map(esc).join(" · ")}</p></div><span class="device-status-badge ${tone}">${tone==="online"?"Online":tone==="stale"?"Stale":"Offline"}</span></div><div class="device-current-state"><span>Current state</span><b>${esc(deviceStatusLine(device))}</b></div><div class="device-controls">${deviceControlsMarkup(device)}</div><div class="device-updated">${esc(deviceFreshnessLine(device))}</div>${deviceVoiceSettingsMarkup(device)}</article>`;
}
function voiceRoomSettings(roomId){return (smartHomeState.voice?.rooms||[]).find(room=>room.room_id===roomId)||null}
function deviceVoiceSettingsMarkup(device){
 if(device?.type!=="speaker"&&device?.device_class!=="audio_output")return "";
 const roomId=canonicalRoomId(deviceRoomId(device));if(!roomId)return "";
 const room=voiceRoomSettings(roomId),enabled=typeof room?.enabled==="boolean"?room.enabled:null,name=room?.name||smartStateLabel(roomId),state=enabled==null?"unknown":enabled?"enabled":"disabled";
 const action=enabled===false?"true":"false",label=enabled==null?"Voice status unavailable":`Voice ${enabled?"enabled":"disabled"}`;
 return `<div class="device-voice-settings" data-state="${state}"><div class="device-voice-copy"><span class="device-voice-dot" data-state="${state}" aria-hidden="true"></span><div><b>Layne voice</b><small>${esc(label)}</small></div></div><button type="button" class="device-voice-toggle" data-voice-room="${esc(roomId)}" data-voice-enabled="${action}" ${enabled==null||!smartHomeControlAllowed?"disabled":""} aria-label="${esc(enabled===false?"Enable":"Disable")} Layne voice responses in ${esc(name)}">${enabled===false?"Enable":"Disable"}</button></div>`;
}
function canonicalRoomId(value){
 const raw=typeof value==="object"&&value?value.room_id||value.area_id||value.id||value.name:value;
 const normalized=String(raw??"").trim().toLowerCase().replace(/[ -]+/g,"_");
 if(!normalized||normalized==="unassigned"||normalized==="unknown"||normalized==="none")return "";
 const aliases={livingroom:"living_room",living_room:"living_room",lounge:"living_room",family_room:"living_room",bedroom:"bedroom",bed_room:"bedroom",my_bedroom:"bedroom",the_bedroom:"bedroom",kitchen:"kitchen",the_kitchen:"kitchen",hall:"hallway",hallway:"hallway",corridor:"hallway",diningroom:"dining_room",dining_room:"dining_room",dining_area:"dining_room",bathroom:"bathroom",bath_room:"bathroom",restroom:"bathroom",washroom:"bathroom",porch:"porch",front_porch:"porch",front_door:"porch",frontdoor:"porch"};
 return aliases[normalized]||(/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(normalized)?normalized:"");
}
function roomIdFromFriendlyName(value){
 const text=String(value||"").toLowerCase();
 for(const [roomId,aliases] of Object.entries({living_room:["living room","livingroom","lounge","family room"],bedroom:["bedroom","bed room"],kitchen:["kitchen"],hallway:["hallway","hall","corridor"],dining_room:["dining room","diningroom","dining area"],bathroom:["bathroom","bath room","restroom","washroom"],porch:["porch","front porch","front door","frontdoor"]}))if(aliases.some(alias=>text.includes(alias)))return roomId;
 return "";
}
function roomDisplayName(room){return room?.room_id==="porch"?"Front Door / Porch":room?.friendly_name||smartStateLabel(room?.room_id||"Unassigned")}
function roomMembershipIndex(){
 const memberships=new Map();
 for(const room of (smartHomeState.rooms||[])){
  const roomId=canonicalRoomId(room?.room_id||room?.area_id||room?.id||room?.name);if(!roomId)continue;
  for(const reference of (Array.isArray(room?.devices)?room.devices:[])){
   const deviceId=typeof reference==="string"?reference:reference?.device_id;
   if(deviceId&&!memberships.has(String(deviceId)))memberships.set(String(deviceId),roomId);
  }
 }
 return memberships;
}
function deviceRoomId(device,memberships=roomMembershipIndex()){
 const membership=memberships.get(String(device?.device_id||""));if(membership)return membership;
 for(const value of [device?.room,device?.room_id,device?.registry_room,device?.area_id,device?.area,device?.attributes?.room,device?.metadata?.room,device?.config?.room]){const roomId=canonicalRoomId(value);if(roomId)return roomId;}
 return roomIdFromFriendlyName(device?.friendly_name||device?.canonical_name)||"unassigned";
}
function roomDevices(room){return Array.isArray(room?.devices)?room.devices:smartHomeState.devices.filter(device=>deviceRoomId(device)===(room.room_id||"unassigned"))}
function roomLightDevices(room){return room?roomDevices(room).filter(device=>!isFrontDoorCamera(device)&&device.capabilities?.includes("power")):[]}
function roomDimmableDevices(room){return roomLightDevices(room).filter(device=>device.capabilities?.includes("brightness"))}
function homeRoomLightStatus(lights){
 if(!lights.length)return "No lights";
 const known=lights.filter(device=>deviceUsable(device)&&["on","off"].includes(devicePowerState(device)));
 if(!known.length)return lights.every(device=>!deviceOnline(device))?"Offline":"Unavailable";
 const onCount=known.filter(device=>devicePowerState(device)==="on").length,unavailable=lights.length-known.length;
 if(onCount===known.length&&known.length===lights.length)return "On";
 if(onCount===0&&known.length===lights.length)return "Off";
 return `${onCount} of ${lights.length} on${unavailable?` · ${unavailable} unavailable`:""}`;
}
function homeRoomLightRowMarkup(room,label,lights,group){
 const roomId=canonicalRoomId(room.room_id)||"unassigned",status=homeRoomLightStatus(lights),canControl=smartHomeControlAllowed&&lights.some(deviceUsable),allOn=lights.length>0&&lights.every(device=>deviceUsable(device)&&devicePowerState(device)==="on"),allOff=lights.length>0&&lights.every(device=>deviceUsable(device)&&devicePowerState(device)==="off");
 return `<article class="home-control-card ${lights.some(device=>!deviceUsable(device))?"device-offline":""}"><div class="home-control-copy"><b>${esc(label)}</b><span class="home-control-state" aria-label="Current status: ${esc(status)}">${esc(status)}</span></div><div class="home-power-toggle" role="group" aria-label="${esc(label)} power"><button type="button" class="device-action ${allOff?"selected":""}" data-home-room-id="${esc(roomId)}" data-home-room-group="${esc(group)}" data-home-room-value="off" aria-pressed="${allOff}" ${!canControl?"disabled":""}>Off</button><button type="button" class="device-action ${allOn?"selected":""}" data-home-room-id="${esc(roomId)}" data-home-room-group="${esc(group)}" data-home-room-value="on" aria-pressed="${allOn}" ${!canControl?"disabled":""}>On</button></div></article>`;
}
function roomLightControlsMarkup(room,{showHeading=true}={}){
 const roomId=canonicalRoomId(room.room_id)||"unassigned",lights=roomLightDevices(room),available=lights.filter(deviceUsable),dimmable=roomDimmableDevices(room),availableDimmable=dimmable.filter(deviceUsable);
 if(!lights.length&&!dimmable.length)return "";
 const onCount=lights.filter(device=>deviceUsable(device)&&devicePowerState(device)==="on").length;
 const unavailable=lights.length-available.length;
 const brightnessValues=availableDimmable.map(deviceBrightness).filter(value=>value!=null);
 const brightness=brightnessValues.length?Math.round(brightnessValues.reduce((sum,value)=>sum+value,0)/brightnessValues.length):null;
 const allOn=lights.length>0&&available.length===lights.length&&onCount===lights.length;
 const allOff=lights.length>0&&available.length===lights.length&&onCount===0;
 const powerDisabled=!smartHomeControlAllowed||!available.length;
 return `<div class="room-light-controls" aria-label="${esc(roomDisplayName(room))} overall light settings"><div class="room-light-controls-head"><div class="room-light-copy"><span class="eyebrow">OVERALL SETTINGS</span>${showHeading?"<h4>All Lights</h4>":""}<p>${lights.length?`${onCount} of ${lights.length} on${unavailable?` · ${unavailable} unavailable`:""}`:"No power controls configured"}</p></div><div class="room-light-power" role="group" aria-label="${esc(roomDisplayName(room))} lights power"><button type="button" class="device-action ${allOn?"selected":""}" data-room-id="${esc(roomId)}" data-room-action="power" data-room-value="on" aria-pressed="${allOn}" ${powerDisabled?"disabled":""}>On</button><button type="button" class="device-action ${allOff?"selected":""}" data-room-id="${esc(roomId)}" data-room-action="power" data-room-value="off" aria-pressed="${allOff}" ${powerDisabled?"disabled":""}>Off</button></div></div>${dimmable.length?`<div class="room-brightness-control"><div class="room-brightness-heading"><label for="room-brightness-${esc(roomId)}">Brightness</label><output data-room-brightness-output="${esc(roomId)}">${brightness==null?"—":`${brightness}%`}</output></div><input id="room-brightness-${esc(roomId)}" class="device-range" type="range" min="0" max="100" step="1" value="${brightness??0}" data-room-id="${esc(roomId)}" data-room-action="brightness" aria-label="${esc(roomDisplayName(room))} brightness for all lights" ${!smartHomeControlAllowed||!availableDimmable.length?"disabled":""}></div>`:""}</div>`;
}
function roomDeviceSectionsMarkup(room){
 if(window.LightControls)return window.LightControls.roomMarkup(room);
 const ordered=roomDevices(room).slice().sort((a,b)=>(deviceStatusTone(a)==="online"?1:-1)-(deviceStatusTone(b)==="online"?1:-1));
 const categories=new Map(),uncategorized=[];
 for(const device of ordered){const category=deviceSubcategoryId(device);if(!category){uncategorized.push(device);continue}if(!categories.has(category))categories.set(category,[]);categories.get(category).push(device)}
 const roomId=canonicalRoomId(room.room_id)||"unassigned";
 const sectionMarkup=(key,label,devices,category,extraMarkup="",count=devices.length)=>{const headingId=`device-category-${roomId}-${key}`;return `<section class="device-subcategory-group" data-device-category="${esc(key)}" aria-labelledby="${esc(headingId)}"><div class="device-subcategory-head"><div><span class="eyebrow">${category?"CATEGORY":"OTHER DEVICES"}</span><h4 id="${esc(headingId)}">${esc(label)}</h4></div><span class="room-presence-badge">${count} device${count===1?"":"s"}</span></div>${extraMarkup}${devices.length?`<div class="device-grid">${devices.map(device=>deviceCardMarkup(device,{showSubcategory:false})).join("")}</div>`:""}</section>`};
 if(roomId==="living_room"){
  const lights=ordered.filter(device=>device.capabilities?.includes("power")),mood=lights.filter(device=>deviceSubcategoryId(device)==="mood_lighting"),allLights=lights.filter(device=>deviceSubcategoryId(device)!=="mood_lighting"),nonLights=ordered.filter(device=>!device.capabilities?.includes("power"));
  const sections=[];
  if(lights.length)sections.push(sectionMarkup("all_lights","All Lights",allLights,true,roomLightControlsMarkup(room,{showHeading:false}),lights.length));
  if(mood.length)sections.push(sectionMarkup("mood_lighting","Mood Lighting",mood,true));
  const otherCategories=new Map(),uncategorizedDevices=[];
  for(const device of nonLights){const category=deviceSubcategoryId(device);if(!category){uncategorizedDevices.push(device);continue}if(!otherCategories.has(category))otherCategories.set(category,[]);otherCategories.get(category).push(device)}
  for(const [key,devices] of [...otherCategories.entries()].sort((a,b)=>deviceSubcategoryLabel(a[1][0]).localeCompare(deviceSubcategoryLabel(b[1][0]),"en",{sensitivity:"base"})))sections.push(sectionMarkup(key,deviceSubcategoryLabel(devices[0]),devices,true));
  if(uncategorizedDevices.length)sections.push(sectionMarkup("other_devices","Other Devices",uncategorizedDevices,false));
  return sections.join("");
 }
 if(!categories.size)return `${roomLightControlsMarkup(room)}${ordered.length?`<div class="device-grid">${ordered.map(device=>deviceCardMarkup(device)).join("")}</div>`:""}`;
 const sections=[...categories.entries()].sort((a,b)=>deviceSubcategoryLabel(a[1][0]).localeCompare(deviceSubcategoryLabel(b[1][0]),"en",{sensitivity:"base"})).map(([key,devices])=>sectionMarkup(key,deviceSubcategoryLabel(devices[0]),devices,true));
 if(uncategorized.length)sections.push(sectionMarkup("other_devices","Other Devices",uncategorized,false));
 return `${roomLightControlsMarkup(room)}${sections.join("")}`;
}
function smartHomeRooms(){
 const memberships=roomMembershipIndex(),byId=new Map();
 for(const source of (smartHomeState.rooms||[])){
  const roomId=canonicalRoomId(source?.room_id||source?.area_id||source?.id||source?.name);if(!roomId)continue;
  byId.set(roomId,{...source,room_id:roomId,friendly_name:source.friendly_name||source.name||smartStateLabel(roomId),devices:[]});
 }
 smartHomeState.devices.forEach(device=>{const roomId=deviceRoomId(device,memberships);if(!byId.has(roomId))byId.set(roomId,{room_id:roomId,friendly_name:roomId==="unassigned"?"Unassigned":smartStateLabel(roomId),devices:[]});byId.get(roomId).devices.push(device)});
 return [...byId.values()].map(room=>({...room,devices:room.devices||[]})).filter(room=>room.devices.length||room.room_id!=="unassigned").sort((a,b)=>{const livingRoomOrder=Number(b.room_id==="living_room")-Number(a.room_id==="living_room");return livingRoomOrder||roomAttentionScore(b)-roomAttentionScore(a)});
}
function roomPresenceLabel(room){const devices=roomDevices(room),sensors=devices.filter(device=>device.capabilities?.includes("presence")),valid=sensors.filter(device=>deviceUsable(device)&&String(device.state||"").toLowerCase()!=="unknown");if(!sensors.length)return "Presence unavailable";if(!valid.length)return sensors.some(device=>deviceOnline(device))?"Presence stale":"Offline";return valid.some(device=>["occupied","present","detected","motion"].includes(String(device.state||"").toLowerCase()))?"Occupied":"Clear"}
function roomLightLabel(room){const lights=roomDevices(room).filter(device=>device.capabilities?.includes("power")),active=lights.filter(device=>deviceUsable(device)&&devicePowerState(device)==="on"),brightness=active.map(deviceBrightness).filter(value=>value!=null);if(!lights.length)return "Lights: —";if(!active.length)return "Lights: Off";if(active.length===1&&brightness.length===1)return `Lights: On · ${brightness[0]}%`;return `Lights: ${active.length} on`}
function roomMicrophoneLabel(room){const microphones=roomDevices(room).filter(device=>device.capabilities?.some(capability=>["audio_input","microphone_status"].includes(capability)));if(!microphones.length)return "";const active=microphones.filter(device=>deviceUsable(device));return active.length?`Microphone: ${smartStateLabel(active[0].state)}`:`Microphone: ${microphones.some(device=>deviceOnline(device))?"Stale":"Offline"}`}
function roomAttentionScore(room){const devices=roomDevices(room),offline=devices.filter(device=>!deviceOnline(device)).length,stale=devices.filter(device=>deviceOnline(device)&&!deviceFresh(device)).length,occupied=roomPresenceLabel(room)==="Occupied",active=devices.some(device=>deviceUsable(device)&&!(["off","clear","unknown"].includes(String(device.state||"").toLowerCase())));return offline*100+stale*50+(occupied?10:0)+(active?5:0)}
function roomHealthLine(room){const devices=roomDevices(room),offline=devices.filter(device=>!deviceOnline(device)).length,stale=devices.filter(device=>deviceOnline(device)&&!deviceFresh(device)).length;if(offline)return `${offline} device${offline===1?"":"s"} offline`;if(stale)return `${stale} state${stale===1?"":"s"} stale`;return "All systems normal"}
function deviceActivityText(event){const device=smartHomeState.devices.find(item=>item.device_id===event.device_id),name=device?.friendly_name||event.device_id||"Smart home";if(event.type==="command.request")return "Layne command received";if(event.type==="device.online")return `${name} came online`;if(event.type==="device.offline")return `${name} went offline`;if(event.type==="device.state_changed")return `${name} · ${smartStateLabel(event.new)}`;return "Smart-home update"}
function recentSmartHomeEvents(){return (smartHomeState.events||[]).filter(event=>event.type?.startsWith("device.")||event.type==="command.request").slice().sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp)).slice(0,5)}
function focusDevice(deviceId){setPage("devices");if(window.LightControls&&smartHomeState.devices.find(d=>d.device_id===deviceId)?.capabilities?.includes("brightness")){window.LightControls.openDevice(deviceId);return}setTimeout(()=>{const card=document.querySelector(`[data-device-card="${CSS.escape(deviceId)}"]`);if(card){card.scrollIntoView({behavior:"smooth",block:"center"});card.classList.add("device-highlight");setTimeout(()=>card.classList.remove("device-highlight"),1600)}},50)}
function bindHomeDeviceLinks(){document.querySelectorAll("[data-device-jump]").forEach(button=>button.onclick=()=>focusDevice(button.dataset.deviceJump));document.querySelectorAll("[data-camera-open]").forEach(button=>button.onclick=()=>setPage("front-door"));document.querySelectorAll("[data-room-jump]").forEach(button=>button.onclick=()=>{setPage("devices");if(window.LightControls)window.LightControls.openRoom(button.dataset.roomJump);else setTimeout(()=>document.getElementById(`smart-room-${CSS.escape(button.dataset.roomJump)}`)?.scrollIntoView({behavior:"smooth",block:"start"}),50)})}
function snapshotDevice(device){return device?{...device,attributes:{...(device.attributes||{})}}:null}
function beginDeviceAction(deviceId,body){
 const device=smartHomeState.devices.find(item=>item.device_id===deviceId),previous=snapshotDevice(device);if(!previous)return {previous:null,version:0};
 const version=++smartHomeActionSequence;
 smartHomePendingActions.delete(deviceId);
 applyDeviceActionState(deviceId,body);
 smartHomePendingActions.set(deviceId,{version,body,optimistic:snapshotDevice(smartHomeState.devices.find(device=>device.device_id===deviceId)),awaitingConfirmation:false,expiresAt:Date.now()+10000});
 renderHomeDeviceStatus();renderDevicesPage();
 return {previous,version};
}
function pendingDeviceState(device){
 const pending=smartHomePendingActions.get(device.device_id);if(!pending)return device;
 if(pending.expiresAt<Date.now()){smartHomePendingActions.delete(device.device_id);return device}
 return {...device,state:pending.optimistic?.state,attributes:{...(device.attributes||{}),...(pending.optimistic?.attributes||{})},freshness:"fresh",last_state_changed_at:pending.optimistic?.last_state_changed_at||device.last_state_changed_at};
}
function actionStillCurrent(deviceId,version){return version>0&&smartHomePendingActions.get(deviceId)?.version===version}
async function refreshAfterDeviceAction(deviceId,version){
 const refreshed=await loadSmartHome({silent:true});
 if(actionStillCurrent(deviceId,version)){
  setTimeout(async()=>{if(!actionStillCurrent(deviceId,version))return;smartHomePendingActions.delete(deviceId);await loadSmartHome({silent:true}).catch(()=>{})},1500);
 }
 return refreshed;
}
function applyDeviceActionState(deviceId,body){
 const device=smartHomeState.devices.find(item=>item.device_id===deviceId);if(!device)return null;
 const previous=snapshotDevice(device),action=String(body?.action||"").toLowerCase();
 if(action==="power"&&device.capabilities?.includes("power"))device.state=String(body.value).toLowerCase()==="off"?"off":"on";
 if(action==="brightness"&&device.capabilities?.includes("brightness")){
  const value=Math.max(0,Math.min(100,Math.round(Number(body.value))));
  if(Number.isFinite(value))device.attributes={...(device.attributes||{}),brightness:value};
 }
 if((action==="power"&&device.capabilities?.includes("power"))||(action==="brightness"&&device.capabilities?.includes("brightness"))){
  device.freshness="fresh";
  device.last_state_changed_at=new Date().toISOString();
  renderHomeDeviceStatus();renderDevicesPage();
 }
 return previous;
}
function restoreDeviceSnapshot(deviceId,previous){
 const device=smartHomeState.devices.find(item=>item.device_id===deviceId);if(!device||!previous)return;
 Object.assign(device,previous);renderHomeDeviceStatus();renderDevicesPage();
}
async function sendRoomPower(roomId,value,lightsOverride=null,statusId="deviceStatus"){
 return sendRoomLightAction(roomId,{action:"power",value},"power","room lights",{lightsOverride,statusId});
}
async function sendHomeRoomPower(roomId,group,value){
 const room=smartHomeRooms().find(item=>item.room_id===roomId);if(!room)return;
 const allLights=roomLightDevices(room),lights=group==="mood_lighting"?allLights.filter(device=>deviceSubcategoryId(device)==="mood_lighting"):allLights;
 return sendRoomPower(roomId,value,lights,"homeControlStatus");
}
async function sendRoomBrightness(roomId,value){
 return sendRoomLightAction(roomId,{action:"brightness",value},"brightness","room brightness");
}
async function sendRoomLightAction(roomId,body,capability,label,{lightsOverride=null,statusId="deviceStatus"}={}){
 const status=$(statusId);
 if(!smartHomeControlAllowed){if(status)status.textContent="Sign in to control devices.";return}
 const room=smartHomeRooms().find(item=>item.room_id===roomId),lights=lightsOverride||(capability==="brightness"?roomDimmableDevices(room):roomLightDevices(room)),available=lights.filter(deviceUsable);
 if(window.LightControls&&lights.length){window.LightControls.controlDevices(lights,body);return}
 if(!available.length){if(status)status.textContent="No available lights to control in this room.";return}
 const actions=available.map(device=>({device,action:beginDeviceAction(device.device_id,body)}));if(status)status.textContent=`Updating ${label}…`;
 const results=await Promise.allSettled(actions.map(({device})=>smartHomeFetch(`/devices/${encodeURIComponent(device.device_id)}/actions`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})));
 const succeeded=[],failed=[];
 results.forEach((result,index)=>{const item=actions[index];if(result.status==="fulfilled")succeeded.push(item);else{failed.push(item);if(actionStillCurrent(item.device.device_id,item.action.version)){smartHomePendingActions.delete(item.device.device_id);restoreDeviceSnapshot(item.device.device_id,item.action.previous)}}});
 let refreshed=true;
 if(succeeded.length)refreshed=(await Promise.all(succeeded.map(({device,action})=>actionStillCurrent(device.device_id,action.version)?refreshAfterDeviceAction(device.device_id,action.version):true))).every(Boolean);
 const unavailable=lights.length-available.length;
 if(status){
  if(failed.length)status.textContent=`Updated ${succeeded.length} of ${available.length} available lights; ${failed.length} failed${unavailable?`, ${unavailable} unavailable`:""}.`;
  else if(unavailable)status.textContent=`Updated ${succeeded.length} available lights; ${unavailable} unavailable.`;
  else status.textContent=refreshed?"Room lights updated.":"Room light command sent; showing requested state until devices confirm.";
 }
}
function renderHomeVoiceStatus(){
 const card=$("homeVoiceCard");if(!card)return;
 const status=smartHomeState.voice,state=status?.state==="enabled"?"healthy":status?.state==="partial"?"degraded":status?.state==="disabled"?"offline":"unknown";
 card.dataset.state=state;card.querySelector(".network-status-dot")?.setAttribute("data-state",state);
 const message=$("homeVoiceMessage");if(message)message.textContent=status?.summary||((smartHomeLoaded||smartHomeUnavailable)?"Voice status unavailable":"Checking voice status…");
}
$("homeVoiceCard")?.addEventListener("click",()=>setPage("devices"));
function renderHomeDeviceStatus(){
 const root=$("homeDeviceStatus");if(!root)return;
 smartHomeState.devices=smartHomeState.devices.map(pendingDeviceState);
 if(smartHomeUnavailable){root.innerHTML=`<div class="quiet-state"><b>Smart Home</b><br>${esc(smartFailureKind(smartHomeFailure)==="authentication"?"Authentication failed.":"Bridge or smart-home service unavailable.")}</div>`;return}
 if(!smartHomeLoaded){root.innerHTML='<div class="quiet-state">Loading controls…</div>';return}
 const rooms=smartHomeRooms().filter(room=>roomLightDevices(room).length);
 if(!rooms.length){root.innerHTML='<div class="quiet-state">No controllable room lights configured.</div>';return}
 const rows=rooms.flatMap(room=>{
  const lights=roomLightDevices(room),roomName=roomDisplayName(room);
  if(room.room_id!=="living_room")return [homeRoomLightRowMarkup(room,roomName,lights,"whole_room")];
  const moodLights=lights.filter(device=>deviceSubcategoryId(device)==="mood_lighting");
  return [homeRoomLightRowMarkup(room,`${roomName} · Mood Lighting`,moodLights,"mood_lighting"),homeRoomLightRowMarkup(room,`${roomName} · Whole Room`,lights,"whole_room")];
 });
 root.innerHTML=`<div class="home-control-grid">${rows.join("")}</div>`;
 bindDeviceControls();
}
function renderDevicesPage(){
 window.LightControls?.sync();
 if(window.LightControls?.interacting)return;
 const summary=$("deviceRoomSummary"),rooms=$("deviceRooms");if(!summary||!rooms)return;
 maybeLoadFrontDoorState();
 smartHomeState.devices=mergeFrontDoorDevice(smartHomeState.devices);
 smartHomeState.devices=smartHomeState.devices.map(pendingDeviceState);
 renderDeviceDiagnostics();
 const hasSnapshot=smartHomeLoaded||smartHomeState.devices.length>0||smartHomeState.rooms.length>0;
 if(smartHomeUnavailable&&!hasSnapshot){summary.innerHTML="";rooms.innerHTML=`<div class="system-card"><b>Smart-home data unavailable</b><p>${esc(smartErrorMessage({code:smartHomeFailure||"network_error"}))}. The bridge will keep retrying while this page is open.</p></div>`;return}
 if(!hasSnapshot){summary.innerHTML="";rooms.innerHTML='<div class="system-card"><b>Loading device status…</b></div>';return}
 if(!smartHomeState.devices.length){summary.innerHTML="";rooms.innerHTML='<div class="system-card"><b>No devices configured</b><p>Add a device to Layne’s registry and it will appear here automatically.</p></div>';return}
 const grouped=smartHomeRooms();
 summary.innerHTML=grouped.map(room=>`<button type="button" class="device-room-summary-card" data-room-jump="${esc(room.room_id)}"><span>${esc(roomDisplayName(room))}</span><b>${room.online_devices??roomDevices(room).filter(device=>deviceOnline(device)).length}/${room.device_count??roomDevices(room).length}</b><small>online · ${esc(roomHealthLine(room))}</small></button>`).join("");
 rooms.innerHTML=grouped.map(room=>{const roomState=roomPresenceLabel(room);return `<section class="device-room" id="smart-room-${esc(room.room_id)}" data-room-section="${esc(room.room_id)}"><div class="device-room-head"><div><span class="eyebrow">ROOM</span><h3>${esc(roomDisplayName(room))}</h3></div><span class="room-presence-badge ${roomState==="Offline"||roomState.includes("stale")?"offline":""}">${esc(roomState)}</span></div>${roomDeviceSectionsMarkup(room)}</section>`}).join("");
 bindDeviceControls();
 bindHomeDeviceLinks();
}
function bindDeviceControls(){
 document.querySelectorAll("[data-camera-open]").forEach(button=>button.onclick=()=>setPage("front-door"));
 document.querySelectorAll("[data-device-action=power]").forEach(button=>button.onclick=()=>sendDeviceAction(button.dataset.deviceId,{action:"power",value:button.dataset.deviceValue}));
 document.querySelectorAll("[data-device-action=brightness]").forEach(input=>{input.oninput=()=>{const output=document.querySelector(`[data-device-brightness-output="${CSS.escape(input.dataset.deviceId)}"]`);if(output)output.textContent=input.value+"%"};input.onchange=()=>sendDeviceAction(input.dataset.deviceId,{action:"brightness",value:Number(input.value)})});
 document.querySelectorAll("[data-room-action=power]").forEach(button=>button.onclick=()=>sendRoomPower(button.dataset.roomId,button.dataset.roomValue));
 document.querySelectorAll("[data-room-action=brightness]").forEach(input=>{input.oninput=()=>{const output=document.querySelector(`[data-room-brightness-output="${CSS.escape(input.dataset.roomId)}"]`);if(output)output.textContent=input.value+"%"};input.onchange=()=>sendRoomBrightness(input.dataset.roomId,Number(input.value))});
 document.querySelectorAll("[data-home-room-id]").forEach(button=>button.onclick=()=>sendHomeRoomPower(button.dataset.homeRoomId,button.dataset.homeRoomGroup,button.dataset.homeRoomValue));
 document.querySelectorAll("[data-voice-room]").forEach(button=>button.onclick=()=>setRoomVoiceEnabled(button.dataset.voiceRoom,button.dataset.voiceEnabled==="true"));
}
async function setRoomVoiceEnabled(roomId,enabled){
 if(!smartHomeControlAllowed){const status=$("deviceStatus");if(status)status.textContent="Sign in to change Layne voice responses.";return}
 const status=$("deviceStatus");if(status)status.textContent="Updating Layne voice responses…";
 try{
  const result=await smartHomeFetch("/api/voice-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled,room_id:roomId,everywhere:false})});
  smartHomeState.voice=result;renderHomeVoiceStatus();renderDevicesPage();
  const updated=$("deviceStatus");if(updated)updated.textContent=`Layne voice responses ${enabled?"enabled":"disabled"} in ${smartStateLabel(roomId)}.`;
 }catch(error){if(status)status.textContent="Layne voice setting update failed: "+smartErrorMessage(error)}
}
async function sendDeviceAction(deviceId,body){
 const status=currentPage==="home"?$("homeControlStatus"):$("deviceStatus");
 if(!smartHomeControlAllowed){if(status)status.textContent="Sign in to control devices.";return}
 const action=beginDeviceAction(deviceId,body);if(status)status.textContent="Updating device…";
 try{await smartHomeFetch(`/devices/${encodeURIComponent(deviceId)}/actions`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(!actionStillCurrent(deviceId,action.version))return;const refreshed=await refreshAfterDeviceAction(deviceId,action.version);if(status)status.textContent=refreshed?"Device state updated.":"Device command sent; showing requested state until the device confirms."}
 catch(error){if(actionStillCurrent(deviceId,action.version)){smartHomePendingActions.delete(deviceId);restoreDeviceSnapshot(deviceId,action.previous);if(status)status.textContent="Device update failed: "+smartErrorMessage(error)}}
}
function scheduleSmartHomeRefresh(delay=500){
 if(window.LightControls?.busy)return;
 if(!smartHomeAccessToken||document.hidden||!(["home","devices"].includes(currentPage)))return;
 smartHomeRefreshQueued=true;
 if(smartHomeRefreshTimer)return;
 const wait=Math.max(delay,Math.max(0,1000-(Date.now()-smartHomeLastRefreshAt)));
 smartHomeRefreshTimer=setTimeout(()=>{
  smartHomeRefreshTimer=null;
  if(!smartHomeRefreshQueued)return;
  if(smartHomeLoading){scheduleSmartHomeRefresh(1000);return}
  smartHomeRefreshQueued=false;smartHomeLastRefreshAt=Date.now();
  loadSmartHome({silent:true}).catch(()=>{});
 },wait);
}
function connectSmartHomeStream(){
 if(smartHomeStreamPromise||!smartHomeAccessToken||!SMART_HOME_API)return;
 smartHomeStreamStatus="connecting";
 window.dispatchEvent(new CustomEvent("roggy-smart-home-stream-status",{detail:{status:"connecting"}}));
 const controller=new AbortController();smartHomeStreamAbort=controller;
 smartHomeStreamPromise=(async()=>{try{
   const response=await fetch(SMART_HOME_API+"/events/stream",{cache:"no-store",headers:{Accept:"text/event-stream",Authorization:`Bearer ${smartHomeAccessToken}`,...(smartHomeLastEventId?{"Last-Event-ID":smartHomeLastEventId}: {})},signal:controller.signal});
   if(!response.ok||!response.body)throw new Error(`event stream ${response.status}`);
   smartHomeStreamStatus="connected";smartHomeStreamRetryDelayMs=15000;
   window.dispatchEvent(new CustomEvent("roggy-smart-home-stream-status",{detail:{status:"connected"}}));
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="";
   while(!controller.signal.aborted){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const frames=buffer.split(/\r?\n\r?\n/);buffer=frames.pop()||"";for(const frame of frames){const id=frame.match(/^id:\s*(.+)$/m);if(id)smartHomeLastEventId=id[1].trim();const data=frame.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trim()).join("\n");if(!data)continue;let eventData=null;try{eventData=JSON.parse(data)}catch{}if(eventData)window.dispatchEvent(new CustomEvent("roggy-smart-home-event",{detail:eventData}));if(eventData?.type!=="whisper_transcript"&&eventData?.type!=="layne_voice_response")scheduleSmartHomeRefresh()}}
 }catch(error){if(!controller.signal.aborted){smartHomeStreamStatus="disconnected";window.dispatchEvent(new CustomEvent("roggy-smart-home-stream-status",{detail:{status:"disconnected",error:String(error?.message||error)}}));if(!smartHomeStreamRetry){const delay=smartHomeStreamRetryDelayMs;smartHomeStreamRetryDelayMs=Math.min(delay*2,120000);smartHomeStreamRetry=setTimeout(()=>{smartHomeStreamRetry=null;connectSmartHomeStream()},delay)}}}finally{smartHomeStreamPromise=null;smartHomeStreamAbort=null}})();
}

function transcriptStreamStatus(status,error){
 smartHomeTranscriptStreamStatus=status;
 window.dispatchEvent(new CustomEvent("roggy-smart-home-transcript-status",{detail:{status,error}}));
}
function disconnectSmartHomeTranscriptStream(){
 if(smartHomeTranscriptStreamRetry){clearTimeout(smartHomeTranscriptStreamRetry);smartHomeTranscriptStreamRetry=null}
 smartHomeTranscriptStreamGeneration++;
 const controller=smartHomeTranscriptStreamAbort;
 smartHomeTranscriptStreamAbort=null;smartHomeTranscriptStreamPromise=null;
 controller?.abort();
 transcriptStreamStatus("disconnected");
}
function connectSmartHomeTranscriptStream(){
 if(smartHomeTranscriptStreamPromise||smartHomeTranscriptStreamRetry||!smartHomeAccessToken||!SMART_HOME_API)return;
 const generation=++smartHomeTranscriptStreamGeneration;
 transcriptStreamStatus("connecting");
 const controller=new AbortController();smartHomeTranscriptStreamAbort=controller;
 const request=(async()=>{try{
   const response=await fetch(SMART_HOME_API+"/transcripts/stream",{cache:"no-store",headers:{Accept:"text/event-stream",Authorization:`Bearer ${smartHomeAccessToken}`,...(smartHomeTranscriptLastEventId?{"Last-Event-ID":smartHomeTranscriptLastEventId}: {})},signal:controller.signal});
   if(!response.ok||!response.body)throw new Error(`transcript stream ${response.status}`);
   if(generation!==smartHomeTranscriptStreamGeneration)return;
   smartHomeTranscriptStreamRetryDelayMs=1000;transcriptStreamStatus("connected");
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="";
   while(!controller.signal.aborted&&generation===smartHomeTranscriptStreamGeneration){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const frames=buffer.split(/\r?\n\r?\n/);buffer=frames.pop()||"";for(const frame of frames){const id=frame.match(/^id:\s*(.+)$/m);if(id)smartHomeTranscriptLastEventId=id[1].trim();const data=frame.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trim()).join("\n");if(!data)continue;let eventData=null;try{eventData=JSON.parse(data)}catch{}if(generation===smartHomeTranscriptStreamGeneration&&["whisper_transcript","layne_voice_response"].includes(eventData?.type))window.dispatchEvent(new CustomEvent("roggy-smart-home-event",{detail:eventData}))}}
   if(!controller.signal.aborted&&generation===smartHomeTranscriptStreamGeneration)throw new Error("transcript stream ended");
 }catch(error){if(!controller.signal.aborted&&generation===smartHomeTranscriptStreamGeneration){transcriptStreamStatus("disconnected",String(error?.message||error));if(!smartHomeTranscriptStreamRetry){const delay=smartHomeTranscriptStreamRetryDelayMs;smartHomeTranscriptStreamRetryDelayMs=Math.min(delay*2,30000);smartHomeTranscriptStreamRetry=setTimeout(()=>{smartHomeTranscriptStreamRetry=null;if(generation===smartHomeTranscriptStreamGeneration)connectSmartHomeTranscriptStream()},delay)}}}finally{if(generation===smartHomeTranscriptStreamGeneration){smartHomeTranscriptStreamPromise=null;smartHomeTranscriptStreamAbort=null}}})();
 smartHomeTranscriptStreamPromise=request;
}

window.roggySmartHomeStream={
 connect:connectSmartHomeStream,
 status:()=>smartHomeStreamStatus,
 history:(limit=100)=>smartHomeFetch(`/events/history?limit=${Math.max(1,Math.min(100,Number(limit)||100))}`),
 diagnostics:()=>smartHomeFetch("/diagnostics")
};
window.roggySmartHomeTranscriptStream={
 connect:connectSmartHomeTranscriptStream,
 disconnect:disconnectSmartHomeTranscriptStream,
 status:()=>smartHomeTranscriptStreamStatus,
 history:(limit=100)=>smartHomeFetch(`/transcripts/history?limit=${Math.max(1,Math.min(100,Number(limit)||100))}`),
 diagnostics:()=>smartHomeFetch("/diagnostics")
};
async function loadSmartHome({silent=false}={}){
 if(smartHomeLoading)return smartHomeLoading;
 smartHomeLoading=(async()=>{try{smartHomeFailure=null;const diagnostics=await smartHomeFetch("/diagnostics");smartHomeState.diagnostics=diagnostics;renderDeviceDiagnostics();const [devices,rooms]=await Promise.all([smartHomeFetch("/devices"),smartHomeFetch("/rooms")]);let history={events:[]},voice=null;try{history=await smartHomeFetch("/events/history?limit=40")}catch{}try{voice=await smartHomeFetch("/api/voice-settings")}catch{}smartHomeState={devices:Array.isArray(devices.devices)?devices.devices:[],rooms:Array.isArray(rooms.rooms)?rooms.rooms:[],events:Array.isArray(history.events)?history.events:[],diagnostics,voice};smartHomeLoaded=true;smartHomeUnavailable=false;if($("deviceStatus")&&(!$("deviceStatus").textContent||$("deviceStatus").textContent.startsWith("Smart-home unavailable:")))$("deviceStatus").textContent="";renderHomeVoiceStatus();renderHomeDeviceStatus();renderDevicesPage();connectSmartHomeStream();return true}catch(error){smartHomeFailure=smartFailureKind(error);const hasSnapshot=smartHomeLoaded||smartHomeState.devices.length>0||smartHomeState.rooms.length>0;if(hasSnapshot){smartHomeLoaded=true;smartHomeUnavailable=false;if(!silent&&$("deviceStatus"))$("deviceStatus").textContent="Refresh unavailable; showing last known device state."}else{smartHomeLoaded=false;smartHomeUnavailable=true;if(!silent&&$("deviceStatus"))$("deviceStatus").textContent="Smart-home unavailable: "+smartErrorMessage(error)}renderHomeVoiceStatus();renderHomeDeviceStatus();renderDevicesPage();connectSmartHomeStream();if(["network","service"].includes(smartHomeFailure))scheduleSmartHomeRefresh(15000);return false}finally{smartHomeLoading=null}})();
 return smartHomeLoading;
}
setInterval(()=>{if(!document.hidden&&(currentPage==="home"||currentPage==="devices")&&!smartHomeStreamPromise)loadSmartHome({silent:true}).catch(()=>{})},30000);
function layneResponseText(payload){if(typeof payload==="string")return payload;if(payload?.message)return String(payload.message);if(payload?.answer)return String(payload.answer);if(typeof payload?.result==="string")return payload.result;if(payload?.result?.message)return String(payload.result.message);return "Layne returned a response without text."}
function layneConfirmationDecision(text){const normalized=String(text||"").trim().toLowerCase().replace(/[.!?,;:]+$/g,"");if(/^(yes|yeah|yep|do it|confirm|go ahead|okay|ok)$/.test(normalized))return true;if(/^(no|nope|cancel|never mind|nevermind|don't|dont|stop)$/.test(normalized))return false;return null}
function layneCommandExecutionId(){return `web-text:${Date.now()}:${++smartHomeActionSequence}:${Math.random().toString(36).slice(2,10)}`}
async function roggyLayneCommand(text,{context={},signal}={}){
 if(!smartHomeControlAllowed)throw Object.assign(new Error("Sign in to talk to Layne."),{code:"authentication_required",status:401});
 const baseContext={...(context||{})};
 if(layneSessionId&&!baseContext.session_id)baseContext.session_id=layneSessionId;
 baseContext.input_type=baseContext.input_type||"text";
 baseContext.source=baseContext.source||"website_text";
 baseContext.metadata={...(baseContext.metadata||{}),command_execution_id:baseContext.metadata?.command_execution_id||layneCommandExecutionId()};
 const payload=await smartHomeFetch("/commands",{method:"POST",timeoutMs:185000,signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({text:String(text||""),context:baseContext})});
 layneSessionId=payload?.session_id||layneSessionId;
 return payload;
}
window.roggyLayneCommand=roggyLayneCommand;
function laynePendingMarkup(action){if(!action?.id&&!action?.confirmation_id)return "";const id=esc(action.id||action.confirmation_id),preview=esc(String(action.preview||"this action").replace(/[.?]+$/,""));return `<div class="layne-confirmation-card" data-pending-action="${id}"><p>Layne wants to:</p><strong>${preview}</strong><div class="layne-confirmation-actions"><button type="button" class="primary" data-open-questions-confirmations="${id}">Review in Layne’s Questions</button></div></div>`}
function renderLayneChat(){const history=$("layneChatHistory"),error=$("layneChatError"),send=$("layneChatSend"),status=$("layneChatStatus");if(!history)return;history.innerHTML=layneChatMessages.map(message=>{const label=message.role===`user`?"You":"Layne";return `<div class="layne-chat-message ${message.role===`user`?"user":"assistant"}"><b>${esc(label)}</b><p>${esc(message.text)}</p>${message.pendingAction?laynePendingMarkup(message.pendingAction):""}</div>`}).join("");history.scrollTop=history.scrollHeight;if(send)send.disabled=layneChatBusy||!smartHomeControlAllowed;if(status)status.textContent=layneChatBusy?"Layne is thinking…":"";if(error)error.textContent=layneChatError}
function openLayneChat({focus=true}={}){const dialog=$("layneChatDialog");if(!dialog)return;if(!smartHomeControlAllowed){$("layneChatError").textContent="Sign in to talk to Layne.";return}renderLayneChat();if(!dialog.open)dialog.showModal();if(focus)setTimeout(()=>$("layneChatPrompt")?.focus(),40)}
window.roggyAskLayne=prompt=>{openLayneChat({focus:false});const input=$("layneChatPrompt");if(input){input.value=String(prompt||"");input.focus()}};
async function submitLayneConfirmation(confirmationId,approve,alreadyBusy=false){if((layneChatBusy&&!alreadyBusy)||!confirmationId)return;const active=laynePendingAction;if(!active||String(active.id||active.confirmation_id)!==String(confirmationId)){layneChatError="That confirmation is no longer active.";renderLayneChat();return}layneChatBusy=true;layneChatError="";renderLayneChat();try{const payload=await smartHomeFetch(`/confirmations/${encodeURIComponent(confirmationId)}`,{method:"POST",timeoutMs:30000,headers:{"Content-Type":"application/json"},body:JSON.stringify({approve})});laynePendingAction=null;layneChatMessages.push({role:"assistant",text:approve?(payload?.ok?"Done — the confirmed action completed.":layneResponseText(payload)):"Cancelled."});await loadSmartHome({silent:true})}catch(exception){layneChatError="Layne could not complete that confirmation: "+smartErrorMessage(exception)}finally{layneChatBusy=false;renderLayneChat()}}
async function sendLayneChat(){const prompt=$("layneChatPrompt");if(!prompt||layneChatBusy)return;const text=prompt.value.trim();if(!text)return;if(!smartHomeControlAllowed){layneChatError="Sign in to talk to Layne.";renderLayneChat();return}layneChatError="";layneChatMessages.push({role:"user",text});prompt.value="";layneChatBusy=true;renderLayneChat();try{const decision=laynePendingAction?layneConfirmationDecision(text):null;if(decision!==null){await submitLayneConfirmation(laynePendingAction.id||laynePendingAction.confirmation_id,decision,true);return}const payload=await roggyLayneCommand(text);laynePendingAction=payload?.pending_action||null;layneChatMessages.push({role:"assistant",text:layneResponseText(payload),pendingAction:laynePendingAction});await loadSmartHome({silent:true})}catch(exception){layneChatError="Layne could not respond: "+smartErrorMessage(exception)}finally{layneChatBusy=false;renderLayneChat()}}
function handleLayneVoiceEvent(event){
 // Voice conversation is rendered by the Local AI live transcript panel.
 // The typed-chat dialog remains manual-only and must never open from voice.
 if(!event||!smartHomeControlAllowed)return;
 if(event.type==="whisper_transcript"||event.type==="layne_voice_response")return;
}
window.addEventListener("roggy-smart-home-event",event=>handleLayneVoiceEvent(event.detail));
$('layneChatHistory')?.addEventListener('click',event=>{const button=event.target.closest('[data-confirmation-id]');if(!button)return;submitLayneConfirmation(button.dataset.confirmationId,button.dataset.confirmationDecision==='true')});
$('layneChatHistory')?.addEventListener('click',event=>{const button=event.target.closest('[data-open-questions-confirmations]');if(!button)return;setPage('questions');window.dispatchEvent(new CustomEvent('layne-question-tab',{detail:{tab:'confirmations',confirmationId:button.dataset.openQuestionsConfirmations}}));});
window.addEventListener('layne-confirmation-settled',event=>{const id=String(event.detail?.confirmationId||'');if(!id||String(laynePendingAction?.id||laynePendingAction?.confirmation_id||'')!==id)return;laynePendingAction=null;layneChatMessages=layneChatMessages.map(message=>message.pendingAction&&String(message.pendingAction.id||message.pendingAction.confirmation_id)===id?{...message,pendingAction:null}:message);renderLayneChat();});
function syncLayneChatFab(page=currentPage){const fab=$("layneChatFab");if(!fab)return;const home=page==="home";fab.hidden=!home;fab.setAttribute("aria-hidden",String(!home));fab.tabIndex=home?0:-1;if(!home){const dialog=$("layneChatDialog");if(dialog?.open)dialog.close()}}
$("layneChatFab")?.addEventListener("click",openLayneChat);
$("layneChatClose")?.addEventListener("click",()=>$("layneChatDialog").close());
window.addEventListener("roggy-page",event=>syncLayneChatFab(event.detail?.page));
syncLayneChatFab(currentPage);
$("layneChatForm")?.addEventListener("submit",event=>{event.preventDefault();sendLayneChat()});
$("layneChatPrompt")?.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();sendLayneChat()}});
function loadLocal(){try{const x=JSON.parse(localStorage.getItem(KEY));if(x?.buy&&x?.groceries)return x}catch{}return structuredClone(seed)}
function listStatus(value){const normalized=String(value||"").trim().toLowerCase().replace(/\s+/g,"_");return normalized==="bought"?"bought":normalized==="ready_to_buy"?"ready_to_buy":"looking"}
function listStatusLabel(value){return {looking:"Looking",ready_to_buy:"Ready to Buy",bought:"Bought"}[listStatus(value)]||"Looking"}

let listSyncInFlight=null,listSyncEpoch=0,listWriteVersion=0,listWrites=0,lastListSyncAt=0;
function isListPage(){return currentPage==="buy"||currentPage==="groceries"}
function refreshActiveLists(){
  if(!smartHomeControlAllowed||document.hidden||!isListPage()||Date.now()-lastListSyncAt<1500)return;
  void loadLists();
}
function loadLists(){
  if(!smartHomeControlAllowed||listWrites||pendingListCompletions.size)return Promise.resolve();
  if(listSyncInFlight)return listSyncInFlight;
  lastListSyncAt=Date.now();
  const epoch=listSyncEpoch,revision=listWriteVersion;
  const current=()=>smartHomeControlAllowed&&epoch===listSyncEpoch&&revision===listWriteVersion&&!listWrites&&!pendingListCompletions.size;
  const job=Promise.resolve().then(async()=>{
  let response;
  try{response=await sb.from("list_items").select("*").order("created_at",{ascending:true})}catch(error){if(current())showErr(error);return}
  if(!current())return;
  const {data:rows,error}=response;
  if(error||!Array.isArray(rows)){showErr(error||new Error("Could not refresh lists."));return}
  const next={buy:[],groceries:[]};
  for(const r of rows)if(r?.list_type==="buy"||r?.list_type==="groceries")next[r.list_type].push({id:r.id,item:r.item,category:r.category||"",priority:r.priority||"Need",quantity:r.quantity||"",status:listStatus(r.status),boughtAt:r.bought_at||null,notes:r.notes||"",option1:r.option1||"",price1:r.price1,link1:r.link1||"",option2:r.option2||"",price2:r.price2,link2:r.link2||"",option3:r.option3||"",price3:r.price3,link3:r.link3||"",deleted:!!r.deleted_at,deletedAt:r.deleted_at||null,created:r.created_at});
  const serialized=JSON.stringify(next),changed=serialized!==JSON.stringify(data);
  if(changed)data=next;
  try{localStorage.setItem(KEY,serialized)}catch{}
  if(changed)renderLists();
  }).finally(()=>{if(listSyncInFlight===job)listSyncInFlight=null});
  listSyncInFlight=job;
  return job;
}
function trackListWrite(run){
  return async x=>{
    listWriteVersion++;listWrites++;
    try{return await run(x)}finally{listWriteVersion++;listWrites--}
  };
}
const saveItem=trackListWrite(async x=>{
  x.status=listStatus(x.status);
  x.boughtAt=x.status==="bought"?(x.boughtAt||new Date().toISOString()):null;
  localStorage.setItem(KEY,JSON.stringify(data));
  const {error}=await sb.from("list_items").update({item:x.item,category:x.category||null,priority:x.priority||null,quantity:x.quantity||null,status:x.status,bought_at:x.boughtAt||null,notes:x.notes||null,deleted_at:x.deleted?(x.deletedAt||new Date().toISOString()):null}).eq("id",x.id);
  if(error)throw error;
  await recordActivityEvent({event_id:`website:list_item:${x.id}:updated:${Date.now()}`,event_type:"list_item_updated",category:"list",title:"A list item changed",summary:`${x.item||"List item"} is now ${x.status}.`,importance:.42,related_entity:String(x.id),metadata:{list_type:currentPage,status:x.status}});
});
const insertItem=trackListWrite(async x=>{
  x.status=listStatus(x.status);
  x.boughtAt=x.status==="bought"?(x.boughtAt||new Date().toISOString()):null;
  const {data:rows,error}=await sb.from("list_items").insert({list_type:currentPage,item:x.item,category:x.category||null,priority:x.priority||null,quantity:x.quantity||null,status:x.status,bought_at:x.boughtAt||null,notes:x.notes||null}).select();
  if(error)throw error;if(rows?.[0])x.id=rows[0].id;localStorage.setItem(KEY,JSON.stringify(data));
  await recordActivityEvent({event_id:`website:list_item:${x.id}:created:${Date.now()}`,event_type:"list_item_created",category:"list",title:"A list item was added",summary:`${x.item||"List item"} was added to the list.`,importance:.44,related_entity:String(x.id),metadata:{list_type:currentPage,status:x.status}});
});

const pendingListCompletions=new Set();
async function completeListItem(x,card){
  if(pendingListCompletions.has(x.id))return;
  const listType=currentPage,previous={status:x.status,boughtAt:x.boughtAt,deleted:x.deleted,deletedAt:x.deletedAt};
  pendingListCompletions.add(x.id);
  const motion=ListCompletion.complete(card,card.querySelector(".purchasebtn,.removebtn"),{emptyHTML:'<div class="card empty">Nothing here yet.</div>'});
  if(listType==="buy"){x.status="bought";x.boughtAt=new Date().toISOString()}else{x.deleted=true;x.deletedAt=new Date().toISOString()}
  const saved=saveItem(x).then(()=>null,error=>error);
  await motion;renderLists();
  const error=await saved;pendingListCompletions.delete(x.id);
  if(error){Object.assign(data[listType].find(item=>item.id===x.id)||x,previous);localStorage.setItem(KEY,JSON.stringify(data));showErr(error);renderLists()}
}

function renderLists(){
  if(!["buy","groceries"].includes(currentPage))return;
  if(ListCompletion.deferRender($("list"),renderLists))return;
  const isBuy=currentPage==="buy",arr=data[currentPage]||[],deleted=arr.filter(x=>x.deleted),active=arr.filter(x=>!x.deleted),purchased=active.filter(x=>listStatus(x.status)==="bought");
  const boughtTab=document.querySelector('#listsPage .sub-tab[data-view="bought"]');if(boughtTab)boughtTab.hidden=!isBuy;
  document.querySelectorAll("#listsPage .sub-tab").forEach(b=>b.classList.toggle("active",b.dataset.view===currentView));
  $("deletedCount").textContent=deleted.length?`(${deleted.length})`:"";
  $("pageTitle").textContent=isBuy?"Buy List":"Groceries";
  $("pageSubtitle").textContent=isBuy?"Needs first. Luxuries later.":"Food and immediate grocery items.";
  document.querySelector(".toolbar").style.display=currentView==="active"?"":"none";
  document.body.classList.toggle("deleted-view",currentView==="deleted");
  $("summary").style.display=currentView==="active"?"":"none";
  $("addBtn").style.display=currentView==="active"?"":"none";
  $("priorityFilters").style.display=isBuy?"":"none";
  $("sort").style.display=isBuy?"":"none";
  $("summary").innerHTML=`<div><b>${active.length-purchased.length}</b><span>active</span></div><div><b>${active.filter(x=>listStatus(x.status)==="ready_to_buy").length}</b><span>ready</span></div><div><b>${purchased.length}</b><span>bought</span></div>`;
  const q=$("search").value.toLowerCase(),rank={Need:0,Want:1,Eventually:2};
  let shown=currentView==="deleted"?deleted:currentView==="bought"?purchased:active.filter(x=>!isBuy||listStatus(x.status)!=="bought");
  if(currentView==="active"){shown=shown.filter(x=>!isBuy||currentFilter==="all"||x.priority===currentFilter).filter(x=>!q||[x.item,x.category,x.notes].join(" ").toLowerCase().includes(q));if(isBuy)shown.sort($("sort").value==="name"?(a,b)=>a.item.localeCompare(b.item):(a,b)=>(rank[a.priority]??9)-(rank[b.priority]??9));}
  else shown.sort((a,b)=>new Date((currentView==="bought"?b.boughtAt:b.deletedAt)||b.created||0)-new Date((currentView==="bought"?a.boughtAt:a.deletedAt)||a.created||0));
  async function transition(x,patch){const previous={...x};Object.assign(x,patch);try{await saveItem(x);renderLists()}catch(error){Object.assign(x,previous);localStorage.setItem(KEY,JSON.stringify(data));showErr(error);renderLists()}}
  const trash=x=>transition(x,{deleted:true,deletedAt:new Date().toISOString()});
  $("list").innerHTML="";
  if(!shown.length){$("list").innerHTML='<div class="card empty">Nothing here yet.</div>';return}
  shown.forEach(x=>{
    const c=document.createElement("article");c.className="card";
    const row=document.createElement("div");row.className="completion-row";row.appendChild(c);
    if(currentView==="deleted"){
      c.innerHTML=`<div class="deleted-row"><div><div class="item-name">${esc(x.item)}</div><div class="meta"><span>${esc(x.category||"Other")}</span>${x.deletedAt?`<span>Deleted ${new Date(x.deletedAt).toLocaleDateString([],{month:"short",day:"numeric",year:"numeric"})}</span>`:""}</div></div><button class="restorebtn" aria-label="Restore item" title="Restore item"><span class="restore-icon" aria-hidden="true">↶</span></button></div>`;
      c.querySelector(".restorebtn").onclick=()=>{transition(x,{deleted:false,deletedAt:null})};$("list").appendChild(row);return;
    }
    if(currentView==="bought"){
      c.innerHTML=`<div class="card-summary"><div class="summary-main"><div class="item-name">${esc(x.item)}</div><div class="meta"><span>${esc(x.category||"Other")}</span><span>Bought ${x.boughtAt?new Date(x.boughtAt).toLocaleDateString():"—"}</span></div></div><span class="chevron">⌄</span></div><div class="card-details collapsed"><div class="bottom-actions"><button class="restorebtn" type="button">↶ Restore</button><button class="deletebtn danger-action" type="button">Delete</button></div></div>`;
      c.querySelector(".card-summary").onclick=()=>c.querySelector(".card-details").classList.toggle("collapsed");
      c.querySelector(".restorebtn").onclick=()=>transition(x,{status:"looking",boughtAt:null});
      c.querySelector(".deletebtn").onclick=()=>trash(x);$("list").appendChild(row);return;
    }
    c.innerHTML=`<div class="card-summary">${isBuy?'<button class="purchasebtn icon-action" style="color:#36a96d;font-weight:800;font-size:1.3rem" aria-label="Mark bought">$</button>':'<button class="removebtn icon-action remove-left">✕</button>'}<div class="summary-main"><div class="item-name">${esc(x.item)}${x.quantity&&x.quantity!=="1"?` <small>×${esc(x.quantity)}</small>`:""}</div><div class="meta"><span>${esc(x.category||"Other")}</span><span>${esc(listStatusLabel(x.status))}</span></div></div><div class="card-controls">${currentPage==="buy"?`<button class="prioritybtn icon-action" data-dir="up">↑</button><span class="badge ${esc(x.priority)}">${esc(x.priority)}</span><button class="prioritybtn icon-action" data-dir="down">↓</button>`:""}<span class="chevron">⌄</span>${isBuy?'<button class="removebtn icon-action" aria-label="Delete item">✕</button>':""}</div></div><div class="card-details collapsed"><div class="quick"><button class="statusbtn ${listStatus(x.status)==="looking"?"selected":""}" data-s="looking">Looking</button><button class="statusbtn ${listStatus(x.status)==="ready_to_buy"?"selected":""}" data-s="ready_to_buy">Ready</button><button class="statusbtn ${listStatus(x.status)==="bought"?"selected":""}" data-s="bought">✓ Bought</button></div>${x.notes?`<div class="detail-notes">${esc(x.notes)}</div>`:""}${currentPage==="buy"?renderResearch(x):""}<div class="bottom-actions"><button class="editbtn">Edit details</button><button class="deletebtn danger-action" type="button">Delete</button></div></div>`;
    c.querySelector(".card-summary").onclick=e=>{if(e.target.closest("button"))return;c.querySelector(".card-details").classList.toggle("collapsed");c.classList.toggle("expanded")};
    c.querySelector(".removebtn").setAttribute("aria-label",isBuy?"Delete item":"Check off grocery");
    c.querySelector(".removebtn").onclick=()=>isBuy?trash(x):completeListItem(x,c);if(isBuy)c.querySelector(".purchasebtn").onclick=()=>completeListItem(x,c);
    c.querySelectorAll(".statusbtn").forEach(b=>b.onclick=()=>{transition(x,{status:b.dataset.s})});
    c.querySelectorAll(".prioritybtn").forEach(b=>b.onclick=()=>changePriority(x,b.dataset.dir));
    c.querySelector(".editbtn").onclick=()=>openEdit(x);c.querySelector(".deletebtn").onclick=()=>trash(x);$("list").appendChild(row);
  });
}
function safeLink(url){try{const u=new URL(url);return ["http:","https:"].includes(u.protocol)?u.href:""}catch{return ""}}
function renderResearch(x){
  const opts=[1,2,3].map(i=>({name:x["option"+i],price:x["price"+i],link:safeLink(x["link"+i])})).filter(o=>o.name||o.link);
  if(!opts.length)return '<div class="research-empty">No researched options yet.</div>';
  let out='<div class="research-options"><div class="research-title">Researched options</div>';
  for(const o of opts){
    out+='<div class="research-option"><div><b>'+esc(o.name||"Product option")+'</b>'+(o.price!=null?'<span>$'+Number(o.price).toFixed(2)+'</span>':'')+'</div>'+(o.link?'<a href="'+esc(o.link)+'" target="_blank" rel="noopener noreferrer">View product ↗</a>':'<span class="link-pending">Link not saved yet</span>')+'</div>';
  }
  return out+'</div>';
}
function changePriority(x,dir){const levels=["Eventually","Want","Need"],i=levels.indexOf(x.priority),n=Math.max(0,Math.min(2,i+(dir==="up"?1:-1)));x.priority=levels[n];saveItem(x).catch(showErr);renderLists()}
function setItemDestination(dest){
 dest=dest==="groceries"?"groceries":"buy";$("itemDestination").value=dest;
 document.querySelectorAll(".destination-choice").forEach(b=>{const active=b.dataset.destination===dest;b.classList.toggle("active",active);b.setAttribute("aria-pressed",active?"true":"false")});
 $("dialogTitle").textContent=dest==="buy"?"Add purchase":"Add grocery";
}
function closeItemDialog(){$("itemDialog").close()}
function openEdit(x){$("dialogTitle").textContent="Edit item";$("itemId").value=x.id;$("item").value=x.item;$("category").value=x.category||"";$("priority").value=x.priority||"Need";$("quantity").value=x.quantity||"";$("itemStatus").value=listStatusLabel(x.status);$("notes").value=x.notes||"";$("itemDestinationWrap").hidden=true;$("itemDestination").value=currentPage;$("itemDialog").showModal()}
function openAddItem(){$("itemId").value="";$("itemForm").reset();$("priority").value="Need";$("itemDestinationWrap").hidden=false;setItemDestination(currentPage==="buy"?"buy":"groceries");$("itemDialog").showModal();setTimeout(()=>$("item").focus(),50)}
document.querySelectorAll(".destination-choice").forEach(b=>b.onclick=()=>setItemDestination(b.dataset.destination));
$("itemDialogClose").onclick=closeItemDialog;$("itemDialogCancel").onclick=closeItemDialog;

$("itemForm").addEventListener("submit",e=>{
  e.preventDefault();const id=$("itemId").value,target=id?currentPage:$("itemDestination").value;let x=id?data[target].find(v=>v.id===id):null;
  if(!x){x={id:crypto.randomUUID(),deleted:false,created:new Date().toISOString().slice(0,10)};data[target].push(x)}
  Object.assign(x,{item:$("item").value.trim(),category:$("category").value.trim(),priority:$("priority").value,quantity:$("quantity").value.trim(),status:listStatus($("itemStatus").value),notes:$("notes").value.trim()});
  const previousPage=currentPage;currentPage=target;(id?saveItem(x):insertItem(x)).catch(showErr);$("itemDialog").close();currentPage=previousPage;renderLists();
});

async function loadDrivers(){
  const [{data:b,error:be},{data:d,error:de}]=await Promise.all([
    sb.from("bad_driver_baseline_counts").select("dimension,category,count").eq("source","historical baseline"),
    sb.from("bad_drivers").select("*").order("observed_at",{ascending:false})
  ]);
  if(!be&&b?.length)baseline=b;if(de){showErr(de,"driverStatus");drivers=[]}else drivers=d||[];
  renderDriverPage();
}
function dimensionCounts(dim){
  const map={};
  baseline.filter(x=>x.dimension===dim).forEach(x=>map[x.category]=(map[x.category]||0)+Number(x.count||0));
  const field={Race:"race",Gender:"gender",Age:"age_group",Obese:"obese"}[dim];
  drivers.forEach(x=>{const k=x[field]||"Unknown";map[k]=(map[k]||0)+1});
  return map;
}
function totalObservations(){return 26+drivers.length}
function chartData(dim){
  const preferred={Race:["White","Black","Asian","Other","Unknown"],Gender:["Woman","Man","Unknown"],Age:["14-25","25-39","40-59","60+","Unknown"],Obese:["Yes","No","Unknown"]}[dim];
  const counts=dimensionCounts(dim);return preferred.filter(k=>(counts[k]||0)>0).map(k=>({label:k,value:counts[k]||0}));
}
function makePie(id,dim){
  if(charts[id])charts[id].destroy();const rows=chartData(dim);
  charts[id]=new Chart($(id),{type:"pie",data:{labels:rows.map(x=>x.label),datasets:[{data:rows.map(x=>x.value)}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:"bottom"},tooltip:{callbacks:{label:c=>{const total=c.dataset.data.reduce((a,b)=>a+b,0);return ` ${c.label}: ${c.raw} (${(c.raw/total*100).toFixed(1)}%)`}}}}}});
}
function renderRatioChart(){
  const dim=$("ratioDimension").value,counts=dimensionCounts(dim),pop=IOWA[dim],labels=Object.keys(pop),total=totalObservations();
  const ratios=labels.map(k=>((counts[k]||0)/total*100)/pop[k]);
  if(charts.ratioChart)charts.ratioChart.destroy();
  charts.ratioChart=new Chart($("ratioChart"),{type:"bar",data:{labels,datasets:[{label:"Representation ratio",data:ratios},{type:"line",label:"Iowa proportional baseline",data:labels.map(()=>1),borderDash:[6,5],pointRadius:0,borderWidth:2}]},options:{responsive:true,maintainAspectRatio:false,scales:{y:{beginAtZero:true,title:{display:true,text:"Representation ratio (× Iowa share)"}}},plugins:{legend:{position:"bottom"},tooltip:{callbacks:{label:c=>c.dataset.type==="line"?" Iowa baseline: 1.00×":` ${c.dataset.label}: ${Number(c.raw).toFixed(2)}×`}}}}});
}
function wilson(k,n,z=1.96){if(!n)return[0,0];const p=k/n,d=1+z*z/n,mid=(p+z*z/(2*n))/d,half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;return[Math.max(0,mid-half),Math.min(1,mid+half)]}
function renderAnalysis(){
  const total=totalObservations(),dim=$("ratioDimension").value,counts=dimensionCounts(dim),pop=IOWA[dim];
  const rows=Object.keys(pop).map(k=>{const n=counts[k]||0,p=n/total*100,r=p/pop[k],[lo,hi]=wilson(n,total);return `<tr><td>${esc(k)}</td><td>${n}</td><td>${p.toFixed(1)}%</td><td>${pop[k].toFixed(1)}%</td><td><b>${r.toFixed(2)}×</b></td><td>${(lo*100).toFixed(1)}–${(hi*100).toFixed(1)}%</td></tr>`}).join("");
  $("analysisTable").innerHTML=`<div class="analysis-label">Showing: <b>${esc(dim==="Obese"?"Obesity":dim)}</b></div><div class="table-scroll"><table><thead><tr><th>Group</th><th>n</th><th>Your share</th><th>Iowa share</th><th>Ratio</th><th>95% CI for your share</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function renderDriverPage(){
  $("driverTotal").textContent=totalObservations();$("individualTotal").textContent=drivers.length;$("baselineTotal").textContent=26;
  if(driverView==="overview"){
    requestAnimationFrame(()=>{makePie("raceChart","Race");makePie("genderChart","Gender");makePie("ageChart","Age");makePie("obeseChart","Obese");renderRatioChart();renderAnalysis()});
  } else renderDriverList();
}
function renderDriverList(){
  const q=$("driverSearch").value.toLowerCase();let rows=drivers.filter(x=>!q||(x.description||"").toLowerCase().includes(q));
  const s=$("driverSort").value,ageRank={"14-25":0,"25-39":1,"40-59":2,"60+":3,Unknown:4};
  if(s==="newest")rows.sort((a,b)=>new Date(b.observed_at)-new Date(a.observed_at));
  if(s==="race")rows.sort((a,b)=>(a.race||"").localeCompare(b.race||""));
  if(s==="gender")rows.sort((a,b)=>(a.gender||"").localeCompare(b.gender||""));
  if(s==="age")rows.sort((a,b)=>(ageRank[a.age_group]??9)-(ageRank[b.age_group]??9));
  if(s==="obese")rows.sort((a,b)=>(a.obese||"").localeCompare(b.obese||""));
  $("driverList").innerHTML=rows.length?"":'<div class="card empty">No individual observations yet.</div>';
  rows.forEach(x=>{const el=document.createElement("button");el.className="driver-row";el.innerHTML=`<div class="driver-row-top"><b>${esc(x.race||"Unknown")} • ${esc(x.gender||"Unknown")}</b><span>${new Date(x.observed_at).toLocaleDateString()}</span></div><div class="driver-chips"><span>${esc(x.age_group||"Unknown")}</span><span>Obese: ${esc(x.obese||"Unknown")}</span></div><p>${esc((x.description||"").slice(0,120))}${(x.description||"").length>120?"…":""}</p>`;el.onclick=()=>openDriverDetail(x);$("driverList").appendChild(el)});
}
function openDriverDetail(x){
  $("driverDetail").innerHTML=`<div class="detail-grid"><div><span>Race</span><b>${esc(x.race||"Unknown")}</b></div><div><span>Gender</span><b>${esc(x.gender||"Unknown")}</b></div><div><span>Age</span><b>${esc(x.age_group||"Unknown")}</b></div><div><span>Obese?</span><b>${esc(x.obese||"Unknown")}</b></div></div><div class="detail-description"><span>Description</span><p>${esc(x.description||"No description")}</p></div><div class="detail-date">${new Date(x.observed_at).toLocaleString()}</div>`;
  $("driverDetailDialog").showModal();
}
async function addDriver(){
  const row={race:$("driverRace").value,gender:$("driverGender").value,age_group:$("driverAge").value,obese:$("driverObese").value,description:$("driverDescription").value.trim()};
  const {data:newRows,error}=await sb.from("bad_drivers").insert(row).select();if(error)throw error;
  if(newRows?.[0])drivers.unshift(newRows[0]);renderDriverPage();
}
$("driverForm").addEventListener("submit",e=>{if(e.submitter?.value==="cancel")return;e.preventDefault();addDriver().catch(e=>showErr(e,"driverStatus"));$("driverDialog").close();$("driverForm").reset()});
$("closeDriverDetail").onclick=()=>$("driverDetailDialog").close();

const REMINDER_TIME_ZONE="America/Chicago",REMINDER_PAST_DAYS=180,REMINDER_FUTURE_DAYS=180;
let reminderLastLoadedAt=null,reminderSyncStale=false,reminderLoading=false;
function reminderZoneParts(value){
  const date=value instanceof Date?value:new Date(value);if(Number.isNaN(date.getTime()))return null;
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:REMINDER_TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false,hourCycle:"h23"}).formatToParts(date),out={};
  parts.forEach(p=>{if(p.type!=="literal")out[p.type]=p.value});return out;
}
function reminderDayKey(x){
  if(x?.all_day&&x.start_date)return String(x.start_date).slice(0,10);
  const p=reminderZoneParts(x?.start_at);return p?`${p.year}-${p.month}-${p.day}`:"";
}
function reminderTodayKey(){
  const p=reminderZoneParts(new Date());return p?`${p.year}-${p.month}-${p.day}`:"";
}
function reminderDayOffset(key,days){
  const [year,month,day]=String(key).split("-").map(Number),date=new Date(Date.UTC(year,month-1,day));
  date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
function reminderDateLabel(key){
  const today=reminderTodayKey();if(key===today)return "TODAY";if(key===reminderDayOffset(today,1))return "TOMORROW";
  const date=new Date(`${key}T12:00:00`);if(Number.isNaN(date.getTime()))return "DATE UNAVAILABLE";
  return new Intl.DateTimeFormat("en-US",{timeZone:REMINDER_TIME_ZONE,month:"short",day:"numeric"}).format(date).toUpperCase();
}
function reminderTime(value){
  const date=value instanceof Date?value:new Date(value);if(Number.isNaN(date.getTime()))return "Time unavailable";
  return new Intl.DateTimeFormat([], {timeZone:REMINDER_TIME_ZONE,hour:"numeric",minute:"2-digit"}).format(date);
}
function reminderDateTime(value){
  const date=value instanceof Date?value:new Date(value);if(Number.isNaN(date.getTime()))return "Time unavailable";
  return `${new Intl.DateTimeFormat("en-US",{timeZone:REMINDER_TIME_ZONE,month:"short",day:"numeric"}).format(date)} · ${reminderTime(date)}`;
}
function reminderSpokenText(title){
  const core=String(title||"").trim().replace(/[.!?]+$/g,"");if(!core)return "";
  if(/^(?:don't forget|remember to|make sure you|be sure to)\b/i.test(core))return `${core.charAt(0).toUpperCase()}${core.slice(1).replace(/\bmy\b/gi,"your")}.`;
  const spoken=/^(?:bring|take|grab|pack|check|buy|call|water|clean|charge|review|back up|pick up|leave|put|return|email|text|pay|schedule|feed|lock|turn off|drop off)\b/i.test(core)?`Don't forget to ${core.charAt(0).toLowerCase()}${core.slice(1)}`:`Don't forget about ${core}`;
  return spoken.replace(/\bmy\b/gi,"your")+".";
}
function reminderTimeRange(x){
  if(x?.all_day)return "All day";
  const start=new Date(x?.start_at);if(Number.isNaN(start.getTime()))return "Time unavailable";
  const end=x?.end_at?new Date(x.end_at):null;if(!end||Number.isNaN(end.getTime())||end<=start)return reminderTime(start);
  return reminderDayKey(x)===reminderDayKey({...x,start_at:x.end_at,all_day:false,start_date:null})?`${reminderTime(start)} – ${reminderTime(end)}`:`${reminderDateTime(start)} – ${reminderDateTime(end)}`;
}
function reminderCompare(a,b){
  const dayCompare=reminderDayKey(a).localeCompare(reminderDayKey(b));if(dayCompare)return dayCompare;
  if(Boolean(a.all_day)!==Boolean(b.all_day))return a.all_day?-1:1;
  const startA=new Date(a.start_at||`${a.start_date}T00:00:00`).getTime(),startB=new Date(b.start_at||`${b.start_date}T00:00:00`).getTime();
  return (Number.isFinite(startA)?startA:0)-(Number.isFinite(startB)?startB:0)||(a.title||"").localeCompare(b.title||"");
}
function reminderWindow(){
  const now=new Date(),from=new Date(now),to=new Date(now);from.setDate(from.getDate()-REMINDER_PAST_DAYS);to.setDate(to.getDate()+REMINDER_FUTURE_DAYS);return{from:from.toISOString(),to:to.toISOString()};
}
async function loadReminders(){
  const version=reminderSessionVersion;
  const {data:{session}}=await sb.auth.getSession();
  if(version!==reminderSessionVersion)return;
  if(!isOwnerSession(session)){reminders=[];remindersLoaded=true;reminderSyncStale=false;$("reminderStatus").textContent="Sign in to view private reminders.";renderReminders();return}
  const bounds=reminderWindow();reminderLoading=true;
  if(!reminders.length)$("reminderStatus").textContent="Loading reminders…";else renderReminders();
  const {data:r,error}=await sb.from("reminders").select("*").eq("user_id",session.user.id).eq("hidden_locally",false).gte("start_at",bounds.from).lte("start_at",bounds.to).order("start_at",{ascending:true}).limit(500);
  if(version!==reminderSessionVersion)return;
  reminderLoading=false;remindersLoaded=true;
  if(error){reminderSyncStale=true;$("reminderStatus").textContent=reminders.length?"Sync unavailable · showing last synced reminders.":"Reminders are unavailable right now.";renderReminders();return}
  reminders=(r||[]).filter(x=>!x.cancelled_at&&!x.hidden_locally&&(!x.completed||["delivered","expired","failed"].includes(x.lifecycle_status)));reminderLastLoadedAt=new Date();reminderSyncStale=false;$("reminderStatus").textContent="";renderReminders();
}
function emailQueueCutoff(){return new Date(Date.now()-EMAIL_QUEUE_WINDOW_DAYS*86400000).toISOString()}
function emailQueueRoot(route){return route==="dashboard"?$("importantEmailList"):route==="finance"?$("financeEmailList"):$("mailQueueList")}
function emailQueueStatus(route){return route==="dashboard"?null:route==="finance"?$("financeEmailStatus"):$("mailQueueStatus")}
function emailQueueEmpty(route){return route==="dashboard"?"No emails need your attention.":route==="finance"?"No recent financial emails.":"No emails need review."}
function updateMailNavCount(){const badge=$("mailNavCount"),count=Math.min(EMAIL_QUEUE_MAX,(emailQueues.mail||[]).length);if(!badge)return;badge.hidden=count===0;badge.textContent=count?String(count):""}
function emailQueuePageState(route){const state=emailQueuePages[route]||(emailQueuePages[route]={cursor:null,exhausted:false,loading:false,loaded:false});if(!Array.isArray(state.headIds))state.headIds=[];return state}
function emailReasonLabel(value,route){
 const fallback=route==="dashboard"?"Action required":route==="finance"?"Financial information":"Possibly important";
 const clean=String(value||"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
 return clean?clean.replace(/\.$/,""):fallback;
}
function emailConfidenceLabel(value){const score=Number(value);if(!Number.isFinite(score)||score<0.65)return "Low confidence";if(score<0.82)return "Medium confidence";return "Uncertain"}
function emailDetailReason(row){
 const route=row.route||"mail";
 if(row.reason)return emailReasonLabel(row.reason,route);
 if(row.needs_reply)return "May need a reply";
 if(row.finance_related&&Number(row.finance_confidence)<.8)return "Financial relevance uncertain";
 if(Array.isArray(row.ambiguity_reason)&&row.ambiguity_reason.length)return "Importance unclear";
 return "Possibly important";
}
function emailQueueCard(x,route,extraClass=""){
 const subject=x.subject||"(No subject)",sender=x.sender||"Unknown sender",summary=String(x.summary||"").trim(),reason=emailDetailReason(x),confidence=route==="mail"?`<span class="email-confidence">${esc(emailConfidenceLabel(x.route_confidence))}</span>`:"";
 const date=x.occurred_at?new Date(x.occurred_at):null,when=date&&!Number.isNaN(date.getTime())?date.toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"";
 const href=x.source_message_id?`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(x.source_message_id)}`:"#";
 const content=`<span class="email-kind">${esc(route)}</span><div class="email-queue-content"><strong class="email-sender">${esc(sender)}</strong><b class="email-subject">${esc(subject)}</b>${summary?`<small class="email-summary">${esc(summary)}</small>`:""}<span class="email-reason">${esc(reason)}</span>${confidence}</div><time datetime="${esc(x.occurred_at||"")}">${esc(when)}</time>`;
 const main=route==="mail"?`<button type="button" class="important-email email-open" data-email-open="${esc(x.id)}" data-email-route="mail" aria-label="Open ${esc(subject)}">${content}</button>`:`<a class="important-email" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${content}</a>`;
 const actions=route==="mail"?`<div class="email-card-actions"><button type="button" class="email-route-action" data-email-route-action="dashboard" data-email-route-id="${esc(x.id)}">Dashboard</button><button type="button" class="email-route-action" data-email-route-action="finance" data-email-route-id="${esc(x.id)}">Finance</button><button type="button" class="email-dismiss" data-email-dismiss="${esc(x.id)}" data-email-route="mail" aria-label="Dismiss ${esc(subject)}">Dismiss</button></div>`:`<button type="button" class="email-dismiss" data-email-dismiss="${esc(x.id)}" data-email-route="${esc(route)}" aria-label="Dismiss ${esc(subject)}">Dismiss</button>`;
 return `<article class="email-queue-card ${extraClass}" data-email-card-id="${esc(x.id)}">${main}${actions}</article>`;
}
function renderEmailQueue(route,options={}){
 const root=emailQueueRoot(route);if(!root)return;
 const before=new Map([...root.querySelectorAll("[data-email-card-id]")].map(node=>[node.dataset.emailCardId,node.getBoundingClientRect().top]));
 const rows=emailQueues[route]||[],enterIds=new Set(options.enterIds||[]);
 root.innerHTML=rows.length?rows.slice(0,EMAIL_QUEUE_MAX).map(x=>emailQueueCard(x,route,enterIds.has(x.id)?"email-card-entering":"")).join(""):`<div class="quiet-state">${esc(emailQueueMessages[route]||emailQueueEmpty(route))}</div>`;
 root.querySelectorAll("[data-email-card-id]").forEach(node=>{
   const previous=before.get(node.dataset.emailCardId);if(previous==null)return;
   const delta=previous-node.getBoundingClientRect().top;if(Math.abs(delta)<1)return;
   node.style.transform=`translateY(${delta}px)`;requestAnimationFrame(()=>{node.style.transform=""});
 });
 const status=emailQueueStatus(route);if(status)status.textContent=emailQueueMessages[route]?.startsWith("Monitoring unavailable")?emailQueueMessages[route]:"";
 updateMailNavCount();
}
function emailQueueQuery(route,session,state){
 let query=sb.from("monitor_email_queue").select("*").eq("user_id",session.user.id).eq("route",route).is("dismissed_at",null).not("occurred_at","is",null).gte("occurred_at",emailQueueCutoff()).order("occurred_at",{ascending:false}).order("id",{ascending:false});
 if(state.cursor){const stamp=state.cursor.occurredAt;query=query.or(`occurred_at.lt.${stamp},and(occurred_at.eq.${stamp},id.lt.${state.cursor.id})`)}
 return query.limit(EMAIL_QUEUE_PAGE_SIZE);
}
async function loadEmailQueue(route,{append=false,reset=false,refresh=false}={}){
 const state=emailQueuePageState(route);if(state.loading)return;
 if(append&&state.exhausted)return;
 if(!append&&!refresh&&state.loaded&&!reset){renderEmailQueue(route);return}
 const version=emailQueueSessionVersion;state.loading=true;
 if(reset){state.cursor=null;state.exhausted=false;state.loaded=false;state.headIds=[];emailQueues[route]=[]}
 const {data:{session}}=await sb.auth.getSession();
 if(version!==emailQueueSessionVersion){state.loading=false;return}
 if(!isOwnerSession(session)){emailQueues[route]=[];state.loaded=true;state.exhausted=true;state.loading=false;emailQueuesLoaded=true;emailQueueMessages[route]="Sign in to view monitored email.";renderEmailQueue(route);return}
 if(!append&&!refresh){emailQueueMessages[route]="Loading…";renderEmailQueue(route)}
 const {data,error}=await emailQueueQuery(route,session,refresh?{cursor:null}:state);
 if(version!==emailQueueSessionVersion){state.loading=false;return}
 if(error){if(!emailQueues[route]?.length)emailQueues[route]=[];emailQueueMessages[route]="Monitoring unavailable. Showing the last synced mail.";state.loading=false;state.loaded=true;renderEmailQueue(route);return}
 const rows=data||[],incomingIds=new Set(rows.map(row=>row.id));let enterIds=[];
 if(refresh){
  const oldHead=new Set(state.headIds),retained=(emailQueues[route]||[]).filter(row=>!oldHead.has(row.id)||incomingIds.has(row.id)),byId=new Map(retained.map(row=>[row.id,row]));
  for(const row of rows)byId.set(row.id,row);
  emailQueues[route]=[...byId.values()].sort((a,b)=>new Date(b.occurred_at||0)-new Date(a.occurred_at||0)||(b.id||"").localeCompare(a.id||""));
  state.headIds=rows.map(row=>row.id);
 }else{
  const existing=new Set((emailQueues[route]||[]).map(row=>row.id)),fresh=rows.filter(row=>!existing.has(row.id));enterIds=append?fresh.map(row=>row.id):[];
  emailQueues[route]=[...(emailQueues[route]||[]),...fresh].sort((a,b)=>new Date(b.occurred_at||0)-new Date(a.occurred_at||0)||(b.id||"").localeCompare(a.id||""));
  if(!append)state.headIds=rows.map(row=>row.id);
  if(rows.length){const last=rows[rows.length-1];state.cursor={occurredAt:last.occurred_at,id:last.id}}
  state.exhausted=rows.length<EMAIL_QUEUE_PAGE_SIZE;
 }
 state.loaded=true;state.loading=false;emailQueuesLoaded=true;emailQueueMessages[route]="";
 renderEmailQueue(route,{enterIds});
}
async function loadEmailQueues(){const routes=["dashboard","mail"];if(budgetUnlocked)routes.push("finance");await Promise.all(routes.map(route=>loadEmailQueue(route)))}
function refreshVisibleEmailQueue(){if(document.hidden)return;const route=currentPage==="home"?"dashboard":currentPage==="mail"?"mail":currentPage==="budget"&&budgetUnlocked?"finance":null;if(route)loadEmailQueue(route,{refresh:true}).catch(()=>{})}
setInterval(refreshVisibleEmailQueue,15000);
function waitForEmailAnimation(){return new Promise(resolve=>setTimeout(resolve,180))}
async function dismissEmailQueueItem(id,route){
 const prior=[...(emailQueues[route]||[])],row=prior.find(item=>item.id===id);if(!row)return;
 const button=document.querySelector(`[data-email-dismiss="${CSS.escape(id)}"]`),card=button?.closest("[data-email-card-id]");
 if(button)button.disabled=true;if(card)card.classList.add("email-card-dismissing");
 const {error}=await sb.rpc("dismiss_monitor_email",{p_queue_id:id});
 await waitForEmailAnimation();
 if(error){emailQueueMessages[route]="Could not dismiss this message.";if(card)card.classList.remove("email-card-dismissing");renderEmailQueue(route);return}
 emailQueues[route]=prior.filter(item=>item.id!==id);renderEmailQueue(route);
 if(emailQueues[route].length<=EMAIL_QUEUE_MAX&&!emailQueuePageState(route).exhausted)loadEmailQueue(route,{append:true}).catch(()=>{});
}
async function moveEmailQueueItem(id,from,to,note=""){
 const prior=[...(emailQueues[from]||[])],row=prior.find(item=>item.id===id);if(!row)return;
 const card=document.querySelector(`[data-email-card-id="${CSS.escape(id)}"]`);card?.classList.add("email-card-dismissing");
 const {data,error}=await sb.rpc("set_monitor_email_route",{p_queue_id:id,p_route:to,p_note:note||null});
 await waitForEmailAnimation();
 if(error||data===false){emailQueueMessages[from]="Could not update this message.";if(card)card.classList.remove("email-card-dismissing");renderEmailQueue(from);return}
 emailQueues[from]=prior.filter(item=>item.id!==id);renderEmailQueue(from);
 if(to!=="hidden"){emailQueues[to]=(emailQueues[to]||[]).filter(item=>item.id!==id);await loadEmailQueue(to,{reset:true}).catch(()=>{});}
 if(currentPage==="mail")openEmailDetail(null);
}
function openEmailDetail(id){
 const dialog=$("emailDetailDialog");if(!dialog)return;
 if(!id){dialog.close();return}
 const row=(emailQueues.mail||[]).find(item=>item.id===id);if(!row)return;
 dialog.dataset.emailId=id;$('emailDetailSender').textContent=row.sender||"Unknown sender";$('emailDetailSubject').textContent=row.subject||"(No subject)";
 $('emailDetailSummary').textContent=row.summary||"No summary available.";$('emailDetailWhen').textContent=row.occurred_at?new Date(row.occurred_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"}):"Received time unavailable";
 $('emailDetailReason').textContent=emailDetailReason(row);$('emailDetailConfidence').textContent=emailConfidenceLabel(row.route_confidence);
 $('emailDetailAction').textContent=row.action_required?"Detected action may be needed.":"No definite action detected.";
 $('emailDetailFinance').textContent=row.finance_related?"Financial relevance detected.":"No financial relevance detected.";
 $('emailDetailReply').textContent=row.needs_reply?"A reply may be needed.":"No clear reply expectation detected.";
 $('emailDetailAmbiguity').textContent=Array.isArray(row.ambiguity_reason)&&row.ambiguity_reason.length?row.ambiguity_reason.map(value=>String(value).replace(/[_-]+/g," ")).join(" · "):"No additional ambiguity recorded.";
 $('emailDetailGmail').href=row.source_message_id?`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(row.source_message_id)}`:"#";dialog.showModal();
}
document.addEventListener("click",e=>{const dismiss=e.target.closest("[data-email-dismiss]");if(dismiss){e.preventDefault();e.stopPropagation();dismissEmailQueueItem(dismiss.dataset.emailDismiss,dismiss.dataset.emailRoute).catch(()=>{});return}const action=e.target.closest("[data-email-route-action]");if(action){e.preventDefault();e.stopPropagation();moveEmailQueueItem(action.dataset.emailRouteId,"mail",action.dataset.emailRouteAction).catch(()=>{});return}const detailAction=e.target.closest("[data-email-detail-action]");if(detailAction){e.preventDefault();const id=$("emailDetailDialog")?.dataset.emailId;moveEmailQueueItem(id,"mail",detailAction.dataset.emailDetailAction).catch(()=>{});return}const open=e.target.closest("[data-email-open]");if(open){e.preventDefault();openEmailDetail(open.dataset.emailOpen)}});
$("closeEmailDetail")?.addEventListener("click",()=>$("emailDetailDialog")?.close());

function localDay(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate())}
function reminderRowsForView(){
  const today=reminderTodayKey();return (reminders||[]).filter(x=>{const key=reminderDayKey(x);if(!key)return false;if(x.lifecycle_status==="cancelled")return reminderView==="history";if(reminderView==="today")return key===today||(x.source!=="google_calendar"&&key<today&&x.lifecycle_status!=="delivered");if(reminderView==="upcoming")return key>today&&x.lifecycle_status!=="delivered";if(reminderView==="history")return ["delivered","expired","failed"].includes(x.lifecycle_status)||key<today;return true}).sort(reminderCompare);
}
function reminderEmptyMessage(){return reminderView==="today"?"Nothing scheduled for today.":reminderView==="upcoming"?"No upcoming reminders.":reminderView==="history"?"No delivered or missed reminders.":"No reminders in the current window."}
function reminderStatusLabel(x){if(x?.lifecycle_status==="pending"&&x.delivery_mechanism==="good_morning"&&reminderDayKey(x)<reminderTodayKey())return "Missed · pending recovery";const labels={pending:"Pending",delivering:"Being delivered",delivered:"Delivered · speaker accepted",cancelled:"Cancelled",failed:"Failed",expired:"Missed"};return labels[x?.lifecycle_status]||(x?.completed?"Completed":"Scheduled")}
function reminderCreationLabel(x){return ({voice:"Voice",text:"Chat",website:"Website",imported:"Imported",system:"System"})[x?.creation_channel]||((x?.source==="google_calendar")?"Google Calendar":"Manual")}
function reminderCard(x){
  const morning=x.delivery_mechanism==="good_morning",location=x.location?`<small class="reminder-location">${esc(x.location)}</small>`:"",route=morning?'<span class="reminder-route-badge">Good Morning</span>':x.source==="google_calendar"?'<span class="calendar-badge">Calendar</span>':"",status=morning?`<small class="reminder-status-badge status-${esc(x.lifecycle_status||"pending")}">${esc(reminderStatusLabel(x))}</small>`:"";
  return `<button type="button" class="reminder-card" data-reminder-id="${esc(x.id)}"><span class="reminder-body"><b>${esc(x.title||"Untitled reminder")}</b><span>${esc(reminderTimeRange(x))}</span>${status}${location}</span>${route}</button>`;
}
function renderReminders(){
  const root=$("reminderList");if(!root)return;const rows=reminderRowsForView();
  if(reminderLoading&&!rows.length){root.innerHTML='<div class="quiet-state">Loading reminders…</div>';return}
  if(!rows.length){root.innerHTML=`<div class="quiet-state">${esc(reminderEmptyMessage())}</div>`;return}
  const today=reminderTodayKey(),groups=new Map();rows.forEach(x=>{const key=reminderDayKey(x);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x)});
  root.innerHTML=[...groups].map(([key,group])=>`<section class="reminder-day-group"><h3 class="reminder-day-heading">${esc(key<today&&reminderView==="today"?`OVERDUE · ${reminderDateLabel(key)}`:reminderDateLabel(key))}</h3><div class="reminder-day-items">${group.map(reminderCard).join("")}</div></section>`).join("");
}
function reminderDetails(x){
  const calendar=x.source==="google_calendar",morning=x.delivery_mechanism==="good_morning",routed=morning||x.delivery_mechanism==="timed",delivery=morning?"Good Morning routine":x.delivery_mechanism==="timed"?`At ${String(x.delivery_time||"").slice(0,5)} · ${x.time_zone||REMINDER_TIME_ZONE}`:"",source=calendar?"Google Calendar · Read-only":`Created via ${reminderCreationLabel(x)}`,location=x.location?`<div class="reminder-detail-row"><span>Location</span><b>${esc(x.location)}</b></div>`:"",description=x.description?`<div class="reminder-detail-description"><span>Description</span><p>${esc(x.description)}</p></div>`:"",spoken=x.spoken_text?`<div class="reminder-detail-description"><span>Spoken wording</span><p>${esc(x.spoken_text)}</p></div>`:"",status=routed?`<div class="reminder-detail-row"><span>Status</span><b>${esc(reminderStatusLabel(x))}</b></div><div class="reminder-detail-row"><span>Delivery</span><b>${esc(delivery)}</b></div><div class="reminder-detail-row"><span>Created via</span><b>${esc(reminderCreationLabel(x))}</b></div>${spoken}`:"";
  const actions=calendar?'<p class="reminder-detail-note">This event is controlled by Google Calendar. Changes made there will sync here automatically.</p>':routed?`<div class="reminder-detail-actions">${["pending","failed"].includes(x.lifecycle_status||"pending")?'<button type="button" class="secondary" id="editManualReminder">Edit reminder</button><button type="button" class="danger" id="cancelMorningReminder">Cancel reminder</button>':""}</div>`:'<div class="reminder-detail-actions"><button type="button" class="secondary" id="editManualReminder">Edit reminder</button><button type="button" class="primary reminder-complete" id="completeManualReminder">Mark complete</button></div>';
  return `<div class="reminder-detail-source ${calendar?"calendar":"manual"}">${esc(source)}</div><div class="reminder-detail-row"><span>Date</span><b>${esc(reminderDateLabel(reminderDayKey(x)))}</b></div><div class="reminder-detail-row"><span>When</span><b>${esc(reminderTimeRange(x))}</b></div>${status}${location}${description}${actions}`;
}
function reminderInputTime(value){
  const p=reminderZoneParts(value);return p?`${p.hour}:${p.minute}`:"09:00";
}
function reminderLocalToIso(dateText,timeText){
  const [year,month,day]=String(dateText).split("-").map(Number),[hour,minute]=String(timeText||"00:00").split(":").map(Number);if(!year||!month||!day||!Number.isFinite(hour)||!Number.isFinite(minute))return null;
  const localUtc=Date.UTC(year,month-1,day,hour,minute),offsetAtGuess=reminderZoneParts(new Date(localUtc));if(!offsetAtGuess)return null;
  const offsetGuess=Date.UTC(Number(offsetAtGuess.year),Number(offsetAtGuess.month)-1,Number(offsetAtGuess.day),Number(offsetAtGuess.hour),Number(offsetAtGuess.minute))-localUtc;
  const first=new Date(localUtc-offsetGuess),parts=reminderZoneParts(first);if(!parts)return null;
  const offset=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute))-first.getTime();return new Date(localUtc-offset).toISOString();
}
function reminderEditor(x){
  const allDay=Boolean(x.all_day),date=reminderDayKey(x),startTime=allDay?"":reminderInputTime(x.start_at),endTime=allDay?"":(x.end_at?reminderInputTime(x.end_at):"");
  return `<form id="reminderEditForm" class="reminder-edit-form"><label>Title<input id="reminderEditTitle" maxlength="240" required value="${esc(x.title||"")}"></label><label>Date<input id="reminderEditDate" type="date" required value="${esc(date)}"></label><label class="reminder-edit-all-day"><input id="reminderEditAllDay" type="checkbox" ${allDay?"checked":""}> All day</label><div class="grid2 reminder-time-fields"><label>Start<input id="reminderEditStart" type="time" value="${esc(startTime)}"></label><label>End<input id="reminderEditEnd" type="time" value="${esc(endTime)}"></label></div><label>Location<input id="reminderEditLocation" maxlength="300" value="${esc(x.location||"")}"></label><label>Description<textarea id="reminderEditDescription" rows="4" maxlength="4000">${esc(x.description||"")}</textarea></label><div class="actions"><button type="button" class="secondary" id="cancelReminderEdit">Cancel</button><button type="submit" class="primary">Save changes</button></div></form>`;
}
function showReminderEditor(x){
  $("reminderDetail").innerHTML=reminderEditor(x);const form=$("reminderEditForm"),allDay=$("reminderEditAllDay"),fields=document.querySelector(".reminder-time-fields");
  const syncFields=()=>{fields.hidden=allDay.checked;$("reminderEditStart").required=!allDay.checked};allDay.onchange=syncFields;syncFields();$("cancelReminderEdit").onclick=()=>openReminderDetail(x.id);form.onsubmit=e=>{e.preventDefault();saveManualReminder(x).catch(()=>{})};
}
async function saveManualReminder(previous){
  const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session)||previous.source!=="manual")return;
  const title=$("reminderEditTitle").value.trim(),date=$("reminderEditDate").value,allDay=$("reminderEditAllDay").checked,start=$("reminderEditStart").value,end=$("reminderEditEnd").value;if(!title||!date||(!allDay&&!start)){return}
  const routed=["good_morning","timed"].includes(previous.delivery_mechanism);let startAt,endAt,startDate=null,endDate=null;
  if(allDay){startDate=date;endDate=routed?date:reminderDayOffset(date,1);startAt=reminderLocalToIso(date,"00:00");endAt=routed?null:reminderLocalToIso(endDate,"00:00")}else{startAt=reminderLocalToIso(date,start);endAt=end?reminderLocalToIso(date,end):null;if(endAt&&new Date(endAt)<=new Date(startAt))return;if(routed){startDate=date;endDate=date}}
  const updates={title,start_at:startAt,end_at:endAt,all_day:allDay,start_date:startDate,end_date:endDate,location:$("reminderEditLocation").value.trim()||null,description:$("reminderEditDescription").value.trim()||null,modification_history:[...(Array.isArray(previous.modification_history)?previous.modification_history:[]),{event:"modified",modified_at:new Date().toISOString(),source:"website",previous_title:previous.title||"",title,previous_date:reminderDayKey(previous),target_date:date}]};
  if(routed)Object.assign(updates,{delivery_mechanism:allDay?"good_morning":"timed",delivery_time:allDay?null:start,time_zone:previous.time_zone||REMINDER_TIME_ZONE,spoken_text:reminderSpokenText(title),lifecycle_status:"pending",completed:false,cancelled_at:null,delivery_attempts:0,delivered_at:null,delivery_evidence:"unknown"});
  const {data,error}=await sb.from("reminders").update(updates).eq("id",previous.id).eq("user_id",session.user.id).eq("source","manual").select().single();if(error||!data)return;
  const index=reminders.findIndex(x=>String(x.id)===String(previous.id));if(index>=0)reminders[index]=data;await recordActivityEvent({event_id:`website:reminder:${previous.id}:updated:${Date.now()}`,event_type:"reminder_updated",category:"task",title:"A reminder was updated",summary:`${title} was updated.`,importance:.48,related_entity:String(previous.id),metadata:{source:"manual",all_day:allDay}});$("reminderDetailDialog").close();renderReminders();
}
function openReminderDetail(id){
  const reminder=reminders.find(x=>String(x.id)===String(id));if(!reminder)return;
  $("reminderDetailKicker").textContent=reminder.source==="google_calendar"?"CALENDAR EVENT":"REMINDER";$("reminderDetailTitle").textContent=reminder.title||"Reminder";$("reminderDetail").innerHTML=reminderDetails(reminder);$("reminderDetailDialog").dataset.reminderId=reminder.id;$("reminderDetailDialog").showModal();
  const complete=$("completeManualReminder");if(complete)complete.onclick=()=>completeManualReminder(reminder.id);const edit=$("editManualReminder");if(edit)edit.onclick=()=>showReminderEditor(reminder);const cancel=$("cancelMorningReminder");if(cancel)cancel.onclick=()=>cancelMorningReminder(reminder.id);
}
async function completeManualReminder(id){
  const {data:{session}}=await sb.auth.getSession(),reminder=reminders.find(x=>String(x.id)===String(id));if(!reminder||reminder.source!=="manual"||!isOwnerSession(session))return;
  const button=$("completeManualReminder");if(button)button.disabled=true;const {error}=await sb.from("reminders").update({completed:true}).eq("id",id).eq("user_id",session.user.id).eq("source","manual");
  if(error){if(button){button.disabled=false;button.textContent="Could not complete"}return}await recordActivityEvent({event_id:`website:reminder:${id}:completed:${Date.now()}`,event_type:"reminder_completed",category:"task",title:"A reminder was completed",summary:`${reminder.title||"Reminder"} was marked complete.`,importance:.52,related_entity:String(id),metadata:{source:"manual"}});$("reminderDetailDialog").close();reminders=reminders.filter(x=>String(x.id)!==String(id));renderReminders();
}
async function cancelMorningReminder(id){
  const {data:{session}}=await sb.auth.getSession(),reminder=reminders.find(x=>String(x.id)===String(id));if(!reminder||reminder.source!=="manual"||!["good_morning","timed"].includes(reminder.delivery_mechanism)||!isOwnerSession(session))return;
  const button=$("cancelMorningReminder");if(button)button.disabled=true;const cancelledAt=new Date().toISOString();
  const {data,error}=await sb.from("reminders").update({cancelled_at:cancelledAt,completed:true,lifecycle_status:"cancelled",modification_history:[...(Array.isArray(reminder.modification_history)?reminder.modification_history:[]),{event:"cancelled",cancelled_at:cancelledAt,source:"website"}]}).eq("id",id).eq("user_id",session.user.id).eq("source","manual").in("lifecycle_status",["pending","failed"]).select().maybeSingle();
  if(error||!data){if(button){button.disabled=false;button.textContent="Could not cancel"}return}
  $("reminderDetailDialog").close();const index=reminders.findIndex(x=>String(x.id)===String(id));if(index>=0)reminders[index]=data;renderReminders();
  recordActivityEvent({event_id:`website:reminder:${id}:cancelled:${Date.now()}`,event_type:"reminder_cancelled",category:"task",title:"A morning reminder was cancelled",summary:`${reminder.title||"Reminder"} was cancelled.`,importance:.48,related_entity:String(id),metadata:{source:"website",delivery_mechanism:"good_morning"}}).catch(()=>{});
}
function openMorningReminderForm(){
  const form=$("morningReminderForm");if(!form)return;form.reset();$("morningReminderDate").value=reminderDayOffset(reminderTodayKey(),1);$("morningReminderDelivery").value="good_morning";$("morningReminderTime").value="09:00";$("morningReminderTimeWrap").hidden=true;$("morningReminderTime").required=false;$("morningReminderStatus").textContent="";$("morningReminderDialog").showModal();$("morningReminderTitle").focus();
}
async function createWebsiteReminder(){
  const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session))throw new Error("Sign in with the owner account to save reminders.");
  const title=$("morningReminderTitle").value.trim(),date=$("morningReminderDate").value,mechanism=$("morningReminderDelivery").value,time=$("morningReminderTime").value;
  if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||mechanism==="timed"&&!time)throw new Error("Enter reminder text, a date, and a time when using timed delivery.");
  const isMorning=mechanism==="good_morning",startAt=reminderLocalToIso(date,isMorning?"00:00":time);if(!startAt)throw new Error("That local date or time could not be resolved.");
  const randomId=globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`,interaction=`website:${randomId}`;
  const row={user_id:session.user.id,title:title.slice(0,500),start_at:startAt,end_at:null,all_day:isMorning,start_date:date,end_date:date,source:"manual",completed:false,cancelled_at:null,location:null,description:null,recurrence:null,hidden_locally:false,original_request:title,spoken_text:reminderSpokenText(title),time_zone:REMINDER_TIME_ZONE,delivery_mechanism:mechanism,delivery_time:isMorning?null:time,creation_channel:"website",originating_interaction_id:interaction,idempotency_key:interaction,lifecycle_status:"pending",delivery_attempts:0,delivery_evidence:"unknown",modification_history:[{event:"created",created_at:new Date().toISOString(),source:"website",original_request:title,temporal_expression:date,resolved_date:date,time_zone:REMINDER_TIME_ZONE,delivery_mechanism:mechanism,confidence:1,interaction_id:interaction}]};
  const {data,error}=await sb.from("reminders").insert(row).select("*").single();if(error)throw error;
  reminders=[...(reminders||[]).filter(x=>String(x.id)!==String(data.id)),data].sort(reminderCompare);reminderLastLoadedAt=new Date();renderReminders();$("morningReminderDialog").close();
  const label=new Intl.DateTimeFormat("en-US",{timeZone:REMINDER_TIME_ZONE,weekday:"long",month:"long",day:"numeric",year:"numeric"}).format(new Date(`${date}T12:00:00Z`));$("reminderStatus").textContent=`Saved for ${label}.`;
  recordActivityEvent({event_id:`website:reminder:${data.id}:created`,event_type:"reminder_created",category:"task",title:"A reminder was created",summary:`${title} · ${label}`,importance:.48,related_entity:String(data.id),metadata:{source:"website",delivery_mechanism:mechanism}}).catch(()=>{});
}
$("addMorningReminder")?.addEventListener("click",openMorningReminderForm);
$("closeMorningReminder")?.addEventListener("click",()=>$("morningReminderDialog").close());
$("cancelMorningReminderForm")?.addEventListener("click",()=>$("morningReminderDialog").close());
$("morningReminderDelivery")?.addEventListener("change",()=>{const timed=$("morningReminderDelivery").value==="timed";$("morningReminderTimeWrap").hidden=!timed;$("morningReminderTime").required=timed;});
$("morningReminderForm")?.addEventListener("submit",event=>{event.preventDefault();const button=$("saveMorningReminder"),status=$("morningReminderStatus");button.disabled=true;status.textContent="Saving…";createWebsiteReminder().catch(error=>{status.textContent=error?.message||"Could not save reminder."}).finally(()=>{button.disabled=false})});
document.querySelectorAll(".reminder-tab").forEach(b=>b.onclick=()=>{reminderView=b.dataset.reminderView;document.querySelectorAll(".reminder-tab").forEach(z=>z.classList.toggle("active",z===b));renderReminders()});
document.querySelectorAll(".front-door-view-tab").forEach(b=>b.onclick=()=>{frontDoorView=b.dataset.frontDoorView;renderFrontDoorEvents()});
$("frontDoorAnalyze")?.addEventListener("click",analyzeFrontDoor);
document.addEventListener("click",e=>{const card=e.target.closest(".reminder-card[data-reminder-id]");if(card)openReminderDetail(card.dataset.reminderId)});
$("closeReminderDetail").onclick=()=>$("reminderDetailDialog").close();
$("reminderDetailDialog").addEventListener("click",e=>{if(e.target===$("reminderDetailDialog"))$("reminderDetailDialog").close()});
$("closeFrontDoorDetail").onclick=()=>{$("frontDoorDetailDialog").close();revokeFrontDoorDetailImage()};
$("frontDoorDetailDialog").addEventListener("click",e=>{if(e.target===$("frontDoorDetailDialog")){$("frontDoorDetailDialog").close();revokeFrontDoorDetailImage()}});


const BUDGET_PIN_KEY="roggy-budget-pin-v1",BUDGET_CRED_KEY="roggy-budget-credential-v1";let budgetUnlocked=false,budgetTimer=null,budgetEntries=[],budgetMode="monthly";
function bytesToB64(b){return btoa(String.fromCharCode(...new Uint8Array(b)))} function b64ToBytes(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function hashPin(pin,salt){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);return bytesToB64(await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:210000,hash:"SHA-256"},k,256))}
function budgetConfigured(){return !!localStorage.getItem(BUDGET_PIN_KEY)} function touchBudget(){clearTimeout(budgetTimer);if(budgetUnlocked)budgetTimer=setTimeout(lockBudget,5*60*1000)}
async function unlockBudget(){budgetUnlocked=true;$("budgetLock").hidden=true;$("budgetContent").hidden=false;touchBudget();await loadBudgetData();await loadEmailQueue("finance")}
function lockBudget(){budgetUnlocked=false;clearTimeout(budgetTimer);$("budgetContent").hidden=true;$("budgetLock").hidden=false;budgetEntries=[];emailQueues.finance=[];emailQueuePages.finance={cursor:null,exhausted:false,loading:false,loaded:false};emailQueueMessages.finance="";renderEmailQueue("finance");$("budgetFlow").innerHTML="";$("budgetTableBody").innerHTML=""}
async function setupBudgetPin(pin){const salt=crypto.getRandomValues(new Uint8Array(16)),hash=await hashPin(pin,salt);localStorage.setItem(BUDGET_PIN_KEY,JSON.stringify({salt:bytesToB64(salt),hash}))}
async function verifyBudgetPin(pin){const r=JSON.parse(localStorage.getItem(BUDGET_PIN_KEY)||"null");return !!r&&(await hashPin(pin,b64ToBytes(r.salt)))===r.hash}
async function setupPasskey(){if(!window.PublicKeyCredential)throw new Error("Passkeys are not supported on this device.");const cred=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:"Roggy Lists"},user:{id:crypto.getRandomValues(new Uint8Array(32)),name:"budget-owner",displayName:"Budget Owner"},pubKeyCredParams:[{alg:-7,type:"public-key"},{alg:-257,type:"public-key"}],authenticatorSelection:{authenticatorAttachment:"platform",userVerification:"required",residentKey:"preferred"},timeout:60000,attestation:"none"}});localStorage.setItem(BUDGET_CRED_KEY,bytesToB64(cred.rawId))}
async function faceUnlock(){const id=localStorage.getItem(BUDGET_CRED_KEY);if(!id){await setupPasskey();$("budgetLockStatus").textContent="Face ID / passkey enabled.";await unlockBudget();return}await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),allowCredentials:[{type:"public-key",id:b64ToBytes(id)}],userVerification:"required",timeout:60000}});await unlockBudget()}
function money(n){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(n||0))}
function normalizeBudgetAmount(x){let n=Number(x.amount||0);if(budgetMode==="paycheck"&&x.notes!=="per_paycheck")n=n*12/26;if(budgetMode==="monthly"&&x.notes==="per_paycheck")n=n*26/12;return n}
async function loadBudgetData(){const {data:{session}}=await sb.auth.getSession();if(!session){$("budgetDataStatus").textContent="Sign in is required before private budget records can sync.";renderBudget();return}const {data:rows,error}=await sb.from("budget_entries").select("*").order("entry_type");if(error){$("budgetDataStatus").textContent="Budget sync unavailable: "+error.message;budgetEntries=[]}else{$("budgetDataStatus").textContent="";budgetEntries=rows||[]}renderBudget()}
function budgetGroup(x){const n=(x.name||"").toLowerCase(),cat=(x.category||"").toLowerCase();if(x.entry_type==="goal"||n.includes("roth")||n.includes("401"))return "Savings";if(n.includes("toyota")||n.includes("geico")||cat.includes("transport")||cat.includes("auto")||cat.includes("insurance"))return "Auto";if(n.includes("chatgpt")||cat.includes("subscription"))return "Subscriptions";if(n.includes("rent")||n.includes("utility")||n.includes("internet")||n.includes("mediacom")||n.includes("gym")||cat.includes("housing")||cat.includes("utilities"))return "Living";return "Other"}
function budgetModel(){const income=budgetEntries.filter(x=>x.entry_type==="income").reduce((s,x)=>s+normalizeBudgetAmount(x),0),items=budgetEntries.filter(x=>x.entry_type!=="income").map(x=>({...x,_value:normalizeBudgetAmount(x),_group:budgetGroup(x)})).filter(x=>x._value>0),allocated=items.reduce((s,x)=>s+x._value,0),left=Math.max(0,income-allocated);return{income,items,allocated,left}}
function renderBudget(){const m=budgetModel();$("budgetIncome").textContent=money(m.income);$("budgetSpending").textContent=money(m.allocated);$("budgetAvailable").textContent=money(m.left);renderBudgetTable();renderBudgetFlow()}
function renderBudgetTable(){const m=budgetModel(),order=["Savings","Living","Auto","Subscriptions","Other"];const rows=m.items.sort((a,b)=>order.indexOf(a._group)-order.indexOf(b._group)||b._value-a._value);$("budgetTableBody").innerHTML=rows.length?rows.map(x=>`<tr><td><span class="budget-cat cat-${x._group.toLowerCase()}">${esc(x._group)}</span></td><td>${esc(x.name)}</td><td>${money(x._value)}</td><td>${m.income?(x._value/m.income*100).toFixed(1):"0.0"}%</td></tr>`).join(""):'<tr><td colspan="4">No private finance rows synced yet.</td></tr>'}
function renderBudgetFlow(){
 const root=$("budgetFlow");root.innerHTML="";const m=budgetModel();
 if(!m.income){root.innerHTML='<div class="budget-empty">Add an income baseline to build the Sankey diagram.</div>';return}
 if(!window.d3||!d3.sankey){root.innerHTML='<div class="budget-empty">Sankey library failed to load. Refresh the app.</div>';return}
 const order=["Savings","Living","Auto","Subscriptions","Other"];
 const groups=order.map(name=>({name,items:m.items.filter(x=>x._group===name)})).filter(g=>g.items.length);
 groups.forEach(g=>g.value=g.items.reduce((s,x)=>s+x._value,0));
 const nodes=[{id:"income",name:"Total Income",type:"source",value:m.income}];
 const links=[];
 groups.forEach(g=>{const gid="group:"+g.name;nodes.push({id:gid,name:g.name,type:"group",group:g.name,value:g.value});links.push({source:"income",target:gid,value:g.value,group:g.name});g.items.forEach((x,i)=>{const id=gid+":item:"+i;nodes.push({id,name:x.name,type:"item",group:g.name,value:x._value});links.push({source:gid,target:id,value:x._value,group:g.name})})});
 if(m.left>0){nodes.push({id:"leftover",name:"Left Over",type:"group",group:"Left Over",value:m.left});links.push({source:"income",target:"leftover",value:m.left,group:"Left Over"})}
 const W=1080,H=Math.max(680,560+Math.max(0,m.items.length-8)*34),left=180,right=785,top=24,bottom=24;
 const sankey=d3.sankey().nodeId(d=>d.id).nodeWidth(12).nodePadding(34).nodeAlign(d3.sankeyJustify).nodeSort((a,b)=>{const rank={"Savings":0,"Living":1,"Auto":2,"Subscriptions":3,"Other":4,"Left Over":5};const ag=a.type==="group"?rank[a.name]:(rank[a.group]??99),bg=b.type==="group"?rank[b.name]:(rank[b.group]??99);return ag-bg}).extent([[left,top],[right,H-bottom]]);
 const graph=sankey({nodes:nodes.map(d=>({...d})),links:links.map(d=>({...d}))});
 const svg=d3.create("svg").attr("viewBox",[0,0,W,H]).attr("class","sankey-svg sankey-d3").attr("role","img").attr("aria-label","Monthly income flowing through budget categories to individual allocations.");
 const colors={"Savings":"#22a06b","Living":"#3b82f6","Auto":"#f59e42","Subscriptions":"#9b5de5","Other":"#9ca3af","Left Over":"#ef6464"};
 svg.append("g").selectAll("path").data(graph.links).join("path").attr("d",d3.sankeyLinkHorizontal()).attr("fill","none").attr("stroke",d=>colors[d.group]||"#94a3b8").attr("stroke-opacity",.30).attr("stroke-width",d=>Math.max(1,d.width));
 const source=graph.nodes.find(n=>n.id==="income");
 svg.append("rect").attr("x",20).attr("y",source.y0).attr("width",150).attr("height",source.y1-source.y0).attr("rx",8).attr("fill","#1f2937");
 const sy=(source.y0+source.y1)/2;svg.append("text").attr("x",40).attr("y",sy-18).attr("class","sk-source-label").text("Total Income");svg.append("text").attr("x",40).attr("y",sy+12).attr("class","sk-source-value").text(money(m.income));svg.append("text").attr("x",40).attr("y",sy+34).attr("class","sk-source-sub").text(budgetMode==="monthly"?"monthly":"per paycheck");
 const nonSource=graph.nodes.filter(n=>n.id!=="income");
 svg.append("g").selectAll("rect").data(nonSource).join("rect").attr("x",d=>d.x0).attr("y",d=>d.y0).attr("width",d=>d.x1-d.x0).attr("height",d=>Math.max(2,d.y1-d.y0)).attr("rx",3).attr("fill",d=>colors[d.group]||"#94a3b8");
 const groupsOnly=graph.nodes.filter(n=>n.type==="group");
 const gl=svg.append("g");
 groupsOnly.forEach(d=>{const y=(d.y0+d.y1)/2,h=d.y1-d.y0,labelY=h<38?d.y0-9:y-3,valueY=h<38?d.y0+10:y+15;gl.append("text").attr("x",d.x1+12).attr("y",labelY).attr("class","sk-mid-label").text(d.name);gl.append("text").attr("x",d.x1+12).attr("y",valueY).attr("class","sk-mid-value").text(money(d.value)+" · "+(d.value/m.income*100).toFixed(1)+"%")});
 const items=graph.nodes.filter(n=>n.type==="item");
 const cards=svg.append("g");
 items.forEach(d=>{const cy=(d.y0+d.y1)/2,bh=Math.max(32,d.y1-d.y0),y=cy-bh/2,x=d.x1+12,w=270;cards.append("rect").attr("x",x).attr("y",y).attr("width",w).attr("height",bh).attr("rx",6).attr("class","sk-item");cards.append("rect").attr("x",x).attr("y",y).attr("width",7).attr("height",bh).attr("rx",3).attr("fill",colors[d.group]||"#94a3b8");cards.append("text").attr("x",x+18).attr("y",cy+4).attr("class","sk-item-label").text(d.name);cards.append("text").attr("x",x+w-12).attr("y",cy+4).attr("class","sk-item-value").text(money(d.value))});
 root.appendChild(svg.node())
}
$("budgetModeMonthly").onclick=()=>{budgetMode="monthly";$("budgetModeMonthly").classList.add("active");$("budgetModePaycheck").classList.remove("active");renderBudget()}
$("budgetModePaycheck").onclick=()=>{budgetMode="paycheck";$("budgetModePaycheck").classList.add("active");$("budgetModeMonthly").classList.remove("active");renderBudget()}
$("setupBudgetLockBtn").onclick=()=>$("budgetSetupDialog").showModal();$("pinUnlockBtn").onclick=()=>budgetConfigured()?$("budgetPinDialog").showModal():$("budgetSetupDialog").showModal();$("faceUnlockBtn").onclick=()=>faceUnlock().catch(e=>$("budgetLockStatus").textContent=e.message||"Face ID / passkey unlock failed.");$("lockBudgetBtn").onclick=lockBudget;
$("budgetSetupForm").addEventListener("submit",async e=>{if(e.submitter?.value==="cancel")return;e.preventDefault();const a=$("budgetPinNew").value,b=$("budgetPinConfirm").value;if(a!==b){$("budgetPinConfirm").setCustomValidity("PINs do not match");$("budgetPinConfirm").reportValidity();return}$("budgetPinConfirm").setCustomValidity("");await setupBudgetPin(a);$("budgetSetupDialog").close();$("budgetSetupForm").reset();try{await setupPasskey();$("budgetLockStatus").textContent="PIN and Face ID / passkey are ready."}catch{$("budgetLockStatus").textContent="PIN is ready. Face ID / passkey setup is still available."}});
$("budgetPinForm").addEventListener("submit",async e=>{if(e.submitter?.value==="cancel")return;e.preventDefault();if(await verifyBudgetPin($("budgetPinEntry").value)){$("budgetPinDialog").close();$("budgetPinForm").reset();$("budgetPinError").textContent="";await unlockBudget()}else $("budgetPinError").textContent="Incorrect PIN."});document.addEventListener("visibilitychange",()=>{if(document.hidden)lockBudget()});["pointerdown","keydown"].forEach(ev=>document.addEventListener(ev,()=>{if(currentPage==="budget")touchBudget()},{passive:true}));


async function loadDigestibles(){
 const {data:r,error}=await sb.from("digestibles").select("*").order("created_at",{ascending:true});
 if(error){showErr(error,"digestStatus");digestibles=[]}else digestibles=r||[];
 renderDigestibles();
}
function updateDigestStatusLabels(){document.querySelectorAll(".digest-status-tab").forEach(b=>{const completed=b.dataset.digestStatus==="completed";b.textContent=digestView==="books"?(completed?"Books I’ve Read":"Books to Read"):digestView==="movies"?(completed?"Movies I’ve Watched":"Movies to Watch"):(completed?"Animes I’ve Watched":"Animes to Watch")})}
function renderDigestibles(){
 updateDigestStatusLabels();
 const type=digestView==="books"?"book":digestView==="movies"?"movie":"anime",rows=digestibles.filter(x=>x.media_type===type&&x.status===digestStatusView);
 $("digestItems").innerHTML='<div class="digest-list">'+(rows.length?"":'<div class="card empty">Nothing here yet.</div>')+'</div>';
 const root=$("digestItems").querySelector(".digest-list");rows.forEach(x=>root.appendChild(digestCard(x)));
}
function digestCard(x){
 const el=document.createElement("button");el.className="digest-card";
 const rating=x.rating!=null?'<span class="digest-rating">'+esc(x.rating)+"/"+esc(x.rating_scale||5)+'</span>':"";
 el.innerHTML='<div><b>'+esc(x.title)+'</b><span>'+(x.media_type==="book"?"by ":x.media_type==="anime"?"Created by ":"Directed by ")+esc(x.creator||"Unknown")+'</span></div>'+rating+'<span class="chevron">⌄</span>';
 el.onclick=()=>openDigestDetail(x);return el;
}
function digestLink(url,label){return url?'<a class="digest-link" href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(label)+'</a>':""}
function openDigestDetail(x){
 $("digestDetailTitle").textContent=x.title;
 let html='<div class="digest-creator">'+(x.media_type==="book"?"Author":x.media_type==="anime"?"Creator":"Director")+': <b>'+esc(x.creator||"Unknown")+'</b></div>';
 if(x.rating!=null)html+='<div class="digest-big-rating">'+esc(x.rating)+' / '+esc(x.rating_scale||5)+'</div>';
 if(x.description)html+='<div class="digest-description">'+esc(x.description)+'</div>';
 if(x.review)html+='<div class="digest-review">'+esc(x.review)+'</div>';
 if(x.media_type==="book"){
   html+='<div class="digest-links">'+digestLink(x.amazon_url,"Amazon");
   if(x.free_audio_url)html+=digestLink(x.free_audio_url,"Free audiobook");
   if(x.spotify_url&&x.spotify_url!==x.free_audio_url)html+=digestLink(x.spotify_url,"Spotify");
   if(x.youtube_url&&x.youtube_url!==x.free_audio_url)html+=digestLink(x.youtube_url,"YouTube");
   html+='</div>';
 } else {
   html+='<div class="movie-facts"><div><span>Streaming</span><b>'+esc(x.streaming_service||"Not currently listed")+'</b></div><div class="rt-direct"><span>Rotten Tomatoes</span><b>'+((x.rotten_tomatoes_critics!=null)?x.rotten_tomatoes_critics+"% Critics":"—")+'</b><small>'+((x.rotten_tomatoes_audience!=null)?x.rotten_tomatoes_audience+"% Audience":"")+'</small></div></div>';
 }
 $("digestDetail").innerHTML=html;$("digestDetailDialog").showModal();
}
document.querySelectorAll(".digest-tab").forEach(b=>b.onclick=()=>{digestView=b.dataset.digestView;digestStatusView="queue";document.querySelectorAll(".digest-tab").forEach(z=>z.classList.toggle("active",z===b));document.querySelectorAll(".digest-status-tab").forEach(z=>z.classList.toggle("active",z.dataset.digestStatus==="queue"));renderDigestibles()});
document.querySelectorAll(".digest-status-tab").forEach(b=>b.onclick=()=>{digestStatusView=b.dataset.digestStatus;document.querySelectorAll(".digest-status-tab").forEach(z=>z.classList.toggle("active",z===b));renderDigestibles()});
$("closeDigestDetail").onclick=()=>$("digestDetailDialog").close();
$("digestAddClose").onclick=()=>$("digestAddDialog").close();$("digestAddCancel").onclick=()=>$("digestAddDialog").close();
$("digestAddForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const row={media_type:$("digestAddType").value,status:$("digestAddStatus").value,title:$("digestAddTitle").value.trim(),creator:$("digestAddCreator").value.trim()||null,description:$("digestAddDescription").value.trim()||null};
 const {data:created,error}=await sb.from("digestibles").insert(row).select().single();
 if(error){showErr(error,"digestStatus");return}
 digestibles.push(created);digestView=created.media_type==="book"?"books":created.media_type==="movie"?"movies":"animes";digestStatusView=created.status;
 document.querySelectorAll(".digest-tab").forEach(z=>z.classList.toggle("active",z.dataset.digestView===digestView));
 document.querySelectorAll(".digest-status-tab").forEach(z=>z.classList.toggle("active",z.dataset.digestStatus===digestStatusView));
 $("digestAddDialog").close();$("digestAddForm").reset();if(currentPage==="digestibles")renderDigestibles();
});

function renderDough(){
 const overview=$("doughOverview"),detail=$("doughDetail"),root=$("doughList");
 if(!root)return;
 overview.hidden=false;detail.hidden=true;
 root.innerHTML=[...DOUGH_IDEAS].sort((a,b)=>a.qaRisk-b.qaRisk||a.name.localeCompare(b.name)).map(idea=>`<button type="button" class="dough-card" data-dough-id="${idea.id}"><div><span class="eyebrow">SIDE CASH</span><h3>${esc(idea.name)}</h3><p>${esc(idea.sub)}</p></div><div class="dough-card-meta"><span class="dough-risk">QA Risk <b>${idea.qaRisk}/10</b></span><span class="dough-chevron">›</span></div></button>`).join("");
 root.querySelectorAll("[data-dough-id]").forEach(button=>button.onclick=()=>openDoughIdea(button.dataset.doughId));
}
function openDoughIdea(id){
 const idea=DOUGH_IDEAS.find(item=>item.id===id);if(!idea)return;
 $("doughOverview").hidden=true;$("doughDetail").hidden=false;
 $("doughDetailKicker").textContent="STRATEGY";$("doughDetailTitle").textContent=idea.name;$("doughDetailRisk").textContent=`QA Risk: ${idea.qaRisk}/10`;$("doughDetailStrategy").textContent=idea.strategy;
 window.scrollTo({top:0,behavior:"instant"});
}
function setPage(page){
 if(isPrimaryPage(page))lastPrimaryPage=page;
 else if(page==="reminders"&&isPrimaryPage(currentPage))shelfReturnPage=currentPage;
 currentPage=page;
 window.scrollTo({top:0,behavior:"instant"});syncPageNavigation(page);
 const special=[...PRIMARY_PAGE_IDS.filter(pageId=>pageId!=="buy"),"routines","mail","drivers","reminders","budget","digestibles","front-door","network","pc-health","dough","projects","project-detail","health","plants","vehicle","ai","questions"],isSpecial=special.includes(page);
 $("listsPage").hidden=!(["buy","groceries"].includes(page));
 special.forEach(p=>{const el=$(p==="project-detail"?"projectDetailPage":p==="front-door"?"frontDoorPage":p==="pc-health"?"pc-healthPage":p+"Page");if(el)el.hidden=page!==p});
 $("backupBtn").style.display=isSpecial?"none":"";$("addBtn").style.display="";
 const primaryDefinition=PRIMARY_PAGE_BY_ID.get(page);
 if(primaryDefinition){
  $("pageTitle").textContent=primaryDefinition.title;$("pageSubtitle").textContent=primaryDefinition.subtitle;
  if(page==="home")renderHome();
  else if(page==="devices"){$("addBtn").style.display="none";renderDevicesPage();loadSmartHome().catch(()=>{})}
  else if(page==="todos")loadTodos();
  else if(page==="mail"){$("addBtn").style.display="none";loadEmailQueue("mail")}
  else {currentView="active";document.querySelectorAll(".sub-tab").forEach(z=>z.classList.toggle("active",z.dataset.view==="active"));renderLists()}
 }
 else if(page==="routines"){ $("pageTitle").textContent="Routines";$("pageSubtitle").textContent="Your home, on your rhythm.";$("addBtn").style.display="none"; }
 else if(page==="mail"){ $("pageTitle").textContent="Mail";$("pageSubtitle").textContent="Possibly important messages.";$("addBtn").style.display="none";loadEmailQueue("mail"); }
 else if(page==="ai"){ $("pageTitle").textContent="Local AI";$("pageSubtitle").textContent="A private conversation with your PC.";$("addBtn").style.display="none"; }
 else if(page==="questions"){ $("pageTitle").textContent="Layne’s Questions";$("pageSubtitle").textContent="General curiosity, vocal understanding, and existing action approvals.";$("addBtn").style.display="none"; }
 else if(page==="projects"){ $("pageTitle").textContent="Projects";$("pageSubtitle").textContent="Everything with a finish line.";renderProjects(); }
 else if(page==="health"){ $("pageTitle").textContent="Garmin";$("pageSubtitle").textContent="Private health and activity records."; $("addBtn").style.display="none"; }
 else if(page==="plants"){ $("pageTitle").textContent="Plants";$("pageSubtitle").textContent="Research and care for each pot.";$("addBtn").style.display="none";window.renderPlantsPage?.(); }
 else if(page==="vehicle"){ $("pageTitle").textContent="Vehicle";$("pageSubtitle").textContent="Maintenance and ownership."; $("addBtn").style.display="none"; }
 else if(page==="drivers"){ $("pageTitle").textContent="Bad Drivers";$("pageSubtitle").textContent="Track observations and compare demographics.";loadDrivers() }
 else if(page==="reminders"){ $("pageTitle").textContent="Reminders";$("pageSubtitle").textContent="What is coming up.";loadReminders() }
 else if(page==="digestibles"){ $("pageTitle").textContent="Digestibles";$("pageSubtitle").textContent="Books, movies, and anime worth consuming.";loadDigestibles() }
 else if(page==="dough"){ $("pageTitle").textContent="Dough";$("pageSubtitle").textContent="Consumer marketplaces that can be turned into automated product factories.";$("addBtn").style.display="none";renderDough() }
 else if(page==="front-door"){ $("pageTitle").textContent="Front Door";$("pageSubtitle").textContent="Private camera shelf.";$("addBtn").style.display="none";loadFrontDoorState({silent:false,force:true}).catch(()=>{});loadFrontDoorEvents().catch(()=>{});refreshFrontDoorFrame().catch(()=>{}) }
 else if(page==="network"){ $("pageTitle").textContent="Network";$("pageSubtitle").textContent="Current health and recent reliability.";$("addBtn").style.display="none";window.renderNetworkPage?.() }
 else if(page==="pc-health"){ $("pageTitle").textContent="PC Health";$("pageSubtitle").textContent="Read-only resource evidence.";$("addBtn").style.display="none";window.renderPcHealthPage?.() }
 else if(page==="budget"){ $("pageTitle").textContent="Finance";$("pageSubtitle").textContent="Private financial dashboard.";$("addBtn").style.display="none";lockBudget() }
 else if(page==="groceries"){currentView="active";document.querySelectorAll(".sub-tab").forEach(z=>z.classList.toggle("active",z.dataset.view==="active"));renderLists()}
 if($("moreToggle").checked)setShelvesOpen(false,"pageTitle");
 refreshActiveLists();
 window.dispatchEvent(new CustomEvent("roggy-page",{detail:{page}}));
}
renderPrimaryTabs();
initDrawerCategories();syncPageNavigation(currentPage);
$("doughBackBtn")?.addEventListener("click",()=>renderDough());
document.querySelectorAll(".side-drawer .page-tab").forEach(b=>b.onclick=()=>setPage(b.dataset.page));
$("remindersBackBtn").onclick=()=>setPage(shelfReturnPage||lastPrimaryPage||"home");
document.querySelectorAll("#listsPage .sub-tab").forEach(b=>b.onclick=()=>{currentView=b.dataset.view;document.querySelectorAll("#listsPage .sub-tab").forEach(z=>z.classList.toggle("active",z===b));renderLists()});
document.querySelectorAll(".driver-tab").forEach(b=>b.onclick=()=>{driverView=b.dataset.driverView;document.querySelectorAll(".driver-tab").forEach(z=>z.classList.toggle("active",z===b));$("driverOverview").hidden=driverView!=="overview";$("driverObservations").hidden=driverView!=="observations";renderDriverPage()});
document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{currentFilter=b.dataset.filter;document.querySelectorAll(".filter").forEach(z=>z.classList.toggle("active",z===b));renderLists()});
$("search").oninput=renderLists;$("sort").onchange=renderLists;
$("driverSearch").oninput=renderDriverList;$("driverSort").onchange=renderDriverList;
$("ratioDimension").onchange=()=>{renderRatioChart();renderAnalysis()};
function openAddLauncher(){$("addLauncherDialog").showModal()}
function closeAddLauncher(){$("addLauncherDialog").close()}
function launchAddTarget(target){
 closeAddLauncher();
 if(target==="buy"||target==="groceries"){const previous=currentPage;currentPage=target;openAddItem();currentPage=previous;setItemDestination(target);return}
 if(target==="todos"){$("todoForm").reset();$("todoDialog").showModal();setTimeout(()=>$("todoTitle").focus(),50);return}
 if(target==="digestibles"){$("digestAddForm").reset();$("digestAddType").value=digestView==="movies"?"movie":digestView==="animes"?"anime":"book";$("digestAddStatus").value=digestStatusView;$("digestAddDialog").showModal();setTimeout(()=>$("digestAddTitle").focus(),50);return}
 if(target==="drivers"){$("driverForm").reset();$("driverDialog").showModal();return}
 if(target==="projects"){$("projectForm").reset();$("projectDialog").showModal();return}
}
$("addBtn").onclick=openAddLauncher;
$("addLauncherClose").onclick=closeAddLauncher;$("addLauncherCancel").onclick=closeAddLauncher;
document.querySelectorAll("[data-add-target]").forEach(b=>b.onclick=()=>launchAddTarget(b.dataset.addTarget));

$("backupBtn").onclick=()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="roggy-lists-backup.json";a.click();URL.revokeObjectURL(a.href)};

const OWNER_USER_ID="9c1fcb62-644b-486a-9f87-36246e2e50de";
window.ROGGY_OWNER_USER_ID=OWNER_USER_ID;
function isOwnerSession(session){return !!session?.user&&session.user.id===OWNER_USER_ID}
window.roggyGetSession=()=>sb.auth.getSession();
window.roggyLights={
 devices:()=>smartHomeState.devices,rooms:()=>smartHomeRooms(),roomId:deviceRoomId,category:deviceSubcategoryId,
 label:smartStateLabel,roomName:id=>roomDisplayName(smartHomeRooms().find(r=>r.room_id===id)||{room_id:id}),
 roomDevices,deviceCard:deviceCardMarkup,power:devicePowerState,brightness:deviceBrightness,usable:deviceUsable,
 allowed:()=>smartHomeControlAllowed,fetch:smartHomeFetch,refresh:async()=>{if(smartHomeLoading)await smartHomeLoading;return loadSmartHome({silent:true})},render:()=>renderDevicesPage(),
 optimistic(id,body){
  const d=smartHomeState.devices.find(d=>d.device_id===id);if(!d)return;
  const a={...(d.attributes||{})};
  if(body.action==="color"){a.rgb_color=[body.color.r,body.color.g,body.color.b];delete a.hs_color;a.color_mode="rgb";d.state="on";}
  if(body.action==="color_temperature"){a.color_temp_kelvin=body.kelvin;a.color_mode="color_temp";d.state="on";}
  if(body.action==="brightness"){a.brightness=body.value;d.state=body.value?"on":"off";}
  if(body.action==="power")d.state=body.value;
  d.attributes=a;d.freshness="fresh";
  smartHomePendingActions.set(id,{version:++smartHomeActionSequence,optimistic:snapshotDevice(d),expiresAt:Date.now()+15000});
 },
 settled(id,error){smartHomePendingActions.delete(id);if(error)loadSmartHome({silent:true}).catch(()=>{});},
 ingest(devices){for(const item of devices){const current=smartHomeState.devices.find(d=>d.device_id===item.device_id);if(current)Object.assign(current,pendingDeviceState(item));}renderHomeDeviceStatus();renderDevicesPage();}
};
function setPrivacyGate(session){
 let gate=document.getElementById("privacyGate");
 if(!gate){gate=document.createElement("div");gate.id="privacyGate";gate.innerHTML='<div class="privacy-gate-card"><h2>Private Roggy OS</h2><p>This site is restricted to its owner.</p><button id="privacySignIn" type="button">Sign in with GitHub</button><small id="privacyGateStatus"></small></div>';document.body.appendChild(gate);document.getElementById("privacySignIn").onclick=()=>document.getElementById("authBtn").click()}
 const owner=isOwnerSession(session);gate.hidden=owner;document.documentElement.classList.toggle("privacy-locked",!owner);
 if(session&&!owner){const st=document.getElementById("privacyGateStatus");if(st)st.textContent="This account is not authorized."}
}
function reminderStart(x){return x.all_day&&x.start_date?new Date(x.start_date+"T00:00:00"):new Date(x.start_at)}
function reminderEnd(x){return x.all_day&&x.end_date?new Date(x.end_date+"T00:00:00"):new Date(x.end_at||x.start_at)}
function applyAuthSession(session){
 session=isOwnerSession(session)?session:null;
 const hadSession=smartHomeControlAllowed,hasSession=!!session,authIdentityChanged=hadSession!==hasSession;
 if(authIdentityChanged){listSyncEpoch++;listSyncInFlight=null;lastListSyncAt=0}
 if(!session&&smartHomeStreamAbort)smartHomeStreamAbort.abort();
 if(!session)smartHomeStreamStatus="disconnected";
 if(!session&&smartHomeStreamRetry){clearTimeout(smartHomeStreamRetry);smartHomeStreamRetry=null}
 if(!session){clearFrontDoorStateRetry();if(smartHomeRefreshTimer){clearTimeout(smartHomeRefreshTimer);smartHomeRefreshTimer=null}smartHomeRefreshQueued=false;smartHomeStreamRetryDelayMs=15000}
 smartHomeControlAllowed=hasSession;smartHomeAccessToken=session?.access_token||"";
 if(!session){smartHomeLoaded=false;smartHomeUnavailable=false;smartHomeFailure=null;smartHomeState={devices:[],rooms:[],events:[],diagnostics:null,voice:null};renderHomeVoiceStatus();frontDoorEvents=[];frontDoorLoaded=false;frontDoorState=null;frontDoorStateAttempted=false;frontDoorAnalyzeError="";revokeFrontDoorFrameImages();renderFrontDoorEvents();renderFrontDoorSummary();layneChatMessages=[];laynePendingAction=null;layneSessionId=null;renderLayneChat()}
 setPrivacyGate(session);
 if(authIdentityChanged){reminderSessionVersion++;emailQueueSessionVersion++;reminders=[];remindersLoaded=false;monitorEmails=[];monitorEmailMessage=session?"Loading monitored email…":"Sign in to view monitored email.";emailQueues={dashboard:[],finance:[],mail:[]};emailQueuePages={dashboard:{cursor:null,exhausted:false,loading:false,loaded:false},finance:{cursor:null,exhausted:false,loading:false,loaded:false},mail:{cursor:null,exhausted:false,loading:false,loaded:false}};emailQueuesLoaded=false;emailQueueMessages={dashboard:session?"Loading monitored email…":"Sign in to view monitored email.",finance:session?"Loading financial email…":"Sign in to view financial email.",mail:session?"Loading mail…":"Sign in to view mail."};renderImportantEmails();renderEmailQueue("finance");renderEmailQueue("mail");if(session)loadEmailQueues().catch(()=>{})}
 window.dispatchEvent(new CustomEvent("roggy-auth",{detail:{signedIn:hasSession}}));
 if(currentPage==="home"&&(authIdentityChanged||!smartHomeLoaded))renderHome();
 if(currentPage==="devices"&&(authIdentityChanged||!smartHomeLoaded)){renderDevicesPage();if(session)loadSmartHome({silent:true}).catch(()=>{})}
 if(currentPage==="front-door"&&(authIdentityChanged||!frontDoorLoaded)){renderFrontDoorEvents();renderFrontDoorSummary();if(session){loadFrontDoorState({silent:false}).catch(()=>{});loadFrontDoorEvents().catch(()=>{})}}
 $("authBtn").textContent=session?"Sign out":"Sign in";$("authBtn").title=session?.user?.email||"Sign in with GitHub"
}
async function finishOAuthRedirect(){const p=new URLSearchParams(location.search),code=p.get("code"),err=p.get("error_description")||p.get("error");if(err){$("status").textContent="Sign-in error: "+err;history.replaceState({},document.title,location.pathname);return}if(!code)return;const {data,error}=await sb.auth.exchangeCodeForSession(code);history.replaceState({},document.title,location.pathname);if(error){$("status").textContent="Sign-in error: "+error.message;applyAuthSession(null);return}applyAuthSession(data.session);$("status").textContent=""}
async function updateAuth(){const {data:{session},error}=await sb.auth.getSession();if(error)showErr(error);if(session&&!isOwnerSession(session)){await sb.auth.signOut({scope:"local"});applyAuthSession(null);return null}applyAuthSession(session);return session}
$("authBtn").onclick=async()=>{const {data:{session}}=await sb.auth.getSession();if(session){await sb.rpc("finance_auth_revoke_current").catch(()=>{});lockBudget({remote:false});const {error}=await sb.auth.signOut({scope:"local"});if(error)showErr(error);else applyAuthSession(null);return}const {data,error}=await sb.auth.signInWithOAuth({provider:"github",options:{redirectTo:window.roggyOwnerAuthRedirectTo(),skipBrowserRedirect:true}});if(error){showErr(error);return}if(data?.url)window.location.assign(data.url);else $("status").textContent="Sign-in error: Supabase did not return an authorization URL."};
sb.auth.onAuthStateChange((event,session)=>{if(session&&!isOwnerSession(session)){setTimeout(()=>sb.auth.signOut({scope:"local"}),0);applyAuthSession(null);return}applyAuthSession(session);if(!session)return;setTimeout(()=>{loadLists();loadEmailQueues().catch(()=>{});if(currentPage==="drivers")loadDrivers();if(currentPage==="reminders")loadReminders();if(typeof loadHomeTasks==="function")loadHomeTasks();if(currentPage==="budget"&&budgetUnlocked)loadBudgetData();if(currentPage==="digestibles")loadDigestibles()},0)});



/* Command center + personal OS v35 */ let homeDateTimer=null;const HOME_DATE_OPTIONS={weekday:"long",month:"long",day:"numeric"};function refreshHomeDate(now=new Date()){const el=$("homeDate");if(el)el.textContent=now.toLocaleDateString(undefined,HOME_DATE_OPTIONS);if(homeDateTimer)clearTimeout(homeDateTimer);const nextLocalMidnight=new Date(now);nextLocalMidnight.setHours(24,0,0,0);homeDateTimer=setTimeout(()=>{refreshHomeDate();if(currentPage==="home")renderHome()},Math.max(1000,nextLocalMidnight-now+50))}function refreshHomeForCurrentDate(){const previousDate=$("homeDate")?.textContent;refreshHomeDate();if(currentPage==="home"&&previousDate!==$("homeDate")?.textContent)renderHome()}
function renderHome(){
 refreshHomeDate();
 $("homeDate").textContent=new Date().toLocaleDateString([],{weekday:"long",month:"long",day:"numeric"});
 const today=reminderTodayKey(),allTodays=(reminders||[]).filter(x=>{const key=reminderDayKey(x);return key===today||(x.source!=="google_calendar"&&key<today)}).sort(reminderCompare),todays=allTodays.slice(0,4);
 const taskCount=(typeof todos!=="undefined"?todos:[]).filter(x=>x.status==="open").length;
 ensureBuiltinProjects();const projectCount=projects.filter(x=>!["Done","Completed"].includes(x.status)).length;
 if($("focusTaskCount"))$("focusTaskCount").textContent=String(taskCount);
 if($("focusTodayCount"))$("focusTodayCount").textContent=String(allTodays.length);
 if($("focusProjectCount"))$("focusProjectCount").textContent=String(projectCount);
 $("homeTimeline").innerHTML='<div class="section-head"><div><span class="eyebrow">TODAY</span><h3>Next up</h3></div><button class="text-action" data-home-jump="reminders">See all</button></div>'+(todays.length?todays.map(x=>'<button class="timeline-row" data-home-jump="reminders"><span>'+esc(reminderTimeRange(x))+'</span><b>'+esc(x.title)+'</b></button>').join(""):'<div class="quiet-state">Nothing demanding your attention right now.</div>');
 renderImportantEmails();
 if(!emailQueuesLoaded)loadEmailQueues().catch(()=>{});
 renderHomeDeviceStatus();
 if(!smartHomeLoaded)loadSmartHome({silent:true}).catch(()=>{});
 refreshFrontDoorFrame().catch(()=>{});
 document.querySelectorAll("[data-home-jump]").forEach(b=>b.onclick=()=>setPage(b.dataset.homeJump));
 document.querySelectorAll("[data-focus-jump]").forEach(b=>b.onclick=()=>setPage(b.dataset.focusJump));
 if(!remindersLoaded){remindersLoaded=true;loadReminders().then(()=>{if(currentPage==="home")renderHome()}).catch(()=>{})}
}
document.addEventListener("visibilitychange",()=>{
 if(document.hidden)return;
 refreshActiveLists();
 refreshVisibleEmailQueue();
 refreshHomeForCurrentDate();
 if(!smartHomeControlAllowed)return;
 if(currentPage==="home"||currentPage==="devices"){
  loadSmartHome({silent:true}).catch(()=>{});
  connectSmartHomeStream();
 }
 if(currentPage==="home"||currentPage==="devices"||currentPage==="front-door"){
  loadFrontDoorState({silent:true,force:true}).then(loaded=>{if(loaded)mergeLoadedFrontDoorState()}).catch(()=>{});
  refreshFrontDoorFrame().catch(()=>{});
 }
 if(currentPage==="front-door")loadFrontDoorEvents({runCleanup:false}).catch(()=>{});
});window.addEventListener("focus",()=>{refreshActiveLists();refreshHomeForCurrentDate();refreshVisibleEmailQueue()});
window.addEventListener("pageshow",event=>{if(event.persisted)refreshActiveLists()});
window.addEventListener("online",refreshActiveLists);
setInterval(refreshActiveLists,30000);
function renderImportantEmails(){
 renderEmailQueue("dashboard");
}
const BUILTIN_PROJECTS={
"Smart Home":{
 description:"Build a local-first apartment automation system that your AI can sense and control without relying on Alexa as the assistant.",
 steps:["Install Home Assistant or the chosen local automation service on the PC","Connect the Zigbee/Thread coordinator and pair sensors","Set up ATOM Voice units for room voice input","Pair presence/motion and door/window sensors","Connect dimmable smart lighting and validate API/local control","Add the SONOFF CAM-S2 to the local network and enable RTSP/ONVIF","Mount microphones/cameras with generalized mounts where needed","Expose safe device and camera controls to the local AI agent","Test voice → AI → device/camera actions and fallback behavior"],
 devices:[
  {name:"M5Stack ATOM Voice / Echo ×3",note:"Wall-powered room microphone/speaker nodes.",url:"https://shop.m5stack.com/products/atom-echo-smart-speaker-dev-kit"},
  {name:"Home Assistant Connect ZBT-1",note:"USB Zigbee coordinator for local sensors.",url:"https://www.home-assistant.io/connectzbt1"},
  {name:"Aqara Door & Window Sensors",note:"Zigbee contact sensors for doors/windows.",url:"https://www.aqara.com/us/product/door-and-window-sensor/"},
  {name:"Aqara Presence / Motion Sensor",note:"Presence sensing for room automations.",url:"https://www.aqara.com/us/product/sensor/"},
  {name:"Govee dimmable smart lighting",note:"Lighting controlled through supported Govee APIs/models.",url:"https://developer.govee.com/"},
  {name:"SONOFF CAM-S2 Indoor HD Camera",note:"1080p local AI vision camera with RTSP/ONVIF support.",url:"https://sonoff.tech/"},
  {name:"Generalized mounts",note:"Reusable desk/wall/table mounts for microphones, cameras and other smart-home hardware.",url:""}
 ]},
"Smart Car":{
 description:"Create a car telemetry system that records OBD-II and location data, then syncs trips and vehicle status back to your PC/app.",
 steps:["Plug the vLinker FD into the RAV4 OBD-II port","Build/configure the in-car bridge for automatic Bluetooth OBD connection","Add GNSS if you want independent trip/location logging","Cache trip data locally when the PC/phone is unavailable","Use the phone or Wi-Fi bridge to sync completed trips home","Add vehicle telemetry endpoints to the local AI/app","Test ignition, reconnect, unplug/replug and full-trip recording","Install dashcam separately; keep integration optional"],
 devices:[
  {name:"Vgate vLinker FD OBD-II adapter",note:"Bluetooth OBD-II telemetry source.",url:"https://www.vgatemall.com/products/vlinker-fd-bluetooth-obd2-scanner"},
  {name:"ESP32 development board",note:"Optional always-in-car bridge/data logger.",url:"https://www.espressif.com/en/products/devkits/esp32-devkitc/overview"},
  {name:"GNSS module",note:"Optional independent trip/location logging.",url:"https://www.adafruit.com/category/58"},
  {name:"Dashcam",note:"Separate recording system; integration is optional.",url:"https://www.garmin.com/en-US/c/automotive/dash-cams/"}
 ]}
};

async function loadProjectsFromSupabase(){
 const {data:{session}}=await sb.auth.getSession();
 if(!isOwnerSession(session)){ensureBuiltinProjects();return projects}
 const {data:rows,error}=await sb.from("projects").select("*").eq("user_id",session.user.id).order("sort_order",{ascending:true}).order("created_at",{ascending:true});
 if(error){showErr(error);ensureBuiltinProjects();return projects}
 projects=(rows||[]).map(row=>({id:row.id,title:row.title,description:row.description||"",status:row.status||"active",priority:"High",created:row.created_at,sort_order:row.sort_order,builtin:!!BUILTIN_PROJECTS[row.title]}));
 saveProjects();return projects;
}
function ensureBuiltinProjects(){for(const [title,d] of Object.entries(BUILTIN_PROJECTS)){if(!projects.some(p=>p.title===title))projects.push({title,description:d.description,status:"Active",priority:"High",builtin:true,created:new Date().toISOString()})}saveProjects()}
async function moveProject(index,delta){
 const other=index+delta;if(other<0||other>=projects.length)return;
 const a=projects[index],b=projects[other];const ao=a.sort_order??index,bo=b.sort_order??other;
 const {error:e1}=await sb.from("projects").update({sort_order:bo,updated_at:new Date().toISOString()}).eq("id",a.id);if(e1){showErr(e1);return}
 const {error:e2}=await sb.from("projects").update({sort_order:ao,updated_at:new Date().toISOString()}).eq("id",b.id);if(e2){showErr(e2);return}
 await recordActivityEvent({event_id:`website:project:${a.id}:reordered:${Date.now()}`,event_type:"project_reordered",category:"project",title:"Projects were reordered",summary:"Project display order was updated.",importance:.36,related_entity:String(a.id),metadata:{moved_project:String(a.id),swapped_with:String(b.id)}});
 await renderProjects();
}
async function renderProjects(){await loadProjectsFromSupabase();$("projectList").innerHTML=projects.map((p,i)=>'<div class="project-card-wrap"><button type="button" class="project-card project-open" data-project-open="'+i+'"><div><span class="project-status">'+esc(p.status)+'</span><h3>'+esc(p.title)+'</h3></div><div class="project-foot"><span>'+esc(p.priority||"High")+' priority</span><span>Open →</span></div></button><div class="project-order-controls"><button type="button" data-project-up="'+i+'" '+(i===0?'disabled':'')+' aria-label="Move '+esc(p.title)+' up">↑</button><button type="button" data-project-down="'+i+'" '+(i===projects.length-1?'disabled':'')+' aria-label="Move '+esc(p.title)+' down">↓</button></div></div>').join("");document.querySelectorAll("[data-project-open]").forEach(b=>b.onclick=()=>openProject(+b.dataset.projectOpen));document.querySelectorAll("[data-project-up]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();moveProject(+b.dataset.projectUp,-1)});document.querySelectorAll("[data-project-down]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();moveProject(+b.dataset.projectDown,1)})}
async function fetchProjectItems(title){
 const {data:{session}}=await sb.auth.getSession();
 if(!isOwnerSession(session))return [];
 const {data:projectRows,error:projectError}=await sb.from("projects").select("id").eq("title",title).eq("user_id",session.user.id).limit(1);
 if(projectError||!projectRows?.[0])return [];
 const {data:itemRows,error:itemError}=await sb.from("project_items").select("*").eq("project_id",projectRows[0].id).eq("user_id",session.user.id).order("created_at",{ascending:true});
 if(itemError)return [];
 return itemRows||[];
}
async function getProjectDbId(title){
 const p=projects.find(x=>x.title===title);if(p?.id)return p.id;
 const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session))return null;
 const {data}=await sb.from("projects").select("id").eq("title",title).eq("user_id",session.user.id).limit(1);return data?.[0]?.id||null;
}
function projectCheckButton(checked,attrs,label){
 return '<button type="button" class="project-check '+(checked?'checked':'')+'" '+attrs+' aria-label="'+esc(label)+'" aria-pressed="'+(checked?'true':'false')+'">'+(checked?'✓':'')+'</button>';
}
async function toggleProjectItemCheck(button,id,next,title){
 const y=window.scrollY;
 button.blur();
 button.classList.toggle("checked",next);button.setAttribute("aria-pressed",String(next));button.textContent=next?"✓":"";
 const {error}=await sb.from("project_items").update({checked:next,updated_at:new Date().toISOString()}).eq("id",id);
 if(error){button.classList.toggle("checked",!next);button.setAttribute("aria-pressed",String(!next));button.textContent=!next?"✓":"";showErr(error)}else await recordActivityEvent({event_id:`website:project_item:${id}:checked:${Date.now()}`,event_type:"project_item_checked",category:"project",title:"A project item changed",summary:`A project item was marked ${next?"complete":"open"}.`,importance:.4,related_entity:String(id),metadata:{checked:next,project:title}});
 requestAnimationFrame(()=>window.scrollTo({top:y,left:0,behavior:"instant"}));
}
async function createAndCheckProjectItem(projectTitle,itemTitle,itemType,notes,url,restoreY=window.scrollY){
 const projectId=await getProjectDbId(projectTitle);if(!projectId){showErr(new Error("Project is not synced yet."));return}
 const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session))return;
 const {error}=await sb.from("project_items").insert({project_id:projectId,user_id:session.user.id,title:itemTitle,item_type:itemType,status:"planned",notes:notes||null,product_url:url||null,checked:true});
 if(error){showErr(error);return}
 await recordActivityEvent({event_id:`website:project_item:${projectId}:created:${Date.now()}`,event_type:"project_item_created",category:"project",title:"A project item was added",summary:`${itemTitle} was added to ${projectTitle}.`,importance:.42,related_entity:String(projectId),metadata:{project:projectTitle,item_type:itemType,checked:true}});
 const i=projects.findIndex(p=>p.title===projectTitle);if(i>=0){await openProject(i);requestAnimationFrame(()=>window.scrollTo({top:restoreY,left:0,behavior:"instant"}))}
}
async function openProject(i){
 const p=projects[i];if(!p)return;const built=BUILTIN_PROJECTS[p.title];
 setPage("project-detail");$("pageTitle").textContent=p.title;$("pageSubtitle").textContent="Project";
 const dbItems=await fetchProjectItems(p.title);
 let html='<section class="project-detail-hero"><span class="project-status">'+esc(p.status)+'</span><h2>'+esc(p.title)+'</h2><p>'+esc(p.description||"")+'</p></section>';
 if(built){
   const byTitle=new Map(dbItems.map(x=>[x.title.toLowerCase(),x]));
   html+='<section class="project-detail-section"><h3>Implementation</h3><div class="project-check-list">'+built.steps.map((x,index)=>{const row=byTitle.get(x.toLowerCase());return '<div class="project-check-row">'+projectCheckButton(!!row?.checked,row?'data-project-item="'+esc(row.id)+'" data-project-item-title="'+esc(p.title)+'"':'data-project-step-create="'+index+'"','Toggle '+x)+'<div class="project-check-copy">'+esc(x)+'</div></div>'}).join("")+'</div></section>';
   const items=built.devices.map((d,index)=>{const row=byTitle.get(d.name.toLowerCase());return row?{...d,...row,name:row.title,note:row.notes||d.note,url:row.product_url||d.url,checked:!!row.checked}:{...d,requiredIndex:index}});
   dbItems.filter(row=>row.item_type!=="task"&&!items.some(x=>(x.id&&x.id===row.id)||x.name.toLowerCase()===row.title.toLowerCase())).forEach(row=>items.push({name:row.title,note:row.notes||"",url:row.product_url||"",id:row.id,checked:!!row.checked}));
   html+='<section class="project-detail-section"><h3>Devices / hardware</h3><div class="project-device-list">'+items.map(d=>'<div class="project-device project-device-checkable">'+projectCheckButton(!!d.checked,d.id?'data-project-item="'+esc(d.id)+'" data-project-item-title="'+esc(p.title)+'"':'data-project-device-create="'+d.requiredIndex+'"','Toggle '+d.name)+'<div class="project-device-copy"><b>'+esc(d.name)+'</b><p>'+esc(d.note||"")+'</p></div>'+(d.url?'<a class="project-device-link" href="'+esc(d.url)+'" target="_blank" rel="noopener" aria-label="Open '+esc(d.name)+' link">↗</a>':'')+'</div>').join("")+'</div></section>';
 } else {
   const tasks=dbItems.filter(d=>d.item_type==="task"),items=dbItems.filter(d=>d.item_type!=="task");
   const rows=list=>list.map(d=>'<div class="project-device project-device-checkable">'+projectCheckButton(!!d.checked,'data-project-item="'+esc(d.id)+'" data-project-item-title="'+esc(p.title)+'"','Toggle '+d.title)+'<div class="project-device-copy"><b>'+esc(d.title)+'</b><p>'+esc(d.notes||"")+'</p></div>'+(d.product_url?'<a class="project-device-link" href="'+esc(d.product_url)+'" target="_blank" rel="noopener" aria-label="Open '+esc(d.title)+' link">↗</a>':'')+'</div>').join("");
   html+='<section class="project-detail-section"><h3>To-Dos</h3><div class="project-device-list">'+(tasks.length?rows(tasks):'<div class="quiet-state">No project to-dos yet.</div>')+'</div></section>';
   html+='<section class="project-detail-section"><h3>Items</h3><div class="project-device-list">'+(items.length?rows(items):'<div class="quiet-state">No project items yet.</div>')+'</div></section>';
 }
 $("projectDetailContent").innerHTML=html;
 document.querySelectorAll("[data-project-item]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();toggleProjectItemCheck(b,b.dataset.projectItem,b.getAttribute("aria-pressed")!=="true",b.dataset.projectItemTitle)});
 document.querySelectorAll("[data-project-step-create]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const y=window.scrollY;b.blur();const step=built.steps[+b.dataset.projectStepCreate];createAndCheckProjectItem(p.title,step,"task","Required implementation step","",y)});
 document.querySelectorAll("[data-project-device-create]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const y=window.scrollY;b.blur();const d=built.devices[+b.dataset.projectDeviceCreate];createAndCheckProjectItem(p.title,d.name,"device",d.note,d.url,y)});
}
$("projectBackBtn").onclick=()=>setPage("projects");
$("newProjectBtn").onclick=()=>$("projectDialog").showModal();
$("projectForm").addEventListener("submit",async e=>{if(e.submitter?.value==="cancel")return;e.preventDefault();const {data:{session}}=await sb.auth.getSession();if(!isOwnerSession(session))return;const row={user_id:session.user.id,title:$("projectTitle").value.trim(),description:$("projectDescription").value.trim()||null,status:String($("projectStatus").value||"Active").toLowerCase().replace(" ","_")};const {data:created,error}=await sb.from("projects").insert(row).select("id,title,status").single();if(error){showErr(error);return}await recordActivityEvent({event_id:`website:project:${created?.id||row.title}:created:${Date.now()}`,event_type:"project_created",category:"project",title:"A project was created",summary:`${row.title} was added to projects.`,importance:.5,related_entity:String(created?.id||row.title),metadata:{status:row.status}});$("projectForm").reset();$("projectDialog").close();await renderProjects()});
document.querySelectorAll(".command-card[data-jump]").forEach(b=>b.onclick=()=>setPage(b.dataset.jump));document.querySelectorAll("[data-focus-jump]").forEach(b=>b.onclick=()=>setPage(b.dataset.focusJump));
function openGlobalSearch(){$("globalSearchDialog").showModal();$("globalSearchInput").value="";renderGlobalSearch("");setTimeout(()=>$("globalSearchInput").focus(),50)}
$("globalSearchBtn").onclick=openGlobalSearch;$("closeGlobalSearch").onclick=()=>$("globalSearchDialog").close();
function renderGlobalSearch(q){q=q.toLowerCase().trim();let rows=[];(data.buy||[]).filter(x=>!x.deleted).forEach(x=>rows.push({type:"Buy",title:x.item,page:"buy"}));(data.groceries||[]).filter(x=>!x.deleted).forEach(x=>rows.push({type:"Grocery",title:x.item,page:"groceries"}));projects.forEach(x=>rows.push({type:"Project",title:x.title,page:"projects"}));(reminders||[]).forEach(x=>rows.push({type:"Reminder",title:x.title,page:"reminders"}));(digestibles||[]).forEach(x=>rows.push({type:x.media_type,title:x.title,page:"digestibles"}));if(q)rows=rows.filter(x=>(x.type+" "+x.title).toLowerCase().includes(q));else rows=rows.slice(0,8);$("globalSearchResults").innerHTML=rows.slice(0,30).map((x,i)=>'<button data-search-index="'+i+'"><span>'+esc(x.type)+'</span><b>'+esc(x.title)+'</b></button>').join("")||'<div class="quiet-state">No matches.</div>';document.querySelectorAll("[data-search-index]").forEach((b)=>b.onclick=()=>{$("globalSearchDialog").close();setPage(rows[+b.dataset.searchIndex].page)})}
$("globalSearchInput").oninput=e=>renderGlobalSearch(e.target.value);

/* Appearance settings v31 */
const THEME_KEY="roggy-theme",UI_SIZE_KEY="roggy-ui-size",COLOR_MODE_KEY="roggy-color-mode";
function applyAppearance(){
 const theme=localStorage.getItem(THEME_KEY)||"purple",size=localStorage.getItem(UI_SIZE_KEY)||"medium",mode=localStorage.getItem(COLOR_MODE_KEY)||"light";
 document.documentElement.dataset.theme=theme;document.documentElement.dataset.uiSize=size;document.documentElement.dataset.mode=mode;
 document.querySelectorAll(".color-choice").forEach(b=>b.classList.toggle("active",b.dataset.theme===theme));
 document.querySelectorAll(".size-choice").forEach(b=>b.classList.toggle("active",b.dataset.size===size));
 document.querySelectorAll(".mode-choice").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));
 const swatch=document.querySelector('.color-choice[data-theme="'+theme+'"]');if(swatch){const color=swatch.style.getPropertyValue("--swatch");document.querySelector('meta[name="theme-color"]')?.setAttribute("content",color)}
}
applyAppearance();
document.querySelectorAll(".color-choice").forEach(b=>b.onclick=()=>{localStorage.setItem(THEME_KEY,b.dataset.theme);applyAppearance()});
document.querySelectorAll(".size-choice").forEach(b=>b.onclick=()=>{localStorage.setItem(UI_SIZE_KEY,b.dataset.size);applyAppearance()});
document.querySelectorAll(".mode-choice").forEach(b=>b.onclick=()=>{localStorage.setItem(COLOR_MODE_KEY,b.dataset.mode);applyAppearance()});
$("settingsShelfBtn").onclick=()=>{setShelvesOpen(false);$("settingsToggle").checked=true;$("themeBrightness")?.focus({preventScroll:true})};

if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js");
updateAuth().then(async session=>{if(isOwnerSession(session)){await loadLists();if(typeof loadHomeTasks==="function")await loadHomeTasks();const params=new URLSearchParams(location.search);if(params.get("page")==="front-door"){frontDoorDeepLinkKey=params.get("event")||params.get("event_key")||"";setPage("front-door")}}if(currentPage==="reminders")setPage("home")});

/* UX pass v72 */
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"){
   if($("settingsToggle"))$("settingsToggle").checked=false;
   document.querySelectorAll("dialog[open]").forEach(d=>d.close());
 }
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openGlobalSearch()}
});


/* Primary-page live panorama navigation. PRIMARY_PAGES is the only source of
   page order/count; all gesture and background math is derived from it. */
const SWIPE_COMMIT_RATIO=.25,SWIPE_FAST_DISTANCE_RATIO=.14,SWIPE_PARALLAX=.78,SWIPE_EDGE_RESISTANCE=.16,SWIPE_GLIDE_MS=360;
let swipeStartX=0,swipeStartY=0,swipeLastX=0,swipeTracking=false,swipeAxis=null,swipeNeighbor=null,swipeNeighborPage=null,swipePointerId=null,swipeStartTime=0,swipeLastTime=0,swipeVelocityX=0;
let swipeVisualCurrent=null,swipeSettleTimer=null,swipeSettleCleanup=null;
function swipeViewport(){
 const page=primaryPageElement(currentPage),rect=page?.getBoundingClientRect(),root=document.documentElement;
 return {width:Math.max(1,Math.round(root.clientWidth||document.body?.clientWidth||rect?.width||1)),height:Math.max(1,Math.round(window.visualViewport?.height||root.clientHeight||document.body?.clientHeight||1))};
}
function panoramaElement(){return document.querySelector(".mountain-panorama")}
function ensurePanoramaTravel(){
 const image=panoramaElement();if(!image)return;
 const viewport=swipeViewport(),height=image.getBoundingClientRect().height||viewport.height*1.18,naturalRatio=image.naturalWidth&&image.naturalHeight?image.naturalWidth/image.naturalHeight:1.8;
 const pageTravelRatio=Math.min(.8,Math.max(.35,(PRIMARY_PAGES.length-1)*.18)),minimumTravelWidth=viewport.width*(1+pageTravelRatio),naturalWidth=naturalRatio*height;
 image.style.setProperty("width",Math.max(minimumTravelWidth,naturalWidth).toFixed(1)+"px","important");
}
function panoramaMetrics(){
 const image=panoramaElement(),viewport=swipeViewport();ensurePanoramaTravel();const rect=image?.getBoundingClientRect(),imageWidth=rect?.width||image?.naturalWidth||viewport.width,imageHeight=rect?.height||viewport.height;
 return {viewportWidth:viewport.width,imageWidth:Math.max(viewport.width,imageWidth),maxOffset:Math.max(0,imageWidth-viewport.width),maxVerticalOffset:Math.max(0,imageHeight-viewport.height)};
}
function mountainPagePosition(page=currentPage){const idx=primaryPageIndex(page);return idx<0?0:idx}
function mountainPageOffset(page=currentPage){
 const count=PRIMARY_PAGES.length,metrics=panoramaMetrics();
 return count<2?0:-(mountainPagePosition(page)/(count-1))*metrics.maxOffset;
}
let mountainScrollY=window.scrollY||0;
function setMountainView(page=currentPage,dragPx=0){
 const viewport=swipeViewport(),metrics=panoramaMetrics(),idx=primaryPageIndex(page);let x=mountainPageOffset(page);
 if(idx>=0&&dragPx){
  const direction=dragPx<0?1:-1,targetIdx=idx+direction;
  if(targetIdx>=0&&targetIdx<PRIMARY_PAGES.length){
   const target=PRIMARY_PAGES[targetIdx].id,progress=Math.min(1,Math.abs(dragPx)/viewport.width),parallaxProgress=progress*(SWIPE_PARALLAX+(1-SWIPE_PARALLAX)*progress);
   x=x+(mountainPageOffset(target)-x)*parallaxProgress;
  }
 }
 x=Math.max(-metrics.maxOffset,Math.min(0,x));
 const y=-Math.min(Math.max(0,mountainScrollY)*.24,metrics.maxVerticalOffset);
 document.documentElement.style.setProperty("--panorama-x",x.toFixed(1)+"px");
 document.documentElement.style.setProperty("--panorama-y",y.toFixed(1)+"px");
}
function ensureSwipeHUD(){
 if(document.querySelector(".swipe-hud"))return;
 const hud=document.createElement("div");hud.className="swipe-hud";hud.setAttribute("aria-hidden","true");
 hud.innerHTML='<span class="swipe-edge swipe-edge-left">‹</span><div class="swipe-dots">'+PRIMARY_PAGES.map((page,index)=>`<i data-swipe-dot="${page.id}" style="--dot-index:${index}" aria-hidden="true"></i>`).join("")+'</div><span class="swipe-edge swipe-edge-right">›</span><div class="swipe-progress-track"><b></b></div>';
 const tabs=document.querySelector(".page-tabs");if(tabs)tabs.appendChild(hud);updateSwipeHUD(currentPage);
}
function updateSwipeHUD(page=currentPage,progress=0,direction=0){
 const idx=primaryPageIndex(page),activeIdx=idx>=0?idx:primaryPageIndex(lastPrimaryPage);
 document.querySelectorAll("[data-swipe-dot]").forEach((dot,index)=>dot.classList.toggle("active",index===activeIdx));
 document.documentElement.style.setProperty("--swipe-progress",Math.max(0,Math.min(1,progress)).toFixed(3));
 document.documentElement.style.setProperty("--swipe-dir",direction);
 document.documentElement.dataset.swipeFrom=idx>=0?page:lastPrimaryPage;
 document.documentElement.dataset.swipeDirection=direction>0?"next":direction<0?"prev":"idle";
 document.documentElement.dataset.swipeAtStart=activeIdx===0?"true":"false";
 document.documentElement.dataset.swipeAtEnd=activeIdx===PRIMARY_PAGES.length-1?"true":"false";
 document.documentElement.classList.toggle("swipe-ready",progress>=1);
}
function swipeBlockedTarget(t){return !!t.closest("dialog,input,textarea,select,a,[contenteditable=true],.fab,.layne-chat-fab,.side-drawer")}
function clearSwipeStyles(){
 clearTimeout(swipeSettleTimer);swipeSettleTimer=null;
 if(swipeSettleCleanup){swipeSettleCleanup();swipeSettleCleanup=null}
 [swipeVisualCurrent,primaryPageElement(currentPage),swipeNeighbor].filter(Boolean).forEach(el=>{el.classList.remove("swipe-panel","swipe-neighbor","swipe-animating");el.style.removeProperty("--panel-x")});
 if(swipeNeighbor&&swipeNeighborPage!==currentPage)swipeNeighbor.hidden=true;
 swipeNeighbor=null;swipeNeighborPage=null;swipeVisualCurrent=null;document.documentElement.classList.remove("is-swiping","is-settling","swipe-ready");document.documentElement.dataset.swipeDirection="idle";
 document.documentElement.style.removeProperty("--swipe-land-top");
 updateSwipeHUD(currentPage,0,0);
}
function prepareSwipeNeighbor(direction){
 const idx=primaryPageIndex(currentPage),next=idx+direction;
 if(idx<0||next<0||next>=PRIMARY_PAGES.length)return false;
 swipeNeighborPage=PRIMARY_PAGES[next].id;swipeNeighbor=primaryPageElement(swipeNeighborPage);
 if(!swipeNeighbor)return false;
 if(swipeNeighborPage==="home")renderHome();
 else if(swipeNeighborPage==="devices"){renderDevicesPage();loadSmartHome({silent:true}).catch(()=>{})}
 else if(swipeNeighborPage==="todos")loadTodos();
 else if(swipeNeighborPage==="buy"){currentView="active";renderLists()}
 swipeNeighbor.hidden=false;swipeNeighbor.classList.add("swipe-panel","swipe-neighbor");
 return true;
}
function positionSwipePanels(dx){
 const tabs=document.querySelector(".page-tabs"),headerBottom=(tabs?.getBoundingClientRect().bottom||document.querySelector("header")?.getBoundingClientRect().bottom||0)+(parseFloat(getComputedStyle(tabs||document.documentElement).marginBottom)||0);
 document.documentElement.style.setProperty("--swipe-page-top",Math.max(0,headerBottom)+"px");
 const {width}=swipeViewport(),idx=primaryPageIndex(currentPage),direction=dx<0?1:-1,current=primaryPageElement(currentPage),progress=Math.min(1,Math.abs(dx)/(width*SWIPE_COMMIT_RATIO));
 if(idx<0||!current)return;
 swipeVisualCurrent=current;updateSwipeHUD(currentPage,progress,direction);
 const atEdge=(idx===0&&direction<0)||(idx===PRIMARY_PAGES.length-1&&direction>0);
 if(atEdge){
  document.documentElement.classList.add("is-swiping");current.classList.add("swipe-panel");current.style.setProperty("--panel-x",(dx*SWIPE_EDGE_RESISTANCE)+"px");setMountainView(currentPage,0);return;
 }
 if(!swipeNeighbor||swipeNeighborPage!==PRIMARY_PAGES[idx+direction].id){
  if(swipeNeighbor&&swipeNeighborPage!==currentPage)swipeNeighbor.hidden=true;
  swipeNeighbor=null;swipeNeighborPage=null;if(!prepareSwipeNeighbor(direction))return;
 }
 document.documentElement.classList.add("is-swiping");
 current.classList.add("swipe-panel");current.style.setProperty("--panel-x",dx+"px");
 if(swipeNeighbor)swipeNeighbor.style.setProperty("--panel-x",(dx+direction*width)+"px");
 setMountainView(currentPage,dx);
}
function settleSwipe(commit,dx){
 const current=primaryPageElement(currentPage),{width}=swipeViewport(),direction=dx<0?1:-1,idx=primaryPageIndex(currentPage),targetPage=idx>=0&&idx+direction>=0&&idx+direction<PRIMARY_PAGES.length?PRIMARY_PAGES[idx+direction].id:null,canCommit=!!(commit&&swipeNeighbor&&swipeNeighborPage===targetPage);
 document.documentElement.classList.remove("is-swiping");document.documentElement.classList.add("is-settling");
 swipeVisualCurrent=current;[current,swipeNeighbor].filter(Boolean).forEach(el=>el.classList.add("swipe-animating"));
 if(canCommit){
  const target=swipeNeighborPage;currentPage=target;lastPrimaryPage=target;syncPageNavigation(target);updateSwipeHUD(target,1,direction);window.dispatchEvent(new CustomEvent("roggy-page",{detail:{page:target}}));
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(current)current.style.setProperty("--panel-x",(-direction*width)+"px");
   if(swipeNeighbor)swipeNeighbor.style.setProperty("--panel-x","0px");
   setMountainView(target,0);
  }));
  const landed=swipeNeighbor,finishCommittedSwipe=()=>{
   clearTimeout(swipeSettleTimer);swipeSettleTimer=null;
   if(swipeSettleCleanup){swipeSettleCleanup();swipeSettleCleanup=null}
   if(!landed||swipeNeighbor!==landed||swipeNeighborPage!==target)return;
   window.scrollTo(0,0);
   const tabs=document.querySelector(".page-tabs"),headerBottom=(tabs?.getBoundingClientRect().bottom||document.querySelector("header")?.getBoundingClientRect().bottom||0)+(parseFloat(getComputedStyle(tabs||document.documentElement).marginBottom)||0);
   document.documentElement.style.setProperty("--swipe-page-top",Math.max(0,headerBottom)+"px");
   document.querySelectorAll(".primary-page").forEach(el=>{el.hidden=el!==landed});
   [current,landed].filter(Boolean).forEach(el=>{el.classList.remove("swipe-panel","swipe-neighbor","swipe-animating");el.style.removeProperty("--panel-x")});
   swipeNeighbor=null;swipeNeighborPage=null;swipeVisualCurrent=null;document.documentElement.classList.remove("is-settling","is-swiping","swipe-ready");document.documentElement.style.removeProperty("--swipe-land-top");syncPageNavigation(target);updateSwipeHUD(target,0,0);setMountainView(target,0);
  };
  const onTransitionEnd=event=>{if(event.target===landed&&event.propertyName==="transform")finishCommittedSwipe()};
  landed?.addEventListener("transitionend",onTransitionEnd);
  swipeSettleCleanup=()=>landed?.removeEventListener("transitionend",onTransitionEnd);
  clearTimeout(swipeSettleTimer);swipeSettleTimer=setTimeout(finishCommittedSwipe,SWIPE_GLIDE_MS+120);
 }else{
  updateSwipeHUD(currentPage,0,0);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(current)current.style.setProperty("--panel-x","0px");if(swipeNeighbor)swipeNeighbor.style.setProperty("--panel-x",(direction*width)+"px");setMountainView(currentPage,0)}));
  clearTimeout(swipeSettleTimer);swipeSettleTimer=setTimeout(clearSwipeStyles,SWIPE_GLIDE_MS+80);
 }
}
function finishSwipe(){
 if(!swipeTracking)return;
 const dx=swipeLastX-swipeStartX,{width}=swipeViewport(),idx=primaryPageIndex(currentPage),direction=dx<0?1:-1,threshold=width*SWIPE_COMMIT_RATIO,fastIntent=Math.abs(swipeVelocityX)>.72&&Math.abs(dx)>width*SWIPE_FAST_DISTANCE_RATIO;
 swipeTracking=false;swipePointerId=null;
 if(swipeAxis==="x"){
  const atEdge=(idx===0&&direction<0)||(idx===PRIMARY_PAGES.length-1&&direction>0),commit=!atEdge&&(Math.abs(dx)>=threshold||fastIntent);
  settleSwipe(commit,dx);
 }else{clearSwipeStyles();setMountainView(currentPage,0)}
 swipeAxis=null;
}
function beginPrimarySwipe(x,y,target,pointerId=null){
 if(swipeBlockedTarget(target)||!isPrimaryPage(currentPage))return false;
 if(document.documentElement.classList.contains("is-settling")){
   clearSwipeStyles();
   document.querySelectorAll(".primary-page").forEach(el=>el.hidden=el!==primaryPageElement(currentPage));
   syncPageNavigation(currentPage);
 }
 clearSwipeStyles();swipeStartX=swipeLastX=x;swipeStartY=y;swipeStartTime=swipeLastTime=performance.now();swipeVelocityX=0;swipeTracking=true;swipeAxis=null;swipePointerId=pointerId;return true;
}
function movePrimarySwipe(x,y){
 if(!swipeTracking)return false;
 const dx=x-swipeStartX,dy=y-swipeStartY;
 if(!swipeAxis&&Math.hypot(dx,dy)>8)swipeAxis=Math.abs(dx)>Math.abs(dy)*1.12?"x":"y";
 if(swipeAxis!=="x")return false;
 const now=performance.now(),dt=Math.max(1,now-swipeLastTime);swipeVelocityX=(swipeVelocityX*.58)+(((x-swipeLastX)/dt)*.42);swipeLastTime=now;swipeLastX=x;positionSwipePanels(dx);return true;
}
document.addEventListener("touchstart",e=>{if(e.touches.length!==1)return;const t=e.touches[0];beginPrimarySwipe(t.clientX,t.clientY,e.target,"touch")},{passive:true});
document.addEventListener("touchmove",e=>{if(!swipeTracking||swipePointerId!=="touch"||e.touches.length!==1)return;const t=e.touches[0];if(movePrimarySwipe(t.clientX,t.clientY))e.preventDefault()},{passive:false});
document.addEventListener("touchend",()=>{if(swipeTracking&&swipePointerId==="touch")finishSwipe()},{passive:true});
document.addEventListener("touchcancel",()=>{if(swipeTracking&&swipePointerId==="touch"){swipeTracking=false;swipeAxis=null;swipePointerId=null;settleSwipe(false,0)}},{passive:true});
document.addEventListener("pointerdown",e=>{if(e.pointerType!=="mouse"||e.button!==0)return;beginPrimarySwipe(e.clientX,e.clientY,e.target,e.pointerId)},{passive:true});
document.addEventListener("pointermove",e=>{if(!swipeTracking||e.pointerType!=="mouse"||e.pointerId!==swipePointerId)return;if(movePrimarySwipe(e.clientX,e.clientY))e.preventDefault()},{passive:false});
document.addEventListener("pointerup",e=>{if(swipeTracking&&e.pointerType==="mouse"&&e.pointerId===swipePointerId)finishSwipe()},{passive:true});
document.addEventListener("pointercancel",e=>{if(swipeTracking&&e.pointerType==="mouse"&&e.pointerId===swipePointerId){swipeTracking=false;swipeAxis=null;swipePointerId=null;settleSwipe(false,0)}},{passive:true});
window.addEventListener("roggy-page",e=>setMountainView(e.detail.page,0));
ensureSwipeHUD();syncPageNavigation(currentPage);setMountainView(currentPage,0);
panoramaElement()?.addEventListener("load",()=>setMountainView(currentPage,0));
function refreshSwipeGeometry(){if(swipeTracking&&swipeAxis==="x")positionSwipePanels(swipeLastX-swipeStartX);else setMountainView(currentPage,0)}
window.addEventListener("resize",refreshSwipeGeometry);window.visualViewport?.addEventListener("resize",refreshSwipeGeometry);
let mountainScrollRAF=0;
window.addEventListener("scroll",()=>{mountainScrollY=window.scrollY||document.documentElement.scrollTop||0;if(mountainScrollRAF)return;mountainScrollRAF=requestAnimationFrame(()=>{mountainScrollRAF=0;if(!swipeTracking)setMountainView(currentPage,0)})},{passive:true});
