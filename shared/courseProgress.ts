/**
 * 교과진도표의 반별 진도 (3.9.12~) — 반마다 수업이 있는 날을 세어 "지금 교과서 몇 쪽"까지 나갔는지 셈한다.
 *
 * 세는 법
 * - 진도의 자리(pos)는 "계획으로 몇 시간어치를 나갔는가" 이다. 수업 한 시간이 지나면 1 씩 나아간다.
 * - 단원마다 시작 쪽 · 끝 쪽 · 시간이 있으므로 자리를 쪽으로, 쪽을 자리로 바꿀 수 있다.
 * - 선생님이 어느 날 "여기까지 했다" 고 맞추면(mark) 그날 자리를 그 값으로 바꾸고, 다음 수업부터 거기서 이어 센다.
 * - 못 한 수업 · 보강은 그날의 시간(held)을 고친다. 시간표에서 그 날만 바꾼 수업은 moved 로 들어온다.
 */
import type { CalendarSpec } from './courseCalendar'
import { isoOf, offDaysOf, parseDay } from './courseCalendar'
import type { CourseClass, CoursePlan, CourseUnit, ProgressMark } from './coursePlan'
import { newId, specOf } from './coursePlan'
import type { DatedChanges, MySlot, MyTimetable } from './timetable'
import { dayIndex, fixedOf, mondayOf, withDated } from './timetable'

const DAY = 86400000
export const WEEKDAYS = ['월', '화', '수', '목', '금']

/* ---------- 자리 ↔ 쪽 ---------- */

export interface Segment {
  unit: CourseUnit
  /** 이 단원이 시작되는 자리 (앞 단원까지의 시간 합) */
  start: number
  hours: number
}

export function segmentsOf(units: CourseUnit[]): Segment[] {
  let start = 0
  return units
    .filter((u) => u.hours > 0)
    .map((unit) => {
      const s = { unit, start, hours: unit.hours }
      start += unit.hours
      return s
    })
}

export const totalOf = (segs: Segment[]): number => (segs.length ? segs[segs.length - 1].start + segs[segs.length - 1].hours : 0)

const paged = (u: CourseUnit): boolean => u.pageFrom > 0 && u.pageTo >= u.pageFrom
export const hasPages = (units: CourseUnit[]): boolean => units.some((u) => u.hours > 0 && paged(u))

export interface Place {
  unit: CourseUnit
  /** 여기까지 나간 쪽 (쪽을 적지 않은 단원이면 0) */
  page: number
  /** 이 단원에서 끝낸 차시 */
  lesson: number
}

const EPS = 1e-6

/** 자리 → 어디까지 나갔는지. 아직 시작 전이면 null */
export function placeAt(segs: Segment[], pos: number): Place | null {
  if (!segs.length || pos <= EPS) return null
  const p = Math.min(pos, totalOf(segs))
  const s = segs.find((x) => p <= x.start + x.hours + EPS) ?? segs[segs.length - 1]
  const frac = Math.min(1, Math.max(0, (p - s.start) / s.hours))
  const u = s.unit
  return {
    unit: u,
    page: paged(u) ? u.pageFrom - 1 + Math.round((u.pageTo - u.pageFrom + 1) * frac) : 0,
    lesson: Math.min(s.hours, Math.max(0, Math.round((p - s.start) * 10) / 10))
  }
}

/** 쪽 → 자리. 단원 사이의 빈 쪽은 앞 단원을 마친 것으로 본다 */
export function posOfPage(segs: Segment[], page: number): number {
  let best: Segment | null = null
  for (const s of segs) {
    const u = s.unit
    if (!paged(u)) continue
    if (page >= u.pageFrom && page <= u.pageTo) return s.start + (s.hours * (page - u.pageFrom + 1)) / (u.pageTo - u.pageFrom + 1)
    if (u.pageTo < page && (!best || u.pageTo > best.unit.pageTo)) best = s
  }
  return best ? best.start + best.hours : 0
}

