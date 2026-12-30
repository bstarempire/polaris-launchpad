import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "../components/Polaris";

export const metadata: Metadata = {
  title: "Help Center — Polaris Pad",
  description: "How to create a token, how the bonding curve works, what Verified Read means, and how to connect a wallet on GIWA Sepolia.",
};

const CREATE_STEPS = [
  { n: 1, title: "Connect a wallet", body: "Use MetaMask, Rabby or another injected wallet. Polaris asks the wallet to switch to GIWA Sepolia (chain 91342). It never asks for a seed phrase or private key." },
  { n: 2, title: "Token basics", body: "Enter a name (2 to 32 characters) and a symbol (3 to 10 letters or digits). Optionally drop a PNG or JPG image up to 10 MB. The wallet signs the file hash before upload. No transaction is sent." },
  { n: 3, title: "Supply and links", body: "Pick a whole total supply above zero, such as 1,000,000,000. Add an optional website, X and Telegram link. A bare handle becomes a full URL." },
  { n: 4, title: "Review and launch", body: "Check every field and the live fee and gas estimate. Choose the vesting period and authority settings. Confirm the transaction in your wallet. The launch appears only after the receipt is checked on-chain." },
];

const CURVE_STEPS = [
  { title: "The curve sets the price", body: "Each launch has a V4 bonding curve that holds WETH and the new token. The spot price is the ratio of the two reserves. It rises as people buy and falls as people sell." },
  { title: "Quotes come from the curve", body: "When you enter an amount, Polaris asks the curve for a read-only quote. It shows the expected output, the minimum output after slippage, the curve fee and the price impact." },
  { title: "Price impact", body: "A large order moves the curve price. If the move is above 5%, Polaris shows a high price impact warning before you confirm. The trade is not blocked, but you may get much less than the spot price suggests." },
  { title: "Graduation", body: "The curve has a migration target from the registered Config (6.5 WETH for the standard Config). When the quote reserve reaches the target, the launch is ready to migrate to a pool. Polaris does not yet trade graduated pools, so those tokens show a read-only state." },
];

const FAQ = [
  { q: "What does launch cost?", a: "The review step reads the current pool creation fee and gas price from GIWA Sepolia before you sign. Gas used is set by the wallet simulation. Image upload only needs a free wallet signature." },
  { q: "Which image formats can I upload?", a: "PNG or JPG, up to 10 MB. The image is optional. Your wallet signs the file hash so storage can verify who added it." },
  { q: "Why does a number say “not available”?", a: "Polaris only shows data it read from GIWA Sepolia. The public RPC has rate limits and the index scans a block window. When a read fails, the screen shows the reason instead of a guess." },
  { q: "What is “Verified read”?", a: "The factory index, the token metadata and the curve getters all read for that launch. It is a data check, not a security audit." },
  { q: "Can I trade a graduated token here?", a: "Not yet. Trading is enabled on active bonding curves only. Graduated launches stay listed with their real state." },
  { q: "Where are rewards, LP positions and profit/loss?", a: "Polaris has no rewards program, pool router integration or complete cost-basis history on GIWA Sepolia yet. Those screens say so and show no sample numbers." },
  { q: "Is Polaris mainnet ready?", a: "No. Polaris runs on GIWA Sepolia testnet. Tokens, balances and trades here have no guaranteed value." },
];

