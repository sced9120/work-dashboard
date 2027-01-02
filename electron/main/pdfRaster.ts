import { ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import type { PdfRaster } from './subscription'

/**
 * PDF → 쪽 그림 (3.9.16~). ChatGPT · Claude 구독 프로그램은 PDF 를 받지 못해 쪽마다 그림으로 바꿔 보낸다.
 * 메인에는 그림을 그릴 캔버스가 없으므로 오르빗 창의 pdf.js 에 맡긴다(src/lib/pdfRaster.ts).
 * 주고받는 것은 PDF 내용과 그린 그림뿐이고 파일로 남기지 않는다.
 */

interface Wait {
  done: (r: { images: Buffer[]; pages: number }) => void
  fail: (e: Error) => void
  timer: NodeJS.Timeout
}

const waiting = new Map<string, Wait>()
let seq = 0
/** 쪽이 많으면 오래 걸린다 — 한 PDF 에 2분까지 */
const RASTER_TIMEOUT = 2 * 60 * 1000

export function pdfRasterVia(win: () => BrowserWindow | null): PdfRaster {
  ipcMain.handle('sub:rasterDone', (_e, id: unknown, r: unknown) => {
    const w = typeof id === 'string' ? waiting.get(id) : undefined
    if (!w) return
    waiting.delete(id as string)
    clearTimeout(w.timer)
    const got = r as { images?: unknown; pages?: unknown; error?: unknown } | null
    if (!got || typeof got.error === 'string') return w.fail(new Error(typeof got?.error === 'string' ? got.error : '그리지 못했습니다.'))
    const images = Array.isArray(got.images) ? got.images.filter((x): x is Uint8Array => x instanceof Uint8Array).map((x) => Buffer.from(x)) : []
    w.done({ images, pages: typeof got.pages === 'number' && got.pages > 0 ? got.pages : images.length })
  })
  return (data, max, signal) =>
    new Promise((done, fail) => {
      const w = win()
      if (!w || w.isDestroyed() === true) return fail(new Error('오르빗 창이 열려 있지 않습니다.'))
      const id = `r${++seq}`
      const quit = (): void => {
        const x = waiting.get(id)
        if (!x) return
        waiting.delete(id)
        clearTimeout(x.timer)
        fail(new Error('멈췄습니다.'))
      }
      const timer = setTimeout(() => {
        waiting.delete(id)
        signal?.removeEventListener('abort', quit)
        fail(new Error('시간이 너무 오래 걸렸습니다.'))
      }, RASTER_TIMEOUT)
      waiting.set(id, {
        done: (r) => (signal?.removeEventListener('abort', quit), done(r)),
        fail: (e) => (signal?.removeEventListener('abort', quit), fail(e)),
        timer
      })
      signal?.addEventListener('abort', quit, { once: true })
      w.webContents.send('sub:raster', { id, data: new Uint8Array(data), max })
    })
}
