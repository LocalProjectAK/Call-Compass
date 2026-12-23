import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Support base64-encoded call audio up to ~30MB raw (~42MB JSON payload)
app.use(express.json({ limit: '45mb' }));

// Shared Gemini client (default API version: v1 on SDK 3.x)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe & TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Live API (BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Decisions API (gemini-decision-2)
const decisionsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function extractUsage(interaction: unknown): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} {
  const obj = interaction as {
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      total_tokens?: number;
      prompt_token_count?: number;
      candidates_token_count?: number;
      total_token_count?: number;
      total_input_tokens?: number;
      total_output_tokens?: number;
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    };
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    };
    metadata?: {
      billableCharacterCount?: number;
      tokenCount?: number;
    };
  };
  const u = obj?.usage;
  const um = obj?.usageMetadata;
  const inputTokens =
    Number(
      u?.input_tokens ??
        u?.total_input_tokens ??
        u?.prompt_token_count ??
        u?.inputTokens ??
        um?.promptTokenCount ??
        um?.inputTokens ??
        obj?.metadata?.tokenCount ??
        0
    ) || 0;
  const outputTokens =
    Number(
      u?.output_tokens ??
        u?.total_output_tokens ??
        u?.candidates_token_count ??
        u?.outputTokens ??
        um?.candidatesTokenCount ??
        um?.outputTokens ??
        0
    ) || 0;
  const totalTokens =
    Number(
      u?.total_tokens ??
        u?.total_token_count ??
        u?.totalTokens ??
        um?.totalTokenCount ??
        um?.totalTokens ??
        inputTokens + outputTokens
    ) || 0;
  return { inputTokens, outputTokens, totalTokens };
}

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.round(text.length / 4));
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip optional markdown code fences if returned
    const fenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    try {
      return JSON.parse(fenced) as T;
    } catch {
      return fallback;
    }
  }
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error:
        'Cloud AI is not configured right now. Check GEMINI_API_KEY in Settings > Secrets, or switch to Local On-Device AI.',
    });
    return false;
  }
  return true;
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/flac',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const SERVER_LANGUAGES: Record<
  'english' | 'german' | 'vietnamese' | 'chinese',
  { id: 'english' | 'german' | 'vietnamese' | 'chinese'; label: string; isoCode: string; scriptHint: string }
> = {
  english: {
    id: 'english',
    label: 'English',
    isoCode: 'en',
    scriptHint: 'Standard English spelling and punctuation.',
  },
  german: {
    id: 'german',
    label: 'German',
    isoCode: 'de',
    scriptHint: 'Preserve German umlauts (ä, ö, ü, ß) and noun capitalization.',
  },
  vietnamese: {
    id: 'vietnamese',
    label: 'Vietnamese',
    isoCode: 'vi',
    scriptHint: 'Preserve all Vietnamese tonal diacritics accurately.',
  },
  chinese: {
    id: 'chinese',
    label: 'Chinese',
    isoCode: 'zh',
    scriptHint: 'Transcribe in natural Chinese characters with Chinese punctuation.',
  },
};

