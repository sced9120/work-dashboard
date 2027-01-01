import { useEffect, useState } from 'react'
import { againText, monthsText, cycleText, type Repeat } from '../../shared/repeat'
import { eventsChanged } from '../lib/events'
import { useToast } from '../lib/toast'

/** 되풀이 업무 — 언제 하는지와 한 번 할 때의 차례 (3.9.15~). 달마다의 기한은 아래 단계 목록에 있다 */
export default function RepeatCard({ taskId, repeat, onSaved }: { taskId: number; repeat: Repeat & { doneMonths: number[] }; onSaved: () => Promise<void> }): JSX.Element {
  const toast = useToast()
  const [text, setText] = useState<string | null>(null)
  useEffect(() => setText(null), [taskId])

  const save = async (): Promise<void> => {
    if (text === null) return
    await window.api.work.repeatSteps(taskId, text.split('\n'))
    setText(null)
    await onSaved()
    eventsChanged()
    toast('한 번 할 때의 차례를 저장했습니다.', 'ok')
  }

  return (
    <div className="card repeat-card">
      <div className="card-title">
        <span>{cycleText(repeat)} 되풀이</span>
        <span className="muted small">
          {monthsText(repeat.months)} · {repeat.doneMonths.length}/{repeat.months.length}달 마침
        </span>
        <span className="spacer" />
        {text === null && (
          <button className="btn btn-sm" onClick={() => setText(repeat.steps.join('\n'))}>
            차례 고치기
          </button>
        )}
      </div>
      {text === null ? (
        <ol className="repeat-steps">
          {repeat.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
          <li className="again">↺ {againText(repeat)}</li>
        </ol>
      ) : (
        <>
          <textarea value={text} rows={Math.max(4, text.split('\n').length + 1)} aria-label="한 번 할 때의 차례 — 한 줄이 한 단계" onChange={(e) => setText(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn btn-sm btn-primary" onClick={() => void save()}>
              저장
            </button>
            <button className="btn btn-sm" onClick={() => setText(null)}>
              취소
            </button>
          </div>
        </>
      )}
      <p className="small muted" style={{ marginBottom: 0 }}>
        아래 단계는 달마다의 기한입니다. 한 달 것을 체크해도 다음 달 것은 남아 알림이 옵니다.
      </p>
    </div>
  )
}
