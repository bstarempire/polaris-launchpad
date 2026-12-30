"use client";

import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import { WalletContext } from "./Polaris";
import { CopyButton, LoadingNote, RiskNote } from "./States";
import { resetCreateDraft, SUPPLY_PRESETS, TOKEN_DECIMALS, useCreateDraft, VESTING_OPTIONS } from "./CreateFlow";
import { artworkFileProblem, uploadArtwork, uploadMetadata } from "./upload";
import { createGiwaPublicClient, GIWA_CHAIN_ID } from "../../lib/live/giwa";

type FeeEstimate = {
  status: "ready" | "blocked";
  configId?: string;
  configSource?: string;
  poolCreationFee?: string;
  poolCreationFeeFormatted?: string;
  gasPrice?: string;
  gasPriceGwei?: string;
  note?: string;
  reason?: string;
  error?: string;
};

const STEPS = [
  { id: 1, title: "Token basics" },
  { id: 2, title: "Supply & links" },
  { id: 3, title: "Launch & trust" },
  { id: 4, title: "Review" },
] as const;

function shortAddress(value: string) {
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}

function socialUrl(value: string, kind: "website" | "x" | "telegram") {
  const clean = value.trim();
  if (!clean) return "";
  if (/^https?:\/\/\S+$/i.test(clean)) return clean;
  if (kind === "website") return `https://${clean}`;
  const handle = clean.replace(/^@/, "");
  return kind === "x" ? `https://x.com/${handle}` : `https://t.me/${handle}`;
}

/**
 * Step-by-step Create Token wizard.
 *
 * The deployment path is unchanged from the audited flow: prepare through
 * `/api/live/create`, confirm in the wallet, then reconcile the on-chain
 * `LaunchCreated` receipt before any success message. After confirmation the
 * page redirects to the new token's Trade screen by its deployed address.
 */
