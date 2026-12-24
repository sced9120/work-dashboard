import { useEffect, useRef, useState } from 'react'
import { daysLeft, isYmd, nextOf, splitSteps, type StepInput, type StepPatch, type TaskStep } from '../../shared/work'
import { todayStr } from '../lib/util'
import Icon from './Icon'

interface Props {
  taskId: number
  steps: TaskStep[]
  onSteps: (next: TaskStep[]) => void
  /** 이 단계의 문서를 만들러 간다 */
  onMakeDoc?: (step: TaskStep, how: '문서' | '기안문') => void
}

export const dday = (ymd: string): string => {
  const n = daysLeft(ymd, todayStr())
  return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `${-n}일 지남`
}
export const ddayTone = (ymd: string): string => {
  const n = daysLeft(ymd, todayStr())
  return n < 0 ? 'badge-danger' : n <= 7 ? 'badge-warn' : ''
}
export const shortDate = (ymd: string): string => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`

/** 날짜 칸 — 글쇠로 치는 도중의 값(0002-…)은 저장하지 않고, 다 적었을 때만 넘긴다 */
export function DateCell({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }): JSX.Element {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <input
      type="date"
      className="step-date"
      aria-label={label}
      value={v}
      onChange={(e) => {
        const next = e.target.value
        setV(next)
        if (isYmd(next) && next >= '2000') onSave(next)
      }}
      onBlur={() => {
        if (v === '' && value) onSave('')
        else if (!isYmd(v) || v < '2000') setV(value)
      }}
    />
  )
}

/** 단계 목록 — 체크 · 이름 고치기 · 날짜 · 서식 메모 · 차례 · 지우기 · 더하기 */
export default function StepChecklist({ taskId, steps, onSteps, onMakeDoc }: Props): JSX.Element {
  const [text, setText] = useState('')
  const [edit, setEdit] = useState<{ id: number; title: string } | null>(null)
  const [note, setNote] = useState<{ id: number; text: string } | null>(null)
  /** 방금 지운 단계 — 되돌릴 수 있게 */
  const [gone, setGone] = useState<{ step: TaskStep; at: number } | null>(null)
  /** [문서 만들기] 를 펼친 단계 */
  const [making, setMaking] = useState(0)
  const adding = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setText('')
    setEdit(null)
    setNote(null)
    setGone(null)
    setMaking(0)
  }, [taskId])

  const patch = async (id: number, p: StepPatch): Promise<void> => onSteps(await window.api.steps.update(id, p))

  const add = async (list: StepInput[], at?: number): Promise<void> => {
    if (adding.current || !list.length) return
    adding.current = true
    try {
      onSteps(await window.api.steps.add(taskId, list, at))
    } finally {
      adding.current = false
    }
  }

  const submit = async (): Promise<void> => {
    const title = text.trim()
    if (!title) return
    setText('')
    await add([{ title }])
    input.current?.focus()
  }

  const move = async (i: number, by: number): Promise<void> => {
    const ids = steps.map((s) => s.id)
    const [id] = ids.splice(i, 1)
    ids.splice(i + by, 0, id)
    onSteps(await window.api.steps.reorder(taskId, ids))
  }

  const commitTitle = async (): Promise<void> => {
    if (!edit) return
    const { id, title } = edit
    setEdit(null)
    if (title.trim() && title.trim() !== steps.find((s) => s.id === id)?.title) await patch(id, { title })
  }

  const commitNote = async (): Promise<void> => {
    if (!note) return
    const { id, text: t } = note
    setNote(null)
    if (t.trim() !== steps.find((s) => s.id === id)?.form_note) await patch(id, { form_note: t })
  }

  return (
    <div className="steps">
      <ol className="step-list">
        {steps.map((s, i) => (
          <li key={s.id} className={`step-row ${s.done ? 'done' : ''}`}>
            <input type="checkbox" className="step-check" checked={!!s.done} aria-label={`${s.title} 마침`} onChange={() => void patch(s.id, { done: s.done ? 0 : 1 })} />
            <div className="step-main">
              {edit?.id === s.id ? (
                <input
                  type="text"
                  className="step-edit"
                  aria-label="단계 이름"
                  value={edit.title}
                  autoFocus
                  onChange={(e) => setEdit({ id: s.id, title: e.target.value })}
                  onBlur={() => void commitTitle()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) void commitTitle()
                    if (e.key === 'Escape') setEdit(null)
                  }}
                />
              ) : (
                <button className={`step-title ${s.done ? 'check-done' : ''}`} title="눌러서 고칩니다" onClick={() => setEdit({ id: s.id, title: s.title })}>
                  {s.title}
                </button>
              )}
              <div className="step-sub">
                {note?.id === s.id ? (
                  <input
                    type="text"
                    className="step-note-edit"
                    aria-label="서식 · 붙임"
                    value={note.text}
                    placeholder="예: [붙임 1] 운영 계획서 서식"
                    autoFocus
                    onChange={(e) => setNote({ id: s.id, text: e.target.value })}
                    onBlur={() => void commitNote()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) void commitNote()
                      if (e.key === 'Escape') setNote(null)
                    }}
                  />
                ) : (
                  s.form_note && (
                    <button className="step-note" title="눌러서 고칩니다" onClick={() => setNote({ id: s.id, text: s.form_note })}>
                      <Icon name="file" size={12} /> {s.form_note}
                    </button>
                  )
                )}
                {s.ref_date && !s.due_date && (
                  <span className="step-ref">
                    지난번 {shortDate(s.ref_date)}
                    <button className="link" title={`${nextOf(s.ref_date, todayStr())} 로 넣습니다`} onClick={() => void patch(s.id, { due_date: nextOf(s.ref_date, todayStr()) })}>
                      이번 날짜로 넣기
                    </button>
                  </span>
                )}
                {making === s.id && onMakeDoc && (
                  <div className="row step-docs" role="group" aria-label={`${s.title} 문서 만들기`}>
                    <button className="btn btn-sm btn-primary" title="제목 · 원본 공문을 채운 채로 [학교 문서 만들기] 를 엽니다" onClick={() => onMakeDoc(s, '문서')}>
                      학교 문서 만들기
                    </button>
                    <button className="btn btn-sm" title="원본 공문을 근거로 기안문을 씁니다" onClick={() => (setMaking(0), onMakeDoc(s, '기안문'))}>
                      기안문 쓰기
                    </button>
                    <span className="muted">만든 파일은 이 업무의 자료로 붙습니다</span>
                  </div>
                )}
              </div>
            </div>
            {s.due_date && !s.done && <span className={`badge ${ddayTone(s.due_date)}`}>{dday(s.due_date)}</span>}
            <DateCell value={s.due_date} label={`${s.title} 날짜`} onSave={(v) => void patch(s.id, { due_date: v })} />
            {onMakeDoc && !s.done && (
              <button className="btn btn-sm btn-ghost step-make" aria-expanded={making === s.id} aria-label={`${s.title} 문서 만들기`} onClick={() => setMaking(making === s.id ? 0 : s.id)}>
                문서 만들기
              </button>
            )}
            <span className="step-tools">
              <button className="icon-btn" aria-label={`${s.title} 서식 · 붙임 적기`} title="서식 · 붙임 적기" onClick={() => setNote({ id: s.id, text: s.form_note })}>
                <Icon name="file" size={13} />
              </button>
              <button className="icon-btn" aria-label={`${s.title} 위로`} title="위로" disabled={i === 0} onClick={() => void move(i, -1)}>
                ↑
              </button>
              <button className="icon-btn" aria-label={`${s.title} 아래로`} title="아래로" disabled={i === steps.length - 1} onClick={() => void move(i, 1)}>
                ↓
              </button>
              <button
                className="icon-btn"
                aria-label={`${s.title} 지우기`}
                title="지우기"
                onClick={() =>
                  void (async () => {
                    onSteps(await window.api.steps.remove(s.id))
                    setGone({ step: s, at: i })
                  })()
                }
              >
                ×
              </button>
            </span>
          </li>
        ))}
      </ol>

      {gone && (
        <div className="step-gone small" role="status">
          '{gone.step.title}' 단계를 지웠습니다.{' '}
          <button
            className="link"
            onClick={() => {
              const g = gone
              setGone(null)
              void add([g.step], g.at)
            }}
          >
            되돌리기
          </button>
        </div>
      )}

      <form
        className="step-add"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input
          ref={input}
          type="text"
          value={text}
          aria-label="새 단계"
          placeholder="할 일을 적고 Enter — 여러 줄을 붙여 넣으면 줄마다 단계가 됩니다"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const raw = e.clipboardData.getData('text/plain')
            const list = splitSteps(raw)
            if (!/\n/.test(raw.trim()) || !list.length) return
            e.preventDefault()
            void add(list.map((title) => ({ title })))
          }}
        />
        <button className="btn" disabled={!text.trim()}>
          단계 더하기
        </button>
      </form>
    </div>
  )
}
