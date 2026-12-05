"use client";

import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import { AppShell, LIVE_MODE_STORAGE_KEY, Metric, Progress, TOKENS, TokenMark, WalletContext, setStoredValue, useStoredValue } from "../components/Polaris";

type LiveLaunch = {
  address: string;
  curveAddress: string;
  creatorAddress: string;
  protocolVersion: number;
  configId: string;
  status: string;
  createdBlock: string;
  createdTxHash: string;
  canonicalPool: string | null;
};

type LiveLaunchResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  items?: LiveLaunch[];
  nextCursor?: string | null;
  executionNote?: string;
};

export default function LaunchesPage() {
  return <AppShell><LaunchesContent/></AppShell>;
}

function LaunchesContent() {
  const wallet=useContext(WalletContext);
  const [tab,setTab]=useState("New");
  const [view,setView]=useState("table");
  const [query,setQuery]=useState("");
  const [filters,setFilters]=useState(false);
  const selectedMode=useStoredValue(LIVE_MODE_STORAGE_KEY,"live");
  const isLive=Boolean(wallet.address)||selectedMode==="live";
  const source=isLive?"LIVE":"DEMO";
  const [liveTab,setLiveTab]=useState("All");
  const [liveItems,setLiveItems]=useState<LiveLaunch[]>([]);
  const [liveState,setLiveState]=useState<"idle"|"loading"|"ready"|"blocked">("idle");
  const [liveError,setLiveError]=useState("");
  const [executionNote,setExecutionNote]=useState("");
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const [requestedCursor,setRequestedCursor]=useState<string|null>(null);
  const [reloadKey,setReloadKey]=useState(0);
  const filtered=TOKENS.filter(t=>`${t.name}${t.symbol}${t.address}`.toLowerCase().includes(query.toLowerCase()));
  const filteredLive=liveItems.filter((launch)=>{
    const text=`${launch.address} ${launch.curveAddress} ${launch.creatorAddress} ${launch.configId}`.toLowerCase();
    if(!text.includes(query.toLowerCase()))return false;
    if(liveTab==="Active (indexed)")return launch.status==="ACTIVE";
    if(liveTab==="Ready to migrate")return launch.status==="MIGRATION_READY";
    if(liveTab==="Migrated")return launch.status==="MIGRATED";
    return true;
  });
  useEffect(()=>{
    if(source!=="LIVE")return;
    const controller=new AbortController();
    async function load(){
      setLiveState("loading");
      setLiveError("");
      try{
        const url=new URL("/api/live/launches",window.location.origin);
        if(requestedCursor)url.searchParams.set("cursor",requestedCursor);
        const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
        const data=await response.json() as LiveLaunchResponse;
        if(!response.ok||data.status!=="ready")throw new Error(data.reason||data.error||"Live launch index read failed.");
        const incoming=data.items||[];
        setLiveItems(current=>{
          const merged=requestedCursor?[...current,...incoming]:incoming;
          return Array.from(new Map(merged.map(item=>[item.address.toLowerCase(),item])).values());
        });
        setNextCursor(data.nextCursor||null);
        setExecutionNote(data.executionNote||"");
        setLiveState("ready");
      }catch(error){
        if(controller.signal.aborted)return;
        setLiveError(error instanceof Error?error.message:"Live launch index read failed.");
        setLiveState("blocked");
      }
    }
    void load();
    return()=>controller.abort();
  },[source,requestedCursor,reloadKey]);
  function chooseSource(next:"DEMO"|"LIVE"){
    if(wallet.address&&next==="DEMO")return;
    setStoredValue(LIVE_MODE_STORAGE_KEY,next==="LIVE"?"live":"visitor");
    if(next==="LIVE"){
      setLiveItems([]);
      setNextCursor(null);
      setRequestedCursor(null);
      setLiveState("loading");
    }
  }
  const liveTabs=["All","Active (indexed)","Ready to migrate","Migrated"];
  return <div className="page discover-page">
      <div className="live-tools">
        <span>Data source</span>
        <button className={source==="DEMO"?"active-view":""} onClick={()=>chooseSource("DEMO")} disabled={Boolean(wallet.address)}>DEMO samples</button>
        <button className={source==="LIVE"?"active-view":""} onClick={()=>chooseSource("LIVE")}>LIVE GIWA Sepolia</button>
        {source==="LIVE"&&<button onClick={()=>{setLiveItems([]);setRequestedCursor(null);setNextCursor(null);setReloadKey(key=>key+1)}}>Refresh live index</button>}
        <span>{source==="DEMO"?"Illustrative sample records; not on-chain launches.":"Live mode never falls back to sample records."}</span>
      </div>
      {source==="DEMO" ? <>
        <section className="featured">
          <div className="section-heading"><div><span className="eyebrow">DEMO FEATURED</span><h1>Discover launches</h1></div><div className="carousel-controls"><button aria-label="Previous featured">‹</button><button aria-label="Next featured">›</button></div></div>
          <div className="featured-track">
            {TOKENS.slice(0,5).map(t=><Link className="featured-card" href={`/launch/91342/${t.address}`} key={t.address}><TokenMark token={t}/><span><b>{t.name}</b><small>{t.symbol} · {t.phase}</small></span><em>{t.change}</em></Link>)}
          </div>
        </section>
        <section className="market-summary">
          <Metric label="Launches indexed" value="12"/><Metric label="24h volume" value="356.4 WETH" note="Sample universe"/><Metric label="Largest market cap" value="112 WETH"/><Metric label="Near graduation" value="4"/>
        </section>
      </> : <section className={`live-status ${liveState==="blocked"?"blocked":liveState==="ready"?"ready":""}`}>
        <b>LIVE GIWA Sepolia · chain 91342</b>
        <p>{liveState==="loading"?"Reading indexed V4 launch records…":liveState==="blocked"?liveError:`${filteredLive.length} indexed V4 launches match this view.`}</p>
        {executionNote&&<small>{executionNote}</small>}
        <small>Live index records do not supply canonical price or volume metrics. Token details authenticate the curve before showing trade controls.</small>
      </section>}
      <section className="feed">
        <div className="feed-toolbar">
          <div className="tabs">{(source==="DEMO"?["New","Trending","Near graduation","Graduated"]:liveTabs).map(x=><button className={(source==="DEMO"?tab:liveTab)===x?"active":""} onClick={()=>source==="DEMO"?setTab(x):setLiveTab(x)} key={x}>{x}</button>)}</div>
          <div className="toolbar-actions"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, symbol or address"/>{source==="DEMO"&&<button onClick={()=>setFilters(!filters)}>Filters</button>}<button className={view==="table"?"active-view":""} onClick={()=>setView("table")} aria-label="Table view">≡</button><button className={view==="grid"?"active-view":""} onClick={()=>setView("grid")} aria-label="Grid view">▦</button></div>
        </div>
        {filters&&source==="DEMO"&&<div className="filter-panel"><button>Phase: All</button><button>Quote: WETH</button><button>Progress: 0–100%</button><button onClick={()=>setFilters(false)}>Reset filters</button></div>}
        {source==="LIVE"&&liveState==="blocked"?<div className="live-status blocked">Live records are unavailable; no demo records are being displayed.</div>:source==="LIVE"&&liveState==="loading"?<div className="live-status">Loading launch records from the GIWA SDK index…</div>:source==="LIVE"&&filteredLive.length===0?<div className="live-status">No indexed V4 launches match this filter.</div>:source==="DEMO"&&view==="table"?<div className="table-wrap"><table><thead><tr><th>#</th><th>Token</th><th>Price</th><th>24h</th><th>Market cap</th><th>Volume</th><th>Holders</th><th>Age</th><th>Graduation</th></tr></thead><tbody>{filtered.map((t,i)=><tr key={t.address}><td>{i+1}</td><td><Link className="token-cell" href={`/launch/91342/${t.address}`}><TokenMark token={t}/><span><b>{t.name}</b><small>{t.symbol}</small></span></Link></td><td>{t.price} WETH</td><td className={t.change.startsWith("-")?"negative":"positive"}>{t.change}</td><td>{t.cap}</td><td>{t.volume}</td><td>{[184,96,241,67,153,112,328,121,205,88,174,286][i]}</td><td>{t.age}</td><td><span>{t.phase}</span><Progress value={t.progress}/></td></tr>)}</tbody></table></div>:source==="DEMO"?<div className="token-grid">{filtered.map(t=><Link className="token-card" href={`/launch/91342/${t.address}`} key={t.address}><TokenMark token={t}/><span className="phase">{t.phase}</span><h3>{t.name}</h3><small>{t.symbol}</small><div className="card-metrics"><span>Market cap<b>{t.cap}</b></span><span>24h<b className={t.change.startsWith("-")?"negative":"positive"}>{t.change}</b></span></div><Progress value={t.progress}/></Link>)}</div>:view==="table"?<div className="table-wrap"><table><thead><tr><th>#</th><th>Token address</th><th>Curve</th><th>Creator</th><th>Config</th><th>Protocol</th><th>Indexed status</th><th>Created block</th></tr></thead><tbody>{filteredLive.map((launch,i)=><tr key={launch.address}><td>{i+1}</td><td><Link className="token-cell" href={`/launch/91342/${launch.address}`}><span><b>{launch.address.slice(0,10)}…{launch.address.slice(-6)}</b><small>GIWA Sepolia</small></span></Link></td><td>{launch.curveAddress.slice(0,10)}…{launch.curveAddress.slice(-6)}</td><td>{launch.creatorAddress.slice(0,10)}…{launch.creatorAddress.slice(-6)}</td><td>#{launch.configId}</td><td>V{launch.protocolVersion}</td><td>{launch.status}</td><td>{launch.createdBlock}</td></tr>)}</tbody></table></div>:<div className="token-grid">{filteredLive.map((launch)=><Link className="token-card" href={`/launch/91342/${launch.address}`} key={launch.address}><span className="phase">{launch.status}</span><h3>{launch.address.slice(0,12)}…{launch.address.slice(-6)}</h3><small>V{launch.protocolVersion} · Config #{launch.configId}</small><div className="card-metrics"><span>Curve<b>{launch.curveAddress.slice(0,10)}…</b></span><span>Created block<b>{launch.createdBlock}</b></span></div></Link>)}</div>}
        <div className="feed-footer"><span>{source==="DEMO"?`Showing ${filtered.length} of 12 · Demo sample universe`:`Showing ${filteredLive.length} indexed V4 records`}</span>{source==="LIVE"&&nextCursor&&liveState==="ready"&&<button onClick={()=>setRequestedCursor(nextCursor)}>Load more</button>}</div>
      </section>
    </div>
}
