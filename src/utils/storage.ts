import type {
  AppSettings,
  CallCompassBackup,
  CallRecord,
  DownloadedModelRecord,
  LibraryChatMessage,
  SyncQueueItem,
  TokenUsageRecord,
} from '../types';
import { base64ToBlob, blobToBase64 } from './format';

const DB_NAME = 'callcompass_local_db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'callcompass_settings_v1';
export const LIBRARY_CHAT_STORAGE_KEY = 'callcompass_library_chat_v1';
export const LIBRARY_CHAT_PREFS_KEY = 'callcompass_library_chat_prefs_v1';

const STORES = {
  calls: 'calls',
  audioBlobs: 'audioBlobs',
  syncQueue: 'syncQueue',
  tokenLedger: 'tokenLedger',
  downloadedModels: 'downloadedModels',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: 'cloud',
  defaultLocalModelId: 'whisper-small',
  defaultLocalSummaryModelId: 'qwen2.5-1.5b-instruct',
  defaultCallType: 'auto',
  translateLocalToEnglish: false,
  samplePlaybackMode: 'studio',
  lastBackupAt: null,
  autoSyncOnReconnect: true,
  requireCloudSummaryConsent: true,
  requireLocalSummaryConsent: true,
  defaultSummaryDepth: 'balanced',
  allowCloudSummaryCorrection: true,
  allowCloudLibraryChat: true,
  allowCloudSmartSearch: true,
  allowCloudDecisions: true,
  allowCloudLiveTranslate: true,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.calls)) {
        db.createObjectStore(STORES.calls, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.audioBlobs)) {
        db.createObjectStore(STORES.audioBlobs);
      }
      if (!db.objectStoreNames.contains(STORES.syncQueue)) {
        db.createObjectStore(STORES.syncQueue, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.tokenLedger)) {
        db.createObjectStore(STORES.tokenLedger, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.downloadedModels)) {
        db.createObjectStore(STORES.downloadedModels, { keyPath: 'modelId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open local device database.'));
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Database transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('Database transaction aborted.'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Database request failed.'));
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage quota exceeded — ignore quietly
  }
}

export function loadLibraryChatHistory(): LibraryChatMessage[] {
  try {
    const raw = localStorage.getItem(LIBRARY_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch {
    return [];
  }
}

export function saveLibraryChatHistory(messages: LibraryChatMessage[]): void {
  try {
    localStorage.setItem(LIBRARY_CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    // Storage quota exceeded — ignore quietly
  }
}

export function clearLibraryChatStorage(): void {
  try {
    localStorage.removeItem(LIBRARY_CHAT_STORAGE_KEY);
    localStorage.removeItem(LIBRARY_CHAT_PREFS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function getAllCalls(): Promise<CallRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORES.calls, 'readonly');
  const rows = await reqPromise<CallRecord[]>(tx.objectStore(STORES.calls).getAll());
  return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function putCall(call: CallRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.calls, 'readwrite');
  tx.objectStore(STORES.calls).put(call);
  await txDone(tx);
}

export async function deleteCallRecord(callId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORES.calls, STORES.audioBlobs, STORES.syncQueue], 'readwrite');
  tx.objectStore(STORES.calls).delete(callId);
  tx.objectStore(STORES.audioBlobs).delete(callId);
  const queueStore = tx.objectStore(STORES.syncQueue);
  const allQueue = await reqPromise<SyncQueueItem[]>(queueStore.getAll());
  for (const item of allQueue) {
    if (item.callId === callId) {
      queueStore.delete(item.id);
    }
  }
  await txDone(tx);
}

export async function saveAudioBlob(callId: string, blob: Blob): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.audioBlobs, 'readwrite');
  tx.objectStore(STORES.audioBlobs).put(blob, callId);
  await txDone(tx);
}

export async function getAudioBlob(callId: string): Promise<Blob | null> {
  const db = await openDB();
  const tx = db.transaction(STORES.audioBlobs, 'readonly');
  const result = await reqPromise<Blob | undefined>(tx.objectStore(STORES.audioBlobs).get(callId));
  return result || null;
}

export async function getAllSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await openDB();
  const tx = db.transaction(STORES.syncQueue, 'readonly');
  const rows = await reqPromise<SyncQueueItem[]>(tx.objectStore(STORES.syncQueue).getAll());
  return rows.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function putSyncQueueItem(item: SyncQueueItem): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.syncQueue, 'readwrite');
  tx.objectStore(STORES.syncQueue).put(item);
  await txDone(tx);
}

