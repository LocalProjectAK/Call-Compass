import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Cpu,
  FileAudio,
  Mic,
  Upload,
  X,
} from 'lucide-react';
import { LiveRecorderPanel } from './LiveRecorderPanel';
import {
  LOCAL_WHISPER_MODELS,
  type AppSettings,
  type CallType,
  type DownloadedModelRecord,
  type ProcessingMode,
  type RecordingPresetId,
} from '../types';
import { formatBytes } from '../utils/format';
import { SUPPORTED_LANGUAGES, type SupportedLanguageId } from '../utils/languages';
import { RECORDING_PRESETS, getPresetMeta, normalizeCallType } from '../utils/recordingPresets';

interface UploadModalProps {
  isOpen: boolean;
  isOnline: boolean;
  settings: AppSettings;
  downloadedModels: DownloadedModelRecord[];
  onClose: () => void;
  onSubmit: (payload: {
    file: File;
    title: string;
    callType: CallType;
    focusNote?: string;
    mode: ProcessingMode;
    localModelId: string;
    language: string;
    translateToEnglish: boolean;
  }) => void;
  onGoToLocalModels: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  isOnline,
  settings,
  downloadedModels,
  onClose,
  onSubmit,
  onGoToLocalModels,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [presetId, setPresetId] = useState<RecordingPresetId>(() =>
    normalizeCallType(settings.defaultCallType)
  );
  const [focusNote, setFocusNote] = useState('');
  const [mode, setMode] = useState<ProcessingMode>(settings.defaultMode);
  const [localModelId, setLocalModelId] = useState(settings.defaultLocalModelId);
  const [language, setLanguage] = useState<SupportedLanguageId>('english');
  const [translateToEnglish, setTranslateToEnglish] = useState(settings.translateLocalToEnglish);
  const [dragActive, setDragActive] = useState(false);
  const [inputSource, setInputSource] = useState<'upload' | 'record'>('upload');
  const [isLiveRecording, setIsLiveRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPresetId(normalizeCallType(settings.defaultCallType));
      setMode(settings.defaultMode);
      setLocalModelId(settings.defaultLocalModelId);
      setTranslateToEnglish(settings.translateLocalToEnglish);
      setError(null);
    }
  }, [
    isOpen,
    settings.defaultCallType,
    settings.defaultMode,
    settings.defaultLocalModelId,
    settings.translateLocalToEnglish,
  ]);

  if (!isOpen) return null;

  const activePreset = getPresetMeta(presetId);
  const selectedModel =
    LOCAL_WHISPER_MODELS.find((m) => m.id === localModelId) || LOCAL_WHISPER_MODELS[2];
  const isModelDownloaded = downloadedModels.some((d) => d.modelId === localModelId);

  const pickFile = (picked: File | undefined) => {
    setError(null);
    if (!picked) return;
    if (
      !picked.type.startsWith('audio/') &&
      !picked.type.startsWith('video/') &&
      !/\.(mp3|wav|m4a|ogg|webm|aac|flac|mp4|mov)$/i.test(picked.name)
    ) {
      setError('Please choose an audio or video file (MP3, WAV, M4A, MP4, MOV, WebM, OGG, AAC, or FLAC).');
      return;
    }
    if (mode === 'cloud' && picked.size > 30 * 1024 * 1024) {
      setError(
        'Cloud AI accepts audio up to ~30 MB. Switch to Local AI for larger recordings.'
      );
    }
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Choose an audio recording to add.');
      return;
    }
    if (mode === 'cloud' && file.size > 30 * 1024 * 1024) {
      setError(
        'This file is larger than 30 MB for Cloud AI. Switch to Local AI or trim the recording.'
      );
      return;
    }
    onSubmit({
      file,
      title: title.trim() || file.name.replace(/\.[^/.]+$/, ''),
      callType: presetId,
      focusNote: focusNote.trim() || undefined,
      mode,
      localModelId,
      language,
      translateToEnglish:
        language === 'english' || (mode === 'local' && !selectedModel.supportsTranslation)
          ? false
          : translateToEnglish,
    });
    setFile(null);
    setTitle('');
    setFocusNote('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={onClose}
    >
      <div
        className="cc-scroll max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-stone-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 pb-4">
          <div>
            <h2
              id="upload-modal-title"
              className="text-base font-semibold tracking-tight text-stone-900"
            >
              Add a Recording
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Saved privately on this device. Works for meetings, study notes, appointments, memos, interviews, or calls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close upload dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Source switcher: Upload file vs Record live */}
          <div className="space-y-3">
            <div className="inline-grid w-full grid-cols-2 gap-1 rounded-lg border border-stone-200 bg-stone-50 p-1 sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  if (!isLiveRecording) setInputSource('upload');
                }}
                disabled={isLiveRecording}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  inputSource === 'upload'
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload file</span>
              </button>
              <button
                type="button"
                onClick={() => setInputSource('record')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  inputSource === 'record'
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Record live</span>
              </button>
            </div>

            {inputSource === 'record' ? (
              <LiveRecorderPanel
                onRecordingActiveChange={setIsLiveRecording}
                onRecordingReady={(recordedFile, suggestedTitle) => {
                  setFile(recordedFile);
                  if (!title.trim()) {
                    setTitle(suggestedTitle);
                  }
                  setInputSource('upload');
                  setError(null);
                }}
              />
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  pickFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileRef.current?.click()}
                className={`cursor-pointer rounded-xl border border-dashed p-5 text-center transition-colors ${
                  dragActive
                    ? 'border-teal-600 bg-teal-50/60'
                    : file
                    ? 'border-teal-400 bg-teal-50/30'
                    : 'border-stone-300 bg-stone-50/80 hover:border-teal-500'
                }`}
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac,.mp4,.mov"
                  onChange={(e) => pickFile(e.target.files?.[0])}
                  className="hidden"
                />
                {file ? (
                  <div className="flex flex-col items-center gap-1">
                    <FileAudio className="h-6 w-6 text-teal-700" aria-hidden="true" />
                    <p className="text-sm font-medium text-stone-900">{file.name}</p>
                    <p className="font-mono text-xs text-stone-500 tabular-nums">
                      {formatBytes(file.size)} · Click to replace file
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1">
                    <Upload className="h-6 w-6 text-stone-400" aria-hidden="true" />
                    <p className="text-sm font-medium text-stone-800">
                      Drop an audio or video file here, or click to browse
                    </p>
                    <p className="text-xs text-stone-500">MP3, WAV, M4A, MP4, MOV, WebM, OGG, AAC, or FLAC</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Title */}
          <div>
            <label htmlFor="recording-title" className="block text-xs font-medium text-stone-700">
              Recording title
            </label>
            <input
              id="recording-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Biology lecture week 4, Dr. Patel follow-up, or Monday sync"
              className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none"
            />
          </div>

          {/* Accessible non-overlapping Recording Type preset grid */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-stone-700">What kind of recording is this?</span>
              <span className="text-[11px] text-stone-500">Shapes labels &amp; highlights</span>
            </div>
            <div
              role="radiogroup"
              aria-label="Recording type"
              className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
            >
              {RECORDING_PRESETS.map((preset) => {
                const selected = preset.id === presetId;
                const isAuto = preset.id === 'auto';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPresetId(preset.id)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      isAuto ? 'sm:col-span-2 lg:col-span-3 sm:flex sm:items-baseline sm:justify-between sm:gap-3' : ''
                    } ${
                      selected
                        ? 'border-teal-700 bg-teal-50/70 text-stone-900'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span
                      className={`block text-xs font-semibold ${
                        selected ? 'text-teal-900' : 'text-stone-900'
                      }`}
                    >
                      {preset.label}
                    </span>
                    <span
                      className={`block text-[11px] leading-snug text-stone-500 ${
                        isAuto ? 'mt-0.5 sm:mt-0' : 'mt-0.5'
                      }`}
                    >
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3">
              <label htmlFor="recording-focus-note" className="block text-xs font-medium text-stone-700">
                Anything specific to focus on? <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="recording-focus-note"
                type="text"
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
                placeholder={activePreset.focusPlaceholder}
                className="mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Processing engine choice */}
          <div>
            <span className="block text-xs font-medium text-stone-700">Transcription engine</span>
            <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode('cloud')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  mode === 'cloud'
                    ? 'border-teal-700 bg-teal-50/60'
                    : 'border-stone-200 bg-white hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                  <Cloud
                    className={`h-4 w-4 ${mode === 'cloud' ? 'text-teal-700' : 'text-stone-500'}`}
                    aria-hidden="true"
                  />
                  <span>Cloud AI (Fast, Online)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                  Speaker-labeled transcript and adaptive highlights. Queues automatically if offline.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('local')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  mode === 'local'
                    ? 'border-teal-700 bg-teal-50/60'
                    : 'border-stone-200 bg-white hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                  <Cpu
                    className={`h-4 w-4 ${mode === 'local' ? 'text-teal-700' : 'text-stone-500'}`}
                    aria-hidden="true"
                  />
                  <span>Local AI (Private, Offline)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                  Runs Whisper inside your browser. Zero bytes of audio leave your device.
                </p>
              </button>
            </div>
          </div>

          {mode === 'cloud' && !isOnline && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                You are offline. This recording will be saved locally and queued—analysis will start automatically when internet returns.
              </span>
            </div>
          )}

          {mode === 'local' && (
            <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="upload-local-model" className="text-xs font-medium text-stone-700">
                  Local Whisper model
                </label>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToLocalModels();
                  }}
                  className="text-[11px] font-medium text-teal-700 hover:underline"
                >
                  Manage downloaded models
                </button>
              </div>
              <select
                id="upload-local-model"
                value={localModelId}
                onChange={(e) => setLocalModelId(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
              >
                {LOCAL_WHISPER_MODELS.map((m) => {
                  const dl = downloadedModels.some((d) => d.modelId === m.id);
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.sizeLabel}) {dl ? '— Ready offline' : '— Download needed'}
                      {!m.supportsTranslation ? ' · No translation' : ''}
                    </option>
                  );
                })}
              </select>
              {!isModelDownloaded && !isOnline && (
                <p className="text-[11px] text-rose-700">
                  This model has not been downloaded yet and you are offline. Pick a cached model or switch to Cloud AI to queue.
                </p>
              )}
              {!isModelDownloaded && isOnline && (
                <p className="text-[11px] text-stone-600">
                  First run downloads {selectedModel.sizeLabel} once into your browser cache so future runs work offline.
                </p>
              )}
            </div>
          )}

          {/* Language row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-language" className="block text-xs font-medium text-stone-700">
                Spoken language
              </label>
              <select
                id="upload-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguageId)}
                className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-teal-600 focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end pb-1.5">
              <label
                className={`flex items-center gap-2 text-xs ${
                  language === 'english' || (mode === 'local' && !selectedModel.supportsTranslation)
                    ? 'cursor-not-allowed text-stone-400'
                    : 'cursor-pointer text-stone-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={
                    language === 'english' || (mode === 'local' && !selectedModel.supportsTranslation)
                      ? false
                      : translateToEnglish
                  }
                  disabled={
                    language === 'english' || (mode === 'local' && !selectedModel.supportsTranslation)
                  }
                  onChange={(e) => setTranslateToEnglish(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
                />
                <span>
                  Translate to English
                  {language === 'english' && (
                    <span className="block text-[10px] text-stone-400">
                      Not needed — audio is set to English
                    </span>
                  )}
                  {language !== 'english' && mode === 'local' && !selectedModel.supportsTranslation && (
                    <span className="block text-[10px] text-amber-800">
                      Not supported by Large-v3-Turbo (use Medium or Small)
                    </span>
                  )}
                </span>
              </label>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || isLiveRecording}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {mode === 'cloud' && !isOnline
                ? 'Save & Queue for Sync'
                : mode === 'local'
                ? 'Transcribe Locally'
                : 'Add & Analyze'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
