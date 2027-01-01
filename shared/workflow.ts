import type { Task, WfEdge, WfNode, Workflow } from './types'
import { BLANK_WORKFLOW } from './types'
import { againText, repeatName } from './repeat'
import { monthOf, monthOrder as schoolOrder, weekOf } from './schedule'

/** 그림 워크플로우를 화면 없이 다루는 것들 — 상자 높이 · 자동 배치 · 두 그림 잇기 */

export const NODE_W = 190
const LINE_H = 19
const PAD_Y = 18
const GAP = 46

/** 자동 배치에 세우는 업무 수. 넘으면 '그 밖의 업무 N건' 상자 하나로 알린다. */
const MAX_TASKS = 12
/** 업무 하나에서 상자로 그리는 절차 수. 업무가 하나뿐이면 더 넉넉히 그린다. */
const MAX_STEPS = 8
const MAX_STEPS_ONE = 20
/** 절차 상자는 글이 길어 업무 상자보다 넓게 둔다 */
const STEP_W = 260
const STEP_X = 320

/** 글자 수로 상자 높이를 어림한다. 상자마다 따로 재지 않아도 선이 맞는다. */
export function nodeHeight(n: WfNode): number {
  const perLine = Math.max(8, Math.floor((n.w - 24) / 12))
  const lines = n.text.split('\n').reduce(
    (sum, l) => sum + Math.max(1, Math.ceil(l.length / perLine)),
    0
  )
  return Math.max(46, lines * LINE_H + PAD_Y * 2)
}

export function uid(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** 저장된 글을 그림으로. 깨졌으면 빈 판 */
export function parseWorkflow(raw: string): Workflow {
  try {
    const v = JSON.parse(raw) as Workflow
    return v && Array.isArray(v.nodes) && Array.isArray(v.edges) ? v : BLANK_WORKFLOW
  } catch {
    return BLANK_WORKFLOW
  }
}

/**
 * 줄 머리의 번호 · 기호. "1." "2)" "(3)" "①" "가." "·" "-"
 * "3. 9. 심의" 처럼 날짜로 시작하는 줄이나 "3.5시간" 은 번호가 아니므로 건드리지 않는다.
 */
const MARK =
  /^\s*(?:[·•▶○◦*-]+|[①-⑳]|\(\d{1,2}\)|\d{1,2}[.)](?=\D)(?!\s*\d{1,2}\s*\.(?!\s*\d))|[가-하][.)](?=\s))\s*/

/** 절차 글을 한 단계씩 나눈다. 줄 하나가 단계 하나다. */
export function stepsOf(text: string): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((s) => s.replace(MARK, '').trim())
    .filter(Boolean)
}

/** 넘치면 마지막 자리를 '그 밖의 절차' 한 줄로 쓴다 — 조용히 잘리지 않게 */
function capSteps(steps: string[], max: number): string[] {
  if (steps.length <= max) return steps
  return [...steps.slice(0, max - 1), `그 밖의 절차 ${steps.length - max + 1}단계 (업무의 절차에서 보기)`]
}

/**
 * 등록된 업무를 시기 순으로 세워 첫 그림을 만든다.
 *
 * 업무에 절차가 적혀 있으면 단계마다 상자를 놓는다. 업무가 하나면 위에서 아래로 한 줄,
 * 여럿이면 업무는 왼쪽 줄에 세우고 절차는 그 오른쪽에 붙인다 — 한 줄로 다 이으면
 * 업무의 차례와 그 안의 차례가 섞여 읽기 어렵다.
 */
