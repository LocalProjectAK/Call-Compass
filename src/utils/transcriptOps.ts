import type { CallRecord, Speaker, TranscriptSegment } from '../types';
import { formatTime, uid } from './format';

function buildSpeakerMap(speakers: Speaker[]): Map<string, string> {
  return new Map(speakers.map((s) => [s.id, s.label]));
}

export function mergeSegmentWithNext(
  segments: TranscriptSegment[],
  segmentId: string
): TranscriptSegment[] {
  const idx = segments.findIndex((s) => s.id === segmentId);
  if (idx === -1 || idx >= segments.length - 1) return segments;

  const current = segments[idx];
  const next = segments[idx + 1];

  const mergedText = [current.text.trim(), next.text.trim()].filter(Boolean).join(' ');
  const mergedTranslation =
    current.translatedText || next.translatedText
      ? [current.translatedText?.trim() || '', next.translatedText?.trim() || '']
          .filter(Boolean)
          .join(' ')
      : undefined;

  const merged: TranscriptSegment = {
    ...current,
    endSec: Math.max(current.endSec, next.endSec),
    text: mergedText,
    ...(mergedTranslation ? { translatedText: mergedTranslation } : {}),
  };

  return [...segments.slice(0, idx), merged, ...segments.slice(idx + 2)];
}

export function splitSegmentAtCursor(
  segments: TranscriptSegment[],
  segmentId: string,
  rawSplitIndex?: number
): { segments: TranscriptSegment[]; createdId: string | null } {
  const idx = segments.findIndex((s) => s.id === segmentId);
  if (idx === -1) return { segments, createdId: null };

  const target = segments[idx];
  const text = target.text.trim();
  if (text.length < 4) return { segments, createdId: null };

  let splitIdx =
    typeof rawSplitIndex === 'number' && rawSplitIndex > 0 && rawSplitIndex < text.length
      ? rawSplitIndex
      : Math.floor(text.length / 2);

  // Snap to nearest space when text uses spaces so we don't chop English/German/Vietnamese words in half
  const hasSpaces = /\s/.test(text);
  if (hasSpaces && text[splitIdx] !== ' ') {
    const rightSpace = text.indexOf(' ', splitIdx);
    const leftSpace = text.lastIndexOf(' ', splitIdx);
    if (leftSpace > 0 && (rightSpace === -1 || splitIdx - leftSpace <= rightSpace - splitIdx)) {
      splitIdx = leftSpace;
    } else if (rightSpace > 0) {
      splitIdx = rightSpace;
    }
  }

  const leftText = text.slice(0, splitIdx).trim();
  const rightText = text.slice(splitIdx).trim();
  if (!leftText || !rightText) return { segments, createdId: null };

  const ratio = Math.max(0.15, Math.min(0.85, leftText.length / text.length));
  const duration = Math.max(1, target.endSec - target.startSec);
  const midSec = Number((target.startSec + duration * ratio).toFixed(2));
  const safeMidSec = Math.max(target.startSec + 0.5, Math.min(target.endSec - 0.5, midSec));

  const createdId = uid('seg');
  const first: TranscriptSegment = {
    ...target,
    endSec: safeMidSec,
    text: leftText,
    translatedText: undefined,
  };
  const second: TranscriptSegment = {
    ...target,
    id: createdId,
    startSec: safeMidSec,
    text: rightText,
    translatedText: undefined,
  };

  return {
    segments: [...segments.slice(0, idx), first, second, ...segments.slice(idx + 1)],
    createdId,
  };
}

function formatSubtitleTime(sec: number, separator: ',' | '.'): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )}${separator}${String(ms).padStart(3, '0')}`;
}

export function formatSrtTimestamp(sec: number): string {
  return formatSubtitleTime(sec, ',');
}

export function formatVttTimestamp(sec: number): string {
  return formatSubtitleTime(sec, '.');
}

export function formatTranscriptSrt(
  segments: TranscriptSegment[],
  speakers: Speaker[]
): string {
  const speakerMap = buildSpeakerMap(speakers);
  return segments
    .map((seg, i) => {
      const sp = speakerMap.get(seg.speakerId) || 'Speaker';
      const end = Math.max(seg.startSec + 0.5, seg.endSec);
      const textLines = [`${sp}: ${seg.text.trim()}`];
      if (seg.translatedText?.trim()) {
        textLines.push(`(${seg.translatedText.trim()})`);
      }
      return `${i + 1}\n${formatSrtTimestamp(seg.startSec)} --> ${formatSrtTimestamp(
        end
      )}\n${textLines.join('\n')}`;
    })
    .join('\n\n');
}

export function formatTranscriptVtt(
  segments: TranscriptSegment[],
  speakers: Speaker[]
): string {
  const speakerMap = buildSpeakerMap(speakers);
  const cues = segments.map((seg) => {
    const sp = speakerMap.get(seg.speakerId) || 'Speaker';
    const end = Math.max(seg.startSec + 0.5, seg.endSec);
    const lines = [`<v ${sp}>${seg.text.trim()}`];
    if (seg.translatedText?.trim()) {
      lines.push(seg.translatedText.trim());
    }
    return `${formatVttTimestamp(seg.startSec)} --> ${formatVttTimestamp(end)}\n${lines.join('\n')}`;
  });
  return `WEBVTT\n\n${cues.join('\n\n')}`;
}

export function formatTranscriptMarkdown(call: CallRecord): string {
  const speakerMap = buildSpeakerMap(call.speakers);
  const parts: string[] = [
    `# ${call.title}`,
    '',
    `- **Language:** ${call.language}`,
    `- **Duration:** ${formatTime(call.durationSec)}`,
  ];

  if (call.tags && call.tags.length > 0) {
    parts.push(`- **Tags:** ${call.tags.map((t) => `#${t}`).join(', ')}`);
  }
  if (call.focusNote) {
    parts.push(`- **Focus:** ${call.focusNote}`);
  }

  if (call.audioSummary) {
    parts.push('', '## Summary', '', call.audioSummary.tldr);
    if (call.audioSummary.actionItems.length > 0) {
      const doneMap = call.completedActionItems || {};
      parts.push(
        '',
        '### Action Items',
        ...call.audioSummary.actionItems.map((item) => {
          const key = item.trim().toLowerCase().replace(/\s+/g, ' ');
          return `- [${doneMap[key] ? 'x' : ' '}] ${item}`;
        })
      );
    }
  }

  if (call.bookmarks && call.bookmarks.length > 0) {
    const sorted = [...call.bookmarks].sort((a, b) => a.timestampSec - b.timestampSec);
    parts.push(
      '',
      '## Bookmarked Notes',
      '',
      ...sorted.map((b) => `- **${formatTime(b.timestampSec)}** — ${b.note}`)
    );
  }

  parts.push('', '## Transcript', '');
  for (const seg of call.segments) {
    const sp = speakerMap.get(seg.speakerId) || 'Speaker';
    parts.push(`**[${formatTime(seg.startSec)}–${formatTime(seg.endSec)}] ${sp}:** ${seg.text}`);
    if (seg.translatedText?.trim()) {
      parts.push(`> *English:* ${seg.translatedText.trim()}`);
    }
    parts.push('');
  }

  return parts.join('\n').trim() + '\n';
}
