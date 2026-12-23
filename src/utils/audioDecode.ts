/**
 * Decodes any browser-supported audio Blob (MP3, WAV, M4A, WebM, OGG) into
 * mono 16 kHz Float32Array PCM samples required by Whisper models.
 */
export async function decodeAudioTo16kMono(blob: Blob): Promise<{
  samples: Float32Array;
  durationSec: number;
}> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const durationSec = Math.max(1, Math.round(decoded.duration));

    // If already 16kHz mono, copy directly
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) {
      return {
        samples: new Float32Array(decoded.getChannelData(0)),
        durationSec,
      };
    }

    // Resample & mix down to mono 16kHz using OfflineAudioContext
    const frameCount = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, Math.max(1, frameCount), 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return {
      samples: new Float32Array(rendered.getChannelData(0)),
      durationSec,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
