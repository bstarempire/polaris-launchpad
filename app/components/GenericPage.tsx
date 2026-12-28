"use client";

import Link from "next/link";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { recoverMessageAddress } from "viem";
import { AppShell, LIVE_MODE_STORAGE_KEY, Metric, TOKENS, TokenMark, Progress, WalletContext, WETH_ADDRESS, setStoredValue, useStoredValue } from "./Polaris";
import DeploymentSetup from "./DeploymentSetup";
import { useCreateDraft } from "./CreateFlow";
import { createGiwaPublicClient, GIWA_CHAIN_ID } from "../../lib/live/giwa";

const operatorTabChangeEvent = "polaris-operator-tab-change";

function subscribeToOperatorTab(onChange: () => void) {
 window.addEventListener("popstate",onChange);
 window.addEventListener(operatorTabChangeEvent,onChange);
 return ()=>{window.removeEventListener("popstate",onChange);window.removeEventListener(operatorTabChangeEvent,onChange)};
}

function getOperatorTabSnapshot() {
 return new URLSearchParams(window.location.search).get("tab");
}

function getServerOperatorTabSnapshot() {
 return null;
}

export function Records({title,rows}:{title:string,rows:string[][]}){return <div className="record-table"><h3>{title}</h3>{rows.map((r,i)=><div className="record-row" key={i}>{r.map((c,j)=><span key={j}>{j===0?<b>{c}</b>:c}</span>)}</div>)}</div>}

export default function GenericPage({title,subtitle,kind="default"}:{title:string,subtitle:string,kind?:string}) {
 return <AppShell><GenericPageContent title={title} subtitle={subtitle} kind={kind}/></AppShell>;
}

function GenericPageContent({title,subtitle,kind="default"}:{title:string,subtitle:string,kind?:string}) {
 const [tab,setTab]=useState("Overview");
 const mode=useStoredValue(LIVE_MODE_STORAGE_KEY,"live");
 const wallet=useContext(WalletContext);
 const liveMode=Boolean(wallet.address)||mode==="live";
 const operatorTab=useSyncExternalStore(subscribeToOperatorTab,getOperatorTabSnapshot,getServerOperatorTabSnapshot);
 const activeTab=kind==="operator"?operatorTab??tab:tab;
 /* Only Operator has real tab content; empty tabs are not rendered. */
 const tabs=kind==="operator"?["Overview","Launches","Configs / fees","Capabilities","Data health","Reconciliation","Branding","Storage","Graduation","Reports","Deployment"]:[];
 function selectTab(next:string){setTab(next);if(kind==="operator"){window.history.replaceState({}, "", `/operator?tab=${encodeURIComponent(next)}`);window.dispatchEvent(new Event(operatorTabChangeEvent))}}
 return <div className="page work-page"><div className="work-head"><div><span className="eyebrow">{kind==="operator"?"OPERATOR SETUP":liveMode?"LIVE · GIWA SEPOLIA":"DEMO · POLARIS"}</span><h1>{title}</h1><p>{subtitle}</p></div>{kind==="operator"&&<span className="role-badge">Preview is not authority</span>}</div>
 {tabs.length>0&&<div className="work-tabs">{tabs.map(t=><button key={t} className={activeTab===t?"active":""} onClick={()=>selectTab(t)}>{t}</button>)}</div>}
 {kind==="rewards"?<Rewards/>:kind==="terminal"?(liveMode?<LiveTerminal/>:<Terminal/>):kind==="account"?(liveMode?<LiveAccount/>:<Account/>):kind==="creator"?(liveMode?<LiveCreator/>:<Creator/>):kind==="vest"?(liveMode?<LiveCapabilityState title="Token releases" message="No verified GIWA Sepolia release index is integrated yet. Preview schedules are hidden in Live mode."/>:<Vest/>):kind==="operator"?<Operator tab={activeTab} liveMode={liveMode}/>:kind==="create"?<Create/>:liveMode?<LiveCapabilityState title={title} message={`No verified GIWA Sepolia data source is integrated for ${title.toLowerCase()}. Preview records are hidden in Live mode.`}/>:<DefaultContent kind={kind}/>}
 </div>
}

function DemoNotice({text}:{text:string}){return <div className="live-status demo"><b>DEMO SAMPLE</b><p>{text}</p></div>}

function Rewards(){
 return <div className="live-status"><b>No rewards program</b><p>Polaris has no approved points, referral or rewards program on GIWA Sepolia. No points, APR or reward estimate is shown here, in Live or Demo mode.</p><p>When a program is approved, this page will read it from a verified on-chain or indexed source.</p></div>;
}

function Terminal(){
 const columns=[{label:"New",phase:"Active curve"},{label:"Near graduation",phase:"Near graduation"},{label:"Graduated",phase:"Graduated"}];
 return <><DemoNotice text="The launches below are illustrative samples for layout. No real curve, price or reserve is shown."/>
 <div className="terminal-grid">{columns.map(column=>{
   const matching=TOKENS.filter(token=>token.phase===column.phase).slice(0,5);
   return <section key={column.label}><div className="column-head"><h2>{column.label}</h2><span>{matching.length}</span></div>{matching.map(t=><Link className="terminal-card" href={`/launch/91342/${t.address}`} key={t.address}><TokenMark token={t}/><div><b>{t.name}</b><small>{t.symbol} · {t.phase}</small><Progress value={t.progress}/></div><em>{t.progress}%</em></Link>)}</section>;
 })}</div></>;
}

