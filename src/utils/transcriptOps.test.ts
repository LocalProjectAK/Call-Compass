import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CallRecord, Speaker, TranscriptSegment } from '../types';
import {
  formatSrtTimestamp,
  formatTranscriptMarkdown,
  formatTranscriptSrt,
  formatTranscriptVtt,
  formatVttTimestamp,
  mergeSegmentWithNext,
  splitSegmentAtCursor,
} from './transcriptOps';

const speakers: Speaker[] = [
  { id: 's1', label: 'Alex', role: 'other' },
  { id: 's2', label: 'Maya', role: 'other' },
];

const sampleSegments: TranscriptSegment[] = [
  {
    id: 'seg-1',
    speakerId: 's1',
    startSec: 0,
    endSec: 12,
    text: 'Let us review the project schedule before Friday.',
    translatedText: 'Let us check the timeline ahead of Friday.',
  },
  {
    id: 'seg-2',
    speakerId: 's2',
    startSec: 12,
    endSec: 25,
    text: 'Sounds good, I will send the updated notes tonight.',
  },
];

function makeCall(): CallRecord {
  return {
    id: 'c1',
    title: 'Weekly Review',
    callType: 'meeting',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    durationSec: 25,
    audioFileName: 'review.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 0,
    hasAudioBlob: false,
    processingMode: 'local',
    language: 'English',
    tags: ['Work', 'Planning'],
    bookmarks: [
      {
        id: 'b1',
        timestampSec: 12,
        note: 'Confirm Friday deadline',
        createdAt: '2026-12-20T10:05:00.000Z',
      },
    ],
    status: 'ready',
    speakers,
    segments: sampleSegments,
    events: [],
    coaching: {
      summary: '',
      wins: [],
      opportunities: [],
      discoveryDepthNote: '',
      nextStepNote: '',
    },
    chatHistory: [],
    undoStack: [],
    tokensUsed: 0,
    audioSummary: {
      headline: 'Schedule alignment',
      tldr: 'Confirmed Friday review and notes follow-up.',
      keyPoints: ['Timeline reviewed'],
      decisions: ['Keep Friday launch'],
      actionItems: ['Send updated notes'],
      openQuestions: [],
      highlights: [],
      depth: 'balanced',
      source: 'local',
      modelLabel: 'Local',
      consentGrantedAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    },
    completedActionItems: { 'send updated notes': true },
  };
}

test('mergeSegmentWithNext joins text, end time, and optional translations', () => {
  const merged = mergeSegmentWithNext(sampleSegments, 'seg-1');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].startSec, 0);
  assert.equal(merged[0].endSec, 25);
  assert.equal(
    merged[0].text,
    'Let us review the project schedule before Friday. Sounds good, I will send the updated notes tonight.'
  );
  assert.equal(merged[0].translatedText, 'Let us check the timeline ahead of Friday.');

  // Merging the last segment is a no-op
  const unchanged = mergeSegmentWithNext(sampleSegments, 'seg-2');
  assert.equal(unchanged, sampleSegments);
});

test('splitSegmentAtCursor snaps to word boundary and splits duration proportionally', () => {
  const { segments: next, createdId } = splitSegmentAtCursor(sampleSegments, 'seg-1', 21);
  assert.ok(createdId);
  assert.equal(next.length, 3);
  assert.equal(next[0].startSec, 0);
  assert.equal(next[1].id, createdId);
  assert.equal(next[0].endSec, next[1].startSec);
  assert.equal(next[1].endSec, 12);
  assert.equal(
    `${next[0].text} ${next[1].text}`,
    'Let us review the project schedule before Friday.'
  );
  assert.equal(next[0].translatedText, undefined);
  assert.equal(next[1].translatedText, undefined);
});

test('formatSrtTimestamp and formatVttTimestamp format hours, minutes, seconds, ms', () => {
  assert.equal(formatSrtTimestamp(3661.25), '01:01:01,250');
  assert.equal(formatVttTimestamp(3661.25), '01:01:01.250');
  assert.equal(formatSrtTimestamp(-5), '00:00:00,000');
});

test('formatTranscriptSrt and formatTranscriptVtt emit valid subtitle cues', () => {
  const srt = formatTranscriptSrt(sampleSegments, speakers);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:12,000\nAlex: Let us review/);
  assert.match(srt, /\n\n2\n00:00:12,000 --> 00:00:25,000\nMaya: Sounds good/);

  const vtt = formatTranscriptVtt(sampleSegments, speakers);
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:12\.000\n<v Alex>Let us review/);
});

test('formatTranscriptMarkdown includes tags, summary, bookmarks, and translations', () => {
  const md = formatTranscriptMarkdown(makeCall());
  assert.match(md, /^# Weekly Review/);
  assert.match(md, /#Work, #Planning/);
  assert.match(md, /## Summary/);
  assert.match(md, /- \[x\] Send updated notes/);
  assert.match(md, /## Bookmarked Notes/);
  assert.match(md, /\*\*00:12\*\* — Confirm Friday deadline/);
  assert.match(md, /> \*English:\* Let us check the timeline ahead of Friday\./);
});
