import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 대화 칸의 따라 내려가기 (3.9.11~) — 맨 아래를 보고 있을 때만 새 글을 따라 내려간다.
 * 받는 동안 위로 올려 읽으면 그 자리에 두고, 맨 아래로 돌아오거나 [맨 아래로] 를 누르면 다시 따라간다.
 * key(대화 번호 · 보낸 질문 수)가 바뀌면 처음부터 다시 따라간다.
 */
export function useStickScroll(key: string, deps: unknown[]): { ref: (el: HTMLElement | null) => void; away: boolean; toBottom: () => void } {
  const el = useRef<HTMLElement | null>(null)
  const stick = useRef(true)
  const last = useRef(0)
  const off = useRef<() => void>()
  const [away, setAway] = useState(false)

  const toBottom = useCallback(() => {
    stick.current = true
    setAway(false)
    const box = el.current
    if (!box) return
    box.scrollTop = box.scrollHeight
    last.current = box.scrollTop
  }, [])

  const ref = useCallback(
    (box: HTMLElement | null) => {
      off.current?.()
      off.current = undefined
      el.current = box
      if (!box) return
      const on = (): void => {
        const gap = box.scrollHeight - box.scrollTop - box.clientHeight
        if (gap < 40) stick.current = true
        else if (box.scrollTop < last.current - 1) stick.current = false
        last.current = box.scrollTop
        setAway(!stick.current)
      }
      box.addEventListener('scroll', on, { passive: true })
      off.current = () => box.removeEventListener('scroll', on)
      if (stick.current) toBottom()
    },
    [toBottom]
  )

  useEffect(() => toBottom(), [key, toBottom])
  useEffect(() => {
    if (stick.current) toBottom()
    // 받는 글이 늘 때마다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { ref, away, toBottom }
}
