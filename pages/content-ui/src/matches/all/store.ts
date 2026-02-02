export type VaultTag = "good" | "bad" | "blocked";

export type VaultRecord = {
  id: string;
  tag: VaultTag;
  title: string;
  address: string;
  apr: string;
  tvl: string;
  updatedAt: number;
};

export type VaultSettings = {
  tableIndex: number | null;
  tagFilters: Record<VaultTag, boolean>;
  minTvl?: number | null;
  minApr?: number | null;
  minAgeDays?: number | null;
  panelPosition?: { top: number; right: number };
  panelCollapsed?: boolean;
};

const DB_NAME = "hyperliquid-vault-tags";
const STORE_NAME = "vault_tags";
const SETTINGS_KEY = "hl_vault_settings_v1";

export const defaultSettings: VaultSettings = {
  tableIndex: null,
  tagFilters: { good: true, bad: true, blocked: true },
  minTvl: null,
  minApr: null,
  minAgeDays: null,
  panelPosition: { top: 16, right: 16 },
  panelCollapsed: false,
};

const normalizeSettings = (value: unknown): VaultSettings => {
  if (!value || typeof value !== "object") return defaultSettings;
  const parsed = value as Partial<VaultSettings> & {
    hideTagged?: boolean;
    filterMode?: string;
  };
  const tagFilters =
    parsed.tagFilters && typeof parsed.tagFilters === "object"
      ? {
          good: Boolean(
            (parsed.tagFilters as Record<string, boolean>).good ?? true,
          ),
          bad: Boolean(
            (parsed.tagFilters as Record<string, boolean>).bad ?? true,
          ),
          blocked: Boolean(
            (parsed.tagFilters as Record<string, boolean>).blocked ?? true,
          ),
        }
      : {
          good: true,
          bad:
            parsed.filterMode === "onlyBad"
              ? true
              : parsed.hideTagged
                ? false
                : true,
          blocked: parsed.filterMode === "onlyBad" ? false : true,
        };

  return {
    tableIndex:
      typeof parsed.tableIndex === "number" ? parsed.tableIndex : null,
    tagFilters,
    minTvl:
      typeof parsed.minTvl === "number" && !Number.isNaN(parsed.minTvl)
        ? parsed.minTvl
        : null,
    minApr:
      typeof parsed.minApr === "number" && !Number.isNaN(parsed.minApr)
        ? parsed.minApr
        : null,
    minAgeDays:
      typeof parsed.minAgeDays === "number" && !Number.isNaN(parsed.minAgeDays)
        ? parsed.minAgeDays
        : null,
    panelPosition:
      parsed.panelPosition &&
      typeof parsed.panelPosition.top === "number" &&
      typeof parsed.panelPosition.right === "number"
        ? parsed.panelPosition
        : defaultSettings.panelPosition,
    panelCollapsed: Boolean(parsed.panelCollapsed),
  };
};

export const loadSettings = async (): Promise<VaultSettings> => {
  if (globalThis.chrome?.storage?.local) {
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(result[SETTINGS_KEY]);
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings;
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return defaultSettings;
  }
};

export const saveSettings = async (settings: VaultSettings) => {
  if (globalThis.chrome?.storage?.local) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    return;
  }
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
};

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const withStore = async <T>(
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => IDBRequest<T>,
) => {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    const request = handler(store);
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
};

export const loadAllTagsFromStore = async (): Promise<VaultRecord[]> =>
  withStore<VaultRecord[]>("readonly", (store: IDBObjectStore) =>
    store.getAll(),
  );

export const saveTagToStore = async (record: VaultRecord) => {
  await withStore("readwrite", (store: IDBObjectStore) => store.put(record));
};

export const deleteTagFromStore = async (id: string) => {
  console.log("[VaultTags] deleteTagFromStore", id);
  await withStore("readwrite", (store: IDBObjectStore) => store.delete(id));
};

export const clearTagsFromStore = async () => {
  await withStore("readwrite", (store: IDBObjectStore) => store.clear());
};