function Account(){return <>
 <DemoNotice text="Portfolio figures below are illustrative samples for layout. Connect a wallet in Live mode to read real GIWA balances."/>
 <div className="metric-grid"><Metric label="Valuation" value="68.42 WETH" note="Sample value"/><Metric label="Claimable fees" value="1.84 WETH" note="Sample value"/><Metric label="Pending operations" value="1" note="Sample value"/><Metric label="Locked releases" value="12.5 TIDE" note="Sample value"/></div>
 <Records title="Sample holdings" rows={TOKENS.slice(0,4).map(t=>[t.name,`${[42,18,125,9][TOKENS.indexOf(t)]} ${t.symbol}`,t.phase])}/>
 </>}
function Creator(){return <>
 <DemoNotice text="Creator figures below are illustrative samples for layout. Live mode filters indexed launches by your connected address."/>
 <div className="metric-grid"><Metric label="Active launches" value="2" note="Sample value"/><Metric label="Received fees" value="3.18 WETH" note="Sample value"/><Metric label="Pending migration" value="1" note="Sample value"/><Metric label="Drafts" value="1" note="Sample value"/></div>
 <Records title="Sample launches" rows={TOKENS.slice(0,3).map(t=>[t.name,t.phase,`${t.progress}% reserve`])}/>
 </>}
function Vest(){return <>
 <DemoNotice text="Release figures below are illustrative samples for layout. No verified GIWA release index is integrated yet."/>
 <div className="metric-grid"><Metric label="Receivable" value="38.50 WETH" note="Sample value"/><Metric label="Claimable now" value="3.25 WETH" note="Sample value"/><Metric label="Next unlock" value="Dec 18" note="Sample date"/><Metric label="Completed" value="1 lock" note="Sample value"/></div>
 <Records title="Sample release schedules" rows={[["TIDE · Team vesting","Claimable","12,500 remaining"],["AUR · Treasury lock","Cliff in 8 days","18,000 remaining"],["ECHO · Founder lock","Complete","0 remaining"]]}/>
 </>}

type IndexedLaunch = {
 address:string;
 curveAddress:string;
 creatorAddress:string;
 configId:string;
 protocolVersion:number;
 status:string;
 createdBlock:string;
};

function useIndexedLaunches(){
 const [state,setState]=useState<"loading"|"ready"|"blocked">("loading");
 const [launches,setLaunches]=useState<IndexedLaunch[]>([]);
 const [error,setError]=useState("");
 const [reloadKey,setReloadKey]=useState(0);
 useEffect(()=>{
   const controller=new AbortController();
   setState("loading");
   setError("");
   fetch("/api/live/launches",{cache:"no-store",signal:controller.signal})
     .then(async response=>{
       const result=await response.json() as {status:string;items?:IndexedLaunch[];reason?:string;error?:string};
       if(!response.ok||result.status!=="ready")throw new Error(result.reason||result.error||"GIWA launch index is unavailable.");
       setLaunches(result.items||[]);
       setState("ready");
     })
     .catch(cause=>{
       if(controller.signal.aborted)return;
       setError(cause instanceof Error?cause.message:"GIWA launch index is unavailable.");
       setState("blocked");
     });
   return()=>controller.abort();
 },[reloadKey]);
 return {state,launches,error,reload:()=>setReloadKey(key=>key+1)};
}

function LiveCapabilityState({title,message,onRetry}:{title:string,message:string,onRetry?:()=>void}){
 return <div className="live-status blocked"><h3>{title}</h3><p>{message}</p>{onRetry&&<button className="secondary-button" onClick={onRetry}>Try again</button>}</div>;
}

