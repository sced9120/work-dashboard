import { dateContext, NOTICE, titleOf } from './gongmun'
import { groupNotices, parseNoticeName } from './notice'
import { repeatWhen, schoolMonths, type Repeat } from './repeat'
import { monthOrder } from './schedule'
import { schoolYearOf, type TaskInput } from './types'
import { isYmd, likeness, shiftTitleYear } from './work'

/**
 * 전임자의 공문으로 한 해 업무 흐름 만들기 (3.9.15~). AI 를 쓰지 않고 이 PC 안에서 규칙으로만 한다.
 *
 *  1) 파일 → 공문   문서번호가 같은 본문 · 첨부를 묶는다. 번호는 해마다 다시 매겨지므로 학년도까지 본다
 *  2) 공문 → 달     본문의 시행일, 폴더 · 파일 이름의 날짜, 엑셀의 날짜 칸. 모르면 지어내지 않고 따로 모은다
 *  3) 반복 찾기     연도 · 달 · 회차를 뺀 제목이 석 달 이상 나오면 되풀이 업무 후보
 */

export interface YearFile {
  path: string
  name: string
  /** 고른 폴더에서부터의 자리 ("2025학년도/3월") */
  dir: string
  /** 읽어 낸 글. 못 읽었으면 빈 글 */
  text: string
}

/** 고른 폴더에서 찾은 파일들 */
export interface YearFolder {
  folder: string
  files: { path: string; name: string; dir: string }[]
  /** 읽지 않는 형식 · 너무 큰 파일 · 못 연 폴더 */
  skipped: { name: string; why: string }[]
  /** 파일이 너무 많아 다 담지 못했나 */
  more: boolean
}

export interface YearNotice {
  id: string
  title: string
  number: string
  /** 공문의 날짜. 모르면 '' */
  ymd: string
  /** 몇 월 것인지 (0 모름) */
  month: number
  /** 학년도 (0 모름) */
  year: number
  /** 날짜를 어디서 알았나 */
  why: string
  /** 날짜를 모를 때 — 물을 때 함께 보일 짐작 */
  hint: { month: number; why: string } | null
  /** 본문이 맨 앞 */
  files: { path: string; name: string }[]
}

