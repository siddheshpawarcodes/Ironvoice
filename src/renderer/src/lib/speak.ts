// Interviewer voice: the operating system's built-in text-to-speech (offline, free).
let voiceCache: SpeechSynthesisVoice | null = null

function pickVoice(): SpeechSynthesisVoice | null {
  if (voiceCache) return voiceCache
  const voices = window.speechSynthesis?.getVoices?.() || []
  const en = voices.filter((v) => /^en[-_]/i.test(v.lang))
  voiceCache = en.find((v) => /natural|neural|online/i.test(v.name)) || en.find((v) => /aria|jenny|zira|samantha|david|daniel|google us/i.test(v.name)) || en[0] || null
  return voiceCache
}

export function speak(text: string, rate = 0.98): Promise<void> {
  return new Promise((resolve) => {
    const s = window.speechSynthesis
    if (!s) return resolve()
    s.cancel()
    const u = new SpeechSynthesisUtterance(text)
    const v = pickVoice()
    if (v) u.voice = v
    u.rate = rate
    u.onend = () => resolve()
    u.onerror = () => resolve()
    s.speak(u)
  })
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel()
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => {
    voiceCache = null
  }
}
