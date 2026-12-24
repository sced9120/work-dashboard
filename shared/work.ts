import type { Task } from './types'
import { titleKey, type TopicPins } from './topics'
import { stepsOf } from './workflow'

/**
 * 업무 · 단계 · 업무 묶음 (3.9.6~).
 *
 *  · 업무(tasks)  = 공문 · 기안문 하나, 끝낼 일 하나
 *  · 단계(task_steps) = 업무 안의 할 일 한 줄 — 날짜 · 완료 · 서식/붙임을 가질 수 있다
 *  · 업무 묶음 = 해마다 되풀이되는 일 (방과후학교 …). 업무 id → 묶음 이름 표(settings 의 topic_pins)가 정한다
 *
 * 절차 글(tasks.workflow)은 예전 판도 읽는 칸이라 단계를 고칠 때마다 함께 새로 써 둔다.
 */

export interface TaskStep {
  id: number
  task_id: number
  sort: number
  /** 할 일 한 줄 */
  title: string
  /** 이 단계의 날짜 YYYY-MM-DD ('' 이면 안 정함) */
  due_date: string
  done: number
  /** 체크한 때 YYYY-MM-DD HH:MM */
  done_at: string
  /** 서식 · 붙임 메모 (예: [붙임 1] 계획서 서식) */
  form_note: string
  /** 이 단계를 뽑은 문서의 문장 */
  source: string
  /** 작년 · 전임자의 날짜 — 참고만 하고 기한으로 치지 않는다 */
  ref_date: string
  /** 어디서 왔나: 절차 · 직접 · 틀 · 작년 · AI */
  origin: string
}

export type StepInput = { title: string } & Partial<Pick<TaskStep, 'due_date' | 'done' | 'form_note' | 'source' | 'ref_date' | 'origin'>>
export type StepPatch = Partial<Pick<TaskStep, 'title' | 'due_date' | 'done' | 'form_note' | 'ref_date'>>

/** 업무 자료 — 보관한 공문이거나, 이 PC 의 파일(자리만 기억하고 내용은 담지 않는다) */
export interface TaskFile {
  id: number
  task_id: number
  /** 어느 단계의 것인지 (0 = 업무 전체) */
  step_id: number
  /** doc 보관한 공문 · file 붙인 파일 · made 만든 문서 */
  kind: 'doc' | 'file' | 'made'
  /** 보관한 공문의 id (doc 일 때. 0 이면 원문을 지운 것) */
  ref_id: number
  name: string
  path: string
  added_at: string
}

export interface WorkMeta {
  /** 처음 적혀 있던 절차 글 그대로 */
  orig: string
  /** 예전 판에서 절차를 고쳐 단계가 바뀌었으면 바뀌기 전 단계가 남아 있다 */
  changed: boolean
  /** 전임자가 마친 업무 */
  was_done: number
}

/** 목록에 보일 단계 요약 */
export interface StepCount {
  task_id: number
  total: number
  done: number
  /** 아직 안 끝난 단계 가운데 가장 이른 날짜 ('' 없음) */
  next_due: string
  next_title: string
}

export const cleanLine = (s: unknown): string => (typeof s === 'string' ? s : s == null ? '' : String(s)).replace(/\s+/g, ' ').trim()

export const isYmd = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** 한 줄에 이어 적은 절차를 나눈다 — "가 → 나 → 다", "① 가 ② 나", "1. 가 2. 나". 아니면 그대로 한 단계 */
function splitOneLine(line: string): string[] {
  const arrows = line.split(/\s*(?:→|⇒|➔|➜|➡\uFE0F?|▶|►)\s*/).filter((x) => x.trim())
  if (arrows.length > 1) return arrows
  const circled = line.split(/(?=[①-⑳])/).filter((x) => x.trim())
  if (circled.length > 1 && circled.every((x, i) => i === 0 || /^[①-⑳]\s*\S/.test(x))) return circled
  const marks = [...line.matchAll(/(?:^|\s)(\d{1,2})[.)]\s+(?=[^\d\s])/g)]
  if (marks.length > 1 && marks[0].index === 0 && marks.every((m, i) => Number(m[1]) === i + 1)) {
    return marks.map((m, i) => line.slice(m.index, marks[i + 1]?.index ?? line.length))
  }
  return [line]
}

/** 절차 글 → 단계 제목들. 줄 하나가 단계 하나다. 글자가 없는 줄(---)은 뺀다 */
export function splitSteps(text: string): string[] {
  const raw = (text ?? '').split(/\r?\n/).filter((l) => l.trim())
  const lines = raw.length === 1 ? splitOneLine(raw[0].trim()) : raw
  return stepsOf(lines.join('\n'))
    .map(cleanLine)
    .filter((s) => /[\p{L}\p{N}]/u.test(s) && !/^\d{1,2}[.)]?$/.test(s))
}

