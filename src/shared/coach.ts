import { sentences, wordCount, escapeRegExp } from './text'
import { countFillers } from './scoring'

/** Formal / wordy phrase -> plain spoken English. Order matters: longer phrases first. */
const SIMPLER: Array<[string, string]> = [
  ['due to the fact that', 'because'], ['in order to', 'to'], ['at this point in time', 'now'], ['in the event that', 'if'],
  ['with regard to', 'about'], ['with regards to', 'about'], ['with respect to', 'about'], ['in relation to', 'about'], ['a large number of', 'many'],
  ['a number of', 'several'], ['has the ability to', 'can'], ['is able to', 'can'], ['are able to', 'can'], ['was able to', 'could'], ['in spite of the fact that', 'although'],
  ['for the purpose of', 'for'], ['on a daily basis', 'every day'], ['on a regular basis', 'regularly'], ['at the present time', 'now'], ['prior to', 'before'],
  ['subsequent to', 'after'], ['in addition to', 'besides'], ['as a consequence of', 'because of'], ['it is important to note that', ''], ['it should be noted that', ''],
  ['needless to say', ''], ['at the end of the day', 'in the end'], ['going forward', 'from now on'], ['take into consideration', 'consider'], ['make use of', 'use'],
  ['utilized', 'used'], ['utilised', 'used'], ['utilizing', 'using'], ['utilising', 'using'], ['utilize', 'use'], ['utilise', 'use'], ['utilization', 'use'], ['leverage', 'use'], ['leveraged', 'used'], ['leveraging', 'using'], ['facilitate', 'help'], ['facilitated', 'helped'],
  ['commence', 'start'], ['commenced', 'started'], ['endeavor', 'try'], ['endeavour', 'try'], ['ascertain', 'find out'], ['demonstrate', 'show'], ['demonstrated', 'showed'],
  ['approximately', 'about'], ['additionally', 'also'], ['furthermore', 'also'], ['moreover', 'also'], ['numerous', 'many'], ['subsequently', 'then'], ['consequently', 'so'],
  ['therefore', 'so'], ['however', 'but'], ['nevertheless', 'still'], ['regarding', 'about'], ['purchase', 'buy'], ['assist', 'help'], ['obtain', 'get'], ['require', 'need'],
  ['requirements', 'needs'], ['sufficient', 'enough'], ['terminate', 'end'], ['implement', 'set up'], ['optimal', 'best'], ['optimize', 'improve'], ['optimise', 'improve'],
  ['methodology', 'method'], ['functionality', 'features'], ['paradigm', 'approach'], ['synergy', 'teamwork'], ['stakeholders', 'people involved'], ['robust', 'strong'],
  ['seamless', 'smooth'], ['holistic', 'complete'], ['ideate', 'brainstorm'], ['circle back', 'follow up'], ['reach out to', 'contact'], ['touch base', 'talk']
]

export interface SimplifyResult {
  text: string
  changes: Array<{ from: string; to: string }>
}

export function simplify(text: string): SimplifyResult {
  const changes: Array<{ from: string; to: string }> = []
  let out = text
  for (const [from, to] of SIMPLER) {
    const re = new RegExp(`\\b${escapeRegExp(from)}\\b`, 'gi')
    out = out.replace(re, (m) => {
      changes.push({ from: m, to: to || '(remove)' })
      const rep = to
      return m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase() && rep ? rep[0].toUpperCase() + rep.slice(1) : rep
    })
  }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/^[\s,]+/, '').trim()
  // capitalise after a removed opener
  out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase())
  return { text: out, changes }
}

/** Break long sentences at natural joints so they can be spoken in one breath. */
export function splitLong(text: string, maxWords = 20): { text: string; split: number } {
  let split = 0
  const out: string[] = []
  for (const s of sentences(text)) {
    if (wordCount(s) <= maxWords) {
      out.push(s)
      continue
    }
    const parts = s.split(/,\s+(?=(?:and|but|so|which|because|while|although|then)\b)|;\s+|\s+(?=(?:because|which|although|while)\s)/i).map((p) => p.trim()).filter(Boolean)
    if (parts.length > 1) {
      split++
      parts.forEach((p, i) => {
        let t = p.replace(/^(and|but|so|then)\s+/i, (m) => (i === 0 ? m : ''))
        if (/^(because|which|although|while)\b/i.test(t) && i > 0) {
          t = t.replace(/^which\b/i, 'This').replace(/^because\b/i, 'This is because').replace(/^although\b/i, 'Even so,').replace(/^while\b/i, 'At the same time,')
        }
        t = t[0].toUpperCase() + t.slice(1)
        out.push(/[.!?]$/.test(t) ? t : t + '.')
      })
    } else out.push(s)
  }
  return { text: out.join(' '), split }
}

export interface TextIssue {
  kind: 'long' | 'filler' | 'hedge' | 'passive' | 'formal' | 'repeat'
  message: string
  example?: string
}

