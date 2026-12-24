import { useCallback, useEffect, useState } from 'react'
import type { PageId } from '../App'
import FlowsView from '../components/FlowsView'
import Icon from '../components/Icon'
import type { IconName } from '../components/Icon'
import StoredDocs from '../components/StoredDocs'
import TopicView from '../components/TopicView'
import WorkEmpty from '../components/WorkEmpty'
import { useEventsChanged } from '../lib/events'
import { freshTasks, requestRoadmap, takeRef, type GroupSeed, type RefView } from '../lib/roadmapNav'
import { loadTopicData, type TopicData } from '../lib/topicStore'
import HelpDocs from './HelpDocs'

const VIEWS: { id: RefView; icon: IconName; hint: string }[] = [
  { id: '묶음 자료', icon: 'inbox', hint: '묶음마다 모인 공문 · 업무 · 흐름도 — 이름 바꾸기 · 옮기기' },
  { id: '보관한 공문', icon: 'file', hint: '보관한 공문 원문 모두 — 업무에 잇지 않은 것까지' },
  { id: '흐름도', icon: 'flow', hint: '그려 둔 흐름도 모아 보기' },
  { id: '도움자료', icon: 'compass', hint: '교육청 학교업무 도움자료 — 업무마다 자료 폴더' }
]

/** 마지막에 본 자리 — 업무를 열었다 돌아와도 그 자리로 (켜져 있는 동안) */
let last: { view: RefView | null; topic: string | null } = { view: null, topic: null }

/** 참고 자료 — 묶음 자료 · 보관한 공문 · 그려 둔 흐름도 · 교육청 도움자료를 한곳에 (3.9.9~) */
export default function References({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const [data, setData] = useState<TopicData | null>(null)
  const [view, setView] = useState<RefView | null>(last.view)
  const [topic, setTopic] = useState<string | null>(last.topic)
  const [seed, setSeed] = useState<GroupSeed | null>(null)

  const load = useCallback(async (): Promise<void> => setData(await loadTopicData()), [])
  const go = (v: RefView, t: string | null = null): void => {
    last = { view: v, topic: t }
    setView(v)
    setTopic(t)
  }

  useEffect(() => {
    const take = (): void => {
      const ask = takeRef()
      if (!ask) return
      go(ask.view, ask.topic ?? null)
      setSeed(ask.seed ?? null)
    }
    take()
    void load()
    window.addEventListener('wd:ref', take)
    return () => window.removeEventListener('wd:ref', take)
  }, [load])
  useEventsChanged(load)

  const openTask = (id: number): void => {
    requestRoadmap({ ids: [id], from: '참고자료' })
    onGo('로드맵')
  }
  // 처음 왔는데 업무가 없으면 바로 쓸 수 있는 도움자료부터
  const cur: RefView = view ?? (data && !data.tasks.length ? '도움자료' : '묶음 자료')

  return (
    <>
      <div className="page-head">
        <h1>참고 자료</h1>
        <p>업무마다 모인 공문과 흐름도, 교육청 도움자료를 찾아보는 곳입니다. 할 일은 [업무] 에서 봅니다.</p>
      </div>
      <div className="viewswitch">
        {VIEWS.map((v) => (
          <button key={v.id} className={`viewswitch-btn ${cur === v.id ? 'active' : ''}`} aria-pressed={cur === v.id} onClick={() => go(v.id)} title={v.hint}>
            <span className="viewswitch-icon">
              <Icon name={v.icon} size={16} />
            </span>
            {v.id}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="muted">불러오는 중…</div>
      ) : (
        <>
          {cur === '묶음 자료' &&
            (data.tasks.length ? (
              <TopicView
                tasks={data.tasks}
                initial={topic}
                renames={data.renames}
                pins={data.pins}
                orphans={data.orphans}
                fresh={freshTasks()}
                seed={seed}
                onSeedUsed={() => setSeed(null)}
                onChanged={load}
                onOpenTask={(t) => {
                  last = { view: cur, topic: data.pins[String(t.id)] ?? null }
                  openTask(t.id)
                }}
              />
            ) : (
              <WorkEmpty onGo={onGo} />
            ))}
          {cur === '보관한 공문' && <StoredDocs onGo={onGo} />}
          {cur === '흐름도' && <FlowsView onGo={onGo} onOpenBundles={() => go('묶음 자료')} onOpenTask={openTask} />}
          {cur === '도움자료' && <HelpDocs onGo={onGo} />}
        </>
      )}
    </>
  )
}
