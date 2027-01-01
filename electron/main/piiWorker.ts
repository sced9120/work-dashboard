/**
 * 이름 보조 탐지 일꾼 — @newmean-ai/pii (Apache-2.0) 의 작은 모델을 창과 다른 스레드에서 돌린다.
 * 모델은 앱에 들어 있는 파일(resources/pii)만 읽는다. 이 스레드에서는 인터넷에 나가는 길(fetch)을 아예 막아 둔다.
 */
import { createRedactor, type Redactor } from '@newmean-ai/pii'
import fs from 'node:fs'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'

const noNet = (() => Promise.reject(new Error('이 일꾼은 인터넷에 나가지 않습니다.'))) as typeof fetch
globalThis.fetch = noNet

const dir = String((workerData as { dir: string }).dir)
const BASE = 'local/'
/** 모델 꾸러미가 부르는 '내려받기' 자리에 앱 안의 파일을 준다 */
const fromDisk = (async (url: unknown) => {
  const name = String(url).slice(BASE.length)
  if (name !== 'tokenizer.web.json' && name !== 'onnx/model_q4.onnx') return new Response(null, { status: 404 })
  return new Response(new Uint8Array(fs.readFileSync(path.join(dir, name))))
}) as typeof fetch

let ready: Promise<Redactor> | null = null
const load = (): Promise<Redactor> => (ready ??= createRedactor({ size: 'small', variant: 'q4', engine: 'builtin', modelUrl: BASE, cache: false, verify: true, fetch: fromDisk, labels: ['PERSON', 'PERSON_L2'] }))

parentPort!.on('message', (m: { id: number; text: string }) => {
  void (async () => {
    try {
      const spans = await (await load()).detect(m.text)
      parentPort!.postMessage({ id: m.id, names: spans.map((s) => m.text.slice(s.start, s.end)) })
    } catch (e) {
      // 글 내용이 오류 문장에 섞이지 않게 종류만 알린다
      parentPort!.postMessage({ id: m.id, names: [], error: e instanceof Error ? e.name : 'Error' })
    }
  })()
})
