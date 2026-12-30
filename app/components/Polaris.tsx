"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPublicClient, formatEther, formatUnits, http } from "viem";
import { giwaSepoliaPermissionless } from "@ammora-protocol/sdk";
import { GIWA_RPC } from "../../lib/live/giwa";
import { Address, StatusBadge } from "./ui";
import { RpcActivityToast } from "./States";

export type InjectedProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

export type PolarisNetwork = {
  slug: string;
  id: number;
  name: string;
  short: string;
  color: string;
  rpc: string;
  explorer: string;
  live: boolean;
};

export const WalletContext = createContext<{
  provider: InjectedProvider | null;
  address: string;
  chainId: number | null;
  ethBalance: string;
  wethBalance: string;
  network: PolarisNetwork;
  connect: () => void;
  connecting: boolean;
}>({ provider: null, address: "", chainId: null, ethBalance: "", wethBalance: "", network: {} as PolarisNetwork, connect: () => {}, connecting: false });

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

const GIWA_EXPLORER = "https://sepolia-explorer.giwa.io";
const NETWORK_STORAGE_KEY = "polaris-network-v1";

function envText(value: string | undefined) {
  return typeof value === "string" ? value.trim() : "";
}

// A network is live only when the build has its chain ID and RPC env values.
const BASE_RPC = envText(process.env.NEXT_PUBLIC_BASE_RPC_URL);
const BASE_EXPLORER = envText(process.env.NEXT_PUBLIC_BASE_EXPLORER_URL) || "https://basescan.org";
const ETHEREUM_RPC = envText(process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL);
const ETHEREUM_EXPLORER = envText(process.env.NEXT_PUBLIC_ETHEREUM_EXPLORER_URL) || "https://etherscan.io";
const ARBITRUM_RPC = envText(process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL);
const ARBITRUM_EXPLORER = envText(process.env.NEXT_PUBLIC_ARBITRUM_EXPLORER_URL) || "https://arbiscan.io";
const GIWA_MAINNET_ID = Number.parseInt(envText(process.env.NEXT_PUBLIC_GIWA_MAINNET_CHAIN_ID), 10);
const GIWA_MAINNET_RPC = envText(process.env.NEXT_PUBLIC_GIWA_MAINNET_RPC_URL);
const GIWA_MAINNET_EXPLORER = envText(process.env.NEXT_PUBLIC_GIWA_MAINNET_EXPLORER_URL);

export const NETWORKS: PolarisNetwork[] = [
  { slug: "giwa-sepolia", id: 91342, name: "GIWA Sepolia", short: "GIWA", color: "#64e6d2", rpc: GIWA_RPC, explorer: GIWA_EXPLORER, live: true },
  { slug: "base", id: 8453, name: "Base", short: "Base", color: "#68a0ff", rpc: BASE_RPC, explorer: BASE_EXPLORER, live: BASE_RPC.length > 0 },
  { slug: "ethereum", id: 1, name: "Ethereum", short: "ETH", color: "#ad82ff", rpc: ETHEREUM_RPC, explorer: ETHEREUM_EXPLORER, live: ETHEREUM_RPC.length > 0 },
  { slug: "arbitrum", id: 42161, name: "Arbitrum", short: "ARB", color: "#7de7aa", rpc: ARBITRUM_RPC, explorer: ARBITRUM_EXPLORER, live: ARBITRUM_RPC.length > 0 },
  { slug: "giwa-mainnet", id: Number.isFinite(GIWA_MAINNET_ID) ? GIWA_MAINNET_ID : 0, name: "GIWA Mainnet", short: "GIWA", color: "#ec79cf", rpc: GIWA_MAINNET_RPC, explorer: GIWA_MAINNET_EXPLORER, live: GIWA_MAINNET_RPC.length > 0 && Number.isFinite(GIWA_MAINNET_ID) && GIWA_MAINNET_ID > 0 },
];

export const DEFAULT_NETWORK = NETWORKS[0];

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

