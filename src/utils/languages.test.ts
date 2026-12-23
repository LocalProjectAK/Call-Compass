import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_LANGUAGES,
  getLanguageLabel,
  getLanguageMeta,
  normalizeLanguageId,
} from './languages';

test('SUPPORTED_LANGUAGES contains strictly English, German, Vietnamese, and Chinese', () => {
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => l.label),
    ['English', 'German', 'Vietnamese', 'Chinese']
  );
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => l.whisperName),
    ['english', 'german', 'vietnamese', 'chinese']
  );
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => l.isoCode),
    ['en', 'de', 'vi', 'zh']
  );
});

test('normalizeLanguageId handles codes, locales, native names, and legacy values', () => {
  assert.equal(normalizeLanguageId('english'), 'english');
  assert.equal(normalizeLanguageId('en-US'), 'english');
  assert.equal(normalizeLanguageId('auto'), 'english');
  assert.equal(normalizeLanguageId('german'), 'german');
  assert.equal(normalizeLanguageId('de-DE'), 'german');
  assert.equal(normalizeLanguageId('Deutsch'), 'german');
  assert.equal(normalizeLanguageId('vietnamese'), 'vietnamese');
  assert.equal(normalizeLanguageId('vi-VN'), 'vietnamese');
  assert.equal(normalizeLanguageId('Tiếng Việt'), 'vietnamese');
  assert.equal(normalizeLanguageId('chinese'), 'chinese');
  assert.equal(normalizeLanguageId('zh-CN'), 'chinese');
  assert.equal(normalizeLanguageId('Mandarin'), 'chinese');
  assert.equal(normalizeLanguageId('中文'), 'chinese');
  assert.equal(getLanguageLabel('vi'), 'Vietnamese');
  assert.equal(getLanguageMeta('de').speechLocale, 'de-DE');
  assert.equal(getLanguageMeta('zh').speechLocale, 'zh-CN');
});
