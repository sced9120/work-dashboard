import type { Task } from '../../shared/types'
import type { TopicPins, TopicRenames } from './topics'

/**
 * 업무 묶음과, 묶음 이름으로 저장해 둔 것들(그림 · 글 흐름도 · 숨긴 공문)을 읽는 한 곳.
 *
 * 화면마다 따로 읽어 묶으면 묶음이 서로 어긋난다. 묶음을 보여 주는 화면은 모두 loadTopicData 로 읽는다.
 * 묶음을 정하고 고치는 일은 메인(electron/main/work.ts)만 한다 — 3.9.6 부터 한 번 정한 이름은 저절로 바뀌지 않는다.
 */

export const flowKey = (topic: string): string => `flow:${topic}`
export const wfKey = (topic: string): string => `wf:${topic}`
/** 이 묶음의 [관련 공문] 에서 숨긴 공문 id. 원문은 지우지 않고 이 묶음에서만 안 보이게 한다. */
export const hideKey = (topic: string): string => `dochide:${topic}`

export function parseIds(raw: string): number[] {
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

/** 어느 묶음에도 붙어 있지 않은 그림 · 글 흐름도 */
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

/** 오래된 자료에는 빈 값 · 숫자가 든 칸도 있다. 화면은 글로만 다룬다 */
const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

export async function loadTopicData(): Promise<TopicData> {
  const [b, tasks] = await Promise.all([window.api.bundles.load(), window.api.tasks.list()])
  return {
    ...b,
    tasks: tasks.map((t) => ({
      ...t,
      title: text(t.title) || '(이름 없는 업무)',
      task_date_display: text(t.task_date_display),
      task_date_raw: text(t.task_date_raw),
      task_type: text(t.task_type),
      workflow: text(t.workflow),
      draft_full: text(t.draft_full),
      key_points: text(t.key_points),
      filename: text(t.filename)
    }))
  }
}
