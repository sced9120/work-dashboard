/**
 * 답을 기다리는 동안 "지금 무엇을 하고 있는지" 를 보여 주는 과정 줄 (3.8.6~).
 *
 * 꾸며 낸 타이머가 아니라, 일을 하는 코드가 그 자리에서 알린다 —
 * 메인(올린 파일 싣기 · 자료 찾기 · 이름 가리기 · AI 기다리기 · 한글 파일 만들기)은 'ai:chatStep' 으로,
 * 화면(양식 찾기 · 다시 받기)은 제 손으로 같은 모양의 줄을 더한다.
 */

export type StepState = 'run' | 'done' | 'skip' | 'warn'

export interface WorkStep {
  /** 같은 일의 줄은 같은 id — 'run' 으로 왔다가 'done' 으로 바뀐다 */
  id: string
  label: string
  state: StepState
  /** 끝난 뒤 덧붙이는 말 (예: "공문 3건", "가명 2명") */
  detail?: string
}

/** 메인 → 화면. reqId 는 대화 요청 번호이거나 한글 양식 카드의 번호 */
export interface StepEvent extends WorkStep {
  reqId: string
}

/**
 * 줄 하나를 목록에 반영한다. 같은 id 는 그 자리에서 바꾸고, 새 id 는 끝에 붙인다.
 * 새 일이 시작되면('run') 앞에서 아직 돌던 일은 끝난 것으로 본다 — 차례대로 하는 일이라서.
 */
export function applyStep(list: WorkStep[], s: WorkStep): WorkStep[] {
  const clean: WorkStep = { id: String(s.id), label: String(s.label ?? ''), state: s.state, ...(s.detail ? { detail: String(s.detail) } : {}) }
  const at = list.findIndex((x) => x.id === clean.id)
  const prev = at >= 0 ? list[at] : null
  // 'done' 만 보내며 label 을 비우면 처음 label 을 그대로 쓴다
  const merged: WorkStep = prev ? { ...prev, ...clean, label: clean.label || prev.label } : clean
  let out = at >= 0 ? list.map((x, i) => (i === at ? merged : x)) : [...list, merged]
  if (clean.state === 'run') out = out.map((x) => (x.id !== clean.id && x.state === 'run' ? { ...x, state: 'done' as const } : x))
  return out
}

/** 다 끝났을 때 — 아직 'run' 인 줄은 끝난 것으로 */
export function finishSteps(list: WorkStep[]): WorkStep[] {
  return list.map((x) => (x.state === 'run' ? { ...x, state: 'done' as const } : x))
}

/** 오류로 끝났을 때 — 아직 'run' 인 줄은 거기서 멈춘 것으로 */
export function failSteps(list: WorkStep[]): WorkStep[] {
  return list.map((x) => (x.state === 'run' ? { ...x, state: 'warn' as const } : x))
}

/** 접은 줄에 쓸 말 — "과정 5단계 · 주의 1" */
export function stepsSummary(list: WorkStep[]): string {
  const warn = list.filter((x) => x.state === 'warn').length
  const n = list.filter((x) => x.state !== 'skip').length
  return `과정 ${n}단계${warn ? ` · 알림 ${warn}` : ''}`
}
