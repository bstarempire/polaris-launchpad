"use client";

import { useCallback, useSyncExternalStore } from "react";

export type CreateDraft = {
  name: string;
  symbol: string;
  description: string;
  totalSupply: string;
  website: string;
  twitter: string;
  telegram: string;
  metadataURI: string;
  artworkUrl: string;
  artworkPublicId: string;
  vestingDays: number;
  revokeFreeze: boolean;
  revokeMint: boolean;
  revokeMetadata: boolean;
  step: number;
};

export const SUPPLY_PRESETS = ["1000000", "100000000", "1000000000", "10000000000"] as const;
export const TOKEN_DECIMALS = 18;

export const VESTING_OPTIONS = [7, 14, 30, 60, 90, 180, 365] as const;

const storageKey = "polaris-create-draft-v2";
const changeEvent = "polaris-create-draft-change";
const defaultDraft: CreateDraft = {
  name: "",
  symbol: "",
  description: "",
  totalSupply: "1000000000",
  website: "",
  twitter: "",
  telegram: "",
  metadataURI: "",
  artworkUrl: "",
  artworkPublicId: "",
  vestingDays: 30,
  revokeFreeze: true,
  revokeMint: true,
  revokeMetadata: true,
  step: 1,
};
let cachedRaw: string | null | undefined;
let cachedDraft = defaultDraft;

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function parseDraft(raw: string | null): CreateDraft {
  if (!raw) return defaultDraft;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const step =
      typeof value.step === "number" && Number.isInteger(value.step) && value.step >= 1 && value.step <= 4
        ? value.step
        : defaultDraft.step;
    return {
      name: text(value.name, 64),
      symbol: text(value.symbol, 10),
      description: text(value.description, 500),
      totalSupply: text(value.totalSupply, 30) || defaultDraft.totalSupply,
      website: text(value.website, 300),
      twitter: text(value.twitter, 300),
      telegram: text(value.telegram, 300),
      metadataURI: text(value.metadataURI, 500),
      artworkUrl: text(value.artworkUrl, 500),
      artworkPublicId: text(value.artworkPublicId, 200),
      vestingDays:
        typeof value.vestingDays === "number" &&
        (VESTING_OPTIONS as readonly number[]).includes(value.vestingDays)
          ? value.vestingDays
          : defaultDraft.vestingDays,
      revokeFreeze: typeof value.revokeFreeze === "boolean" ? value.revokeFreeze : defaultDraft.revokeFreeze,
      revokeMint: typeof value.revokeMint === "boolean" ? value.revokeMint : defaultDraft.revokeMint,
      revokeMetadata:
        typeof value.revokeMetadata === "boolean" ? value.revokeMetadata : defaultDraft.revokeMetadata,
      step,
    };
  } catch {
    return defaultDraft;
  }
}

function getDraftSnapshot(): CreateDraft {
  if (typeof window === "undefined") return defaultDraft;
  const raw = window.localStorage.getItem(storageKey);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedDraft = parseDraft(raw);
  }
  return cachedDraft;
}

function subscribeToDraft(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) {
      cachedRaw = undefined;
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changeEvent, onChange);
  };
}

/** Clears the saved draft so /create always starts fresh. */
export function resetCreateDraft() {
  if (typeof window === "undefined") return;
  const raw = JSON.stringify(defaultDraft);
  window.localStorage.setItem(storageKey, raw);
  cachedRaw = raw;
  cachedDraft = defaultDraft;
  window.dispatchEvent(new Event(changeEvent));
}

export function useCreateDraft() {
  const draft = useSyncExternalStore(
    subscribeToDraft,
    getDraftSnapshot,
    () => defaultDraft,
  );
  const updateDraft = useCallback((update: Partial<CreateDraft>) => {
    const next = { ...getDraftSnapshot(), ...update };
    const raw = JSON.stringify(next);
    window.localStorage.setItem(storageKey, raw);
    cachedRaw = raw;
    cachedDraft = next;
    window.dispatchEvent(new Event(changeEvent));
  }, []);

  return [draft, updateDraft] as const;
}
