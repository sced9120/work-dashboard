/** 구독 프로그램 사본 (3.9.16~) — 화면과 메인이 함께 쓰는 모양 · 글 */

export interface CopiesInfo {
  /** Gemini 구독 프로그램(agy)의 사본 폴더 */
  folder: string
  /** 그 폴더의 대화 · 첨부 사본 전체 (사용자가 agy 를 직접 쓴 것 포함) */
  total: number
  /** 그 가운데 오르빗이 만든 대화 */
  mine: number
  /** 오르빗이 만든 대화 수 */
  count: number
  /** 오르빗 것이 아닌 대화 수 — 비우지 않는다 */
  others: number
  /** 알림 기준(MB). 0 은 끄기 */
  limitMb: number
  /** 기준을 넘었는가 */
  over: boolean
}

export const COPIES_LIMIT_DEFAULT = 1024
export const COPIES_LIMITS: { mb: number; label: string }[] = [
  { mb: 500, label: '500MB' },
  { mb: 1024, label: '1GB' },
  { mb: 2048, label: '2GB' },
  { mb: 0, label: '알리지 않기' }
]

export function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)}GB`
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)}MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`
  return `${bytes}B`
}
