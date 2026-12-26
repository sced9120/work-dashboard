import { extractRef } from './gianmun'
import { parseNoticeName } from './notice'
import type { DocKind, DraftStep, TaskDraft } from './types'
import { schoolYearOf } from './types'
import { cleanLine, isYmd, likeness, splitSteps, type StepInput } from './work'

/**
 * 공문 · 기안문에서 업무의 뼈대(제목 · 문서번호 · 마감 · 날짜 · 붙임 · 단계)를 뽑는다 (3.9.7~).
 *
 *  · [빠른 정리] 는 이것만으로 한다 — 아무것도 밖으로 보내지 않는다
 *  · AI 가 적어 준 날짜는 여기서 문서와 맞춰 본다. 문서에 없는 날짜는 버린다
 *
 * 날짜는 지어내지 않는다. 연도가 안 적힌 날짜("3. 12.(금)까지")만 요일 · 시행일 · 학년도로 연도를 정하고,
 * 기댈 것이 오늘 날짜뿐이면 확인하라는 말(check)을 붙인다.
 */

export const GUIDE: DocKind = '길라잡이/매뉴얼'
export const NOTICE: DocKind = '개별 공문'
export const DRAFT: DocKind = '기안문/계획서'

export const KINDS: { id: DocKind; label: string; hint: string }[] = [
  { id: NOTICE, label: '받은 공문', hint: '공문 한 건을 업무 하나로 만듭니다. 붙임도 그 업무에 들어갑니다.' },
  { id: DRAFT, label: '내가 쓴 기안문 · 계획서', hint: '계획에 적힌 추진 일정을 단계로 옮겨 업무 하나를 만듭니다.' },
  { id: GUIDE, label: '길라잡이 · 매뉴얼', hint: '문서 안의 여러 업무를 모두 뽑아 목록으로 보여 줍니다. AI 가 필요합니다.' }
]

/* ---------- 날짜 ---------- */

export interface FoundDate {
  /** 그날. 기간이면 끝나는 날 */
  ymd: string
  /** 기간이면 시작하는 날 */
  start: string
  /** 날짜가 적힌 문서의 문장 */
  source: string
  /** 날짜 글자를 뺀 나머지 — 무엇을 하는 날인지 */
  what: string
  /** ~까지 · 제출기한 처럼 끝내야 하는 날 */
  deadline: boolean
  /** 교육지원청 · 교육청이 할 일로 적힌 줄 */
  other: boolean
  /** 사람이 한 번 더 봐야 할 까닭 ('' 이면 없음) */
  check: string
}

export interface DateContext {
  /** 문서의 시행일 (모르면 '') */
  base: string
  /** 시행일은 없지만 문서에 연도까지 적힌 날짜 — 같은 학년도로 본다 (모르면 '') */
  near?: string
  /** 제목에 적힌 학년도 (모르면 0) */
  year: number
  today: string
}

const pad = (n: number): string => String(n).padStart(2, '0')
const ymdOf = (y: number, m: number, d: number): string => {
  const s = `${y}-${pad(m)}-${pad(d)}`
  return isYmd(s) ? s : ''
}
const dayGap = (a: string, b: string): number => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000)
const WEEK = '일월화수목금토'
const weekdayOf = (ymd: string): string => WEEK[new Date(`${ymd}T00:00:00Z`).getUTCDay()]

const lines = (text: string): string[] => String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u00a0\u3000]/g, ' ').split('\n')

const YMD = String.raw`(20\d{2})\s*(?:[.\-/]|년)\s*(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})(?!\d)\s*(?:일(?![가-힣])|일(?=까지|부터|자)|\.)?`
const YY = String.raw`['’‘]?\s?([2-3]\d)\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})(?![\d:])\s*\.?`
const KMD = String.raw`(\d{1,2})\s*월\s*(\d{1,2})\s*일`
const MD = String.raw`(\d{1,2})\s*([./])\s*(\d{1,2})(?![\d:%])\s*(\.?)`
const TOKEN = new RegExp(String.raw`(?<![\d.\-/:])(?:${YMD}|${YY}|${KMD}|${MD})`, 'g')
const AFTER = /^\s*(?:[(（]\s*([월화수목금토일])\s*(?:요일)?\s*(?:[,)）]))?\s*(?:(?:오전|오후|낮)?\s*\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분)?)(?:\s*[~∼〜～\-–]\s*\d{1,2}\s*:\s*\d{2})?\s*[)）]?)?/
const UNTIL = /^[\s)）]*(?:(?:이?전|업무\s*종료\s*시?|일과\s*(?:시간|종료))\s*)?(?:까지|限|한(?=[\s,)）]|$)|마감|내로)/
const LABEL = /(?:제출|신청|접수|회신|보고|등록|응모|납부|추천|입력|모집)\s*(?:기한|기일|기간|마감\s*일?|일자?(?=\s*[:：]))|마감\s*(?:일시?|기한)?\s*[:：]|기\s*한\s*[:：(]/
/** 근거 법령 · 지난 공문 · 결재 칸의 날짜 — 할 일의 날짜가 아니다 */
const REF_LINE = /^\s*(?:\d{1,2}\s*[.)]|[가-하]\s*[.)])?\s*(?:관\s*련(?!\s*(?:서류|자료|업무|부서|교사))|근\s*거)\s*[:：]|^\s*(?:시\s*행|접\s*수|결\s*재\s*일|기\s*안\s*일|시행\s*일자?|생\s*산\s*일)\s*[:：]?\s*(?:$|[가-힣\d(])/
const REF_AFTER = /^\s*[.)）]*\s*(?:개\s*정|제\s*정|공\s*포|고\s*시|시\s*행\s*[)）]|기준|현재|자\s*(?:공문|보도))/
const OTHER = /^[\s|\-·○◦●▪■□•*ㅇ]*(?:\d{1,2}[.)]\s*|[가-하][.)]\s*)?(?:시\s*[·ㆍ]\s*도\s*|각\s*)?(?:교육지원청|지원청|교육청|직속\s*기관)\s*(?:[:：|]|\s(?!\s*(?:로|으로|에|제출|보고)))/

