/**
 * 수업 교체 방법을 내 시간표에 반영하기 (3.8.1~).
 *
 * - '이번 주만' 은 날짜별 바꿈(timetable_dated), '계속' 은 매주 고친 칸(timetable_manual)에 적는다.
 *   홈 · 오늘 패널 · 업무 도우미가 이미 읽는 자리라 따로 손볼 것이 없다.
 * - 바꾸는 것은 내 수업 칸뿐이다. 다른 선생님 · 학급 시간표(학교 시간표 파일)는 그대로 둔다.
 * - 되돌릴 수 있게 무엇을 어떻게 바꿨는지 timetable_swaps 에 남긴다. 이름 · 반이 들어 있어 인수인계 파일에는 넣지 않는다.
 */
import type { ChainMove, ChainOption } from './ttchain'
import type { DatedChanges, MySlot, MyTimetable } from './timetable'
import { setDated, slotKey, slotOf, slotText, weekDate } from './timetable'

export const TT_SWAPS_KEY = 'timetable_swaps'
/** 남겨 두는 기록 수 */
const KEEP = 40

export type SwapScope = 'week' | 'always'

/** 복사 글 — 메신저 · 교체 신청서에 붙인다. 받는 사람이 읽으므로 '나' 는 적지 않는다 */
export function swapText(o: ChainOption, ctx: { me: string; who: string; head: string; cls: string; subject: string; at: (day: number, period: number) => string }): string {
  const others = (teachers: string[]): string => {
    const names = teachers.filter((t) => t !== ctx.me).map((t) => `${t} 선생님`)
    return names.length ? `(${names.join(', ')})` : ''
  }
  const kind = o.kind === '맞교체' ? '1:1 맞교체' : o.kind
  return [
    `[${kind}] ${ctx.head} ${ctx.cls} ${ctx.subject}${others([ctx.who])} 비우기`,
    ...o.moves.map((m) => `- ${m.cls} ${m.subject}${others(m.teachers)}: ${ctx.at(m.from.day, m.from.period)} → ${ctx.at(m.to.day, m.to.period)}`)
  ].join('\n')
}

/** 내 시간표에서 달라지는 칸 하나 */
export interface MyChange {
  day: number
  period: number
  /** 이 칸에서 나가는 수업 */
  out: ChainMove | null
  /** 이 칸에 들어오는 수업 */
  in: ChainMove | null
}

/** 교체 방법에서 내 수업만 골라, 칸마다 나가는 것과 들어오는 것을 모은다 */
export function myChanges(moves: ChainMove[], me: string): MyChange[] {
  if (!me) return []
  const map = new Map<string, MyChange>()
  const at = (day: number, period: number): MyChange => {
    const k = slotKey(day, period)
    let c = map.get(k)
    if (!c) map.set(k, (c = { day, period, out: null, in: null }))
    return c
  }
  for (const m of moves) {
    if (!m.teachers.includes(me)) continue
    at(m.from.day, m.from.period).out = m
    at(m.to.day, m.to.period).in = m
  }
  return [...map.values()]
    .filter((c) => !(c.out && c.in && c.out.cls === c.in.cls && c.out.subject === c.in.subject))
    .sort((a, b) => a.day - b.day || a.period - b.period)
}

/** 칸에 적힌 반이 이 반을 가리키는가 ("3-1·2·3" 은 3-2 도 가리킨다) */
function sameClass(slotCls: string, cls: string): boolean {
  if (slotCls === cls) return true
  const [g, ...rest] = slotCls.split(/[-·]/)
  const [cg, cn] = cls.split('-')
  return g === cg && rest.includes(cn)
}

const holds = (slot: MySlot | null, m: ChainMove, alias: Record<string, string>): boolean =>
  !!slot && sameClass(slot.cls, m.cls) && (slot.subject === m.subject || slot.subject === alias[m.subject])

/**
 * 지금 내 시간표에 그대로 반영해도 되는가. 안 되는 까닭을 돌려준다(없으면 반영해도 된다).
 * 나갈 수업이 그 칸에 있어야 하고, 비어 있어야 할 칸에 다른 수업이 있으면 덮어쓰지 않는다.
 */
export function swapProblems(changes: MyChange[], current: MyTimetable, alias: Record<string, string>, where: (c: MyChange) => string): string[] {
  const out: string[] = []
  for (const c of changes) {
    const slot = current.grid[c.day]?.[c.period] ?? null
    if (c.out) {
      if (!holds(slot, c.out, alias)) out.push(`${where(c)} 에 ${c.out.cls} ${alias[c.out.subject] ?? c.out.subject} 수업이 없습니다(지금: ${slotText(slot) || '빈 시간'}).`)
    } else if (slot) {
      out.push(`${where(c)} 에 이미 ${slotText(slot)} 이(가) 있습니다.`)
    }
  }
  return out
}