export function posOfMark(segs: Segment[], m: ProgressMark): number {
  if (m.page > 0) return posOfPage(segs, m.page)
  if (m.unitId) {
    const s = segs.find((x) => x.unit.id === m.unitId)
    if (s) return s.start + Math.min(s.hours, Math.max(0, m.lesson))
  }
  // 단원을 지웠거나 "아직 시작 전" 으로 맞춘 것 — 적어 둔 자리를 쓴다
  return Math.min(totalOf(segs), Math.max(0, m.pos))
}

/** 지금 자리에서 한 쪽(쪽이 없는 단원이면 한 차시) 앞 · 뒤로 */
export function stepMark(segs: Segment[], pos: number, d: 1 | -1, date: string): ProgressMark {
  const total = totalOf(segs)
  const here = placeAt(segs, pos)
  const seg = here ? segs.find((s) => s.unit.id === here.unit.id)! : null
  const i = seg ? segs.indexOf(seg) : -1
  // 뒤로 가거나 단원 안에 남아 있으면 이 단원에서, 단원을 다 했으면 다음 단원 첫 쪽으로
  const atEnd = !!seg && pos >= seg.start + seg.hours - EPS
  const cur = d === 1 && (i < 0 || atEnd) ? (segs[i + 1] ?? null) : seg
  if (!cur) return { date, page: 0, unitId: '', lesson: 0, pos: d === 1 ? total : 0 }
  if (paged(cur.unit)) {
    const page = cur !== seg ? cur.unit.pageFrom : here!.page + d
    if (page < cur.unit.pageFrom) return { date, page: 0, unitId: '', lesson: 0, pos: cur.start }
    return { date, page, unitId: cur.unit.id, lesson: 0, pos: posOfPage(segs, page) }
  }
  const at = cur !== seg ? 0 : pos - cur.start
  const lesson = Math.max(0, Math.min(cur.hours, d === 1 ? Math.floor(at + EPS) + 1 : Math.ceil(at - EPS) - 1))
  if (lesson === 0) return { date, page: 0, unitId: '', lesson: 0, pos: cur.start }
  return { date, page: 0, unitId: cur.unit.id, lesson, pos: cur.start + lesson }
}

export function pageMark(segs: Segment[], page: number, date: string): ProgressMark {
  return { date, page, unitId: '', lesson: 0, pos: posOfPage(segs, page) }
}

const unitName = (u: CourseUnit): string => u.name.trim() || '(단원 이름)'

/** "45쪽 · Ⅱ. 방정식" / "Ⅱ. 방정식 3차시" */
export function placeText(p: Place | null): string {
  if (!p) return '아직 시작 전'
  return p.page ? `${p.page}쪽 · ${unitName(p.unit)}` : `${unitName(p.unit)} ${Math.ceil(p.lesson - EPS)}차시`
}

/** 칸이 좁을 때: "45쪽" / "Ⅱ. 방정식 3차시" */
export const placeShort = (p: Place | null): string => (!p ? '' : p.page ? `${p.page}쪽` : placeText(p))

/** from 자리에서 to 자리까지 나가는 곳 — 단원이 바뀌면 나눠 적는다 */
export function spanText(segs: Segment[], from: number, to: number): string {
  const total = totalOf(segs)
  if (!segs.length) return ''
  if (from >= total - EPS) return '진도 끝 (복습 · 정리)'
  const out: string[] = []
  for (const s of segs) {
    const a = Math.max(from, s.start)
    const b = Math.min(to, s.start + s.hours)
    if (b - a <= EPS) continue
    const u = s.unit
    if (paged(u)) {
      const n = u.pageTo - u.pageFrom + 1
      // 다음 단원에 한 쪽도 못 들어간 자투리는 적지 않는다
      if (out.length && Math.round((n * (b - s.start)) / s.hours) < 1) continue
      const p2 = Math.max(u.pageFrom, u.pageFrom - 1 + Math.round((n * (b - s.start)) / s.hours))
      const p1 = Math.min(p2, u.pageFrom + Math.round((n * (a - s.start)) / s.hours))
      out.push(`${p1 === p2 ? p1 : `${p1}~${p2}`}쪽 (${unitName(u)})`)
    } else {
      const l1 = Math.floor(a - s.start + EPS) + 1
      const l2 = Math.max(l1, Math.ceil(b - s.start - EPS))
      out.push(`${unitName(u)} ${l1 === l2 ? l1 : `${l1}~${l2}`}차시`)
    }
  }
  return out.join(', ')
}

