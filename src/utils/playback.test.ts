import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYBACK_SPEED,
  MIN_PLAYBACK_SPEED,
  clampPlaybackSpeed,
  findMatchingVoicesForLocale,
  findSegmentAtTime,
  formatPlaybackSpeed,
  isCjkText,
  sliceSegmentTextFromTime,
  stepPlaybackSpeed,
} from './playback';
import type { TranscriptSegment } from '../types';

const sampleSegments: TranscriptSegment[] = [
  {
    id: 'seg-1',
    startSec: 0,
    endSec: 20,
    speakerId: 'spk-1',
    text: 'One two three four five six seven eight nine ten',
  },
  {
    id: 'seg-2',
    startSec: 30,
    endSec: 50,
    speakerId: 'spk-2',
    text: 'Follow up on Tuesday morning at ten o clock',
  },
];

test('stepPlaybackSpeed moves exactly in 0.05 increments without float drift', () => {
  assert.equal(stepPlaybackSpeed(1, 1), 1.05);
  assert.equal(stepPlaybackSpeed(1.05, 1), 1.1);
  assert.equal(stepPlaybackSpeed(1, -1), 0.95);
  assert.equal(stepPlaybackSpeed(0.95, -1), 0.9);
  assert.equal(stepPlaybackSpeed(1.1, 1), 1.15);
  assert.equal(formatPlaybackSpeed(1), '1.00×');
  assert.equal(formatPlaybackSpeed(1.05), '1.05×');
  assert.equal(formatPlaybackSpeed(0.95), '0.95×');
});

test('clampPlaybackSpeed respects lower and upper bounds cleanly', () => {
  assert.equal(clampPlaybackSpeed(0.1), MIN_PLAYBACK_SPEED);
  assert.equal(stepPlaybackSpeed(MIN_PLAYBACK_SPEED, -1), MIN_PLAYBACK_SPEED);
  assert.equal(clampPlaybackSpeed(4.5), MAX_PLAYBACK_SPEED);
  assert.equal(stepPlaybackSpeed(MAX_PLAYBACK_SPEED, 1), MAX_PLAYBACK_SPEED);
  assert.equal(clampPlaybackSpeed(Number.NaN), 1);
});

test('findSegmentAtTime returns active or next upcoming segment for random clicks', () => {
  assert.equal(findSegmentAtTime(sampleSegments, 5)?.id, 'seg-1');
  assert.equal(findSegmentAtTime(sampleSegments, 24)?.id, 'seg-2');
  assert.equal(findSegmentAtTime(sampleSegments, 45)?.id, 'seg-2');
  assert.equal(findSegmentAtTime(sampleSegments, 60), null);
});

test('sliceSegmentTextFromTime starts mid-sentence proportional to timeline position', () => {
  assert.equal(
    sliceSegmentTextFromTime(sampleSegments[0], 0),
    sampleSegments[0].text
  );
  const mid = sliceSegmentTextFromTime(sampleSegments[0], 10);
  assert.equal(mid, 'six seven eight nine ten');
});

test('sliceSegmentTextFromTime slices CJK text by character position', () => {
  const zhSeg: TranscriptSegment = {
    id: 'zh-1',
    startSec: 0,
    endSec: 10,
    speakerId: 'spk-1',
    text: '你好欢迎使用语音笔记功能',
  };
  assert.equal(isCjkText(zhSeg.text), true);
  assert.equal(isCjkText('Hello world'), false);
  assert.equal(sliceSegmentTextFromTime(zhSeg, 0), zhSeg.text);
  const sliced = sliceSegmentTextFromTime(zhSeg, 5);
  assert.ok(sliced.length < zhSeg.text.length && sliced.length > 0);
  assert.equal(sliced, '语音笔记功能');
});

test('findMatchingVoicesForLocale prioritizes exact region then base language', () => {
  const mockVoices = [
    { lang: 'en-US', name: 'English US' },
    { lang: 'de-AT', name: 'German AT' },
    { lang: 'de-DE', name: 'German DE' },
    { lang: 'zh-TW', name: 'Chinese TW' },
  ] as unknown as SpeechSynthesisVoice[];

  const deMatches = findMatchingVoicesForLocale(mockVoices, 'de-DE');
  assert.equal(deMatches.length, 2);
  assert.equal(deMatches[0].name, 'German DE');

  const viMatches = findMatchingVoicesForLocale(mockVoices, 'vi-VN');
  assert.equal(viMatches.length, 0);

  const zhMatches = findMatchingVoicesForLocale(mockVoices, 'zh-CN');
  assert.equal(zhMatches.length, 1);
  assert.equal(zhMatches[0].lang, 'zh-TW');
});