function normalizeServerLanguage(input?: string) {
  const raw = String(input || '').trim().toLowerCase();
  if (raw === 'german' || raw === 'de' || raw.startsWith('de-') || raw === 'deutsch') {
    return SERVER_LANGUAGES.german;
  }
  if (
    raw === 'vietnamese' ||
    raw === 'vi' ||
    raw.startsWith('vi-') ||
    raw === 'tiếng việt' ||
    raw === 'tieng viet'
  ) {
    return SERVER_LANGUAGES.vietnamese;
  }
  if (
    raw === 'chinese' ||
    raw === 'zh' ||
    raw.startsWith('zh-') ||
    raw === 'mandarin' ||
    raw === 'cantonese' ||
    raw === '中文'
  ) {
    return SERVER_LANGUAGES.chinese;
  }
  return SERVER_LANGUAGES.english;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    cloudAiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/analyze-call', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      title?: string;
      callType?: string;
      focusNote?: string;
      audioBase64?: string;
      mimeType?: string;
      durationSec?: number;
      language?: string;
      translateToEnglish?: boolean;
      existingTranscript?: string;
    };

    const callType = String(body.callType || 'auto').slice(0, 40);
    const focusNote = String(body.focusNote || '').trim().slice(0, 240);
    const isSalesMode = callType === 'sales' || callType === 'discovery' || callType === 'mixed';
    const title = (body.title || 'Uploaded Recording').slice(0, 140);
    const durationSec = Math.max(1, Number(body.durationSec || 60));
    const langMeta = normalizeServerLanguage(body.language);
    const translateToEnglish = Boolean(body.translateToEnglish) && langMeta.id !== 'english';

    let rawTranscript = (body.existingTranscript || '').trim();
    const tokenRecords: Array<{
      operation: 'transcribe' | 'coaching';
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      model: string;
    }> = [];

    const hasAudio = Boolean(body.audioBase64 && typeof body.audioBase64 === 'string');
    let safeMime = (body.mimeType || 'audio/mp3').toLowerCase().split(';')[0].trim();
    if (!ALLOWED_AUDIO_MIMES.has(safeMime)) {
      safeMime = 'audio/mp3';
    }
    // Map browser non-standard aliases
    if (safeMime === 'audio/m4a' || safeMime === 'audio/x-m4a') {
      safeMime = 'audio/mp4';
    }
    if (safeMime === 'audio/x-wav' || safeMime === 'audio/wave') {
      safeMime = 'audio/wav';
    }

    // Step 1: Transcribe pre-recorded audio with gemini-3.5-transcribe (stateless)
    if (hasAudio && !rawTranscript) {
      const cleanBase64 = body.audioBase64!.replace(/^data:(?:audio|video)\/[^;]+;base64,/, '');
      if (cleanBase64.length > 42 * 1024 * 1024) {
        res.status(413).json({
          error: 'Audio file is too large for cloud upload (limit ~30 MB). Try trimming or using Local On-Device AI.',
        });
        return;
      }

      const transcribePrompt = translateToEnglish
        ? `The spoken language in this recording is ${langMeta.label} (${langMeta.isoCode}). Transcribe it verbatim in ${langMeta.label}. ${langMeta.scriptHint} Use natural punctuation and paragraph breaks at speaker changes, and do NOT replace the original words with English.`
        : `The spoken language in this recording is ${langMeta.label} (${langMeta.isoCode}). Transcribe it accurately and verbatim in ${langMeta.label}. ${langMeta.scriptHint} Use natural punctuation and paragraph breaks at speaker changes.`;

      const transcribeInteraction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: safeMime,
          },
          {
            type: 'text',
            text: transcribePrompt,
          },
        ],
        store: false,
      });

      rawTranscript = (transcribeInteraction.output_text || '').trim();
      const tUsage = extractUsage(transcribeInteraction);
      tokenRecords.push({
        operation: 'transcribe',
        inputTokens: tUsage.inputTokens || Math.round(durationSec * 32),
        outputTokens: tUsage.outputTokens || estimateTokensFallback(rawTranscript),
        totalTokens:
          tUsage.totalTokens ||
          Math.round(durationSec * 32) + estimateTokensFallback(rawTranscript),
        model: 'gemini-3.5-transcribe',
      });
    }

    if (!rawTranscript) {
      res.status(400).json({
        error: 'Could not extract any spoken words from the recording. Verify the audio has clear speech.',
      });
      return;
    }

    // Step 2: Structure speaker-labeled segments, engagement timeline, and 3-wins/3-opportunities coaching
    const analysisSchema = {
      type: 'object',
      properties: {
        detectedLanguage: { type: 'string' },
        speakers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              role: { type: 'string', enum: ['rep', 'customer', 'other'] },
            },
            required: ['id', 'label', 'role'],
          },
        },
        segments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              startSec: { type: 'number' },
              endSec: { type: 'number' },
              speakerId: { type: 'string' },
              text: { type: 'string' },
              translatedText: { type: 'string' },
            },
            required: ['id', 'startSec', 'endSec', 'speakerId', 'text'],
          },
        },
        events: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              timestampSec: { type: 'number' },
              type: {
                type: 'string',
                enum: [
                  'question',
                  'key_point',
                  'decision',
                  'task',
                  'reminder',
                  'highlight',
                  'objection',
                  'buying_signal',
                  'pain_point',
                  'next_step',
                  'win',
                  'opportunity',
                ],
              },
              label: { type: 'string' },
              segmentId: { type: 'string' },
            },
            required: ['id', 'timestampSec', 'type', 'label'],
          },
        },
        coaching: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            discoveryDepthNote: { type: 'string' },
            nextStepNote: { type: 'string' },
            wins: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  explanation: { type: 'string' },
                  suggestedAction: { type: 'string' },
                  timestamps: {
                    type: 'array',
                    items: { type: 'number' },
                  },
                },
                required: ['id', 'title', 'explanation', 'suggestedAction', 'timestamps'],
              },
            },
            opportunities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  explanation: { type: 'string' },
                  suggestedAction: { type: 'string' },
                  timestamps: {
                    type: 'array',
                    items: { type: 'number' },
                  },
                },
                required: ['id', 'title', 'explanation', 'suggestedAction', 'timestamps'],
              },
            },
          },
          required: ['summary', 'discoveryDepthNote', 'nextStepNote', 'wins', 'opportunities'],
        },
      },
      required: ['detectedLanguage', 'speakers', 'segments', 'events', 'coaching'],
    };

    const focusLine = focusNote ? `\nSpecific focus requested by user: "${focusNote}"` : '';

    const coachingPrompt = isSalesMode
      ? `You are a senior sales and customer-discovery coach analyzing a recorded call.
Call title: "${title}"
Call type: "${callType}"${focusLine}
Total audio duration: ${Math.round(durationSec)} seconds (all startSec, endSec, and timestampSec values MUST stay within 0 and ${Math.round(durationSec)}).
Requested spoken language: "${langMeta.label}" (${langMeta.isoCode}). Set detectedLanguage to "${langMeta.label}". ${langMeta.scriptHint}
Translate segments to English: ${translateToEnglish ? `YES (keep "text" verbatim in ${langMeta.label}, and populate "translatedText" with an accurate natural English translation for every segment)` : 'NO'}.

Instructions:
1. Identify the speakers cleanly (use role "rep" for the interviewer/seller and "customer" for the prospect/user; use names if spoken, otherwise "Rep" and "Customer").
2. Break the transcript into accurate, chronological, speaker-labeled segments covering the call from 0s to ${Math.round(durationSec)}s. Use short IDs like "seg-1", "seg-2", etc. Keep the spoken words faithful to the transcript.
3. Extract 6 to 12 concise timeline events (question, objection, buying_signal, pain_point, next_step, win, opportunity) with exact timestampSec and linked segmentId.
4. Return EXACTLY 3 wins and EXACTLY 3 opportunities in coaching, each grounded in specific moments from this call with real supporting timestamps (in seconds) and practical suggested phrasing/actions.

Raw transcript:
"""
${rawTranscript.slice(0, 60000)}
"""`
      : `You are a careful everyday audio analyst organizing a recording for a general listener.
Recording title: "${title}"
Recording category: "${callType}" (for example: auto, personal, appointment, meeting, study, or interview)${focusLine}
Total audio duration: ${Math.round(durationSec)} seconds (all startSec, endSec, and timestampSec values MUST stay within 0 and ${Math.round(durationSec)}).
Requested spoken language: "${langMeta.label}" (${langMeta.isoCode}). Set detectedLanguage to "${langMeta.label}". ${langMeta.scriptHint}
Translate segments to English: ${translateToEnglish ? `YES (keep "text" verbatim in ${langMeta.label}, and populate "translatedText" with an accurate natural English translation for every segment)` : 'NO'}.

Instructions:
1. Identify speakers cleanly using natural labels (use real names if spoken, otherwise neutral roles like "Host"/"Guest", "Doctor"/"Patient", "Instructor"/"Student", or "Speaker 1"/"Speaker 2", with role "other").
2. Break the transcript into accurate, chronological, speaker-labeled segments covering the recording from 0s to ${Math.round(durationSec)}s. Use short IDs like "seg-1", "seg-2", etc. Keep the spoken words faithful to the transcript.
3. Extract 4 to 10 concise timeline events using everyday labels ONLY: question, key_point, decision, task, reminder, highlight — never force sales jargon onto non-sales recordings.
4. In coaching: put a concise 2-sentence plain-English overview in "summary", a short note about questions asked in "discoveryDepthNote", a short note about follow-ups/dates in "nextStepNote", put 3 concise practical highlights in "wins" (with real supporting timestamps and helpful suggestedAction notes), and leave "opportunities" as an empty array [].

Raw transcript:
"""
${rawTranscript.slice(0, 60000)}
"""`;

    const analysisInput: Array<
      | { type: 'text'; text: string }
      | { type: 'audio'; mime_type: string; data: string }
    > = [];

    // Include audio alongside transcript when moderately sized so acoustic speaker/timing cues improve accuracy
    if (hasAudio && body.audioBase64) {
      const cleanBase64 = body.audioBase64.replace(/^data:(?:audio|video)\/[^;]+;base64,/, '');
      if (cleanBase64.length <= 16 * 1024 * 1024) {
        analysisInput.push({
          type: 'audio',
          mime_type: safeMime,
          data: cleanBase64,
        });
      }
    }
    analysisInput.push({ type: 'text', text: coachingPrompt });

    const coachingInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      input: analysisInput,
      system_instruction:
        'Return strictly valid JSON matching the provided schema. Ground every coaching point and timeline event in the actual transcript.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: analysisSchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = safeJsonParse<{
      detectedLanguage: string;
      speakers: Array<{ id: string; label: string; role: 'rep' | 'customer' | 'other' }>;
      segments: Array<{
        id: string;
        startSec: number;
        endSec: number;
        speakerId: string;
        text: string;
        translatedText?: string;
      }>;
      events: Array<{
        id: string;
        timestampSec: number;
        type: string;
        label: string;
        segmentId?: string;
      }>;
      coaching: {
        summary: string;
        discoveryDepthNote: string;
        nextStepNote: string;
        wins: Array<{
          id: string;
          title: string;
          explanation: string;
          suggestedAction: string;
          timestamps: number[];
        }>;
        opportunities: Array<{
          id: string;
          title: string;
          explanation: string;
          suggestedAction: string;
          timestamps: number[];
        }>;
      };
    } | null>(coachingInteraction.output_text, null);

    if (!parsed || !Array.isArray(parsed.segments) || parsed.segments.length === 0) {
      res.status(502).json({
        error: 'The AI returned an incomplete analysis response. Please retry.',
      });
      return;
    }

    const cUsage = extractUsage(coachingInteraction);
    tokenRecords.push({
      operation: 'coaching',
      inputTokens: cUsage.inputTokens || estimateTokensFallback(coachingPrompt),
      outputTokens: cUsage.outputTokens || estimateTokensFallback(coachingInteraction.output_text || ''),
      totalTokens:
        cUsage.totalTokens ||
        estimateTokensFallback(coachingPrompt) +
          estimateTokensFallback(coachingInteraction.output_text || ''),
      model: 'gemini-helium',
    });

    // Clamp timestamps & enforce exactly 3 wins / 3 opportunities gracefully
    const clampTime = (t: number) =>
      Math.max(0, Math.min(durationSec, Math.round(Number(t) || 0)));

    const sanitizedSegments = parsed.segments.map((s, idx) => ({
      id: s.id || `seg-${idx + 1}`,
      startSec: clampTime(s.startSec),
      endSec: Math.max(clampTime(s.startSec) + 1, clampTime(s.endSec)),
      speakerId: s.speakerId || parsed.speakers?.[0]?.id || 'spk-1',
      text: String(s.text || '').trim(),
      translatedText: s.translatedText ? String(s.translatedText).trim() : undefined,
    }));

    const sanitizedEvents = (parsed.events || []).map((ev, idx) => ({
      id: ev.id || `ev-${idx + 1}`,
      timestampSec: clampTime(ev.timestampSec),
      type: ev.type,
      label: String(ev.label || 'Key moment').slice(0, 120),
      segmentId: ev.segmentId,
    }));

    const sanitizePoints = (
      pts: typeof parsed.coaching.wins,
      prefix: string
    ) =>
      (pts || []).slice(0, 3).map((p, idx) => ({
        id: p.id || `${prefix}-${idx + 1}`,
        title: String(p.title || '').trim(),
        explanation: String(p.explanation || '').trim(),
        suggestedAction: String(p.suggestedAction || '').trim(),
        timestamps: (p.timestamps || []).map(clampTime).slice(0, 3),
      }));

    res.json({
      detectedLanguage: parsed.detectedLanguage || 'English',
      speakers:
        parsed.speakers && parsed.speakers.length > 0
          ? parsed.speakers
          : [
              { id: 'spk-1', label: 'Rep', role: 'rep' },
              { id: 'spk-2', label: 'Customer', role: 'customer' },
            ],
      segments: sanitizedSegments,
      events: sanitizedEvents,
      coaching: {
        summary: parsed.coaching?.summary || '',
        discoveryDepthNote: parsed.coaching?.discoveryDepthNote || '',
        nextStepNote: parsed.coaching?.nextStepNote || '',
        wins: sanitizePoints(parsed.coaching?.wins, 'win'),
        opportunities: sanitizePoints(parsed.coaching?.opportunities, 'opp'),
      },
      tokenRecords,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error during call analysis.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/correct-chat', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      instruction?: string;
      speakers?: Array<{ id: string; label: string; role: string }>;
      segments?: Array<{
        id: string;
        startSec: number;
        endSec: number;
        speakerId: string;
        text: string;
      }>;
      recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    const instruction = String(body.instruction || '').trim();
    const speakers = Array.isArray(body.speakers) ? body.speakers : [];
    const segments = Array.isArray(body.segments) ? body.segments : [];

    if (!instruction) {
      res.status(400).json({ error: 'Please describe which transcript part or timestamp needs fixing.' });
      return;
    }
    if (segments.length === 0) {
      res.status(400).json({ error: 'No transcript segments available to edit.' });
      return;
    }

    const formatMMSS = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const speakerMap = new Map(speakers.map((s) => [s.id, `${s.label} (${s.id}, ${s.role})`]));
    const formattedTranscript = segments
      .map(
        (seg) =>
          `[${seg.id} | ${formatMMSS(seg.startSec)}–${formatMMSS(seg.endSec)} | ${seg.speakerId} (${
            speakerMap.get(seg.speakerId) || seg.speakerId
          })]: ${seg.text}`
      )
      .join('\n');

    const recentCtx = (body.recentMessages || [])
      .slice(-4)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n');

    const diffSchema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        proposedEdits: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              segmentId: { type: 'string' },
              newSpeakerId: { type: 'string' },
              newText: { type: 'string' },
              reason: { type: 'string' },
            },
            required: ['segmentId', 'newSpeakerId', 'newText', 'reason'],
          },
        },
      },
      required: ['reply', 'proposedEdits'],
    };

    const prompt = `You are a precise transcript editor helping a user fix mistakes in a call recording transcript.
Available speakers: ${speakers.map((s) => `${s.id}="${s.label}" (${s.role})`).join(', ')}

Recent chat context:
${recentCtx || '(none)'}

User correction request:
"${instruction}"

Transcript segments:
${formattedTranscript.slice(0, 60000)}

Rules:
- Identify the exact segmentId(s) referenced by timestamp (MM:SS), phrase, or speaker.
- Only include segments that actually need changing in proposedEdits.
- Use valid speaker IDs from the available speakers list for newSpeakerId. Keep the existing speakerId if only text changed.
- Keep unchanged text identical within the segment except for the requested fix.
- If the user's request is ambiguous or no matching segment is found, explain clearly in "reply" and return an empty proposedEdits array.
- Write a short, plain-English "reply" confirming what you found and inviting the user to review and apply the previewed change.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Return strictly valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: diffSchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = safeJsonParse<{
      reply: string;
      proposedEdits: Array<{
        segmentId: string;
        newSpeakerId: string;
        newText: string;
        reason: string;
      }>;
    }>(interaction.output_text, {
      reply: 'I reviewed the transcript but could not parse a clear edit preview. Try citing the timestamp (for example, 01:15) and exact words.',
      proposedEdits: [],
    });

    const segMap = new Map(segments.map((s) => [s.id, s]));
    const validSpeakerIds = new Set(speakers.map((s) => s.id));

    const enrichedEdits = (parsed.proposedEdits || [])
      .map((edit) => {
        const orig = segMap.get(edit.segmentId);
        if (!orig) return null;
        const newSpeakerId = validSpeakerIds.has(edit.newSpeakerId)
          ? edit.newSpeakerId
          : orig.speakerId;
        const newText = String(edit.newText ?? orig.text).trim();
        if (newSpeakerId === orig.speakerId && newText === orig.text) return null;
        return {
          segmentId: orig.id,
          oldSpeakerId: orig.speakerId,
          newSpeakerId,
          oldText: orig.text,
          newText,
          startSec: orig.startSec,
          endSec: orig.endSec,
          reason: String(edit.reason || 'Requested correction'),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const usage = extractUsage(interaction);
    const inputTokens = usage.inputTokens || estimateTokensFallback(prompt);
    const outputTokens = usage.outputTokens || estimateTokensFallback(interaction.output_text || '');

    res.json({
      reply: parsed.reply,
      proposedEdits: enrichedEdits,
      tokenRecord: {
        operation: 'correction_chat',
        inputTokens,
        outputTokens,
        totalTokens: usage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-helium',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process correction request.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/summarize-audio', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      title?: string;
      callType?: string;
      focusNote?: string;
      depth?: 'concise' | 'balanced' | 'detailed';
      durationSec?: number;
      language?: string;
      translateToEnglish?: boolean;
      userConsent?: boolean;
      speakers?: Array<{ id: string; label: string; role: string }>;
      segments?: Array<{
        id: string;
        startSec: number;
        endSec: number;
        speakerId: string;
        text: string;
        translatedText?: string;
      }>;
    };

    if (body.userConsent !== true) {
      res.status(403).json({
        error: 'Explicit user consent is required before summarizing this audio with Cloud AI.',
      });
      return;
    }

    const title = String(body.title || 'Recording').slice(0, 140);
    const callType = String(body.callType || 'auto').slice(0, 40);
    const focusNote = String(body.focusNote || '').trim().slice(0, 240);
    const depth =
      body.depth === 'concise' || body.depth === 'detailed' ? body.depth : 'balanced';
    const durationSec = Math.max(1, Number(body.durationSec || 60));
    const langMeta = normalizeServerLanguage(body.language);
    const translateToEnglish = Boolean(body.translateToEnglish) && langMeta.id !== 'english';
    const outputLanguage = translateToEnglish ? 'English' : langMeta.label;
    const outputScriptHint = translateToEnglish
      ? 'Write in clear, natural English.'
      : langMeta.scriptHint;
    const speakers = Array.isArray(body.speakers) ? body.speakers : [];
    const segments = Array.isArray(body.segments) ? body.segments : [];

    if (segments.length === 0) {
      res.status(400).json({ error: 'No transcript segments available to summarize.' });
      return;
    }

    const formatMMSS = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const speakerMap = new Map(speakers.map((s) => [s.id, s.label]));
    const formattedTranscript = segments
      .map(
        (seg) =>
          `[${formatMMSS(seg.startSec)}–${formatMMSS(seg.endSec)} | ${
            speakerMap.get(seg.speakerId) || seg.speakerId
          }]: ${translateToEnglish && seg.translatedText ? seg.translatedText : seg.text}`
      )
      .join('\n');

    const summarySchema = {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        tldr: { type: 'string' },
        keyPoints: { type: 'array', items: { type: 'string' } },
        decisions: { type: 'array', items: { type: 'string' } },
        actionItems: { type: 'array', items: { type: 'string' } },
        openQuestions: { type: 'array', items: { type: 'string' } },
        highlights: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              timestampSec: { type: 'number' },
              label: { type: 'string' },
              quote: { type: 'string' },
            },
            required: ['id', 'timestampSec', 'label', 'quote'],
          },
        },
      },
      required: [
        'headline',
        'tldr',
        'keyPoints',
        'decisions',
        'actionItems',
        'openQuestions',
        'highlights',
      ],
    };

    const depthGuide =
      depth === 'concise'
        ? 'Keep it crisp: 2-sentence TL;DR, 3 key takeaways, max 3 action items, 2–3 highlights.'
        : depth === 'detailed'
        ? 'Be thorough: 4-sentence TL;DR, 5–7 key takeaways with specifics (numbers, dates, constraints), all decisions, action items, open questions, and 5–6 highlights.'
        : 'Balanced executive summary: 2–3 sentence TL;DR, 4–5 key takeaways, concrete decisions, action items, open questions, and 4 highlights.';

    const prompt = `Summarize this recording accurately using ONLY facts present in the transcript.
