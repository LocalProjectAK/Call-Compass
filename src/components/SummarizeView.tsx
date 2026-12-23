import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Cpu,
  FileText,
  Loader2,
  Pencil,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import type {
  AppSettings,
  CallRecord,
  ProcessingMode,
  SummaryDepth,
  SummaryProposedEdit,
} from '../types';
import { formatShortDate, formatTime } from '../utils/format';
import {
  copyTextToClipboard,
  formatActionItemsForCopy,
  formatSummaryForCopy,
  getActionItemKey,
} from '../utils/organization';
import { getPresetMeta } from '../utils/recordingPresets';
import { AskAndEditAssistant } from './AskAndEditAssistant';

interface SummarizeViewProps {
  calls: CallRecord[];
  activeCall: CallRecord | null;
  settings: AppSettings;
  isOnline: boolean;
  isSummarizing: boolean;
  isChatSubmitting: boolean;
  hasLocalSummaryModel: boolean;
  activeLocalSummaryModelName: string | null;
  localSummaryStatus: string | null;
  onSelectCall: (callId: string) => void;
  onOpenUpload: () => void;
  onRequestSummarize: (mode: ProcessingMode, depth: SummaryDepth) => void;
  onSendSummaryQuestion: (question: string, mode: ProcessingMode) => void;
  onApplySummaryEdits: (messageId: string, edits: SummaryProposedEdit[]) => void;
  onUpdateSummaryText: (field: 'headline' | 'tldr', value: string) => void;
  onToggleActionItem: (itemText: string) => void;
  onUndoSummary: () => void;
  onJumpToCallMoment: (callId: string, timestampSec: number) => void;
  onGoToSettings: () => void;
  onGoToLocalModels: () => void;
  onCopied?: (label: string) => void;
}

