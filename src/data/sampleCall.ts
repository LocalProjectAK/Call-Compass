import type { CallRecord } from '../types';

export function createEverydaySampleCall(): CallRecord {
  const now = new Date();
  const created = new Date(now.getTime() - 45 * 60 * 1000).toISOString();

  return {
    id: 'sample-clinic-followup',
    title: 'Dr. Patel — Allergy Follow-Up Notes',
    callType: 'appointment',
    focusNote: 'Medication schedule, side effects, and next visit date',
    createdAt: created,
    updatedAt: created,
    durationSec: 54,
    audioFileName: 'dr-patel-allergy-followup.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 432621,
    hasAudioBlob: false,
    sampleAudioUrl: '/samples/dr-patel-allergy-followup.mp3',
    isSample: true,
    tags: ['Health'],
    processingMode: 'local',
    language: 'English',
    status: 'ready',
    tokensUsed: 0,
    speakers: [
      { id: 'spk-me', label: 'Alex (Me)', role: 'other' },
      { id: 'spk-dr', label: 'Dr. Patel', role: 'other' },
    ],
    segments: [
      {
        id: 'evseg-1',
        startSec: 0,
        endSec: 6.93,
        speakerId: 'spk-dr',
        text: 'Good to see you again, Alex. How did the daily nasal spray work over the past three weeks? Any morning congestion left?',
      },
      {
        id: 'evseg-2',
        startSec: 7.38,
        endSec: 16.49,
        speakerId: 'spk-me',
        text: 'Much better during the week, though I still wake up stuffy on days I run outside. I also had mild dryness after the second spray in the evening.',
      },
      {
        id: 'evseg-3',
        startSec: 16.94,
        endSec: 28.07,
        speakerId: 'spk-dr',
        text: 'That dryness is pretty common. Let us drop down to one spray in each nostril once every morning instead of twice a day, and add a simple saline rinse after outdoor runs.',
      },
      {
        id: 'evseg-4',
        startSec: 28.52,
        endSec: 35.28,
        speakerId: 'spk-me',
        text: 'Got it. Should I keep taking the antihistamine tablet at night before bed, or only when pollen counts spike?',
      },
      {
        id: 'evseg-5',
        startSec: 35.73,
        endSec: 45.3,
        speakerId: 'spk-dr',
        text: 'Only on high-pollen days from now on—no need to take it daily if the morning spray keeps symptoms quiet. Remember to bring the inhaler if you travel in May.',
      },
      {
        id: 'evseg-6',
        startSec: 45.75,
        endSec: 53.98,
        speakerId: 'spk-dr',
        text: 'I sent the 90-day refill to Oak Street Pharmacy. Let us check in again in six weeks—around the first week of February—just to be sure everything stays steady.',
      },
    ],
    events: [
      {
        id: 'ee-1',
        timestampSec: 0,
        type: 'question',
        label: 'Checked 3-week response to daily nasal spray',
        segmentId: 'evseg-1',
      },
      {
        id: 'ee-2',
        timestampSec: 7,
        type: 'key_point',
        label: 'Mild dryness noted after evening spray',
        segmentId: 'evseg-2',
      },
      {
        id: 'ee-3',
        timestampSec: 17,
        type: 'decision',
        label: 'Switch to 1 spray per nostril every morning + saline rinse',
        segmentId: 'evseg-3',
      },
      {
        id: 'ee-4',
        timestampSec: 29,
        type: 'question',
        label: 'Asked whether antihistamine tablet is still needed daily',
        segmentId: 'evseg-4',
      },
      {
        id: 'ee-5',
        timestampSec: 36,
        type: 'reminder',
        label: 'Antihistamine only on high-pollen days; pack inhaler in May',
        segmentId: 'evseg-5',
      },
      {
        id: 'ee-6',
        timestampSec: 46,
        type: 'task',
        label: 'Pick up 90-day refill at Oak Street Pharmacy; book 6-week check-in',
        segmentId: 'evseg-6',
      },
    ],
    coaching: {
      summary:
        'Medication adjusted from twice-daily spray to once every morning with a saline rinse after outdoor runs. Refill sent to Oak Street Pharmacy and a 6-week follow-up is planned.',
      discoveryDepthNote: '2 questions answered clearly during the 54-second visit summary.',
      nextStepNote: 'Pick up the 90-day refill and schedule a check-in for early February.',
      wins: [
        {
          id: 'ev-hl-1',
          title: 'Updated morning dosage',
          explanation: 'Drop to one spray in each nostril once every morning to prevent dryness.',
          suggestedAction: 'Add a saline rinse after outdoor runs.',
          timestamps: [17],
        },
        {
          id: 'ev-hl-2',
          title: 'Antihistamine as needed only',
          explanation: 'Stop daily bedtime tablets unless pollen counts are high.',
          suggestedAction: 'Keep the inhaler packed for May travel.',
          timestamps: [36],
        },
        {
          id: 'ev-hl-3',
          title: 'Pharmacy refill & follow-up',
          explanation: '90-day refill sent to Oak Street Pharmacy; recheck in 6 weeks.',
          suggestedAction: 'Book an early February follow-up appointment.',
          timestamps: [46],
        },
      ],
      opportunities: [],
    },
    chatHistory: [
      {
        id: 'ev-chat-welcome',
        role: 'assistant',
        content:
          'Ask me to fix a speaker name, medication term, or timestamp—for example: "Change \'Oak Street Pharmacy\' to \'Main Street Pharmacy\'" or "At 00:29 that was Alex speaking."',
        timestamp: created,
        source: 'local',
      },
    ],
    undoStack: [],
  };
}