const two = (n: number): string => String(n).padStart(2, '0')
const ymdOf = (y: number, m: number, d: number): string => {
  const s = `${y}-${two(m)}-${two(d)}`
  return isYmd(s) ? s : ''
}
const flat = (s: string): string => s.replace(/[\s·ㆍ,/~\-—–_:;"'’“”‘!?.()[\]「」『』<>〈〉]/g, '')
const monthIn = (ymd: string): number => Number(ymd.slice(5, 7)) || 0

/* ---------- 제목 ---------- */

/** 연도 · 달 · 회차처럼 그때그때 바뀌는 말 */
const VARY = [
  /(?:19|20)\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\s*\.?/g,
  /(?<!\d)(?:19|20)\d{2}\s*(?:학년도|년도|학년|년|\.)?(?!\d)/g,
  /(?<!\d)\d{1,2}\s*월?\s*[~∼〜～-]\s*\d{1,2}\s*월\s*분?/g,
  /(?<!\d)\d{1,2}\s*월\s*\d{1,2}\s*일(?![가-힣])/g,
  /(?<!\d)\d{1,2}\s*월\s*(?:분|중)?(?![가-힣]*간담)/g,
  /제?\s*\d{1,3}\s*(?:회차|차시|회|차|주차|분기|호)(?![가-힣])/g,
  /제?\s*\d\s*학기/g,
  /(?:상|하)반기/g,
  /(?<!\d)\d{1,2}\s*\.\s*\d{1,2}\s*\.?(?!\d)/g
]

/** 되풀이를 알아볼 제목 — "2025학년도 3월분 배움터지킴이 봉사비 지급" → "배움터지킴이 봉사비 지급" */
export function plainTitle(title: string): string {
  let s = ` ${title} `
  for (const re of VARY) s = s.replace(re, ' ')
  return s
    .replace(/[(（[]\s*[,·~\-\s]*[)）\]]/g, ' ')
    .replace(/\s*(?:의\s*건|건)\s*$/, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s·,.\-–~:()]+|[\s·,.\-–~:(]+$/g, '')
    .trim()
}
export const plainKey = (title: string): string => flat(plainTitle(title))

/** 제목에 적힌 달 — "3월분". 두 달 넘게 적혀 있으면 모르는 것으로 */
function titleMonth(title: string): { month: number; share: boolean } {
  const all = [...title.matchAll(/(?<!\d)(\d{1,2})\s*월(\s*분)?/g)].filter((m) => Number(m[1]) >= 1 && Number(m[1]) <= 12)
  return new Set(all.map((m) => m[1])).size === 1 ? { month: Number(all[0][1]), share: all.some((m) => !!m[2]) } : { month: 0, share: false }
}

/* ---------- 날짜 ---------- */

/** 시행 줄의 날짜 */
function stampDay(text: string): string {
  const stamps = [...text.matchAll(/시\s*행\s+[^\n(（]{1,50}-\s*\d+\s*[(（]\s*(20\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/g)]
  const last = stamps[stamps.length - 1]
  return last ? ymdOf(Number(last[1]), Number(last[2]), Number(last[3])) : ''
}

/** 본문에 적힌 이 공문의 날짜 — 시행 줄이 먼저다. '관련' 줄의 날짜는 다른 공문의 것이라 쓰지 않는다 */
export function docDay(text: string): string {
  if (!text) return ''
  const stamp = stampDay(text)
  if (stamp) return stamp
  return dateContext(text.split(/\r?\n/).filter((l) => !/관\s*련/.test(l)).join('\n'), '2000-03-01').base
}

interface PathDay {
  ymd: string
  month: number
  year: number
  why: string
}

/** 이름에 적힌 온전한 날짜 — 구분자가 같거나(2025.3.5 · 2025-03-05) 붙여 쓴 여덟 자리(20250305)만. '2025 1-2학년' 은 날짜가 아니다 */
const FULL_DAY = '(20\\d{2})(?:([.\\-_]) ?(1[0-2]|0?[1-9])\\2 ?(3[01]|[12]\\d|0?[1-9])|(1[0-2]|0[1-9])(3[01]|[12]\\d|0[1-9])| (1[0-2]|0[1-9]) (3[01]|[12]\\d|0[1-9]))(?!\\d|\\s*(?:학년|학기|차|회|반|호))'
const fullDay = (m: RegExpExecArray | null): string => (m ? ymdOf(Number(m[1]), Number(m[3] ?? m[5] ?? m[7]), Number(m[4] ?? m[6] ?? m[8])) : '')

/** 폴더 · 파일 이름에 적힌 날짜. 공문 제목 속의 날짜(행사일)는 보지 않는다 */
export function pathDay(dir: string, name: string): PathDay {
  const day = fullDay(new RegExp(`^\\s*[[(]?\\s*${FULL_DAY}`).exec(name))
  if (day) return { ymd: day, month: monthIn(day), year: schoolYearOf(day), why: '파일 이름의 날짜' }
  let year = 0
  let month = 0
  let ymd = ''
  let calendar = 0
  /** '2025학년도' 라고 적혀 있으면 그것이 이긴다 */
  let school = 0
  for (const part of dir.split(/[\\/]+/)) {
    ymd = fullDay(new RegExp(`(?<!\\d)${FULL_DAY}`).exec(part)) || ymd
    const sy = /(?<!\d)(20\d{2})\s*(학년도|년도|년)?(?!\d)/.exec(part)
    if (sy) {
      if (sy[2] === '년') calendar = Number(sy[1])
      else year = Number(sy[1])
      if (sy[2] === '학년도') school = year
    }
    const ym = /(?<!\d)20\d{2}\s*[.\-_년 ]\s*(1[0-2]|0?[1-9])\s*월?\.?\s*$/.exec(part)
    const m = /^(?:\d{1,2}[.)_ ]\s*)?(1[0-2]|0?[1-9])\s*월(?:\s|$|[^가-힣\d])/.exec(part.replace(/^20\d{2}\s*(?:학년도|년도|년)\s*/, '')) ?? ym
    if (m) {
      month = Number(m[1])
      if (ym) calendar = Number(/20\d{2}/.exec(part)![0])
    }
  }
  if (ymd) return { ymd, month: monthIn(ymd), year: schoolYearOf(ymd), why: '폴더 이름의 날짜' }
  // '2025.12 봉사비' · '202512 봉사비' — 날은 모르고 달만. '2025-1 계획' 은 1학기일 때가 많아 줄표 뒤는 두 자리만
  const only = /^\s*[[(]?\s*(20\d{2})(?:[._] ?(1[0-2]|0?[1-9])|-?(1[0-2]|0[1-9]))(?!\d|[.\-_~] ?\d|\s*(?:학년|학기|차|회|반|호))/.exec(name)
  if (only) {
    const m = Number(only[2] ?? only[3])
    return { ymd: '', month: m, year: school || (m >= 3 ? Number(only[1]) : Number(only[1]) - 1), why: '파일 이름의 달' }
  }
  if (school) return { ymd: '', month, year: school, why: month ? '폴더 이름의 달' : '' }
  if (calendar && month) year = month >= 3 ? calendar : calendar - 1
  return { ymd: '', month, year: year || calendar, why: month ? '폴더 이름의 달' : '' }
}

/* ---------- 파일 → 공문 ---------- */

const ATTACHED = /^\s*[[(<]?\s*(?:붙임|첨부|별첨|별지|서식)/
/** 두 학년도가 같은 공문의 것일 수 있나 — 하나라도 모르면 그럴 수 있다 */
const fits = (a: number, b: number): boolean => !a || !b || a === b
const sameHead = (a: string, b: string): number => {
  const x = a.split(/[\\/]+/)
  const y = b.split(/[\\/]+/)
  let n = 0
  while (n < x.length && n < y.length && x[n] === y[n]) n++
  return n
}

interface Part {
  file: YearFile
  ymd: string
  path: PathDay
  sy: number
  /** 시행 줄이나 파일 이름의 날짜로 확실히 아는 학년도 (본문 속 다른 날짜는 믿지 않는다) */
  sure: number
}
interface Bunch {
  number: string
  label: string
  parts: Part[]
  body: boolean
  sy: number
}

const bunchYear = (parts: Part[]): number => parts.find((p) => p.sy)?.sy ?? 0

/** 같은 폴더에 해가 다른 같은 번호가 섞였으면 가른다 */
function splitYears(number: string, parts: Part[], loose: Part[]): Bunch[] {
  const isBody = (p: Part): boolean => parseNoticeName(p.file.name)?.part === '본문'
  const nameOf = (p: Part): string => parseNoticeName(p.file.name)!.title
  const bodies: Part[][] = []
  for (const p of parts.filter(isBody)) {
    // 같은 본문을 pdf · hwp 로 두 번 내려받은 것
    const twin = bodies.find((b) => flat(nameOf(b[0])) === flat(nameOf(p)) && fits(bunchYear(b), p.sy))
    if (twin) twin.push(p)
    else bodies.push([p])
  }
  const rest = parts.filter((p) => !isBody(p))
  // 본문은 하나인데 첨부의 시행 줄 · 파일 이름 날짜가 다른 해를 가리키면 그 해의 같은 번호 공문 것이다
  const home = bunchYear(bodies[0] ?? [])
  const other = bodies.length === 1 && home ? rest.filter((p) => p.sure && p.sure !== home) : []
  if (other.length) {
    const years = [...new Set(other.map((p) => p.sure))]
    return [
      ...splitYears(number, parts.filter((p) => !other.includes(p)), loose),
      ...years.map((sy): Bunch => ({ number, label: nameOf(other.find((p) => p.sure === sy)!), parts: other.filter((p) => p.sure === sy), body: false, sy }))
    ]
  }
  if (bodies.length <= 1) return [{ number, label: nameOf(bodies[0]?.[0] ?? parts[0]), parts: [...(bodies[0] ?? []), ...rest], body: !!bodies.length, sy: bunchYear([...(bodies[0] ?? []), ...rest]) }]
  const out = bodies.map((b): Bunch => ({ number, label: nameOf(b[0]), parts: b, body: true, sy: bunchYear(b) }))
  for (const p of rest) {
    const same = p.sy ? out.filter((b) => b.sy === p.sy) : []
    const rank = out.filter((b) => fits(b.sy, p.sy)).map((b) => ({ b, v: likeness(b.label, nameOf(p)) })).sort((x, y) => y.v - x.v)
    const best = rank[0] && rank[0].v >= 0.3 && rank[0].v > (rank[1]?.v ?? 0) ? rank[0].b : undefined
    const to = same.length === 1 ? same[0] : best
    if (to) to.parts.push(p)
    else loose.push(p)
  }
  return out
}

/**
 * 파일들을 공문으로. loose 는 어느 공문의 붙임인지 알 수 없는 파일 — 업무로 만들지 않고 이름을 보여 준다.
 * 같은 폴더에서 먼저 묶고(shared/notice.ts), 본문과 첨부를 다른 폴더에 나눠 둔 것을 그다음에 잇는다.
 */
export function noticesOf(files: YearFile[]): { notices: YearNotice[]; loose: string[] } {
  const parts = files.map((file): Part => {
    const ymd = docDay(file.text)
    const path = pathDay(file.dir, file.name)
    const stamp = stampDay(file.text)
    return { file, ymd, path, sy: ymd ? schoolYearOf(ymd) : path.year, sure: stamp ? schoolYearOf(stamp) : path.why.startsWith('파일 이름') ? path.year : 0 }
  })
  const lost: Part[] = []
  const bunches: Bunch[] = groupNotices(parts, (p) => p.file.name, (p) => p.file.dir).flatMap((g) =>
    g.number ? splitYears(g.number, g.items, lost) : [{ number: '', label: g.label, parts: g.items, body: true, sy: bunchYear(g.items) }]
  )

  // 본문이 다른 폴더에 있는 첨부
  let numbered = bunches.filter((b) => b.number)
  for (const b of numbered.filter((x) => !x.body)) {
    const near = numbered
      .filter((x) => x.body && x.number === b.number && fits(x.sy, b.sy))
      .map((x) => ({ x, v: sameHead(x.parts[0].file.dir, b.parts[0].file.dir) }))
      .sort((p, q) => q.v - p.v)
    if (!near.length || (near.length > 1 && near[0].v === near[1].v)) continue
    near[0].x.parts.push(...b.parts)
    numbered = numbered.filter((x) => x !== b)
  }
  // 같은 공문을 두 폴더에 복사해 둔 것
  const whole: Bunch[] = []
  for (const b of numbered) {
    const twin = whole.find((x) => x.number === b.number && flat(x.label) === flat(b.label) && fits(x.sy, b.sy))
    if (!twin) whole.push(b)
    else {
      twin.sy = twin.sy || b.sy
      for (const p of b.parts) if (!twin.parts.some((q) => q.file.name === p.file.name)) twin.parts.push(p)
    }
  }
  // '붙임 …' 은 같은 폴더에 공문이 하나뿐일 때만 그 공문에
  const plain = bunches.filter((b) => !b.number)
  const mains = plain.filter((b) => !ATTACHED.test(b.label))
  for (const b of plain.filter((x) => !mains.includes(x))) {
    const dir = b.parts[0].file.dir
    const here = [...whole, ...mains].filter((x) => x.parts[0].file.dir === dir)
    if (here.length === 1) here[0].parts.push(...b.parts)
    else lost.push(...b.parts)
  }

  const notices = [...whole, ...mains].map((b, i): YearNotice => {
    const head = b.parts[0]
    const title = (b.number && !head.file.text ? b.label : titleOf(head.file.name, head.file.text)).replace(/^\s*[[(]?\s*20\d{2}[.\-_ ]?\d{1,2}[.\-_ ]?\d{1,2}\s*[\])]?[\s._-]+/, '').trim() || b.label
    const dated = b.parts.find((p) => p.ymd && parseNoticeName(p.file.name)?.part !== '첨부')
    const at = dated ? { ymd: dated.ymd, month: monthIn(dated.ymd), year: schoolYearOf(dated.ymd), why: '공문의 시행일' } : head.path
    return {
      id: `f${i}`,
      title,
      number: b.number,
      ymd: at.ymd,
      month: at.month,
      year: at.year || b.sy,
      why: at.why,
      hint: at.month ? null : hintOf(title, head.file.text),
      files: b.parts.map((p) => ({ path: p.file.path, name: p.file.name }))
    }
  })
  return { notices, loose: lost.map((p) => p.file.name) }
}

/** 날짜를 못 찾았을 때 사람에게 보일 짐작 — 저절로 넣지는 않는다 */
function hintOf(title: string, text: string): YearNotice['hint'] {
  const t = titleMonth(title).month
  if (t) return { month: t, why: '제목에 적힌 달' }
  const rel = dateContext(text, '2000-03-01').base
  return rel ? { month: monthIn(rel), why: `관련 공문이 ${rel}` } : null
}

/* ---------- 공문 목록 엑셀 ---------- */

export interface ListSheet {
  name: string
  rows: string[][]
}
export interface ListRead {
  notices: YearNotice[]
  /** 어느 칸을 썼는지 — 화면에 그대로 보인다 */
  used: { title: string; date: string; number: string }
  /** 제목이 없어 건너뛴 줄 수 */
  skipped: number
  error: string
}

const TITLE_HEAD = [/^(?:문서|공문|업무|안건)?\s*제\s*목$/, /^(?:공문|문서)\s*명$|^건\s*명$|^업무\s*명$|^사업\s*명$/, /제목/, /내용|건명/]
const DATE_HEAD = [/시행\s*(?:일|날짜)/, /(?:기안|생산|작성|발송)\s*(?:일|날짜)/, /(?:등록|접수|결재)\s*(?:일|날짜)/, /^(?:일\s*자|날\s*짜|일\s*시|연월일|년월일)$/, /일자|날짜|일시/, /^월$|시기/]
const NO_HEAD = [/^(?:문서|등록|생산|시행|접수|공문)\s*번\s*호$/, /(?:문서|등록|생산|시행|접수)\s*(?:등록)?\s*번호/]
/** 제목 칸으로 잘못 잡기 쉬운 것 */
const NOT_TITLE = /번호|일자|날짜|기안자|담당|결재|부서|기관|구분|종류|쪽|보존/

/** 칸의 날짜 — 2025-03-02 · 2025.3.2. · 20250302 · 25.3.2 · 45718(엑셀 번호) · 3/2 · 3월 */
export function cellDay(raw: string, year = 0): { ymd: string; month: number } {
  const s = raw.trim().replace(/^['’‘]/, '')
  let m = /^(20\d{2})\s*(?:[.\-/]|년)\s*(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})(?!\d)/.exec(s) ?? /^(20\d{2})(\d{2})(\d{2})(?!\d)/.exec(s)
  if (m) return pack(ymdOf(Number(m[1]), Number(m[2]), Number(m[3])))
  m = /^(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\.?(?!\d)/.exec(s)
  if (m && Number(m[1]) >= 15) return pack(ymdOf(2000 + Number(m[1]), Number(m[2]), Number(m[3])))
  if (/^[34]\d{4}(?:\.\d+)?$/.test(s) && Number(s) > 41000) return pack(new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10))
  m = /^(\d{1,2})\s*(?:[./-]|월)\s*(\d{1,2})\s*(?:일|\.)?\s*(?:[(（][일월화수목금토][)）])?$/.exec(s)
  if (m && ymdOf(2028, Number(m[1]), Number(m[2]))) return year ? pack(ymdOf(Number(m[1]) >= 3 ? year : year + 1, Number(m[1]), Number(m[2]))) : { ymd: '', month: Number(m[1]) }
  m = /^(\d{1,2})\s*월/.exec(s)
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { ymd: '', month: Number(m[1]) } : { ymd: '', month: 0 }
}
const pack = (ymd: string): { ymd: string; month: number } => ({ ymd, month: monthIn(ymd) })
const DOC_NO = /^[가-힣A-Za-z0-9() ]{2,40}-\s*\d{1,6}$/

/** 제목 · 날짜 · 문서번호 칸을 찾아 공문 목록으로. 머리글을 먼저 보고, 없으면 칸에 든 것을 본다 */
export function readList(sheets: ListSheet[], file = ''): ListRead {
  const none: ListRead = { notices: [], used: { title: '', date: '', number: '' }, skipped: 0, error: '' }
  const out: YearNotice[] = []
  let used = none.used
  let skipped = 0
  for (const sheet of sheets) {
    const rows = sheet.rows.map((r) => Array.from(r, (c) => String(c ?? '').replace(/\s+/g, ' ').trim()))
    const wide = Math.max(0, ...rows.map((r) => r.length))
    const pick = (row: string[], res: RegExp[], not?: RegExp, taken: number[] = []): number => {
      for (const re of res) {
        const at = row.findIndex((c, i) => !!c && c.length <= 20 && !taken.includes(i) && re.test(c) && !(not && not.test(c)))
        if (at >= 0) return at
      }
      return -1
    }
    let head = -1
    let col = { title: -1, date: -1, number: -1 }
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const title = pick(rows[i], TITLE_HEAD, NOT_TITLE)
      const date = pick(rows[i], DATE_HEAD, undefined, [title])
      const number = pick(rows[i], NO_HEAD, undefined, [title, date])
      if (title < 0 || rows[i].filter(Boolean).length < 2) continue
      head = i
      col = { title, date, number }
      break
    }
    const body = rows.slice(head + 1).filter((r) => r.some(Boolean))
    if (!body.length) continue
    const share = (i: number, test: (c: string) => boolean): number => {
      const full = body.filter((r) => r[i])
      return full.length >= Math.min(2, body.length) ? full.filter((r) => test(r[i])).length / full.length : 0
    }
    const cols = [...Array(wide).keys()]
    const best = (score: (i: number) => number, least: number, taken: number[]): number => {
      const top = cols.filter((i) => !taken.includes(i)).map((i) => ({ i, v: score(i) })).sort((a, b) => b.v - a.v)[0]
      return top && top.v >= least ? top.i : -1
    }
    if (col.date < 0) col.date = best((i) => share(i, (c) => !!cellDay(c).month), 0.6, [col.title, col.number])
    if (col.number < 0) col.number = best((i) => share(i, (c) => DOC_NO.test(c)), 0.6, [col.title, col.date])
    // 머리글이 없으면 한글이 가장 긴 칸이 제목
    if (col.title < 0) col.title = best((i) => body.reduce((n, r) => n + Math.min(60, (r[i] ?? '').replace(/[^가-힣]/g, '').length), 0) / body.length, 6, [col.date, col.number])
    if (col.title < 0) continue
    if (!used.title) {
      const name = (i: number): string => (i < 0 ? '' : (head >= 0 && rows[head][i]) || `${i + 1}번째 칸`)
      used = { title: name(col.title), date: name(col.date), number: name(col.number) }
    }
    const sheetYear = pathDay(sheet.name, '').year || pathDay(file.replace(/\.[^.]+$/, ''), '').year
    for (const r of body) {
      const title = r[col.title] ?? ''
      // 쪽마다 되풀이되는 머리글 · 합계 줄
      if (head >= 0 && title === rows[head][col.title]) continue
      if (title.replace(/[^가-힣A-Za-z]/g, '').length < 2 || /^(?:합계|총계|소계|계)$/.test(title)) {
        skipped++
        continue
      }
      const at = col.date < 0 ? { ymd: '', month: 0 } : cellDay(r[col.date] ?? '', sheetYear)
      const sheetMonth = at.month ? 0 : pathDay(sheet.name, '').month
      out.push({
        id: `x${out.length}`,
        title,
        number: col.number < 0 ? '' : (r[col.number] ?? '').replace(/\s+/g, ''),
        ymd: at.ymd,
        month: at.month || sheetMonth,
        year: at.ymd ? schoolYearOf(at.ymd) : sheetYear,
        why: at.month ? '목록의 날짜' : sheetMonth ? '시트 이름의 달' : '',
        hint: at.month || sheetMonth ? null : hintOf(title, ''),
        files: []
      })
    }
  }
  if (!out.length) return { ...none, skipped, error: '공문 제목이 든 칸을 찾지 못했습니다. 첫 줄에 "제목" · "등록일자" · "문서번호" 같은 칸 이름이 있는 목록인지 확인해 주세요.' }
  return { notices: mergeNotices([], out), used, skipped, error: '' }
}

/* ---------- 폴더와 목록을 함께 · 다시 넣기 ---------- */

const flatNo = (s: string): string => s.replace(/\s/g, '')
const digits = (s: string): string => /(\d+)$/.exec(flatNo(s))?.[1] ?? ''

/** 폴더의 공문에 목록의 줄을 합친다. 같은 공문이면 모자란 날짜만 채운다 */
export function mergeNotices(a: YearNotice[], b: YearNotice[]): YearNotice[] {
  const out = a.map((x) => ({ ...x }))
  for (const n of b) {
    const k = flat(n.title)
    const same = out.find((x) => {
      if (!fits(x.year, n.year)) return false
      if (x.number && n.number) {
        // 목록에는 학교 이름 없이 번호만 적혀 있기도 하다
        const no = flatNo(x.number) === flatNo(n.number) || (digits(x.number) === digits(n.number) && (/^\d+$/.test(flatNo(x.number)) || /^\d+$/.test(flatNo(n.number))))
        return no && (flat(x.title) === k || likeness(x.title, n.title) >= 0.6)
      }
      return flat(x.title) === k && (x.ymd && n.ymd ? x.ymd === n.ymd : !x.number && !n.number ? x.ymd === n.ymd && x.month === n.month && !!x.month : x.month === n.month || !x.month || !n.month)
    })
    if (!same) {
      out.push({ ...n })
      continue
    }
    if (!same.ymd && (n.ymd || !same.month)) Object.assign(same, { ymd: n.ymd, month: n.month || same.month, year: n.year || same.year, why: n.why || same.why, hint: n.month ? null : same.hint })
    same.number ||= n.number
    for (const f of n.files) if (!same.files.some((x) => x.path === f.path)) same.files.push(f)
  }
  return out.map((x, i) => ({ ...x, id: `n${i}` }))
}

/** 이미 넣은 공문인지 알아볼 표 — 번호+학년도, 제목+날짜 */
export function noticeKeys(n: YearNotice): string[] {
  const out: string[] = []
  if (n.number) out.push(`n|${flatNo(n.number)}|${n.year}|${flat(n.title).slice(0, 60)}`)
  if (n.ymd || !n.number) out.push(`t|${flat(n.title).slice(0, 80)}|${n.ymd || n.month || ''}`)
  return out
}

export interface SeenBefore {
  keys: string[]
  /** 이미 있는 되풀이 업무 */
  repeats: { key: string; title: string }[]
  /** 이미 있는 업무의 원본 파일 이름 */
  files: string[]
}

/** 새로 넣을 것과 이미 넣은 것을 가른다 */
export function splitSeen(list: YearNotice[], seen: SeenBefore): { fresh: YearNotice[]; old: YearNotice[] } {
  const keys = new Set(seen.keys)
  const files = new Set(seen.files)
  const repeats = new Set(seen.repeats.map((r) => r.key).filter(Boolean))
  const isOld = (n: YearNotice): boolean => noticeKeys(n).some((k) => keys.has(k)) || n.files.some((f) => files.has(f.name) && !!parseNoticeName(f.name)) || repeats.has(plainKey(n.title))
  return { fresh: list.filter((n) => !isOld(n)), old: list.filter(isOld) }
}

/* ---------- 한 해 계획 ---------- */

export interface PlanRepeat {
  id: string
  on: boolean
  repeat: Repeat
  /** 시기를 공문 날짜로 정했나 — 날짜를 몰라 월말로 둔 것이면 false */
  sure: boolean
  notices: YearNotice[]
  /** 공문마다 어느 달을 켰나 (공문 id → 달) */
  at: Record<string, number>
  /** 사람이 켠 달 — 공문을 빼도 남긴다 */
  hand: number[]
}
export interface PlanOne {
  id: string
  on: boolean
  title: string
  month: number
  notices: YearNotice[]
}
export interface YearPlan {
  repeats: PlanRepeat[]
  ones: PlanOne[]
  /** 날짜를 모르는 공문 — 달을 정해 주기 전에는 들어가지 않는다 */
  unknown: PlanOne[]
}

/** 몇 달에 나와야 되풀이로 보나 */
export const REPEAT_MONTHS = 3

/** 한 번 할 때의 차례 — 제목을 보고 고르는 기본 틀. 확인 화면에서 고친다 */
export function innerSteps(title: string): string[] {
  if (/봉사비|수당|강사비|강사료|인건비|급여|임금|지급/.test(title)) return ['활동 · 근무 기록 확인', '지급 내역 정리', '지출 품의 · 내부결재', '지급 확인 · 증빙 보관']
  if (/점검|검사/.test(title)) return ['점검표 준비', '점검하기', '고칠 것 처리', '점검 결과 결재 · 보관']
  if (/협의회|위원회|회의/.test(title)) return ['안건 · 일정 정하기', '회의 열기', '회의록 작성 · 결재']
  if (/교육|훈련|연수/.test(title)) return ['계획 · 자료 준비', '실시', '참여 기록 · 결과 결재']
  return ['자료 모으기', '문서 작성 · 내부결재', '제출 · 보관']
}

const middle = (list: number[]): number => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)]

/** 공문들로 되풀이 업무 하나를 */
export function makeRepeat(id: string, notices: YearNotice[], title = ''): PlanRepeat {
  const named = notices.map((n) => ({ n, t: titleMonth(n.title) }))
  const withTitle = named.filter((x) => x.t.month && x.n.month)
  // "3월분" 을 그달에 하나 다음 달에 하나
  const gap = (x: (typeof named)[number]): number => (x.n.month - x.t.month + 12) % 12
  const late = withTitle.filter((x) => gap(x) === 1).length
  const lag = withTitle.length && late * 2 > withTitle.length ? 1 : 0
  const byTitle = withTitle.length * 10 >= notices.length * 6 && withTitle.every((x) => gap(x) <= 1)
  // 날짜가 달을 걸친 것(6월분을 7월 1일에)은 제목의 달로 되돌린다
  const monthOf = (x: (typeof named)[number]): number => (byTitle && x.t.month ? ((x.t.month - 1 + lag) % 12) + 1 : x.n.month)
  const fixed = schoolMonths(named.map(monthOf))
  const days = notices.filter((n) => n.ymd).map((n) => Number(n.ymd.slice(8, 10)))
  const count = { 초: days.filter((d) => d <= 10), 중: days.filter((d) => d > 10 && d <= 20), 말: days.filter((d) => d > 20) }
  const when = days.length ? (['말', '초', '중'] as const).reduce((a, b) => (count[b].length > count[a].length ? b : a)) : '말'
  const latest = [...notices].sort((a, b) => b.ymd.localeCompare(a.ymd))[0]
  const name = title || plainTitle(latest.title) || latest.title
  return {
    id,
    on: true,
    sure: days.length > 0,
    notices,
    at: Object.fromEntries(named.map((x) => [x.n.id, monthOf(x)])),
    hand: [],
    repeat: { key: plainKey(name), title: name, when, day: when === '말' ? 0 : middle(count[when]), months: fixed, lag, share: named.some((x) => x.t.share), steps: innerSteps(name) }
  }
}

const isSingle = (n: YearNotice[], month: number): Omit<PlanOne, 'id'> => {
  const latest = [...n].sort((a, b) => b.ymd.localeCompare(a.ymd) || b.year - a.year)[0]
  return { on: true, title: latest.title, month, notices: [latest, ...n.filter((x) => x !== latest)] }
}

/** 공문들을 달과 되풀이로 나눈다 */
export function makePlan(list: YearNotice[]): YearPlan {
  const plan: YearPlan = { repeats: [], ones: [], unknown: [] }
  const byKey = new Map<string, YearNotice[]>()
  for (const n of list) {
    if (!n.month) {
      plan.unknown.push({ id: n.id, ...isSingle([n], 0) })
      continue
    }
    const k = plainKey(n.title)
    byKey.set(k, [...(byKey.get(k) ?? []), n])
  }
  for (const [k, same] of byKey) {
    if (k.replace(/[^가-힣A-Za-z]/g, '').length >= 4 && new Set(same.map((n) => n.month)).size >= REPEAT_MONTHS) plan.repeats.push(makeRepeat(`r${same[0].id}`, same))
    else plan.ones.push(...singles(same))
  }
  return sortPlan(plan)
}

/** 같은 일을 해마다 같은 달에 한 것은 한 줄로 (연도만 다른 제목) */
function singles(same: YearNotice[]): PlanOne[] {
  const out: PlanOne[] = []
  for (const n of same) {
    const twin = out.find((o) => o.month === n.month && o.notices.every((x) => x.year && n.year && x.year !== n.year))
    if (twin) Object.assign(twin, isSingle([...twin.notices, n], n.month))
    else out.push({ id: n.id, ...isSingle([n], n.month) })
  }
  return out
}

const dayOf = (o: PlanOne): string => o.notices[0]?.ymd.slice(8) || '99'
function sortPlan(p: YearPlan): YearPlan {
  return { ...p, ones: [...p.ones].sort((a, b) => monthOrder(a.month) - monthOrder(b.month) || dayOf(a).localeCompare(dayOf(b)) || a.title.localeCompare(b.title, 'ko')) }
}

/** 되풀이를 풀어 낱낱의 업무로 */
export function breakRepeat(p: YearPlan, id: string): YearPlan {
  const r = p.repeats.find((x) => x.id === id)
  if (!r) return p
  return sortPlan({ ...p, repeats: p.repeats.filter((x) => x !== r), ones: [...p.ones, ...singles(r.notices)] })
}

/** 고른 업무를 되풀이 하나로 */
export function joinOnes(p: YearPlan, ids: string[]): YearPlan {
  const got = p.ones.filter((o) => ids.includes(o.id))
  if (got.length < 2) return p
  const made = makeRepeat(`r${got[0].id}-${p.repeats.length}`, got.flatMap((o) => o.notices.map((n) => ({ ...n, month: o.month }))))
  return { ...p, repeats: [made, ...p.repeats], ones: p.ones.filter((o) => !got.includes(o)) }
}

/** 하는 달을 사람이 켜고 끈다. 적어도 한 달은 남긴다 */
export function toggleMonth(r: PlanRepeat, m: number): PlanRepeat {
  const on = !r.repeat.months.includes(m)
  const months = on ? schoolMonths([...r.repeat.months, m]) : r.repeat.months.filter((x) => x !== m)
  return months.length ? { ...r, hand: on ? [...r.hand, m] : r.hand.filter((x) => x !== m), repeat: { ...r.repeat, months } } : r
}

/** 되풀이에서 공문 하나만 빼기 — 그 달의 다른 공문이 없으면 달도 함께 (낱낱의 업무로 가므로 두 번 들어가지 않게) */
export function dropFromRepeat(p: YearPlan, id: string, noticeId: string): YearPlan {
  const r = p.repeats.find((x) => x.id === id)
  const n = r?.notices.find((x) => x.id === noticeId)
  if (!r || !n || r.notices.length < 2) return p
  const notices = r.notices.filter((y) => y !== n)
  const gone = r.at[n.id]
  const left = notices.some((y) => r.at[y.id] === gone) || r.hand.includes(gone) ? r.repeat.months : r.repeat.months.filter((m) => m !== gone)
  return sortPlan({ ...p, repeats: p.repeats.map((x) => (x === r ? { ...r, notices, repeat: { ...r.repeat, months: left.length ? left : r.repeat.months } } : x)), ones: [...p.ones, ...singles([n])] })
}

/** 날짜를 모르던 것 · 달을 잘못 짚은 것의 달을 정한다 */
export function setMonth(p: YearPlan, id: string, month: number): YearPlan {
  const u = p.unknown.find((x) => x.id === id)
  if (u) return sortPlan({ ...p, unknown: p.unknown.filter((x) => x !== u), ones: [...p.ones, { ...u, month }] })
  return sortPlan({ ...p, ones: p.ones.map((o) => (o.id === id ? { ...o, month } : o)) })
}

/* ---------- 업무로 ---------- */

/** 저장할 업무 — 되풀이의 달마다 단계는 메인이 학년도와 공휴일을 보고 만든다 */
export interface YearTask {
  task: TaskInput
  notices: YearNotice[]
}

const dayText = (n: YearNotice): string => n.ymd || (n.year && n.month ? `${n.year}학년도 ${n.month}월` : '날짜 모름')
const sourceLine = (n: YearNotice): string => `· ${dayText(n)} ${n.title}${n.number ? ` (${n.number})` : ''}`

export function planTasks(p: YearPlan, year: number): YearTask[] {
  const base = (title: string, notices: YearNotice[]): TaskInput => ({
    title,
    task_date_display: '',
    task_date_raw: notices.find((n) => n.ymd) ? `지난 공문 ${notices.find((n) => n.ymd)!.ymd}` : '',
    task_type: NOTICE,
    workflow: '',
    draft_full: '',
    key_points: `지난 공문\n${notices.slice(0, 15).map(sourceLine).join('\n')}${notices.length > 15 ? `\n· 그 밖에 ${notices.length - 15}건` : ''}`,
    filename: notices[0].files[0]?.name ?? '',
    is_completed: 0,
    document_id: 0,
    school_year: year,
    import_keys: [...new Set(notices.flatMap(noticeKeys))]
  })
  return [
    ...p.repeats
      .filter((r) => r.on && r.repeat.title.trim() && r.repeat.months.length)
      .map((r) => {
        const repeat = { ...r.repeat, title: r.repeat.title.trim(), months: schoolMonths(r.repeat.months) }
        return { notices: r.notices, task: { ...base(repeat.title, r.notices), task_date_display: repeatWhen(repeat), repeat } }
      }),
    ...p.ones
      .filter((o) => o.on && o.title.trim() && o.month)
      .map((o) => {
        const n = o.notices[0]
        const src = n.year || Number(/(20\d{2})\s*학년도/.exec(o.title)?.[1] ?? 0)
        const day = n.ymd && monthIn(n.ymd) === o.month ? Number(n.ymd.slice(8)) : 0
        return {
          notices: o.notices,
          task: { ...base(shiftTitleYear(o.title.trim(), src ? year - src : 0), o.notices), task_date_display: day ? `${o.month}월 ${Math.ceil(day / 7)}주` : `${o.month}월` }
        }
      })
  ]
}

/** 어느 학년도 흐름으로 만들지의 첫 값 — 1 · 2월에는 곧 시작할 학년도 */
export const planYear = (today: string): number => Number(today.slice(0, 4))

/** 화면에 보일 한 줄 요약 */
export const planSummary = (p: YearPlan): string =>
  [`되풀이 업무 ${p.repeats.length}개`, `달마다의 업무 ${p.ones.length}개`, p.unknown.length ? `날짜를 모르는 공문 ${p.unknown.length}건` : ''].filter(Boolean).join(' · ')

