import type { PageId } from '../App'
import type { IconName } from '../components/Icon'
import { MAKE, makeItemOf } from './makeMenu'
import { NAV_GROUPS, TABS, tabIdOf } from './nav'

/**
 * 화면의 윗자리(상위) — [뒤로 가기] 는 방금 있던 곳이 아니라 이 윗자리로 간다 (3.9.0~).
 *
 *   홈
 *   ├ 위 탭 (이번 주 · 내 업무 · 담임 · 세특) — 탭의 첫 화면이 탭 안 다른 칸들의 윗자리, 첫 화면의 윗자리는 홈
 *   ├ 만들기 — 문서로 업무 만들기 · 학교 문서 · 발표 · OCR · 변환 · PDF 편집 … 이 모두의 윗자리
 *   └ 업무 도우미 · 통합 검색 · 자료 · 인수인계 · 설정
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

/** 화면 찾기에서만 쓰는 설명 — 합쳐진 옛 메뉴 이름으로 찾아도 옮긴 화면이 나오게 */
const FIND_DESC: Partial<Record<PageId, string>> = {
  로드맵: '내 업무 · 단계 · 업무 흐름도 · 내 요령(전의 업무 가이드 · 워크플로우)',
  한해흐름: '내 업무 · 3월부터 이듬해 2월까지 한눈에',
  기한: '내 업무 · 업무 마감과 절차 기한',
  참고자료: '묶음 자료 · 보관한 공문 · 그려 둔 흐름도(워크플로우) · 학교업무 도움자료',
  데이터: '인수인계 · 백업 · 새 학년도 정리'
}

/** 통합 검색에서 화면 찾기 — 띄어 쓴 낱말이 모두 이름 · 설명에 든 화면 (3.9.5~) */
export function findScreens(query: string): { page: PageId; icon: IconName; label: string; desc: string }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const all = new Map<PageId, { page: PageId; icon: IconName; label: string; desc: string }>()
  for (const g of NAV_GROUPS) for (const n of g.items) all.set(n.id, { page: n.id, icon: n.icon, label: n.label, desc: FIND_DESC[n.id] ?? g.section })
  for (const g of MAKE) for (const m of g.items) all.set(m.page, m)
  return [...all.values()].filter((s) => words.every((w) => `${s.label} ${s.desc}`.toLowerCase().includes(w))).slice(0, 6)
}
