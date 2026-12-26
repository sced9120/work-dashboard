import type { WebInfo } from '../../shared/websearch'

/**
 * 답에 쓴 인터넷 출처 (3.9.12~). 누르면 브라우저로 연다.
 * 구글 추천 검색어는 구글이 준 HTML 을 그대로 보여야 해서(이용 약관) 스크립트가 돌지 않는 격리된 칸에 넣는다.
 */
export function WebSources({ web }: { web: WebInfo }): JSX.Element | null {
  if (!web.sources.length && !web.suggest) return null
  return (
    <div className="chat-sources">
      {web.sources.length > 0 && <span className="chat-sources-label">인터넷 출처</span>}
      {web.sources.map((s, i) => (
        <button key={s.url} className="chat-source-chip chat-link-chip" title={`${s.title}\n${s.url}`} onClick={() => void window.api.shell.open(s.url)}>
          웹{i + 1} · {s.title} ↗
        </button>
      ))}
      {web.suggest && <iframe className="web-suggest" title="구글 추천 검색어" sandbox="allow-popups" srcDoc={`<base target="_blank"><style>body{margin:0}</style>${web.suggest}`} />}
    </div>
  )
}