export function walletErrorMessage(error: unknown, action: string) {
  const code = (error as { code?: number })?.code;
  switch (code) {
    case 4001:
      return `${action} was rejected in the wallet. Nothing was sent.`;
    case -32002:
      return "A wallet request is already open. Open your wallet app to continue.";
    case 4900:
      return "The wallet is disconnected. Reconnect it and try again.";
    case 4901:
      return "The wallet is not on GIWA Sepolia. Switch or add the network, then try again.";
    case 4100:
      return "The wallet has not authorized this account. Connect again to approve it.";
    default:
      return `${action} could not be completed. Try again.`;
  }
}

const MENU_SECTIONS = [
  {
    id: "launchpad",
    title: "Launchpad & Launches",
    links: [
      { href: "/launches", label: "Explore Launches" },
      { href: "/terminal", label: "Token Launchpad" },
      { href: "/watchlist", label: "Watchlist" },
    ],
  },
  {
    id: "create",
    title: "Create & Manage",
    links: [
      { href: "/create", label: "Create a Token" },
      { href: "/creator", label: "Creator Dashboard" },
      { href: "/revenue", label: "Creator Revenue" },
    ],
  },
  {
    id: "pro",
    title: "Professional Tools",
    links: [
      { href: "/liquidity", label: "Liquidity Positions" },
      { href: "/vesting", label: "Vesting & Releases" },
      { href: "/portfolio?tab=rewards", label: "Rewards & Points" },
      { href: "/portfolio", label: "Portfolio" },
    ],
  },
  {
    id: "learn",
    title: "How It Works & Stats",
    links: [
      { href: "/get-started", label: "How It Works (Get Started)" },
      { href: "/activity", label: "Platform Activity & Stats" },
      { href: "/help", label: "Help & Guides" },
      { href: "/settings", label: "Settings" },
    ],
  },
] as const;

// Approved bottom navigation: exactly four tabs, in this order.
const NAV_ITEMS = [
  { href: "/", label: "Discover" },
  { href: "/trade", label: "Trade" },
  { href: "/launches", label: "Launches" },
  { href: "/portfolio", label: "Portfolio" },
] as const;

function isActiveRoute(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  // Token pages and the old terminal route belong to the Trade tab.
  if (href === "/trade") {
    return pathname === "/trade" || pathname === "/terminal" || pathname.startsWith("/launch/");
  }
  if (href === "/launches") return pathname === "/launches";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function TabIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    Discover: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm4.5 4.5-2.6 5.1-5.1 2.6 2.6-5.1 5.1-2.6Z",
    Trade: "M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3",
    Launches: "M12 3c3 1.5 5 4.5 5 8.5L14.5 15h-5L7 11.5C7 7.5 9 4.5 12 3Zm-2.5 12L8 19l2.5-1.5h3L16 19l-1.5-4",
    Portfolio: "M4 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 0a2 2 0 0 1 2-2h10v2m0 7h2",
  };
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? ""} />
    </svg>
  );
}

export function AppFooter() {
  return (
    <footer className="app-footer">
      <div className="app-footer-about">
        <b>Polaris Pad</b>
        <span>Launches rise from the dark. A no-code token launchpad on GIWA Sepolia testnet. Every number is read from the chain, and missing data is shown as missing.</span>
      </div>
      <nav aria-label="Footer">
        <Link href="/help">Help center</Link>
        <Link href="/get-started">Get started</Link>
        <Link href="/risk">Risk Disclaimer</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
        <a href="https://x.com/polaris_pad" target="_blank" rel="noreferrer noopener" aria-label="Polaris on X">X ↗</a>
      </nav>
    </footer>
  );
}

