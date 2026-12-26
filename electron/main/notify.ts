/**
 * 기한이 다가오면 윈도우 알림을 띄운다.
 *
 * 알림은 프로그램이 켜져 있어야 뜬다. 그래서 트레이 상주와 시작 시 자동 실행이
 * 함께 있어야 실제로 쓸모가 있다. 셋 다 기본은 꺼져 있고 [설정]에서 켠다.
 */

import { app, Notification } from 'electron'
import * as db from './db'
import { loadLocalSettings } from './secrets'
import { alertSteps } from '../../shared/work'
import { ATT_PROOF_DAYS_KEY, ATT_RECORDS_KEY, proofTitle, proofTodos, readProofDays, readRecords } from '../../shared/attendance'

/** 켜져 있는 동안 몇 시간마다 다시 살펴볼지 */
const RECHECK_HOURS = 6

/** 같은 기한을 하루에 여러 번 알리지 않도록 기억해 둔다. (id-날짜) */
const alreadyNotified = new Set<string>()

let timer: NodeJS.Timeout | null = null

function todayStamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dayLabel(due: string): string {
  const target = new Date(`${due}T00:00:00`)
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const left = Math.round((target.getTime() - midnight.getTime()) / 86400000)
  if (left === 0) return '오늘까지'
  if (left < 0) return `${-left}일 지났습니다`
  return `${left}일 남았습니다`
}

/** 알림 한 건으로 다룰 최소 정보. 절차 기한과 달력 일정을 같이 담는다. */
interface DueItem {
  /** 종류까지 넣어 id 가 겹치지 않게 한다 */
  key: string
  title: string
  due: string
  sub: string
  /** 업무 단계면 그 업무 — 알림을 누르면 이 업무를 연다 */
  task?: number
}

/** 알림을 눌렀을 때 열 곳 — 업무 하나면 그 업무, 아니면 달력이나 절차 기한 화면 */
export interface NotifyTarget {
  page: '로드맵' | '달력' | '기한'
  task?: number
}

let onOpen: (t: NotifyTarget) => void = () => undefined
export const setNotifyOpener = (fn: (t: NotifyTarget) => void): void => void (onOpen = fn)

/** 떠 있는 알림 — 붙들고 있지 않으면 치워져 눌러도 반응이 없다 */
let shown: Notification | null = null

function show(title: string, body: string, target: NotifyTarget): void {
  shown = new Notification({ title, body })
  shown.on('click', () => onOpen(target))
  shown.show()
}

/** 학교 서버(캠퍼스뷰)의 기한 알림 — 누르면 기한 화면을 연다. 띄웠으면 true */
export function showNotice(title: string, body: string): boolean {
  if (!Notification.isSupported()) return false
  show(title, body, { page: '기한' })
  return true
}

function targetOf(items: DueItem[]): NotifyTarget {
  const tasks = [...new Set(items.map((i) => i.task ?? 0))]
  if (tasks.length === 1 && tasks[0]) return { page: '로드맵', task: tasks[0] }
  return { page: items.every((i) => i.key.startsWith('event-')) ? '달력' : '기한' }
}

/** 출결 서류 기한이 알림 날 수 안에 든 것 */
function attProofDue(withinDays: number): DueItem[] {
  const days = readProofDays(db.getSetting(ATT_PROOF_DAYS_KEY, ''))
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return proofTodos(readRecords(db.getSetting(ATT_RECORDS_KEY, '[]')), days)
    .filter((t) => Math.round((new Date(`${t.due}T00:00:00`).getTime() - midnight.getTime()) / 86400000) <= withinDays)
    .map((t) => ({ key: `att-${t.rec.id}`, title: proofTitle(t.rec), due: t.due, sub: `${Number(t.rec.date.slice(5, 7))}/${Number(t.rec.date.slice(8, 10))} 출결` }))
}

