import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "../components/Polaris";

export const metadata: Metadata = {
  title: "Risk Disclaimer — Polaris Pad",
  description: "Risk information for Polaris Pad on GIWA Sepolia testnet.",
};

export default function RiskPage() {
  return (
    <AppShell>
      <div className="page work-page">
        <div className="work-head">
          <div>
            <span className="eyebrow">LEGAL</span>
            <h1>Risk Disclaimer</h1>
            <p>Read this before you create, buy or sell any token on Polaris Pad.</p>
          </div>
        </div>
        <div className="detail-card risk-content">
          <h3>Testnet only</h3>
          <p className="panel-note">Polaris Pad runs on GIWA Sepolia (chain 91342), a test network. Tokens, balances and trades here have no guaranteed market value.</p>
          <h3>Token risk</h3>
          <p className="panel-note">Anyone can create a token through the launch factory. A token launch does not mean the project is safe, audited or honest. Token prices can rise or fall by a large amount, and a bonding curve can fill an order at a much worse price than expected. Check the price impact warning shown before you confirm a trade.</p>
          <h3>Smart contract risk</h3>
          <p className="panel-note">Smart contracts can contain defects. Curve reads, quotes and receipts are checked against GIWA Sepolia, but this is not a security audit of any token or contract.</p>
          <h3>No advice</h3>
          <p className="panel-note">Polaris Pad gives no financial, investment, legal or tax advice. You are responsible for your own decisions.</p>
          <h3>Wallet safety</h3>
          <p className="panel-note">Polaris never asks for your private key or seed phrase. Every transaction needs your explicit confirmation in your wallet. Transactions are sent on GIWA Sepolia only.</p>
          <h3>Data limits</h3>
          <p className="panel-note">Launch lists, trades and charts use a scanned block window of the public GIWA Sepolia RPC. Coverage is shown on each screen. Missing data is shown as unavailable, never as a sample value.</p>
          <p className="panel-note"><Link className="explorer-link" href="/terms">Terms</Link> · <Link className="explorer-link" href="/privacy">Privacy</Link></p>
        </div>
      </div>
    </AppShell>
  );
}
