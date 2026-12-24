import { useCallback, useEffect, useState } from 'react'
import type { PageId } from '../App'
import RoadmapInfographic from '../components/RoadmapInfographic'
import WorkEmpty from '../components/WorkEmpty'
import { useEventsChanged } from '../lib/events'
import { requestRef } from '../lib/roadmapNav'
import { loadTopicData, type TopicData } from '../lib/topicStore'

/** 한 해 흐름 — 3월부터 이듬해 2월까지. 3.9.9 에서 업무 화면의 보기 하나를 내 업무 탭의 칸으로 뺐다 */
export default function YearFlow({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const [data, setData] = useState<TopicData | null>(null)
  const load = useCallback(async (): Promise<void> => setData(await loadTopicData()), [])
  useEffect(() => void load(), [load])
  useEventsChanged(load)

  return (
    <>
      <div className="page-head">
        <h1>한 해 흐름</h1>
        <p>3월부터 이듬해 2월까지, 달마다 어떤 업무가 있는지 한눈에 봅니다.</p>
      </div>
      {!data ? (
        <div className="muted">불러오는 중…</div>
      ) : data.tasks.length ? (
        <RoadmapInfographic
          tasks={data.tasks}
          renames={data.renames}
          pins={data.pins}
          onPickTopic={(topic) => {
            requestRef({ view: '묶음 자료', topic })
            onGo('참고자료')
          }}
        />
      ) : (
        <WorkEmpty onGo={onGo} />
      )}
    </>
  )
}
