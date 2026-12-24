import type { Task } from '../../shared/types'
import { parsePins, parseRenames, settleTopics, type TopicPins, type TopicRenames } from './topics'
import { combineWorkflows, parseWorkflow } from './workflow'

/**
 * 주제와, 주제 이름으로 저장해 둔 것들(그림 · 글 흐름도 · 숨긴 공문)을 읽고 쓰는 한 곳.
 *
 * 화면마다 따로 읽어 묶으면 이름표나 손으로 넣은 것을 빠뜨려 주제가 서로 어긋난다.
 * 주제를 보여 주는 화면은 모두 loadTopicData 로 읽는다. 모두 DB 설정이라
 * 인수인계 파일과 백업에 함께 들어간다.
 */

/** 주제 이름표 */
export const RENAME_KEY = 'topic_renames'
/** 업무 id → 넣어 둔 주제 */
export const PIN_KEY = 'topic_pins'

export const flowKey = (topic: string): string => `flow:${topic}`
export const wfKey = (topic: string): string => `wf:${topic}`
/** 이 주제의 [관련 공문] 에서 숨긴 공문 id. 원문은 지우지 않고 이 주제에서만 안 보이게 한다. */
export const hideKey = (topic: string): string => `dochide:${topic}`

export function parseIds(raw: string): number[] {
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

/** 어느 주제에도 붙어 있지 않은 그림 · 글 흐름도 */
export interface Orphan {
  name: string
  /** 그림의 상자 수 (없으면 0) */
  boxes: number
  /** 글 흐름도가 있는지 */
  text: boolean
}

export interface TopicData {
  tasks: Task[]
  renames: TopicRenames
  pins: TopicPins
  orphans: Orphan[]
}

/**
 * 업무와 주제 표를 읽고, 저장해 둔 것이 있는 주제의 업무를 붙들어 둔다.
 * 붙들지 않으면 비슷한 업무가 늘 때 주제 이름이 바뀌어 그림이 사라진 것처럼 보인다.
 */
export async function loadTopicData(): Promise<TopicData> {
  const api = window.api.setting
  const [tasks, rawRenames, rawPins, wfs, flows, hides] = await Promise.all([
    window.api.tasks.list(),
    api.get(RENAME_KEY, ''),
    api.get(PIN_KEY, ''),
    api.byPrefix(wfKey('')),
    api.byPrefix(flowKey('')),
    api.byPrefix(hideKey(''))
  ])
  const boxes = new Map(wfs.map((r) => [r.key.slice(wfKey('').length), parseWorkflow(r.value).nodes.length]))
  const texts = new Set(flows.filter((r) => r.value.trim()).map((r) => r.key.slice(flowKey('').length)))
  const drawn = [...new Set([...boxes.keys(), ...texts])].filter((n) => boxes.get(n) || texts.has(n))
  const hidden = hides.map((r) => r.key.slice(hideKey('').length))

  const renames = parseRenames(rawRenames)
  const s = settleTopics(tasks, renames, parsePins(rawPins), [...new Set([...drawn, ...hidden])])
  if (s.changed) await api.set(PIN_KEY, JSON.stringify(s.pins))

  const orphans = s.orphans
    .filter((n) => drawn.includes(n))
    .map((name) => ({ name, boxes: boxes.get(name) ?? 0, text: texts.has(name) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return { tasks, renames, pins: s.pins, orphans }
}

/** 주제에 저장해 둔 것을 다른 이름으로 옮긴다. 옮길 곳에 이미 있으면 덮지 않고 이어 붙인다. */
export async function moveTopicContent(from: string, to: string): Promise<void> {
  if (from === to) return
  const api = window.api.setting
  const join: [(t: string) => string, (a: string, b: string) => string][] = [
    [flowKey, (a, b) => `${a.trimEnd()}\n\n${b}`],
    [wfKey, (a, b) => {
      const wa = parseWorkflow(a)
      const wb = parseWorkflow(b)
      return wa.nodes.length || wb.nodes.length ? JSON.stringify(combineWorkflows(wa, wb)) : a
    }],
    [hideKey, (a, b) => JSON.stringify([...new Set([...parseIds(a), ...parseIds(b)])])]
  ]
  for (const [key, merge] of join) {
    const old = await api.get(key(from), '')
    if (!old) continue
    const already = await api.get(key(to), '')
    // 새 자리에 먼저 쓰고 나서 옛 자리를 비운다 — 도중에 끊겨도 잃지 않게
    await api.set(key(to), already ? merge(already, old) : old)
    await api.set(key(from), '')
  }
}
