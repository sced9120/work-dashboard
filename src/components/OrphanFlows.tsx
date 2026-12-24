import { useState } from 'react'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'
import { moveTopicContent, type Orphan } from '../lib/topicStore'
import { UNSORTED } from '../lib/topics'

interface Props {
  orphans: Orphan[]
  /** 붙일 수 있는 주제 이름 */
  topics: string[]
  /** 붙이기 전에 — 고치던 그림을 먼저 저장한다 */
  before: () => Promise<void>
  /** 붙인 뒤 — 붙인 주제 이름 */
  onAttached: (topic: string) => Promise<void>
}

/**
 * 어느 주제에도 붙어 있지 않은 워크플로우 · 글 흐름도를 골라 붙인다.
 * 주제 이름이 바뀌거나 업무를 지워 떨어져 나간 것이라, 그린 것 자체는 그대로 남아 있다.
 */
export default function OrphanFlows({ orphans, topics, before, onAttached }: Props): JSX.Element | null {
  const ask = useConfirm()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const names = topics.filter((t) => t !== UNSORTED)
  if (!orphans.length || !names.length) return null

  const attach = async (o: Orphan): Promise<void> => {
    const to = target[o.name]
    if (!to || busy) return
    const ok = await ask({
      title: `'${o.name}' 을(를) '${to}' 주제에 붙일까요?`,
      body: '그 주제에 이미 그려 둔 것이 있으면 지우지 않고 그 아래에 이어 붙입니다.',
      okText: '붙이기'
    })
    if (!ok) return
    setBusy(true)
    try {
      await before()
      await moveTopicContent(o.name, to)
      await onAttached(to)
      toast(`'${to}' 주제에 붙였습니다.`, 'ok')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="note note-warn orphan-flows">
      <b>업무와 떨어진 흐름도가 {orphans.length}개 있습니다.</b>{' '}
      <button className="link" onClick={() => setOpen((v) => !v)}>
        {open ? '접기' : '주제에 붙이기'}
      </button>
      {open && (
        <div className="list" style={{ marginTop: 8 }}>
          {orphans.map((o) => (
            <div className="row" key={o.name} style={{ gap: 6 }}>
              <span style={{ flex: 1, minWidth: 90 }}>
                {o.name}{' '}
                <span className="muted small">
                  {[o.boxes ? `상자 ${o.boxes}` : '', o.text ? '글 흐름도' : ''].filter(Boolean).join(' · ')}
                </span>
              </span>
              <select
                value={target[o.name] ?? ''}
                aria-label={`'${o.name}' 을 붙일 주제`}
                onChange={(e) => setTarget({ ...target, [o.name]: e.target.value })}
                style={{ width: 'auto', maxWidth: 200 }}
              >
                <option value="">주제 고르기…</option>
                {names.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button className="btn btn-sm" disabled={!target[o.name] || busy} onClick={() => void attach(o)}>
                붙이기
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
