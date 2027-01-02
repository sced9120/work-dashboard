import fs from 'node:fs'
import path from 'node:path'
import type { BrowserWindow } from 'electron'
import type { CopiesInfo } from '../../shared/copies'
import { COPIES_LIMIT_DEFAULT } from '../../shared/copies'
import { loadLocalSettings } from './secrets'
import { agyConversations, agyHome, agyMine, cleanAgy, onAgyRun, setAgyMine, sweepSubFiles } from './subscription'

/**
 * 구독 프로그램 사본 (3.9.16~) — Gemini 구독(agy)이 이 PC 에 남긴 대화 · 사진 · PDF 사본의 크기를 재고,
 * 정해 둔 크기를 넘으면 화면에 알린다. 비우기는 사용자가 누를 때만, 오르빗이 만든 대화만 agy 의 공식 명령으로 지운다.
 * ChatGPT(codex --ephemeral) · Claude(--no-session-persistence)는 3.9.16 부터 사본을 남기지 않는다.
 * 세특 · 오르빗 자료 · 로그인 정보는 건드리지 않는다 — 재는 곳도 conversations · brain 두 폴더뿐이다.
 */

/** 폴더 크기 (링크는 따라가지 않는다). 너무 많으면 센 데까지 */
async function sizeOf(p: string, budget = { n: 200000 }): Promise<number> {
  let st: fs.Stats
  try {
    st = await fs.promises.lstat(p)
  } catch {
    return 0
  }
  if (st.isSymbolicLink()) return 0
  if (!st.isDirectory()) return st.size
  let names: string[] = []
  try {
    names = await fs.promises.readdir(p)
  } catch {
    return 0
  }
  let sum = 0
  for (const n of names) {
    if (--budget.n < 0) break
    sum += await sizeOf(path.join(p, n), budget)
  }
  return sum
}

export async function copiesInfo(): Promise<CopiesInfo> {
  const home = agyHome()
  const have = agyConversations()
  const mine = agyMine().filter((id) => have.has(id))
  const [all, brain, ours] = await Promise.all([
    sizeOf(path.join(home, 'conversations')),
    sizeOf(path.join(home, 'brain')),
    Promise.all(mine.map(async (id) => (await sizeOf(path.join(home, 'conversations', `${id}.db`))) + (await sizeOf(path.join(home, 'brain', id))))).then((l) => l.reduce((a, b) => a + b, 0))
  ])
  const limit = loadLocalSettings().copies_limit_mb ?? COPIES_LIMIT_DEFAULT
  return { folder: home, total: all + brain, mine: ours, count: mine.length, others: Math.max(0, have.size - mine.length), limitMb: limit, over: limit > 0 && ours > limit * 1024 * 1024 }
}

let warned = false
let win: () => BrowserWindow | null = () => null
let pending: NodeJS.Timeout | null = null

/** 넘었으면 한 번 알린다 (비우기 전까지 다시 알리지 않는다) */
export async function checkCopies(): Promise<CopiesInfo | null> {
  let info: CopiesInfo
  try {
    info = await copiesInfo()
  } catch {
    return null
  }
  if (info.over && !warned) {
    warned = true
    win()?.webContents.send('copies:over', info)
  }
  return info
}

/** 사용자가 [사본 비우기] 를 눌렀을 때 — 오르빗이 만든 agy 대화만 */
export async function cleanCopies(): Promise<{ ok: boolean; error?: string; freed: number; info: CopiesInfo }> {
  sweepSubFiles()
  const before = await copiesInfo()
  const have = agyConversations()
  const mine = agyMine()
  const live = mine.filter((id) => have.has(id))
  const r = await cleanAgy(live)
  // 지운 것 · 이미 없는 것은 잊는다. 실패하면 그대로 둔다
  if (r.ok) setAgyMine([])
  else setAgyMine(mine.filter((id) => have.has(id)))
  const info = await copiesInfo()
  if (!info.over) warned = false
  return { ok: r.ok, ...(r.error ? { error: r.error } : {}), freed: Math.max(0, before.mine - info.mine), info }
}

/** 켤 때 — 잠시 뒤 한 번, 그리고 agy 로 파일을 보낸 뒤마다(몰리면 한 번) 잰다 */
export function watchCopies(getWin: () => BrowserWindow | null): void {
  win = getWin
  setTimeout(() => void checkCopies(), 60 * 1000).unref?.()
  onAgyRun(() => {
    if (pending) return
    pending = setTimeout(() => {
      pending = null
      void checkCopies()
    }, 20 * 1000)
    pending.unref?.()
  })
}
