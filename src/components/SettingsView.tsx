import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Cpu,
  Database,
  Download,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  LOCAL_WHISPER_MODELS,
  type AppSettings,
  type CallCompassBackup,
  type RecordingPresetId,
  type SummaryDepth,
  type SyncQueueItem,
  type TokenUsageRecord,
} from '../types';
import { formatBytes, formatNumber, formatShortDate } from '../utils/format';
import { RECORDING_PRESETS, normalizeCallType } from '../utils/recordingPresets';
import type { StorageBreakdown } from '../utils/storage';
import { InstallAppButton } from './InstallAppButton';

interface SettingsViewProps {
  settings: AppSettings;
  storage: StorageBreakdown | null;
  tokenLedger: TokenUsageRecord[];
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onRefreshStorage: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSyncNow: () => void;
  onRemoveQueueItem: (id: string) => void;
  onClearAppCache: () => Promise<void>;
  onClearModels: () => Promise<void>;
  onResetTokenCounter: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  onExportBackup: (includeAudio: boolean) => Promise<void>;
  onImportBackup: (file: File, mode: 'merge' | 'replace') => Promise<void>;
}

type SettingsSection = 'consent' | 'storage' | 'backups' | 'cleanup';

const OPERATION_LABELS: Record<TokenUsageRecord['operation'], string> = {
  transcribe: 'Transcription',
  coaching: 'Moments & recap',
  correction_chat: 'Ask & Edit (Transcript)',
  summarize: 'Audio summary',
  summary_chat: 'Ask & Edit (Summary)',
  translate: 'Translation',
  library_chat: 'Ask Your Library',
  embeddings: 'Smart search',
  decisions: 'Sort & score',
  live_translate: 'Live translate',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  storage,
  tokenLedger,
  syncQueue,
  isOnline,
  isSyncing,
  onRefreshStorage,
  onUpdateSettings,
  onSyncNow,
  onRemoveQueueItem,
  onClearAppCache,
  onClearModels,
  onResetTokenCounter,
  onClearAllData,
  onExportBackup,
  onImportBackup,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [activeSection, setActiveSection] = useState<SettingsSection>('consent');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmAction, setConfirmAction] = useState<
    null | 'app-cache' | 'models' | 'tokens' | 'all-data'
  >(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    onRefreshStorage();
  }, [onRefreshStorage]);

  const totalInput = tokenLedger.reduce((sum, t) => sum + (t.inputTokens || 0), 0);
  const totalOutput = tokenLedger.reduce((sum, t) => sum + (t.outputTokens || 0), 0);
  const totalTokens = tokenLedger.reduce((sum, t) => sum + (t.totalTokens || 0), 0);

  const usedBytes = storage?.browserUsageBytes || 0;
  const quotaBytes = storage?.browserQuotaBytes || 0;
  const quotaPct = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyMessage(label);
    setFeedback(null);
    try {
      await fn();
      onRefreshStorage();
      setFeedback({ kind: 'ok', text: `${label} completed.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : `${label} failed.`,
      });
    } finally {
      setBusyMessage(null);
      setConfirmAction(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setBusyMessage('Restoring local backup…');
    setFeedback(null);
    try {
      const text = await picked.text();
      const parsed = JSON.parse(text) as CallCompassBackup;
      if (parsed.app !== 'CallCompass' || !Array.isArray(parsed.calls)) {
        throw new Error('This JSON file is not a valid CallCompass backup.');
      }
      await onImportBackup(picked, importMode);
      onRefreshStorage();
      setFeedback({
        kind: 'ok',
        text: `Restored ${parsed.calls.length} recording${parsed.calls.length === 1 ? '' : 's'} (${importMode} mode).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to import backup file.',
      });
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const navItems: Array<{
    id: SettingsSection;
    label: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'consent',
      label: 'AI & Consent',
      description: 'Defaults, prompts & offline app',
      icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'storage',
      label: 'Storage & Tokens',
      description: 'Disk space & online AI usage',
      icon: <Database className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'backups',
      label: 'Backups & Sync',
      description: 'JSON transfer & offline queue',
      icon: <RefreshCw className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'cleanup',
      label: 'Cache & Data',
      description: 'Clear caches or erase library',
      icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 lg:p-7">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-stone-900">Settings</h1>
          <p className="mt-1 text-sm text-stone-600">
            Choose defaults for local and cloud AI, consent prompts, device storage, and backups. No sign-in required.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshStorage}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh metrics</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-950'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {busyMessage && (
        <div className="rounded-lg border border-stone-200 bg-stone-100 px-4 py-2.5 text-xs text-stone-800">
          {busyMessage}
        </div>
      )}

      {/* Clear 2-column Settings Layout */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        {/* Section Nav */}
        <nav aria-label="Settings sections" className="space-y-1 md:col-span-3">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setConfirmAction(null);
                }}
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'bg-white text-teal-800 ring-1 ring-stone-200'
                    : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'
                }`}
              >
                <span className="mt-0.5 shrink-0">{item.icon}</span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">{item.label}</span>
                  <span className="block text-[11px] text-stone-500">{item.description}</span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Section Body */}
        <div className="space-y-5 md:col-span-9">
          {activeSection === 'consent' && (
            <>
              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-stone-900">
                  Default Processing Preferences
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Set your starting defaults for new recordings and summaries. You can override these anytime.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ defaultMode: 'local' })}
                    className={`rounded-lg border p-3.5 text-left transition-colors ${
                      settings.defaultMode === 'local'
                        ? 'border-teal-700 bg-teal-50/50'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                      <Cpu
                        className={`h-4 w-4 ${settings.defaultMode === 'local' ? 'text-teal-700' : 'text-stone-500'}`}
                        aria-hidden="true"
                      />
                      <span>Local AI (Private, On-Device)</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                      Keeps recordings and summaries completely on this device. Works offline with zero tokens.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ defaultMode: 'cloud' })}
                    className={`rounded-lg border p-3.5 text-left transition-colors ${
                      settings.defaultMode === 'cloud'
                        ? 'border-teal-700 bg-teal-50/50'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                      <Cloud
                        className={`h-4 w-4 ${settings.defaultMode === 'cloud' ? 'text-teal-700' : 'text-stone-500'}`}
                        aria-hidden="true"
                      />
                      <span>Cloud AI (Fast, Online)</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                      Delivers richer synthesis when connected online. Library stays saved locally on this device.
                    </p>
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 border-t border-stone-100 pt-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="settings-recording-type"
                      className="block text-xs font-medium text-stone-700"
                    >
                      Default recording type
                    </label>
                    <select
                      id="settings-recording-type"
                      value={normalizeCallType(settings.defaultCallType)}
                      onChange={(e) =>
                        onUpdateSettings({
                          defaultCallType: e.target.value as RecordingPresetId,
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
                    >
                      {RECORDING_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-summary-depth"
                      className="block text-xs font-medium text-stone-700"
                    >
                      Default summary detail
                    </label>
                    <select
                      id="settings-summary-depth"
                      value={settings.defaultSummaryDepth}
                      onChange={(e) =>
                        onUpdateSettings({ defaultSummaryDepth: e.target.value as SummaryDepth })
                      }
                      className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="concise">Brief overview</option>
                      <option value="balanced">Balanced recap</option>
                      <option value="detailed">Detailed notes</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-local-model"
                      className="block text-xs font-medium text-stone-700"
                    >
                      Default Whisper model
                    </label>
                    <select
                      id="settings-local-model"
                      value={settings.defaultLocalModelId}
                      onChange={(e) =>
                        onUpdateSettings({ defaultLocalModelId: e.target.value })
                      }
                      className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
                    >
                      {LOCAL_WHISPER_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.sizeLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-stone-900">
                  User Consent &amp; Privacy Controls
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  CallCompass asks for permission before summarizing audio so nothing runs unexpectedly.
                </p>

                <div className="mt-4 divide-y divide-stone-100">
                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3 first:pt-0">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Ask consent before Cloud AI summarization
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Shows what transcript text is sent online and requires confirmation first.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.requireCloudSummaryConsent}
                      onChange={(e) =>
                        onUpdateSettings({ requireCloudSummaryConsent: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Ask consent before Local AI summarization
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Confirms before running on-device processing and reminds you zero bytes leave your device.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.requireLocalSummaryConsent}
                      onChange={(e) =>
                        onUpdateSettings({ requireLocalSummaryConsent: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Allow Cloud AI in Ask &amp; Edit for summaries
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        When turned off, summary questions and edits always run privately on-device.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowCloudSummaryCorrection}
                      onChange={(e) =>
                        onUpdateSettings({ allowCloudSummaryCorrection: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Allow Ask Your Library (Cloud AI)
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Sends excerpts from non-private recordings to Gemini Helium or Flash Lite when you ask a question in the Ask tab.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowCloudLibraryChat}
                      onChange={(e) =>
                        onUpdateSettings({ allowCloudLibraryChat: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Allow Smart Search &amp; Related Recordings (Cloud AI)
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Sends non-private recording digests (title, tags, summary, notes, and up to 2,400 transcript characters) to compute search vectors.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowCloudSmartSearch}
                      onChange={(e) =>
                        onUpdateSettings({ allowCloudSmartSearch: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Allow Sort, Score &amp; Prioritize (Cloud AI)
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Sends transcript text or action items online for rubric scoring, folder tag suggestions, and urgency ranking.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowCloudDecisions}
                      onChange={(e) =>
                        onUpdateSettings({ allowCloudDecisions: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Allow Live Speech-to-Speech Translation (Cloud AI)
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Streams microphone audio only while an active Live interpreter session is open.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowCloudLiveTranslate}
                      onChange={(e) =>
                        onUpdateSettings({ allowCloudLiveTranslate: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Default to English translation in local Whisper mode
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Translates non-English recordings into English when using Tiny, Base, Small, or Medium models.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.translateLocalToEnglish}
                      onChange={(e) =>
                        onUpdateSettings({ translateLocalToEnglish: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
                    <div>
                      <span className="block text-xs font-semibold text-stone-900">
                        Install as an offline desktop or mobile app
                      </span>
                      <span className="mt-0.5 block text-[11px] text-stone-500">
                        Open CallCompass in its own window even when disconnected.
                      </span>
                    </div>
                    <InstallAppButton variant="button" />
                  </div>
                </div>
              </section>
            </>
          )}

          {activeSection === 'storage' && (
            <>
              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-stone-900">Local Device Storage</h2>
                <p className="mt-1 text-xs text-stone-500">
                  Used inside your browser’s offline storage on this device.
                </p>

                <div className="mt-4">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-mono text-lg font-semibold text-stone-900 tabular-nums">
                      {formatBytes(usedBytes)}
                    </span>
                    {quotaBytes > 0 && (
                      <span className="font-mono text-stone-500 tabular-nums">
                        of {formatBytes(quotaBytes)} ({quotaPct.toFixed(1)}%)
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      style={{ width: `${Math.max(usedBytes > 0 ? 1.5 : 0, quotaPct)}%` }}
                      className="h-full bg-teal-700"
                    />
                  </div>
                </div>

                <dl className="mt-4 divide-y divide-stone-100 text-xs">
                  <div className="flex justify-between py-2">
                    <dt className="text-stone-600">Saved audio recordings</dt>
                    <dd className="font-mono font-medium text-stone-900 tabular-nums">
                      {formatBytes(storage?.audioBytes || 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-stone-600">Transcripts, summaries &amp; chats</dt>
                    <dd className="font-mono font-medium text-stone-900 tabular-nums">
                      {formatBytes(storage?.transcriptAndNotesBytes || 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-stone-600">Downloaded Whisper AI models</dt>
                    <dd className="font-mono font-medium text-stone-900 tabular-nums">
                      {formatBytes(storage?.modelsBytes || 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-stone-600">Offline app shell &amp; cache</dt>
                    <dd className="font-mono font-medium text-stone-900 tabular-nums">
                      {formatBytes(storage?.appCacheBytes || 0)}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900">Online AI Tokens Used</h2>
                    <p className="mt-1 text-xs text-stone-500">
                      Local on-device processing and summaries use 0 online tokens.
                    </p>
                  </div>
                  {tokenLedger.length > 0 && confirmAction !== 'tokens' && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('tokens')}
                      className="text-xs font-medium text-stone-500 hover:text-rose-700"
                    >
                      Reset log
                    </button>
                  )}
                </div>

                {confirmAction === 'tokens' && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                    <span>Reset token usage counter?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="text-stone-700 underline"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction('Reset token usage log', onResetTokenCounter)}
                        className="font-semibold text-rose-700 underline"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid grid-cols-3 gap-3 border-y border-stone-100 py-3">
                  <div>
                    <p className="text-[11px] text-stone-500">Total tokens</p>
                    <p className="mt-0.5 font-mono text-base font-semibold text-stone-900 tabular-nums">
                      {formatNumber(totalTokens)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Input</p>
                    <p className="mt-0.5 font-mono text-base font-semibold text-stone-700 tabular-nums">
                      {formatNumber(totalInput)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Output</p>
                    <p className="mt-0.5 font-mono text-base font-semibold text-stone-700 tabular-nums">
                      {formatNumber(totalOutput)}
                    </p>
                  </div>
                </div>

                <div className="cc-scroll mt-3 max-h-52 overflow-y-auto">
                  {tokenLedger.length === 0 ? (
                    <p className="py-4 text-center text-xs text-stone-400">
                      No online AI requests logged on this device yet.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-[11px] text-stone-400">
                        <tr>
                          <th className="py-1 font-medium">Operation</th>
                          <th className="py-1 font-medium">Model</th>
                          <th className="py-1 text-right font-medium">Tokens</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {tokenLedger.slice(0, 20).map((row) => (
                          <tr key={row.id}>
                            <td className="py-1.5 pr-2 text-stone-700">
                              <span className="block max-w-[200px] truncate font-medium">
                                {row.callTitle}
                              </span>
                              <span className="text-[10px] text-stone-400">
                                {OPERATION_LABELS[row.operation] || row.operation}
                              </span>
                            </td>
                            <td className="py-1.5 pr-2 font-mono text-[11px] text-stone-500">
                              {row.model}
                            </td>
                            <td className="py-1.5 text-right font-mono text-stone-900 tabular-nums">
                              {formatNumber(row.totalTokens)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            </>
          )}

          {activeSection === 'backups' && (
            <>
              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900">
                      Export &amp; Import Local Backups
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Move recordings, transcripts, summaries, highlights, library chat history, embeddings, scores, and audio between devices as a JSON file.
                    </p>
                  </div>
                  {settings.lastBackupAt && (
                    <span className="text-[11px] text-stone-500">
                      Last backup: {formatShortDate(settings.lastBackupAt)}
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-lg bg-stone-50 p-4">
                    <h3 className="text-xs font-semibold text-stone-900">Export backup file</h3>
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-stone-700">
                      <input
                        type="checkbox"
                        checked={includeAudio}
                        onChange={(e) => setIncludeAudio(e.target.checked)}
                        className="h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                      />
                      <span>Include raw audio files</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => runAction('Export backup', () => onExportBackup(includeAudio))}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download JSON Backup</span>
                    </button>
                  </div>

                  <div className="rounded-lg bg-stone-50 p-4">
                    <h3 className="text-xs font-semibold text-stone-900">Restore from backup</h3>
                    <div className="mt-2.5 flex items-center gap-4 text-xs text-stone-700">
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'merge'}
                          onChange={() => setImportMode('merge')}
                          className="accent-teal-700"
                        />
                        <span>Merge</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                          className="accent-teal-700"
                        />
                        <span>Replace</span>
                      </label>
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Import JSON Backup</span>
                    </button>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900">
                      Offline Auto-Sync Queue ({syncQueue.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Cloud AI jobs queued offline run automatically when your connection returns.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
                      <input
                        type="checkbox"
                        checked={settings.autoSyncOnReconnect}
                        onChange={(e) =>
                          onUpdateSettings({ autoSyncOnReconnect: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                      />
                      <span>Auto-sync on reconnect</span>
                    </label>
                    {syncQueue.length > 0 && isOnline && (
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={onSyncNow}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-stone-300"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                        <span>{isSyncing ? 'Syncing…' : 'Sync now'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {syncQueue.length === 0 ? (
                  <p className="mt-3 text-xs text-stone-400">All queued jobs are up to date.</p>
                ) : (
                  <div className="mt-3 divide-y divide-stone-100">
                    {syncQueue.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-stone-900">{item.callTitle}</p>
                          <p className="text-[11px] text-stone-500">
                            {item.jobType === 'analyze_call'
                              ? 'Full recording analysis'
                              : 'Transcript edit request'}
                            {' · '}
                            <span
                              className={
                                item.status === 'failed'
                                  ? 'font-medium text-rose-700'
                                  : 'text-amber-700'
                              }
                            >
                              {item.status === 'syncing'
                                ? 'Syncing…'
                                : item.status === 'failed'
                                ? `Failed (${item.lastError || 'retry needed'})`
                                : 'Waiting for connection'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(item.id)}
                          className="text-stone-400 hover:text-rose-700"
                          aria-label="Remove queued job"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activeSection === 'cleanup' && (
            <section className="rounded-xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-stone-900">Clear Cache &amp; Local Data</h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Free disk space whenever you need. Clearing app cache keeps your saved recordings and downloaded models intact.
              </p>

              <div className="mt-4 divide-y divide-stone-100">
                <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                  <div>
                    <p className="text-xs font-semibold text-stone-900">Clear app shell cache</p>
                    <p className="text-[11px] text-stone-500">
                      Removes cached JS/CSS assets (re-cached automatically next time online).
                    </p>
                  </div>
                  {confirmAction === 'app-cache' ? (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="text-stone-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction('Clear app cache', onClearAppCache)}
                        className="rounded-lg bg-stone-900 px-3 py-1.5 font-semibold text-white"
                      >
                        Confirm clear
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('app-cache')}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                    >
                      Clear cache
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-xs font-semibold text-stone-900">
                      Delete downloaded AI models
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Frees space used by cached Whisper transcription and Qwen2.5 summary models. Saved recordings stay intact.
                    </p>
                  </div>
                  {confirmAction === 'models' ? (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="text-stone-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction('Delete downloaded AI models', onClearModels)}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white"
                      >
                        Confirm delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('models')}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50"
                    >
                      Remove models
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
                  <div>
                    <p className="text-xs font-semibold text-rose-800">
                      Delete all local recordings &amp; audio
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Permanently erases all recordings, transcripts, summaries, embeddings, decision scores, task priorities, library chat history, and sync queue entries on this device.
                    </p>
                  </div>
                  {confirmAction === 'all-data' ? (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="text-stone-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction('Delete all local data', onClearAllData)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                      >
                        Erase everything
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('all-data')}
                      className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete all recordings
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
