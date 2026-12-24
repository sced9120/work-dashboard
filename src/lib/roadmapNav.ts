import type { PageId } from '../App'

/**
 * 다른 화면에서 [업무] · [참고 자료] 화면의 어느 자리를 열어 달라는 부탁.
 * 그 화면이 열리면서 한 번 가져간다 (memos.ts 의 requestMemo 와 같은 방식). 이미 열려 있으면 소식을 듣고 바로 가져간다.
 */
export interface RoadmapAsk {
  /** 볼 업무 — 하나면 바로 펼치고, 여럿이면 목록에서 그것만 보여 준다 */
  ids?: number[]
  /** 업무 하나를 보고 돌아갈 화면 (비우면 업무 목록) */
  from?: PageId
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

/* ---------- 참고 자료 ---------- */

export type RefView = '묶음 자료' | '보관한 공문' | '흐름도' | '도움자료'

/** 업무 목록에서 검색한 것을 한 묶음에 넣으러 [묶음 자료] 로 넘길 때 들고 가는 것 */
export interface GroupSeed {
  name: string
  ids: number[]
}

export interface RefAsk {
  view: RefView
  /** 펼칠 묶음 */
  topic?: string
  seed?: GroupSeed
}

let refPending: RefAsk | null = null

export function requestRef(ask: RefAsk): void {
  refPending = ask
  window.dispatchEvent(new Event('wd:ref'))
}

export function takeRef(): RefAsk | null {
  const p = refPending
  refPending = null
  return p
}

/** 방금 한꺼번에 등록한 업무 — 업무 목록과 묶음 자료가 함께 '새' 로 표시한다 */
let fresh: number[] = []
export const freshTasks = (): number[] => fresh
export function setFreshTasks(ids: number[]): void {
  fresh = ids
}
