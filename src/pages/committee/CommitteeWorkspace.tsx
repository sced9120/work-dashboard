/*
 * 학교 문서 만들기 — 작업 화면 (3.8.6~ AI 문서 작업실과 합침).
 *
 *   ① 문서 제목  ② 양식 등록(선택)  ③ 문서 내용(아무렇게나 + 근거 자료 · 붙임 서식)  ④ 설계도  ⑤ 미리보기
 *
 * 양식을 고르면 양식 엔진(메인 composeFromForm → hwpgen)이 양식의 제목 · 구성 · 문단 · 표 · 글꼴을 그대로 두고
 * 내용이 바뀌어야 할 곳만 바꿔 쓴다. 양식이 없으면 문서 작업실(docstudio)이 차례를 세우고 나눠 써서 설계도를 짠다.
 * 둘 다 설계도(고칠 수 있는 글) → [한글로 짜기] 미리보기 → 저장(.hwpx 기본 · 되면 .hwp) 차례다.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { StudioPicture, StudioSource } from '../../../shared/docspec'
import { parseSpec } from '../../../shared/docspec'
import { composedText } from '../../../shared/hwpform'
import { docHint, extraNames, fieldSkeleton, itemsOfPlan, planProblems, studioAsk } from '../../../shared/docmerge'
import { useConfirm } from '../../lib/confirm'
import { drawPdfPage, openPdf } from '../../lib/pdfRender'
import { requestSettingsSection } from '../../lib/settingsNav'
import { todayStr } from '../../lib/util'
import { SUB_SERVICE, filesGoSub, isSubProvider, subFileNote } from '../../../shared/subscription'
import ModelPicker from '../../components/ModelPicker'
import PrivacyBox from '../../components/PrivacyBox'
import StandardPicker, { appendStandards } from '../../components/StandardPicker'
import { PersonalNote } from '../../components/HwpForms'
import { openTask } from '../../lib/dueSteps'
import type { CommitteeState } from './core'
import { workNow } from './core'

interface State {
  title: string
  content: string
  /** 고른 한글 양식 (없으면 AI 가 짜임새를 세운다) */
  formId: number | null
  sendImages: boolean
  /** 우리 학교 글 예시를 형식 참고로 보낼지 (양식이 없을 때만) */
  useExamples: boolean
  /** 더 가릴 이름 (쉼표로) */
  names: string
  plan: string
  /** 설계도를 무엇으로 짰는지 — 양식이면 그 양식 id */
  planKind: '' | 'studio' | 'form'
  planForm: number | null
  findings: string
  questions: string
  notes: string[]
  sentToAi: string
  pages: string[]
  pageCount: number
  formats: ('hwp' | 'hwpx')[]
  /** 미리보기를 짠 설계도 — 고치면 다시 짜야 한다 */
  builtFrom: string
}

const blank = (title: string, formId: number | null): State => ({
  title,
  content: '',
  formId,
  sendImages: false,
  useExamples: true,
  names: '',
  plan: '',
  planKind: '',
  planForm: null,
  findings: '',
  questions: '',
  notes: [],
  sentToAi: '',
  pages: [],
  pageCount: 0,
  formats: [],
  builtFrom: ''
})

/** 다른 화면에 다녀와도 남아 있게(프로그램을 끄면 사라진다). 다른 문서를 고르면(key) 새로 채운다 */
let kept: { key: number; st: State; log: string[] } | null = null

const EXAMPLES = [
  '2026학년도 교내 외부인 출입관리 계획 — 붙임 자료의 지침과 작년 계획을 바탕으로, 신고 절차 포스터와 서식은 붙임으로',
  '2학기 학부모 상담주간 운영 계획 — 일정표 · 역할 분담 · 상담 신청서 서식 포함',
  '교내 체육대회 안전관리 계획 — 시간대별 담당자 표와 비상 연락망 포함'
]

