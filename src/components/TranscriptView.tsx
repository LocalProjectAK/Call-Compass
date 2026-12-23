import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Download,
  Edit3,
  Languages,
  Loader2,
  Merge,
  MessageSquare,
  Scissors,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { BookmarkNote, CallRecord, Speaker, TranscriptSegment } from '../types';
import { escapeCsvField, formatTime } from '../utils/format';
import { normalizeLanguageId } from '../utils/languages';
import {
  formatTranscriptMarkdown,
  formatTranscriptSrt,
  formatTranscriptVtt,
} from '../utils/transcriptOps';

interface TranscriptViewProps {
  call: CallRecord;
  speakers: Speaker[];
  segments: TranscriptSegment[];
  bookmarks: BookmarkNote[];
  currentTimeSec: number;
  canUndo: boolean;
  isTranslating: boolean;
  onSeek: (sec: number) => void;
  onRenameSpeaker: (speakerId: string, newLabel: string) => void;
  onUpdateSegment: (segmentId: string, speakerId: string, text: string) => void;
  onSplitSegment: (segmentId: string, splitIndex: number) => void;
  onMergeSegmentWithNext: (segmentId: string) => void;
  onAddBookmark: (timestampSec: number, note: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onTranslateTranscript: () => void;
  onUndo: () => void;
  onOpenCorrectionChat: () => void;
}

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  call,
  speakers,
  segments,
  bookmarks,
  currentTimeSec,
  canUndo,
  isTranslating,
  onSeek,
  onRenameSpeaker,
  onUpdateSegment,
  onSplitSegment,
  onMergeSegmentWithNext,
  onAddBookmark,
  onDeleteBookmark,
  onTranslateTranscript,
  onUndo,
  onOpenCorrectionChat,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [speakerFilter, setSpeakerFilter] = useState<string>('all');
  const [showTranslations, setShowTranslations] = useState(true);
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftSpeaker, setEditDraftSpeaker] = useState('');
  const [renamingSpeakerId, setRenamingSpeakerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [bookmarkingSegId, setBookmarkingSegId] = useState<string | null>(null);
  const [bookmarkDraft, setBookmarkDraft] = useState('');

  const [exportOpen, setExportOpen] = useState(false);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const callTitle = call.title;
  const isNonEnglish = normalizeLanguageId(call.language) !== 'english';

  const hasTranslations = useMemo(
    () => segments.some((s) => Boolean(s.translatedText)),
    [segments]
  );

  const sortedBookmarks = useMemo(
    () => [...bookmarks].sort((a, b) => a.timestampSec - b.timestampSec),
    [bookmarks]
  );

  const speakerMap = useMemo(() => {
    return new Map(speakers.map((s) => [s.id, s]));
  }, [speakers]);

  useEffect(() => {
    if (!exportOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportOpen]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return segments.filter((seg) => {
      if (speakerFilter !== 'all' && seg.speakerId !== speakerFilter) return false;
      if (!q) return true;
      return (
        seg.text.toLowerCase().includes(q) ||
        (seg.translatedText || '').toLowerCase().includes(q) ||
        (speakerMap.get(seg.speakerId)?.label || '').toLowerCase().includes(q)
      );
    });
  }, [segments, searchQuery, speakerFilter, speakerMap]);

  const startInlineEdit = (seg: TranscriptSegment) => {
    setBookmarkingSegId(null);
    setEditingSegId(seg.id);
    setEditDraftText(seg.text);
    setEditDraftSpeaker(seg.speakerId);
  };

  const commitInlineEdit = () => {
    if (!editingSegId) return;
    if (editDraftText.trim()) {
      onUpdateSegment(editingSegId, editDraftSpeaker, editDraftText.trim());
    }
    setEditingSegId(null);
  };

  const triggerDownload = (content: string, mime: string, ext: string) => {
    const slug =
      callTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 42) || 'recording';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportOpen(false);
  };

  const exportTxt = () => {
    const lines = segments.map((s) => {
      const sp = speakerMap.get(s.speakerId)?.label || 'Speaker';
      const base = `[${formatTime(s.startSec)} - ${formatTime(s.endSec)}] ${sp}: ${s.text}`;
      return s.translatedText ? `${base}\n  (EN): ${s.translatedText}` : base;
    });
    triggerDownload(
      `${callTitle}\n\n${lines.join('\n\n')}`,
      'text/plain;charset=utf-8',
      'txt'
    );
  };

  const exportCsv = () => {
    const header = 'Start,End,Speaker,Text,Translation\n';
    const rows = segments
      .map((s) => {
        const sp = speakerMap.get(s.speakerId)?.label || 'Speaker';
        return [
          formatTime(s.startSec),
          formatTime(s.endSec),
          escapeCsvField(sp),
          escapeCsvField(s.text),
          escapeCsvField(s.translatedText || ''),
        ].join(',');
      })
      .join('\n');
    triggerDownload(header + rows, 'text/csv;charset=utf-8', 'csv');
  };

  const exportSrt = () => {
    triggerDownload(
      formatTranscriptSrt(segments, speakers),
      'application/x-subrip;charset=utf-8',
      'srt'
    );
  };

  const exportVtt = () => {
    triggerDownload(
      formatTranscriptVtt(segments, speakers),
      'text/vtt;charset=utf-8',
      'vtt'
    );
  };

  const exportMarkdown = () => {
    triggerDownload(
      formatTranscriptMarkdown({ ...call, segments, speakers, bookmarks }),
      'text/markdown;charset=utf-8',
      'md'
    );
  };

  const handleSaveBookmark = (seg: TranscriptSegment) => {
    const note = bookmarkDraft.trim();
    if (!note) return;
    onAddBookmark(seg.startSec, note);
    setBookmarkDraft('');
    setBookmarkingSegId(null);
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Transcript</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Jump to timestamps, pin personal notes, split or merge turns, and export anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 whitespace-nowrap"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>
          )}

          {/* Single clean Export menu (TXT, CSV, SRT, VTT, Markdown) */}
          <div ref={exportWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
              <span>Export</span>
              <ChevronDown className="h-3 w-3 text-stone-400" aria-hidden="true" />
            </button>

            {exportOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-20 mt-1.5 w-48 overflow-hidden rounded-lg border border-stone-200 bg-white py-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={exportMarkdown}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                >
                  <span className="font-medium text-stone-900">Markdown notes</span>
                  <span className="font-mono text-[10px] text-stone-400">.md</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={exportSrt}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                >
                  <span>SubRip captions</span>
                  <span className="font-mono text-[10px] text-stone-400">.srt</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={exportVtt}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                >
                  <span>WebVTT captions</span>
                  <span className="font-mono text-[10px] text-stone-400">.vtt</span>
                </button>
                <div className="my-1 border-t border-stone-100" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={exportTxt}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                >
                  <span>Plain text</span>
                  <span className="font-mono text-[10px] text-stone-400">.txt</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={exportCsv}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                >
                  <span>Spreadsheet table</span>
                  <span className="font-mono text-[10px] text-stone-400">.csv</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenCorrectionChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/30 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100/70 whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ask &amp; Edit</span>
          </button>
        </div>
      </div>

      {/* Bookmarked timestamp notes panel (shown only when notes exist) */}
      {sortedBookmarks.length > 0 && (
        <div className="border-b border-stone-100 bg-amber-50/40 px-5 py-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-700">
            <Bookmark className="h-3.5 w-3.5 fill-amber-600 text-amber-600" aria-hidden="true" />
            <span>Pinned Notes ({sortedBookmarks.length})</span>
          </div>
          <ul className="mt-2 space-y-1.5">
            {sortedBookmarks.map((bm) => (
              <li
                key={bm.id}
                className="flex items-start justify-between gap-3 text-xs text-stone-800"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSeek(bm.timestampSec)}
                    className="mt-0.5 shrink-0 font-mono text-[11px] font-medium text-teal-700 hover:underline tabular-nums"
                  >
                    {formatTime(bm.timestampSec)}
                  </button>
                  <span className="leading-relaxed">{bm.note}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteBookmark(bm.id)}
                  aria-label="Delete pinned note"
                  className="rounded p-1 text-stone-400 hover:bg-stone-200/70 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Toolbar: search, speaker filter/rename, translate & toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-5 py-2.5">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter words or speakers…"
            className="w-full rounded-md border border-stone-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-stone-200/60 p-0.5">
            <button
              type="button"
              onClick={() => setSpeakerFilter('all')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                speakerFilter === 'all'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              All speakers
            </button>

            {speakers.map((sp) => (
              <div key={sp.id} className="inline-flex items-center gap-0.5">
                {renamingSpeakerId === sp.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (renameDraft.trim()) {
                        onRenameSpeaker(sp.id, renameDraft.trim());
                      }
                      setRenamingSpeakerId(null);
                    }}
                    className="inline-flex items-center gap-1 px-1"
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                      className="w-28 rounded border border-teal-600 bg-white px-2 py-0.5 text-xs text-stone-900 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded p-1 text-teal-700 hover:bg-teal-50"
                      aria-label="Save speaker name"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingSpeakerId(null)}
                      className="rounded p-1 text-stone-500 hover:bg-stone-200"
                      aria-label="Cancel rename"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSpeakerFilter(speakerFilter === sp.id ? 'all' : sp.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        speakerFilter === sp.id
                          ? 'bg-white text-teal-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {sp.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingSpeakerId(sp.id);
                        setRenameDraft(sp.label);
                      }}
                      className="rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                      title={`Rename ${sp.label}`}
                      aria-label={`Rename ${sp.label}`}
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>

          {/* On-demand English translation for DE, VI, ZH transcripts */}
          {isNonEnglish && (
            <button
              type="button"
              disabled={isTranslating}
              onClick={onTranslateTranscript}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 hover:border-teal-600 hover:bg-teal-50/50 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {isTranslating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Translating…</span>
                </>
              ) : (
                <>
                  <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{hasTranslations ? 'Re-translate to EN' : 'Translate to EN'}</span>
                </>
              )}
            </button>
          )}

          {hasTranslations && (
            <button
              type="button"
              onClick={() => setShowTranslations((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 whitespace-nowrap"
            >
              <span>{showTranslations ? 'Hide English' : 'Show English'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Dialogue lines */}
      <div className="divide-y divide-stone-100">
        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-stone-500">
            No transcript lines match this filter.
          </div>
        ) : (
          filtered.map((seg) => {
            const sp = speakerMap.get(seg.speakerId);
            const isActive =
              currentTimeSec >= seg.startSec && currentTimeSec < seg.endSec;
            const isEditing = editingSegId === seg.id;
            const isBookmarking = bookmarkingSegId === seg.id;
            const fullIndex = segments.findIndex((s) => s.id === seg.id);
            const canMergeNext = fullIndex >= 0 && fullIndex < segments.length - 1;
            const segBookmarks = sortedBookmarks.filter(
              (b) => b.timestampSec >= seg.startSec && b.timestampSec < seg.endSec
            );

            return (
              <div
                key={seg.id}
                className={`group px-5 py-4 transition-colors ${
                  isActive ? 'bg-teal-50/55' : 'hover:bg-stone-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span
                      className={`font-semibold ${
                        sp?.role === 'rep' ? 'text-teal-800' : 'text-stone-900'
                      }`}
                    >
                      {sp?.label || 'Speaker'}
                    </span>
                    <span aria-hidden="true" className="text-stone-300">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => onSeek(seg.startSec)}
                      className="font-mono text-[11px] text-stone-500 hover:text-teal-700 hover:underline tabular-nums"
                      title="Jump playback to this line"
                    >
                      {formatTime(seg.startSec)}–{formatTime(seg.endSec)}
                    </button>
                    {isActive && (
                      <>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span className="text-[11px] font-medium text-teal-800">
                          Playing
                        </span>
                      </>
                    )}
                    {segBookmarks.length > 0 && (
                      <Bookmark
                        className="h-3 w-3 fill-amber-500 text-amber-500"
                        aria-label={`${segBookmarks.length} pinned note`}
                      />
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSegId(null);
                          setBookmarkingSegId(isBookmarking ? null : seg.id);
                          setBookmarkDraft('');
                        }}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                        title="Pin a personal note to this timestamp"
                      >
                        <Bookmark className="h-3 w-3" aria-hidden="true" />
                        <span>Note</span>
                      </button>

                      {canMergeNext && (
                        <button
                          type="button"
                          onClick={() => onMergeSegmentWithNext(seg.id)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                          title="Merge this line with the next line"
                        >
                          <Merge className="h-3 w-3" aria-hidden="true" />
                          <span>Merge</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startInlineEdit(seg)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-medium text-stone-500">Speaker:</label>
                        <select
                          value={editDraftSpeaker}
                          onChange={(e) => setEditDraftSpeaker(e.target.value)}
                          className="rounded-md border border-stone-200 bg-white px-2 py-1 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
                        >
                          {speakers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const cursorPos = textareaRef.current?.selectionStart;
                            onSplitSegment(
                              seg.id,
                              typeof cursorPos === 'number' && cursorPos > 0
                                ? cursorPos
                                : Math.floor(seg.text.length / 2)
                            );
                            setEditingSegId(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                          title="Split line into two turns at your cursor position"
                        >
                          <Scissors className="h-3 w-3" aria-hidden="true" />
                          <span>Split at cursor</span>
                        </button>
                        {canMergeNext && (
                          <button
                            type="button"
                            onClick={() => {
                              onMergeSegmentWithNext(seg.id);
                              setEditingSegId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                          >
                            <Merge className="h-3 w-3" aria-hidden="true" />
                            <span>Merge next</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      ref={textareaRef}
                      value={editDraftText}
                      onChange={(e) => setEditDraftText(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-teal-600 bg-white p-2.5 text-sm leading-relaxed text-stone-900 focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSegId(null)}
                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={commitInlineEdit}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        Save change
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 max-w-4xl space-y-1.5">
                    <p className="text-[14px] leading-relaxed text-stone-800">{seg.text}</p>
                    {showTranslations && seg.translatedText && (
                      <p className="text-xs italic leading-relaxed text-stone-500">
                        English translation: {seg.translatedText}
                      </p>
                    )}
                    {isBookmarking && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveBookmark(seg);
                        }}
                        className="mt-2 flex max-w-xl items-center gap-2"
                      >
                        <input
                          type="text"
                          value={bookmarkDraft}
                          onChange={(e) => setBookmarkDraft(e.target.value)}
                          autoFocus
                          placeholder={`Add note at ${formatTime(seg.startSec)}…`}
                          aria-label="Personal bookmark note"
                          className="min-w-0 flex-1 rounded-md border border-teal-600 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!bookmarkDraft.trim()}
                          className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-stone-300"
                        >
                          Pin
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBookmarkingSegId(null);
                            setBookmarkDraft('');
                          }}
                          className="rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-600 hover:bg-stone-50"
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
