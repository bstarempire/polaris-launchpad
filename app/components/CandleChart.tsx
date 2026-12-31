"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers,
} from "lightweight-charts";
import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";
import { EmptyState, LoadingNote } from "./States";

type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeQuote: number;
  volumeBase: number;
  trades: number;
};

type Trade = {
  isBuy: boolean;
  quoteAmount: string;
  baseAmount: string;
  blockTimestamp: string | null;
  blockNumber: string;
  transactionHash: string;
  logIndex: number;
};

type CandleResponse = {
  status: "ready" | "blocked";
  reason?: string;
  error?: string;
  candles?: Candle[];
  trades?: Trade[];
  tradeCount?: number;
  undatedTrades?: number;
  emptyReason?: string | null;
  quoteSymbol?: string;
  symbol?: string;
  spotPrice?: number | null;
  coveredFromBlock?: string;
  coveredToBlock?: string;
  headBlock?: string;
  complete?: boolean;
};

const INTERVALS = ["1m", "5m", "1h", "24h"] as const;
type Interval = (typeof INTERVALS)[number];

/**
 * Candlestick and line chart for one GIWA launch curve.
 * Data comes from `/api/live/candles`, which buckets real curve `Swap` logs.
 * When the curve has no trades the chart shows an empty state, not sample data.
 */