/** 단계 → 예전 판도 읽는 절차 글 */
export const renderSteps = (steps: { title: string }[]): string => steps.map((s, i) => `${i + 1}. ${cleanLine(s.title)}`).join('\n')

/** 두 글이 얼마나 비슷한가 (0~1) — 두 글자씩 겹치는 정도 */
export function likeness(a: string, b: string): number {
  const pairs = (s: string): string[] => {
    const t = s.replace(/\s/g, '')
    return [...Array(Math.max(0, t.length - 1)).keys()].map((i) => t.slice(i, i + 2))
  }
  const pa = pairs(a)
  const pb = pairs(b)
  if (!pa.length || !pb.length) return 0
  const left = [...pb]
  let n = 0
  for (const x of pa) {
    const k = left.indexOf(x)
    if (k < 0) continue
    left.splice(k, 1)
    n++
  }
  return (2 * n) / (pa.length + pb.length)
}

/**
 * 절차 글이 바깥(예전 판 · 글 고치기)에서 바뀌었을 때, 새 줄마다 이어 쓸 지금 단계를 짝지어 준다.
 * 글이 같은 줄은 그 단계 그대로, 그 사이의 줄은 개수가 같으면 "고친 줄"로 보고 차례대로 짝짓는다.
 * 짝이 없는 줄은 새 단계(id 0), 짝을 못 찾은 단계는 지워진 것이다.
 */
export function matchSteps(steps: { id: number; title: string }[], titles: string[]): { id: number; title: string }[] {
  const out = titles.map((title) => ({ id: 0, title: cleanLine(title) }))
  const used = new Set<number>()
  // 1) 글이 같은 것 — 줄의 차례를 바꿨어도 찾는다
  for (const o of out) {
    const hit = steps.find((s) => !used.has(s.id) && cleanLine(s.title) === o.title)
    if (!hit) continue
    o.id = hit.id
    used.add(hit.id)
  }
  // 2) 앞뒤로 같은 단계 사이에 낀 줄 — 남은 단계 수와 같으면 고친 줄
  const at = new Map(steps.map((s, i) => [s.id, i]))
  let i = 0
  while (i < out.length) {
    if (out[i].id) {
      i++
      continue
    }
    let j = i
    while (j < out.length && !out[j].id) j++
    const from = i === 0 ? -1 : at.get(out[i - 1].id)!
    const to = j === out.length ? steps.length : at.get(out[j].id)!
    const gap = steps.slice(from + 1, Math.max(from + 1, to)).filter((s) => !used.has(s.id))
    if (gap.length === j - i) {
      gap.forEach((s, k) => {
        out[i + k].id = s.id
        used.add(s.id)
      })
    } else {
      // 줄 수가 다르면 글이 꽤 비슷한 것만 — 엉뚱한 단계의 날짜 · 완료 표시가 옮겨 붙지 않게
      for (const s of gap) {
        const best = out.slice(i, j).filter((o) => !o.id).map((o) => ({ o, v: likeness(s.title, o.title) })).sort((a, b) => b.v - a.v)[0]
        if (!best || best.v < 0.5) continue
        best.o.id = s.id
        used.add(s.id)
      }
    }
    i = j
  }
  return out
}

/* ---------- 기본 틀 ---------- */

export interface StepTemplate {
  id: string
  label: string
  hint: string
  steps: StepInput[]
}

export const STEP_TEMPLATES: StepTemplate[] = [
  {
    id: 'submit',
    label: '자료 제출',
    hint: '공문을 받아 자료를 만들어 내는 일',
    steps: [
      { title: '공문 확인 · 제출 양식 받기' },
      { title: '필요한 자료 모으기 (담당 선생님께 요청)' },
      { title: '제출 자료 작성', form_note: '제출 양식' },
      { title: '내부결재' },
      { title: '공문으로 제출' }
    ]
  },
  {
    id: 'event',
    label: '행사',
    hint: '계획부터 결과 보고까지',
    steps: [
      { title: '행사 계획 세우기 · 내부결재', form_note: '운영 계획서' },
      { title: '장소 · 예산 · 물품 준비 (품의)' },
      { title: '학생 · 학부모 안내', form_note: '가정통신문 · 신청서' },
      { title: '안전 계획 · 역할 나누기' },
      { title: '행사 진행' },
      { title: '비용 정산' },
      { title: '결과 보고', form_note: '결과 보고서' }
    ]
  },
  {
    id: 'committee',
    label: '위원회',
    hint: '소집 · 회의 · 회의록 · 통지',
    steps: [
      { title: '안건 · 일정 정하기' },
      { title: '개최 계획 내부결재' },
      { title: '위원에게 소집 알림', form_note: '개최 안내문' },
      { title: '회의 자료 준비', form_note: '안건지 · 등록부' },
      { title: '회의 열기' },
      { title: '회의록 작성 · 결재', form_note: '회의록' },
      { title: '결과 알림 · 후속 처리' }
    ]
  },
  {
    id: 'year',
    label: '계획–운영–정산',
    hint: '한 해 · 한 학기 이어지는 사업',
    steps: [
      { title: '수요 조사' },
      { title: '운영 계획 세우기', form_note: '운영 계획서' },
      { title: '학교운영위원회 심의 (해당하면)' },
      { title: '내부결재 · 안내' },
      { title: '운영 · 중간 점검' },
      { title: '예산 정산' },
      { title: '결과 보고', form_note: '결과 보고서' }
    ]
  }
]

