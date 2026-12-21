import type { PageId } from '../App'
import { makeItemOf } from './makeMenu'
import { TABS, tabIdOf } from './nav'

/**
 * 화면의 윗자리(상위) — [뒤로 가기] 는 방금 있던 곳이 아니라 이 윗자리로 간다 (3.9.0~).
 *
 *   홈
 *   ├ 위 탭 (이번 주 · 내 업무 · 담임 · 세특) — 탭의 첫 화면이 탭 안 다른 칸들의 윗자리, 첫 화면의 윗자리는 홈
 *   ├ 만들기 — 문서로 업무 만들기 · 학교 문서 · 발표 · OCR · 변환 · PDF 편집 … 이 모두의 윗자리
 *   └ 업무 도우미 · 통합 검색 · 설정
 *
 * 홈은 윗자리가 없다(null).
 */
export function parentOf(page: PageId): PageId | null {
  if (page === '홈') return null
  if (page === '만들기') return '홈'
  const tab = tabIdOf(page)
  if (tab) {
    const first = TABS.find((t) => t.id === tab)!.subs[0].page
    // 담임 탭의 출결 같은 옛 이름도 그 탭의 첫 화면(담임)으로
    return first === page ? '홈' : first
  }
  if (makeItemOf(page)) return '만들기'
  return '홈'
}

/** 홈에서 이 화면까지의 길 (홈 포함, 이 화면 포함) — 위쪽 길 표시줄에 쓴다 */
export function trailOf(page: PageId): PageId[] {
  const out: PageId[] = [page]
  let p = parentOf(page)
  while (p && out.length < 6) {
    out.unshift(p)
    p = parentOf(p)
  }
  return out
}