interface Token {
  from: number
  to: number
  y: number
  m: number
  d: number
  week: string
  until: boolean
}

/** 한 줄에서 날짜 글자를 찾는다. 연도 없는 "3. 12." 는 날짜라는 표시(요일 · 까지 · 끝의 점 …)가 있을 때만 */
function tokens(line: string): Token[] {
  const out: Token[] = []
  // 줄 머리의 "1. 3. 12.까지" 에서 1. 은 번호다
  const numbered = /^\s*\d{1,2}\.\s+(?=\d{1,2}\s*\.\s*\d{1,2}\s*[.(（])/.exec(line)
  const skip = numbered && !/^\s*\d{1,2}\.\s*\d{1,2}\s*\.\s*[(（~]/.test(line) ? numbered[0].length : 0
  TOKEN.lastIndex = skip
  let hit: RegExpExecArray | null
  while ((hit = TOKEN.exec(line))) {
    const g = hit
    let t = { y: 0, m: 0, d: 0 }
    if (g[1]) t = { y: Number(g[1]), m: Number(g[2]), d: Number(g[3]) }
    else if (g[4]) t = { y: 2000 + Number(g[4]), m: Number(g[5]), d: Number(g[6]) }
    else if (g[7]) t = { y: 0, m: Number(g[7]), d: Number(g[8]) }
    else t = { y: 0, m: Number(g[9]), d: Number(g[11]) }
    let to = g.index + g[0].length
    if (!ymdOf(t.y || 2028, t.m, t.d)) {
      TOKEN.lastIndex = g.index + 1 + (/^\d+/.exec(line.slice(g.index))?.[0].length ?? 0)
      continue
    }
    const after = AFTER.exec(line.slice(to))!
    const until = UNTIL.test(line.slice(to + after[0].length))
    if (g[9]) {
      const next = line.slice(to)
      const prev = out[out.length - 1]
      const ranged = /^\s*[~∼〜～]/.test(next) || (!!prev && /^\s*[~∼〜～\-–]\s*$/.test(line.slice(prev.to, g.index)))
      const dotted = g[10] === '.' && g[12] === '.' && !/^\s*(?:\d|[가-하]\s*\.)/.test(next)
      if (!after[1] && !until && !ranged && !dotted) continue
      if (g[10] === '/' && /^\s*(?:이상|이하|학기|수준|명|배)/.test(next)) continue
    }
    to += after[0].length
    out.push({ from: g.index, to, ...t, week: after[1] ?? '', until })
    // "3. 2.(화) ~ 5.(금)" · "3월 2일 ~ 5일" — 날만 적은 기간의 끝
    const tail = /^\s*[~∼〜～]\s*(\d{1,2})\s*(?:일|\.)(?!\s*\d)/.exec(line.slice(to))
    if (tail && ymdOf(t.y || 2028, t.m, Number(tail[1])) && Number(tail[1]) >= t.d) {
      const at = to
      to += tail[0].length
      const a2 = AFTER.exec(line.slice(to))!
      to += a2[0].length
      out.push({ from: at + tail[0].indexOf(tail[1]), to, y: t.y, m: t.m, d: Number(tail[1]), week: a2[1] ?? '', until: UNTIL.test(line.slice(to)) })
    }
    TOKEN.lastIndex = to
  }
  return out
}

/** 연도가 안 적힌 날짜의 연도를 정한다 */
function withYear(t: Token, deadline: boolean, c: DateContext): { ymd: string; check: string } {
  const thisSy = schoolYearOf(c.today)
  const oldYear = !c.base && c.year > 0 && c.year !== thisSy && c.year !== thisSy + 1
  const base = c.base || (oldYear ? `${c.year}-03-01` : c.today)
  const y0 = Number((c.base || c.near || base).slice(0, 4))
  const cands = [y0 - 1, y0, y0 + 1].map((y) => ymdOf(y, t.m, t.d)).filter(Boolean)
  if (!cands.length) return { ymd: '', check: '' }
  let pick: string
  const same = !c.base && c.near ? schoolYearOf(c.near) : 0
  if (same) pick = [same, same + 1].map((y) => ymdOf(y, t.m, t.d)).find((x) => x && schoolYearOf(x) === same) ?? ''
  else if (deadline) pick = cands.find((x) => x >= base) ?? cands[cands.length - 1]
  else {
    const sy = schoolYearOf(base)
    pick = cands.find((x) => schoolYearOf(x) === sy) ?? cands[cands.length - 1]
    // 반년도 더 지난 날이거나, 다음 학년도 일로 적힌 문서면 다음에 돌아오는 날
    if (pick < base && (dayGap(base, pick) > 180 || c.year > sy)) pick = cands.find((x) => x >= base) ?? pick
  }
  if (!pick) return { ymd: '', check: '' }
  if (t.week && weekdayOf(pick) !== t.week) {
    const fit = cands.filter((x) => weekdayOf(x) === t.week)
    if (fit.length === 1) return { ymd: fit[0], check: '' }
    return { ymd: pick, check: `문서에는 ${t.week}요일이라고 적혀 있습니다` }
  }
  if (t.week || c.base || same || oldYear) return { ymd: pick, check: '' }
  return { ymd: pick, check: `연도가 적혀 있지 않아 ${pick.slice(0, 4)}년으로 보았습니다` }
}

/** 표의 세로줄 · 줄 머리 기호를 걷어낸 글 */
const tidy = (s: string): string => cleanLine(s.replace(/[|│]/g, ' ').replace(/^\s*(?:=+|[-·○◦●▪■□•*ㅇ※]+)\s*/, ''))
const unnumber = (s: string): string => s.replace(/^\s*(?:(?:\d{1,2}|[가-하])\s*[.)]|[①-⑳]|[-·○◦●▪■□•*ㅇ※])\s*/, '')

/** 날짜 글자를 뺀 나머지를 할 일 이름으로 */
function whatOf(piece: string, ts: Token[]): string {
  // 표의 한 줄이면 날짜 없는 첫 칸이 할 일이다
  const cells = piece.split(/[|│]/).map(cleanLine).filter(Boolean)
  const cell = cells.length > 1 ? cells.find((x) => /[가-힣A-Za-z]{2}/.test(x) && !tokens(x).length) : ''
  if (cell && !/^(?:교육지원청|교육청)/.test(cell)) return cell.slice(0, 44)
  let s = ''
  let at = 0
  for (const t of ts) {
    s += piece.slice(at, t.from) + ' '
    at = t.to
  }
  s += piece.slice(at)
  s = s
    .replace(/[|│]/g, ' ')
    .replace(/(^|\s)(?:까지|부터|마감|限|한)(?=\s|[,.)]|$|[가-힣])/g, ' ')
    .replace(/[~∼〜～]/g, ' ')
    .replace(/[(（[]\s*[)）\]]/g, ' ')
  s = unnumber(tidy(s))
    .replace(/\s*(?:하여|하시어|해)?\s*(?:주시기|주기)\s*바랍니다\.?$/, '')
    .replace(/\s*(?:하시기|하기)\s*바랍니다\.?$/, '')
    .replace(/^[\s:：,.\-–)）]+|[\s:：,.\-–(（]+$/g, '')
    .replace(/\s*[:：]\s*$/, '')
    .replace(/([가-힣]{2,})(?:은|는|을|를)$/, '$1')
  s = cleanLine(s)
  if (s.length <= 44) return s
  const cut = s.slice(0, 44)
  return `${cut.slice(0, Math.max(20, cut.lastIndexOf(' ')))}…`
}