Title: "${title}"
Category: "${callType}"${focusNote ? `\nUser focus request: "${focusNote}"` : ''}
Duration: ${Math.round(durationSec)} seconds (all highlight timestampSec values MUST be between 0 and ${Math.round(durationSec)}).
Output language: ${outputLanguage}. Write headline, tldr, keyPoints, decisions, actionItems, openQuestions, and every highlight label strictly in ${outputLanguage}. Keep each highlight "quote" verbatim from the transcript. ${outputScriptHint}
Style: ${depthGuide}

Transcript:
"""
${formattedTranscript.slice(0, 60000)}
"""`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: `Return strictly valid JSON matching the schema. Do not invent names, dates, numbers, or commitments not supported by the transcript. Write all summary prose and highlight labels strictly in ${outputLanguage}.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: summarySchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = safeJsonParse<{
      headline: string;
      tldr: string;
      keyPoints: string[];
      decisions: string[];
      actionItems: string[];
      openQuestions: string[];
      highlights: Array<{ id: string; timestampSec: number; label: string; quote: string }>;
    } | null>(interaction.output_text, null);

    if (!parsed || !parsed.tldr) {
      res.status(502).json({ error: 'The AI returned an incomplete summary. Please try again.' });
      return;
    }

    const clampTime = (t: number) =>
      Math.max(0, Math.min(durationSec, Math.round(Number(t) || 0)));

    const nowIso = new Date().toISOString();
    const usage = extractUsage(interaction);
    const inputTokens = usage.inputTokens || estimateTokensFallback(prompt);
    const outputTokens = usage.outputTokens || estimateTokensFallback(interaction.output_text || '');

    res.json({
      summary: {
        headline: String(parsed.headline || title).trim(),
        tldr: String(parsed.tldr).trim(),
        keyPoints: (parsed.keyPoints || []).map((x) => String(x).trim()).filter(Boolean),
        decisions: (parsed.decisions || []).map((x) => String(x).trim()).filter(Boolean),
        actionItems: (parsed.actionItems || []).map((x) => String(x).trim()).filter(Boolean),
        openQuestions: (parsed.openQuestions || []).map((x) => String(x).trim()).filter(Boolean),
        highlights: (parsed.highlights || []).map((h, i) => ({
          id: h.id || `hl-${i + 1}`,
          timestampSec: clampTime(h.timestampSec),
          label: String(h.label || 'Highlight').trim(),
          quote: String(h.quote || '').trim(),
        })),
        depth,
        source: 'cloud',
        modelLabel: 'Cloud AI (gemini-helium)',
        outputLanguage,
        consentGrantedAt: nowIso,
        updatedAt: nowIso,
      },
      tokenRecord: {
        operation: 'summarize',
        inputTokens,
        outputTokens,
        totalTokens: usage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-helium',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to summarize this recording.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/summary-chat', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      question?: string;
      userConsent?: boolean;
      summary?: {
        headline: string;
        tldr: string;
        keyPoints: string[];
        decisions: string[];
        actionItems: string[];
        openQuestions: string[];
      };
      speakers?: Array<{ id: string; label: string; role: string }>;
      segments?: Array<{
        id: string;
        startSec: number;
        endSec: number;
        speakerId: string;
        text: string;
      }>;
      recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (body.userConsent !== true) {
      res.status(403).json({
        error: 'Explicit user consent is required before sending the summary to Cloud AI.',
      });
      return;
    }

    const question = String(body.question || '').trim();
    const summary = body.summary;
    const speakers = Array.isArray(body.speakers) ? body.speakers : [];
    const segments = Array.isArray(body.segments) ? body.segments : [];

    if (!question) {
      res.status(400).json({ error: 'Ask a question or describe what you want corrected.' });
      return;
    }
    if (!summary) {
      res.status(400).json({ error: 'Generate a summary first before asking questions about it.' });
      return;
    }

    const formatMMSS = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const speakerMap = new Map(speakers.map((s) => [s.id, s.label]));
    const formattedTranscript = segments
      .map(
        (seg) =>
          `[${formatMMSS(seg.startSec)}–${formatMMSS(seg.endSec)} | ${
            speakerMap.get(seg.speakerId) || seg.speakerId
          }]: ${seg.text}`
      )
      .join('\n');

    const recentCtx = (body.recentMessages || [])
      .slice(-4)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n');

    const responseSchema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        citations: { type: 'array', items: { type: 'number' } },
        proposedEdits: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              field: {
                type: 'string',
                enum: [
                  'headline',
                  'tldr',
                  'keyPoints',
                  'decisions',
                  'actionItems',
                  'openQuestions',
                ],
              },
              action: {
                type: 'string',
                enum: ['replace_field', 'replace_item', 'add_item', 'remove_item'],
              },
              index: { type: 'number' },
              oldValue: { type: 'string' },
              newValue: { type: 'string' },
              reason: { type: 'string' },
            },
            required: ['id', 'field', 'action', 'oldValue', 'newValue', 'reason'],
          },
        },
      },
      required: ['reply', 'citations', 'proposedEdits'],
    };

    const prompt = `You are a careful call-summary reviewer. The user is questioning or correcting an AI-generated summary of a call recording.

Current summary JSON:
${JSON.stringify(summary, null, 2)}

Recent conversation:
${recentCtx || '(none)'}

User message:
"${question}"

Source transcript (for fact-checking):
${formattedTranscript.slice(0, 60000)}

Instructions:
1. If the user is asking a question to verify something, answer accurately citing timestamps (in seconds) in "citations", and return an empty proposedEdits array unless a clear factual error in the summary should be corrected.
2. If the user wants to correct, rewrite, add, or remove something in the summary, explain briefly in "reply" and populate proposedEdits with exact previewable edits:
   - For headline or tldr: action="replace_field", oldValue=previous text, newValue=updated text.
   - For keyPoints, decisions, actionItems, or openQuestions: use 0-based "index" with action="replace_item" / "remove_item", or action="add_item" with oldValue="".
3. Never invent facts not in the transcript or explicitly stated by the user as a manual correction.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Return strictly valid JSON matching the provided schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = safeJsonParse<{
      reply: string;
      citations: number[];
      proposedEdits: Array<{
        id: string;
        field: 'headline' | 'tldr' | 'keyPoints' | 'decisions' | 'actionItems' | 'openQuestions';
        action: 'replace_field' | 'replace_item' | 'add_item' | 'remove_item';
        index?: number;
        oldValue: string;
        newValue: string;
        reason: string;
      }>;
    }>(interaction.output_text, {
      reply: 'I reviewed the summary and transcript, but could not parse a clear edit preview. Try specifying the section (e.g., TL;DR, action item 1, or takeaway).',
      citations: [],
      proposedEdits: [],
    });

    const usage = extractUsage(interaction);
    const inputTokens = usage.inputTokens || estimateTokensFallback(prompt);
    const outputTokens = usage.outputTokens || estimateTokensFallback(interaction.output_text || '');

    res.json({
      reply: String(parsed.reply || '').trim(),
      citations: (parsed.citations || []).map((n) => Math.max(0, Math.round(Number(n) || 0))),
      proposedEdits: (parsed.proposedEdits || []).map((e, i) => ({
        id: e.id || `sedit-${i + 1}`,
        field: e.field,
        action: e.action,
        index: typeof e.index === 'number' ? Math.max(0, Math.floor(e.index)) : undefined,
        oldValue: String(e.oldValue ?? ''),
        newValue: String(e.newValue ?? ''),
        reason: String(e.reason || 'Summary correction'),
      })),
      tokenRecord: {
        operation: 'summary_chat',
        inputTokens,
        outputTokens,
        totalTokens: usage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-helium',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to review summary question.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/translate-transcript', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      sourceLanguage?: string;
      segments?: Array<{ id: string; text: string }>;
    };

    const langMeta = normalizeServerLanguage(body.sourceLanguage);
    const segments = Array.isArray(body.segments) ? body.segments : [];
    if (segments.length === 0) {
      res.status(400).json({ error: 'No transcript segments provided to translate.' });
      return;
    }

    const inputItems = segments
      .slice(0, 200)
      .map((s) => ({ id: String(s.id), text: String(s.text || '').trim() }))
      .filter((s) => s.id && s.text);

    const translationSchema = {
      type: 'object',
      properties: {
        translations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              translatedText: { type: 'string' },
            },
            required: ['id', 'translatedText'],
          },
        },
      },
      required: ['translations'],
    };

    const prompt = `Translate each ${langMeta.label} transcript line below into clear, natural English.