export function createSampleCall(): CallRecord {
  const now = new Date();
  const created = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();

  return {
    id: 'sample-northstar-discovery',
    title: 'Northstar Logistics — Ops Discovery Call',
    callType: 'sales',
    createdAt: created,
    updatedAt: created,
    durationSec: 129,
    audioFileName: 'northstar-ops-discovery.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 1029357,
    hasAudioBlob: false,
    sampleAudioUrl: '/samples/northstar-ops-discovery.mp3',
    isSample: true,
    tags: ['Work', 'Sales'],
    processingMode: 'cloud',
    language: 'English',
    status: 'ready',
    tokensUsed: 0,
    speakers: [
      { id: 'spk-rep', label: 'Jordan (Rep)', role: 'rep' },
      { id: 'spk-cust', label: 'Priya (VP Ops)', role: 'customer' },
    ],
    segments: [
      {
        id: 'seg-1',
        startSec: 0,
        endSec: 11.09,
        speakerId: 'spk-rep',
        text: "Thanks again for carving out time today, Priya. I noticed your team is rolling out two new regional hubs this quarter—what prompted you to look at call and dispatch review tools right now?",
      },
      {
        id: 'seg-2',
        startSec: 11.09,
        endSec: 28.44,
        speakerId: 'spk-cust',
        text: "Honestly, it's onboarding speed. Every new coordinator spends six weeks shadowing live broker calls because we don't have searchable transcripts or clear examples of how our senior folks handle detention-fee pushback. Our managers are burning eight hours a week just auditing random recordings.",
      },
      {
        id: 'seg-3',
        startSec: 28.44,
        endSec: 38.88,
        speakerId: 'spk-rep',
        text: "Eight hours a week per manager adds up fast. When they audit those calls today, what are they looking for first—pricing accuracy, objection handling, or customer follow-through?",
      },
      {
        id: 'seg-4',
        startSec: 38.88,
        endSec: 57.18,
        speakerId: 'spk-cust',
        text: "Mainly objection handling and making sure next steps are actually committed before hanging up. Oh, and one big catch: our freight contracts have sensitive rate sheets, so legal won't approve anything that forces us to ship every raw recording into a shared third-party cloud repository with mandatory accounts.",
      },
      {
        id: 'seg-5',
        startSec: 57.18,
        endSec: 72.87,
        speakerId: 'spk-rep',
        text: "That's a really important constraint—glad you flagged it up front. Our workspace keeps recordings and edits right on the analyst's laptop with no required login, and you can even run transcription locally on-device when working offline in a warehouse or on a flight.",
      },
      {
        id: 'seg-6',
        startSec: 72.87,
        endSec: 87.27,
        speakerId: 'spk-cust',
        text: "Wait, really? Running offline without a mandatory cloud login solves half my security review right there. How accurate is it on carrier acronyms and messy audio? Sometimes our coordinators say 'BOL' or 'lumper fee' and generic tools butcher it.",
      },
      {
        id: 'seg-7',
        startSec: 87.27,
        endSec: 105.56,
        speakerId: 'spk-rep',
        text: "Great question—any transcript tool can miss domain terms occasionally, so we built a correction assistant right beside the text. You just type the timestamp and what the real term was, review the diff, and it updates everywhere instantly. Even offline, quick word replacements and speaker swaps happen locally.",
      },
      {
        id: 'seg-8',
        startSec: 105.56,
        endSec: 115.12,
        speakerId: 'spk-cust',
        text: "Okay, I'd love to test this with two of our regional leads next week. What's the pricing model look like if we roll it out across thirty coordinators later in Q2?",
      },
      {
        id: 'seg-9',
        startSec: 115.12,
        endSec: 128.57,
        speakerId: 'spk-rep',
        text: "Let's walk through exact tier options once your two leads test it on real calls. How about I send a short pilot checklist today and we hold 20 minutes next Thursday at 10 AM with both leads to review accuracy and rollout budget?",
      },
    ],
    events: [
      {
        id: 'ev-1',
        timestampSec: 0,
        type: 'question',
        label: 'Opened with trigger-based discovery question',
        segmentId: 'seg-1',
      },
      {
        id: 'ev-2',
        timestampSec: 11,
        type: 'pain_point',
        label: '6-week onboarding & 8 hrs/wk manager audit cost',
        segmentId: 'seg-2',
      },
      {
        id: 'ev-3',
        timestampSec: 28,
        type: 'question',
        label: 'Narrowed down audit criteria priority',
        segmentId: 'seg-3',
      },
      {
        id: 'ev-4',
        timestampSec: 39,
        type: 'objection',
        label: 'Legal restriction on cloud audio storage & logins',
        segmentId: 'seg-4',
      },
      {
        id: 'ev-5',
        timestampSec: 57,
        type: 'win',
        label: 'Aligned local-first architecture to legal constraint',
        segmentId: 'seg-5',
      },
      {
        id: 'ev-6',
        timestampSec: 73,
        type: 'buying_signal',
        label: 'Strong relief: "solves half my security review"',
        segmentId: 'seg-6',
      },
      {
        id: 'ev-7',
        timestampSec: 80,
        type: 'objection',
        label: 'Accuracy concern on industry acronyms (BOL, lumper fee)',
        segmentId: 'seg-6',
      },
      {
        id: 'ev-8',
        timestampSec: 106,
        type: 'buying_signal',
        label: 'Customer requested pilot & Q2 pricing model',
        segmentId: 'seg-8',
      },
      {
        id: 'ev-9',
        timestampSec: 115,
        type: 'next_step',
        label: 'Proposed Thursday 10 AM pilot review with two leads',
        segmentId: 'seg-9',
      },
    ],
    coaching: {
      summary:
        'Strong, well-paced discovery call (~41% rep talk time / ~59% customer talk time). You uncovered a measurable weekly time cost, validated a strict legal privacy constraint early, and earned a concrete two-lead pilot commitment.',
      discoveryDepthNote:
        'Two layered follow-up questions surfaced both the business metric (8 hrs/wk saved) and the hidden gatekeeper (Legal). Digging into budget authority would make qualification complete.',
      nextStepNote:
        'You proposed a concrete Thursday 10 AM slot with two regional leads—send the invite before ending the thread so the commitment sticks.',
      wins: [
        {
          id: 'w-1',
          title: 'Quantified the real pain in minutes',
          explanation:
            'Your opener tied directly to the two regional hubs, prompting Priya to reveal the six-week onboarding ramp and eight hours per week spent auditing calls.',
          suggestedAction:
            'Anchor your pilot recap email on reclaiming those 8 manager hours per week.',
          timestamps: [0, 11],
        },
        {
          id: 'w-2',
          title: 'Turned a legal blocker into a differentiator',
          explanation:
            'Rather than defending cloud storage, you directly mapped local device storage and offline transcription to her compliance concern—triggering a clear buying signal.',
          suggestedAction:
            'Include a 1-page offline privacy summary for Legal ahead of Thursday’s meeting.',
          timestamps: [39, 57, 73],
        },
        {
          id: 'w-3',
          title: 'Earned stakeholder expansion naturally',
          explanation:
            'After answering the acronym question honestly with the correction workflow, the buyer volunteered to test with two regional leads and asked about Q2 pricing.',
          suggestedAction:
            'Ask Priya to pick 2–3 jargon-heavy calls in advance so the leads test the toughest audio first.',
          timestamps: [87, 106],
        },
      ],
      opportunities: [
        {
          id: 'o-1',
          title: 'Give a ballpark pricing anchor before deferring',
          explanation:
            'When Priya asked about pricing for 30 coordinators, you postponed the answer entirely until after the pilot. Buyers appreciate a rough range to confirm Q2 budget fit early.',
          suggestedAction:
            'Try: "Teams of 30 usually land between $X and $Y depending on usage—does that feel within your Q2 range before we invest pilot time?"',
          timestamps: [106, 115],
        },
        {
          id: 'o-2',
          title: 'Ask who owns final legal & procurement sign-off',
          explanation:
            'Legal was flagged as a blocker, yet the call didn’t clarify whether Priya can champion sign-off directly or if Security/Legal needs to join the pilot debrief.',
          suggestedAction:
            'Follow up with: "Should we loop in your legal contact for 10 minutes at the end of Thursday’s review?"',
          timestamps: [39, 115],
        },
        {
          id: 'o-3',
          title: 'Probe the acronym error cost deeper before pitching',
          explanation:
            'When she brought up "BOL" and "lumper fee", you jumped straight into explaining the correction feature without asking how often coordinators actually edit transcripts today.',
          suggestedAction:
            'Ask first: "How many calls a day have critical terms like that where exact spelling changes the invoice?"',
          timestamps: [73, 87],
        },
      ],
    },
    chatHistory: [
      {
        id: 'chat-welcome',
        role: 'assistant',
        content:
          'Need to fix a word, phrase, or speaker label? Tell me the timestamp and what should change—for example: "At 00:42 change \'rate sheets\' to \'carrier tariffs\'" or "At 01:15 that was Priya speaking."',
        timestamp: created,
        source: 'local',
      },
    ],
    undoStack: [],
  };
}

