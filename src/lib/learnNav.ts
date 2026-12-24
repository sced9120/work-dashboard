/**
 * [공문 · 기안문 올리기] — 오늘 · 내 업무에서 눌러 [문서로 업무 만들기] 를 열면서 파일 고르기까지 바로 띄워 달라는 부탁.
 * 화면이 열리면서 한 번 가져간다 (roadmapNav.ts 와 같은 방식).
 */
let pending = false

export function requestUpload(): void {
  pending = true
  window.dispatchEvent(new Event('wd:upload'))
}

export function takeUpload(): boolean {
  const p = pending
  pending = false
  return p
}
