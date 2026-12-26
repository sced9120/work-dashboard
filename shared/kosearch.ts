/**
 * 업무 도우미의 자료 찾기 (3.9.11~) — 이 PC 안에서만 돈다. AI 를 부르지 않는다.
 *  - 말끝(조사 · 어미)과 띄어쓰기가 달라도 찾는다: "도서를 구입하려는데" → 도서 · 구입, "정서행동특성검사" = "정서 행동 특성 검사"
 *  - 드문 낱말일수록 무겁게, 긴 글이라고 유리하지 않게 센다
 *  - "그거 기한은?" 처럼 되물으면 앞 질문에서 찾던 자료를 이어 찾는다
 */

/** 묻는 말 · 이어 주는 말 — 찾는 데 쓰지 않는다 */
const STOP = new Set(
  ('그리고 그런데 하지만 그러면 그럼 근데 혹시 그냥 어떻게 어떤 어떡해 무엇 무슨 뭐야 뭐지 뭔가 뭐 왜 언제 언제야 언제지 언제쯤 어디 어디야 어디지 누구 누가 얼마 얼마나 얼마야 몇 며칠 ' +
    '알려줘 알려 알려줄래 해줘 해주세요 주세요 줘 줄래 써줘 그려 그려줘 만들어 만들어줘 보여줘 찾아줘 말해줘 설명 설명해 설명해줘 자세히 자세하게 간단히 정리 정리해 요약 요약해 다시 더 좀 또 이어서 계속 ' +
    '있나 있어 있나요 있는지 되나 되나요 돼 돼요 될까 하나 하나요 해야 하는 하는데 하려면 내지 내면 내야 관련 대해 대해서 대한 경우 방법 하는법 것 거 거야 건가 이거 저거 그거 그것 이것 저것 여기 거기 이건 그건 저건 ' +
    '흐름도 흐름도로 워크플로우 순서도 순서').split(' ')
)

/** 공문이면 어디에나 나오는 말 — 이것만으로는 무엇을 묻는지 알 수 없다 */
const COMMON = new Set(
  ('기한 마감 기간 날짜 일정 일시 시간 시각 장소 대상 인원 명 팀 제출 제출처 신청 신청서 참가 참가비 비용 금액 예산 준비물 서식 양식 첨부 붙임 담당 담당자 연락처 문의 문의처 내용 결과 계획 운영 안내 공문 문서 자료 업무 학교 학생 교사 선생님 ' +
    '본문 목적 근거 절차 단계 조건 자격 횟수 주소 이름 제목 번호').split(' ')
)

/** 앞에서 한 말을 가리키는 말 */
const POINTING = /(^|\s)(그거|그것|그건|그게|그걸|이거|이것|이건|이게|저거|거기|여기|그럼|그러면|그\s?공문|이\s?공문|그\s?업무|이\s?업무|그\s?때|그중|이중|위에?서?|방금|아까|앞에서|더\s|또\s|이어서|계속|나머지|다른\s?건)/

const JOSA = /(으로부터|에서부터|에서는|에게는|까지는|부터는|으로는|이라고|이라는|에서도|까지도|에서|에게|한테|까지|부터|으로|이랑|처럼|보다|마다|조차|밖에|이나|이란|라고|이야|인가요|인가|인지|은|는|이|가|을|를|에|의|와|과|도|로|만|랑|야)$/
const EOMI = /(하려고\s?하는데|하려는데|하려고|하려면|하는데|하는지|하는|하려|하면|해야|했던|했는데|합니다|하나요|해도|해서|하기|하고|한다|할지|할까|해요|된|되는|되나|할|한|해)$/

