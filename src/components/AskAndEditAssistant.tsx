import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  CloudOff,
  Loader2,
  MessageSquare,
  Send,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CallRecord,
  ProcessingMode,
  ProposedSegmentEdit,
  SummaryEditableField,
  SummaryProposedEdit,
} from '../types';
import { formatTime } from '../utils/format';
import { getAssistantQuickPrompts } from '../utils/recordingPresets';

const SUMMARY_FIELD_LABELS: Record<SummaryEditableField, string> = {
  headline: 'Headline',
  tldr: 'TL;DR',
  keyPoints: 'Key takeaway',
  decisions: 'Decision',
  actionItems: 'Action item',
  openQuestions: 'Open question',
};

interface TranscriptScopeProps {
  scope: 'transcript';
  variant: 'drawer';
  call: CallRecord;
  isOpen: boolean;
  isOnline: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSendTranscriptMessage: (instruction: string, forceQueue?: boolean) => void;
  onApplyTranscriptEdits: (messageId: string, edits: ProposedSegmentEdit[]) => void;
  onUndoTranscript: () => void;
}

interface SummaryScopeProps {
  scope: 'summary';
  variant: 'embedded';
  call: CallRecord;
  isOnline: boolean;
  effectiveMode: ProcessingMode;
  isSubmitting: boolean;
  onSendSummaryQuestion: (question: string, mode: ProcessingMode) => void;
  onApplySummaryEdits: (messageId: string, edits: SummaryProposedEdit[]) => void;
  onJumpToMoment: (callId: string, timestampSec: number) => void;
  onUndoSummary: () => void;
}

export type AskAndEditAssistantProps = TranscriptScopeProps | SummaryScopeProps;