export const SummarizeView: React.FC<SummarizeViewProps> = ({
  calls,
  activeCall,
  settings,
  isOnline,
  isSummarizing,
  isChatSubmitting,
  hasLocalSummaryModel,
  activeLocalSummaryModelName,
  localSummaryStatus,
  onSelectCall,
  onOpenUpload,
  onRequestSummarize,
  onSendSummaryQuestion,
  onApplySummaryEdits,
  onUpdateSummaryText,
  onToggleActionItem,
  onUndoSummary,
  onJumpToCallMoment,
  onGoToSettings,
  onGoToLocalModels,
  onCopied,
}) => {
  const [selectedMode, setSelectedMode] = useState<ProcessingMode>(settings.defaultMode);
  const [depth, setDepth] = useState<SummaryDepth>(settings.defaultSummaryDepth);
  const [editingField, setEditingField] = useState<null | 'headline' | 'tldr'>(null);
  const [editDraft, setEditDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState<null | 'summary' | 'actions'>(null);

  const readyCalls = useMemo(
    () => calls.filter((c) => c.status === 'ready' && c.segments.length > 0),
    [calls]
  );

  const effectiveChatMode: ProcessingMode =
    selectedMode === 'cloud' && isOnline && settings.allowCloudSummaryCorrection
      ? 'cloud'
      : 'local';

  const summary = activeCall?.audioSummary;
  const canUndo = (activeCall?.summaryUndoStack?.length || 0) > 0;

  useEffect(() => {
    if (summary?.source) {
      setSelectedMode(summary.source);
    }
  }, [activeCall?.id, summary?.source]);

  const consentRequired =
    selectedMode === 'cloud'
      ? settings.requireCloudSummaryConsent
      : settings.requireLocalSummaryConsent;

  const startInlineEdit = (field: 'headline' | 'tldr') => {
    if (!summary) return;
    setEditingField(field);
    setEditDraft(summary[field]);
  };

  const saveInlineEdit = () => {
    if (!editingField || !editDraft.trim()) return;
    onUpdateSummaryText(editingField, editDraft.trim());
    setEditingField(null);
    setEditDraft('');
  };

  const completedMap = activeCall?.completedActionItems || {};
  const completedCount = summary
    ? summary.actionItems.filter((item) => Boolean(completedMap[getActionItemKey(item)])).length
    : 0;

  const handleCopy = async (kind: 'summary' | 'actions') => {
    if (!activeCall || !summary) return;
    const text =
      kind === 'summary'
        ? formatSummaryForCopy(activeCall.title, summary, completedMap)
        : formatActionItemsForCopy(summary.actionItems, completedMap);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(kind);
      onCopied?.(kind === 'summary' ? 'Copied summary to clipboard.' : 'Copied action items to clipboard.');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === kind ? null : prev));
      }, 1800);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 lg:p-7">
      {/* Clean Page Header (no duplicate upload button — New Recording lives in top bar) */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-stone-900">
          Summarize &amp; Review
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Turn any recording into a clear summary with either private Local AI or online Cloud AI after your consent, then question or correct any line.
        </p>
      </div>

      {/* Controls Bar */}
      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label
              htmlFor="summary-call-select"
              className="block text-xs font-medium text-stone-700"
            >
              Recording
            </label>
            <select
              id="summary-call-select"
              value={activeCall?.id || ''}
              onChange={(e) => onSelectCall(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
            >
              {readyCalls.length === 0 && (
                <option value="">No transcribed recordings yet</option>
              )}
              {readyCalls.map((c) => {
                const preset = getPresetMeta(c.callType);
                return (
                  <option key={c.id} value={c.id}>
                    {c.title} · {preset.shortLabel} ({formatTime(c.durationSec)})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="lg:col-span-3">
            <span className="block text-xs font-medium text-stone-700">AI engine</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-stone-200 bg-stone-50 p-1">
              <button
                type="button"
                onClick={() => setSelectedMode('local')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedMode === 'local'
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Local AI</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('cloud')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedMode === 'cloud'
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cloud AI</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="summary-depth-select"
              className="block text-xs font-medium text-stone-700"
            >
              Detail level
            </label>
            <select
              id="summary-depth-select"
              value={depth}
              onChange={(e) => setDepth(e.target.value as SummaryDepth)}
              className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="concise">Brief</option>
              <option value="balanced">Balanced</option>
              <option value="detailed">Detailed</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            {selectedMode === 'local' && !hasLocalSummaryModel ? (
              <button
                type="button"
                onClick={onGoToLocalModels}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition-colors hover:border-teal-600 hover:text-teal-800"
              >
                <Cpu className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                <span>Download Local Model</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!activeCall || activeCall.segments.length === 0 || isSummarizing || (selectedMode === 'cloud' && !isOnline)}
                onClick={() => onRequestSummarize(selectedMode, depth)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
              >
                {isSummarizing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Summarizing…</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{summary ? 'Regenerate Summary' : 'Summarize Recording'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-[11px] text-stone-500">
          <span>
            {selectedMode === 'local' && !hasLocalSummaryModel ? (
              <>
                No on-device summary model is downloaded yet.{' '}
                <button
                  type="button"
                  onClick={onGoToLocalModels}
                  className="font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950"
                >
                  Open Local AI
                </button>{' '}
                to download a Qwen2.5 tier, or switch to Cloud AI while online.
              </>
            ) : (
              <>
                {consentRequired
                  ? `Consent prompt is on for ${selectedMode === 'cloud' ? 'Cloud AI' : 'Local AI'} — you confirm before anything runs.`
                  : `Auto-run consent is enabled for ${selectedMode === 'cloud' ? 'Cloud AI' : 'Local AI'} in Settings.`}
                {selectedMode === 'local' && activeLocalSummaryModelName && ` Active model: ${activeLocalSummaryModelName}.`}
                {selectedMode === 'cloud' && !isOnline && ' (Offline: download a local model to summarize now.)'}
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onGoToSettings}
            className="font-medium text-teal-700 hover:underline whitespace-nowrap"
          >
            Consent settings
          </button>
        </div>

        {isSummarizing && localSummaryStatus && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-teal-700" aria-hidden="true" />
            <span>{localSummaryStatus}</span>
          </div>
        )}
      </section>

      {/* Main Split Workspace */}
      {!activeCall || activeCall.segments.length === 0 ? (
        <section className="rounded-xl border border-stone-200 bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-stone-900">
            No transcribed recording selected
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-stone-600">
            Add an audio recording first so CallCompass can transcribe it locally or online, then generate an editable summary here.
          </p>
          <button
            type="button"
            onClick={onOpenUpload}
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
          >
            Add a Recording
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Structured Summary */}
          <div className="space-y-5 xl:col-span-7">
            {!summary ? (
              selectedMode === 'local' && !hasLocalSummaryModel ? (
                <section className="rounded-xl border border-amber-200 bg-white p-8 text-center">
                  <Cpu className="mx-auto h-8 w-8 text-amber-700" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-stone-900">
                    Local AI summary model required
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-stone-600">
                    CallCompass uses a real in-browser AI model (<strong>Qwen2.5 Instruct</strong>) for private offline summaries—never keyword shortcuts. Download a tier once (~400 MB to ~1.95 GB) into your browser cache, or use Cloud AI while online.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={onGoToLocalModels}
                      className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                    >
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download a Local Model</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSummarizing || !isOnline}
                      onClick={() => {
                        setSelectedMode('cloud');
                        onRequestSummarize('cloud', depth);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Cloud className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      <span>Use Cloud AI Instead</span>
                    </button>
                  </div>
                </section>
              ) : (
                <section className="rounded-xl border border-stone-200 bg-white p-8 text-center">
                  <ShieldCheck className="mx-auto h-8 w-8 text-teal-700" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-stone-900">
                    Ready to summarize “{activeCall.title}”
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-stone-600">
                    Choose <strong>Local AI</strong> to run {activeLocalSummaryModelName || 'Qwen2.5'} privately on this device, or <strong>Cloud AI</strong> for deeper synthesis online. Nothing runs until you give consent.
                  </p>
                  {activeCall.focusNote && (
                    <p className="mt-2 text-xs text-stone-500">
                      Focus note: <span className="text-stone-700">{activeCall.focusNote}</span>
                    </p>
                  )}
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    {hasLocalSummaryModel ? (
                      <button
                        type="button"
                        disabled={isSummarizing}
                        onClick={() => onRequestSummarize('local', depth)}
                        className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
                      >
                        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Summarize Locally</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onGoToLocalModels}
                        className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                      >
                        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download Local Model</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSummarizing || !isOnline}
                      onClick={() => onRequestSummarize('cloud', depth)}
                      className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Cloud className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      <span>Summarize with Cloud AI</span>
                    </button>
                  </div>
                </section>
              )
            ) : (
              <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
                {/* Provenance bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                    <span className="font-semibold text-teal-800">
                      {summary.source === 'local' ? summary.modelLabel || 'Local On-Device AI' : 'Cloud AI'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{summary.depth === 'concise' ? 'Brief' : summary.depth}</span>
                    {summary.outputLanguage && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{summary.outputLanguage}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>Consented {formatShortDate(summary.consentGrantedAt)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('summary')}
                      className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                    >
                      {copiedKey === 'summary' ? (
                        <>
                          <Check className="h-3 w-3 text-teal-700" aria-hidden="true" />
                          <span className="text-teal-800">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>Copy summary</span>
                        </>
                      )}
                    </button>

                    {canUndo && (
                      <button
                        type="button"
                        onClick={onUndoSummary}
                        className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                      >
                        <Undo2 className="h-3 w-3" aria-hidden="true" />
                        <span>Undo edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Headline */}
                <div className="mt-4">
                  {editingField === 'headline' ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        aria-label="Edit summary headline"
                        className="w-full rounded-lg border border-teal-600 px-3 py-2 text-base font-semibold text-stone-900 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={saveInlineEdit}
                          className="rounded-md bg-teal-700 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingField(null)}
                          className="rounded-md border border-stone-200 px-3 py-1 text-xs text-stone-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="group flex items-start justify-between gap-3">
                      <h2 className="text-lg font-semibold tracking-tight text-stone-900">
                        {summary.headline}
                      </h2>
                      <button
                        type="button"
                        onClick={() => startInlineEdit('headline')}
                        className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                        aria-label="Edit summary headline"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* TL;DR */}
                <div className="mt-3 rounded-lg bg-stone-50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-700">Overview</span>
                    {editingField !== 'tldr' && (
                      <button
                        type="button"
                        onClick={() => startInlineEdit('tldr')}
                        className="text-[11px] font-medium text-teal-700 hover:underline"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                  {editingField === 'tldr' ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={4}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        aria-label="Edit overview summary"
                        className="w-full rounded-lg border border-teal-600 bg-white px-3 py-2 text-xs leading-relaxed text-stone-900 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={saveInlineEdit}
                          className="rounded-md bg-teal-700 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingField(null)}
                          className="rounded-md border border-stone-200 bg-white px-3 py-1 text-xs text-stone-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-sm leading-relaxed text-stone-800">{summary.tldr}</p>
                  )}
                </div>

                {/* Numbered sections */}
                <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold text-stone-900">
                      Key Takeaways ({summary.keyPoints.length})
                    </h3>
                    {summary.keyPoints.length === 0 ? (
                      <p className="mt-2 text-xs text-stone-400">None listed yet.</p>
                    ) : (
                      <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-stone-700">
                        {summary.keyPoints.map((pt, i) => (
                          <li key={`kp-${i}`}>{pt}</li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-stone-900">
                        Action Items ({completedCount}/{summary.actionItems.length})
                      </h3>
                      {summary.actionItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopy('actions')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                        >
                          {copiedKey === 'actions' ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy list</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    {summary.actionItems.length === 0 ? (
                      <p className="mt-2 text-xs text-stone-400">No concrete action items detected.</p>
                    ) : (
                      <ul className="mt-2 space-y-2 text-xs leading-relaxed text-stone-700">
                        {summary.actionItems.map((item, i) => {
                          const key = getActionItemKey(item);
                          const checked = Boolean(completedMap[key]);
                          return (
                            <li key={`act-${i}`}>
                              <label className="flex cursor-pointer items-start gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleActionItem(item)}
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-stone-300 accent-teal-700"
                                />
                                <span
                                  className={
                                    checked
                                      ? 'text-stone-400 line-through'
                                      : 'text-stone-700'
                                  }
                                >
                                  {item}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-stone-900">
                      Decisions ({summary.decisions.length})
                    </h3>
                    {summary.decisions.length === 0 ? (
                      <p className="mt-2 text-xs text-stone-400">No explicit decisions detected.</p>
                    ) : (
                      <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-stone-700">
                        {summary.decisions.map((item, i) => (
                          <li key={`dec-${i}`}>{item}</li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-stone-900">
                      Open Questions ({summary.openQuestions.length})
                    </h3>
                    {summary.openQuestions.length === 0 ? (
                      <p className="mt-2 text-xs text-stone-400">No open questions detected.</p>
                    ) : (
                      <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-stone-700">
                        {summary.openQuestions.map((item, i) => (
                          <li key={`q-${i}`}>{item}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                {/* Timestamped highlights */}
                {summary.highlights.length > 0 && (
                  <div className="mt-6 border-t border-stone-100 pt-4">
                    <h3 className="text-xs font-semibold text-stone-900">
                      Referenced Moments
                    </h3>
                    <div className="mt-2.5 divide-y divide-stone-100">
                      {summary.highlights.map((hl) => (
                        <div key={hl.id} className="flex items-start gap-3 py-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => onJumpToCallMoment(activeCall.id, hl.timestampSec)}
                            className="mt-0.5 shrink-0 font-mono text-[11px] font-medium text-teal-700 hover:underline tabular-nums"
                          >
                            {formatTime(hl.timestampSec)}
                          </button>
                          <div className="min-w-0">
                            <p className="font-medium text-stone-900">{hl.label}</p>
                            <p className="mt-0.5 text-stone-600">“{hl.quote}”</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right: Unified Ask & Edit Assistant scoped to Summary */}
          <AskAndEditAssistant
            scope="summary"
            variant="embedded"
            call={activeCall}
            isOnline={isOnline}
            effectiveMode={effectiveChatMode}
            isSubmitting={isChatSubmitting}
            onSendSummaryQuestion={onSendSummaryQuestion}
            onApplySummaryEdits={onApplySummaryEdits}
            onJumpToMoment={onJumpToCallMoment}
            onUndoSummary={onUndoSummary}
          />
        </div>
      )}
    </div>
  );
};
