import { useSyncExternalStore } from 'react'
import type { PageId } from '../App'
import type { IconName } from '../components/Icon'

/**
 * 아래 작업 탭 (3.9.0~) — 작업 화면을 열면 아래에 탭이 생기고, 다른 화면에 다녀와도 하던 것이 그대로 남는다.
 * 탭이 된 화면은 닫기 전까지 뒤에서 살아 있어 쓰던 입력 · 고른 파일 · 만들던 문서가 사라지지 않는다(App.tsx).
 *
 * 작업이 되는 화면: 문서 · 발표 · 스캔 · 변환 · 편집처럼 한참 붙들고 하는 것과 업무 도우미.
 * 아닌 것: 홈 · 위 탭 화면 · 설정 · 통합 검색 · 일지 · 메모장 · 도구 모음 (잠깐 보고 닫는 화면)
 */

export interface TaskMeta {
  icon: IconName
  /** 탭에 적을 짧은 이름 */
  label: string
}

export const TASKS: Partial<Record<PageId, TaskMeta>> = {
  도우미: { icon: 'spark', label: '업무 도우미' },
  학습: { icon: 'inbox', label: '문서로 업무' },
  위원회: { icon: 'doc', label: '학교 문서' },
  발표: { icon: 'screen', label: '발표자료' },
  진도계획: { icon: 'bars', label: '교과진도' },
  품의: { icon: 'box', label: '물품 품의' },
  성취기준: { icon: 'book', label: '성취기준' },
  OCR: { icon: 'scan', label: '문서 스캔' },
  변환: { icon: 'file', label: 'PDF 변환' },
  PDF편집: { icon: 'edit', label: 'PDF 편집' },
  메신저: { icon: 'chat', label: '메신저 정리' }
}

export const isTaskPage = (p: PageId): boolean => !!TASKS[p]

/** 한꺼번에 살려 둘 탭 수 — 넘으면 오래 안 쓴 것부터 닫는다(바쁜 것 · 지금 보는 것은 빼고) */
export const MAX_TABS = 8

let tabs: PageId[] = []
const listeners = new Set<() => void>()
const emit = (): void => listeners.forEach((f) => f())

export function getWorkTabs(): PageId[] {
  return tabs
}

/** 화면을 열었을 때 — 작업 화면이면 탭을 만든다(이미 있으면 그대로). busy 는 닫으면 안 되는(작업 중인) 화면 */
export function openWorkTab(page: PageId, busy: (p: PageId) => boolean = () => false): { opened: boolean; first: boolean; dropped: PageId[] } {
  const none = { opened: false, first: false, dropped: [] as PageId[] }
  if (!isTaskPage(page) || tabs.includes(page)) return none
  const first = tabs.length === 0
  const dropped: PageId[] = []
  let next = [...tabs, page]
  while (next.length > MAX_TABS) {
    const drop = next.find((p) => p !== page && !busy(p))
    if (!drop) break
    dropped.push(drop)
    next = next.filter((p) => p !== drop)
  }
  tabs = next
  emit()
  return { opened: true, first, dropped }
}

export function closeWorkTab(page: PageId): void {
  if (!tabs.includes(page)) return
  tabs = tabs.filter((p) => p !== page)
  emit()
}

export function useWorkTabs(): PageId[] {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    getWorkTabs
  )
}
