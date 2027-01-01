import { useEffect, useMemo, useRef, useState } from 'react'
import PrivacyBox from './PrivacyBox'
import BusyButton from './BusyButton'
import type { ModelChoice } from '../../shared/types'
import type { DocBundle } from '../../shared/bundle'
import { formFor } from '../../shared/bundle'
import { EMPTY_REF, GIANMUN_KINDS, extractRef, gianmunAttachments, gianmunHtml, gianmunKind, gianmunPlain, recipientOf, type GianmunKindId, type GianmunRef } from '../../shared/gianmun'
import { makeAttachment, openBundle, type OpenBundle } from '../lib/originals'
import { useToast } from '../lib/toast'
import GianmunPaper from './GianmunPaper'
import ModelPicker from './ModelPicker'
import PdfPages from './PdfPages'

interface Props {
  /** 보관된 공문(문서) 번호 */
  docId: number
  /** 화면에 보일 공문 이름 */
  docName?: string
  /** 업무의 단계에서 왔을 때 — 만들 문서 제목 · 알맞은 종류 · 추가로 쓸 내용의 첫 값 */
  start?: { title: string; kind: GianmunKindId; extra: string }
  /** 어느 업무의 기안문인지 — 붙임을 만들면 그 업무의 자료로 붙는다 */
  task?: OpenBundle['task']
  /** 원본 보기 창 안에서 — 창이 고른 첨부를 그대로 쓴다 */
  picked?: string[]
  onClose?: () => void
  /** 붙임을 만들러 다른 화면으로 넘어갈 때 — 덮고 있는 창을 닫는다 */
  onLeave?: () => void
  /** 한글 파일로 저장한 뒤 — 저장한 자리 */
  onSaved?: (path: string) => void
}

/**
 * 받은 공문으로 기안문 쓰기 — 보관된 공문 한 건(본문 + 고른 첨부)을 근거로 AI 가 기안문 초안을 쓴다.
 * 공문 속 이름 · 연락처는 가명으로 바꿔 보내고 받은 글에서 되돌린다. 쓰는 동안 옆에서 한글 문서 모양으로 보고(3.9.11~), 붙임 문서까지 이어서 만든다.
 */
