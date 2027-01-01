import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Doc, DocFull, Task } from '../../shared/types'
import { currentSchoolYear, schoolYearLabel } from '../../shared/types'
import { guessGianmunKind } from '../../shared/gianmun'
import { useEventsChanged } from '../lib/events'
import { requestStepDoc } from '../lib/stepDoc'
import { carrySteps, docNoteOf, docTitleOf, pastOf, renderSteps, STEP_TEMPLATES, type StepInput, type TaskFile, type TaskStep, type WorkMeta } from '../../shared/work'
import type { PageId } from '../App'
import { queueChat } from '../lib/chatBridge'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'
import type { TopicPins } from '../lib/topics'
import { SAVE_LABEL, useWorkflowSave } from '../lib/useWorkflowSave'
import { openBundle } from '../lib/originals'
import GianmunCard from './GianmunCard'
import RepeatCard from './RepeatCard'
import Icon from './Icon'
import StepChecklist, { dday, ddayTone, shortDate } from './StepChecklist'
import TaskFlow from './TaskFlow'
import TaskForm from './TaskForm'

interface Props {
  task: Task
  tasks: Task[]
  pins: TopicPins
  /** 돌아갈 곳 이름 */
  backLabel: string
  onBack: () => void
  onOpen: (id: number) => void
  onBundle: (name: string) => void
  onChanged: () => Promise<void>
  onGo: (p: PageId) => void
}

const KIND: Record<TaskFile['kind'], string> = { doc: '공문', file: '파일', made: '만든 문서' }

/**
 * 업무 하나 — 단계(할 일) · 흐름도 · 자료 · 내 요령을 한 화면에서 (3.9.6~).
 * 전에는 절차는 로드맵, 그림은 워크플로우, 요령은 업무 가이드에 흩어져 있었다.
 */
