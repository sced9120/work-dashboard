import { useCallback, useEffect, useRef, useState } from 'react'
import type { Workflow } from '../../shared/types'

/** 손을 멈추고 이만큼 지나면 저장한다 (자유 메모장과 같은 방식) */
const SAVE_DELAY = 800

export type SaveState = 'saved' | 'dirty' | 'saving'

export const SAVE_LABEL: Record<SaveState, string> = {
  saved: '저장됨',
  dirty: '저장 안 된 변경',
  saving: '저장하는 중…'
}

/**
 * 그림 · 글을 고치는 대로 저장한다 (업무 흐름도, 업무 화면의 내 요령 · 상세 본문).
 *
 * 전에는 [저장] 을 눌러야만 남아서, 그리다가 다른 화면이나 다른 묶음으로 넘어가면
 * 아무 말 없이 사라졌다. 화면을 떠날 때 · 창을 닫을 때 미뤄 둔 것도 마저 저장한다.
 */
export function useWorkflowSave<T = Workflow>(onSave: (topic: string, wf: T) => Promise<void>): {
  state: SaveState
  /** 고칠 때마다 부른다 */
  change: (topic: string, wf: T) => void
  /** 미뤄 둔 저장을 지금 한다 */
  flush: () => Promise<void>
  /** 미뤄 둔 저장을 버린다 (묶음을 지울 때) */
  drop: () => void
} {
  const [state, setState] = useState<SaveState>('saved')
  const pending = useRef<{ topic: string; wf: T } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const save = useRef(onSave)
  save.current = onSave

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    const p = pending.current
    if (!p) return
    pending.current = null
    setState('saving')
    try {
      await save.current(p.topic, p.wf)
    } catch (e) {
      // 저장하지 못했으면 다시 저장할 수 있게 들고 있는다
      pending.current = pending.current ?? p
      setState('dirty')
      throw e
    }
    setState(pending.current ? 'dirty' : 'saved')
  }, [])

  const change = useCallback(
    (topic: string, wf: T): void => {
      if (pending.current && pending.current.topic !== topic) void flush()
      pending.current = { topic, wf }
      setState('dirty')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY)
    },
    [flush]
  )

  const drop = useCallback((): void => {
    window.clearTimeout(timer.current)
    pending.current = null
    setState('saved')
  }, [])

  useEffect(() => {
    const leave = (): void => void flush()
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('beforeunload', leave)
      leave()
    }
  }, [flush])

  return { state, change, flush, drop }
}
