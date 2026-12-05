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
  WalletContext,
} from "../../../components/Polaris";
import {
  createGiwaPublicClient,
  GIWA_CHAIN,
  GIWA_CHAIN_ID,
  LIVE_ERC20_ABI,
} from "../../../../lib/live/giwa";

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
  quoteToken: { address: Address; name: string; symbol: string; decimals: number };
  canonicalPool: Address;
  tradeCandidate: boolean;
  executionReason: string | null;
  stateBlock: string;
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
};

function sameReviewedQuote(left: TradeReview, right: TradeReview) {
  return left.direction === right.direction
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

function DemoTokenDetail({ token }: { token: (typeof TOKENS)[number] }) {
  const [tab, setTab] = useState("Chart");
  const [side, setSide] = useState("Buy");
  const [amount, setAmount] = useState("");
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = createChart(chartRef.current, {
      width: chartRef.current.clientWidth,
      height: chartRef.current.clientHeight || 360,
      layout: { background: { color: "transparent" }, textColor: "#8f96ad" },
      grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,.08)" },
      timeScale: { borderColor: "rgba(255,255,255,.08)", timeVisible: true },
    });
    const candle = chart.addSeries(CandlestickSeries, {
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
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "" });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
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
    <div className="detail-head"><div className="identity"><TokenMark token={token}/><div><h1>{token.name} <span>{token.symbol}</span></h1><button className="address">91342 · {token.address.slice(0,10)}…</button></div></div><div className="detail-stats"><b>{token.price} WETH</b><span>{token.change}</span><span>Sample volume {token.volume}</span><span>{token.phase}</span></div></div>
    <div className="detail-grid"><section className="research"><div className="chart-card"><div className="chart-toolbar"><div>{["1m","5m","1h","4h","1D"].map((item,i)=><button className={i===2?"active":""} key={item}>{item}</button>)}</div><span>DEMO · illustrative candles</span></div><div className="chart" ref={chartRef}/></div>
      <div className="research-tabs">{["Chart","Trades","Holders","About","Releases"].map(item=><button key={item} className={tab===item?"active":""} onClick={()=>setTab(item)}>{item}</button>)}</div>
      <div className="research-content">{tab==="Holders" ? <table><thead><tr><th>Address</th><th>Balance</th><th>Supply</th><th>Snapshot</th></tr></thead><tbody>{["0x91…8A2","0x42…CD1","0x00…91F"].map((address,i)=><tr key={address}><td>{address}</td><td>{[18.2,12.1,8.7][i]}M {token.symbol}</td><td>{[18.2,12.1,8.7][i]}%</td><td>Sample snapshot</td></tr>)}</tbody></table>:tab==="Releases"?<div className="info-list"><b>Sample vesting record</b><span>Illustrative locked balance · not an on-chain position</span><Progress value={35}/></div>:tab==="About"?<div className="about-grid"><div><span>Quote asset</span><b>WETH · sample data</b></div><div><span>Standard target</span><b>6.5 WETH · sample</b></div><div><span>Curve status</span><b>{token.phase} · sample</b></div><div><span>Contract</span><b>{token.address.slice(0,18)}…</b></div></div>:<div className="trade-history">{["Buy","Sell","Buy","Buy"].map((item,i)=><div key={i}><span>{item}</span><b>{[0.42,0.18,0.73,0.21][i]} WETH</b><small>Sample activity · 0x…{i}21</small></div>)}</div>}</div>
    </section><aside className="trade-panel"><div className="trade-tabs">{["Buy","Sell"].map(item=><button className={side===item?"active":""} onClick={()=>setSide(item)} key={item}>{item}</button>)}</div><label>Sample amount <small>{side==="Buy"?"WETH":"WETH"}</small><input value={amount} onChange={event=>setAmount(event.target.value)} placeholder="0.00" inputMode="decimal"/></label><div className="presets">{["0.1","0.5","1","MAX"].map(item=><button key={item} onClick={()=>setAmount(item==="MAX"?"1.00":item)}>{item}</button>)}</div><div className="quote-lines"><span>Illustrative receive <b>{amount?`${(Number(amount||0)*2380).toLocaleString()} ${token.symbol}`:`— ${token.symbol}`}</b></span><span>Fee <b>Sample only</b></span><span>Slippage <b>Sample only</b></span></div><button className="review-button" disabled>DEMO only · trading disabled</button><div className="graduation"><span>Sample curve progress</span><b>{token.progress}% · illustrative</b><Progress value={token.progress}/><small>{token.phase}</small></div></aside></div>
  </div></AppShell>;
}

