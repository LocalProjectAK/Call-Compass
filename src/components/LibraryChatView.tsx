import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CloudOff,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Tag,
} from 'lucide-react';
import type {
  CallRecord,
  LibraryChatMessage,
  LibraryChatModelId,
  LibraryChatRolePreset,
} from '../types';
import {
  LIBRARY_CHAT_ROLES,
  buildLibraryContext,
  extractLibraryCitations,
  parseLibraryAnswerParts,
} from '../utils/aiFeatures';
import { formatTime, uid } from '../utils/format';
import { getAllTags, normalizeTag } from '../utils/organization';
import {
  LIBRARY_CHAT_PREFS_KEY,
  clearLibraryChatStorage,
  loadLibraryChatHistory,
  saveLibraryChatHistory,
} from '../utils/storage';

interface LibraryChatViewProps {
  calls: CallRecord[];
  isOnline: boolean;
  allowedByPrivacy: boolean;
  onOpenSettings: () => void;
  onJumpToCall: (callId: string, timestampSec?: number) => void;
  onLogTokens: (record: {
    callId: string;
    callTitle: string;
    operation: 'library_chat';
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    model: string;
  }) => Promise<void>;
}

const STARTER_PROMPTS: Record<LibraryChatRolePreset, string[]> = {
  research: [
    'Compare the main decisions across all my recordings.',
    'What key numbers, dates, or schedules were mentioned?',
    'Summarize common themes across my Work and Research notes.',
  ],
  study: [
    'Create a 5-question review quiz from my study recordings.',
    'Explain the main concepts from my latest study session simply.',
    'List terms and key facts I should memorize before my next review.',
  ],
  planner: [
    'List every follow-up task and deadline mentioned across my recordings.',
    'Which items need attention first this week?',
    'Draft a short recap checklist I can share with others.',
  ],
};

interface SavedChatPrefs {
  persona: LibraryChatRolePreset;
  model: LibraryChatModelId;
  scopeTag: string;
}

function loadChatPrefs(): SavedChatPrefs {
  try {
    const raw = localStorage.getItem(LIBRARY_CHAT_PREFS_KEY);
    if (!raw) return { persona: 'research', model: 'gemini-helium', scopeTag: 'all' };
    const parsed = JSON.parse(raw) as Partial<SavedChatPrefs>;
    const persona: LibraryChatRolePreset =
      parsed.persona === 'study' || parsed.persona === 'planner' ? parsed.persona : 'research';
    const model: LibraryChatModelId =
      parsed.model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-helium';
    const scopeTag = typeof parsed.scopeTag === 'string' && parsed.scopeTag.trim() ? parsed.scopeTag : 'all';
    return { persona, model, scopeTag };
  } catch {
    return { persona: 'research', model: 'gemini-helium', scopeTag: 'all' };
  }
}