/* ---------- 반마다 수업일 세기 ---------- */

export interface LessonDay {
  date: string
  /** 그날 실제로 센 시간 */
  hours: number
  /** 시간표대로면 몇 시간인지 */
  usual: number
  /** 그날 수업을 시작할 때 · 마쳤을 때의 자리 */
  before: number
  after: number
  /** 고치지 않았다면 그날까지 나갔을 자리 */
  planned: number
  /** 선생님이 맞춘 날 */
  mark: ProgressMark | null
  /** 시간을 손으로 고친 날 · 시간표에서 그 날만 바뀐 날 */
  changed: '' | '고침' | '시간표'
}

export const weeklyOfClass = (c: CourseClass): number => c.hours.reduce((n, h) => n + h, 0)

/** 학기의 수업일을 차례로 — 앞날도 지금 자리에서 이어 센다 */
export function walkClass(p: CoursePlan, c: CourseClass): LessonDay[] {
  const spec: CalendarSpec = specOf(p)
  const off = offDaysOf(spec)
  const segs = segmentsOf(p.units)
  const total = totalOf(segs)
  const marks = new Map(c.marks.map((m) => [m.date, m]))
  const out: LessonDay[] = []
  let pos = 0
  let planned = 0
  const end = parseDay(p.end, '마지막 수업일')
  for (let t = parseDay(p.start, '개학일'); t <= end; t += DAY) {
    const date = isoOf(t)
    const wd = (new Date(t).getUTCDay() + 6) % 7
    const usual = wd < 5 && !off.has(date) ? (c.hours[wd] ?? 0) : 0
    const held = c.held[date]
    const moved = off.has(date) ? undefined : c.moved[date]
    const hours = held ?? moved ?? usual
    const mark = marks.get(date) ?? null
    if (!usual && !hours && held === undefined && moved === undefined && !mark) continue
    planned += usual
    const before = pos
    pos = mark ? posOfMark(segs, mark) : segs.length ? pos + hours : 0
    out.push({
      date,
      hours,
      usual,
      before,
      after: pos,
      planned: Math.min(planned, total),
      mark,
      changed: held !== undefined && held !== usual ? '고침' : held === undefined && moved !== undefined && moved !== usual ? '시간표' : ''
    })
  }
  settle(out)
  return out
}

/** 이만큼(시간) 넘게 어긋나면 그 사이 날들을 고르게 다시 나눈다 */
const SPREAD = 3

/**
 * 맞춘 날 앞의 어림을 맞춘 값에 맞게 다듬는다 — 앞날이 뒤보다 더 나간 것으로 보이지 않게.
 * 조금 어긋났으면 넘친 날만 맞춘 자리로 낮추고, 많이 어긋났으면(학기 중간에 처음 맞춘 때 등) 사이를 고르게 나눈다.
 * 맞춘 날과 그 뒤는 바뀌지 않는다.
 */
function settle(days: LessonDay[]): void {
  let from = 0
  let base = 0
  days.forEach((d, i) => {
    if (!d.mark) return
    const part = days.slice(from, i)
    const guess = d.before + d.hours
    if (part.length && d.after >= base) {
      const sum = part.reduce((n, x) => n + x.hours, 0) + d.hours
      let done = 0
      let prev = base
      for (const x of part) {
        done += x.hours
        x.before = prev
        x.after = sum && Math.abs(d.after - guess) >= SPREAD ? base + ((d.after - base) * done) / sum : Math.min(x.after, d.after)
        prev = x.after
      }
      d.before = prev
    }
    from = i + 1
    base = d.after
  })
}

