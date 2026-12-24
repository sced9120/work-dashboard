import { useState } from 'react'
import type { PageId } from '../App'

const KEY = 'wd_handover_card'

/** 2월의 오늘 화면 — 업무분장이 바뀌는 때라 인수인계로 바로 가는 길. 닫으면 그해에는 다시 뜨지 않는다 */
export default function HandoverCard({ onGo }: { onGo: (p: PageId) => void }): JSX.Element | null {
  const now = new Date()
  const year = String(now.getFullYear())
  const [off, setOff] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) === year
    } catch {
      return false
    }
  })
  if (off || now.getMonth() !== 1) return null
  return (
    <div className="card fr-card">
      <div className="fr-card-text">
        <b>인수인계할 때입니다</b>
        <span className="muted small">정리한 업무를 파일 하나로 넘기거나, 받은 파일을 불러옵니다</span>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => onGo('데이터')}>
        자료 · 인수인계 열기
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        title="올해는 다시 뜨지 않습니다. 설정 옆 [자료 · 인수인계] 에서 언제든 열 수 있습니다"
        onClick={() => {
          try {
            window.localStorage.setItem(KEY, year)
          } catch {
            // 이번 실행 동안만
          }
          setOff(true)
        }}
      >
        그만 보기
      </button>
    </div>
  )
}
