import type {
  CallType,
  CoachingCard,
  EngagementEvent,
  Speaker,
  TranscriptSegment,
} from '../types';
import { formatTime, uid } from './format';
import { getPresetMeta, isSalesCallType } from './recordingPresets';

/**
 * Generates grounded local moments and takeaways from a Whisper transcript
 * so offline recordings immediately populate the workspace with zero audio
 * leaving the device. Adapts labels to everyday vs. sales recording types.
 */
export function buildLocalCallAnalysis(
  segments: TranscriptSegment[],
  speakers: Speaker[],
  callType: CallType = 'auto',
  focusNote?: string
): { events: EngagementEvent[]; coaching: CoachingCard } {
  const salesMode = isSalesCallType(callType);
  const preset = getPresetMeta(callType);
  const events: EngagementEvent[] = [];

  const questionSegs: TranscriptSegment[] = [];
  const objectionSegs: TranscriptSegment[] = [];
  const painSegs: TranscriptSegment[] = [];
  const buyingSegs: TranscriptSegment[] = [];
  const nextStepSegs: TranscriptSegment[] = [];
  const decisionSegs: TranscriptSegment[] = [];

  for (const seg of segments) {
    const t = seg.text.toLowerCase();
    const snippet = `${seg.text.slice(0, 56)}${seg.text.length > 56 ? '…' : ''}`;

    if (seg.text.includes('?') || seg.text.includes('？')) {
      questionSegs.push(seg);
      if (events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: 'question',
          label: `Question: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }

    if (/\b(agree|agreed|decided|confirmed|approved|plan to|let's go with|we'll do|settled on|passt gut|einplanen|beschlossen|đồng ý|chính xác|chốt|决定|确定|同意)\b/iu.test(t)) {
      decisionSegs.push(seg);
      if (!salesMode && events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: 'decision',
          label: `Decision: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }

    if (/\b(budget|expensive|price|cost|concern|worried|already use|competitor|not sure|too busy|side effect|risk|fehlt|risiko|lưu ý|担心|风险|价格)\b/iu.test(t)) {
      objectionSegs.push(seg);
      if (events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: salesMode ? 'objection' : 'reminder',
          label: salesMode ? 'Objection or concern raised' : `Note to watch: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }

    if (/\b(problem|pain|frustrat|manual|slow|broken|issue|hard to|bottleneck|waste|struggl|symptom|trouble|fehler|nhầm|khó khăn|问题|障碍|痛点)\b/iu.test(t)) {
      painSegs.push(seg);
      if (events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: salesMode ? 'pain_point' : 'key_point',
          label: salesMode ? 'Pain point surfaced' : `Key point: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }

    if (/\b(love|great|exactly|interested|pilot|trial|timeline|launch|buy|sign|approve|important|remember|key takeaway|exam|dosage|wichtig|super|mẹo|quan trọng|方便|安心|推荐)\b/iu.test(t)) {
      buyingSegs.push(seg);
      if (events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: salesMode ? 'buying_signal' : 'highlight',
          label: salesMode ? 'Positive interest signal' : `Highlight: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }

    if (/\b(next step|follow up|send over|calendar|tuesday|wednesday|thursday|friday|monday|schedule|demo|review|appointment|refill|deadline|bring|sende|erledige|checkliste|tối nay|vẽ|làm lại|待办|记得|下次)\b/iu.test(t)) {
      nextStepSegs.push(seg);
      if (events.length < 12) {
        events.push({
          id: uid('ev'),
          timestampSec: seg.startSec,
          type: salesMode ? 'next_step' : 'task',
          label: salesMode ? 'Next step mentioned' : `Task or follow-up: ${snippet}`,
          segmentId: seg.id,
        });
      }
    }
  }

  events.sort((a, b) => a.timestampSec - b.timestampSec);

  const firstTs = segments[0]?.startSec ?? 0;
  const midTs = segments[Math.floor(segments.length / 2)]?.startSec ?? 0;
  const endTs = segments[Math.max(0, segments.length - 1)]?.startSec ?? 0;
  const totalDur = Math.max(1, endTs - firstTs);

  const focusClause = focusNote?.trim() ? ` Focus requested: ${focusNote.trim()}.` : '';

  if (!salesMode) {
    const coaching: CoachingCard = {
      summary: `Captured locally as ${preset.label} from ${segments.length} transcript turns (${formatTime(totalDur)}).${focusClause} Open Summarize anytime to build a full editable recap.`,
      discoveryDepthNote:
        questionSegs.length > 0
          ? `Found ${questionSegs.length} question${questionSegs.length === 1 ? '' : 's'} worth double-checking.`
          : 'No direct questions were flagged in this draft.',
      nextStepNote:
        nextStepSegs.length > 0
          ? `Follow-up or schedule cue noticed around ${formatTime(nextStepSegs[0].startSec)}.`
          : 'No explicit deadline or follow-up date stood out yet.',
      wins: [
        {
          id: 'hl-1',
          title: decisionSegs.length > 0 ? 'Key decisions captured' : 'Clear local transcript',
          explanation:
            decisionSegs.length > 0
              ? `Detected agreement or decision language near ${formatTime(decisionSegs[0].startSec)}.`
              : `Your ${preset.label.toLowerCase()} recording was segmented privately on this device.`,
          suggestedAction: 'Jump to the timestamp above to confirm the exact wording.',
          timestamps: [decisionSegs[0]?.startSec ?? firstTs],
        },
        {
          id: 'hl-2',
          title: questionSegs.length > 0 ? 'Questions asked' : 'Main details highlighted',
          explanation:
            questionSegs.length > 0
              ? `${questionSegs.length} question${questionSegs.length === 1 ? '' : 's'} surfaced during the recording.`
              : 'Important lines were indexed along the timeline for quick scanning.',
          suggestedAction: 'Rename speakers inline if you want clearer attributions.',
          timestamps: [questionSegs[0]?.startSec ?? midTs],
        },
        {
          id: 'hl-3',
          title: nextStepSegs.length > 0 ? 'Follow-up details' : 'Ready to summarize',
          explanation:
            nextStepSegs.length > 0
              ? `Actionable follow-up cues appeared near ${formatTime(nextStepSegs[0].startSec)}.`
              : 'Everything is stored locally with zero audio leaving your device.',
          suggestedAction: 'Switch to Summarize to create a structured checklist or TL;DR.',
          timestamps: [nextStepSegs[0]?.startSec ?? endTs],
        },
      ],
      opportunities: [],
    };
    return { events, coaching };
  }

  const rep = speakers.find((s) => s.role === 'rep') || speakers[0];
  const repTurns = segments.filter((s) => s.speakerId === rep?.id);
  const longMonologues = repTurns.filter((s) => s.endSec - s.startSec > 45);

  const coaching: CoachingCard = {
    summary: `Generated locally on your device from ${segments.length} transcript segments (${formatTime(totalDur)}).${focusClause} Review speaker turn labels below or run Summarize for an editable recap.`,
    discoveryDepthNote:
      questionSegs.length >= 3
        ? `Detected ${questionSegs.length} questions across the conversation. Verify speaker attribution to measure rep-led discovery accurately.`
        : `Detected ${questionSegs.length} question mark${questionSegs.length === 1 ? '' : 's'}. Consider adding more open-ended "why" and workflow questions.`,
    nextStepNote:
      nextStepSegs.length > 0
        ? `Next-step language appeared around ${formatTime(nextStepSegs[0].startSec)}. Confirm a specific owner and calendar date.`
        : 'No explicit next-step date was detected in this draft. Double-check the closing minutes.',
    wins: [
      {
        id: 'win-1',
        title: questionSegs.length > 0 ? 'Active inquiry captured' : 'Clear recorded structure',
        explanation:
          questionSegs.length > 0
            ? `${questionSegs.length} questions were captured in the conversation, helping surface context before pitching.`
            : 'The recording was cleanly segmented on-device with zero data leaving your laptop.',
        suggestedAction: 'Keep clustering discovery questions early in the call to anchor value later.',
        timestamps: [questionSegs[0]?.startSec ?? firstTs],
      },
      {
        id: 'win-2',
        title: painSegs.length > 0 ? 'Pain points surfaced' : 'Steady conversational pacing',
        explanation:
          painSegs.length > 0
            ? `Key friction words surfaced around ${formatTime(painSegs[0].startSec)}, creating a natural tie-back for your proposal.`
            : 'Turn transitions stayed manageable across the call with natural pauses.',
        suggestedAction: 'Mirror the customer’s exact wording when summarizing their top blocker.',
        timestamps: [painSegs[0]?.startSec ?? midTs],
      },
      {
        id: 'win-3',
        title: buyingSegs.length > 0 ? 'Positive momentum moments' : 'Private local capture complete',
        explanation:
          buyingSegs.length > 0
            ? `Interest cues appeared around ${formatTime(buyingSegs[0].startSec)}.`
            : 'Full transcript and timeline are saved locally for offline review and edits.',
        suggestedAction: 'Use Ask & Edit to label speaker names cleanly, then revisit this highlight in follow-up notes.',
        timestamps: [buyingSegs[0]?.startSec ?? endTs],
      },
    ],
    opportunities: [
      {
        id: 'opp-1',
        title: 'Confirm speaker attribution',
        explanation:
          'Offline browser Whisper estimates turn switches from pauses rather than voice prints, so some back-to-back turns may share a label.',
        suggestedAction: 'Click any speaker label or ask Ask & Edit (e.g., "At 01:15 that was Customer") to fine-tune talk ratios.',
        timestamps: [firstTs],
      },
      {
        id: 'opp-2',
        title: longMonologues.length > 0 ? 'Break up longer monologues' : 'Deepen objection follow-ups',
        explanation:
          longMonologues.length > 0
            ? `A turn around ${formatTime(longMonologues[0].startSec)} lasted over 45 seconds without a break.`
            : objectionSegs.length > 0
            ? `An objection or concern appeared near ${formatTime(objectionSegs[0].startSec)}; verify it was fully explored before moving on.`
            : 'Check whether you asked about budget, timeline, and decision criteria explicitly.',
        suggestedAction: 'Pause after 20–30 seconds and ask a quick check-in like "Does that match what you’re seeing?"',
        timestamps: [longMonologues[0]?.startSec ?? objectionSegs[0]?.startSec ?? midTs],
      },
      {
        id: 'opp-3',
        title: nextStepSegs.length === 0 ? 'Lock in a concrete next step' : 'Run optional cloud polish when online',
        explanation:
          nextStepSegs.length === 0
            ? 'No explicit follow-up date or owner stood out in the closing section.'
            : 'Local coaching uses fast keyword cues. When back online, you can optionally refine nuance using Cloud AI.',
        suggestedAction: 'End every discovery call with: "Who else should join our review next Tuesday?"',
        timestamps: [nextStepSegs[0]?.startSec ?? endTs],
      },
    ],
  };

  return { events, coaching };
}
