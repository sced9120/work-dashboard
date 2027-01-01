/**
 * 인수인계 브리핑.
 *
 * 프로그램에 쌓인 것을 모아 **사람이 읽는 한 편의 글**로 엮는다.
 *
 * 지금까지는 다음 담당자에게 .db 파일 하나를 건네주고 "열어 보세요" 하는 것이
 * 전부였다. 받은 사람은 업무 400건과 공문 346건 앞에서 어디부터 봐야 할지
 * 알 수 없다. 이 글이 그 첫 장이 된다.
 *
 * AI를 쓰지 않는다. 이미 적어 둔 것을 차례대로 엮을 뿐이라 공짜이고 즉시 나오며,
 * 인터넷이 막힌 학교 컴퓨터에서도 된다.
 */

import type { Task, Workflow } from '../../shared/types'
import { schoolYearLabel } from '../../shared/types'
import * as db from './db'
import { cycleText } from '../../shared/repeat'
import { monthOrder, monthOf, weekOf } from '../../shared/schedule'
import type { TaskStep } from '../../shared/work'

export interface BriefingInput {
  /** 이 학년도의 자료만 담는다. 0 이면 전부 */
  year: number
  /** 넘겨주는 사람 이름 (선택) */
  from: string
  /** 받는 사람 이름 (선택) */
  to: string
}

function line(n = 60): string {
  return '─'.repeat(n)
}

function heading(no: number, title: string): string {
  return `\n${no}. ${title}\n${line()}`
}

/** "3월 1주" 를 앞에 세워 시기 순으로 늘어놓는다 */
function byTime(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const om = monthOrder(monthOf(a.task_date_display)) - monthOrder(monthOf(b.task_date_display))
    if (om !== 0) return om
    const ow = weekOf(a.task_date_display) - weekOf(b.task_date_display)
    if (ow !== 0) return ow
    return a.title.localeCompare(b.title, 'ko')
  })
}

