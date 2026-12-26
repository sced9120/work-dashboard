import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Memo, Workflow } from '../../shared/types'
import type { PageId } from '../App'
import OrphanFlows from '../components/OrphanFlows'
import WorkflowEditor from '../components/WorkflowEditor'
import { useConfirm } from '../lib/confirm'
import { flowOf, memoName, requestMemo } from '../lib/memos'
import { groupByTopic } from '../lib/topics'
import { loadTopicData, wfKey, type TopicData } from '../lib/topicStore'
import { SAVE_LABEL, useWorkflowSave } from '../lib/useWorkflowSave'
import { parseWorkflow } from '../lib/workflow'

interface Props {
  onGo: (p: PageId) => void
  onOpenBundles: () => void
  onOpenTask: (id: number) => void
}

const WF_PREFIX = wfKey('')

interface Item {
  topic: string
  wf: Workflow
}

/**
 * 그려 둔 흐름도를 한자리에 모아 보는 화면.
 *
 * 전에는 묶음을 하나씩 고른 뒤에야 볼 수 있어서, 정작 인수인계
 * 받은 사람이 "무엇이 그려져 있는지" 를 알 길이 없었다.
 */
export default function FlowsView({ onGo, onOpenBundles, onOpenTask }: Props): JSX.Element {
  const ask = useConfirm()
  const [items, setItems] = useState<Item[]>([])
  const [data, setData] = useState<TopicData>({ tasks: [], renames: {}, pins: {}, orphans: [] })
  /** 자유 메모장의 자유 흐름도 (업무 묶음에 매이지 않은 것) */
  const [free, setFree] = useState<Memo[]>([])
  const [open, setOpen] = useState<string | null>(null)
  /** 펼쳤을 때의 그림 — [되돌리기] 가 돌아갈 자리 */
  const first = useRef<Workflow | null>(null)
  const [loading, setLoading] = useState(true)
  /** 업무 화면에서 손으로 고친 흐름도 */
  const [byTask, setByTask] = useState<{ id: number; title: string; n: number }[]>([])

  // 빈 그림은 값을 지워 둔다. 그래야 "아직 안 그림" 과 구분된다.
  const saver = useWorkflowSave((topic, wf) =>
    window.api.setting.set(WF_PREFIX + topic, wf.nodes.length ? JSON.stringify(wf) : '')
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [d, memos] = await Promise.all([loadTopicData(), window.api.memos.list()])
      const [rows, mine] = await Promise.all([window.api.setting.byPrefix(WF_PREFIX), window.api.setting.byPrefix('wft:')])
      setByTask(
        mine.flatMap((r) => {
          const t = d.tasks.find((x) => `wft:${x.id}` === r.key)
          const n = parseWorkflow(r.value).nodes.length
          return t && n ? [{ id: t.id, title: t.title, n }] : []
        })
      )
      setFree(memos.filter((m) => m.kind === 'flow'))
      const parsed: Item[] = []
      for (const r of rows) {
        const wf = parseWorkflow(r.value)
        if (wf.nodes.length) parsed.push({ topic: r.key.slice(WF_PREFIX.length), wf })
      }
      parsed.sort((a, b) => a.topic.localeCompare(b.topic, 'ko'))
      setItems(parsed)
      setData(d)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const current = items.find((i) => i.topic === open) ?? null

  /** [묶음 자료] 와 같은 이름표 · 넣어 둔 표로 묶는다. 그래야 이름을 바꾼 묶음의 업무도 찾는다. */
  const topics = useMemo(() => groupByTopic(data.tasks, data.renames, data.pins), [data])

  const change = (topic: string, wf: Workflow): void => {
    setItems((prev) => prev.map((i) => (i.topic === topic ? { ...i, wf } : i)))
    saver.change(topic, wf)
  }

  const revert = async (topic: string): Promise<void> => {
    const ok = await ask({
      title: '펼쳤을 때의 그림으로 되돌릴까요?',
      body: '그 뒤에 고친 것은 사라집니다.',
      okText: '되돌리기',
      danger: true
    })
    if (!ok || !first.current) return
    change(topic, first.current)
    await saver.flush()
  }

  return (
    <>
      <p className="hint" style={{ marginTop: 0 }}>
        묶음마다 그려 둔 흐름도를 한자리에서 봅니다. 업무 하나의 흐름도는 업무를 열어 [흐름도] 를 누르면 단계대로 저절로 그려집니다. 모두 인수인계 파일에
        함께 넘어갑니다.
      </p>

      {loading ? (
        <div className="empty">불러오는 중…</div>
      ) : items.length === 0 ? (
        <div className="empty">
          아직 그려 둔 흐름도가 없습니다.
          {data.tasks.length === 0 && (
            <div className="small muted" style={{ marginTop: 6 }}>
              먼저 공문을 올려 업무를 만들면, 그 업무의 절차로 그림을 그릴 수 있습니다.
            </div>
          )}
          <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
            {data.tasks.length > 0 && (
              <button className="btn btn-sm btn-primary" onClick={onOpenBundles}>
                [묶음 자료] 에서 그리러 가기
              </button>
            )}
            <button
              className={`btn btn-sm ${data.tasks.length ? '' : 'btn-primary'}`}
              onClick={() => onGo('학습')}
            >
              문서로 업무 만들기
            </button>
          </div>
        </div>
      ) : (
        <>
          <OrphanFlows
            orphans={data.orphans}
            topics={topics.map((t) => t.name)}
            before={saver.flush}
            onAttached={async () => {
              setOpen(null)
              await load()
            }}
          />
          <div className="wfcards">
            {items.map((i) => (
              <button
                key={i.topic}
                className={`wfcard ${open === i.topic ? 'on' : ''}`}
                onClick={() => {
                  void saver.flush()
                  first.current = i.wf
                  setOpen(open === i.topic ? null : i.topic)
                }}
              >
                <span className="wfcard-name">{i.topic}</span>
                <span className="wfcard-n">
                  상자 {i.wf.nodes.length} · 화살표 {i.wf.edges.length}
                </span>
              </button>
            ))}
          </div>

          {current && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="card-title">
                <span>{current.topic}</span>
                <span className="spacer" />
                <span className="muted small">
                  {saver.state === 'saved' && current.wf === first.current
                    ? '고치는 대로 저장됩니다'
                    : SAVE_LABEL[saver.state]}
                </span>
                <button
                  className="btn btn-sm"
                  title="펼쳤을 때의 그림으로 돌아갑니다"
                  onClick={() => void revert(current.topic)}
                  disabled={current.wf === first.current}
                >
                  되돌리기
                </button>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => void saver.flush()}
                  disabled={saver.state !== 'dirty'}
                >
                  저장
                </button>
              </div>

              <WorkflowEditor
                key={current.topic}
                topic={current.topic}
                value={current.wf}
                onChange={(next) => change(current.topic, next)}
                tasks={topics.find((t) => t.name === current.topic)?.tasks ?? []}
              />
            </div>
          )}
        </>
      )}

      {byTask.length > 0 && (
        <div className="card wf-free">
          <div className="card-title">
            <span>업무마다 고친 흐름도</span>
            <span className="muted small">누르면 그 업무가 열립니다</span>
          </div>
          <div className="wfcards">
            {byTask.map((t) => (
              <button key={t.id} className="wfcard" onClick={() => onOpenTask(t.id)}>
                <span className="wfcard-name">{t.title}</span>
                <span className="wfcard-n">상자 {t.n}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!loading && (
        <div className="card wf-free">
          <div className="card-title">
            <span>자유 흐름도</span>
            <span className="muted small">업무 묶음에 매이지 않은 흐름도 · [자유 메모장]에 들어 있습니다</span>
          </div>
          <div className="wfcards">
            {free.map((m) => (
              <button
                key={m.id}
                className="wfcard"
                onClick={() => {
                  requestMemo({ open: m.id })
                  onGo('메모장')
                }}
              >
                <span className="wfcard-name">{memoName(m)}</span>
                <span className="wfcard-n">
                  상자 {flowOf(m.content).nodes.length} · {m.share ? '인수인계에 넘김' : '나만 봄'}
                </span>
              </button>
            ))}
            <button
              className="wfcard wfcard-new"
              onClick={() => {
                requestMemo({ create: 'flow' })
                onGo('메모장')
              }}
            >
              <span className="wfcard-name">＋ 자유 흐름도 그리기</span>
              <span className="wfcard-n">묶음 없이 바로 그립니다</span>
            </button>
          </div>
        </div>
      )}
    </>
  )
}
