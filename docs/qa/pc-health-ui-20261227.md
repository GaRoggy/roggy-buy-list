# PC Health UI — 2026-12-27 (staged, unpublished)

Base main 77550713d502f43b8aa2d7fd80b5cc7cc6db9b40. Existing Network and Tasks candidates remain separate. Reconcile overlapping index and service-worker asset tags/cache version on integration; no merge or Pages deployment until authenticated full-app/PWA read-only QA.

Ten independent verified benefits: (1) missing/invalid metrics not false zeros (real zero retained); (2) stale snapshot not current metrics/processes; (3) heavy-work permission unknown if policy missing or stale; (4) auth distinct from bridge outage; (5) manual refresh shows pending and last check, deduplicates; (6) selected metric latest/min/max and valid/missing evidence; (7) recent exact sample table and usable fallback when Chart constructor fails; (8) isolated valid samples visible rather than invisible line gaps; (9) unhealthy/unknown service distinct from merely running; (10) event history unavailable distinct from true empty, truncated count honest. Supporting 44px controls, 16px metric picker, wrapping and no overflow.

Actual managed Chromium at 1363 and 390 CSS px: 34/34 checks each, 19 synthetic GET calls, real Chart.js 4.4.7, no app-origin console errors, browser extension metadata only. No physical iPhone, owner data, network permission change, remote stop, real POST or backend change. Exact four blobs verified remotely before this QA documentation commit. Fixture's date is deliberately fixed synthetic data, not a current PC report.

Chart UMD source jsDelivr chart.js@4.4.7/dist/chart.umd.min.js, SHA256 206b6e8bb00fc7bba2c7ee80ca41db3e9e05ba7be0aa35abeba9cfd5357f5d0e. Reproduction: extract actual Home PC Health and PC Health section from candidate index, unhide section in temporary fixture, include production styles.css and pc-health.css, load Chart then fixture bridge then pc-health.js and verify.js as modules. Put fixture in isolated local preview only; no real auth. Screen width 390 via iframe, desktop 1363. Fixture code below.

### fixture.js

```js
// Synthetic bridge only. No real endpoints, account data, POST or credentials.
window.ROGGY_AI_CONFIG={bridgeUrl:"https://pc-health-fixture.invalid"};
let scenario="baseline";window.qa={change:s=>scenario=s,calls:[],get scenario(){return scenario}};
window.roggyGetSession=async()=>({data:{session:scenario==="signin"?null:{access_token:"SYNTHETIC-NOT-A-CREDENTIAL"}}});
const date=new Date(2026,11,27,9,0).toISOString(), stamp=offset=>new Date(Date.parse(date)+offset*1000).toISOString();
const current=()=>({status:"healthy",timestamp:date,uptimeSeconds:null,bootTime:null,heavyWork:{allowed:true},cpu:{percent:0},memory:{usedGb:12,totalGb:32,percent:37.5,commitUsedGb:null,commitLimitGb:64,commitPercent:null},gpu:{percent:null,temperatureC:null,vramUsedGb:0,vramTotalGb:16,vramPercent:0},disk:{activePercent:101,readMbps:0,writeMbps:null},network:{status:"online",latencyMs:0,packetLossPercent:null},importantProcesses:[{name:"Example service",running:true,ramGb:0,cpuPercent:null},{name:"Secondary service",running:false}],services:[{name:"Example service",state:"running",health:"unhealthy"},{name:"Secondary service",state:"running"}]});
window.fetch=async(url,options)=>{const path=new URL(url).pathname;if(options?.method!=="GET"||!["/pc-health","/pc-health/history","/pc-health/events"].includes(path)||new URL(url).origin!=="https://pc-health-fixture.invalid")throw Error("fixture refuses every non-synthetic read");
 window.qa.calls.push({path,scenario});const s=scenario;await new Promise(r=>setTimeout(r,80));
 if(s==="offline" || (s==="partial"&&path!=="/pc-health"))return new Response(JSON.stringify({error:"PC_HEALTH_UNAVAILABLE"}),{status:503});
 let data;if(path==="/pc-health"){data=current();if(s==="stale")data.stale=true;if(s==="policy")data.heavyWork={};}
 if(path==="/pc-health/history")data={samples:[{timestamp:stamp(14),cpuPercent:42,ramPercent:36},{timestamp:stamp(0),cpuPercent:0},{timestamp:stamp(7),cpuPercent:null},{timestamp:stamp(21),cpuPercent:110}],sampleIntervalSeconds:7};
 if(path==="/pc-health/events")data=s==="empty"?{events:[],count:0}:{events:[{timestamp:date,title:"Synthetic example",explanation:"Event evidence",severity:"warning"}],count:6};
 return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json"}});
};

```

### verify.js

