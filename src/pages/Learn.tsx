import Icon from '../components/Icon'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DocKind, DraftFile, ExtractedDoc, ModelChoice, TaskDraft } from '../../shared/types'
import { attachmentsOf, detectKind, DRAFT, draftStep, dueChoicesFor, GUIDE, guessTemplate, KINDS, mixSteps, NOTICE, quickFacts, whenOf } from '../../shared/gongmun'
import { geminiReady } from '../../shared/gemini'
import { keyReady } from '../../shared/subscription'
import { currentSchoolYear, schoolYearLabel } from '../../shared/types'
import { groupNotices, joinNotice, parseNoticeName } from '../../shared/notice'
import type { NoticeGroup } from '../../shared/notice'
import { carrySteps, pastOf, STEP_TEMPLATES, type StepInput } from '../../shared/work'
import type { Task } from '../../shared/types'
import type { PageId } from '../App'
import { useToast } from '../lib/toast'
import {
  cutNote,
  addDrafts,
  addFailure,
  clearDrafts,
  finishJob,
  isStopping,
  setDrafts as setJobDrafts,
  setProgress as setJobProgress,
  startJob,
  useLearnJob
} from '../lib/learnJob'
import { takeUpload, takeYearImport } from '../lib/learnNav'
import { getYearJob } from '../lib/yearJob'
import { saveDrafts } from '../lib/saveDrafts'
import { loadTopicData } from '../lib/topicStore'
import { todayStr } from '../lib/util'
import DraftConfirm from '../components/DraftConfirm'
import ModelPicker from '../components/ModelPicker'
import PrivacyBox from '../components/PrivacyBox'
import { shortDate } from '../components/StepChecklist'
import YearPicker from '../components/YearPicker'
import StoredDocsLearn from '../components/StoredDocsLearn'
import YearImport from '../components/YearImport'
import { requestRoadmapTasks } from '../lib/roadmapNav'
import { requestSettingsSection } from '../lib/settingsNav'

interface Props {
  jobTitle: string
  onGo: (p: PageId) => void
}

/**
 * 같은 공문의 파일은 늘 같은 폴더에 있다.
 *
 * 문서번호는 해마다 1번부터 다시 매겨져서, 번호만 보고 묶으면 지난해 4169번과
 * 올해 4169번이 한 덩어리가 된다. 폴더까지 함께 봐야 섞이지 않는다.
 */
function folderOf(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i < 0 ? '' : path.slice(0, i)
}

interface FileRow {
  path: string
  name: string
  state: '대기' | '읽는 중' | '읽음' | '실패'
  doc?: ExtractedDoc
}

/** 올린 것 한 묶음 — 공문이면 본문과 첨부, 아니면 파일 하나 */
interface Unit extends NoticeGroup<FileRow> {
  kind: DocKind
  why: string
  /** 종류를 손으로 골랐나 */
  picked: boolean
  /** 고른 종류를 적어 두는 자리 (길라잡이로 파일마다 나뉘어도 같다) */
  home: string
}