Rules:
- Preserve the exact "id" for every item.
- Keep meaning, numbers, names, dates, and tone accurate.
- Do not summarize, merge, or skip lines.

Segments JSON:
${JSON.stringify(inputItems)}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Return strictly valid JSON matching the provided schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: translationSchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = safeJsonParse<{
      translations: Array<{ id: string; translatedText: string }>;
    } | null>(interaction.output_text, null);

    if (!parsed || !Array.isArray(parsed.translations) || parsed.translations.length === 0) {
      res.status(502).json({ error: 'Could not parse translated segments. Please try again.' });
      return;
    }

    const usage = extractUsage(interaction);
    const inputTokens = usage.inputTokens || estimateTokensFallback(prompt);
    const outputTokens =
      usage.outputTokens || estimateTokensFallback(interaction.output_text || '');

    res.json({
      sourceLanguage: langMeta.label,
      translations: parsed.translations.map((t) => ({
        id: String(t.id),
        translatedText: String(t.translatedText || '').trim(),
      })),
      tokenRecord: {
        operation: 'translate',
        inputTokens,
        outputTokens,
        totalTokens: usage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-helium',
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to translate transcript right now.';
    res.status(500).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Cross-Library Gemini Chatbot (gemini-helium / gemini-3.5-flash-lite)
// ---------------------------------------------------------------------------
const SERVER_CHAT_ROLES: Record<string, string> = {
  research:
    'You are CallCompass Research Assistant. Answer questions accurately using ONLY the provided recordings library context. Cite sources inline using the exact format [Recording Title | mm:ss] (or [Recording Title] when no timestamp applies). Preserve names, numbers, dates, and multilingual terms faithfully. If the answer is not in the recordings, say so clearly and concisely.',
  study:
    'You are CallCompass Study Tutor. Help the user understand and remember material from their saved recordings (lectures, study sessions, interviews, and notes). Give clear explanations, structured recaps, or short quiz questions when asked. Cite relevant moments using [Recording Title | mm:ss]. Stay grounded strictly in the provided recordings.',
  planner:
    'You are CallCompass Action Planner. Organize follow-ups, decisions, reminders, and open questions across the provided recordings into crisp, actionable checklists. Flag concrete deadlines or ambiguities. Cite each point using [Recording Title | mm:ss].',
};

app.post('/api/library-chat', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      question?: string;
      persona?: string;
      model?: string;
      libraryContext?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    const question = String(body.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    // Standard-key models only (per user selection)
    const model =
      body.model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-helium';
    const personaKey =
      body.persona && SERVER_CHAT_ROLES[body.persona] ? body.persona : 'research';
    const rolePrompt = SERVER_CHAT_ROLES[personaKey];
    const libraryContext = String(body.libraryContext || '').slice(0, 18000);

    const systemInstruction = `${rolePrompt}

Recordings library context:
${libraryContext || 'No recordings provided.'}`;

    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const inputTurns: Array<{
      type: 'user_input' | 'model_output';
      content: Array<{ type: 'text'; text: string }>;
    }> = [];

    for (const turn of history) {
      const text = String(turn.content || '').trim();
      if (!text) continue;
      inputTurns.push({
        type: turn.role === 'assistant' ? 'model_output' : 'user_input',
        content: [{ type: 'text', text }],
      });
    }
    inputTurns.push({
      type: 'user_input',
      content: [{ type: 'text', text: question }],
    });

    const isTransient503 = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err || '');
      return /\b503\b|high demand|overloaded|UNAVAILABLE|temporarily unavailable/i.test(msg);
    };

    const runChat = () =>
      ai.interactions.create({
        model,
        input: inputTurns,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
        },
        store: false,
      });

    let interaction: Awaited<ReturnType<typeof runChat>>;
    try {
      interaction = await runChat();
    } catch (firstErr) {
      if (model === 'gemini-helium' && isTransient503(firstErr)) {
        await new Promise((resolve) => setTimeout(resolve, 750));
        interaction = await runChat();
      } else {
        throw firstErr;
      }
    }

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({ error: 'The assistant returned an empty response. Please try again.' });
      return;
    }

    const usage = extractUsage(interaction);
    const inputTokens =
      usage.inputTokens || estimateTokensFallback(systemInstruction + question);
    const outputTokens = usage.outputTokens || estimateTokensFallback(reply);

    res.json({
      reply,
      model,
      tokenRecord: {
        operation: 'library_chat',
        inputTokens,
        outputTokens,
        totalTokens: usage.totalTokens || inputTokens + outputTokens,
        model,
      },
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Unable to answer right now.';
    const overloaded = /\b503\b|high demand|overloaded|UNAVAILABLE|temporarily unavailable/i.test(
      rawMsg
    );
    if (overloaded) {
      res.status(503).json({
        error:
          'Balanced mode (Gemini Helium) is temporarily busy right now. Try again in a moment or switch to Fast (Gemini 3.5 Flash Lite).',
        code: 'MODEL_BUSY',
        retryable: true,
      });
      return;
    }
    res.status(500).json({ error: rawMsg });
  }
});

