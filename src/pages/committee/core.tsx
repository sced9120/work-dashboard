/**
 * 학교 문서 만들기 — 화면 상태와 동작 (Committee.tsx 에서 나눔, 3.8.0).
 * 화면 조각(committee/*.tsx)은 이 훅이 돌려주는 값(CommitteeState)만 받아 그린다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import BusyButton from '../../components/BusyButton'
import type { DocField, DocForm } from '../../../shared/docforms'
import { geminiReady } from '../../../shared/gemini'
import { keyReady } from '../../../shared/subscription'
import { CUSTOM_PREFIX, DOC_FORMS, DOC_GROUPS, SLOT_KIND, customId, parseCustomForm } from '../../../shared/docforms'
import { linkedFormId } from '../../../shared/docmerge'
import type { HwpForm } from '../../../shared/hwpform'
import type { ModelChoice, Template, TemplateInput } from '../../../shared/types'
import type { PageId } from '../../App'
import { useConfirm } from '../../lib/confirm'
import { useToast } from '../../lib/toast'
import { todayStr } from '../../lib/util'
import { pickHwpForms } from '../../components/HwpForms'
import type { Method, PersonalWarn } from '../../components/HwpForms'
import { takeCommitteeTab } from '../../lib/chatBridge'
import { onStepDoc, takeStepDoc, type StepDoc } from '../../lib/stepDoc'

export interface Props {
  onGo: (p: PageId) => void
}

/** 작업 화면 — 어느 문서 종류(주제 자유면 '')로, 어느 양식을 골라 열었는지. key 가 바뀌면 화면을 새로 채운다 */
export interface Work {
  key: number
  docId: string
  formId: number | null
}

/** 다른 화면에 다녀와도 작업 화면이 열린 채로 (프로그램을 끄면 사라진다) */
let keptWork: Work | null = null

/** 업무의 단계에서 넘어왔으면 그 단계 — 저장한 파일을 그 업무의 자료로 붙인다 */
let keptLink: StepDoc | null = null

/** 작업 화면이 지금 어떤지 — 다른 단계에서 새로 넘어올 때 쓰던 것을 말없이 덮지 않게 (CommitteeWorkspace 가 적는다) */
export const workNow = { dirty: false, busy: false }

/**
 * 만들기: 문서를 고르면 작업 화면(① 제목 ② 양식 등록 ③ 내용 ④ 설계도 ⑤ 미리보기)이 열린다.
 * 보관함: 한글 양식 파일과 글 예시를 넣어 두고 어느 문서의 것인지 묶는다.
 * 서식: {{칸}} 만 채우는 글 서식 (인터넷 안 씀).
 */
export type Mode = '만들기' | '서식' | '보관함'

export const BLANK_TEMPLATE: TemplateInput = { name: '', kind: '', content: '', added_at: '' }

/** 직접 만드는 서식을 화면에서 편집할 때 담아 두는 값 */
export interface FormEditor {
  /** 고치는 중이면 원래 id. 새로 만드는 중이면 빈 문자열 */
  originalId: string
  name: string
  group: string
  summary: string
  icon: string
  outlineText: string
  fieldText: string
  guide: string
  personal: boolean
  /** 서식을 뽑아낼 예시 원문 */
  sample: string
}

export const BLANK_FORM_EDITOR: FormEditor = {
  originalId: '',
  name: '',
  group: '직접 만든 서식',
  summary: '',
  icon: '',
  outlineText: '',
  fieldText: '',
  guide: '',
  personal: false,
  sample: ''
}

/**
 * "칸 이름" 을 한 줄에 하나씩 적은 글을 입력칸 목록으로 바꾼다.
 * 이름 뒤의 `*` 는 반드시 채울 칸, `...` 은 여러 줄을 적는 넓은 칸을 뜻한다.
 */
