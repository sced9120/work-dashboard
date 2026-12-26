/**
 * 설정 화면의 옆 메뉴 묶음.
 * 다른 화면에서 [설정으로] 를 누를 때 알맞은 묶음이 바로 열리도록, 가려는 묶음을 잠깐 맡겨 둔다.
 * (왼쪽 메뉴의 [메뉴 편집] → requestMenuEdit 와 같은 방식)
 */
export type SettingsSection = 'screen' | 'menu' | 'work' | 'neis' | 'campus' | 'ai' | 'notify' | 'feedback'

let wanted: SettingsSection | null = null
/** 이번에 프로그램을 켠 뒤 마지막으로 본 묶음 — 설정에 다시 들어오면 그 자리로 */
let last: SettingsSection = 'screen'

/** 설정 화면을 열기 전에 부른다. 이미 설정 화면이면 바로 그 묶음으로 바뀐다. */
export function requestSettingsSection(s: SettingsSection): void {
  wanted = s
  window.dispatchEvent(new Event('wd:settings-section'))
}

export function takeSettingsSection(): SettingsSection | null {
  const v = wanted
  wanted = null
  return v
}

export function lastSettingsSection(): SettingsSection {
  return last
}

export function rememberSettingsSection(s: SettingsSection): void {
  last = s
}