function LiveTokenDetail({ tokenAddress }: { tokenAddress: Address }) {
  const wallet = useContext(WalletContext);
  const [launch, setLaunch] = useState<LiveLaunch | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "blocked">("loading");
  const [loadError, setLoadError] = useState("");
  const [side, setSide] = useState<"Buy" | "Sell">("Buy");
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<TradeReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [transactionHash, setTransactionHash] = useState("");
  const [unresolvedTransaction, setUnresolvedTransaction] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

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

  async function buildReview(direction: "Buy" | "Sell", amountText: string, reviewedDeadline?: bigint): Promise<TradeReview> {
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
    if (balance < amountIn) throw new Error(`Insufficient ${inputSymbol} balance for this exact input.`);

    const block = await publicClient.getBlock({ blockTag: "latest" });
    const deadline = reviewedDeadline ?? block.timestamp + BigInt(300);
    if (deadline <= block.timestamp) {
      throw new Error("The reviewed quote deadline expired. Prepare a new quote before any wallet action.");
    }
    const plan = await curveClient.planSwapExactInput({
      includedAmountIn: amountIn,
      baseForQuote,
      allowPartialFill: false,
      slippageBps: 100,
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
      const fresh = await buildReview(side, amount, review.deadline);
      if (!sameReviewedQuote(fresh, review)) {
        setReview(fresh);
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
      const fresh = await buildReview(side, amount, review.deadline);
      if (!sameReviewedQuote(fresh, review)) {
        setReview(fresh);
        setMessage("The quote changed. Review the refreshed quote before signing; no trade was sent.");
        return;
      }
      const publicClient = createGiwaPublicClient();
      const account = getAddress(wallet.address);
      const approvals = await planERC20Approvals(publicClient, account, fresh.plan.approvalRequirements);
      if (approvals.some((item) => item.transactions.length > 0)) {
        setReview(fresh);
        setMessage("The exact input allowance is insufficient. Approve it, then prepare a fresh quote.");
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
      setReview(null);
      setMessage(`Confirmed ${fresh.direction.toLowerCase()} receipt · ${formatRaw(result.amountOut, fresh.outputDecimals)} ${fresh.outputSymbol}.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      if (tradeReceiptVerified) setUnresolvedTransaction(true);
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
      const prepared = await buildReview(side, amount);
      setReview(prepared);
      setMessage("Quote prepared from the authenticated GIWA V4 curve. Review every field before taking an action.");
    } catch (error) {
      setReview(null);
      setMessage(error instanceof Error ? error.message : "A live quote could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  const pendingApproval = review?.approvalPlans.some((item) => item.transactions.length > 0) ?? false;
  return <AppShell><div className="page detail-page">
    {loadState==="loading"?<div className="live-status">Loading indexed token and on-chain V4 state from GIWA Sepolia…</div>:loadState==="blocked"?<div className="live-status blocked"><b>Live token unavailable</b><p>{loadError}</p><p>No DEMO token or trade target was substituted.</p><button className="secondary-button" onClick={()=>setReloadKey(key=>key+1)}>Retry live read</button></div>:launch&&<>
      <div className="live-status"><b>LIVE · GIWA Sepolia · chain 91342</b><p>Indexed token and on-chain V4 state snapshot at block {launch.stateBlock}. SDK curve provenance is independently verified when preparing a trade quote. Indexed records are not price or volume metrics.</p></div>
      <div className="detail-head"><div className="identity"><span className="token-mark"><i>{launch.token.symbol.slice(0,1)}</i></span><div><h1>{launch.token.name} <span>{launch.token.symbol}</span></h1><span className="address">{launch.token.address}</span></div></div><div className="detail-stats"><b>{launch.curveStatusLabel}</b><span>V4 · Config #{launch.configId}</span><span>Block {launch.blockNumber}</span></div></div>
      <div className="detail-grid"><section className="research">
        <div className="chart-card"><div className="chart-toolbar"><b>Live on-chain launch state</b><span>No indexed curve chart available</span></div><div className="about-grid" style={{padding:"14px"}}>
          <div><span>Curve contract</span><b>{launch.curveAddress}</b></div>
          <div><span>Creator</span><b>{launch.creatorAddress}</b></div>
          <div><span>Quote asset</span><b>{launch.quoteToken.symbol} · {launch.quoteToken.address}</b></div>
          <div><span>Curve reserves · raw</span><b>{launch.baseReserve} base / {launch.quoteReserve} quote</b></div>
          <div><span>On-chain curve status</span><b>{launch.curveStatusLabel} ({launch.curveStatus})</b></div>
          <div><span>Canonical migrated pool</span><b>{launch.canonicalPool==="0x0000000000000000000000000000000000000000"?"Not migrated":launch.canonicalPool}</b></div>
        </div></div>
        <div className="research-content"><b>Live data boundaries</b><p>Token identity, curve state and reserves are read from the GIWA RPC and compared with indexed Config identity. The SDK V4 client verifies factory/fee-policy provenance when preparing a quote. Price history, holder counts and indexed trade analytics are not represented as available.</p></div>
      </section><aside className="trade-panel">
        <div className="trade-tabs">{(["Buy","Sell"] as const).map(item=><button className={side===item?"active":""} onClick={()=>{setSide(item);setReview(null);setMessage("")}} key={item}>{item}</button>)}</div>
        <label>Exact input <small>{side==="Buy"?launch.quoteToken.symbol:launch.token.symbol}</small><input value={amount} onChange={event=>{setAmount(event.target.value);setReview(null);setMessage("")}} placeholder="0.00" inputMode="decimal"/></label>
        <div className="quote-lines"><span>Expected receive<b>{review?`${formatRaw(review.plan.quote.amountOut,review.outputDecimals)} ${review.outputSymbol}`:"—"}</b></span><span>Minimum receive · 1% slippage<b>{review?`${formatRaw(review.plan.quote.minimumAmountOut,review.outputDecimals)} ${review.outputSymbol}`:"—"}</b></span><span>Curve fee · raw<b>{review?formatRaw(review.plan.quote.fee,review.inputDecimals):"—"}</b></span></div>
        {!launch.tradeCandidate&&<div className="live-status blocked">{launch.executionReason||"Live trading is disabled for this curve state."}</div>}
        {!wallet.address||wallet.chainId!==GIWA_CHAIN_ID?<div className="live-status">Connect a wallet on GIWA Sepolia (chain 91342) to prepare a live quote.</div>:null}
        <button className="review-button" onClick={()=>void prepareReview()} disabled={!launch.tradeCandidate||!wallet.address||wallet.chainId!==GIWA_CHAIN_ID||busy||unresolvedTransaction}>{busy?"Preparing…":"Review before you sign"}</button>
        {unresolvedTransaction&&<div className="live-status blocked">A transaction outcome is unresolved or its receipt did not reconcile. No further trade or approval is allowed in this view. Check the transaction hash before proceeding.</div>}
        {review&&<section className="glass-review" id="review-panel">
          <h4>Review before you sign</h4>
          <p>Authenticated V4 exact-input {review.direction.toLowerCase()} to your connected wallet. No transaction is sent until you choose an action below.</p>
          <pre>{`Network: GIWA Sepolia (${GIWA_CHAIN_ID})
Curve: ${launch.curveAddress}
Recipient: ${wallet.address}
Direction: ${review.direction} · ${review.inputSymbol} → ${review.outputSymbol}
Exact input: ${formatRaw(review.amountIn,review.inputDecimals)} ${review.inputSymbol}
Expected output: ${formatRaw(review.plan.quote.amountOut,review.outputDecimals)} ${review.outputSymbol}
Minimum output: ${formatRaw(review.plan.quote.minimumAmountOut,review.outputDecimals)} ${review.outputSymbol}
Fee: ${formatRaw(review.plan.quote.fee,review.inputDecimals)} ${review.inputSymbol}
Slippage: 1% · deadline: ${new Date(Number(review.deadline)*1000).toISOString()}
Quote block: ${review.plan.quote.asOfBlock.toString()}
Approval token: ${review.plan.approvalRequirement.token}
Approval spender: ${review.plan.approvalRequirement.spender}
Current allowance: ${formatRaw(review.approvalPlans[0]?.currentAllowance??BigInt(0),review.inputDecimals)} ${review.inputSymbol}
Required allowance: ${formatRaw(review.plan.approvalRequirement.amount,review.inputDecimals)} ${review.inputSymbol}
Target: ${review.plan.transaction.to}
Value: ${(review.plan.transaction.value??BigInt(0)).toString()} wei`}</pre>
          <small>{pendingApproval?"The SDK requires an exact ERC-20 allowance. No unlimited approval is requested.":"Current allowance is sufficient; trade simulation will be repeated immediately before the wallet prompt."}</small>
          <div>{pendingApproval?<button className="review-button" onClick={()=>void approveExactInput()} disabled={busy||unresolvedTransaction}>{busy?"Waiting…":"Approve exact input"}</button>:<button className="review-button" onClick={()=>void submitTrade()} disabled={busy||unresolvedTransaction}>{busy?"Waiting…":"Sign & submit trade"}</button>}<button className="secondary-button" onClick={()=>{setReview(null);setMessage("")}} disabled={busy}>Cancel</button></div>
        </section>}
        {message&&<div className="live-status" role="status">{message}</div>}
        {transactionHash&&<div className="live-status"><span>Transaction hash</span><br/><Link href={`${GIWA_CHAIN.blockExplorers.default.url}/tx/${transactionHash}`} target="_blank" rel="noreferrer">{transactionHash}</Link><p>If status is unresolved, check this receipt before taking any further action; Polaris never retries automatically.</p></div>}
      </aside></div>
    </>}
  </div></AppShell>;
}

export default function TokenDetail() {
  const params = useParams();
  const chainId = String(params.chainId);
  const tokenAddress = String(params.token);
  const demoToken = TOKENS.find((token) => token.address.toLowerCase() === tokenAddress.toLowerCase());
  if (demoToken) return <DemoTokenDetail token={demoToken}/>;
  if (chainId !== String(GIWA_CHAIN_ID) || !isAddress(tokenAddress, { strict: false })) {
    return <AppShell><div className="page detail-page"><div className="live-status blocked"><b>Token not found</b><p>This route is neither a known DEMO sample nor a valid GIWA Sepolia token address. No fallback token was selected.</p><Link href="/launches">Return to Discover</Link></div></div></AppShell>;
  }
  return <LiveTokenDetail tokenAddress={getAddress(tokenAddress.toLowerCase())}/>;
}
