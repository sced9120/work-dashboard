/** 교과진도표 저장 · 공휴일 (3.9.12~). 계획은 이 PC 의 자료(설정 칸)에 두어 백업에 함께 들어간다 */
import type { DaySpan, KnownHoliday } from '../../shared/courseCalendar'
import type { CoursePlan } from '../../shared/coursePlan'
import { defaultTerm, emptyPlan, readPlan } from '../../shared/coursePlan'
import { holidaysOfYear, lunarKnown } from './holidays'

export const COURSE_KEY = 'course_progress'
/** 3.9.11 까지 쓰던 자리 — 계획 하나만 */
const OLD_KEY = 'wd_courseplan'

export interface CourseBook {
  cur: string
  list: CoursePlan[]
}

export async function loadCourses(): Promise<CourseBook> {
  const raw = await window.api.setting.get(COURSE_KEY)
  if (raw) {
    try {
      const v = JSON.parse(raw) as { cur?: unknown; list?: unknown }
      const list = Array.isArray(v.list) ? v.list.slice(0, 30).map(readPlan) : []
      return { cur: list.some((p) => p.id === v.cur) ? String(v.cur) : (list[0]?.id ?? ''), list }
    } catch {
      return { cur: '', list: [] }
    }
  }
  // 예전에 적어 둔 계획이 있으면 옮겨 온다(원래 것은 지우지 않는다)
  try {
    const old = JSON.parse(window.localStorage.getItem(OLD_KEY) || 'null') as unknown
    if (old) {
      const p = readPlan(old)
      if (p.subject.trim() || p.units.length || p.noClass.length) return { cur: p.id, list: [p] }
    }
  } catch {
    // 읽지 못하면 새로 시작
  }
  return { cur: '', list: [] }
}

export async function saveCourses(b: CourseBook): Promise<void> {
  await window.api.setting.set(COURSE_KEY, JSON.stringify(b))
}

/** 새 진도표 — 지금 하고 있는 학기부터 (방학에는 다음 학기) */
export function newCourse(today = new Date()): CoursePlan {
  const m = today.getMonth() + 1
  const y = today.getFullYear()
  const term: 1 | 2 = m >= 3 && m <= 6 ? 1 : m >= 7 && m <= 11 ? 2 : 1
  const year = m === 12 ? y + 1 : y
  return { ...emptyPlan(today), year, term, ...defaultTerm(year, term) }
}

export function holidaysFor(start: string, end: string): { list: KnownHoliday[]; known: number[] } {
  const a = Number(start.slice(0, 4))
  const b = Number(end.slice(0, 4))
  const ys: number[] = []
  if (a && b && b >= a && b - a <= 2) for (let y = a; y <= b; y++) ys.push(y)
  return { list: ys.flatMap((y) => holidaysOfYear(y).map((h) => ({ date: h.date, name: h.name }))), known: ys.filter(lunarKnown) }
}

/** 학기 안 평일 공휴일 */
export function holidaySpans(start: string, end: string): DaySpan[] {
  return holidaysFor(start, end)
    .list.filter((h) => h.date >= start && h.date <= end && ![0, 6].includes(new Date(`${h.date}T00:00:00Z`).getUTCDay()))
    .map((h) => ({ from: h.date, to: h.date, label: h.name }))
}
