import { useEffect, useState } from 'react'
import BusyButton from './BusyButton'
import type { Task, TaskInput } from '../../shared/types'

export const BLANK: TaskInput = {
  title: '',
  task_date_display: '',
  task_date_raw: '',
  task_type: '직접 등록',
  workflow: '',
  draft_full: '',
  key_points: '',
  filename: '',
  is_completed: 0,
  document_id: 0
}

interface Props {
  /** 수정 대상. 없으면 새로 등록하는 형태가 된다. */
  task?: Task
  onSave: (value: TaskInput) => Promise<void> | void
  onCancel?: () => void
  saveLabel?: string
  /** 이름 · 시기만 고친다 (단계 · 요령 · 본문은 업무 화면에서 바로 고친다) */
  head?: boolean
  /** 고를 수 있는 업무 묶음 — 주면 묶음 칸을 보인다 */
  bundles?: string[]
}

export default function TaskForm({ task, onSave, onCancel, saveLabel, head, bundles }: Props): JSX.Element {
  const [value, setValue] = useState<TaskInput>(BLANK)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (task) {
      const { id: _id, ...rest } = task
      setValue(rest)
    } else {
      setValue(BLANK)
    }
  }, [task])

  const set = (patch: Partial<TaskInput>): void => setValue((v) => ({ ...v, ...patch }))

  const submit = async (): Promise<void> => {
    setBusy(true)
    try {
      await onSave(value)
      if (!task) setValue(BLANK)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="field">
        <label>업무명</label>
        <input
          type="text"
          value={value.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="예: 학교생활기록부 정정 대장 정리"
        />
      </div>

      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="field" style={{ flex: 1, minWidth: 160 }}>
          <label>시기</label>
          <input
            type="text"
            value={value.task_date_display}
            onChange={(e) => set({ task_date_display: e.target.value })}
            placeholder="예: 3월 1주, 수시"
          />
          <div className="hint">“○월 ○주” 형식으로 적으면 학사 일정 차례로 저절로 늘어섭니다.</div>
        </div>
        <div className="field" style={{ flex: 1, minWidth: 160 }}>
          <label>원본 날짜 (선택)</label>
          <input
            type="text"
            value={value.task_date_raw}
            onChange={(e) => set({ task_date_raw: e.target.value })}
            placeholder="예: 2026-03-05 접수"
          />
        </div>
      </div>

      {bundles && (
        <div className="field">
          <label>업무 묶음 (선택)</label>
          <input
            type="text"
            list="task-bundles"
            value={value.bundle ?? ''}
            onChange={(e) => set({ bundle: e.target.value })}
            placeholder="예: 방과후학교 — 비워 두면 제목을 보고 정합니다"
          />
          <datalist id="task-bundles">
            {bundles.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </div>
      )}

      {!head && (
        <>
      <div className="field">
        <label>단계 (한 줄에 하나씩)</label>
        <textarea
          value={value.workflow}
          onChange={(e) => set({ workflow: e.target.value })}
          placeholder={'공문 접수\n기안 작성\n결재 후 회신'}
        />
        <div className="hint">비워 두고 등록한 뒤 기본 틀이나 작년 단계로 채울 수도 있습니다.</div>
      </div>

      <div className="field">
        <label>내 요령 · 유의사항</label>
        <textarea
          value={value.key_points}
          onChange={(e) => set({ key_points: e.target.value })}
          placeholder="놓치기 쉬운 부분, 담당 부서 연락처 등"
          style={{ minHeight: 70 }}
        />
      </div>

      <div className="field">
        <label>상세 본문</label>
        <textarea
          value={value.draft_full}
          onChange={(e) => set({ draft_full: e.target.value })}
          placeholder="공문 원문이나 자세한 설명"
          style={{ minHeight: 160 }}
        />
      </div>
        </>
      )}

      <div className="row row-end">
        {onCancel && (
          <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            취소
          </button>
        )}
        <BusyButton
          className="btn btn-primary"
          onRun={() => submit()}
          disabled={busy || !value.title.trim()}
        >
          {saveLabel ?? '저장'}
        </BusyButton>
      </div>
    </div>
  )
}
