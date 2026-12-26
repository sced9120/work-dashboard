/**
 * 공문 한 건 = 본문 + 첨부 (3.9.11~). 보관한 글과 원본 파일을 한 묶음으로 보고, AI 에 보낼 글로 잇는다.
 */
import { parseNoticeName } from './notice'

export interface BundlePart {
  /** 보관한 글(documents)의 번호. 글을 못 읽은 파일이면 0 */
  docId: number
  /** 보관한 원본 파일(doc_files)의 번호. 원본이 없으면 0 */
  fileId: number
  name: string
  /** 앞머리를 걷어낸 이름 */
  title: string
  part: '본문' | '첨부'
  /** 읽은 글자 수 (0 = 못 읽음) */
  chars: number
  ext: string
  size: number
}

export interface DocBundle {
  headId: number
  title: string
  date: string
  parts: BundlePart[]
}

/** 원본을 화면에 보이는 모양 */
export type FilePreview =
  | { kind: 'pdf'; data: Uint8Array; note?: string }
  | { kind: 'image'; data: Uint8Array; mime: string; note?: string }
  | { kind: 'text'; text: string; note?: string }

/** 이름이 '붙임 · 첨부 · 서식 …' 으로 시작하는 파일 — 문서번호가 없어도 그 공문의 첨부로 본다 */
export const ATTACHED = /^\s*[[(<]?\s*(?:붙임|첨부|별첨|별지|서식)/

export const extOf = (name: string): string => (/\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1] ?? '').toLowerCase()
export const titleOf = (name: string): string => parseNoticeName(name)?.title ?? name.replace(/\.[A-Za-z0-9]{1,8}$/, '')

export interface PartText {
  name: string
  part: '본문' | '첨부'
  /** 비어 있으면 못 읽은 것 — 이름만 싣는다 */
  text: string
}

/**
 * 본문과 첨부를 한 글로. budget 글자 안에서 본문을 먼저 싣고, 남은 자리를 첨부끼리 고르게 나눈다.
 * pick 을 주면 긴 것은 앞이 아니라 질문과 맞는 대목을 싣는다.
 * 앞 첨부 하나가 길다고 뒤 첨부가 통째로 빠지지 않게 하고, 줄인 것은 줄였다고 적는다.
 */
export function joinParts(parts: PartText[], budget: number, pick?: (text: string, room: number) => string): string {
  const body = parts.filter((p) => p.part === '본문' && p.text.trim())
  const att = parts.filter((p) => p.part !== '본문' && p.text.trim())
  const unread = parts.filter((p) => !p.text.trim())
  const show = (p: PartText, room: number): string =>
    `=== ${p.part}: ${titleOf(p.name)} ===\n${p.text.length <= room ? p.text : pick && room > 600 ? pick(p.text, room) : `${p.text.slice(0, room)}\n… (길어서 이하 줄임 — 전체 ${p.text.length.toLocaleString()}자)`}`
  const out: string[] = []
  // 첨부가 있으면 본문은 많아야 60% 까지
  let left = budget
  for (const p of body) {
    const room = Math.max(0, Math.min(left, att.length ? Math.floor(budget * 0.6) : left))
    out.push(show(p, room))
    left -= Math.min(room, p.text.length)
  }
  // 짧은 것부터 자리를 주면 남는 자리가 긴 것에게 돌아간다
  const rooms = new Map<PartText, number>()
  const order = [...att].sort((a, b) => a.text.length - b.text.length)
  order.forEach((p, i) => {
    const room = Math.min(p.text.length, Math.max(0, Math.floor(left / (order.length - i))))
    rooms.set(p, room)
    left -= room
  })
  for (const p of att) out.push(show(p, rooms.get(p) ?? 0))
  if (unread.length) out.push(`=== 프로그램이 못 읽은 첨부 (이름만 압니다) ===\n${unread.map((p) => titleOf(p.name)).join('\n')}`)
  return out.join('\n\n')
}

const squash = (s: string): string => titleOf(s).replace(/^\s*[[(<]?\s*(?:붙임|첨부|별첨|별지|서식)\s*\d*\s*[\])>.:_-]*/, '').replace(/[^0-9A-Za-z가-힣]/g, '')

/** 만들 붙임 이름과 가장 닮은 첨부 한글 파일 — 받은 서식을 그대로 채우게. 닮은 것이 없으면 null */
export function formFor(item: string, parts: BundlePart[]): BundlePart | null {
  const a = squash(item)
  if (a.length < 2) return null
  let best: BundlePart | null = null
  let top = 0
  for (const p of parts) {
    if (!p.fileId || p.part === '본문' || !/^hwpx?$/.test(p.ext)) continue
    const b = squash(p.name)
    if (b.length < 2) continue
    const pairs = new Set(Array.from({ length: b.length - 1 }, (_, i) => b.slice(i, i + 2)))
    let hit = 0
    for (let i = 0; i < a.length - 1; i++) if (pairs.has(a.slice(i, i + 2))) hit++
    const score = (2 * hit) / (a.length - 1 + pairs.size)
    if (score > top) {
      top = score
      best = p
    }
  }
  return top >= 0.5 ? best : null
}
