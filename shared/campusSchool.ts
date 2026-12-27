/**
 * 학교 서버(캠퍼스뷰 1.2.12~)에서 받는 학교 자료 — 학교 정보 · 학사일정 · 급식 · 학급 시간표.
 *
 * 나이스에서 받던 것과 같은 모양(shared/neis.ts)으로 바꿔 두어, 화면은 어디서 왔는지 몰라도 된다.
 * 학사일정은 나이스 원본이 아니라 학교가 서버에서 고친 것이다. 부르는 일은 electron/main/campus.ts 가 한다.
 */

import type { NeisDay, NeisLesson, NeisMealDay, NeisSchool } from './neis'
import { NEIS_MARK, addDays, parseDishes, sortMeals } from './neis'
import type { CalEvent } from './types'

export interface CampusEvent {
  start: string
  end: string
  title: string
  category: string
  note: string
}

export interface CampusSchool {
  school: NeisSchool | null
  /** 학사일정이 덮는 기간 */
  from: string
  to: string
  events: CampusEvent[]
  /** 급식이 덮는 기간. 서버가 아직 받지 못했으면 빈 문자열 */
  mealFrom: string
  mealTo: string
  meals: NeisMealDay[]
  mealError: string
  /** 서버가 급식을 받는 중 — 곧 다시 물어본다 */
  pending: boolean
}

/** 화면에 보여 줄 연결 모습 */
export interface NeisLink {
  school: NeisSchool | null
  /** 이 PC 의 설정에서 고른 학교 */
  own: NeisSchool | null
  /** 학사일정을 받을 길이 있다 (학교 서버 또는 내 인증키) */
  schedule: boolean
  /** 달력에 서버의 학사일정이 저절로 나온다 */
  calendar: boolean
  server: { at: number; live: boolean; events: number; meals: boolean; mealError: string } | null
}

export const SCHOOL_MARK = '학교 서버의 학사일정'

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const day = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : [])

export function readSchool(v: unknown): CampusSchool | null {
  const o = obj(v)
  if (!Array.isArray(o.events) || !day(o.from) || !day(o.to)) return null
  const s = obj(o.school)
  const m = obj(o.meals)
  const school: NeisSchool | null =
    typeof s.code === 'string' && s.code && typeof s.atpt === 'string' && s.atpt
      ? {
          atpt: text(s.atpt, 5),
          atptName: text(s.atptName, 60),
          code: text(s.code, 10),
          name: text(s.name, 80),
          kind: text(s.kind, 30),
          address: text(s.address, 250),
          tel: text(s.tel, 40),
          homepage: text(s.homepage, 200)
        }
      : null
  return {
    school,
    from: day(o.from),
    to: day(o.to),
    events: list(o.events)
      .slice(0, 2000)
      .map((e) => ({ start: day(e.start), end: day(e.end) || day(e.start), title: text(e.title, 120).trim(), category: text(e.category, 20), note: text(e.note, 400) }))
      .filter((e) => e.start && e.title && e.end >= e.start),
    mealFrom: day(m.from),
    mealTo: day(m.to),
    meals: list(m.days)
      .slice(0, 100)
      .map((d) => ({
        ok: true,
        date: day(d.date),
        meals: sortMeals(list(d.meals).slice(0, 10).map((x) => ({ kind: text(x.kind, 10), dishes: parseDishes(text(x.dishes, 2000)), cal: text(x.cal, 40).trim(), count: 0 })))
      }))
      .filter((d) => d.date),
    mealError: text(m.error, 300),
    pending: m.pending === true
  }
}

export function readClassWeeks(v: unknown): { from: string; to: string; rows: NeisLesson[] } | null {
  const o = obj(v)
  if (o.ready !== true || !day(o.from) || !day(o.to)) return null
  return {
    from: day(o.from),
    to: day(o.to),
    rows: list(o.rows)
      .slice(0, 400)
      .map((r) => ({ date: day(r.date), period: Number(r.period) || 0, subject: text(r.subject, 80) }))
      .filter((r) => r.date && r.period > 0 && r.subject)
  }
}

/** 방학식 · 개학식 날은 수업이 있다 */
const offOf = (e: CampusEvent): string =>
  e.category === '공휴일' ? '공휴일' : e.category === '휴업일' || (e.category === '방학' && !/식|개학/.test(e.title)) ? '휴업일' : ''

/** 서버가 비고에 적어 둔 「대상: 1·2학년」 → 나이스의 학년 칸 */
function gradeNote(note: string): { grades: string; rest: string } {
  const m = note.match(/^대상: ([\d·]+학년)(?: · )?/)
  return m ? { grades: m[1], rest: note.slice(m[0].length) } : { grades: '', rest: note }
}

/** 여러 날짜리 일정을 나이스처럼 하루 한 줄로 편다 (scheduleToEvents 가 다시 묶는다) */
export function schoolDays(events: CampusEvent[], from: string, to: string): NeisDay[] {
  const out: NeisDay[] = []
  for (const e of events) {
    const { grades, rest } = gradeNote(e.note)
    for (let d = e.start < from ? from : e.start; d <= e.end && d <= to; d = addDays(d, 1)) out.push({ date: d, name: e.title, content: rest, off: offOf(e), grades })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** 달력에 함께 그릴 읽기 전용 일정. id 가 음수면 서버의 것이다 */
export const fromServer = (e: { id: number }): boolean => e.id < 0
export const isSchoolEvent = (e: { content: string }): boolean => e.content.includes(NEIS_MARK) || e.content.includes(SCHOOL_MARK)

/** 가져온 뒤 손대지 않은 나이스 일정 */
const untouched = (e: CalEvent): boolean => !e.remind && !e.done && !e.start_time && e.content.trimEnd().endsWith(NEIS_MARK)

/**
 * 내 일정에 서버의 학사일정을 얹는다. 내 자료는 바꾸지 않는다.
 * - 전에 나이스에서 가져와 손대지 않은 것은 보여 주지 않는다 (서버의 것이 최신이다)
 * - 내가 고쳤거나 직접 적은 것은 그대로 두고, 같은 일정이면 서버의 것을 뺀다
 * - 공휴일은 달력에 이미 빨갛게 뜬다
 */
export function withSchool(mine: CalEvent[], s: CampusSchool | null, from = '', to = '9999'): CalEvent[] {
  if (!s?.events.length) return mine
  const kept = mine.filter((e) => !(untouched(e) && e.event_date >= s.from && e.event_date <= s.to))
  const seen = new Map<string, CalEvent[]>()
  for (const e of kept) seen.set(e.title.trim(), [...(seen.get(e.title.trim()) ?? []), e])
  const extra = s.events.flatMap((e, i): CalEvent[] => {
    const { grades, rest } = gradeNote(e.note)
    const title = grades ? `${e.title} (${grades})` : e.title
    if (e.category === '공휴일' || e.end < from || e.start > to) return []
    if ([title, e.title].some((t) => seen.get(t)?.some((m) => m.event_date <= e.end && (m.end_date || m.event_date) >= e.start))) return []
    const content = [rest, offOf(e), SCHOOL_MARK].filter(Boolean).join('\n')
    return [{ id: -1 - i, event_date: e.start, end_date: e.end, start_time: '', title, content, color: 'purple', remind: 0, done: 0 }]
  })
  return [...kept, ...extra].sort((a, b) => a.event_date.localeCompare(b.event_date) || a.start_time.localeCompare(b.start_time))
}
