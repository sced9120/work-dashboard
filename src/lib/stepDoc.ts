/**
 * 업무의 단계에서 [문서 만들기] → 학교 문서 만들기로 넘기는 부탁 (3.9.8~).
 * 제목 · 내용을 미리 채우고 원본 공문을 근거 자료로 넣는다. 저장한 파일은 그 업무의 자료로 붙는다.
 */
export interface StepDoc {
  taskId: number
  taskTitle: string
  stepId: number
  stepTitle: string
  /** 문서 제목 · 내용에 미리 적을 것 */
  title: string
  content: string
  /** 근거로 넣을 보관 공문 (없으면 0) */
  docId: number
}

const EVENT = 'wd:step-doc'
let pending: StepDoc | null = null

export function requestStepDoc(d: StepDoc): void {
  pending = d
  // 학교 문서 화면이 작업 탭으로 이미 살아 있으면 이 소식을 듣고 바로 가져간다
  window.dispatchEvent(new Event(EVENT))
}

export function takeStepDoc(): StepDoc | null {
  const d = pending
  pending = null
  return d
}

export function onStepDoc(take: () => void): () => void {
  window.addEventListener(EVENT, take)
  return () => window.removeEventListener(EVENT, take)
}
