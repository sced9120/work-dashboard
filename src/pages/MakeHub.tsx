import type { PageId } from '../App'
import FlowAsk from '../components/FlowAsk'
import Icon from '../components/Icon'
import { makeGroups } from '../lib/makeMenu'
import { useNavPrefs } from '../lib/nav'
import { useWorkTabs } from '../lib/workTabs'

/**
 * [만들기] 화면 (3.9.0~) — 문서 · 파일 도구 · 기록 화면들의 윗자리.
 * 위쪽 [만들기] 팝업과 같은 목록이지만 화면이라, 안쪽 화면에서 [뒤로] 를 누르면 여기로 돌아온다.
 * 이미 열어 둔 작업에는 ● 표시가 붙어, 아래 작업 탭으로 가지 않고 여기서도 이어 갈 수 있다.
 */
export default function MakeHub({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const navp = useNavPrefs()
  const open = useWorkTabs()
  return (
    <div className="make-hub">
      <div className="page-head">
        <h1>만들기</h1>
        <p className="muted">무엇을 하시겠어요? 열어 둔 작업은 아래 탭에 남아 있어, 다른 화면에 다녀와도 이어서 할 수 있습니다.</p>
      </div>
      <section className="card make-hub-group">
        <div className="ns-pop-title">워크플로우</div>
        <FlowAsk onGo={onGo} />
      </section>
      {makeGroups(navp).map((g) => (
          <section key={g.title} className="card make-hub-group">
            <div className="ns-pop-title">{g.title}</div>
            <div className="ns-pop-grid">
              {g.items.map((m) => (
                <button key={m.page} data-page={m.page} className="ns-pop-item" onClick={() => onGo(m.page)}>
                  <span className="ns-pop-ico">
                    <Icon name={m.icon} size={20} />
                  </span>
                  <span className="ns-pop-text">
                    <b>
                      {m.label}
                      {open.includes(m.page) && <i className="make-hub-open" title="열어 둔 작업 — 아래 탭에도 있습니다"> ● 열려 있음</i>}
                    </b>
                    <small>{m.desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
      ))}
    </div>
  )
}