export const AskAndEditAssistant: React.FC<AskAndEditAssistantProps> = (props) => {
  const { scope, call, isOnline, isSubmitting } = props;
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const isDrawer = props.variant === 'drawer';
  const isVisible = isDrawer ? props.isOpen : true;
  const hasSampleNames = Boolean(call.isSample && call.id === 'sample-northstar-discovery');
  const quickPrompts = getAssistantQuickPrompts(scope, call.callType, hasSampleNames);

  const transcriptHistory = call.chatHistory || [];
  const summaryHistory = call.summaryChatHistory || [];
  const messageCount = scope === 'transcript' ? transcriptHistory.length : summaryHistory.length;

  useEffect(() => {
    if (isVisible && messageCount > 0) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messageCount, isVisible, isSubmitting]);

  if (isDrawer && !props.isOpen) return null;

  const speakerMap = new Map(call.speakers.map((s) => [s.id, s.label]));
  const summaryReady = Boolean(call.audioSummary);
  const canUndo =
    scope === 'transcript'
      ? (call.undoStack?.length || 0) > 0
      : (call.summaryUndoStack?.length || 0) > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSubmitting) return;
    if (props.scope === 'transcript') {
      props.onSendTranscriptMessage(trimmed);
    } else {
      if (!summaryReady) return;
      props.onSendSummaryQuestion(trimmed, props.effectiveMode);
    }
    setInput('');
  };

  const panelBody = (
    <>
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-stone-900 whitespace-nowrap">
              Ask &amp; Edit
            </h2>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span className="truncate text-xs font-medium text-teal-800">
              {scope === 'transcript' ? 'Transcript' : 'Summary'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-stone-500">
            {scope === 'transcript'
              ? isOnline
                ? 'Fix wording, names, or speaker labels with diff preview.'
                : 'Offline · Instant word or speaker fixes, or queue for later.'
              : props.effectiveMode === 'cloud'
              ? 'Cloud AI · Verify claims or request edits with diff preview.'
              : 'Local AI · Private grounded checks & instant diff previews.'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canUndo && (
            <button
              type="button"
              onClick={props.scope === 'transcript' ? props.onUndoTranscript : props.onUndoSummary}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition-colors hover:bg-stone-50"
              title="Undo last edit"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              <span>Undo</span>
            </button>
          )}
          {isDrawer && (
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-lg p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
              aria-label="Close Ask and Edit panel"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="cc-scroll flex-1 space-y-3.5 overflow-y-auto p-4 min-h-[240px]">
        {scope === 'summary' && !summaryReady ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-xs leading-relaxed text-stone-600">
            Generate a summary first. Once ready, you can ask questions to verify what was actually said or tell the assistant what to update in any section.
          </div>
        ) : messageCount === 0 ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs leading-relaxed text-stone-600">
            {scope === 'transcript'
              ? 'Tell me which timestamp, word, or speaker looks wrong. You will preview every change before it updates.'
              : 'Spot something missing or inaccurate? Ask a question to check the transcript, or request a change to preview and apply.'}
          </div>
        ) : null}

        {props.scope === 'transcript'
          ? transcriptHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-stone-800 text-white'
                      : 'border border-stone-200 bg-stone-50 text-stone-800'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.queued && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-800">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Queued to sync automatically when back online.</span>
                    </p>
                  )}
                </div>

                {msg.proposedEdits && msg.proposedEdits.length > 0 && (
                  <div className="mt-2 w-full rounded-xl border border-teal-200 bg-teal-50/40 p-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-teal-950">
                      <span>
                        Preview ({msg.proposedEdits.length} change
                        {msg.proposedEdits.length === 1 ? '' : 's'})
                      </span>
                      {msg.source === 'local' && (
                        <span className="font-normal text-stone-500">Matched locally</span>
                      )}
                    </div>

                    <div className="mt-2 space-y-2">
                      {msg.proposedEdits.map((edit, idx) => {
                        const oldSp = speakerMap.get(edit.oldSpeakerId) || edit.oldSpeakerId;
                        const newSp = speakerMap.get(edit.newSpeakerId) || edit.newSpeakerId;
                        const speakerChanged = edit.oldSpeakerId !== edit.newSpeakerId;

                        return (
                          <div
                            key={`${msg.id}-edit-${idx}`}
                            className="rounded-lg border border-stone-200 bg-white p-2.5 text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-2 text-stone-500">
                              <span className="font-mono font-medium text-teal-700 tabular-nums">
                                {formatTime(edit.startSec)}–{formatTime(edit.endSec)}
                              </span>
                              <span className="truncate">{edit.reason}</span>
                            </div>

                            {speakerChanged && (
                              <p className="mt-1.5 text-stone-700">
                                Speaker:{' '}
                                <span className="line-through text-rose-700">{oldSp}</span>
                                {' → '}
                                <span className="font-semibold text-emerald-800">{newSp}</span>
                              </p>
                            )}

                            {edit.oldText !== edit.newText && (
                              <div className="mt-1.5 space-y-1">
                                <p className="rounded bg-rose-50 px-2 py-1 text-rose-900 line-through decoration-rose-400">
                                  {edit.oldText}
                                </p>
                                <p className="rounded bg-emerald-50 px-2 py-1 text-emerald-950">
                                  {edit.newText}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center justify-end">
                      {msg.applied ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Applied</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => props.onApplyTranscriptEdits(msg.id, msg.proposedEdits!)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Apply change{msg.proposedEdits.length === 1 ? '' : 's'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <span className="mt-1 px-1 text-[10px] text-stone-400">
                  {msg.source === 'local'
                    ? 'Local · '
                    : msg.source === 'cloud'
                    ? 'Cloud AI · '
                    : ''}
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))
          : summaryReady &&
            summaryHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-stone-800 text-white'
                      : 'border border-stone-200 bg-stone-50 text-stone-800'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-stone-500">Jump to:</span>
                      {msg.citations.map((sec, idx) => (
                        <button
                          key={`${msg.id}-cit-${idx}`}
                          type="button"
                          onClick={() => props.onJumpToMoment(call.id, sec)}
                          className="font-mono font-medium text-teal-700 hover:underline tabular-nums"
                        >
                          {formatTime(sec)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.proposedEdits && msg.proposedEdits.length > 0 && (
                  <div className="mt-2 w-full rounded-xl border border-teal-200 bg-teal-50/40 p-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-teal-950">
                      <span>Suggested correction ({msg.proposedEdits.length})</span>
                      <span className="font-normal text-stone-500">
                        {msg.source === 'cloud' ? 'Cloud AI' : 'Local'}
                      </span>
                    </div>

                    <div className="mt-2 space-y-2">
                      {msg.proposedEdits.map((edit, idx) => (
                        <div
                          key={`${msg.id}-ed-${idx}`}
                          className="rounded-lg border border-stone-200 bg-white p-2.5 text-[11px]"
                        >
                          <p className="font-medium text-stone-600">
                            {SUMMARY_FIELD_LABELS[edit.field]}
                            {typeof edit.index === 'number' ? ` #${edit.index + 1}` : ''} ·{' '}
                            {edit.reason}
                          </p>
                          {edit.oldValue && (
                            <p className="mt-1.5 rounded bg-rose-50 px-2 py-1 text-rose-900 line-through decoration-rose-400">
                              {edit.oldValue}
                            </p>
                          )}
                          {edit.newValue && (
                            <p className="mt-1 rounded bg-emerald-50 px-2 py-1 text-emerald-950">
                              {edit.newValue}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="mt-2.5 flex justify-end">
                      {msg.applied ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Applied</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => props.onApplySummaryEdits(msg.id, msg.proposedEdits!)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Apply correction</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <span className="mt-1 px-1 text-[10px] text-stone-400">
                  {msg.source === 'local'
                    ? 'Local · '
                    : msg.source === 'cloud'
                    ? 'Cloud AI · '
                    : ''}
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}

        {isSubmitting && (
          <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
            <span>
              {scope === 'transcript'
                ? 'Finding exact lines and building preview…'
                : 'Checking summary against the recording…'}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick prompts & composer */}
      {(scope === 'transcript' || summaryReady) && (
        <>
          <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-2">
            <p className="text-[11px] text-stone-500">Try asking</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setInput(prompt)}
                  className="rounded-md border border-stone-200 bg-white px-2 py-1 text-left text-[11px] text-stone-600 transition-colors hover:border-teal-600 hover:text-teal-800"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="border-t border-stone-200 p-3">
            {scope === 'transcript' && !isOnline && (
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-amber-800">
                <span className="inline-flex items-center gap-1">
                  <CloudOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Offline mode active</span>
                </span>
                {input.trim() && props.scope === 'transcript' && (
                  <button
                    type="button"
                    onClick={() => {
                      props.onSendTranscriptMessage(input.trim(), true);
                      setInput('');
                    }}
                    className="font-semibold underline underline-offset-2 hover:text-amber-950"
                  >
                    Queue for Cloud AI
                  </button>
                )}
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder={
                  scope === 'transcript'
                    ? 'e.g. At 01:38 fix a word or swap the speaker…'
                    : 'Ask about the summary or describe a correction…'
                }
                aria-label={
                  scope === 'transcript'
                    ? 'Ask or edit transcript'
                    : 'Ask or edit summary'
                }
                rows={2}
                className="flex-1 resize-none rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || isSubmitting}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </>
      )}
    </>
  );

  if (isDrawer) {
    return (
      <div
        className="fixed inset-0 z-40 flex justify-end bg-stone-900/25 lg:pointer-events-none lg:bg-transparent"
        onClick={props.onClose}
      >
        <aside
          className="pointer-events-auto flex h-full w-full max-w-md flex-col border-l border-stone-200 bg-white shadow-xl"
          onClick={(e) => e.stopPropagation()}
          aria-label="Ask and Edit transcript assistant"
        >
          {panelBody}
        </aside>
      </div>
    );
  }

  return (
    <aside
      className="flex flex-col rounded-xl border border-stone-200 bg-white xl:sticky xl:top-4 xl:col-span-5 xl:h-[calc(100vh-140px)] xl:min-h-[460px] xl:max-h-[600px]"
      aria-label="Ask and Edit summary assistant"
    >
      {panelBody}
    </aside>
  );
};
