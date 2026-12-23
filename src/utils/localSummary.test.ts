import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySummaryEdits,
  buildLocalAudioSummary,
  parseSummaryJsonFromModel,
  runLocalSummaryChat,
  splitSentences,
  tokenize,
} from './localSummary';
import type { Speaker, TranscriptSegment } from '../types';

const speakers: Speaker[] = [
  { id: 'rep', label: 'Jordan', role: 'rep' },
  { id: 'cust', label: 'Priya', role: 'customer' },
];

const segments: TranscriptSegment[] = [
  {
    id: 's1',
    startSec: 0,
    endSec: 25,
    speakerId: 'rep',
    text: 'What prompted your team to look at call review tools right now?',
  },
  {
    id: 's2',
    startSec: 25,
    endSec: 70,
    speakerId: 'cust',
    text: 'Managers spend eight hours a week auditing calls. Also legal will not approve forced cloud storage for sensitive rate sheets.',
  },
  {
    id: 's3',
    startSec: 70,
    endSec: 110,
    speakerId: 'cust',
    text: 'We would love to test a pilot with two regional leads next week.',
  },
  {
    id: 's4',
    startSec: 110,
    endSec: 140,
    speakerId: 'rep',
    text: 'I will send the pilot checklist today and schedule a review on Thursday at 10 AM.',
  },
];

test('buildLocalAudioSummary extracts structured summary respecting depth', () => {
  const concise = buildLocalAudioSummary('Ops Discovery', segments, speakers, 'concise');
  assert.equal(concise.source, 'local');
  assert.equal(concise.depth, 'concise');
  assert.equal(concise.headline, 'Ops Discovery');
  assert.ok(concise.tldr.length > 20);
  assert.ok(concise.keyPoints.length > 0 && concise.keyPoints.length <= 3);
  assert.ok(concise.actionItems.length > 0);
  assert.ok(concise.openQuestions.length > 0);
  assert.ok(concise.highlights.length <= 2);

  const detailed = buildLocalAudioSummary('Ops Discovery', segments, speakers, 'detailed');
  assert.ok(detailed.highlights.length >= concise.highlights.length);
});

test('buildLocalAudioSummary handles empty segments gracefully', () => {
  const empty = buildLocalAudioSummary('Empty Call', [], speakers, 'balanced');
  assert.equal(empty.headline, 'Empty Call');
  assert.equal(empty.keyPoints.length, 0);
  assert.equal(empty.highlights.length, 0);
  assert.ok(empty.tldr.includes('No spoken words'));
});

test('runLocalSummaryChat answers factual questions with timestamp citations', () => {
  const summary = buildLocalAudioSummary('Ops Discovery', segments, speakers, 'balanced');
  const res = runLocalSummaryChat('What did Priya say about legal approval?', summary, speakers, segments);
  assert.equal(res.proposedEdits.length, 0);
  assert.ok(res.citations.includes(25));
  assert.ok(res.reply.toLowerCase().includes('legal'));
});

test('runLocalSummaryChat proposes phrase replacement and applies immutably', () => {
  const summary = buildLocalAudioSummary('Ops Discovery', segments, speakers, 'balanced');
  const res = runLocalSummaryChat('change "two regional leads" to "three regional leads"', summary, speakers, segments);
  assert.ok(res.proposedEdits.length >= 1);

  const before = JSON.stringify(summary);
  const updated = applySummaryEdits(summary, res.proposedEdits);
  assert.equal(JSON.stringify(summary), before, 'original summary must not mutate');
  assert.ok(JSON.stringify(updated).includes('three regional leads'));
});

test('runLocalSummaryChat supports adding, updating, and removing summary items', () => {
  const summary = buildLocalAudioSummary('Ops Discovery', segments, speakers, 'balanced');

  const addRes = runLocalSummaryChat('add action item: Share offline privacy brief with Legal', summary, speakers, segments);
  assert.equal(addRes.proposedEdits.length, 1);
  assert.equal(addRes.proposedEdits[0].action, 'add_item');
  const afterAdd = applySummaryEdits(summary, addRes.proposedEdits);
  assert.equal(afterAdd.actionItems.length, summary.actionItems.length + 1);

  const updRes = runLocalSummaryChat('update headline to Northstar Legal Review', afterAdd, speakers, segments);
  assert.equal(updRes.proposedEdits[0].field, 'headline');
  const afterUpd = applySummaryEdits(afterAdd, updRes.proposedEdits);
  assert.equal(afterUpd.headline, 'Northstar Legal Review');

  const rmRes = runLocalSummaryChat(`remove action item ${afterUpd.actionItems.length}`, afterUpd, speakers, segments);
  assert.equal(rmRes.proposedEdits[0].action, 'remove_item');
  const afterRm = applySummaryEdits(afterUpd, rmRes.proposedEdits);
  assert.equal(afterRm.actionItems.length, summary.actionItems.length);
});

test('tokenize preserves German umlauts, Vietnamese diacritics, and Chinese bigrams', () => {
  const de = tokenize('Prüfung größer Straße und Lösung');
  assert.ok(de.includes('prüfung'));
  assert.ok(de.includes('größer'));
  assert.ok(de.includes('straße'));
  assert.ok(de.includes('lösung'));

  const vi = tokenize('Ôn tập kiểm tra tuần tới nhé');
  assert.ok(vi.includes('ôn'));
  assert.ok(vi.includes('tập'));
  assert.ok(vi.includes('kiểm'));
  assert.ok(vi.includes('tuần'));

  const zh = tokenize('语音笔记总结功能');
  assert.ok(zh.includes('语音'));
  assert.ok(zh.includes('笔记'));
  assert.ok(zh.includes('总结'));
});

test('splitSentences handles Chinese full-width punctuation without trailing spaces', () => {
  const zh = splitSentences('大家好。今天我们讨论新版本！有没有问题？');
  assert.equal(zh.length, 3);
  assert.equal(zh[0], '大家好。');
  assert.equal(zh[1], '今天我们讨论新版本！');
  assert.equal(zh[2], '有没有问题？');
});

test('parseSummaryJsonFromModel parses clean JSON, fenced JSON, preamble text, and rejects invalid output', () => {
  const rawFenced = `Here is the summary:\n\`\`\`json\n{"headline":"Sprint Review","tldr":"Team shipped search fixes.","keyPoints":["Search faster"],"decisions":["Ship Friday"],"actionItems":["Verify mobile"],"openQuestions":["Need tablet check?"],"highlights":[{"timestampSec":999,"label":"Launch","quote":"Ship Friday."}]}\n\`\`\``;
  const parsed = parseSummaryJsonFromModel(
    rawFenced,
    'Fallback',
    segments,
    'balanced',
    'Qwen2.5 1.5B Instruct (Balanced)',
    'English'
  );
  assert.equal(parsed.headline, 'Sprint Review');
  assert.equal(parsed.source, 'local');
  assert.equal(parsed.outputLanguage, 'English');
  assert.equal(parsed.highlights[0].timestampSec, 140, 'clamps highlight timestamps to recording duration');

  assert.throws(
    () => parseSummaryJsonFromModel('not json at all', 'Fallback', segments, 'balanced', 'Qwen', 'English'),
    /valid structured summary JSON/i
  );
});