export function draftWorkflow(tasks: Task[]): Workflow {
  const sorted = [...tasks].sort((a, b) => {
    const om =
      schoolOrder(monthOf(a.task_date_display)) - schoolOrder(monthOf(b.task_date_display))
    if (om !== 0) return om
    return weekOf(a.task_date_display) - weekOf(b.task_date_display)
  })

  const nodes: WfNode[] = []
  const edges: WfEdge[] = []
  const put = (text: string, kind: WfNode['kind'], x: number, y: number, w: number, from?: WfNode): WfNode => {
    const n: WfNode = { id: uid('n'), x, y, w, text, kind }
    nodes.push(n)
    if (from) edges.push({ id: uid('e'), from: from.id, to: n.id, label: '' })
    return n
  }
  const below = (n: WfNode): number => n.y + nodeHeight(n) + GAP

  const one = sorted.length === 1
  const mainW = one ? STEP_W : NODE_W
  let prev = put('시작', 'start', 60, 40, mainW)
  let y = below(prev)

  for (const t of sorted.slice(0, MAX_TASKS)) {
    // 되풀이 업무는 달마다의 줄이 아니라 한 번 할 때의 차례로 (3.9.15~)
    const again = t.repeat
    const head = put(again ? repeatName(again) : `${t.task_date_display || '수시'}\n${t.title}`, 'step', 60, y, mainW, prev)
    prev = head
    y = below(head)

    const steps = again ? again.steps : capSteps(stepsOf(t.workflow), one ? MAX_STEPS_ONE : MAX_STEPS)
    let last = head
    let sy = one ? y : head.y
    for (const s of steps) {
      last = put(s, 'step', one ? 60 : STEP_X, sy, STEP_W, last)
      sy = below(last)
    }
    if (again && last !== head) edges.push({ id: uid('e'), from: last.id, to: head.id, label: againText(again) })
    if (one) prev = last
    if (steps.length) y = Math.max(y, sy)
  }

  if (sorted.length > MAX_TASKS) {
    prev = put(`그 밖의 업무 ${sorted.length - MAX_TASKS}건`, 'step', 60, y, mainW, prev)
    y = below(prev)
  }

  put('끝', 'end', 60, y, mainW, prev)
  return { nodes, edges }
}

/** 두 그림을 한 판에 — 뒤의 그림을 앞 그림 아래에 놓는다. 어느 쪽도 잃지 않는다. */
export function combineWorkflows(a: Workflow, b: Workflow): Workflow {
  if (!a.nodes.length) return b
  if (!b.nodes.length) return a
  const bottom = Math.max(...a.nodes.map((n) => n.y + nodeHeight(n)))
  const top = Math.min(...b.nodes.map((n) => n.y))
  const ids = new Map(b.nodes.map((n) => [n.id, uid('n')]))
  return {
    nodes: [...a.nodes, ...b.nodes.map((n) => ({ ...n, id: ids.get(n.id)!, y: n.y - top + bottom + 80 }))],
    edges: [
      ...a.edges,
      ...b.edges.map((e) => ({ ...e, id: uid('e'), from: ids.get(e.from) ?? e.from, to: ids.get(e.to) ?? e.to }))
    ]
  }
}

/** 단계 → 흐름도. 손으로 고치지 않았으면 볼 때마다 단계대로 새로 그린다 */
export function drawSteps(steps: { title: string; due_date?: string; form_note?: string }[]): Workflow {
  if (!steps.length) return BLANK_WORKFLOW
  const nodes: WfNode[] = []
  let y = 40
  const put = (id: string, text: string, kind: WfNode['kind']): void => {
    const n: WfNode = { id, x: 60, y, w: STEP_W, text, kind }
    nodes.push(n)
    y += nodeHeight(n) + GAP
  }
  put('s0', '시작', 'start')
  steps.forEach((s, i) => {
    const d = s.due_date ? `${Number(s.due_date.slice(5, 7))}/${Number(s.due_date.slice(8, 10))} · ` : ''
    put(`s${i + 1}`, `${d}${s.title}${s.form_note ? `\n(${s.form_note})` : ''}`, 'step')
  })
  put('s-end', '끝', 'end')
  return { nodes, edges: nodes.slice(1).map((n, i) => ({ id: `e${i}`, from: nodes[i].id, to: n.id, label: '' })) }
}