export function AppShell({children}:{children:React.ReactNode}) {
  const pathname=usePathname();
  const savedScenario=useStoredValue(LIVE_MODE_STORAGE_KEY,"live");
  // Preview scenarios are retired. The app always reads live on-chain data.
  const scenario="live";
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState("");
  const [more,setMore]=useState(false);
  const [openSection,setOpenSection]=useState<string>("");
  const [notice,setNotice]=useState("");
  const [provider,setProvider]=useState<InjectedProvider|null>(null);
  const [walletAddress,setWalletAddress]=useState("");
  const activeScenario=walletAddress?"live":scenario;
  const [chainId,setChainId]=useState<number|null>(null);
  const [ethBalance,setEthBalance]=useState("");
  const [wethBalance,setWethBalance]=useState("");
  const [walletOpen,setWalletOpen]=useState(false);
  const [networkOpen,setNetworkOpen]=useState(false);
  const savedNetworkSlug=useStoredValue(NETWORK_STORAGE_KEY,DEFAULT_NETWORK.slug);
  const activeNetwork=NETWORKS.find(net=>net.slug===savedNetworkSlug)??DEFAULT_NETWORK;
  const [walletBusy,setWalletBusy]=useState(false);
  const [switching,setSwitching]=useState(false);
  const providerRef=useRef<InjectedProvider|null>(null);
  const addressRef=useRef("");
  const chainRef=useRef<number|null>(null);
  const detachRef=useRef<(()=>void)|null>(null);

  // An old stored preview value must not keep a visitor on sample data.
  useEffect(()=>{
    if(savedScenario!=="live")setStoredValue(LIVE_MODE_STORAGE_KEY,"live");
  },[savedScenario]);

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
        if(!accounts?.length)return;
        const chainHex=await selectedProvider.request({method:"eth_chainId"}) as string;
        const currentChain=Number.parseInt(chainHex,16);
        providerRef.current=selectedProvider;
        setProvider(selectedProvider);
        setWalletAddress(accounts[0]);
        addressRef.current=accounts[0];
        setChainId(currentChain);
        chainRef.current=currentChain;
        attachWalletListeners(selectedProvider);
        await readBalances(selectedProvider,accounts[0],currentChain);
      }catch{
        // An unauthorized wallet stays disconnected until the user asks to connect.
      }
    },250);
    return()=>{
      window.clearTimeout(reconnectTimer);
      window.removeEventListener("eip6963:announceProvider",onProvider);
      detachRef.current?.();
      detachRef.current=null;
    };
  },[]);

  function clearWallet(message:string){
    addressRef.current="";
    chainRef.current=null;
    detachRef.current?.();
    detachRef.current=null;
    setWalletAddress("");
    setChainId(null);
    setEthBalance("");
    setWethBalance("");
    setWalletOpen(false);
    setProvider(null);
    providerRef.current=null;
    if(message)setNotice(message);
  }

  function attachWalletListeners(selected:InjectedProvider){
    detachRef.current?.();
    const onAccounts=(...args:unknown[])=>{
      const next=(args[0] as string[]|undefined)??[];
      if(!next.length){
        clearWallet("The wallet removed this account. Connect again to continue.");
        return;
      }
      addressRef.current=next[0];
      setWalletAddress(next[0]);
      const currentChain=chainRef.current;
      if(currentChain!==null)void readBalances(selected,next[0],currentChain);
    };
    const onChain=(...args:unknown[])=>{
      const next=Number.parseInt(String(args[0]),16);
      if(Number.isNaN(next))return;
      chainRef.current=next;
      setChainId(next);
      const address=addressRef.current;
      if(address){
        if(next===91342)void readBalances(selected,address,next);
        else{setEthBalance("");setWethBalance("")}
      }
      setNotice(next===91342?"Network changed to GIWA Sepolia.":"The wallet changed network. Switch to GIWA Sepolia to use live actions.");
    };
    const onDisconnect=()=>clearWallet("The wallet disconnected. Connect again to continue.");
    selected.on?.("accountsChanged",onAccounts);
    selected.on?.("chainChanged",onChain);
    selected.on?.("disconnect",onDisconnect);
    detachRef.current=()=>{
      selected.removeListener?.("accountsChanged",onAccounts);
      selected.removeListener?.("chainChanged",onChain);
      selected.removeListener?.("disconnect",onDisconnect);
    };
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
      setNotice("Live balance read is unavailable. Your wallet stays connected.");
    }
  }

  async function switchGiwa(selectedProvider:InjectedProvider){
    setSwitching(true);
    try{
      const chainHex=`0x${(91342).toString(16)}`;
      try{
        await selectedProvider.request({method:"wallet_switchEthereumChain",params:[{chainId:chainHex}]});
      }catch(error){
        if((error as {code?:number})?.code!==4902)throw error;
        await selectedProvider.request({method:"wallet_addEthereumChain",params:[{
          chainId:chainHex,
          chainName:"GIWA Sepolia",
          nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},
          rpcUrls:[GIWA_RPC],
          blockExplorerUrls:[GIWA_EXPLORER],
        }]});
      }
      const next=Number.parseInt(await selectedProvider.request({method:"eth_chainId"}) as string,16);
      if(next!==91342)throw new Error("The wallet did not switch to GIWA Sepolia.");
      chainRef.current=next;
      setChainId(next);
      if(addressRef.current)await readBalances(selectedProvider,addressRef.current,next);
      setNotice("Network switched to GIWA Sepolia (91342).");
    }catch(error){
      setNotice(walletErrorMessage(error,"Network switch"));
    }finally{
      setSwitching(false);
    }
  }

  async function connectWallet(){
    if(walletBusy)return;
    setWalletBusy(true);
    setNotice("");
    try{
      const selectedProvider=providerRef.current||window.ethereum;
      if(!selectedProvider){
        setNotice("This browser has no wallet. Open Polaris inside your wallet app, or install MetaMask or Rabby, then try again.");
        return;
      }
      const accounts=await selectedProvider.request({method:"eth_requestAccounts"}) as string[];
      if(!accounts?.length){
        setNotice("The wallet did not share an account. Open the wallet and approve the connection.");
        return;
      }
      providerRef.current=selectedProvider;
      setProvider(selectedProvider);
      const address=accounts[0];
      addressRef.current=address;
      setWalletAddress(address);
      const currentChain=Number.parseInt(await selectedProvider.request({method:"eth_chainId"}) as string,16);
      chainRef.current=currentChain;
      setChainId(currentChain);
      attachWalletListeners(selectedProvider);
      if(currentChain!==91342)await switchGiwa(selectedProvider);
      else await readBalances(selectedProvider,address,currentChain);
      setNotice(`Wallet connected: ${address.slice(0,6)}…${address.slice(-4)}`);
      setWalletOpen(true);
    }catch(error){
      setNotice(walletErrorMessage(error,"Wallet connection"));
    }finally{
      setWalletBusy(false);
    }
  }

  function disconnectWallet(){
    clearWallet("Wallet disconnected");
  }

  const searchButtonRef=useRef<HTMLButtonElement>(null);
  const walletButtonRef=useRef<HTMLButtonElement>(null);
  const moreButtonRef=useRef<HTMLButtonElement>(null);
  const networkButtonRef=useRef<HTMLButtonElement>(null);
  const walletMenuRef=useRef<HTMLDivElement>(null);
  const moreMenuRef=useRef<HTMLDivElement>(null);
  const networkMenuRef=useRef<HTMLDivElement>(null);

  // The selected network is a preference. A coming-soon choice keeps the
  // balance reads on GIWA Sepolia and shows an honest notice on /create.
  async function chooseNetwork(net:PolarisNetwork){
    setNetworkOpen(false);
    setStoredValue(NETWORK_STORAGE_KEY,net.slug);
    if(!net.live){
      setNotice(`${net.name} is coming soon. GIWA Sepolia is the only live network today.`);
      return;
    }
    const selectedProvider=provider||providerRef.current;
    if(!selectedProvider||!walletAddress){
      setNotice(`${net.name} selected. Connect a wallet to switch the wallet network.`);
      return;
    }
    if(chainRef.current===net.id){
      setNotice(`${net.name} is already the wallet network.`);
      return;
    }
    setSwitching(true);
    try{
      const chainHex=`0x${net.id.toString(16)}`;
      try{
        await selectedProvider.request({method:"wallet_switchEthereumChain",params:[{chainId:chainHex}]});
      }catch(error){
        if((error as {code?:number})?.code!==4902||!net.rpc)throw error;
        await selectedProvider.request({method:"wallet_addEthereumChain",params:[{
          chainId:chainHex,
          chainName:net.name,
          nativeCurrency:{name:"Ether",symbol:"ETH",decimals:18},
          rpcUrls:[net.rpc],
          blockExplorerUrls:net.explorer?[net.explorer]:[],
        }]});
      }
      const next=Number.parseInt(await selectedProvider.request({method:"eth_chainId"}) as string,16);
      if(next!==net.id)throw new Error(`The wallet did not switch to ${net.name}.`);
      chainRef.current=next;
      setChainId(next);
      if(addressRef.current)await readBalances(selectedProvider,addressRef.current,next);
      setNotice(`Network switched to ${net.name} (${net.id}).`);
    }catch(error){
      setNotice(walletErrorMessage(error,"Network switch"));
    }finally{
      setSwitching(false);
    }
  }

  // A status popup closes by itself after 4 seconds.
  useEffect(()=>{
    if(!notice)return;
    const timer=window.setTimeout(()=>setNotice(""),4000);
    return()=>window.clearTimeout(timer);
  },[notice]);

  // The wallet sheet, network list and menu close when the user taps outside them.
  useEffect(()=>{
    if(!walletOpen&&!more&&!networkOpen)return;
    function onOutside(event:PointerEvent){
      const target=event.target as Node|null;
      if(!target)return;
      if(walletOpen&&!walletMenuRef.current?.contains(target)&&!walletButtonRef.current?.contains(target))setWalletOpen(false);
      if(more&&!moreMenuRef.current?.contains(target)&&!moreButtonRef.current?.contains(target))setMore(false);
      if(networkOpen&&!networkMenuRef.current?.contains(target)&&!networkButtonRef.current?.contains(target))setNetworkOpen(false);
    }
    document.addEventListener("pointerdown",onOutside);
    return()=>document.removeEventListener("pointerdown",onOutside);
  },[walletOpen,more,networkOpen]);

  // Escape closes the open panel and puts focus back on its trigger.
  useEffect(()=>{
    if(!searchOpen&&!walletOpen&&!more&&!networkOpen)return;
    function onKeyDown(event:KeyboardEvent){
      if(event.key!=="Escape")return;
      if(searchOpen){setSearchOpen(false);searchButtonRef.current?.focus();return}
      if(networkOpen){setNetworkOpen(false);networkButtonRef.current?.focus();return}
      if(walletOpen){setWalletOpen(false);walletButtonRef.current?.focus();return}
      if(more){setMore(false);moreButtonRef.current?.focus()}
    }
    window.addEventListener("keydown",onKeyDown);
    return()=>window.removeEventListener("keydown",onKeyDown);
  },[searchOpen,walletOpen,more,networkOpen]);

  const results=activeScenario==="live"?[]:TOKENS.filter(t=>`${t.name} ${t.symbol} ${t.address}`.toLowerCase().includes(query.toLowerCase()));
  const networkOk=chainId===91342;

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="topbar">
      <Link className="brand" href="/" aria-label="Polaris home"><NorthStar small/><span><b>Polaris</b><small>Launches rise from the dark.</small></span></Link>
      <nav className="primary-nav" aria-label="Primary">
        {NAV_ITEMS.map((item)=><Link key={item.href} className={isActiveRoute(pathname,item.href)?"active":""} href={item.href} aria-current={isActiveRoute(pathname,item.href)?"page":undefined}><TabIcon name={item.label}/><span>{item.label}</span></Link>)}
      </nav>
      <div className="header-actions">
        <button ref={searchButtonRef} className="icon-button search-button" onClick={()=>{setSearchOpen(true);setMore(false)}} aria-label="Search tokens">⌕</button>
        <Link className="create-button" href="/create">Create</Link>
        <div className="header-network-wrap">
          <button ref={networkButtonRef} type="button" className={`header-network${networkOk||!walletAddress?"":" wrong"}${activeNetwork.live?"":" soon"}`} aria-expanded={networkOpen} aria-controls="network-menu" aria-haspopup="menu" aria-label={`Network: ${activeNetwork.name}. Change network`} title="Change network" onClick={()=>{setNetworkOpen(!networkOpen);setMore(false);setWalletOpen(false)}}>
            <i className="network-icon" aria-hidden="true"/>
            <span className="network-full">{activeNetwork.name}</span>
            <span className="network-short">{activeNetwork.short}</span>
            <span className="network-caret" aria-hidden="true">⌄</span>
          </button>
          {networkOpen && <div className="network-menu" id="network-menu" role="menu" aria-label="Select network" ref={networkMenuRef}>
            <p className="network-menu-title">Select network</p>
            {NETWORKS.map(net=>{
              const selected=net.slug===activeNetwork.slug;
              return <button key={net.slug} type="button" role="menuitemradio" aria-checked={selected} className={`network-option${selected?" selected":""}${net.live?"":" soon"}`} onClick={()=>void chooseNetwork(net)} disabled={switching&&selected}>
                <i className="network-option-dot" style={{background:net.color}} aria-hidden="true"/>
                <span className="network-option-text"><b>{net.name}</b></span>
                <span className={`network-option-tag${net.live?" live":""}`}>{net.live?"Live":"Coming soon"}</span>
              </button>;
            })}
          </div>}
        </div>
        {walletAddress
          ?<button ref={walletButtonRef} className="wallet-button connected" onClick={()=>{setWalletOpen(!walletOpen);setMore(false)}} aria-expanded={walletOpen} aria-controls="wallet-menu" aria-label={`Wallet ${walletAddress}, ${networkOk?"GIWA Sepolia":"wrong network"}`}>
            <span className="wallet-dot" style={networkOk?undefined:{background:"#e6c978",boxShadow:"0 0 8px rgba(230,201,120,.8)"}} aria-hidden="true"/>
            {walletAddress.slice(0,4)}…{walletAddress.slice(-2)}
          </button>
          :<button className="wallet-button" onClick={()=>void connectWallet()} disabled={walletBusy} aria-busy={walletBusy}>{walletBusy?"Connecting…":"Connect"}</button>}
        <button ref={moreButtonRef} className="more-button menu-toggle" onClick={()=>{setMore(!more);setWalletOpen(false)}} aria-expanded={more} aria-controls="more-menu" aria-label="Menu"><span className="menu-bars" aria-hidden="true"><i/><i/><i/></span></button>
      </div>
    </header>
    {/* Wrong-network banner: shown whenever the connected wallet is not on GIWA Sepolia. */}
    {walletAddress && chainId !== null && chainId !== 91342 && <div className="network-banner" role="alert">
      <span><b>Wrong network</b> · Your wallet is on chain {chainId}. GIWA Sepolia (91342) is needed for live actions.</span>
      <button type="button" onClick={()=>provider&&void switchGiwa(provider)} disabled={switching} aria-busy={switching}>{switching?"Switching…":"Switch to GIWA"}</button>
    </div>}
      {more && <div className="more-menu" id="more-menu" ref={moreMenuRef}>
        <button className="menu-primary" onClick={()=>{setMore(false);setSearchOpen(true)}}>Search tokens</button>
        <div className="menu-accordion">
          {MENU_SECTIONS.map(section=>{
            const open=openSection===section.id;
            return <div className={`menu-section${open?" open":""}`} key={section.id}>
              <button className="menu-section-head" aria-expanded={open} aria-controls={`menu-panel-${section.id}`} onClick={()=>setOpenSection(open?"":section.id)}>
                <span>{section.title}</span>
                <span className="menu-chevron" aria-hidden="true">⌄</span>
              </button>
              {open && <div className="menu-section-panel" id={`menu-panel-${section.id}`}>
                {section.links.map(link=><Link key={link.href} href={link.href} onClick={()=>setMore(false)}>{link.label}</Link>)}
              </div>}
            </div>;
          })}
        </div>
      </div>}
      {walletOpen && walletAddress && <div className="wallet-menu" id="wallet-menu" ref={walletMenuRef} role="dialog" aria-label="Wallet" aria-modal="false">
        <div className="wallet-menu-head"><b>Wallet</b><button onClick={()=>setWalletOpen(false)} aria-label="Close wallet menu">×</button></div>
        <div style={{marginTop:"10px"}}><Address value={walletAddress} label="wallet address" explorerUrl={`${GIWA_EXPLORER}/address/${walletAddress}`}/></div>
        <div className="wallet-network" style={{marginTop:"12px"}}>
          <span>Network</span>
          <StatusBadge tone={networkOk?"live":"warn"}>{networkOk?"GIWA Sepolia":chainId?`Chain ${chainId}`:"Unknown"}</StatusBadge>
        </div>
        {!networkOk&&<button className="switch-network" onClick={()=>provider&&void switchGiwa(provider)} disabled={switching} aria-busy={switching}>{switching?"Switching…":"Switch to GIWA Sepolia"}</button>}
        <div className="wallet-balances"><span>ETH<b>{ethBalance||(networkOk?"Unavailable":"Wrong network")}</b></span><span>WETH<b>{wethBalance||(networkOk?"Unavailable":"Wrong network")}</b></span></div>
        <small style={{display:"block",color:"#8f96ad",fontSize:"11px",lineHeight:"1.5"}}>{networkOk?"Balances read from the GIWA Sepolia RPC.":"Live actions need GIWA Sepolia."}</small>
        <Link href="/portfolio" onClick={()=>setWalletOpen(false)}>Portfolio</Link>
        <Link href="/activity" onClick={()=>setWalletOpen(false)}>Activity</Link>
        <Link href="/get-started" onClick={()=>setWalletOpen(false)}>Funding help</Link>
        <button className="disconnect" onClick={disconnectWallet}>Disconnect</button>
        <small style={{display:"block",marginTop:"10px",color:"#8f96ad",fontSize:"11px",lineHeight:"1.5"}}>Disconnecting here does not revoke the wallet-site permission inside your wallet app.</small>
      </div>}
    <WalletContext.Provider value={{provider:provider||providerRef.current,address:walletAddress,chainId,ethBalance,wethBalance,network:activeNetwork,connect:()=>void connectWallet(),connecting:walletBusy}}>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </WalletContext.Provider>
    <nav className="bottom-nav" aria-label="Primary mobile">
      {NAV_ITEMS.map((item)=><Link key={item.href} href={item.href} className={isActiveRoute(pathname,item.href)?"active":""} aria-current={isActiveRoute(pathname,item.href)?"page":undefined}><TabIcon name={item.label}/><span>{item.label}</span></Link>)}
    </nav>
    {pathname !== "/" && <AppFooter/>}
    {notice && <div className="toast" role="status"><span style={{paddingRight:"12px"}}>{notice}</span><button onClick={()=>setNotice("")} aria-label="Dismiss message">×</button></div>}
    <RpcActivityToast/>
    {searchOpen && <div className="dialog-backdrop" onMouseDown={()=>setSearchOpen(false)}><div className="search-dialog" onMouseDown={e=>e.stopPropagation()} role="dialog" aria-label="Search Polaris">
      <div className="search-head"><span>Search Polaris</span><button onClick={()=>setSearchOpen(false)} aria-label="Close search">×</button></div>
      <input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, symbol or contract" aria-label="Search token name, symbol or contract"/>
      <div className="search-results">{activeScenario==="live"?<p>Live launch search is available from the <Link href="/launches" onClick={()=>setSearchOpen(false)}>Launch index</Link>.</p>:results.map(t=><Link key={t.address} href={`/launch/91342/${t.address}`} onClick={()=>setSearchOpen(false)}><TokenMark token={t}/><span><b>{t.name}</b><small>{t.symbol} · GIWA Sepolia</small></span></Link>)}</div>
    </div></div>}
  </div>
}

export function TokenMark({token}:{token:Token}) {return <span className="token-mark" style={{"--token":token.color} as React.CSSProperties}><i>{token.symbol.slice(0,1)}</i></span>}

export function Metric({label,value,note}:{label:string,value:string,note?:string}){return <div className="metric"><span>{label}</span><b>{value}</b>{note&&<small>{note}</small>}</div>}

export function Progress({value,segments=true}:{value:number,segments?:boolean}){return <div className={`curve-progress ${segments?"segmented":""}`}><span style={{width:`${value}%`}}/></div>}
