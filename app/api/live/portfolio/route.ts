import { NextResponse } from "next/server";
import { formatUnits, getAddress, isAddress, type Address } from "viem";
import { createGiwaPublicClient, GIWA_CHAIN_ID, LIVE_ERC20_ABI } from "../../../../lib/live/giwa";
import { listIndexedLaunches } from "../../../../lib/live/indexer";
import { readCurveTrades, reservePrice } from "../../../../lib/live/market";
import { loadMarket } from "../../../../lib/live/trading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Holding = {
  token: Address;
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  balance: string;
  balanceText: string;
  quoteSymbol: string | null;
  spotPrice: number | null;
  valueInQuote: string | null;
  valueSource: string;
};

/**
 * Wallet positions on GIWA Sepolia.
 *
 * Balances are ERC-20 `balanceOf` reads. A holding is valued at the curve reserve
 * ratio, which is labelled as such. Polaris does not compute a cost basis or a
 * profit figure here, because the covered trade window is partial.
 */
export async function GET(request: Request) {
  const addressText = new URL(request.url).searchParams.get("address");
  if (!addressText || !isAddress(addressText, { strict: false })) {
    return NextResponse.json({ status: "blocked", reason: "A valid wallet address is required." }, { status: 400 });
  }
  const address = getAddress(addressText.toLowerCase());

  try {
    const client = createGiwaPublicClient();
    const chainId = await client.getChainId();
    if (chainId !== GIWA_CHAIN_ID) {
      throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${chainId}.`);
    }

    const { items } = await listIndexedLaunches();
    const native = await client.getBalance({ address });
    const holdings: Holding[] = [];
    const history: (Awaited<ReturnType<typeof readCurveTrades>>["trades"][number] & {
      token: Address;
      symbol: string | null;
      quoteSymbol: string | null;
    })[] = [];

    for (const launch of items.slice(0, 12)) {
      try {
        const [balance, symbol, name, decimals] = await Promise.all([
          client.readContract({ address: launch.token, abi: LIVE_ERC20_ABI, functionName: "balanceOf", args: [address] }),
          client.readContract({ address: launch.token, abi: LIVE_ERC20_ABI, functionName: "symbol" }),
          client.readContract({ address: launch.token, abi: LIVE_ERC20_ABI, functionName: "name" }),
          client.readContract({ address: launch.token, abi: LIVE_ERC20_ABI, functionName: "decimals" }),
        ]);
        let spot: number | null = null;
        let quoteSymbol: string | null = null;
        try {
          const { snapshot } = await loadMarket(launch.curve, launch.token);
          const quoteDecimals = await client.readContract({
            address: snapshot.state.quoteToken,
            abi: LIVE_ERC20_ABI,
            functionName: "decimals",
          });
          quoteSymbol = await client.readContract({
            address: snapshot.state.quoteToken,
            abi: LIVE_ERC20_ABI,
            functionName: "symbol",
          });
          const price = reservePrice(snapshot.state.baseReserve, snapshot.state.quoteReserve, decimals, quoteDecimals);
          spot = price > 0 ? price : null;
        } catch {
          spot = null;
        }
        const balanceText = formatUnits(balance, decimals);
        if (balance > BigInt(0)) {
          holdings.push({
            token: launch.token,
            symbol,
            name,
            decimals,
            balance: balance.toString(),
            balanceText,
            quoteSymbol,
            spotPrice: spot,
            valueInQuote: spot === null ? null : (Number(balanceText) * spot).toFixed(6),
            valueSource: "Curve reserve ratio at the last read block",
          });
        }
      } catch {
        // Skip tokens that cannot be read.
      }
      try {
        const read = await readCurveTrades(launch.curve, BigInt(launch.blockNumber), 1);
        const mine = read.trades.filter((trade) => trade.traderAddress.toLowerCase() === address.toLowerCase());
        if (mine.length) {
          const symbol = await client.readContract({ address: launch.token, abi: LIVE_ERC20_ABI, functionName: "symbol" });
          for (const trade of mine) {
            history.push({ ...trade, token: launch.token, symbol, quoteSymbol: null });
          }
        }
      } catch {
        // Trade history is best effort inside the scanned block window.
      }
    }

    return NextResponse.json({
      status: "ready",
      chainId: GIWA_CHAIN_ID,
      address,
      nativeBalance: native.toString(),
      nativeBalanceText: formatUnits(native, 18),
      holdings,
      history,
      historyScope: "Swap logs on the newest indexed curves inside the scanned block window",
      note: "Balances are chain reads. Values in the quote asset use the curve reserve ratio, not a quote or a trade. Average cost and profit need complete trade history, which this window does not provide, so Polaris shows none.",
      costBasisAvailable: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown portfolio read error";
    console.error("GIWA portfolio read failed", { message });
    return NextResponse.json({
      status: "blocked",
      chainId: GIWA_CHAIN_ID,
      address,
      reason: "Wallet positions could not be read from GIWA Sepolia.",
      error: message,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
