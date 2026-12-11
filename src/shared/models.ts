import type { ModelInfo } from './types'

export interface ModelSpec extends Omit<ModelInfo, 'installed'> {
  /** llm: direct GGUF download URL. stt: Hugging Face repo id used by transformers.js */
  url?: string
  file?: string
  repo?: string
}

/**
 * Models chosen for a laptop with 8 GB RAM and no dedicated GPU (4-bit GGUF, CPU).
 * ramMB is the approximate memory while loaded (weights + a 3k-token context).
 */
export const MODEL_CATALOG: ModelSpec[] = [
  {
    id: 'qwen2.5-1.5b', kind: 'llm', label: 'Fast (1.5B)', note: 'Quickest answers. Simpler wording. Best when the laptop is busy with a video call.',
    sizeMB: 1117, ramMB: 1600, url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf', file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf'
  },
  {
    id: 'qwen2.5-3b', kind: 'llm', label: 'Balanced (3B)', note: 'Recommended for 8 GB RAM: good quality and still responsive.',
    sizeMB: 2105, ramMB: 2700, recommended: true, url: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf', file: 'qwen2.5-3b-instruct-q4_k_m.gguf'
  },
  {
    id: 'llama3.2-3b', kind: 'llm', label: 'Balanced alt (Llama 3.2 3B)', note: 'Similar size, a different writing style. Try it if you prefer it.',
    sizeMB: 2019, ramMB: 2700, url: 'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf', file: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf'
  },
  {
    id: 'qwen3-4b', kind: 'llm', label: 'Best quality (4B)', note: 'Smartest answers but needs about 3.5 GB free RAM. Close other apps first.',
    sizeMB: 2497, ramMB: 3300, url: 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf', file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
  },
  {
    id: 'qwen2.5-0.5b', kind: 'llm', label: 'Tiny (0.5B, testing)', note: 'Very small. Only for slow machines or testing the app.',
    sizeMB: 491, ramMB: 800, url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf', file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf'
  },
  { id: 'whisper-tiny.en', kind: 'stt', label: 'Speech: Tiny (English)', note: 'Fastest, least accurate. For very slow machines.', sizeMB: 45, ramMB: 250, repo: 'onnx-community/whisper-tiny.en' },
  { id: 'whisper-base.en', kind: 'stt', label: 'Speech: Base (English)', note: 'Recommended: fast and accurate for clear speech.', sizeMB: 90, ramMB: 400, recommended: true, repo: 'onnx-community/whisper-base.en' },
  { id: 'whisper-small.en', kind: 'stt', label: 'Speech: Small (English)', note: 'More accurate with accents and noise, about 2-3x slower.', sizeMB: 250, ramMB: 800, repo: 'onnx-community/whisper-small.en' }
]

export const DEFAULT_LLM = 'qwen2.5-3b'
export const DEFAULT_STT = 'whisper-base.en'

export function modelSpec(id: string): ModelSpec | undefined {
  return MODEL_CATALOG.find((m) => m.id === id)
}

/** Pick a sensible default LLM for the machine's RAM (GB, total). */
export function recommendLlm(totalRamGb: number): string {
  if (totalRamGb < 6) return 'qwen2.5-0.5b'
  if (totalRamGb < 7) return 'qwen2.5-1.5b'
  if (totalRamGb <= 10) return 'qwen2.5-3b'
  return 'qwen3-4b'
}
