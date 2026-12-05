"use client";

import Link from "next/link";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { recoverMessageAddress } from "viem";
import { AppShell, Metric, TOKENS, TokenMark, Progress, WalletContext, WETH_ADDRESS, setStoredValue, useStoredValue } from "./Polaris";
import DeploymentSetup from "./DeploymentSetup";
import { useCreateDraft } from "./CreateFlow";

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
 const [tab,setTab]=useState("Overview");
 const operatorTab=useSyncExternalStore(subscribeToOperatorTab,getOperatorTabSnapshot,getServerOperatorTabSnapshot);
 const activeTab=kind==="operator"?operatorTab??tab:tab;
 const tabs=kind==="operator"?["Overview","Launches","Configs / fees","Capabilities","Data health","Reconciliation","Branding","Storage","Graduation","Reports","Deployment"]:kind==="creator"?["Overview","Economics","Graduation","Revenue","Releases"]:kind==="account"?["Holdings","Positions","Releases","Created","Activity"]:["Overview","Records","Actions"];
 function selectTab(next:string){setTab(next);if(kind==="operator"){window.history.replaceState({}, "", `/operator?tab=${encodeURIComponent(next)}`);window.dispatchEvent(new Event(operatorTabChangeEvent))}}
 return <AppShell><div className="page work-page"><div className="work-head"><div><span className="eyebrow">{kind==="operator"?"OPERATOR SETUP":"DEMO · POLARIS"}</span><h1>{title}</h1><p>{subtitle}</p></div>{kind==="operator"&&<span className="role-badge">Preview is not authority</span>}</div>
 <div className="work-tabs">{tabs.map(t=><button key={t} className={activeTab===t?"active":""} onClick={()=>selectTab(t)}>{t}</button>)}</div>
 {kind==="terminal"?<Terminal/>:kind==="account"?<Account/>:kind==="creator"?<Creator/>:kind==="vest"?<Vest/>:kind==="operator"?<Operator tab={activeTab}/>:kind==="create"?<Create/>:<DefaultContent kind={kind}/>}
 </div></AppShell>
}

function Terminal(){return <div className="terminal-grid">{["New","Near graduation","Graduated"].map((col,i)=><section key={col}><div className="column-head"><h2>{col}</h2><span>{i===0?5:i===1?4:3}</span></div>{TOKENS.filter(t=>i===0?t.phase==="Active curve":i===1?t.phase==="Near graduation":t.phase==="Graduated").slice(0,5).map(t=><Link className="terminal-card" href={`/launch/91342/${t.address}`} key={t.address}><TokenMark token={t}/><div><b>{t.name}</b><small>{t.symbol} · {t.cap}</small><Progress value={t.progress}/></div><em>{t.progress}%</em></Link>)}</section>)}</div>}

function Account(){return <><div className="metric-grid"><Metric label="Valuation" value="68.42 WETH" note="Coverage: indexed holdings"/><Metric label="Claimable fees" value="1.84 WETH"/><Metric label="Pending operations" value="1"/><Metric label="Locked releases" value="12.5 TIDE"/></div><Records title="Holdings" rows={TOKENS.slice(0,4).map(t=>[t.name,`${[42,18,125,9][TOKENS.indexOf(t)]} ${t.symbol}`,t.phase])}/></>}
function Creator(){return <><div className="metric-grid"><Metric label="Active launches" value="2"/><Metric label="Received fees" value="3.18 WETH"/><Metric label="Pending migration" value="1"/><Metric label="Drafts" value="1"/></div><Records title="My launches" rows={TOKENS.slice(0,3).map(t=>[t.name,t.phase,`${t.progress}% reserve`])}/></>}
function Vest(){return <><div className="metric-grid"><Metric label="Receivable" value="38.50 WETH"/><Metric label="Claimable now" value="3.25 WETH"/><Metric label="Next unlock" value="Dec 18"/><Metric label="Completed" value="1 lock"/></div><Records title="Release schedules" rows={[["TIDE · Team vesting","Claimable","12,500 remaining"],["AUR · Treasury lock","Cliff in 8 days","18,000 remaining"],["ECHO · Founder lock","Complete","0 remaining"]]}/></>}
function Create() {
 const [{step,name},updateDraft]=useCreateDraft();
 return <><div className="create-layout"><div className="create-form"><div className="stepper">{["Details","Policy","Allocations","Review"].map((x,i)=><button className={step===i+1?"active":""} onClick={()=>updateDraft({step:i+1})} key={x}><b>{i+1}</b>{x}</button>)}</div>{step===1?<><label>Token name<input value={name} onChange={e=>updateDraft({name:e.target.value})}/></label><label>Symbol<input defaultValue="AUR"/></label><label>Description<textarea defaultValue="A treasury launch for the Aurora foundation."/></label><label className="uploader"><b>Choose artwork</b><span>PNG or JPG · up to 10 MB</span><input type="file" accept="image/png,image/jpeg"/></label><div className="form-actions"><button onClick={()=>updateDraft({step:2})}>Continue</button></div></>:step===2?<><div className="policy-card"><b>Standard target — 6.5 WETH</b><span>Net curve quote reserve · DEMO proposal</span><div className="policy-grid"><span>Quote<b>WETH · 18 decimals</b></span><span>Migration<b>Separate confirmed step</b></span></div></div><div className="form-actions"><button onClick={()=>updateDraft({step:1})}>Back</button><button onClick={()=>updateDraft({step:3})}>Continue</button></div></>:step===3?<><label>Creator allocation %<input defaultValue="10"/></label><label>Vesting duration<select><option>12 months</option><option>24 months</option></select></label><div className="form-actions"><button onClick={()=>updateDraft({step:2})}>Back</button><button onClick={()=>updateDraft({step:4})}>Review</button></div></>:<div className="review-card"><b>Review before you sign</b><p>Chain: GIWA Sepolia 91342<br/>Quote: WETH · 18 decimals<br/>Target: 6.5 WETH net reserve<br/>Action: Demo preview only</p><button onClick={()=>alert("DEMO: no transaction will be submitted.")}>Approve in wallet</button></div>}</div><aside className="launch-preview"><TokenMark token={TOKENS[0]}/><h2>{name}</h2><span>AUR · New launch</span><Metric label="Graduation target" value="6.5 WETH"/><Metric label="Phase" value="Active curve"/><small>Preview only · not signed</small></aside></div></>}

