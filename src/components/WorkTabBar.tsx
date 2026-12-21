import type { PageId } from '../App'
import Icon from './Icon'
import { TASKS, closeWorkTab, useWorkTabs } from '../lib/workTabs'

/**
 * 아래 작업 탭 줄 (3.9.0~). 열어 둔 작업 화면을 한 번에 오간다.
 * 탭을 누르면 그 화면으로, ✕ 로 닫으면 뒤에 살려 둔 화면이 사라진다(만들던 것도 함께 — 닫기 전에 확인한다).
 * 작업 중(읽는 중 · 바꾸는 중 · 답 받는 중)인 탭에는 점이 돈다.
 */
interface Props {
  page: PageId
  onGo: (p: PageId) => void
  /** 닫으려는 탭의 화면 — 닫아도 되는지 부른 쪽이 묻고 true 면 닫는다 */
  onClose: (p: PageId) => void
  busy: (p: PageId) => boolean
}

export default function WorkTabBar({ page, onGo, onClose, busy }: Props): JSX.Element | null {
  const tabs = useWorkTabs()
  if (!tabs.length) return null
  return (
    <nav className="wt-bar" aria-label="열어 둔 작업">
      <ul className="wt-list">
        {tabs.map((p) => {
          const m = TASKS[p]!
          const on = p === page
          return (
            <li key={p} className={`wt-tab ${on ? 'on' : ''}`}>
              <button className="wt-go" data-page={p} aria-current={on ? 'page' : undefined} onClick={() => onGo(p)} title={m.label}>
                <Icon name={m.icon} size={15} />
                <span className="wt-label">{m.label}</span>
                {busy(p) && <i className="wt-busy" aria-label="하는 중" />}
              </button>
              <button className="wt-x" onClick={() => onClose(p)} aria-label={`${m.label} 닫기`} title="닫기">
                <span aria-hidden="true">×</span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