export function dateContext(text: string, today: string, title = ''): DateContext {
  const all = lines(text)
  const full = (l: string): string => {
    const t = tokens(l).find((x) => x.y)
    return t ? ymdOf(t.y, t.m, t.d) : ''
  }
  const first = (re: RegExp): string => {
    for (const l of all) if (re.test(l)) {
      const d = full(l)
      if (d) return d
    }
    return ''
  }
  const base =
    first(/^\s*(?:시\s*행|시행\s*일자?)(?![가-힣])/) ||
    first(/(?:^|\s)(?:기안|접수|작성|발송|생산)\s*(?:일자|일)?\s*[:：(]/) ||
    first(/^\s*(?:1\s*[.)])?\s*관\s*련\s*[:：]/)
  const near = base ? '' : first(/^(?!.*(?:개정|제정|공포|고시|법률|시행령)).*20\d{2}/)
  const name = title || extractRef(text).title
  return { base, near, year: Number(/(20\d{2})\s*학년도/.exec(name)?.[1] ?? 0), today }
}

/** 문서에 적힌 날짜를 모두 찾는다 (근거 법령 · 지난 공문 · 시행일은 뺀다) */
export function findDates(text: string, c: DateContext): FoundDate[] {
  const out: FoundDate[] = []
  const all = lines(text)
  all.forEach((raw, i) => {
    if (REF_LINE.test(raw) || !/\d/.test(raw) || /^=== .* ===$/.test(raw.trim())) return
    // 한 줄에 문장이 여럿이면 나눠 본다
    for (const piece of raw.split(/(?<=[가-힣]{2}[다요함임음됨](?:\.|;))\s+/)) {
      const ts = tokens(piece)
      if (!ts.length) continue
      // 앞줄에 이름표가 있고 이 줄에는 날짜만 있는 표
      const bare = tidy(whatOf(piece, ts)).replace(/[^가-힣A-Za-z]/g, '').length < 2
      const above = bare ? (all.slice(Math.max(0, i - 3), i).reverse().find((l) => l.trim() && !tokens(l).length) ?? '') : ''
      const head = above.length <= 60 ? tidy(above) : ''
      for (let k = 0; k < ts.length; k++) {
        let t = ts[k]
        const before = piece.slice(k ? ts[k - 1].to : 0, t.from)
        // "정책과-123(2026. 1. 2.)" 은 다른 공문, "(2016. 12. 20. 개정)" 은 법령
        if (/[가-힣]\s*-\s*\d+\s*[(（,]\s*$/.test(before) || REF_AFTER.test(piece.slice(t.to))) continue
        let start = ''
        const next = ts[k + 1]
        const ranged = next && /^\s*(?:부터)?\s*[~∼〜～\-–]\s*$|^\s*부터\s*$/.test(piece.slice(t.to, next.from))
        const from = k
        if (ranged) k++
        const last = ts[k]
        const deadline = last.until || LABEL.test(`${head} ${piece.slice(0, t.from)}`)
        const one = t.y ? { ymd: ymdOf(t.y, t.m, t.d), check: '' } : withYear(t, deadline && !ranged, c)
        let end = one
        if (ranged) {
          start = one.ymd
          const y = Number(start.slice(0, 4))
          end = last.y
            ? { ymd: ymdOf(last.y, last.m, last.d), check: '' }
            : { ymd: [ymdOf(y, last.m, last.d), ymdOf(y + 1, last.m, last.d)].find((x) => x >= start) ?? '', check: one.check }
          t = last
        }
        if (!end.ymd) continue
        const odd = t.y && t.week && weekdayOf(end.ymd) !== t.week ? `문서에는 ${t.week}요일이라고 적혀 있습니다` : ''
        // 날짜마다 앞 날짜 뒤부터 다음 날짜 앞까지가 제 몫이다
        const own = ts.length === k - from + 1 ? piece : piece.slice(from ? ts[from - 1].to : 0, ts[k + 1]?.from ?? piece.length)
        const shift = piece.indexOf(own)
        const mine = ts.slice(from, k + 1).map((x) => ({ ...x, from: x.from - shift, to: x.to - shift }))
        const what = whatOf(own, mine) || whatOf(piece, ts)
        const line = tidy(piece)
        const source = (head && bare ? `${head} ${line}` : line).slice(0, 200)
        out.push({ ymd: end.ymd, start, source, what: bare ? cleanLine(`${unnumber(head)} ${what}`).slice(0, 44) : what, deadline, other: OTHER.test(piece), check: odd || end.check })
      }
    }
  })
  return out
}

/* ---------- 문서 종류 ---------- */

/** 받은 공문인지, 우리 학교가 쓴 기안문 · 계획서인지, 업무가 여럿 든 길라잡이인지 */
export function detectKind(filename: string, text: string, school = ''): { kind: DocKind; why: string } {
  const stem = filename.replace(/\.[^.]+$/, '')
  const notice = parseNoticeName(filename)
  const head = text.slice(0, 6000)
  const flat = head.replace(/[ \t]+/g, ' ')
  if (/수\s*신\s*(?:자|처)?\s*[:：]?\s*내\s*부\s*결\s*재/.test(flat)) return { kind: DRAFT, why: '수신이 내부결재' }
  const from = extractRef(head)
  const mine = !!school && cleanLine(from.org).replace(/\s/g, '').includes(school.replace(/\s/g, ''))
  const official = /^\s*수\s*신/m.test(head) && /^\s*제\s*목/m.test(head)
  if (official) return mine ? { kind: DRAFT, why: '우리 학교가 보내는 공문' } : { kind: NOTICE, why: '수신 · 제목이 있는 공문' }
  // "(학교-123 (본문) ○○교육지원청)" 은 받은 것, 뒤에 보낸 곳이 없으면 우리 학교가 쓴 것일 때가 많다
  if (notice) {
    const sender = /^\([^()]*\((?:본문|첨부)\)\s*([^)]+)\)/.exec(filename.trim())?.[1]?.trim()
    if (sender) return { kind: NOTICE, why: '파일 이름에 보낸 곳이 있음' }
    if (!/귀\s*(?:교|기관)|바랍니다/.test(flat) && /하고자\s*합니다|계획\s*\(안\)|추진\s*일정/.test(flat)) return { kind: DRAFT, why: '계획을 적은 문서' }
    return { kind: NOTICE, why: '나이스 공문 이름' }
  }
  if (/길라잡이|매뉴얼|편람|업무\s*(?:안내서|처리\s*지침)|인수\s*인계/.test(stem)) return { kind: GUIDE, why: '파일 이름' }
  if (/귀\s*(?:교|기관)|(?:제출|협조|안내|회신|신청|참여|참석)하여\s*주시기\s*바랍니다/.test(flat) && text.length < 30000) return { kind: NOTICE, why: '요청하는 글' }
  if (/계획서?|기안|품의|\(안\)|추진안|운영안/.test(stem) || /하고자\s*합니다|추진\s*일정|세부\s*일정/.test(flat)) return text.length > 60000 ? { kind: GUIDE, why: '아주 긴 문서' } : { kind: DRAFT, why: '계획을 적은 문서' }
  if (text.length > 30000) return { kind: GUIDE, why: '긴 문서' }
  return { kind: NOTICE, why: '' }
}