export function parseFieldLines(text: string): DocField[] {
  const out: DocField[] = []
  for (const raw of text.split('\n')) {
    let s = raw.trim()
    let required = false
    let long = false
    // 표시가 어느 차례로 붙어 있어도 떼어 낸다
    for (;;) {
      if (s.endsWith('*')) {
        required = true
        s = s.slice(0, -1).trim()
        continue
      }
      if (/(\.{3}|…)$/.test(s)) {
        long = true
        s = s.replace(/(\.{3}|…)$/, '').trim()
        continue
      }
      break
    }
    if (!s || out.some((f) => f.key === s)) continue
    out.push({ key: s, label: s, ...(long ? { lines: 110 } : {}), ...(required ? { required: true } : {}) })
  }
  return out
}

/** 위의 반대. 고칠 때 다시 글로 펴 준다. */
export function fieldLines(fields: DocField[]): string {
  return fields
    .map((f) => `${f.label}${f.required ? ' *' : ''}${f.lines ? ' ...' : ''}`)
    .join('\n')
}

export function useCommittee({ onGo }: Props) {
  const toast = useToast()
  const ask = useConfirm()

  const [mode, setMode] = useState<Mode>('만들기')
  // 업무 도우미에서 [양식 넣으러 가기] 로 왔으면 보관함부터 연다
  useEffect(() => {
    if (takeCommitteeTab() === '보관함') setMode('보관함')
  }, [])
  const [templates, setTemplates] = useState<Template[]>([])
  const [hasKey, setHasKey] = useState(true)
  const [model, setModel] = useState<ModelChoice | null>(null)

  /* 만들기 — 문서를 고르면 작업 화면(CommitteeWorkspace)이 열린다 (3.8.6~ AI 문서 작업실과 합침) */
  const [work, setWorkState] = useState<Work | null>(keptWork)
  const setWork = (w: Work | null): void => {
    keptWork = w
    setWorkState(w)
  }
  const [link, setLinkState] = useState<StepDoc | null>(keptLink)
  const setLink = (d: StepDoc | null): void => {
    keptLink = d
    setLinkState(d)
  }
  /** 업무와 잇기를 끊는다 — 넣어 둔 그 업무의 공문도 근거 자료에서 뺀다 */
  const unlink = async (): Promise<void> => {
    await window.api.studio.addDoc(0)
    setLink(null)
  }
  const takeStep = async (): Promise<void> => {
    const d = takeStepDoc()
    if (!d) return
    if (keptWork && keptLink?.stepId === d.stepId && keptLink.taskId === d.taskId && keptLink.docId === d.docId && keptLink.title === d.title) {
      // 같은 단계의 문서를 쓰던 중이면 이어서
      setMode('만들기')
      return
    }
    if (keptWork && workNow.busy) {
      toast('다른 문서를 만드는 중입니다. 끝난 뒤 업무에서 다시 눌러 주세요.', 'err')
      return
    }
    if (keptWork && workNow.dirty) {
      const ok = await ask({ title: '쓰던 문서를 비우고 새로 시작할까요?', body: `쓰던 제목 · 내용 · 설계도가 사라지고 '${d.stepTitle || d.title || d.taskTitle}' 문서를 시작합니다. 저장한 파일은 그대로 있습니다.`, okText: '새로 시작' })
      if (!ok) return
    }
    await window.api.studio.addDoc(d.docId, d.names)
    if (d.formId) await loadHwp()
    setLink(d)
    setFormEditor(null)
    setDirect(null)
    setFormId('')
    setWork({ key: Date.now(), docId: '', formId: d.formId ?? null })
    setMode('만들기')
  }
  const takeRef = useRef(takeStep)
  takeRef.current = takeStep
  useEffect(() => {
    void takeRef.current()
    return onStepDoc(() => void takeRef.current())
  }, [])
  /** 직접 만든 서식을 저장한 뒤 그 서식을 고르는 데 쓴다(예전: 칸 채우기 화면) */
  const [formId, setFormId] = useState('')

  /* 우리 학교 한글 양식 */
  const [hwpForms, setHwpForms] = useState<HwpForm[]>([])
  const [personal, setPersonal] = useState<PersonalWarn[]>([])
  /** 양식 하나를 AI 없이 빈칸만 채우기 (HwpFormMaker) */
  const [direct, setDirect] = useState<{ id: number; method: Method } | null>(null)
  const [directContent, setDirectContent] = useState('')

  /* 예시 넣기·고치기 */
  const [editing, setEditing] = useState<TemplateInput | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [reading, setReading] = useState(false)

  /* 빈칸 채우기 서식 */
  const [slotTemplateId, setSlotTemplateId] = useState<number | null>(null)
  const [slots, setSlots] = useState<Record<string, string>>({})

  /* 직접 만든 서식 */
  const [customForms, setCustomForms] = useState<DocForm[]>([])
  const [formEditor, setFormEditor] = useState<FormEditor | null>(null)
  const [sketching, setSketching] = useState(false)

  /** 미리 넣어 둔 서식과 직접 만든 서식을 함께 다룬다 */
  const allForms = useMemo(() => [...DOC_FORMS, ...customForms], [customForms])

  /** 화면에 보일 묶음. 직접 만든 서식이 새 묶음을 만들 수도 있다. */
  const groups = useMemo(() => {
    const out: string[] = [...DOC_GROUPS]
    for (const f of customForms) if (!out.includes(f.group)) out.push(f.group)
    return out
  }, [customForms])

  /** templates 표의 kind 로 문서 이름을 찾는다. 모르는 kind 면 그대로 보여 준다. */
  const kindLabel = (kind: string): string => {
    if (kind === SLOT_KIND) return '빈칸 채우기 서식'
    return allForms.find((f) => f.id === kind)?.name ?? kind
  }

  const loadTemplates = useCallback(async () => {
    setTemplates(await window.api.templates.list())
  }, [])

  const loadHwp = useCallback(async (): Promise<HwpForm[]> => {
    const list = await window.api.hwp.list()
    setHwpForms(list)
    return list
  }, [])

  const loadCustomForms = useCallback(async () => {
    const rows = await window.api.setting.byPrefix(CUSTOM_PREFIX)
    const parsed: DocForm[] = []
    for (const r of rows) {
      const f = parseCustomForm(r.key, r.value)
      if (f) parsed.push(f)
    }
    setCustomForms(parsed)
  }, [])

  useEffect(() => {
    void (async () => {
      await loadTemplates()
      await loadCustomForms()
      await loadHwp()
      const s = await window.api.local.load()
      setHasKey(!!(keyReady(s, 'openai') || geminiReady(s) || keyReady(s, 'claude') || s.exaone_key))
    })()
  }, [loadTemplates, loadCustomForms, loadHwp])

  const directForm = direct ? (hwpForms.find((f) => f.id === direct.id) ?? null) : null
  const docName = (id: string): string => allForms.find((f) => f.id === id)?.name ?? ''
  /** 작업 화면에서 고른 문서 종류 (주제 자유면 null) */
  const workDoc: DocForm | null = work ? (allForms.find((f) => f.id === work.docId) ?? null) : null

  /* ---------- 문서 고르기 → 작업 화면 ---------- */

  /**
   * 작업 화면을 연다. 문서 종류를 고르면 제목이 채워지고, 그 문서로 묶어 둔 한글 양식이 먼저 골라진다.
   * formId 를 주면 그 양식을 고른 채로 연다(양식 카드 · 보관함의 [이 양식으로 만들기]).
   */
  const openWork = (f: DocForm | null, form?: number | null): void => {
    setFormEditor(null)
    setDirect(null)
    setFormId('')
    setWork({ key: Date.now(), docId: f?.id ?? '', formId: form !== undefined ? form : f ? linkedFormId(f.id, hwpForms) : null })
    setMode('만들기')
  }

  const chooseForm = (f: DocForm): void => openWork(f)

  const backToList = (): void => {
    setWork(null)
    setFormId('')
    setFormEditor(null)
    setDirect(null)
  }

  /**
   * 양식 하나로 만든다. '직접'(AI 안 씀)은 빈칸 채우기 화면으로,
   * 'AI' 는 그 양식을 고른 작업 화면으로 — 양식이 묶인 문서 종류가 있으면 그 문서로 연다.
   */
  const openDirect = (f: HwpForm, method: Method = 'AI'): void => {
    if (method === 'AI') {
      openWork(allForms.find((d) => d.id === f.doc_kind) ?? null, f.id)
      return
    }
    setWork(null)
    setFormId('')
    setFormEditor(null)
    setDirect({ id: f.id, method })
    setMode('만들기')
  }

  /** 한글 양식을 넣는다. 문서를 고른 채면 그 문서의 양식으로 묶는다. 넣은 첫 양식 id 를 돌려준다. */
  const addHwp = async (docKind?: string): Promise<number | null> => {
    const res = await pickHwpForms(toast, docKind)
    if (!res.ids.length) return null
    setPersonal(res.personal)
    await loadHwp()
    return res.ids[0]
  }

  /* ---------- 예시 ---------- */

  const openExampleEditor = (kind: string): void => {
    setEditing({ ...BLANK_TEMPLATE, kind, added_at: todayStr() })
    setEditingId(null)
  }

  const pickExampleFile = async (): Promise<void> => {
    if (!editing) return
    const picked = await window.api.files.pick()
    if (!picked.length) return
    setReading(true)
    try {
      const parts: string[] = []
      for (const p of picked) {
        const doc = await window.api.files.extract(p.path)
        if (doc.error) toast(`${p.name}: ${doc.error}`, 'err')
        else if (doc.text.trim()) parts.push(doc.text)
      }
      if (parts.length) {
        setEditing((e) =>
          e
            ? {
                ...e,
                name: e.name || picked[0].name.replace(/\.[^.]+$/, ''),
                content: [e.content, ...parts].filter(Boolean).join('\n\n')
              }
            : e
        )
        toast(`${parts.length}개 문서에서 읽어 왔습니다.`, 'ok')
      }
    } finally {
      setReading(false)
    }
  }

  const saveExample = async (): Promise<void> => {
    if (!editing || !editing.name.trim() || !editing.content.trim()) {
      toast('이름과 내용을 모두 적어 주세요.', 'err')
      return
    }
    if (editingId === null) await window.api.templates.add(editing)
    else await window.api.templates.update(editingId, editing)
    setEditing(null)
    setEditingId(null)
    await loadTemplates()
    toast('예시를 저장했습니다.', 'ok')
  }

  const removeExample = async (id: number): Promise<void> => {
    await window.api.templates.remove(id)
    await loadTemplates()
  }

  /**
   * 예시에서 개인정보를 싹 가린다.
   *
   * 예시는 **형식**을 보여 주려고 넣는 것이라 이름·연락처가 필요 없다.
   * 되돌리지 않고 아예 ○○○ 으로 덮으므로, 실명이 든 문서도 안심하고
   * 넣어 둘 수 있다. (예시는 인수인계 파일에 함께 넘어간다)
   */
  const scrubExample = async (): Promise<void> => {
    if (!editing?.content.trim()) {
      toast('먼저 내용을 붙여넣어 주세요.', 'err')
      return
    }
    const res = await window.api.privacy.scrub(editing.content)
    setEditing({ ...editing, content: res.text })
    if (!res.hits.length) {
      toast('가릴 개인정보를 찾지 못했습니다. 눈으로 한 번 더 확인해 주세요.')
      return
    }
    toast(`${res.hits.map((h) => `${h.label} ${h.n}`).join(', ')} 을(를) 가렸습니다.`, 'ok')
  }

  /* ---------- 직접 만든 서식 ---------- */

  const openFormEditor = (base?: DocForm): void => {
    if (!base) {
      setFormEditor({ ...BLANK_FORM_EDITOR })
      return
    }
    setFormEditor({
      originalId: base.id,
      name: base.name,
      group: base.group,
      summary: base.summary,
      icon: base.icon,
      outlineText: base.outline.join('\n'),
      fieldText: fieldLines(base.fields),
      guide: base.guide,
      personal: !!base.personal,
      sample: ''
    })
  }

  /** 붙여넣은 예시를 AI 에 보내 항목과 칸을 뽑아낸다 */
  const sketchFromSample = async (): Promise<void> => {
    if (!formEditor) return
    if (!formEditor.sample.trim()) {
      toast('먼저 예시 문서를 붙여넣어 주세요.', 'err')
      return
    }
    setSketching(true)
    try {
      const res = await window.api.docdraft.extractForm({
        name: formEditor.name,
        sample: formEditor.sample,
        model: model ?? undefined
      })
      if (!res.ok) {
        toast(res.error ?? '서식을 뽑아내지 못했습니다.', 'err')
        return
      }
      setFormEditor((e) =>
        e
          ? {
              ...e,
              outlineText: res.outline.join('\n') || e.outlineText,
              fieldText: fieldLines(res.fields) || e.fieldText,
              guide: res.guide || e.guide
            }
          : e
      )
      toast(`항목 ${res.outline.length}개, 칸 ${res.fields.length}개를 뽑았습니다. 고쳐서 저장하세요.`, 'ok')
    } finally {
      setSketching(false)
    }
  }

  const pickSampleFile = async (): Promise<void> => {
    if (!formEditor) return
    const picked = await window.api.files.pick()
    if (!picked.length) return
    setReading(true)
    try {
      const doc = await window.api.files.extract(picked[0].path)
      if (doc.error) toast(`${picked[0].name}: ${doc.error}`, 'err')
      else
        setFormEditor((e) =>
          e
            ? {
                ...e,
                sample: doc.text,
                name: e.name || picked[0].name.replace(/\.[^.]+$/, '')
              }
            : e
        )
    } finally {
      setReading(false)
    }
  }

  const saveCustomForm = async (): Promise<void> => {
    if (!formEditor) return
    const name = formEditor.name.trim()
    if (!name) {
      toast('문서 이름을 적어 주세요.', 'err')
      return
    }
    const outline = formEditor.outlineText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    const fields = parseFieldLines(formEditor.fieldText)
    if (!outline.length) {
      toast('들어갈 항목을 한 줄에 하나씩 적어 주세요.', 'err')
      return
    }

    const id = customId(name)
    if (DOC_FORMS.some((f) => f.id === id)) {
      toast('프로그램에 이미 있는 문서 이름입니다. 다른 이름으로 지어 주세요.', 'err')
      return
    }

    await window.api.setting.set(
      `${CUSTOM_PREFIX}${id}`,
      JSON.stringify({
        name,
        group: formEditor.group.trim() || '직접 만든 서식',
        icon: formEditor.icon || '',
        summary: formEditor.summary.trim(),
        outline,
        guide: formEditor.guide.trim(),
        fields,
        personal: formEditor.personal
      })
    )
    // 이름을 바꿔 저장했으면 예전 것은 지운다
    if (formEditor.originalId && formEditor.originalId !== id) {
      await window.api.setting.set(`${CUSTOM_PREFIX}${formEditor.originalId}`, '')
    }

    setFormEditor(null)
    await loadCustomForms()
    setFormId(id)
    toast('서식을 만들었습니다. 위 목록에서 골라 바로 쓰세요.', 'ok')
  }

  const removeCustomForm = async (f: DocForm): Promise<void> => {
    const ok = await ask({
      title: `'${f.name}' 서식을 지울까요?`,
      body: '이 서식으로 만들어 둔 문서 파일은 그대로 남습니다.',
      okText: '지우기',
      danger: true
    })
    if (!ok) return
    await window.api.setting.set(`${CUSTOM_PREFIX}${f.id}`, '')
    if (formId === f.id) setFormId('')
    if (work?.docId === f.id) setWork(null)
    await loadCustomForms()
    toast(`'${f.name}' 서식을 지웠습니다.`)
  }

  /* ---------- 빈칸 채우기 서식 ---------- */

  const slotTemplate = templates.find((t) => t.id === slotTemplateId) ?? null

  const slotNames = (() => {
    if (!slotTemplate) return []
    const found = [...slotTemplate.content.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1])
    return [...new Set(found.map((s) => s.trim()))]
  })()

  const filledForm = (() => {
    if (!slotTemplate) return ''
    return slotTemplate.content.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, key: string) => {
      const v = slots[key.trim()]
      return v && v.trim() ? v : `(${key.trim()})`
    })
  })()

  /* ---------- 예시 편집칸 (여러 곳에서 쓴다) ---------- */

  const exampleEditor = editing && (
    <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <div className="row" style={{ gap: 12 }}>
        <div className="field" style={{ flex: 2, minWidth: 180 }}>
          <label>예시 이름</label>
          <input
            type="text"
            value={editing.name}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            placeholder="예: 2025학년도 우리 학교 표준 서식"
          />
        </div>
        <div className="field" style={{ flex: 1, minWidth: 170 }}>
          <label>어떤 문서의 예시인가</label>
          <select
            value={editing.kind}
            onChange={(e) => setEditing({ ...editing, kind: e.target.value })}
          >
            <option value="">— 고르세요 —</option>
            {allForms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value={SLOT_KIND}>빈칸 채우기 서식</option>
          </select>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 6 }}>
        <button className="btn btn-sm" onClick={() => void pickExampleFile()} disabled={reading}>
          {reading ? '읽는 중…' : '파일에서 불러오기'}
        </button>
        <button
          className="btn btn-sm btn-primary"
          onClick={() => void scrubExample()}
          disabled={!editing.content.trim()}
          title="이름·연락처·주민등록번호·학번·주소를 ○○○ 으로 덮습니다"
        >
          개인정보 가리기
        </button>
        <span className="muted small">한글·워드·PDF·엑셀에서 글을 뽑아 옵니다</span>
      </div>

      <div className="note note-info" style={{ marginBottom: 10 }}>
        예시는 <b>형식만</b> 쓰이므로 이름이 없어도 됩니다. <b>[개인정보 가리기]</b> 를 누르면
        이름 · 연락처 · 주민등록번호 · 학번 · 주소를 <code>○○○</code> 으로 덮습니다. 되돌릴 수
        없으니 덮은 뒤 눈으로 한 번 확인하세요 — 완벽하지 않습니다.
      </div>

      <div className="field">
        <label>내용</label>
        <textarea
          value={editing.content}
          onChange={(e) => setEditing({ ...editing, content: e.target.value })}
          style={{ minHeight: 200 }}
          placeholder={
            editing.kind === SLOT_KIND
              ? '바뀌는 자리를 {{학생명}} {{일시}} 처럼 두 겹 중괄호로 감싸 주세요.'
              : '한글에서 복사해 붙여넣으세요.'
          }
        />
      </div>
      <div className="row row-end">
        <button className="btn btn-ghost" onClick={() => setEditing(null)}>
          취소
        </button>
        <BusyButton className="btn btn-primary" onRun={() => saveExample()}>
          저장
        </BusyButton>
      </div>
    </div>
  )

  /* ---------- 화면 ---------- */

  return { link, unlink, onGo, toast, ask, mode, setMode, templates, hasKey, model, setModel, work, workDoc, openWork, formId, hwpForms, loadHwp, personal, setPersonal, direct, directContent, setDirectContent, directForm, editing, setEditing, setEditingId, reading, slotTemplateId, setSlotTemplateId, slots, setSlots, formEditor, setFormEditor, sketching, allForms, groups, kindLabel, loadTemplates, docName, chooseForm, backToList, openDirect, addHwp, openExampleEditor, pickExampleFile, saveExample, removeExample, scrubExample, openFormEditor, sketchFromSample, pickSampleFile, saveCustomForm, removeCustomForm, slotTemplate, slotNames, filledForm, exampleEditor }
}

export type CommitteeState = ReturnType<typeof useCommittee>
