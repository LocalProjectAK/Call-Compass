import type { CallType, EngagementEventType, RecordingPresetId } from '../types';

export interface RecordingPresetMeta {
  id: RecordingPresetId;
  label: string;
  shortLabel: string;
  description: string;
  focusPlaceholder: string;
  timelineTitle: string;
  highlightsTitle: string;
  speakerDefaults: [string, string];
  isSales: boolean;
}

export const RECORDING_PRESETS: RecordingPresetMeta[] = [
  {
    id: 'auto',
    label: 'Auto-detect',
    shortLabel: 'Auto',
    description: 'Picks the clearest structure from what was said.',
    focusPlaceholder: 'e.g. key dates, promises, or anything you want remembered',
    timelineTitle: 'Conversation Timeline',
    highlightsTitle: 'Quick Highlights',
    speakerDefaults: ['Speaker 1', 'Speaker 2'],
    isSales: false,
  },
  {
    id: 'personal',
    label: 'Personal & Memo',
    shortLabel: 'Memo',
    description: 'Voice notes, ideas, reminders, and reflections.',
    focusPlaceholder: 'e.g. weekend plans, errands, or project ideas',
    timelineTitle: 'Note Timeline',
    highlightsTitle: 'Key Reminders & Ideas',
    speakerDefaults: ['Me', 'Other speaker'],
    isSales: false,
  },
  {
    id: 'appointment',
    label: 'Appointment & Support',
    shortLabel: 'Appointment',
    description: 'Doctor visits, advisor chats, repairs, or service calls.',
    focusPlaceholder: 'e.g. dosage changes, reference numbers, next visit date',
    timelineTitle: 'Visit Timeline',
    highlightsTitle: 'Important Details & Reminders',
    speakerDefaults: ['Me', 'Provider / Agent'],
    isSales: false,
  },
  {
    id: 'meeting',
    label: 'Meeting & Sync',
    shortLabel: 'Meeting',
    description: 'Team updates, planning, decisions, and task owners.',
    focusPlaceholder: 'e.g. launch deadline, blockers, who owns what',
    timelineTitle: 'Meeting Timeline',
    highlightsTitle: 'Decisions & Next Steps',
    speakerDefaults: ['Host', 'Participant'],
    isSales: false,
  },
  {
    id: 'study',
    label: 'Study & Lecture',
    shortLabel: 'Study',
    description: 'Classes, workshops, tutorials, and key concepts.',
    focusPlaceholder: 'e.g. exam topics, definitions, formulas to review',
    timelineTitle: 'Lesson Timeline',
    highlightsTitle: 'Core Concepts & Review Notes',
    speakerDefaults: ['Instructor', 'Student'],
    isSales: false,
  },
  {
    id: 'interview',
    label: 'Interview & Podcast',
    shortLabel: 'Interview',
    description: 'Conversations, research interviews, and takeaways.',
    focusPlaceholder: 'e.g. memorable quotes, stories, recurring themes',
    timelineTitle: 'Episode Timeline',
    highlightsTitle: 'Standout Quotes & Themes',
    speakerDefaults: ['Host', 'Guest'],
    isSales: false,
  },
  {
    id: 'sales',
    label: 'Sales & Discovery',
    shortLabel: 'Sales',
    description: 'Client calls, needs, objections, and next steps.',
    focusPlaceholder: 'e.g. budget fit, legal blockers, pilot timing',
    timelineTitle: 'Engagement Timeline',
    highlightsTitle: 'Coaching Recap',
    speakerDefaults: ['Rep', 'Customer'],
    isSales: true,
  },
];

export function normalizeCallType(callType?: CallType): RecordingPresetId {
  if (!callType) return 'auto';
  if (callType === 'mixed' || callType === 'discovery') return 'sales';
  if (RECORDING_PRESETS.some((p) => p.id === callType)) {
    return callType;
  }
  return 'auto';
}

export function isSalesCallType(callType?: CallType): boolean {
  return normalizeCallType(callType) === 'sales';
}

