import { useEffect, useMemo, useState } from 'react'
import type { Workflow } from '../../shared/types'
import { BLANK_WORKFLOW } from '../../shared/types'
import { renderSteps, taskFlowKey, type TaskStep } from '../../shared/work'
import { useConfirm } from '../lib/confirm'
import { flowKey, wfKey } from '../lib/topicStore'
import { SAVE_LABEL, useWorkflowSave } from '../lib/useWorkflowSave'
import { drawRepeat, type Repeat } from '../../shared/repeat'
import { drawSteps, parseWorkflow } from '../lib/workflow'
import WorkflowEditor from './WorkflowEditor'

interface Props {
  taskId: number
  title: string
  bundle: string
  steps: TaskStep[]
  /** 되풀이 업무면 달마다의 단계 대신 한 번 할 때의 차례를 그린다 */
  repeat?: Repeat
  onOpenBundle: () => void
}

/** 저장해 둔 그림과, 그릴 때의 단계 글(그 뒤 단계가 바뀌었는지 알려고) */
function readHand(raw: string): { wf: Workflow; sig: string } | null {
  const wf = parseWorkflow(raw)
  if (!wf.nodes.length) return null
  const sig = (JSON.parse(raw) as { sig?: unknown }).sig
  return { wf, sig: typeof sig === 'string' ? sig : '' }
}

/** 단계를 그림으로. 손대지 않으면 단계를 따라 저절로 바뀌고, 고치면 고친 그림이 남는다 */
export default function TaskFlow({ taskId, title, bundle, steps, repeat, onOpenBundle }: Props): JSX.Element {
  const ask = useConfirm()
  const [hand, setHand] = useState<{ wf: Workflow; sig: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [shared, setShared] = useState<{ wf: Workflow; text: string }>({ wf: BLANK_WORKFLOW, text: '' })
  const sig = repeat ? repeat.steps.join('\n') : renderSteps(steps)
  const auto = useMemo(() => (repeat ? drawRepeat(repeat) : drawSteps(steps)), [steps, repeat])

  const save = useWorkflowSave<{ wf: Workflow; sig: string } | null>(async (key, v) => {
    await window.api.setting.set(key, v?.wf.nodes.length ? JSON.stringify({ ...v.wf, sig: v.sig }) : '')
  })

  useEffect(() => {
    let live = true
    setLoaded(false)
    void Promise.all([
      window.api.setting.get(taskFlowKey(taskId), ''),
      window.api.setting.get(wfKey(bundle), ''),
      window.api.setting.get(flowKey(bundle), '')
    ]).then(([mine, wf, text]) => {
      if (!live) return
      setHand(readHand(mine))
      setShared({ wf: parseWorkflow(wf), text })
      setLoaded(true)
    })
    return () => {
      live = false
    }
  }, [taskId, bundle])

  const value = hand?.wf ?? auto

  const change = (wf: Workflow): void => {
    // 상자를 누르기만 한 것은 고친 것이 아니다
    if (JSON.stringify(wf) === JSON.stringify(value)) return
    const next = wf.nodes.length ? { wf, sig: hand?.sig || sig } : null
    setHand(next)
    save.change(taskFlowKey(taskId), next)
  }

  const redraw = async (): Promise<void> => {
    const ok = await ask({
      title: '지금 단계대로 다시 그릴까요?',
      body: '손으로 고친 갈림길 · 상자가 사라집니다. 단계 목록은 그대로입니다.',
      okText: '다시 그리기',
      danger: true
    })
    if (!ok) return
    setHand(null)
    save.change(taskFlowKey(taskId), null)
    await save.flush()
  }

  if (!loaded) return <p className="muted small">불러오는 중…</p>

  return (
    <div className="flow-panel task-flow">
      {hand ? (
        <div className="row">
          <span className="small muted">
            손으로 고친 흐름도입니다. {save.state === 'saved' ? '고치는 대로 저장됩니다.' : SAVE_LABEL[save.state]}
          </span>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => void redraw()}>
            단계대로 다시 그리기
          </button>
        </div>
      ) : (
        <p className="small muted" style={{ marginTop: 0 }}>
          {repeat
            ? '달마다 되풀이되는 일이라 하나로 그렸습니다. 위의 [차례 고치기] 에서 단계를 바꾸면 그림도 바뀝니다.'
            : steps.length
            ? '단계를 그대로 그린 것이라 단계를 고치면 그림도 바뀝니다. 갈림길(해당되면 / 아니면)이 있을 때만 여기서 고치세요.'
            : '단계를 적으면 흐름도가 저절로 그려집니다. 단계 없이 바로 그려도 됩니다.'}
        </p>
      )}
      {hand && hand.sig && hand.sig !== sig && (
        <div className="note note-warn" style={{ marginBottom: 10 }}>
          이 그림을 고친 뒤에 단계가 바뀌었습니다. 그림도 맞추려면 고치거나 [단계대로 다시 그리기] 를 누르세요.
        </div>
      )}
      <WorkflowEditor key={taskId} topic={title} value={value} onChange={change} />

      {(shared.wf.nodes.length > 0 || shared.text.trim()) && (
        <details className="task-flow-shared">
          <summary>
            「{bundle}」 묶음에 그려 둔 흐름도 보기
          </summary>
          {shared.wf.nodes.length > 0 && <WorkflowEditor topic={bundle} value={shared.wf} onChange={() => undefined} readOnly />}
          {shared.text.trim() && <pre className="flow-view">{shared.text}</pre>}
          <button className="btn btn-sm" onClick={onOpenBundle}>
            참고 자료에서 고치기
          </button>
        </details>
      )}
    </div>
  )
}