```js
const by=id=>document.getElementById(id), txt=id=>by(id).textContent, metric=name=>Array.from(by("pcHealthMetrics").children).find(e=>e.querySelector("span").textContent===name);
const result=[], assert=(name,value)=>{result.push([name,!!value]);if(!value) console.error("QA failed:",name);};
const tick=()=>new Promise(r=>setTimeout(r,20));async function until(fn){for(let i=0;i<150;i++){if(fn())return;await tick()}throw Error("Timed out");}
async function refresh(s){window.qa.change(s); const button=by("pcHealthRefresh");await until(()=>!button.disabled);button.click();assert("refresh pending "+s,button.disabled);await until(()=>!button.disabled);}
try {
 await until(()=>typeof window.renderPcHealthPage==="function");window.renderPcHealthPage();window.renderPcHealthPage();await until(()=>!by("pcHealthRefresh").disabled&&txt("pcHealthChecked").startsWith("Last checked"));
 assert("actual chart 4.4.7",window.Chart?.version==="4.4.7"&&!!Chart.getChart(by("pcHealthChart")));
 assert("duplicate page entry is singleton",qa.calls.filter(c=>c.path==="/pc-health/history").length===1);
 assert("real zero CPU preserved",metric("CPU").querySelector("b").textContent==="0%");
 assert("missing GPU not zero",metric("GPU").querySelector("b").textContent==="Unavailable");
 assert("missing commit not zero",metric("Commit").querySelector("b").textContent==="Unavailable");
 assert("invalid disk percentage not plotted as valid",metric("Disk").querySelector("b").textContent==="Unavailable");
 assert("missing uptime not zero",txt("pcHealthStatusCard").includes("Unavailable"));
 assert("source service reports unhealthy despite process running",txt("pcHealthProcesses").includes("Service unhealthy"));
 assert("unverified running service distinct from healthy",txt("pcHealthProcesses").includes("health unverified"));
 assert("truncated event count",txt("pcHealthEventCount")==="1 of 6");
 assert("actual history selected metric coverage",txt("pcHealthChartNote").includes("2 valid of 4")&&txt("pcHealthTrendSummary").includes("Latest 42%")&&txt("pcHealthTrendSummary").includes("Low 0%"));
 const chart=Chart.getChart(by("pcHealthChart"));assert("chart gap, zero, valid value, invalid gap",JSON.stringify(chart.data.datasets[0].data)==="[0,null,42,null]");
 assert("isolated zero and nonzero samples individually visible",chart.data.datasets[0].pointRadius({dataIndex:0})===3&&chart.data.datasets[0].pointRadius({dataIndex:2})===3);
 by("pcHealthSampleTable").querySelector("summary").click();assert("sample table reachable",by("pcHealthSampleTable").open&&txt("pcHealthSampleTable").includes("Missing / invalid")&&txt("pcHealthSampleTable").includes("0%"));
 const select=by("pcHealthMetricSelect");select.value="vramPercent";select.dispatchEvent(new Event("change"));assert("empty metric not empty history",txt("pcHealthChartEmpty").includes("No valid VRAM readings")&&!by("pcHealthChartEmpty").hidden&&txt("pcHealthTrendSummary")==="");
 select.value="cpuPercent";select.dispatchEvent(new Event("change"));
 const saved=window.Chart;window.Chart=class {constructor(){throw Error("test renderer failure")}};select.dispatchEvent(new Event("change"));assert("renderer recovery retains values",!by("pcHealthChartEmpty").hidden&&txt("pcHealthChartEmpty").includes("sample table")&&txt("pcHealthSampleTable").includes("42%"));window.Chart=saved;select.dispatchEvent(new Event("change"));assert("renderer recovered",!!Chart.getChart(by("pcHealthChart")));
 await refresh("stale");assert("stale metrics not presented as current",metric("CPU").querySelector("b").textContent==="Unavailable"&&txt("pcHealthStatusCard").includes("not verified")&&txt("pcHealthProcesses").includes("unavailable"));
 assert("stale heavy permission not shown allowed",by("pcHealthHeavyWork").dataset.state==="unavailable");
 await refresh("policy");assert("missing policy is unknown",by("pcHealthHeavyWork").dataset.state==="unavailable"&&txt("pcHealthHeavyWork").includes("not verified"));
 await refresh("partial");assert("partial outage preserves current",metric("CPU").querySelector("b").textContent==="0%"&&txt("pcHealthChartEmpty").includes("unavailable")&&txt("pcHealthEvents").includes("unavailable")&&txt("pcHealthEventCount")==="Unavailable");
 await refresh("offline");assert("bridge outage distinct from sign-in",txt("homePcHealthMessage")==="PC health unavailable"&&txt("pcHealthStatusCard").includes("Try refreshing"));
 await refresh("signin");assert("sign in distinct",txt("homePcHealthMessage").includes("Sign in")&&txt("pcHealthStatusCard").includes("Sign in"));
 await refresh("empty");assert("true empty events distinct",txt("pcHealthEvents").includes("No notable")&&txt("pcHealthEventCount")==="0");
 assert("manual refresh recovers",metric("Memory").querySelector("b").textContent==="12 / 32 GB"&&txt("pcHealthChecked").startsWith("Last checked")&&!by("pcHealthRefresh").disabled);
 assert("touch targets ≥44px",by("pcHealthRefresh").getBoundingClientRect().height>=44&&by("pcHealthMetricSelect").getBoundingClientRect().height>=44);
 assert("no horizontal overflow",document.documentElement.scrollWidth<=window.innerWidth+1);
 assert("only synthetic GET routes",qa.calls.every(c=>["/pc-health","/pc-health/history","/pc-health/events"].includes(c.path)));
 by("qaStatus").textContent=JSON.stringify({width:innerWidth,passed:result.filter(x=>x[1]).length,total:result.length,failed:result.filter(x=>!x[1]).map(x=>x[0]),calls:qa.calls.length,chart:window.Chart.version});
} catch(e){by("qaStatus").textContent=JSON.stringify({error:String(e),results:result});}

```
