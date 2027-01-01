/** 보내기 전 확인 — 가명으로 바뀌는 것 (electron/main/veil.ts ↔ 화면) */
export interface VeilPeek {
  items: { kind: string; real: string; alias: string; n: number }[]
  /** AI 에 갈 글 (가린 것) */
  text: string
  /** 가리지 못한 명단 이름 — 있으면 보내지 않는다 */
  leaks: string[]
  /** 글이 길어 보조 탐지가 앞부분만 봤으면 */
  partial: boolean
}

export interface VeilWords {
  /** 더 가릴 말 */
  more: string[]
  /** 가리지 않을 말 */
  keep: string[]
}

/** 사진 · 스캔은 글자를 가릴 수 없다는 알림 (보내기 전에) */
export const PHOTO_NOTE = '사진 · 스캔 PDF 는 가릴 수 없어 그대로 AI 로 갑니다. 이름 · 연락처가 보이면 빼거나, 그 부분을 지운 사진으로 올려 주세요.'

/** 말 목록 다듬기 — 줄 · 쉼표로 나눈 것을 한 낱말씩 */
export const cleanWords = (list: unknown): string[] =>
  [...new Set((Array.isArray(list) ? list : []).flatMap((w) => String(w).split(/[\n,，]/)).map((w) => w.replace(/["\\]/g, '').trim()).filter((w) => w.length >= 2 && w.length <= 60))].slice(0, 300)