export function createGermanSampleCall(): CallRecord {
  const now = new Date();
  const created = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();

  return {
    id: 'sample-de-sprint-review',
    title: 'Produktplanung — Sprint-Review',
    callType: 'meeting',
    focusNote: 'Release-Termin, offene Fehler und nächste Schritte',
    createdAt: created,
    updatedAt: created,
    durationSec: 29,
    audioFileName: 'produktplanung-sprint-review.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 228717,
    hasAudioBlob: false,
    sampleAudioUrl: '/samples/produktplanung-sprint-review.mp3',
    isSample: true,
    tags: ['Work'],
    processingMode: 'local',
    language: 'German',
    translatedToEnglish: true,
    status: 'ready',
    tokensUsed: 0,
    speakers: [
      { id: 'de-spk-1', label: 'Lukas (PM)', role: 'other' },
      { id: 'de-spk-2', label: 'Hannah (Design)', role: 'other' },
    ],
    segments: [
      {
        id: 'de-seg-1',
        startSec: 0,
        endSec: 7.12,
        speakerId: 'de-spk-1',
        text: 'Willkommen zum kurzen Sprint-Review. Haben wir alle Änderungen für die mobile Ansicht fertiggestellt, bevor wir am Donnerstag testen?',
        translatedText: 'Welcome to the quick sprint review. Have we finished all changes for the mobile view before testing on Thursday?',
      },
      {
        id: 'de-seg-2',
        startSec: 7.12,
        endSec: 15.1,
        speakerId: 'de-spk-2',
        text: 'Ja, das neue Menü und die Filterleiste sind abgeschlossen. Nur die Kontrastprüfung im dunklen Bereich fehlt noch — das erledige ich heute Nachmittag.',
        translatedText: 'Yes, the new menu and filter bar are complete. Only the contrast check in the dark section is still pending — I will finish that this afternoon.',
      },
      {
        id: 'de-seg-3',
        startSec: 15.1,
        endSec: 20.94,
        speakerId: 'de-spk-1',
        text: 'Super. Sollen wir die Veröffentlichung trotzdem für Freitagvormittag einplanen oder lieber bis Montag warten?',
        translatedText: 'Great. Should we still schedule the release for Friday morning or wait until Monday?',
      },
      {
        id: 'de-seg-4',
        startSec: 20.94,
        endSec: 28.49,
        speakerId: 'de-spk-2',
        text: 'Freitagvormittag passt gut, solange die QA-Freigabe bis Donnerstag um 16 Uhr vorliegt. Ich sende dir die Checkliste direkt nach dem Gespräch.',
        translatedText: 'Friday morning works well as long as QA sign-off arrives by Thursday at 4 PM. I will send you the checklist right after this call.',
      },
    ],
    events: [
      {
        id: 'de-ev-1',
        timestampSec: 0,
        type: 'question',
        label: 'Status der mobilen Änderungen vor dem Testtag',
        segmentId: 'de-seg-1',
      },
      {
        id: 'de-ev-2',
        timestampSec: 7,
        type: 'key_point',
        label: 'Menü und Filter fertig; Kontrastprüfung offen',
        segmentId: 'de-seg-2',
      },
      {
        id: 'de-ev-3',
        timestampSec: 21,
        type: 'decision',
        label: 'Release am Freitagvormittag bei QA-Freigabe bis Donnerstag 16 Uhr',
        segmentId: 'de-seg-4',
      },
    ],
    coaching: {
      summary:
        'Das Team ist bereit für den Donnerstagstest. Menü und Filter sind fertig, nur eine kurze Kontrastprüfung und die QA-Checkliste stehen noch aus.',
      discoveryDepthNote: 'Klare Abstimmung über Termin und Qualitätskriterien.',
      nextStepNote: 'Checkliste direkt senden und QA-Freigabe bis Donnerstag 16 Uhr einholen.',
      wins: [
        {
          id: 'de-w-1',
          title: 'Klare Freigabebedingung',
          explanation: 'Der Freitagstermin ist eindeutig an die QA-Freigabe bis Donnerstag 16 Uhr gekoppelt.',
          suggestedAction: 'Checkliste heute im Teamkanal teilen.',
          timestamps: [21],
        },
        {
          id: 'de-w-2',
          title: 'Offene Aufgabe klar benannt',
          explanation: 'Nur die Kontrastprüfung bleibt für heute Nachmittag offen.',
          suggestedAction: 'Ergebnis kurz vor Feierabend dokumentieren.',
          timestamps: [7],
        },
        {
          id: 'de-w-3',
          title: 'Fokussiertes Meeting',
          explanation: 'Alle Entscheidungen wurden kompakt in unter einer Minute festgehalten.',
          suggestedAction: 'Dieses Format für kommende Reviews beibehalten.',
          timestamps: [0],
        },
      ],
      opportunities: [],
    },
    chatHistory: [
      {
        id: 'de-chat-welcome',
        role: 'assistant',
        content:
          'Beispielaufnahme auf Deutsch. Du kannst Begriffe oder Sprechernamen jederzeit anpassen — z. B. "Change \'QA-Freigabe\' to \'Testfreigabe\'".',
        timestamp: created,
        source: 'local',
      },
    ],
    undoStack: [],
  };
}

