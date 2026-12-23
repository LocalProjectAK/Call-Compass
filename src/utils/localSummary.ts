import type {
  AudioSummaryRecord,
  Speaker,
  SummaryDepth,
  SummaryEditableField,
  SummaryHighlight,
  SummaryProposedEdit,
  TranscriptSegment,
} from '../types';
import { formatTime, uid } from './format';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'was', 'were',
  'are', 'but', 'not', 'you', 'your', 'about', 'what', 'when', 'where', 'which',
  'who', 'whom', 'why', 'how', 'did', 'does', 'can', 'could', 'would', 'should',
  'will', 'just', 'like', 'some', 'any', 'into', 'they', 'them', 'their', 'there',
  'then', 'than', 'our', 'his', 'her', 'its', 'has', 'had', 'been', 'also',
  'tell', 'give', 'show', 'explain', 'summary', 'summarize', 'check', 'confirm',
  'say', 'said', 'mention', 'mentioned', 'talk', 'talked', 'discuss', 'discussed',
  'call', 'audio', 'recording', 'really', 'very', 'more', 'most', 'make', 'made',
  // Common German & Vietnamese filler words
  'der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'mit', 'für', 'von', 'auf',
  'nicht', 'ich', 'wir', 'sie', 'es', 'auch', 'noch', 'dass', 'oder', 'aber',
  'của', 'và', 'là', 'có', 'cho', 'được', 'không', 'một', 'những', 'các', 'này',
]);

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;

export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  // Split cleanly on both Western (.!?) with spaces and CJK (。！？) with or without spaces
  return normalized
    .split(/(?<=[.!?])\s+|(?<=[。！？])\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length >= (CJK_CHAR_RE.test(s) ? 4 : 12));
}

function truncateSentence(text: string, maxLen = 190): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Unicode-safe tokenizer supporting English, German umlauts (ä, ö, ü, ß),
 * Vietnamese diacritics, and Chinese character unigrams/bigrams.
 */
export function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];

  // 1) Extract contiguous CJK runs as bigrams (plus short unigrams for single-char queries)
  const cjkRuns = lower.match(/[\u4e00-\u9fff\u3400-\u4dbf]+/g) || [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.push(run);
    } else if (run.length === 2) {
      tokens.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        tokens.push(run.slice(i, i + 2));
      }
    }
  }

  // 2) Extract Unicode alphabetic/numeric words (preserves ä, ö, ü, ß, Vietnamese tones)
  const stripped = lower
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ');

  for (const word of stripped.split(/\s+/)) {
    const clean = word.replace(/^['-]+|['-]+$/g, '');
    if (clean.length >= 2 && !STOP_WORDS.has(clean)) {
      tokens.push(clean);
    }
  }

  return Array.from(new Set(tokens));
}

function buildSpeakerMap(speakers: Speaker[]): Map<string, string> {
  return new Map(speakers.map((s) => [s.id, s.label]));
}

export function buildLocalLlmSummaryPrompt(
  title: string,
  segments: TranscriptSegment[],
  speakers: Speaker[],
  depth: SummaryDepth,
  languageLabel: string,
  useTranslatedEnglish = false
): Array<{ role: 'system' | 'user'; content: string }> {
  const speakerMap = buildSpeakerMap(speakers);
  const lines = segments
    .map((seg) => {
      const m = Math.floor(seg.startSec / 60);
      const s = Math.floor(seg.startSec % 60);
      const ts = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      const sp = speakerMap.get(seg.speakerId) || 'Speaker';
      const content = useTranslatedEnglish && seg.translatedText ? seg.translatedText : seg.text;
      return `[${ts} | ${sp}]: ${content}`;
    })
    .join('\n')
    .slice(0, 7000);

  const outputLang = useTranslatedEnglish ? 'English' : languageLabel || 'English';
  const countGuide =
    depth === 'concise'
      ? '1-2 sentence tldr, 2-3 keyPoints, up to 3 actionItems'
      : depth === 'detailed'
      ? '3-4 sentence tldr, 4-6 keyPoints, all decisions, actionItems, openQuestions'
      : '2-3 sentence tldr, 3-4 keyPoints, concrete decisions, actionItems, openQuestions';

  return [
    {
      role: 'system',
      content: `You summarize audio transcripts strictly using facts stated in the transcript. Respond ONLY with valid JSON (no markdown fences, no commentary). Write every text field strictly in ${outputLang}.`,
    },
    {
      role: 'user',
      content: `Summarize "${title}" in ${outputLang}. Style: ${countGuide}.
Return JSON with exact keys:
{
  "headline": "short title in ${outputLang}",
  "tldr": "concise overview in ${outputLang}",
  "keyPoints": ["..."],
  "decisions": ["..."],
  "actionItems": ["..."],
  "openQuestions": ["..."],
  "highlights": [{"timestampSec": 0, "label": "short label", "quote": "exact quote"}]
}

Transcript:
${lines}`,
    },
  ];
}

