// Browser-side audio: microphone / system-audio capture, 16 kHz mono PCM for Whisper, and a simple
// energy-based voice-activity detector that cuts a live stream into utterances.

export interface RecordingResult {
  samples: Float32Array
  durationSec: number
}

export interface Recorder {
  stop(): Promise<RecordingResult>
  cancel(): void
}

const SR = 16000

function concat(chunks: Float32Array[]): Float32Array {
  const n = chunks.reduce((s, c) => s + c.length, 0)
  const out = new Float32Array(n)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

export function rms(buf: Float32Array): number {
  let s = 0
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]
  return Math.sqrt(s / Math.max(1, buf.length))
}

async function micStream(deviceId?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { deviceId: deviceId ? { exact: deviceId } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  })
}

/** System audio (what the computer is playing, e.g. a video-call). Needs the live-assistant consent in the main process. */
export async function systemAudioStream(): Promise<MediaStream> {
  const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true })
  s.getVideoTracks().forEach((t) => t.stop())
  if (!s.getAudioTracks().length) throw new Error('No system audio was shared. On Windows this works out of the box; on a Mac you need to allow Screen Recording for Ironvoice.')
  return new MediaStream(s.getAudioTracks())
}

interface Tap {
  stop(): void
}

function tap(stream: MediaStream, onFrame: (f: Float32Array) => void): Tap {
  const ctx = new AudioContext({ sampleRate: SR })
  const src = ctx.createMediaStreamSource(stream)
  const proc = ctx.createScriptProcessor(2048, 1, 1)
  const mute = ctx.createGain()
  mute.gain.value = 0 // never play the captured audio back
  proc.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)))
  src.connect(proc)
  proc.connect(mute)
  mute.connect(ctx.destination)
  return {
    stop() {
      try { proc.disconnect(); src.disconnect(); mute.disconnect() } catch { /* ignore */ }
      stream.getTracks().forEach((t) => t.stop())
      ctx.close().catch(() => {})
    }
  }
}

/** Record one answer. `onLevel` receives 0..1 for a level meter. */
export async function startRecording(opts: { deviceId?: string; onLevel?: (v: number) => void } = {}): Promise<Recorder> {
  const stream = await micStream(opts.deviceId)
  const chunks: Float32Array[] = []
  const t = tap(stream, (f) => {
    chunks.push(f)
    opts.onLevel?.(Math.min(1, rms(f) * 8))
  })
  return {
    async stop() {
      t.stop()
      const samples = concat(chunks)
      return { samples, durationSec: samples.length / SR }
    },
    cancel() {
      t.stop()
    }
  }
}

export interface LiveOptions {
  stream: MediaStream
  silenceMs: number
  onUtterance: (r: RecordingResult) => void
  onLevel?: (v: number, speaking: boolean) => void
}

/** Cuts a live stream into utterances: speech followed by `silenceMs` of quiet. */
export function startLiveSegmenter(o: LiveOptions): { stop: () => void } {
  let noise = 0.004
  let speaking = false
  let speechFrames = 0
  let silenceFrames = 0
  let utter: Float32Array[] = []
  const pre: Float32Array[] = []
  const frameMs = (2048 / SR) * 1000
  const flush = () => {
    if (speechFrames * frameMs >= 600) {
      const samples = concat(utter)
      o.onUtterance({ samples, durationSec: samples.length / SR })
    }
    utter = []
    speaking = false
    speechFrames = 0
    silenceFrames = 0
  }
  const t = tap(o.stream, (f) => {
    const e = rms(f)
    if (!speaking) noise = noise * 0.95 + e * 0.05
    const thr = Math.max(0.012, noise * 3.2)
    const voiced = e > thr
    o.onLevel?.(Math.min(1, e * 8), speaking)
    if (!speaking) {
      pre.push(f)
      if (pre.length > 3) pre.shift()
      if (voiced) {
        speaking = true
        utter = [...pre]
        speechFrames = 1
        silenceFrames = 0
      }
      return
    }
    utter.push(f)
    if (voiced) {
      speechFrames++
      silenceFrames = 0
    } else silenceFrames++
    const silentMs = silenceFrames * frameMs
    const lenMs = utter.length * frameMs
    if (silentMs >= o.silenceMs || lenMs > 28000) flush()
  })
  return {
    stop() {
      t.stop()
      if (speaking) flush()
    }
  }
}

export async function listMics(): Promise<MediaDeviceInfo[]> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices()
    return all.filter((d) => d.kind === 'audioinput')
  } catch {
    return []
  }
}

export { micStream }
