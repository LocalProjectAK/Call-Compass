import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudOff,
  Languages,
  Loader2,
  Lock,
  Menu,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { ActionItemsBoard } from './components/ActionItemsBoard';
import { AskAndEditAssistant } from './components/AskAndEditAssistant';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { CallSidebar } from './components/CallSidebar';
import { CoachingCard } from './components/CoachingCard';
import { ConsentDialog } from './components/ConsentDialog';
import { EngagementTimeline } from './components/EngagementTimeline';
import { LibraryChatView } from './components/LibraryChatView';
import { LiveTranslateModal } from './components/LiveTranslateModal';
import { LocalModelsView } from './components/LocalModelsView';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { RecordingInsightsPanel } from './components/RecordingInsightsPanel';
import { SettingsView } from './components/SettingsView';
import { SummarizeView } from './components/SummarizeView';
import { TranscriptView } from './components/TranscriptView';
import { UploadModal } from './components/UploadModal';
import {
  createEverydaySampleCall,
  createMultilingualSampleCalls,
  createSampleCall,
} from './data/sampleCall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePlaybackEngine } from './hooks/usePlaybackEngine';
import {
  buildEmbeddingDigest,
  hashString,
  rankRelatedCalls,
} from './utils/aiFeatures';
import { getLanguageLabel, normalizeLanguageId } from './utils/languages';
import { getActionItemKey, getAllTags, normalizeTag } from './utils/organization';
import { getPresetMeta, isSalesCallType } from './utils/recordingPresets';
import { mergeSegmentWithNext, splitSegmentAtCursor } from './utils/transcriptOps';
import {
  LOCAL_SUMMARY_MODELS,
  LOCAL_WHISPER_MODELS,
  type AppSettings,
  type CallCompassBackup,
  type CallRecord,
  type CallType,
  type DownloadedModelRecord,
  type LocalModelSpec,
  type ProcessingMode,
  type ProposedSegmentEdit,
  type RecordingDecisionSnapshot,
  type RecordingPresetId,
  type Speaker,
  type SummaryDepth,
  type SummaryProposedEdit,
  type SyncQueueItem,
  type TaskPriorityRecord,
  type TokenUsageRecord,
  type TranscriptSegment,
} from './types';
import { decodeAudioTo16kMono } from './utils/audioDecode';
import {
  blobToBase64,
  formatBytes,
  formatNumber,
  formatShortDate,
  formatTime,
  getAudioDuration,
  uid,
} from './utils/format';
import { buildLocalCallAnalysis } from './utils/localCoaching';
import { runLocalCorrectionParser } from './utils/localCorrection';
import {
  applySummaryEdits,
  buildLocalLlmSummaryPrompt,
  parseSummaryJsonFromModel,
  runLocalSummaryChat,
} from './utils/localSummary';
import {
  DEFAULT_SETTINGS,
  addTokenRecord,
  clearAllLocalData,
  clearAllModelCaches,
  clearAppShellCacheOnly,
  clearTokenLedger,
  deleteCallRecord,
  deleteModelCacheFiles,
  deleteSyncQueueItem,
  exportFullBackup,
  getAllCalls,
  getAllSyncQueue,
  getAllTokenRecords,
  getAudioBlob,
  getDownloadedModels,
  getStorageBreakdown,
  importBackupData,
  loadSettings,
  putCall,
  putDownloadedModel,
  putSyncQueueItem,
  removeDownloadedModelRecord,
  saveAudioBlob,
  saveSettings,
  type StorageBreakdown,
} from './utils/storage';

type ActiveRoute = 'calls' | 'summarize' | 'tasks' | 'ask' | 'local-ai' | 'settings';

