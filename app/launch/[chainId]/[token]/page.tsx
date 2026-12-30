"use client";

import { useParams } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
} from "lightweight-charts";
import type { UTCTimestamp } from "lightweight-charts";
import {
  AmmoraV4LaunchCurveClient,
  classifyAmmoraV4ExactInputFill,
  parseAmmoraV4SwapReceipt,
  planERC20Approvals,
} from "@ammora-protocol/sdk";
import {
  encodeFunctionData,
  formatUnits,
  getAddress,
  isAddress,
  parseUnits,
  toHex,
  type Address,
  type Hex,
} from "viem";
import {
  AppShell,
  Progress,
  TOKENS,
  TokenMark,
  WETH_ADDRESS,
  WalletContext,
} from "../../../components/Polaris";
import {
  createGiwaPublicClient,
  GIWA_CHAIN,
  GIWA_CHAIN_ID,
  LIVE_ERC20_ABI,
} from "../../../../lib/live/giwa";
import { Address as AddressControl, StatusBadge } from "../../../components/ui";
import CandleChart from "../../../components/CandleChart";
import { DetailSkeleton, EmptyState, LoadingNote, RiskNote, rememberRecentToken } from "../../../components/States";

type LiveLaunch = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  chainId: number;
  blockNumber: string;
  token: { address: Address; name: string; symbol: string; decimals: number };
  curveAddress: Address;
  creatorAddress: Address;
  protocolVersion: number;
  configId: string;
  factoryAddress: Address;
  feePolicyAddress: Address;
  configRegistryAddress: Address;
  indexedStatus: string;
  curveStatus: number;
  curveStatusLabel: string;
  baseReserve: string;
  quoteReserve: string;
  migrationQuoteThreshold: string;
  quoteToken: { address: Address; name: string; symbol: string; decimals: number };
  canonicalPool: Address;
  tradeCandidate: boolean;
  executionReason: string | null;
  stateBlock: string;
  venue?: "bonding-curve" | "graduated-pool";
  spotPrice?: string | null;
  totalSupply?: string;
  totalSupplyText?: string;
  marketCapQuote?: string | null;
  volumeQuote?: string | null;
  priceChange24h?: number | null;
  priceChange24hReason?: string | null;
  tradeCount?: number;
  configHash?: string;
  tradesCoveredFromBlock?: string;
  tradesCoveredToBlock?: string;
  tradesComplete?: boolean;
  recentTrades: LiveTrade[];
};

type LiveTrade = {
  isBuy: boolean;
  baseAmount: string;
  quoteAmount: string;
  feeAmount: string;
  blockNumber: string;
  blockTimestamp?: string | null;
  transactionHash: Hex;
  logIndex: number;
  traderAddress: Address;
};

type CurveSwapPlan = Awaited<ReturnType<AmmoraV4LaunchCurveClient["planSwapExactInput"]>>;
type ApprovalPlans = Awaited<ReturnType<typeof planERC20Approvals>>;
type TradeReview = {
  plan: CurveSwapPlan;
  approvalPlans: ApprovalPlans;
  amountIn: bigint;
  deadline: bigint;
  inputToken: Address;
  inputSymbol: string;
  inputDecimals: number;
  outputSymbol: string;
  outputDecimals: number;
  baseForQuote: boolean;
  direction: "Buy" | "Sell";
  slippageBps: number;
  // Native ETH mode: wrap ETH to WETH before a buy, or unwrap WETH to ETH after a sell.
  ethMode: boolean;
  wrapAmount: bigint;
};

/** Minimal WETH interface for wrapping native ETH and unwrapping WETH. */
const WETH_ABI = [
  { type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] },
  { type: "function", name: "withdraw", stateMutability: "nonpayable", inputs: [{ name: "amount", type: "uint256" }], outputs: [] },
] as const;

type QuoteResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  tradeable?: boolean;
  executionReason?: string | null;
  inputSymbol?: string;
  outputSymbol?: string;
  inputDecimals?: number;
  outputDecimals?: number;
  inputBalanceText?: string;
  side?: "buy" | "sell";
  hasAccount?: boolean;
  emptyAmount?: boolean;
  blockedReason?: string;
  asOfBlock?: string;
  priceImpactPct?: number | null;
  priceImpactWarning?: boolean;
  impactWarningPct?: number;
  quote?: {
    amountOutText: string;
    minimumAmountOutText: string;
    feeText: string;
    executable: boolean;
    fill: string;
    note: string | null;
    asOfBlock: string;
  } | null;
};

function sameReviewedQuote(left: TradeReview, right: TradeReview) {
  return left.direction === right.direction
    && left.ethMode === right.ethMode
    && left.inputToken.toLowerCase() === right.inputToken.toLowerCase()
    && left.amountIn === right.amountIn
    && left.deadline === right.deadline
    && left.plan.quote.amountOut === right.plan.quote.amountOut
    && left.plan.quote.minimumAmountOut === right.plan.quote.minimumAmountOut
    && left.plan.quote.fee === right.plan.quote.fee
    && left.plan.quote.amountLeft === right.plan.quote.amountLeft;
}

const formatRaw = (value: bigint, decimals: number, precision = 6) => {
  const formatted = formatUnits(value, decimals);
  const [whole, fraction = ""] = formatted.split(".");
  return fraction ? `${whole}.${fraction.slice(0, precision).replace(/0+$/, "") || "0"}` : whole;
};

/** Formats a ratio of curve reserves. Returns a dash when the value is not usable. */
function formatRatio(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (value >= 1) return value.toLocaleString(undefined, { maximumFractionDigits: 4 });
  // Launch tokens trade at tiny prices, so small values keep their significant digits.
  if (value < 0.000001) return value.toExponential(4);
  return value.toPrecision(6).replace(/0+$/, "").replace(/\.$/, "") || "0";
}

