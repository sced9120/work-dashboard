import { useSyncExternalStore } from 'react'
import { geminiReady } from '../../shared/gemini'
import { MY_HELP_KEY, parseMine } from '../../shared/helpdocs'
import { NEIS_SCHOOL_KEY } from '../../shared/neis'
import type { SetupFacts, SetupState, SetupStepId } from '../../shared/setup'
import { readSetup } from '../../shared/setup'
import { keyReady } from '../../shared/subscription'
import { TT_MANUAL_KEY, TT_ME_KEY } from '../../shared/timetable'
import { getNavPrefs, isShown, setNavPrefs } from './nav'

/**
 * 처음 설정 · 둘러보기 화면을 열고 닫는 곳 (3.9.5~).
 * 홈의 카드나 [설정] 에서 부르면 App 이 화면 전체에 띄운다. 뒤의 화면은 숨기기만 하고 닫지 않는다.
 * '처음 설정을 시작했다'는 표시는 이 PC 의 localStorage 에 둔다(인수인계 파일로 넘어가지 않는다).
 */
export type SetupView =
  | { screen: 'look' }
  /** at 이 없으면 처음부터. resume 이면 이미 한 단계는 지나간다 */
  | { screen: 'setup'; at: number; resume: boolean }

const KEY = 'wd_setup'

let view: SetupView | null = null
/** 설정을 마칠 때마다 늘어난다 — 뒤에 떠 있던 화면이 옛 값을 다시 저장하지 않게 새로 그린다 */
let epoch = 0
const listeners = new Set<() => void>()
const emit = (): void => listeners.forEach((f) => f())
const subscribe = (f: () => void): (() => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export const openLook = (): void => {
  view = { screen: 'look' }
  emit()
}
export const openSetup = (at = 0, resume = false): void => {
  view = { screen: 'setup', at, resume }
  emit()
}
export function closeSetup(): void {
  if (view?.screen === 'setup') epoch++
  view = null
  emit()
}
export const useSetupView = (): SetupView | null => useSyncExternalStore(subscribe, () => view)
export const useSetupEpoch = (): number => useSyncExternalStore(subscribe, () => epoch)

export function loadSetup(): SetupState | null {
  try {
    return readSetup(window.localStorage.getItem(KEY))
  } catch {
    return null
  }
}

export function saveSetup(st: SetupState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(st))
  } catch {
    // 저장이 막혀 있으면 '이어서 하기' 카드만 안 뜬다
  }
}

/** 전임자 값을 확인했다 */
export function confirmStep(id: SetupStepId): void {
  const st = loadSetup()
  if (st?.confirm.includes(id)) saveSetup({ ...st, confirm: st.confirm.filter((x) => x !== id) })
}

/** 저장된 값에서 어느 단계가 채워져 있는지 본다 */
export async function setupFacts(): Promise<SetupFacts> {
  const get = window.api.setting.get
  const [job, roster, help, neis, me, manual, tt, local, campus] = await Promise.all([
    get('job_title'),
    get('duty_roster'),
    get(MY_HELP_KEY, '[]'),
    get(NEIS_SCHOOL_KEY),
    get(TT_ME_KEY),
    get(TT_MANUAL_KEY),
    window.api.tt.get(),
    window.api.local.load(),
    window.api.campus.state()
  ])
  return {
    job,
    roster,
    help: parseMine(help).length,
    neis: neis.includes('"code"'),
    tt: !!campus.tt || (!!tt && !!me) || manual.length > 2,
    ai: !!(geminiReady(local) || keyReady(local, 'openai') || keyReady(local, 'claude') || local.exaone_key)
  }
}

/** 담임 여부 — 담임 메뉴(위 탭 · 왼쪽 메뉴)를 켜고 끈다. 끄더라도 [＋ 만들기] 와 설정에서 언제든 되돌린다 */
export const homeroomShown = (): boolean => isShown(getNavPrefs(), '담임')
export function setHomeroom(on: boolean): void {
  const rest = getNavPrefs().hidden.filter((p) => p !== '담임' && p !== '출결')
  setNavPrefs({ hidden: on ? rest : [...rest, '담임', '출결'] })
}
