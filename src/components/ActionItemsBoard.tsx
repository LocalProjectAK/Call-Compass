import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  Copy,
  Loader2,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import type { CallRecord, TaskPriorityRecord } from '../types';
import { formatTime } from '../utils/format';
import {
  copyTextToClipboard,
  getActionItemKey,
  getAllTags,
} from '../utils/organization';

interface AggregatedTask {
  id: string;
  key: string;
  callId: string;
  callTitle: string;
  callTags: string[];
  text: string;
  source: 'summary' | 'timeline_task' | 'timeline_reminder';
  timestampSec?: number;
  done: boolean;
  priority?: TaskPriorityRecord;
}

interface ActionItemsBoardProps {
  calls: CallRecord[];
  isOnline: boolean;
  isPrioritizing: boolean;
  onPrioritizeTasks: (
    tasks: Array<{ callId: string; key: string; text: string; callTitle: string }>
  ) => void;
  onToggleCallActionItem: (callId: string, itemText: string) => void;
  onJumpToCall: (callId: string, timestampSec?: number) => void;
  onOpenUpload: () => void;
  onCopied?: (message: string) => void;
}

export const ActionItemsBoard: React.FC<ActionItemsBoardProps> = ({
  calls,
  isOnline,
  isPrioritizing,
  onPrioritizeTasks,
  onToggleCallActionItem,
  onJumpToCall,
  onOpenUpload,
  onCopied,
}) => {
  const [statusFilter, setStatusFilter] = useState<'open' | 'done' | 'all'>('open');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<'recording' | 'priority'>('priority');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const allTags = useMemo(() => getAllTags(calls), [calls]);

  const allTasks = useMemo<AggregatedTask[]>(() => {
    const rows: AggregatedTask[] = [];

    for (const call of calls) {
      const doneMap = call.completedActionItems || {};
      const seenKeys = new Set<string>();
      const tags = call.tags || [];

      if (call.audioSummary?.actionItems?.length) {
        call.audioSummary.actionItems.forEach((item, idx) => {
          const key = getActionItemKey(item);
          if (!key || seenKeys.has(key)) return;
          seenKeys.add(key);
          rows.push({
            id: `${call.id}:sum:${idx}`,
            key,
            callId: call.id,
            callTitle: call.title,
            callTags: tags,
            text: item,
            source: 'summary',
            done: Boolean(doneMap[key]),
            priority: call.taskPriorities?.[key],
          });
        });
      }

      // Include actionable task/next_step/reminder moments from timeline when not duplicated
      for (const ev of call.events || []) {
        if (ev.type !== 'task' && ev.type !== 'next_step' && ev.type !== 'reminder') continue;
        const key = getActionItemKey(ev.label);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        rows.push({
          id: `${call.id}:ev:${ev.id}`,
          key,
          callId: call.id,
          callTitle: call.title,
          callTags: tags,
          text: ev.label,
          source: ev.type === 'reminder' ? 'timeline_reminder' : 'timeline_task',
          timestampSec: ev.timestampSec,
          done: Boolean(doneMap[key]),
          priority: call.taskPriorities?.[key],
        });
      }
    }

    return rows;
  }, [calls]);

  const openTasks = useMemo(() => allTasks.filter((t) => !t.done), [allTasks]);
  const openCount = openTasks.length;
  const doneCount = allTasks.length - openCount;
  const hasAnyPriority = useMemo(() => allTasks.some((t) => Boolean(t.priority)), [allTasks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = allTasks.filter((task) => {
      if (statusFilter === 'open' && task.done) return false;
      if (statusFilter === 'done' && !task.done) return false;
      if (
        tagFilter !== 'all' &&
        !task.callTags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        task.text.toLowerCase().includes(q) ||
        task.callTitle.toLowerCase().includes(q) ||
        task.callTags.some((t) => t.toLowerCase().includes(q))
      );
    });
    if (sortMode === 'priority' && hasAnyPriority) {
      return [...list].sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        const scoreA = a.priority?.urgencyScore ?? -1;
        const scoreB = b.priority?.urgencyScore ?? -1;
        if (scoreB !== scoreA) return scoreB - scoreA;
        if (Boolean(b.priority?.hasDueCue) !== Boolean(a.priority?.hasDueCue)) {
          return b.priority?.hasDueCue ? 1 : -1;
        }
        return 0;
      });
    }
    return list;
  }, [allTasks, statusFilter, tagFilter, query, sortMode, hasAnyPriority]);

  const handleCopyOpen = async () => {
    const items = filtered.length > 0 ? filtered : allTasks.filter((t) => !t.done);
    if (items.length === 0) return;
    const text = items
      .map((t) => `- [${t.done ? 'x' : ' '}] ${t.text} (${t.callTitle})`)
      .join('\n');
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      onCopied?.(`Copied ${items.length} task${items.length === 1 ? '' : 's'} to clipboard.`);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 lg:p-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-stone-900">
            Action Items &amp; Reminders
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Every follow-up, reminder, and summary action item across your saved recordings—synced locally on this device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={!isOnline || isPrioritizing || openTasks.length === 0}
            onClick={() =>
              onPrioritizeTasks(
                openTasks.map((t) => ({
                  callId: t.callId,
                  key: t.key,
                  text: t.text,
                  callTitle: t.callTitle,
                }))
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {isPrioritizing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isPrioritizing ? 'Prioritizing…' : 'Prioritize with AI'}</span>
          </button>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleCopyOpen}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span className="text-teal-800">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy list</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Controls */}
      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex items-center gap-1 rounded-lg bg-stone-100 p-1">
            {(
              [
                { id: 'open', label: `Open (${openCount})` },
                { id: 'done', label: `Done (${doneCount})` },
                { id: 'all', label: `All (${allTasks.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setSortMode('recording')}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  sortMode === 'recording'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                By recording
              </button>
              <button
                type="button"
                onClick={() => setSortMode('priority')}
                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                  sortMode === 'priority'
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                By priority
              </button>
            </div>

            {allTags.length > 0 && (
              <div className="relative flex items-center">
                <Tag
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-stone-400"
                  aria-hidden="true"
                />
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="Filter tasks by tag"
                  className="rounded-lg border border-stone-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-stone-700 focus:border-teal-600 focus:outline-none"
                >
                  <option value="all">All folders</option>
                  {allTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative flex-1 sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tasks or recordings…"
                aria-label="Search action items"
                className="w-full rounded-lg border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-7 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear task search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Task List */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        {allTasks.length === 0 ? (
          <div className="p-10 text-center">
            <CheckSquare className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-stone-900">
              No action items yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-stone-600">
              Record a meeting, appointment, or study session and generate a summary to track tasks across every recording here.
            </p>
            <button
              type="button"
              onClick={onOpenUpload}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
            >
              Add a Recording
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            No action items match your current filter.
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {filtered.map((task) => (
              <li
                key={task.id}
                className="flex items-start justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-stone-50/70"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={task.done}
                    onChange={() => onToggleCallActionItem(task.callId, task.text)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-teal-700"
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-sm leading-snug ${
                        task.done ? 'text-stone-400 line-through' : 'text-stone-900'
                      }`}
                    >
                      {task.text}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500">
                      {task.priority && !task.done && (
                        <>
                          <span
                            className={`font-semibold ${
                              task.priority.level === 'urgent'
                                ? 'text-rose-700'
                                : task.priority.level === 'time_sensitive'
                                ? 'text-amber-700'
                                : task.priority.level === 'upcoming'
                                ? 'text-teal-800'
                                : 'text-stone-500'
                            }`}
                          >
                            {task.priority.label}
                          </span>
                          {task.priority.hasDueCue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-800">Due cue</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="truncate font-medium text-stone-600">
                        {task.callTitle}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {task.source === 'summary'
                          ? 'Summary'
                          : task.source === 'timeline_reminder'
                          ? 'Reminder'
                          : 'Timeline task'}
                      </span>
                      {typeof task.timestampSec === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime(task.timestampSec)}
                          </span>
                        </>
                      )}
                      {task.callTags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-teal-800">
                            {task.callTags.map((t) => `#${t}`).join(' ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </label>

                <button
                  type="button"
                  onClick={() => onJumpToCall(task.callId, task.timestampSec)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition-colors hover:border-teal-600 hover:text-teal-800 whitespace-nowrap"
                >
                  <span>Open</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