/* ---------- 제목 · 붙임 ---------- */

export function titleOf(filename: string, text: string): string {
  const t = extractRef(text).title
  if (t) return t.replace(/\s*(?:끝\.)?$/, '')
  const n = parseNoticeName(filename)
  if (n) return n.title
  const stem = filename.replace(/\.[^.]+$/, '').trim()
  const top = lines(text).map(tidy).filter(Boolean).slice(0, 6)
  const line = top.find((l) => l.length >= 6 && l.length <= 50 && /(?:계획|운영|안내|보고|신청|실시|개최)\s*(?:서|\(안\))?$/.test(l) && !tokens(l).length)
  return line ? unnumber(line) : stem
}

/** 문서번호 — 시행 줄에 적힌 것이나 나이스 파일 이름의 번호. '관련' 줄의 번호는 다른 공문의 것이다 */
export function docNoOf(filename: string, text: string): string {
  const own = lines(text).filter((l) => !/관\s*련\s*[:：]/.test(l)).join('\n')
  return extractRef(own).docNo || parseNoticeName(filename)?.number || ''
}

/** "붙임  1. 계획서 1부.  2. 신청서 1부.  끝." 의 이름들과 함께 올린 첨부 */
export function attachmentsOf(text: string): string[] {
  const all = lines(text)
  const out: string[] = []
  const add = (raw: string): void => {
    const s = cleanLine(raw)
      .replace(/^(?:붙\s*임|별\s*첨)\s*\d*\s*[.:：)]?\s*/, '')
      .replace(/^\d{1,2}\s*[.)]\s*/, '')
      .replace(/\s*끝\s*\.?\s*$/, '')
      .replace(/\s*(?:각\s*)?\d+\s*(?:부|매|식|개)\s*\.?\s*$/, '')
      .replace(/\.$/, '')
      .trim()
    if (s.length >= 2 && s.length <= 80 && !out.some((x) => x.replace(/\s/g, '').includes(s.replace(/\s/g, '')))) out.push(s)
  }
  for (let i = 0; i < all.length; i++) {
    const file = /^=== 첨부: (.+) ===$/.exec(all[i].trim())
    if (file) add(file[1])
    const m = /^\s*붙\s*임\s*(?=[:：\d]|\s\S)[:：]?\s*(.+)$/.exec(all[i])
    if (!m || /^\s*(?:참고|참조|과\s*같이|의)/.test(m[1])) continue
    let block = m[1]
    while (!/끝\s*\.?\s*$/.test(block) && /^\s*\d{1,2}\s*[.)]\s*\S/.test(all[i + 1] ?? '') && !tokens(all[i + 1]).length) block += `\n${all[++i]}`
    if (!/\d\s*(?:부|매|식)|끝\s*\.?\s*$/.test(block)) continue
    for (const p of block.split(/\n|\s+(?=\d{1,2}\s*[.)]\s+\S)/)) add(p)
  }
  return out.slice(0, 20)
}