/** Short number for a headline stat. Returns an em dash for a missing value. */
function formatCompact(value: string | null | undefined) {
  if (!value) return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  if (numeric === 0) return "0";
  if (numeric < 0.000001) return numeric.toExponential(4);
  return numeric.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

/** Price of one indexed trade, in quote units per base unit. */
function tradePrice(trade: LiveTrade, baseDecimals: number, quoteDecimals: number) {
  const base = Number(formatUnits(BigInt(trade.baseAmount), baseDecimals));
  const quote = Number(formatUnits(BigInt(trade.quoteAmount), quoteDecimals));
  return base > 0 ? quote / base : NaN;
}

/** Oldest trade first, ordered by block number then log index. */
function sortTrades(trades: LiveTrade[]) {
  return [...trades].sort((left, right) => {
    const byBlock = BigInt(left.blockNumber) - BigInt(right.blockNumber);
    if (byBlock !== BigInt(0)) return byBlock > BigInt(0) ? 1 : -1;
    return left.logIndex - right.logIndex;
  });
}

function DemoTokenDetail({ token }: { token: (typeof TOKENS)[number] }) {
  const [tab, setTab] = useState("Chart");
  const [side, setSide] = useState("Buy");
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = createChart(chartRef.current, {
      width: chartRef.current.clientWidth,
      height: chartRef.current.clientHeight || 360,
      layout: { background: { color: "transparent" }, textColor: "#8f96ad" },
      grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,.08)", minimumWidth: 78 },
      timeScale: { borderColor: "rgba(255,255,255,.08)", timeVisible: true, fixLeftEdge: true, fixRightEdge: true },
    });
    const candle = chart.addSeries(CandlestickSeries, {
      priceFormat: { type: "price", precision: 6, minMove: 0.000001 },
      upColor: "#64d9c5",
      downColor: "#d879a8",
      borderUpColor: "#64d9c5",
      borderDownColor: "#d879a8",
      wickUpColor: "#64d9c5",
      wickDownColor: "#d879a8",
    });
    const seed = Date.UTC(2026, 11, 1) / 1000;
    const values: { time: UTCTimestamp; open: number; high: number; low: number; close: number }[] = [];
    let price = 0.0002 + token.progress * 0.000002;
    for (let i = 0; i < 80; i++) {
      const open = price;
      price = open * (1 + (((i * 17) % 11) - 5) * 0.002);
      values.push({
        time: (seed + i * 3600) as UTCTimestamp,
        open,
        high: Math.max(open, price) * 1.004,
        low: Math.min(open, price) * 0.996,
        close: price,
      });
    }
    candle.setData(values);
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 }, visible: false });
    volume.setData(values.map((value, i) => ({
      time: value.time,
      value: 40 + i * 3 + (i % 7) * 12,
      color: i % 2 ? "rgba(100,217,197,.5)" : "rgba(216,121,168,.5)",
    })));
    chart.timeScale().fitContent();
    const resize = () => chart.applyOptions({ width: chartRef.current?.clientWidth });
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.remove();
    };
  }, [token.address, token.progress]);

  return <AppShell><div className="page detail-page">
    <div className="live-status">DEMO SAMPLE · prices, candles, activity and quotes below are illustrative. No live transaction can be submitted from this page.</div>
    <div className="detail-head">
      <div className="identity">
        <TokenMark token={token}/>
        <div>
          <h1>{token.name} <span>{token.symbol}</span></h1>
          <span className="identity-meta">GIWA Sepolia · {token.address.slice(0,10)}…</span>
        </div>
      </div>
      <div className="detail-stats">
        <b>{token.price} WETH</b>
        <span className={token.change.startsWith("-") ? "negative" : "positive"}>{token.change}</span>
        <span>{token.phase}</span>
        <span>Sample record</span>
      </div>
    </div>
    <div className="detail-grid">
      <section className="research">
        <div className="chart-card">
          <div className="chart-toolbar"><div>{["1m","5m","1h","4h","1D"].map((item,i)=><button className={i===2?"active":""} key={item}>{item}</button>)}</div><span>DEMO · illustrative candles</span></div>
          <div className="chart" ref={chartRef}/>
        </div>
        <div className="research-tabs">{["Chart","Trades","Holders","About","Releases"].map(item=><button key={item} className={tab===item?"active":""} onClick={()=>setTab(item)}>{item}</button>)}</div>
      <div className="research-content">
        {tab==="Chart" ? <p className="panel-note">Candles above are illustrative. This demo record has no on-chain trade history.</p>
          : tab==="About" ? <div className="about-grid"><div><span>Quote asset</span><b>WETH · sample data</b></div><div><span>Sample market cap</span><b>{token.cap}</b></div><div><span>Sample 24h volume</span><b>{token.volume}</b></div><div><span>Curve status</span><b>{token.phase} · sample</b></div></div>
            : <div className="info-list"><b>{tab} are not available for this DEMO sample</b><span>Polaris shows no {tab.toLowerCase()} for a sample record. Open a live GIWA launch to read curve state from the chain.</span></div>}
      </div>
      </section>
      <aside className="trade-panel">
        <div className="trade-tabs">{["Buy","Sell"].map(item=><button className={side===item?"active":""} onClick={()=>setSide(item)} key={item}>{item}</button>)}</div>
        <p className="panel-note">DEMO sample · no quote, balance or transaction is available.</p>
        <div className="quote-lines"><span>Expected receive<b>Not available</b></span><span>Fee<b>Not available</b></span><span>Slippage<b>Not available</b></span></div>
        <button className="review-button" disabled>DEMO only · trading disabled</button>
        <div className="graduation"><span>Sample curve progress</span><b>{token.progress}% · illustrative</b><Progress value={token.progress}/><small>{token.phase}</small></div>
      </aside>
    </div>
  </div></AppShell>;
}