const koDay = (ymd: string): string => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`
/** 3월부터 이듬해 2월까지 차례로 늘어놓기 위한 값 */
const schoolDay = (ymd: string): string => String(monthOrder(Number(ymd.slice(5, 7)))).padStart(2, '0') + ymd.slice(8, 10)

const indent = (text: string, n: number): string =>
  text
    .split('\n')
    .filter((s) => s.trim())
    .map((s) => ' '.repeat(n) + s.trimEnd())
    .join('\n')

/** 단계 뒤에 붙는 날짜 · 서식 */
const stepTail = (s: TaskStep): string => {
  const bits = [s.due_date ? koDay(s.due_date) : s.ref_date ? `지난번 ${koDay(s.ref_date)}` : '', s.form_note ? `서식: ${s.form_note}` : ''].filter(Boolean)
  return bits.length ? ` (${bits.join(' · ')})` : ''
}

function flowOf(raw: string): string {
  try {
    return raw ? flowToText(JSON.parse(raw) as Workflow) : ''
  } catch {
    return ''
  }
}

/** 그림으로 그린 흐름도를 글로 편다 */
function flowToText(wf: Workflow): string {
  if (!wf.nodes.length) return ''
  const name = new Map(wf.nodes.map((n) => [n.id, n.text.replace(/\s+/g, ' ').trim()]))
  const out: string[] = []

  // 들어오는 화살표가 없는 상자를 시작으로 본다
  const hasIncoming = new Set(wf.edges.map((e) => e.to))
  const starts = wf.nodes.filter((n) => !hasIncoming.has(n.id))
  const seen = new Set<string>()

  const walk = (id: string, depth: number): void => {
    if (seen.has(id) || depth > 40) return
    seen.add(id)
    out.push(`${'   '.repeat(Math.min(depth, 6))}${depth === 0 ? '▶' : '└'} ${name.get(id) ?? ''}`)
    for (const e of wf.edges.filter((x) => x.from === id)) {
      if (e.label.trim()) out.push(`${'   '.repeat(Math.min(depth + 1, 6))}  (${e.label.trim()})`)
      walk(e.to, depth + 1)
    }
  }

  for (const s of starts) walk(s.id, 0)
  // 화살표로 이어지지 않은 외톨이 상자도 빠뜨리지 않는다
  for (const n of wf.nodes) if (!seen.has(n.id)) out.push(`▶ ${name.get(n.id) ?? ''}`)
  return out.join('\n')
}

/**
 * 인수인계서 초안을 짠다.
 *
 * 자료가 없는 자리는 지어내지 않고 "(적어 주세요)" 로 남긴다.
 * 넘겨주는 사람이 마지막에 손으로 채워야 할 곳이 어디인지 보이게 하려는 것이다.
 */
export function buildBriefing(input: BriefingInput): string {
  const job = db.getSetting('job_title', '') || '담당 업무'
  const school = db.getSetting('school_name', '')
  const roster = db.getSetting('duty_roster', '')
  const today = new Date()
  const stamp = `${today.getFullYear()}. ${today.getMonth() + 1}. ${today.getDate()}.`

  const all = db.listTasks()
  const tasks = input.year ? all.filter((t) => t.school_year === input.year) : all
  const docs = db.listDocs()
  const yearDocs = input.year ? docs.filter((d) => d.school_year === input.year) : docs

  const out: string[] = []

  /* ── 표지 ── */
  out.push(line(70))
  out.push(`  ${job} 업무 인수인계서`)
  if (school) out.push(`  ${school}`)
  out.push(`  ${input.year ? schoolYearLabel(input.year) + ' · ' : ''}${stamp}`)
  out.push(line(70))
  out.push('')
  out.push(`  인계자 : ${input.from || '(   )'}`)
  out.push(`  인수자 : ${input.to || '(   )'}`)
  out.push('')

  /* ── 1. 이 업무는 ── */
  out.push(heading(1, '이 업무는 어떤 일인가'))
  out.push('')
  out.push('(이 업무를 처음 맡는 사람에게 한 문단으로 설명해 주세요.)')
  out.push('')
  if (roster.trim()) {
    out.push('업무분장표에 적힌 내용:')
    out.push(
      roster
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20)
        .map((s) => `  · ${s}`)
        .join('\n')
    )
    out.push('')
  }
  out.push(`한 해 동안 처리한 일 : ${tasks.length}건`)
  out.push(`보관된 공문 원문     : ${yearDocs.length}건`)

  /* ── 2. 연간 흐름 ── */
  out.push(heading(2, '한 해가 이렇게 돌아갑니다'))
  const months = new Map<number, Task[]>()
  for (const t of tasks) {
    for (const m of t.repeat?.months ?? [monthOf(t.task_date_display)]) {
      if (!months.has(m)) months.set(m, [])
      months.get(m)!.push(t)
    }
  }
  const ordered = [...months.keys()].sort((a, b) => monthOrder(a) - monthOrder(b))
  if (!ordered.length) {
    out.push('\n(등록된 업무가 없습니다.)')
  } else {
    for (const m of ordered) {
      const label = m === 99 ? '수시 · 시기 미정' : `${m}월`
      out.push(`\n[${label}]`)
      for (const t of byTime(months.get(m)!)) {
        out.push(`  · ${t.repeat ? cycleText(t.repeat) : t.task_date_display} ${t.title}`)
      }
    }
  }

  /* ── 3. 업무 묶음마다 — 단계 · 요령 · 흐름도 ── */
  out.push(heading(3, '업무 묶음마다 하는 일과 순서'))
  const pins = db.loadBundles().pins
  const drawn = new Map(db.settingsByPrefix('wf:').map((r) => [r.key.slice(3), flowOf(r.value)]))
  const written = new Map(db.settingsByPrefix('flow:').map((r) => [r.key.slice(5), r.value.trim()]))
  const own = new Map(db.settingsByPrefix('wft:').map((r) => [Number(r.key.slice(4)), flowOf(r.value)]))
  const steps = new Map(tasks.map((t) => [t.id, db.listSteps(t.id)]))

  const bundles = new Map<string, Task[]>()
  for (const t of byTime(tasks)) {
    const name = pins[String(t.id)] ?? '기타'
    bundles.set(name, [...(bundles.get(name) ?? []), t])
  }
  // 업무는 없고 흐름도만 남은 묶음도 — 그려 둔 것이 빠지지 않게
  for (const name of [...drawn.keys(), ...written.keys()]) {
    if (!bundles.has(name) && (drawn.get(name) || written.get(name))) bundles.set(name, [])
  }
  if (!bundles.size) out.push('\n(등록된 업무가 없습니다. [내 업무 → 업무]에 업무와 단계를 적어 두면 여기 실립니다.)')

  for (const [name, list] of bundles) {
    out.push(`\n■ ${name}${list.length ? ` (업무 ${list.length}건)` : ''}`)
    if (drawn.get(name)) out.push('\n  한 해 흐름도', indent(drawn.get(name)!, 2))
    if (written.get(name)) out.push('\n  적어 둔 흐름', indent(written.get(name)!, 2))
    for (const t of list) {
      out.push(`\n  ▣ ${t.title}${t.task_date_display ? ` [${t.task_date_display}]` : ''}`)
      const mine = steps.get(t.id) ?? []
      if (mine.length) out.push(...mine.map((s, i) => `     ${i + 1}. ${s.title}${stepTail(s)}`))
      else if (t.workflow.trim()) out.push(indent(t.workflow, 5))
      if (own.get(t.id)) out.push('     흐름도', indent(own.get(t.id)!, 5))
      if (t.key_points.trim()) out.push('     요령 · 주의할 점', indent(t.key_points, 7))
    }
  }

  /* ── 4. 기한 ── */
  out.push(heading(4, '놓치면 안 되는 기한'))
  const dated = tasks
    .flatMap((t) => (steps.get(t.id) ?? []).map((s) => ({ t, s, day: s.due_date || s.ref_date })))
    .filter((x) => x.day)
    .sort((x, y) => schoolDay(x.day).localeCompare(schoolDay(y.day)))
  if (!dated.length) {
    out.push('\n(날짜를 적어 둔 단계가 없습니다.)')
  } else {
    out.push('\n지난 날짜입니다. 새 학년도의 날짜는 공문으로 다시 확인하세요.\n')
    for (const x of dated) out.push(`  · ${koDay(x.day)} ${x.s.title} — ${x.t.title}`)
  }

  /* ── 5. 공문 목록 ── */
  out.push(heading(5, '보관된 공문'))
  if (!yearDocs.length) {
    out.push('\n(보관된 공문이 없습니다.)')
  } else {
    out.push('\n프로그램의 [통합 검색]에서 원문을 그대로 찾아볼 수 있습니다.\n')
    const sorted = [...yearDocs].sort((a, b) => (a.doc_date || '9999').localeCompare(b.doc_date || '9999'))
    for (const d of sorted.slice(0, 200)) {
      out.push(`  ${(d.doc_date || '날짜미상').padEnd(12)} ${d.filename}`)
    }
    if (sorted.length > 200) out.push(`\n  … 그 밖에 ${sorted.length - 200}건`)
  }

  /* ── 6. 손으로 채울 곳 ── */
  out.push(heading(6, '자료가 있는 곳 · 협조 부서'))
  out.push('')
  out.push('  문서함 / 공유 폴더 : (   )')
  out.push('  나이스 메뉴        : (   )')
  out.push('  협조 부서와 담당자 : (   )')
  out.push('  외부 기관 연락처   : (   )')
  out.push('')

  out.push(heading(7, '넘겨주는 사람이 꼭 하고 싶은 말'))
  out.push('')
  out.push('  (   )')
  out.push('')
  out.push(line(70))
  out.push('  이 문서는 오르빗이 자동으로 엮은 초안입니다.')
  out.push('  빈칸을 채우고 손봐서 넘겨주세요.')
  out.push(line(70))

  return out.join('\n')
}