export async function deleteSyncQueueItem(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.syncQueue, 'readwrite');
  tx.objectStore(STORES.syncQueue).delete(id);
  await txDone(tx);
}

export async function getAllTokenRecords(): Promise<TokenUsageRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORES.tokenLedger, 'readonly');
  const rows = await reqPromise<TokenUsageRecord[]>(tx.objectStore(STORES.tokenLedger).getAll());
  return rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export async function addTokenRecord(record: TokenUsageRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.tokenLedger, 'readwrite');
  tx.objectStore(STORES.tokenLedger).put(record);
  await txDone(tx);
}

export async function clearTokenLedger(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.tokenLedger, 'readwrite');
  tx.objectStore(STORES.tokenLedger).clear();
  await txDone(tx);
}

export async function getDownloadedModels(): Promise<DownloadedModelRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORES.downloadedModels, 'readonly');
  return reqPromise<DownloadedModelRecord[]>(tx.objectStore(STORES.downloadedModels).getAll());
}

export async function putDownloadedModel(record: DownloadedModelRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.downloadedModels, 'readwrite');
  tx.objectStore(STORES.downloadedModels).put(record);
  await txDone(tx);
}

export async function removeDownloadedModelRecord(modelId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES.downloadedModels, 'readwrite');
  tx.objectStore(STORES.downloadedModels).delete(modelId);
  await txDone(tx);
}

export async function deleteModelCacheFiles(hfModelId: string): Promise<number> {
  let removedEntries = 0;
  if (typeof caches !== 'undefined') {
    const cacheNames = await caches.keys();
    for (const name of cacheNames) {
      if (name.includes('transformers') || name.includes('huggingface')) {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          if (req.url.includes(hfModelId) || req.url.includes(encodeURIComponent(hfModelId))) {
            await cache.delete(req);
            removedEntries += 1;
          }
        }
      }
    }
  }
  return removedEntries;
}

export interface StorageBreakdown {
  browserUsageBytes: number;
  browserQuotaBytes: number;
  audioBytes: number;
  transcriptAndNotesBytes: number;
  modelsBytes: number;
  appCacheBytes: number;
}

export async function getStorageBreakdown(): Promise<StorageBreakdown> {
  let browserUsageBytes = 0;
  let browserQuotaBytes = 0;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      browserUsageBytes = est.usage || 0;
      browserQuotaBytes = est.quota || 0;
    } catch {
      // Ignore if unsupported
    }
  }

  const [calls, queue, ledger, models] = await Promise.all([
    getAllCalls(),
    getAllSyncQueue(),
    getAllTokenRecords(),
    getDownloadedModels(),
  ]);

  const db = await openDB();
  const tx = db.transaction(STORES.audioBlobs, 'readonly');
  const blobStore = tx.objectStore(STORES.audioBlobs);
  const allBlobs = await reqPromise<Blob[]>(blobStore.getAll());
  const audioBytes = allBlobs.reduce((sum, b) => sum + (b?.size || 0), 0);

  const encoder = new TextEncoder();
  const transcriptAndNotesBytes = encoder.encode(
    JSON.stringify({ calls, queue, ledger })
  ).length;
  const modelsBytes = models.reduce((sum, m) => sum + (m.sizeBytes || 0), 0);

  const known = audioBytes + transcriptAndNotesBytes + modelsBytes;
  const appCacheBytes = Math.max(0, browserUsageBytes - known);

  return {
    browserUsageBytes: Math.max(browserUsageBytes, known),
    browserQuotaBytes,
    audioBytes,
    transcriptAndNotesBytes,
    modelsBytes,
    appCacheBytes,
  };
}

export async function clearAppShellCacheOnly(): Promise<number> {
  let deletedCaches = 0;
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    for (const name of names) {
      // Preserve downloaded AI models cache unless user specifically removes models
      if (!name.includes('transformers') && !name.includes('huggingface')) {
        const ok = await caches.delete(name);
        if (ok) deletedCaches += 1;
      }
    }
  }
  return deletedCaches;
}

