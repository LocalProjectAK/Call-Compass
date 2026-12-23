import React, { useMemo, useState } from 'react';
import {
  Check,
  CloudOff,
  HardDrive,
  Loader2,
  Lock,
  Pencil,
  Pin,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CallRecord, RecordingPresetId, SyncQueueItem } from '../types';
import { formatTime } from '../utils/format';
import { SUPPORTED_LANGUAGES, type SupportedLanguageId } from '../utils/languages';
import { filterAndSortCalls, getAllTags } from '../utils/organization';
import { RECORDING_PRESETS, getPresetMeta } from '../utils/recordingPresets';
import { InstallAppButton } from './InstallAppButton';

interface CallSidebarProps {
  calls: CallRecord[];
  activeCallId: string | null;
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  semanticMode?: boolean;
  onChangeSemanticMode?: (value: boolean) => void;
  semanticScores?: Record<string, number> | null;
  isSemanticSearching?: boolean;
  semanticError?: string | null;
  onSemanticSearch?: (query: string) => void;
  onSelectCall: (callId: string) => void;
  onTogglePin: (callId: string) => void;
  onRenameCall: (callId: string, newTitle: string) => void;
  onDeleteCall: (callId: string) => void;
  onRetrySync: () => void;
}

export const CallSidebar: React.FC<CallSidebarProps> = ({
  calls,
  activeCallId,
  syncQueue,
  isOnline,
  isSyncing,
  semanticMode = false,
  onChangeSemanticMode,
  semanticScores = null,
  isSemanticSearching = false,
  semanticError = null,
  onSemanticSearch,
  onSelectCall,
  onTogglePin,
  onRenameCall,
  onDeleteCall,
  onRetrySync,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | RecordingPresetId>('all');
  const [languageFilter, setLanguageFilter] = useState<'all' | SupportedLanguageId>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const allTags = useMemo(() => getAllTags(calls), [calls]);
  const pinnedCount = useMemo(() => calls.filter((c) => c.pinned).length, [calls]);

  const useSemanticRanking =
    semanticMode && query.trim().length > 0 && semanticScores !== null;

  const filtered = useMemo(() => {
    const base = filterAndSortCalls(calls, {
      query: useSemanticRanking ? '' : semanticMode ? '' : query,
      typeFilter,
      languageFilter,
      tagFilter,
      pinnedOnly,
    });
    if (!useSemanticRanking || !semanticScores) return base;
    const scored = base
      .filter((c) => !c.excludeFromLibraryAi && typeof semanticScores[c.id] === 'number')
      .sort((a, b) => (semanticScores[b.id] ?? 0) - (semanticScores[a.id] ?? 0));
    if (scored.length === 0) return [];
    const topScore = semanticScores[scored[0].id] ?? 0;
    const floor = Math.max(0.45, topScore - 0.25);
    return scored.filter((c) => (semanticScores[c.id] ?? 0) >= floor);
  }, [
    calls,
    query,
    typeFilter,
    languageFilter,
    tagFilter,
    pinnedOnly,
    semanticMode,
    useSemanticRanking,
    semanticScores,
  ]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    typeFilter !== 'all' ||
    languageFilter !== 'all' ||
    tagFilter !== 'all' ||
    pinnedOnly;

  const clearFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setLanguageFilter('all');
    setTagFilter('all');
    setPinnedOnly(false);
    onSemanticSearch?.('');
  };

  const startRename = (call: CallRecord) => {
    setConfirmDeleteId(null);
    setEditingId(call.id);
    setEditDraft(call.title);
  };

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = editDraft.trim();
    if (trimmed) {
      onRenameCall(editingId, trimmed);
    }
    setEditingId(null);
    setEditDraft('');
  };

  const pendingCount = syncQueue.length;

  return (
    <aside className="flex h-full w-full flex-col border-r border-stone-200 bg-white lg:w-80 lg:shrink-0">
      {/* Search + Calm Organization Filters */}
      <div className="space-y-2.5 border-b border-stone-200 p-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (semanticMode && query.trim()) {
              onSemanticSearch?.(query.trim());
            }
          }}
          className="relative"
        >
          {isSemanticSearching ? (
            <Loader2
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-teal-700"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
          )}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              semanticMode ? 'Describe a topic or concept…' : 'Search recordings…'
            }
            aria-label="Search saved recordings"
            className="w-full rounded-lg border border-stone-200 bg-stone-50 py-1.5 pl-8.5 pr-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                if (semanticMode) onSemanticSearch?.('');
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </form>

        {onChangeSemanticMode && (
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-md bg-stone-100 p-0.5 text-[10px] font-medium">
              <button
                type="button"
                onClick={() => onChangeSemanticMode(false)}
                className={`rounded px-2 py-0.5 transition-colors ${
                  !semanticMode
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Keyword
              </button>
              <button
                type="button"
                onClick={() => onChangeSemanticMode(true)}
                className={`rounded px-2 py-0.5 transition-colors ${
                  semanticMode
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Meaning
              </button>
            </div>
            {semanticMode && (
              <div className="flex items-center gap-2">
                {!isSemanticSearching && query.trim() && (
                  <span className="text-[10px] text-stone-400">Press Enter to search</span>
                )}
                {query.trim() && (
                  <button
                    type="button"
                    disabled={!isOnline || isSemanticSearching}
                    onClick={() => onSemanticSearch?.(query.trim())}
                    className="text-[11px] font-medium text-teal-700 hover:underline disabled:opacity-50"
                  >
                    {isSemanticSearching ? 'Searching…' : 'Search'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {semanticMode && !isOnline && (
          <p className="text-[11px] text-amber-800">
            Meaning search requires an internet connection. Switch to Keyword to filter offline.
          </p>
        )}

        {semanticMode && isOnline && semanticError && (
          <p className="text-[11px] text-rose-700">{semanticError}</p>
        )}

        <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | RecordingPresetId)}
            aria-label="Filter by recording type"
            className="min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-[11px] text-stone-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">All types</option>
            {RECORDING_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value as 'all' | SupportedLanguageId)}
            aria-label="Filter by language"
            className="min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-[11px] text-stone-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">All languages</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPinnedOnly((v) => !v)}
            aria-pressed={pinnedOnly}
            aria-label="Show pinned recordings only"
            title={pinnedOnly ? 'Showing pinned only' : 'Show pinned only'}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
              pinnedOnly
                ? 'border-teal-700 bg-teal-50 text-teal-800'
                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <Pin className={`h-3 w-3 ${pinnedOnly ? 'fill-teal-700' : ''}`} aria-hidden="true" />
            {pinnedCount > 0 && <span className="font-mono tabular-nums">{pinnedCount}</span>}
          </button>
        </div>

        {allTags.length > 0 && (
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            aria-label="Filter by folder or tag"
            className="w-full rounded-md border border-stone-200 bg-white px-2 py-1.5 text-[11px] text-stone-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">All folders &amp; tags ({allTags.length})</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>
        )}

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-[11px] text-stone-500">
            <span>
              Showing {filtered.length} of {calls.length}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-teal-700 hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}
      </div>

      {/* Sync queue banner only when items exist */}
      {pendingCount > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {isSyncing
                ? `Syncing ${pendingCount} queued item${pendingCount === 1 ? '' : 's'}…`
                : `${pendingCount} item${pendingCount === 1 ? '' : 's'} waiting to sync`}
            </span>
            {isOnline && !isSyncing && (
              <button
                type="button"
                onClick={onRetrySync}
                className="inline-flex items-center gap-1 font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Sync</span>
              </button>
            )}
          </div>
          {!isOnline && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-800">
              <CloudOff className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Will process automatically when reconnected.</span>
            </p>
          )}
        </div>
      )}

      <div className="cc-scroll flex-1 overflow-y-auto px-2.5 py-2">
        <div className="flex items-center justify-between px-2 py-1.5 text-[11px] font-medium text-stone-500">
          <span>Library ({filtered.length})</span>
          <span className="inline-flex items-center gap-1">
            <HardDrive className="h-3 w-3" aria-hidden="true" />
            <span>On device</span>
          </span>
        </div>

        {isSemanticSearching ? (
          <div className="space-y-2 px-2 py-2" aria-label="Searching recordings">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-lg border border-stone-100 bg-stone-50 px-3 py-2.5"
              >
                <div className="h-3 w-3/4 rounded bg-stone-200" />
                <div className="mt-2 h-2.5 w-1/2 rounded bg-stone-200/80" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="space-y-2 px-3 py-8 text-center text-xs text-stone-500">
            <p>
              {calls.length === 0
                ? 'No recordings yet. Use New Recording in the top bar to add one.'
                : 'No recordings match your current filters.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-teal-700 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-1">
            {filtered.map((call) => {
              const isActive = call.id === activeCallId;
              const isEditing = editingId === call.id;
              const preset = getPresetMeta(call.callType);
              const statusLabel =
                call.status === 'queued'
                  ? 'Queued'
                  : call.status === 'processing'
                  ? 'Analyzing…'
                  : call.status === 'error'
                  ? 'Retry'
                  : call.processingMode === 'local'
                  ? 'Local'
                  : 'Cloud';

              return (
                <div
                  key={call.id}
                  className={`group relative rounded-lg transition-colors ${
                    isActive
                      ? 'bg-teal-50/80 text-stone-900'
                      : 'text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1 px-2.5 py-2">
                      <input
                        type="text"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') {
                            setEditingId(null);
                            setEditDraft('');
                          }
                        }}
                        aria-label="Rename recording"
                        className="min-w-0 flex-1 rounded border border-teal-600 bg-white px-2 py-1 text-xs font-medium text-stone-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={commitRename}
                        aria-label="Save name"
                        className="rounded p-1 text-teal-700 hover:bg-teal-100"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditDraft('');
                        }}
                        aria-label="Cancel rename"
                        className="rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectCall(call.id)}
                        className="w-full px-3 py-2.5 pr-16 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {call.pinned && (
                            <Pin
                              className="h-3 w-3 shrink-0 fill-teal-700 text-teal-700"
                              aria-label="Pinned"
                            />
                          )}
                          {call.excludeFromLibraryAi && (
                            <Lock
                              className="h-3 w-3 shrink-0 text-stone-400"
                              aria-label="Private recording"
                            />
                          )}
                          <p
                            className={`truncate text-xs font-semibold ${
                              isActive ? 'text-teal-950' : 'text-stone-900'
                            }`}
                          >
                            {call.title}
                          </p>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-stone-500">
                          <span>{preset.shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{call.language}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime(call.durationSec)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              call.status === 'queued'
                                ? 'font-medium text-amber-700'
                                : call.status === 'error'
                                ? 'font-medium text-rose-700'
                                : call.processingMode === 'local'
                                ? 'text-teal-800'
                                : ''
                            }
                          >
                            {statusLabel}
                          </span>
                          {useSemanticRanking &&
                            semanticScores &&
                            typeof semanticScores[call.id] === 'number' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-medium text-teal-800 tabular-nums">
                                  {Math.round(semanticScores[call.id] * 100)}% match
                                </span>
                              </>
                            )}
                        </div>
                        {((call.tags && call.tags.length > 0) ||
                          (call.bookmarks && call.bookmarks.length > 0)) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-stone-400">
                            {(call.tags || []).slice(0, 3).map((tag) => (
                              <span key={tag} className="font-medium text-teal-800/80">
                                #{tag}
                              </span>
                            ))}
                            {call.bookmarks && call.bookmarks.length > 0 && (
                              <span>
                                · {call.bookmarks.length} note{call.bookmarks.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        )}
                      </button>

                      {confirmDeleteId === call.id ? (
                        <div className="flex items-center justify-end gap-1.5 border-t border-stone-200 px-3 py-1.5 text-[11px]">
                          <span className="mr-auto text-stone-600">Delete?</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-2 py-0.5 text-stone-600 hover:bg-stone-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCall(call.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-700"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="absolute right-1.5 top-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(call.id);
                            }}
                            aria-label={call.pinned ? `Unpin ${call.title}` : `Pin ${call.title}`}
                            title={call.pinned ? 'Unpin' : 'Pin to top'}
                            className={`rounded p-1 transition-colors hover:bg-stone-200 ${
                              call.pinned
                                ? 'text-teal-700'
                                : 'text-stone-400 hover:text-stone-700'
                            }`}
                          >
                            <Pin
                              className={`h-3 w-3 ${call.pinned ? 'fill-teal-700' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(call);
                            }}
                            aria-label={`Rename ${call.title}`}
                            title="Rename"
                            className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200 hover:text-stone-700"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(call.id);
                            }}
                            aria-label={`Delete ${call.title}`}
                            title="Delete"
                            className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-stone-200 px-4 py-3 text-[11px] text-stone-500">
        <p>100% local on device. Zero accounts required.</p>
        <InstallAppButton variant="quiet" />
      </div>
    </aside>
  );
};
