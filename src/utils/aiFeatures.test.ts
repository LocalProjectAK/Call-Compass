import assert from 'node:assert/strict';
import test from 'node:test';
import type { CallRecord } from '../types';
import {
  buildEmbeddingDigest,
  buildLibraryContext,
  cosineSimilarity,
  estimateLiveTranslateTokens,
  extractLibraryCitations,
  hashString,
  mapUrgencyIndexToLevel,
  mergeCaptionText,
  parseLibraryAnswerParts,
  pcm16Base64ToFloat32,
  pcmFloat32ToInt16Base64,
  rankRelatedCalls,
} from './aiFeatures';

function makeCall(overrides: Partial<CallRecord> = {}): CallRecord {
  return {
    id: overrides.id || 'c1',
    title: overrides.title || 'Weekly Planning Sync',
    callType: overrides.callType || 'meeting',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    durationSec: 120,
    audioFileName: 'sync.mp3',
    audioMimeType: 'audio/mp3',
    audioSizeBytes: 1024,
    hasAudioBlob: false,
    processingMode: 'cloud',
    language: 'English',
    status: 'ready',
    speakers: [{ id: 's1', label: 'Alex', role: 'other' }],
    segments: [
      { id: 'seg1', startSec: 15, endSec: 30, speakerId: 's1', text: 'Ship the beta on Friday.' },
    ],
    events: [],
    coaching: {
      summary: '',
      discoveryDepthNote: '',
      nextStepNote: '',
      wins: [],
      opportunities: [],
    },
    chatHistory: [],
    undoStack: [],
    tokensUsed: 0,
    ...overrides,
  };
}

test('cosineSimilarity handles identical, orthogonal, and mismatched vectors', () => {
  assert.equal(cosineSimilarity([1, 2, 3], [1, 2, 3]).toFixed(5), '1.00000');
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
});

test('hashString is deterministic and sensitive to edits', () => {
  const a = hashString('hello world');
  const b = hashString('hello world');
  const c = hashString('hello world!');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 8);
});