// ---------------------------------------------------------------------------
// Semantic Search & Related Recordings (gemini-embedding-2)
// ---------------------------------------------------------------------------
function serverCosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

app.post('/api/embeddings/index', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as { items?: Array<{ id: string; text: string }> };
    const items = Array.isArray(body.items) ? body.items.slice(0, 40) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'No recordings provided to index.' });
      return;
    }

    const validItems = items
      .map((item) => ({
        id: String(item.id || '').trim(),
        text: String(item.text || '').trim().slice(0, 3600),
      }))
      .filter((item) => item.id && item.text);

    const EMBED_CONCURRENCY = 5;
    const results: Array<{ id: string; vector: number[] }> = new Array(validItems.length);
    let providerInputTokens = 0;
    let nextIdx = 0;

    const worker = async () => {
      while (nextIdx < validItems.length) {
        const idx = nextIdx;
        nextIdx += 1;
        const item = validItems[idx];
        const result = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: item.text,
        });
        const vector = result.embeddings?.[0]?.values || [];
        if (vector.length === 0) {
          throw new Error(`No embedding vector returned for ${item.id}.`);
        }
        const usage = extractUsage(result);
        providerInputTokens += usage.inputTokens || usage.totalTokens || 0;
        results[idx] = { id: item.id, vector };
      }
    };

    const poolSize = Math.min(EMBED_CONCURRENCY, validItems.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));

    const totalChars = validItems.reduce((sum, i) => sum + i.text.length, 0);
    const inputTokens =
      providerInputTokens > 0
        ? providerInputTokens
        : estimateTokensFallback('x'.repeat(totalChars));

    res.json({
      embeddings: results,
      model: 'gemini-embedding-2',
      tokenRecord: {
        operation: 'embeddings',
        inputTokens,
        outputTokens: 0,
        totalTokens: inputTokens,
        model: 'gemini-embedding-2',
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to compute semantic embeddings.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/embeddings/search', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      query?: string;
      candidates?: Array<{ id: string; vector: number[] }>;
    };
    const query = String(body.query || '').trim();
    const candidates = Array.isArray(body.candidates) ? body.candidates : [];

    if (!query) {
      res.status(400).json({ error: 'Search query cannot be empty.' });
      return;
    }
    if (candidates.length === 0) {
      res.json({ ranked: [], model: 'gemini-embedding-2' });
      return;
    }

    const qRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: query.slice(0, 1000),
    });
    const queryVec = qRes.embeddings?.[0]?.values || [];
    if (queryVec.length === 0) {
      res.status(502).json({ error: 'Could not embed search query.' });
      return;
    }

    const ranked = candidates
      .filter((c) => c && c.id && Array.isArray(c.vector) && c.vector.length === queryVec.length)
      .map((c) => ({
        id: String(c.id),
        similarity: Number(serverCosineSimilarity(queryVec, c.vector).toFixed(4)),
      }))
      .sort((a, b) => b.similarity - a.similarity);

    const qUsage = extractUsage(qRes);
    const inputTokens =
      qUsage.inputTokens || qUsage.totalTokens || estimateTokensFallback(query);
    res.json({
      ranked,
      model: 'gemini-embedding-2',
      tokenRecord: {
        operation: 'embeddings',
        inputTokens,
        outputTokens: 0,
        totalTokens: inputTokens,
        model: 'gemini-embedding-2',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Semantic search failed.';
    res.status(500).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Sort, Score & Decide (gemini-decision-2 via Decisions API on v1beta)
// ---------------------------------------------------------------------------
const SERVER_CLARITY_RUBRIC = [
  'Unclear: fragmented, hard to follow, or missing core context.',
  'Fair: main topic is present, though details or terms stay vague.',
  'Clear: well-structured points with understandable context and takeaways.',
  'Crystal clear: crisp statements, concrete specifics, and easy to scan.',
];

const SERVER_ACTIONABILITY_RUBRIC = [
  'No actions: purely informational with nothing concrete to do next.',
  'Vague next steps: hints at follow-up without clear owners or timing.',
  'Clear tasks: specific follow-ups mentioned, though dates or owners vary.',
  'Ready to execute: concrete tasks with clear owners, scope, or deadlines.',
];

const SERVER_URGENCY_RUBRIC = [
  'Routine: low urgency with no time pressure mentioned.',
  'Upcoming: worthwhile soon, no immediate deadline or risk.',
  'Time-sensitive: tied to a near-term event, date, or dependency.',
  'Urgent: explicit tight deadline, blocker, or immediate follow-up required.',
];

const SERVER_TAG_OPTIONS: Array<{ key: string; tag: string; desc: string }> = [
  { key: 'tag_work', tag: 'Work', desc: 'work, projects, colleagues, or workplace meetings' },
  { key: 'tag_study', tag: 'Study', desc: 'classes, lectures, exams, homework, or learning' },
  { key: 'tag_health', tag: 'Health', desc: 'medical visits, prescriptions, wellness, or health' },
  { key: 'tag_research', tag: 'Research', desc: 'interviews, user research, discovery, or analysis' },
  { key: 'tag_sales', tag: 'Sales', desc: 'sales calls, deals, customers, pricing, or demos' },
  { key: 'tag_planning', tag: 'Planning', desc: 'schedules, timelines, roadmaps, or planning' },
  { key: 'tag_finance', tag: 'Finance', desc: 'budgets, invoices, costs, taxes, or money' },
  { key: 'tag_personal', tag: 'Personal', desc: 'personal memos, errands, family, or life admin' },
];

function urgencyLevelFromScore(score: number): {
  level: 'routine' | 'upcoming' | 'time_sensitive' | 'urgent';
  label: string;
} {
  if (score >= 2.3) return { level: 'urgent', label: 'Urgent' };
  if (score >= 1.4) return { level: 'time_sensitive', label: 'Time-sensitive' };
  if (score >= 0.7) return { level: 'upcoming', label: 'Upcoming' };
  return { level: 'routine', label: 'Routine' };
}

function getTopScoreLabel(
  probabilities: Record<string, number>,
  legend: Record<string, string>,
  fallback: string
): string {
  const top = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];
  const full = top ? legend[top] : fallback;
  return (full || fallback).split(':')[0].trim();
}

app.post('/api/decisions/recording', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      title?: string;
      language?: string;
      durationSec?: number;
      summary?: string;
      transcript?: string;
    };

    const payload = JSON.stringify({
      title: String(body.title || '').slice(0, 300),
      language: String(body.language || 'English'),
      durationSec: Number(body.durationSec || 0),
      summary: String(body.summary || '').slice(0, 2000),
      transcript: String(body.transcript || '').slice(0, 12000),
    });

    if (!body.title && !body.transcript && !body.summary) {
      res.status(400).json({ error: 'Not enough recording content to analyze.' });
      return;
    }

    const questions: Record<
      string,
      | { type: 'noul'; instructions: string; criteria?: { true_description: string; false_description: string } }
      | { type: 'choice'; instructions: string; criteria: Record<string, string> }
      | { type: 'score'; instructions: string; criteria: string[] }
    > = {
      recording_type: {
        type: 'choice',
        instructions:
          'Which single recording category best fits the conversation or audio content?',
        criteria: {
          appointment: 'Doctor visits, clinic check-ins, support calls, or consultations.',
          interview: 'User interviews, job interviews, journalism, or Q&A research.',
          meeting: 'Team syncs, sprint reviews, project meetings, or group planning.',
          personal: 'Solo voice memos, thoughts, reminders, or personal notes.',
          sales: 'Sales discovery, product demos, pricing, or buyer qualification.',
          study: 'Lectures, classes, exam prep, tutoring, or academic study notes.',
        },
      },
      clarity: {
        type: 'score',
        instructions: 'How clear, well-structured, and easy to understand is this recording content?',
        criteria: SERVER_CLARITY_RUBRIC,
      },
      actionability: {
        type: 'score',
        instructions: 'How concrete and actionable are the next steps, tasks, or decisions in this recording?',
        criteria: SERVER_ACTIONABILITY_RUBRIC,
      },
      follow_up_needed: {
        type: 'noul',
        instructions: 'Does this recording clearly require at least one follow-up action after it ends?',
        criteria: {
          true_description: 'Mentions a task, check-in, decision, refill, or next meeting to do.',
          false_description: 'Purely informational with no follow-up needed.',
        },
      },
    };

    for (const opt of SERVER_TAG_OPTIONS) {
      questions[opt.key] = {
        type: 'noul',
        instructions: `Would the folder tag "${opt.tag}" fit this recording?`,
        criteria: {
          true_description: `The recording is clearly about ${opt.desc}.`,
          false_description: `The recording is unrelated to ${opt.desc}.`,
        },
      };
    }

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: [{ type: 'text', text: payload }],
      questions,
    });

    const answers = result.answers;
    if (!answers) {
      res.status(400).json({
        error: 'Decisions API did not return answers for this content (it may have been blocked by safety filters).',
      });
      return;
    }

    const typeAns = answers.recording_type;
    const clarityAns = answers.clarity;
    const actionAns = answers.actionability;
    const followUpAns = answers.follow_up_needed;

    const suggestedTags = SERVER_TAG_OPTIONS.map((opt) => {
      const ans = answers[opt.key];
      const prob = ans?.type === 'noul' ? Number(ans.noul) : 0;
      return { tag: opt.tag, probability: Number(prob.toFixed(3)) };
    })
      .filter((t) => t.probability >= 0.55)
      .sort((a, b) => b.probability - a.probability)
      .slice(0, 3);

    const clarityScore = clarityAns?.type === 'score' ? Number(clarityAns.score) : 0;
    const actionScore = actionAns?.type === 'score' ? Number(actionAns.score) : 0;

    const decisionUsage = extractUsage(result);
    const inputTokens =
      decisionUsage.inputTokens || decisionUsage.totalTokens || estimateTokensFallback(payload);
    const outputTokens = decisionUsage.outputTokens || 0;

    res.json({
      decision: {
        suggestedType: typeAns?.type === 'choice' ? typeAns.choice : 'meeting',
        suggestedTypeConfidence:
          typeAns?.type === 'choice' ? Number(typeAns.confidence.toFixed(3)) : 0,
        suggestedTags,
        clarityScore: Number(clarityScore.toFixed(2)),
        clarityLabel:
          clarityAns?.type === 'score'
            ? getTopScoreLabel(clarityAns.probabilities, clarityAns.legend, 'Clear')
            : 'Clear',
        clarityConfidence:
          clarityAns?.type === 'score' ? Number(clarityAns.confidence.toFixed(3)) : 0,
        actionabilityScore: Number(actionScore.toFixed(2)),
        actionabilityLabel:
          actionAns?.type === 'score'
            ? getTopScoreLabel(actionAns.probabilities, actionAns.legend, 'Clear tasks')
            : 'Clear tasks',
        actionabilityConfidence:
          actionAns?.type === 'score' ? Number(actionAns.confidence.toFixed(3)) : 0,
        followUpProbability:
          followUpAns?.type === 'noul' ? Number(followUpAns.noul.toFixed(3)) : 0,
        model: 'gemini-decision-2',
        analyzedAt: new Date().toISOString(),
      },
      tokenRecord: {
        operation: 'decisions',
        inputTokens,
        outputTokens,
        totalTokens: decisionUsage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-decision-2',
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to score and categorize this recording.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/decisions/tasks', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = req.body as {
      tasks?: Array<{ id: string; text: string; callTitle?: string }>;
    };
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 100) : [];
    if (tasks.length === 0) {
      res.status(400).json({ error: 'No tasks provided to prioritize.' });
      return;
    }

    const inputText = tasks
      .map((t, idx) => `${idx + 1}. [${t.callTitle || 'Recording'}] ${t.text}`)
      .join('\n');

    const questions: Record<
      string,
      | { type: 'noul'; instructions: string; criteria?: { true_description: string; false_description: string } }
      | { type: 'score'; instructions: string; criteria: string[] }
    > = {};

    tasks.forEach((t, idx) => {
      questions[`urg_${idx}`] = {
        type: 'score',
        instructions: `How urgent is this action item: "${t.text}" (from "${t.callTitle || 'Recording'}")?`,
        criteria: SERVER_URGENCY_RUBRIC,
      };
      questions[`due_${idx}`] = {
        type: 'noul',
        instructions: `Does this action item mention an explicit deadline, day, time, or schedule cue: "${t.text}"?`,
        criteria: {
          true_description: 'Includes a day, date, time, "tonight", "today", "tomorrow", or week count.',
          false_description: 'No specific time or deadline phrase.',
        },
      };
    });

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: [{ type: 'text', text: inputText }],
      questions,
    });

    const answers = result.answers;
    if (!answers) {
      res.status(400).json({
        error: 'Decisions API did not return task priorities.',
      });
      return;
    }

    const now = new Date().toISOString();
    const priorities: Record<
      string,
      {
        urgencyScore: number;
        level: 'routine' | 'upcoming' | 'time_sensitive' | 'urgent';
        label: string;
        hasDueCue: boolean;
        dueCueProbability: number;
        confidence: number;
        updatedAt: string;
      }
    > = {};

    tasks.forEach((t, idx) => {
      const urg = answers[`urg_${idx}`];
      const due = answers[`due_${idx}`];
      const score = urg?.type === 'score' ? Number(urg.score) : 0;
      const mapped = urgencyLevelFromScore(score);
      const dueProb = due?.type === 'noul' ? Number(due.noul) : 0;
      priorities[t.id] = {
        urgencyScore: Number(score.toFixed(2)),
        level: mapped.level,
        label: mapped.label,
        hasDueCue: dueProb >= 0.55,
        dueCueProbability: Number(dueProb.toFixed(3)),
        confidence: urg?.type === 'score' ? Number(urg.confidence.toFixed(3)) : 0,
        updatedAt: now,
      };
    });

    const tasksUsage = extractUsage(result);
    const inputTokens =
      tasksUsage.inputTokens || tasksUsage.totalTokens || estimateTokensFallback(inputText);
    const outputTokens = tasksUsage.outputTokens || 0;
    res.json({
      priorities,
      model: 'gemini-decision-2',
      tokenRecord: {
        operation: 'decisions',
        inputTokens,
        outputTokens,
        totalTokens: tasksUsage.totalTokens || inputTokens + outputTokens,
        model: 'gemini-decision-2',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to prioritize tasks.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  // Live Speech-to-Speech Translation WebSocket bridge (/api/live-translate)
  const ALLOWED_LIVE_VOICES = new Set(['Kore', 'Puck', 'Zephyr', 'Charon']);
  const MAX_LIVE_FRAME_BYTES = 64 * 1024; // 64 KB
  const MAX_LIVE_SESSION_MS = 15 * 60 * 1000; // 15 minutes
  const BASE64_RE = /^[A-Za-z0-9+/=]+$/;

  const isAllowedWsOrigin = (request: http.IncomingMessage): boolean => {
    const originHeader = request.headers.origin;
    if (!originHeader) return true; // Non-browser clients / same-origin checks without Origin
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const rawHost = String(
        request.headers['x-forwarded-host'] || request.headers.host || ''
      )
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (!rawHost) return false;
      return originHost === rawHost;
    } catch {
      return false;
    }
  };

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_LIVE_FRAME_BYTES,
  });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/api/live-translate') {
        if (!isAllowedWsOrigin(request)) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          error: 'Cloud AI is not configured right now. Check GEMINI_API_KEY in Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const targetParam = (reqUrl.searchParams.get('targetLanguage') || 'en').toLowerCase();
    const targetLanguageCode = ['en', 'de', 'vi', 'zh'].includes(targetParam) ? targetParam : 'en';
    const rawVoice = (reqUrl.searchParams.get('voice') || '').trim();
    const voiceName = ALLOWED_LIVE_VOICES.has(rawVoice) ? rawVoice : '';

    let sessionClosed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let sessionTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (sessionTimer) {
        clearTimeout(sessionTimer);
        sessionTimer = null;
      }
      if (sessionClosed) return;
      sessionClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    };

    sessionTimer = setTimeout(() => {
      if (clientWs.readyState === 1) {
        clientWs.send(
          JSON.stringify({
            error: 'Live session reached the 15-minute maximum duration.',
          })
        );
        clientWs.close(1000, 'Session limit reached');
      }
      cleanup();
    }, MAX_LIVE_SESSION_MS);

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
          ...(voiceName
            ? {
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              }
            : {}),
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== 1) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
          },
          onerror: (err: Event | ErrorEvent) => {
            if (clientWs.readyState === 1) {
              const msg =
                'message' in err && typeof err.message === 'string'
                  ? err.message
                  : 'Live translation connection error.';
              clientWs.send(JSON.stringify({ error: msg }));
            }
          },
          onclose: () => {
            if (!sessionClosed && clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ closed: true }));
              clientWs.close();
            }
            cleanup();
          },
        },
      });

      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ ready: true, targetLanguageCode }));
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not start live translation session.';
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      cleanup();
      return;
    }

    clientWs.on('message', (rawData) => {
      if (sessionClosed || !session) return;
      const byteLength = Buffer.isBuffer(rawData)
        ? rawData.length
        : Buffer.byteLength(rawData.toString());
      if (byteLength > MAX_LIVE_FRAME_BYTES) return;
      try {
        const parsed = JSON.parse(rawData.toString()) as { audio?: unknown };
        if (
          typeof parsed?.audio === 'string' &&
          parsed.audio.length > 0 &&
          parsed.audio.length <= MAX_LIVE_FRAME_BYTES &&
          BASE64_RE.test(parsed.audio)
        ) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client and attempts a WebSocket connection to
    // port 24678 even when hmr: false and ws: false are set in middleware mode.
    // Serve a WebSocket-free shim that preserves Vite's public client exports.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const [pathname, hash] = url.split('#');
  const [base, search] = pathname.split('?');
  const nextSearch = search ? \`\${search}&\${queryToInject}\` : queryToInject;
  return \`\${base}?\${nextSearch}\${hash ? \`#\${hash}\` : ''}\`;
}

export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CallCompass server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CallCompass server:', err);
  process.exit(1);
});
