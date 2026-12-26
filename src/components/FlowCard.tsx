import { useState } from 'react'
import type { PageId } from '../App'
import { basisOf, drawFlow, flowSteps } from '../../shared/flowspec'
import { renderSteps, taskFlowKey } from '../../shared/work'
import type { Task } from '../../shared/types'
import type { ChatFlow } from '../lib/chatStore'
import { useConfirm } from '../lib/confirm'
import { requestMemo } from '../lib/memos'
import { requestRoadmapTasks } from '../lib/roadmapNav'
import { useToast } from '../lib/toast'
import BusyButton from './BusyButton'
import WorkflowEditor from './WorkflowEditor'

/**
 * 도우미가 그린 워크플로우 (3.9.11~). 누르기 전에는 어디에도 저장하지 않는다.
 * 기본은 자유 메모장의 흐름도로, 원하면 있는 업무에 붙이거나 새 업무로 만든다.
 */
export default function FlowCard({ flow, onChange, onGo }: { flow: ChatFlow; onChange: (f: ChatFlow) => void; onGo: (p: PageId) => void }): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const wf = drawFlow(flow.plan, flow.line)
  const b = basisOf(flow.plan)

  const save = async (): Promise<void> => {
    const id = await window.api.memos.add('flow', flow.plan.title, JSON.stringify(wf))
    onChange({ ...flow, memo: id })
    toast('자유 메모장에 흐름도로 저장했습니다.', 'ok')
  }
  const openMemo = async (): Promise<void> => {
    if (!(await window.api.memos.list()).some((m) => m.id === flow.memo)) {
      onChange({ ...flow, memo: undefined })
      return toast('저장한 흐름도가 지워졌습니다. 다시 저장해 주세요.', 'err')
    }
    requestMemo({ open: flow.memo! })
    onGo('메모장')
  }
  /** 그 업무의 흐름도 자리에 넣고 업무를 연다 */
  const put = async (taskId: number): Promise<void> => {
    const steps = await window.api.steps.list(taskId)
    await window.api.setting.set(taskFlowKey(taskId), JSON.stringify({ ...wf, sig: renderSteps(steps) }))
    requestRoadmapTasks([taskId])
    onGo('로드맵')
  }
  const attach = async (t: Task): Promise<void> => {
    if (await window.api.setting.get(taskFlowKey(t.id), '')) {
      const ok = await ask({ title: `「${t.title}」 의 흐름도를 바꿀까요?`, body: '이 업무에는 손으로 고친 흐름도가 이미 있습니다. 그 그림이 사라지고 이 그림이 들어갑니다. 단계 목록은 그대로입니다.', okText: '바꾸기', danger: true })
      if (!ok) return
    }
    await put(t.id)
    toast(`「${t.title}」 에 흐름도를 붙였습니다.`, 'ok')
  }
  const makeTask = async (): Promise<void> => {
    const [id] = await window.api.tasks.addMany([
      { title: flow.plan.title, task_date_display: '수시', task_date_raw: '', task_type: '도우미가 넣음', workflow: flowSteps(flow.plan), draft_full: '', key_points: '', filename: '', is_completed: 0, document_id: 0 }
    ])
    await put(id)
    toast('업무로 만들고 흐름도를 붙였습니다.', 'ok')
  }

  return (
    <div className="plan flow-card">
      <div className="plan-head">
        <b>{flow.plan.title}</b>
        <span className="badge">흐름도</span>
      </div>
      {flow.line && <div className="note note-warn">갈림길이 제대로 이어지지 않아 차례대로 한 줄로 그렸습니다. 갈리는 곳을 말해 주시면 다시 그립니다.</div>}
      <div className="flow-card-view">
        <WorkflowEditor topic={flow.plan.title} value={wf} onChange={() => undefined} readOnly />
      </div>
      <p className="small muted flow-card-basis">
        {b.names.length > 0 && <>근거: {b.names.map((n) => n.replace(/^(공문|업무): /, '')).join(' · ')}. </>}
        {b.general > 0 && (
          <b>
            {b.general === b.total ? '보관한 자료에 근거가 없어 일반 지식으로 그렸습니다.' : `상자 ${b.total}개 중 ${b.general}개는 일반 지식으로 채웠습니다.`} 학교 규정과 맞는지 확인하세요.{' '}
          </b>
        )}
        고칠 곳은 “교감 결재를 앞에 넣어 줘” 처럼 이어서 말하면 됩니다.
      </p>
      <div className="plan-foot flow-card-acts">
        {tasks ? (
          <>
            <select
              autoFocus
              aria-label="흐름도를 붙일 업무"
              defaultValue=""
              onChange={(e) => {
                const t = tasks.find((x) => x.id === Number(e.target.value))
                e.target.value = ''
                if (t) void attach(t)
              }}
            >
              <option value="">{tasks.length ? '어느 업무에 붙일까요?' : '하는 중인 업무가 없습니다'}</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <button className="btn btn-sm btn-ghost" onClick={() => setTasks(null)}>
              그만두기
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-sm" onClick={() => void window.api.tasks.list().then((l) => setTasks(l.filter((t) => t.is_completed !== 1)))}>
              있는 업무에 붙이기
            </button>
            <BusyButton className="btn btn-sm" onRun={makeTask}>
              새 업무로 만들기
            </BusyButton>
          </>
        )}
        <span className="spacer" />
        {flow.memo ? (
          <BusyButton className="btn btn-sm" onRun={openMemo}>
            저장한 흐름도 열기 · 고치기
          </BusyButton>
        ) : (
          <BusyButton className="btn btn-sm btn-primary" onRun={save}>
            흐름도로 저장
          </BusyButton>
        )}
      </div>
    </div>
  )
}
