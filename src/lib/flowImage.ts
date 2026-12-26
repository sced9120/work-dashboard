import type { WfNode, Workflow } from '../../shared/types'
import { routeEdge } from './flowRoute'
import { nodeHeight } from './workflow'

/**
 * 흐름도를 그림(PNG)으로 (3.9.12~). 한글 문서에 붙일 것이라 화면이 어두워도 늘 흰 바탕에 밝은 색으로 그린다.
 * 화면을 찍지 않고 다시 그린다 — 스크롤 밖의 상자까지 들어가고 글자가 또렷하다.
 */
const SIZE = 12.5
const LINE = 18
const PAD = 14
const EDGE = 24
const LOOK: Record<WfNode['kind'], { line: string; fill: string; text: string; weight: number }> = {
  start: { line: '#1f8f4d', fill: '#e6f6ec', text: '#0f5c2b', weight: 700 },
  end: { line: '#c93b3a', fill: '#fdeaea', text: '#96201f', weight: 700 },
  decision: { line: '#c98412', fill: '#fff4dd', text: '#7c4a06', weight: 600 },
  step: { line: '#8fa0b8', fill: '#ffffff', text: '#1f2733', weight: 400 }
}

/** 띄어쓰기에서 줄을 바꾸고, 한 낱말이 칸보다 길면 글자에서 끊는다 */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(?<=\s)/)) {
      if (measure((line + word).trimEnd()) <= width) {
        line += word
        continue
      }
      if (line.trim()) out.push(line.trimEnd())
      line = ''
      for (const ch of word) {
        if (line && measure(line + ch) > width) {
          out.push(line)
          line = ''
        }
        line += ch
      }
    }
    out.push(line.trimEnd())
  }
  return out
}

export async function flowPng(wf: Workflow): Promise<Uint8Array> {
  if (!wf.nodes.length) throw new Error('그릴 상자가 없습니다')
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('그림판을 열지 못했습니다')
  const font = (w: number, size = SIZE): string => `${w} ${size}px ${family}`
  await Promise.all([400, 600, 700].map((w) => document.fonts.load(font(w), '가').catch(() => [])))

  const texts = new Map<string, string[]>()
  let l = Infinity
  let t = Infinity
  let r = 0
  let b = 0
  const see = (x: number, y: number): void => {
    l = Math.min(l, x)
    t = Math.min(t, y)
    r = Math.max(r, x)
    b = Math.max(b, y)
  }
  const high = (n: WfNode): number => Math.max(nodeHeight(n), (texts.get(n.id)?.length ?? 1) * LINE + PAD * 2)
  for (const n of wf.nodes) {
    ctx.font = font(LOOK[n.kind].weight)
    texts.set(n.id, wrapText(n.text, n.w - PAD * 2, (s) => ctx.measureText(s).width))
    see(n.x, n.y)
    see(n.x + n.w, n.y + high(n))
  }
  const byId = new Map(wf.nodes.map((n) => [n.id, n]))
  ctx.font = font(700, 12)
  const edges = wf.edges.flatMap((e) => {
    const from = byId.get(e.from)
    const to = byId.get(e.to)
    if (!from || !to) return []
    const route = routeEdge(from, to, wf.nodes)
    route.pts.forEach((p) => see(p.x, p.y))
    if (e.label) {
      const half = ctx.measureText(e.label).width / 2 + 4
      see(route.mid.x - half, route.mid.y - 22)
      see(route.mid.x + half, route.mid.y)
    }
    return [{ ...route, label: e.label }]
  })
  const w = r - l + EDGE * 2
  const h = b - t + EDGE * 2
  // 아주 긴 그림도 그림판이 받는 크기 안에서
  const scale = Math.min(2, 12000 / Math.max(w, h))
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  ctx.setTransform(scale, 0, 0, scale, (EDGE - l) * scale, (EDGE - t) * scale)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(l - EDGE, t - EDGE, w, h)

  for (const e of edges) {
    ctx.strokeStyle = '#66758a'
    ctx.fillStyle = '#66758a'
    ctx.lineWidth = 1.6
    ctx.stroke(new Path2D(e.d))
    const end = e.pts[e.pts.length - 1]
    const from = e.pts[e.pts.length - 2]
    const a = Math.atan2(end.y - from.y, end.x - from.x)
    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    for (const s of [-1, 1]) ctx.lineTo(end.x - 9 * Math.cos(a) + s * 5 * Math.sin(a), end.y - 9 * Math.sin(a) - s * 5 * Math.cos(a))
    ctx.fill()
  }
  for (const n of wf.nodes) {
    const look = LOOK[n.kind]
    const nh = high(n)
    ctx.beginPath()
    ctx.roundRect(n.x + 1, n.y + 1, n.w - 2, nh - 2, n.kind === 'start' || n.kind === 'end' ? Math.min(nh, n.w) / 2 : 10)
    ctx.fillStyle = look.fill
    ctx.fill()
    ctx.strokeStyle = look.line
    ctx.lineWidth = 1.8
    ctx.stroke()
    ctx.fillStyle = look.text
    ctx.font = font(look.weight)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const rows = texts.get(n.id) ?? []
    rows.forEach((s, i) => ctx.fillText(s, n.x + n.w / 2, n.y + nh / 2 + (i - (rows.length - 1) / 2) * LINE))
    if (n.kind === 'decision') {
      ctx.fillStyle = look.line
      ctx.fillText('◆', n.x + 14, n.y + 1)
    }
  }
  // 화살표의 말(예 · 아니오)은 맨 위에, 선에 묻히지 않게 흰 바탕으로
  ctx.font = font(700, 12)
  for (const e of edges) {
    if (!e.label) continue
    const lw = ctx.measureText(e.label).width + 8
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(e.mid.x - lw / 2, e.mid.y - 21, lw, 17)
    ctx.fillStyle = '#334155'
    ctx.fillText(e.label, e.mid.x, e.mid.y - 12)
  }
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('그림이 너무 큽니다')
  return new Uint8Array(await blob.arrayBuffer())
}
