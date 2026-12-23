import React from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  LOCAL_SUMMARY_MODELS,
  LOCAL_WHISPER_MODELS,
  type AppSettings,
  type DownloadedModelRecord,
  type LocalModelSpec,
} from '../types';
import { formatBytes, formatShortDate } from '../utils/format';

interface LocalModelsViewProps {
  isOnline: boolean;
  settings: AppSettings;
  downloadedModels: DownloadedModelRecord[];
  downloadProgress: { modelId: string; progress: number; status: string } | null;
  summaryDownloadProgress: { modelId: string; progress: number; status: string } | null;
  onDownloadModel: (model: LocalModelSpec) => void;
  onRemoveModel: (model: LocalModelSpec) => void;
  onDownloadSummaryModel: (model: LocalModelSpec) => void;
  onRemoveSummaryModel: (model: LocalModelSpec) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const LocalModelsView: React.FC<LocalModelsViewProps> = ({
  isOnline,
  settings,
  downloadedModels,
  downloadProgress,
  summaryDownloadProgress,
  onDownloadModel,
  onRemoveModel,
  onDownloadSummaryModel,
  onRemoveSummaryModel,
  onUpdateSettings,
}) => {
  const anyDownloading = Boolean(downloadProgress || summaryDownloadProgress);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 lg:p-7">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-stone-900">
          Local In-Browser AI Models
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-stone-600">
          Download speech (Whisper) and summary (Qwen2.5 Instruct) models once into your browser cache, then transcribe and summarize completely offline with zero recordings leaving your device.
        </p>
      </div>

      {/* On-Device Summary Models (Qwen2.5 Instruct) */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
              <Cpu className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>On-Device Summary Models</span>
            </div>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Required for private Local AI summaries in English, German, Vietnamese, and Chinese.
            </p>
          </div>
          <span className="text-[11px] font-medium text-stone-500">
            Cached inside browser · Zero installs
          </span>
        </div>

        <div className="divide-y divide-stone-100">
          {LOCAL_SUMMARY_MODELS.map((model) => {
            const downloaded = downloadedModels.find((d) => d.modelId === model.id);
            const isDefault = settings.defaultLocalSummaryModelId === model.id;
            const isDownloading = summaryDownloadProgress?.modelId === model.id;

            return (
              <div key={model.id} className="px-5 py-4">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-stone-900">{model.name}</h3>
                      {model.recommendedRole === 'fast' && (
                        <span className="text-xs font-medium text-stone-600">
                          · Fast starter tier
                        </span>
                      )}
                      {model.recommendedRole === 'balanced' && (
                        <span className="text-xs font-medium text-teal-800">
                          · Recommended balance
                        </span>
                      )}
                      {model.recommendedRole === 'quality' && (
                        <span className="text-xs font-medium text-amber-800">
                          · 16 GB RAM recommended
                        </span>
                      )}
                      {downloaded && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cached offline</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-stone-600">{model.bestFor}</p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-500">
                      <span className="font-mono tabular-nums">{model.sizeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{model.ramNeeded}</span>
                      <span aria-hidden="true">·</span>
                      <span>Speed: {model.speedRating}</span>
                      {model.supportedLanguages && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{model.supportedLanguages}</span>
                        </>
                      )}
                      {downloaded && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Saved {formatShortDate(downloaded.downloadedAt)} (
                            <span className="font-mono tabular-nums">
                              {formatBytes(downloaded.sizeBytes)}
                            </span>
                            )
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isDefault ? (
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ defaultLocalSummaryModelId: model.id })}
                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
                      >
                        Set default
                      </button>
                    ) : (
                      <span className="px-2 py-1 text-xs font-medium text-teal-800 whitespace-nowrap">
                        Default
                      </span>
                    )}

                    {downloaded ? (
                      <button
                        type="button"
                        onClick={() => onRemoveSummaryModel(model)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline || anyDownloading}
                        onClick={() => onDownloadSummaryModel(model)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isDownloading && summaryDownloadProgress
                            ? `Downloading ${summaryDownloadProgress.progress}%`
                            : 'Download'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {isDownloading && summaryDownloadProgress && (
                  <div className="mt-3 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        style={{ width: `${summaryDownloadProgress.progress}%` }}
                        className="h-full bg-teal-700 transition-all duration-150"
                      />
                    </div>
                    <p className="text-[11px] text-stone-500">{summaryDownloadProgress.status}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Model download table (Whisper Speech-to-Text) */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <Cpu className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>On-Device Whisper Models (Speech-to-Text)</span>
          </div>
          <label className="flex items-center gap-2 text-xs text-stone-600">
            <input
              type="checkbox"
              checked={settings.translateLocalToEnglish}
              onChange={(e) =>
                onUpdateSettings({ translateLocalToEnglish: e.target.checked })
              }
              className="h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
            />
            <span>Default to English translation in local mode</span>
          </label>
        </div>

        <div className="divide-y divide-stone-100">
          {LOCAL_WHISPER_MODELS.map((model) => {
            const downloaded = downloadedModels.find((d) => d.modelId === model.id);
            const isDefault = settings.defaultLocalModelId === model.id;
            const isDownloading = downloadProgress?.modelId === model.id;

            return (
              <div key={model.id} className="px-5 py-4">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-stone-900">{model.name}</h3>
                      {model.recommendedRole === 'default' && (
                        <span className="text-xs font-medium text-teal-800">
                          · Best balanced default
                        </span>
                      )}
                      {model.recommendedRole === 'max-translate' && (
                        <span className="text-xs font-medium text-emerald-800">
                          · Best for translation
                        </span>
                      )}
                      {model.recommendedRole === 'max-transcribe' && (
                        <span className="text-xs font-medium text-amber-800">
                          · Best accuracy (same language)
                        </span>
                      )}
                      {downloaded && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cached offline</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-stone-600">{model.bestFor}</p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-500">
                      <span className="font-mono tabular-nums">{model.sizeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{model.ramNeeded}</span>
                      <span aria-hidden="true">·</span>
                      <span>Speed: {model.speedRating}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        English translation:{' '}
                        <strong className={model.supportsTranslation ? 'text-stone-700' : 'text-amber-800'}>
                          {model.supportsTranslation ? 'Yes' : 'No (native language only)'}
                        </strong>
                      </span>
                      {downloaded && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Saved {formatShortDate(downloaded.downloadedAt)} (
                            <span className="font-mono tabular-nums">
                              {formatBytes(downloaded.sizeBytes)}
                            </span>
                            )
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isDefault ? (
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ defaultLocalModelId: model.id })}
                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
                      >
                        Set default
                      </button>
                    ) : (
                      <span className="px-2 py-1 text-xs font-medium text-teal-800 whitespace-nowrap">
                        Default
                      </span>
                    )}

                    {downloaded ? (
                      <button
                        type="button"
                        onClick={() => onRemoveModel(model)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline || anyDownloading}
                        onClick={() => onDownloadModel(model)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isDownloading && downloadProgress
                            ? `Downloading ${downloadProgress.progress}%`
                            : 'Download'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {isDownloading && downloadProgress && (
                  <div className="mt-3 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        style={{ width: `${downloadProgress.progress}%` }}
                        className="h-full bg-teal-700 transition-all duration-150"
                      />
                    </div>
                    <p className="text-[11px] text-stone-500">{downloadProgress.status}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Plain-English Guide */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <HardDrive className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>How local AI works in daily use</span>
          </div>
          <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-xs leading-relaxed text-stone-600">
            <li>
              <strong>One-time download over Wi-Fi:</strong> Click <strong>Download</strong> on the summary and speech models that fit your laptop. Files stay in your browser cache—no extra desktop software required.
            </li>
            <li>
              <strong>Transcribe &amp; summarize offline:</strong> Add recordings with <strong>Local AI</strong> and run real on-device Qwen2.5 summaries inside a background worker so the screen stays responsive.
            </li>
            <li>
              <strong>Review, rename &amp; refine:</strong> Verify quotes, check off action items, rename speakers inline, or ask follow-up questions with zero accounts or cloud uploads.
            </li>
          </ol>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <ShieldCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Privacy &amp; choosing the right size</span>
          </div>
          <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-stone-600">
            <p>
              <strong>Privacy guarantee:</strong> When you run a local model, <strong>zero bytes of your audio or transcript leave your device</strong>. Processing uses WebGPU in Chrome/Edge when available, with automatic CPU fallback.
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Summary tiers:</strong> Choose <strong>Fast (0.5B)</strong> (~400 MB) for older laptops, <strong>Balanced (1.5B)</strong> (~980 MB) for everyday accuracy, or <strong>Quality (3B)</strong> (~1.95 GB) on 16 GB RAM computers.
              </li>
              <li>
                <strong>Speech tiers:</strong> <strong>Whisper Small</strong> fits most 8 GB laptops; <strong>Medium</strong> is best for translating to English; <strong>Large-v3-Turbo</strong> gives the sharpest same-language transcripts.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
