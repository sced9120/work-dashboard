import { useEffect, useRef, useState } from 'react'
import type { ModelChoice } from '../../shared/types'
import type { StudioPicture, StudioSource } from '../../shared/docspec'
import { parseSpec } from '../../shared/docspec'
import { geminiReady } from '../../shared/gemini'
import type { PageId } from '../App'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'
import { drawPdfPage, openPdf } from '../lib/pdfRender'
import ModelPicker from '../components/ModelPicker'
import { requestSettingsSection } from '../lib/settingsNav'

interface Props {
  onGo: (p: PageId) => void
}

interface State {
  ask: string
  sendImages: boolean
  spec: string
  findings: string
  questions: string
  notes: string[]
  /** 미리보기 쪽 그림(data URL) */
  pages: string[]
  pageCount: number
  formats: ('hwp' | 'hwpx')[]
  /** 미리보기를 짠 설계도 — 고치면 다시 짜야 한다 */
  builtFrom: string
}

const INITIAL: State = {
  ask: '',
  sendImages: false,
  spec: '',
  findings: '',
  questions: '',
  notes: [],
  pages: [],
  pageCount: 0,
  formats: [],
  builtFrom: ''
}

/** 다른 화면에 다녀와도 남아 있게(프로그램을 끄면 사라진다) */
let kept: State | null = null
let keptLog: string[] = []

const EXAMPLES = [
  '2026학년도 교내 외부인 출입관리 계획 — 붙임 자료의 지침과 작년 계획을 바탕으로, 신고 절차 포스터와 서식은 붙임으로',
  '2학기 학부모 상담주간 운영 계획 — 일정표 · 역할 분담 · 상담 신청서 서식 포함',
  '교내 체육대회 안전관리 계획 — 시간대별 담당자 표와 비상 연락망 포함'
]

/** 설계도 칸 아래 접어 두는 쓰는 법 */
const SPEC_HELP = [
  '제목: 문서 제목',
  '# 큰 제목(번호는 저절로)',
  '가. 1) - · 단계 문단 · ※ 알림',
  '표 → 다음 줄부터 | 칸 | 칸 | (^ 는 위 칸과, < 는 왼쪽 칸과 합침)',
  '흐름: 가 > 나 > 다',
  '쪽나눔 · 붙임: 1. … · 붙임표시: 붙임 1',
  '그림: 파일 이름 (폭 150)',
  '서식: 파일 이름 (시작: 〔별표 1]) (바꾸기: ○○학교장 = 우리학교장)',
].join('\n')

const KIND_LABEL: Record<StudioSource['kind'], string> = { text: '자료', image: '그림', scan: '스캔', form: '서식' }

/** PDF 를 쪽 그림(JPEG data URL)으로. width 는 가로 픽셀 */
async function pdfToImages(bytes: Uint8Array, maxPages: number, width: number): Promise<string[]> {
  const doc = await openPdf(bytes)
  const out: string[] = []
  try {
    for (let i = 0; i < Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i + 1)
      const vp = page.getViewport({ scale: 1 })
      page.cleanup()
      const canvas = document.createElement('canvas')
      const h = Math.round((width * vp.height) / vp.width)
      await drawPdfPage(doc, i, 0, canvas, width, h)
      out.push(canvas.toDataURL('image/jpeg', 0.82))
    }
  } finally {
    await doc.destroy()
  }
  return out
}

const toPicture = (url: string): StudioPicture => ({ mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) })