/** 기한을 살펴보고 알림을 띄운다. 조건이 아니면 아무 것도 하지 않는다. */
export function checkDeadlinesNow(): void {
  const s = loadLocalSettings()
  if (!s.notify_deadlines) return
  if (!Notification.isSupported()) return

  const stamp = todayStamp()
  let items: DueItem[]
  try {
    items = [
      ...db.dueDeadlines(s.notify_days).map((d) => ({
        key: `deadline-${d.id}`,
        title: d.title,
        due: d.due_date,
        sub: d.case_ref
      })),
      // 달력에서 [기한으로 챙기기] 를 켜 둔 일정도 같이 알린다.
      ...db.dueEvents(s.notify_days).map((e) => ({
        key: `event-${e.id}`,
        title: e.title,
        due: e.end_date || e.event_date,
        sub: e.start_time
      })),
      // 출결 서류 — 아직 받지 않은 것 (3.7.1~). 학생은 번호로만
      ...attProofDue(s.notify_days),
      // 업무 단계의 날짜 (3.9.8~) — 참고 날짜 · 끝난 업무 · 오래 지난 것은 알리지 않는다
      ...alertSteps(db.datedSteps(), stamp, s.notify_days).map((x) => ({ key: `step-${x.id}`, title: x.title, due: x.due_date, sub: x.task_title, task: x.task_id }))
    ]
  } catch {
    // 아직 DB가 열리지 않았거나 읽을 수 없는 상태. 다음 차례에 다시 본다.
    return
  }

  const fresh = items.filter((d) => !alreadyNotified.has(`${d.key}-${stamp}`))
  if (!fresh.length) return

  for (const d of fresh) alreadyNotified.add(`${d.key}-${stamp}`)

  // 여러 건이면 알림을 쏟아붓지 않고 하나로 묶는다.
  if (fresh.length === 1) {
    const d = fresh[0]
    show(`기한 알림 — ${dayLabel(d.due)}`, d.sub ? `${d.title}\n${d.sub}` : d.title, targetOf(fresh))
    return
  }

  // 네 줄만 보이므로 다가오는 것(가까운 날부터)을 먼저, 지난 것은 뒤에
  fresh.sort((a, b) => Number(a.due < stamp) - Number(b.due < stamp) || a.due.localeCompare(b.due))
  const lines = fresh.slice(0, 4).map((d) => `· ${d.title} (${dayLabel(d.due)})`)
  if (fresh.length > 4) lines.push(`· 그 밖에 ${fresh.length - 4}건`)

  show(`챙겨야 할 기한 ${fresh.length}건`, lines.join('\n'), targetOf(fresh))
}

/** 프로그램이 켜져 있는 동안 주기적으로 살펴본다. */
export function startDeadlineWatch(): void {
  stopDeadlineWatch()
  checkDeadlinesNow()
  timer = setInterval(checkDeadlinesNow, RECHECK_HOURS * 60 * 60 * 1000)
}

export function stopDeadlineWatch(): void {
  if (timer) clearInterval(timer)
  timer = null
}

/**
 * 설정이 바뀌면 OS 쪽 설정(자동 실행)과 감시 상태를 실제로 맞춘다.
 * 저장만 하고 반영하지 않으면 사용자는 켰다고 생각하는데 동작하지 않는다.
 */
export function applyLocalSettings(): void {
  const s = loadLocalSettings()

  try {
    app.setLoginItemSettings({
      openAtLogin: s.open_at_login,
      // 자동 실행이어도 창을 띄운다. [켤 때 창은 띄우지 않기]를 골랐을 때만 트레이에만 올린다.
      args: s.keep_in_tray && s.start_hidden ? ['--hidden'] : []
    })
  } catch {
    // 자동 실행을 못 거는 환경(Portable, 정책 제한)에서는 조용히 넘긴다.
  }

  if (s.notify_deadlines) startDeadlineWatch()
  else stopDeadlineWatch()
}
