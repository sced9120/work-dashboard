import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AI_BOTH_NOTE, AI_COLUMNS, AI_DIFF, AI_ROWS, MARK_LABEL, MARK_TEXT } from '../../shared/aiguide'

interface Props {
  /** 처음 저절로 뜬 것인가 — 그때만 [다시 띄우지 않기] 를 보인다 */
  first: boolean
  /** hide = [다시 띄우지 않기] 를 켜고 닫음 */
  onClose: (hide: boolean) => void
}

/**
 * AI 설정 첫 안내 (3.9.16~) — AI 연결을 처음 열면 화면 가운데에 뜬다.
 * 서비스별로 오르빗 기능 가운데 되는 것 · 안 되는 것(표)과 구독 로그인 · API 키의 차이. 글은 shared/aiguide.ts.
 */
export default function AiIntro({ first, onClose }: Props): JSX.Element {
  const [hide, setHide] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const from = useRef(document.activeElement as HTMLElement | null)

  useEffect(() => {
    box.current?.focus()
    const back = from.current
    return () => back?.focus?.()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose(hide)
      } else if (e.key === 'Tab' && box.current) {
        const list = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')]
        const firstEl = list[0]
        const last = list[list.length - 1]
        const at = document.activeElement
        if (!firstEl) return
        if (!box.current.contains(at) || (e.shiftKey && (at === firstEl || at === box.current))) {
          e.preventDefault()
          ;(e.shiftKey ? last : firstEl).focus()
        } else if (!e.shiftKey && at === last) {
          e.preventDefault()
          firstEl.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, hide])

  return createPortal(
    <div className="cw-back">
      <div className="cw ai-intro" role="dialog" aria-modal="true" aria-labelledby="ai-intro-title" ref={box} tabIndex={-1}>
        <header className="cw-head">
          <b id="ai-intro-title">AI 를 쓰는 두 가지 방법</b>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onClose(hide)}>
            닫기
          </button>
        </header>
        <div className="cw-body sg-body">
          <p className="sg-p">
            오르빗은 <b>구독 로그인</b>(이미 내고 있는 ChatGPT · Claude · Gemini 구독)이나 <b>API 키</b>로 AI 를 씁니다. 아래 표에서 어떤 방법으로 무엇이 되는지 보세요.
          </p>
          <div className="ai-table-wrap">
            <table className="ai-table">
              <caption className="sr-only">서비스별로 되는 기능</caption>
              <thead>
                <tr>
                  <th scope="col">기능</th>
                  {AI_COLUMNS.map((c) => (
                    <th key={c.key} scope="col">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {AI_ROWS.map((r) => (
                  <tr key={r.feature}>
                    <th scope="row">
                      {r.feature}
                      {r.where && <small>{r.where}</small>}
                    </th>
                    {AI_COLUMNS.map((c) => {
                      const cell = r[c.key]
                      return (
                        <td key={c.key} className={`ai-${cell.mark}`}>
                          <span aria-label={MARK_LABEL[cell.mark]}>{MARK_TEXT[cell.mark]}</span>
                          {cell.note && <small>{cell.note}</small>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">○ 됨 · △ 일부 · ✕ 안 됨</p>

          <h3>구독 로그인과 API 키는 무엇이 다른가요?</h3>
          <div className="ai-table-wrap">
            <table className="ai-table ai-diff">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">구독 로그인</th>
                  <th scope="col">API 키</th>
                </tr>
              </thead>
              <tbody>
                {AI_DIFF.map(([what, sub, key]) => (
                  <tr key={what}>
                    <th scope="row">{what}</th>
                    <td>{sub}</td>
                    <td>{key}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="note note-info small">{AI_BOTH_NOTE}</div>
        </div>
        <footer className="cw-foot">
          {first && (
            <label className="row" style={{ gap: 6, cursor: 'pointer', margin: 0 }}>
              <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
              다시 띄우지 않기
            </label>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-primary" onClick={() => onClose(hide)}>
            확인했어요
          </button>
        </footer>
      </div>
    </div>,
    document.body
  )
}
