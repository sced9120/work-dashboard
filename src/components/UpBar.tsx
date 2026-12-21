import type { PageId } from '../App'
import Icon from './Icon'
import { parentOf, trailOf } from '../lib/navTree'
import { navLabel } from '../lib/nav'
import { makeItemOf } from '../lib/makeMenu'
import { TASKS } from '../lib/workTabs'

/** 길 표시줄에 적을 화면 이름 */
export function nameOf(page: PageId): string {
  if (page === '홈') return '홈'
  if (page === '만들기') return '만들기'
  // 아래 작업 탭의 이름과 같게 — 위 길 표시줄과 아래 탭이 같은 화면임을 바로 알아보도록
  if (TASKS[page]) return TASKS[page]!.label
  if (page === '도우미') return '업무 도우미'
  if (page === '검색') return '통합 검색'
  if (page === '설정') return '설정'
  return makeItemOf(page)?.label ?? navLabel(page)
}

/**
 * 위쪽 길 표시줄 (3.9.0~) — 홈 › 만들기 › PDF 편집 처럼 지금 어디인지 보여 주고,
 * [‹ 만들기] 처럼 윗자리 이름이 적힌 단추로 한 칸 위로 간다. 길의 낱말을 눌러도 그 자리로 간다.
 * 홈에서는 나오지 않는다. 같은 일을 Alt+← · 마우스 뒤로 단추도 한다(App.tsx).
 */
export default function UpBar({ page, onGo }: { page: PageId; onGo: (p: PageId) => void }): JSX.Element | null {
  const up = parentOf(page)
  if (!up) return null
  const trail = trailOf(page)
  return (
    <div className="ns-crumb" role="navigation" aria-label="위치">
      <button className="ns-back" onClick={() => onGo(up)} title={`${nameOf(up)} 로 (Alt+←)`}>
        <Icon name="chevron" size={14} />
        {nameOf(up)}
      </button>
      <ol className="ns-trail">
        {trail.map((p, i) => (
          <li key={p}>
            {i < trail.length - 1 ? (
              <button className="link" onClick={() => onGo(p)}>
                {nameOf(p)}
              </button>
            ) : (
              <span aria-current="page">{nameOf(p)}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
