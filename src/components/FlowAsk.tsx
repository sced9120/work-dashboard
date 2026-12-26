import { useState } from 'react'
import type { FormEvent } from 'react'
import type { PageId } from '../App'
import { asksFlow } from '../../shared/flowspec'
import { queueChat } from '../lib/chatBridge'

const EXAMPLES = ['전입생이 왔을 때 처리하는 방법', '현장체험학습 준비부터 정산까지', '물품을 사고 검수하는 절차']

/** 말로 워크플로우 부탁하기 (3.9.11~) — 도우미의 새 대화로 보내 거기서 그림을 받는다 */
export default function FlowAsk({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const [q, setQ] = useState('')
  const go = (text: string): void => {
    const t = text.trim()
    if (!t) return
    queueChat(asksFlow(t) ? t : `${t} — 흐름도로 그려 줘`, [], true)
    onGo('도우미')
  }
  return (
    <div className="flow-ask">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          go(q)
        }}
      >
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="어떤 일의 순서가 궁금하세요? 등록한 업무가 아니어도 됩니다" aria-label="워크플로우로 그릴 일" />
        <button type="submit" className="btn btn-primary" disabled={!q.trim()}>
          워크플로우 그리기
        </button>
      </form>
      <div className="flow-ask-ex">
        {EXAMPLES.map((x) => (
          <button key={x} type="button" className="bv-chip" onClick={() => setQ(x)}>
            {x}
          </button>
        ))}
      </div>
    </div>
  )
}
