import { drawPdfPage, openPdf } from './pdfRender'
import { canvasBytes } from './pdfDraw'

/**
 * 구독 프로그램(ChatGPT · Claude)으로 PDF 를 보낼 때 쪽마다 그림으로 바꾼다 (3.9.16~). 메인이 부탁하고(sub:raster) 여기서 그려 돌려준다.
 * 긴 변 1600px JPG — 글자를 읽기에 넉넉하고 한 장이 1MB 를 잘 넘지 않는다. 그린 것은 기억하지 않는다.
 */
const LONG_EDGE = 1600

export async function rasterPdf(data: Uint8Array, max: number): Promise<{ images: Uint8Array[]; pages: number }> {
  const doc = await openPdf(data)
  const c = document.createElement('canvas')
  try {
    const pages = doc.numPages
    const images: Uint8Array[] = []
    for (let i = 0; i < Math.min(pages, Math.max(0, max)); i++) {
      const page = await doc.getPage(i + 1)
      const vp = page.getViewport({ scale: 1 })
      page.cleanup()
      const k = LONG_EDGE / Math.max(vp.width, vp.height)
      await drawPdfPage(doc, i, 0, c, Math.max(16, Math.round(vp.width * k)), Math.max(16, Math.round(vp.height * k)))
      images.push(await canvasBytes(c, 'image/jpeg', 0.85))
    }
    return { images, pages }
  } finally {
    c.width = c.height = 0
    void doc.destroy()
  }
}

/** 켤 때 한 번 — 메인의 부탁을 받는다. 끄개를 돌려준다 */
export function listenRaster(): () => void {
  return window.api.sub.onRaster(({ id, data, max }) => {
    rasterPdf(data, max).then(
      (r) => void window.api.sub.rasterDone(id, r),
      (e: unknown) => void window.api.sub.rasterDone(id, { error: e instanceof Error ? e.message : String(e) })
    )
  })
}
