/**
 * 도우미가 "이렇게 넣을까요?" 하고 내미는 일감을 다룬다.
 *
 * 도우미는 말로만 답하지 않고, "9월 16일부터 11월 30일까지 매주 목요일 방과후
 * 1-7반" 같은 부탁을 받으면 실제로 넣을 것을 짜서 내민다. 다만 **스스로
 * 넣지는 않는다.** 사람이 목록을 보고 [넣기] 를 눌러야 들어간다.
 *
 * 여기 있는 것은 모두 **더하기**뿐이다. 지우거나 고치는 것은 도우미에게
 * 맡기지 않는다. 잘못 지우면 되돌릴 방법이 없기 때문이다.
 */

import type { CalEventInput, TaskInput } from './types'
import { findTask } from './work'
import { ATT_REASONS, ATT_TYPES } from './attendance'
import type { AttReason, AttType } from './attendance'
import { FLOW_CLOSE, FLOW_OPEN, readFlow, type FlowRead } from './flowspec'

/**
 * 도우미가 "이 양식에 맞춰 한글 파일로 만들까요?" 하고 내미는 부탁.
 * 양식의 어느 칸에 무엇을 넣을지는 화면에서 따로 정한다(양식 채우기와 같은 길).
 */
export interface DocRequest {
  /** 양식 이름. 비어 있으면 양식 없이 한글 기본 모양으로 만든다 */
  form: string
  fileName: string
  /** 양식에 담을 내용 전부 */
  content: string
}

/** 도우미가 적어 보낸 일감 하나 (펼치기 전) */
export interface AgentAction {
  kind: '일정' | '업무' | '출결' | '단계'
  title: string
  /* 단계 — 이미 있는 업무에 할 일 한 줄 */
  step?: { taskId: number; task: string; due: string; note: string }
  /* 출결 — 담임 반 출결 기록 (학생은 번호로) */
  att?: AttInput
  /* 일정 */
  from?: string
  to?: string
  /** 0=일 … 6=토. 있으면 그 기간 안의 이 요일마다 하루짜리로 펼친다 */
  weekdays?: number[]
  time?: string
  color?: string
  remind?: boolean
  memo?: string
  /* 업무 */
  when?: string
  steps?: string
  points?: string
}

/** 펼친 뒤 실제로 넣을 한 건 */
export interface PlanItem {
  kind: '일정' | '업무' | '출결' | '단계'
  /** 화면에 보일 한 줄 */
  label: string
  event?: CalEventInput
  task?: TaskInput
  att?: AttInput
  step?: StepPlan
  /** 넣을 수 없는 까닭 — 있으면 고를 수 없고 넣지도 않는다 */
  bad?: string
}

/** 이미 있는 업무에 더할 단계. taskId 는 placeSteps 가 실제 업무를 찾아 채운다 */
export interface StepPlan {
  taskId: number
  task: string
  title: string
  due: string
  note: string
}

/** 도우미가 넣자고 내민 출결 한 건 */
export interface AttInput {
  date: string
  no: number
  type: AttType
  reason: AttReason
  note: string
}

/** 한 번에 만들 수 있는 최대 건수. 실수로 몇 년치가 쏟아지지 않게 막는다. */
export const PLAN_LIMIT = 200

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DAY_RE.test(v)) return false
  const d = new Date(`${v}T00:00:00`)
  return !Number.isNaN(d.getTime()) && v === ymd(d)
}