export default function HelpPage() {
  return (
    <AppShell>
      <div className="page help-page">
        <section className="launchpad-head">
          <span className="eyebrow">HELP CENTER</span>
          <h1>How Polaris works</h1>
          <p>Short guides for launching a token, trading on the curve and connecting a wallet on GIWA Sepolia.</p>
          <div className="launchpad-actions">
            <Link className="home-cta primary" href="/create">Create a Token</Link>
            <Link className="home-cta secondary" href="/get-started">Get started</Link>
            <Link className="home-cta secondary" href="/trade">Open Trade</Link>
          </div>
        </section>

        <nav className="help-nav" aria-label="Help topics">
          <a href="#create">Create a token</a>
          <a href="#curve">Bonding curve</a>
          <a href="#verified">Verified Read &amp; LP Lock</a>
          <a href="#wallet">Wallet &amp; network</a>
          <a href="#faq">FAQ</a>
        </nav>

        <section className="help-section" id="create" aria-labelledby="help-create-title">
          <span className="eyebrow">GUIDE 01</span>
          <h2 id="help-create-title">How to create a token</h2>
          <ol className="help-steps">
            {CREATE_STEPS.map((step) => (
              <li key={step.n}>
                <span className="help-step-number" aria-hidden="true">{step.n}</span>
                <div>
                  <b>{step.title}</b>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="panel-note">After a confirmed launch, Polaris shows the contract address, a share link and buttons to open the token on Trade or Launches. <Link className="explorer-link" href="/create">Start a launch →</Link></p>
        </section>

        <section className="help-section" id="curve" aria-labelledby="help-curve-title">
          <span className="eyebrow">GUIDE 02</span>
          <h2 id="help-curve-title">How the bonding curve and graduation work</h2>
          <div className="help-cards">
            {CURVE_STEPS.map((card) => (
              <article className="help-card" key={card.title}>
                <b>{card.title}</b>
                <p>{card.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="help-section" id="verified" aria-labelledby="help-verified-title">
          <span className="eyebrow">GUIDE 03</span>
          <h2 id="help-verified-title">What “Verified Read” and LP Lock mean</h2>
          <div className="help-cards">
            <article className="help-card">
              <b>Verified Read</b>
              <p>A launch is marked “Verified read” when three reads succeed on GIWA Sepolia: the factory index found the launch, the token name, symbol and decimals read, and the curve status and reserves read. It is a data check. It is not a security audit and it does not mean the project is safe or honest.</p>
            </article>
            <article className="help-card">
              <b>LP Lock</b>
              <p>A new token launches on a bonding curve owned by the launch contracts, so there is no open liquidity pool to pull while the curve is active. When a curve graduates, liquidity moves to a canonical pool. Polaris does not yet read or show lock proofs for graduated pools, so it makes no LP lock claim for them.</p>
            </article>
            <article className="help-card">
              <b>What Polaris never shows</b>
              <p>No fake prices, holders, rewards, liquidity or profit/loss. A number appears only when it comes from a chain read or a decoded event. Missing data shows a reason and a retry.</p>
            </article>
          </div>
        </section>

        <section className="help-section" id="wallet" aria-labelledby="help-wallet-title">
          <span className="eyebrow">GUIDE 04</span>
          <h2 id="help-wallet-title">Wallet connection and network switching</h2>
          <div className="help-cards">
            <article className="help-card">
              <b>GIWA Sepolia (chain 91342)</b>
              <p>Tap Connect in the top bar. Polaris asks your wallet for an account, then switches to GIWA Sepolia. If the network is not in your wallet, the wallet asks to add it with the public RPC and explorer.</p>
            </article>
            <article className="help-card">
              <b>Wrong network banner</b>
              <p>If your wallet is on another chain, a banner appears under the top bar. Tap “Switch to GIWA” to move the wallet back. Live reads and trades need GIWA Sepolia.</p>
            </article>
            <article className="help-card">
              <b>Safety</b>
              <p>Polaris never asks for a private key or seed phrase. Every transaction needs your explicit approval in the wallet. Disconnecting in Polaris does not revoke the site permission in your wallet app.</p>
            </article>
          </div>
        </section>

        <section className="help-section" id="faq" aria-labelledby="help-faq-title">
          <span className="eyebrow">FAQ</span>
          <h2 id="help-faq-title">Common questions</h2>
          <div className="help-faq">
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          <p className="panel-note">Still stuck? Read the <Link className="explorer-link" href="/risk">risk disclaimer</Link> or open <Link className="explorer-link" href="/get-started">Get started</Link>.</p>
        </section>
      </div>
    </AppShell>
  );
}