export const LibraryChatView: React.FC<LibraryChatViewProps> = ({
  calls,
  isOnline,
  allowedByPrivacy,
  onOpenSettings,
  onJumpToCall,
  onLogTokens,
}) => {
  const initialPrefs = useMemo(() => loadChatPrefs(), []);
  const [messages, setMessages] = useState<LibraryChatMessage[]>(loadLibraryChatHistory);
  const [persona, setPersona] = useState<LibraryChatRolePreset>(initialPrefs.persona);
  const [model, setModel] = useState<LibraryChatModelId>(initialPrefs.model);
  const [scopeTag, setScopeTag] = useState<string>(initialPrefs.scopeTag);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    failedPrompt?: string;
    suggestFast?: boolean;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const allTags = useMemo(() => getAllTags(calls), [calls]);
  const readyCalls = useMemo(() => calls.filter((c) => c.status === 'ready'), [calls]);
  const eligibleCalls = useMemo(
    () => readyCalls.filter((c) => !c.excludeFromLibraryAi),
    [readyCalls]
  );
  const privateCount = readyCalls.length - eligibleCalls.length;

  const scopedCalls = useMemo(() => {
    if (scopeTag === 'all') return eligibleCalls;
    const target = scopeTag.toLowerCase();
    return eligibleCalls.filter((c) =>
      (c.tags || []).some((t) => normalizeTag(t).toLowerCase() === target)
    );
  }, [eligibleCalls, scopeTag]);

  useEffect(() => {
    saveLibraryChatHistory(messages);
  }, [messages]);

  useEffect(() => {
    try {
      const prefs: SavedChatPrefs = { persona, model, scopeTag };
      localStorage.setItem(LIBRARY_CHAT_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore quota errors
    }
  }, [persona, model, scopeTag]);

  useEffect(() => {
    if (scopeTag !== 'all' && !allTags.some((t) => t.toLowerCase() === scopeTag.toLowerCase())) {
      setScopeTag('all');
    }
  }, [allTags, scopeTag]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  const handleSend = async (rawPrompt?: string, modelOverride?: LibraryChatModelId) => {
    const question = (rawPrompt ?? draft).trim();
    const activeModel = modelOverride ?? model;
    if (!question || isSending) return;
    setErrorState(null);

    if (!allowedByPrivacy) {
      setErrorState({
        message: 'Ask Your Library is turned off in Settings > AI & Consent.',
      });
      return;
    }

    if (!isOnline) {
      setErrorState({
        message: 'You are offline. Reconnect to chat across your recordings library.',
        failedPrompt: question,
      });
      return;
    }

    if (scopedCalls.length === 0) {
      setErrorState({
        message:
          privateCount > 0 && scopeTag === 'all'
            ? 'All ready recordings are currently marked Private.'
            : 'No non-private ready recordings match the selected folder scope.',
      });
      return;
    }

    if (modelOverride) {
      setModel(modelOverride);
    }

    const userMsg: LibraryChatMessage = {
      id: uid('lchat'),
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
      persona,
      model: activeModel,
    };

    const priorHistory = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!rawPrompt) setDraft('');
    setIsSending(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    try {
      const libraryContext = buildLibraryContext(scopedCalls, 14000);
      const res = await fetch('/api/library-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question,
          persona,
          model: activeModel,
          libraryContext,
          history: priorHistory,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = String(data?.error || 'Could not get a response from the assistant.');
        const busy =
          res.status === 503 ||
          Boolean(data?.retryable) ||
          /503|busy|high demand|overloaded|timeout/i.test(msg);
        const err = new Error(msg) as Error & { suggestFast?: boolean };
        err.suggestFast = busy && activeModel !== 'gemini-3.5-flash-lite';
        throw err;
      }

      const replyText = String(data.reply || '').trim();
      const citations = extractLibraryCitations(replyText, scopedCalls);

      if (data.tokenRecord) {
        await onLogTokens({
          callId: 'library',
          callTitle: 'Ask Your Library',
          operation: 'library_chat',
          inputTokens: Number(data.tokenRecord.inputTokens || 0),
          outputTokens: Number(data.tokenRecord.outputTokens || 0),
          totalTokens: Number(data.tokenRecord.totalTokens || 0),
          model: String(data.tokenRecord.model || activeModel),
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: uid('lchat'),
          role: 'assistant',
          content: replyText,
          timestamp: new Date().toISOString(),
          model: (data.model || activeModel) as LibraryChatModelId,
          persona,
          citations,
        },
      ]);
    } catch (err) {
      // Remove the failed user prompt so it does not pollute chat history or localStorage
      setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
      if (!rawPrompt) setDraft(question);
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const message = isAbort
        ? 'The request timed out. Please retry or switch to Fast mode.'
        : err instanceof Error
        ? err.message
        : 'Something went wrong.';
      const suggestFast =
        activeModel !== 'gemini-3.5-flash-lite' &&
        (isAbort || Boolean((err as { suggestFast?: boolean })?.suggestFast));
      setErrorState({
        message,
        failedPrompt: question,
        suggestFast,
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsSending(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setErrorState(null);
    clearLibraryChatStorage();
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col px-5 py-6 lg:px-7">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-stone-900">
            Ask Your Library
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Multi-turn chat grounded across your saved recordings, summaries, and pinned notes.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New chat</span>
          </button>
        )}
      </div>

      {/* Controls: Role Preset, Model Speed, Folder Scope */}
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white p-3">
        <div
          role="group"
          aria-label="Assistant role"
          className="flex items-center gap-1 rounded-lg bg-stone-100 p-1 text-xs"
        >
          {(Object.keys(LIBRARY_CHAT_ROLES) as LibraryChatRolePreset[]).map((key) => {
            const role = LIBRARY_CHAT_ROLES[key];
            const active = persona === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setPersona(key)}
                title={role.description}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {role.shortLabel}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Response speed"
          className="flex items-center gap-1 rounded-lg bg-stone-100 p-1 text-xs"
        >
          <button
            type="button"
            onClick={() => setModel('gemini-helium')}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
              model === 'gemini-helium'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Balanced
          </button>
          <button
            type="button"
            onClick={() => setModel('gemini-3.5-flash-lite')}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
              model === 'gemini-3.5-flash-lite'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Fast
          </button>
        </div>

        <div className="ml-auto flex items-center gap-2 text-xs text-stone-600">
          <Tag className="h-3.5 w-3.5 text-stone-400 shrink-0" aria-hidden="true" />
          <select
            value={scopeTag}
            onChange={(e) => setScopeTag(e.target.value)}
            aria-label="Limit chat scope to folder"
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">
              All eligible ({eligibleCalls.length})
            </option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Privacy disabled / private exclusion notices */}
      {!allowedByPrivacy && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          <span>Ask Your Library is turned off in Settings &gt; AI &amp; Consent.</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="font-semibold underline underline-offset-2"
          >
            Open Settings
          </button>
        </div>
      )}

      {allowedByPrivacy && privateCount > 0 && (
        <p className="mt-2 text-[11px] text-stone-500">
          {privateCount} private recording{privateCount === 1 ? ' is' : 's are'} excluded from library chat.
        </p>
      )}

      {/* Offline notice */}
      {!isOnline && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Offline mode — reconnect to ask questions across your library.</span>
        </div>
      )}

      {/* Scrollable Thread */}
      <div className="cc-scroll mt-4 flex-1 space-y-4 overflow-y-auto rounded-xl border border-stone-200 bg-white p-4">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center py-6 text-center">
            <MessageSquare className="h-7 w-7 text-stone-300" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-stone-900">
              {LIBRARY_CHAT_ROLES[persona].label}
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
              {LIBRARY_CHAT_ROLES[persona].description}
            </p>
            <div className="mt-5 grid w-full max-w-lg gap-2">
              {STARTER_PROMPTS[persona].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  disabled={!isOnline || !allowedByPrivacy || scopedCalls.length === 0}
                  className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-left text-xs font-medium text-stone-700 transition-colors hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-900 disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const parts =
              msg.role === 'assistant'
                ? parseLibraryAnswerParts(msg.content, calls)
                : null;
            const hasInlineCitations = Boolean(parts?.some((p) => p.kind === 'citation'));

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`min-w-0 max-w-[92%] overflow-hidden rounded-xl px-3.5 py-3 text-sm leading-relaxed sm:max-w-[85%] sm:px-4 ${
                    msg.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'border border-stone-200 bg-stone-50 text-stone-800'
                  }`}
                >
                  <div className="whitespace-pre-wrap break-words">
                    {parts
                      ? parts.map((part, idx) =>
                          part.kind === 'text' ? (
                            <React.Fragment key={idx}>{part.value}</React.Fragment>
                          ) : (
                            <button
                              key={`${part.callId}-${part.timestampSec ?? 'na'}-${idx}`}
                              type="button"
                              onClick={() => onJumpToCall(part.callId, part.timestampSec)}
                              className="mx-0.5 inline-flex max-w-full min-w-0 items-center gap-0.5 rounded bg-teal-50 px-1.5 py-0.5 align-baseline text-[12px] font-medium text-teal-800 underline decoration-teal-300 underline-offset-2 hover:bg-teal-100"
                            >
                              <span className="truncate">{part.callTitle}</span>
                              {typeof part.timestampSec === 'number' && (
                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-teal-700">
                                  · {formatTime(part.timestampSec)}
                                </span>
                              )}
                              <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </button>
                          )
                        )
                      : msg.content}
                  </div>
                  {msg.role === 'assistant' &&
                    !hasInlineCitations &&
                    msg.citations &&
                    msg.citations.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-stone-200 pt-2.5">
                        {msg.citations.map((cit, idx) => (
                          <button
                            key={`${cit.callId}-${cit.timestampSec ?? 'na'}-${idx}`}
                            type="button"
                            onClick={() => onJumpToCall(cit.callId, cit.timestampSec)}
                            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-teal-800 hover:border-teal-300 hover:bg-teal-50"
                          >
                            <span className="truncate">{cit.callTitle}</span>
                            {typeof cit.timestampSec === 'number' && (
                              <span className="shrink-0 font-mono tabular-nums text-stone-500">
                                {formatTime(cit.timestampSec)}
                              </span>
                            )}
                            <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  {msg.role === 'assistant' && (
                    <p className="mt-2 text-[10px] text-stone-400">
                      {msg.persona ? LIBRARY_CHAT_ROLES[msg.persona].shortLabel : 'Research'} ·{' '}
                      {msg.model === 'gemini-3.5-flash-lite' ? 'Fast' : 'Balanced'}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
              <span>Searching {scopedCalls.length} recordings…</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error recovery banner */}
      {errorState && (
        <div
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          role="alert"
        >
          <span className="min-w-0 flex-1">{errorState.message}</span>
          {errorState.failedPrompt && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isSending}
                onClick={() => handleSend(errorState.failedPrompt)}
                className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
              >
                Retry
              </button>
              {errorState.suggestFast && (
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => handleSend(errorState.failedPrompt, 'gemini-3.5-flash-lite')}
                  className="rounded-md bg-teal-700 px-2.5 py-1 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Try Fast (gemini-3.5-flash-lite)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="mt-3 flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Ask across ${scopedCalls.length} recording${scopedCalls.length === 1 ? '' : 's'}…`}
          aria-label="Ask a question across your recordings"
          className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={isSending || !draft.trim() || !isOnline || !allowedByPrivacy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