export interface ClassStatus {
  /** 마지막으로 마친 수업 (개학 전이면 null) */
  last: LessonDay | null
  pos: number
  place: Place | null
  /** 오늘 수업이 남아 있으면 그날 */
  today: LessonDay | null
  /** 오늘 다음의 첫 수업 */
  next: LessonDay | null
  /** 계획보다 늦은 시간 (+ 늦음, − 빠름) */
  behind: number
  /** 이대로 가면 학기 끝에 모자라는 시간 (+ 모자람, − 남음) */
  short: number
  /** 이대로 가면 학기 끝에 닿는 곳 */
  endPlace: Place | null
  /** 0~1 */
  ratio: number
  /** 남은 수업 시간 */
  left: number
}

export function statusOf(p: CoursePlan, days: LessonDay[], today: string, doneDay = ''): ClassStatus {
  const segs = segmentsOf(p.units)
  const total = totalOf(segs)
  // 오늘 것은 [수업 마침] 을 눌렀거나 맞춰 둔 때만 마친 것으로 본다 (그 전에는 "오늘 할 곳")
  const done = days.filter((d) => d.date < today || (d.date === today && (!!d.mark || doneDay === today)))
  const rest = days.filter((d) => !done.includes(d) && d.hours > 0)
  const last = done.length ? done[done.length - 1] : null
  const raw = last?.after ?? 0
  const finish = days.length ? days[days.length - 1].after : 0
  return {
    last: [...done].reverse().find((d) => d.hours > 0 || d.mark) ?? last,
    pos: Math.min(raw, total),
    place: placeAt(segs, raw),
    today: rest.find((d) => d.date === today) ?? null,
    next: rest.find((d) => d.date > today) ?? null,
    behind: (last?.planned ?? 0) - Math.min(raw, total),
    short: total - finish,
    endPlace: placeAt(segs, finish),
    ratio: total ? Math.min(1, raw / total) : 0,
    left: rest.reduce((n, d) => n + d.hours, 0)
  }
}

/** 그 주 끝까지 나가는 곳 — 그 주에 수업이 없으면 null */
export function reachedBy(days: LessonDay[], from: string, to: string): LessonDay | null {
  const w = days.filter((d) => d.date >= from && d.date <= to && (d.hours > 0 || d.mark))
  return w.length ? w[w.length - 1] : null
}

/* ---------- 고치기 ---------- */

export function setMark(c: CourseClass, m: ProgressMark): CourseClass {
  return { ...c, marks: [...c.marks.filter((x) => x.date !== m.date), m].sort((a, b) => a.date.localeCompare(b.date)) }
}
export function clearMark(c: CourseClass, date: string): CourseClass {
  return { ...c, marks: c.marks.filter((x) => x.date !== date) }
}
/** 그날의 수업 시간. null 이면 시간표대로 되돌린다 */
export function setHeld(c: CourseClass, date: string, hours: number | null): CourseClass {
  const held = { ...c.held }
  if (hours === null) delete held[date]
  else held[date] = Math.max(0, Math.min(9, Math.floor(hours)))
  return { ...c, held }
}

/* ---------- 단원 넣기 도우미 ---------- */

export function blankUnit(p: Partial<CourseUnit> = {}): CourseUnit {
  return { id: newId('u'), name: '', hours: 0, standards: '', pageFrom: 0, pageTo: 0, ...p }
}

/**
 * 교과서 차례나 엑셀에서 복사한 줄 → 단원.
 * "Ⅰ. 다항식 10~39쪽 12시간" · "다항식[탭]10[탭]39[탭]12" · "다항식 ······ 10" 처럼 적힌 것을 읽는다.
 */