function LiveTokenInner({ tokenAddress }: { tokenAddress: Address }) {
  const wallet = useContext(WalletContext);
  const [launch, setLaunch] = useState<LiveLaunch | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "blocked">("loading");
  const [loadError, setLoadError] = useState("");
  const [side, setSide] = useState<"Buy" | "Sell">("Buy");
  const [amount, setAmount] = useState("");
  const [slippageBps, setSlippageBps] = useState(100);
  const [review, setReview] = useState<TradeReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "ok" | "error">("info");
  const [transactionHash, setTransactionHash] = useState("");
  const [unresolvedTransaction, setUnresolvedTransaction] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [readAt, setReadAt] = useState("");
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteState, setQuoteState] = useState<"idle" | "loading" | "ready" | "blocked">("idle");
  const [quoteError, setQuoteError] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  // WETH is the curve quote asset. ETH mode wraps ETH before a buy and unwraps WETH after a sell.
  const [assetMode, setAssetMode] = useState<"WETH" | "ETH">("WETH");
  const [nativeBalance, setNativeBalance] = useState<bigint | null>(null);
  // Only trust a quote for the side that is selected now. A quote for the other side shows the wrong balance.
  const currentQuote = quote && quote.side === side.toLowerCase() ? quote : null;
  const quoteIsWeth = launch?.quoteToken.symbol === "WETH";
  const ethMode = quoteIsWeth && assetMode === "ETH";

  // Native ETH balance for the wallet, refreshed after wraps, unwraps and trades.
  useEffect(() => {
    if (!wallet.address || wallet.chainId !== GIWA_CHAIN_ID) {
      setNativeBalance(null);
      return;
    }
    let active = true;
    const client = createGiwaPublicClient();
    client.getBalance({ address: getAddress(wallet.address) })
      .then((value) => { if (active) setNativeBalance(value); })
      .catch(() => { if (active) setNativeBalance(null); });
    return () => { active = false; };
  }, [wallet.address, wallet.chainId, reloadKey]);

  // Save this token so the Trade picker can show it under Recent.
  useEffect(() => {
    rememberRecentToken(tokenAddress);
  }, [tokenAddress]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoadState("loading");
      setLoadError("");
      try {
        const url = new URL("/api/live/launch", window.location.origin);
        url.searchParams.set("token", tokenAddress);
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const data = await response.json() as LiveLaunch;
        if (!response.ok || data.status !== "ready") {
          throw new Error(data.reason || data.error || "Live launch could not be authenticated.");
        }
        setLaunch(data);
        setReadAt(new Date().toLocaleString());
        setLoadState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Live launch could not be authenticated.");
        setLoadState("blocked");
      }
    }
    void load();
    return () => controller.abort();
  }, [tokenAddress, reloadKey]);

  // Read-only quote from the curve. No wallet signature, no transaction.
  useEffect(() => {
    if (!launch) return;
    // Do not add a quote request to the first page load. It starts once an
    // amount is entered or a wallet is connected for balance reads.
    if (!amount.trim() && !wallet.address) {
      setQuote(null);
      setQuoteState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setQuoteState("loading");
      setQuoteError("");
      try {
        const url = new URL("/api/live/quote", window.location.origin);
        url.searchParams.set("token", tokenAddress);
        url.searchParams.set("side", side.toLowerCase());
        url.searchParams.set("slippageBps", String(slippageBps));
        if (amount.trim()) url.searchParams.set("amount", amount.trim());
        if (wallet.address) url.searchParams.set("account", wallet.address);
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const body = (await response.json()) as QuoteResponse;
        if (controller.signal.aborted) return;
        if (body.status !== "ready") {
          throw new Error(body.reason || body.error || "The curve quote failed.");
        }
        setQuote(body);
        setQuoteState("ready");
        if (body.blockedReason && amount.trim()) setQuoteError(body.blockedReason);
      } catch (error) {
        if (controller.signal.aborted) return;
        setQuote(null);
        setQuoteError(error instanceof Error ? error.message : "The curve quote failed.");
        setQuoteState("blocked");
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [launch, tokenAddress, side, amount, slippageBps, wallet.address, reloadKey]);

  function usePercent(percent: number) {
    const balanceText = side === "Buy" && ethMode
      ? (nativeBalance !== null ? formatUnits(nativeBalance, 18) : "")
      : currentQuote?.inputBalanceText;
    if (!balanceText) {
      setMessageTone("error");
      setMessage("Connect a wallet on GIWA Sepolia to read your balance.");
      return;
    }
    const value = (Number(balanceText) * percent) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      setMessageTone("error");
      setMessage(`The wallet holds no ${side === "Buy" ? (ethMode ? "ETH" : launch?.quoteToken.symbol ?? "input") : launch?.token.symbol ?? "token"} balance to use.`);
      return;
    }
    const decimals = Math.min(8, currentQuote?.inputDecimals ?? 8);
    setAmount(value.toFixed(decimals).replace(/\.?0+$/, ""));
    setReview(null);
    setMessage("");
  }

  async function buildReview(direction: "Buy" | "Sell", amountText: string, reviewedDeadline?: bigint, bps = slippageBps): Promise<TradeReview> {
    if (!launch || !launch.tradeCandidate) {
      throw new Error(launch?.executionReason || "This curve is not eligible for live trading.");
    }
    if (!wallet.provider || !wallet.address || wallet.chainId !== GIWA_CHAIN_ID) {
      throw new Error("Connect a wallet on GIWA Sepolia (chain 91342) before preparing a live quote.");
    }
    const requestedChain = String(await wallet.provider.request({ method: "eth_chainId" }));
    if (Number.parseInt(requestedChain, 16) !== GIWA_CHAIN_ID) {
      throw new Error("The injected wallet is no longer on GIWA Sepolia.");
    }
    const account = getAddress(wallet.address);
    const publicClient = createGiwaPublicClient();
    const rpcChainId = await publicClient.getChainId();
    if (rpcChainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${rpcChainId}.`);
    }
    const curveClient = new AmmoraV4LaunchCurveClient(publicClient, launch.curveAddress, {
      launchFactory: launch.factoryAddress,
      feePolicy: launch.feePolicyAddress,
    });
    const state = await curveClient.getState();
    if (state.status !== 1 || state.baseToken.toLowerCase() !== tokenAddress.toLowerCase()
      || state.quoteToken.toLowerCase() !== launch.quoteToken.address.toLowerCase()) {
      throw new Error("The on-chain V4 curve changed or is not in the Trading state. Refresh and review again.");
    }
    const baseForQuote = direction === "Sell";
    const inputToken = baseForQuote ? state.baseToken : state.quoteToken;
    const [inputDecimals, inputSymbol, outputDecimals, outputSymbol, balance] = await Promise.all([
      publicClient.readContract({ address: inputToken, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address: inputToken, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({
        address: baseForQuote ? state.quoteToken : state.baseToken,
        abi: LIVE_ERC20_ABI,
        functionName: "decimals",
      }),
      publicClient.readContract({
        address: baseForQuote ? state.quoteToken : state.baseToken,
        abi: LIVE_ERC20_ABI,
        functionName: "symbol",
      }),
      publicClient.readContract({
        address: inputToken,
        abi: LIVE_ERC20_ABI,
        functionName: "balanceOf",
        args: [account],
      }),
    ]);
    const amountIn = parseUnits(amountText, inputDecimals);
    if (amountIn <= BigInt(0)) throw new Error("Enter an amount greater than zero.");
    // In ETH mode a buy wraps ETH to WETH first. Only the shortfall gets wrapped.
    let wrapAmount = BigInt(0);
    if (direction === "Buy" && ethMode) {
      if (balance < amountIn) wrapAmount = amountIn - balance;
      const native = await publicClient.getBalance({ address: account });
      if (native < wrapAmount) {
        throw new Error(`Insufficient ETH balance. You need ${formatRaw(wrapAmount, 18)} ETH to wrap for this buy.`);
      }
    } else if (balance < amountIn) {
      throw new Error(`Insufficient ${inputSymbol} balance for this exact input.`);
    }

    const block = await publicClient.getBlock({ blockTag: "latest" });
    const deadline = reviewedDeadline ?? block.timestamp + BigInt(300);
    if (deadline <= block.timestamp) {
      throw new Error("The reviewed quote deadline expired. Prepare a new quote before any wallet action.");
    }
    const plan = await curveClient.planSwapExactInput({
      includedAmountIn: amountIn,
      baseForQuote,
      allowPartialFill: false,
      slippageBps: bps,
      recipient: account,
      deadline,
    });
    const fill = classifyAmmoraV4ExactInputFill(plan.quote, baseForQuote);
    if (fill.kind !== "full" || plan.quote.amountOut <= BigInt(0)) {
      throw new Error(`This order would be ${fill.kind}; only a full, non-zero V4 curve fill is enabled.`);
    }
    if (plan.approvalRequirements.length !== 1
      || plan.approvalRequirement.token.toLowerCase() !== inputToken.toLowerCase()
      || plan.approvalRequirement.spender.toLowerCase() !== launch.curveAddress.toLowerCase()
      || plan.approvalRequirement.amount !== amountIn) {
      throw new Error("The SDK approval requirement did not match the reviewed input asset and amount.");
    }
    const approvalPlans = await planERC20Approvals(publicClient, account, plan.approvalRequirements);
    return {
      plan,
      approvalPlans,
      amountIn,
      deadline,
      inputToken,
      inputSymbol,
      inputDecimals,
      outputSymbol,
      outputDecimals,
      baseForQuote,
      direction,
      slippageBps: bps,
      ethMode,
      wrapAmount,
    };
  }

  async function assertWalletStillMatches(account: Address) {
    if (!wallet.provider) throw new Error("Injected wallet is no longer connected.");
    const [accounts, chainHex] = await Promise.all([
      wallet.provider.request({ method: "eth_accounts" }) as Promise<string[]>,
      wallet.provider.request({ method: "eth_chainId" }) as Promise<string>,
    ]);
    if (Number.parseInt(chainHex, 16) !== GIWA_CHAIN_ID
      || !accounts?.[0]
      || accounts[0].toLowerCase() !== account.toLowerCase()) {
      throw new Error("Wallet account or network changed. No transaction was sent; refresh and review again.");
    }
  }

  async function sendAndVerify(transaction: { to: Address; data: `0x${string}`; value?: bigint }, account: Address) {
    if (!wallet.provider) throw new Error("Injected wallet is no longer connected.");
    const publicClient = createGiwaPublicClient();
    const rpcChainId = await publicClient.getChainId();
    if (rpcChainId !== GIWA_CHAIN_ID) throw new Error("GIWA RPC chain changed; no transaction was sent.");
    await assertWalletStillMatches(account);
    await publicClient.call({
      account,
      to: transaction.to,
      data: transaction.data,
      value: transaction.value ?? BigInt(0),
    });
    const submittedHash = await wallet.provider.request({
      method: "eth_sendTransaction",
      params: [{
        from: account,
        to: transaction.to,
        data: transaction.data,
        value: toHex(transaction.value ?? BigInt(0)),
      }],
    });
    if (typeof submittedHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(submittedHash)) {
      throw new Error("The wallet did not return a valid transaction hash.");
    }
    const hash = submittedHash as Hex;
    setTransactionHash(hash);
    setUnresolvedTransaction(true);
    let receipt;
    try {
      receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "receipt read failed";
      throw new Error(`Transaction ${hash} was submitted, but receipt status is unresolved (${detail}). Check the explorer before any further action; Polaris will not resubmit it.`);
    }
    if (receipt.status !== "success") {
      setUnresolvedTransaction(false);
      throw new Error(`Transaction ${hash} reverted. Do not retry without checking the receipt.`);
    }
    const canonicalBlock = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    if (canonicalBlock.hash !== receipt.blockHash) {
      throw new Error(`Transaction ${hash} is not in the current canonical block. Check its receipt before taking any further action.`);
    }
    setUnresolvedTransaction(false);
    return { publicClient, receipt, hash };
  }

  async function approveExactInput() {
    if (!review || busy || unresolvedTransaction) return;
    setBusy(true);
    setMessage("");
    try {
      const fresh = await buildReview(side, amount, review.deadline, review.slippageBps);
      if (!sameReviewedQuote(fresh, review)) {
        setReview(fresh);
        setMessageTone("error");
        setMessage("The quote changed. Review the refreshed quote before approving; no transaction was sent.");
        return;
      }
      const account = getAddress(wallet.address);
      const publicClient = createGiwaPublicClient();
      let completed = 0;
      while (completed < 2) {
        const plans = await planERC20Approvals(publicClient, account, fresh.plan.approvalRequirements);
        const transaction = plans.flatMap((item) => item.transactions)[0];
        if (!transaction) break;
        setMessage(completed === 0 ? "Confirm the exact ERC-20 approval in your wallet." : "Confirm the follow-up exact approval in your wallet.");
        await sendAndVerify(transaction, account);
        completed += 1;
      }
      const remaining = await planERC20Approvals(publicClient, account, fresh.plan.approvalRequirements);
      if (remaining.some((item) => item.transactions.length > 0)) {
        throw new Error("The exact allowance is still insufficient after the confirmed approval. Review again before any further action.");
      }
      setReview(null);
      setMessage("Exact input allowance confirmed. Prepare a fresh quote and review again before submitting the trade.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Approval could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitTrade() {
    if (!review || busy || unresolvedTransaction) return;
    setBusy(true);
    setMessage("");
    let tradeReceiptVerified = false;
    try {
      const fresh = await buildReview(side, amount, review.deadline, review.slippageBps);
      if (!sameReviewedQuote(fresh, review)) {
        setReview(fresh);
        setMessageTone("error");
        setMessage("The quote changed. Review the refreshed quote before signing; no trade was sent.");
        return;
      }
      const publicClient = createGiwaPublicClient();
      const account = getAddress(wallet.address);
      // ETH buy: wrap the shortfall to WETH first. The WETH allowance is still an exact ERC-20 approval.
      if (fresh.ethMode && !fresh.baseForQuote && fresh.wrapAmount > BigInt(0)) {
        setMessage(`Confirm wrapping ${formatRaw(fresh.wrapAmount, 18)} ETH to WETH in your wallet.`);
        await sendAndVerify({
          to: WETH_ADDRESS,
          data: encodeFunctionData({ abi: WETH_ABI, functionName: "deposit" }),
          value: fresh.wrapAmount,
        }, account);
      }
      const approvals = await planERC20Approvals(publicClient, account, fresh.plan.approvalRequirements);
      if (approvals.some((item) => item.transactions.length > 0)) {
        setReview(fresh);
        setMessage("The exact input allowance is insufficient. Approve it, then prepare a fresh quote.");
        if (fresh.ethMode && fresh.wrapAmount > BigInt(0)) setReloadKey((key) => key + 1);
        return;
      }
      setMessage("Review the transaction details in your wallet and confirm to submit.");
      const { receipt, hash } = await sendAndVerify(fresh.plan.transaction, account);
      tradeReceiptVerified = true;
      const result = parseAmmoraV4SwapReceipt(receipt, launch!.curveAddress, {
        trader: account,
        recipient: account,
        baseForQuote: fresh.baseForQuote,
        requestedAmountIn: fresh.amountIn,
        minimumAmountOut: fresh.plan.quote.minimumAmountOut,
      });
      if (result.consumedAmountIn + result.amountLeft !== fresh.amountIn) {
        throw new Error(`Receipt ${hash} did not reconcile to the reviewed input. Do not resubmit; inspect the transaction receipt.`);
      }
      setUnresolvedTransaction(false);
      if (fresh.ethMode && fresh.baseForQuote) {
        // ETH sell: the curve paid WETH to this wallet. Unwrap that exact output to native ETH.
        try {
          setMessage("Sell confirmed on the curve. Confirm the WETH to ETH unwrap in your wallet to receive ETH.");
          await sendAndVerify({
            to: WETH_ADDRESS,
            data: encodeFunctionData({ abi: WETH_ABI, functionName: "withdraw", args: [result.amountOut] }),
          }, account);
          setUnresolvedTransaction(false);
          setReview(null);
          setMessageTone("ok");
          setMessage(`Confirmed sell receipt · ${formatRaw(result.amountOut, fresh.outputDecimals)} ETH.`);
        } catch (unwrapError) {
          setMessageTone("error");
          setMessage(`Sell confirmed, and ${formatRaw(result.amountOut, fresh.outputDecimals)} WETH is in your wallet. The unwrap to ETH did not complete: ${unwrapError instanceof Error ? unwrapError.message : "wallet unwrap failed"}. Check the transaction before any further action.`);
        }
        setReloadKey((key) => key + 1);
        return;
      }
      setReview(null);
      setMessageTone("ok");
      setMessage(`Confirmed ${fresh.direction.toLowerCase()} receipt · ${formatRaw(result.amountOut, fresh.outputDecimals)} ${fresh.outputSymbol}.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      if (tradeReceiptVerified) setUnresolvedTransaction(true);
      setMessageTone("error");
      setMessage(error instanceof Error ? error.message : "Trade submission or receipt reconciliation failed. Check the transaction before retrying.");
    } finally {
      setBusy(false);
    }
  }

  async function prepareReview() {
    if (busy || unresolvedTransaction) return;
    setBusy(true);
    setMessage("");
    try {
      const prepared = await buildReview(side, amount, undefined, slippageBps);
      setReview(prepared);
      setMessageTone("info");
      setMessage("Quote prepared from the authenticated GIWA V4 curve. Review every field before taking an action.");
    } catch (error) {
      setReview(null);
      setMessageTone("error");
      setMessage(error instanceof Error ? error.message : "A live quote could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  const explorer = GIWA_CHAIN.blockExplorers.default.url;
  const quoteReserveRaw = launch ? BigInt(launch.quoteReserve) : BigInt(0);
  const baseReserveRaw = launch ? BigInt(launch.baseReserve) : BigInt(0);
  const quoteDecimals = launch?.quoteToken.decimals ?? 18;
  const baseDecimals = launch?.token.decimals ?? 18;
  const quoteReserveText = launch ? `${formatRaw(quoteReserveRaw, quoteDecimals, 6)} ${launch.quoteToken.symbol}` : "—";
  const baseReserveText = launch ? `${formatRaw(baseReserveRaw, baseDecimals, 4)} ${launch.token.symbol}` : "—";
  const migrationTargetRaw = launch ? BigInt(launch.migrationQuoteThreshold) : BigInt(0);
  const migrationTargetText = launch && migrationTargetRaw > BigInt(0) ? `${formatRaw(migrationTargetRaw, quoteDecimals, 6)} ${launch.quoteToken.symbol}` : "Not set in Config";
  const spotValue = launch && baseReserveRaw > BigInt(0)
    ? Number(formatUnits(quoteReserveRaw, quoteDecimals)) / Number(formatUnits(baseReserveRaw, baseDecimals))
    : 0;
  const spotPrice = spotValue > 0 ? formatRatio(spotValue) : "—";
  const orderedTrades = sortTrades(launch?.recentTrades ?? []);
  const newestTrades = [...orderedTrades].reverse();
  const curveProgress = launch && migrationTargetRaw > BigInt(0)
    ? Math.min(100, Math.max(0, (Number(formatUnits(quoteReserveRaw, quoteDecimals)) / Number(formatUnits(migrationTargetRaw, quoteDecimals))) * 100))
    : 0;
  const progressLabel = launch && migrationTargetRaw > BigInt(0) ? `${curveProgress.toFixed(1)}% of target` : "Target not in Config";
  const pendingApproval = review?.approvalPlans.some((item) => item.transactions.length > 0) ?? false;
  const nativeBalanceText = nativeBalance !== null ? formatRaw(nativeBalance, 18, 8) : "";
  const walletBalanceReady = side === "Buy" && ethMode ? nativeBalance !== null : currentQuote?.inputBalanceText !== undefined;
  const walletBalanceText = side === "Buy" && ethMode ? nativeBalanceText : currentQuote?.inputBalanceText ?? "";
  const balanceReady = walletBalanceReady;
  const balanceIsZero = balanceReady && Number(walletBalanceText || "0") === 0;
  // New launches put the whole supply in the curve, so a creator wallet often holds 0 tokens.
  const supplyIsInCurve = Boolean(launch && BigInt(launch.baseReserve) > BigInt(0) && launch.totalSupply && BigInt(launch.baseReserve) >= BigInt(launch.totalSupply));
  const balanceSymbol = side === "Buy" && ethMode ? "ETH" : currentQuote?.inputSymbol ?? (side === "Buy" ? launch?.quoteToken.symbol : launch?.token.symbol) ?? "token";
  const outputDisplaySymbol = side === "Sell" && ethMode ? "ETH" : currentQuote?.outputSymbol ?? "";
  if (loadState === "loading") return <DetailSkeleton />;
  return <div className="page detail-page">
    {loadState==="blocked"?<div className="live-status blocked"><b>Live token unavailable</b><p>{loadError}</p><p>No DEMO token or trade target was substituted.</p><button className="secondary-button" onClick={()=>setReloadKey(key=>key+1)}>Retry live read</button></div>:launch&&<>
      <div className="detail-head">
        <div className="identity">
          <span className="token-mark launch-mark"><i>{launch.token.symbol.slice(0,1)}</i></span>
          <div>
            <h1>{launch.token.name} <span>{launch.token.symbol}</span></h1>
            <div className="identity-meta">
              <AddressControl value={launch.token.address} explorerUrl={`${explorer}/address/${launch.token.address}`} label="token contract" compact />
              <StatusBadge tone={launch.tradeCandidate?"ok":"warn"}>{launch.curveStatusLabel}</StatusBadge>
            </div>
            <p className="detail-meta">GIWA Sepolia · block {launch.stateBlock}{readAt?` · read ${readAt}`:""} · {launch.tradeCandidate?"trading enabled":"trading disabled"}</p>
          </div>
        </div>
        <div className="detail-stats token-stats">
          <div><span>Spot price</span><b>{spotPrice === "—" ? "No reserves yet" : `${spotPrice} ${launch.quoteToken.symbol}`}</b></div>
          <div><span>Market cap · supply × reserves</span><b>{launch.marketCapQuote ? `${formatCompact(launch.marketCapQuote)} ${launch.quoteToken.symbol}` : "Not available yet"}</b></div>
          <div><span>Volume · {launch.tradeCount ?? 0} trade{(launch.tradeCount ?? 0) === 1 ? "" : "s"}</span><b>{(launch.tradeCount ?? 0) === 0 ? "No trades yet" : launch.volumeQuote ? `${formatCompact(launch.volumeQuote)} ${launch.quoteToken.symbol}` : "Not available"}</b></div>
          <div title={launch.priceChange24hReason ?? "Change between the trade 24 hours ago and the latest trade."}><span>24h change</span><b className={launch.priceChange24h == null ? "" : launch.priceChange24h >= 0 ? "positive" : "negative"}>{launch.priceChange24h == null ? "Not enough data" : `${launch.priceChange24h >= 0 ? "+" : ""}${launch.priceChange24h.toFixed(2)}%`}</b></div>
        </div>
      </div>
      <div className="detail-grid">
        <section className="research">
          <div className="chart-card">
            <div className="chart-toolbar"><b>Curve price · {launch.token.symbol}</b><span>Realized trades on the V4 curve</span></div>
            <CandleChart token={launch.token.address} quoteSymbol={launch.quoteToken.symbol}/>
          </div>
          <div className="detail-card">
            <h3>Recent trades</h3>
            {newestTrades.length ? <div className="trade-list">{newestTrades.map((trade) => {
              const price = tradePrice(trade, baseDecimals, quoteDecimals);
              return <div className="trade-row" key={`${trade.transactionHash}-${trade.logIndex}`}>
                <span className={trade.isBuy ? "trade-side buy" : "trade-side sell"}>{trade.isBuy ? "Buy" : "Sell"}</span>
                <span>{formatRaw(BigInt(trade.baseAmount), baseDecimals, 4)} {launch.token.symbol}</span>
                <span>{formatRaw(BigInt(trade.quoteAmount), quoteDecimals, 6)} {launch.quoteToken.symbol}</span>
                <span className="trade-price">{formatRatio(price)} {launch.quoteToken.symbol}<small>Block {trade.blockNumber}</small></span>
                <Link href={`${explorer}/tx/${trade.transactionHash}`} target="_blank" rel="noreferrer">Tx ↗</Link>
              </div>;
            })}</div> : <p className="panel-note">No Swap event was found on this curve in the scanned block range. Polaris shows no rows, candles or volume. 0 trades yet — be the first to trade.</p>}
            <p className="panel-note">Each row is decoded from a curve Swap event{launch.tradesCoveredFromBlock?` inside blocks ${launch.tradesCoveredFromBlock}–${launch.tradesCoveredToBlock ?? launch.stateBlock}`:""}. {launch.tradesComplete===false?"The scan does not reach the head block yet, so newer trades may be missing.":"The scan reaches the head block."}</p>
          </div>
          <div className="detail-card">
            <h3>Holders</h3>
            <p className="panel-note">Polaris has no holder index for GIWA Sepolia yet, so no holder list or holder count is shown. Token balances of any wallet are real chain reads on the Portfolio tab.</p>
          </div>
          <div className="detail-card">
            <h3>Curve state</h3>
            <div className="info-grid">
              <div><span>Curve status</span><b>{launch.curveStatusLabel} ({launch.curveStatus})</b></div>
              <div><span>Reserve · {launch.quoteToken.symbol}</span><b>{quoteReserveText}</b></div>
              <div><span>Reserve · {launch.token.symbol}</span><b>{baseReserveText}</b></div>
              <div><span>Migration target · {launch.quoteToken.symbol}</span><b>{migrationTargetText}</b></div>
              <div><span>Spot price · reserves</span><b>{spotPrice} {launch.quoteToken.symbol} per {launch.token.symbol}</b></div>
              <div><span>Curve progress to target</span><b>{progressLabel}</b></div>
              <div><span>Indexed status</span><b>{launch.indexedStatus} · V4 Config #{launch.configId}</b></div>
              <div><span>Canonical pool</span><b>{launch.canonicalPool==="0x0000000000000000000000000000000000000000"?"Not migrated":`${launch.canonicalPool.slice(0,10)}…${launch.canonicalPool.slice(-6)}`}</b></div>
            </div>
            <Progress value={curveProgress}/>
            <p className="panel-note">Reserves are read from the curve at block {launch.stateBlock}. The spot price is a reserve ratio, not a trade quote. Only &quot;Review before you sign&quot; produces a quote.</p>
          </div>
          <div className="detail-card">
            <h3>Contracts</h3>
            <div className="contract-list">
              <div><span>Curve</span><AddressControl value={launch.curveAddress} explorerUrl={`${explorer}/address/${launch.curveAddress}`} label="curve contract" compact /></div>
              <div><span>Creator</span><AddressControl value={launch.creatorAddress} explorerUrl={`${explorer}/address/${launch.creatorAddress}`} label="creator address" compact /></div>
              <div><span>Quote asset</span><AddressControl value={launch.quoteToken.address} explorerUrl={`${explorer}/address/${launch.quoteToken.address}`} label="quote token" compact /></div>
              <div><span>Launch factory</span><AddressControl value={launch.factoryAddress} explorerUrl={`${explorer}/address/${launch.factoryAddress}`} label="launch factory" compact /></div>
              <div><span>Fee policy</span><AddressControl value={launch.feePolicyAddress} explorerUrl={`${explorer}/address/${launch.feePolicyAddress}`} label="fee policy" compact /></div>
              <div><span>Config registry</span><AddressControl value={launch.configRegistryAddress} explorerUrl={`${explorer}/address/${launch.configRegistryAddress}`} label="config registry" compact /></div>
            </div>
            <p className="panel-note">Each address comes from the authenticated GIWA V4 deployment. No address can be edited on this page.</p>
          </div>
        </section>
        <aside className={`trade-panel${panelOpen ? " open" : ""}`}>
        <div className="trade-panel-head">
          <div className="trade-tabs">{(["Buy","Sell"] as const).map(item=><button className={side===item?"active":""} onClick={()=>{setSide(item);setReview(null);setMessage("")}} key={item}>{item}</button>)}</div>
          <button type="button" className="trade-panel-toggle" onClick={()=>setPanelOpen(!panelOpen)} aria-expanded={panelOpen} aria-controls="trade-panel-body">{panelOpen?"Hide trade":"Show trade"}</button>
        </div>
        <div className="trade-panel-body" id="trade-panel-body">
        {quoteIsWeth && (
          <div className="trade-asset-row">
            <span>{side === "Buy" ? "Pay with" : "Receive"}</span>
            <div className="trade-asset-toggle" role="group" aria-label={side === "Buy" ? "Choose the asset you pay with" : "Choose the asset you receive"}>
              {(["WETH", "ETH"] as const).map((item) => (
                <button type="button" key={item} className={assetMode === item ? "active" : ""} aria-pressed={assetMode === item} onClick={() => { setAssetMode(item); setReview(null); setMessage(""); }}>{item}</button>
              ))}
            </div>
          </div>
        )}
        {ethMode && (
          <p className="panel-note trade-asset-note">
            {side === "Buy"
              ? "Polaris wraps your ETH to WETH for the curve trade. The wallet can ask for a wrap, an approval and the trade."
              : "The curve pays WETH. Polaris then unwraps the WETH to native ETH in your wallet."}
          </p>
        )}
        <label>Amount <small>{side==="Buy" ? (ethMode ? "ETH" : launch.quoteToken.symbol) : launch.token.symbol} · balance {balanceReady ? `${formatCompact(walletBalanceText)} ${balanceSymbol}` : wallet.address ? (quoteState === "blocked" && !ethMode ? "balance unavailable" : "reading balance") : "connect wallet"}</small><input value={amount} onChange={event=>{setAmount(event.target.value);setReview(null);setMessage("")}} placeholder="0.00" inputMode="decimal"/></label>
        <div className="quick-amounts">{([25,50,100] as const).map(percent=><button type="button" key={percent} onClick={()=>usePercent(percent)}>{percent}%</button>)}</div>
        {wallet.address && launch && (
          <div className={`trade-balance-note${balanceIsZero ? " zero" : ""}`} role="status" aria-live="polite">
            <span>Your wallet balance</span>
            <b>{balanceReady ? `${formatCompact(walletBalanceText)} ${balanceSymbol}` : quoteState === "blocked" && !ethMode ? "Unavailable" : "Reading…"}</b>
            {balanceIsZero && (
              <p>
                {side === "Sell"
                  ? supplyIsInCurve
                    ? `This wallet holds 0 ${balanceSymbol}. The full ${formatCompact(launch.totalSupplyText)} ${balanceSymbol} supply is in the curve. Buy ${balanceSymbol} on this page to get tokens, or switch to a wallet that holds ${balanceSymbol}.`
                    : `This wallet holds 0 ${balanceSymbol}. Buy ${balanceSymbol} first, or switch to a wallet that holds it.`
                  : `This wallet holds 0 ${balanceSymbol}. Add ${balanceSymbol} to this wallet before you buy.`}
              </p>
            )}
            {quoteState === "blocked" && !ethMode && (
              <p>The balance could not be read from GIWA Sepolia right now. Check your connection, then try again.</p>
            )}
          </div>
        )}
        <div className="slippage-row"><span>Slippage</span>{([["0.5%",50],["1%",100],["2%",200]] as const).map(([label,bps])=><button type="button" key={bps} className={slippageBps===bps?"active":""} aria-pressed={slippageBps===bps} onClick={()=>{setSlippageBps(bps);setReview(null);setMessage("")}}>{label}</button>)}</div>
        <div className="quote-lines">
          <span>{side==="Buy"?"Estimated tokens received":`Estimated ${outputDisplaySymbol || launch.quoteToken.symbol} received`}<b>{currentQuote?.quote?`${formatCompact(currentQuote.quote.amountOutText)} ${outputDisplaySymbol}`:amount.trim()?"Waiting for quote":"Enter an amount"}</b></span>
          <span>Minimum receive · {(slippageBps/100).toFixed(slippageBps%100===0?0:1)}% slippage<b>{currentQuote?.quote?`${formatCompact(currentQuote.quote.minimumAmountOutText)} ${outputDisplaySymbol}`:"Set by quote"}</b></span>
          <span>Price impact<b>{currentQuote?.priceImpactPct===null||currentQuote?.priceImpactPct===undefined?"Set by quote":`${currentQuote.priceImpactPct.toFixed(2)}%`}</b></span>
          <span>Curve fee<b>{currentQuote?.quote?`${formatCompact(currentQuote.quote.feeText)} ${currentQuote.inputSymbol??""}`:"Set by quote"}</b></span>
        </div>
        {quoteState==="loading"&&<LoadingNote label="Reading a live quote from the GIWA curve…" />}
        {quoteState!=="loading"&&quoteError&&<div className="live-status blocked" role="alert">{quoteError}</div>}
        {currentQuote?.quote?.note&&<p className="panel-note">{currentQuote.quote.note}</p>}
        {!launch.tradeCandidate&&<div className="live-status blocked">{launch.executionReason||"Live trading is disabled for this curve state."}</div>}
        {!wallet.address||wallet.chainId!==GIWA_CHAIN_ID?<div className="live-status">Connect a wallet on GIWA Sepolia (chain 91342) to prepare and confirm a live trade. {!wallet.address&&<button type="button" className="inline-connect" onClick={()=>wallet.connect()} disabled={wallet.connecting}>{wallet.connecting?"Connecting…":"Connect wallet"}</button>}</div>:null}
        {currentQuote?.priceImpactWarning&&<div className="impact-warning" role="alert"><span className="impact-icon" aria-hidden="true">!</span><div><b>High price impact: {currentQuote.priceImpactPct?.toFixed(2)}%</b><p>This order moves the price by more than the {currentQuote.impactWarningPct??5}% warning level. Reduce the amount before you confirm. The trade is not blocked, but you may get much fewer tokens than the spot price suggests.</p></div></div>}
        <RiskNote context="A trade is final once the wallet confirms it. Check the quote, fee and price impact first." />
        {busy&&<LoadingNote label="Checking the curve, balance and allowance on GIWA Sepolia. Confirm any wallet prompt that opens." />}
        <button className="review-button" onClick={()=>void prepareReview()} disabled={!launch.tradeCandidate||!wallet.address||wallet.chainId!==GIWA_CHAIN_ID||busy||unresolvedTransaction||!amount.trim()||(quoteState==="ready"&&!currentQuote?.quote)} aria-busy={busy}>{busy?"Preparing…":`Confirm ${side}`}</button>
        {unresolvedTransaction&&<div className="live-status blocked">A transaction outcome is unresolved or its receipt did not reconcile. No further trade or approval is allowed in this view. Check the transaction hash before proceeding.</div>}
        {review&&<section className="glass-review" id="review-panel">
          <h4>Review before you sign</h4>
          <p>Authenticated V4 exact-input {review.direction.toLowerCase()} to your connected wallet. No transaction is sent until you choose an action below.</p>
          {currentQuote?.priceImpactWarning&&<div className="impact-warning" role="alert"><span className="impact-icon" aria-hidden="true">!</span><div><b>High price impact: {currentQuote.priceImpactPct?.toFixed(2)}%</b><p>Reduce the amount if you do not accept this price move.</p></div></div>}
          <pre>{`Network: GIWA Sepolia (${GIWA_CHAIN_ID})
Curve: ${launch.curveAddress}
Recipient: ${wallet.address}
Direction: ${review.direction} · ${review.inputSymbol} → ${review.outputSymbol}
${review.ethMode ? (review.baseForQuote ? `Unwrap after sell: ${formatRaw(review.plan.quote.amountOut, review.outputDecimals)} WETH to ETH\n` : `Wrap before buy: ${formatRaw(review.wrapAmount, 18)} ETH to WETH\n`) : ""}Exact input: ${formatRaw(review.amountIn,review.inputDecimals)} ${review.inputSymbol}
Expected output: ${formatRaw(review.plan.quote.amountOut,review.outputDecimals)} ${review.outputSymbol}
Minimum output: ${formatRaw(review.plan.quote.minimumAmountOut,review.outputDecimals)} ${review.outputSymbol}
Fee: ${formatRaw(review.plan.quote.fee,review.inputDecimals)} ${review.inputSymbol}
Slippage: ${review.slippageBps/100}% · deadline: ${new Date(Number(review.deadline)*1000).toISOString()}
Quote block: ${review.plan.quote.asOfBlock.toString()}
Approval token: ${review.plan.approvalRequirement.token}
Approval spender: ${review.plan.approvalRequirement.spender}
Current allowance: ${formatRaw(review.approvalPlans[0]?.currentAllowance??BigInt(0),review.inputDecimals)} ${review.inputSymbol}
Required allowance: ${formatRaw(review.plan.approvalRequirement.amount,review.inputDecimals)} ${review.inputSymbol}
Target: ${review.plan.transaction.to}
Value: ${(review.plan.transaction.value??BigInt(0)).toString()} wei`}</pre>
          <small>{pendingApproval?"The SDK requires an exact ERC-20 allowance. No unlimited approval is requested.":"Current allowance is sufficient; trade simulation will be repeated immediately before the wallet prompt."}</small>
          <div>{pendingApproval?<button className="review-button" onClick={()=>void approveExactInput()} disabled={busy||unresolvedTransaction}>{busy?"Waiting…":"Approve exact input"}</button>:<button className="review-button" onClick={()=>void submitTrade()} disabled={busy||unresolvedTransaction}>{busy?"Waiting…":`Sign & submit ${review.direction.toLowerCase()}`}</button>}<button className="secondary-button" onClick={()=>{setReview(null);setMessage("")}} disabled={busy}>Cancel</button></div>
        </section>}
        {message&&<div className={`live-status${messageTone==="error"?" blocked":messageTone==="ok"?" ready":""}`} role="status">{message}</div>}
        {transactionHash&&<div className="live-status"><span>Transaction hash</span><br/><Link href={`${GIWA_CHAIN.blockExplorers.default.url}/tx/${transactionHash}`} target="_blank" rel="noreferrer">{transactionHash}</Link><p>If status is unresolved, check this receipt before taking any further action; Polaris never retries automatically.</p></div>}
        </div>
      </aside></div>
    </>}
  </div>;
}

// Content only: the parent route supplies the single AppShell.
export function TokenTradeContent({ tokenAddress }: { tokenAddress: string }) {
  if (!isAddress(tokenAddress, { strict: false })) {
    return <div className="page detail-page"><EmptyState icon="⌕" tone="blocked" title="Token not found" body="This is not a valid token contract address. No fallback token was selected."><Link className="home-cta primary" href="/trade">Back to the token picker</Link><Link className="home-cta secondary" href="/launches">Open Launches</Link></EmptyState></div>;
  }
  return <LiveTokenInner tokenAddress={getAddress(tokenAddress.toLowerCase())}/>;
}

export default function TokenDetail() {
  const params = useParams();
  const chainId = String(params.chainId);
  const tokenAddress = String(params.token);
  const demoToken = TOKENS.find((token) => token.address.toLowerCase() === tokenAddress.toLowerCase());
  if (demoToken) return <DemoTokenDetail token={demoToken}/>;
  if (chainId !== String(GIWA_CHAIN_ID) || !isAddress(tokenAddress, { strict: false })) {
    return <AppShell><div className="page detail-page"><EmptyState icon="⌕" tone="blocked" title="Token not found" body="This route is not a valid GIWA Sepolia token address. No fallback token was selected."><Link className="home-cta primary" href="/launches">Open Launches</Link></EmptyState></div></AppShell>;
  }
  return <AppShell><LiveTokenInner tokenAddress={getAddress(tokenAddress.toLowerCase())}/></AppShell>;
}
