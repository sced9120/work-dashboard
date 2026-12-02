import { useEffect, useState } from 'react'
import Icon from './Icon'

/** 이만큼(px) 내려가야 단추가 나온다 */
const SHOW_AFTER = 400

/**
 * 맨 위로 가는 단추 (3.8.2~) — 화면(.main)을 아래로 내리면 오른쪽 아래에 나타난다.
 * 새 화면 · 옛 화면 모두 .main 이 스크롤하므로, 문서의 스크롤을 모아 듣고 .main 의 것만 본다.
 */
export default function ScrollTop(): JSX.Element {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = (e: Event): void => {
      const t = e.target
      if (t instanceof HTMLElement && t.classList.contains('main')) setShow(t.scrollTop > SHOW_AFTER)
    }
    document.addEventListener('scroll', onScroll, true)
    return () => document.removeEventListener('scroll', onScroll, true)
  }, [])

  const top = (): void => {
    const main = document.querySelector<HTMLElement>('.main')
    if (!main) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    main.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    setShow(false)
  }

  return (
    <button type="button" className={`scrolltop ${show ? 'show' : ''}`} onClick={top} aria-label="맨 위로" title="맨 위로" tabIndex={show ? 0 : -1} aria-hidden={!show}>
      <Icon name="up" size={20} />
    </button>
  )
}