export default function GianmunCard({ docId, docName, start, task, picked, onClose, onLeave, onSaved }: Props): JSX.Element {
  const toast = useToast()
  const [kind, setKind] = useState<GianmunKindId>(start?.kind ?? 'reply')
  const [ref, setRef] = useState<GianmunRef>(EMPTY_REF)
  const [extra, setExtra] = useState(start ? `기안문 제목: ${start.title}\n${start.extra}` : '')
  const [model, setModel] = useState<ModelChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [savedPath, setSavedPath] = useState('')
  const [bundle, setBundle] = useState<DocBundle | null>(null)
  const [off, setOff] = useState<string[]>([])
  const [school, setSchool] = useState('')
  /** 지금 초안을 쓴 종류 — 종류를 바꾸면 앞 기안문을 이어받아 쓸 수 있다 */
  const [wrote, setWrote] = useState<GianmunKindId | null>(null)
  const [carry, setCarry] = useState(true)
  const [real, setReal] = useState<{ of: string; pdf: Uint8Array } | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    let live = true
    void (async () => {
      const b = await window.api.origin.bundle(docId)
      // 첨부에서 눌렀어도 근거는 본문의 문서번호로
      const d = await window.api.docs.get(b?.headId ?? docId)
      const name = await window.api.setting.get('school_name')
      if (!live) return
      setBundle(b)
      setSchool(name ?? '')
      if (d) setRef(extractRef(d.content))
    })()
    return () => {
      live = false
    }
  }, [docId])

  const setField = (k: keyof GianmunRef, v: string): void => setRef((r) => ({ ...r, [k]: v }))
  const head = bundle?.headId ?? docId
  const atts = useMemo(() => bundle?.parts.filter((p) => p.part === '첨부') ?? [], [bundle])
  const names = picked ?? atts.filter((p) => !off.includes(p.name)).map((p) => p.name)
  const made = useMemo(() => gianmunAttachments(text), [text])
  const nextKind = !!text && wrote !== null && wrote !== kind

  const make = async (): Promise<void> => {
    setBusy(true)
    setError('')
    setSavedPath('')
    setReal(null)
    try {
      const r = await window.api.gianmun.draft({ docId: head, kind, ref, extra, model, with: names, prev: nextKind && carry ? text : '' })
      if (r.ok) {
        setText(r.text)
        setWrote(kind)
      } else setError(r.error || '기안문을 만들지 못했습니다.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (part: '전체' | '제목' | '본문'): Promise<void> => {
    const plain = gianmunPlain(text, part)
    if (!plain.trim()) return toast('복사할 글이 없습니다.', 'err')
    if (part === '제목') await window.api.clipboard.write(plain)
    else await window.api.clipboard.writeRich(gianmunHtml(text, part), plain)
    toast(part === '제목' ? '제목을 복사했습니다.' : `${part === '본문' ? '본문을' : '기안문을'} 복사했습니다. 한글 · 업무관리시스템에 붙여 넣으세요.`, 'ok')
  }

  const save = async (): Promise<void> => {
    const r = await window.api.gianmun.save({ name: gianmunPlain(text, '제목') || ref.title || '기안문', text })
    if (r.ok && r.path) {
      setSavedPath(r.path)
      onSaved?.(r.path)
      toast(r.message, 'ok')
    } else if (r.message !== '저장을 취소했습니다.') {
      toast(r.message, 'err')
    }
  }

  const showReal = async (): Promise<void> => {
    const at = ++seq.current
    const r = await window.api.gianmun.preview(text)
    if (at !== seq.current) return
    if (r.pdf) setReal({ of: text, pdf: r.pdf })
    else toast(r.why, 'err')
  }

  const makeOne = async (item: string): Promise<void> => {
    const r = await makeAttachment({ title: item, docId: head, docTitle: bundle?.title ?? docName ?? '', names, parts: atts, gianmun: text, task })
    onLeave?.()
    if (r.form) toast(`첨부로 온 서식 '${r.form}' 에 채우도록 골라 두었습니다.`, 'ok')
    else if (r.problem) toast(`${r.problem} 서식 없이 시작합니다.`, 'err')
  }

  const k = gianmunKind(kind)
  const to = kind === 'plan' || kind === 'notify' ? '내부결재' : recipientOf(ref.org)

  return (
    <div className="gianmun-card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <b>기안문 쓰기{docName ? ` — ${docName}` : ''}</b>
        <span className="row" style={{ gap: 6 }}>
          {!picked && (
            <button className="btn btn-sm btn-ghost" onClick={() => openBundle({ docId, task })}>
              원본 · 첨부 보기
            </button>
          )}
          {onClose && (
            <button className="btn btn-sm btn-ghost" onClick={onClose}>
              {picked ? '원본으로 돌아가기' : '닫기'}
            </button>
          )}
        </span>
      </div>

      <div className="field" style={{ marginTop: 10 }}>
        <label>기안 종류</label>
        <div className="tabs" role="radiogroup" aria-label="기안 종류">
          {GIANMUN_KINDS.map((x) => (
            <button
              key={x.id}
              role="radio"
              aria-checked={kind === x.id}
              className={`tab ${kind === x.id ? 'active' : ''}`}
              onClick={() => setKind(x.id)}
              disabled={busy}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 4 }}>
          {k.desc}
        </div>
      </div>

      <div className="field">
        <label>관련 공문 정보 (공문에서 찾아 채웠습니다. 틀리면 고치세요)</label>
        <div className="gianmun-ref">
          <input value={ref.org} onChange={(e) => setField('org', e.target.value)} placeholder="발신 기관 (예: ○○교육청)" disabled={busy} />
          <input value={ref.docNo} onChange={(e) => setField('docNo', e.target.value)} placeholder="문서번호 (예: 교육과-1234)" disabled={busy} />
          <input value={ref.date} onChange={(e) => setField('date', e.target.value)} placeholder="시행일자 (예: 2026. 3. 5.)" disabled={busy} />
          <input value={ref.title} onChange={(e) => setField('title', e.target.value)} placeholder="공문 제목" disabled={busy} />
        </div>
      </div>

      {!picked && atts.length > 0 && (
        <div className="field">
          <label>함께 볼 첨부</label>
          <div className="gm-atts">
            {atts.map((p) => (
              <label key={p.name} className="gm-att">
                <input type="checkbox" checked={!off.includes(p.name)} disabled={busy} onChange={() => setOff(off.includes(p.name) ? off.filter((n) => n !== p.name) : [...off, p.name])} />
                <span>{p.title}</span>
                {!p.chars && <span className="muted small">글을 읽지 못해 이름만 보냅니다</span>}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <label>추가로 쓸 내용 (일정 · 예산 · 대상 등 — 적지 않은 것은 ○○ 로 비워 둡니다)</label>
        <textarea
          rows={start ? 6 : 3}
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="예: 4월 둘째 주 수요일, 3학년 전체, 예산 없음"
          disabled={busy}
        />
      </div>

      {nextKind && (
        <label className="gm-att">
          <input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} />
          <span>지금 쓴 기안문({gianmunKind(wrote!).label})의 일정 · 대상 · 예산을 이어받아 쓰기</span>
        </label>
      )}
      <PrivacyBox
        disabled={busy}
        note="공문 · 첨부 속 이름 · 연락처를 가명으로 바꿔 보내고, 기안문에서 되돌립니다."
        texts={async () => {
          const body = (await window.api.docs.get(head))?.content ?? ''
          const parts: string[] = []
          for (const p of atts.filter((x) => names.includes(x.name) && x.docId)) parts.push((await window.api.docs.get(p.docId!))?.content ?? '')
          return [body, ...parts, ref.title, extra, nextKind && carry ? text : '']
        }}
      />
      <div className="row" style={{ gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <ModelPicker feature="scenario" label="쓸 모델" onReady={setModel} onChange={setModel} />
        <button className="btn btn-primary" onClick={() => void make()} disabled={busy}>
          {busy ? '만드는 중…' : nextKind ? `${k.label} 쓰기` : text ? '다시 만들기' : '기안문 만들기'}
        </button>
        {!text && !busy && (
          <button className="btn btn-ghost" onClick={() => setText(`${start?.title || '제목을 적으세요'}\n\n1. 관련: \n2. 위 호와 관련하여 `)}>
            직접 쓰기
          </button>
        )}
      </div>

      {error && (
        <div className="note note-danger" style={{ marginTop: 10 }}>
          {error}
        </div>
      )}

      {text && (
        <>
          <div className="gm-cols">
            <div className="field">
              <label htmlFor={`gm-text-${docId}`}>고치기 (첫 줄이 제목)</label>
              <textarea
                id={`gm-text-${docId}`}
                className="gianmun-text"
                rows={18}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setSavedPath('')
                }}
              />
            </div>
            <div className="field gm-view">
              <div className="gm-view-h">
                <label>한글 미리보기</label>
                <BusyButton className="btn btn-sm btn-ghost" title="이 PC 의 한글로 실제 쪽을 만들어 봅니다" onRun={showReal}>
                  {real ? '한글로 다시 보기' : '실제 한글 쪽으로 보기'}
                </BusyButton>
              </div>
              {real ? (
                <>
                  <div className="small muted gm-real-note">
                    저장하면 나오는 한글 파일의 모양입니다.{real.of !== text ? ' 그 뒤에 글을 고쳤습니다.' : ''}{' '}
                    <button className="link" onClick={() => setReal(null)}>
                      바로 보기로 돌아가기
                    </button>
                  </div>
                  <PdfPages data={real.pdf} />
                </>
              ) : (
                <GianmunPaper text={text} school={school} to={to} />
              )}
            </div>
          </div>
          <div className="row gm-acts">
            <button className="btn btn-sm btn-primary" onClick={() => void copy('전체')}>
              전체 복사
            </button>
            <button className="btn btn-sm" title="업무관리시스템의 제목 칸에" onClick={() => void copy('제목')}>
              제목만 복사
            </button>
            <button className="btn btn-sm" title="업무관리시스템의 본문 칸에" onClick={() => void copy('본문')}>
              본문만 복사
            </button>
            <BusyButton className="btn btn-sm" onRun={() => save()}>
              한글로 저장
            </BusyButton>
            {savedPath && (
              <button className="btn btn-sm btn-ghost" onClick={() => void window.api.hwp.open(savedPath)}>
                열기
              </button>
            )}
          </div>
          {made.length > 0 && (
            <div className="field gm-made">
              <label>붙임 문서 만들기</label>
              {made.map((m, i) => {
                const f = formFor(m, atts)
                return (
                  <div key={`${m}${i}`} className="gm-made-row">
                    <span>{m}</span>
                    {f && <span className="badge badge-accent">받은 서식 있음</span>}
                    <BusyButton className="btn btn-sm" onRun={() => makeOne(m)}>
                      {f ? '서식에 채우기' : '문서 만들기'}
                    </BusyButton>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      <div className="small muted" style={{ marginTop: 8 }}>
        AI 초안입니다. 날짜 · 예산 · 대상 · 붙임을 확인하고 학교 기안 양식에 맞춰 고쳐 쓰세요.{text ? ' 회색 머리글은 업무관리시스템이 채우는 자리라 복사되지 않습니다.' : ''}
      </div>
    </div>
  )
}