function ymd(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** "2026-09-17" → "9. 17.(목)" */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00`)
  return `${d.getMonth() + 1}. ${d.getDate()}.(${WEEKDAY_NAMES[d.getDay()]})`
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

/**
 * 도우미가 보낸 JSON 한 덩어리를 일감으로 읽는다.
 *
 * 모델이 칸 이름을 조금씩 다르게 적거나 요일을 "목"·"목요일"·4 로 적는 일이
 * 있어 넉넉히 받아 준다. 대신 날짜처럼 틀리면 곤란한 것은 깐깐하게 본다.
 */
export function parseActions(raw: unknown): AgentAction[] {
  const box = raw as { 할일?: unknown }
  const list = Array.isArray(box?.할일) ? box.할일 : Array.isArray(raw) ? raw : []
  const out: AgentAction[] = []

  for (const item of list) {
    const o = item as Record<string, unknown>
    if (str(o.종류) === '출결') {
      const no = Math.floor(Number(o.번호))
      const type = str(o.구분) as AttType
      if (!isDay(o.날짜) || !(no >= 1 && no <= 99) || !(ATT_TYPES as readonly string[]).includes(type)) continue
      const reason = ((ATT_REASONS as readonly string[]).includes(str(o.사유)) ? str(o.사유) : '기타') as AttReason
      out.push({ kind: '출결', title: `${no}번 ${type}`, att: { date: o.날짜 as string, no, type, reason, note: str(o.메모).slice(0, 200) } })
      continue
    }
    if (str(o.종류) === '단계') {
      const title = str(o.제목).replace(/\s+/g, ' ')
      const taskId = Math.floor(Number(o.업무번호)) || 0
      const task = str(o.업무)
      if (!title || (!taskId && !task)) continue
      out.push({ kind: '단계', title, step: { taskId, task, due: isDay(o.날짜) ? (o.날짜 as string) : '', note: str(o.서식).slice(0, 200) } })
      continue
    }
    const kind = str(o.종류) === '업무' ? '업무' : '일정'
    const title = str(o.제목)
    if (!title) continue

    if (kind === '업무') {
      out.push({
        kind,
        title,
        when: str(o.시기) || '수시',
        steps: str(o.절차),
        points: str(o.포인트)
      })
      continue
    }

    const from = isDay(o.시작일) ? (o.시작일 as string) : ''
    if (!from) continue
    const to = isDay(o.종료일) && (o.종료일 as string) >= from ? (o.종료일 as string) : from

    out.push({
      kind,
      title,
      from,
      to,
      weekdays: readWeekdays(o.요일),
      time: /^\d{1,2}:\d{2}$/.test(str(o.시각)) ? str(o.시각) : '',
      color: str(o.색) || 'blue',
      remind: o.기한 === true,
      memo: str(o.메모)
    })
  }
  return out
}

/** "목", "목요일", 4 를 모두 4(목) 로 읽는다 */
function readWeekdays(v: unknown): number[] {
  const arr = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]
  const out: number[] = []
  for (const one of arr) {
    if (typeof one === 'number' && one >= 0 && one <= 6) {
      out.push(one)
      continue
    }
    const s = str(one).replace(/요일$/, '')
    const i = WEEKDAY_NAMES.indexOf(s)
    if (i >= 0) out.push(i)
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

/**
 * 일감 하나를 실제로 넣을 건수로 펼친다.
 *
 * 요일이 적혀 있으면 기간 안의 그 요일마다 하루짜리 일정을 만든다.
 * "9월 16일부터 11월 30일까지 매주 목요일" 이 그것이다. 요일이 없으면
 * 시작일부터 종료일까지 이어지는 일정 한 건이다.
 */
export function expandAction(a: AgentAction): PlanItem[] {
  if (a.kind === '출결') {
    if (!a.att) return []
    const x = a.att
    return [{ kind: '출결', label: `${dayLabel(x.date)} · ${x.no}번 ${x.type}(${x.reason})${x.note ? ` — ${x.note}` : ''}`, att: x }]
  }
  if (a.kind === '단계') {
    if (!a.step) return []
    const step = { ...a.step, title: a.title }
    return [{ kind: '단계', label: stepLabel(step), step }]
  }
  if (a.kind === '업무') {
    return [
      {
        kind: '업무',
        label: `${a.when || '수시'} · ${a.title}`,
        task: {
          title: a.title,
          task_date_display: a.when || '수시',
          task_date_raw: '',
          task_type: '도우미가 넣음',
          workflow: a.steps ?? '',
          draft_full: '',
          key_points: a.points ?? '',
          filename: '',
          is_completed: 0,
          document_id: 0
        }
      }
    ]
  }

  const from = a.from ?? ''
  const to = a.to || from
  if (!from) return []

  const base = {
    start_time: a.time ?? '',
    title: a.title,
    content: a.memo ?? '',
    color: a.color || 'blue',
    remind: a.remind ? 1 : 0,
    done: 0
  }

  // 요일을 안 적었으면 시작일부터 종료일까지 이어지는 한 건
  if (!a.weekdays?.length) {
    const label =
      to !== from
        ? `${dayLabel(from)} ~ ${dayLabel(to)} · ${a.title}`
        : `${dayLabel(from)} · ${a.title}`
    return [{ kind: '일정', label, event: { ...base, event_date: from, end_date: to } }]
  }

  const out: PlanItem[] = []
  const cur = new Date(`${from}T00:00:00`)
  const end = new Date(`${to}T00:00:00`)
  while (cur <= end && out.length < PLAN_LIMIT) {
    if (a.weekdays.includes(cur.getDay())) {
      const day = ymd(cur)
      out.push({
        kind: '일정',
        label: `${dayLabel(day)} · ${a.title}`,
        event: { ...base, event_date: day, end_date: day }
      })
    }
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

const stepLabel = (s: StepPlan): string => `${s.due ? dayLabel(s.due) : '날짜 없음'} · ${s.title} → 「${s.task || '업무'}」`

/** 단계를 넣을 업무를 실제 업무에서 찾는다. 하나로 정해지지 않으면 넣지 못하게 표시한다 — 엉뚱한 업무에 들어가지 않게 */
export function placeSteps(plan: PlanItem[], tasks: { id: number; title: string; is_completed: number }[]): PlanItem[] {
  return plan.map((p) => {
    if (!p.step) return p
    const t = findTask(p.step.taskId, p.step.task, tasks)
    if (!t) return { ...p, bad: '어느 업무인지 찾지 못했습니다' }
    const step = { ...p.step, taskId: t.id, task: t.title }
    return { ...p, step, label: stepLabel(step) }
  })
}

/** 일감 여럿을 한 목록으로 펼친다 */
export function buildPlan(actions: AgentAction[]): PlanItem[] {
  const out: PlanItem[] = []
  for (const a of actions) {
    for (const item of expandAction(a)) {
      if (out.length >= PLAN_LIMIT) return out
      out.push(item)
    }
  }
  return out
}

/* ---------- 도우미 답에서 일감 묶음을 떼어 낸다 ---------- */

/**
 * 답 안에 끼워 보내는 표시.
 *
 * ```json 같은 흔한 표시를 쓰면 도우미가 코드를 설명할 때와 헷갈린다.
 * 사람이 쓸 일 없는 표시를 골랐다.
 */
const OPEN = '<<<할일'
const CLOSE = '할일>>>'

/**
 * 문서 묶음은 JSON 이 아니라 "머리글: 값" 몇 줄과 자유로운 본문으로 받는다.
 * 회의록처럼 여러 줄짜리 긴 글을 JSON 문자열로 적게 하면 줄바꿈·따옴표를 자주 깨뜨린다.
 */
const DOC_OPEN = '<<<문서'
const DOC_CLOSE = '문서>>>'

export interface SplitAnswer {
  /** 사람에게 보여 줄 말 */
  text: string
  actions: AgentAction[]
  /** 첫 문서 (예전 화면과 맞추려고 남겨 둠) */
  doc?: DocRequest
  /** 답에 붙은 문서 묶음 모두 — 두 문서를 한꺼번에 부탁받으면 둘 */
  docs: DocRequest[]
  /** 말로 부탁한 워크플로우 (3.9.11~) */
  flow?: FlowRead
}

/** 한 답에 문서 묶음은 이만큼까지 */
export const MAX_DOCS = 4

/** 답에서 묶음 하나를 떼어 낸다. 닫는 표시가 없으면 여는 표시 뒤를 모두 버린다. */
function cut(answer: string, open: string, close: string): { text: string; body: string | null } {
  const s = answer.indexOf(open)
  if (s < 0) return { text: answer, body: null }
  const e = answer.indexOf(close, s)
  if (e < 0) return { text: answer.slice(0, s), body: null }
  return {
    text: `${answer.slice(0, s)}${answer.slice(e + close.length)}`,
    body: answer.slice(s + open.length, e)
  }
}

/**
 * "양식: …" "파일이름: …" 뒤에 "내용:" 부터 끝까지가 본문이다.
 * "내용:" 줄을 빠뜨렸으면 머리글 줄 뒤를 모두 본문으로 본다 — 묶음을 버려 카드가 안 뜨는 일을 막는다.
 */
export function parseDocBlock(body: string): DocRequest | null {
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  let form = ''
  let fileName = ''
  let at = -1
  let lastHead = -1
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(양식|파일\s*이름|내용|본문)\s*[:：]\s*(.*)$/.exec(lines[i])
    if (!m) {
      if (lines[i].trim() && lastHead >= 0) break
      continue
    }
    const key = m[1].replace(/\s/g, '')
    if (key === '양식') form = m[2].trim().replace(/^['"‘“「[]|['"’”」\]]$/g, '')
    else if (key === '파일이름') fileName = m[2].trim()
    else {
      at = i
      lines[i] = m[2]
      break
    }
    lastHead = i
  }
  if (at < 0) at = lastHead + 1
  const content = lines.slice(at).join('\n').trim()
  if (!content) return null
  return { form: /^(없음|없이|-)$/.test(form) ? '' : form, fileName, content }
}

/** 도우미 답을 "보여 줄 말" 과 "내밀 일감·문서" 로 가른다 */
export function splitAnswer(answer: string): SplitAnswer {
  const docs: DocRequest[] = []
  let rest = answer
  for (let k = 0; k < MAX_DOCS * 2; k++) {
    const d = cut(rest, DOC_OPEN, DOC_CLOSE)
    if (d.body === null) {
      rest = d.text
      break
    }
    const doc = parseDocBlock(d.body)
    if (doc && docs.length < MAX_DOCS) docs.push(doc)
    rest = d.text
  }
  const f = cut(rest, FLOW_OPEN, FLOW_CLOSE)
  const flow = f.body === null ? undefined : readFlow(f.body)
  const a = cut(f.text, OPEN, CLOSE)
  let actions: AgentAction[] = []
  if (a.body !== null) {
    try {
      actions = parseActions(JSON.parse(a.body.trim()))
    } catch {
      // 깨진 묶음은 없는 셈 친다. 말만 보여 주면 사람이 다시 부탁할 수 있다.
    }
  }
  return { text: a.text.trim(), actions, docs, ...(docs[0] ? { doc: docs[0] } : {}), ...(flow ? { flow } : {}) }
}

/** 도우미에게 알려 줄 한글 파일 만드는 법. forms 는 쓸 수 있는 양식 이름들 */
export function docGuide(forms: string[]): string {
  const list = forms.length ? forms.map((f) => `「${f}」`).join(', ') : '(넣어 둔 양식이 없습니다)'
  return `[한글 파일 만들어 드리기]

담당자가 "양식에 맞춰 만들어 줘", "한글 파일로 만들어 줘" 처럼 **문서 파일을 부탁**하면,
답 끝에 아래 묶음을 붙이세요. **문서 하나에 묶음 하나**입니다 — 두 문서를 부탁받으면 묶음 두 개를 이어 붙이세요(한 답에 ${MAX_DOCS}개까지). 화면에서 프로그램이 그 양식의 구성·글꼴·문단 모양을 틀로 삼아
이 내용으로 새 문서를 짜고, 담당자가 확인한 뒤 저장합니다. 당신이 파일을 직접 만드는 것이 아닙니다.

${DOC_OPEN}
양식: 학생선도위원회 회의록 양식
파일이름: 2026학년도 제10회 학생선도위원회 회의록
내용:
(양식을 채우는 데 필요한 내용을 여기에 모두 적습니다. 여러 줄로 자유롭게 씁니다)
${DOC_CLOSE}

- 쓸 수 있는 양식: ${list}
- "양식:" 에는 위 목록의 이름을 그대로 적으세요. 양식 없이 한글 파일만 원하면 "양식:" 을 비워 두세요.
- "내용:" 에는 새 문서에 담을 사실을 빠짐없이 적으세요. 일시·장소·참석자·대상·사안·결정 사항 같은 것입니다.
  회의 발언이나 안내문 본문처럼 긴 글이 들어가야 하면 그 글을 다 써 넣으세요.
- 양식의 칸이나 표 모양을 맞추려 애쓰지 마세요. 양식에 맞춰 문서를 짜는 일은 프로그램이 따로 합니다. 내용만 정확히 적으세요.
- 대화·올린 파일·참고 자료에 있는 사실만 쓰세요. 모르는 것은 지어내지 말고 그냥 빼세요.
  "(   )", "○○○" 같은 빈자리 표시는 쓰지 마세요.
- 어느 양식인지, 무엇을 담을지 분명하지 않으면 묶음을 붙이지 말고 되물으세요.
- "만들겠습니다", "준비했습니다" 라고 말했으면 **반드시 묶음을 붙이세요.** 묶음이 없으면 화면에 파일 카드가 뜨지 않습니다.
- 앞에서 만든 문서를 고쳐 달라고 하면, 고친 내용 전체로 그 문서의 묶음을 다시 붙이세요. 대화 앞쪽의
  [이 답에서 내민 한글 파일] 이 앞서 만든 문서입니다.
- 시나리오 · 회의록의 말하는 사람(위원장 · 인성부장 · 위원 등)은 양식 그대로 쓰세요. 대화 상대를 '담당자' 라고 부르는 것과 헷갈려
  문서 속 직함을 '담당자' 로 바꾸지 마세요.
- 문단 앞에 "(가운데 · 24pt · 굵게)" 같은 모양 설명을 쓰지 마세요.
- 쓸 수 있는 양식이 없는데 양식을 원하면, [학교 문서 만들기 → 우리 학교 한글 양식] 에서 넣거나
  [파일] 로 한글 파일을 올려 달라고 안내하세요. 양식 없이도 만들 수 있다고 함께 알려 주세요.`
}

/** 도우미에게 알려 줄 일감 적는 법 */
export function actionGuide(today: string): string {
  return `[할 일 넣어 드리기]

담당자가 "넣어 줘", "등록해 줘", "잡아 줘" 처럼 **실제로 적어 두기를 부탁**하면,
답 끝에 아래 묶음을 하나만 붙이세요. 붙이면 화면에 목록이 뜨고, 담당자가
확인하고 누를 때 비로소 들어갑니다. 당신이 직접 넣는 것이 아닙니다.

${OPEN}
{"할일":[{"종류":"일정","제목":"방과후 1-7반","시작일":"2026-09-16","종료일":"2026-11-30","요일":["목"],"시각":"","색":"blue","기한":false,"메모":""}]}
${CLOSE}

- 오늘은 ${today} 입니다. "다음 주 화요일" 같은 말은 **YYYY-MM-DD 로 바꿔** 적으세요.
- "매주 목요일" 처럼 되풀이하는 것은 날짜를 하나하나 적지 말고 **"요일"** 에 적으세요.
  기간 안의 그 요일마다 프로그램이 알아서 펼칩니다.
- 하루짜리면 시작일과 종료일을 같게, 여러 날에 걸치면 다르게 적습니다.
- 업무 로드맵에 넣는 것이면 {"종류":"업무","제목":"","시기":"9월 3주","절차":"","포인트":""} 입니다.
- **이미 있는 업무에 할 일(단계)을 더하는 것**이면 {"종류":"단계","업무번호":12,"업무":"업무 제목","제목":"할 일 한 줄","날짜":"${today}","서식":""} 입니다.
  업무번호와 제목은 참고 자료에 있는 그대로 적으세요. 날짜 · 서식은 모르면 비워 둡니다. 참고 자료에 없는 업무이거나 비슷한 업무가 여럿이면 묶음을 붙이지 말고 되물으세요.
- 색은 blue·green·orange·red·purple·gray 중 하나입니다.
- 담임 반 **출결 기록**에 넣는 것이면 {"종류":"출결","날짜":"${today}","번호":7,"구분":"결석","사유":"질병","메모":""} 입니다.
  구분은 결석·지각·조퇴·결과, 사유는 질병·미인정·기타·출석인정 중 하나. 학생은 **번호**로 적습니다(번호를 모르면 되물으세요).
- **날짜나 제목이 분명하지 않으면 묶음을 붙이지 말고 되물으세요.**
- 지우거나 고치는 일은 할 수 없습니다. 부탁받으면 어디서 직접 하면 되는지 알려 주세요.
- 묻기만 하는 질문에는 묶음을 붙이지 마세요.`
}
