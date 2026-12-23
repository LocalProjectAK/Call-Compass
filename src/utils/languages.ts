export type SupportedLanguageId = 'english' | 'german' | 'vietnamese' | 'chinese';

export interface SupportedLanguageMeta {
  id: SupportedLanguageId;
  label: string;
  isoCode: string;
  speechLocale: string;
  whisperName: SupportedLanguageId;
  scriptHint: string;
}

export const SUPPORTED_LANGUAGES: readonly SupportedLanguageMeta[] = [
  {
    id: 'english',
    label: 'English',
    isoCode: 'en',
    speechLocale: 'en-US',
    whisperName: 'english',
    scriptHint: 'Standard English spelling and punctuation.',
  },
  {
    id: 'german',
    label: 'German',
    isoCode: 'de',
    speechLocale: 'de-DE',
    whisperName: 'german',
    scriptHint: 'Preserve German umlauts (ä, ö, ü, ß) and noun capitalization.',
  },
  {
    id: 'vietnamese',
    label: 'Vietnamese',
    isoCode: 'vi',
    speechLocale: 'vi-VN',
    whisperName: 'vietnamese',
    scriptHint: 'Preserve all Vietnamese tonal diacritics accurately.',
  },
  {
    id: 'chinese',
    label: 'Chinese',
    isoCode: 'zh',
    speechLocale: 'zh-CN',
    whisperName: 'chinese',
    scriptHint: 'Transcribe in natural Chinese characters with Chinese punctuation.',
  },
] as const;

export function normalizeLanguageId(input?: string): SupportedLanguageId {
  const raw = (input || '').trim().toLowerCase();
  if (raw === 'german' || raw === 'de' || raw.startsWith('de-') || raw === 'deutsch') {
    return 'german';
  }
  if (
    raw === 'vietnamese' ||
    raw === 'vi' ||
    raw.startsWith('vi-') ||
    raw === 'tiếng việt' ||
    raw === 'tieng viet'
  ) {
    return 'vietnamese';
  }
  if (
    raw === 'chinese' ||
    raw === 'zh' ||
    raw.startsWith('zh-') ||
    raw === 'mandarin' ||
    raw === 'cantonese' ||
    raw === '中文'
  ) {
    return 'chinese';
  }
  return 'english';
}

export function getLanguageMeta(input?: string): SupportedLanguageMeta {
  const id = normalizeLanguageId(input);
  return SUPPORTED_LANGUAGES.find((l) => l.id === id) || SUPPORTED_LANGUAGES[0];
}

export function getLanguageLabel(input?: string): string {
  return getLanguageMeta(input).label;
}
