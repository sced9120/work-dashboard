import { flushSync } from 'react-dom'

const NAME = 'open-title'

/**
 * 목록에서 누른 제목이 상세 화면의 제목 자리로 이어지게 화면을 바꾼다 (3.9.11~).
 * 상세 화면의 제목은 themes.css 에서 같은 이름(open-title)을 단다. 움직임을 꺼 둔 PC 에서는 바로 바꾼다.
 * @param row 목록에서 그 제목을 찾는 방법. 바꾸기 앞뒤로 부른다.
 */
export function morphTitle(row: () => HTMLElement | null, change: () => void): void {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const before = row()
  if (before) before.style.viewTransitionName = NAME
  let after: HTMLElement | null = null
  const t = document.startViewTransition(() => {
    flushSync(change)
    if (before) before.style.viewTransitionName = ''
    after = row()
    if (after) after.style.viewTransitionName = NAME
  })
  const clear = (): void => {
    if (after) after.style.viewTransitionName = ''
  }
  t.finished.then(clear, clear)
  t.ready.catch(() => undefined)
}
