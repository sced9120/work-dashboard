/**
 * 세특 맞춤법 검사 (3.8.2~) — AI 에게 맞춤법 · 띄어쓰기 · 오탈자만 짚어 달라고 하고, 고칠 곳을 하나씩 눌러 적용한다.
 *
 * 글을 새로 써 주지 않는다. AI 가 알려 준 '틀린 구절'이 글에 그대로 있고 고친 모양이 알맞을 때만 목록에 올리므로,
 * AI 가 지어낸 구절이나 글을 바꿔 버리는 제안은 걸러진다. 프로그램 안의 간단한 검사(spellIssues)는 따로 늘 돌아간다.
 */

export interface SeteukSpellFix {
  /** 글에 있는 그대로의 틀린 구절 */
  wrong: string
  /** 고친 모양 */
  right: string
  why: string
  /** 고칠 모양이 둘 이상일 때의 다른 후보 (맞춤법 검사기의 "대치어" 같은 것) */
  alts?: string[]
}

/** 이보다 짧은 글은 검사하지 않는다 */
export const SPELL_MIN_CHARS = 8
/** 한 번에 보내는 글의 길이 상한 — 세특 한 편은 이보다 훨씬 짧다 */
export const SPELL_MAX_CHARS = 6000
/** 한 번에 보이는 고칠 곳 수 */
export const SPELL_MAX_FIXES = 30

export const SETEUK_SPELL_SYSTEM =
  '# 역할\n당신은 학교생활기록부 문장의 맞춤법을 살피는 국어 교사다.\n\n' +
  '# 할 일\n[검사할 글]에서 한글 맞춤법 · 띄어쓰기 · 오탈자 · 조사와 어미의 잘못 · 외래어 표기 · 문장부호의 잘못만 찾는다.\n' +
  "- 이 글은 '~함', '~음', '~했음', '~임' 처럼 명사형으로 끝맺는 학생부 문체다. 이런 끝맺음, 존댓말이 아닌 말투, 학생 주어를 쓰지 않은 것은 잘못이 아니다.\n" +
  '- 문장을 다듬거나 더 좋게 바꾸지 않는다. 내용 · 표현 · 어휘 · 문체 · 글자 수는 고치지 않는다. 숫자는 그대로 둔다.\n' +
  '- 전문 용어 · 고유명사 · 수식 · 영문 · 약어는 문제 삼지 않는다. 확실한 잘못만 알리고, 확실하지 않으면 알리지 않는다.\n' +
  '- "wrong" 은 글에 있는 그대로 잘못이 든 낱말이나 어절 한두 개, "right" 는 바로잡은 모양, "why" 는 짧은 까닭이다. 잘못 하나에 하나씩 적는다.\n' +
  `- 고칠 모양이 둘 이상으로 갈릴 때만 "alts" 에 다른 후보를 한두 개 더 적는다(예: 문맥에 따라 '낳다'/'낫다'). 하나로 분명하면 "alts" 는 쓰지 않는다.\n\n` +
  '# 출력\nJSON 하나만 출력한다. {"fixes":[{"wrong":"할수 있다","right":"할 수 있다","why":"의존명사 수는 띄어 씀"}]}\n잘못이 없으면 {"fixes":[]}'

export const buildSpellUser = (text: string): string => `# 검사할 글\n${String(text || '').trim().slice(0, SPELL_MAX_CHARS)}`

const digits = (s: string): string => (s.match(/\d+/g) ?? []).join(',')

/** AI 의 답을 읽는다 — 모양이 맞는 것만 */
export function parseSpell(raw: string): SeteukSpellFix[] {
  const t = String(raw || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()
  let j: unknown = null
  try {
    j = JSON.parse(t)
  } catch {
    const a = t.indexOf('{')
    const b = t.lastIndexOf('}')
    if (a >= 0 && b > a) {
      try {
        j = JSON.parse(t.slice(a, b + 1))
      } catch {
        j = null
      }
    }
  }
  const list = (j as { fixes?: unknown } | null)?.fixes
  if (!Array.isArray(list)) return []
  const out: SeteukSpellFix[] = []
  for (const x of list as Record<string, unknown>[]) {
    if (!x || typeof x.wrong !== 'string' || typeof x.right !== 'string') continue
    const alts = Array.isArray(x.alts) ? (x.alts as unknown[]).filter((a): a is string => typeof a === 'string') : []
    out.push({ wrong: x.wrong, right: x.right, why: typeof x.why === 'string' ? x.why.trim().slice(0, 120) : '', ...(alts.length ? { alts } : {}) })
  }
  return out
}

/** 이 글에 그대로 쓸 수 있는 고칠 곳 — 글에 없는 구절 · 같은 것 · 너무 크게 바꾸는 것 · 숫자를 바꾸는 것은 뺀다 */
export function spellFixesFor(text: string, fixes: SeteukSpellFix[]): SeteukSpellFix[] {
  const out: SeteukSpellFix[] = []
  const seen = new Set<string>()
  for (const f of fixes) {
    const wrong = f.wrong.trim()
    const right = f.right.trim()
    if (!wrong || !right || wrong === right || wrong.length > 40 || /\n/.test(wrong + right)) continue
    if (right.length > wrong.length + 8 || wrong.length > right.length + 8) continue
    if (digits(wrong) !== digits(right)) continue
    if (!text.includes(wrong) || seen.has(wrong)) continue
    seen.add(wrong)
    // 다른 후보 — 같은 기준을 통과하고 서로 겹치지 않는 것만, 최대 2개
    const alts: string[] = []
    for (const a of f.alts ?? []) {
      const t = a.trim()
      if (!t || t === wrong || t === right || alts.includes(t) || /\n/.test(t)) continue
      if (t.length > wrong.length + 8 || wrong.length > t.length + 8 || digits(wrong) !== digits(t)) continue
      alts.push(t)
      if (alts.length >= 2) break
    }
    out.push({ wrong, right, why: f.why, ...(alts.length ? { alts } : {}) })
    if (out.length >= SPELL_MAX_FIXES) break
  }
  return out
}

/** 글 안의 그 구절을 모두 바로잡는다 (같은 틀린 구절이 여러 번 나오면 함께) */
export function applySpellFix(text: string, fix: Pick<SeteukSpellFix, 'wrong' | 'right'>): { text: string; count: number } {
  if (!fix.wrong) return { text, count: 0 }
  const parts = text.split(fix.wrong)
  return { text: parts.join(fix.right), count: parts.length - 1 }
}

/** 고칠 곳 몇 개를 차례로 적용한다. 앞의 고침이 뒤의 구절을 없앴으면 그것은 건너뛴다 */
export function applySpellFixes(text: string, fixes: Pick<SeteukSpellFix, 'wrong' | 'right'>[]): { text: string; applied: number } {
  let cur = text
  let applied = 0
  for (const f of fixes) {
    const r = applySpellFix(cur, f)
    if (r.count) {
      cur = r.text
      applied++
    }
  }
  return { text: cur, applied }
}
