import { useEffect, useState } from 'react'
import type { SetupStepId } from '../../shared/setup'
import { SETUP_STEPS, doneSteps, firstUndone, needCard } from '../../shared/setup'
import { loadSetup, openSetup, saveSetup, setupFacts, useSetupEpoch } from '../lib/setup'

/** 홈 맨 위 — 처음 설정을 하다 만 사람에게만 뜬다. 닫으면 다시 뜨지 않는다([설정] 에서 다시 열 수 있다) */
export default function SetupCard(): JSX.Element | null {
  const epoch = useSetupEpoch()
  const [state, setState] = useState(loadSetup)
  const [done, setDone] = useState<SetupStepId[] | null>(null)

  useEffect(() => {
    const st = loadSetup()
    setState(st)
    if (!st || st.dismissed) return
    let live = true
    void setupFacts().then((f) => {
      if (live) setDone(doneSteps(f, st))
    })
    return () => {
      live = false
    }
  }, [epoch])

  if (!done || !needCard(state, done)) return null
  const next = Math.max(0, firstUndone(done))
  return (
    <div className="card fr-card">
      <div className="fr-card-text">
        <b>
          처음 설정 {done.length}/{SETUP_STEPS.length}
        </b>
        <span className="muted small">다음 단계: {SETUP_STEPS[next].label}</span>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => openSetup(next, true)}>
        이어서 하기
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          const st = { confirm: [], ...state, dismissed: true }
          saveSetup(st)
          setState(st)
        }}
        title="다시 뜨지 않습니다. [설정] → 담당 업무에서 언제든 열 수 있습니다"
      >
        그만 보기
      </button>
    </div>
  )
}