export default function App() {
  const isOnline = useOnlineStatus();
  const [route, setRoute] = useState<ActiveRoute>('calls');
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [tokenLedger, setTokenLedger] = useState<TokenUsageRecord[]>([]);
  const [downloadedModels, setDownloadedModels] = useState<DownloadedModelRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [storage, setStorage] = useState<StorageBreakdown | null>(null);

  const [isLoaded, setIsLoaded] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [liveTranslateOpen, setLiveTranslateOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatSubmitting, setChatSubmitting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSummaryChatSubmitting, setIsSummaryChatSubmitting] = useState(false);
  const [isScoringRecording, setIsScoringRecording] = useState(false);
  const [isPrioritizingTasks, setIsPrioritizingTasks] = useState(false);
  const [isIndexingEmbeddings, setIsIndexingEmbeddings] = useState(false);
  const [semanticMode, setSemanticMode] = useState(false);
  const [semanticScores, setSemanticScores] = useState<Record<string, number> | null>(null);
  const [isSemanticSearching, setIsSemanticSearching] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [consentModal, setConsentModal] = useState<{
    isOpen: boolean;
    mode: ProcessingMode;
    depth: SummaryDepth;
  } | null>(null);

  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);

  const [localTaskBanner, setLocalTaskBanner] = useState<{
    message: string;
    progress?: number;
  } | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{
    modelId: string;
    progress: number;
    status: string;
  } | null>(null);
  const [summaryDownloadProgress, setSummaryDownloadProgress] = useState<{
    modelId: string;
    progress: number;
    status: string;
  } | null>(null);
  const [localSummaryStatus, setLocalSummaryStatus] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState('');
  const [tagInputOpen, setTagInputOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const pendingSeekRef = useRef<{ callId: string; sec: number } | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const workerHandlersRef = useRef(
    new Map<
      string,
      {
        resolve: (val: Record<string, unknown>) => void;
        reject: (err: Error) => void;
        onProgress?: (msg: Record<string, unknown>) => void;
      }
    >()
  );
  const summaryWorkerRef = useRef<Worker | null>(null);
  const summaryWorkerHandlersRef = useRef(
    new Map<
      string,
      {
        resolve: (val: Record<string, unknown>) => void;
        reject: (err: Error) => void;
        onProgress?: (msg: Record<string, unknown>) => void;
      }
    >()
  );
  const syncingRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const refreshStorage = useCallback(async () => {
    try {
      const breakdown = await getStorageBreakdown();
      setStorage(breakdown);
    } catch {
      // Ignore storage estimate failure
    }
  }, []);

  // Load local device database on boot (no sign-in required)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [loadedCalls, loadedQueue, loadedTokens, loadedModels] = await Promise.all([
          getAllCalls(),
          getAllSyncQueue(),
          getAllTokenRecords(),
          getDownloadedModels(),
        ]);

        if (cancelled) return;

        const MULTILANG_SEED_KEY = 'callcompass_multilang_samples_v1';
        const SAMPLE_AUDIO_V2_KEY = 'callcompass_sample_audio_v2';
        const TAGS_V1_KEY = 'callcompass_tags_v1';
        if (loadedCalls.length === 0) {
          const everyday = createEverydaySampleCall();
          const sales = createSampleCall();
          const multilang = createMultilingualSampleCalls();
          const seeded = [everyday, sales, ...multilang];
          await Promise.all(seeded.map((c) => putCall(c)));
          try {
            localStorage.setItem(MULTILANG_SEED_KEY, '1');
            localStorage.setItem(SAMPLE_AUDIO_V2_KEY, '1');
            localStorage.setItem(TAGS_V1_KEY, '1');
          } catch {
            // Ignore storage errors
          }
          setCalls(seeded);
          setActiveCallId(everyday.id);
        } else {
          let merged = loadedCalls;
          let hasSeededMultilang = false;
          let hasSampleAudioV2 = false;
          let hasTagsV1 = false;
          try {
            hasSeededMultilang = localStorage.getItem(MULTILANG_SEED_KEY) === '1';
            hasSampleAudioV2 = localStorage.getItem(SAMPLE_AUDIO_V2_KEY) === '1';
            hasTagsV1 = localStorage.getItem(TAGS_V1_KEY) === '1';
          } catch {
            hasSeededMultilang = false;
            hasSampleAudioV2 = false;
            hasTagsV1 = false;
          }

          const freshSamples = [
            createEverydaySampleCall(),
            createSampleCall(),
            ...createMultilingualSampleCalls(),
          ];
          const freshSampleMap = new Map(freshSamples.map((s) => [s.id, s]));

          if (!hasSeededMultilang) {
            const existingIds = new Set(merged.map((c) => c.id));
            const missing = createMultilingualSampleCalls().filter(
              (sample) => !existingIds.has(sample.id)
            );
            if (missing.length > 0) {
              await Promise.all(missing.map((c) => putCall(c)));
              merged = [...merged, ...missing];
            }
            try {
              localStorage.setItem(MULTILANG_SEED_KEY, '1');
            } catch {
              // Ignore storage errors
            }
          }

          // Upgrade existing cached built-in samples to real multi-speaker MP3 URLs & aligned timings
          if (!hasSampleAudioV2) {
            const toPersist: CallRecord[] = [];
            merged = merged.map((existing) => {
              const fresh = freshSampleMap.get(existing.id);
              if (!fresh || !existing.isSample) return existing;
              const upgraded: CallRecord = {
                ...fresh,
                pinned: existing.pinned,
                completedActionItems: existing.completedActionItems,
                createdAt: existing.createdAt,
                audioSummary: existing.audioSummary,
                summaryChatHistory: existing.summaryChatHistory,
                summaryUndoStack: existing.summaryUndoStack,
                updatedAt: new Date().toISOString(),
              };
              toPersist.push(upgraded);
              return upgraded;
            });
            if (toPersist.length > 0) {
              await Promise.all(toPersist.map((c) => putCall(c)));
            }
            try {
              localStorage.setItem(SAMPLE_AUDIO_V2_KEY, '1');
            } catch {
              // Ignore storage errors
            }
          }

          // Add starter tags to existing built-in samples without overwriting user edits
          if (!hasTagsV1) {
            const taggedToPersist: CallRecord[] = [];
            merged = merged.map((existing) => {
              const fresh = freshSampleMap.get(existing.id);
              if (!fresh || !existing.isSample || existing.tags !== undefined) return existing;
              const updated: CallRecord = {
                ...existing,
                tags: fresh.tags,
              };
              taggedToPersist.push(updated);
              return updated;
            });
            if (taggedToPersist.length > 0) {
              await Promise.all(taggedToPersist.map((c) => putCall(c)));
            }
            try {
              localStorage.setItem(TAGS_V1_KEY, '1');
            } catch {
              // Ignore storage errors
            }
          }

          setCalls(merged);
          setActiveCallId(merged[0].id);
        }

        setSyncQueue(loadedQueue);
        setTokenLedger(loadedTokens);
        setDownloadedModels(loadedModels);
        await refreshStorage();
      } catch {
        if (!cancelled) {
          const everyday = createEverydaySampleCall();
          const sales = createSampleCall();
          const multilang = createMultilingualSampleCalls();
          setCalls([everyday, sales, ...multilang]);
          setActiveCallId(everyday.id);
        }
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshStorage]);

  const activeCall = useMemo(
    () => calls.find((c) => c.id === activeCallId) || null,
    [calls, activeCallId]
  );

  // Resolve the currently available downloaded local summary AI model (Qwen2.5 Instruct)
  const activeLocalSummaryModel = useMemo(() => {
    const cachedSummaryIds = new Set(
      downloadedModels
        .filter((d) => LOCAL_SUMMARY_MODELS.some((m) => m.id === d.modelId))
        .map((d) => d.modelId)
    );
    if (cachedSummaryIds.size === 0) return null;
    const preferred = LOCAL_SUMMARY_MODELS.find(
      (m) => m.id === settings.defaultLocalSummaryModelId && cachedSummaryIds.has(m.id)
    );
    if (preferred) return preferred;
    return LOCAL_SUMMARY_MODELS.find((m) => cachedSummaryIds.has(m.id)) || null;
  }, [downloadedModels, settings.defaultLocalSummaryModelId]);

  const allTags = useMemo(() => getAllTags(calls), [calls]);

  const playback = usePlaybackEngine({
    callId: activeCall?.id || null,
    audioUrl: activeCall ? activeCall.sampleAudioUrl || activeAudioUrl : null,
    durationSec: activeCall?.durationSec || 1,
    isSample: activeCall?.isSample,
    samplePlaybackMode: settings.samplePlaybackMode,
    language: activeCall?.language,
    speakers: activeCall?.speakers || [],
    segments: activeCall?.segments || [],
  });

  // Flush deferred cross-recording seek once active call changes
  useEffect(() => {
    const pending = pendingSeekRef.current;
    if (pending && activeCall?.id === pending.callId) {
      pendingSeekRef.current = null;
      const timer = window.setTimeout(() => {
        playback.seekAndPlay(pending.sec, true);
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [activeCall?.id, playback]);

  // Close inline tag input when switching recordings
  useEffect(() => {
    setTagInputOpen(false);
    setTagDraft('');
  }, [activeCall?.id]);

  // Load object URL for active call audio blob from IndexedDB
  useEffect(() => {
    let urlToRevoke: string | null = null;
    let cancelled = false;
    setActiveAudioUrl(null);

    if (!activeCall?.hasAudioBlob) return;

    (async () => {
      const blob = await getAudioBlob(activeCall.id);
      if (cancelled || !blob) return;
      const url = URL.createObjectURL(blob);
      urlToRevoke = url;
      setActiveAudioUrl(url);
    })();

    return () => {
      cancelled = true;
      if (urlToRevoke) {
        URL.revokeObjectURL(urlToRevoke);
      }
    };
  }, [activeCall?.id, activeCall?.hasAudioBlob]);

  // Persist call updates cleanly
  const upsertCall = useCallback(async (updated: CallRecord) => {
    setCalls((prev) => {
      const idx = prev.findIndex((c) => c.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
    await putCall(updated);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const logTokens = useCallback(async (records: TokenUsageRecord[]) => {
    if (records.length === 0) return;
    for (const r of records) {
      await addTokenRecord(r);
    }
    setTokenLedger((prev) => [...records, ...prev]);
  }, []);

  // Lazy-create Web Worker for local in-browser Whisper models
  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      const worker = new Worker(new URL('./workers/whisperWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<Record<string, unknown>>) => {
        const data = e.data;
        const reqId = String(data.requestId || '');
        const entry = workerHandlersRef.current.get(reqId);
        if (!entry) return;

        if (data.type === 'download_progress' || data.type === 'status') {
          entry.onProgress?.(data);
        } else if (data.type === 'error') {
          workerHandlersRef.current.delete(reqId);
          entry.reject(new Error(String(data.error || 'Local model error')));
        } else {
          workerHandlersRef.current.delete(reqId);
          entry.resolve(data);
        }
      };
      worker.onerror = (err) => {
        for (const [, entry] of workerHandlersRef.current) {
          entry.reject(new Error(err.message || 'Local AI worker crashed.'));
        }
        workerHandlersRef.current.clear();
      };
      workerRef.current = worker;
    }
    return workerRef.current;
  }, []);

  const cancelLocalWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    for (const [, entry] of workerHandlersRef.current) {
      entry.reject(new Error('Cancelled by user.'));
    }
    workerHandlersRef.current.clear();
    setLocalTaskBanner(null);
    setDownloadProgress(null);
    showToast('Stopped local AI task.');
  }, [showToast]);

  const callWorker = useCallback(
    (
      message: Record<string, unknown>,
      onProgress?: (data: Record<string, unknown>) => void
    ): Promise<Record<string, unknown>> => {
      const requestId = uid('wk');
      const worker = getWorker();
      return new Promise((resolve, reject) => {
        workerHandlersRef.current.set(requestId, { resolve, reject, onProgress });
        worker.postMessage({ ...message, requestId });
      });
    },
    [getWorker]
  );

  // Download a local Whisper model into browser cache
  const handleDownloadModel = useCallback(
    async (model: LocalModelSpec) => {
      if (!isOnline) {
        showToast('Connect to Wi-Fi once to download this local model.');
        return;
      }
      setDownloadProgress({
        modelId: model.id,
        progress: 2,
        status: `Preparing ${model.name} (${model.sizeLabel})…`,
      });
      try {
        await callWorker(
          { type: 'download', hfModelId: model.hfModelId, dtype: model.dtype },
          (evt) => {
            if (evt.type === 'download_progress') {
              setDownloadProgress({
                modelId: model.id,
                progress: Number(evt.progress || 0),
                status: `Downloading ${String(evt.file || 'weights')} (${formatBytes(
                  Number(evt.loaded || 0)
                )} / ${formatBytes(Number(evt.total || 0))})`,
              });
            } else if (evt.type === 'status') {
              setDownloadProgress((prev) =>
                prev ? { ...prev, status: String(evt.message || 'Loading…') } : null
              );
            }
          }
        );

        const rec: DownloadedModelRecord = {
          modelId: model.id,
          hfModelId: model.hfModelId,
          name: model.name,
          sizeBytes: model.approxBytes,
          downloadedAt: new Date().toISOString(),
        };
        await putDownloadedModel(rec);
        setDownloadedModels((prev) => [rec, ...prev.filter((m) => m.modelId !== model.id)]);
        await refreshStorage();
        showToast(`${model.name} is cached locally and ready offline.`);
      } catch (err) {
        showToast(
          err instanceof Error ? `Download failed: ${err.message}` : 'Model download failed.'
        );
      } finally {
        setDownloadProgress(null);
      }
    },
    [isOnline, callWorker, refreshStorage, showToast]
  );

  const handleRemoveModel = useCallback(
    async (model: LocalModelSpec) => {
      await deleteModelCacheFiles(model.hfModelId);
      await removeDownloadedModelRecord(model.id);
      setDownloadedModels((prev) => prev.filter((m) => m.modelId !== model.id));
      await refreshStorage();
      showToast(`Removed ${model.name} from local cache.`);
    },
    [refreshStorage, showToast]
  );

  // Lazy-create Web Worker for local in-browser Qwen2.5 Instruct summary models
  const getSummaryWorker = useCallback(() => {
    if (!summaryWorkerRef.current) {
      const worker = new Worker(new URL('./workers/summaryWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<Record<string, unknown>>) => {
        const data = e.data;
        const reqId = String(data.requestId || '');
        const entry = summaryWorkerHandlersRef.current.get(reqId);
        if (!entry) return;

        if (data.type === 'download_progress' || data.type === 'status') {
          entry.onProgress?.(data);
        } else if (data.type === 'error') {
          summaryWorkerHandlersRef.current.delete(reqId);
          entry.reject(new Error(String(data.error || 'Local summary model error')));
        } else {
          summaryWorkerHandlersRef.current.delete(reqId);
          entry.resolve(data);
        }
      };
      worker.onerror = (err) => {
        for (const [, entry] of summaryWorkerHandlersRef.current) {
          entry.reject(new Error(err.message || 'Local summary worker crashed.'));
        }
        summaryWorkerHandlersRef.current.clear();
      };
      summaryWorkerRef.current = worker;
    }
    return summaryWorkerRef.current;
  }, []);

  const callSummaryWorker = useCallback(
    (
      message: Record<string, unknown>,
      onProgress?: (data: Record<string, unknown>) => void
    ): Promise<Record<string, unknown>> => {
      const requestId = uid('swk');
      const worker = getSummaryWorker();
      return new Promise((resolve, reject) => {
        summaryWorkerHandlersRef.current.set(requestId, { resolve, reject, onProgress });
        worker.postMessage({ ...message, requestId });
      });
    },
    [getSummaryWorker]
  );

  const handleDownloadSummaryModel = useCallback(
    async (model: LocalModelSpec) => {
      if (!isOnline) {
        showToast('Connect to Wi-Fi once to download this local summary model.');
        return;
      }
      setSummaryDownloadProgress({
        modelId: model.id,
        progress: 2,
        status: `Preparing ${model.name} (${model.sizeLabel})…`,
      });
      try {
        await callSummaryWorker(
          { type: 'download', hfModelId: model.hfModelId, dtype: model.dtype },
          (evt) => {
            if (evt.type === 'download_progress') {
              setSummaryDownloadProgress({
                modelId: model.id,
                progress: Number(evt.progress || 0),
                status: `Downloading ${String(evt.file || 'weights')} (${formatBytes(
                  Number(evt.loaded || 0)
                )} / ${formatBytes(Number(evt.total || 0))})`,
              });
            } else if (evt.type === 'status') {
              setSummaryDownloadProgress((prev) =>
                prev ? { ...prev, status: String(evt.message || 'Loading…') } : null
              );
            }
          }
        );

        const rec: DownloadedModelRecord = {
          modelId: model.id,
          hfModelId: model.hfModelId,
          kind: 'summary',
          name: model.name,
          sizeBytes: model.approxBytes,
          downloadedAt: new Date().toISOString(),
        };
        await putDownloadedModel(rec);
        setDownloadedModels((prev) => [rec, ...prev.filter((m) => m.modelId !== model.id)]);
        updateSettings({ defaultLocalSummaryModelId: model.id });
        await refreshStorage();
        showToast(`${model.name} is cached locally and ready offline.`);
      } catch (err) {
        showToast(
          err instanceof Error ? `Download failed: ${err.message}` : 'Summary model download failed.'
        );
      } finally {
        setSummaryDownloadProgress(null);
      }
    },
    [isOnline, callSummaryWorker, updateSettings, refreshStorage, showToast]
  );

  const handleRemoveSummaryModel = useCallback(
    async (model: LocalModelSpec) => {
      if (summaryWorkerRef.current) {
        try {
          summaryWorkerRef.current.terminate();
        } catch {
          // Ignore terminate error
        }
        summaryWorkerRef.current = null;
        summaryWorkerHandlersRef.current.clear();
      }
      await deleteModelCacheFiles(model.hfModelId);
      await removeDownloadedModelRecord(model.id);
      setDownloadedModels((prev) => prev.filter((m) => m.modelId !== model.id));
      await refreshStorage();
      showToast(`Removed ${model.name} from local cache.`);
    },
    [refreshStorage, showToast]
  );

  // Cloud AI call analysis request
  const runCloudAnalysis = useCallback(
    async (
      call: CallRecord,
      audioBlob: Blob | null,
      options: {
        callType: CallType;
        focusNote?: string;
        language: string;
        translateToEnglish: boolean;
      }
    ) => {
      const audioBase64 = audioBlob ? await blobToBase64(audioBlob) : undefined;
      const existingTranscript =
        !audioBase64 && call.segments.length > 0
          ? call.segments.map((s) => s.text).join('\n')
          : undefined;

      const res = await fetch('/api/analyze-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: call.title,
          callType: options.callType,
          focusNote: options.focusNote ?? call.focusNote,
          audioBase64,
          mimeType: audioBlob?.type || call.audioMimeType || 'audio/mp3',
          durationSec: call.durationSec,
          language: options.language,
          translateToEnglish: options.translateToEnglish,
          existingTranscript,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Cloud analysis failed.');
      }

      const tokenRecs: TokenUsageRecord[] = (data.tokenRecords || []).map(
        (tr: {
          operation: 'transcribe' | 'coaching';
          inputTokens: number;
          outputTokens: number;
          totalTokens: number;
          model: string;
        }) => ({
          id: uid('tok'),
          callId: call.id,
          callTitle: call.title,
          operation: tr.operation,
          inputTokens: tr.inputTokens,
          outputTokens: tr.outputTokens,
          totalTokens: tr.totalTokens,
          model: tr.model,
          timestamp: new Date().toISOString(),
        })
      );

      const addedTokens = tokenRecs.reduce((sum, r) => sum + r.totalTokens, 0);
      await logTokens(tokenRecs);

      const updated: CallRecord = {
        ...call,
        status: 'ready',
        errorMessage: undefined,
        language: data.detectedLanguage || call.language,
        translatedToEnglish: options.translateToEnglish,
        speakers: data.speakers,
        segments: data.segments,
        events: data.events,
        coaching: data.coaching,
        tokensUsed: call.tokensUsed + addedTokens,
        updatedAt: new Date().toISOString(),
        chatHistory:
          call.chatHistory.length > 0
            ? call.chatHistory
            : [
                {
                  id: uid('chat'),
                  role: 'assistant',
                  content:
                    'Recording analyzed! Ask me to fix any wrong words, phrases, or speaker labels—just mention the timestamp or quote.',
                  timestamp: new Date().toISOString(),
                  source: 'cloud',
                },
              ],
      };

      await upsertCall(updated);
      await refreshStorage();
      return updated;
    },
    [logTokens, upsertCall, refreshStorage]
  );

  // Process local offline Whisper run
  const runLocalWhisperAnalysis = useCallback(
    async (
      call: CallRecord,
      blob: Blob,
      model: LocalModelSpec,
      language: string,
      translateToEnglish: boolean
    ) => {
      setLocalTaskBanner({ message: `Decoding audio locally for ${call.title}…`, progress: 10 });
      const { samples, durationSec } = await decodeAudioTo16kMono(blob);

      const task = translateToEnglish && model.supportsTranslation ? 'translate' : 'transcribe';

      const result = await callWorker(
        {
          type: 'transcribe',
          hfModelId: model.hfModelId,
          dtype: model.dtype,
          audio: samples,
          task,
          language,
        },
        (evt) => {
          if (evt.type === 'download_progress') {
            setLocalTaskBanner({
              message: `Downloading ${model.name} once for offline use (${formatBytes(
                Number(evt.loaded || 0)
              )} / ${formatBytes(Number(evt.total || 0))})`,
              progress: Number(evt.progress || 0),
            });
          } else if (evt.type === 'status') {
            setLocalTaskBanner({
              message: String(evt.message || 'Processing audio locally…'),
            });
          }
        }
      );

      // Ensure model is marked as cached locally after first run
      const rec: DownloadedModelRecord = {
        modelId: model.id,
        hfModelId: model.hfModelId,
        name: model.name,
        sizeBytes: model.approxBytes,
        downloadedAt: new Date().toISOString(),
      };
      await putDownloadedModel(rec);
      setDownloadedModels((prev) =>
        prev.some((m) => m.modelId === model.id) ? prev : [rec, ...prev]
      );

      const preset = getPresetMeta(call.callType);
      const salesMode = isSalesCallType(call.callType);
      const rawChunks = (result.chunks as Array<{ text: string; timestamp: [number, number | null] }>) || [];
      const speakers: Speaker[] = [
        { id: 'spk-1', label: preset.speakerDefaults[0], role: salesMode ? 'rep' : 'other' },
        { id: 'spk-2', label: preset.speakerDefaults[1], role: salesMode ? 'customer' : 'other' },
      ];

      // Convert chunks to segments, alternating estimated speaker turns after noticeable pauses
      let currentSpeakerIdx = 0;
      let prevEnd = 0;
      const segments: TranscriptSegment[] =
        rawChunks.length > 0
          ? rawChunks
              .filter((c) => c.text && c.text.trim().length > 0)
              .map((c, idx) => {
                const startSec = Math.max(0, Math.round(c.timestamp?.[0] ?? prevEnd));
                const endSec = Math.max(
                  startSec + 1,
                  Math.round(c.timestamp?.[1] ?? Math.min(durationSec, startSec + 12))
                );
                if (idx > 0 && startSec - prevEnd >= 1.5) {
                  currentSpeakerIdx = (currentSpeakerIdx + 1) % 2;
                }
                prevEnd = endSec;
                return {
                  id: `seg-${idx + 1}`,
                  startSec,
                  endSec,
                  speakerId: speakers[currentSpeakerIdx].id,
                  text: c.text.trim(),
                };
              })
          : [
              {
                id: 'seg-1',
                startSec: 0,
                endSec: Math.max(1, durationSec),
                speakerId: speakers[0].id,
                text: String(result.text || '(No speech detected)').trim(),
              },
            ];

      const { events, coaching } = buildLocalCallAnalysis(
        segments,
        speakers,
        call.callType,
        call.focusNote
      );

      const updated: CallRecord = {
        ...call,
        durationSec,
        status: 'ready',
        errorMessage: undefined,
        translatedToEnglish: task === 'translate',
        speakers,
        segments,
        events,
        coaching,
        updatedAt: new Date().toISOString(),
        chatHistory: [
          {
            id: uid('chat'),
            role: 'assistant',
            content: `Transcribed privately on your device using ${model.name}. Zero audio left your device. Since local mode estimates speaker switches from pauses, feel free to ask me to swap speakers or fix terms (e.g., "At 01:15 that was ${preset.speakerDefaults[1]}").`,
            timestamp: new Date().toISOString(),
            source: 'local',
          },
        ],
      };

      await upsertCall(updated);
      await refreshStorage();
      setLocalTaskBanner(null);
      showToast(`Finished local ${task === 'translate' ? 'translation' : 'transcription'} on device.`);
    },
    [callWorker, upsertCall, refreshStorage, showToast]
  );

  // Queue helper for offline requests
  const enqueueJob = useCallback(async (item: SyncQueueItem) => {
    await putSyncQueueItem(item);
    setSyncQueue((prev) => [...prev.filter((q) => q.id !== item.id), item]);
  }, []);

  // Auto-sync queued items when back online
  const processSyncQueue = useCallback(async () => {
    if (!isOnline || syncingRef.current) return;
    const items = await getAllSyncQueue();
    if (items.length === 0) return;

    syncingRef.current = true;
    setIsSyncing(true);

    try {
      for (const item of items) {
        const currentCalls = await getAllCalls();
        const target = currentCalls.find((c) => c.id === item.callId);
        if (!target) {
          await deleteSyncQueueItem(item.id);
          setSyncQueue((prev) => prev.filter((q) => q.id !== item.id));
          continue;
        }

        const syncingItem: SyncQueueItem = { ...item, status: 'syncing' };
        await putSyncQueueItem(syncingItem);
        setSyncQueue((prev) => prev.map((q) => (q.id === item.id ? syncingItem : q)));

        try {
          if (item.jobType === 'analyze_call') {
            await upsertCall({ ...target, status: 'processing', errorMessage: undefined });
            const blob = target.hasAudioBlob ? await getAudioBlob(target.id) : null;
            await runCloudAnalysis(target, blob, {
              callType: item.payload.callType || target.callType,
              focusNote: item.payload.focusNote || target.focusNote,
              language: item.payload.language || target.language || 'auto',
              translateToEnglish: Boolean(item.payload.translateToEnglish),
            });
          } else if (item.jobType === 'correction_chat' && item.payload.instruction) {
            const res = await fetch('/api/correct-chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                instruction: item.payload.instruction,
                speakers: target.speakers,
                segments: target.segments,
                recentMessages: target.chatHistory.slice(-4).map((m) => ({
                  role: m.role,
                  content: m.content,
                })),
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Correction sync failed.');

            if (data.tokenRecord) {
              await logTokens([
                {
                  id: uid('tok'),
                  callId: target.id,
                  callTitle: target.title,
                  operation: 'correction_chat',
                  inputTokens: data.tokenRecord.inputTokens,
                  outputTokens: data.tokenRecord.outputTokens,
                  totalTokens: data.tokenRecord.totalTokens,
                  model: data.tokenRecord.model,
                  timestamp: new Date().toISOString(),
                },
              ]);
            }

            const cleanedHistory = target.chatHistory.map((m) =>
              m.id === item.payload.chatMessageId ? { ...m, queued: false } : m
            );

            await upsertCall({
              ...target,
              tokensUsed: target.tokensUsed + Number(data.tokenRecord?.totalTokens || 0),
              chatHistory: [
                ...cleanedHistory,
                {
                  id: uid('chat'),
                  role: 'assistant',
                  content: data.reply || 'Here is the synced correction preview.',
                  timestamp: new Date().toISOString(),
                  proposedEdits: data.proposedEdits || [],
                  applied: false,
                  source: 'cloud',
                },
              ],
            });
          }

          await deleteSyncQueueItem(item.id);
          setSyncQueue((prev) => prev.filter((q) => q.id !== item.id));
        } catch (err) {
          const failedItem: SyncQueueItem = {
            ...item,
            status: 'failed',
            retryCount: item.retryCount + 1,
            lastError: err instanceof Error ? err.message : 'Sync failed',
          };
          await putSyncQueueItem(failedItem);
          setSyncQueue((prev) => prev.map((q) => (q.id === item.id ? failedItem : q)));
          if (item.jobType === 'analyze_call') {
            await upsertCall({
              ...target,
              status: 'error',
              errorMessage: failedItem.lastError,
            });
          }
        }
      }
      showToast('Synced queued offline items.');
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [isOnline, runCloudAnalysis, upsertCall, logTokens, showToast]);

  // Trigger auto-sync whenever connection returns
  useEffect(() => {
    if (isLoaded && isOnline && settings.autoSyncOnReconnect && syncQueue.some((q) => q.status === 'waiting')) {
      processSyncQueue();
    }
  }, [isLoaded, isOnline, settings.autoSyncOnReconnect, syncQueue, processSyncQueue]);

  // Upload & analyze handler
  const handleUploadSubmit = useCallback(
    async (payload: {
      file: File;
      title: string;
      callType: CallType;
      focusNote?: string;
      mode: ProcessingMode;
      localModelId: string;
      language: string;
      translateToEnglish: boolean;
    }) => {
      const id = uid('call');
      const nowIso = new Date().toISOString();
      const durationSec = await getAudioDuration(payload.file);
      const preset = getPresetMeta(payload.callType);
      const salesMode = isSalesCallType(payload.callType);

      await saveAudioBlob(id, payload.file);

      const shouldQueue = payload.mode === 'cloud' && !isOnline;

      const newCall: CallRecord = {
        id,
        title: payload.title,
        callType: payload.callType,
        focusNote: payload.focusNote?.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
        durationSec,
        audioFileName: payload.file.name,
        audioMimeType: payload.file.type || 'audio/mp3',
        audioSizeBytes: payload.file.size,
        hasAudioBlob: true,
        processingMode: payload.mode,
        localModelId: payload.mode === 'local' ? payload.localModelId : undefined,
        language: getLanguageLabel(payload.language),
        translatedToEnglish:
          normalizeLanguageId(payload.language) === 'english'
            ? false
            : payload.translateToEnglish,
        status: shouldQueue ? 'queued' : 'processing',
        speakers: [
          { id: 'spk-1', label: preset.speakerDefaults[0], role: salesMode ? 'rep' : 'other' },
          { id: 'spk-2', label: preset.speakerDefaults[1], role: salesMode ? 'customer' : 'other' },
        ],
        segments: [],
        events: [],
        coaching: {
          summary: '',
          discoveryDepthNote: '',
          nextStepNote: '',
          wins: [],
          opportunities: [],
        },
        chatHistory: [],
        undoStack: [],
        tokensUsed: 0,
      };

      await upsertCall(newCall);
      setActiveCallId(id);
      setRoute('calls');
      await refreshStorage();

      if (shouldQueue) {
        await enqueueJob({
          id: uid('sync'),
          callId: id,
          callTitle: newCall.title,
          jobType: 'analyze_call',
          createdAt: nowIso,
          status: 'waiting',
          retryCount: 0,
          payload: {
            callType: payload.callType,
            focusNote: newCall.focusNote,
            language: payload.language,
            translateToEnglish: payload.translateToEnglish,
          },
        });
        showToast('Saved locally and queued for automatic analysis when online.');
        return;
      }

      if (payload.mode === 'local') {
        const model =
          LOCAL_WHISPER_MODELS.find((m) => m.id === payload.localModelId) ||
          LOCAL_WHISPER_MODELS[2];
        try {
          await runLocalWhisperAnalysis(
            newCall,
            payload.file,
            model,
            payload.language,
            payload.translateToEnglish
          );
        } catch (err) {
          setLocalTaskBanner(null);
          await upsertCall({
            ...newCall,
            status: 'error',
            errorMessage:
              err instanceof Error ? err.message : 'Local Whisper transcription failed.',
          });
        }
        return;
      }

      // Online Cloud AI
      try {
        await runCloudAnalysis(newCall, payload.file, {
          callType: payload.callType,
          focusNote: newCall.focusNote,
          language: payload.language,
          translateToEnglish: payload.translateToEnglish,
        });
        showToast('Recording analysis ready.');
      } catch (err) {
        await upsertCall({
          ...newCall,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Analysis failed.',
        });
      }
    },
    [isOnline, upsertCall, refreshStorage, enqueueJob, runLocalWhisperAnalysis, runCloudAnalysis, showToast]
  );

  // Retry failed call analysis
  const handleRetryCall = useCallback(async () => {
    if (!activeCall) return;
    const blob = activeCall.hasAudioBlob ? await getAudioBlob(activeCall.id) : null;
    if (!blob) {
      showToast('Original audio file is missing on this device.');
      return;
    }

    if (activeCall.processingMode === 'local') {
      const model =
        LOCAL_WHISPER_MODELS.find((m) => m.id === activeCall.localModelId) ||
        LOCAL_WHISPER_MODELS[2];
      await upsertCall({ ...activeCall, status: 'processing', errorMessage: undefined });
      try {
        await runLocalWhisperAnalysis(
          activeCall,
          blob,
          model,
          normalizeLanguageId(activeCall.language),
          Boolean(activeCall.translatedToEnglish)
        );
      } catch (err) {
        setLocalTaskBanner(null);
        await upsertCall({
          ...activeCall,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Local analysis failed.',
        });
      }
      return;
    }

    if (!isOnline) {
      await upsertCall({ ...activeCall, status: 'queued', errorMessage: undefined });
      await enqueueJob({
        id: uid('sync'),
        callId: activeCall.id,
        callTitle: activeCall.title,
        jobType: 'analyze_call',
        createdAt: new Date().toISOString(),
        status: 'waiting',
        retryCount: 0,
        payload: {
          callType: activeCall.callType,
          focusNote: activeCall.focusNote,
          language: activeCall.language,
          translateToEnglish: activeCall.translatedToEnglish,
        },
      });
      showToast('Queued for automatic analysis when back online.');
      return;
    }

    await upsertCall({ ...activeCall, status: 'processing', errorMessage: undefined });
    try {
      await runCloudAnalysis(activeCall, blob, {
        callType: activeCall.callType,
        focusNote: activeCall.focusNote,
        language: activeCall.language,
        translateToEnglish: Boolean(activeCall.translatedToEnglish),
      });
    } catch (err) {
      await upsertCall({
        ...activeCall,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Analysis failed.',
      });
    }
  }, [activeCall, isOnline, upsertCall, runLocalWhisperAnalysis, runCloudAnalysis, enqueueJob, showToast]);

  // Speaker rename & inline segment edit
  const handleRenameSpeaker = useCallback(
    async (speakerId: string, newLabel: string) => {
      if (!activeCall) return;
      const updated: CallRecord = {
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: `Rename speaker to ${newLabel}`,
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        speakers: activeCall.speakers.map((s) =>
          s.id === speakerId ? { ...s, label: newLabel } : s
        ),
        updatedAt: new Date().toISOString(),
      };
      await upsertCall(updated);
    },
    [activeCall, upsertCall]
  );

  const handleUpdateSegment = useCallback(
    async (segmentId: string, speakerId: string, text: string) => {
      if (!activeCall) return;
      const updated: CallRecord = {
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: 'Manual transcript edit',
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        segments: activeCall.segments.map((s) =>
          s.id === segmentId ? { ...s, speakerId, text } : s
        ),
        updatedAt: new Date().toISOString(),
      };
      await upsertCall(updated);
    },
    [activeCall, upsertCall]
  );

  const handleSplitSegment = useCallback(
    async (segmentId: string, splitIndex: number) => {
      if (!activeCall) return;
      const { segments: nextSegments, createdId } = splitSegmentAtCursor(
        activeCall.segments,
        segmentId,
        splitIndex
      );
      if (!createdId) {
        showToast('Move the cursor inside the line to split it.');
        return;
      }
      await upsertCall({
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: 'Split transcript turn',
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        segments: nextSegments,
        updatedAt: new Date().toISOString(),
      });
      showToast('Split speaker turn.');
    },
    [activeCall, upsertCall, showToast]
  );

  const handleMergeSegmentWithNext = useCallback(
    async (segmentId: string) => {
      if (!activeCall) return;
      const nextSegments = mergeSegmentWithNext(activeCall.segments, segmentId);
      if (nextSegments === activeCall.segments) return;
      await upsertCall({
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: 'Merge transcript turns',
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        segments: nextSegments,
        updatedAt: new Date().toISOString(),
      });
      showToast('Merged with next turn.');
    },
    [activeCall, upsertCall, showToast]
  );

  const handleAddBookmark = useCallback(
    async (timestampSec: number, note: string) => {
      if (!activeCall) return;
      const trimmed = note.trim();
      if (!trimmed) return;
      const nextBookmarks = [
        ...(activeCall.bookmarks || []),
        {
          id: uid('note'),
          timestampSec: Math.max(0, Math.round(timestampSec)),
          note: trimmed,
          createdAt: new Date().toISOString(),
        },
      ].sort((a, b) => a.timestampSec - b.timestampSec);
      await upsertCall({
        ...activeCall,
        bookmarks: nextBookmarks,
        updatedAt: new Date().toISOString(),
      });
      showToast('Pinned note to timestamp.');
    },
    [activeCall, upsertCall, showToast]
  );

  const handleDeleteBookmark = useCallback(
    async (bookmarkId: string) => {
      if (!activeCall) return;
      const nextBookmarks = (activeCall.bookmarks || []).filter((b) => b.id !== bookmarkId);
      await upsertCall({
        ...activeCall,
        bookmarks: nextBookmarks,
        updatedAt: new Date().toISOString(),
      });
    },
    [activeCall, upsertCall]
  );

  const handleAddTag = useCallback(
    async (callId: string, rawTag: string) => {
      const target = calls.find((c) => c.id === callId);
      const clean = normalizeTag(rawTag);
      if (!target || !clean) return;
      const existing = target.tags || [];
      if (existing.some((t) => normalizeTag(t).toLowerCase() === clean.toLowerCase())) {
        return;
      }
      await upsertCall({
        ...target,
        tags: [...existing, clean],
        updatedAt: new Date().toISOString(),
      });
    },
    [calls, upsertCall]
  );

  const handleRemoveTag = useCallback(
    async (callId: string, tag: string) => {
      const target = calls.find((c) => c.id === callId);
      if (!target) return;
      await upsertCall({
        ...target,
        tags: (target.tags || []).filter((t) => t !== tag),
        updatedAt: new Date().toISOString(),
      });
    },
    [calls, upsertCall]
  );

  const handleUndo = useCallback(async () => {
    if (!activeCall || activeCall.undoStack.length === 0) return;
    const prevSnap = activeCall.undoStack[activeCall.undoStack.length - 1];
    const updated: CallRecord = {
      ...activeCall,
      segments: prevSnap.segments,
      speakers: prevSnap.speakers,
      undoStack: activeCall.undoStack.slice(0, -1),
      updatedAt: new Date().toISOString(),
    };
    await upsertCall(updated);
    showToast(`Undid: ${prevSnap.description}`);
  }, [activeCall, upsertCall, showToast]);

  // Conversational transcript correction chat
  const handleSendChatCorrection = useCallback(
    async (instruction: string, forceQueue?: boolean) => {
      if (!activeCall) return;
      const userMsgId = uid('chat');
      const userMsg = {
        id: userMsgId,
        role: 'user' as const,
        content: instruction,
        timestamp: new Date().toISOString(),
        queued: Boolean(forceQueue),
      };

      const callWithUserMsg: CallRecord = {
        ...activeCall,
        chatHistory: [...activeCall.chatHistory, userMsg],
      };
      await upsertCall(callWithUserMsg);

      // Force queue when requested offline
      if (forceQueue) {
        await enqueueJob({
          id: uid('sync'),
          callId: activeCall.id,
          callTitle: activeCall.title,
          jobType: 'correction_chat',
          createdAt: new Date().toISOString(),
          status: 'waiting',
          retryCount: 0,
          payload: { instruction, chatMessageId: userMsgId },
        });
        await upsertCall({
          ...callWithUserMsg,
          chatHistory: [
            ...callWithUserMsg.chatHistory,
            {
              id: uid('chat'),
              role: 'assistant',
              content: 'Saved to your sync queue. I will prepare the exact diff automatically once you reconnect.',
              timestamp: new Date().toISOString(),
              source: 'local',
            },
          ],
        });
        return;
      }

      // If offline, run smart local correction parser immediately
      if (!isOnline) {
        const local = runLocalCorrectionParser(
          instruction,
          activeCall.speakers,
          activeCall.segments
        );
        await upsertCall({
          ...callWithUserMsg,
          chatHistory: [
            ...callWithUserMsg.chatHistory,
            {
              id: uid('chat'),
              role: 'assistant',
              content: local.reply,
              timestamp: new Date().toISOString(),
              proposedEdits: local.proposedEdits,
              applied: false,
              source: 'local',
            },
          ],
        });
        return;
      }

      // Online Cloud AI transcript editor
      setChatSubmitting(true);
      try {
        const res = await fetch('/api/correct-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instruction,
            speakers: activeCall.speakers,
            segments: activeCall.segments,
            recentMessages: activeCall.chatHistory.slice(-4).map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not reach Cloud AI editor.');
        }

        const addedTokens = Number(data.tokenRecord?.totalTokens || 0);
        if (data.tokenRecord) {
          await logTokens([
            {
              id: uid('tok'),
              callId: activeCall.id,
              callTitle: activeCall.title,
              operation: 'correction_chat',
              inputTokens: data.tokenRecord.inputTokens,
              outputTokens: data.tokenRecord.outputTokens,
              totalTokens: data.tokenRecord.totalTokens,
              model: data.tokenRecord.model,
              timestamp: new Date().toISOString(),
            },
          ]);
        }

        await upsertCall({
          ...callWithUserMsg,
          tokensUsed: activeCall.tokensUsed + addedTokens,
          chatHistory: [
            ...callWithUserMsg.chatHistory,
            {
              id: uid('chat'),
              role: 'assistant',
              content: data.reply || 'Review the proposed edits below.',
              timestamp: new Date().toISOString(),
              proposedEdits: data.proposedEdits || [],
              applied: false,
              source: 'cloud',
            },
          ],
        });
      } catch (err) {
        // Fallback to local parser if request fails transiently
        const local = runLocalCorrectionParser(
          instruction,
          activeCall.speakers,
          activeCall.segments
        );
        await upsertCall({
          ...callWithUserMsg,
          chatHistory: [
            ...callWithUserMsg.chatHistory,
            {
              id: uid('chat'),
              role: 'assistant',
              content: local.handled
                ? local.reply
                : `${err instanceof Error ? err.message : 'Network error.'} You can also try exact replacements like: change "old" to "new".`,
              timestamp: new Date().toISOString(),
              proposedEdits: local.proposedEdits,
              applied: false,
              source: 'local',
            },
          ],
        });
      } finally {
        setChatSubmitting(false);
      }
    },
    [activeCall, isOnline, upsertCall, enqueueJob, logTokens]
  );

  const handleApplyProposedEdits = useCallback(
    async (messageId: string, edits: ProposedSegmentEdit[]) => {
      if (!activeCall) return;
      const editMap = new Map(edits.map((e) => [e.segmentId, e]));
      const updatedSegments = activeCall.segments.map((seg) => {
        const match = editMap.get(seg.id);
        if (!match) return seg;
        return {
          ...seg,
          speakerId: match.newSpeakerId,
          text: match.newText,
        };
      });

      const updated: CallRecord = {
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: `Applied ${edits.length} assistant correction${edits.length === 1 ? '' : 's'}`,
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        segments: updatedSegments,
        chatHistory: activeCall.chatHistory.map((m) =>
          m.id === messageId ? { ...m, applied: true } : m
        ),
        updatedAt: new Date().toISOString(),
      };

      await upsertCall(updated);
      showToast(
        `Updated ${edits.length} transcript segment${edits.length === 1 ? '' : 's'}.`
      );
    },
    [activeCall, upsertCall, showToast]
  );

  const handleTogglePin = useCallback(
    async (callId: string) => {
      const target = calls.find((c) => c.id === callId);
      if (!target) return;
      const nextPinned = !target.pinned;
      await upsertCall({
        ...target,
        pinned: nextPinned,
        updatedAt: new Date().toISOString(),
      });
      showToast(nextPinned ? 'Pinned recording to top.' : 'Unpinned recording.');
    },
    [calls, upsertCall, showToast]
  );

  const handleToggleExcludePrivate = useCallback(
    async (callId: string) => {
      const target = calls.find((c) => c.id === callId);
      if (!target) return;
      const nextPrivate = !target.excludeFromLibraryAi;
      await upsertCall({
        ...target,
        excludeFromLibraryAi: nextPrivate,
        embedding: nextPrivate ? undefined : target.embedding,
        updatedAt: new Date().toISOString(),
      });
      if (nextPrivate) {
        setSemanticScores((prev) => {
          if (!prev || !(callId in prev)) return prev;
          const next = { ...prev };
          delete next[callId];
          return next;
        });
      }
      showToast(
        nextPrivate
          ? 'Marked Private — excluded from Ask Your Library & Smart Search.'
          : 'Removed Private flag — eligible for Ask & Smart Search again.'
      );
    },
    [calls, upsertCall, showToast]
  );

  const handleRenameCall = useCallback(
    async (callId: string, newTitle: string) => {
      const target = calls.find((c) => c.id === callId);
      const trimmed = newTitle.trim();
      if (!target || !trimmed || trimmed === target.title) return;
      await upsertCall({
        ...target,
        title: trimmed,
        updatedAt: new Date().toISOString(),
      });
      showToast('Renamed recording.');
    },
    [calls, upsertCall, showToast]
  );

  const handleToggleActionItemForCall = useCallback(
    async (callId: string, itemText: string) => {
      const target = calls.find((c) => c.id === callId);
      if (!target) return;
      const key = getActionItemKey(itemText);
      const currentMap = target.completedActionItems || {};
      const nextMap = { ...currentMap, [key]: !currentMap[key] };
      await upsertCall({
        ...target,
        completedActionItems: nextMap,
        updatedAt: new Date().toISOString(),
      });
    },
    [calls, upsertCall]
  );

  const handleToggleActionItem = useCallback(
    async (itemText: string) => {
      if (!activeCall) return;
      await handleToggleActionItemForCall(activeCall.id, itemText);
    },
    [activeCall, handleToggleActionItemForCall]
  );

  const handleDeleteCall = useCallback(
    async (callId: string) => {
      await deleteCallRecord(callId);
      setCalls((prev) => {
        const next = prev.filter((c) => c.id !== callId);
        if (activeCallId === callId) {
          setActiveCallId(next[0]?.id || null);
        }
        return next;
      });
      setSyncQueue((prev) => prev.filter((q) => q.callId !== callId));
      await refreshStorage();
    },
    [activeCallId, refreshStorage]
  );

  const handleSeek = useCallback(
    (sec: number) => {
      playback.seekAndPlay(sec, true);
    },
    [playback]
  );

  const handleTranslateTranscript = useCallback(async () => {
    if (!activeCall || activeCall.segments.length === 0) return;
    if (normalizeLanguageId(activeCall.language) === 'english') return;

    setIsTranslating(true);
    try {
      if (isOnline) {
        const res = await fetch('/api/translate-transcript', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceLanguage: activeCall.language,
            segments: activeCall.segments.map((s) => ({ id: s.id, text: s.text })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not translate transcript online.');
        }

        const translationMap = new Map<string, string>(
          ((data.translations || []) as Array<{ id: string; translatedText: string }>).map((t) => [
            String(t.id),
            String(t.translatedText || '').trim(),
          ])
        );

        const nextSegments = activeCall.segments.map((s) => {
          const translated = translationMap.get(s.id);
          return translated ? { ...s, translatedText: translated } : s;
        });

        const addedTokens = Number(data.tokenRecord?.totalTokens || 0);
        if (data.tokenRecord) {
          await logTokens([
            {
              id: uid('tok'),
              callId: activeCall.id,
              callTitle: activeCall.title,
              operation: 'translate',
              inputTokens: data.tokenRecord.inputTokens,
              outputTokens: data.tokenRecord.outputTokens,
              totalTokens: data.tokenRecord.totalTokens,
              model: data.tokenRecord.model,
              timestamp: new Date().toISOString(),
            },
          ]);
        }

        await upsertCall({
          ...activeCall,
          undoStack: [
            ...activeCall.undoStack.slice(-14),
            {
              id: uid('undo'),
              timestamp: new Date().toISOString(),
              description: 'Translate transcript to English',
              segments: activeCall.segments,
              speakers: activeCall.speakers,
            },
          ],
          segments: nextSegments,
          translatedToEnglish: true,
          tokensUsed: activeCall.tokensUsed + addedTokens,
          updatedAt: new Date().toISOString(),
        });
        showToast('Translated transcript to English.');
        return;
      }

      if (!activeLocalSummaryModel) {
        showToast(
          'Offline translation requires a downloaded local model in Local AI (or reconnect to use Cloud AI).'
        );
        return;
      }

      const payload = activeCall.segments.map((s) => ({ id: s.id, text: s.text }));
      const messages = [
        {
          role: 'system' as const,
          content:
            'You are a careful translator. Return ONLY valid JSON with key "translations" as an array of objects { "id": string, "translatedText": string }. Preserve every id.',
        },
        {
          role: 'user' as const,
          content: `Translate each ${activeCall.language} line into natural English. Return JSON only.\n${JSON.stringify(
            payload
          )}`,
        },
      ];

      const res = await callSummaryWorker({
        type: 'generate',
        hfModelId: activeLocalSummaryModel.hfModelId,
        dtype: activeLocalSummaryModel.dtype,
        messages,
        maxNewTokens: 960,
      });

      const raw = String(res.text || '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '');
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('Local model did not return valid JSON translations.');
      const parsed = JSON.parse(match[0]) as {
        translations?: Array<{ id: string; translatedText: string }>;
      };
      const map = new Map<string, string>(
        (parsed.translations || []).map((t) => [
          String(t.id),
          String(t.translatedText || '').trim(),
        ])
      );
      if (map.size === 0) throw new Error('No translated lines returned.');

      await upsertCall({
        ...activeCall,
        undoStack: [
          ...activeCall.undoStack.slice(-14),
          {
            id: uid('undo'),
            timestamp: new Date().toISOString(),
            description: 'Local translate transcript to English',
            segments: activeCall.segments,
            speakers: activeCall.speakers,
          },
        ],
        segments: activeCall.segments.map((s) => {
          const translated = map.get(s.id);
          return translated ? { ...s, translatedText: translated } : s;
        }),
        translatedToEnglish: true,
        updatedAt: new Date().toISOString(),
      });
      showToast(`Translated locally with ${activeLocalSummaryModel.shortLabel}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setIsTranslating(false);
    }
  }, [activeCall, isOnline, activeLocalSummaryModel, logTokens, upsertCall, showToast]);

  // Audio summarization with explicit user consent (real local LLM & online Cloud AI)
  const executeSummarize = useCallback(
    async (mode: ProcessingMode, depth: SummaryDepth) => {
      if (!activeCall || activeCall.segments.length === 0) return;
      if (mode === 'local' && !activeLocalSummaryModel) {
        showToast('Download a local summary model in Local AI before running offline summaries.');
        setRoute('local-ai');
        return;
      }

      setIsSummarizing(true);
      setLocalSummaryStatus(null);
      try {
        if (mode === 'local' && activeLocalSummaryModel) {
          const useTranslated =
            Boolean(activeCall.translatedToEnglish) &&
            activeCall.segments.some((s) => Boolean(s.translatedText));
          const outputLanguage = useTranslated ? 'English' : activeCall.language || 'English';
          const messages = buildLocalLlmSummaryPrompt(
            activeCall.title,
            activeCall.segments,
            activeCall.speakers,
            depth,
            activeCall.language || 'English',
            useTranslated
          );

          setLocalSummaryStatus(`Starting ${activeLocalSummaryModel.shortLabel} on this device…`);
          const res = await callSummaryWorker(
            {
              type: 'generate',
              hfModelId: activeLocalSummaryModel.hfModelId,
              dtype: activeLocalSummaryModel.dtype,
              messages,
              maxNewTokens: depth === 'detailed' ? 896 : depth === 'concise' ? 420 : 640,
            },
            (evt) => {
              if (evt.type === 'status') {
                setLocalSummaryStatus(String(evt.message || 'Generating local summary…'));
              } else if (evt.type === 'download_progress') {
                setLocalSummaryStatus(
                  `Loading ${activeLocalSummaryModel.shortLabel} (${Number(evt.progress || 0)}%)…`
                );
              }
            }
          );

          const summary = parseSummaryJsonFromModel(
            String(res.text || ''),
            activeCall.title,
            activeCall.segments,
            depth,
            activeLocalSummaryModel.name,
            outputLanguage
          );

          const welcomeMsg = {
            id: uid('schat'),
            role: 'assistant' as const,
            content: `Summary created locally on this device using ${activeLocalSummaryModel.name} with zero bytes leaving your browser. Ask a question to check the transcript, or give an edit command (e.g., change "old" to "new" or add action item: ...).`,
            timestamp: new Date().toISOString(),
            source: 'local' as const,
          };
          await upsertCall({
            ...activeCall,
            audioSummary: summary,
            summaryChatHistory: [welcomeMsg],
            summaryUndoStack: activeCall.audioSummary
              ? [
                  ...(activeCall.summaryUndoStack || []).slice(-14),
                  {
                    id: uid('sundo'),
                    timestamp: new Date().toISOString(),
                    description: 'Before regenerating summary',
                    summary: activeCall.audioSummary,
                  },
                ]
              : [],
            updatedAt: new Date().toISOString(),
          });
          showToast(`Local summary ready (${activeLocalSummaryModel.shortLabel}).`);
          return;
        }

        if (!isOnline) {
          showToast('You are offline. Download a local summary model to summarize privately right now.');
          return;
        }

        const res = await fetch('/api/summarize-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: activeCall.title,
            callType: activeCall.callType,
            focusNote: activeCall.focusNote,
            depth,
            durationSec: activeCall.durationSec,
            language: activeCall.language,
            translateToEnglish: Boolean(activeCall.translatedToEnglish),
            userConsent: true,
            speakers: activeCall.speakers,
            segments: activeCall.segments,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not summarize this recording online.');
        }

        const addedTokens = Number(data.tokenRecord?.totalTokens || 0);
        if (data.tokenRecord) {
          await logTokens([
            {
              id: uid('tok'),
              callId: activeCall.id,
              callTitle: activeCall.title,
              operation: 'summarize',
              inputTokens: data.tokenRecord.inputTokens,
              outputTokens: data.tokenRecord.outputTokens,
              totalTokens: data.tokenRecord.totalTokens,
              model: data.tokenRecord.model,
              timestamp: new Date().toISOString(),
            },
          ]);
        }

        const welcomeMsg = {
          id: uid('schat'),
          role: 'assistant' as const,
          content:
            'Cloud AI summary ready! Question any point to check the recording transcript, or describe what you want corrected and preview the diff before applying.',
          timestamp: new Date().toISOString(),
          source: 'cloud' as const,
        };

        await upsertCall({
          ...activeCall,
          audioSummary: data.summary,
          summaryChatHistory: [welcomeMsg],
          summaryUndoStack: activeCall.audioSummary
            ? [
                ...(activeCall.summaryUndoStack || []).slice(-14),
                {
                  id: uid('sundo'),
                  timestamp: new Date().toISOString(),
                  description: 'Before regenerating summary',
                  summary: activeCall.audioSummary,
                },
              ]
            : [],
          tokensUsed: activeCall.tokensUsed + addedTokens,
          updatedAt: new Date().toISOString(),
        });
        showToast('Cloud AI summary ready.');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to summarize this recording.'
        );
      } finally {
        setIsSummarizing(false);
        setLocalSummaryStatus(null);
      }
    },
    [activeCall, activeLocalSummaryModel, callSummaryWorker, isOnline, upsertCall, logTokens, showToast]
  );

  const handleRequestSummarize = useCallback(
    (mode: ProcessingMode, depth: SummaryDepth) => {
      if (!activeCall) return;
      if (mode === 'local' && !activeLocalSummaryModel) {
        showToast('Download a local summary model in Local AI first.');
        setRoute('local-ai');
        return;
      }
      const needsConsent =
        mode === 'cloud'
          ? settings.requireCloudSummaryConsent
          : settings.requireLocalSummaryConsent;
      if (needsConsent) {
        setConsentModal({ isOpen: true, mode, depth });
      } else {
        executeSummarize(mode, depth);
      }
    },
    [
      activeCall,
      activeLocalSummaryModel,
      settings.requireCloudSummaryConsent,
      settings.requireLocalSummaryConsent,
      executeSummarize,
      showToast,
    ]
  );

  const handleSendSummaryQuestion = useCallback(
    async (question: string, mode: ProcessingMode) => {
      if (!activeCall || !activeCall.audioSummary) return;
      const userMsg = {
        id: uid('schat'),
        role: 'user' as const,
        content: question,
        timestamp: new Date().toISOString(),
      };
      const baseHistory = [...(activeCall.summaryChatHistory || []), userMsg];
      const withUser: CallRecord = {
        ...activeCall,
        summaryChatHistory: baseHistory,
      };
      await upsertCall(withUser);

      if (mode === 'local' || !isOnline) {
        const local = runLocalSummaryChat(
          question,
          activeCall.audioSummary,
          activeCall.speakers,
          activeCall.segments
        );
        // Exact edit commands (replace phrase, add/remove item, rename headline) use deterministic diffs
        if (local.proposedEdits.length > 0 || !activeLocalSummaryModel) {
          await upsertCall({
            ...withUser,
            summaryChatHistory: [
              ...baseHistory,
              {
                id: uid('schat'),
                role: 'assistant',
                content:
                  local.proposedEdits.length > 0 || local.citations.length > 0
                    ? local.reply
                    : `${local.reply} (Download a Qwen2.5 model in Local AI for richer offline Q&A.)`,
                timestamp: new Date().toISOString(),
                source: 'local',
                proposedEdits: local.proposedEdits,
                applied: false,
                citations: local.citations,
              },
            ],
          });
          return;
        }

        // Answer open-ended questions locally using the cached Qwen2.5 summary model
        setIsSummaryChatSubmitting(true);
        try {
          const speakerMap = new Map(activeCall.speakers.map((s) => [s.id, s.label]));
          const excerpt = activeCall.segments
            .map((s) => {
              const m = Math.floor(s.startSec / 60);
              const sec = Math.floor(s.startSec % 60);
              const ts = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
              return `[${ts} | ${speakerMap.get(s.speakerId) || 'Speaker'}]: ${s.text}`;
            })
            .join('\n')
            .slice(0, 6000);
          const replyLang =
            activeCall.audioSummary.outputLanguage || activeCall.language || 'English';

          const llmRes = await callSummaryWorker({
            type: 'generate',
            hfModelId: activeLocalSummaryModel.hfModelId,
            dtype: activeLocalSummaryModel.dtype,
            maxNewTokens: 280,
            messages: [
              {
                role: 'system',
                content: `Answer strictly using the transcript below in 2-4 concise sentences in ${replyLang}. Cite timestamps like [00:15] when relevant.`,
              },
              {
                role: 'user',
                content: `Question: ${question}\n\nSummary overview: ${activeCall.audioSummary.tldr}\n\nTranscript:\n${excerpt}`,
              },
            ],
          });
          const answerText = String(llmRes.text || '').trim() || local.reply;
          await upsertCall({
            ...withUser,
            summaryChatHistory: [
              ...baseHistory,
              {
                id: uid('schat'),
                role: 'assistant',
                content: answerText,
                timestamp: new Date().toISOString(),
                source: 'local',
                proposedEdits: [],
                applied: false,
                citations: local.citations,
              },
            ],
          });
        } catch {
          await upsertCall({
            ...withUser,
            summaryChatHistory: [
              ...baseHistory,
              {
                id: uid('schat'),
                role: 'assistant',
                content: local.reply,
                timestamp: new Date().toISOString(),
                source: 'local',
                proposedEdits: local.proposedEdits,
                applied: false,
                citations: local.citations,
              },
            ],
          });
        } finally {
          setIsSummaryChatSubmitting(false);
        }
        return;
      }

      setIsSummaryChatSubmitting(true);
      try {
        const res = await fetch('/api/summary-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            userConsent: true,
            summary: {
              headline: activeCall.audioSummary.headline,
              tldr: activeCall.audioSummary.tldr,
              keyPoints: activeCall.audioSummary.keyPoints,
              decisions: activeCall.audioSummary.decisions,
              actionItems: activeCall.audioSummary.actionItems,
              openQuestions: activeCall.audioSummary.openQuestions,
            },
            speakers: activeCall.speakers,
            segments: activeCall.segments,
            recentMessages: baseHistory.slice(-4).map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not reach Cloud AI summary reviewer.');
        }

        const addedTokens = Number(data.tokenRecord?.totalTokens || 0);
        if (data.tokenRecord) {
          await logTokens([
            {
              id: uid('tok'),
              callId: activeCall.id,
              callTitle: activeCall.title,
              operation: 'summary_chat',
              inputTokens: data.tokenRecord.inputTokens,
              outputTokens: data.tokenRecord.outputTokens,
              totalTokens: data.tokenRecord.totalTokens,
              model: data.tokenRecord.model,
              timestamp: new Date().toISOString(),
            },
          ]);
        }

        await upsertCall({
          ...withUser,
          tokensUsed: activeCall.tokensUsed + addedTokens,
          summaryChatHistory: [
            ...baseHistory,
            {
              id: uid('schat'),
              role: 'assistant',
              content: data.reply || 'Reviewed your summary.',
              timestamp: new Date().toISOString(),
              source: 'cloud',
              proposedEdits: data.proposedEdits || [],
              applied: false,
              citations: data.citations || [],
            },
          ],
        });
      } catch (err) {
        const local = runLocalSummaryChat(
          question,
          activeCall.audioSummary,
          activeCall.speakers,
          activeCall.segments
        );
        await upsertCall({
          ...withUser,
          summaryChatHistory: [
            ...baseHistory,
            {
              id: uid('schat'),
              role: 'assistant',
              content:
                local.proposedEdits.length > 0 || local.citations.length > 0
                  ? local.reply
                  : `${err instanceof Error ? err.message : 'Cloud request failed.'} ${local.reply}`,
              timestamp: new Date().toISOString(),
              source: 'local',
              proposedEdits: local.proposedEdits,
              applied: false,
              citations: local.citations,
            },
          ],
        });
      } finally {
        setIsSummaryChatSubmitting(false);
      }
    },
    [activeCall, isOnline, upsertCall, logTokens]
  );

  const handleApplySummaryEdits = useCallback(
    async (messageId: string, edits: SummaryProposedEdit[]) => {
      if (!activeCall || !activeCall.audioSummary) return;
      const nextSummary = applySummaryEdits(activeCall.audioSummary, edits);
      await upsertCall({
        ...activeCall,
        audioSummary: nextSummary,
        summaryUndoStack: [
          ...(activeCall.summaryUndoStack || []).slice(-14),
          {
            id: uid('sundo'),
            timestamp: new Date().toISOString(),
            description: `Applied ${edits.length} summary correction${edits.length === 1 ? '' : 's'}`,
            summary: activeCall.audioSummary,
          },
        ],
        summaryChatHistory: (activeCall.summaryChatHistory || []).map((m) =>
          m.id === messageId ? { ...m, applied: true } : m
        ),
        updatedAt: new Date().toISOString(),
      });
      showToast(`Applied ${edits.length} summary update${edits.length === 1 ? '' : 's'}.`);
    },
    [activeCall, upsertCall, showToast]
  );

  const handleUpdateSummaryText = useCallback(
    async (field: 'headline' | 'tldr', value: string) => {
      if (!activeCall || !activeCall.audioSummary) return;
      await upsertCall({
        ...activeCall,
        audioSummary: {
          ...activeCall.audioSummary,
          [field]: value,
          updatedAt: new Date().toISOString(),
        },
        summaryUndoStack: [
          ...(activeCall.summaryUndoStack || []).slice(-14),
          {
            id: uid('sundo'),
            timestamp: new Date().toISOString(),
            description: `Edited summary ${field}`,
            summary: activeCall.audioSummary,
          },
        ],
        updatedAt: new Date().toISOString(),
      });
      showToast(`Updated summary ${field}.`);
    },
    [activeCall, upsertCall, showToast]
  );

  const handleUndoSummary = useCallback(async () => {
    if (!activeCall) return;
    const stack = activeCall.summaryUndoStack || [];
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    await upsertCall({
      ...activeCall,
      audioSummary: prev.summary,
      summaryUndoStack: stack.slice(0, -1),
      updatedAt: new Date().toISOString(),
    });
    showToast(`Undid: ${prev.description}`);
  }, [activeCall, upsertCall, showToast]);

  const handleJumpToCallMoment = useCallback(
    (callId: string, timestampSec?: number) => {
      setActiveCallId(callId);
      setRoute('calls');
      if (typeof timestampSec === 'number' && Number.isFinite(timestampSec)) {
        if (activeCall?.id === callId) {
          playback.seekAndPlay(timestampSec, true);
        } else {
          pendingSeekRef.current = { callId, sec: timestampSec };
        }
      }
    },
    [activeCall?.id, playback]
  );

  const handleLogSingleToken = useCallback(
    async (record: {
      callId: string;
      callTitle: string;
      operation: TokenUsageRecord['operation'];
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      model: string;
    }) => {
      await logTokens([
        {
          id: uid('tok'),
          timestamp: new Date().toISOString(),
          ...record,
        },
      ]);
    },
    [logTokens]
  );

  const relatedCalls = useMemo(
    () => (activeCall ? rankRelatedCalls(activeCall, calls, 3) : []),
    [activeCall, calls]
  );

  const hasEmbeddings = useMemo(
    () =>
      calls.filter(
        (c) => c.status === 'ready' && !c.excludeFromLibraryAi && Boolean(c.embedding?.vector?.length)
      ).length >= 2,
    [calls]
  );

  // Compute & cache semantic embeddings on indexed recordings
  const ensureEmbeddingsIndexed = useCallback(async (): Promise<
    Array<{ id: string; vector: number[] }>
  > => {
    const ready = calls.filter((c) => c.status === 'ready' && !c.excludeFromLibraryAi);
    const cachedByCallId = new Map<string, { id: string; vector: number[] }>();
    const toIndex: Array<{ call: CallRecord; digest: string; contentHash: string }> = [];

    for (const call of ready) {
      const digest = buildEmbeddingDigest(call);
      const contentHash = hashString(digest);
      if (call.embedding?.vector?.length && call.embedding.contentHash === contentHash) {
        cachedByCallId.set(call.id, { id: call.id, vector: call.embedding.vector });
      } else {
        toIndex.push({ call, digest, contentHash });
      }
    }

    if (toIndex.length === 0) {
      return Array.from(cachedByCallId.values());
    }

    const res = await fetch('/api/embeddings/index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: toIndex.map((item) => ({ id: item.call.id, text: item.digest })),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Could not index recordings for semantic search.');
    }

    const returned = (data.embeddings || []) as Array<{ id: string; vector: number[] }>;
    const vecMap = new Map(returned.map((e) => [String(e.id), e.vector]));
    const nowIso = new Date().toISOString();

    for (const item of toIndex) {
      const vector = vecMap.get(item.call.id);
      if (!vector || vector.length === 0) continue;
      cachedByCallId.set(item.call.id, { id: item.call.id, vector });
      await upsertCall({
        ...item.call,
        embedding: {
          vector,
          contentHash: item.contentHash,
          model: String(data.model || 'gemini-embedding-2'),
          updatedAt: nowIso,
        },
      });
    }

    if (data.tokenRecord) {
      await handleLogSingleToken({
        callId: 'library',
        callTitle: `Library index (${toIndex.length})`,
        operation: 'embeddings',
        inputTokens: Number(data.tokenRecord.inputTokens || 0),
        outputTokens: Number(data.tokenRecord.outputTokens || 0),
        totalTokens: Number(data.tokenRecord.totalTokens || 0),
        model: String(data.tokenRecord.model || 'gemini-embedding-2'),
      });
    }

    return Array.from(cachedByCallId.values());
  }, [calls, upsertCall, handleLogSingleToken]);

  const handleIndexEmbeddings = useCallback(async () => {
    if (!settings.allowCloudSmartSearch) {
      showToast('Smart Search & Related is disabled in Settings > AI & Consent.');
      return;
    }
    if (!isOnline) {
      showToast('Connect to the internet to find related recordings.');
      return;
    }
    setIsIndexingEmbeddings(true);
    try {
      const vectors = await ensureEmbeddingsIndexed();
      showToast(`Indexed ${vectors.length} recordings for meaning search & related links.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not index recordings.');
    } finally {
      setIsIndexingEmbeddings(false);
    }
  }, [settings.allowCloudSmartSearch, isOnline, ensureEmbeddingsIndexed, showToast]);

  const handleSemanticSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      setSemanticError(null);
      if (!trimmed) {
        setSemanticScores(null);
        return;
      }
      if (!settings.allowCloudSmartSearch) {
        setSemanticError('Smart Search is turned off in Settings > AI & Consent.');
        return;
      }
      if (!isOnline) {
        setSemanticError('Connect to the internet for Meaning search.');
        return;
      }
      setIsSemanticSearching(true);
      try {
        const candidates = await ensureEmbeddingsIndexed();
        if (candidates.length === 0) {
          setSemanticScores({});
          return;
        }
        const res = await fetch('/api/embeddings/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: trimmed, candidates }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Semantic search failed.');
        }
        const map: Record<string, number> = {};
        for (const row of (data.ranked || []) as Array<{ id: string; similarity: number }>) {
          map[String(row.id)] = Number(row.similarity);
        }
        setSemanticScores(map);
        if (data.tokenRecord) {
          await handleLogSingleToken({
            callId: 'library',
            callTitle: 'Meaning search',
            operation: 'embeddings',
            inputTokens: Number(data.tokenRecord.inputTokens || 0),
            outputTokens: 0,
            totalTokens: Number(data.tokenRecord.totalTokens || 0),
            model: String(data.tokenRecord.model || 'gemini-embedding-2'),
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Meaning search failed.';
        setSemanticError(msg);
      } finally {
        setIsSemanticSearching(false);
      }
    },
    [settings.allowCloudSmartSearch, isOnline, ensureEmbeddingsIndexed, handleLogSingleToken]
  );

  // Decisions API: auto-suggest type, tags, and clarity/actionability rubric scores
  const handleAnalyzeRecordingDecisions = useCallback(async () => {
    if (!activeCall || activeCall.status !== 'ready') return;
    if (!settings.allowCloudDecisions) {
      showToast('Sort, Score & Prioritize is disabled in Settings > AI & Consent.');
      return;
    }
    if (!isOnline) {
      showToast('Connect to the internet to analyze and score this recording.');
      return;
    }
    setIsScoringRecording(true);
    try {
      const res = await fetch('/api/decisions/recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeCall.title,
          language: activeCall.language,
          durationSec: activeCall.durationSec,
          summary: activeCall.audioSummary?.tldr || '',
          transcript: activeCall.segments
            .map((s) => (s.translatedText ? `${s.text} (${s.translatedText})` : s.text))
            .join('\n'),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not score this recording.');
      }
      const decision = data.decision as RecordingDecisionSnapshot;
      const addedTokens = Number(data.tokenRecord?.totalTokens || 0);
      await upsertCall({
        ...activeCall,
        decisions: decision,
        tokensUsed: activeCall.tokensUsed + addedTokens,
        updatedAt: new Date().toISOString(),
      });
      if (data.tokenRecord) {
        await handleLogSingleToken({
          callId: activeCall.id,
          callTitle: activeCall.title,
          operation: 'decisions',
          inputTokens: Number(data.tokenRecord.inputTokens || 0),
          outputTokens: 0,
          totalTokens: addedTokens,
          model: String(data.tokenRecord.model || 'gemini-decision-2'),
        });
      }
      showToast('Recording scored with suggestions ready to apply.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to score recording.');
    } finally {
      setIsScoringRecording(false);
    }
  }, [activeCall, settings.allowCloudDecisions, isOnline, upsertCall, handleLogSingleToken, showToast]);

  const handleApplySuggestedType = useCallback(
    async (type: RecordingPresetId) => {
      if (!activeCall) return;
      await upsertCall({
        ...activeCall,
        callType: type,
        updatedAt: new Date().toISOString(),
      });
      showToast(`Changed recording type to ${getPresetMeta(type).label}.`);
    },
    [activeCall, upsertCall, showToast]
  );

  const handleApplySuggestedTag = useCallback(
    async (tag: string) => {
      if (!activeCall) return;
      await handleAddTag(activeCall.id, tag);
      showToast(`Added #${tag}.`);
    },
    [activeCall, handleAddTag, showToast]
  );

  // Decisions API: prioritize open tasks across recordings in one batched call
  const handlePrioritizeTasks = useCallback(
    async (
      tasks: Array<{ callId: string; key: string; text: string; callTitle: string }>
    ) => {
      if (tasks.length === 0) return;
      if (!settings.allowCloudDecisions) {
        showToast('Sort, Score & Prioritize is disabled in Settings > AI & Consent.');
        return;
      }
      if (!isOnline) {
        showToast('Connect to the internet to prioritize tasks.');
        return;
      }
      setIsPrioritizingTasks(true);
      try {
        const res = await fetch('/api/decisions/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tasks: tasks.map((t) => ({
              id: `${t.callId}::${t.key}`,
              text: t.text,
              callTitle: t.callTitle,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not prioritize tasks.');
        }

        const priorities = (data.priorities || {}) as Record<string, TaskPriorityRecord>;
        const grouped = new Map<string, Record<string, TaskPriorityRecord>>();
        for (const t of tasks) {
          const pri = priorities[`${t.callId}::${t.key}`];
          if (!pri) continue;
          const existing = grouped.get(t.callId) || {};
          existing[t.key] = pri;
          grouped.set(t.callId, existing);
        }

        for (const [callId, patchMap] of grouped.entries()) {
          const call = calls.find((c) => c.id === callId);
          if (!call) continue;
          await upsertCall({
            ...call,
            taskPriorities: {
              ...(call.taskPriorities || {}),
              ...patchMap,
            },
            updatedAt: new Date().toISOString(),
          });
        }

        if (data.tokenRecord) {
          await handleLogSingleToken({
            callId: 'tasks',
            callTitle: `Task prioritization (${tasks.length})`,
            operation: 'decisions',
            inputTokens: Number(data.tokenRecord.inputTokens || 0),
            outputTokens: 0,
            totalTokens: Number(data.tokenRecord.totalTokens || 0),
            model: String(data.tokenRecord.model || 'gemini-decision-2'),
          });
        }

        showToast(`Prioritized ${Object.keys(priorities).length} open tasks.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to prioritize tasks.');
      } finally {
        setIsPrioritizingTasks(false);
      }
    },
    [calls, settings.allowCloudDecisions, isOnline, upsertCall, handleLogSingleToken, showToast]
  );

  // Save a Live Speech-to-Speech Translation session as a local library recording
  const handleSaveLiveTranslationSession = useCallback(
    async (payload: {
      targetLanguageLabel: string;
      durationSec: number;
      entries: Array<{ source: string; translated: string; offsetSec: number }>;
    }) => {
      const id = uid('call');
      const nowIso = new Date().toISOString();
      const speakers: Speaker[] = [
        { id: 'spk-1', label: 'Speaker', role: 'other' },
      ];
      const segments: TranscriptSegment[] = payload.entries.map((entry, idx) => {
        const nextOffset = payload.entries[idx + 1]?.offsetSec ?? Math.max(entry.offsetSec + 3, payload.durationSec);
        return {
          id: `seg-${idx + 1}`,
          startSec: entry.offsetSec,
          endSec: Math.max(entry.offsetSec + 1, nextOffset),
          speakerId: 'spk-1',
          text: entry.source || entry.translated,
          translatedText: entry.source && entry.translated ? entry.translated : undefined,
        };
      });

      const transcriptDump = segments
        .map((s) => (s.translatedText ? `${s.text}\n→ ${s.translatedText}` : s.text))
        .join('\n\n');
      const transcriptBytes = new TextEncoder().encode(transcriptDump).length;

      const newCall: CallRecord = {
        id,
        title: `Live Translation (→ ${payload.targetLanguageLabel}) — ${formatShortDate(nowIso)}`,
        callType: 'meeting',
        focusNote: `Transcript only (no audio saved). Target language: ${payload.targetLanguageLabel}.`,
        tags: ['Live Translate'],
        createdAt: nowIso,
        updatedAt: nowIso,
        durationSec: Math.max(1, payload.durationSec),
        audioFileName: 'live-translation-transcript.txt',
        audioMimeType: 'text/plain',
        audioSizeBytes: transcriptBytes,
        hasAudioBlob: false,
        processingMode: 'cloud',
        language: 'Auto-detected',
        translatedToEnglish: payload.targetLanguageLabel === 'English',
        status: 'ready',
        speakers,
        segments,
        events: [],
        coaching: {
          summary: `Transcript-only session captured via Live Speech-to-Speech Interpreter (target language: ${payload.targetLanguageLabel}).`,
          discoveryDepthNote: '',
          nextStepNote: '',
          wins: [],
          opportunities: [],
        },
        chatHistory: [],
        undoStack: [],
        tokensUsed: 0,
      };

      await upsertCall(newCall);
      setActiveCallId(id);
      setRoute('calls');
      await refreshStorage();
      showToast('Saved live translation transcript to your library.');
    },
    [upsertCall, refreshStorage, showToast]
  );

  const handleExportBackup = useCallback(async (includeAudio: boolean) => {
    const backup = await exportFullBackup(includeAudio);
    const json = JSON.stringify(backup);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateTag = new Date().toISOString().slice(0, 10);
    a.download = `callcompass-backup-${dateTag}${includeAudio ? '-with-audio' : ''}.json`;
    a.click();
    URL.revokeObjectURL(url);
    updateSettings({ lastBackupAt: backup.exportedAt });
  }, [updateSettings]);

  const handleImportBackup = useCallback(
    async (file: File, mode: 'merge' | 'replace') => {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as CallCompassBackup;
      await importBackupData(parsed, mode);
      const [nextCalls, nextQueue, nextTokens] = await Promise.all([
        getAllCalls(),
        getAllSyncQueue(),
        getAllTokenRecords(),
      ]);
      setCalls(nextCalls);
      setActiveCallId(nextCalls[0]?.id || null);
      setSyncQueue(nextQueue);
      setTokenLedger(nextTokens);
      if (mode === 'replace') {
        setSettings(loadSettings());
      }
      await refreshStorage();
    },
    [refreshStorage]
  );

  return (
    <div className="flex h-full flex-col bg-stone-50 text-stone-900">
      {/* Strict 3-zone Top Header Bar (stacks nav cleanly on phones to prevent clipping) */}
      <header className="z-30 shrink-0 border-b border-stone-200 bg-white">
        <div className="flex h-14 items-center justify-between gap-4 px-4 lg:gap-8 lg:px-6">
          {/* Zone 1: Brand wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            {route === 'calls' && (
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((v) => !v)}
                className="rounded-lg p-1.5 text-stone-600 hover:bg-stone-100 lg:hidden"
                aria-label="Toggle recordings library"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setRoute('calls')}
              className="font-display text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
            >
              CallCompass
            </button>
          </div>

          {/* Zone 2 (Desktop): 6 single-line underline navigation tabs */}
          <nav className="hidden items-center gap-5 text-sm font-medium text-stone-500 md:flex">
            <button
              type="button"
              onClick={() => setRoute('calls')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'calls'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Recordings
            </button>
            <button
              type="button"
              onClick={() => setRoute('summarize')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'summarize'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Summarize
            </button>
            <button
              type="button"
              onClick={() => setRoute('tasks')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'tasks'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Tasks
            </button>
            <button
              type="button"
              onClick={() => setRoute('ask')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'ask'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Ask
            </button>
            <button
              type="button"
              onClick={() => setRoute('local-ai')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'local-ai'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Local AI
            </button>
            <button
              type="button"
              onClick={() => setRoute('settings')}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'settings'
                  ? 'border-teal-700 font-semibold text-stone-900'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Settings
            </button>
          </nav>

          {/* Zone 3: Live Interpreter + New Recording */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLiveTranslateOpen(true)}
              aria-label="Open live speech-to-speech translation"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-teal-300 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
              <span>Live</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">New Recording</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </div>

        {/* Zone 2 (Mobile): compact single-line underline tabs */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center justify-around border-t border-stone-100 px-0.5 text-[11px] font-medium text-stone-500 md:hidden"
        >
          <button
            type="button"
            onClick={() => setRoute('calls')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'calls'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Recordings
          </button>
          <button
            type="button"
            onClick={() => setRoute('summarize')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'summarize'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Summarize
          </button>
          <button
            type="button"
            onClick={() => setRoute('tasks')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'tasks'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Tasks
          </button>
          <button
            type="button"
            onClick={() => setRoute('ask')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'ask'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Ask
          </button>
          <button
            type="button"
            onClick={() => setRoute('local-ai')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'local-ai'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Local AI
          </button>
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className={`border-b-2 px-1 py-2.5 transition-colors whitespace-nowrap ${
              route === 'settings'
                ? 'border-teal-700 font-semibold text-stone-900'
                : 'border-transparent hover:text-stone-900'
            }`}
          >
            Settings
          </button>
        </nav>
      </header>

      {/* Active local Whisper progress bar */}
      {localTaskBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-200 bg-teal-50/70 px-5 py-2 text-xs text-teal-950">
          <div className="flex items-center gap-2.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700 shrink-0" />
            <span className="font-medium">{localTaskBanner.message}</span>
            {typeof localTaskBanner.progress === 'number' && (
              <span className="font-mono text-teal-800 tabular-nums">
                {localTaskBanner.progress}%
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={cancelLocalWorker}
            className="font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-950"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {route === 'calls' && (
          <>
            {/* Desktop sidebar */}
            <div className="hidden h-full lg:flex">
              <CallSidebar
                calls={calls}
                activeCallId={activeCallId}
                syncQueue={syncQueue}
                isOnline={isOnline}
                isSyncing={isSyncing}
                semanticMode={semanticMode}
                onChangeSemanticMode={(v) => {
                  setSemanticMode(v);
                  setSemanticError(null);
                  if (!v) setSemanticScores(null);
                }}
                semanticScores={semanticScores}
                isSemanticSearching={isSemanticSearching}
                semanticError={semanticError}
                onSemanticSearch={handleSemanticSearch}
                onSelectCall={(id) => {
                  setActiveCallId(id);
                  setRenamingHeader(false);
                }}
                onTogglePin={handleTogglePin}
                onRenameCall={handleRenameCall}
                onDeleteCall={handleDeleteCall}
                onRetrySync={processSyncQueue}
              />
            </div>

            {/* Mobile sidebar drawer */}
            {mobileSidebarOpen && (
              <div
                className="fixed inset-0 z-40 flex bg-stone-900/35 lg:hidden"
                onClick={() => setMobileSidebarOpen(false)}
              >
                <div
                  className="h-full w-80 max-w-[88vw]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <CallSidebar
                    calls={calls}
                    activeCallId={activeCallId}
                    syncQueue={syncQueue}
                    isOnline={isOnline}
                    isSyncing={isSyncing}
                    semanticMode={semanticMode}
                    onChangeSemanticMode={(v) => {
                      setSemanticMode(v);
                      setSemanticError(null);
                      if (!v) setSemanticScores(null);
                    }}
                    semanticScores={semanticScores}
                    isSemanticSearching={isSemanticSearching}
                    semanticError={semanticError}
                    onSemanticSearch={handleSemanticSearch}
                    onSelectCall={(id) => {
                      setActiveCallId(id);
                      setRenamingHeader(false);
                      setMobileSidebarOpen(false);
                    }}
                    onTogglePin={handleTogglePin}
                    onRenameCall={handleRenameCall}
                    onDeleteCall={handleDeleteCall}
                    onRetrySync={processSyncQueue}
                  />
                </div>
              </div>
            )}

            {/* Active Recording Workspace Canvas */}
            <main className="cc-scroll flex-1 overflow-y-auto">
              {!isLoaded ? (
                <div className="mx-auto max-w-5xl space-y-4 p-6">
                  <div className="h-8 w-64 animate-pulse rounded bg-stone-200" />
                  <div className="h-14 w-full animate-pulse rounded-xl bg-stone-200" />
                  <div className="h-44 w-full animate-pulse rounded-xl bg-stone-200" />
                </div>
              ) : !activeCall ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center p-8 text-center">
                  <Upload className="h-8 w-8 text-stone-400" aria-hidden="true" />
                  <h1 className="mt-4 font-display text-lg font-semibold text-stone-900">
                    Add your first recording
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                    Upload an appointment, meeting, lecture, memo, or call to get a speaker-labeled transcript, timeline, and clear takeaways—kept privately on your device.
                  </p>
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="mt-5 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    New Recording
                  </button>
                </div>
              ) : (
                <div className="mx-auto max-w-5xl space-y-5 p-5 lg:p-7">
                  {/* Recording header */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      {renamingHeader ? (
                        <div className="flex max-w-xl items-center gap-1.5">
                          <input
                            type="text"
                            value={headerTitleDraft}
                            onChange={(e) => setHeaderTitleDraft(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleRenameCall(activeCall.id, headerTitleDraft);
                                setRenamingHeader(false);
                              }
                              if (e.key === 'Escape') {
                                setRenamingHeader(false);
                              }
                            }}
                            aria-label="Edit recording title"
                            className="min-w-0 flex-1 rounded-lg border border-teal-600 bg-white px-2.5 py-1 font-display text-lg font-semibold text-stone-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              handleRenameCall(activeCall.id, headerTitleDraft);
                              setRenamingHeader(false);
                            }}
                            aria-label="Save recording title"
                            className="rounded-lg bg-teal-700 p-1.5 text-white hover:bg-teal-800"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingHeader(false)}
                            aria-label="Cancel title edit"
                            className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-500 hover:bg-stone-100"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start gap-1.5 sm:items-center sm:gap-2">
                          <h1 className="font-display text-xl font-semibold tracking-tight text-stone-900 text-balance sm:truncate">
                            {activeCall.title}
                          </h1>
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderTitleDraft(activeCall.title);
                              setRenamingHeader(true);
                            }}
                            aria-label="Rename active recording"
                            title="Rename recording"
                            className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200 hover:text-stone-700 shrink-0"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <span className="font-medium text-teal-800">
                          {getPresetMeta(activeCall.callType).label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(activeCall.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTime(activeCall.durationSec)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeCall.language}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {activeCall.isSample
                            ? 'Sample'
                            : activeCall.processingMode === 'local'
                            ? `Local AI (${activeCall.localModelId || 'Whisper'})`
                            : 'Cloud AI'}
                        </span>
                        {activeCall.tokensUsed > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatNumber(activeCall.tokensUsed)} tokens
                            </span>
                          </>
                        )}
                      </div>
                      {activeCall.focusNote && (
                        <p className="mt-1 text-xs text-stone-500">
                          Focus: {activeCall.focusNote}
                        </p>
                      )}
                      {/* Inline folder/tag assignment */}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <Tag className="h-3 w-3 text-stone-400 shrink-0" aria-hidden="true" />
                        {(activeCall.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700"
                          >
                            #{tag}
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(activeCall.id, tag)}
                              aria-label={`Remove tag ${tag}`}
                              className="text-stone-400 hover:text-stone-700"
                            >
                              <X className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                        {tagInputOpen ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (tagDraft.trim()) {
                                handleAddTag(activeCall.id, tagDraft);
                              }
                              setTagDraft('');
                              setTagInputOpen(false);
                            }}
                            className="inline-flex items-center gap-1"
                          >
                            <input
                              type="text"
                              list="cc-existing-tags"
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              autoFocus
                              placeholder="Folder or tag…"
                              aria-label="Add folder or tag"
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setTagDraft('');
                                  setTagInputOpen(false);
                                }
                              }}
                              className="w-28 rounded border border-teal-600 bg-white px-1.5 py-0.5 text-[11px] text-stone-800 focus:outline-none"
                            />
                            <datalist id="cc-existing-tags">
                              {allTags.map((t) => (
                                <option key={t} value={t} />
                              ))}
                            </datalist>
                            <button
                              type="submit"
                              className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-teal-800"
                            >
                              Add
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTagInputOpen(true)}
                            className="text-[11px] font-medium text-stone-400 hover:text-teal-700"
                          >
                            + Tag
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleExcludePrivate(activeCall.id)}
                        aria-pressed={Boolean(activeCall.excludeFromLibraryAi)}
                        title="Exclude this recording from Ask Your Library, Smart Search, and Related Recordings"
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          activeCall.excludeFromLibraryAi
                            ? 'border-stone-800 bg-stone-800 text-white'
                            : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                        }`}
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{activeCall.excludeFromLibraryAi ? 'Private' : 'Private'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTogglePin(activeCall.id)}
                        aria-pressed={Boolean(activeCall.pinned)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          activeCall.pinned
                            ? 'border-teal-700 bg-teal-50 text-teal-800'
                            : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                        }`}
                      >
                        <Pin
                          className={`h-3.5 w-3.5 ${activeCall.pinned ? 'fill-teal-700' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{activeCall.pinned ? 'Pinned' : 'Pin'}</span>
                      </button>

                      {activeCall.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => setChatOpen(true)}
                          className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-teal-300 hover:text-teal-800 whitespace-nowrap"
                        >
                          Ask &amp; Edit
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Synchronized Audio Player */}
                  <AudioPlayerBar
                    playback={playback}
                    audioUrl={activeCall.sampleAudioUrl || activeAudioUrl}
                    mediaMimeType={activeCall.audioMimeType}
                    isSample={activeCall.isSample}
                    hasAudioBlob={Boolean(activeCall.hasAudioBlob || activeCall.sampleAudioUrl)}
                    samplePlaybackMode={settings.samplePlaybackMode}
                    onChangeSamplePlaybackMode={(samplePlaybackMode) =>
                      updateSettings({ samplePlaybackMode })
                    }
                    language={activeCall.language}
                    speakers={activeCall.speakers}
                    segments={activeCall.segments}
                  />

                  {/* Status views: queued, processing, error */}
                  {activeCall.status === 'queued' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold">Saved locally — waiting to sync</p>
                          <p className="mt-1 text-xs text-amber-800">
                            Your recording is safely stored on this device. Cloud AI analysis will start automatically when your internet reconnects.
                          </p>
                        </div>
                        {isOnline && (
                          <button
                            type="button"
                            onClick={processSyncQueue}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Sync now</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {activeCall.status === 'processing' && (
                    <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-6">
                      <div className="flex items-center gap-3 text-sm font-medium text-teal-950">
                        <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                        <span>
                          {activeCall.processingMode === 'local'
                            ? 'Transcribing privately on your device with Whisper…'
                            : 'Transcribing speakers, timeline moments, and key takeaways…'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-teal-800">
                        The workspace stays responsive while this runs in the background.
                      </p>
                    </div>
                  )}

                  {activeCall.status === 'error' && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-950">
                      <p className="font-semibold">Could not finish analyzing this recording</p>
                      <p className="mt-1 text-xs text-rose-800">
                        {activeCall.errorMessage || 'An unexpected error occurred.'}
                      </p>
                      <button
                        type="button"
                        onClick={handleRetryCall}
                        className="mt-3 rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800"
                      >
                        Retry analysis
                      </button>
                    </div>
                  )}

                  {/* Full analysis views */}
                  {activeCall.status === 'ready' && (
                    <>
                      <RecordingInsightsPanel
                        call={activeCall}
                        relatedCalls={relatedCalls}
                        hasEmbeddings={hasEmbeddings}
                        isOnline={isOnline}
                        allowedSmartSearch={settings.allowCloudSmartSearch}
                        allowedDecisions={settings.allowCloudDecisions}
                        isScoring={isScoringRecording}
                        isIndexing={isIndexingEmbeddings}
                        onAnalyzeDecisions={handleAnalyzeRecordingDecisions}
                        onApplySuggestedType={handleApplySuggestedType}
                        onApplySuggestedTag={handleApplySuggestedTag}
                        onIndexEmbeddings={handleIndexEmbeddings}
                        onSelectCall={(id) => {
                          setActiveCallId(id);
                          setRenamingHeader(false);
                        }}
                      />

                      <EngagementTimeline
                        callType={activeCall.callType}
                        speakers={activeCall.speakers}
                        segments={activeCall.segments}
                        events={activeCall.events}
                        durationSec={activeCall.durationSec}
                        currentTimeSec={playback.currentTimeSec}
                        onSeek={handleSeek}
                      />

                      <CoachingCard
                        callTitle={activeCall.title}
                        callType={activeCall.callType}
                        coaching={activeCall.coaching}
                        onSeek={handleSeek}
                        onOpenSummarize={() => setRoute('summarize')}
                        onCopied={showToast}
                      />

                      <TranscriptView
                        call={activeCall}
                        speakers={activeCall.speakers}
                        segments={activeCall.segments}
                        bookmarks={activeCall.bookmarks || []}
                        currentTimeSec={playback.currentTimeSec}
                        canUndo={activeCall.undoStack.length > 0}
                        isTranslating={isTranslating}
                        onSeek={handleSeek}
                        onRenameSpeaker={handleRenameSpeaker}
                        onUpdateSegment={handleUpdateSegment}
                        onSplitSegment={handleSplitSegment}
                        onMergeSegmentWithNext={handleMergeSegmentWithNext}
                        onAddBookmark={handleAddBookmark}
                        onDeleteBookmark={handleDeleteBookmark}
                        onTranslateTranscript={handleTranslateTranscript}
                        onUndo={handleUndo}
                        onOpenCorrectionChat={() => setChatOpen(true)}
                      />
                    </>
                  )}
                </div>
              )}
            </main>
          </>
        )}

        {route === 'summarize' && (
          <main className="cc-scroll flex-1 overflow-y-auto">
            <SummarizeView
              calls={calls}
              activeCall={activeCall}
              settings={settings}
              isOnline={isOnline}
              isSummarizing={isSummarizing}
              isChatSubmitting={isSummaryChatSubmitting}
              hasLocalSummaryModel={Boolean(activeLocalSummaryModel)}
              activeLocalSummaryModelName={activeLocalSummaryModel?.name || null}
              localSummaryStatus={localSummaryStatus}
              onSelectCall={setActiveCallId}
              onOpenUpload={() => setUploadOpen(true)}
              onRequestSummarize={handleRequestSummarize}
              onSendSummaryQuestion={handleSendSummaryQuestion}
              onApplySummaryEdits={handleApplySummaryEdits}
              onUpdateSummaryText={handleUpdateSummaryText}
              onToggleActionItem={handleToggleActionItem}
              onUndoSummary={handleUndoSummary}
              onJumpToCallMoment={handleJumpToCallMoment}
              onGoToSettings={() => setRoute('settings')}
              onGoToLocalModels={() => setRoute('local-ai')}
              onCopied={showToast}
            />
          </main>
        )}

        {route === 'local-ai' && (
          <main className="cc-scroll flex-1 overflow-y-auto">
            <LocalModelsView
              isOnline={isOnline}
              settings={settings}
              downloadedModels={downloadedModels}
              downloadProgress={downloadProgress}
              summaryDownloadProgress={summaryDownloadProgress}
              onDownloadModel={handleDownloadModel}
              onRemoveModel={handleRemoveModel}
              onDownloadSummaryModel={handleDownloadSummaryModel}
              onRemoveSummaryModel={handleRemoveSummaryModel}
              onUpdateSettings={updateSettings}
            />
          </main>
        )}

        {route === 'tasks' && (
          <main className="cc-scroll flex-1 overflow-y-auto">
            <ActionItemsBoard
              calls={calls}
              isOnline={isOnline}
              isPrioritizing={isPrioritizingTasks}
              onPrioritizeTasks={handlePrioritizeTasks}
              onToggleCallActionItem={handleToggleActionItemForCall}
              onJumpToCall={handleJumpToCallMoment}
              onOpenUpload={() => setUploadOpen(true)}
              onCopied={showToast}
            />
          </main>
        )}

        {route === 'ask' && (
          <main className="cc-scroll flex-1 overflow-y-auto">
            <LibraryChatView
              calls={calls}
              isOnline={isOnline}
              allowedByPrivacy={settings.allowCloudLibraryChat}
              onOpenSettings={() => setRoute('settings')}
              onJumpToCall={handleJumpToCallMoment}
              onLogTokens={handleLogSingleToken}
            />
          </main>
        )}

        {route === 'settings' && (
          <main className="cc-scroll flex-1 overflow-y-auto">
            <SettingsView
              settings={settings}
              storage={storage}
              tokenLedger={tokenLedger}
              syncQueue={syncQueue}
              isOnline={isOnline}
              isSyncing={isSyncing}
              onRefreshStorage={refreshStorage}
              onUpdateSettings={updateSettings}
              onSyncNow={processSyncQueue}
              onRemoveQueueItem={async (id) => {
                await deleteSyncQueueItem(id);
                setSyncQueue((prev) => prev.filter((q) => q.id !== id));
              }}
              onClearAppCache={async () => {
                await clearAppShellCacheOnly();
              }}
              onClearModels={async () => {
                await clearAllModelCaches();
                setDownloadedModels([]);
              }}
              onResetTokenCounter={async () => {
                await clearTokenLedger();
                setTokenLedger([]);
              }}
              onClearAllData={async () => {
                await clearAllLocalData();
                setCalls([]);
                setActiveCallId(null);
                setSyncQueue([]);
                setTokenLedger([]);
                setSemanticScores(null);
                setSemanticError(null);
              }}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          </main>
        )}
      </div>

      {/* Persistent audio element so playback continues smoothly across all tabs */}
      <audio
        ref={playback.audioRef}
        src={playback.activeMediaUrl || undefined}
        preload="metadata"
        muted={playback.isMuted}
        onError={playback.handleAudioError}
        onLoadedMetadata={(e) => playback.handleAudioLoadedMetadata(e.currentTarget.duration)}
        onTimeUpdate={(e) => playback.handleAudioTimeUpdate(e.currentTarget.currentTime)}
        onPlay={playback.handleAudioPlay}
        onPause={playback.handleAudioPause}
        onEnded={playback.handleAudioEnded}
      />

      {/* Compact persistent mini player shown when browsing other tabs */}
      {route !== 'calls' && activeCall && (
        <MiniPlayerBar
          title={activeCall.title}
          language={activeCall.language}
          playback={playback}
          onOpenRecording={() => setRoute('calls')}
        />
      )}

      {/* Upload modal */}
      <UploadModal
        isOpen={uploadOpen}
        isOnline={isOnline}
        settings={settings}
        downloadedModels={downloadedModels}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUploadSubmit}
        onGoToLocalModels={() => setRoute('local-ai')}
      />

      {/* Live Speech-to-Speech Translation Modal */}
      <LiveTranslateModal
        isOpen={liveTranslateOpen}
        isOnline={isOnline}
        allowedByPrivacy={settings.allowCloudLiveTranslate}
        onClose={() => setLiveTranslateOpen(false)}
        onBeforeStartMic={() => playback.pausePlayback()}
        onOpenSettings={() => setRoute('settings')}
        onLogSessionUsage={async ({
          durationSec,
          targetLanguageLabel,
          inputTokens,
          outputTokens,
          totalTokens,
        }) => {
          await handleLogSingleToken({
            callId: 'live-translate',
            callTitle: `Live translate (→ ${targetLanguageLabel}, ${durationSec}s)`,
            operation: 'live_translate',
            inputTokens,
            outputTokens,
            totalTokens,
            model: 'gemini-4-live-translate',
          });
        }}
        onSaveSession={handleSaveLiveTranslationSession}
      />

      {/* Explicit AI Consent Dialog */}
      {consentModal?.isOpen && activeCall && (
        <ConsentDialog
          isOpen={consentModal.isOpen}
          callTitle={activeCall.title}
          mode={consentModal.mode}
          depth={consentModal.depth}
          isOnline={isOnline}
          hasLocalModelNote={activeLocalSummaryModel?.name}
          onSwitchMode={(mode) =>
            setConsentModal((prev) => (prev ? { ...prev, mode } : null))
          }
          onCancel={() => setConsentModal(null)}
          onConfirm={() => {
            const { mode, depth } = consentModal;
            setConsentModal(null);
            executeSummarize(mode, depth);
          }}
        />
      )}

      {/* Unified Ask & Edit drawer scoped to transcript */}
      {activeCall && activeCall.status === 'ready' && (
        <AskAndEditAssistant
          scope="transcript"
          variant="drawer"
          call={activeCall}
          isOpen={chatOpen}
          isOnline={isOnline}
          isSubmitting={chatSubmitting}
          onClose={() => setChatOpen(false)}
          onSendTranscriptMessage={handleSendChatCorrection}
          onApplyTranscriptEdits={handleApplyProposedEdits}
          onUndoTranscript={handleUndo}
        />
      )}

      {/* Non-intrusive offline indicator */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Offline Mode — Working from local device data</span>
        </div>
      )}

      {/* Transient notification toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg bg-stone-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-stone-400 hover:text-white"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
