export type RecordingPresetId =
  | 'auto'
  | 'personal'
  | 'appointment'
  | 'meeting'
  | 'study'
  | 'interview'
  | 'sales';

export type CallType = RecordingPresetId | 'discovery' | 'mixed';
export type ProcessingMode = 'cloud' | 'local';
export type CallStatus = 'ready' | 'queued' | 'processing' | 'error';

export type EngagementEventType =
  | 'question'
  | 'key_point'
  | 'decision'
  | 'task'
  | 'reminder'
  | 'highlight'
  | 'objection'
  | 'buying_signal'
  | 'pain_point'
  | 'next_step'
  | 'win'
  | 'opportunity';

export interface Speaker {
  id: string;
  label: string;
  role: 'rep' | 'customer' | 'other';
}

export interface TranscriptSegment {
  id: string;
  startSec: number;
  endSec: number;
  speakerId: string;
  text: string;
  translatedText?: string;
}

export interface EngagementEvent {
  id: string;
  timestampSec: number;
  type: EngagementEventType;
  label: string;
  segmentId?: string;
}

export interface CoachingPoint {
  id: string;
  title: string;
  explanation: string;
  suggestedAction: string;
  timestamps: number[];
}

export interface CoachingCard {
  summary: string;
  wins: CoachingPoint[];
  opportunities: CoachingPoint[];
  discoveryDepthNote: string;
  nextStepNote: string;
}

export interface ProposedSegmentEdit {
  segmentId: string;
  oldSpeakerId: string;
  newSpeakerId: string;
  oldText: string;
  newText: string;
  startSec: number;
  endSec: number;
  reason: string;
}

export interface ChatCorrectionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  proposedEdits?: ProposedSegmentEdit[];
  applied?: boolean;
  queued?: boolean;
  source?: 'cloud' | 'local';
}

export interface UndoSnapshot {
  id: string;
  timestamp: string;
  description: string;
  segments: TranscriptSegment[];
  speakers: Speaker[];
}

export type SummaryDepth = 'concise' | 'balanced' | 'detailed';

export interface SummaryHighlight {
  id: string;
  timestampSec: number;
  label: string;
  quote: string;
}

export interface BookmarkNote {
  id: string;
  timestampSec: number;
  note: string;
  createdAt: string;
}

export interface AudioSummaryRecord {
  headline: string;
  tldr: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: string[];
  openQuestions: string[];
  highlights: SummaryHighlight[];
  depth: SummaryDepth;
  source: 'cloud' | 'local';
  modelLabel: string;
  outputLanguage?: string;
  consentGrantedAt: string;
  updatedAt: string;
}

export type SummaryEditableField =
  | 'headline'
  | 'tldr'
  | 'keyPoints'
  | 'decisions'
  | 'actionItems'
  | 'openQuestions';

export interface SummaryProposedEdit {
  id: string;
  field: SummaryEditableField;
  action: 'replace_field' | 'replace_item' | 'add_item' | 'remove_item';
  index?: number;
  oldValue: string;
  newValue: string;
  reason: string;
}

export interface SummaryChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source?: 'cloud' | 'local';
  proposedEdits?: SummaryProposedEdit[];
  applied?: boolean;
  citations?: number[];
}

export interface SummaryUndoSnapshot {
  id: string;
  timestamp: string;
  description: string;
  summary: AudioSummaryRecord;
}

export interface EmbeddingCacheRecord {
  vector: number[];
  contentHash: string;
  model: string;
  updatedAt: string;
}

export interface RecordingDecisionSnapshot {
  suggestedType: RecordingPresetId;
  suggestedTypeConfidence: number;
  suggestedTags: Array<{ tag: string; probability: number }>;
  clarityScore: number; // 0–3 weighted index
  clarityLabel: string;
  clarityConfidence: number;
  actionabilityScore: number; // 0–3 weighted index
  actionabilityLabel: string;
  actionabilityConfidence: number;
  followUpProbability: number;
  model: string;
  analyzedAt: string;
}

export type TaskPriorityLevel = 'routine' | 'upcoming' | 'time_sensitive' | 'urgent';

export interface TaskPriorityRecord {
  urgencyScore: number; // 0–3 weighted index
  level: TaskPriorityLevel;
  label: string;
  hasDueCue: boolean;
  dueCueProbability: number;
  confidence: number;
  updatedAt: string;
}

export type LibraryChatRolePreset = 'research' | 'study' | 'planner';
export type LibraryChatModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export interface LibraryChatCitation {
  callId: string;
  callTitle: string;
  timestampSec?: number;
}

export interface LibraryChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: LibraryChatModelId;
  persona?: LibraryChatRolePreset;
  citations?: LibraryChatCitation[];
}

