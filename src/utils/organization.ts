import type { AudioSummaryRecord, CallRecord, RecordingPresetId } from '../types';
import { normalizeLanguageId, type SupportedLanguageId } from './languages';
import { getPresetMeta, normalizeCallType } from './recordingPresets';

export interface CallLibraryFilters {
  query: string;
  typeFilter: 'all' | RecordingPresetId;
  languageFilter: 'all' | SupportedLanguageId;
  tagFilter?: string;
  pinnedOnly: boolean;
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 28);
}

export function getAllTags(calls: CallRecord[]): string[] {
  const seen = new Map<string, string>();
  for (const call of calls) {
    for (const raw of call.tags || []) {
      const clean = normalizeTag(raw);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function getActionItemKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function filterAndSortCalls(
  calls: CallRecord[],
  filters: CallLibraryFilters
): CallRecord[] {
  const q = filters.query.trim().toLowerCase();
  const tagKey =
    filters.tagFilter && filters.tagFilter !== 'all'
      ? filters.tagFilter.trim().toLowerCase()
      : null;

  return calls
    .filter((call) => {
      if (filters.pinnedOnly && !call.pinned) return false;

      if (filters.typeFilter !== 'all') {
        if (normalizeCallType(call.callType) !== filters.typeFilter) return false;
      }

      if (filters.languageFilter !== 'all') {
        if (normalizeLanguageId(call.language) !== filters.languageFilter) return false;
      }

      if (tagKey) {
        const hasTag = (call.tags || []).some((t) => normalizeTag(t).toLowerCase() === tagKey);
        if (!hasTag) return false;
      }

      if (!q) return true;
      const preset = getPresetMeta(call.callType);
      return (
        call.title.toLowerCase().includes(q) ||
        preset.label.toLowerCase().includes(q) ||
        preset.shortLabel.toLowerCase().includes(q) ||
        call.language.toLowerCase().includes(q) ||
        (call.focusNote || '').toLowerCase().includes(q) ||
        (call.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (call.bookmarks || []).some((b) => b.note.toLowerCase().includes(q)) ||
        call.speakers.some((s) => s.label.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export function formatActionItemsForCopy(
  items: string[],
  completedMap: Record<string, boolean> = {}
): string {
  return items
    .map((item) => {
      const done = Boolean(completedMap[getActionItemKey(item)]);
      return `- [${done ? 'x' : ' '}] ${item}`;
    })
    .join('\n');
}

export function formatSummaryForCopy(
  title: string,
  summary: AudioSummaryRecord,
  completedMap: Record<string, boolean> = {}
): string {
  const parts: string[] = [
    `${title} — ${summary.headline}`,
    '',
    'Overview:',
    summary.tldr,
  ];

  if (summary.keyPoints.length > 0) {
    parts.push('', 'Key Takeaways:', ...summary.keyPoints.map((p, i) => `${i + 1}. ${p}`));
  }
  if (summary.actionItems.length > 0) {
    parts.push('', 'Action Items:', formatActionItemsForCopy(summary.actionItems, completedMap));
  }
  if (summary.decisions.length > 0) {
    parts.push('', 'Decisions:', ...summary.decisions.map((d, i) => `${i + 1}. ${d}`));
  }
  if (summary.openQuestions.length > 0) {
    parts.push('', 'Open Questions:', ...summary.openQuestions.map((q, i) => `${i + 1}. ${q}`));
  }

  return parts.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
