import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { PageId } from '../App'
import type { BundlePart, DocBundle, FilePreview } from '../../shared/bundle'
import { askBundle, makeAttachment, onOpenBundle, setGo, type OpenBundle } from '../lib/originals'
import { useToast } from '../lib/toast'
import BusyButton from './BusyButton'
import GianmunCard from './GianmunCard'
import PdfPages from './PdfPages'

const QUICK = ['이 공문을 처리하는 순서를 흐름도로 그려 주세요', '무엇을 언제까지 어디로 내야 하나요?', '첨부마다 무엇이 들어 있는지 정리해 주세요', '우리 학교가 채워야 할 서식과 칸을 알려 주세요']
const size = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)

/**
 * 공문 원본 · 첨부 보기 (3.9.11~) — 본문과 첨부를 한 창에서 원래 모양으로 보고,
 * 그대로 도우미에게 묻거나 기안문 · 붙임 문서를 쓴다. 어디서나 openBundle() 로 연다.
 */
export default function BundleViewer({ onGo }: { onGo: (p: PageId) => void }): JSX.Element | null {
  const toast = useToast()
  const [req, setReq] = useState<OpenBundle | null>(null)
  const [b, setB] = useState<DocBundle | null>(null)
  const [at, setAt] = useState('')
  const [off, setOff] = useState<string[]>([])
  const [mode, setMode] = useState<'원본' | '글자'>('원본')
  const [view, setView] = useState<{ of: string; p: FilePreview } | null>(null)
  const [writing, setWriting] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<HTMLElement | null>(null)

  useEffect(() => setGo(onGo), [onGo])

  const load = useCallback(async (docId: number): Promise<DocBundle | null> => {
    const got = await window.api.origin.bundle(docId)
    setB(got)
    return got
  }, [])

  useEffect(
    () =>
      onOpenBundle((d) => {
        from.current = document.activeElement as HTMLElement | null
        void load(d.docId).then((got) => {
          if (!got) return toast('보관함에서 지운 공문입니다.', 'err')
          setReq(d)
          setAt((got.parts.find((p) => p.docId === d.docId) ?? got.parts[0])?.name ?? '')
          setOff([])
          setMode('원본')
          setView(null)
          setWriting(false)
          setQ('')
        })
      }),
    [load, toast]
  )

  const close = useCallback((): void => {
    setReq(null)
    from.current?.focus?.()
  }, [])

  useEffect(() => {
    if (!req) return
    box.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [req, close])

  const cur: BundlePart | undefined = b?.parts.find((p) => p.name === at)
  const showing = `${cur?.docId ?? 0}:${cur?.fileId ?? 0}:${cur?.fileId ? mode : '글자'}`
  useEffect(() => {
    if (!req || !cur) return
    let live = true
    const done = (p: FilePreview): void => {
      if (live) setView({ of: showing, p })
    }
    if (cur.fileId && mode === '원본')
      void window.api.origin.preview(cur.fileId).then(done, () => done({ kind: 'text', text: '', note: '원본을 읽지 못했습니다. [파일 열기]로 보세요.' }))
    else if (cur.docId) void window.api.docs.get(cur.docId).then((d) => done({ kind: 'text', text: d?.content ?? '', note: cur.fileId ? undefined : '글만 보관한 공문입니다. 왼쪽 [원본 파일 넣기]로 받은 파일을 넣으면 원래 모양으로 볼 수 있습니다.' }))
    else done({ kind: 'text', text: '', note: '이 파일에서는 글을 읽지 못했습니다.' })
    return () => {
      live = false
    }
    // showing 이 바뀔 때만 다시 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req, showing])

  if (!req || !b) return null

  const names = b.parts.filter((p) => p.part === '첨부' && !off.includes(p.name)).map((p) => p.name)
  const add = async (): Promise<void> => {
    const r = await window.api.origin.pick(b.headId)
    for (const e of r.errors) toast(e, 'err')
    if (!r.added) return
    await load(b.headId)
    toast(`원본 ${r.added}개를 넣었습니다.`, 'ok')
  }
  const open = async (p: BundlePart): Promise<void> => {
    const r = await window.api.origin.open(p.fileId)
    if (!r.ok) toast(r.message, 'err')
  }
  const ask = async (text: string): Promise<void> => {
    const skipped = await askBundle(b.headId, names, text)
    if (skipped.length) toast(`글을 읽지 못해 빼고 묻습니다: ${skipped.join(', ')}`, 'err')
    close()
  }
  const makeDoc = async (form?: BundlePart): Promise<void> => {
    const r = await makeAttachment({ title: form ? form.title.replace(/^\s*[[(<]?\s*(?:붙임|첨부|별첨|별지|서식)\s*\d*\s*[\])>.:_-]*\s*/, '') || form.title : '', docId: b.headId, docTitle: b.title, names, parts: form ? b.parts : [], form, task: req.task })
    if (r.problem) toast(r.problem, 'err')
    else if (r.form) toast(`'${r.form}' 서식을 골라 두었습니다. 채울 내용을 적고 설계도를 짜세요.`, 'ok')
    close()
  }

  const shown = view && view.of === showing ? view.p : null

  return createPortal(
    <div className="bv-back" onClick={close}>
      <div ref={box} tabIndex={-1} className="bv" role="dialog" aria-modal="true" aria-labelledby="bv-title" onClick={(e) => e.stopPropagation()}>
        <header className="bv-head">
          <b id="bv-title">{b.title}</b>
          {b.date && <span className="muted small">{b.date}</span>}
          <span className="spacer" />
          <button className="btn btn-sm btn-ghost" onClick={close}>
            닫기
          </button>
        </header>

        <div className="bv-body">
          <nav className="bv-list" aria-label="본문과 첨부">
            {b.parts.map((p) => (
              <div key={p.name} className={`bv-item ${p.name === at ? 'on' : ''}`}>
                <button className="bv-open" aria-current={p.name === at} onClick={() => (setAt(p.name), setWriting(false))}>
                  <span className="bv-part">{p.part}</span>
                  <span className="bv-name">{p.title}</span>
                  <span className="muted small">
                    {[p.ext, p.fileId ? size(p.size) : '원본 없음', p.chars ? '' : '글 못 읽음'].filter(Boolean).join(' · ')}
                  </span>
                </button>
                {p.part === '첨부' && (
                  <label className="bv-with">
                    <input type="checkbox" checked={!off.includes(p.name)} onChange={() => setOff(off.includes(p.name) ? off.filter((n) => n !== p.name) : [...off, p.name])} />
                    함께 보내기
                  </label>
                )}
              </div>
            ))}
            <BusyButton className="btn btn-sm" onRun={add}>
              원본 파일 넣기
            </BusyButton>
          </nav>

          <section className="bv-main">
            {writing ? (
              <GianmunCard docId={b.headId} task={req.task} picked={names} onClose={() => setWriting(false)} onLeave={close} onSaved={(p) => req.task && void window.api.work.addMade(req.task.id, p, req.task.stepId)} />
            ) : (
              cur && (
                <>
                  <div className="bv-tools">
                    {cur.fileId > 0 && cur.docId > 0 && (
                      <div className="tabs" role="radiogroup" aria-label="보는 방법">
                        {(['원본', '글자'] as const).map((m) => (
                          <button key={m} role="radio" aria-checked={mode === m} className={`tab ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>
                            {m === '원본' ? '원본 모양' : '읽은 글'}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="spacer" />
                    {cur.part === '첨부' && cur.fileId > 0 && /^hwpx?$/.test(cur.ext) && (
                      <BusyButton className="btn btn-sm" onRun={() => makeDoc(cur)}>
                        이 서식에 채우기
                      </BusyButton>
                    )}
                    {cur.fileId > 0 && (
                      <button className="btn btn-sm" title="읽기 전용 사본이라 받은 원본은 바뀌지 않습니다" onClick={() => void open(cur)}>
                        파일 열기
                      </button>
                    )}
                  </div>
                  <div className="bv-view">
                    {!shown ? (
                      <p className="muted">{/^hwpx?$/.test(cur.ext) && mode === '원본' && cur.fileId ? '한글로 쪽 모양을 만드는 중… 몇 초 걸립니다.' : '여는 중…'}</p>
                    ) : (
                      <>
                        {shown.note && <div className="note note-info">{shown.note}</div>}
                        {shown.kind === 'pdf' && <PdfPages data={shown.data} />}
                        {shown.kind === 'image' && <Picture data={shown.data} mime={shown.mime} name={cur.title} />}
                        {shown.kind === 'text' && shown.text && <pre className="flow-view">{shown.text}</pre>}
                      </>
                    )}
                  </div>
                </>
              )
            )}
          </section>
        </div>

        {!writing && (
          <footer className="bv-foot">
            <form
              className="bv-ask"
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                if (q.trim()) void ask(q.trim())
              }}
            >
              <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={names.length ? `본문과 첨부 ${names.length}개를 함께 보고 답합니다` : '이 공문에 대해 물어보기'} aria-label="이 공문에 대해 물어보기" />
              <button type="submit" className="btn" disabled={!q.trim()}>
                물어보기
              </button>
            </form>
            <div className="bv-quick">
              {QUICK.map((x) => (
                <button key={x} className="bv-chip" onClick={() => void ask(x)}>
                  {x}
                </button>
              ))}
              <span className="spacer" />
              <BusyButton className="btn btn-sm" onRun={() => makeDoc()}>
                첨부 문서 만들기
              </BusyButton>
              <button className="btn btn-sm btn-primary" onClick={() => setWriting(true)}>
                기안문 쓰기
              </button>
            </div>
          </footer>
        )}
      </div>
    </div>,
    document.body
  )
}

function Picture({ data, mime, name }: { data: Uint8Array; mime: string; name: string }): JSX.Element {
  const [src, setSrc] = useState('')
  useEffect(() => {
    const r = new FileReader()
    r.onload = () => setSrc(String(r.result))
    r.readAsDataURL(new Blob([data as BlobPart], { type: mime }))
  }, [data, mime])
  return src ? <img className="bv-pic" src={src} alt={name} /> : <p className="muted">여는 중…</p>
}