export interface TokenUsageRecord {
  id: string;
  callId: string;
  callTitle: string;
  operation:
    | 'transcribe'
    | 'coaching'
    | 'correction_chat'
    | 'summarize'
    | 'summary_chat'
    | 'translate'
    | 'library_chat'
    | 'embeddings'
    | 'decisions'
    | 'live_translate';
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  model: string;
  timestamp: string;
}

export interface CallRecord {
  id: string;
  title: string;
  callType: CallType;
  focusNote?: string;
  createdAt: string;
  updatedAt: string;
  durationSec: number;
  audioFileName: string;
  audioMimeType: string;
  audioSizeBytes: number;
  hasAudioBlob: boolean;
  sampleAudioUrl?: string;
  isSample?: boolean;
  processingMode: ProcessingMode;
  localModelId?: string;
  language: string;
  translatedToEnglish?: boolean;
  status: CallStatus;
  errorMessage?: string;
  speakers: Speaker[];
  segments: TranscriptSegment[];
  events: EngagementEvent[];
  coaching: CoachingCard;
  chatHistory: ChatCorrectionMessage[];
  undoStack: UndoSnapshot[];
  tokensUsed: number;
  audioSummary?: AudioSummaryRecord;
  summaryChatHistory?: SummaryChatMessage[];
  summaryUndoStack?: SummaryUndoSnapshot[];
  pinned?: boolean;
  tags?: string[];
  bookmarks?: BookmarkNote[];
  completedActionItems?: Record<string, boolean>;
  embedding?: EmbeddingCacheRecord;
  decisions?: RecordingDecisionSnapshot;
  taskPriorities?: Record<string, TaskPriorityRecord>;
  excludeFromLibraryAi?: boolean;
}

export interface SyncQueueItem {
  id: string;
  callId: string;
  callTitle: string;
  jobType: 'analyze_call' | 'correction_chat';
  createdAt: string;
  status: 'waiting' | 'syncing' | 'failed';
  retryCount: number;
  lastError?: string;
  payload: {
    callType?: CallType;
    focusNote?: string;
    language?: string;
    translateToEnglish?: boolean;
    instruction?: string;
    chatMessageId?: string;
  };
}

export interface LocalModelSpec {
  id: string;
  hfModelId: string;
  kind?: 'asr' | 'summary';
  name: string;
  shortLabel: string;
  sizeLabel: string;
  approxBytes: number;
  ramNeeded: string;
  supportsTranslation: boolean;
  speedRating: string;
  accuracyRating: string;
  bestFor: string;
  recommendedRole?: 'default' | 'max-translate' | 'max-transcribe' | 'fast' | 'balanced' | 'quality';
  dtype: 'q4' | 'q8' | 'fp16';
  supportedLanguages?: string;
}

export interface DownloadedModelRecord {
  modelId: string;
  hfModelId: string;
  kind?: 'asr' | 'summary';
  name: string;
  sizeBytes: number;
  downloadedAt: string;
}

export interface AppSettings {
  defaultMode: ProcessingMode;
  defaultLocalModelId: string;
  defaultLocalSummaryModelId: string;
  defaultCallType: CallType;
  translateLocalToEnglish: boolean;
  samplePlaybackMode: 'studio' | 'browser_speech';
  lastBackupAt: string | null;
  autoSyncOnReconnect: boolean;
  requireCloudSummaryConsent: boolean;
  requireLocalSummaryConsent: boolean;
  defaultSummaryDepth: SummaryDepth;
  allowCloudSummaryCorrection: boolean;
  allowCloudLibraryChat: boolean;
  allowCloudSmartSearch: boolean;
  allowCloudDecisions: boolean;
  allowCloudLiveTranslate: boolean;
}

export interface CallCompassBackup {
  schemaVersion: number;
  app: 'CallCompass';
  exportedAt: string;
  includesAudio: boolean;
  settings: AppSettings;
  calls: CallRecord[];
  syncQueue: SyncQueueItem[];
  tokenLedger: TokenUsageRecord[];
  libraryChat?: LibraryChatMessage[];
  audioBlobs?: Record<string, { mimeType: string; base64: string }>;
}

