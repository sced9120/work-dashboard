import { useEffect, useMemo, useState } from 'react'
import type { Doc, DocFull } from '../../shared/types'
import { schoolYearLabel } from '../../shared/types'
import type { PageId } from '../App'
import { openBundle } from '../lib/originals'

const PAGE = 50

/** 보관한 공문 원문 모두 — 업무에 잇지 않은 것도 여기서는 보인다 (3.9.9~) */
export default function StoredDocs({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [q, setQ] = useState('')
  const [n, setN] = useState(PAGE)
  const [open, setOpen] = useState<DocFull | null>(null)

  useEffect(() => {
    let live = true
    void window.api.docs.list().then((d) => live && setDocs(d))
    return () => {
      live = false
    }
  }, [])

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return (docs ?? []).filter((d) => words.every((w) => d.filename.toLowerCase().includes(w)))
  }, [docs, q])

  const show = async (id: number): Promise<void> => setOpen(open?.id === id ? null : await window.api.docs.get(id))

  if (!docs) return <div className="muted">불러오는 중…</div>
  if (!docs.length)
    return (
      <div className="empty">
        보관한 공문이 없습니다. 공문을 올려 업무로 만들면 원문이 여기에도 남습니다.
        <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
          <button className="btn btn-sm btn-primary" onClick={() => onGo('학습')}>
            문서로 업무 만들기
          </button>
        </div>
      </div>
    )
  return (
    <div className="card">
      <div className="row">
        <input
          type="text"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setN(PAGE)
          }}
          placeholder="파일 이름으로 찾기"
          aria-label="보관한 공문 찾기"
          style={{ flex: 1, minWidth: 220 }}
        />
        <button className="btn" title="본문에 든 낱말로 찾습니다" onClick={() => onGo('검색')}>
          본문까지 찾기
        </button>
      </div>
      <p className="muted small">
        {q.trim() ? `찾은 공문 ${list.length}건` : `보관한 공문 ${docs.length}건`} · 누르면 원문이 펼쳐집니다
      </p>
      <ul className="work-list">
        {list.slice(0, n).map((d) => (
          <li key={d.id}>
            <button className="work-open ref-doc" aria-expanded={open?.id === d.id} onClick={() => void show(d.id)}>
              <span className="work-when">{d.doc_date || '날짜 미상'}</span>
              <span className="work-title">{d.filename}</span>
              {d.school_year > 0 && <span className="badge">{schoolYearLabel(d.school_year)}</span>}
              <span className="work-n muted">{d.chars.toLocaleString()}자</span>
            </button>
            {open?.id === d.id && (
              <>
                <div className="row" style={{ margin: '6px 0' }}>
                  <button className="btn btn-sm" onClick={() => openBundle({ docId: d.id })}>
                    원본 · 첨부 보기
                  </button>
                  <span className="muted small">첨부까지 묻기 · 기안문 쓰기 · 첨부 문서 만들기도 그 창에서 합니다</span>
                </div>
                <pre className="flow-view">{open.content}</pre>
              </>
            )}
          </li>
        ))}
      </ul>
      {list.length > n && (
        <button className="btn btn-sm" onClick={() => setN(n + PAGE)}>
          더 보기 (남은 {list.length - n}건)
        </button>
      )}
    </div>
  )
}