export function parseSummaryJsonFromModel(
  rawText: string,
  fallbackTitle: string,
  segments: TranscriptSegment[],
  depth: SummaryDepth,
  modelLabel: string,
  outputLanguage: string
): AudioSummaryRecord {
  const trimmed = (rawText || '').trim();
  const strippedFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Extract outermost JSON object in case the small local LLM added brief preamble text
  const firstBrace = strippedFence.indexOf('{');
  const lastBrace = strippedFence.lastIndexOf('}');
  const jsonCandidate =
    firstBrace !== -1 && lastBrace > firstBrace
      ? strippedFence.slice(firstBrace, lastBrace + 1)
      : strippedFence;

  let parsed: Partial<{
    headline: string;
    tldr: string;
    keyPoints: unknown[];
    decisions: unknown[];
    actionItems: unknown[];
    openQuestions: unknown[];
    highlights: Array<{ timestampSec?: number; label?: string; quote?: string }>;
  }> | null = null;

  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    throw new Error('The local AI model did not return valid structured summary JSON. Try regenerating or switch to a larger tier.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('The local AI model returned an empty response. Please try again.');
  }

  const cleanList = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? arr.map((item) => String(item ?? '').trim()).filter((x) => x.length > 0).slice(0, 8)
      : [];

  const maxSec = segments.length > 0 ? Math.max(...segments.map((s) => s.endSec)) : 0;
  const nowIso = new Date().toISOString();

  const highlights: SummaryHighlight[] = Array.isArray(parsed.highlights)
    ? parsed.highlights
        .slice(0, 6)
        .map((h) => ({
          id: uid('hl'),
          timestampSec: Math.max(0, Math.min(maxSec, Math.round(Number(h?.timestampSec) || 0))),
          label: String(h?.label || 'Key moment').trim().slice(0, 80),
          quote: truncateSentence(String(h?.quote || '').trim(), 160),
        }))
        .filter((h) => h.quote.length > 0)
    : [];

  const tldr = String(parsed.tldr || '').trim();
  const keyPoints = cleanList(parsed.keyPoints);
  if (!tldr && keyPoints.length === 0) {
    throw new Error('The local AI model returned an incomplete summary. Try regenerating or using the Balanced / Quality tier.');
  }

  return {
    headline: String(parsed.headline || fallbackTitle).trim() || fallbackTitle,
    tldr: tldr || keyPoints.slice(0, 2).join(' '),
    keyPoints,
    decisions: cleanList(parsed.decisions),
    actionItems: cleanList(parsed.actionItems),
    openQuestions: cleanList(parsed.openQuestions),
    highlights,
    depth,
    source: 'local',
    modelLabel,
    outputLanguage,
    consentGrantedAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildLocalAudioSummary(
  title: string,
  segments: TranscriptSegment[],
  speakers: Speaker[],
  depth: SummaryDepth = 'balanced',
  modelLabel = 'Local On-Device Summary'
): AudioSummaryRecord {
  const nowIso = new Date().toISOString();
  const speakerMap = buildSpeakerMap(speakers);

  if (segments.length === 0) {
    return {
      headline: title || 'Audio Summary',
      tldr: 'No spoken words were found in this recording yet. Transcribe or upload clear audio to generate a summary.',
      keyPoints: [],
      decisions: [],
      actionItems: [],
      openQuestions: [],
      highlights: [],
      depth,
      source: 'local',
      modelLabel,
      consentGrantedAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const maxPoints = depth === 'concise' ? 3 : depth === 'detailed' ? 6 : 4;
  const maxHighlights = depth === 'concise' ? 2 : depth === 'detailed' ? 6 : 4;

  const decisions: string[] = [];
  const actionItems: string[] = [];
  const openQuestions: string[] = [];
  const keyCandidates: Array<{ score: number; text: string; seg: TranscriptSegment; label: string }> = [];

  for (const seg of segments) {
    const spLabel = speakerMap.get(seg.speakerId) || 'Speaker';
    const sentences = splitSentences(seg.text);

    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();
      const isQuestion = sentence.endsWith('?') || sentence.endsWith('？');
      let score = 0;

      if (/\d/.test(sentence)) score += 2;
      if (/\b(weeks?|hours?|days?|months?|budget|cost|price|pricing|legal|security|pilot|rollout|privacy|offline|contract|rate|onboarding|revenue|timeline|q[1-4]|termin|freigabe|sprint|prüfung|bài kiểm tra|năng lượng|đáp án|筛选|隐私|本地|待办|体验)\b/iu.test(lower)) {
        score += 3;
      }
      if (/\b(problem|pain|blocker|catch|concern|won't approve|challenge|issue|burn|burning|manual|slow|accuracy|constraint|fehlt|fehler|nhầm|khó|障碍|问题)\b/iu.test(lower)) {
        score += 2.5;
      }
      if (
        /\b(agree|agreed|decided|confirmed|approved|works for|let's|let us|commit|committed|plan to|would love to test|passt gut|einplanen|beschlossen|chốt|đồng ý|chính xác|决定|同意|确定|最方便)\b/iu.test(lower) &&
        !isQuestion
      ) {
        score += 2;
        if (decisions.length < maxPoints) {
          decisions.push(`${spLabel}: ${truncateSentence(sentence, 150)}`);
        }
      }
      if (
        (/\b(send|schedule|follow up|check in|remember to|pick up|book|refill|hold \d+|next (monday|tuesday|wednesday|thursday|friday|week)|checklist|invite|review|walk through|share|prepare|loop in|test this|erledige|sende|schicke|checkliste|termin|tối nay|vẽ|làm lại|ôn tập|ghi chú)\b/iu.test(lower) ||
          /记得|记住|下次|待办|勾选|复制|需要/.test(sentence)) &&
        !isQuestion
      ) {
        if (actionItems.length < maxPoints) {
          actionItems.push(`${spLabel}: ${truncateSentence(sentence, 150)}`);
        }
      }
      if (isQuestion && sentence.length >= (CJK_CHAR_RE.test(sentence) ? 5 : 18)) {
        if (openQuestions.length < maxPoints) {
          openQuestions.push(`${spLabel}: ${truncateSentence(sentence, 150)}`);
        }
      }

      if (score >= 2 && !sentence.endsWith('?')) {
        keyCandidates.push({
          score,
          text: `${spLabel}: ${truncateSentence(sentence, 165)}`,
          seg,
          label:
            /\b(legal|security|concern|blocker|catch)\b/i.test(lower)
              ? 'Key constraint'
              : /\b(pilot|test|pricing|next|thursday|schedule)\b/i.test(lower)
              ? 'Next step signal'
              : /\b(pain|onboarding|hours?|problem|manual)\b/i.test(lower)
              ? 'Core pain point'
              : 'Key moment',
        });
      }
    }
  }

  // Deduplicate and pick highest-signal takeaways
  const seenKeys = new Set<string>();
  const keyPoints: string[] = [];
  const sortedCandidates = [...keyCandidates].sort((a, b) => b.score - a.score);

  for (const cand of sortedCandidates) {
    const norm = cand.text.toLowerCase().slice(0, 60);
    if (seenKeys.has(norm)) continue;
    seenKeys.add(norm);
    keyPoints.push(cand.text);
    if (keyPoints.length >= maxPoints) break;
  }

  if (keyPoints.length === 0) {
    for (const seg of segments.slice(0, maxPoints)) {
      const spLabel = speakerMap.get(seg.speakerId) || 'Speaker';
      keyPoints.push(`${spLabel}: ${truncateSentence(seg.text, 165)}`);
    }
  }

  // Build chronological highlights from distinct segments
  const usedSegIds = new Set<string>();
  const highlights: SummaryHighlight[] = [];
  for (const cand of sortedCandidates) {
    if (usedSegIds.has(cand.seg.id)) continue;
    usedSegIds.add(cand.seg.id);
    highlights.push({
      id: uid('hl'),
      timestampSec: cand.seg.startSec,
      label: cand.label,
      quote: truncateSentence(cand.seg.text, 150),
    });
    if (highlights.length >= maxHighlights) break;
  }
  highlights.sort((a, b) => a.timestampSec - b.timestampSec);

  const totalDuration = Math.max(
    1,
    Math.max(...segments.map((s) => s.endSec)) - Math.min(...segments.map((s) => s.startSec))
  );
  const participantNames = speakers.map((s) => s.label).join(' and ');

  const tldrParts: string[] = [];
  tldrParts.push(
    `Local summary of a ${formatTime(totalDuration)} conversation between ${participantNames || 'the speakers'} (${segments.length} turns).`
  );
  if (keyPoints[0]) {
    const firstSnippet = keyPoints[0].replace(/^[^:]+:\s*/, '');
    tldrParts.push(`Main focus: ${truncateSentence(firstSnippet, 125)}`);
  }
  if (depth !== 'concise' && actionItems[0]) {
    const actSnippet = actionItems[0].replace(/^[^:]+:\s*/, '');
    tldrParts.push(`Suggested follow-through: ${truncateSentence(actSnippet, 115)}`);
  } else if (depth === 'detailed' && decisions[0]) {
    const decSnippet = decisions[0].replace(/^[^:]+:\s*/, '');
    tldrParts.push(`Notable alignment: ${truncateSentence(decSnippet, 115)}`);
  }

  return {
    headline: title || 'Recorded Call Summary',
    tldr: tldrParts.join(' '),
    keyPoints,
    decisions,
    actionItems,
    openQuestions,
    highlights,
    depth,
    source: 'local',
    modelLabel,
    consentGrantedAt: nowIso,
    updatedAt: nowIso,
  };
}

export function applySummaryEdits(
  summary: AudioSummaryRecord,
  edits: SummaryProposedEdit[]
): AudioSummaryRecord {
  const next: AudioSummaryRecord = {
    ...summary,
    keyPoints: [...summary.keyPoints],
    decisions: [...summary.decisions],
    actionItems: [...summary.actionItems],
    openQuestions: [...summary.openQuestions],
    highlights: [...summary.highlights],
    updatedAt: new Date().toISOString(),
  };

  // Sort removals in descending index order so indices stay stable
  const ordered = [...edits].sort((a, b) => {
    if (a.action === 'remove_item' && b.action === 'remove_item' && a.field === b.field) {
      return (b.index ?? 0) - (a.index ?? 0);
    }
    return 0;
  });

  for (const edit of ordered) {
    if (edit.field === 'headline' || edit.field === 'tldr') {
      if (edit.action === 'replace_field') {
        next[edit.field] = edit.newValue.trim() || next[edit.field];
      }
      continue;
    }

    const list = next[edit.field];
    if (edit.action === 'add_item') {
      const val = edit.newValue.trim();
      if (val) list.push(val);
    } else if (edit.action === 'replace_item') {
      const idx = edit.index ?? 0;
      if (idx >= 0 && idx < list.length) {
        const val = edit.newValue.trim();
        if (val) list[idx] = val;
      }
    } else if (edit.action === 'remove_item') {
      const idx = edit.index ?? 0;
      if (idx >= 0 && idx < list.length) {
        list.splice(idx, 1);
      }
    }
  }

  return next;
}

const SECTION_ALIASES: Array<{ field: SummaryEditableField; label: string; pattern: RegExp }> = [
  { field: 'actionItems', label: 'Action item', pattern: /\b(action item|action|next step|follow[- ]?up|todo|task)s?\b/i },
  { field: 'decisions', label: 'Decision', pattern: /\b(decision|agreement|agreed|outcome)s?\b/i },
  { field: 'openQuestions', label: 'Open question', pattern: /\b(open question|question)s?\b/i },
  { field: 'keyPoints', label: 'Key takeaway', pattern: /\b(key takeaway|takeaway|key point|point|bullet)s?\b/i },
  { field: 'headline', label: 'Headline', pattern: /\b(headline|title)\b/i },
  { field: 'tldr', label: 'TL;DR', pattern: /\b(tl;?dr|overview|summary text|main summary)\b/i },
];

function matchSection(input: string): { field: SummaryEditableField; label: string } | null {
  for (const s of SECTION_ALIASES) {
    if (s.pattern.test(input)) return { field: s.field, label: s.label };
  }
  return null;
}

export function runLocalSummaryChat(
  instruction: string,
  summary: AudioSummaryRecord,
  speakers: Speaker[],
  segments: TranscriptSegment[]
): {
  reply: string;
  proposedEdits: SummaryProposedEdit[];
  citations: number[];
} {
  const text = instruction.trim();
  const lower = text.toLowerCase();

  if (!text) {
    return {
      reply: 'Ask a question about the summary or tell me which point to correct.',
      proposedEdits: [],
      citations: [],
    };
  }

  // 1) Add item: "add action item: send NDA to legal"
  const addMatch = text.match(/^(?:add|include|append)\s+(?:an?\s+)?(action item|next step|follow[- ]?up|decision|open question|question|key takeaway|takeaway|key point|point)[:\s-]+(.+)$/i);
  if (addMatch) {
    const sec = matchSection(addMatch[1]);
    const val = addMatch[2].trim().replace(/^["'“”]|["'“”]$/g, '');
    if (sec && sec.field !== 'headline' && sec.field !== 'tldr' && val) {
      return {
        reply: `I prepared a new ${sec.label.toLowerCase()} for your summary. Review and apply below.`,
        citations: [],
        proposedEdits: [
          {
            id: uid('sedit'),
            field: sec.field,
            action: 'add_item',
            oldValue: '',
            newValue: val,
            reason: `Add ${sec.label.toLowerCase()}`,
          },
        ],
      };
    }
  }

  // 2) Remove numbered item: "remove action item 2" / "delete takeaway 1"
  const removeMatch = text.match(/^(?:remove|delete|drop)\s+(?:the\s+)?(action item|next step|decision|open question|question|key takeaway|takeaway|key point|point)\s+#?(\d+)$/i);
  if (removeMatch) {
    const sec = matchSection(removeMatch[1]);
    const idx = parseInt(removeMatch[2], 10) - 1;
    if (sec && sec.field !== 'headline' && sec.field !== 'tldr') {
      const list = summary[sec.field];
      if (idx >= 0 && idx < list.length) {
        return {
          reply: `Ready to remove ${sec.label.toLowerCase()} #${idx + 1}. Confirm below to update the summary.`,
          citations: [],
          proposedEdits: [
            {
              id: uid('sedit'),
              field: sec.field,
              action: 'remove_item',
              index: idx,
              oldValue: list[idx],
              newValue: '',
              reason: `Remove ${sec.label.toLowerCase()} #${idx + 1}`,
            },
          ],
        };
      }
      return {
        reply: `I couldn't find ${sec.label.toLowerCase()} #${idx + 1} (there are ${list.length}).`,
        citations: [],
        proposedEdits: [],
      };
    }
  }

  // 3) Update numbered item: "change action item 1 to ..." / "update takeaway 2: ..."
  const updateItemMatch = text.match(
    /^(?:change|update|correct|edit|set|rewrite)\s+(?:the\s+)?(action item|next step|decision|open question|question|key takeaway|takeaway|key point|point)\s+#?(\d+)\s+(?:to|with|as|:)\s*(.+)$/i
  );
  if (updateItemMatch) {
    const sec = matchSection(updateItemMatch[1]);
    const idx = parseInt(updateItemMatch[2], 10) - 1;
    const newVal = updateItemMatch[3].trim().replace(/^["'“”]|["'“”]$/g, '');
    if (sec && sec.field !== 'headline' && sec.field !== 'tldr' && newVal) {
      const list = summary[sec.field];
      if (idx >= 0 && idx < list.length) {
        return {
          reply: `Here is the updated ${sec.label.toLowerCase()} #${idx + 1}. Review the diff and click Apply.`,
          citations: [],
          proposedEdits: [
            {
              id: uid('sedit'),
              field: sec.field,
              action: 'replace_item',
              index: idx,
              oldValue: list[idx],
              newValue: newVal,
              reason: `Update ${sec.label.toLowerCase()} #${idx + 1}`,
            },
          ],
        };
      }
      return {
        reply: `I couldn't find ${sec.label.toLowerCase()} #${idx + 1} (there are ${list.length}).`,
        citations: [],
        proposedEdits: [],
      };
    }
  }

  // 4) Update headline or TL;DR directly: "change headline to ..." / "update TL;DR to ..."
  const updateFieldMatch = text.match(
    /^(?:change|update|correct|edit|set|rewrite)\s+(?:the\s+)?(headline|title|tl;?dr|overview|summary text|main summary)\s+(?:to|with|as|:)\s*(.+)$/i
  );
  if (updateFieldMatch) {
    const sec = matchSection(updateFieldMatch[1]);
    const newVal = updateFieldMatch[2].trim().replace(/^["'“”]|["'“”]$/g, '');
    if (sec && (sec.field === 'headline' || sec.field === 'tldr') && newVal) {
      return {
        reply: `Ready to update the ${sec.label}. Review the before/after preview below.`,
        citations: [],
        proposedEdits: [
          {
            id: uid('sedit'),
            field: sec.field,
            action: 'replace_field',
            oldValue: summary[sec.field],
            newValue: newVal,
            reason: `Update ${sec.label}`,
          },
        ],
      };
    }
  }

  // 5) Phrase replacement across summary fields: change "X" to "Y" / replace X with Y
  const replaceMatch =
    text.match(/(?:change|replace|fix|correct)\s+["'“”](.+?)["'“”]\s+(?:to|with|into)\s+["'“”](.+?)["'“”]/i) ||
    text.match(/(?:change|replace)\s+([^\s,]+(?:\s+[^\s,]+){0,3})\s+(?:to|with)\s+([^\s,.]+(?:\s+[^\s,.]+){0,4})/i);

  if (replaceMatch) {
    const oldPhrase = replaceMatch[1].trim();
    const newPhrase = replaceMatch[2].trim();
    if (oldPhrase.length >= 2) {
      const esc = oldPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(esc, 'gi');
      const edits: SummaryProposedEdit[] = [];

      (['headline', 'tldr'] as const).forEach((field) => {
        if (regex.test(summary[field])) {
          regex.lastIndex = 0;
          const updated = summary[field].replace(regex, newPhrase);
          if (updated !== summary[field]) {
            edits.push({
              id: uid('sedit'),
              field,
              action: 'replace_field',
              oldValue: summary[field],
              newValue: updated,
              reason: `Replace "${oldPhrase}" → "${newPhrase}"`,
            });
          }
        }
      });

      (['keyPoints', 'decisions', 'actionItems', 'openQuestions'] as const).forEach((field) => {
        summary[field].forEach((item, index) => {
          if (regex.test(item)) {
            regex.lastIndex = 0;
            const updated = item.replace(regex, newPhrase);
            if (updated !== item) {
              edits.push({
                id: uid('sedit'),
                field,
                action: 'replace_item',
                index,
                oldValue: item,
                newValue: updated,
                reason: `Replace "${oldPhrase}" → "${newPhrase}"`,
              });
            }
          }
        });
      });

      if (edits.length > 0) {
        return {
          reply: `Found ${edits.length} matching place${edits.length === 1 ? '' : 's'} in the summary. Preview the change${edits.length === 1 ? '' : 's'} and click Apply.`,
          proposedEdits: edits,
          citations: [],
        };
      }
    }
  }

  // 6) Verification question against source transcript (offline grounded search)
  const queryTokens = tokenize(text);
  const speakerMap = buildSpeakerMap(speakers);
  if (segments.length > 0 && (queryTokens.length > 0 || lower.includes('?') || lower.includes('？'))) {
    const scored = segments
      .map((seg) => {
        const segLower = `${seg.text} ${seg.translatedText || ''}`.toLowerCase();
        const spName = (speakerMap.get(seg.speakerId) || '').toLowerCase();
        let score = 0;
        for (const tok of queryTokens) {
          if (segLower.includes(tok)) score += 2;
          else if (spName.includes(tok)) score += 1;
        }
        return { seg, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    if (scored.length > 0) {
      const citations = scored.map((s) => s.seg.startSec);
      const excerpts = scored
        .map(
          (s) =>
            `${speakerMap.get(s.seg.speakerId) || 'Speaker'} (${formatTime(s.seg.startSec)}): "${truncateSentence(s.seg.text, 145)}"`
        )
        .join('  ');

      return {
        reply: `From the recording transcript: ${excerpts} If you want to adjust the summary based on this, try e.g. change "old" to "new" or add takeaway: ...`,
        proposedEdits: [],
        citations,
      };
    }
  }

  return {
    reply:
      'I can answer questions grounded in the transcript or apply quick summary edits offline. Try: change "old phrase" to "new phrase", add action item: ..., update takeaway 1 to ..., or ask a keyword question like "What did Priya say about legal?"',
    proposedEdits: [],
    citations: [],
  };
}