const HEDGES = /\b(i think maybe|maybe|perhaps|i guess|probably|i'm not sure but|sort of|kind of|a little bit|i feel like)\b/gi
const PASSIVE = /\b(was|were|been|being|is|are|be)\s+(\w+ed|built|done|made|taken|given|written|shown|seen|known|run|set)\b/gi

export function analyzeSpeech(text: string): { issues: TextIssue[]; stats: { words: number; sentences: number; avgSentence: number } } {
  const sents = sentences(text)
  const words = wordCount(text)
  const issues: TextIssue[] = []
  const long = sents.filter((s) => wordCount(s) > 28)
  if (long.length) issues.push({ kind: 'long', message: `${long.length} sentence(s) are over 28 words. Say one idea at a time.`, example: long[0] })
  const f = countFillers(text)
  if (f.count > 0) issues.push({ kind: 'filler', message: `Filler words: ${Object.entries(f.found).map(([k, v]) => `${k} (${v})`).join(', ')}. Pause silently instead.` })
  const hedges = text.match(HEDGES) || []
  if (hedges.length > 2) issues.push({ kind: 'hedge', message: `You hedge a lot ("${hedges[0]}"...). State what you know directly, then add "but I would check" if needed.` })
  const passive = text.match(PASSIVE) || []
  if (passive.length >= 3) issues.push({ kind: 'passive', message: 'Several passive sentences. Use "I did X" instead of "X was done".', example: passive[0] })
  const formal = simplify(text).changes
  if (formal.length >= 2) issues.push({ kind: 'formal', message: `Formal words found. Try: ${formal.slice(0, 4).map((c) => `${c.from} -> ${c.to}`).join(', ')}.` })
  const tokens = text.toLowerCase().match(/[a-z']{5,}/g) || []
  const freq: Record<string, number> = {}
  for (const t of tokens) freq[t] = (freq[t] || 0) + 1
  const rep = Object.entries(freq).filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1])[0]
  if (rep) issues.push({ kind: 'repeat', message: `You repeat "${rep[0]}" ${rep[1]} times. Use a different word or "it/they".` })
  return { issues, stats: { words, sentences: sents.length, avgSentence: sents.length ? Math.round((words / sents.length) * 10) / 10 : 0 } }
}

export interface PhraseGroup {
  title: string
  when: string
  phrases: string[]
}

/** Ready-to-use spoken phrases. Short, natural, safe in any industry. */
export const PHRASE_BANK: PhraseGroup[] = [
  {
    title: 'Starting an answer',
    when: 'The first 5 seconds. Say one of these while you decide your first real sentence.',
    phrases: [
      'That is a good question. Let me think for a moment.',
      'Sure. Let me start with the main idea.',
      'I would answer that in two parts.',
      'In simple terms, it works like this.',
      'Let me give you a quick example from my own work.',
      'The short answer is yes, and here is why.'
    ]
  },
  {
    title: 'Explaining clearly',
    when: 'In the middle of an answer, to keep it organised.',
    phrases: [
      'First... Second... Finally...',
      'For example, in my last project...',
      'The reason is simple.',
      'What that means in practice is...',
      'The main difference is...',
      'Step by step, I would do this.'
    ]
  },
  {
    title: 'Finishing strongly',
    when: 'The last sentence. It makes you sound structured.',
    phrases: [
      'So, in short...',
      'To sum up, the key point is...',
      'That is why I chose that approach.',
      'The result was...',
      'I hope that answers your question. Would you like more detail on any part?',
      'That is how I would approach it.'
    ]
  },
  {
    title: 'Buying thinking time',
    when: 'When your mind goes blank. Interviewers see this as calm, not weak.',
    phrases: [
      'Give me a second to organise my thoughts.',
      'Let me think about the best example.',
      'That is an interesting one. May I take a moment?',
      'Let me make sure I understood the question first.',
      'I want to give you a proper answer, so let me think.'
    ]
  },
  {
    title: 'Asking for clarification',
    when: 'You did not hear or understand the question. This is always acceptable.',
    phrases: [
      'Sorry, could you repeat that, please?',
      'Do you mean in a work setting or in general?',
      'Could you give me a little more context?',
      'Just to confirm, you are asking about...?',
      'Would you like a high-level answer or the details?'
    ]
  },
  {
    title: 'When you do not know',
    when: 'Honesty plus a plan beats a wrong guess. Use all three steps: say it, show what you know, say how you would learn.',
    phrases: [
      'I have not worked with that directly, so I do not want to guess.',
      'What I do know is something related: ...',
      'If I had to solve it, I would start by ...',
      'I would look at the official documentation and ask a teammate who has used it.',
      'I am a quick learner. For example, I learned ... in two weeks when my project needed it.',
      'I am not certain, but my understanding is... Please correct me if I am wrong.'
    ]
  },
  {
    title: 'If your English slips',
    when: 'Everyone searches for words. These keep the conversation moving.',
    phrases: [
      'Let me say that in a simpler way.',
      'What I mean is...',
      'Sorry, I will rephrase that.',
      'The word I am looking for is... basically...',
      'Let me start again so it is clearer.'
    ]
  }
]

export const IDK_PLAYBOOK = [
  { step: '1. Be honest', say: 'I have not used that directly, so I will not pretend.' },
  { step: '2. Show the nearest thing you know', say: 'The closest thing I have done is... It is similar because...' },
  { step: '3. Show how you would find out', say: 'I would read the docs, test a small example, and ask a teammate.' },
  { step: '4. Show you learn fast', say: 'For example, I learned ... quickly when my last project needed it.' }
]

/** Daily speaking drills for fluency. */
export const SPEAKING_DRILLS = [
  'Introduce yourself in 45 seconds: who you are, what you do best, what you want next.',
  'Explain your favourite project to a friend who is not technical, in 60 seconds.',
  'Describe your daily work routine using only short sentences (under 12 words each).',
  'Explain one concept from your field using the pattern: What it is, why it matters, one example.',
  'Tell the story of a mistake you made. End with what you changed.',
  'Answer "Why should we hire you?" in three sentences: skill, proof, enthusiasm.',
  'Read a paragraph of your field out loud, then summarise it in two sentences.',
  'Talk for one minute about your last weekend without saying "um" even once.'
]