/* ---------- 단계 ---------- */

/** 확인 화면의 한 줄 */
export const draftStep = (s: StepInput, more: Partial<DraftStep> = {}): DraftStep => ({
  title: cleanLine(s.title),
  due_date: isYmd(s.due_date) ? s.due_date : '',
  source: s.source ?? '',
  form_note: s.form_note ?? '',
  ref_date: s.ref_date ?? '',
  origin: s.origin ?? '직접',
  on: true,
  check: '',
  ...more
})

const SUBMIT = /제출|회신|보고|신청|응모|등록/

/** 마감 날짜가 어느 단계에도 없으면 '제출' 단계에 적고, 그런 단계가 없으면 한 줄 더한다 (화면에 그대로 보인다) */
export function placeDue(steps: DraftStep[], due: string, source: string, check = ''): DraftStep[] {
  if (!due || steps.some((s) => s.on && s.due_date === due)) return steps
  let at = -1
  steps.forEach((s, i) => {
    if (s.on && !s.due_date && SUBMIT.test(s.title)) at = i
  })
  if (at >= 0) return steps.map((s, i) => (i === at ? { ...s, due_date: due, source: source || s.source, check } : s))
  return [...steps, draftStep({ title: '제출 · 마감', due_date: due, source, origin: '문서' }, { check })]
}

