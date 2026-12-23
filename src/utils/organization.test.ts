import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AudioSummaryRecord, CallRecord } from '../types';
import {
  filterAndSortCalls,
  formatActionItemsForCopy,
  formatSummaryForCopy,
  getActionItemKey,
  getAllTags,
  normalizeTag,
} from './organization';

function makeCall(overrides: Partial<CallRecord>): CallRecord {
  return {
    id: overrides.id || 'c1',
    title: overrides.title || 'Sample',
    callType: overrides.callType || 'meeting',
    createdAt: overrides.createdAt || '2026-12-20T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-20T10:00:00.000Z',
    durationSec: 120,
    audioFileName: 'a.wav',
    audioMimeType: 'audio/wav',
    audioSizeBytes: 0,
    hasAudioBlob: false,
    processingMode: 'local',
    language: overrides.language || 'English',
    status: 'ready',
    speakers: overrides.speakers || [{ id: 's1', label: 'Alex', role: 'other' }],
    segments: [],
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
    pinned: overrides.pinned,
    focusNote: overrides.focusNote,
    tags: overrides.tags,
    bookmarks: overrides.bookmarks,
  };
}

test('filterAndSortCalls puts pinned items first and filters by type, language, and query', () => {
  const calls = [
    makeCall({
      id: 'en-new',
      title: 'Weekly sync',
      callType: 'meeting',
      language: 'English',
      createdAt: '2026-12-20T12:00:00.000Z',
    }),
    makeCall({
      id: 'de-pin',
      title: 'Sprint Review',
      callType: 'meeting',
      language: 'German',
      pinned: true,
      createdAt: '2026-12-20T09:00:00.000Z',
    }),
    makeCall({
      id: 'vi-study',
      title: 'Sinh hoc tuan 4',
      callType: 'study',
      language: 'Vietnamese',
      focusNote: 'Cell respiration notes',
      createdAt: '2026-12-20T11:00:00.000Z',
    }),
  ];

  const all = filterAndSortCalls(calls, {
    query: '',
    typeFilter: 'all',
    languageFilter: 'all',
    pinnedOnly: false,
  });
  assert.deepEqual(
    all.map((c) => c.id),
    ['de-pin', 'en-new', 'vi-study']
  );

  const pinned = filterAndSortCalls(calls, {
    query: '',
    typeFilter: 'all',
    languageFilter: 'all',
    pinnedOnly: true,
  });
  assert.deepEqual(
    pinned.map((c) => c.id),
    ['de-pin']
  );

  const viStudy = filterAndSortCalls(calls, {
    query: 'respiration',
    typeFilter: 'study',
    languageFilter: 'vietnamese',
    pinnedOnly: false,
  });
  assert.deepEqual(
    viStudy.map((c) => c.id),
    ['vi-study']
  );
});

test('normalizeTag, getAllTags, tag filtering, and bookmark search work together', () => {
  assert.equal(normalizeTag('  ##Study   Notes  '), 'Study Notes');

  const calls = [
    makeCall({
      id: 'c1',
      title: 'Bio Lecture',
      tags: ['Study', 'Biology'],
      bookmarks: [
        {
          id: 'b1',
          timestampSec: 30,
          note: 'Midterm formula here',
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      ],
    }),
    makeCall({
      id: 'c2',
      title: 'Team Standup',
      tags: ['Work', 'study'],
    }),
  ];

  assert.deepEqual(getAllTags(calls), ['Biology', 'Study', 'Work']);

  const byTag = filterAndSortCalls(calls, {
    query: '',
    typeFilter: 'all',
    languageFilter: 'all',
    tagFilter: 'work',
    pinnedOnly: false,
  });
  assert.deepEqual(
    byTag.map((c) => c.id),
    ['c2']
  );

  const byBookmark = filterAndSortCalls(calls, {
    query: 'midterm',
    typeFilter: 'all',
    languageFilter: 'all',
    pinnedOnly: false,
  });
  assert.deepEqual(
    byBookmark.map((c) => c.id),
    ['c1']
  );
});

test('getActionItemKey normalizes whitespace and casing', () => {
  assert.equal(getActionItemKey('  Send   Follow-Up Email '), 'send follow-up email');
});

test('formatActionItemsForCopy and formatSummaryForCopy include checkbox states', () => {
  const items = ['Send recap', 'Book next call'];
  const completed = { [getActionItemKey('Send recap')]: true };
  assert.equal(
    formatActionItemsForCopy(items, completed),
    '- [x] Send recap\n- [ ] Book next call'
  );

  const summary: AudioSummaryRecord = {
    headline: 'Quick check-in',
    tldr: 'Aligned on next steps.',
    keyPoints: ['Timeline confirmed'],
    decisions: ['Ship Friday'],
    actionItems: items,
    openQuestions: ['Need QA sign-off?'],
    highlights: [],
    depth: 'balanced',
    source: 'local',
    modelLabel: 'Local',
    consentGrantedAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  };
  const formatted = formatSummaryForCopy('Project Alpha', summary, completed);
  assert.match(formatted, /Project Alpha — Quick check-in/);
  assert.match(formatted, /- \[x\] Send recap/);
  assert.match(formatted, /- \[ \] Book next call/);
  assert.match(formatted, /Decisions:/);
  assert.match(formatted, /Open Questions:/);
});
