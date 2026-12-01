/**
 * 홈에서 바로 넣는 메모 · 일정 (3.8.1~) — 화면 오른쪽 아래 모서리에서 올라온다.
 * 둘 다 달력의 일정으로 저장해서 '오늘 할 일' 과 달력에 함께 보인다. 메모는 시각 없는 하루짜리.
 */
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { CalEventInput } from '../../shared/types'
import { BLANK_EVENT, EVENT_COLORS } from '../../shared/types'
import { eventsChanged } from '../lib/events'
import { useToast } from '../lib/toast'

type Kind = '메모' | '일정'

/** 닫히는 움직임의 길이 — themes.css 의 .edock.closing 과 맞춘다 */
const CLOSE_MS = 220

export default function EventDock({ date, onClose }: { date: string; onClose: () => void }): JSX.Element {
  const toast = useToast()
  const [kind, setKind] = useState<Kind>('메모')
  const [form, setForm] = useState<CalEventInput>({ ...BLANK_EVENT, event_date: date, end_date: date })
  const [closing, setClosing] = useState(false)
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const timer = useRef(0)

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
    return () => window.clearTimeout(timer.current)
  }, [])

  const close = (): void => {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(onClose, CLOSE_MS)
  }

  const patch = (p: Partial<CalEventInput>): void => setForm((f) => ({ ...f, ...p }))

  const save = async (): Promise<void> => {
    if (saving || closing) return
    // 메모는 제목 없이 내용만 적어도 첫 줄을 제목으로 삼는다
    const title = form.title.trim() || (kind === '메모' ? form.content.trim().split('\n')[0].slice(0, 60) : '')
    if (!title) {
      toast(kind === '메모' ? '할 일을 적어 주세요.' : '일정 제목을 적어 주세요.', 'err')
      titleRef.current?.focus()
      return
    }
    if (!form.event_date) {
      toast('날짜를 골라 주세요.', 'err')
      return
    }
    const timed = kind === '일정'
    const end = timed && form.end_date && form.end_date >= form.event_date ? form.end_date : form.event_date
    setSaving(true)
    try {
      await window.api.events.add({
        ...BLANK_EVENT,
        event_date: form.event_date,
        end_date: end,
        start_time: timed ? form.start_time : '',
        title,
        content: form.content,
        color: timed ? form.color : BLANK_EVENT.color,
        remind: timed ? form.remind : 0
      })
    } catch {
      toast('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.', 'err')
      setSaving(false)
      return
    }
    eventsChanged()
    const [, m, d] = form.event_date.split('-').map(Number)
    toast(form.event_date === date ? '오늘 할 일에 넣었습니다.' : `${m}. ${d}. 달력에 넣었습니다.`, 'ok')
    close()
  }

  const onKey = (e: KeyboardEvent): void => {
    // 위젯 판의 키 조작으로 번지지 않게
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target === titleRef.current)) {
      e.preventDefault()
      void save()
    }
  }

  // 위젯은 transform 으로 놓여 있어 그 안에 두면 칸에 갇힌다 — 문서 바닥에 그리고, 누르기가 위젯으로 번지지 않게 막는다
  return createPortal(
    <section
      className={`edock ${closing ? 'closing' : ''}`}
      role="dialog"
      aria-label="메모 · 일정 넣기"
      onKeyDown={onKey}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="edock-head">
        <div className="edock-kinds" role="tablist" aria-label="넣을 것">
          {(['메모', '일정'] as Kind[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button type="button" className="edock-x" onClick={close} aria-label="닫기">
          ✕
        </button>
      </div>

      <input
        ref={titleRef}
        type="text"
        className="edock-title"
        value={form.title}
        onChange={(e) => patch({ title: e.target.value })}
        placeholder={kind === '메모' ? '할 일 — 적고 Enter' : '일정 제목'}
        aria-label={kind === '메모' ? '할 일' : '일정 제목'}
      />

      <div className="edock-row">
        <label>
          <span>날짜</span>
          <input
            type="date"
            value={form.event_date}
            onChange={(e) => patch({ event_date: e.target.value, end_date: !form.end_date || form.end_date < e.target.value ? e.target.value : form.end_date })}
          />
        </label>
        {kind === '일정' && (
          <>
            <label>
              <span>끝나는 날</span>
              <input type="date" value={form.end_date} min={form.event_date} onChange={(e) => patch({ end_date: e.target.value })} />
            </label>
            <label>
              <span>시각 (비우면 종일)</span>
              <input type="time" value={form.start_time} onChange={(e) => patch({ start_time: e.target.value })} />
            </label>
          </>
        )}
      </div>

      {kind === '일정' && (
        <div className="edock-row edock-opts">
          <div className="edock-colors" role="group" aria-label="색">
            {EVENT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`cal-swatch c-${c.id} ${form.color === c.id ? 'on' : ''}`}
                title={c.label}
                aria-label={c.label}
                aria-pressed={form.color === c.id}
                onClick={() => patch({ color: c.id })}
              />
            ))}
          </div>
          <label className="edock-check">
            <input type="checkbox" checked={form.remind === 1} onChange={(e) => patch({ remind: e.target.checked ? 1 : 0 })} />
            <span>기한으로 챙기기</span>
          </label>
        </div>
      )}

      <textarea
        className="edock-memo"
        value={form.content}
        onChange={(e) => patch({ content: e.target.value })}
        placeholder="메모 (선택)"
        aria-label="메모 내용"
        rows={3}
      />

      <div className="edock-foot">
        <span className="muted small">달력에도 함께 들어갑니다 · Ctrl+Enter 저장</span>
        <span className="spacer" />
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void save()} disabled={saving}>
          저장
        </button>
      </div>
    </section>,
    document.body
  )
}