/** 기본 틀(또는 작년 단계)에 문서에서 찾은 날짜 줄을 끼운다 */
export function mixSteps(base: StepInput[], dated: DraftStep[], due: string, dueSource: string, dueCheck = ''): DraftStep[] {
  const list = placeDue(base.map((s) => draftStep(s)), base.length ? due : '', dueSource, dueCheck)
  // 마감 날의 줄은 제출 단계가 대신한다 (표에 한 번 더 적힌 마감까지 줄이 되지 않게)
  const rest = dated.filter((d) => !(base.length && due && d.due_date === due))
  const at = list.findIndex((s) => !!due && s.due_date === due)
  if (at < 0) return placeDue([...list, ...rest], due, dueSource, dueCheck)
  return [...list.slice(0, at), ...rest.filter((d) => d.due_date <= due), list[at], ...rest.filter((d) => d.due_date > due), ...list.slice(at + 1)]
}

/** 제목 · 내용으로 어울리는 기본 틀 (shared/work.ts STEP_TEMPLATES 의 id) */
export function guessTemplate(kind: DocKind, title: string): string {
  if (/위원회|협의회|심의회/.test(title)) return 'committee'
  if (kind === DRAFT) return /대회|축제|캠프|행사|체험|연수|발표회|체육/.test(title) ? 'event' : 'year'
  return 'submit'
}

export interface QuickFacts {
  title: string
  docNo: string
  /** 문서의 시행일 */
  docDate: string
  due: string
  dueSource: string
  dueCheck: string
  attachments: string[]
  /** 날짜가 적힌 줄을 단계로 */
  dated: DraftStep[]
}

/** 마감 — 우리 학교 몫의 '까지' 가운데 제출 · 신청하라는 것, 여럿이면 맨 마지막 */
function pickDue(found: FoundDate[]): FoundDate | null {
  const ends = found.filter((f) => f.deadline)
  const ours = ends.filter((f) => !f.other)
  const pool = ours.length ? ours : ends
  const submit = pool.filter((f) => SUBMIT.test(f.source))
  return [...(submit.length ? submit : pool)].sort((a, b) => b.ymd.localeCompare(a.ymd))[0] ?? null
}

export interface DueChoices {
  /** 우리 학교가 지킬 기한들 — 이른 것부터 */
  dues: { ymd: string; what: string; source: string; check: string }[]
  /** 날짜가 아니라 말로 적은 기한. ymd 는 셈할 수 있을 때만 */
  loose: { source: string; what: string; ymd: string }[]
}

const lastDay = (y: number, m: number): string => ymdOf(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate())
const plusDays = (ymd: string, n: number): string => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const LOOSE = /(?:(?:\d{1,2}\s*월|이번\s*달|금월|당월|이달|매월|매달|매\s*학기|학기|학년)\s*(?:말일?|초순?|중순|하순))(?![가-힣]*\s*고사)|\d{1,3}\s*(?:일|주일?|개월)\s*(?:이내|안에|전까지)/
const DO = /까지|제출|신청|회신|보고|등록|납부|입력|송부/

/** 말로 적은 기한을 날짜로 — 시행일을 알고 셈이 분명할 때만 */
function looseDate(s: string, c: DateContext): string {
  const month = /(\d{1,2})\s*월\s*말/.exec(s)
  const base = c.base || c.today
  if (month && Number(month[1]) >= 1 && Number(month[1]) <= 12) {
    const y = Number(base.slice(0, 4))
    return [lastDay(y, Number(month[1])), lastDay(y + 1, Number(month[1]))].find((x) => x >= base) ?? ''
  }
  if (!c.base) return ''
  if (/(?:이번\s*달|금월|당월|이달)\s*말/.test(s)) return lastDay(Number(c.base.slice(0, 4)), Number(c.base.slice(5, 7)))
  const within = /(?:시행일|공문\s*시행)\S*\s*(?:후\s*)?(\d{1,3})\s*일\s*(?:이내|안에)/.exec(s)
  return within ? plusDays(c.base, Number(within[1])) : ''
}

