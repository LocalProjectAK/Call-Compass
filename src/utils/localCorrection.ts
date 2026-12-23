import type { ProposedSegmentEdit, Speaker, TranscriptSegment } from '../types';
import { formatTime, parseTimestampToSec } from './format';

/**
 * Smart offline correction parser for instant local edits without internet.
 * Handles:
 *  - Replacing phrases: `change "foo" to "bar"` / `replace foo with bar`
 *  - Timestamp speaker swap: `at 01:15 that was Sarah speaking`
 *  - Timestamp range edits combined with replacement text
 */
export function runLocalCorrectionParser(
  instruction: string,
  speakers: Speaker[],
  segments: TranscriptSegment[]
): { reply: string; proposedEdits: ProposedSegmentEdit[]; handled: boolean } {
  const text = instruction.trim();
  const lower = text.toLowerCase();

  // Extract any mentioned timestamp (MM:SS or H:MM:SS)
  const tsMatches = [...text.matchAll(/\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b/g)]
    .map((m) => parseTimestampToSec(m[0]))
    .filter((n): n is number => n !== null);

  const rangeStart = tsMatches[0] ?? null;
  const rangeEnd = tsMatches[1] ?? (rangeStart !== null ? rangeStart + 15 : null);

  const inRange = (seg: TranscriptSegment) => {
    if (rangeStart === null) return true;
    const end = rangeEnd ?? rangeStart + 15;
    return seg.endSec >= rangeStart - 3 && seg.startSec <= end + 3;
  };

  // 1) Check global or range phrase replacement: change "X" to "Y" / replace "X" with "Y" (supports DE/VI/ZH)
  const replaceMatch =
    text.match(/(?:change|replace|fix|ändere|ersetze|đổi|sửa|修改|替换)\s+["'“”「」](.+?)["'“”「」]\s+(?:to|with|into|zu|durch|thành|为|成)\s+["'“”「」](.+?)["'“”「」]/iu) ||
    text.match(/(?:change|replace)\s+([^\s,]+(?:\s+[^\s,]+){0,3})\s+(?:to|with)\s+([^\s,.]+(?:\s+[^\s,.]+){0,4})/i);

  if (replaceMatch) {
    const oldPhrase = replaceMatch[1].trim();
    const newPhrase = replaceMatch[2].trim();
    if (oldPhrase.length >= 1) {
      const esc = oldPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(esc, 'giu');
      const edits: ProposedSegmentEdit[] = [];
      for (const seg of segments) {
        if (!inRange(seg)) continue;
        if (regex.test(seg.text)) {
          regex.lastIndex = 0;
          const updated = seg.text.replace(regex, newPhrase);
          if (updated !== seg.text) {
            edits.push({
              segmentId: seg.id,
              oldSpeakerId: seg.speakerId,
              newSpeakerId: seg.speakerId,
              oldText: seg.text,
              newText: updated,
              startSec: seg.startSec,
              endSec: seg.endSec,
              reason: `Offline phrase replacement: "${oldPhrase}" → "${newPhrase}"`,
            });
          }
        }
      }
      if (edits.length > 0) {
        return {
          handled: true,
          proposedEdits: edits,
          reply: `Found ${edits.length} matching line${edits.length === 1 ? '' : 's'} locally. Review the before/after preview below and click Apply Change to update.`,
        };
      }
    }
  }

  // 2) Check speaker reassignment at timestamp: "at 01:15 that was <Speaker> speaking"
  const wantsSpeakerChange =
    /speaker|speaking|said by|was\s+\p{L}|switch|assign|belongs to|not\s+me|not\s+the|sprecher|người nói|说话人/iu.test(lower);
  if (wantsSpeakerChange && rangeStart !== null && speakers.length > 1) {
    let targetSpeaker: Speaker | undefined = speakers.find((sp) =>
      lower.includes(sp.label.toLowerCase()) ||
      lower.includes(sp.label.toLowerCase().split(/[\s(]/)[0])
    );
    if (!targetSpeaker && /\b(customer|prospect|buyer|client|user|kunde|khách)\b|用户/iu.test(lower)) {
      targetSpeaker = speakers.find((sp) => sp.role === 'customer');
    }
    if (!targetSpeaker && /\b(rep|sales|interviewer|me|host|my)\b|研究员/iu.test(lower)) {
      targetSpeaker = speakers.find((sp) => sp.role === 'rep');
    }

    const targets = segments.filter(inRange);
    if (targets.length > 0) {
      // If user said "not me" or didn't name target, flip to the other speaker when there are 2
      const chosen =
        targetSpeaker ||
        (speakers.length === 2 ? speakers.find((s) => s.id !== targets[0].speakerId) : undefined);

      if (chosen) {
        const edits: ProposedSegmentEdit[] = targets
          .filter((s) => s.speakerId !== chosen.id)
          .map((s) => ({
            segmentId: s.id,
            oldSpeakerId: s.speakerId,
            newSpeakerId: chosen.id,
            oldText: s.text,
            newText: s.text,
            startSec: s.startSec,
            endSec: s.endSec,
            reason: `Reassign speaker to ${chosen.label} (${formatTime(s.startSec)})`,
          }));

        if (edits.length > 0) {
          return {
            handled: true,
            proposedEdits: edits,
            reply: `Ready to reassign ${edits.length} segment${edits.length === 1 ? '' : 's'} near ${formatTime(rangeStart)} to ${chosen.label}. Review and apply below.`,
          };
        }
      }
    }
  }

  return {
    handled: false,
    proposedEdits: [],
    reply:
      'That instruction looks open-ended for offline matching. Try quoting exact words (e.g., change "price board" to "playbook"), include a timestamp for a speaker swap (e.g., at 01:15 that was Customer), or queue it for Cloud AI when back online.',
  };
}
