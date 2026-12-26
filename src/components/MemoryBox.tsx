import { useState } from 'react'
import { MEMORY_MAX } from '../../shared/chat'
import { saveMemory, useChats } from '../lib/chatStore'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'

/**
 * 늘 기억할 것 (3.9.12~) — 적은 그대로 모든 대화에 함께 보낸다.
 * AI 가 몰래 쌓는 기억이 아니라, 선생님이 적고 보고 지우는 메모다.
 */
export default function MemoryBox({ add, onClose }: { add: string; onClose: () => void }): JSX.Element {
  const { memory } = useChats()
  const toast = useToast()
  const ask = useConfirm()
  const [text, setText] = useState([memory.trimEnd(), add].filter(Boolean).join('\n'))

  const save = async (): Promise<void> => {
    await saveMemory(text)
    toast(text.trim() ? '적어 두었습니다. 다음 질문부터 모든 대화에 함께 보냅니다.' : '기억할 것을 비웠습니다.', 'ok')
    onClose()
  }
  const clear = async (): Promise<void> => {
    if (!(await ask({ title: '기억할 것을 모두 지울까요?', body: '다음 질문부터는 보내지 않습니다. 지난 대화는 그대로입니다.', okText: '모두 지우기', danger: true }))) return
    await saveMemory('')
    onClose()
  }

  return (
    <section className="memory-box" aria-label="늘 기억할 것">
      <b>늘 기억할 것</b>
      <p className="hint" style={{ margin: '4px 0 8px' }}>
        여기 적은 것은 업무 도우미와 일반 대화 모두에서 질문과 함께 AI 에 보냅니다. 적은 것만 보내고, AI 가 몰래 더하지 않습니다. 학생 이름 같은 개인정보는 적지 마세요.
      </p>
      <textarea
        autoFocus
        aria-label="늘 기억할 것"
        value={text}
        maxLength={MEMORY_MAX}
        onChange={(e) => setText(e.target.value)}
        placeholder={'예)\n- 2학년 부장이고 수학을 가르친다\n- 공문은 짧은 문장으로, 표는 꼭 필요할 때만\n- 결재는 부장 → 교감 → 교장 순서'}
      />
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        {memory.trim() && (
          <button className="btn btn-sm btn-ghost" onClick={() => void clear()}>
            모두 지우기
          </button>
        )}
        <span className="small muted">
          {text.length.toLocaleString()} / {MEMORY_MAX.toLocaleString()}자
        </span>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={onClose}>
          닫기
        </button>
        <button className="btn btn-sm btn-primary" onClick={() => void save()} disabled={text === memory}>
          저장
        </button>
      </div>
    </section>
  )
}