export function parseUnits(text: string): CourseUnit[] {
  const out: CourseUnit[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\u00a0/g, ' ').trim()
    if (!line) continue
    if (/^(대?단원|단원\s*명|차례|목차|이름)(\s|\t|$)/.test(line) && /(쪽|시수|시간|차시|페이지)\s*$|^(차례|목차)$/.test(line)) continue
    let rest = line
    let hours = 0
    let from = 0
    let to = 0
    const h = /[\s\t(,]*(\d{1,3})\s*(?:시간|차시)\s*\)?\s*$/.exec(rest)
    if (h) {
      hours = Number(h[1])
      rest = rest.slice(0, h.index).trim()
    }
    const cells = rest.split('\t').map((x) => x.trim())
    const nums: number[] = []
    // 엑셀 칸: 뒤에서부터 숫자만 든 칸을 모은다
    while (cells.length > 1 && /^\d{1,3}$/.test(cells[cells.length - 1])) nums.unshift(Number(cells.pop()))
    rest = cells.filter(Boolean).join(' ')
    const range = /[\s(·.…,]*(?:p{1,2}\.?\s*|교과서\s*)?(\d{1,3})\s*(?:쪽)?\s*[~∼～–-]\s*(?:p\.?\s*)?(\d{1,3})\s*(?:쪽|p\.?|페이지)?\s*\)?\s*$/i.exec(rest)
    // "1-2" 처럼 단원 번호만 있는 줄은 쪽이 아니다
    if (range && range.index > 0) {
      from = Number(range[1])
      to = Number(range[2])
      rest = rest.slice(0, range.index)
      if (nums.length && !hours) hours = nums[nums.length - 1]
    } else if (nums.length) {
      if (nums.length >= 3) [from, to, hours] = nums
      else if (nums.length === 2) [from, to] = nums
      else from = nums[0]
    } else {
      const one = /(?:[\s·.…]+p{0,2}\.?\s*)(\d{1,3})\s*(?:쪽|p\.?|페이지)?\s*$/i.exec(rest)
      if (one && one.index > 0) {
        from = Number(one[1])
        rest = rest.slice(0, one.index)
      }
    }
    const name = rest.replace(/[\s·.…,]+$/, '').trim()
    if (!name) continue
    if (to && to < from) to = 0
    out.push(blankUnit({ name: name.slice(0, 200), hours: Math.min(500, hours), pageFrom: from, pageTo: to }))
  }
  return out.slice(0, 60)
}

/** 끝 쪽을 비워 둔 단원은 다음 단원 시작 쪽 앞까지로 채운다 */
export function fillEnds(units: CourseUnit[]): CourseUnit[] {
  return units.map((u, i) => {
    if (!u.pageFrom || u.pageTo) return u
    const next = units.slice(i + 1).find((x) => x.pageFrom > 0)
    return next && next.pageFrom > u.pageFrom ? { ...u, pageTo: next.pageFrom - 1 } : u
  })
}

/** 학기 시간을 쪽수대로(쪽을 모르는 단원은 고르게) 나눈다. 단원마다 적어도 1시간 */
export function splitHours(units: CourseUnit[], total: number): CourseUnit[] {
  if (!units.length || total < units.length) return units
  const pages = units.map((u) => (paged(u) ? u.pageTo - u.pageFrom + 1 : 0))
  const known = pages.filter((n) => n > 0)
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1
  const w = pages.map((n) => n || avg)
  const sum = w.reduce((a, b) => a + b, 0)
  const spare = total - units.length
  const exact = w.map((x) => (spare * x) / sum)
  const hours = exact.map((x) => 1 + Math.floor(x))
  let left = total - hours.reduce((a, b) => a + b, 0)
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i)
  for (const o of order) {
    if (left <= 0) break
    hours[o.i]++
    left--
  }
  return units.map((u, i) => ({ ...u, hours: hours[i] }))
}

/** 쪽을 잘못 적은 단원 */
export function pageProblems(units: CourseUnit[]): string[] {
  const out: string[] = []
  units.forEach((u) => {
    if (u.pageFrom && !u.pageTo) out.push(`「${unitName(u)}」의 끝 쪽을 적어 주세요`)
    else if (u.pageTo && (!u.pageFrom || u.pageTo < u.pageFrom)) out.push(`「${unitName(u)}」의 시작 쪽과 끝 쪽을 확인해 주세요`)
  })
  const list = units.filter(paged)
  list.forEach((u, i) => {
    const hit = list.slice(i + 1).find((v) => v.pageFrom <= u.pageTo && u.pageFrom <= v.pageTo)
    if (hit) out.push(`「${unitName(u)}」와 「${unitName(hit)}」의 쪽이 겹칩니다`)
  })
  return out
}

