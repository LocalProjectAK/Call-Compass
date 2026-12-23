import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEventMeta,
  getPresetMeta,
  isSalesCallType,
  normalizeCallType,
} from './recordingPresets';
import { buildLocalCallAnalysis } from './localCoaching';
import type { Speaker, TranscriptSegment } from '../types';

const everydaySpeakers: Speaker[] = [
  { id: 'me', label: 'Alex (Me)', role: 'other' },
  { id: 'dr', label: 'Dr. Patel', role: 'other' },
];

const everydaySegments: TranscriptSegment[] = [
  {
    id: 'e1',
    startSec: 0,
    endSec: 25,
    speakerId: 'dr',
    text: 'How has the morning nasal spray been working over the past three weeks?',
  },
  {
    id: 'e2',
    startSec: 25,
    endSec: 65,
    speakerId: 'me',
    text: 'Much better, though I had mild dryness problem after the evening dose.',
  },
  {
    id: 'e3',
    startSec: 65,
    endSec: 110,
    speakerId: 'dr',
    text: 'Let us decide to drop down to one spray every morning and follow up next month.',
  },
  {
    id: 'e4',
    startSec: 110,
    endSec: 145,
    speakerId: 'dr',
    text: 'I will send the refill to Oak Street Pharmacy so you can pick it up tomorrow.',
  },
];

const salesSpeakers: Speaker[] = [
  { id: 'rep', label: 'Jordan', role: 'rep' },
  { id: 'cust', label: 'Priya', role: 'customer' },
];

const salesSegments: TranscriptSegment[] = [
  {
    id: 's1',
    startSec: 0,
    endSec: 30,
    speakerId: 'rep',
    text: 'What prompted your team to look at call review tools this quarter?',
  },
  {
    id: 's2',
    startSec: 30,
    endSec: 75,
    speakerId: 'cust',
    text: 'Onboarding takes six weeks and legal is worried about cloud storage.',
  },
  {
    id: 's3',
    startSec: 75,
    endSec: 120,
    speakerId: 'cust',
    text: 'We would love to run a pilot next week with two leads.',
  },
  {
    id: 's4',
    startSec: 120,
    endSec: 150,
    speakerId: 'rep',
    text: 'I will send the checklist and schedule Thursday at 10 AM.',
  },
];

test('normalizeCallType preserves legacy sales values and everyday presets', () => {
  assert.equal(normalizeCallType('mixed'), 'sales');
  assert.equal(normalizeCallType('discovery'), 'sales');
  assert.equal(normalizeCallType('appointment'), 'appointment');
  assert.equal(normalizeCallType('study'), 'study');
  assert.equal(normalizeCallType(undefined), 'auto');
  assert.equal(isSalesCallType('mixed'), true);
  assert.equal(isSalesCallType('sales'), true);
  assert.equal(isSalesCallType('appointment'), false);
  assert.equal(isSalesCallType('personal'), false);
});

test('getEventMeta switches cleanly between everyday and sales wording', () => {
  assert.equal(getEventMeta('objection', 'appointment').label, 'Concern');
  assert.equal(getEventMeta('objection', 'sales').label, 'Objection');
  assert.equal(getEventMeta('pain_point', 'meeting').label, 'Issue raised');
  assert.equal(getEventMeta('pain_point', 'sales').label, 'Pain point');
  assert.equal(getEventMeta('buying_signal', 'personal').label, 'Positive moment');
  assert.equal(getEventMeta('buying_signal', 'sales').label, 'Buying signal');
  assert.equal(getPresetMeta('appointment').timelineTitle, 'Visit Timeline');
  assert.equal(getPresetMeta('sales').timelineTitle, 'Engagement Timeline');
});

test('buildLocalCallAnalysis emits everyday moments without sales opportunities', () => {
  const result = buildLocalCallAnalysis(
    everydaySegments,
    everydaySpeakers,
    'appointment',
    'dosage changes'
  );
  assert.equal(result.coaching.opportunities.length, 0);
  assert.ok(result.coaching.summary.includes('dosage changes'));
  assert.ok(result.events.length > 0);
  assert.ok(
    result.events.every((e) =>
      ['question', 'key_point', 'decision', 'task', 'reminder', 'highlight'].includes(e.type)
    ),
    `expected everyday event types, got: ${result.events.map((e) => e.type).join(', ')}`
  );
});

test('buildLocalCallAnalysis keeps sales coaching for sales recordings', () => {
  const result = buildLocalCallAnalysis(salesSegments, salesSpeakers, 'sales');
  assert.equal(result.coaching.wins.length, 3);
  assert.equal(result.coaching.opportunities.length, 3);
  assert.ok(result.coaching.discoveryDepthNote.length > 0);
  assert.ok(result.coaching.nextStepNote.length > 0);
});
