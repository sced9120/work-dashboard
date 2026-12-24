/**
 * 처음 설정 (3.9.5~) — 다섯 단계와 '어디까지 했는지' 셈. 화면은 src/pages/FirstRun.tsx.
 * 한 단계를 마쳤는지는 따로 적어 두지 않고 저장된 값으로 본다 — 설정 화면에서 넣어도 마친 것으로 센다.
 */
export type SetupStepId = 'me' | 'duty' | 'neis' | 'tt' | 'ai'

export const SETUP_STEPS: { id: SetupStepId; label: string }[] = [
  { id: 'me', label: '나와 학교' },
  { id: 'duty', label: '맡은 일' },
  { id: 'neis', label: '나이스 학교 찾기' },
  { id: 'tt', label: '시간표 파일' },
  { id: 'ai', label: 'AI 연결' }
]

/** 업무명을 건너뛰었을 때 넣는 이름 */
export const DEFAULT_JOB = '내 업무'

/** 이 PC 에 남기는 것 — 처음 설정을 시작한 사람에게만 있다(업데이트한 사람은 없음) */
export interface SetupState {
  /** 전임자 파일에서 온 값이라 확인을 기다리는 단계 */
  confirm: SetupStepId[]
  /** 홈의 '이어서 하기' 카드를 닫았다 */
  dismissed: boolean
}

/** 저장된 값에서 본 것 */
export interface SetupFacts {
  job: string
  roster: string
  help: number
  neis: boolean
  tt: boolean
  ai: boolean
}

export function readSetup(raw: string | null): SetupState | null {
  try {
    const v = JSON.parse(raw || 'null') as Partial<SetupState> | null
    if (!v || typeof v !== 'object') return null
    const ids = SETUP_STEPS.map((s) => s.id)
    return { confirm: Array.isArray(v.confirm) ? ids.filter((id) => v.confirm!.includes(id)) : [], dismissed: v.dismissed === true }
  } catch {
    return null
  }
}

export function doneSteps(f: SetupFacts, st: SetupState | null): SetupStepId[] {
  const has: Record<SetupStepId, boolean> = {
    me: !!f.job.trim() && f.job.trim() !== DEFAULT_JOB,
    duty: !!f.roster.trim() || f.help > 0,
    neis: f.neis,
    tt: f.tt,
    ai: f.ai
  }
  return SETUP_STEPS.map((s) => s.id).filter((id) => has[id] && !st?.confirm.includes(id))
}

/** 처음으로 안 한 단계 (모두 했으면 -1). from 뒤에서부터 찾는다 */
export function firstUndone(done: SetupStepId[], from = 0): number {
  return SETUP_STEPS.findIndex((s, i) => i >= from && !done.includes(s.id))
}

/**
 * 다음에 보일 단계. 이어서 하는 중(resume)이면 이미 한 단계는 지나간다.
 * 끝이면 단계 수(SETUP_STEPS.length)를 돌려준다.
 */
export function stepAfter(cur: number, resume: boolean, done: SetupStepId[]): number {
  if (!resume) return cur + 1
  const n = firstUndone(done, cur + 1)
  return n < 0 ? SETUP_STEPS.length : n
}

/** 홈에 '이어서 하기' 카드를 보일지 */
export const needCard = (st: SetupState | null, done: SetupStepId[]): boolean => !!st && !st.dismissed && done.length < SETUP_STEPS.length
