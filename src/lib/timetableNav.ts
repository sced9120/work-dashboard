/** 다른 화면에서 [시간표 → 수업 바꾸기] 를 바로 열려고 잠깐 맡겨 둔다 (settingsNav 와 같은 방식) */
let wanted = false

export function requestChangeTab(): void {
  wanted = true
}

export function takeChangeTab(): boolean {
  const v = wanted
  wanted = false
  return v
}
