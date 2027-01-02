import { useEffect, useState } from 'react'
import type { CopiesInfo } from '../../shared/copies'
import { fmtSize } from '../../shared/copies'

/** 구독 프로그램 사본이 기준을 넘었다는 알림 (3.9.16~) — 비우는 곳(설정 → AI 연결)으로 가거나 닫는다 */
export default function CopiesNotice({ onGo }: { onGo: () => void }): JSX.Element | null {
  const [info, setInfo] = useState<CopiesInfo | null>(null)
  useEffect(() => window.api.copies.onOver(setInfo), [])
  if (!info) return null
  return (
    <div className="note note-warn copies-notice" role="status">
      <span style={{ flex: 1 }}>
        Gemini 구독 프로그램이 남긴 사본이 <b>{fmtSize(info.mine)}</b> 쌓였어요(기준 {info.limitMb >= 1024 ? `${info.limitMb / 1024}GB` : `${info.limitMb}MB`}). 세특 · 로그인 정보는 그대로 두고 사본만 비울 수 있어요.
      </span>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => {
          setInfo(null)
          onGo()
        }}
      >
        비우러 가기
      </button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setInfo(null)}>
        나중에
      </button>
    </div>
  )
}