/* ---------- 작년 것 ---------- */

/** 제목의 연도를 새 학년도로 옮긴다. "2026학년도 …" → "2027학년도 …" */
export function shiftTitleYear(title: string, by: number): string {
  if (!by) return title
  return title.replace(/(?<!\d)(20\d{2})(?=\s*(?:학년도|년도|학년|년|\.))/g, (y) => String(Number(y) + by))
}

/** 참고 날짜(작년 · 전임자의 날짜)의 달 · 날이 다음에 돌아오는 때. 지난 지 한 달이 안 됐으면 올해 것으로 본다 */
export function nextOf(ref: string, today: string): string {
  if (!isYmd(ref) || !isYmd(today)) return ''
  const m = Number(ref.slice(5, 7))
  const at = (y: number): string => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return `${y}-${ref.slice(5, 7)}-${String(Math.min(Number(ref.slice(8, 10)), last)).padStart(2, '0')}`
  }
  const y = Number(today.slice(0, 4))
  return daysLeft(at(y), today) < -30 ? at(y + 1) : at(y)
}

/**
 * 이 업무의 지난 것 — same 은 해마다 되풀이되는 같은 업무(연도만 다른 제목), bundle 은 같은 묶음의 지난 학년도 업무.
 * 학년도를 매기지 않은 업무는 제목이 같고 먼저 넣은 것만 지난 것으로 본다.
 */
export function pastOf(task: Task, tasks: Task[], pins: TopicPins, thisYear: number): { same: Task[]; bundle: Task[] } {
  const year = task.school_year || thisYear
  const key = titleKey(task.title)
  const past = tasks.filter((t) => t.id !== task.id)
  const older = (t: Task): boolean => t.school_year > 0 && t.school_year < year
  const same = past.filter((t) => key && titleKey(t.title) === key && (older(t) || (!t.school_year && t.id < task.id)))
  const home = pins[String(task.id)]
  const bundle = past.filter((t) => older(t) && !!home && pins[String(t.id)] === home && !same.includes(t))
  const late = (a: Task, b: Task): number => b.school_year - a.school_year || b.id - a.id
  return { same: same.sort(late), bundle: bundle.sort(late) }
}

/** 작년 단계를 올해 업무로 — 체크는 풀고 날짜는 참고로만 */
export const carrySteps = (steps: TaskStep[]): StepInput[] =>
  steps.map((s) => ({ title: s.title, form_note: s.form_note, ref_date: s.due_date || s.ref_date, origin: '작년' }))