export default function CreateWizard() {
  const [draft, updateDraft] = useCreateDraft();
  const { name, symbol, description, totalSupply, website, twitter, telegram, metadataURI, artworkUrl, vestingDays, revokeFreeze, revokeMint, revokeMetadata } = draft;
  const wallet = useContext(WalletContext);
  const [step, setStep] = useState(1);
  const [stepError, setStepError] = useState("");
  const [configStatus, setConfigStatus] = useState<{ status: string; configId?: string; error?: string } | null>(null);
  const [fees, setFees] = useState<FeeEstimate | null>(null);
  const [feeError, setFeeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ token: string; transactionHash: string } | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Leaving /create clears the draft, so the next visit starts fresh.
  useEffect(() => () => resetCreateDraft(), []);

  useEffect(() => {
    fetch("/api/operator/graduation/register", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not verify the registered Standard Config.");
        setConfigStatus(result);
      })
      .catch((cause) => setConfigStatus({ status: "blocked", error: cause instanceof Error ? cause.message : "Could not verify the registered Standard Config." }));
  }, []);

  useEffect(() => {
    if (step !== 4) return;
    const controller = new AbortController();
    async function loadFees() {
      setFees(null);
      setFeeError("");
      try {
        const response = await fetch("/api/live/create", { cache: "no-store", signal: controller.signal });
        const body = (await response.json()) as FeeEstimate;
        if (controller.signal.aborted) return;
        if (!response.ok || body.status !== "ready") {
          throw new Error(body.reason || body.error || "Fee data is unavailable.");
        }
        setFees(body);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setFeeError(cause instanceof Error ? cause.message : "Fee data is unavailable.");
      }
    }
    void loadFees();
    return () => controller.abort();
  }, [step]);

  const supplyValue = Number(totalSupply.replace(/[,\s]/g, ""));
  const supplyReadout = Number.isFinite(supplyValue) && supplyValue > 0 ? supplyValue.toLocaleString("en-US") : "—";
  const presetLabel = (value: string) => {
    const numeric = Number(value);
    if (numeric >= 1_000_000_000) return `${numeric / 1_000_000_000}B`;
    if (numeric >= 1_000_000) return `${numeric / 1_000_000}M`;
    return String(numeric);
  };

  function problemForStep(which: number) {
    const cleanName = name.trim();
    const cleanSymbol = symbol.trim().toUpperCase();
    const cleanDescription = description.trim();
    if (which === 1) {
      if (cleanName.length < 2) return "Enter a token name with at least 2 characters.";
      if (cleanName.length > 32) return "Keep the token name at 32 characters or fewer.";
      if (!/^[A-Z0-9]{3,10}$/.test(cleanSymbol)) return "Use 3 to 10 letters or digits for the symbol.";
      if (cleanDescription.length > 500) return "Keep the description at 500 characters or fewer.";
      return "";
    }
    if (which === 2) {
      if (!Number.isFinite(supplyValue) || supplyValue <= 0 || !Number.isInteger(supplyValue)) return "Enter a whole total supply above zero.";
      const socials = [website, twitter, telegram].map((value) => value.trim()).filter(Boolean);
      if (socials.some((value) => /\s/.test(value))) return "Remove the spaces from the social links.";
      if (socials.some((value) => value.length > 300)) return "Keep each social link at 300 characters or fewer.";
      return "";
    }
    if (which === 4) {
      const uri = metadataURI.trim();
      if (uri && !/^(ipfs:\/\/|https:\/\/)/.test(uri)) return "The metadata URI must start with ipfs:// or https://.";
    }
    return "";
  }

  function nextStep() {
    const problem = problemForStep(step);
    if (problem) {
      setStepError(problem);
      return;
    }
    setStepError("");
    setStep((current) => Math.min(4, current + 1));
  }

  function goToStep(target: number) {
    if (target > step) {
      for (let index = step; index < target; index += 1) {
        const problem = problemForStep(index);
        if (problem) {
          setStep(index);
          setStepError(problem);
          return;
        }
      }
    }
    setStepError("");
    setStep(target);
  }

  async function chooseArtwork(file: File) {
    setUploadError("");
    const problem = artworkFileProblem(file);
    if (problem) { setUploadError(problem); return; }
    const provider = wallet.provider || window.ethereum;
    if (!provider || !wallet.address) { setUploadError("Connect a wallet before uploading artwork."); return; }
    if (wallet.chainId !== GIWA_CHAIN_ID) { setUploadError("Switch the wallet to GIWA Sepolia (91342) before uploading."); return; }
    setUploadBusy(true);
    try {
      const result = await uploadArtwork({ provider, address: wallet.address, file });
      updateDraft({ artworkUrl: result.secureUrl, artworkPublicId: result.publicId });
    } catch (cause) {
      const code = (cause as { code?: number })?.code;
      setUploadError(code === 4001 ? "Upload approval rejected in the wallet." : cause instanceof Error ? cause.message : "The artwork upload failed.");
    } finally {
      setUploadBusy(false);
    }
  }

  async function createOnChain() {
    setBusy(true); setError(""); setCreated(null);
    let submittedHash = "";
    try {
      const problem = problemForStep(1) || problemForStep(2) || problemForStep(4);
      if (problem) throw new Error(problem);
      const provider = wallet.provider || window.ethereum;
      if (!provider || !wallet.address) throw new Error("Connect a wallet before creating a live launch.");
      const accounts = await provider.request({ method: "eth_accounts" }) as string[];
      if (!accounts?.[0] || accounts[0].toLowerCase() !== wallet.address.toLowerCase()) throw new Error("The connected wallet changed. Reconnect and try again.");
      const chain = Number.parseInt(await provider.request({ method: "eth_chainId" }) as string, 16);
      if (chain !== GIWA_CHAIN_ID) throw new Error("Switch the connected wallet to GIWA Sepolia (91342).");

      const cleanName = name.trim();
      const cleanSymbol = symbol.trim().toUpperCase();
      const cleanDescription = description.trim();
      let resolvedMetadataURI = metadataURI.trim();
      if (!resolvedMetadataURI) {
        const websiteUrl = socialUrl(website, "website");
        const twitterUrl = socialUrl(twitter, "x");
        const telegramUrl = socialUrl(telegram, "telegram");
        resolvedMetadataURI = await uploadMetadata({
          provider,
          address: wallet.address,
          metadata: {
            name: cleanName,
            symbol: cleanSymbol,
            description: cleanDescription,
            totalSupply: totalSupply.replace(/[,\s]/g, ""),
            decimals: TOKEN_DECIMALS,
            vestingDays,
            authorities: { freezeRevoked: revokeFreeze, mintRevoked: revokeMint, metadataRevoked: revokeMetadata },
            ...(artworkUrl ? { image: artworkUrl } : {}),
            ...(websiteUrl ? { website: websiteUrl } : {}),
            ...(twitterUrl ? { twitter: twitterUrl } : {}),
            ...(telegramUrl ? { telegram: telegramUrl } : {}),
          },
        });
        updateDraft({ metadataURI: resolvedMetadataURI });
      }

      const preparedResponse = await fetch("/api/live/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepare", address: wallet.address, name: cleanName, symbol: cleanSymbol, metadataURI: resolvedMetadataURI, vestingDays, policy: { quoteToken: "WETH", quoteDecimals: 18, target: "6.5 WETH", migration: "confirmed-on-chain" } }),
      });
      const prepared = await preparedResponse.json();
      if (!preparedResponse.ok || prepared.status !== "ready") throw new Error(prepared.error || "Could not prepare the live launch.");

      const transactionHash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: wallet.address, to: prepared.transaction.to, data: prepared.transaction.data, value: `0x${BigInt(prepared.transaction.value).toString(16)}` }],
      });
      if (typeof transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) throw new Error("Wallet did not return a valid transaction hash.");
      submittedHash = transactionHash;

      const client = createGiwaPublicClient();
      const rpcChainId = await client.getChainId();
      if (rpcChainId !== GIWA_CHAIN_ID) throw new Error(`GIWA RPC chain mismatch: expected ${GIWA_CHAIN_ID}, received ${rpcChainId}.`);
      const confirmationResponse = await fetch("/api/live/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          address: wallet.address,
          name: cleanName,
          symbol: cleanSymbol,
          metadataURI: resolvedMetadataURI,
          configId: prepared.configId,
          configHash: prepared.configHash,
          transactionHash,
        }),
      });
      const confirmation = await confirmationResponse.json();
      if (!confirmationResponse.ok || confirmation.status !== "ready") throw new Error(confirmation.error || `Transaction ${transactionHash} needs receipt verification.`);
      setCreated({ token: confirmation.token, transactionHash: confirmation.transactionHash });
    } catch (cause) {
      const code = (cause as { code?: number })?.code;
      setError(code === 4001 ? "Wallet request rejected. No launch was submitted." : submittedHash ? `Launch transaction ${submittedHash} was submitted; verify its receipt before retrying. ${cause instanceof Error ? cause.message : "Receipt reconciliation failed."}` : cause instanceof Error ? cause.message : "Live launch creation failed.");
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    const shareUrl = `${typeof window === "undefined" ? "" : window.location.origin}/trade?token=${created.token}`;
    return (
      <div className="studio-stack">
        <div className="studio-card create-success-card">
          <div className="create-success" role="status">
            <span className="create-success-icon" aria-hidden="true">✓</span>
            <div>
              <b>Token created successfully</b>
              <p>Your launch is confirmed on GIWA Sepolia. Share the link, open the curve on Trade, or find it on Launches.</p>
              <dl className="review-rows success-rows">
                <dt>Contract address</dt><dd><code title={created.token}>{created.token}</code></dd>
                <dt>Receipt</dt><dd><code title={created.transactionHash}>{shortAddress(created.transactionHash)}</code></dd>
                <dt>Share link</dt><dd><code className="share-link">{shareUrl || `/trade?token=${created.token}`}</code></dd>
              </dl>
              <div className="success-actions">
                <Link className="home-cta primary" href={`/trade?token=${created.token}`}>View on Trade</Link>
                <Link className="home-cta secondary" href={`/launch/91342/${created.token}`}>Token page</Link>
                <Link className="home-cta secondary" href="/launches">Open Launches</Link>
              </div>
              <div className="success-copy">
                <CopyButton value={created.token} label="Copy contract address" />
                <CopyButton value={shareUrl || `/trade?token=${created.token}`} label="Copy share link" />
                <a className="home-cta secondary" href={`https://sepolia-explorer.giwa.io/address/${created.token}`} target="_blank" rel="noreferrer">Explorer ↗</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-stack">
      <RiskNote context="A confirmed launch deploys a real contract on GIWA Sepolia testnet. A launch is not an audit or a promise of value." />
      <ol className="wizard-progress" aria-label="Create token steps">
        {STEPS.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`wizard-step${step === item.id ? " active" : ""}${step > item.id ? " done" : ""}`}
              onClick={() => goToStep(item.id)}
              aria-current={step === item.id ? "step" : undefined}
            >
              <span>{step > item.id ? "✓" : item.id}</span>
              <b>{item.title}</b>
            </button>
          </li>
        ))}
      </ol>

      <div className="create-wizard-grid">
        <div className="studio-stack wizard-fields">
          {step === 1 && (
            <section className="studio-card">
              <div className="studio-card-head"><span className="studio-step">01</span><div><h3>Token basics</h3><p>Name, symbol and an optional image for your launch.</p></div></div>
              <div className="studio-fields">
                <label>Token name<input value={name} maxLength={32} onChange={(event) => { updateDraft({ name: event.target.value }); setStepError(""); }} placeholder="Aurora Fund" title="2 to 32 characters. Example: Aurora Fund"/><small>2 to 32 characters. Example: Aurora Fund.</small></label>
                <label>Symbol<input value={symbol} maxLength={10} onChange={(event) => { updateDraft({ symbol: event.target.value.toUpperCase() }); setStepError(""); }} placeholder="AUR" title="3 to 10 letters or digits. Example: AUR"/><small>3 to 10 letters or digits. Example: AUR. It appears as $AUR on cards.</small></label>
                <label>Description<span className="studio-optional">Optional</span><textarea value={description} maxLength={500} onChange={(event) => updateDraft({ description: event.target.value })} placeholder="What the launch is for. Example: A community token for Aurora backers." title="Up to 500 characters. Shown on the token card and Trade page."/><small>{description.length}/500 · Shown on the token card and Trade page.</small></label>
                {artworkUrl ? (
                  <div className="artwork-preview">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={artworkUrl} alt="Uploaded launch artwork" />
                    <div><b>Image uploaded</b></div>
                    <button type="button" className="secondary-button" onClick={() => updateDraft({ artworkUrl: "", artworkPublicId: "" })} disabled={uploadBusy}>Remove</button>
                  </div>
                ) : (
                  <label
                    className={`uploader${dragOver ? " dragging" : ""}${uploadBusy ? " busy" : ""}`}
                    title="PNG or JPG up to 10 MB. Drop a file here or tap to choose. Your wallet signs the file hash; no transaction is sent."
                    onDragOver={(event) => { event.preventDefault(); if (!uploadBusy) setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(event) => { event.preventDefault(); setDragOver(false); if (uploadBusy) return; const file = event.dataTransfer.files?.[0]; if (file) void chooseArtwork(file); }}
                  >
                    <b>{uploadBusy ? "Waiting for wallet and storage…" : dragOver ? "Drop the image to upload" : "Choose or drop an image"}</b>
                    <span>PNG or JPG · up to 10 MB · optional · your wallet signs the file hash</span>
                    <input type="file" accept="image/png,image/jpeg" disabled={uploadBusy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void chooseArtwork(file); }}/>
                    {uploadBusy && <i className="upload-progress" aria-hidden="true" />}
                  </label>
                )}
                {uploadError && <p className="form-error" role="alert">{uploadError}</p>}
                {!wallet.address && <p className="form-hint">Image upload is optional. To add an image, connect a wallet first. The wallet signs the file hash before storage accepts it. No transaction is sent.</p>}
                {wallet.address && !artworkUrl && <p className="form-hint">You can also skip the image and launch without one. A wallet signature proves you added the file; it costs no gas.</p>}
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="studio-card">
              <div className="studio-card-head"><span className="studio-step">02</span><div><h3>Supply &amp; links</h3><p>Set the metadata supply and optional links.</p></div></div>
              <div className="studio-fields">
                <label>Total supply<input value={totalSupply} inputMode="numeric" onChange={(event) => { updateDraft({ totalSupply: event.target.value.replace(/[^0-9,]/g, "") }); setStepError(""); }} placeholder="1000000000" title="A whole number above zero. Example: 1000000000 (1 billion)."/><small>Whole number above zero. Example: 1000000000. Pick a preset or type your own.</small></label>
                <div className="supply-presets">{SUPPLY_PRESETS.map((value) => <button type="button" key={value} className={totalSupply.replace(/[,\s]/g, "") === value ? "active" : ""} onClick={() => updateDraft({ totalSupply: value })}>{presetLabel(value)}</button>)}</div>
                <div className="studio-readout"><span>Total supply</span><b>{supplyReadout}</b></div>
                <div className="studio-readout"><span>Decimals</span><b>{TOKEN_DECIMALS}</b></div>
                <label>Website<span className="studio-optional">Optional</span><input value={website} maxLength={300} onChange={(event) => updateDraft({ website: event.target.value })} placeholder="polaris.finance" title="Example: polaris.finance or https://polaris.finance"/><small>Example: polaris.finance. https:// is added for you.</small></label>
                <label>X<span className="studio-optional">Optional</span><input value={twitter} maxLength={300} onChange={(event) => updateDraft({ twitter: event.target.value })} placeholder="@polaris" title="Example: @polaris or a full x.com link"/><small>Example: @polaris or a full x.com link.</small></label>
                <label>Telegram<span className="studio-optional">Optional</span><input value={telegram} maxLength={300} onChange={(event) => updateDraft({ telegram: event.target.value })} placeholder="@polaris" title="Example: @polaris or a full t.me link"/><small>Example: @polaris or a full t.me link.</small></label>
                <p className="studio-note">A bare handle becomes a full URL. Spaces are not allowed. Supply and decimals are stored in the token metadata. The verified V4 Config sets the on-chain supply.</p>
              </div>
            </section>
          )}

          {step === 3 && (
            <>
              <section className="studio-card">
                <div className="studio-card-head"><span className="studio-step">03</span><div><h3>Launchpad &amp; vesting</h3><p>Choose the vesting period and review the curve pool.</p></div></div>
                <div className="studio-fields">
                  <label>Vesting duration<select value={String(vestingDays)} onChange={(event) => updateDraft({ vestingDays: Number(event.target.value) })} title="How long the vesting period lasts, in days.">{VESTING_OPTIONS.map((days) => <option key={days} value={days}>{days} days</option>)}</select><small>Sent with the launch request. The on-chain release schedule follows the verified Config. 30 days is a common choice for a first launch.</small></label>
                  <div className="studio-readout"><span>Curve pool</span><b>V4 bonding curve · WETH</b></div>
                  <div className="studio-readout"><span>Migration target</span><b>6.5 WETH</b></div>
                  <p className="studio-note">The launch uses the registered Standard Config on GIWA Sepolia. The curve price starts from the Config start point and rises as people buy.</p>
                </div>
              </section>
              <section className="studio-card">
                <div className="studio-card-head"><span className="studio-step">04</span><div><h3>Trust &amp; authority revocation</h3><p>Choose which authorities to revoke. Your choice is saved in the token metadata.</p></div></div>
                <div className="trust-toggles">
                  <label className="trust-toggle"><span><b>Revoke Freeze Authority</b><small>Guarantees token accounts can never be frozen. Essential for liquidity pools.</small></span><span className="toggle-track"><input type="checkbox" checked={revokeFreeze} onChange={(event) => updateDraft({ revokeFreeze: event.target.checked })} aria-label="Revoke Freeze Authority"/><i aria-hidden="true"/></span></label>
                  <label className="trust-toggle"><span><b>Revoke Mint Authority</b><small>Supply becomes 100% fixed forever. No new tokens can ever be printed.</small></span><span className="toggle-track"><input type="checkbox" checked={revokeMint} onChange={(event) => updateDraft({ revokeMint: event.target.checked })} aria-label="Revoke Mint Authority"/><i aria-hidden="true"/></span></label>
                  <label className="trust-toggle"><span><b>Revoke Metadata Authority</b><small>Token name, symbol, logo and links become permanently immutable.</small></span><span className="toggle-track"><input type="checkbox" checked={revokeMetadata} onChange={(event) => updateDraft({ revokeMetadata: event.target.checked })} aria-label="Revoke Metadata Authority"/><i aria-hidden="true"/></span></label>
                </div>
                <p className="studio-note">The verified V4 Config fixes the supply at launch. The metadata records these choices for readers of the token file.</p>
              </section>
              <section className="studio-card">
                <div className="studio-card-head"><span className="studio-step">05</span><div><h3>Trust &amp; safeguards</h3><p>Fixed by the verified on-chain Config. This page cannot change them.</p></div></div>
                <div className="trust-grid">
                  <div className="trust-card"><span className="trust-icon" aria-hidden="true">◆</span><b>Fixed supply</b><p>No arbitrary minting. The supply is set at launch.</p><span className="trust-tag">Enforced</span></div>
                  <div className="trust-card"><span className="trust-icon" aria-hidden="true">◇</span><b>Verified bonding curve</b><p>Each quote comes from the on-chain V4 curve.</p><span className="trust-tag">On-chain</span></div>
                  <div className="trust-card"><span className="trust-icon" aria-hidden="true">◷</span><b>Transparent vesting</b><p>The release schedule follows the verified Config.</p><span className="trust-tag">Config</span></div>
                </div>
              </section>
            </>
          )}

          {step === 4 && (
            <section className="studio-card review-card">
              <div className="studio-card-head"><span className="studio-step">06</span><div><h3>Review &amp; launch</h3><p>Check every field, then confirm in your wallet.</p></div></div>
              {artworkUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="review-artwork" src={artworkUrl} alt="Launch image"/>
              )}
              <dl className="review-rows">
                <dt>Name</dt><dd>{name.trim() || "not set"}</dd>
                <dt>Symbol</dt><dd>{symbol.trim().toUpperCase() || "no symbol"}</dd>
                <dt>Description</dt><dd>{description.trim() || "not set"}</dd>
                <dt>Image</dt><dd>{artworkUrl ? "added" : "not added"}</dd>
                <dt>Total supply</dt><dd>{supplyReadout} · {TOKEN_DECIMALS} decimals</dd>
                <dt>Social links</dt><dd>{[website, twitter, telegram].map((value) => value.trim()).filter(Boolean).length || "none"}</dd>
                <dt>Vesting</dt><dd>{vestingDays} days</dd>
                <dt>Revoked</dt><dd>{[revokeFreeze && "freeze", revokeMint && "mint", revokeMetadata && "metadata"].filter(Boolean).join(", ") || "none"}</dd>
                <dt>Network</dt><dd>GIWA Sepolia (91342)</dd>
                <dt>Creator</dt><dd>{wallet.address ? <span title={wallet.address}>{shortAddress(wallet.address)}</span> : "Connect wallet"}</dd>
              </dl>

              <div className="fee-estimate">
                <b>Fee and gas estimate</b>
                {feeError && <p className="form-error">{feeError}</p>}
                {!fees && !feeError && <LoadingNote label="Reading the Standard Config fee and the GIWA Sepolia gas price. This takes a moment." />}
                {fees && (
                  <>
                    <dl className="review-rows">
                      <dt>Pool creation fee</dt><dd>{fees.poolCreationFeeFormatted} ETH · Config #{fees.configId}</dd>
                      <dt>Gas price</dt><dd>{fees.gasPriceGwei} gwei · current GIWA Sepolia RPC value</dd>
                      <dt>Gas used</dt><dd>Set by the wallet simulation before you sign.</dd>
                    </dl>
                    <p className="studio-note">{fees.note}</p>
                  </>
                )}
              </div>

              {configStatus?.status !== "ready" && <p className="form-hint" role="status">{configStatus?.error || "An enabled 6.5 WETH Standard Config must be registered in Operator → Graduation before creation."}</p>}
              {stepError && <p className="form-error" role="alert">{stepError}</p>}
              {error && <p className="form-error" role="alert">{error}</p>}
              {busy && <LoadingNote label="Waiting for your wallet and the on-chain receipt. Keep this tab open." />}
              <button className="review-button" onClick={() => void createOnChain()} disabled={busy || configStatus?.status !== "ready" || !wallet.address} aria-busy={busy}>
                {busy ? "Waiting for wallet and receipt…" : "Approve in wallet"}
              </button>
              {!busy && <p className="studio-note">No token is deployed until you confirm the transaction in your wallet and the receipt is checked on-chain.</p>}
            </section>
          )}

          {stepError && step !== 4 && <p className="form-error" role="alert">{stepError}</p>}
          <div className="wizard-actions">
            <button type="button" className="secondary-button" onClick={() => goToStep(Math.max(1, step - 1))} disabled={step === 1 || busy}>Back</button>
            {step < 4
              ? <button type="button" className="review-button" onClick={nextStep} disabled={busy}>Next</button>
              : null}
          </div>
        </div>

        <aside className="studio-card token-preview-card" aria-label="Live token preview">
          <span className="eyebrow">LIVE PREVIEW</span>
          {artworkUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="preview-artwork" src={artworkUrl} alt="Token artwork preview"/>
          ) : (
            <span className="token-mark preview-mark" aria-hidden="true"><i>{(symbol || "?").slice(0, 2)}</i></span>
          )}
          <h3>{name.trim() || "Your token name"}</h3>
          <p className="preview-symbol">{symbol.trim() ? `$${symbol.trim().toUpperCase()}` : "$SYMBOL"}</p>
          <p className="preview-description">{description.trim() || "Your short description appears here."}</p>
          <div className="card-metrics">
            <span>Total supply<b>{supplyReadout}</b></span>
            <span>Vesting<b>{vestingDays} days</b></span>
          </div>
          <p className="studio-note">Preview only. The token exists on-chain after a confirmed deployment.</p>
        </aside>
      </div>
    </div>
  );
}
