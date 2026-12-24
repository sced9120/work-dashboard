/**
 * 방금 등록한 업무를 [연간 업무 로드맵] 의 업무별 보기에서 바로 펼치게 한다.
 * 로드맵 화면이 열리면서 이 부탁을 한 번 가져간다 (memos.ts 의 requestMemo 와 같은 방식).
 */
let pending: number[] = []

export function requestRoadmapTasks(ids: number[]): void {
  pending = ids
}

export function takeRoadmapTasks(): number[] {
  const ids = pending
  pending = []
  return ids
}
