/**
 * [공문 · 기안문 올리기] — 오늘 · 내 업무에서 눌러 [문서로 업무 만들기] 를 열면서 파일 고르기까지 바로 띄워 달라는 부탁.
 * 화면이 열리면서 한 번 가져간다 (roadmapNav.ts 와 같은 방식).
 */
let pending = false

export function requestUpload(): void {
  pending = true
  window.dispatchEvent(new Event('wd:upload'))
}

/** 전임자 공문으로 한 해 흐름 만들기를 열어 달라는 부탁 (3.9.15~) */
let yearPending = false
export function requestYearImport(): void {
  yearPending = true
  window.dispatchEvent(new Event('wd:upload'))
}
export function takeYearImport(): boolean {
  const p = yearPending
  yearPending = false
  return p
}

export function takeUpload(): boolean {
  const p = pending
  pending = false
  return p
}
