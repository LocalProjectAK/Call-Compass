import type { TranscriptSegment } from '../types';

export const MIN_PLAYBACK_SPEED = 0.25;
export const MAX_PLAYBACK_SPEED = 3.0;
export const PLAYBACK_SPEED_STEP = 0.05;

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff]/;

export function isCjkText(text: string): boolean {
  return CJK_REGEX.test(text);
}

/**
 * Clamps speed to [0.25, 3.00] and snaps cleanly to 0.05 increments
 * so floating-point arithmetic never displays values like 1.0500000000000003.
 */
export function clampPlaybackSpeed(raw: number): number {
  if (!Number.isFinite(raw)) return 1;
  const clamped = Math.max(MIN_PLAYBACK_SPEED, Math.min(MAX_PLAYBACK_SPEED, raw));
  return Math.round(clamped * 20) / 20;
}

export function stepPlaybackSpeed(current: number, deltaSteps: number): number {
  const base = clampPlaybackSpeed(current);
  return clampPlaybackSpeed(base + deltaSteps * PLAYBACK_SPEED_STEP);
}

export function formatPlaybackSpeed(speed: number): string {
  return `${clampPlaybackSpeed(speed).toFixed(2)}×`;
}

export function findSegmentAtTime(
  segments: TranscriptSegment[],
  sec: number
): TranscriptSegment | null {
  if (segments.length === 0) return null;
  const active = segments.find((s) => sec >= s.startSec && sec < s.endSec);
  if (active) return active;
  const upcoming = segments.find((s) => s.startSec >= sec);
  return upcoming || null;
}

/**
 * Estimates where inside a transcript segment to begin speaking when the user
 * clicks mid-segment on the timeline, so playback continues naturally from that point.
 * Handles both space-delimited languages (EN, DE, VI) and unspaced CJK text (ZH).
 */
export function sliceSegmentTextFromTime(
  segment: TranscriptSegment,
  sec: number
): string {
  const text = segment.text.trim();
  if (!text) return '';
  if (sec <= segment.startSec + 0.25) return text;

  const duration = Math.max(1, segment.endSec - segment.startSec);
  const progress = Math.max(0, Math.min(0.95, (sec - segment.startSec) / duration));

  if (isCjkText(text)) {
    const chars = Array.from(text);
    if (chars.length <= 4) return text;
    const startIdx = Math.min(chars.length - 1, Math.floor(progress * chars.length));
    return chars.slice(startIdx).join('').trim() || text;
  }

  const words = text.split(/\s+/);
  if (words.length <= 2) return text;

  const startIndex = Math.min(words.length - 1, Math.floor(progress * words.length));
  return words.slice(startIndex).join(' ');
}

export interface SpeechVoiceLike {
  lang: string;
  name?: string;
}

export function findMatchingVoicesForLocale<T extends SpeechVoiceLike>(
  voices: T[],
  locale: string
): T[] {
  const target = locale.toLowerCase().replace(/_/g, '-');
  const prefix = target.split('-')[0];
  const exact: T[] = [];
  const regional: T[] = [];

  for (const v of voices) {
    const vl = (v.lang || '').toLowerCase().replace(/_/g, '-');
    if (vl === target) {
      exact.push(v);
    } else if (vl.startsWith(`${prefix}-`) || vl === prefix) {
      regional.push(v);
    }
  }

  return [...exact, ...regional];
}
