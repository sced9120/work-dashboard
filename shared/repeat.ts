import type { StepInput } from './work'
import type { WfEdge, WfNode, Workflow } from './types'
import { dayOfWeek, holidaysOfYear } from './holidays'
import { monthOrder } from './schedule'
import { nodeHeight } from './workflow'

/**
 * 되풀이 업무 (3.9.15~) — "매월 말 · 배움터지킴이 봉사비 지급 (3~12월)".
 *
 * 업무는 하나다. 달마다 할 일은 그 업무의 단계(날짜가 있는 한 줄)라서 알림 · 달력 · 기한이 그대로 읽고,
 * 한 달 것을 체크해도 다음 달 것은 남는다. 무엇이 언제 되풀이되는지는 settings 의 rep:<업무 id> 에 적는다.
 */
export interface Repeat {
  /** 연도 · 달 · 회차를 뺀 제목 — 같은 공문을 다시 넣었을 때 알아본다 */
  key: string
  title: string
  when: '초' | '중' | '말'
  /** 그 달의 며칠까지. 0 이면 마지막 날 */
  day: number
  /** 하는 달 (3월부터) */
  months: number[]
  /** "3월분" 을 4월에 하면 1 */
  lag: number
  /** 달마다의 이름에 '분' 을 붙이나 ("3월분 …") */
  share: boolean
  /** 한 번 할 때의 차례 */
  steps: string[]
}

export const repeatKeyOf = (taskId: number): string => `rep:${taskId}`
const ORIGIN = '반복'

const two = (n: number): string => String(n).padStart(2, '0')
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate()
export const schoolMonths = (list: number[]): number[] => [...new Set(list)].filter((m) => m >= 1 && m <= 12).sort((a, b) => monthOrder(a) - monthOrder(b))

/** 저장된 글을 되풀이 업무로. 깨졌으면 null */
export function readRepeat(raw: unknown): Repeat | null {
  let v: Partial<Repeat>
  try {
    v = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<Repeat>
  } catch {
    return null
  }
  if (!v || typeof v !== 'object' || !Array.isArray(v.months)) return null
  const months = schoolMonths(v.months.map(Number))
  const title = String(v.title ?? '').trim()
  if (!months.length || !title) return null
  const day = Math.round(Number(v.day))
  return {
    key: String(v.key ?? ''),
    title,
    when: v.when === '초' || v.when === '중' ? v.when : '말',
    day: day >= 1 && day <= 31 ? day : 0,
    months,
    lag: v.lag === 1 ? 1 : 0,
    share: !!v.share,
    steps: (Array.isArray(v.steps) ? v.steps : []).map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20)
  }
}

/* ---------- 이름 ---------- */

/** 3~12월 · 3~7월, 9~12월 · 3·5·10월 */
export function monthsText(months: number[]): string {
  const list = schoolMonths(months)
  const runs: number[][] = []
  for (const m of list) {
    const run = runs[runs.length - 1]
    if (run && monthOrder(m) === monthOrder(run[run.length - 1]) + 1) run.push(m)
    else runs.push([m])
  }
  if (runs.every((r) => r.length < 3)) return `${list.join('·')}월`
  return runs.map((r) => (r.length < 3 ? `${r.join('·')}월` : `${r[0]}~${r[r.length - 1]}월`)).join(', ')
}

export type Cycle = '매월' | '분기마다' | '학기마다' | '해마다'

export function cycleOf(months: number[]): Cycle {
  const at = schoolMonths(months).map(monthOrder)
  const gaps = at.slice(1).map((x, i) => x - at[i])
  if (at.length === 2 && at[0] < 6 && at[1] >= 6) return '학기마다'
  if (at.length >= 3 && gaps.every((g) => g === 3)) return '분기마다'
  if (at.length >= 3 && gaps.every((g) => g <= 2)) return '매월'
  return '해마다'
}

const WHEN = { 초: '초', 중: '중순', 말: '말' } as const

/** "매월 말" · "분기마다 월말" */
export function cycleText(r: Pick<Repeat, 'months' | 'when'>): string {
  const c = cycleOf(r.months)
  return c === '매월' ? `매월 ${WHEN[r.when]}` : `${c} 월${r.when}`
}

/** "매월 말 · 배움터지킴이 봉사비 지급 (3~12월)" */
export const repeatName = (r: Repeat): string => `${cycleText(r)} · ${r.title} (${monthsText(r.months)})`

