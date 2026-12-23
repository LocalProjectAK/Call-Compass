import { pipeline, env } from '@huggingface/transformers';
import { getLanguageMeta } from '../utils/languages';

// Always keep local browser caching enabled and allow fetching weights when the user clicks Download
env.useBrowserCache = true;
env.allowLocalModels = false;

interface WorkerRequest {
  type: 'download' | 'transcribe' | 'dispose';
  requestId: string;
  hfModelId?: string;
  dtype?: 'q4' | 'q8' | 'fp16';
  audio?: Float32Array;
  task?: 'transcribe' | 'translate';
  language?: string;
}

interface PipelineProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

type AsrCallable = (
  audio: Float32Array,
  options: Record<string, unknown>
) => Promise<{
  text?: string;
  chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
}>;

let activeModelId: string | null = null;
let activePipeline: AsrCallable | null = null;
let activeDevice: 'webgpu' | 'wasm' = 'wasm';

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as unknown as {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm';
}

async function ensurePipeline(
  requestId: string,
  hfModelId: string,
  preferredDtype: 'q4' | 'q8' | 'fp16'
): Promise<AsrCallable> {
  if (activePipeline && activeModelId === hfModelId) {
    return activePipeline;
  }

  const device = await detectDevice();
  activeDevice = device;

  // On WASM fallback, prefer q8 quantization for smoother laptop RAM usage
  const dtype = device === 'webgpu' ? preferredDtype : 'q8';

  self.postMessage({
    type: 'status',
    requestId,
    device,
    message: `Loading ${hfModelId.split('/').pop()} on ${device === 'webgpu' ? 'laptop GPU (WebGPU)' : 'CPU (WASM)'}...`,
  });

  const fileTotals = new Map<string, { loaded: number; total: number }>();

  const instance = await pipeline('automatic-speech-recognition', hfModelId, {
    device,
    dtype,
    progress_callback: (evt: PipelineProgressEvent) => {
      if (evt.status === 'progress' && evt.file) {
        fileTotals.set(evt.file, {
          loaded: evt.loaded || 0,
          total: evt.total || 0,
        });
        let loadedSum = 0;
        let totalSum = 0;
        for (const v of fileTotals.values()) {
          loadedSum += v.loaded;
          totalSum += v.total;
        }
        const pct = totalSum > 0 ? Math.min(100, Math.round((loadedSum / totalSum) * 100)) : Math.round(evt.progress || 0);
        self.postMessage({
          type: 'download_progress',
          requestId,
          hfModelId,
          file: evt.file,
          progress: pct,
          loaded: loadedSum,
          total: totalSum,
          device,
        });
      } else if (evt.status === 'ready') {
        self.postMessage({
          type: 'status',
          requestId,
          device,
          message: 'Model ready in local browser cache.',
        });
      }
    },
  });

  activeModelId = hfModelId;
  activePipeline = instance as unknown as AsrCallable;
  return activePipeline;
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'dispose') {
      activePipeline = null;
      activeModelId = null;
      self.postMessage({ type: 'disposed', requestId: msg.requestId });
      return;
    }

    if (!msg.hfModelId) {
      throw new Error('Missing local model identifier.');
    }

    const asr = await ensurePipeline(msg.requestId, msg.hfModelId, msg.dtype || 'q8');

    if (msg.type === 'download') {
      self.postMessage({
        type: 'download_complete',
        requestId: msg.requestId,
        hfModelId: msg.hfModelId,
        device: activeDevice,
      });
      return;
    }

    if (msg.type === 'transcribe') {
      if (!msg.audio || msg.audio.length === 0) {
        throw new Error('No audio waveform provided for local processing.');
      }

      const langMeta = getLanguageMeta(msg.language);
      const effectiveTask =
        msg.task === 'translate' && langMeta.id !== 'english' ? 'translate' : 'transcribe';

      self.postMessage({
        type: 'status',
        requestId: msg.requestId,
        device: activeDevice,
        message:
          effectiveTask === 'translate'
            ? `Translating ${langMeta.label} audio locally into English...`
            : `Transcribing ${langMeta.label} audio locally in 30-second chunks...`,
      });

      const options: Record<string, unknown> = {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
        task: effectiveTask,
        language: langMeta.whisperName,
        no_repeat_ngram_size: 3,
      };

      const result = await asr(msg.audio, options);

      self.postMessage({
        type: 'transcribe_complete',
        requestId: msg.requestId,
        device: activeDevice,
        detectedLanguage: langMeta.label,
        task: effectiveTask,
        text: result.text || '',
        chunks: result.chunks || [],
      });
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Local AI processing failed in this browser.';
    self.postMessage({
      type: 'error',
      requestId: msg.requestId,
      error: message,
    });
  }
});
