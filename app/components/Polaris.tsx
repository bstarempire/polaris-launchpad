"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPublicClient, formatEther, formatUnits, http } from "viem";
import { giwaSepoliaPermissionless } from "@ammora-protocol/sdk";
import { GIWA_RPC } from "../../lib/live/giwa";

export type InjectedProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

export const WalletContext = createContext<{
  provider: InjectedProvider | null;
  address: string;
  chainId: number | null;
  ethBalance: string;
  wethBalance: string;
}>({ provider: null, address: "", chainId: null, ethBalance: "", wethBalance: "" });

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

export const WETH_ADDRESS = giwaSepoliaPermissionless.contracts.tokens.wrappedNative as `0x${string}`;
export const LIVE_MODE_STORAGE_KEY = "polaris-app-mode-v2";
const ERC20_BALANCE_ABI = [{
  type: "function",
  name: "balanceOf",
  stateMutability: "view",
  inputs: [{ name: "account", type: "address" }],
  outputs: [{ name: "", type: "uint256" }],
}] as const;

export const TOKENS = [
  { symbol:"AUR", name:"Aurora", address:"0xAUR000000000000000000000000000000000001", price:"0.00042", change:"+18.4%", volume:"42.8 WETH", cap:"42.0 WETH", phase:"Near graduation", progress:82, age:"14h", color:"#64e6d2" },
  { symbol:"NOVA", name:"Nova Foundry", address:"0xN0VA0000000000000000000000000000000002", price:"0.00018", change:"+9.7%", volume:"18.2 WETH", cap:"18.0 WETH", phase:"Active curve", progress:41, age:"2d", color:"#ad82ff" },
  { symbol:"TIDE", name:"Tidal Protocol", address:"0x71DE0000000000000000000000000000000003", price:"0.00112", change:"-3.1%", volume:"63.4 WETH", cap:"112.0 WETH", phase:"Graduated", progress:100, age:"8d", color:"#ec79cf" },
  { symbol:"KITE", name:"Kite Collective", address:"0xK1TE0000000000000000000000000000000004", price:"0.00009", change:"+5.2%", volume:"8.1 WETH", cap:"9.0 WETH", phase:"Active curve", progress:28, age:"5h", color:"#68a0ff" },
  { symbol:"LUMA", name:"Luma Commons", address:"0xLUMA0000000000000000000000000000000005", price:"0.00031", change:"+12.8%", volume:"27.6 WETH", cap:"31.0 WETH", phase:"Near graduation", progress:77, age:"20h", color:"#7de7aa" },
  { symbol:"ORBIT", name:"Orbit Guild", address:"0x0RB1T000000000000000000000000000000006", price:"0.00014", change:"+2.1%", volume:"12.0 WETH", cap:"14.0 WETH", phase:"Active curve", progress:36, age:"1d", color:"#53c6ff" },
  { symbol:"EMBER", name:"Ember Treasury", address:"0xEMBE0000000000000000000000000000000007", price:"0.00073", change:"-1.4%", volume:"35.2 WETH", cap:"73.0 WETH", phase:"Graduated", progress:100, age:"12d", color:"#f0a77a" },
  { symbol:"VEIL", name:"Veil Labs", address:"0xVE1L000000000000000000000000000000008", price:"0.00021", change:"+7.4%", volume:"21.8 WETH", cap:"21.0 WETH", phase:"Active curve", progress:53, age:"3d", color:"#b48cff" },
  { symbol:"SOLACE", name:"Solace Fund", address:"0x50LA000000000000000000000000000000009", price:"0.00066", change:"+21.2%", volume:"51.2 WETH", cap:"66.0 WETH", phase:"Near graduation", progress:91, age:"9h", color:"#f28db9" },
  { symbol:"PARA", name:"Parallax DAO", address:"0xPARA0000000000000000000000000000000010", price:"0.00012", change:"-0.8%", volume:"9.7 WETH", cap:"12.0 WETH", phase:"Active curve", progress:23, age:"6d", color:"#7bc8a4" },
  { symbol:"ATLAS", name:"Atlas Ventures", address:"0xATLA0000000000000000000000000000011", price:"0.00048", change:"+4.6%", volume:"29.4 WETH", cap:"48.0 WETH", phase:"Near graduation", progress:68, age:"1d", color:"#7faaff" },
  { symbol:"ECHO", name:"Echo Network", address:"0xECH00000000000000000000000000000000012", price:"0.00088", change:"+15.9%", volume:"38.8 WETH", cap:"88.0 WETH", phase:"Graduated", progress:100, age:"16d", color:"#b9a0ff" }
];

export type Token = (typeof TOKENS)[number];

const localStorageChangeEvent = "polaris-local-storage-change";