/** 받은 공문에 기한이 여럿이거나 말로 적혀 있는지 — 확인 화면에서 사람이 고르게 (3.9.12~) */
export function dueChoices(text: string, today: string): DueChoices {
  const c = dateContext(text, today)
  const dues: DueChoices['dues'] = []
  for (const f of findDates(text, c)) {
    if (!f.deadline || f.other || (c.base && f.ymd < c.base)) continue
    const at = dues.findIndex((d) => d.ymd === f.ymd)
    const one = { ymd: f.ymd, what: f.what || '제출 · 마감', source: f.source, check: f.check }
    if (at < 0) dues.push(one)
    else if (SUBMIT.test(f.source) && !SUBMIT.test(dues[at].source)) dues[at] = one
  }
  const loose: DueChoices['loose'] = []
  for (const raw of lines(text)) {
    if (REF_LINE.test(raw) || OTHER.test(raw)) continue
    for (const piece of raw.split(/(?<=[가-힣]{2}[다요함임음됨](?:\.|;))\s+/)) {
      if (!LOOSE.test(piece) || !DO.test(piece) || tokens(piece).length) continue
      const source = tidy(piece).slice(0, 200)
      if (!loose.some((x) => x.source === source)) loose.push({ source, what: whatOf(piece, []) || '제출 · 마감', ymd: looseDate(piece, c) })
    }
  }
  return { dues: dues.sort((a, b) => a.ymd.localeCompare(b.ymd)).slice(0, 8), loose: loose.slice(0, 5) }
}

/** 확인 화면에 물을 것이 있을 때만. 첫 글이 본문 — 본문에 기한이 없으면 붙임까지 본다 */
export function dueChoicesFor(texts: string[], today: string): DueChoices | undefined {
  let c = dueChoices(texts[0] ?? '', today)
  if (!c.dues.length && !c.loose.length && texts.length > 1) c = dueChoices(texts.join('\n'), today)
  return c.dues.length > 1 || c.loose.length ? c : undefined
}

