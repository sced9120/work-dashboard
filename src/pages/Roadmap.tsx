import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Task, TaskInput } from '../../shared/types'
import { schoolYearLabel } from '../../shared/types'
import type { StepCount } from '../../shared/work'
import { useEventsChanged } from '../lib/events'
import type { PageId } from '../App'
import FlowsView from '../components/FlowsView'
import Icon from '../components/Icon'
import type { IconName } from '../components/Icon'
import RoadmapInfographic from '../components/RoadmapInfographic'
import { dday, ddayTone } from '../components/StepChecklist'
import TaskForm from '../components/TaskForm'
import TaskView from '../components/TaskView'
import TopicView from '../components/TopicView'
import { requestUpload } from '../lib/learnNav'
import { requestRoadmap, takeRoadmap, type RoadmapView } from '../lib/roadmapNav'
import { useToast } from '../lib/toast'
import { groupByTopic } from '../lib/topics'
import { loadTopicData, type TopicData } from '../lib/topicStore'
import { monthLabel, monthOf, schoolOrder, sortTasks } from '../lib/util'

interface Props {
  onGo: (p: PageId) => void
}

/** 목록에서 검색한 것을 한 묶음에 넣으러 [묶음 자료] 로 넘길 때 들고 가는 것 */
export interface GroupSeed {
  name: string
  ids: number[]
}

const VIEWS: { id: RoadmapView; icon: IconName; hint: string }[] = [
  { id: '업무', icon: 'guide', hint: '업무 묶음마다 할 일 — 눌러서 단계 · 자료 · 요령을 봅니다' },
  { id: '한 해 흐름', icon: 'bars', hint: '3월부터 이듬해 2월까지 한눈에' },
  { id: '묶음 자료', icon: 'inbox', hint: '묶음마다 모인 공문 · 업무 — 이름 바꾸기 · 옮기기' },
  { id: '흐름도', icon: 'flow', hint: '그려 둔 흐름도 모아 보기' }
]