export default function DocStudio({ onGo }: Props): JSX.Element {
  const toast = useToast()
  const confirm = useConfirm()
  const [st, setSt] = useState<State>(kept ?? INITIAL)
  const [sources, setSources] = useState<StudioSource[]>([])
  const [hasKey, setHasKey] = useState(true)
  const [model, setModel] = useState<ModelChoice | null>(null)
  const [busy, setBusy] = useState<'' | '짜는 중' | '한글로 짜는 중' | '보고 고치는 중' | '저장 중'>('')
  const [log, setLog] = useState<string[]>(keptLog)
  const [savedPath, setSavedPath] = useState('')
  const logEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    kept = st
  }, [st])
  useEffect(() => {
    keptLog = log
    logEnd.current?.scrollIntoView({ block: 'nearest' })
  }, [log])
  useEffect(() => {
    void (async () => {
      const s = await window.api.local.load()
      setHasKey(!!(s.openai_key || geminiReady(s) || s.claude_key || s.exaone_key))
      setSources(await window.api.studio.list())
    })()
    return window.api.studio.onProgress((line) => setLog((l) => [...l, line]))
  }, [])

  const set = <K extends keyof State>(key: K, value: State[K]): void => setSt((s) => ({ ...s, [key]: value }))
  const say = (line: string): void => setLog((l) => [...l, line])

  /* ---------- 자료 ---------- */
  const add = async (asForm: boolean): Promise<void> => {
    const res = await window.api.studio.add(asForm)
    for (const e of res.errors) toast(e, 'err')
    if (res.added.length) setSources(await window.api.studio.list())
  }
  const remove = async (id: string): Promise<void> => {
    await window.api.studio.remove(id)
    setSources((s) => s.filter((x) => x.id !== id))
  }

  /* ---------- AI 로 짜기 ---------- */
  const draft = async (): Promise<void> => {
    if (!st.ask.trim()) {
      toast('무엇을 만들지 적어 주세요.', 'err')
      return
    }
    if (st.spec.trim()) {
      const ok = await confirm({ title: '설계도를 새로 짤까요?', body: '지금 고쳐 둔 설계도는 사라집니다.', okText: '새로 짜기' })
      if (!ok) return
    }
    setBusy('짜는 중')
    setLog([])
    setSavedPath('')
    try {
      const scanImages: StudioPicture[] = []
      if (st.sendImages) {
        for (const s of sources.filter((x) => x.kind === 'scan')) {
          const bytes = await window.api.studio.scanBytes(s.id)
          if (!bytes) continue
          say(`스캔 쪽 그림 만들기: ${s.name}`)
          try {
            scanImages.push(...(await pdfToImages(bytes, 4, 1400)).map(toPicture))
          } catch {
            say(`· ${s.name} 은 그리지 못했습니다.`)
          }
        }
      }
      const res = await window.api.studio.draft({
        req: { ask: st.ask.trim(), sendImages: st.sendImages, scanImages },
        model: model ?? undefined
      })
      if (!res.ok) {
        toast(res.error ?? '만들지 못했습니다.', 'err')
        say(`멈춤: ${res.error ?? ''}`)
        return
      }
      setSt((s) => ({ ...s, spec: res.spec, findings: res.findings, questions: res.questions, notes: res.notes, pages: [], pageCount: 0, formats: [], builtFrom: '' }))
      say('설계도를 다 썼습니다. 아래에서 고치고 [한글로 짜기]를 누르세요.')
      toast('설계도를 짰습니다.', 'ok')
    } finally {
      setBusy('')
    }
  }

  /* ---------- 한글로 짜기 ---------- */
  const build = async (spec: string): Promise<{ pdf?: Uint8Array } | null> => {
    const res = await window.api.studio.build(spec)
    if (!res.ok) {
      toast(res.error ?? '짜지 못했습니다.', 'err')
      return null
    }
    const pages = res.pdf ? await pdfToImages(res.pdf, 40, 900) : []
    setSt((s) => ({ ...s, spec, notes: res.notes, pages, pageCount: res.pages || pages.length, formats: res.formats, builtFrom: spec }))
    return { pdf: res.pdf }
  }

  const buildNow = async (): Promise<void> => {
    setBusy('한글로 짜는 중')
    setSavedPath('')
    try {
      const r = await build(st.spec)
      if (r && !r.pdf) toast('한글 파일은 짰습니다. 미리보기는 한글(한컴오피스)이 있어야 나옵니다.', 'info')
    } finally {
      setBusy('')
    }
  }

  /** 짠 쪽을 AI 가 눈으로 보고 고친다 — 최대 2번 */
  const lookAndFix = async (): Promise<void> => {
    setBusy('보고 고치는 중')
    setSavedPath('')
    try {
      let spec = st.spec
      let pdf: Uint8Array | undefined
      const first = await build(spec)
      if (!first) return
      pdf = first.pdf
      for (let round = 1; round <= 2; round++) {
        if (!pdf) {
          toast('미리보기가 없어 눈으로 볼 수 없습니다. 한글(한컴오피스)이 있어야 합니다.', 'err')
          return
        }
        say(`눈으로 보기 ${round}/2 — 쪽 그림을 보냅니다.`)
        const shots = (await pdfToImages(pdf, 8, 1100)).map(toPicture)
        const res = await window.api.studio.visual({ spec, pages: shots, model: model ?? undefined })
        if (!res.ok) {
          toast(res.error ?? '보지 못했습니다.', 'err')
          return
        }
        if (res.problems) say(`찾은 것: ${res.problems.replace(/\n+/g, ' ')}`)
        if (!res.applied) {
          say('더 고칠 곳이 없다고 합니다.')
          break
        }
        say(`${res.applied}곳을 고쳐 다시 짭니다.`)
        spec = res.spec
        const again = await build(spec)
        if (!again) return
        pdf = again.pdf
      }
      toast('눈으로 보고 고치기를 마쳤습니다.', 'ok')
    } finally {
      setBusy('')
    }
  }

  const save = async (format: 'hwp' | 'hwpx'): Promise<void> => {
    setBusy('저장 중')
    try {
      const res = await window.api.studio.save(format)
      if (res.ok && res.path) {
        setSavedPath(res.path)
        toast(res.message, 'ok')
      } else toast(res.message, res.message.includes('취소') ? 'info' : 'err')
    } finally {
      setBusy('')
    }
  }

  const reset = async (): Promise<void> => {
    const ok = await confirm({ title: '처음부터 다시 할까요?', body: '요청 · 설계도 · 미리보기가 비워집니다. 넣은 자료는 남습니다.', okText: '비우기', danger: true })
    if (!ok) return
    setSt(INITIAL)
    setLog([])
    setSavedPath('')
  }

  const stale = st.builtFrom !== '' && st.builtFrom !== st.spec
  const warnings = st.spec ? parseSpec(st.spec).warnings : []

  return (
    <>
      <div className="page-head">
        <h1>AI 문서 작업실</h1>
        <p>
          근거 자료(지침 · 작년 계획 · 공문)를 넣고 무엇을 만들지 적으면, AI가 차례를 세우고 나눠 쓴 뒤 근거와 맞춰 봅니다.
          번호 제목 · 표 · 흐름도 · 붙임까지 갖춘 한글 문서로 짜고, 서식 파일은 문서 끝에 그대로 붙입니다.
        </p>
      </div>

      <div className="card">
        <div className="card-title">
          <span>1. 무엇을 만들까요</span>
          {(st.ask || st.spec) && (
            <button className="btn btn-sm btn-ghost" onClick={() => void reset()} disabled={!!busy}>
              처음부터
            </button>
          )}
        </div>
        <textarea
          aria-label="무엇을 만들지 적는 칸"
          value={st.ask}
          onChange={(e) => set('ask', e.target.value)}
          placeholder="예: 2026학년도 교내 외부인 출입관리 계획. 붙임으로 출입수칙, 신고 절차 포스터, 서식 1~8."
          style={{ minHeight: 80 }}
        />
        <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          {EXAMPLES.map((ex) => (
            <button key={ex} className="btn btn-sm btn-ghost" onClick={() => set('ask', ex)} title={ex}>
              {ex.split(' — ')[0]}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>2. 근거 자료 · 서식</span>
          {sources.length > 0 && <span className="badge">{sources.length}개</span>}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => void add(false)} disabled={!!busy}>
            근거 자료 넣기
          </button>
          <button className="btn" onClick={() => void add(true)} disabled={!!busy}>
            서식 넣기 (문서 끝에 붙임)
          </button>
        </div>
        <p className="studio-hint">
          자료: 한글 · PDF · 워드 · 엑셀 · 글 파일과 그림(png · jpg). 서식: 문서 끝에 그대로 붙일 한글 파일 — AI가 필요한
          부분(예: 별표 1부터)만 잘라 붙이고 ○○학교 같은 자리에 학교 이름을 넣습니다.
        </p>
        {sources.length > 0 && (
          <ul className="studio-sources">
            {sources.map((s) => (
              <li key={s.id}>
                <span className={`badge ${s.kind === 'form' ? 'badge-accent' : ''}`}>{KIND_LABEL[s.kind]}</span>
                <span className="studio-source-name">{s.name}</span>
                <span className="muted small">{s.chars ? `${s.chars.toLocaleString()}자` : s.note}</span>
                <button className="btn btn-sm btn-ghost" onClick={() => void remove(s.id)} disabled={!!busy} aria-label={`${s.name} 빼기`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="row" style={{ gap: 6, cursor: 'pointer', marginTop: 8 }}>
          <input type="checkbox" checked={st.sendImages} onChange={(e) => set('sendImages', e.target.checked)} />
          사진 · 스캔 PDF 도 AI에 보내기 (그림 속 글은 가릴 수 없으니 개인정보가 없는지 먼저 확인하세요)
        </label>
        <p className="studio-hint">
          보내기 전에 자료 속 사람 이름 · 휴대전화 · 주민번호는 가명(사람1, 연락처1 …)으로 바꾸고, 돌아온 글에서 되돌립니다.
        </p>
      </div>

      <div className="card">
        <div className="card-title">3. AI로 짜기</div>
        {hasKey ? (
          <>
            <ModelPicker feature="scenario" label="문서 작업실에 쓸 모델" onReady={setModel} onChange={setModel} />
            <div className="row">
              <button className="btn btn-primary" onClick={() => void draft()} disabled={!!busy || !st.ask.trim()}>
                {busy === '짜는 중' ? 'AI가 쓰는 중…' : st.spec ? '설계도 새로 짜기' : '설계도 만들기'}
              </button>
              {busy && (
                <button className="btn btn-ghost" onClick={() => void window.api.studio.cancel()}>
                  멈추기
                </button>
              )}
              <span className="muted small">근거 정리 → 차례 → 나눠 쓰기 → 근거와 맞춰 보기 (몇 분 걸릴 수 있습니다)</span>
            </div>
          </>
        ) : (
          <div className="note note-warn">
            API 키가 필요합니다.{' '}
            <button className="link" onClick={() => {
              requestSettingsSection('ai')
              onGo('설정')
            }}>
              설정으로
            </button>
          </div>
        )}
        {log.length > 0 && (
          <div className="studio-log" role="log" aria-live="polite">
            {log.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
            <div ref={logEnd} />
          </div>
        )}
      </div>

      {st.spec && (
        <div className="card">
          <div className="card-title">
            <span>4. 설계도 고치고 한글로 짜기</span>
            {st.pageCount > 0 && <span className="badge">{st.pageCount}쪽</span>}
          </div>
          <div className="note note-warn" style={{ marginBottom: 12 }}>
            <b>그대로 결재 올리지 마세요.</b> AI가 짠 초안입니다. 날짜 · 수치 · 법 조항 · 연락처는 근거 자료와 꼭 맞춰 보세요.
          </div>
          {st.findings && st.findings !== '없음' && (
            <details className="note note-info" style={{ marginBottom: 8 }} open>
              <summary>근거와 맞춰 본 결과</summary>
              <div className="studio-pre">{st.findings}</div>
            </details>
          )}
          {st.questions && st.questions !== '없음' && (
            <details className="note note-info" style={{ marginBottom: 8 }} open>
              <summary>선생님이 채울 것</summary>
              <div className="studio-pre">{st.questions}</div>
            </details>
          )}
          <div className="studio-split">
            <div className="field" style={{ flex: 1, minWidth: 320 }}>
              <label htmlFor="studio-spec">설계도 — 한 줄이 문서의 한 덩어리입니다. 고친 뒤 [한글로 짜기]를 누르세요.</label>
              <textarea id="studio-spec" className="studio-spec" value={st.spec} onChange={(e) => set('spec', e.target.value)} spellCheck={false} />
              <details className="muted small" style={{ marginTop: 4 }}>
                <summary style={{ cursor: 'pointer' }}>설계도 쓰는 법</summary>
                <div className="studio-pre">
                  {SPEC_HELP}
                </div>
              </details>
              {warnings.length > 0 && (
                <div className="muted small" style={{ marginTop: 4 }}>
                  {warnings.slice(0, 5).map((w) => (
                    <div key={w}>· {w}</div>
                  ))}
                </div>
              )}
            </div>
            <section className="studio-preview" aria-label="쪽 미리보기">
              {st.pages.length ? (
                <>
                  {stale && <div className="note note-warn small">설계도를 고쳤습니다. [한글로 짜기]를 다시 누르세요.</div>}
                  {st.pages.map((src, i) => (
                    <img key={i} src={src} alt={`${i + 1}쪽`} className="studio-page" />
                  ))}
                </>
              ) : (
                <div className="muted small" style={{ padding: 16 }}>
                  [한글로 짜기]를 누르면 여기에 쪽 미리보기가 나옵니다(한글이 깔려 있어야 합니다).
                </div>
              )}
            </section>
          </div>
          <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => void buildNow()} disabled={!!busy}>
              {busy === '한글로 짜는 중' ? '한글로 짜는 중…' : '한글로 짜기 (미리보기)'}
            </button>
            <button className="btn" onClick={() => void lookAndFix()} disabled={!!busy || !hasKey} title="짠 쪽 그림을 AI가 보고 줄 넘김 · 표 너비 · 빈 쪽을 고칩니다(최대 2번)">
              {busy === '보고 고치는 중' ? 'AI가 쪽을 보는 중…' : 'AI가 눈으로 보고 고치기'}
            </button>
            {st.formats.includes('hwp') && (
              <button className="btn" onClick={() => void save('hwp')} disabled={!!busy || stale}>
                {busy === '저장 중' ? '저장하는 중…' : '한글(.hwp)로 저장'}
              </button>
            )}
            {st.formats.includes('hwpx') && (
              <button className="btn" onClick={() => void save('hwpx')} disabled={!!busy || stale}>
                {busy === '저장 중' ? '저장하는 중…' : '.hwpx로 저장'}
              </button>
            )}
          </div>
          {st.notes.length > 0 && (
            <div className="note note-info" style={{ marginTop: 10 }}>
              {st.notes.map((n, i) => (
                <div key={i} className="small">
                  · {n}
                </div>
              ))}
            </div>
          )}
          {savedPath && (
            <div className="note note-ok" style={{ marginTop: 12 }}>
              저장했습니다: {savedPath}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn btn-sm btn-primary" onClick={() => void window.api.hwp.open(savedPath)}>
                  한글로 열기
                </button>
                <button className="btn btn-sm" onClick={() => void window.api.hwp.reveal(savedPath)}>
                  폴더 열기
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