export function createVietnameseSampleCall(): CallRecord {
  const now = new Date();
  const created = new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString();

  return {
    id: 'sample-vi-study-notes',
    title: 'Ôn tập Sinh học — Tuần 4',
    callType: 'study',
    focusNote: 'Phân biệt quang hợp và hô hấp tế bào trước bài kiểm tra',
    createdAt: created,
    updatedAt: created,
    durationSec: 29,
    audioFileName: 'on-tap-sinh-hoc-tuan-4.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 230637,
    hasAudioBlob: false,
    sampleAudioUrl: '/samples/on-tap-sinh-hoc-tuan-4.mp3',
    isSample: true,
    tags: ['Study'],
    processingMode: 'local',
    language: 'Vietnamese',
    translatedToEnglish: true,
    status: 'ready',
    tokensUsed: 0,
    speakers: [
      { id: 'vi-spk-1', label: 'Minh (Học viên)', role: 'other' },
      { id: 'vi-spk-2', label: 'Cô Lan', role: 'other' },
    ],
    segments: [
      {
        id: 'vi-seg-1',
        startSec: 0,
        endSec: 6.43,
        speakerId: 'vi-spk-1',
        text: 'Thưa cô, em vẫn hay nhầm giữa sản phẩm của quang hợp và hô hấp tế bào khi làm câu hỏi trắc nghiệm.',
        translatedText: 'Teacher, I still often mix up the products of photosynthesis and cellular respiration on multiple-choice questions.',
      },
      {
        id: 'vi-seg-2',
        startSec: 6.43,
        endSec: 15.82,
        speakerId: 'vi-spk-2',
        text: 'Mẹo dễ nhớ là quang hợp diễn ra ở lục lạp, tạo ra đường glucozơ và ôxi. Ngược lại, hô hấp tế bào diễn ra ở ti thể để giải phóng năng lượng ATP.',
        translatedText: 'An easy trick is that photosynthesis happens in chloroplasts, producing glucose and oxygen. In contrast, cellular respiration happens in mitochondria to release ATP energy.',
      },
      {
        id: 'vi-seg-3',
        startSec: 15.82,
        endSec: 21.79,
        speakerId: 'vi-spk-1',
        text: 'Vậy là sản phẩm của quá trình này lại chính là nguyên liệu cho quá trình kia, đúng không ạ?',
        translatedText: 'So the products of one process are actually the raw materials for the other, right?',
      },
      {
        id: 'vi-seg-4',
        startSec: 21.79,
        endSec: 28.75,
        speakerId: 'vi-spk-2',
        text: 'Chính xác. Tối nay em vẽ một sơ đồ hai mũi tên nối giữa lục lạp và ti thể rồi làm lại mười câu ôn tập nhé.',
        translatedText: 'Exactly. Tonight, draw a diagram with two arrows linking chloroplasts and mitochondria, then redo ten review questions.',
      },
    ],
    events: [
      {
        id: 'vi-ev-1',
        timestampSec: 0,
        type: 'question',
        label: 'Dễ nhầm sản phẩm quang hợp và hô hấp tế bào',
        segmentId: 'vi-seg-1',
      },
      {
        id: 'vi-ev-2',
        timestampSec: 6,
        type: 'key_point',
        label: 'Lục lạp tạo glucozơ/ôxi; ti thể tạo năng lượng ATP',
        segmentId: 'vi-seg-2',
      },
      {
        id: 'vi-ev-3',
        timestampSec: 22,
        type: 'task',
        label: 'Vẽ sơ đồ 2 chiều và làm lại 10 câu ôn tập tối nay',
        segmentId: 'vi-seg-4',
      },
    ],
    coaching: {
      summary:
        'Buổi ôn tập làm rõ mối liên hệ giữa quang hợp (lục lạp) và hô hấp tế bào (ti thể), kèm bài tập vẽ sơ đồ ngắn cho buổi tối.',
      discoveryDepthNote: 'Nắm vững khái niệm cốt lõi qua câu hỏi so sánh trực tiếp.',
      nextStepNote: 'Vẽ sơ đồ hai mũi tên và làm 10 câu trắc nghiệm trước giờ kiểm tra.',
      wins: [
        {
          id: 'vi-w-1',
          title: 'Phân biệt nhanh theo bào quan',
          explanation: 'Quang hợp xảy ra ở lục lạp, còn hô hấp tế bào xảy ra ở ti thể.',
          suggestedAction: 'Ghi chú mẹo này lên đầu trang ôn tập.',
          timestamps: [6],
        },
        {
          id: 'vi-w-2',
          title: 'Hiểu chu trình trao đổi ngược chiều',
          explanation: 'Sản phẩm của quá trình này là nguyên liệu của quá trình kia.',
          suggestedAction: 'Vẽ sơ đồ hai mũi tên nối hai quá trình.',
          timestamps: [16],
        },
        {
          id: 'vi-w-3',
          title: 'Kế hoạch luyện tập cụ thể',
          explanation: 'Làm lại 10 câu trắc nghiệm tối nay để ghi nhớ sâu.',
          suggestedAction: 'Đánh dấu những câu còn phân vân để hỏi lại.',
          timestamps: [22],
        },
      ],
      opportunities: [],
    },
    chatHistory: [
      {
        id: 'vi-chat-welcome',
        role: 'assistant',
        content:
          'Bản ghi mẫu tiếng Việt (có đầy đủ dấu thanh). Bạn có thể chỉnh sửa từ vựng hoặc tên người nói bất cứ lúc nào.',
        timestamp: created,
        source: 'local',
      },
    ],
    undoStack: [],
  };
}