/** 반영 기록 */
export interface SwapRecord {
  id: string
  scope: SwapScope
  /** 그 주의 월요일 (계속 바꾼 것은 반영할 때 보던 주) */
  monday: string
  /** 비우려던 수업의 요일 · 교시 */
  day: number
  period: number
  title: string
  /** key 는 'week' 면 "YYYY-MM-DD|교시", 'always' 면 "요일-교시". 값이 null 이면 적힌 것이 없던 칸 */
  cells: { key: string; prev: string | null; next: string | null }[]
}

export interface SwapStore {
  manual: Record<string, string>
  dated: DatedChanges
}

const read = (s: SwapStore, scope: SwapScope, key: string): string | null => {
  if (scope === 'always') return s.manual[key] ?? null
  const [day, p] = key.split('|')
  return s.dated[day]?.[p] ?? null
}

/**
 * 반영한다 — 새 manual · dated 와 기록을 돌려준다.
 * base 는 매주 내 시간표(과목 이름 바꾸기 적용), file 은 학교 시간표 파일 그대로의 내 시간표.
 */
export function applySwap(
  store: SwapStore,
  changes: MyChange[],
  opt: { scope: SwapScope; monday: string; today: string; base: MyTimetable; file: MyTimetable; alias: Record<string, string>; id: string; title: string; day: number; period: number }
): SwapStore & { record: SwapRecord } {
  let dated = store.dated
  const manual = { ...store.manual }
  const cells: SwapRecord['cells'] = []
  for (const c of changes) {
    if (opt.scope === 'week') {
      const date = weekDate(opt.monday, c.day)
      const key = `${date}|${c.period}`
      const prev = read(store, 'week', key)
      // 날짜별 칸은 적은 글이 그대로 보이므로 바꿔 보이는 과목 이름으로 적는다
      const text = c.in ? `${c.in.cls} ${opt.alias[c.in.subject] ?? c.in.subject}` : ''
      dated = setDated(dated, date, c.period, text, slotText(opt.base.grid[c.day]?.[c.period] ?? null), opt.today)
      cells.push({ key, prev, next: dated[date]?.[String(c.period)] ?? null })
    } else {
      const key = slotKey(c.day, c.period)
      const prev = read(store, 'always', key)
      const text = c.in ? `${c.in.cls} ${c.in.subject}` : ''
      // 학교 시간표와 같아지면 고친 칸에서 뺀다
      if (text === slotText(opt.file.grid[c.day]?.[c.period] ?? null)) delete manual[key]
      else manual[key] = text
      cells.push({ key, prev, next: manual[key] ?? null })
    }
  }
  const record: SwapRecord = { id: opt.id, scope: opt.scope, monday: opt.monday, day: opt.day, period: opt.period, title: opt.title, cells }
  return { manual, dated, record }
}

/** 반영한 그대로 남아 있는가 — 그 뒤에 손으로 고쳤거나 되돌렸으면 아니다 */
export const swapActive = (store: SwapStore, r: SwapRecord): boolean => r.cells.every((c) => read(store, r.scope, c.key) === c.next)

/** 되돌린다. 그 뒤에 손으로 고친 칸은 그대로 두고 몇 칸인지 알려 준다 */
export function undoSwap(store: SwapStore, r: SwapRecord): SwapStore & { kept: number } {
  const manual = { ...store.manual }
  const dated: DatedChanges = Object.fromEntries(Object.entries(store.dated).map(([d, row]) => [d, { ...row }]))
  let kept = 0
  for (const c of r.cells) {
    if (read(store, r.scope, c.key) !== c.next) {
      kept++
      continue
    }
    if (r.scope === 'always') {
      if (c.prev === null) delete manual[c.key]
      else manual[c.key] = c.prev
    } else {
      const [day, p] = c.key.split('|')
      const row = dated[day] ?? {}
      if (c.prev === null) delete row[p]
      else row[p] = c.prev
      if (Object.keys(row).length) dated[day] = row
      else delete dated[day]
    }
  }
  return { manual, dated, kept }
}

export function parseSwaps(raw: string): SwapRecord[] {
  try {
    const v = JSON.parse(raw || '[]') as unknown
    if (!Array.isArray(v)) return []
    return (v as SwapRecord[]).filter(
      (r) =>
        !!r &&
        typeof r.id === 'string' &&
        (r.scope === 'week' || r.scope === 'always') &&
        typeof r.monday === 'string' &&
        typeof r.title === 'string' &&
        Array.isArray(r.cells) &&
        r.cells.every((c) => !!c && typeof c.key === 'string' && (r.scope === 'week' ? /^\d{4}-\d{2}-\d{2}\|\d+$/.test(c.key) : slotOf(c.key).every(Number.isInteger)))
    )
  } catch {
    return []
  }
}

/** 새 기록을 앞에 둔다. 뒤의 것을 되돌리면 앞의 기록이 다시 살아나므로 지우지 않고 수만 줄인다 */
export const addSwap = (log: SwapRecord[], r: SwapRecord): SwapRecord[] => [r, ...log].slice(0, KEEP)