test('buildEmbeddingDigest includes title, tags, summary, and transcript', () => {
  const call = makeCall({
    tags: ['Work', 'Planning'],
    audioSummary: {
      headline: 'Launch date confirmed',
      tldr: 'Team agreed on Friday beta release.',
      keyPoints: [],
      decisions: [],
      actionItems: ['Email QA team'],
      openQuestions: [],
      highlights: [],
      depth: 'balanced',
      source: 'cloud',
      modelLabel: 'test',
      consentGrantedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  });
  const digest = buildEmbeddingDigest(call);
  assert.match(digest, /Weekly Planning Sync/);
  assert.match(digest, /Work, Planning/);
  assert.match(digest, /Friday beta release/);
  assert.match(digest, /Email QA team/);
  assert.match(digest, /Ship the beta on Friday/);
});

test('rankRelatedCalls filters baseline noise, excludes self and private calls, and respects relative gap', () => {
  const target = makeCall({
    id: 'target',
    embedding: { vector: [1, 0, 0], contentHash: 'a', model: 'm', updatedAt: 't' },
  });
  const veryClose = makeCall({
    id: 'close',
    title: 'Very Close',
    embedding: { vector: [0.95, 0.31, 0], contentHash: 'b', model: 'm', updatedAt: 't' },
  });
  const goodMatch = makeCall({
    id: 'good',
    title: 'Good Match',
    embedding: { vector: [0.82, 0.57, 0], contentHash: 'c', model: 'm', updatedAt: 't' },
  });
  const privateClose = makeCall({
    id: 'private',
    title: 'Private',
    excludeFromLibraryAi: true,
    embedding: { vector: [0.99, 0.05, 0], contentHash: 'p', model: 'm', updatedAt: 't' },
  });
  // ~0.66 cosine similarity baseline (common for unrelated gemini-embedding-2 docs)
  const baselineNoise = makeCall({
    id: 'baseline',
    title: 'Baseline Noise',
    embedding: { vector: [0.66, 0.75, 0], contentHash: 'd', model: 'm', updatedAt: 't' },
  });
  const ranked = rankRelatedCalls(target, [target, goodMatch, baselineNoise, privateClose, veryClose], 3);
  assert.deepEqual(
    ranked.map((r) => r.call.id),
    ['close', 'good']
  );
  assert.ok(ranked[0].similarity > ranked[1].similarity);
  assert.deepEqual(rankRelatedCalls(privateClose, [target, veryClose], 3), []);
});

test('mapUrgencyIndexToLevel maps continuous rubric scores accurately', () => {
  assert.deepEqual(mapUrgencyIndexToLevel(0.2), { level: 'routine', label: 'Routine' });
  assert.deepEqual(mapUrgencyIndexToLevel(1.0), { level: 'upcoming', label: 'Upcoming' });
  assert.deepEqual(mapUrgencyIndexToLevel(1.8), {
    level: 'time_sensitive',
    label: 'Time-sensitive',
  });
  assert.deepEqual(mapUrgencyIndexToLevel(2.7), { level: 'urgent', label: 'Urgent' });
});

test('buildLibraryContext formats ready recordings and ignores drafts and private calls', () => {
  const ready = makeCall({ id: 'r1', title: 'Alpha Call', tags: ['Work'] });
  const queued = makeCall({ id: 'q1', title: 'Queued Call', status: 'queued' });
  const priv = makeCall({ id: 'p1', title: 'Private Call', excludeFromLibraryAi: true });
  const ctx = buildLibraryContext([ready, queued, priv]);
  assert.match(ctx, /Alpha Call/);
  assert.match(ctx, /\[00:15\] Alex: Ship the beta on Friday\./);
  assert.doesNotMatch(ctx, /Queued Call/);
  assert.doesNotMatch(ctx, /Private Call/);
});

test('extractLibraryCitations parses title and timestamp references and deduplicates', () => {
  const calls = [
    makeCall({ id: 'a1', title: 'Doctor Check-in' }),
    makeCall({ id: 'b2', title: 'Biology Lecture' }),
  ];
  const text =
    'Take iron daily [Doctor Check-in | 01:05], and review cell division [Biology Lecture | 00:42]. Repeated [Doctor Check-in | 01:05].';
  const citations = extractLibraryCitations(text, calls);
  assert.deepEqual(citations, [
    { callId: 'a1', callTitle: 'Doctor Check-in', timestampSec: 65 },
    { callId: 'b2', callTitle: 'Biology Lecture', timestampSec: 42 },
  ]);
});

test('PCM float32 <-> int16 base64 round-trip preserves signal shape within 16-bit precision', () => {
  const input = new Float32Array([-1.0, -0.5, 0, 0.25, 0.5, 0.99]);
  const b64 = pcmFloat32ToInt16Base64(input);
  const output = pcm16Base64ToFloat32(b64);
  assert.equal(output.length, input.length);
  for (let i = 0; i < input.length; i++) {
    assert.ok(Math.abs(output[i] - input[i]) < 0.001, `Mismatch at ${i}: ${output[i]} vs ${input[i]}`);
  }
});

test('mergeCaptionText avoids spaces inside CJK text while preserving Latin spacing', () => {
  assert.equal(mergeCaptionText('你好', '世界'), '你好世界');
  assert.equal(mergeCaptionText('今天天气', '很好。'), '今天天气很好。');
  assert.equal(mergeCaptionText('Hello', 'world'), 'Hello world');
  assert.equal(mergeCaptionText('Xin chào', 'bạn'), 'Xin chào bạn');
  assert.equal(mergeCaptionText('Hello', ', world'), 'Hello, world');
  assert.equal(mergeCaptionText('', '你好'), '你好');
});

test('parseLibraryAnswerParts replaces matched citation brackets with structured inline links', () => {
  const calls = [
    makeCall({ id: 'a1', title: 'Doctor Check-in' }),
    makeCall({ id: 'b2', title: 'Biology Lecture' }),
  ];
  const parts = parseLibraryAnswerParts(
    'Take iron daily [Doctor Check-in | 01:05] and note [unknown tag].',
    calls
  );
  assert.deepEqual(parts, [
    { kind: 'text', value: 'Take iron daily ' },
    {
      kind: 'citation',
      callId: 'a1',
      callTitle: 'Doctor Check-in',
      timestampSec: 65,
      raw: '[Doctor Check-in | 01:05]',
    },
    { kind: 'text', value: ' and note [unknown tag].' },
  ]);
});

test('estimateLiveTranslateTokens scales linearly with session seconds', () => {
  const est = estimateLiveTranslateTokens(10);
  assert.equal(est.inputTokens, 320);
  assert.equal(est.outputTokens, 320);
  assert.equal(est.totalTokens, 640);
  assert.equal(estimateLiveTranslateTokens(0).totalTokens, 64);
});