function subscribeToStoredValue(key: string, onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) onChange();
  };
  const onLocalChange = (event: Event) => {
    if (event instanceof CustomEvent && event.detail === key) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(localStorageChangeEvent, onLocalChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(localStorageChangeEvent, onLocalChange);
  };
}

export function useStoredValue(key: string, fallback: string) {
  const subscribe = useCallback(
    (onChange: () => void) => subscribeToStoredValue(key, onChange),
    [key],
  );
  const getSnapshot = useCallback(
    () => window.localStorage.getItem(key) ?? fallback,
    [fallback, key],
  );
  const getServerSnapshot = useCallback(() => fallback, [fallback]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setStoredValue(key: string, value: string) {
  window.localStorage.setItem(key, value);
  window.dispatchEvent(new CustomEvent(localStorageChangeEvent, { detail: key }));
}

export function NorthStar({small=false}:{small?:boolean}) {
  return <span className={small ? "northstar small" : "northstar"} aria-hidden="true"><i /></span>;
}

export function AppShell({children}:{children:React.ReactNode}) {
  const pathname=usePathname();
  const savedScenario=useStoredValue(LIVE_MODE_STORAGE_KEY,"live");
  const scenario=["live","visitor","holder","creator","recipient","operator"].includes(savedScenario)?savedScenario:"live";
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState("");
  const [more,setMore]=useState(false);
  const [notice,setNotice]=useState("");
  const [provider,setProvider]=useState<InjectedProvider|null>(null);
  const [walletAddress,setWalletAddress]=useState("");
  const activeScenario=walletAddress?"live":scenario;
  const liveMode=activeScenario==="live";
  const [chainId,setChainId]=useState<number|null>(null);
  const [ethBalance,setEthBalance]=useState("");
  const [wethBalance,setWethBalance]=useState("");
  const [walletOpen,setWalletOpen]=useState(false);
  const [walletBusy,setWalletBusy]=useState(false);
  const providerRef=useRef<InjectedProvider|null>(null);
  useEffect(()=>{
    if(walletAddress&&scenario!=="live")setStoredValue(LIVE_MODE_STORAGE_KEY,"live");
  },[scenario,walletAddress]);
  useEffect(()=>{
    const onProvider=(event:Event)=>{
      const detail=(event as CustomEvent<{provider:InjectedProvider}>).detail;
      if(detail?.provider)providerRef.current=detail.provider;
    };
    window.addEventListener("eip6963:announceProvider",onProvider);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const reconnectTimer=window.setTimeout(async()=>{
      const selectedProvider=providerRef.current||window.ethereum;
      if(!selectedProvider)return;
      try{
        const accounts=await selectedProvider.request({method:"eth_accounts"}) as string[];
        const chainHex=await selectedProvider.request({method:"eth_chainId"}) as string;
        if(accounts?.length){
          providerRef.current=selectedProvider;setProvider(selectedProvider);
          setWalletAddress(accounts[0]);
          const currentChain=Number.parseInt(chainHex,16);setChainId(currentChain);
          void readBalances(selectedProvider,accounts[0],currentChain);
        }
      }catch{}
    },250);
    return()=>{window.clearTimeout(reconnectTimer);window.removeEventListener("eip6963:announceProvider",onProvider)};
  },[]);
  const nav=[
    ["/","Discover"],["/terminal","Terminal"],["/creator","Creator"],["/rewards","Rewards"],["/portfolio","Portfolio"]
  ];
  const menuLinks=[
    {group:"Discover",href:"/launches",label:"Launch index"},
    {group:"Discover",href:"/watchlist",label:"Watchlist"},
    {group:"Research",href:`/launch/91342/${TOKENS[0].address}`,label:"Sample token detail"},
    {group:"Research",href:`/profile/91342/0x0000000000000000000000000000000000000913`,label:"Sample creator profile"},
    {group:"Create",href:"/create",label:"Create a token"},
    {group:"Create",href:`/create/result/91342/0x${"1".repeat(64)}`,label:"Creation result"},
    {group:"Account",href:"/portfolio",label:"Portfolio"},
    {group:"Account",href:"/activity",label:"Activity"},
    {group:"Creator",href:"/creator",label:"My launches"},
    {group:"Creator",href:`/creator/91342/${TOKENS[0].address}`,label:"Launch manager"},
    {group:"Earnings",href:"/revenue",label:"Revenue"},
    {group:"Earnings",href:"/vesting",label:"Token releases"},
    {group:"Earnings",href:"/vesting/91342/0x0000000000000000000000000000000000000001",label:"Release detail"},
    {group:"Liquidity & earn",href:"/liquidity",label:"Liquidity"},
    {group:"Liquidity & earn",href:`/liquidity/91342/concentrated/sample-position`,label:"Position detail"},
    {group:"Liquidity & earn",href:"/earn",label:"Earn programs"},
    {group:"Liquidity & earn",href:"/earn/vault/91342/0x0000000000000000000000000000000000000002",label:"Program detail"},
    {group:"Transactions",href:`/transactions/91342/0x${"2".repeat(64)}`,label:"Receipt recovery"},
    {group:"Tools",href:"/settings",label:"Settings"},
    {group:"Tools",href:"/get-started",label:"Get started"},
    {group:"Tools",href:"/help",label:"Help"},
    {group:"Tools",href:"/terms",label:"Service terms"},
    {group:"Tools",href:"/privacy",label:"Privacy"},
    {group:"Tools",href:"/operator",label:"Operator"},
  ];
  function changeScenario(v:string){
    if(walletAddress&&v!=="live")return;
    if(["live","visitor","holder","creator","recipient","operator"].includes(v))setStoredValue(LIVE_MODE_STORAGE_KEY,v);
  }
  async function readBalances(selectedProvider:InjectedProvider,address:string,currentChain:number){
    if(currentChain!==91342){setEthBalance("");setWethBalance("");return}
    try{
      const client=createPublicClient({transport:http(GIWA_RPC,{timeout:12000,retryCount:1})});
      const [eth,weth]=await Promise.all([
        client.getBalance({address:address as `0x${string}`}),
        client.readContract({address:WETH_ADDRESS,abi:ERC20_BALANCE_ABI,functionName:"balanceOf",args:[address as `0x${string}`]}),
      ]);
      setEthBalance(formatEther(eth));
      setWethBalance(formatUnits(weth,18));
    }catch{
      setNotice("Live balance read unavailable. Wallet remains connected.");
    }
  }
  async function switchGiwa(selectedProvider:InjectedProvider){
    const chainHex=`0x${(91342).toString(16)}`;
    try{
      await selectedProvider.request({method:"wallet_switchEthereumChain",params:[{chainId:chainHex}]});
    }catch(error){
      const code=(error as {code?:number})?.code;
      if(code===4902){
        await selectedProvider.request({method:"wallet_addEthereumChain",params:[{
          chainId:chainHex,
          chainName:"GIWA Sepolia",
          nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},
          rpcUrls:[GIWA_RPC],
          blockExplorerUrls:["https://sepolia-explorer.giwa.io"],
        }]});
      }else{
        throw error;
      }
    }
    const next=await selectedProvider.request({method:"eth_chainId"}) as string;
    const nextId=Number.parseInt(next,16);
    setChainId(nextId);
    if(walletAddress)await readBalances(selectedProvider,walletAddress,nextId);
  }
  async function connectWallet(){
    setWalletBusy(true);
    try{
      const selectedProvider=providerRef.current||window.ethereum;
      if(!selectedProvider){setNotice("No injected wallet found. Install MetaMask or Rabby, then retry.");setWalletBusy(false);return}
      providerRef.current=selectedProvider;setProvider(selectedProvider);
      const accounts=await selectedProvider.request({method:"eth_requestAccounts"}) as string[];
      if(!accounts?.length){setNotice("Wallet connection was not authorized.");setWalletBusy(false);return}
      const address=accounts[0];setWalletAddress(address);
      const chainHex=await selectedProvider.request({method:"eth_chainId"}) as string;
      const currentChain=Number.parseInt(chainHex,16);setChainId(currentChain);
      if(currentChain!==91342)await switchGiwa(selectedProvider);
      else await readBalances(selectedProvider,address,currentChain);
      setNotice(`Wallet connected: ${address.slice(0,6)}…${address.slice(-4)}`);
      setWalletOpen(true);
      const onAccounts=(...args:unknown[])=>{
        const next=(args[0] as string[]|undefined)||[];
        if(!next.length){setWalletAddress("");setEthBalance("");setWethBalance("");setChainId(null);setWalletOpen(false)}
        else{const address=next[0];setWalletAddress(address);if(providerRef.current)void readBalances(providerRef.current,address,chainId||91342)}
      };
      const onChain=(...args:unknown[])=>{const hex=String(args[0]);const next=Number.parseInt(hex,16);setChainId(next);if(walletAddress)void readBalances(selectedProvider,walletAddress,next)};
      selectedProvider.on?.("accountsChanged",onAccounts);
      selectedProvider.on?.("chainChanged",onChain);
    }catch(error){
      const code=(error as {code?:number})?.code;
      setNotice(code===4001?"Wallet connection rejected. Retry when ready.":code===-32002?"A wallet request is already pending. Open your wallet.":"Wallet connection could not be completed.");
    }finally{setWalletBusy(false)}
  }
  async function disconnectWallet(){
    setWalletAddress("");setEthBalance("");setWethBalance("");setChainId(null);setWalletOpen(false);setProvider(null);
    setNotice("Wallet disconnected from Polaris. Wallet-site permissions may still exist in the wallet.");
  }
  const results=activeScenario==="live"?[]:TOKENS.filter(t=>`${t.name} ${t.symbol} ${t.address}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="app-shell">
    <header className="topbar">
      <Link className="brand" href="/" aria-label="Polaris home"><NorthStar small/><span><b>Polaris</b><small>Launches rise from the dark.</small></span></Link>
      <nav className="primary-nav">
        {nav.map(([href,label])=><Link key={href} className={pathname===href?"active":""} href={href}>{label}</Link>)}
      </nav>
      <div className="header-actions">
        <button className="icon-button search-button" onClick={()=>setSearchOpen(true)} aria-label="Search">⌕</button>
        <Link className="create-button" href="/create">Create</Link>
        {walletAddress?<button className="wallet-button connected" onClick={()=>setWalletOpen(!walletOpen)}>{walletAddress.slice(0,6)}…{walletAddress.slice(-4)}</button>:<button className="wallet-button" onClick={connectWallet} disabled={walletBusy}>{walletBusy?"Connecting…":"Connect wallet"}</button>}
        <button className="more-button" onClick={()=>setMore(!more)} aria-expanded={more}>More</button>
      </div>
      {more && <div className="more-menu">
        <Link className="menu-primary" href="/terminal">Lifecycle terminal</Link>
        <Link className="menu-primary" href="/rewards">Points and rewards</Link>
        {Array.from(new Set(menuLinks.map(item=>item.group))).map(group=><section className="more-menu-group" key={group}><b>{group}</b>{menuLinks.filter(item=>item.group===group).map(item=><Link key={item.href} href={item.href} onClick={()=>setMore(false)}>{item.label}</Link>)}</section>)}
      </div>}
      {walletOpen && walletAddress && <div className="wallet-menu" role="dialog" aria-label="Wallet menu">
        <div className="wallet-menu-head"><b>Connected wallet</b><button onClick={()=>setWalletOpen(false)} aria-label="Close wallet menu">×</button></div>
        <code>{walletAddress}</code>
        <div className="wallet-network"><span>{chainId===91342?"GIWA Sepolia":"Wrong network"}</span><b>{chainId===91342?String(chainId):chainId??"Unknown"}</b></div>
        {chainId!==91342&&<button className="switch-network" onClick={()=>provider&&void switchGiwa(provider)}>Switch to GIWA Sepolia</button>}
        <div className="wallet-balances"><span>ETH<b>{ethBalance||"Unavailable"}</b></span><span>WETH<b>{wethBalance||"Unavailable"}</b></span></div>
        <Link href="/portfolio">Portfolio</Link><Link href="/activity">Activity</Link><Link href="/get-started">Funding help</Link>
        <button className="disconnect" onClick={disconnectWallet}>Disconnect</button>
      </div>}
    </header>
    <div className="modebar"><span className="demo-dot"/> {liveMode?"LIVE":"DEMO"} <b>GIWA Sepolia</b><span>91342</span><label>Preview scenario
      <select value={activeScenario} onChange={e=>changeScenario(e.target.value)}><option value="live">Live (On-Chain)</option>{!walletAddress&&<><option value="visitor">Visitor</option><option value="holder">Holder</option><option value="creator">Creator</option><option value="recipient">Release recipient</option><option value="operator">Operator</option></>}</select>
    </label></div>
    <WalletContext.Provider value={{provider:provider||providerRef.current,address:walletAddress,chainId,ethBalance,wethBalance}}>
      <main>{children}</main>
    </WalletContext.Provider>
    {notice && <div className="toast" role="status">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
    {searchOpen && <div className="dialog-backdrop" onMouseDown={()=>setSearchOpen(false)}><div className="search-dialog" onMouseDown={e=>e.stopPropagation()}>
      <div className="search-head"><span>Search Polaris</span><button onClick={()=>setSearchOpen(false)}>×</button></div>
      <input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, symbol or contract"/>
      <div className="search-results">{activeScenario==="live"?<p>Live launch search is available from the <Link href="/launches" onClick={()=>setSearchOpen(false)}>Launch index</Link>.</p>:results.map(t=><Link key={t.address} href={`/launch/91342/${t.address}`} onClick={()=>setSearchOpen(false)}><TokenMark token={t}/><span><b>{t.name}</b><small>{t.symbol} · GIWA Sepolia</small></span></Link>)}</div>
    </div></div>}
  </div>
}

export function TokenMark({token}:{token:Token}) {return <span className="token-mark" style={{"--token":token.color} as React.CSSProperties}><i>{token.symbol.slice(0,1)}</i></span>}

export function Metric({label,value,note}:{label:string,value:string,note?:string}){return <div className="metric"><span>{label}</span><b>{value}</b>{note&&<small>{note}</small>}</div>}

export function Progress({value,segments=true}:{value:number,segments?:boolean}){return <div className={`curve-progress ${segments?"segmented":""}`}><span style={{width:`${value}%`}}/></div>}
