import type { DatedStep } from '../../shared/work'
import type { PageId } from '../App'
import { eventsChanged } from './events'
import { requestRoadmapTasks } from './roadmapNav'

/** 단계가 든 업무를 연다 */
export function openTask(onGo: (p: PageId) => void, taskId: number): void {
  requestRoadmapTasks([taskId])
  onGo('로드맵')
}

/** 단계를 마침 · 안 마침으로 — 업무 화면과 같은 줄을 고치고, 함께 떠 있는 다른 칸에 알린다 */
export async function checkStep(s: Pick<DatedStep, 'id'>, done: boolean): Promise<void> {
  await window.api.steps.update(s.id, { done: done ? 1 : 0 })
  eventsChanged()
}
