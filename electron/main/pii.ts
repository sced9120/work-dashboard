/**
 * 이름 보조 탐지 (3.9.15~) — 명단 · 규칙이 놓친 이름을 이 PC 안의 작은 모델로 더 찾는다.
 *
 * 모델은 앱에 들어 있고(resources/pii) 일꾼 스레드에서만 돈다. 밖으로 나가는 요청은 없다.
 * 모델을 못 읽거나 늦으면 그냥 지나간다 — 명단 · 규칙으로 가리는 1단계는 그대로다.
 * 살펴본 결과는 메모리에만 두어, 같은 글을 다시 보낼 때(대화 이력) 기다리지 않게 한다.
 */
import { app } from 'electron'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'

/** 한 번에 살필 글자 수 — 짧게 나눌수록 빠르다 */
const PIECE = 300
/** 보내기 전에 기다리는 가장 긴 시간. 넘으면 남은 글은 명단 · 규칙만으로 가린다 */
export const PII_WAIT = 6000
/** 한 번에 쌓아 두는 조각 수 (3만 자) */
const MAX_QUEUE = 100
const IDLE = 3 * 60 * 1000

const modelDir = (): string => process.env.WD_PII_DIR || (app.isPackaged ? path.join(process.resourcesPath, 'pii') : path.join(__dirname, '../../resources/pii'))
// 설치본에서는 일꾼 파일을 꾸러미(asar) 밖에 둔다
const workerFile = (): string => path.join(__dirname, 'piiWorker.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`)

const seen = new Map<string, string[]>()
const keyOf = (t: string): string => createHash('sha256').update(t).digest('base64')
let queue: { key: string; text: string }[] = []
let worker: Worker | null = null
let current: { key: string; id: number } | null = null
let broken = false
let seq = 0
let idle: ReturnType<typeof setTimeout> | null = null
let waiters: (() => void)[] = []

const wake = (): void => {
  const list = waiters
  waiters = []
  list.forEach((f) => f())
}

function giveUp(): void {
  broken = true
  queue = []
  current = null
  void worker?.terminate()
  worker = null
  wake()
}

function start(): Worker | null {
  if (worker || broken) return worker
  if (!fs.existsSync(path.join(modelDir(), 'onnx', 'model_q4.onnx'))) {
    giveUp()
    return null
  }
  try {
    const w = new Worker(workerFile(), { workerData: { dir: modelDir() } })
    worker = w
    w.unref()
    w.on('message', (m: { id: number; names: string[]; error?: string }) => {
      if (!current || m.id !== current.id) return
      if (m.error) return giveUp()
      seen.set(current.key, m.names)
      if (seen.size > 5000) seen.delete(seen.keys().next().value!)
      current = null
      wake()
      pump()
    })
    w.on('error', giveUp)
    w.on('exit', () => {
      if (worker === w) giveUp()
    })
  } catch {
    giveUp()
  }
  return worker
}

function pump(): void {
  if (idle) clearTimeout(idle)
  idle = null
  if (current || broken) return
  const next = queue.shift()
  if (!next) {
    // 한동안 쓰지 않으면 메모리를 돌려준다
    idle = setTimeout(() => {
      const w = worker
      worker = null
      void w?.terminate()
    }, IDLE)
    idle.unref()
    return
  }
  const w = start()
  if (!w) return
  current = { key: next.key, id: ++seq }
  w.postMessage({ id: current.id, text: next.text })
}

/** 줄을 모아 PIECE 안팎으로 나눈다. 한글이 없는 줄은 볼 것이 없다 */
function piecesOf(text: string): string[] {
  const out: string[] = []
  let cur = ''
  const flush = (): void => {
    if (/[가-힣]{3}/.test(cur)) out.push(cur)
    cur = ''
  }
  for (const line of text.split('\n')) {
    for (let i = 0; i < Math.max(1, line.length); i += PIECE) {
      const part = line.slice(i, i + PIECE)
      if (cur.length + part.length > PIECE) flush()
      cur += (cur ? '\n' : '') + part
    }
  }
  flush()
  return out
}

/** 글에서 사람 이름으로 보이는 것. 먼저 준 글부터 살핀다. 시간이 모자라면 partial */
export async function findNames(texts: string[], signal?: AbortSignal, wait = PII_WAIT): Promise<{ names: string[]; partial: boolean }> {
  const all = texts.flatMap(piecesOf)
  const parts = all.slice(0, MAX_QUEUE).map((text) => ({ key: keyOf(text), text }))
  const missing = parts.filter((p) => !seen.has(p.key) && p.key !== current?.key)
  if (missing.length && !broken) {
    const want = new Set(missing.map((m) => m.key))
    queue = [...missing, ...queue.filter((q) => !want.has(q.key))].slice(0, MAX_QUEUE)
    pump()
  }
  const until = Date.now() + wait
  const left = (): boolean => parts.some((p) => !seen.has(p.key))
  while (left() && !broken && !signal?.aborted && Date.now() < until) {
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, until - Date.now())
      waiters.push(() => {
        clearTimeout(t)
        resolve()
      })
    })
  }
  return { names: [...new Set(parts.flatMap((p) => seen.get(p.key) ?? []))], partial: !broken && (left() || all.length > MAX_QUEUE) }
}
