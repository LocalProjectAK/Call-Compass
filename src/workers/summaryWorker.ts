import { pipeline, env } from '@huggingface/transformers';

// Keep browser caching enabled so downloaded Qwen2.5 Instruct weights stay offline inside Chrome
env.useBrowserCache = true;
env.allowLocalModels = false;

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface SummaryWorkerRequest {
  type: 'download' | 'generate' | 'dispose';
  requestId: string;
  hfModelId?: string;
  dtype?: 'q4' | 'q8' | 'fp16';
  messages?: ChatMessage[];
  maxNewTokens?: number;
}

interface PipelineProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

type TextGenCallable = (
  messages: ChatMessage[],
  options: Record<string, unknown>
) => Promise<
  Array<{
    generated_text?: string | ChatMessage[];
  }>
>;

let activeModelId: string | null = null;
let activePipeline: TextGenCallable | null = null;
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
    // Fallback cleanly to WASM CPU
  }
  return 'wasm';
}

async function ensurePipeline(
  requestId: string,
  hfModelId: string,
  preferredDtype: 'q4' | 'q8' | 'fp16'
): Promise<TextGenCallable> {
  if (activePipeline && activeModelId === hfModelId) {
    return activePipeline;
  }

  // Free any prior model weights before loading another tier
  if (activePipeline) {
    activePipeline = null;
    activeModelId = null;
  }

  const device = await detectDevice();
  activeDevice = device;

  // Use q4f16 on WebGPU for compact, fast GPU inference and q4 on WASM CPU
  const dtype = device === 'webgpu' && preferredDtype === 'q4' ? 'q4f16' : preferredDtype;

  self.postMessage({
    type: 'status',
    requestId,
    device,
    message: `Loading ${hfModelId.split('/').pop()} on ${device === 'webgpu' ? 'Chrome GPU (WebGPU)' : 'CPU (WASM)'}...`,
  });

  const fileTotals = new Map<string, { loaded: number; total: number }>();

  const instance = await pipeline('text-generation', hfModelId, {
    device,
    dtype: dtype as 'q4' | 'q8' | 'fp16' | 'q4f16',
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
        const pct =
          totalSum > 0
            ? Math.min(100, Math.round((loadedSum / totalSum) * 100))
            : Math.round(evt.progress || 0);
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
          message: 'Summary AI model ready in browser cache.',
        });
      }
    },
  });

  activeModelId = hfModelId;
  activePipeline = instance as unknown as TextGenCallable;
  return activePipeline;
}

self.addEventListener('message', async (event: MessageEvent<SummaryWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'dispose') {
      activePipeline = null;
      activeModelId = null;
      self.postMessage({ type: 'disposed', requestId: msg.requestId });
      return;
    }

    if (!msg.hfModelId) {
      throw new Error('Missing local summary model identifier.');
    }

    const generator = await ensurePipeline(msg.requestId, msg.hfModelId, msg.dtype || 'q4');

    if (msg.type === 'download') {
      self.postMessage({
        type: 'download_complete',
        requestId: msg.requestId,
        hfModelId: msg.hfModelId,
        device: activeDevice,
      });
      return;
    }

    if (msg.type === 'generate') {
      if (!msg.messages || msg.messages.length === 0) {
        throw new Error('No transcript prompt provided for local summary AI.');
      }

      self.postMessage({
        type: 'status',
        requestId: msg.requestId,
        device: activeDevice,
        message: 'Reading transcript & writing summary locally...',
      });

      const output = await generator(msg.messages, {
        max_new_tokens: Math.min(1024, Math.max(128, msg.maxNewTokens || 640)),
        do_sample: false,
        repetition_penalty: 1.08,
      });

      const generated = output?.[0]?.generated_text;
      let text = '';
      if (Array.isArray(generated)) {
        const last = generated[generated.length - 1];
        text = typeof last?.content === 'string' ? last.content : '';
      } else if (typeof generated === 'string') {
        text = generated;
      }

      self.postMessage({
        type: 'generate_complete',
        requestId: msg.requestId,
        device: activeDevice,
        hfModelId: msg.hfModelId,
        text,
      });
    }
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Local summary AI failed in this browser.';
    const friendly = /out of memory|oom|allocation|buffer/i.test(rawMsg)
      ? 'This browser tab ran low on memory for the selected model. Try switching to the Fast (0.5B) or Balanced (1.5B) tier.'
      : rawMsg;
    self.postMessage({
      type: 'error',
      requestId: msg.requestId,
      error: friendly,
    });
  }
});
