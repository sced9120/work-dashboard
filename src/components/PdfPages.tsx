import { useEffect, useRef, useState } from 'react'
import { drawPdfPage, openPdf } from '../lib/pdfRender'

const FIRST = 20

/** PDF 를 쪽마다 위에서부터 그린다 — 긴 문서는 20쪽씩 */
export default function PdfPages({ data }: { data: Uint8Array }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [total, setTotal] = useState(0)
  const [upto, setUpto] = useState(FIRST)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    const el = box.current
    void (async () => {
      const doc = await openPdf(data)
      try {
        if (!live || !el) return
        setTotal(doc.numPages)
        el.replaceChildren()
        for (let i = 0; i < Math.min(doc.numPages, upto) && live; i++) {
          const page = await doc.getPage(i + 1)
          const vp = page.getViewport({ scale: 1 })
          const canvas = document.createElement('canvas')
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', `${i + 1}쪽`)
          await drawPdfPage(doc, i, 0, canvas, 1200, Math.round((1200 * vp.height) / vp.width))
          if (live) el.append(canvas)
        }
      } finally {
        await doc.destroy()
      }
    })().catch(() => live && setError('이 PDF 를 그리지 못했습니다. [파일 열기]로 보세요.'))
    return () => {
      live = false
    }
  }, [data, upto])

  return (
    <>
      {error && <div className="note note-warn">{error}</div>}
      <div ref={box} className="paper-pages" />
      {total > upto && (
        <button className="btn btn-sm" onClick={() => setUpto(upto + FIRST)}>
          더 보기 (전체 {total}쪽)
        </button>
      )}
    </>
  )
}