/** AI 없이 규칙으로 뽑는다. parts 의 첫 번째가 본문 */
export function quickFacts(parts: { name: string; text: string }[], kind: DocKind, today: string): QuickFacts {
  const head = parts[0] ?? { name: '', text: '' }
  const whole = parts.map((p) => p.text).join('\n')
  const title = titleOf(head.name, head.text)
  const c = dateContext(head.text, today, title)
  if (!c.base) {
    const all = dateContext(whole, today, title)
    c.base = all.base
    c.near = c.near || all.near
  }
  // 받은 공문은 본문의 날짜만 — 붙임에는 보낸 기관의 일정이 섞여 있다. 본문에 없으면 붙임까지 본다
  let found = findDates(head.text, c)
  if (kind === DRAFT || !found.length) found = findDates(whole, c)
  // 계획서의 '까지' 는 중간 일일 때가 많다 — 맨 마지막 일이 보고 · 정산이거나 '까지' 일 때만 마감으로 본다
  const last = [...found].sort((a, b) => b.ymd.localeCompare(a.ymd))[0]
  const due = kind !== DRAFT ? pickDue(found) : last && (last.deadline || /보고|정산|제출/.test(last.source)) ? last : null
  const seen = new Set<string>()
  const good = found.filter((f) => {
    if (f.other && due && !due.other) return false
    if (c.base && f.ymd < c.base) return false
    if (f.what.replace(/[^가-힣A-Za-z]/g, '').length < 2) return false
    const key = `${f.ymd}|${f.what}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  // 표가 큰 문서에서 수십 줄이 쏟아지지 않게 — 마감을 먼저 남긴다
  const keep = new Set([...good].sort((a, b) => Number(b.deadline) - Number(a.deadline)).slice(0, 12))
  const dated = good
    .filter((f) => keep.has(f))
    .map((f) => draftStep({ title: kind === DRAFT && /^(?:행사\s*|운영\s*)?(?:일시|일자|기간|날짜)$/.test(f.what) ? '행사 · 운영 진행' : f.what.replace(/(\S{2,})\s+(?:일시|일자)$/, '$1'), due_date: f.ymd, source: f.source, origin: '문서' }, { check: f.check }))
  if (kind === DRAFT) dated.sort((a, b) => a.due_date.localeCompare(b.due_date))
  return {
    title,
    docNo: docNoOf(head.name, head.text),
    docDate: c.base,
    due: due?.ymd ?? '',
    dueSource: due?.source ?? '',
    dueCheck: due?.check ?? '',
    attachments: attachmentsOf([head.text, ...parts.slice(1).map((p) => `=== 첨부: ${parseNoticeName(p.name)?.title ?? p.name.replace(/\.[^.]+$/, '')} ===`)].join('\n')),
    dated
  }
}

/* ---------- AI 가 적은 것을 문서와 맞춰 보기 ---------- */

const squeeze = (s: string): string => s.replace(/[\s|│]/g, '')

/**
 * AI 가 적은 날짜가 문서에 있는지 본다. 있으면 문서의 문장과 함께, 없으면 null.
 * 달 · 날이 같고 연도만 다르면 문서에서 정한 연도를 쓴다.
 */
export function proveDate(ymd: string, evidence: string, title: string, found: FoundDate[]): { ymd: string; source: string; check: string } | null {
  if (!isYmd(ymd)) return null
  const day = (f: FoundDate): string => (f.ymd === ymd ? f.ymd : f.start === ymd ? f.start : '')
  let hits = found.map((f) => ({ f, d: day(f) })).filter((x) => x.d)
  if (!hits.length) hits = found.map((f) => ({ f, d: f.ymd.slice(5) === ymd.slice(5) ? f.ymd : f.start.slice(5) === ymd.slice(5) ? f.start : '' })).filter((x) => x.d)
  if (!hits.length) return null
  const ev = squeeze(evidence)
  const score = (f: FoundDate): number => {
    const src = squeeze(f.source)
    const same = ev.length >= 4 && (src.includes(ev) || ev.includes(src)) ? 2 : 0
    return same + likeness(src, ev) + likeness(src, title) / 2
  }
  const best = hits.map((x) => ({ ...x, v: score(x.f) })).sort((a, b) => b.v - a.v)[0]
  return { ymd: best.d, source: best.f.source, check: best.f.check }
}

const word = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
/** "2027. 3. 12." 처럼 적어 와도 받는다 */
const isoOf = (v: unknown): string => {
  const m = /(20\d{2})\D+(\d{1,2})\D+(\d{1,2})/.exec(word(v))
  return m ? ymdOf(Number(m[1]), Number(m[2]), Number(m[3])) : ''
}

/** AI 답의 단계 · 마감을 확인 화면에 보일 모양으로. text 는 AI 에 보낸 문서 */
export function draftFromAi(raw: Record<string, unknown>, flow: string, text: string, today: string): Pick<TaskDraft, 'steps' | 'due' | 'due_source' | 'due_check' | 'attachments'> {
  const c = dateContext(text, today)
  const found = findDates(text, c)
  const list = Array.isArray(raw.단계) ? (raw.단계 as unknown[]) : []
  let steps = list
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : { 할일: x }))
    .filter((x) => cleanLine(word(x.할일)))
    .map((x) => {
      const title = cleanLine(word(x.할일)).replace(/^(?:\d{1,2}\s*[.)]|[①-⑳])\s*/, '')
      const hit = proveDate(isoOf(x.날짜), word(x.근거), title, found)
      return draftStep({ title, due_date: hit?.ymd, source: hit?.source, form_note: cleanLine(word(x.서식)), origin: 'AI' }, { check: hit?.check ?? '' })
    })
  // 절차 글만 온 답 — 그 줄에 적힌 날짜도 문서에 있는 것만 받는다
  if (!steps.length) {
    steps = splitSteps(flow).map((title) => {
      const d = findDates(title, c)[0]
      const hit = d ? proveDate(d.ymd, '', title, found) : null
      return draftStep({ title, due_date: hit?.ymd, source: hit?.source, origin: 'AI' }, { check: hit?.check ?? '' })
    })
  }
  const box = (raw.마감 && typeof raw.마감 === 'object' ? raw.마감 : { 날짜: raw.마감 }) as Record<string, unknown>
  const when = word(raw.시기_원본)
  const due =
    proveDate(isoOf(box.날짜), word(box.근거), '제출 마감', found) ??
    proveDate(findDates(`${when} 까지`, c)[0]?.ymd ?? '', when, '제출 마감', found)
  const names = Array.isArray(raw.붙임) ? raw.붙임.map((x) => cleanLine(word(x))).filter(Boolean) : []
  return {
    steps: due ? placeDue(steps, due.ymd, due.source, due.check) : steps,
    due: due?.ymd ?? '',
    due_source: due?.source ?? '',
    due_check: due?.check ?? '',
    // 붙임 이름도 문서에 있는 것만
    attachments: names.filter((n) => squeeze(text).includes(squeeze(n))).slice(0, 20)
  }
}

/** 목록의 차례를 정하는 시기 — "3월 2주" */
export const weekText = (ymd: string): string => (isYmd(ymd) ? `${Number(ymd.slice(5, 7))}월 ${Math.ceil(Number(ymd.slice(8, 10)) / 7)}주` : '수시')

/** 업무의 시기 — 마감이 있으면 마감, 없으면 날짜가 있는 첫 단계 */
export const whenOf = (due = '', steps: DraftStep[] = []): string =>
  weekText(due || (steps.filter((s) => s.on && s.due_date).map((s) => s.due_date).sort()[0] ?? ''))

/** 확인 화면에서 켜 둔 단계만 업무에 넣을 모양으로 */
export const stepsToSave = (steps: DraftStep[] = []): StepInput[] =>
  steps
    .filter((s) => s.on && cleanLine(s.title))
    .map((s) => ({ title: s.title, due_date: s.due_date, source: s.source, form_note: s.form_note, ref_date: s.ref_date, origin: s.origin }))