/** 업무 — 묶음별 업무 목록이 첫 화면. 업무를 누르면 업무 화면(TaskView)이 그 자리에 열린다 */
export default function Roadmap({ onGo }: Props): JSX.Element {
  const toast = useToast()
  const [data, setData] = useState<TopicData>({ tasks: [], renames: {}, pins: {}, orphans: [] })
  const [counts, setCounts] = useState<Map<number, StepCount>>(new Map())
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<RoadmapView>('업무')
  const [topic, setTopic] = useState<string | null>(null)
  /** 방금 등록해 넘어온 업무 */
  const [fresh, setFresh] = useState<number[]>([])
  /** 목록에서 방금 등록한 것만 보기 */
  const [freshOnly, setFreshOnly] = useState(false)
  const [seed, setSeed] = useState<GroupSeed | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [month, setMonth] = useState<number | 'all'>('all')
  const [year, setYear] = useState<number | 'all'>('all')
  /** 완료한 업무도 보기 — 처음엔 숨긴다 */
  const [showDone, setShowDone] = useState(false)
  /** 접어 둔 묶음 */
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const [trouble, setTrouble] = useState('')
  const { tasks, renames, pins, orphans } = data

  const load = useCallback(async (): Promise<void> => {
    const [d, c] = await Promise.all([loadTopicData(), window.api.steps.counts()])
    setData(d)
    setCounts(new Map(c.map((x) => [x.task_id, x])))
    setLoaded(true)
  }, [])

  useEffect(() => {
    let alive = true
    const take = async (): Promise<void> => {
      await load()
      const ask = alive ? takeRoadmap() : null
      if (!ask) return
      setNote(ask.note ?? '')
      setOpenId(null)
      if (ask.view) setView(ask.view)
      if (!ask.ids?.length) return
      setView('업무')
      if (ask.ids.length === 1) return setOpenId(ask.ids[0])
      setFresh(ask.ids)
      setFreshOnly(true)
      setQuery('')
      setMonth('all')
      setYear('all')
    }
    void take()
    void window.api.work.problem().then((p) => alive && setTrouble(p))
    const on = (): void => void take()
    window.addEventListener('wd:roadmap', on)
    return () => {
      alive = false
      window.removeEventListener('wd:roadmap', on)
    }
  }, [load])

  // 도우미 창에서 업무 · 단계를 넣는 등 다른 곳에서 바뀌면 다시 읽는다
  useEventsChanged(load)

  const opened = tasks.find((t) => t.id === openId) ?? null

  const back = useCallback((): void => setOpenId(null), [])
  // 업무를 닫거나 옮겨 갈 때마다 다시 읽는다 — 앞 화면이 미뤄 둔 저장을 마친 뒤(화면이 사라진 다음)라야 옛 글이 돌아오지 않는다
  useEffect(() => void load(), [openId, load])

  // Alt+← · 마우스 뒤로 단추 — 업무를 펼쳐 보는 중이면 목록으로 (App.tsx goUp)
  const openRef = useRef(false)
  openRef.current = !!opened
  useEffect(() => {
    const on = (e: Event): void => {
      if (!openRef.current) return
      e.preventDefault()
      back()
    }
    window.addEventListener('wd:back', on)
    return () => window.removeEventListener('wd:back', on)
  }, [back])

  const months = useMemo(() => [...new Set(tasks.map((t) => monthOf(t.task_date_display)))].sort((a, b) => schoolOrder(a) - schoolOrder(b)), [tasks])
  const years = useMemo(() => [...new Set(tasks.map((t) => t.school_year || 0))].sort((a, b) => b - a), [tasks])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tasks.filter((t) => {
      if (freshOnly) return fresh.includes(t.id)
      if (!showDone && t.is_completed === 1) return false
      if (month !== 'all' && monthOf(t.task_date_display) !== month) return false
      if (year !== 'all' && (t.school_year || 0) !== year) return false
      return !q || `${t.title} ${pins[String(t.id)] ?? ''} ${t.draft_full} ${t.key_points} ${t.workflow}`.toLowerCase().includes(q)
    })
  }, [tasks, pins, query, month, year, showDone, fresh, freshOnly])

  const topics = useMemo(() => groupByTopic(tasks, renames, pins), [tasks, renames, pins])
  const shown = useMemo(() => {
    const on = new Set(visible.map((t) => t.id))
    return topics.map((t) => ({ name: t.name, tasks: sortTasks(t.tasks.filter((x) => on.has(x.id))), all: t.tasks })).filter((g) => g.tasks.length)
  }, [topics, visible])
  const doneCount = tasks.filter((t) => t.is_completed === 1).length

  const upload = (): void => {
    requestUpload()
    onGo('학습')
  }

  const openBundle = (name: string): void => {
    setTopic(name)
    setOpenId(null)
    setView('묶음 자료')
  }

  const add = async (value: TaskInput): Promise<void> => {
    const id = await window.api.tasks.add(value)
    setAdding(false)
    await load()
    setOpenId(id)
    toast('업무를 등록했습니다.', 'ok')
  }

  const toggle = async (t: Task): Promise<void> => {
    await window.api.tasks.update(t.id, { is_completed: t.is_completed === 1 ? 0 : 1 })
    await load()
  }

  const toggleGroup = (name: string): void =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (!next.delete(name)) next.add(name)
      return next
    })

  if (opened) {
    return (
      <TaskView
        key={opened.id}
        task={opened}
        tasks={tasks}
        pins={pins}
        backLabel={view === '업무' ? '업무 목록' : view}
        onBack={back}
        onOpen={setOpenId}
        onBundle={openBundle}
        onChanged={load}
        onGo={onGo}
      />
    )
  }

  return (
    <>
      <div className="page-head page-head-row">
        <div>
          <h1>내 업무</h1>
          <p>공문 하나가 업무 하나입니다. 업무를 누르면 할 일을 단계로 적고, 자료와 요령을 함께 모아 둘 수 있습니다.</p>
        </div>
        <button className="btn btn-primary up-doc" title="공문이나 기안문 파일을 골라 업무로 만듭니다" onClick={upload}>
          <Icon name="inbox" size={15} />
          공문 · 기안문 올리기
        </button>
      </div>

      {note && (
        <div className="note note-info moved-note" role="status">
          <span>{note}</span>
          <button className="btn btn-sm btn-ghost" onClick={() => setNote('')}>
            알겠습니다
          </button>
        </div>
      )}
      {trouble && (
        <div className="note note-warn" style={{ marginBottom: 12 }}>
          업무를 새 단계 구조로 옮기지 못해 예전 자료 그대로 열었습니다. 자료는 바뀌지 않았고, 다음에 켤 때 다시 해 봅니다. 계속 이 글이 보이면 의견 보내기로 알려 주세요. ({trouble})
        </div>
      )}

      <div className="viewswitch">
        {VIEWS.map((v) => (
          <button key={v.id} className={`viewswitch-btn ${view === v.id ? 'active' : ''}`} aria-pressed={view === v.id} onClick={() => setView(v.id)} title={v.hint}>
            <span className="viewswitch-icon">
              <Icon name={v.icon} size={16} />
            </span>
            {v.id}
          </button>
        ))}
      </div>

      {loaded && tasks.length === 0 && view !== '흐름도' && (
        <div className="empty">
          아직 업무가 없습니다. 공문을 올려 업무로 만들거나, 직접 적어 시작하세요.
          <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
            <button className="btn btn-sm btn-primary" onClick={upload}>
              공문 · 기안문 올리기
            </button>
            {view === '업무' && !adding && (
              <button className="btn btn-sm" onClick={() => setAdding(true)}>
                업무 직접 적기
              </button>
            )}
          </div>
        </div>
      )}

      {view === '업무' && (tasks.length > 0 || adding) && (
        <>
          <div className="card work-tools">
            <div className="row">
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="업무 찾기 (제목 · 묶음 · 단계 · 요령)" aria-label="업무 찾기" className="work-search" />
              <select value={month} aria-label="달 고르기" onChange={(e) => setMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
                <option value="all">모든 달</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
              {years.length > 1 && (
                <select value={year} aria-label="학년도 고르기" onChange={(e) => setYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
                  <option value="all">모든 학년도</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y ? schoolYearLabel(y) : '학년도 없음'}
                    </option>
                  ))}
                </select>
              )}
              <label className="row work-done">
                <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
                <span className="small">완료한 업무도 보기{doneCount ? ` (${doneCount})` : ''}</span>
              </label>
              <button className="btn" onClick={() => setAdding((v) => !v)}>
                {adding ? '닫기' : '＋ 업무 직접 추가'}
              </button>
            </div>
            {adding && (
              <div className="work-add">
                <TaskForm onSave={add} onCancel={() => setAdding(false)} saveLabel="등록" bundles={topics.map((t) => t.name)} />
              </div>
            )}
            {freshOnly && (
              <div className="row" style={{ marginTop: 10 }}>
                <span className="small">
                  방금 등록한 업무 <b>{visible.length}건</b>만 보고 있습니다. 업무를 눌러 단계와 날짜를 확인하세요.
                </span>
                <button className="btn btn-sm" onClick={() => setFreshOnly(false)}>
                  모든 업무 보기
                </button>
              </div>
            )}
            {query.trim() && !freshOnly && visible.length > 0 && (
              <div className="row" style={{ marginTop: 10 }}>
                <span className="muted small">
                  '{query.trim()}' 로 찾은 업무 <b>{visible.length}건</b>
                </span>
                <button
                  className="btn btn-sm"
                  title="찾은 업무를 한 묶음에 넣습니다. 이름은 다음 화면에서 고칠 수 있습니다"
                  onClick={() => {
                    setSeed({ name: query.trim(), ids: visible.map((t) => t.id) })
                    setView('묶음 자료')
                  }}
                >
                  이 {visible.length}건을 한 묶음에 넣기
                </button>
              </div>
            )}
          </div>

          {!shown.length && tasks.length > 0 && (
            <div className="empty">{!showDone && doneCount && !query.trim() && month === 'all' && year === 'all' ? '남은 업무가 없습니다. 모두 마쳤습니다.' : '조건에 맞는 업무가 없습니다.'}</div>
          )}
          {shown.map((g) => {
            const open = !closed.has(g.name) || !!query.trim() || freshOnly
            const finished = g.all.filter((t) => t.is_completed === 1).length
            return (
              <section className="work-group" key={g.name}>
                <div className="work-group-head">
                  <button className="work-group-name" aria-expanded={open} onClick={() => toggleGroup(g.name)}>
                    <span className="caret">{open ? '▼' : '▶'}</span>
                    {g.name}
                    <span className="muted small">
                      업무 {g.all.length}
                      {finished > 0 && ` · 완료 ${finished}`}
                    </span>
                  </button>
                  <button className="link small" onClick={() => openBundle(g.name)}>
                    공문 · 흐름도 보기
                  </button>
                </div>
                {open && (
                  <ul className="work-list">
                    {g.tasks.map((t) => {
                      const c = counts.get(t.id)
                      return (
                        <li key={t.id} className="work-row">
                          <input type="checkbox" checked={t.is_completed === 1} aria-label={`${t.title} 완료`} onChange={() => void toggle(t)} />
                          <button className="work-open" onClick={() => setOpenId(t.id)}>
                            <span className="work-when">{t.task_date_display || '수시'}</span>
                            <span className={`work-title ${t.is_completed === 1 ? 'check-done' : ''}`}>
                              {t.title}
                              {c?.next_title && t.is_completed !== 1 && <span className="work-next">다음: {c.next_title}</span>}
                            </span>
                            {fresh.includes(t.id) && <span className="badge badge-accent">새</span>}
                            {years.length > 1 && t.school_year > 0 && <span className="badge">{schoolYearLabel(t.school_year)}</span>}
                            {c?.next_due && t.is_completed !== 1 && <span className={`badge ${ddayTone(c.next_due)}`}>{dday(c.next_due)}</span>}
                            {c ? (
                              <span className="work-n">
                                {t.is_completed === 1 && !c.done ? `${c.total}단계` : `${c.done}/${c.total}`}
                              </span>
                            ) : (
                              <span className="work-n muted">단계 없음</span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )
          })}
        </>
      )}

      {view === '한 해 흐름' && tasks.length > 0 && <RoadmapInfographic tasks={tasks} renames={renames} pins={pins} onPickTopic={openBundle} />}

      {view === '묶음 자료' && tasks.length > 0 && (
        <TopicView
          tasks={tasks}
          initial={topic}
          renames={renames}
          pins={pins}
          orphans={orphans}
          fresh={fresh}
          seed={seed}
          onSeedUsed={() => setSeed(null)}
          onChanged={load}
          onOpenTask={(t) => {
            setTopic(pins[String(t.id)] ?? null)
            setOpenId(t.id)
          }}
        />
      )}

      {view === '흐름도' && <FlowsView onGo={onGo} onOpenBundles={() => requestRoadmap({ view: '묶음 자료' })} />}
    </>
  )
}
