import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PageId } from '../App'
import RoadmapInfographic from '../components/RoadmapInfographic'
import WorkEmpty from '../components/WorkEmpty'
import { useEventsChanged } from '../lib/events'
import { schoolYearLabel } from '../../shared/types'
import { requestYearImport } from '../lib/learnNav'
import { requestRef, requestRoadmap } from '../lib/roadmapNav'
import { loadTopicData, type TopicData } from '../lib/topicStore'

/** 한 해 흐름 — 3월부터 이듬해 2월까지. 3.9.9 에서 업무 화면의 보기 하나를 내 업무 탭의 칸으로 뺐다 */
export default function YearFlow({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const [data, setData] = useState<TopicData | null>(null)
  /** 여러 학년도가 섞여 있을 때 — 0 이면 모두 */
  const [year, setYear] = useState(0)
  const years = useMemo(() => [...new Set((data?.tasks ?? []).map((t) => t.school_year).filter(Boolean))].sort((a, b) => b - a), [data])
  const tasks = useMemo(() => (data?.tasks ?? []).filter((t) => !year || t.school_year === year), [data, year])
  const load = useCallback(async (): Promise<void> => setData(await loadTopicData()), [])
  useEffect(() => void load(), [load])
  useEventsChanged(load)

  return (
    <>
      <div className="page-head page-head-row">
        <div>
          <h1>한 해 흐름</h1>
          <p>3월부터 이듬해 2월까지, 달마다 어떤 업무가 있는지 한눈에 봅니다.</p>
        </div>
        <div className="row">
          {years.length > 1 && (
            <select value={year} aria-label="학년도 고르기" onChange={(e) => setYear(Number(e.target.value))}>
              <option value={0}>모든 학년도</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {schoolYearLabel(y)}
                </option>
              ))}
            </select>
          )}
          <button
            className="btn"
            onClick={() => {
              requestYearImport()
              onGo('학습')
            }}
          >
            전임자 공문 넣기
          </button>
        </div>
      </div>
      {!data ? (
        <div className="muted">불러오는 중…</div>
      ) : data.tasks.length ? (
        <RoadmapInfographic
          tasks={tasks}
          renames={data.renames}
          pins={data.pins}
          onPickTask={(id) => {
            requestRoadmap({ ids: [id], from: '한해흐름' })
            onGo('로드맵')
          }}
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