const compact = (s: string): string => s.replace(/[\s·・ㆍ\-_/()[\]「」『』<>.,"'“”‘’]+/g, '')

export interface Term {
  /** 적은 그대로 */
  raw: string
  /** 말끝을 뗀 것 (뗄 것이 없으면 raw 와 같다) */
  stem: string
  common: boolean
}

function stemOf(w: string): string {
  if (!/[가-힣]$/.test(w)) return w
  for (const re of [EOMI, JOSA]) {
    const s = w.replace(re, '')
    if (s !== w && s.length >= 2) return s
  }
  return w
}

export function queryTerms(q: string): Term[] {
  const out: Term[] = []
  for (const w of q
    .toLowerCase()
    .replace(/[?!.,·…"'`“”‘’()[\]{}<>「」『』~:;/]/g, ' ')
    .split(/\s+/)) {
    if (w.length < 2 || STOP.has(w)) continue
    const stem = stemOf(w)
    if (STOP.has(stem) || out.some((t) => t.stem === stem)) continue
    out.push({ raw: w, stem, common: COMMON.has(w) || COMMON.has(stem) || /^몇/.test(w) })
  }
  return out
}

export interface Hay {
  name: string
  body: string
}
interface Ready {
  name: string
  text: string
  nameC: string
  textC: string
}
const ready = (h: Hay): Ready => {
  const name = h.name.toLowerCase()
  const text = `${name}\n${h.body.toLowerCase()}`
  return { name, text, nameC: compact(name), textC: compact(text) }
}

function count(hay: string, term: string): number {
  let n = 0
  for (let at = hay.indexOf(term); at >= 0 && n < 50; at = hay.indexOf(term, at + term.length)) n++
  return n
}
/** 두 글자 말은 적힌 그대로, 그보다 길면 띄어쓰기를 빼고 센다 ("방안 내용" 이 "안내" 로 걸리지 않게) */
const times = (h: Ready, w: string, title: boolean): number => (w.length <= 2 ? count(title ? h.name : h.text, w) : count(title ? h.nameC : h.textC, compact(w)))

/** 통째로는 어디에도 없는 긴 말 — 둘로 나눠 둘 다 있으면 ("보안점검" → 보안 … 점검) */
function halves(h: Ready, w: string, title: boolean): number {
  for (let i = 2; i <= w.length - 2; i++) if (times(h, w.slice(0, i), title) && times(h, w.slice(i), title)) return 1
  return 0
}

interface Ranked {
  /** 번호와 점수 — 높은 것부터 */
  hits: { i: number; score: number }[]
  /** 무엇을 묻는지 알 수 있는 말이 자료에 있었는지 */
  topical: boolean
}

function rank(hays: Ready[], terms: Term[]): Ranked {
  const score = new Array<number>(hays.length).fill(0)
  let topical = false
  for (const t of terms) {
    let find = (h: Ready, title: boolean): number => times(h, t.stem, title)
    let weight = t.common ? 0.4 : 1
    let hit = hays.map((h) => find(h, false))
    if (!hit.some(Boolean) && t.stem.length >= 4) {
      find = (h, title) => halves(h, t.stem, title)
      weight *= 0.5
      hit = hays.map((h) => find(h, false))
    }
    const df = hit.filter(Boolean).length
    if (!df) continue
    if (!t.common) topical = true
    const idf = Math.log(1 + hays.length / df)
    hit.forEach((n, i) => {
      if (n) score[i] += weight * idf * (1 + Math.log(n) + (find(hays[i], true) ? 4 : 0))
    })
  }
  return {
    topical,
    hits: score
      .map((s, i) => ({ i, score: s }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.i - b.i)
  }
}

export interface Found {
  /** 고른 자료 번호 — 앞의 것부터 싣는다 */
  picks: number[]
  /** 그 가운데 앞 질문에서 이어 온 것의 수 */
  carried: number
}

/**
 * 질문에 맞는 자료 고르기. prior 는 이 대화의 앞 질문들(오래된 것부터).
 * 되묻는 말이면 앞에서 찾던 자료를 먼저, 새 이야기면 새로 찾은 것만 싣는다.
 */
export function pickSources(items: Hay[], q: string, prior: string[] = [], limit = 6): Found {
  const hays = items.map(ready)
  const now = rank(hays, queryTerms(q))
  const mine = now.hits.map((x) => x.i)
  const points = POINTING.test(` ${q}`)
  // 짧은 질문은 새 낱말이 있어도 앞 이야기일 때가 많다 ("참가비는 얼마야?")
  if (now.topical && !points && q.trim().length > 25) return { picks: mine.slice(0, limit), carried: 0 }
  let before: number[] = []
  for (const p of prior.slice(-8).reverse()) {
    const r = rank(hays, queryTerms(p))
    if (!r.topical) continue
    const top = r.hits[0]?.score ?? 0
    before = r.hits.filter((x) => x.score >= top * 0.5).map((x) => x.i)
    break
  }
  if (!before.length) return { picks: mine.slice(0, limit), carried: 0 }
  const follow = points || !now.topical
  const keep = before.slice(0, follow ? 3 : 1)
  const rest = mine.filter((i) => !keep.includes(i))
  const picks = follow ? [...keep, ...rest].slice(0, limit) : [...mine.slice(0, limit - 1), ...keep.filter((i) => !mine.slice(0, limit - 1).includes(i))]
  return { picks, carried: follow ? keep.length : picks.length > Math.min(mine.length, limit - 1) ? 1 : 0 }
}
