import { pickSources } from './kosearch'

/**
 * 긴 글에서 질문과 맞는 대목만 (3.9.12~) — 이 PC 안에서만 고른다. AI 를 더 부르지 않는다.
 * 앞에서부터 자르면 뒤쪽 내용을 물어도 "없다"고 답하게 된다. 글을 토막으로 나눠 맞는 토막과 그 앞뒤를
 * 문서 차례대로 싣고, 건너뛴 곳은 몇 자인지 적는다. "요약해 줘" 처럼 찾을 말이 없으면 처음부터 끝까지 고르게 뽑는다.
 */
export interface Passages {
  body: string
  /** 전체 글자 수 · 실은 글자 수 */
  total: number
  used: number
  /** all 다 실음 · match 맞는 대목 · spread 고르게 */
  how: 'all' | 'match' | 'spread'
}

const CHUNK = 900
/** 글 전체를 두고 하는 부탁 */
const WHOLE = /요약|정리|목차|전체|전부|훑|핵심|검토|한눈/
/** 올린 글을 가리키는 말 — 찾을 말이 아니다 */
const FILE_WORD = /(?:이|그|올린|첨부)?\s*(?:파일|문서|매뉴얼|길라잡이|책자|자료|첨부)(?:을|를|은|는|이|가|의|에서|에|로)?(?=\s|$)|요약\S*|정리\S*|목차\S*|전체\S*|전부\S*|핵심\S*|내용\S*|검토\S*|한눈\S*/g

interface Chunk {
  from: number
  to: number
}

function chunksOf(text: string): Chunk[] {
  const out: Chunk[] = []
  let from = 0
  while (from < text.length) {
    let to = Math.min(text.length, from + CHUNK)
    if (to < text.length) {
      // 줄 끝에서 끊고, 줄이 없으면 문장 끝에서
      const nl = text.lastIndexOf('\n', to)
      const dot = text.lastIndexOf('. ', to)
      if (nl > from + CHUNK / 3) to = nl + 1
      else if (dot > from + CHUNK / 3) to = dot + 2
    }
    out.push({ from, to })
    from = to
  }
  return out
}

export function pickPassages(text: string, q: string, prior: string[], room: number): Passages {
  const total = text.length
  if (total <= room) return { body: text, total, used: total, how: 'all' }
  const list = chunksOf(text)
  const on = new Set<number>()
  let left = room
  /** 건너뛴 곳 표시(최대 24자)까지 셈한다 */
  const add = (i: number): void => {
    if (i < 0 || i >= list.length || on.has(i)) return
    const cost = list[i].to - list[i].from + 24
    if (cost > left) return
    on.add(i)
    left -= cost
  }
  // 앞머리는 늘 — 무슨 글인지 알아야 한다
  for (let i = 0; i < list.length && list[i].from < Math.min(2000, room * 0.15); i++) add(i)
  const ask = WHOLE.test(q) ? q.replace(FILE_WORD, ' ') : q
  const hits = pickSources(list.map((c) => ({ name: '', body: text.slice(c.from, c.to) })), ask, prior, list.length).picks
  // 맞는 토막마다 뒤 · 앞 토막도 (제목과 본문이 갈렸을 때)
  for (const i of hits) for (const k of [i, i + 1, i - 1]) add(k)
  if (!hits.length) {
    // 끝맺는 대목도 빠지지 않게 먼저
    add(list.length - 1)
    const n = Math.max(1, Math.floor(left / (CHUNK + 24)))
    for (let k = 0; k < n; k++) add(Math.round((k * (list.length - 1)) / n))
  }
  let body = ''
  let at = 0
  let used = 0
  list.forEach((c, i) => {
    if (!on.has(i)) return
    if (c.from > at) body += `${body && !body.endsWith('\n') ? '\n' : ''}(… ${(c.from - at).toLocaleString()}자 건너뜀 …)\n`
    body += text.slice(c.from, c.to)
    used += c.to - c.from
    at = c.to
  })
  if (at < total) body += `\n(… 뒤 ${(total - at).toLocaleString()}자 건너뜀 …)`
  return { body, total, used, how: hits.length ? 'match' : 'spread' }
}

/** 대화에서 마지막 질문과 그 앞 질문들 */
export function askedOf(history: { role: string; content: string }[], query = ''): { q: string; prior: string[] } {
  const asked = history.filter((t) => t && t.role === 'user').map((t) => String(t.content ?? ''))
  const q = query || asked[asked.length - 1] || ''
  return { q, prior: asked.slice(0, Math.max(0, asked.lastIndexOf(q))) }
}