/** 오늘부터 며칠 남았나 (지났으면 음수) */
export function daysLeft(ymd: string, today: string): number {
  return Math.round((Date.parse(`${ymd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}

/** 업무 하나에 손으로 고쳐 둔 흐름도 */
export const taskFlowKey = (id: number): string => `wft:${id}`

/* ---------- 날짜가 있는 단계 — 오늘 · 이번 주 · 달력 · 알림이 함께 본다 (3.9.8~) ---------- */

/**
 * 날짜가 적힌 단계 한 줄. 따로 베껴 두지 않고 단계 표를 그대로 읽은 것이라, 어디서 고쳐도 모두 바뀐다.
 * 참고 날짜(ref_date — 작년 · 전임자의 날짜)만 있는 단계는 여기 들지 않는다.
 */
export interface DatedStep {
  id: number
  task_id: number
  task_title: string
  title: string
  due_date: string
  form_note: string
  done: number
  /** 업무 자체를 완료했으면 단계도 끝난 것으로 본다 */
  task_done: number
}

/** 지난 단계를 화면에 '지남' 으로 며칠까지 보일지. 더 오래된 것은 [절차 기한] 에 접어 둔다 */
export const LATE_DAYS = 30
/** 지난 단계를 며칠까지 알릴지 — 옛 공문을 올렸을 때 지난 날짜가 쏟아지지 않게 */
export const ALERT_LATE_DAYS = 3

export const stepOver = (s: DatedStep): boolean => !!s.done || !!s.task_done

/** 아직 안 끝난 단계 — 이른 날짜부터. 오래 지난 것은 뺀다 */
export const pendingSteps = (list: DatedStep[], today: string, lateDays = LATE_DAYS): DatedStep[] =>
  list
    .filter((s) => !stepOver(s) && isYmd(s.due_date) && daysLeft(s.due_date, today) >= -lateDays)
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id)

/** 알릴 단계 — 알림 날 수 안에 든 것과, 막 지난 것만 */
export const alertSteps = (list: DatedStep[], today: string, withinDays: number): DatedStep[] =>
  pendingSteps(list, today, ALERT_LATE_DAYS).filter((s) => daysLeft(s.due_date, today) <= withinDays)

/** 도우미에게 보일 단계 한 줄 */
export const stepForAi = (s: Pick<TaskStep, 'title' | 'due_date' | 'ref_date' | 'done' | 'form_note'>, i: number): string =>
  `${i + 1}. ${s.title}${[
    s.due_date && `기한 ${s.due_date}`,
    !s.due_date && s.ref_date && `지난번에는 ${s.ref_date} (참고만, 이번 기한 아님)`,
    s.done && '마침',
    s.form_note && `서식: ${s.form_note}`
  ]
    .filter(Boolean)
    .map((x) => ` · ${x}`)
    .join('')}`

/** 이 질문이 할 일 · 기한 · 단계에 관한 것인가 — 그럴 때만 다가오는 단계를 도우미에게 싣는다 */
export const asksDue = (q: string): boolean =>
  /기한|마감|단계|일정|할\s*일|해야|챙|급한|밀린|지난\s*것|언제|까지|오늘|내일|모레|(이번|다음)\s*(주|달|학기)|추가|넣어|등록/.test(q)

/* ---------- 도우미가 단계를 더할 업무 찾기 ---------- */

const flat = (s: string): string => s.replace(/[\s「」『』'"“”‘’()[\]·.,-]/g, '').toLowerCase()

/**
 * 도우미가 적은 업무 번호 · 이름으로 업무를 찾는다. 하나로 정해지지 않으면 null — 엉뚱한 업무에 넣지 않는다.
 * 번호가 맞아도 이름이 딴판이면 번호를 잘못 적은 것으로 보고 이름으로 다시 찾는다.
 */
export function findTask(id: number, name: string, tasks: Pick<Task, 'id' | 'title' | 'is_completed'>[]): { id: number; title: string } | null {
  const k = flat(name)
  const near = (title: string): boolean => {
    const t = flat(title)
    return !k || t.includes(k) || k.includes(t) || likeness(t, k) >= 0.5
  }
  const hit = tasks.find((t) => t.id === id)
  if (hit && near(hit.title)) return { id: hit.id, title: hit.title }
  if (!k) return null
  const open = tasks.filter((t) => t.is_completed !== 1)
  const same = open.filter((t) => flat(t.title) === k)
  const part = same.length ? same : open.filter((t) => flat(t.title) && (flat(t.title).includes(k) || k.includes(flat(t.title))))
  return part.length === 1 ? { id: part[0].id, title: part[0].title } : null
}

/* ---------- 단계에서 문서 만들기 ---------- */

/** 단계에서 만들 문서의 제목 — 서식 이름이 적혀 있으면 그것으로. 고쳐 쓰라고 채워 두는 첫 값이다 */
export function docTitleOf(taskTitle: string, step: { title: string; form_note: string }): string {
  const form = cleanLine(step.form_note.split(/[·,\n]/)[0].replace(/\[[^\]]*\]|〔[^〕]*〕/g, ' ').replace(/(서식|양식)\s*$/, ''))
  const what = form && !/^제출$/.test(form) ? form : cleanLine(step.title.replace(/\s*(작성|만들기|쓰기|세우기|준비)(\s*·.*)?$/, ''))
  const task = cleanLine(taskTitle)
  if (!what) return task
  if (flat(task).includes(flat(what))) return task
  // '방과후학교 운영' + '운영 계획서' → '방과후학교 운영 계획서'
  const first = what.split(' ')[0]
  return task.endsWith(` ${first}`) ? `${task}${what.slice(first.length)}` : `${task} ${what}`
}

/** 문서 내용 · 기안문의 [추가로 쓸 내용] 에 미리 적어 둘 것 */
export const docNoteOf = (taskTitle: string, step: { title: string; due_date: string; form_note: string }): string =>
  [`업무: ${cleanLine(taskTitle)}`, `이번에 할 일: ${cleanLine(step.title)}`, step.form_note && `서식 · 붙임: ${cleanLine(step.form_note)}`, step.due_date && `기한: ${step.due_date}`]
    .filter(Boolean)
    .join('\n')
