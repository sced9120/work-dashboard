import { useState } from 'react'
import type { WorkStep } from '../../shared/steps'
import { stepsSummary } from '../../shared/steps'

/**
 * 과정 줄 (3.8.6~) — 답을 기다리는 동안 AI 가 지금 무엇을 하고 있는지.
 * 하는 중인 줄은 돌고, 끝난 줄은 ✓. 다 끝나면(done) "과정 n단계" 한 줄로 접히고 눌러서 펼쳐 본다.
 * 줄은 일을 하는 코드가 보낸 것만 그린다(꾸며 낸 타이머가 아님). 움직임 줄이기 설정을 따른다(themes.css).
 */
export default function StepList({ steps, done, compact }: { steps: WorkStep[]; done?: boolean; compact?: boolean }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  if (!steps.length) return null
  const list = (
    <ol className="steps-list">
      {steps.map((s) => (
        <li key={s.id} className={`steps-item ${s.state}`}>
          <span className="steps-mark" aria-hidden="true">
            {s.state === 'done' ? '✓' : s.state === 'warn' ? '!' : s.state === 'skip' ? '–' : ''}
          </span>
          <span className="steps-label">{s.label}</span>
          {s.detail && <span className="steps-detail">{s.detail}</span>}
        </li>
      ))}
    </ol>
  )
  if (!done) {
    return (
      <div className={`steps live ${compact ? 'compact' : ''}`} role="status" aria-live="polite" aria-label="AI 가 하는 일">
        {list}
      </div>
    )
  }
  return (
    <div className={`steps closed ${compact ? 'compact' : ''}`}>
      <button type="button" className="steps-toggle" onClick={() => setOpen(!open)} aria-expanded={open} title="AI 가 이 답을 만든 과정을 봅니다">
        {stepsSummary(steps)} {open ? '▲' : '▼'}
      </button>
      {open && list}
    </div>
  )
}