export default function CandleChart({ token, quoteSymbol }: { token: string; quoteSymbol: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  const [interval, setIntervalValue] = useState<Interval>("5m");
  const [style, setStyle] = useState<"candles" | "line">("candles");
  const [data, setData] = useState<CandleResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [retrying, setRetrying] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  function retry() {
    setRetrying(true);
    setReloadKey((key) => key + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState("loading");
      try {
        const url = new URL("/api/live/candles", window.location.origin);
        url.searchParams.set("token", token);
        url.searchParams.set("interval", interval);
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const body = (await response.json()) as CandleResponse;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "Candles could not be read.");
        }
        setData(body);
        setState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setData({ status: "blocked", reason: error instanceof Error ? error.message : "Candles could not be read." });
        setState("blocked");
      } finally {
        if (!controller.signal.aborted) setRetrying(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [token, interval, reloadKey]);

  const candles = useMemo(() => data?.candles ?? [], [data]);
  const hasData = candles.length > 0;
  // Tiny token prices need more decimals on the axis than the default.
  const precision = useMemo(() => {
    const positive = candles.map((candle) => candle.low).filter((value) => value > 0);
    if (!positive.length) return 8;
    const smallest = Math.min(...positive);
    return Math.min(16, Math.max(2, Math.ceil(-Math.log10(smallest)) + 3));
  }, [candles]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hasData) return;
    const chart = createChart(container, {
      width: container.clientWidth,
      height: 380,
      layout: { background: { color: "transparent" }, textColor: "#8f96ad", fontSize: 11 },
      grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,.08)", minimumWidth: 84 },
      timeScale: { borderColor: "rgba(255,255,255,.08)", timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 },
    });
    chartRef.current = chart;

    const priceSeries = style === "candles"
      ? chart.addSeries(CandlestickSeries, {
        upColor: "#64d9c5",
        downColor: "#d879a8",
        borderUpColor: "#64d9c5",
        borderDownColor: "#d879a8",
        wickUpColor: "#64d9c5",
        wickDownColor: "#d879a8",
        priceFormat: { type: "price", precision, minMove: 10 ** -precision },
      })
      : chart.addSeries(LineSeries, {
        color: "#64d9c5",
        lineWidth: 2,
        priceFormat: { type: "price", precision, minMove: 10 ** -precision },
      });
    priceSeriesRef.current = priceSeries;

    if (style === "candles") {
      (priceSeries as ISeriesApi<"Candlestick">).setData(
        candles.map((candle) => ({
          time: candle.time as UTCTimestamp,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        })),
      );
    } else {
      (priceSeries as ISeriesApi<"Line">).setData(
        candles.map((candle) => ({ time: candle.time as UTCTimestamp, value: candle.close })),
      );
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volumeSeries.setData(candles.map((candle) => ({
      time: candle.time as UTCTimestamp,
      value: candle.volumeBase,
      color: candle.close >= candle.open ? "rgba(100,217,197,.45)" : "rgba(216,121,168,.45)",
    })));
    volumeSeriesRef.current = volumeSeries;

    // Trade markers: one point per trade whose block time is known.
    const trades = data?.trades ?? [];
    const markers = trades
      .filter((trade) => trade.blockTimestamp)
      .map((trade) => ({
        time: Number(trade.blockTimestamp) as UTCTimestamp,
        position: trade.isBuy ? "belowBar" : "aboveBar",
        color: trade.isBuy ? "#64d9c5" : "#d879a8",
        shape: trade.isBuy ? "arrowUp" : "arrowDown",
        text: trade.isBuy ? "Buy" : "Sell",
      }))
      .sort((left, right) => Number(left.time) - Number(right.time));
    createSeriesMarkers(priceSeries, markers as never);

    chart.timeScale().fitContent();

    const resize = () => chart.applyOptions({ width: container.clientWidth });
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      priceSeriesRef.current = null;
      volumeSeriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [candles, data, hasData, style, precision]);

  return <div className="candle-chart">
    <div className="chart-toolbar">
      <div>{INTERVALS.map((item) => <button key={item} className={interval === item ? "active" : ""} onClick={() => setIntervalValue(item)}>{item}</button>)}</div>
      <div>{(["candles", "line"] as const).map((item) => <button key={item} className={style === item ? "active" : ""} onClick={() => setStyle(item)}>{item === "candles" ? "Candles" : "Line"}</button>)}</div>
    </div>
    {state === "loading" && !retrying && (
      <div className="chart-loading">
        <LoadingNote label="Reading curve Swap logs from GIWA Sepolia…" onRetry={retry} />
        <div className="skeleton skeleton-chart" aria-hidden="true" />
      </div>
    )}
    {(state === "blocked" || retrying) && (
      <div className="chart-empty-state">
        <EmptyState
          icon="⚡"
          tone="blocked"
          title="Chart unavailable"
          body={<>{data?.reason || "The chart data could not be read from GIWA Sepolia."} The curve itself is still live below.</>}
        >
          <button type="button" className="home-cta primary chart-retry" onClick={retry} disabled={retrying}>
            {retrying ? <><span className="spinner" aria-hidden="true" />Retrying…</> : "Retry chart read"}
          </button>
        </EmptyState>
      </div>
    )}
    {state === "ready" && !retrying && !hasData && (
      <div className="chart-empty-state">
        <EmptyState
          icon="◌"
          title="No trades yet"
          body={data?.emptyReason ?? "This curve has no indexed trade, so there is no candle to draw. The chart will fill when the first trade happens."}
        >
          <button type="button" className="home-cta secondary" onClick={() => setReloadKey((key) => key + 1)}>Check again</button>
        </EmptyState>
      </div>
    )}
    {state === "ready" && !retrying && hasData && <div className="chart" ref={containerRef}/>}
    {state === "ready" && !retrying && hasData && data?.complete === false && <div className="chart-stale" role="status">Partial data · the scan stops at block {data.coveredToBlock ?? "?"}. Newer trades are not shown yet.</div>}
    {state === "ready" && <p className="panel-note chart-note">
      {`${data?.tradeCount ?? 0} trade${(data?.tradeCount ?? 0) === 1 ? "" : "s"} in the scanned range (blocks ${data?.coveredFromBlock ?? "?"}–${data?.coveredToBlock ?? "?"}). Volume bars are ${data?.symbol ?? ""} amounts. Prices are ${quoteSymbol} per ${data?.symbol ?? "token"} from realized trades.`}
      {data?.complete === false ? ` The scan stops at block ${data?.coveredToBlock ?? "?"}; newer trades are not shown yet.` : ""}
      {data?.undatedTrades ? ` ${data.undatedTrades} trade(s) had no readable block timestamp.` : ""}
    </p>}
  </div>;
}
