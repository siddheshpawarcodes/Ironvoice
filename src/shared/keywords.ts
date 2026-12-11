import { norm, hasPhrase, uniq, tokenize, STOPWORDS, clamp } from './text'

/**
 * Terms recruiters and ATS filters commonly look for, across many fields.
 * Used for job-description keyword extraction and resume matching. Canonical form first.
 */
const LEXICON: string[] = [
  // software / data / cloud
  'javascript', 'typescript', 'python', 'java', 'c#', 'c++', 'go', 'rust', 'kotlin', 'swift', 'php', 'ruby', 'scala', 'sql', 'nosql', 'html', 'css', 'sass',
  'react', 'angular', 'vue', 'next.js', 'node.js', 'express', 'django', 'flask', 'fastapi', 'spring boot', 'spring', '.net', 'asp.net', 'laravel', 'rails',
  'graphql', 'rest api', 'microservices', 'grpc', 'websocket', 'redux', 'webpack', 'vite', 'tailwind', 'bootstrap', 'jest', 'cypress', 'selenium', 'playwright', 'junit', 'pytest',
  'postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'kafka', 'rabbitmq', 'sqlite', 'oracle', 'sql server', 'dynamodb', 'cassandra', 'snowflake', 'bigquery', 'redshift',
  'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'ansible', 'jenkins', 'github actions', 'gitlab ci', 'ci/cd', 'linux', 'bash', 'git', 'nginx', 'prometheus', 'grafana', 'devops', 'sre',
  'machine learning', 'deep learning', 'nlp', 'computer vision', 'pytorch', 'tensorflow', 'scikit-learn', 'pandas', 'numpy', 'spark', 'hadoop', 'airflow', 'dbt', 'etl', 'data pipeline', 'data warehouse',
  'tableau', 'power bi', 'looker', 'excel', 'statistics', 'a/b testing', 'llm', 'rag', 'mlops', 'data modeling', 'data analysis', 'data visualization',
  'android', 'ios', 'flutter', 'react native', 'swiftui', 'jetpack compose', 'xcode', 'firebase',
  'cybersecurity', 'penetration testing', 'owasp', 'siem', 'soc', 'iam', 'encryption', 'vulnerability', 'incident response', 'threat modeling', 'compliance', 'iso 27001', 'soc 2', 'gdpr',
  'unit testing', 'integration testing', 'test automation', 'regression testing', 'test cases', 'bug tracking', 'jira', 'postman', 'manual testing', 'performance testing', 'jmeter',
  'agile', 'scrum', 'kanban', 'sprint', 'code review', 'system design', 'design patterns', 'oop', 'tdd', 'api', 'debugging', 'refactoring', 'scalability', 'performance optimization',
  // product / project / business
  'product roadmap', 'roadmap', 'user stories', 'backlog', 'stakeholder management', 'stakeholders', 'okrs', 'kpis', 'prioritization', 'go-to-market', 'product strategy', 'market research',
  'project management', 'pmp', 'prince2', 'risk management', 'budgeting', 'resource planning', 'gantt', 'ms project', 'change management', 'waterfall', 'scope management',
  'business analysis', 'requirements gathering', 'process mapping', 'brd', 'use cases', 'gap analysis', 'uat', 'bpmn', 'swot', 'root cause analysis',
  'figma', 'sketch', 'wireframing', 'prototyping', 'user research', 'usability testing', 'design system', 'accessibility', 'ux', 'ui', 'adobe xd', 'photoshop', 'illustrator',
  // marketing / sales
  'seo', 'sem', 'google analytics', 'google ads', 'facebook ads', 'content marketing', 'email marketing', 'social media', 'copywriting', 'brand', 'campaign', 'crm', 'salesforce', 'hubspot', 'lead generation', 'conversion rate', 'roi', 'ppc', 'marketing automation',
  'b2b', 'b2c', 'cold calling', 'pipeline', 'quota', 'account management', 'negotiation', 'closing', 'prospecting', 'upselling', 'customer retention', 'churn', 'sales forecasting',
  // finance / accounting / hr / ops
  'financial reporting', 'financial analysis', 'budget', 'forecasting', 'reconciliation', 'accounts payable', 'accounts receivable', 'general ledger', 'gaap', 'ifrs', 'audit', 'taxation', 'gst', 'payroll', 'tally', 'sap', 'quickbooks', 'variance analysis', 'cash flow', 'financial modeling', 'valuation', 'month-end close',
  'recruitment', 'talent acquisition', 'onboarding', 'employee engagement', 'performance management', 'hris', 'workday', 'compensation', 'benefits', 'employee relations', 'labor law', 'training and development',
  'customer service', 'customer support', 'zendesk', 'ticketing', 'sla', 'csat', 'nps', 'escalation', 'call center', 'live chat', 'complaint handling', 'first call resolution',
  'supply chain', 'logistics', 'inventory management', 'procurement', 'vendor management', 'warehouse', 'lean', 'six sigma', 'kaizen', 'erp', 'demand planning', 'quality control', 'quality assurance', 'iso 9001', '5s',
  // engineering / health / education
  'autocad', 'solidworks', 'catia', 'ansys', 'matlab', 'cad', 'fea', 'cfd', 'gd&t', 'plc', 'scada', 'hvac', 'thermodynamics', 'cnc', 'welding', 'etabs', 'staad pro', 'revit', 'primavera', 'surveying', 'estimation', 'structural analysis', 'circuit design', 'pcb', 'embedded systems', 'power systems', 'protection systems',
  'patient care', 'clinical', 'medication administration', 'infection control', 'bls', 'acls', 'electronic health records', 'triage', 'patient safety', 'hipaa', 'care plan', 'vital signs',
  'lesson planning', 'classroom management', 'curriculum', 'differentiated instruction', 'assessment', 'student engagement', 'special education', 'parent communication', 'edtech',
  // soft skills commonly in JDs
  'leadership', 'communication', 'teamwork', 'collaboration', 'problem solving', 'time management', 'critical thinking', 'adaptability', 'mentoring', 'presentation', 'analytical', 'attention to detail', 'cross-functional', 'self-motivated', 'ownership'
]