const isRead = (f: FileRow): boolean => f.state === '읽음' && !!f.doc?.text
/** "붙임1 서식.hwp" 처럼 혼자서는 업무가 아닌 파일 */
const ATTACHED = /^\s*[[(<]?\s*(?:붙임|첨부|별첨|별지|서식)/

export default function Learn({ jobTitle, onGo }: Props): JSX.Element {
  const toast = useToast()
  /** 파일 묶음마다 손으로 고른 종류. 없으면 글을 보고 정한 것을 쓴다 */
  const [kinds, setKinds] = useState<Record<string, DocKind>>({})
  /** 저장된 문서를 학습할 때의 종류 */
  const [storedKind, setStoredKind] = useState<DocKind>(NOTICE)
  const [files, setFiles] = useState<FileRow[]>([])
  // 진행 상태와 찾아낸 업무는 화면 밖에 둔다. 다른 화면으로 넘어갔다 돌아와도
  // 이어서 보이고, 위쪽 띠에 "학습 중" 이 계속 떠 있다.
  const job = useLearnJob()
  const drafts = job.drafts
  const setDrafts = setJobDrafts
  const busy = job.running
  const progress = job.message
  const done = job.done
  /** 확인 화면을 연 업무 후보의 자리 */
  const [openAt, setOpenAt] = useState<number | null>(null)
  const [hasKey, setHasKey] = useState(true)
  const [preview, setPreview] = useState<string | null>(null)
  const [keepOriginal, setKeepOriginal] = useState(true)
  /** AI 에 보내기 전에 이름·연락처를 가명으로 바꿀지 */
  const [scrub, setScrub] = useState(true)
  /**
   * 이 문서들이 몇 학년도 것인지. 손으로 고르지 않으면 마감 · 날짜가 든 학년도를 따른다.
   *
   * 해가 바뀌어 넘겨줄 때 "지난 학년도 것만 지우기" 를 하려면 지금 정해 두어야
   * 한다. 전임자에게 받은 묵은 공문을 학습시킬 때는 그 해로 바꿔 주면 된다.
   */
  const [year, setYear] = useState(currentSchoolYear())
  const [yearPicked, setYearPicked] = useState(false)
  const [model, setModel] = useState<ModelChoice | null>(null)
  /** 파일을 새로 올릴지, 이미 보관한 공문을 학습할지 */
  const [source, setSource] = useState<'파일' | '한 해' | '보관함'>(() => (getYearJob().phase === '고르기' ? '파일' : '한 해'))
  /** 설정에 적어 둔 업무분장. 있으면 뽑아낸 것을 내 일과 남의 일로 갈라 준다. */
  const [roster, setRoster] = useState('')
  const [school, setSchool] = useState('')
  /** 검토 목록에서 다른 부서 것을 감출지 */
  const [onlyMine, setOnlyMine] = useState(false)
  /** 문서번호가 같은 본문·첨부를 한 공문으로 묶을지 */
  const [groupFiles, setGroupFiles] = useState(true)
  const picking = useRef(false)

  useEffect(() => {
    void (async () => {
      const s = await window.api.local.load()
      setHasKey(!!(keyReady(s, 'openai') || geminiReady(s) || keyReady(s, 'claude') || s.exaone_key))
      setRoster(await window.api.setting.get('duty_roster'))
      setSchool(await window.api.setting.get('school_name'))
    })()
  }, [])

  useEffect(() => window.api.ai.onProgress((msg) => setJobProgress({ message: msg })), [])

  const pick = useCallback(async () => {
    if (picking.current) return
    picking.current = true
    try {
      const picked = await window.api.files.pick()
      if (!picked.length) return
      const rows: FileRow[] = picked.map((p) => ({ ...p, state: '대기' }))
      const fresh = new Set(rows.map((r) => r.path))
      // 같은 파일을 다시 고르면 새로 읽는다
      setFiles((prev) => [...prev.filter((f) => !fresh.has(f.path)), ...rows])
      for (const row of rows) {
        setFiles((prev) => prev.map((f) => (f.path === row.path ? { ...f, state: '읽는 중' } : f)))
        const doc = await window.api.files.extract(row.path)
        setFiles((prev) => prev.map((f) => (f.path === row.path ? { ...f, doc, state: doc.error ? '실패' : '읽음' } : f)))
      }
    } finally {
      picking.current = false
    }
  }, [])

  // 오늘 · 내 업무의 [공문 · 기안문 올리기] 로 왔으면 파일 고르기를 바로 띄운다
  useEffect(() => {
    const on = (): void => {
      if (takeYearImport()) {
        setSource('한 해')
        setOpenAt(null)
      }
      if (!takeUpload()) return
      setSource('파일')
      setOpenAt(null)
      void pick()
    }
    on()
    window.addEventListener('wd:upload', on)
    return () => window.removeEventListener('wd:upload', on)
  }, [pick])

  // 한 건만 나왔으면 목록을 거치지 않고 확인 화면으로
  useEffect(() => {
    if (!job.finishedAt || job.running) return
    const last = drafts.length - 1
    if (drafts.length - job.base === 1 && drafts[last]?.steps) setOpenAt(last)
    // 끝났을 때 한 번만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.finishedAt])

  /**
   * 분석에 넘길 덩어리.
   *
   * 공문은 본문 하나에 첨부 몇 개로 내려오고 그 전체가 하나의 일이다.
   * 이름 앞머리의 문서번호가 같으면 한 공문이므로 묶어서 한 번에 보낸다.
   * '붙임 …' 이름의 파일은 같은 폴더의 문서가 하나뿐일 때 그 문서에 붙인다.
   *
   * 읽지 못한 파일(온나라 .ozd · 스캔 그림)도 이름은 함께 넘긴다 — 내부결재 공문은 알맹이가 전부
   * 붙임에 있을 때가 많아, 빠뜨리면 단계가 "제출한다" 한 줄로 끝난다.
   */
  const units = useMemo((): Unit[] => {
    const settled = files.filter((f) => f.state === '읽음' || f.state === '실패')
    const plain = (f: FileRow): NoticeGroup<FileRow> => ({ key: f.path, number: '', label: f.name, items: [f] })
    let groups = groupFiles ? groupNotices(settled, (f) => f.name, (f) => folderOf(f.path)) : settled.map(plain)
    if (groupFiles) {
      const extra = groups.filter((g) => !g.number && ATTACHED.test(g.label))
      const main = groups.filter((g) => !extra.includes(g) && g.items.some(isRead))
      if (extra.length && main.length === 1 && detectKind(main[0].items[0].name, main[0].items[0].doc?.text ?? '').kind !== GUIDE) {
        groups = [{ ...main[0], items: [...main[0].items, ...extra.flatMap((g) => g.items)] }, ...groups.filter((g) => g !== main[0] && !extra.includes(g))]
      }
    }
    return groups
      .map((g) => {
        const head = g.items.find(isRead)
        // 본문을 못 읽었어도 이름의 문서번호 · 보낸 곳은 쓴다
        const seen = detectKind(g.items[0].name, head?.doc?.text ?? '', school)
        return { ...g, kind: kinds[g.key] ?? seen.kind, why: seen.why, picked: !!kinds[g.key], home: g.key }
      })
      .flatMap((g) => (g.kind === GUIDE && g.items.length > 1 ? g.items.map((f, i) => ({ ...g, key: i ? f.path : g.key, label: f.name, items: [f] })) : [g]))
  }, [files, groupFiles, kinds, school])

  const ready = units.filter((u) => u.items.some(isRead))
  const reading = files.some((f) => f.state === '대기' || f.state === '읽는 중')
  const single = ready.filter((u) => u.kind !== GUIDE)
  const guides = ready.length - single.length
  const unread = files.filter((f) => f.state === '실패')

  const originalsOf = (u: Unit): DraftFile[] => u.items.map((f) => ({ path: f.path, name: f.name, text: f.doc?.text ?? '' }))
  /** 뽑은 것에 올린 파일을 달아 둔다. 파일 이름은 가린 것이 아니라 진짜 이름으로 */
  const attach = (d: TaskDraft, u: Unit): TaskDraft => ({
    ...d,
    filename: u.items[0].name,
    originals: originalsOf(u),
    ...(u.kind === NOTICE && d.steps ? { choices: dueChoicesFor(u.items.filter(isRead).map((f) => f.doc!.text), todayStr()) } : {}),
    ...(yearPicked ? { school_year: year } : {})
  })

  const analyze = async (): Promise<void> => {
    if (!ready.length) return toast('먼저 읽을 수 있는 문서를 올려 주세요.', 'err')
    startJob('문서 분석', ready.length)
    let found = 0
    let failed = 0
    // 도중에 무엇이 잘못되어도 '학습 중' 을 반드시 풀어야 한다.
    try {
      for (let i = 0; i < ready.length; i++) {
        if (isStopping()) break
        const u = ready[i]
        const head = u.items[0]
        setJobProgress({ now: u.label, message: `${u.label} 분석 중` })
        // 못 읽은 붙임은 글이 빈 채로 넘어가 이름만 실린다.
        const joined = joinNotice(u.items.map((f) => ({ name: f.name, text: f.doc?.text ?? '' })))
        // 켜 두면 이름 · 연락처를 가명으로 바꿔 보내고, 뽑은 업무에서 되돌린다 (메인에서, 3.9.15~). 파일 이름도 함께 가린다
        const res = await window.api.ai.analyze({ filename: head.name, text: joined, kind: u.kind, jobTitle, model: model ?? undefined, hide: scrub })
        if (!res.ok) {
          failed++
          addFailure(`${u.label} — ${res.error ?? '분석하지 못했습니다'}`)
          toast(`${u.label}: ${res.error}`, 'err')
        } else if (res.drafts.length === 0) {
          toast(`${u.label}: 업무로 뽑을 내용을 찾지 못했습니다.`, 'err')
        }
        if (res.cut) addFailure(cutNote(u.label, res.cut))
        // 한 건이 끝날 때마다 바로 담는다. 도중에 화면을 옮겨도 남는다. 못 마친 공문은 반쪽이라 담지 않는다
        const got = res.ok || u.kind === GUIDE ? res.drafts.map((d) => attach(d, u)) : []
        addDrafts(got)
        found += got.length
        setJobProgress({ done: i + 1 })
      }
    } finally {
      finishJob()
    }
    if (found > 1) toast(`${found}건을 찾았습니다. 아래에서 확인하고 등록해 주세요.`, 'ok')
    else if (!found && failed && single.length) toast('AI 로 정리하지 못했습니다. [빠른 정리] 로도 업무를 만들 수 있습니다.')
  }

  /** AI 없이 — 이 PC 안에서 규칙으로 뽑고, 단계는 작년 것이나 기본 틀로 */
  const quick = async (): Promise<void> => {
    if (!single.length) return toast('길라잡이는 AI 가 있어야 업무를 뽑을 수 있습니다. 공문이면 문서 종류를 바꿔 주세요.', 'err')
    startJob('빠른 정리', single.length)
    try {
      const data = await loadTopicData()
      for (const [i, u] of single.entries()) {
        const parts = u.items.filter(isRead).map((f) => ({ name: f.name, text: f.doc!.text }))
        const f = quickFacts(parts, u.kind, todayStr())
        const names = [...new Set([...f.attachments, ...attachmentsOf(u.items.slice(1).filter((x) => !isRead(x)).map((x) => `=== 첨부: ${parseNoticeName(x.name)?.title ?? x.name.replace(/\.[^.]+$/, '')} ===`).join('\n'))])]
        const past = pastOf({ id: 0, title: f.title, school_year: currentSchoolYear() } as Task, data.tasks, data.pins, currentSchoolYear()).same[0]
        const last = past ? carrySteps(await window.api.steps.list(past.id)) : []
        const form = names.filter((n) => /서식|양식|신청서|계획서|보고서|점검표|명단/.test(n) && !/지원청|교육청|예시/.test(n)).slice(0, 2).join(' · ')
        const tpl = STEP_TEMPLATES.find((t) => t.id === guessTemplate(u.kind, f.title))!
        // 계획서에 일정이 넉넉히 적혀 있으면 그것이 곧 단계다
        const base: StepInput[] = last.length
          ? last
          : u.kind === DRAFT && f.dated.length >= 3
            ? []
            : tpl.steps.map((s) => ({ ...s, origin: '틀', form_note: form && s.form_note === '제출 양식' ? form : s.form_note }))
        const facts = [f.docNo && `문서번호 ${f.docNo}${f.docDate ? ` (${f.docDate})` : ''}`, names.length ? `붙임: ${names.join(' · ')}` : ''].filter(Boolean)
        addDrafts([
          attach(
            {
              title: f.title,
              task_date_display: '',
              task_date_raw: f.dueSource,
              workflow: '',
              // 원문을 보관하지 않을 때만 본문에 남긴다
              draft_full: keepOriginal ? '' : parts.map((p) => p.text).join('\n\n'),
              key_points: facts.join('\n'),
              filename: u.items[0].name,
              selected: true,
              kind: u.kind,
              quick: true,
              steps: mixSteps(base, f.dated, f.due, f.dueSource, f.dueCheck),
              dated: f.dated.map((d) => draftStep(d, { check: d.check })),
              due: f.due,
              due_source: f.dueSource,
              due_check: f.dueCheck,
              attachments: names
            },
            u
          )
        ])
        setJobProgress({ done: i + 1 })
      }
    } finally {
      finishJob()
    }
    if (guides) toast(`길라잡이 ${guides}건은 AI 가 있어야 해서 남겨 두었습니다.`)
  }

  /** 등록한 업무 후보와 그 파일을 화면에서 치운다 */
  const forget = (gone: TaskDraft[]): void => {
    const paths = new Set(gone.flatMap((d) => (d.originals ?? []).map((f) => f.path)))
    setFiles((prev) => prev.filter((f) => !paths.has(f.path)))
    setDrafts(drafts.filter((d) => !gone.includes(d)))
    setOpenAt(null)
  }

  /** 확인 화면의 [업무 만들기] — 그 업무 화면을 바로 연다 */
  const saveOne = async (d: TaskDraft): Promise<void> => {
    const { ids, docs, lost } = await saveDrafts([d], { year, keep: keepOriginal })
    for (const why of lost) toast(why, 'err')
    forget([d])
    toast(docs ? '업무를 만들고 원문을 자료로 넣었습니다.' : '업무를 만들었습니다.', 'ok')
    requestRoadmapTasks(ids)
    onGo('로드맵')
  }

  const registerSelected = async (): Promise<void> => {
    const chosen = drafts.filter((d) => d.selected)
    if (!chosen.length) {
      toast('등록할 항목을 선택해 주세요.', 'err')
      return
    }
    const { ids, docs, lost } = await saveDrafts(chosen, { year, keep: keepOriginal, also: drafts })
    for (const why of lost) toast(why, 'err')
    clearDrafts()
    setFiles([])
    toast(docs ? `업무 ${chosen.length}건을 등록하고, 원문 ${docs}건을 보관했습니다.` : `업무 ${chosen.length}건을 등록했습니다.`, 'ok')
    // 방금 만든 업무를 바로 보여 준다
    requestRoadmapTasks(ids)
    onGo('로드맵')
  }

  /** AI 분석 없이 원문만 검색용으로 보관한다. */
  const archiveOnly = async (): Promise<void> => {
    const list = units.flatMap((u) => u.items.filter(isRead).map((f) => ({ f, kind: u.kind })))
    if (!list.length) return
    const payload = await Promise.all(
      list.map(async ({ f, kind }) => ({
        filename: f.name,
        doc_kind: kind,
        doc_date: await window.api.docs.guessDate(f.doc!.text),
        added_at: '',
        content: f.doc!.text,
        school_year: year
      }))
    )
    const ids = await window.api.docs.addMany(payload)
    const idOf = new Map(list.map(({ f }, i) => [f.path, ids[i]]))
    for (const u of units) {
      const head = u.items.map((f) => idOf.get(f.path) ?? 0).find(Boolean)
      if (!head) continue
      for (const why of await window.api.origin.keep(head, u.items.map((f) => ({ path: f.path, docId: idOf.get(f.path) ?? 0 })))) toast(why, 'err')
    }
    setFiles([])
    toast(`${schoolYearLabel(year)} 문서 ${list.length}건을 보관했습니다. [통합 검색] 이나 [참고 자료 → 보관한 공문] 에서 찾을 수 있습니다.`, 'ok')
    onGo('검색')
  }

  /** 검토 목록의 한 줄만 고친다 */
  const editDraft = (i: number, patch: Partial<TaskDraft>): void => {
    setDrafts(drafts.map((x, xi) => (xi === i ? { ...x, ...patch } : x)))
  }

  /* 업무분장과 맞춰 본 결과. 분장을 안 적었으면 모두 '내 업무' 가 된다. */
  const mineCount = drafts.filter((d) => d.mine !== false).length
  const otherCount = drafts.length - mineCount
  /** 감추기를 켜도 원래 자리(i)는 그대로 들고 다녀야 고칠 수 있다 */
  const rows = drafts
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => !onlyMine || d.mine !== false)

  const opened = openAt === null ? undefined : drafts[openAt]
  // Alt+← · 뒤로 — 확인 화면이면 목록으로
  const openRef = useRef(false)
  openRef.current = !!opened
  useEffect(() => {
    const on = (e: Event): void => {
      if (!openRef.current || document.querySelector('.draft-confirm')?.getClientRects().length === 0) return
      e.preventDefault()
      setOpenAt(null)
    }
    window.addEventListener('wd:back', on)
    return () => window.removeEventListener('wd:back', on)
  }, [])

  if (opened?.steps) {
    return (
      <DraftConfirm
        key={openAt}
        draft={opened}
        year={year}
        others={drafts.length - 1}
        onChange={(patch) => editDraft(openAt!, patch)}
        onSave={() => saveOne(opened)}
        onBack={() => setOpenAt(null)}
        onDrop={() => {
          setDrafts(drafts.filter((d) => d !== opened))
          setOpenAt(null)
        }}
      />
    )
  }

  const noGuideRoster = (
    <div className="note note-warn" style={{ marginTop: 10 }}>
      <b>업무분장을 적어 두지 않았습니다.</b> 길라잡이에는 부서 전체의 일이 실려 있어, 적어 두지 않으면 내가 맡지 않은 일까지 함께 뽑힙니다.{' '}
      <button
        className="link"
        onClick={() => {
          requestSettingsSection('work')
          onGo('설정')
        }}
      >
        설정에서 적기
      </button>
    </div>
  )

  return (
    <>
      <div className="page-head">
        <h1>문서로 업무 만들기</h1>
        <p>받은 공문이나 내가 쓴 기안문 · 계획서를 올리면 할 일을 단계로 나누고 날짜를 붙여 업무로 만듭니다. 만들기 전에 한 화면에서 확인합니다.</p>
      </div>

      <div className="viewswitch" style={{ marginBottom: 14 }}>
        <button className={`viewswitch-btn ${source === '파일' ? 'active' : ''}`} onClick={() => setSource('파일')}>
          <span className="viewswitch-icon">
            <Icon name="inbox" size={16} />
          </span>{' '}
          파일 올리기
        </button>
        <button className={`viewswitch-btn ${source === '한 해' ? 'active' : ''}`} onClick={() => setSource('한 해')} title="전임자의 공문 폴더나 공문 목록 엑셀로 한 해 업무 흐름을 만듭니다">
          <span className="viewswitch-icon">
            <Icon name="bars" size={16} />
          </span>{' '}
          전임자 공문으로 1년 흐름
        </button>
        <button className={`viewswitch-btn ${source === '보관함' ? 'active' : ''}`} onClick={() => setSource('보관함')} title="이미 보관해 둔 공문을 파일 고르기 없이 학습시킵니다">
          <span className="viewswitch-icon">
            <Icon name="box" size={16} />
          </span>{' '}
          저장된 문서 학습
        </button>
      </div>

      {source === '한 해' ? (
        <YearImport onGo={onGo} />
      ) : source === '파일' ? (
        <>
          <div className="card">
            <div className="card-title">
              <span>1. 파일 올리기</span>
              {files.length > 0 && (
                <button className="btn btn-sm" onClick={() => void pick()} disabled={busy}>
                  ＋ 파일 더 고르기
                </button>
              )}
            </div>

            {files.length === 0 ? (
              <div className="empty learn-start">
                <button className="btn btn-primary" onClick={() => void pick()}>
                  공문 · 기안문 파일 고르기
                </button>
                <p className="small muted">PDF · 한글(hwp, hwpx) · 엑셀(xlsx, xls) · 워드(docx) · 텍스트. 본문과 붙임을 함께 골라도 됩니다. 받은 공문인지 내가 쓴 것인지는 글을 보고 정합니다.</p>
              </div>
            ) : (
              <div className="list">
                {units.map((u) => (
                  <div className="item learn-unit" key={u.key}>
                    <div className="item-head">
                      <div className="item-title">{u.label}</div>
                      <label className="learn-kind">
                        <span className="muted small">{u.picked || !u.why ? '문서 종류' : `${u.why} →`}</span>
                        <select value={u.kind} disabled={busy} aria-label={`${u.label} 문서 종류`} onChange={(e) => setKinds({ ...kinds, [u.home]: e.target.value as DocKind })}>
                          {KINDS.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {u.items.map((f) => (
                      <div key={f.path}>
                        <div className="learn-file">
                          {u.items.length > 1 && <span className={`badge ${f === u.items[0] ? 'badge-accent' : ''}`}>{f === u.items[0] ? '본문' : '붙임'}</span>}
                          <span className="learn-name" title={f.path}>
                            {f.name}
                          </span>
                          <span className="muted small">{f.state === '읽음' ? `${f.doc?.chars.toLocaleString()}자` : '읽지 못함 — 이름만 씁니다'}</span>
                          {f.doc?.text && (
                            <button className="btn btn-sm btn-ghost" onClick={() => setPreview(preview === f.path ? null : f.path)}>
                              {preview === f.path ? '내용 닫기' : '내용 보기'}
                            </button>
                          )}
                          <button className="btn btn-sm btn-ghost" onClick={() => setFiles((prev) => prev.filter((x) => x.path !== f.path))} disabled={busy}>
                            제거
                          </button>
                        </div>
                        {f.doc?.error && <div className="note note-danger" style={{ marginTop: 6 }}>{f.doc.error}</div>}
                        {preview === f.path && f.doc?.text && (
                          <div className="scroll-box" style={{ marginTop: 8 }}>
                            {f.doc.text.slice(0, 4000)}
                            {f.doc.text.length > 4000 ? '\n\n… (이하 생략)' : ''}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
                {files
                  .filter((f) => f.state === '대기' || f.state === '읽는 중')
                  .map((f) => (
                    <div className="item" key={f.path}>
                      <div className="item-title">{f.name}</div>
                      <div className="item-meta">읽는 중…</div>
                    </div>
                  ))}
              </div>
            )}

            {unread.length > 0 && (
              <div className="note note-warn" style={{ marginTop: 10 }}>
                <b>{unread.length}개는 글을 읽지 못했습니다.</b> 내부결재 공문처럼 알맹이가 붙임에만 있으면 단계가 부실해집니다. 온나라 문서(.ozd)처럼 읽지 못하는 파일은 PDF 로 인쇄해 다시 올리면 내용까지 읽습니다.
              </div>
            )}
            {guides > 0 && !roster.trim() && noGuideRoster}

            {files.length > 0 && (
              <details className="learn-more">
                <summary>학년도 · 원문 보관 · 묶기</summary>
                <YearPicker
                  value={year}
                  onChange={(y) => {
                    setYear(y)
                    setYearPicked(true)
                  }}
                  label="몇 학년도 문서인가요?"
                  hint="고르지 않으면 문서의 날짜를 보고 정합니다. 전임자에게 받은 묵은 공문이면 그 해로 바꿔 주세요."
                />
                <label className="row learn-check">
                  <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} />
                  <span className="small">
                    원문도 함께 보관하기 <span className="muted">— 업무의 자료로 붙고 [통합 검색]에서 찾을 수 있습니다</span>
                  </span>
                </label>
                <label className="row learn-check">
                  <input type="checkbox" checked={groupFiles} onChange={(e) => setGroupFiles(e.target.checked)} />
                  <span className="small">
                    본문과 붙임을 한 공문으로 묶기 <span className="muted">— 문서번호가 같은 (본문)·(첨부), 이름이 '붙임' 으로 시작하는 파일</span>
                  </span>
                </label>
              </details>
            )}
          </div>

          {files.length > 0 && (
            <div className="card">
              <div className="card-title">2. 업무로 정리하기</div>
              {hasKey ? (
                <>
                  <ModelPicker feature="analyze" label="문서 분석에 쓸 모델" onReady={setModel} onChange={setModel} />
                  <PrivacyBox
                    on={scrub}
                    onToggle={setScrub}
                    disabled={busy}
                    note="이름 · 연락처 · 주소를 가명으로 바꿔 보내고, 뽑은 업무에서 되돌립니다. 보관하는 원문은 그대로입니다."
                    texts={() => ready.flatMap((u) => u.items.flatMap((f) => [f.name, f.doc?.text ?? '']))}
                  />
                </>
              ) : (
                <p className="hint" style={{ marginTop: 0 }}>
                  AI 연결이 없어도 [빠른 정리] 로 제목 · 마감 · 날짜 · 붙임을 뽑아 업무를 만들 수 있습니다.{' '}
                  <button
                    className="link"
                    onClick={() => {
                      requestSettingsSection('ai')
                      onGo('설정')
                    }}
                  >
                    AI 연결하기
                  </button>
                </p>
              )}
              <div className="row">
                {hasKey && (
                  <button className="btn btn-primary" onClick={() => void analyze()} disabled={busy || reading || !ready.length}>
                    {busy ? '정리하는 중…' : ready.length > 1 ? `AI로 정리 (${ready.length}건)` : 'AI로 정리'}
                  </button>
                )}
                <button className={`btn ${hasKey ? '' : 'btn-primary'}`} onClick={() => void quick()} disabled={busy || reading || !single.length} title={single.length ? '' : '길라잡이는 AI 가 있어야 합니다'}>
                  빠른 정리{hasKey ? ' (AI 없이)' : ''}
                </button>
                <button className="btn btn-ghost" onClick={() => void archiveOnly()} disabled={busy || reading || !ready.length}>
                  원문만 보관
                </button>
                {reading && <span className="muted small">파일을 읽는 중…</span>}
                {busy && <span className="muted small">{progress}</span>}
              </div>
              <p className="hint" style={{ marginTop: 8 }}>
                빠른 정리는 이 PC 안에서만 합니다. 아무것도 밖으로 보내지 않고, 단계는 작년 업무나 기본 틀에서 가져옵니다.
                {!single.length && guides > 0 && ' 길라잡이 · 매뉴얼은 AI 가 있어야 업무를 뽑을 수 있습니다.'}
              </p>
              {busy && (
                <div className="progress" style={{ marginTop: 12 }}>
                  <div style={{ width: `${job.total ? (done / job.total) * 100 : 0}%` }} />
                </div>
              )}
              {!busy && job.failed.length > 0 && (
                <div className="note note-danger" style={{ marginTop: 10, whiteSpace: 'pre-line' }}>
                  {job.failed.join('\n')}
                  {single.length > 0 && '\n[빠른 정리] 로도 업무를 만들 수 있습니다.'}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="card">
          <div className="card-title">
            <span>저장된 문서 학습하기</span>
          </div>
          <div className="row" role="group" aria-label="문서 종류">
            {KINDS.map((k) => (
              <button key={k.id} className={`btn ${storedKind === k.id ? 'btn-primary' : ''}`} aria-pressed={storedKind === k.id} disabled={busy} onClick={() => setStoredKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>{KINDS.find((k) => k.id === storedKind)?.hint}</p>
          {storedKind === GUIDE && !roster.trim() && noGuideRoster}
          {hasKey ? (
            <ModelPicker feature="analyze" label="문서 분석에 쓸 모델" onReady={setModel} onChange={setModel} />
          ) : (
            <div className="note note-warn">저장된 문서를 학습하려면 AI 연결이 필요합니다. 공문 한 건이면 [파일 올리기] 의 빠른 정리를 쓰세요.</div>
          )}
          <StoredDocsLearn jobTitle={jobTitle} kind={storedKind} model={model} onKind={setStoredKind} />
        </div>
      )}

      {source !== '한 해' && drafts.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>찾은 업무 확인하고 등록하기</span>
            <span className="badge badge-accent">
              {drafts.filter((d) => d.selected).length} / {drafts.length} 선택
            </span>
          </div>

          {otherCount > 0 && (
            <div className="note note-info" style={{ marginBottom: 10 }}>
              업무분장과 맞춰 보니 <b>내 업무 {mineCount}건</b> · <b>다른 부서 {otherCount}건</b>{' '}
              입니다. 내 업무만 켜 두었습니다.
              <div className="small muted" style={{ marginTop: 4 }}>
                가려낸 것이 어긋나면 그냥 켜고 끄시면 됩니다. 등록되는 것은 켜 둔 것뿐입니다.
              </div>
            </div>
          )}

          <div className="row" style={{ marginBottom: 12 }}>
            <button
              className="btn btn-sm"
              onClick={() => setDrafts(drafts.map((d) => ({ ...d, selected: true })))}
            >
              전체 선택
            </button>
            <button
              className="btn btn-sm"
              onClick={() => setDrafts(drafts.map((d) => ({ ...d, selected: false })))}
            >
              전체 해제
            </button>
            {otherCount > 0 && (
              <>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    setDrafts(drafts.map((d) => ({ ...d, selected: d.mine !== false })))
                  }
                >
                  내 업무만 선택
                </button>
                <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={onlyMine}
                    onChange={(e) => setOnlyMine(e.target.checked)}
                    style={{ width: 15, height: 15, accentColor: 'var(--accent)' }}
                  />
                  <span className="small">다른 부서 것 감추기</span>
                </label>
              </>
            )}
            <span className="spacer" />
            <button className="btn btn-primary" onClick={() => void registerSelected()}>
              선택한 항목 등록
            </button>
          </div>

          <div className="list">
            {rows.map(({ d, i }) => (
              <div className="item" key={`${d.filename}-${i}`}>
                <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={d.selected}
                    onChange={(e) =>
                      editDraft(i, { selected: e.target.checked })
                    }
                    style={{ marginTop: 9, width: 15, height: 15, accentColor: 'var(--accent)' }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) =>
                          editDraft(i, { title: e.target.value })
                        }
                        style={{ flex: 2, minWidth: 180 }}
                      />
{d.steps ? (
                        <span className="badge">{whenOf(d.due, d.steps)}</span>
                      ) : (
                      <input
                        type="text"
                        value={d.task_date_display}
                        onChange={(e) =>
                          editDraft(i, { task_date_display: e.target.value })
                        }
                        placeholder="시기"
                        style={{ flex: 1, minWidth: 110 }}
                      />
                      )}
                      {d.mine === false && (
                        <span className="badge badge-warn" title="업무분장에서 찾지 못했습니다">
                          {d.owner || '다른 부서'}
                        </span>
                      )}
                    </div>
                    <div className="item-meta" style={{ marginTop: 6 }}>
                      출처: {d.filename}
                      {d.task_date_raw ? ` · 문서상 ${d.steps ? '마감' : '시기'}: ${d.task_date_raw}` : ''}
                    </div>
                    {d.steps ? (
                      <div className="draft-mini">
                        <ol>
                          {d.steps
                            .filter((s) => s.on)
                            .map((s, k) => (
                              <li key={k}>
                                {s.title}
                                {s.due_date && <b> {shortDate(s.due_date)}</b>}
                              </li>
                            ))}
                        </ol>
                        <button className="btn btn-sm" onClick={() => setOpenAt(i)}>
                          단계 · 날짜 확인하고 만들기
                        </button>
                      </div>
                    ) : (
                    <label className="draft-steps">
                      <span className="small">
                        절차 <span className="muted">— 한 줄이 한 단계입니다</span>
                      </span>
                      <textarea
                        value={d.workflow}
                        onChange={(e) => editDraft(i, { workflow: e.target.value })}
                        placeholder="뽑은 절차가 없습니다. 아는 대로 한 줄에 하나씩 적으면 업무의 단계가 됩니다."
                        rows={Math.min(10, Math.max(2, d.workflow.split('\n').length + 1))}
                      />
                    </label>
                    )}
                    {d.key_points && (
                      <div className="note note-warn" style={{ marginTop: 8 }}>
                        {d.key_points}
                      </div>
                    )}
                    {d.draft_full && (
                      <div className="scroll-box" style={{ marginTop: 8, maxHeight: 150 }}>
                        {d.draft_full}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