export async function clearAllModelCaches(): Promise<void> {
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    for (const name of names) {
      if (name.includes('transformers') || name.includes('huggingface')) {
        await caches.delete(name);
      }
    }
  }
  const db = await openDB();
  const tx = db.transaction(STORES.downloadedModels, 'readwrite');
  tx.objectStore(STORES.downloadedModels).clear();
  await txDone(tx);
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(
    [STORES.calls, STORES.audioBlobs, STORES.syncQueue, STORES.tokenLedger],
    'readwrite'
  );
  tx.objectStore(STORES.calls).clear();
  tx.objectStore(STORES.audioBlobs).clear();
  tx.objectStore(STORES.syncQueue).clear();
  tx.objectStore(STORES.tokenLedger).clear();
  await txDone(tx);
  clearLibraryChatStorage();
}

export async function exportFullBackup(includeAudio: boolean): Promise<CallCompassBackup> {
  const [calls, syncQueue, tokenLedger] = await Promise.all([
    getAllCalls(),
    getAllSyncQueue(),
    getAllTokenRecords(),
  ]);
  const settings = loadSettings();
  const libraryChat = loadLibraryChatHistory();
  const exportedAt = new Date().toISOString();

  let audioBlobs: Record<string, { mimeType: string; base64: string }> | undefined;
  if (includeAudio) {
    audioBlobs = {};
    for (const call of calls) {
      if (call.hasAudioBlob) {
        const blob = await getAudioBlob(call.id);
        if (blob) {
          audioBlobs[call.id] = {
            mimeType: blob.type || call.audioMimeType || 'audio/mp3',
            base64: await blobToBase64(blob),
          };
        }
      }
    }
  }

  saveSettings({ ...settings, lastBackupAt: exportedAt });

  return {
    schemaVersion: 2,
    app: 'CallCompass',
    exportedAt,
    includesAudio: includeAudio,
    settings: { ...settings, lastBackupAt: exportedAt },
    calls,
    syncQueue,
    tokenLedger,
    libraryChat,
    audioBlobs,
  };
}

export async function importBackupData(
  backup: CallCompassBackup,
  mode: 'merge' | 'replace'
): Promise<{ importedCalls: number; restoredAudio: number }> {
  if (!backup || backup.app !== 'CallCompass' || !Array.isArray(backup.calls)) {
    throw new Error('This file is not a valid CallCompass backup.');
  }

  if (mode === 'replace') {
    await clearAllLocalData();
  }

  let restoredAudio = 0;
  for (const call of backup.calls) {
    if (!call || typeof call.id !== 'string' || typeof call.title !== 'string') continue;
    const blobEntry = backup.audioBlobs?.[call.id];
    let hasAudio = call.hasAudioBlob;
    if (blobEntry?.base64) {
      try {
        const blob = base64ToBlob(blobEntry.base64, blobEntry.mimeType || call.audioMimeType || 'audio/mp3');
        await saveAudioBlob(call.id, blob);
        hasAudio = true;
        restoredAudio += 1;
      } catch {
        hasAudio = false;
      }
    } else if (!includeAudioPresent(backup, call.id) && mode === 'replace') {
      hasAudio = false;
    }
    await putCall({ ...call, hasAudioBlob: hasAudio });
  }

  if (Array.isArray(backup.syncQueue)) {
    for (const q of backup.syncQueue) {
      if (q && q.id && q.callId) await putSyncQueueItem(q);
    }
  }
  if (Array.isArray(backup.tokenLedger)) {
    for (const t of backup.tokenLedger) {
      if (t && t.id) await addTokenRecord(t);
    }
  }
  if (backup.settings && mode === 'replace') {
    saveSettings({ ...DEFAULT_SETTINGS, ...backup.settings });
  }
  if (Array.isArray(backup.libraryChat)) {
    const incoming = backup.libraryChat.filter(
      (m) => m && typeof m.id === 'string' && typeof m.content === 'string'
    );
    if (mode === 'replace') {
      saveLibraryChatHistory(incoming);
    } else {
      const existing = loadLibraryChatHistory();
      const seen = new Set(existing.map((m) => m.id));
      const merged = [...existing];
      for (const msg of incoming) {
        if (!seen.has(msg.id)) {
          seen.add(msg.id);
          merged.push(msg);
        }
      }
      saveLibraryChatHistory(merged);
    }
  }

  return { importedCalls: backup.calls.length, restoredAudio };
}

function includeAudioPresent(backup: CallCompassBackup, callId: string): boolean {
  return Boolean(backup.audioBlobs?.[callId]?.base64);
}
