/**
 * 말줄임(…)된 글에 마우스를 올리면 전체를 풍선말로 보인다 (3.9.11~).
 * 화면마다 title 을 달지 않아도 되게 창에서 한 번만 듣는다. 이미 title 이 있으면 그대로 둔다.
 */
export function installFullTitle(): void {
  let last: HTMLElement | null = null
  document.addEventListener('mouseover', (e) => {
    if (last) {
      last.removeAttribute('title')
      last = null
    }
    const el = e.target instanceof HTMLElement ? e.target : null
    if (!el || el.closest('[title]') || el.scrollWidth <= el.clientWidth + 1) return
    if (getComputedStyle(el).textOverflow !== 'ellipsis') return
    const text = el.innerText.trim()
    if (!text) return
    el.title = text.slice(0, 300)
    last = el
  })
}
