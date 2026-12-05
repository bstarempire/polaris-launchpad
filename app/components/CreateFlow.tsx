"use client";

import { useCallback, useSyncExternalStore } from "react";

type CreateDraft = { name: string; step: number };

const storageKey = "polaris-create-draft";
const changeEvent = "polaris-create-draft-change";
const defaultDraft: CreateDraft = { name: "Aurora Fund", step: 1 };
let cachedRaw: string | null | undefined;
let cachedDraft = defaultDraft;

function parseDraft(raw: string | null): CreateDraft {
  if (!raw) return defaultDraft;
  try {
    const value = JSON.parse(raw) as { name?: unknown; step?: unknown };
    return {
      name:
        typeof value.name === "string" && value.name.length > 0
          ? value.name
          : defaultDraft.name,
      step:
        typeof value.step === "number" &&
        Number.isInteger(value.step) &&
        value.step >= 1 &&
        value.step <= 4
          ? value.step
          : defaultDraft.step,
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