function float32ToBase64Pcm16(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export class VoiceAudioEngine {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private bargeInCount = 0;

  public getActiveSourceCount(): number {
    return this.activeSources.size;
  }

  public getBargeInCount(): number {
    return this.bargeInCount;
  }

  public async startCapture(
    onPcmBase64: (base64Audio: string) => void,
    onMicLevel?: (level: number) => void
  ): Promise<void> {
    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    this.outputCtx = new AudioContext({ sampleRate: 24000 });
    this.nextStartTime = this.outputCtx.currentTime;

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    this.source = this.inputCtx.createMediaStreamSource(this.mediaStream);
    this.analyser = this.inputCtx.createAnalyser();
    this.analyser.fftSize = 256;

    // ScriptProcessorNode provides deterministic 16kHz PCM frames for Live API streaming
    this.processor = this.inputCtx.createScriptProcessor(4096, 1, 1);

    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.inputCtx.destination);

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);

    this.processor.onaudioprocess = (event) => {
      const channelData = event.inputBuffer.getChannelData(0);
      const base64 = float32ToBase64Pcm16(channelData);
      onPcmBase64(base64);

      if (onMicLevel && this.analyser) {
        this.analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i += 1) {
          sum += freqData[i];
        }
        const avg = sum / freqData.length / 255;
        onMicLevel(Math.min(1, avg * 2.2));
      }
    };
  }

  public enqueueOutputChunk(base64Pcm: string): void {
    if (!this.outputCtx) {
      this.outputCtx = new AudioContext({ sampleRate: 24000 });
      this.nextStartTime = this.outputCtx.currentTime;
    }

    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume();
    }

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const bufferSource = this.outputCtx.createBufferSource();
    bufferSource.buffer = audioBuffer;
    bufferSource.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.02;
    }

    bufferSource.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
    this.activeSources.add(bufferSource);

    bufferSource.onended = () => {
      this.activeSources.delete(bufferSource);
    };
  }

  public clearOutputQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore if already stopped
      }
    }
    this.activeSources.clear();
    this.bargeInCount += 1;
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public stop(): void {
    this.clearOutputQueue();

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
  }
}
