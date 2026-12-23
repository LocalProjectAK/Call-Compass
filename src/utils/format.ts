import type { Speaker, TranscriptSegment } from '../types';

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? Math.round(val) : val.toFixed(1)} ${units[exp]}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(n || 0));
}

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function formatRelativeDate(iso: string): string {
  try {
    const d = new Date(iso);
    const diffMs = Date.now() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return 'Yesterday';
    if (diffDay < 7) return `${diffDay}d ago`;
    return formatShortDate(iso);
  } catch {
    return '';
  }
}

export interface TalkRatioEntry {
  speaker: Speaker;
  seconds: number;
  percentage: number;
  wordCount: number;
  turnCount: number;
}

export function computeTalkRatios(
  speakers: Speaker[],
  segments: TranscriptSegment[]
): TalkRatioEntry[] {
  const byId = new Map<string, { seconds: number; words: number; turns: number }>();
  for (const s of speakers) {
    byId.set(s.id, { seconds: 0, words: 0, turns: 0 });
  }

  let totalSec = 0;
  for (const seg of segments) {
    const dur = Math.max(0.5, seg.endSec - seg.startSec);
    totalSec += dur;
    const prev = byId.get(seg.speakerId) || { seconds: 0, words: 0, turns: 0 };
    prev.seconds += dur;
    prev.words += seg.text.trim() ? seg.text.trim().split(/\s+/).length : 0;
    prev.turns += 1;
    byId.set(seg.speakerId, prev);
  }

  return speakers.map((speaker) => {
    const stat = byId.get(speaker.id) || { seconds: 0, words: 0, turns: 0 };
    return {
      speaker,
      seconds: stat.seconds,
      percentage: totalSec > 0 ? Math.round((stat.seconds / totalSec) * 100) : 0,
      wordCount: stat.words,
      turnCount: stat.turns,
    };
  });
}

export async function getAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const cleanup = () => {
      URL.revokeObjectURL(url);
      audio.src = '';
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 60;
      cleanup();
      resolve(Math.round(dur));
    };
    audio.onerror = () => {
      cleanup();
      resolve(60);
    };
    audio.src = url;
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function parseTimestampToSec(raw: string): number | null {
  const m = raw.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hrs = m[1] ? parseInt(m[1], 10) : 0;
  const mins = parseInt(m[2], 10);
  const secs = parseInt(m[3], 10);
  return hrs * 3600 + mins * 60 + secs;
}

export function escapeCsvField(val: string): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
