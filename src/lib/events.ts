import { useEffect } from 'react'

/**
 * 일정 · 기한이 바뀌었음을 같은 화면의 다른 칸에 알린다 (3.8.1~).
 * 홈에서는 '오늘 할 일' 과 달력 · 절차 기한 위젯이 함께 떠 있다.
 */
const CHANGED = 'wd:events-changed'

export function eventsChanged(): void {
  window.dispatchEvent(new Event(CHANGED))
}

export function useEventsChanged(reload: () => void): void {
  useEffect(() => {
    window.addEventListener(CHANGED, reload)
    return () => window.removeEventListener(CHANGED, reload)
  }, [reload])
}