export function createChineseSampleCall(): CallRecord {
  const now = new Date();
  const created = new Date(now.getTime() - 8 * 60 * 60 * 1000).toISOString();

  return {
    id: 'sample-zh-user-interview',
    title: '用户访谈 — 移动应用体验',
    callType: 'interview',
    focusNote: '新用户首次上手障碍与最常用功能',
    createdAt: created,
    updatedAt: created,
    durationSec: 34,
    audioFileName: 'user-interview-mobile-ux.mp3',
    audioMimeType: 'audio/mpeg',
    audioSizeBytes: 267117,
    hasAudioBlob: false,
    sampleAudioUrl: '/samples/user-interview-mobile-ux.mp3',
    isSample: true,
    tags: ['Research'],
    processingMode: 'local',
    language: 'Chinese',
    translatedToEnglish: true,
    status: 'ready',
    tokensUsed: 0,
    speakers: [
      { id: 'zh-spk-1', label: '陈默 (研究员)', role: 'other' },
      { id: 'zh-spk-2', label: '林雪 (用户)', role: 'other' },
    ],
    segments: [
      {
        id: 'zh-seg-1',
        startSec: 0,
        endSec: 8.81,
        speakerId: 'zh-spk-1',
        text: '谢谢你抽出时间参加访谈。你第一次打开这款录音应用时，最希望它立刻帮你完成什么事情？',
        translatedText: 'Thank you for making time for this interview. The first time you opened this recording app, what did you most want it to help you finish right away?',
      },
      {
        id: 'zh-seg-2',
        startSec: 8.81,
        endSec: 16.76,
        speakerId: 'zh-spk-2',
        text: '我只想快速找到上次录的会议内容，最好能按类型和语言筛选，不用翻很久的列表。',
        translatedText: 'I just wanted to quickly find the meeting I recorded last time, ideally by filtering by type and language without scrolling through a long list.',
      },
      {
        id: 'zh-seg-3',
        startSec: 16.76,
        endSec: 24.06,
        speakerId: 'zh-spk-1',
        text: '明白。那在回顾总结的时候，你更习惯直接复制待办事项，还是导出成文件？',
        translatedText: 'Got it. When reviewing summaries, do you prefer copying action items directly or exporting them as a file?',
      },
      {
        id: 'zh-seg-4',
        startSec: 24.06,
        endSec: 33.3,
        speakerId: 'zh-spk-2',
        text: '直接勾选完成的待办并一键复制到备忘录最方便。另外，所有录音都保存在本地设备让我很安心。',
        translatedText: 'Checking off finished to-dos and copying them into my notes with one tap is easiest. Also, keeping all recordings on my local device gives me real peace of mind.',
      },
    ],
    events: [
      {
        id: 'zh-ev-1',
        timestampSec: 0,
        type: 'question',
        label: '询问首次使用时的核心目标',
        segmentId: 'zh-seg-1',
      },
      {
        id: 'zh-ev-2',
        timestampSec: 9,
        type: 'key_point',
        label: '希望按类型和语言快速筛选录音列表',
        segmentId: 'zh-seg-2',
      },
      {
        id: 'zh-ev-3',
        timestampSec: 24,
        type: 'highlight',
        label: '偏好可勾选待办、一键复制和本地隐私存储',
        segmentId: 'zh-seg-4',
      },
    ],
    coaching: {
      summary:
        '用户最看重快速筛选（类型与语言）、可勾选的待办清单、一键复制功能，以及无需登录的本地隐私存储。',
      discoveryDepthNote: '两轮追问准确捕捉到效率痛点与隐私诉求。',
      nextStepNote: '在列表侧栏加入分类筛选，并在总结页支持勾选与复制待办。',
      wins: [
        {
          id: 'zh-w-1',
          title: '列表筛选是高频需求',
          explanation: '用户希望直接按录音类型和语言找到历史记录。',
          suggestedAction: '保持侧栏筛选器简洁直观，并支持置顶。',
          timestamps: [9],
        },
        {
          id: 'zh-w-2',
          title: '待办勾选与复制优于导出文件',
          explanation: '轻量勾选并一键复制到备忘录更符合日常习惯。',
          suggestedAction: '在总结页面提供待办复选框和复制按钮。',
          timestamps: [24],
        },
        {
          id: 'zh-w-3',
          title: '本地存储建立信任',
          explanation: '无需注册账号且数据留在设备本地，让用户放心使用。',
          suggestedAction: '继续坚持纯本地优先设计。',
          timestamps: [24],
        },
      ],
      opportunities: [],
    },
    chatHistory: [
      {
        id: 'zh-chat-welcome',
        role: 'assistant',
        content:
          '中文示例录音。你可以随时修改字幕内容、重命名说话人，或切换到“总结”页体验本地摘要。',
        timestamp: created,
        source: 'local',
      },
    ],
    undoStack: [],
  };
}

export function createMultilingualSampleCalls(): CallRecord[] {
  return [
    createGermanSampleCall(),
    createVietnameseSampleCall(),
    createChineseSampleCall(),
  ];
}