export function getPresetMeta(callType?: CallType): RecordingPresetMeta {
  const id = normalizeCallType(callType);
  return RECORDING_PRESETS.find((p) => p.id === id) || RECORDING_PRESETS[0];
}

export interface EventDisplayMeta {
  label: string;
  dotClass: string;
  textClass: string;
}

const SALES_EVENT_META: Record<EngagementEventType, EventDisplayMeta> = {
  question: { label: 'Question', dotClass: 'bg-teal-700', textClass: 'text-teal-800' },
  key_point: { label: 'Key point', dotClass: 'bg-stone-600', textClass: 'text-stone-700' },
  decision: { label: 'Decision', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  task: { label: 'Action', dotClass: 'bg-sky-700', textClass: 'text-sky-800' },
  reminder: { label: 'Reminder', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
  highlight: { label: 'Highlight', dotClass: 'bg-teal-600', textClass: 'text-teal-800' },
  objection: { label: 'Objection', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
  buying_signal: { label: 'Buying signal', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  pain_point: { label: 'Pain point', dotClass: 'bg-rose-600', textClass: 'text-rose-700' },
  next_step: { label: 'Next step', dotClass: 'bg-sky-700', textClass: 'text-sky-800' },
  win: { label: 'Win', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  opportunity: { label: 'Opportunity', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
};

const EVERYDAY_EVENT_META: Record<EngagementEventType, EventDisplayMeta> = {
  question: { label: 'Question', dotClass: 'bg-teal-700', textClass: 'text-teal-800' },
  key_point: { label: 'Key point', dotClass: 'bg-stone-700', textClass: 'text-stone-800' },
  decision: { label: 'Decision', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  task: { label: 'Task', dotClass: 'bg-sky-700', textClass: 'text-sky-800' },
  reminder: { label: 'Reminder', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
  highlight: { label: 'Highlight', dotClass: 'bg-teal-600', textClass: 'text-teal-800' },
  objection: { label: 'Concern', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
  buying_signal: { label: 'Positive moment', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  pain_point: { label: 'Issue raised', dotClass: 'bg-rose-600', textClass: 'text-rose-700' },
  next_step: { label: 'Next step', dotClass: 'bg-sky-700', textClass: 'text-sky-800' },
  win: { label: 'Highlight', dotClass: 'bg-emerald-700', textClass: 'text-emerald-800' },
  opportunity: { label: 'Follow-up note', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
};

export function getEventMeta(
  eventType: EngagementEventType,
  callType?: CallType
): EventDisplayMeta {
  const table = isSalesCallType(callType) ? SALES_EVENT_META : EVERYDAY_EVENT_META;
  return table[eventType] || table.key_point;
}

export function getAssistantQuickPrompts(
  scope: 'transcript' | 'summary',
  callType?: CallType,
  hasSampleNames?: boolean
): string[] {
  if (scope === 'transcript') {
    if (hasSampleNames) {
      return [
        'Change "rate sheets" to "carrier tariffs"',
        'At 02:32 that was Priya speaking, not Jordan',
        'Clean up phrasing around 01:38',
      ];
    }
    return [
      'Change "old term" to "correct term"',
      'At 01:15 that was Speaker 2 speaking',
      'Clean up filler words in the opening line',
    ];
  }

  if (hasSampleNames) {
    return [
      'What did Priya say about legal approval?',
      'Add action item: Share offline privacy brief with Legal',
      'Change "two regional leads" to "three regional leads"',
    ];
  }

  const preset = normalizeCallType(callType);
  if (preset === 'appointment') {
    return [
      'What reminders or dates were mentioned?',
      'Add action item: Confirm follow-up appointment date',
      'Keep the TL;DR shorter and simpler',
    ];
  }
  if (preset === 'study') {
    return [
      'Which questions or concepts came up most?',
      'Add key takeaway: Review the main example before Friday',
      'Rewrite the headline for quick study notes',
    ];
  }
  return [
    'What were the main decisions or takeaways?',
    'Add action item: Follow up on open questions',
    'Make the summary wording clearer',
  ];
}