/** 목록의 시기 칸 — 달을 읽는 다른 화면 · 예전 판이 첫 달로 알아보게 첫 달부터 적는다 */
export function repeatWhen(r: Repeat): string {
  const m = schoolMonths(r.months)
  return `${m[0]}월${m.length > 1 ? `~${m[m.length - 1]}월` : ''} · ${cycleText(r)}`
}

/** 그 달에 할 것의 이름 — "3월분 봉사비 지급" */
export function monthTitle(r: Repeat, month: number): string {
  if (!r.share) return `${month}월 ${r.title}`
  return `${((month - 1 - r.lag + 12) % 12) + 1}월분 ${r.title}`
}

/* ---------- 날짜 ---------- */

const holidays = new Map<number, Set<string>>()
function isOff(ymd: string): boolean {
  const y = Number(ymd.slice(0, 4))
  if (!holidays.has(y)) holidays.set(y, new Set(holidaysOfYear(y).map((h) => h.date)))
  const d = dayOfWeek(ymd)
  return d === 0 || d === 6 || holidays.get(y)!.has(ymd)
}

/** 주말 · 공휴일이면 앞 평일로 */
export function beforeOff(ymd: string): string {
  let t = Date.parse(`${ymd}T00:00:00Z`)
  let out = ymd
  while (isOff(out)) {
    t -= 86400000
    out = new Date(t).toISOString().slice(0, 10)
  }
  return out
}

/** 그 학년도 그 달의 기한. plain 은 옮기기 전 날 */
export function dueOf(r: Pick<Repeat, 'day'>, year: number, month: number): { ymd: string; plain: string } {
  const y = month >= 3 ? year : year + 1
  const last = lastDay(y, month)
  const plain = `${y}-${two(month)}-${two(r.day ? Math.min(r.day, last) : last)}`
  return { ymd: beforeOff(plain), plain }
}

/** 달마다의 단계. 오늘보다 앞선 달은 넣지 않는다 — 이미 지난 일이 '지남' 으로 쏟아지지 않게 */
export const repeatSteps = (r: Repeat, year: number, today: string): StepInput[] =>
  schoolMonths(r.months)
    .map((m) => ({ title: monthTitle(r, m), due_date: dueOf(r, year, m).ymd, origin: `${ORIGIN} ${m}` }))
    .filter((s) => s.due_date >= today)

/** 그 단계가 몇 월 것인지 (되풀이 업무의 단계가 아니면 0) */
export const repeatMonthOf = (origin: string): number => Number(/^반복 (\d{1,2})$/.exec(origin)?.[1] ?? 0)

/* ---------- 흐름도 ---------- */

export function againText(r: Pick<Repeat, 'months' | 'when'>): string {
  const c = cycleOf(r.months)
  if (c === '매월') return `다음 달 ${WHEN[r.when]}에 되풀이`
  return c === '분기마다' ? '다음 분기에 되풀이' : c === '학기마다' ? '다음 학기에 되풀이' : '다음 차례에 되풀이'
}

const W = 260
const GAP = 46

/** 달마다 늘어놓지 않고 하나로 — 이름 상자 · 한 번 할 때의 단계 · 처음으로 돌아가는 화살표 */
export function drawRepeat(r: Repeat, x = 150, top = 40, id = 'r'): Workflow {
  const nodes: WfNode[] = []
  const edges: WfEdge[] = []
  let y = top
  const put = (text: string, kind: WfNode['kind'], at = x): WfNode => {
    const n: WfNode = { id: `${id}${nodes.length}`, x: at, y, w: W, text, kind }
    nodes.push(n)
    y += nodeHeight(n) + GAP
    return n
  }
  const link = (from: WfNode, to: WfNode, label = ''): void => void edges.push({ id: `${id}e${edges.length}`, from: from.id, to: to.id, label })
  const head = put(repeatName(r), 'start')
  let last = head
  for (const s of r.steps.length ? r.steps : [r.title]) {
    const n = put(s, 'step')
    link(last, n)
    last = n
  }
  // 상자가 하나뿐이면 가는 화살표와 돌아오는 화살표가 겹친다 — 마무리 상자를 둔다
  if (nodes.length < 3) {
    const n = put('마친 달 체크', 'step')
    link(last, n)
    last = n
  }
  link(last, head, againText(r))
  return { nodes, edges }
}
