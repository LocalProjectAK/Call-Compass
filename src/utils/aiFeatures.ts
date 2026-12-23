import type {
  CallRecord,
  LibraryChatCitation,
  LibraryChatRolePreset,
  TaskPriorityLevel,
} from '../types';
import { formatTime } from './format';

export const RELATED_MIN_SIMILARITY = 0.72;
export const RELATED_MAX_GAP = 0.16;

export function mapUrgencyIndexToLevel(score: number): {
  level: TaskPriorityLevel;
  label: string;
} {
  if (score >= 2.3) return { level: 'urgent', label: 'Urgent' };
  if (score >= 1.4) return { level: 'time_sensitive', label: 'Time-sensitive' };
  if (score >= 0.7) return { level: 'upcoming', label: 'Upcoming' };
  return { level: 'routine', label: 'Routine' };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function hashString(input: string): string {
  // Fast deterministic FNV-1a 32-bit hash for client-side embedding cache invalidation
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildEmbeddingDigest(call: CallRecord): string {
  const parts: string[] = [
    `Title: ${call.title}`,
    `Type: ${call.callType}`,
    `Language: ${call.language}`,
  ];
  if (call.tags?.length) {
    parts.push(`Tags: ${call.tags.join(', ')}`);
  }
  if (call.focusNote) {
    parts.push(`Focus: ${call.focusNote}`);
  }
  if (call.audioSummary?.headline || call.audioSummary?.tldr) {
    parts.push(`Summary: ${call.audioSummary.headline || ''} ${call.audioSummary.tldr || ''}`.trim());
  }
  if (call.audioSummary?.actionItems?.length) {
    parts.push(`Action items: ${call.audioSummary.actionItems.slice(0, 6).join('; ')}`);
  }
  if (call.bookmarks?.length) {
    parts.push(`Notes: ${call.bookmarks.map((b) => b.note).join('; ')}`);
  }
  const transcriptText = (call.segments || [])
    .slice(0, 40)
    .map((s) => (s.translatedText ? `${s.text} (${s.translatedText})` : s.text))
    .join(' ');
  if (transcriptText) {
    parts.push(`Transcript: ${transcriptText.slice(0, 2400)}`);
  }
  return parts.join('\n').slice(0, 3600);
}

export interface RelatedCallMatch {
  call: CallRecord;
  similarity: number;
}

export function rankRelatedCalls(
  targetCall: CallRecord,
  allCalls: CallRecord[],
  limit = 3,
  options?: { minSimilarity?: number; maxGap?: number }
): RelatedCallMatch[] {
  if (targetCall.excludeFromLibraryAi) return [];
  const targetVec = targetCall.embedding?.vector;
  if (!targetVec || targetVec.length === 0) return [];
  const minSimilarity = options?.minSimilarity ?? RELATED_MIN_SIMILARITY;
  const maxGap = options?.maxGap ?? RELATED_MAX_GAP;

  const scored: RelatedCallMatch[] = [];
  for (const candidate of allCalls) {
    if (candidate.id === targetCall.id) continue;
    if (candidate.excludeFromLibraryAi) continue;
    const vec = candidate.embedding?.vector;
    if (!vec || vec.length !== targetVec.length) continue;
    const sim = cosineSimilarity(targetVec, vec);
    if (sim >= minSimilarity) {
      scored.push({ call: candidate, similarity: sim });
    }
  }
  scored.sort((a, b) => b.similarity - a.similarity);
  if (scored.length === 0) return [];
  const topSim = scored[0].similarity;
  return scored
    .filter((match) => match.similarity >= Math.max(minSimilarity, topSim - maxGap))
    .slice(0, limit);
}

export const LIBRARY_CHAT_ROLES: Record<
  LibraryChatRolePreset,
  { label: string; shortLabel: string; description: string; systemInstruction: string }
> = {
  research: {
    label: 'Research Assistant',
    shortLabel: 'Research',
    description: 'Synthesizes patterns, decisions, and quotes across your library.',
    systemInstruction:
      'You are CallCompass Research Assistant. Answer questions accurately using ONLY the provided recordings library context. Cite sources inline using the exact format [Recording Title | mm:ss] (or [Recording Title] when no timestamp applies). Preserve names, numbers, dates, and multilingual terms faithfully. If the answer is not in the recordings, say so clearly and concisely.',
  },
  study: {
    label: 'Study Tutor',
    shortLabel: 'Study',
    description: 'Explains concepts clearly, creates review questions, and checks notes.',
    systemInstruction:
      'You are CallCompass Study Tutor. Help the user understand and remember material from their saved recordings (lectures, study sessions, interviews, and notes). Give clear explanations, structured recaps, or short quiz questions when asked. Cite relevant moments using [Recording Title | mm:ss]. Stay grounded strictly in the provided recordings.',
  },
  planner: {
    label: 'Action Planner',
    shortLabel: 'Planner',
    description: 'Consolidates tasks, deadlines, owners, and next steps across recordings.',
    systemInstruction:
      'You are CallCompass Action Planner. Organize follow-ups, decisions, reminders, and open questions across the provided recordings into crisp, actionable checklists. Flag concrete deadlines or ambiguities. Cite each point using [Recording Title | mm:ss].',
  },
};

export function buildLibraryContext(calls: CallRecord[], maxChars = 14000): string {
  const ready = calls.filter((c) => c.status === 'ready' && !c.excludeFromLibraryAi);
  if (ready.length === 0) return 'No ready recordings available for library chat.';

  const perCallBudget = Math.max(800, Math.floor(maxChars / Math.max(1, ready.length)));
  const blocks: string[] = [];

  for (const call of ready) {
    const header = [
      `=== Recording: ${call.title} ===`,
      `ID: ${call.id} | Type: ${call.callType} | Language: ${call.language} | Duration: ${formatTime(call.durationSec)}`,
      call.tags?.length ? `Tags: ${call.tags.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const lines: string[] = [header];
    if (call.audioSummary?.tldr) {
      lines.push(`Summary: ${call.audioSummary.tldr}`);
    }
    if (call.audioSummary?.actionItems?.length) {
      lines.push(`Action items: ${call.audioSummary.actionItems.join(' | ')}`);
    }
    if (call.bookmarks?.length) {
      lines.push(
        `Notes: ${call.bookmarks
          .map((b) => `[${formatTime(b.timestampSec)}] ${b.note}`)
          .join(' | ')}`
      );
    }

    const speakerMap = new Map(call.speakers.map((s) => [s.id, s.label]));
    let used = lines.join('\n').length;
    for (const seg of call.segments) {
      const spk = speakerMap.get(seg.speakerId) || 'Speaker';
      const body = seg.translatedText ? `${seg.text} [EN: ${seg.translatedText}]` : seg.text;
      const line = `[${formatTime(seg.startSec)}] ${spk}: ${body}`;
      if (used + line.length + 1 > perCallBudget) break;
      lines.push(line);
      used += line.length + 1;
    }

    blocks.push(lines.join('\n'));
  }

  return blocks.join('\n\n').slice(0, maxChars);
}

function parseClockToSec(clock: string): number | undefined {
  const parts = clock.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

export function extractLibraryCitations(
  text: string,
  calls: CallRecord[]
): LibraryChatCitation[] {
  const seen = new Set<string>();
  const citations: LibraryChatCitation[] = [];
  const callByLower = new Map(calls.map((c) => [c.title.trim().toLowerCase(), c]));
  const regex = /\[([^\]|]+?)(?:\s*\|\s*(\d{1,2}:\d{2}(?::\d{2})?))?\]/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawTitle = match[1].trim();
    const rawClock = match[2];
    const lower = rawTitle.toLowerCase();
    let matched = callByLower.get(lower);
    if (!matched) {
      matched = calls.find(
        (c) =>
          c.title.toLowerCase().includes(lower) ||
          (lower.length >= 6 && lower.includes(c.title.toLowerCase()))
      );
    }
    if (!matched) continue;
    const timestampSec = rawClock ? parseClockToSec(rawClock) : undefined;
    const key = `${matched.id}:${timestampSec ?? 'none'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    citations.push({
      callId: matched.id,
      callTitle: matched.title,
      timestampSec,
    });
  }

  return citations;
}

export type LibraryAnswerPart =
  | { kind: 'text'; value: string }
  | {
      kind: 'citation';
      callId: string;
      callTitle: string;
      timestampSec?: number;
      raw: string;
    };

function matchCallTitleForCitation(
  rawTitle: string,
  calls: CallRecord[],
  callByLower: Map<string, CallRecord>
): CallRecord | undefined {
  const lower = rawTitle.trim().toLowerCase();
  const exact = callByLower.get(lower);
  if (exact) return exact;
  return calls.find(
    (c) =>
      c.title.toLowerCase().includes(lower) ||
      (lower.length >= 6 && lower.includes(c.title.toLowerCase()))
  );
}

export function parseLibraryAnswerParts(
  text: string,
  calls: CallRecord[]
): LibraryAnswerPart[] {
  const parts: LibraryAnswerPart[] = [];
  const callByLower = new Map(calls.map((c) => [c.title.trim().toLowerCase(), c]));
  const regex = /\[([^\]|]+?)(?:\s*\|\s*(\d{1,2}:\d{2}(?::\d{2})?))?\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const matched = matchCallTitleForCitation(match[1], calls, callByLower);
    if (!matched) continue;

    if (match.index > lastIndex) {
      parts.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    parts.push({
      kind: 'citation',
      callId: matched.id,
      callTitle: matched.title,
      timestampSec: match[2] ? parseClockToSec(match[2]) : undefined,
      raw: match[0],
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ kind: 'text', value: text.slice(lastIndex) });
  }
  return parts;
}

const CJK_CHAR_RE =
  /[\u3000-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const CLOSING_PUNCT_RE = /^[.,!?;:)\]}]/;

export function mergeCaptionText(prev: string, next: string): string {
  const a = prev.trimEnd();
  const b = next.trimStart();
  if (!a) return b;
  if (!b) return a;
  const lastChar = a[a.length - 1];
  const firstChar = b[0];
  if (CJK_CHAR_RE.test(lastChar) || CJK_CHAR_RE.test(firstChar) || CLOSING_PUNCT_RE.test(firstChar)) {
    return `${a}${b}`;
  }
  return `${a} ${b}`;
}

export function estimateLiveTranslateTokens(durationSec: number): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} {
  const safeSec = Math.max(1, Math.round(durationSec));
  const inputTokens = safeSec * 32;
  const outputTokens = safeSec * 32;
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
  };
}

export function pcmFloat32ToInt16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === 'function') return btoa(binary);
  return Buffer.from(bytes).toString('base64');
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  let binary = '';
  if (typeof atob === 'function') {
    binary = atob(base64);
  } else {
    binary = Buffer.from(base64, 'base64').toString('binary');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return samples;
}
