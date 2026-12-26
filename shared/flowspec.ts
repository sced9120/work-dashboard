import type { WfEdge, WfNode, Workflow } from './types'
import { NODE_W, drawSteps, nodeHeight } from './workflow'

/**
 * 말로 부탁한 워크플로우 (3.9.11~).
 *
 * AI 는 상자와 연결만 적고, 그림의 자리는 프로그램이 잡는다. AI 가 그린 흐름은 길이 끊기거나 갈림길에 말이 빠지기 쉬워,
 * 보이기 전에 여기서 검사한다. 고칠 수 없으면 한 번 다시 묻고, 그래도 안 되면 한 줄로 보여 준다(drawFlow 의 line).
 */

export const FLOW_OPEN = '<<<흐름도'
export const FLOW_CLOSE = '흐름도>>>'
/** 상자를 이만큼까지만 받는다 */
export const FLOW_MAX = 40

export interface FlowNode {
  id: string
  kind: WfNode['kind']
  text: string
  /** 누가 하는 일인지 */
  who: string
  /** 근거 — AI 가 적은 그대로("1", 자료 이름, "일반"). resolveBasis 를 거치면 자료 이름이거나 빈 글 */
  basis: string
}
export interface FlowLink {
  from: string
  to: string
  label: string
}
export interface FlowPlan {
  title: string
  nodes: FlowNode[]
  links: FlowLink[]
}
export interface FlowRead {
  /** 읽을 수 없었으면 null */
  plan: FlowPlan | null
  /** 다시 물어야 할 까닭. 비어 있으면 그대로 써도 된다 */
  problems: string[]
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const line = (v: unknown, max: number): string => str(v).replace(/\s+/g, ' ').slice(0, max)

function kindOf(v: string): WfNode['kind'] {
  if (/^(시작|start)/i.test(v)) return 'start'
  if (/^(끝|종료|end)/i.test(v)) return 'end'
  if (/(판단|조건|갈림|분기|decision)/i.test(v)) return 'decision'
  return 'step'
}

/** 묶음의 글 → 흐름. 시작 · 끝이 빠진 것처럼 뻔한 것은 채운다 */
export function readFlow(body: string): FlowRead {
  let raw: Record<string, unknown>
  try {
    const s = body.replace(/```[a-z]*/gi, '')
    raw = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1).replace(/,(\s*[}\]])/g, '$1'))
  } catch {
    return { plan: null, problems: ['묶음이 JSON 이 아니어서 읽지 못했습니다'] }
  }
  const problems: string[] = []
  const list = Array.isArray(raw.상자) ? (raw.상자 as Record<string, unknown>[]) : []
  const nodes: FlowNode[] = []
  for (const o of list) {
    const id = str(o?.id)
    const text = line(o?.글, 120)
    if (!id || !text) continue
    if (nodes.some((n) => n.id === id)) {
      problems.push(`상자 id "${id}" 가 겹칩니다`)
      continue
    }
    nodes.push({ id, text, kind: kindOf(str(o.종류)), who: line(o.누가, 30), basis: line(o.근거, 200) })
  }
  if (nodes.filter((n) => n.kind === 'step' || n.kind === 'decision').length < 2) return { plan: null, problems: ['상자가 너무 적습니다'] }
  if (nodes.length > FLOW_MAX) {
    problems.push(`상자가 ${nodes.length}개라 너무 많습니다. ${FLOW_MAX}개 안으로 묶으세요`)
    nodes.length = FLOW_MAX
  }
  const has = new Set(nodes.map((n) => n.id))
  let links: FlowLink[] = []
  for (const o of Array.isArray(raw.연결) ? (raw.연결 as Record<string, unknown>[]) : []) {
    const l = { from: str(o?.에서), to: str(o?.로), label: line(o?.말, 24) }
    if (!has.has(l.from) || !has.has(l.to)) problems.push(`연결 "${l.from} → ${l.to}" 의 상자가 없습니다`)
    else if (l.from !== l.to && !links.some((x) => x.from === l.from && x.to === l.to)) links.push(l)
  }
  // 연결을 아예 안 적었으면 적은 차례대로
  if (!links.length) links = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id, label: '' }))

  // 시작은 하나 — 없으면 앞에 붙이고, 끝이 없으면 뒤에 붙인다
  const starts = nodes.filter((n) => n.kind === 'start')
  if (!starts.length) {
    const first = nodes.find((n) => !links.some((l) => l.to === n.id)) ?? nodes[0]
    nodes.unshift({ id: '#start', kind: 'start', text: '시작', who: '', basis: '' })
    links.unshift({ from: '#start', to: first.id, label: '' })
  } else for (const n of starts.slice(1)) n.kind = 'step'
  let end = nodes.find((n) => n.kind === 'end')
  const loose = nodes.filter((n) => n.kind === 'step' && !links.some((l) => l.from === n.id))
  if (!end) {
    end = { id: '#end', kind: 'end', text: '끝', who: '', basis: '' }
    nodes.push(end)
  }
  for (const n of loose) links.push({ from: n.id, to: end.id, label: '' })
  links = links.filter((l) => nodes.find((n) => n.id === l.from)!.kind !== 'end')

  const plan = { title: line(raw.제목, 60) || '워크플로우', nodes, links }
  return { plan, problems: [...problems, ...checkFlow(plan)] }
}

const walk = (from: string[], next: (id: string) => string[]): Set<string> => {
  const seen = new Set(from)
  const todo = [...from]
  while (todo.length) for (const id of next(todo.pop()!)) if (!seen.has(id)) (seen.add(id), todo.push(id))
  return seen
}

/** 길이 이어지는지 · 갈림길에 말이 있는지 */
export function checkFlow(p: FlowPlan): string[] {
  const out: string[] = []
  const name = (n: FlowNode): string => `「${n.text.slice(0, 30)}」`
  for (const n of p.nodes.filter((x) => x.kind === 'decision')) {
    const ways = p.links.filter((l) => l.from === n.id)
    if (ways.length < 2) out.push(`판단 ${name(n)} 에서 나가는 길이 둘보다 적습니다`)
    else if (ways.some((l) => !l.label) || new Set(ways.map((l) => l.label)).size < ways.length) out.push(`판단 ${name(n)} 에서 나가는 길마다 서로 다른 말(예 · 아니오)이 있어야 합니다`)
  }
  const fromStart = walk(p.nodes.filter((n) => n.kind === 'start').map((n) => n.id), (id) => p.links.filter((l) => l.from === id).map((l) => l.to))
  const toEnd = walk(p.nodes.filter((n) => n.kind === 'end').map((n) => n.id), (id) => p.links.filter((l) => l.to === id).map((l) => l.from))
  for (const n of p.nodes) {
    if (!fromStart.has(n.id)) out.push(`${name(n)} 에 시작에서 갈 수 없습니다`)
    else if (!toEnd.has(n.id)) out.push(`${name(n)} 에서 끝으로 갈 수 없습니다`)
  }
  return out
}

/** 단계 · 판단만 (시작 · 끝 빼고) */
const isWork = (n: FlowNode): boolean => n.kind === 'step' || n.kind === 'decision'

/**
 * AI 가 적은 근거를 실제로 보낸 자료와 맞춘다. 번호는 자료 이름으로, 보낸 적 없는 근거는 빈 글(확인 필요)로 바꾼다.
 * known 은 앞서 그린 흐름도의 근거 이름들 — 고쳐 달라고 하면 그대로 옮겨 온다.
 */
export function resolveBasis(p: FlowPlan, sources: string[], files: string[] = [], known: string[] = []): FlowPlan {
  const names = [...sources, ...files, ...known]
  const real = (b: string): string => {
    const no = /^\[?(\d{1,2})\]?$/.exec(b)
    if (no) return sources[Number(no[1]) - 1] ?? ''
    if (b.length < 2) return ''
    return names.find((s) => s === b) ?? (b.length >= 6 ? names.find((s) => s.includes(b)) : undefined) ?? ''
  }
  return { ...p, nodes: p.nodes.map((n) => ({ ...n, basis: real(n.basis) })) }
}

/** 근거로 쓴 자료 이름과, 근거 없이 일반 지식으로 그린 상자 수 */
export function basisOf(p: FlowPlan): { names: string[]; general: number; total: number } {
  const work = p.nodes.filter(isWork)
  return { names: [...new Set(work.map((n) => n.basis).filter(Boolean))], general: work.filter((n) => !n.basis).length, total: work.length }
}

const W = 240
const COL = W + 110
const ROW = 58

/** 되돌아가는 길을 뺀 연결 — 층을 셀 때 끝없이 돌지 않게 */
function forward(p: FlowPlan): FlowLink[] {
  const state = new Map<string, 1 | 2>()
  const back = new Set<FlowLink>()
  const visit = (id: string): void => {
    state.set(id, 1)
    for (const l of p.links.filter((x) => x.from === id)) {
      const s = state.get(l.to)
      if (s === 1) back.add(l)
      else if (!s) visit(l.to)
    }
    state.set(id, 2)
  }
  for (const n of [...p.nodes].sort((a, b) => Number(b.kind === 'start') - Number(a.kind === 'start'))) if (!state.has(n.id)) visit(n.id)
  return p.links.filter((l) => !back.has(l))
}

/** 위에서 아래로 읽는 차례와 층 */
function layers(p: FlowPlan): { depth: Map<string, number>; order: FlowNode[]; links: FlowLink[] } {
  const links = forward(p)
  const depth = new Map(p.nodes.map((n) => [n.id, 0]))
  for (let k = 0; k < p.nodes.length; k++) {
    let moved = false
    for (const l of links) {
      const d = depth.get(l.from)! + 1
      if (d > depth.get(l.to)!) (depth.set(l.to, d), (moved = true))
    }
    if (!moved) break
  }
  const at = new Map(p.nodes.map((n, i) => [n.id, i]))
  return { depth, links, order: [...p.nodes].sort((a, b) => depth.get(a.id)! - depth.get(b.id)! || at.get(a.id)! - at.get(b.id)!) }
}

const CHECK = '확인 필요'

/** 상자에 적을 글. 근거가 있는 것과 섞였을 때만 상자마다 표시하고, 모두 근거가 없으면 첫 상자에 한 번 적는다 */
function label(n: FlowNode, mixed: boolean, none: boolean): string {
  const tail = [n.who, mixed && isWork(n) && !n.basis ? CHECK : ''].filter(Boolean).join(' · ')
  if (none && n.kind === 'start') return `${n.text}\n(일반 지식으로 그림 · ${CHECK})`
  return tail ? `${n.text}\n(${tail})` : n.text
}

/** 흐름 → 그림. line 이면 갈림길을 버리고 한 줄로 */
export function drawFlow(p: FlowPlan, line = false): Workflow {
  const b = basisOf(p)
  const mixed = b.general > 0 && b.names.length > 0
  const none = b.general > 0 && !b.names.length
  const text = (n: FlowNode): string => label(n, mixed, none)
  const { depth, order, links } = layers(p)
  if (line) {
    // 길이 끊긴 흐름이라 층을 믿을 수 없다 — AI 가 적은 차례대로
    const wf = drawSteps(p.nodes.filter(isWork).map((n) => ({ title: text(n) })))
    const head = wf.nodes[0]
    if (!none || !head) return wf
    const start = { ...head, text: `시작\n(일반 지식으로 그림 · ${CHECK})` }
    const down = nodeHeight(start) - nodeHeight(head)
    return { ...wf, nodes: [start, ...wf.nodes.slice(1).map((n) => ({ ...n, y: n.y + down }))] }
  }

  // 가운데 줄 — 시작에서 끝까지 가장 긴 길. 곁가지는 오른쪽 줄로
  const main = new Set<string>()
  let cur = order.filter((n) => n.kind === 'end').pop() ?? order[order.length - 1]
  while (cur) {
    main.add(cur.id)
    const d = depth.get(cur.id)!
    const up = links.filter((l) => l.to === cur!.id && depth.get(l.from) === d - 1)
    const from = up[0]?.from
    cur = order.find((n) => n.id === from) as FlowNode
  }
  const col = new Map<string, number>()
  const taken = new Set<string>()
  for (const n of order) {
    const d = depth.get(n.id)!
    let c = 0
    if (!main.has(n.id)) {
      const parent = links.find((l) => l.to === n.id)?.from
      c = Math.max(1, parent ? (col.get(parent) ?? 1) : 1)
      while (taken.has(`${d}:${c}`)) c++
    }
    taken.add(`${d}:${c}`)
    col.set(n.id, c)
  }

  const ids = new Map(p.nodes.map((n, i) => [n.id, `f${i}`]))
  const nodes: WfNode[] = order.map((n) => ({ id: ids.get(n.id)!, x: 90 + col.get(n.id)! * COL, y: 0, w: Math.max(W, NODE_W), text: text(n), kind: n.kind }))
  let y = 40
  for (let d = 0; d <= Math.max(...depth.values()); d++) {
    const row = nodes.filter((_, i) => depth.get(order[i].id) === d)
    for (const n of row) n.y = y
    y += Math.max(0, ...row.map(nodeHeight)) + ROW
  }
  const edges: WfEdge[] = p.links.map((l, i) => ({ id: `fe${i}`, from: ids.get(l.from)!, to: ids.get(l.to)!, label: l.label }))
  return { nodes, edges }
}

/** 업무로 만들 때의 절차 글 — 위에서 아래 차례로 한 줄씩 */
export const flowSteps = (p: FlowPlan): string =>
  layers(p)
    .order.filter(isWork)
    .map((n, i) => `${i + 1}. ${n.text}${n.who ? ` (${n.who})` : ''}`)
    .join('\n')

/** 다음 질문 때 도우미에게 되돌려 줄 묶음 — "교감 결재를 앞에 넣어 줘" 를 알아듣게 */
export function flowBlock(p: FlowPlan): string {
  const kind = { start: '시작', step: '단계', decision: '판단', end: '끝' }
  return `${FLOW_OPEN}\n${JSON.stringify({
    제목: p.title,
    상자: p.nodes.map((n) => ({ id: n.id, 종류: kind[n.kind], 글: n.text, ...(n.who ? { 누가: n.who } : {}), ...(isWork(n) ? { 근거: n.basis || '일반' } : {}) })),
    연결: p.links.map((l) => ({ 에서: l.from, 로: l.to, 말: l.label }))
  })}\n${FLOW_CLOSE}`
}

/** 흐름도를 그려 달라는 말인가 (물어보기만 하는 말은 아님) */
export const asksFlow = (s: string): boolean => /(흐름도|워크\s*플로|순서도|플로우\s*차트|flow\s*chart)/i.test(s) && /(그려|그리|만들|작성|짜\s*[줘주]|뽑|생성|바꿔|고쳐|넣어)/.test(s)

/** 도우미에게 알려 줄 흐름도 그리는 법 */
export function flowGuide(): string {
  return `[흐름도(워크플로우) 그려 드리기]

담당자가 "○○ 하는 방법을 흐름도로 그려 줘", "워크플로우 만들어 줘" 처럼 부탁하면, 등록된 업무가 아니어도 **어떤 일이든**
한두 줄로 설명하고 답 끝에 아래 묶음을 하나 붙이세요. 그림은 프로그램이 그립니다. 글자로 화살표를 그리거나 Mermaid 를 쓰지 마세요.

${FLOW_OPEN}
{"제목":"체험학습 신청 처리","상자":[{"id":"a","종류":"시작","글":"신청서 받음"},{"id":"b","종류":"판단","글":"기한 안에 냈나?","누가":"담임","근거":"1"},{"id":"c","종류":"단계","글":"내부결재 올리기","누가":"담임","근거":"1"},{"id":"d","종류":"단계","글":"보호자에게 다시 안내","누가":"담임","근거":"일반"},{"id":"e","종류":"끝","글":"승인서 보냄"}],"연결":[{"에서":"a","로":"b","말":""},{"에서":"b","로":"c","말":"예"},{"에서":"b","로":"d","말":"아니오"},{"에서":"d","로":"b","말":""},{"에서":"c","로":"e","말":""}]}
${FLOW_CLOSE}

- 종류는 시작 · 단계 · 판단 · 끝. 시작은 하나, 상자는 5~15개가 알맞고 많아도 30개까지입니다.
- 조건에 따라 갈리는 곳은 "판단" 으로 두고, 나가는 길을 둘 이상 만들어 길마다 "말"(예 · 아니오 …)을 적으세요. 갈릴 일이 없으면 억지로 만들지 마세요.
- 되돌아가는 일(보완 · 반려)은 앞 상자로 잇습니다. 모든 길은 끝까지 이어져야 합니다.
- "글" 은 할 일 한 줄로 짧게. "누가" 는 담임 · 업무 담당 · 교감처럼 역할로 적고, 모르면 비웁니다. 사람 이름은 적지 않습니다.
- "근거" 에는 그 상자의 근거가 된 참고 자료의 번호("1")나 올린 파일의 이름을 적으세요. 자료에 없어 일반 상식으로 적었으면 반드시 "일반" 이라고 적습니다. 화면에 '확인 필요' 로 표시됩니다.
- 날짜 · 금액 · 법정 기한은 자료에 있을 때만 적으세요.
- 고쳐 달라고 하면 대화 앞쪽의 묶음을 고쳐 **전체를 다시** 붙이고, 안 바뀐 상자의 "근거" 는 그대로 옮기세요.
- 무슨 일인지조차 알 수 없을 때만 묶음 없이 되물으세요. 자세한 것을 몰라도 일단 그려 보이는 편이 낫습니다.`
}

/** 묶음이 없거나 잘못됐을 때 한 번 다시 부탁하는 말 */
export const flowNudge = (problems: string[]): string =>
  problems.length
    ? `방금 흐름도 묶음에 문제가 있어 그리지 못했습니다.\n${problems.slice(0, 8).map((p) => `- ${p}`).join('\n')}\n이것을 고쳐 ${FLOW_OPEN} … ${FLOW_CLOSE} 묶음 전체를 다시 붙여 주세요. 설명은 필요 없습니다.`
    : `방금 답에는 흐름도 묶음(${FLOW_OPEN} … ${FLOW_CLOSE})이 없어 그림이 뜨지 않았습니다. 묶음을 붙여 다시 답해 주세요. 설명은 필요 없습니다.`