/** Variant -> canonical. Applied to both JD and resume text before matching. */
const SYNONYMS: Record<string, string> = {
  js: 'javascript', ecmascript: 'javascript', ts: 'typescript', 'node': 'node.js', nodejs: 'node.js', 'node js': 'node.js',
  reactjs: 'react', 'react.js': 'react', vuejs: 'vue', 'vue.js': 'vue', nextjs: 'next.js', k8s: 'kubernetes', postgres: 'postgresql', mongo: 'mongodb',
  'amazon web services': 'aws', 'google cloud': 'gcp', 'google cloud platform': 'gcp', 'microsoft azure': 'azure',
  ml: 'machine learning', 'natural language processing': 'nlp', 'large language model': 'llm', 'large language models': 'llm', 'generative ai': 'llm',
  'restful api': 'rest api', 'restful apis': 'rest api', 'rest apis': 'rest api', restful: 'rest api', apis: 'api',
  'continuous integration': 'ci/cd', 'continuous delivery': 'ci/cd', 'continuous deployment': 'ci/cd', cicd: 'ci/cd', 'ci-cd': 'ci/cd',
  'object oriented': 'oop', 'object-oriented': 'oop', 'test driven development': 'tdd', 'test-driven development': 'tdd',
  'power-bi': 'power bi', powerbi: 'power bi', 'ms excel': 'excel', 'microsoft excel': 'excel',
  'user experience': 'ux', 'user interface': 'ui', 'ui/ux': 'ux', 'objectives and key results': 'okrs', okr: 'okrs', kpi: 'kpis', 'key performance indicators': 'kpis',
  'search engine optimization': 'seo', 'search engine optimisation': 'seo', 'pay per click': 'ppc', 'return on investment': 'roi',
  'customer relationship management': 'crm', 'service level agreement': 'sla', 'service level agreements': 'sla', 'net promoter score': 'nps',
  'enterprise resource planning': 'erp', 'human resources information system': 'hris', 'applicant tracking': 'talent acquisition', 'recruiting': 'recruitment', 'hiring': 'recruitment',
  'project manager': 'project management', 'managing projects': 'project management', 'product manager': 'product roadmap',
  'qa': 'quality assurance', 'automation testing': 'test automation', 'automated testing': 'test automation', 'automated tests': 'test automation',
  'stakeholder': 'stakeholders', 'cross functional': 'cross-functional', 'problem-solving': 'problem solving', 'detail-oriented': 'attention to detail', 'detail oriented': 'attention to detail',
  'mentor': 'mentoring', 'mentored': 'mentoring', 'led': 'leadership', 'lead': 'leadership', 'leading': 'leadership',
  'sprints': 'sprint', 'standups': 'scrum', 'user story': 'user stories', 'structural design': 'structural analysis', 'electronic medical records': 'electronic health records', 'ehr': 'electronic health records', 'emr': 'electronic health records'
}

