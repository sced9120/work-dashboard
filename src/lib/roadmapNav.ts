/**
 * 다른 화면에서 [업무] 화면의 어느 자리를 열어 달라는 부탁.
 * 업무 화면이 열리면서 한 번 가져간다 (memos.ts 의 requestMemo 와 같은 방식). 이미 열려 있으면 소식을 듣고 바로 가져간다.
 */
export type RoadmapView = '업무' | '한 해 흐름' | '묶음 자료' | '흐름도'

export interface RoadmapAsk {
  /** 볼 업무 — 하나면 바로 펼치고, 여럿이면 목록에서 그것만 보여 준다 */
  ids?: number[]
  view?: RoadmapView
  /** 옛 메뉴로 들어왔을 때 어디로 옮겼는지 알리는 글 */
  note?: string
}

let pending: RoadmapAsk | null = null

export function requestRoadmap(ask: RoadmapAsk): void {
  pending = ask
  window.dispatchEvent(new Event('wd:roadmap'))
}

export const requestRoadmapTasks = (ids: number[]): void => requestRoadmap({ ids })

export function takeRoadmap(): RoadmapAsk | null {
  const p = pending
  pending = null
  return p
}