/* ---------- 내 시간표에서 ---------- */

export function newClass(name = '', hours: number[] = [0, 0, 0, 0, 0]): CourseClass {
  return { id: newId('c'), name, hours, held: {}, marks: [], moved: {}, done: '' }
}

const isLesson = (s: MySlot | null): s is MySlot => !!s && !!s.subject && !!(s.cls || s.group) && !fixedOf(s)
const slotClass = (s: MySlot): string => s.cls || `${s.group}반`

export interface TtSubject {
  subject: string
  classes: { name: string; hours: number[] }[]
}

/** 내 시간표 → 과목마다 맡은 반과 요일별 시간 */
export function subjectsOfTimetable(my: MyTimetable | null): TtSubject[] {
  if (!my) return []
  const by = new Map<string, Map<string, number[]>>()
  my.grid.slice(0, 5).forEach((col, d) =>
    col.forEach((s) => {
      if (!isLesson(s)) return
      const m = by.get(s.subject) ?? new Map<string, number[]>()
      const h = m.get(slotClass(s)) ?? [0, 0, 0, 0, 0]
      h[d]++
      m.set(slotClass(s), h)
      by.set(s.subject, m)
    })
  )
  return [...by].map(([subject, m]) => ({
    subject,
    classes: [...m].map(([name, hours]) => ({ name, hours })).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
  }))
}

/**
 * 시간표에서 그 날만 바꾼 수업(교체 · 보강)을 반마다 옮겨 적는다.
 * 시간표 쪽 기록은 오래되면 지워지므로, 한번 옮긴 지난 날은 그대로 둔다(keepBefore 앞).
 */
export function applyDated(p: CoursePlan, base: MyTimetable | null, dated: DatedChanges, alias: Record<string, string>, keepBefore: string): CoursePlan {
  if (!base) return p
  const sub = p.subject.trim()
  // 과목 이름을 바꿔 보이는 경우 그 날만 바꾼 칸에는 원래 이름이 적혀 있을 수 있다
  const same = (s: MySlot): boolean => s.subject === sub || alias[s.subject] === sub
  const mine = subjectsOfTimetable(base).find((s) => s.subject === sub)
  if (!mine) return p
  const grids = Object.keys(dated)
    .filter((d) => d >= p.start && d <= p.end)
    .map((d) => ({ date: d, wd: dayIndex(d) }))
    .filter((d) => d.wd >= 0 && d.wd < base.grid.length)
    .map((d) => ({ ...d, col: withDated(base, mondayOf(d.date), dated).grid[d.wd] }))
  let touched = false
  const classes = p.classes.map((c) => {
    // 시간표에서 온 반만 — 손으로 적은 반은 어느 칸인지 알 수 없다
    if (!mine.classes.some((m) => m.name === c.name)) return c
    const moved: Record<string, number> = {}
    for (const [d, h] of Object.entries(c.moved)) if (d < keepBefore) moved[d] = h
    for (const g of grids) {
      const was = base.grid[g.wd].filter((s) => isLesson(s) && same(s) && slotClass(s) === c.name).length
      const now = g.col.filter((s) => !!s && same(s) && slotClass(s) === c.name).length
      if (was === now) delete moved[g.date]
      else moved[g.date] = Math.max(0, (g.wd < 5 ? (c.hours[g.wd] ?? 0) : 0) + now - was)
    }
    const key = (m: Record<string, number>): string => JSON.stringify(Object.entries(m).sort())
    if (key(moved) === key(c.moved)) return c
    touched = true
    return { ...c, moved }
  })
  return touched ? { ...p, classes } : p
}