/** 설계도 칸 아래 접어 두는 쓰는 법 — 양식 없이 */
const SPEC_HELP = [
  '제목: 문서 제목',
  '# 큰 제목(번호는 저절로)',
  '가. 1) - · 단계 문단 · ※ 알림',
  '표 → 다음 줄부터 | 칸 | 칸 | (^ 는 위 칸과, < 는 왼쪽 칸과 합침)',
  '흐름: 가 > 나 > 다',
  '쪽나눔 · 붙임: 1. … · 붙임표시: 붙임 1',
  '그림: 파일 이름 (폭 150)',
  '서식: 파일 이름 (시작: 〔별표 1]) (바꾸기: ○○학교장 = 우리학교장)'
].join('\n')

/** 설계도 칸 아래 접어 두는 쓰는 법 — 양식으로 */
const FORM_PLAN_HELP = [
  '[P3] 글 → 양식의 3번 문단 모양(글꼴 · 정렬 · 크기)을 본뜬 문단 한 줄',
  '[T0] 다음 줄부터 | 칸 | 칸 | → 양식의 0번 표. 행은 늘리거나 줄여도 됩니다(<br> 은 칸 안 줄바꿈)',
  '[B0] 글 → 양식의 글상자',
  '같은 번호를 여러 번 쓰면 그 모양의 문단이 늘어납니다. 번호를 지우면 모양을 잃습니다.',
  '메모: … 줄은 문서에 들어가지 않습니다.'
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

type Busy = '' | '짜는 중' | '한글로 짜는 중' | '보고 고치는 중' | '저장 중'

export default function CommitteeWorkspace({ c }: { c: CommitteeState }): JSX.Element | null {
  const { link, onGo, toast, hasKey, model, setModel, work, workDoc: doc, hwpForms, loadHwp, loadTemplates, templates, addHwp, personal, setPersonal, openDirect, backToList, docName } = c
  const confirm = useConfirm()
  const key = work?.key ?? 0
  const fresh = (): State => (link ? { ...blank(link.title, work?.formId ?? null), content: link.content } : blank(doc?.name ?? '', work?.formId ?? null))
  const [st, setSt] = useState<State>(() => (kept && kept.key === key ? kept.st : fresh()))
  const [log, setLog] = useState<string[]>(() => (kept && kept.key === key ? kept.log : []))
  const [sources, setSources] = useState<StudioSource[]>([])
  const [busy, setBusy] = useState<Busy>('')
  const [savedPath, setSavedPath] = useState('')
  /** 저장한 파일이 붙은 업무 */
  const [savedTo, setSavedTo] = useState(0)
  const [showSent, setShowSent] = useState(false)
  const [showNames, setShowNames] = useState(!!doc?.personal)
  const [std, setStd] = useState(false)
  const logEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    kept = { key, st, log }
  }, [key, st, log])
  // 손댄 것이 있는지 · 만드는 중인지 — 업무에서 다른 문서로 넘어올 때 본다
  useEffect(() => {
    workNow.busy = !!busy
    workNow.dirty = !!st.plan || (!!st.content.trim() && st.content !== link?.content)
  }, [busy, st.plan, st.content, link])
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'nearest' })
  }, [log])
  useEffect(() => void (async () => setSources(await window.api.studio.list()))(), [link])
  useEffect(() => {
    return window.api.studio.onProgress((line) => setLog((l) => [...l, line]))
  }, [])

  const set = <K extends keyof State>(k: K, value: State[K]): void => setSt((s) => ({ ...s, [k]: value }))
  const say = (line: string): void => setLog((l) => [...l, line])

  const form = hwpForms.find((f) => f.id === st.formId) ?? null
  const linked = useMemo(() => (doc ? hwpForms.filter((f) => f.doc_kind === doc.id) : []), [hwpForms, doc])
  const others = useMemo(() => hwpForms.filter((f) => !doc || f.doc_kind !== doc.id), [hwpForms, doc])
  const examples = useMemo(() => (doc ? templates.filter((t) => t.kind === doc.id) : []), [templates, doc])
  const hasStandards = !!doc?.fields.some((f) => f.standards)

  /* ---------- ② 양식 ---------- */
  const addForm = async (): Promise<void> => {
    const id = await addHwp(doc?.id)
    if (id !== null) set('formId', id)
  }

  /* ---------- ③ 자료 ---------- */
  const addSource = async (asForm: boolean): Promise<void> => {
    const res = await window.api.studio.add(asForm)
    for (const e of res.errors) toast(e, 'err')
    if (res.added.length) setSources(await window.api.studio.list())
  }
  const removeSource = async (id: string): Promise<void> => {
    await window.api.studio.remove(id)
    setSources((s) => s.filter((x) => x.id !== id))
  }

  /* ---------- ④ 설계도 ---------- */
  const draft = async (): Promise<void> => {
    if (!st.title.trim() && !st.content.trim()) {
      toast('문서 제목이나 내용을 적어 주세요.', 'err')
      return
    }
    if (st.plan.trim()) {
      const ok = await confirm({ title: '설계도를 새로 짤까요?', body: '지금 고쳐 둔 설계도는 사라집니다.', okText: '새로 짜기' })
      if (!ok) return
    }
    setBusy('짜는 중')
    setLog([])
    setSavedPath('')
    setShowSent(false)
    const names = extraNames(st.names)
    try {
      if (form) {
        // 묶지 않은 양식이면 이 문서의 양식으로 묶어 둔다 — 다음부터 먼저 골라진다
        if (doc && !form.doc_kind) {
          await window.api.hwp.link(form.id, doc.id)
          await loadHwp()
          toast(`'${form.name}' 을(를) ${doc.name} 양식으로 묶어 두었습니다. 다음부터 먼저 골라집니다.`, 'ok')
        }
        const res = await window.api.studio.formDraft({
          req: { formId: form.id, title: st.title, content: st.content, hint: docHint(doc), names },
          model: model ?? undefined
        })
        if (!res.ok) {
          toast(res.error ?? '만들지 못했습니다.', 'err')
          say(`멈춤: ${res.error ?? ''}`)
          setSt((s) => ({ ...s, sentToAi: res.sentToAi }))
          return
        }
        setSt((s) => ({ ...s, plan: res.plan, planKind: 'form', planForm: form.id, findings: res.findings, questions: res.questions, notes: res.notes, sentToAi: res.sentToAi, pages: [], pageCount: 0, formats: [], builtFrom: '' }))
      } else {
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
        const hint = docHint(doc, st.useExamples ? examples.map((t) => t.content) : [])
        const res = await window.api.studio.draft({
          req: { ask: studioAsk(st.title, st.content), sendImages: st.sendImages, scanImages, hint, names },
          model: model ?? undefined
        })
        if (!res.ok) {
          toast(res.error ?? '만들지 못했습니다.', 'err')
          say(`멈춤: ${res.error ?? ''}`)
          return
        }
        setSt((s) => ({ ...s, plan: res.spec, planKind: 'studio', planForm: null, findings: res.findings, questions: res.questions, notes: res.notes, sentToAi: '', pages: [], pageCount: 0, formats: [], builtFrom: '' }))
      }
      say('설계도를 다 썼습니다. ④에서 고치고 ⑤ [한글로 짜기]를 누르세요.')
      toast('설계도를 짰습니다.', 'ok')
    } finally {
      setBusy('')
    }
  }

  /* ---------- ⑤ 미리보기 ---------- */
  const build = async (plan: string): Promise<{ pdf?: Uint8Array } | null> => {
    const res =
      st.planKind === 'form' && st.planForm !== null
        ? await window.api.studio.formBuild({ formId: st.planForm, plan, title: st.title })
        : await window.api.studio.build(plan)
    if (!res.ok) {
      toast(res.error ?? '짜지 못했습니다.', 'err')
      return null
    }
    const pages = res.pdf ? await pdfToImages(res.pdf, 40, 900) : []
    setSt((s) => ({ ...s, plan, notes: res.notes, pages, pageCount: res.pages || pages.length, formats: res.formats, builtFrom: plan }))
    return { pdf: res.pdf }
  }

  const buildNow = async (): Promise<void> => {
    setBusy('한글로 짜는 중')
    setSavedPath('')
    try {
      const r = await build(st.plan)
      if (r && !r.pdf) toast('한글 파일은 짰습니다. 미리보기는 한글(한컴오피스)이 있어야 나옵니다.', 'info')
    } finally {
      setBusy('')
    }
  }

  /** 짠 쪽을 AI 가 눈으로 보고 고친다 — 최대 2번 (양식 없이 짠 설계도만) */
  const lookAndFix = async (): Promise<void> => {
    setBusy('보고 고치는 중')
    setSavedPath('')
    try {
      let spec = st.plan
      const first = await build(spec)
      if (!first) return
      let pdf = first.pdf
      for (let round = 1; round <= 2; round++) {
        if (!pdf) {
          toast('미리보기가 없어 눈으로 볼 수 없습니다. 한글(한컴오피스)이 있어야 합니다.', 'err')
          return
        }
        say(`눈으로 보기 ${round}/2 — 쪽 그림을 보냅니다.`)
        const shots = (await pdfToImages(pdf, 8, 1100)).map(toPicture)
        const res = await window.api.studio.visual({ spec, pages: shots, names: extraNames(st.names), model: model ?? undefined })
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
        if (link?.taskId) {
          const files = await window.api.work.addMade(link.taskId, res.path, link.stepId)
          const on = files.some((f) => f.path === res.path)
          setSavedTo(on ? link.taskId : 0)
          toast(on ? `저장하고 「${link.taskTitle}」 업무의 자료로 붙였습니다.` : `${res.message} — 업무에는 붙이지 못했습니다.`, on ? 'ok' : 'err')
        } else {
          setSavedTo(0)
          toast(res.message, 'ok')
        }
      } else toast(res.message, res.message.includes('취소') ? 'info' : 'err')
    } finally {
      setBusy('')
    }
  }

  /** 다음에 쓸 글 예시로 남긴다 — 이름 · 연락처는 ○○○ 으로 덮는다 */
  const keepExample = async (): Promise<void> => {
    if (!doc || !st.plan.trim()) return
    const text = st.planKind === 'form' ? composedText(itemsOfPlan(st.plan)) : st.plan
    const res = await window.api.privacy.scrub(text)
    await window.api.templates.add({ name: `${st.title.trim() || doc.name} ${todayStr()}`, kind: doc.id, content: res.text, added_at: todayStr() })
    await loadTemplates()
    toast('예시로 남겼습니다(이름 · 연락처는 ○○○ 으로 덮었습니다). 다음에 이 문서를 만들 때 형식 참고로 쓰입니다.', 'ok')
  }

  const reset = async (): Promise<void> => {
    const ok = await confirm({ title: '처음부터 다시 할까요?', body: '제목 · 내용 · 설계도 · 미리보기가 처음으로 돌아갑니다. 넣은 근거 자료는 남습니다.', okText: '비우기', danger: true })
    if (!ok) return
    setSt(fresh())
    setLog([])
    setSavedPath('')
  }

  if (!work) return null

  const stale = st.builtFrom !== '' && st.builtFrom !== st.plan
  /** 설계도를 짠 뒤 양식을 바꿨으면 다시 짜야 한다 */
  const switched = !!st.plan && (st.planKind === 'form' ? st.planForm !== st.formId : st.formId !== null)
  const warnings = !st.plan ? [] : st.planKind === 'form' ? planProblems(st.plan) : parseSpec(st.plan).warnings
  const placeholder = doc?.fields.length
    ? `아무렇게나 적어도 됩니다. 이런 것이 들어가면 좋습니다: ${doc.fields.map((f) => f.label).join(' · ')}\n예) ${(doc.fields.find((f) => f.placeholder)?.placeholder ?? '').replace(/^예\s*[:)]\s*/, '')}`
    : '아무렇게나 적어도 됩니다. 예: 2026학년도 교내 외부인 출입관리 계획. 붙임으로 출입수칙, 신고 절차 포스터, 서식 1~8.'

  return (
    <div className="ws">
      <div className="ws-top">
        <button className="btn btn-sm btn-ghost" onClick={backToList} disabled={busy === '짜는 중'}>
          ← 문서 고르기
        </button>
        <b>{doc ? doc.name : '주제 자유 문서'}</b>
        {doc?.summary && <span className="muted small">{doc.summary}</span>}
        <span className="spacer" />
        {(st.content || st.plan) && (
          <button className="btn btn-sm btn-ghost" onClick={() => void reset()} disabled={!!busy}>
            처음부터
          </button>
        )}
      </div>

      {/* ① 문서 제목 */}
      <div className="card">
        <div className="card-title">① 문서 제목</div>
        <input
          type="text"
          aria-label="문서 제목"
          value={st.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="예: 2026학년도 학업성적관리위원회 회의록"
        />
      </div>

      {/* ② 양식 등록 */}
      <div className="card">
        <div className="card-title">
          <span>② 양식 등록 (선택)</span>
          <button className="btn btn-sm" onClick={() => void addForm()} disabled={!!busy}>
            ＋ 한글 양식 넣기 (.hwp · .hwpx)
          </button>
        </div>
        <PersonalNote list={personal} onClose={() => setPersonal([])} />
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <select
            aria-label="양식 고르기"
            value={st.formId ?? ''}
            onChange={(e) => set('formId', e.target.value ? Number(e.target.value) : null)}
            style={{ flex: 1, minWidth: 220 }}
            disabled={!!busy}
          >
            <option value="">양식 없이 — AI가 짜임새를 세웁니다</option>
            {linked.length > 0 && (
              <optgroup label={`${doc?.name ?? ''} 양식`}>
                {linked.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} (.{h.kind})
                  </option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label={linked.length ? '다른 양식' : '양식 보관함'}>
                {others.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} (.{h.kind}){docName(h.doc_kind) ? ` — ${docName(h.doc_kind)}` : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {form && (
            <button className="link" onClick={() => openDirect(form, '직접')} title="인터넷 · AI 없이 이 양식의 {{칸}} · 빈 표 칸만 채웁니다">
              AI 없이 빈칸만 채우기 →
            </button>
          )}
        </div>
        <p className="studio-hint">
          {form ? (
            <>
              <b>「{form.name}」 을 토대로 만듭니다.</b> 양식의 제목 · 구성 · 문단 · 표 · 글꼴은 그대로 두고, ③에 적은 내용에 맞춰
              바뀌어야 할 곳만 바꿉니다. 양식에 없는 단락은 만들지 않고, 모르는 값은 양식 그대로 둔 뒤 ④에서 물어봅니다.
            </>
          ) : (
            <>
              학교에서 쓰던 한글 파일을 넣으면 그 양식을 토대로 만듭니다. 없으면 AI가 학교 문서 짜임새(목적 · 근거 · 방침 · 추진 내용 …)로
              짭니다.{doc ? ` 넣은 양식은 「${doc.name}」 양식으로 묶여 다음부터 먼저 골라집니다.` : ''}
            </>
          )}
        </p>
      </div>

      {/* ③ 문서 내용 */}
      <div className="card">
        <div className="card-title">
          <span>③ 문서 내용</span>
          <div className="row">
            {doc && doc.fields.length > 0 && !st.content.trim() && (
              <button className="btn btn-sm btn-ghost" onClick={() => set('content', fieldSkeleton(doc))} title="문서에 들어갈 항목 이름을 줄마다 넣어 둡니다">
                항목 틀 넣기
              </button>
            )}
            {hasStandards && (
              <button className="btn btn-sm" onClick={() => setStd(true)}>
                성취기준 찾기
              </button>
            )}
          </div>
        </div>
        <textarea
          aria-label="문서 내용"
          className="ws-content"
          value={st.content}
          onChange={(e) => set('content', e.target.value)}
          placeholder={placeholder}
        />
        {!doc && !st.content && (
          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                className="btn btn-sm btn-ghost"
                onClick={() => setSt((s) => ({ ...s, title: s.title || ex.split(' — ')[0], content: ex }))}
                title={ex}
              >
                {ex.split(' — ')[0]}
              </button>
            ))}
          </div>
        )}
        {std && (
          <StandardPicker
            title="성취기준 찾기 — 문서 내용에 넣기"
            onClose={() => setStd(false)}
            onPick={(_l, picked) => setSt((s) => ({ ...s, content: appendStandards(s.content, picked) }))}
          />
        )}
        <p className="studio-hint">
          아무렇게나 적어도 됩니다 — 날짜 · 대상 · 할 일 · 바뀐 점을 생각나는 대로. AI는 적은 것과 근거 자료에 있는 사실만 씁니다.
        </p>

        <div className="ws-sub">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <b className="small">근거 자료 · 붙임 서식</b>
            {sources.length > 0 && <span className="badge">{sources.length}개</span>}
            <span className="spacer" />
            <button className="btn btn-sm" onClick={() => void addSource(false)} disabled={!!busy}>
              근거 자료 넣기
            </button>
            <button className="btn btn-sm" onClick={() => void addSource(true)} disabled={!!busy}>
              붙임 서식 넣기 (문서 끝에 붙임)
            </button>
          </div>
          <p className="studio-hint">
            근거 자료: 지침 · 작년 계획 · 공문(한글 · PDF · 워드 · 엑셀 · 글 · 그림). 붙임 서식: 문서 끝에 그대로 붙일 한글 파일
            {form ? ' — 양식으로 만들 때는 넣은 서식을 통째로 끝에 붙입니다(한글이 있어야 합니다).' : ' — AI가 필요한 부분(예: 별표 1부터)만 잘라 붙입니다.'}
          </p>
          {sources.length > 0 && (
            <ul className="studio-sources">
              {sources.map((s) => (
                <li key={s.id}>
                  <span className={`badge ${s.kind === 'form' ? 'badge-accent' : ''}`}>{KIND_LABEL[s.kind]}</span>
                  <span className="studio-source-name">{s.name}</span>
                  <span className="muted small">{s.chars ? `${s.chars.toLocaleString()}자` : s.note}</span>
                  <button className="btn btn-sm btn-ghost" onClick={() => void removeSource(s.id)} disabled={!!busy} aria-label={`${s.name} 빼기`}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!form && sources.some((s) => s.kind === 'image' || s.kind === 'scan') && (
            <label className="row" style={{ gap: 6, cursor: 'pointer', marginTop: 8 }}>
              <input type="checkbox" checked={st.sendImages} onChange={(e) => set('sendImages', e.target.checked)} />
              사진 · 스캔 PDF 도 AI에 보내기 (그림 속 글은 가릴 수 없으니 개인정보가 없는지 먼저 확인하세요)
            </label>
          )}
          {!form && st.sendImages && filesGoSub(model) && sources.some((s) => s.kind === 'image' || s.kind === 'scan') && (
            <div className="note note-warn small" style={{ marginTop: 8 }}>
              {model && isSubProvider(model.provider) ? SUB_SERVICE[model.provider].name : ''} 구독 로그인으로 보냅니다. {subFileNote(model)}
            </div>
          )}
          {!form && examples.length > 0 && (
            <label className="row" style={{ gap: 6, cursor: 'pointer', marginTop: 8 }}>
              <input type="checkbox" checked={st.useExamples} onChange={(e) => set('useExamples', e.target.checked)} />
              보관함의 우리 학교 글 예시 {examples.length}건을 형식 참고로 함께 보내기
            </label>
          )}
        </div>

        <div className={`note ${doc?.personal ? 'note-danger' : 'note-info'}`} style={{ marginTop: 10 }}>
          적은 내용과 근거 자료는 AI 회사 서버로 전송됩니다. 보내기 전에 사람 이름 · 학번은 가명(관련인A · 사람1 …)으로 바꾸고
          연락처 · 주소 · 계좌도 가명으로, 주민번호는 지운 뒤, 돌아온 글에서 원래 값으로 되돌립니다. 가명표는 이 PC에만 있습니다.{' '}
          <button className="link" onClick={() => setShowNames((v) => !v)}>
            {showNames ? '더 가릴 이름 접기' : '더 가릴 이름 적기'}
          </button>
          {showNames && (
            <div className="field" style={{ marginTop: 8, marginBottom: 0 }}>
              <label>프로그램이 못 찾을 수 있는 이름 (쉼표로) — 성 없는 이름 · 외자 이름 등</label>
              <input type="text" value={st.names} onChange={(e) => set('names', e.target.value)} placeholder="예: 길동, 김 선, 홍길동" />
            </div>
          )}
        </div>
        <PrivacyBox note="제목 · 내용을 미리 봅니다. 근거 자료의 글도 보낼 때 같은 방법으로 가립니다." disabled={!!busy} texts={() => [st.title, st.content]} names={() => extraNames(st.names)} />
      </div>

      {/* ④ 설계도 */}
      <div className="card">
        <div className="card-title">
          <span>④ 설계도</span>
          {st.planKind && <span className="badge">{st.planKind === 'form' ? '양식을 토대로' : 'AI가 짜임새를 세움'}</span>}
        </div>
        {hasKey ? (
          <>
            <ModelPicker feature="scenario" label="문서 만들기에 쓸 모델" onReady={setModel} onChange={setModel} />
            <div className="row">
              <button className="btn btn-primary" onClick={() => void draft()} disabled={!!busy || (!st.title.trim() && !st.content.trim())}>
                {busy === '짜는 중' ? 'AI가 쓰는 중…' : st.plan ? '설계도 새로 짜기' : '설계도 만들기'}
              </button>
              {busy && !form && (
                <button className="btn btn-ghost" onClick={() => void window.api.studio.cancel()}>
                  멈추기
                </button>
              )}
              <span className="muted small">
                {form ? '양식 읽기 → 양식 구성대로 쓰기 → 검사관이 양식과 맞춰 보기' : '근거 정리 → 차례 → 나눠 쓰기 → 근거와 맞춰 보기 (몇 분 걸릴 수 있습니다)'}
              </span>
            </div>
          </>
        ) : (
          <div className="note note-warn">
            AI로 짜려면 API 키가 필요합니다.{' '}
            <button
              className="link"
              onClick={() => {
                requestSettingsSection('ai')
                onGo('설정')
              }}
            >
              설정으로
            </button>{' '}
            · AI 없이 쓰려면 위의 <b>[빈칸 채우기 (AI 안 씀)]</b>{form ? <> 나 ②의 <b>[AI 없이 빈칸만 채우기]</b></> : null} 를 쓰세요.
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

        {st.plan && (
          <>
            <div className="note note-warn" style={{ margin: '12px 0' }}>
              <b>그대로 결재 올리지 마세요.</b> AI가 짠 초안입니다. 날짜 · 수치 · 법 조항 · 연락처는 근거 자료와 꼭 맞춰 보세요.
            </div>
            {switched && (
              <div className="note note-warn small" style={{ marginBottom: 8 }}>
                ②의 양식을 바꿨습니다. 이 설계도는 {st.planKind === 'form' ? '다른 양식' : '양식 없이'} 짠 것입니다 — [설계도 새로 짜기]를 눌러 주세요.
              </div>
            )}
            {st.findings && st.findings !== '없음' && (
              <details className="note note-info" style={{ marginBottom: 8 }} open>
                <summary>{st.planKind === 'form' ? '양식과 맞춰 본 결과' : '근거와 맞춰 본 결과'}</summary>
                <div className="studio-pre">{st.findings}</div>
              </details>
            )}
            {st.questions && st.questions !== '없음' && (
              <details className="note note-info" style={{ marginBottom: 8 }} open>
                <summary>선생님이 채울 것</summary>
                <div className="studio-pre">{st.questions}</div>
              </details>
            )}
            <div className="field">
              <label htmlFor="ws-plan">
                {st.planKind === 'form'
                  ? '설계도 — 한 줄이 양식의 문단 하나입니다. [P3] 같은 번호는 본뜰 양식 모양이니 지우지 마세요.'
                  : '설계도 — 한 줄이 문서의 한 덩어리입니다.'}{' '}
                고친 뒤 ⑤ [한글로 짜기]를 누르세요.
              </label>
              <textarea id="ws-plan" className="studio-spec" value={st.plan} onChange={(e) => set('plan', e.target.value)} spellCheck={false} />
              <details className="muted small" style={{ marginTop: 4 }}>
                <summary style={{ cursor: 'pointer' }}>설계도 쓰는 법</summary>
                <div className="studio-pre">{st.planKind === 'form' ? FORM_PLAN_HELP : SPEC_HELP}</div>
              </details>
              {warnings.length > 0 && (
                <div className="muted small" style={{ marginTop: 4 }}>
                  {warnings.slice(0, 5).map((w) => (
                    <div key={w}>· {w}</div>
                  ))}
                </div>
              )}
            </div>
            {st.planKind === 'form' && st.sentToAi && (
              <>
                <button className="btn btn-sm btn-ghost" onClick={() => setShowSent((v) => !v)}>
                  {showSent ? 'AI에 보낸 글 닫기' : 'AI에 보낸 글 보기 (가명으로 바꾼 것)'}
                </button>
                {showSent && (
                  <div className="scroll-box" style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>
                    {st.sentToAi}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* ⑤ 미리보기 */}
      {st.plan && (
        <div className="card">
          <div className="card-title">
            <span>⑤ 미리보기</span>
            {st.pageCount > 0 && <span className="badge">{st.pageCount}쪽</span>}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => void buildNow()} disabled={!!busy || switched}>
              {busy === '한글로 짜는 중' ? '한글로 짜는 중…' : '한글로 짜기 (미리보기)'}
            </button>
            {st.planKind === 'studio' && (
              <button className="btn" onClick={() => void lookAndFix()} disabled={!!busy || !hasKey || switched} title="짠 쪽 그림을 AI가 보고 줄 넘김 · 표 너비 · 빈 쪽을 고칩니다(최대 2번)">
                {busy === '보고 고치는 중' ? 'AI가 쪽을 보는 중…' : 'AI가 눈으로 보고 고치기'}
              </button>
            )}
          </div>
          {st.planKind === 'studio' && filesGoSub(model) && (
            <div className="note note-warn small" style={{ marginTop: 8 }}>
              [AI가 눈으로 보고 고치기]는 쪽 그림을 {model && isSubProvider(model.provider) ? SUB_SERVICE[model.provider].name : ''} 구독 로그인으로 보냅니다. {subFileNote(model)}
            </div>
          )}
          <section className="studio-preview ws-preview" aria-label="쪽 미리보기">
            {st.pages.length ? (
              <>
                {stale && <div className="note note-warn small">설계도를 고쳤습니다. [한글로 짜기]를 다시 누르세요.</div>}
                {st.pages.map((src, i) => (
                  <img key={i} src={src} alt={`${i + 1}쪽`} className="studio-page" />
                ))}
              </>
            ) : (
              <div className="muted small" style={{ padding: 16 }}>
                [한글로 짜기]를 누르면 여기에 쪽 미리보기가 나옵니다(한글이 깔려 있어야 합니다). 한글이 없어도 파일은 저장할 수 있습니다.
              </div>
            )}
          </section>
          {st.formats.length > 0 && (
            <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
              {st.formats.includes('hwpx') && (
                <button className="btn btn-primary" onClick={() => void save('hwpx')} disabled={!!busy || stale}>
                  {busy === '저장 중' ? '저장하는 중…' : '한글 파일로 저장 (.hwpx)'}
                </button>
              )}
              {st.formats.includes('hwp') && (
                <button className={`btn ${st.formats.includes('hwpx') ? '' : 'btn-primary'}`} onClick={() => void save('hwp')} disabled={!!busy || stale}>
                  {busy === '저장 중' ? '저장하는 중…' : '.hwp 로 저장'}
                </button>
              )}
              {doc && (
                <button className="btn btn-ghost" onClick={() => void keepExample()} disabled={!!busy} title="이 문서의 글을 보관함 예시로 남겨 다음에 형식 참고로 씁니다">
                  예시로 남기기
                </button>
              )}
            </div>
          )}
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
                {savedTo > 0 && (
                  <button className="btn btn-sm" onClick={() => openTask(onGo, savedTo)}>
                    업무의 자료에서 보기
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