export default function TaskView({ task, tasks, pins, backLabel, onBack, onOpen, onBundle, onChanged, onGo }: Props): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [tab, setTab] = useState<'단계' | '흐름도'>('단계')
  const [steps, setSteps] = useState<TaskStep[]>([])
  const [meta, setMeta] = useState<WorkMeta | null>(null)
  const [files, setFiles] = useState<TaskFile[]>([])
  const [doc, setDoc] = useState<DocFull | null>(null)
  /** 펼쳐 본 원문 */
  const [openDoc, setOpenDoc] = useState<DocFull | null>(null)
  const [picking, setPicking] = useState<{ docs: Doc[]; q: string } | null>(null)
  const [gianmun, setGianmun] = useState<{ id: number; name: string; step?: TaskStep } | null>(null)
  /** 기안문을 쓰려는데 근거 공문이 없어 고르는 중 — 고르면 이어서 연다 */
  const [wantGianmun, setWantGianmun] = useState<{ step?: TaskStep } | null>(null)
  const [past, setPast] = useState(false)
  const [editing, setEditing] = useState(false)
  const [points, setPoints] = useState(task.key_points)
  const [body, setBody] = useState(task.draft_full)
  const top = useRef<HTMLDivElement>(null)
  const id = task.id
  const bundle = pins[String(id)] ?? '기타'
  const thisYear = currentSchoolYear()

  const notes = useWorkflowSave<string>(async (key, text) => {
    const [tid, col] = key.split(':')
    await window.api.tasks.update(Number(tid), col === 'points' ? { key_points: text } : { draft_full: text })
  })

  const load = useCallback(async (): Promise<void> => {
    // 단계를 먼저 — 아직 옮기지 못한 절차가 있으면 이때 단계가 된다
    const s = await window.api.steps.list(id)
    const [m, f] = await Promise.all([window.api.work.meta(id), window.api.work.files(id)])
    setSteps(s)
    setMeta(m)
    setFiles(f)
  }, [id])

  // 업무마다 새로 그려진다(Roadmap 의 key) — 적고 있는 글을 나중에 온 값이 덮지 않게 처음 값만 받는다
  useEffect(() => {
    void load()
    top.current?.closest('.main')?.scrollTo?.({ top: 0 })
  }, [load])

  // 도우미 창에서 단계를 넣는 등 다른 곳에서 바뀌면 다시 읽는다
  useEventsChanged(load)

  useEffect(() => {
    let live = true
    setDoc(null)
    if (task.document_id) void window.api.docs.get(task.document_id).then((d) => live && setDoc(d))
    return () => {
      live = false
    }
  }, [task.document_id])

  const done = steps.filter((s) => s.done).length
  const next = useMemo(() => steps.filter((s) => !s.done && s.due_date).sort((a, b) => a.due_date.localeCompare(b.due_date))[0], [steps])
  const before = useMemo(() => pastOf(task, tasks, pins, thisYear), [task, tasks, pins, thisYear])
  const hasPast = before.same.length + before.bundle.length > 0
  const isPast = task.school_year > 0 && task.school_year < thisYear
  /** 지난 업무를 볼 때 — 이미 올해 것이 있으면 새로 만들지 않고 그리로 */
  const nowTask = useMemo(
    () => (isPast ? tasks.find((t) => t.id !== id && (t.school_year || thisYear) >= thisYear && pastOf(t, tasks, pins, thisYear).same.some((x) => x.id === id)) : undefined),
    [isPast, tasks, pins, id, thisYear]
  )
  const docs = useMemo(() => {
    const out = files.filter((f) => f.kind === 'doc' && f.ref_id).map((f) => ({ id: f.ref_id, name: f.name }))
    return doc ? [{ id: doc.id, name: doc.filename }, ...out.filter((d) => d.id !== doc.id)] : out
  }, [files, doc])
  const finished = task.is_completed === 1

  const addSteps = async (list: StepInput[], from: string): Promise<void> => {
    if (steps.length) {
      const ok = await ask({ title: `지금 단계 뒤에 ${list.length}단계를 더할까요?`, body: `${from} — 지금 있는 단계는 그대로 둡니다.`, okText: '더하기' })
      if (!ok) return
    }
    setSteps(await window.api.steps.add(id, list))
    setTab('단계')
    toast(`${list.length}단계를 넣었습니다. 우리 학교에 맞게 고쳐 쓰세요.`, 'ok')
  }

  const setDone = async (v: number): Promise<void> => {
    await window.api.tasks.update(id, { is_completed: v })
    await onChanged()
    toast(v ? '업무를 완료했습니다.' : '다시 하는 중으로 바꿨습니다.', 'ok')
  }

  const remove = async (): Promise<void> => {
    const ok = await ask({
      title: `'${task.title}' 업무를 지울까요?`,
      body: '단계 · 흐름도 · 내 요령이 함께 지워집니다. 보관한 공문 원문과 붙인 파일은 그대로 있습니다.',
      okText: '지우기',
      danger: true
    })
    if (!ok) return
    notes.drop()
    await window.api.tasks.remove(id)
    onBack()
    toast(`'${task.title}' 을(를) 지웠습니다.`)
  }

  const openFile = async (fileId: number): Promise<void> => {
    const r = await window.api.work.openFile(fileId)
    if (!r.ok) toast(r.message, 'err')
  }
  /** 보관한 글 옆에 — 올린 파일 자체를 여는 단추 */
  const fileOf = (name: string): JSX.Element | null => {
    const f = files.find((x) => x.kind === 'file' && x.name === name)
    return f ? (
      <button className="link small" onClick={() => void openFile(f.id)}>
        파일 열기
      </button>
    ) : null
  }

  const showDoc = async (docId: number): Promise<void> => {
    if (openDoc?.id === docId) return setOpenDoc(null)
    const d = await window.api.docs.get(docId)
    if (d) setOpenDoc(d)
    else toast('보관함에서 지운 공문이라 원문을 볼 수 없습니다.', 'err')
  }

  const startGianmun = async (): Promise<void> => {
    if (gianmun) return setGianmun(null)
    await openGianmun()
  }

  const openGianmun = async (step?: TaskStep): Promise<void> => {
    if (docs.length) {
      setGianmun({ ...docs[0], step })
      top.current?.scrollIntoView({ block: 'start' })
      return
    }
    toast('근거로 삼을 공문을 먼저 골라 주세요.')
    setWantGianmun({ step })
    setPicking({ docs: await window.api.docs.list(), q: '' })
  }

  /** 단계의 [문서 만들기] — 제목 · 원본 공문을 채워 연다. 저장한 파일은 이 업무의 자료로 붙는다 */
  const makeDoc = (step: TaskStep, how: '문서' | '기안문'): void => {
    if (how === '기안문') return void openGianmun(step)
    requestStepDoc({
      taskId: id,
      taskTitle: task.title,
      stepId: step.id,
      stepTitle: step.title,
      title: docTitleOf(task.title, step),
      content: docNoteOf(task.title, step),
      docId: docs[0]?.id ?? 0
    })
    onGo('위원회')
  }

  const askHelper = (): void => {
    const lines = [`'${task.title}' 업무를 하고 있습니다.`]
    if (steps.length) lines.push(`정해 둔 단계:\n${steps.map((s, i) => `${i + 1}. ${s.title}${s.done ? ' (마침)' : s.due_date ? ` (${s.due_date})` : ''}`).join('\n')}`)
    lines.push(steps.length ? '다음에 무엇을 해야 하고, 빠뜨린 것은 없는지 알려 주세요.' : '무엇을 어떤 순서로 하면 되는지 단계로 알려 주세요.')
    queueChat(lines.join('\n\n'))
    onGo('도우미')
  }

  const copyToNow = async (from: Task): Promise<void> => {
    const made = await window.api.tasks.copy(from.id, thisYear)
    await onChanged()
    if (made) onOpen(made)
    toast(`${schoolYearLabel(thisYear)} 업무를 만들었습니다. 단계의 지난 날짜는 참고로만 보입니다.`, 'ok')
  }

  const rendered = renderSteps(steps)
  const picks = picking ? picking.docs.filter((d) => !picking.q.trim() || d.filename.toLowerCase().includes(picking.q.trim().toLowerCase())) : []

  return (
    <div className="task-view" ref={top}>
      <button className="link task-back" onClick={onBack}>
        ‹ {backLabel}
      </button>

      <div className="card task-head">
        <div className="task-path">
          <button className="link" title="이 묶음의 업무 · 공문 · 흐름도를 봅니다" onClick={() => onBundle(bundle)}>
            {bundle}
          </button>{' '}
          <span className="muted">›</span>
        </div>
        <div className="task-title-row">
          <h2 className={finished ? 'check-done' : ''}>{task.title}</h2>
          {finished ? (
            <span className="badge badge-accent">완료</span>
          ) : (
            next && (
              <span className={`badge ${ddayTone(next.due_date)}`} title={`${next.title} — ${next.due_date}`}>
                {dday(next.due_date)}
              </span>
            )
          )}
        </div>
        <div className="row small muted task-facts">
          <span>{task.task_date_display || '수시'}</span>
          {task.school_year > 0 && <span>· {schoolYearLabel(task.school_year)}</span>}
          {steps.length > 0 && (
            <span>
              · {finished && !done ? `단계 ${steps.length}` : `단계 ${done}/${steps.length} 완료`}
            </span>
          )}
          {next && !finished && (
            <span>
              · 다음 {shortDate(next.due_date)} {next.title}
            </span>
          )}
          {meta?.was_done === 1 && <span>· 전임자가 마친 업무</span>}
        </div>
        {steps.length > 0 && !finished && (
          <div className="task-bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="단계 완료">
            <div style={{ width: `${(done / steps.length) * 100}%` }} />
          </div>
        )}
        <div className="row task-acts">
          {isPast && (
            <button className="btn btn-primary" onClick={() => (nowTask ? onOpen(nowTask.id) : void copyToNow(task))}>
              {nowTask ? '올해 업무 보기' : '올해 업무로 만들기'}
            </button>
          )}
          {hasPast && (
            <button className="btn" aria-expanded={past} onClick={() => setPast((v) => !v)}>
              {past ? '작년 것 닫기' : '작년 것 보기'}
            </button>
          )}
          <button className="btn" onClick={askHelper}>
            도우미에게 묻기
          </button>
          <button className="btn" aria-expanded={!!gianmun} onClick={() => void startGianmun()}>
            {gianmun ? '기안문 닫기' : '기안문 쓰기'}
          </button>
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={() => void setDone(finished ? 0 : 1)}>
            {finished ? '완료 취소' : '업무 완료'}
          </button>
          <button className="btn btn-ghost" onClick={() => setEditing((v) => !v)}>
            제목 · 시기 고치기
          </button>
          <button className="btn btn-ghost" onClick={() => void remove()}>
            지우기
          </button>
        </div>
        {editing && (
          <div className="task-edit">
            <TaskForm
              task={task}
              head
              onCancel={() => setEditing(false)}
              saveLabel="저장"
              onSave={async (v) => {
                await window.api.tasks.update(id, { title: v.title, task_date_display: v.task_date_display, task_date_raw: v.task_date_raw })
                await onChanged()
                setEditing(false)
              }}
            />
          </div>
        )}
      </div>

      {gianmun && (
        <GianmunCard
          key={`${gianmun.id}-${gianmun.step?.id ?? 0}`}
          docId={gianmun.id}
          docName={gianmun.name}
          start={gianmun.step && { title: docTitleOf(task.title, gianmun.step), kind: guessGianmunKind(gianmun.step.title), extra: docNoteOf(task.title, gianmun.step) }}
          task={{ id, title: task.title, stepId: gianmun.step?.id, stepTitle: gianmun.step?.title }}
          onClose={() => setGianmun(null)}
          onSaved={(p) => void window.api.work.addMade(id, p, gianmun.step?.id).then(setFiles)}
        />
      )}

      {past && hasPast && (
        <div className="card">
          <div className="card-title">
            <span>작년 것</span>
            <span className="muted small">{before.same.length ? '해마다 되풀이되는 같은 업무' : '같은 묶음의 지난 업무'}</span>
          </div>
          {(before.same.length ? before.same : before.bundle).slice(0, 8).map((t) => (
            <PastTask key={t.id} task={t} onOpen={() => onOpen(t.id)} onTake={(l) => void addSteps(l, `${schoolYearLabel(t.school_year)} '${t.title}'`)} />
          ))}
        </div>
      )}

      {meta?.changed && (
        <div className="note note-warn">
          예전 버전의 오르빗에서 이 업무의 절차를 고쳐 단계가 바뀌었습니다.{' '}
          <button className="link" onClick={() => void window.api.work.undo(id, false).then(load)}>
            바뀌기 전 단계로 되돌리기
          </button>{' '}
          ·{' '}
          <button className="link" onClick={() => void window.api.work.undo(id, true).then(load)}>
            지금 단계 그대로 쓰기
          </button>
        </div>
      )}

      {task.repeat && <RepeatCard taskId={id} repeat={task.repeat} onSaved={onChanged} />}

      <div className="card">
        <div className="tabs" role="tablist">
          {(['단계', '흐름도'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>

        {tab === '단계' ? (
          <>
            {steps.length > 0 && done === steps.length && !finished && (
              <div className="note note-ok task-alldone">
                모든 단계를 마쳤습니다.{' '}
                <button className="btn btn-sm btn-primary" onClick={() => void setDone(1)}>
                  업무 완료로
                </button>
              </div>
            )}
            <StepChecklist taskId={id} steps={steps} onSteps={setSteps} onMakeDoc={makeDoc} />

            {meta && steps.length === 0 && (
              <div className="step-start">
                <b>처음에 채울 단계 고르기</b>
                <p className="small muted">넣은 뒤 우리 학교에 맞게 고치면 됩니다.</p>
                <div className="step-starts">
                  {before.same.slice(0, 1).map((t) => (
                    <button key={t.id} className="step-tpl past" onClick={() => void window.api.steps.list(t.id).then((s) => (s.length ? addSteps(carrySteps(s), '작년 단계') : toast('작년 업무에도 단계가 없습니다.')))}>
                      <b>작년 단계 가져오기</b>
                      <span>
                        {t.school_year ? `${schoolYearLabel(t.school_year)} · ` : ''}
                        {t.title}
                      </span>
                    </button>
                  ))}
                  {STEP_TEMPLATES.map((t) => (
                    <button key={t.id} className="step-tpl" title={t.steps.map((s) => s.title).join(' → ')} onClick={() => void addSteps(t.steps.map((s) => ({ ...s, origin: '틀' })), t.label)}>
                      <b>{t.label}</b>
                      <span>{t.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {meta?.orig.trim() && meta.orig.trim() !== rendered && (
              <details className="small">
                <summary>처음 적혀 있던 절차 글 보기</summary>
                <div className="scroll-box" style={{ whiteSpace: 'pre-wrap' }}>
                  {meta.orig}
                </div>
              </details>
            )}
          </>
        ) : (
          <TaskFlow taskId={id} title={task.title} bundle={bundle} steps={steps} repeat={task.repeat} onOpenBundle={() => onBundle(bundle)} />
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>자료</span>
          <span className="spacer" />
          {docs.length > 0 && (
            <button className="btn btn-sm btn-primary" title="공문 본문과 첨부를 원래 모양으로 보고, 묻거나 기안문 · 첨부 문서를 씁니다" onClick={() => openBundle({ docId: docs[0].id, task: { id, title: task.title } })}>
              원본 · 첨부 보기
            </button>
          )}
          <button className="btn btn-sm" onClick={() => void (async () => (setWantGianmun(null), setPicking(picking ? null : { docs: await window.api.docs.list(), q: '' })))()}>
            보관한 공문 붙이기
          </button>
          <button className="btn btn-sm" onClick={() => void window.api.work.pickFile(id).then(setFiles)}>
            파일 붙이기
          </button>
        </div>
        {picking && (
          <div className="task-pick">
            <input type="text" autoFocus value={picking.q} placeholder="공문 이름으로 찾기" aria-label="공문 이름으로 찾기" onChange={(e) => setPicking({ ...picking, q: e.target.value })} />
            <div className="topic-pick-list">
              {picks.slice(0, 60).map((d) => (
                <button
                  key={d.id}
                  className="topic-pick"
                  onClick={() => {
                    setPicking(null)
                    void window.api.work.addDoc(id, d.id, d.filename).then(setFiles)
                    if (wantGianmun) {
                      setGianmun({ id: d.id, name: d.filename, step: wantGianmun.step })
                      setWantGianmun(null)
                      top.current?.scrollIntoView({ block: 'start' })
                    }
                  }}
                >
                  <span className="topic-pick-title">{d.filename}</span>
                  {d.doc_date && <span className="badge">{d.doc_date}</span>}
                </button>
              ))}
              {!picks.length && <div className="empty small">{picking.docs.length ? '찾는 공문이 없습니다.' : '보관한 공문이 없습니다. [문서로 업무 만들기] 에서 올리면 여기 나옵니다.'}</div>}
            </div>
          </div>
        )}
        {!doc && !files.length && !task.filename && <p className="muted small" style={{ margin: 0 }}>붙인 자료가 없습니다. 받은 공문, 작년 파일, 만든 문서를 여기 모아 두세요.</p>}
        <ul className="task-files">
          {doc && (
            <li>
              <span className="badge badge-accent">{task.task_type === '기안문/계획서' ? '원본 기안문' : '원본 공문'}</span>
              <button className="link" onClick={() => void showDoc(doc.id)}>
                {doc.filename}
              </button>
              {doc.doc_date && <span className="muted small">{doc.doc_date}</span>}
              {fileOf(doc.filename)}
            </li>
          )}
          {!doc && task.filename && (
            <li>
              <span className="badge">출처</span>
              <span>{task.filename}</span>
              <span className="muted small">원문은 보관되어 있지 않습니다</span>
            </li>
          )}
          {files
            .filter((f) => !(f.kind === 'doc' && f.ref_id === doc?.id))
            // 같은 문서의 글과 파일이 둘 다 있으면 한 줄로
            .filter((f) => f.kind !== 'file' || (f.name !== doc?.filename && !files.some((x) => x.kind === 'doc' && x.ref_id && x.name === f.name)))
            .map((f) => (
              <li key={f.id}>
                <span className="badge">{KIND[f.kind] ?? '파일'}</span>
                <button
                  className="link"
                  onClick={() =>
                    f.kind === 'doc'
                      ? void showDoc(f.ref_id)
                      : void openFile(f.id)
                  }
                >
                  {f.name}
                </button>
                {f.step_id > 0 && steps.some((s) => s.id === f.step_id) && <span className="muted small">{steps.find((s) => s.id === f.step_id)?.title}</span>}
                {f.kind === 'doc' && fileOf(f.name)}
                <button className="icon-btn" aria-label={`${f.name} 떼기`} title="이 업무에서 떼어 냅니다. 원본은 그대로 있습니다" onClick={() => void window.api.work.removeFile(f.id).then(load)}>
                  ×
                </button>
              </li>
            ))}
        </ul>
        {openDoc && (
          <div className="scroll-box" style={{ whiteSpace: 'pre-wrap' }}>
            {openDoc.content}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>내 요령</span>
          <span className="muted small">{notes.state === 'saved' ? '적는 대로 저장됩니다. 다음 담당자에게 넘어갑니다.' : SAVE_LABEL[notes.state]}</span>
        </div>
        <textarea
          className="task-points"
          aria-label="내 요령"
          value={points}
          placeholder="예: 담당 장학사 연락처, 매년 반복되는 실수, 결재 라인"
          onChange={(e) => {
            setPoints(e.target.value)
            notes.change(`${id}:points`, e.target.value)
          }}
          onBlur={() => void notes.flush().then(onChanged)}
        />
        <details open={!!body.trim() && body.length < 400}>
          <summary>상세 본문{body.trim() ? '' : ' (비어 있음)'}</summary>
          <textarea
            className="task-body"
            aria-label="상세 본문"
            value={body}
            placeholder="공문에서 뽑은 내용이나 자세한 설명"
            onChange={(e) => {
              setBody(e.target.value)
              notes.change(`${id}:body`, e.target.value)
            }}
            onBlur={() => void notes.flush().then(onChanged)}
          />
        </details>
        <p className="small muted" style={{ marginBottom: 0 }}>
          구분: {task.task_type === '개별 공문' ? '받은 공문' : task.task_type || '직접 등록'}
          {task.task_date_raw && ` · 문서상 시기: ${task.task_date_raw}`}
        </p>
      </div>
    </div>
  )
}

/** 지난 업무 한 건 — 단계 · 요령을 펼쳐 보고 단계를 가져온다 */
function PastTask({ task, onOpen, onTake }: { task: Task; onOpen: () => void; onTake: (l: StepInput[]) => void }): JSX.Element {
  const [steps, setSteps] = useState<TaskStep[] | null>(null)
  useEffect(() => {
    let live = true
    void window.api.steps.list(task.id).then((s) => live && setSteps(s))
    return () => {
      live = false
    }
  }, [task.id])
  return (
    <div className="past-task">
      <div className="row">
        <button className="link" onClick={onOpen}>
          {task.title}
        </button>
        <span className="muted small">
          {task.school_year ? schoolYearLabel(task.school_year) : ''} {task.task_date_display}
        </span>
        <span className="spacer" />
        {!!steps?.length && (
          <button className="btn btn-sm" onClick={() => onTake(carrySteps(steps))}>
            <Icon name="plus" size={12} /> 이 단계들 가져오기
          </button>
        )}
      </div>
      {steps && (steps.length ? <ol className="small">{steps.map((s) => <li key={s.id}>{s.title}{s.due_date || s.ref_date ? <span className="muted"> · {shortDate(s.due_date || s.ref_date)}</span> : null}</li>)}</ol> : <p className="small muted">적어 둔 단계가 없습니다.</p>)}
      {task.key_points.trim() && <div className="small past-points">{task.key_points}</div>}
    </div>
  )
}