export function canonicalize(text: string): string {
  let t = ' ' + norm(text).replace(/[,;()•|]/g, ' ') + ' '
  const keys = Object.keys(SYNONYMS).sort((a, b) => b.length - a.length)
  for (const k of keys) {
    const re = new RegExp(`(?<=[^a-z0-9+#.])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^a-z0-9+#])`, 'g')
    t = t.replace(re, SYNONYMS[k])
  }
  return t.replace(/\s+/g, ' ').trim()
}

export interface Keyword {
  term: string
  weight: number
}

const REQUIRED_HINT = /(must|required|requirements?|essential|mandatory|minimum|proficien|strong|experience (with|in)|expertise|hands-on)/i

/** Extract weighted keywords from a job description: lexicon hits plus repeated capitalised phrases. */
export function extractKeywords(jd: string, max = 40): Keyword[] {
  const text = canonicalize(jd)
  const found = new Map<string, number>()
  const lines = jd.split(/\n+/)
  for (const term of LEXICON) {
    if (!hasPhrase(text, term)) continue
    let count = 0
    const re = new RegExp(`(^|[^a-z0-9+#])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^a-z0-9+#]|$)`, 'g')
    count = (text.match(re) || []).length || 1
    let weight = 1 + Math.min(count - 1, 3) * 0.5
    // terms that appear on "required"-style lines weigh more
    const canonLines = lines.filter((l) => REQUIRED_HINT.test(l) && hasPhrase(canonicalize(l), term))
    if (canonLines.length) weight += 1
    found.set(term, weight)
  }
  // Capitalised multi-word phrases and acronyms the lexicon does not know (e.g. tool names)
  const caps = jd.match(/\b([A-Z][A-Za-z0-9+#.]{1,}(?:\s+[A-Z][A-Za-z0-9+#.]{1,}){0,2})\b/g) || []
  const freq = new Map<string, number>()
  for (const c of caps) {
    const key = norm(c)
    if (key.length < 3 || STOPWORDS.has(key) || /^(the|our|we|you|this|about|job|role|apply|company|team|work|working|why|who|what)$/.test(key)) continue
    freq.set(key, (freq.get(key) || 0) + 1)
  }
  for (const [k, n] of freq) {
    if (n >= 2 && !found.has(k) && !Array.from(found.keys()).some((f) => f.includes(k))) found.set(k, 0.75 + Math.min(n, 4) * 0.25)
  }
  return Array.from(found, ([term, weight]) => ({ term, weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, max)
}

export interface MatchResult {
  score: number
  matched: Keyword[]
  missing: Keyword[]
  keywords: Keyword[]
}

/** How well resume text covers the job's keywords, weighted. 0-100. */
export function matchResume(resumeText: string, jd: string): MatchResult {
  const keywords = extractKeywords(jd)
  const res = canonicalize(resumeText)
  const matched: Keyword[] = []
  const missing: Keyword[] = []
  for (const k of keywords) (hasPhrase(res, k.term) ? matched : missing).push(k)
  const total = keywords.reduce((s, k) => s + k.weight, 0)
  const got = matched.reduce((s, k) => s + k.weight, 0)
  return { score: total ? Math.round(clamp((got / total) * 100)) : 0, matched, missing, keywords }
}

export function jdTitleGuess(jd: string): string {
  const first = jd.split(/\n/).map((l) => l.trim()).find((l) => l.length > 3 && l.length < 90)
  return first || ''
}

export function uniqueTerms(a: string[]): string[] {
  return uniq(a.map((x) => norm(x))).filter(Boolean)
}

export { tokenize }