function Operator({tab}:{tab:string}) {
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
 if(tab==="Configs / fees"||tab==="Data health")return <><div className="live-tools"><button onClick={checkLive} disabled={loading}>{loading?"Checking live network…":"Check GIWA Sepolia live state"}</button><span>Public RPC · no wallet required</span></div>{live&&<div className={`live-status ${live.status}`}><h3>{live.status==="ready"?`GIWA Sepolia · block ${live.blockNumber}`:"Live read unavailable"}</h3>{live.status==="ready"?<><p>{live.network} · chain {live.chainId} · core verified</p><Records title="Registered configs" rows={live.configs?.map((c)=>[String(c.id),c.enabled?"Enabled":"Disabled",c.status==="read-failed"?c.status:c.hash?`${c.hash.slice(0,18)}…`:"Unavailable"]) ?? []}/></>:<p>{live.reason||live.error}</p>}</div>}</>;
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

function GraduationSetup({graduation,selectGraduation}:{graduation:string,selectGraduation:(value:string)=>void}) {
 const wallet=useContext(WalletContext);
 const [approval,setApproval]=useState<GraduationApproval|null>(null);
 const [review,setReview]=useState<{address:string;nonce:string;message:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");

 useEffect(()=>{
   fetch("/api/operator/graduation/approval",{cache:"no-store"})
     .then(async response=>response.ok?response.json():null)
     .then(record=>{if(record?.status==="wallet-reviewed")setApproval(record)})
     .catch(()=>setError("Could not load the saved local review state."));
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

 return <div className="setup-panel">
   <h3>Graduation policy</h3>
   <p>The Preview scenario selector is only for fictional screens; it neither grants nor blocks this wallet review.</p>
   <div className="policy-card"><b>Standard target — 6.5 WETH</b><span>Net quote reserve · 6500000000000000000 raw units · WETH 18 decimals</span><span>SDK quote token: {WETH_ADDRESS}</span></div>
   <label>Policy choice<select value={graduation} onChange={e=>selectGraduation(e.target.value)}><option value="proposal">Recommended proposal · review required</option><option value="existing">Review an existing verified Config</option></select></label>
   <div className="live-tools"><span>{wallet.address?`Connected: ${wallet.address}`:"Connect your wallet to review"}</span><b>{wallet.chainId===91342?"GIWA Sepolia · 91342":wallet.chainId?`Wrong network · ${wallet.chainId}`:"Network not verified"}</b></div>
   {approval&&<div className="storage-test ready" role="status"><b>Wallet-signed review saved</b><p>{approval.targetFormatted} · {approval.chainName} · reviewer {approval.reviewer?.slice(0,8)}… · {approval.reviewedAt?new Date(approval.reviewedAt).toLocaleString():""}</p><small>This is an off-chain recommendation review only. No Config was registered or enabled.</small></div>}
   {!review?<button className="review-button" onClick={prepareReview} disabled={busy}>{busy?"Preparing review…":"Review before you sign"}</button>:<section className="glass-review" aria-label="Review before you sign"><h4>Review before you sign</h4><p>Sign this clear-text message in your wallet. It records acceptance of the 6.5 WETH recommendation locally and moves no funds.</p><pre>{review.message}</pre><div><button className="secondary-button" onClick={()=>setReview(null)} disabled={busy}>Back</button><button className="review-button" onClick={signAndSave} disabled={busy}>{busy?"Waiting for wallet…":"Sign review & save approval"}</button></div></section>}
   {error&&<div className="storage-test error" role="alert"><b>Review not saved</b><p>{error}</p></div>}
   <Records title="Safety gates" rows={[["Config #6","Blocked","Affected identity remains quarantined"],["On-chain Config","Not registered","Full economics and budget reconciliation required"],["Migration","Separate step","Target reached is not Graduated"]]}/>
 </div>;
}

function DefaultContent({kind}:{kind:string}){return <><div className="metric-grid"><Metric label="Selected data" value="DEMO"/><Metric label="Network" value="GIWA Sepolia"/><Metric label="Chain" value="91342"/><Metric label="Status" value="Ready"/></div><Records title={kind==="revenue"?"Revenue sources":kind==="liquidity"?"Liquidity positions":kind==="earn"?"Configured programs":"Records"} rows={kind==="revenue"? [["Creator FeeVault","1.42 WETH","Claimable"],["Partner FeeVault","0.38 WETH","Claimable"],["LP fees","0.04 WETH","No position"]]:kind==="liquidity"? [["AUR / WETH","Concentrated","No live position"],["TIDE / WETH","Migrated pool","Demo only"]]:kind==="earn"? [["Staking","Unavailable","Deployment required"],["Vault","Unavailable","Deployment required"],["Presale","Unavailable","Deployment required"]]:[["Demo record","Populated","View"],["Live record","Unavailable","Setup required"]]}/></>}