function LiveTerminal(){
 const {state,launches,error,reload}=useIndexedLaunches();
 if(state==="loading")return <div className="live-status">Loading indexed GIWA Sepolia launches…</div>;
 if(state==="blocked")return <LiveCapabilityState title="Live launch index unavailable" message={`${error} No sample launches are shown in Live mode.`} onRetry={reload}/>;
 const groups=[
   {label:"Active",status:"ACTIVE"},
   {label:"Near graduation",status:"MIGRATION_READY"},
   {label:"Graduated",status:"MIGRATED"},
 ];
 return <div className="terminal-grid">{groups.map(group=>{
   const matching=launches.filter(launch=>launch.status===group.status);
   return <section key={group.label}><div className="column-head"><h2>{group.label}</h2><span>{matching.length}</span></div>{matching.length?matching.map(launch=><Link className="terminal-card" href={`/launch/91342/${launch.address}`} key={launch.address}><div><b>{launch.address.slice(0,10)}…{launch.address.slice(-6)}</b><small>Config #{launch.configId} · V{launch.protocolVersion}</small></div><em>{launch.status}</em></Link>):<p className="live-status">No indexed launches in this state.</p>}</section>;
 })}</div>;
}

function LiveCreator(){
 const wallet=useContext(WalletContext);
 const {state,launches,error,reload}=useIndexedLaunches();
 if(!wallet.address)return <LiveCapabilityState title="Connect wallet to view your launches" message="Creator launches are filtered by the connected GIWA Sepolia address; preview identities are unavailable in Live mode."/>;
 if(state==="loading")return <div className="live-status">Loading indexed launches for {wallet.address.slice(0,8)}…</div>;
 if(state==="blocked")return <LiveCapabilityState title="Live creator data unavailable" message={`${error} No sample launches are shown in Live mode.`} onRetry={reload}/>;
 const owned=launches.filter(launch=>launch.creatorAddress.toLowerCase()===wallet.address.toLowerCase());
 return <><div className="metric-grid"><Metric label="Indexed launches" value={String(owned.length)} note="Current GIWA index page"/><Metric label="Wallet" value={`${wallet.address.slice(0,8)}…${wallet.address.slice(-6)}`}/></div>{owned.length?<Records title="My indexed launches" rows={owned.map(launch=>[launch.address,`Config #${launch.configId}`,launch.status])}/>:<LiveCapabilityState title="No indexed launches found" message="No V4 launch in the current index page is associated with this connected address."/>}</>;
}

function LiveAccount(){
 const wallet=useContext(WalletContext);
 if(!wallet.address)return <LiveCapabilityState title="Connect wallet to view your portfolio" message="Live balances are read from GIWA Sepolia. Fictional holder balances are only available in Preview mode."/>;
 return <><div className="metric-grid"><Metric label="Wallet" value={`${wallet.address.slice(0,8)}…${wallet.address.slice(-6)}`}/><Metric label="Native balance" value={wallet.ethBalance?`${wallet.ethBalance} ETH`:"Unavailable"}/><Metric label="Wrapped balance" value={wallet.wethBalance?`${wallet.wethBalance} WETH`:"Unavailable"}/><Metric label="Network" value={wallet.chainId===91342?"GIWA Sepolia":"Wrong network"}/></div><LiveCapabilityState title="Additional portfolio data" message="Token holdings, positions, fees, and releases are shown only when their GIWA on-chain index/read sources are available."/></>;
}
function Create() {
 const [{step,name},updateDraft]=useCreateDraft();
 const wallet=useContext(WalletContext);
 const [symbol,setSymbol]=useState("AUR");
 const [description,setDescription]=useState("A treasury launch for the Aurora foundation.");
 const [metadataURI,setMetadataURI]=useState("");
 const [configStatus,setConfigStatus]=useState<{status:string;configId?:string;error?:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [created,setCreated]=useState<{token:string;transactionHash:string}|null>(null);

 useEffect(()=>{
   fetch("/api/operator/graduation/register",{cache:"no-store"})
     .then(async response=>{
       const result=await response.json();
       if(!response.ok)throw new Error(result.error||"Could not verify the registered Standard Config.");
       setConfigStatus(result);
     })
     .catch(cause=>setConfigStatus({status:"blocked",error:cause instanceof Error?cause.message:"Could not verify the registered Standard Config."}));
 },[]);

 async function createOnChain(){
   setBusy(true);setError("");setCreated(null);
   let submittedHash="";
   try{
     const provider=wallet.provider||window.ethereum;
     if(!provider||!wallet.address)throw new Error("Connect a wallet before creating a live launch.");
     const accounts=await provider.request({method:"eth_accounts"}) as string[];
     if(!accounts?.[0]||accounts[0].toLowerCase()!==wallet.address.toLowerCase())throw new Error("The connected wallet changed. Reconnect and try again.");
     const chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
     if(chain!==GIWA_CHAIN_ID)throw new Error("Switch the connected wallet to GIWA Sepolia (91342).");

     let resolvedMetadataURI=metadataURI.trim();
     if(!resolvedMetadataURI){
       const metadataResponse=await fetch("/api/storage/cloudinary/metadata",{
         method:"POST",
         headers:{"Content-Type":"application/json"},
         body:JSON.stringify({metadata:{name,symbol,description}}),
       });
       const metadata=await metadataResponse.json();
       if(!metadataResponse.ok||typeof metadata.secureUrl!=="string")throw new Error(metadata.reason||metadata.error||"Provide a public metadata URI or configure Cloudinary metadata storage.");
       resolvedMetadataURI=metadata.secureUrl;
       setMetadataURI(resolvedMetadataURI);
     }

     const preparedResponse=await fetch("/api/live/create",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({action:"prepare",address:wallet.address,name,symbol,metadataURI:resolvedMetadataURI}),
     });
     const prepared=await preparedResponse.json();
     if(!preparedResponse.ok||prepared.status!=="ready")throw new Error(prepared.error||"Could not prepare the live launch.");

     const transactionHash=await provider.request({
       method:"eth_sendTransaction",
       params:[{from:wallet.address,to:prepared.transaction.to,data:prepared.transaction.data,value:`0x${BigInt(prepared.transaction.value).toString(16)}`}],
     });
     if(typeof transactionHash!=="string"||!/^0x[0-9a-fA-F]{64}$/.test(transactionHash))throw new Error("Wallet did not return a valid transaction hash.");
     submittedHash=transactionHash;

     const client=createGiwaPublicClient();
     const rpcChainId=await client.getChainId();
     if(rpcChainId!==GIWA_CHAIN_ID)throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${rpcChainId}.`);
     const confirmationResponse=await fetch("/api/live/create",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({
         action:"confirm",
         address:wallet.address,
         name,
         symbol,
         metadataURI:resolvedMetadataURI,
         configId:prepared.configId,
         configHash:prepared.configHash,
         transactionHash,
       }),
     });
     const confirmation=await confirmationResponse.json();
     if(!confirmationResponse.ok||confirmation.status!=="ready")throw new Error(confirmation.error||`Transaction ${transactionHash} needs receipt verification.`);
     setCreated({token:confirmation.token,transactionHash:confirmation.transactionHash});
   }catch(cause){
     const code=(cause as {code?:number})?.code;
     setError(code===4001?"Wallet request rejected. No launch was submitted.":submittedHash?`Launch transaction ${submittedHash} was submitted; verify its receipt before retrying. ${cause instanceof Error?cause.message:"Receipt reconciliation failed."}`:cause instanceof Error?cause.message:"Live launch creation failed.");
   }finally{setBusy(false)}
 }

 return <><div className="create-layout"><div className="create-form"><div className="stepper">{["Details","Policy","Allocations","Review"].map((x,i)=><button className={step===i+1?"active":""} onClick={()=>updateDraft({step:i+1})} key={x}><b>{i+1}</b>{x}</button>)}</div>{step===1?<><label>Token name<input value={name} onChange={e=>updateDraft({name:e.target.value})}/></label><label>Symbol<input value={symbol} onChange={e=>setSymbol(e.target.value)}/></label><label>Description<textarea value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Public token metadata URI<input value={metadataURI} onChange={e=>setMetadataURI(e.target.value)} placeholder="Optional · ipfs://… or https://…"/><small>Without a URI, metadata is published through configured Cloudinary storage.</small></label><label className="uploader"><b>Choose artwork</b><span>PNG or JPG · up to 10 MB</span><input type="file" accept="image/png,image/jpeg"/></label><div className="form-actions"><button onClick={()=>updateDraft({step:2})}>Continue</button></div></>:step===2?<><div className="policy-card"><b>Standard target — 6.5 WETH</b><span>Net curve quote reserve · selected Config is verified directly on-chain</span><div className="policy-grid"><span>Quote<b>WETH · 18 decimals</b></span><span>Migration<b>Confirmed on-chain step</b></span></div></div><div className="form-actions"><button onClick={()=>updateDraft({step:1})}>Back</button><button onClick={()=>updateDraft({step:3})}>Continue</button></div></>:step===3?<><label>Creator allocation %<input defaultValue="10" disabled/></label><label>Vesting duration<select disabled><option>Set by selected verified Config</option></select></label><div className="form-actions"><button onClick={()=>updateDraft({step:2})}>Back</button><button onClick={()=>updateDraft({step:4})}>Review</button></div></>:<div className="review-card"><b>Review before you sign</b><p>Chain: GIWA Sepolia 91342<br/>Standard Config: {configStatus?.configId?`#${configStatus.configId}`:"not registered"}<br/>Quote: WETH · 18 decimals<br/>Target: 6.5 WETH net reserve<br/>Creator: {wallet.address||"Connect wallet"}<br/>Pool creation fee is shown by the wallet before confirmation.</p>{configStatus?.status!=="ready"&&<p role="status">{configStatus?.error||"An enabled 6.5 WETH Standard Config must be registered in Operator → Graduation before creation."}</p>}{created?<p role="status">Launch confirmed: <Link href={`/launch/91342/${created.token}`}>{created.token}</Link><br/>Receipt: {created.transactionHash}</p>:<button onClick={()=>void createOnChain()} disabled={busy||configStatus?.status!=="ready"||!wallet.address}>{busy?"Waiting for wallet and receipt…":"Approve in wallet"}</button>}{error&&<p role="alert">{error}</p>}</div>}</div><aside className="launch-preview"><TokenMark token={TOKENS[0]}/><h2>{name}</h2><span>{symbol} · New launch</span><Metric label="Graduation target" value="6.5 WETH"/><Metric label="Phase" value="Active curve"/><small>{configStatus?.status==="ready"?`LIVE · Config #${configStatus.configId}`:"Waiting for verified Config"}</small></aside></div></>}

function Operator({tab,liveMode}:{tab:string;liveMode:boolean}) {
 const [live,setLive]=useState<LiveStatus|null>(null);
 const [loading,setLoading]=useState(false);
 const storage=useStoredValue("polaris-storage","Local demo");
 const [storageTest,setStorageTest]=useState<{status:string;message:string}|null>(null);
 const [storageTesting,setStorageTesting]=useState(false);
 const graduation=useStoredValue("polaris-graduation","proposal");
 async function checkLive(){setLoading(true);try{const r=await fetch("/api/live/status",{cache:"no-store"});setLive(await r.json() as LiveStatus)}catch(e){setLive({status:"blocked",reason:String(e)})}finally{setLoading(false)}}
 function selectStorage(v:string){setStoredValue("polaris-storage",v)}
 function selectGraduation(v:string){setStoredValue("polaris-graduation",v)}
 async function testStorage(){setStorageTesting(true);setStorageTest(null);try{const response=await fetch("/api/operator/storage/test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider:"Cloudinary"})});const data=await response.json();if(!response.ok){setStorageTest({status:data.status==="setup-required"?"setup-required":"error",message:data.reason+(data.missing?` Missing: ${data.missing.join(", ")}`:"")})}else{setStorageTest({status:"ready",message:`Cloudinary connected to ${data.cloudName}.`})}}catch(error){setStorageTest({status:"error",message:error instanceof Error?error.message:"Connection check failed."})}finally{setStorageTesting(false)}}
 if(tab==="Deployment")return <DeploymentSetup/>;
 if(tab==="Branding")return <Records title="Polaris branding" rows={[["Display name","Polaris"],["Tagline","Launches rise from the dark."],["Theme","Aurora Glass"],["Logo","North Star / editable"]]}/>
 if(tab==="Storage")return <div className="setup-panel"><h3>Media and storage</h3><p>Creators upload image files here. External providers remain disconnected until a server-side account connection is configured.</p><div className="setup-options">{["Local demo","Cloudinary","Supabase Storage","Pinata IPFS"].map(v=><button className={storage===v?"selected":""} onClick={()=>selectStorage(v)} key={v}><b>{v}</b><span>{v==="Local demo"?"Ready · local-only preview":v==="Cloudinary"?(storageTest?.status==="ready"?"Ready · connection verified":"Not connected · setup required"):"Not connected · setup required"}</span></button>)}</div><div className="setup-actions"><button disabled={storage!=="Cloudinary"||storageTesting} onClick={testStorage}>{storageTesting?"Testing…":"Test connection"}</button><span>{storage==="Cloudinary"?"Requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env.local.":"Server-side credentials are required. DEMO uploads remain local."}</span></div>{storageTest&&<div className={`storage-test ${storageTest.status}`} role="status"><b>{storageTest.status==="ready"?"Connection ready":storageTest.status==="setup-required"?"Setup required":"Connection error"}</b><p>{storageTest.message}</p></div>}</div>;
 if(tab==="Graduation")return <GraduationSetup graduation={graduation} selectGraduation={selectGraduation}/>;
 if(tab==="Configs / fees"||tab==="Data health")return <><div className="live-tools"><button onClick={checkLive} disabled={loading}>{loading?"Checking live network…":"Check GIWA Sepolia live state"}</button><span>Public RPC · no wallet required</span></div>{live&&<div className={`live-status ${live.status}`}><h3>{live.status==="ready"?`GIWA Sepolia · block ${live.blockNumber}`:"Live read unavailable"}</h3>{live.status==="ready"?<><p>{live.network} · chain {live.chainId} · registry read</p><Records title="Registered configs" rows={live.configs?.map((c)=>[String(c.id),c.id===6?"Quarantined · blocked":c.enabled?"Enabled":"Disabled",c.status==="read-failed"?c.status:c.hash?`${c.hash.slice(0,18)}…`:"Unavailable"]) ?? []}/></>:<p>{live.reason||live.error}</p>}</div>}</>;
 if(liveMode)return <><div className="live-tools"><button onClick={checkLive} disabled={loading}>{loading?"Checking live network…":"Check GIWA Sepolia live state"}</button><span>Public RPC · no wallet required</span></div>{live&&<div className={`live-status ${live.status}`}><h3>{live.status==="ready"?`GIWA Sepolia · block ${live.blockNumber}`:"Live read unavailable"}</h3>{live.status==="ready"?<p>{live.network} · chain {live.chainId}<br/>Registry {live.registry}<br/>Next Config ID {live.nextConfigId} · Config #6 blocked</p>:<p>{live.reason||live.error}</p>}</div>}<LiveCapabilityState title={`${tab} live data unavailable`} message="This operator view has no verified GIWA Sepolia data source yet. Preview-only records are hidden in Live mode."/></>;
 return <><div className="metric-grid"><Metric label="Page routes" value="27"/><Metric label="Demo tokens" value="12"/><Metric label="Capabilities" value="Catalogued"/><Metric label="Live writes" value="Blocked"/></div><div className="live-tools"><button onClick={checkLive} disabled={loading}>{loading?"Checking live network…":"Check GIWA Sepolia live state"}</button><span>Public RPC · no wallet required</span></div>{live&&<div className={`live-status ${live.status}`}><h3>{live.status==="ready"?`Live · block ${live.blockNumber}`:"Live read unavailable"}</h3>{live.status==="ready"?<p>{live.network} · chain {live.chainId} · SDK core verified<br/>Registry {live.registry}<br/>Next Config ID {live.nextConfigId} · Config #6 blocked</p>:<p>{live.reason||live.error}</p>}</div>}<Records title={tab==="Overview"?"Operator overview":tab} rows={[["GIWA Sepolia","91342","Testnet"],["Config #6","Quarantined","Not approved"],["Standard target","6.5 WETH","Owner proposal"],["Storage",storage,"Server connection pending"]]}/></>
}

type LiveConfig = {id:number;enabled?:boolean;status?:string;hash?:string};
type LiveStatus = {
 status:string;
 blockNumber?:string|number;
 network?:string;
 chainId?:number;
 configs?:LiveConfig[];
 reason?:string;
 error?:string;
 registry?:string;
 nextConfigId?:string|number;
};

type GraduationApproval = {
 status: string;
 scope?: string;
 chainId?: number;
 chainName?: string;
 quoteToken?: string;
 targetRaw?: string;
 targetFormatted?: string;
 reviewer?: string;
 reviewedAt?: string;
};

type StandardConfigPlan = {
 sourceConfigId:string;
 sourceConfigHash:string;
 expectedConfigId:string;
 expectedConfigHash:string;
 feeClaimer:string;
 config:Record<string,unknown>;
 segments:unknown[];
 transaction:{to:string;data:string};
};

type RegisteredStandardConfig = {
 status:string;
 configId:string;
 configHash:string;
 feeClaimer:string;
 partnerRecipient:string;
 targetRaw:string;
 enabled:boolean;
 source?:"receipt-confirmed"|"fallback-config-7";
 receiptEventConfigId?:string;
 transactionHash?:string;
 blockNumber?:string;
};

function GraduationSetup({graduation,selectGraduation}:{graduation:string,selectGraduation:(value:string)=>void}) {
 const wallet=useContext(WalletContext);
 const [approval,setApproval]=useState<GraduationApproval|null>(null);
 const [review,setReview]=useState<{address:string;nonce:string;message:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [configPlan,setConfigPlan]=useState<StandardConfigPlan|null>(null);
 const [registeredConfig,setRegisteredConfig]=useState<RegisteredStandardConfig|null>(null);
 const [configBusy,setConfigBusy]=useState(false);
 const [configError,setConfigError]=useState("");

 useEffect(()=>{
   fetch("/api/operator/graduation/approval",{cache:"no-store"})
     .then(async response=>{
       const record=await response.json();
       if(!response.ok)throw new Error(record.error||"Could not load the saved policy review.");
       return record;
     })
     .then(record=>{if(record?.status==="wallet-reviewed")setApproval(record)})
     .catch(cause=>setError(cause instanceof Error?cause.message:"Could not load the saved policy review."));
   fetch("/api/operator/graduation/register",{cache:"no-store"})
     .then(async response=>{
       const record=await response.json();
       if(!response.ok)throw new Error(record.error||"Could not verify the registered Standard Config.");
       return record;
     })
     .then(record=>{if(record?.configId)setRegisteredConfig(record)})
     .catch(cause=>setConfigError(cause instanceof Error?cause.message:"Could not verify the registered Standard Config."));
 },[]);

 async function prepareReview(){
   setBusy(true);setError("");setReview(null);
   try {
     const provider=wallet.provider||window.ethereum;
     if(!provider)throw new Error("No injected wallet found. Connect a wallet first.");
     let accounts=await provider.request({method:"eth_accounts"}) as string[];
     if(!accounts?.length)accounts=await provider.request({method:"eth_requestAccounts"}) as string[];
     const address=accounts?.[0];
     if(!address)throw new Error("The wallet did not provide an account.");
     let chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
     if(chain!==91342){
       try{
         await provider.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x164ce"}]});
       }catch(switchError){
         if((switchError as {code?:number})?.code!==4902)throw switchError;
         await provider.request({method:"wallet_addEthereumChain",params:[{
           chainId:"0x164ce",
           chainName:"GIWA Sepolia",
           nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},
           rpcUrls:["https://sepolia-rpc.giwa.io"],
           blockExplorerUrls:["https://sepolia-explorer.giwa.io"],
         }]});
       }
       chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
       if(chain!==91342)throw new Error("Switch the connected wallet to GIWA Sepolia (91342), then try again.");
     }
     const response=await fetch(`/api/operator/graduation/challenge?address=${encodeURIComponent(address)}`,{cache:"no-store"});
     const challenge=await response.json();
     if(!response.ok)throw new Error(challenge.error||"Could not prepare the review.");
     setReview({address,nonce:challenge.nonce,message:challenge.message});
   }catch(cause){
     const code=(cause as {code?:number})?.code;
     setError(code===4001?"Wallet request rejected. No review was saved.":cause instanceof Error?cause.message:"Could not prepare the wallet review.");
   }finally{setBusy(false)}
 }

 async function signAndSave(){
   if(!review)return;
   setBusy(true);setError("");
   try{
     const provider=wallet.provider||window.ethereum;
     if(!provider)throw new Error("Wallet disconnected. Reconnect and reopen the review.");
     const accounts=await provider.request({method:"eth_accounts"}) as string[];
     if(!accounts?.[0]||accounts[0].toLowerCase()!==review.address.toLowerCase())throw new Error("The connected wallet changed. Reopen the review with the current account.");
     const chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
     if(chain!==91342)throw new Error("Wrong network. Switch to GIWA Sepolia and review again.");
     const signature=await provider.request({method:"personal_sign",params:[review.message,review.address]}) as `0x${string}`;
     const recovered=await recoverMessageAddress({message:review.message,signature});
     if(recovered.toLowerCase()!==review.address.toLowerCase())throw new Error("The wallet signature did not match the reviewed account.");
     const response=await fetch("/api/operator/graduation/approval",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({address:review.address,nonce:review.nonce,signature}),
     });
     const result=await response.json();
     if(!response.ok)throw new Error(result.error||"The signed review could not be saved.");
     setApproval(result);setReview(null);
   }catch(cause){
     const code=(cause as {code?:number})?.code;
     setError(code===4001?"Signature rejected. No policy review was saved.":cause instanceof Error?cause.message:"Could not verify the wallet signature.");
   }finally{setBusy(false)}
 }

 async function prepareStandardConfig(){
   setConfigBusy(true);setConfigError("");setConfigPlan(null);
   try{
     const provider=wallet.provider||window.ethereum;
     if(!provider||!wallet.address)throw new Error("Connect the operator wallet before preparing the Config.");
     const accounts=await provider.request({method:"eth_accounts"}) as string[];
     if(!accounts?.[0]||accounts[0].toLowerCase()!==wallet.address.toLowerCase())throw new Error("The connected wallet changed. Reconnect and retry.");
     const chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
     if(chain!==91342)throw new Error("Switch the connected wallet to GIWA Sepolia (91342).");
     const response=await fetch("/api/operator/graduation/register",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({action:"prepare",address:wallet.address}),
     });
     const result=await response.json();
     if(!response.ok||result.status!=="ready")throw new Error(result.error||"Could not prepare the Config registration.");
     setConfigPlan(result as StandardConfigPlan);
   }catch(cause){
     setConfigError(cause instanceof Error?cause.message:"Could not prepare the Config registration.");
   }finally{setConfigBusy(false)}
 }

 async function registerStandardConfig(){
   if(!configPlan)return;
   setConfigBusy(true);setConfigError("");
   let submittedHash="";
   try{
     const provider=wallet.provider||window.ethereum;
     if(!provider||!wallet.address||wallet.address.toLowerCase()!==configPlan.feeClaimer.toLowerCase())throw new Error("Reconnect the reviewed operator wallet before signing.");
     const accounts=await provider.request({method:"eth_accounts"}) as string[];
     if(!accounts?.[0]||accounts[0].toLowerCase()!==configPlan.feeClaimer.toLowerCase())throw new Error("The connected account changed. Prepare the Config again.");
     const chain=Number.parseInt(await provider.request({method:"eth_chainId"}) as string,16);
     if(chain!==91342)throw new Error("Wrong network. Switch to GIWA Sepolia and prepare the Config again.");
     const transactionHash=await provider.request({
       method:"eth_sendTransaction",
       params:[{from:configPlan.feeClaimer,to:configPlan.transaction.to,data:configPlan.transaction.data}],
     });
     if(typeof transactionHash!=="string"||!/^0x[0-9a-fA-F]{64}$/.test(transactionHash))throw new Error("Wallet did not return a valid Config transaction hash.");
     submittedHash=transactionHash;
     const response=await fetch("/api/operator/graduation/register",{
       method:"POST",
       headers:{"Content-Type":"application/json"},
       body:JSON.stringify({
         action:"confirm",
         address:configPlan.feeClaimer,
         transactionHash,
         expectedConfigId:configPlan.expectedConfigId,
         expectedConfigHash:configPlan.expectedConfigHash,
         sourceConfigHash:configPlan.sourceConfigHash,
       }),
     });
     const result=await response.json();
     if(!response.ok)throw new Error(result.transactionHash?`${result.error} Receipt: ${result.transactionHash}`:result.error||"The Config transaction could not be reconciled.");
     setRegisteredConfig(result as RegisteredStandardConfig);
     setConfigPlan(null);
     if(result.status!=="ready")throw new Error("The Config was registered but is not enabled; /create remains blocked.");
   }catch(cause){
     const code=(cause as {code?:number})?.code;
     setConfigError(code===4001?"Wallet request rejected. No Config transaction was submitted.":submittedHash?`Config transaction ${submittedHash} was submitted; verify it before retrying. ${cause instanceof Error?cause.message:"Receipt reconciliation failed."}`:cause instanceof Error?cause.message:"Config registration failed.");
   }finally{setConfigBusy(false)}
 }

 return <div className="setup-panel">
   <h3>Graduation policy</h3>
   <p>The Preview scenario selector is only for fictional screens; it neither grants nor blocks this wallet review.</p>
   <div className="policy-card"><b>Standard target — 6.5 WETH</b><span>Read directly from the GIWA registry; prefer the receipt-matched Config or enabled Config 7 fallback.</span><span>SDK quote token: {WETH_ADDRESS}</span></div>
   <label>Policy choice<select value={graduation} onChange={e=>selectGraduation(e.target.value)}><option value="proposal">Recommended proposal · review required</option><option value="existing">Review an existing verified Config</option></select></label>
   <div className="live-tools"><span>{wallet.address?`Connected: ${wallet.address}`:"Connect your wallet to review"}</span><b>{wallet.chainId===91342?"GIWA Sepolia · 91342":wallet.chainId?`Wrong network · ${wallet.chainId}`:"Network not verified"}</b></div>
   {approval&&<div className="storage-test ready" role="status"><b>Wallet-signed review saved</b><p>{approval.targetFormatted} · {approval.chainName} · reviewer {approval.reviewer?.slice(0,8)}… · {approval.reviewedAt?new Date(approval.reviewedAt).toLocaleString():""}</p><small>This is an off-chain recommendation review only. No Config was registered or enabled.</small></div>}
   {!review?<button className="review-button" onClick={prepareReview} disabled={busy}>{busy?"Preparing review…":"Review before you sign"}</button>:<section className="glass-review" aria-label="Review before you sign"><h4>Review before you sign</h4><p>Sign this clear-text message in your wallet. In production, the 6.5 WETH recommendation review is stored in Supabase; it moves no funds.</p><pre>{review.message}</pre><div><button className="secondary-button" onClick={()=>setReview(null)} disabled={busy}>Back</button><button className="review-button" onClick={signAndSave} disabled={busy}>{busy?"Waiting for wallet…":"Sign review & save approval"}</button></div></section>}
   {error&&<div className="storage-test error" role="alert"><b>Review not saved</b><p>{error}</p></div>}
   <div className="policy-card">
     <b>Register 6.5 WETH Standard Config</b>
     <span>Clone enabled Config #7 on the permissionless registry; set the connected wallet as partner recipient and fee claimer.</span>
     <span>Config #6 remains blocked. SDK simulation validates curve capacity and migration-liquidity reconciliation before the wallet is prompted.</span>
     {registeredConfig&&<div className={`storage-test ${registeredConfig.status==="ready"?"ready":"error"}`} role="status">
       <b>{registeredConfig.status==="ready"?`Enabled registry Config #${registeredConfig.configId}`:`Config #${registeredConfig.configId} is not enabled`}</b>
       <p>6.5 WETH · {registeredConfig.source==="fallback-config-7"?"Config 7 fallback":"receipt-matched"} · fee claimer {registeredConfig.feeClaimer.slice(0,8)}… · partner recipient {registeredConfig.partnerRecipient.slice(0,8)}… · {registeredConfig.configHash.slice(0,14)}…</p>
       {registeredConfig.receiptEventConfigId&&<small>Confirmed Config event ID {registeredConfig.receiptEventConfigId}</small>}
       {registeredConfig.transactionHash&&<small>Receipt {registeredConfig.transactionHash}</small>}
     </div>}
     {!configPlan?<button className="review-button" onClick={()=>void prepareStandardConfig()} disabled={configBusy||!wallet.address||registeredConfig?.status==="ready"}>{registeredConfig?.status==="ready"?"Standard Config verified":configBusy?"Simulating Config…":"Review Config #7 clone"}</button>:<section className="glass-review" aria-label="Review Standard Config registration">
       <h4>Review before you sign</h4>
       <p>GIWA Sepolia · source Config #7 · new Config #{configPlan.expectedConfigId} · 6.5 WETH net quote reserve · fee claimer and partner recipient {configPlan.feeClaimer}</p>
       <details><summary>Full simulated Config and curve segments</summary><pre>{JSON.stringify({config:configPlan.config,segments:configPlan.segments},null,2)}</pre></details>
       <div><button className="secondary-button" onClick={()=>setConfigPlan(null)} disabled={configBusy}>Cancel</button><button className="review-button" onClick={()=>void registerStandardConfig()} disabled={configBusy}>{configBusy?"Waiting for wallet and receipt…":"Register Config on-chain"}</button></div>
     </section>}
     {configError&&<div className="storage-test error" role="alert"><b>Config not ready</b><p>{configError}</p></div>}
   </div>
   <Records title="Safety gates" rows={[["Config #6","Blocked","Affected identity remains quarantined"],["On-chain Config",registeredConfig?.status==="ready"?`#${registeredConfig.configId} enabled`:"Awaiting direct registry verification","Only an enabled 6.5 WETH Standard Config is eligible"],["Migration","Separate step","Target reached is not Graduated"]]}/>
 </div>;
}

function DefaultContent({kind}:{kind:string}){return <><div className="metric-grid"><Metric label="Selected data" value="DEMO"/><Metric label="Network" value="GIWA Sepolia"/><Metric label="Chain" value="91342"/><Metric label="Status" value="Ready"/></div><Records title={kind==="revenue"?"Revenue sources":kind==="liquidity"?"Liquidity positions":kind==="earn"?"Configured programs":"Records"} rows={kind==="revenue"? [["Creator FeeVault","1.42 WETH","Claimable"],["Partner FeeVault","0.38 WETH","Claimable"],["LP fees","0.04 WETH","No position"]]:kind==="liquidity"? [["AUR / WETH","Concentrated","No live position"],["TIDE / WETH","Migrated pool","Demo only"]]:kind==="earn"? [["Staking","Unavailable","Deployment required"],["Vault","Unavailable","Deployment required"],["Presale","Unavailable","Deployment required"]]:[["Demo record","Populated","View"],["Live record","Unavailable","Setup required"]]}/></>}
