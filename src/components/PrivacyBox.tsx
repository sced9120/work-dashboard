import { useEffect, useRef, useState } from 'react'
import type { VeilPeek, VeilWords } from '../../shared/privacy'
import { useToast } from '../lib/toast'

interface Props {
  /** 보낼 글 — 눌렀을 때 모은다 */
  texts: () => string[] | Promise<string[]>
  /** 도우미 대화면 그 대화의 가명표로 보여 준다 */
  chatId?: string
  /** 끄고 켤 수 있는 화면만 */
  on?: boolean
  onToggle?: (on: boolean) => void
  disabled?: boolean
  /** 켜짐 옆에 붙일 설명 */
  note?: string
  /** 이 화면에서만 더 가릴 이름 */
  names?: () => string[]
  /** 여기서 미리 보이지 못하는 것 */
  unseen?: string
}

/**
 * 개인정보 가리기 (3.9.15~) — AI 로 보내기 전에 무엇이 어떤 가명으로 나가는지 보고,
 * [더 가릴 말] · [가리지 않을 말] 을 더한다. 말 목록은 모든 화면이 함께 쓰고 이 PC 에만 있다.
 */
export default function PrivacyBox({ texts, chatId, on = true, onToggle, disabled, note, names, unseen }: Props): JSX.Element {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [seen, setSeen] = useState<VeilPeek | null>(null)
  const [words, setWords] = useState<VeilWords>({ more: [], keep: [] })
  const [more, setMore] = useState('')
  const [keep, setKeep] = useState('')
  const at = useRef(0)

  const look = async (): Promise<void> => {
    const n = ++at.current
    setBusy(true)
    try {
      const [p, w] = await Promise.all([window.api.privacy.peek(await texts(), chatId, names?.()), window.api.privacy.words()])
      if (n !== at.current) return
      setSeen(p)
      setWords(w)
    } catch (e) {
      if (n === at.current) toast(e instanceof Error ? e.message : String(e), 'err')
    } finally {
      if (n === at.current) setBusy(false)
    }
  }

  // 다른 대화로 옮기거나 끄면 앞 글이 남아 보이지 않게
  useEffect(() => {
    at.current++
    setOpen(false)
    setSeen(null)
    setBusy(false)
  }, [chatId, on])

  const save = async (next: VeilWords): Promise<void> => {
    await window.api.privacy.setWords(next)
    await look()
  }
  const add = async (kind: 'more' | 'keep', raw: string): Promise<void> => {
    const list = raw.split(/[\n,，]/).map((w) => w.trim()).filter(Boolean)
    if (!list.length) return
    if (list.some((w) => w.length < 2)) toast('한 글자는 넣을 수 없습니다. 두 글자 이상 적어 주세요.', 'err')
    const other = kind === 'more' ? 'keep' : 'more'
    // 한쪽에 넣으면 다른 쪽에서는 뺀다
    await save({ [kind]: [...words[kind], ...list], [other]: words[other].filter((w) => !list.includes(w)) } as unknown as VeilWords)
    if (kind === 'more') setMore('')
    else setKeep('')
  }
  const chips = (kind: 'more' | 'keep'): JSX.Element | null =>
    words[kind].length ? (
      <div className="pv-chips">
        {words[kind].map((w) => (
          <span key={w} className="pv-chip">
            {w}
            <button type="button" disabled={busy} aria-label={`'${w}' 빼기`} title="빼기" onClick={() => void save({ ...words, [kind]: words[kind].filter((x) => x !== w) })}>
              ✕
            </button>
          </span>
        ))}
      </div>
    ) : null

  return (
    <div className="pv">
      <div className="pv-bar">
        {onToggle ? (
          <label className="pv-on">
            <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onToggle(e.target.checked)} />
            <span>개인정보 가리기</span>
          </label>
        ) : (
          <span className="pv-on">개인정보 가리기 켜짐</span>
        )}
        <span className={on ? 'muted small' : 'pv-off small'}>
          {on ? (note ?? '이름 · 연락처 · 주소를 가명으로 바꿔 보내고, 답과 파일에서 되돌립니다.') : '꺼짐 — 이름 · 연락처가 그대로 AI 로 갑니다.'}
        </span>
        {on && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            aria-expanded={open}
            disabled={disabled}
            onClick={() => {
              setOpen(!open)
              if (!open) void look()
            }}
          >
            {open ? '닫기' : '가려진 것 보기'}
          </button>
        )}
      </div>

      {open && on && (
        <div className="pv-panel">
          <div className="pv-head">
            <b>{busy ? '찾는 중…' : seen ? (seen.items.length ? `가명으로 바꿀 것 ${seen.items.length}가지` : seen.text ? '가릴 것을 찾지 못했습니다' : '보낼 글이 아직 없습니다') : ''}</b>
            <button type="button" className="link small" disabled={busy || disabled} onClick={() => void look()}>
              다시 보기
            </button>
          </div>
          {seen && seen.leaks.length > 0 && (
            <div className="note note-danger small" role="alert">
              가리지 못한 이름이 있어 이대로는 보내지 않습니다: {seen.leaks.join(', ')}. 글에서 빼거나 띄어 써 주세요.
            </div>
          )}
          {seen?.partial && <div className="muted small">글이 길어 보조 탐지는 앞부분만 봤습니다. 뒷부분은 명단 · 규칙으로만 가립니다.</div>}
          {seen && seen.items.length > 0 && (
            <ul className="pv-items">
              {seen.items.map((x) => (
                <li key={x.alias + x.real}>
                  <span className="pv-real">{x.real}</span>
                  <span className="muted" aria-label="바뀌는 말">
                    → {x.alias}
                  </span>
                  <button type="button" className="link small" disabled={busy} onClick={() => void add('keep', x.real)}>
                    가리지 않기
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="pv-words">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void add('more', more)
              }}
            >
              <label>
                더 가릴 말
                <input type="text" value={more} onChange={(e) => setMore(e.target.value)} placeholder="예: 길동, 꿈빛지역아동센터" />
              </label>
              <button className="btn btn-sm" disabled={busy || !more.trim()}>
                더하기
              </button>
              {chips('more')}
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void add('keep', keep)
              }}
            >
              <label>
                가리지 않을 말
                <input type="text" value={keep} onChange={(e) => setKeep(e.target.value)} placeholder="예: 한마음, 이음교실" />
              </label>
              <button className="btn btn-sm" disabled={busy || !keep.trim()}>
                더하기
              </button>
              {chips('keep')}
            </form>
          </div>
          {seen?.text && (
            <details className="small">
              <summary>AI 에 갈 글 보기</summary>
              <pre className="pv-text">{seen.text}</pre>
            </details>
          )}
          {unseen && <div className="muted small">{unseen}</div>}
          <div className="muted small">찾지 못하는 이름도 있으니 보내기 전에 한 번 봐 주세요. 사진 · 스캔 PDF 속 글자는 가리지 못합니다. 가명 대응표는 이 PC 의 메모리에만 있습니다.</div>
        </div>
      )}
    </div>
  )
}