export const LOCAL_WHISPER_MODELS: LocalModelSpec[] = [
  {
    id: 'whisper-tiny',
    hfModelId: 'onnx-community/whisper-tiny',
    name: 'Whisper Tiny',
    shortLabel: 'Tiny',
    sizeLabel: '~75–150 MB',
    approxBytes: 120 * 1024 * 1024,
    ramNeeded: '~0.5 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Fastest',
    accuracyRating: 'Basic drafts',
    bestFor: 'Older laptops or quick rough drafts on battery',
    dtype: 'q8',
  },
  {
    id: 'whisper-base',
    hfModelId: 'onnx-community/whisper-base',
    name: 'Whisper Base',
    shortLabel: 'Base',
    sizeLabel: '~140–290 MB',
    approxBytes: 220 * 1024 * 1024,
    ramNeeded: '~0.8 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Very fast',
    accuracyRating: 'Fair',
    bestFor: 'Everyday quick notes on 8 GB laptops without GPU acceleration',
    dtype: 'q8',
  },
  {
    id: 'whisper-small',
    hfModelId: 'onnx-community/whisper-small',
    name: 'Whisper Small',
    shortLabel: 'Small',
    sizeLabel: '~250–500 MB',
    approxBytes: 380 * 1024 * 1024,
    ramNeeded: '~1.5–2.5 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Balanced',
    accuracyRating: 'Good',
    bestFor: 'Best smooth default on standard 8 GB laptops for transcription and translation',
    recommendedRole: 'default',
    dtype: 'q8',
  },
  {
    id: 'whisper-medium',
    hfModelId: 'onnx-community/whisper-medium',
    name: 'Whisper Medium',
    shortLabel: 'Medium',
    sizeLabel: '~800 MB–1.5 GB',
    approxBytes: 1100 * 1024 * 1024,
    ramNeeded: '~2.5–4.5 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Moderate',
    accuracyRating: 'High',
    bestFor: 'Maximum smooth laptop model for translating foreign-language calls into English (16 GB RAM recommended)',
    recommendedRole: 'max-translate',
    dtype: 'q8',
  },
  {
    id: 'whisper-large-v3-turbo',
    hfModelId: 'onnx-community/whisper-large-v3-turbo',
    name: 'Whisper Large-v3-Turbo',
    shortLabel: 'Large-v3-Turbo',
    sizeLabel: '~1.6 GB',
    approxBytes: 1650 * 1024 * 1024,
    ramNeeded: '~2.5–3.5 GB free RAM/VRAM',
    supportsTranslation: false,
    speedRating: 'Fast (with WebGPU)',
    accuracyRating: 'Highest',
    bestFor: 'Maximum accuracy for native-language transcription only (does not translate to English)',
    recommendedRole: 'max-transcribe',
    dtype: 'fp16',
  },
];

export const LOCAL_SUMMARY_MODELS: LocalModelSpec[] = [
  {
    id: 'qwen2.5-0.5b-instruct',
    hfModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    kind: 'summary',
    name: 'Qwen2.5 0.5B Instruct (Fast)',
    shortLabel: 'Fast (0.5B)',
    sizeLabel: '~300–480 MB',
    approxBytes: 420 * 1024 * 1024,
    ramNeeded: '~1 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Fastest',
    accuracyRating: 'Good for short clips',
    bestFor: 'Lightweight laptops or quick private summaries in Chrome with minimal memory use',
    recommendedRole: 'fast',
    dtype: 'q4',
    supportedLanguages: 'English · German · Vietnamese · Chinese',
  },
  {
    id: 'qwen2.5-1.5b-instruct',
    hfModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    kind: 'summary',
    name: 'Qwen2.5 1.5B Instruct (Balanced)',
    shortLabel: 'Balanced (1.5B)',
    sizeLabel: '~900 MB–1.1 GB',
    approxBytes: 980 * 1024 * 1024,
    ramNeeded: '~2–3 GB free RAM',
    supportsTranslation: true,
    speedRating: 'Balanced',
    accuracyRating: 'High',
    bestFor: 'Best everyday offline summary quality across English, German, Vietnamese, and Chinese',
    recommendedRole: 'balanced',
    dtype: 'q4',
    supportedLanguages: 'English · German · Vietnamese · Chinese',
  },
  {
    id: 'qwen2.5-3b-instruct',
    hfModelId: 'onnx-community/Qwen2.5-3B-Instruct',
    kind: 'summary',
    name: 'Qwen2.5 3B Instruct (Higher Quality)',
    shortLabel: 'Quality (3B)',
    sizeLabel: '~1.8–2.2 GB',
    approxBytes: 1950 * 1024 * 1024,
    ramNeeded: '16 GB RAM recommended (WebGPU)',
    supportsTranslation: true,
    speedRating: 'Slower (GPU best)',
    accuracyRating: 'Highest local quality',
    bestFor: 'Richest nuance and action-item extraction on 16 GB laptops with Chrome WebGPU',
    recommendedRole: 'quality',
    dtype: 'q4',
    supportedLanguages: 'English · German · Vietnamese · Chinese',
  },
];

