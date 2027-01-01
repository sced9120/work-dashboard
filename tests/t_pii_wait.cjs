// 이름 보조 탐지의 기다림(3.9.15~) — 멈추기 · 답 없는 일꾼 · 기다리는 줄. 일꾼과 시계를 가짜로 바꿔 빌드 없이 본다.
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))
const src = fs.readFileSync(path.join(__dirname, '../electron/main/pii.ts'), 'utf8')
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText

let fails = 0
const ok = (c, msg) => { console.log(c ? '  ✓' : '  ✗', msg); if (!c) fails++ }
/** 시계를 20배 빠르게 — 6초를 0.3초로 */
const FAST = 20

/** answer(worker, message) 로 일꾼의 답을 정한다 */
function load(answer) {
  const made = []
  class Worker {
    constructor() { this.on_ = {}; this.dead = false; made.push(this) }
    on(k, f) { this.on_[k] = f }
    unref() {}
    emit(k, v) { this.on_[k]?.(v) }
    postMessage(m) { answer(this, m, made.length) }
    terminate() { this.dead = true; setImmediate(() => this.emit('exit', 1)); return Promise.resolve() }
  }
  const fake = { electron: { app: { isPackaged: false } }, 'node:worker_threads': { Worker }, 'node:fs': { ...fs, existsSync: () => true, default: { ...fs, existsSync: () => true } } }
  const m = { exports: {} }
  const clock = { now: () => Date.now() * FAST }
  const wait = (f, ms) => setTimeout(f, ms / FAST)
  new Function('module', 'exports', 'require', '__dirname', 'setTimeout', 'Date', js)(m, m.exports, (k) => fake[k] ?? require(k), __dirname, wait, clock)
  return { find: m.exports.findNames, made }
}
const spent = async (p) => { const t = Date.now(); const r = await p; return { r, ms: (Date.now() - t) * FAST } }
const say = (n) => `상담 기록 ${n}번째 — 당현서 학생과 이야기함`

;(async () => {
  console.log('1. 멈추기')
  let p = load(() => undefined)
  const ctrl = new AbortController()
  setTimeout(() => ctrl.abort(), 20)
  let a = await spent(p.find([say(1)], ctrl.signal))
  ok(a.ms < 2500, `멈추면 바로 돌아옴 (${a.ms}ms)`)

  console.log('\n2. 답하지 않는 일꾼')
  p = load(() => undefined)
  a = await spent(p.find([say(1)]))
  ok(a.ms > 5000 && a.ms < 9000 && a.r.partial, `처음에는 6초까지 기다리고 덜 봤다고 알림 (${a.ms}ms)`)
  const next = []
  for (let i = 2; i < 6; i++) next.push((await spent(p.find([say(i)]))).ms)
  ok(next.every((ms) => ms < 2000), `다음 요청은 또 기다리지 않음 (${next})`)
  await new Promise((r) => setTimeout(r, 35000 / FAST))
  ok(p.made[0].dead, '오래 답이 없으면 일꾼을 끝냄')

  console.log('\n3. 새로 시작')
  p = load((w, m, n) => { if (n > 1) setImmediate(() => w.emit('message', { id: m.id, names: ['당현서'] })) })
  await p.find([say(1)])
  await new Promise((r) => setTimeout(r, 35000 / FAST))
  a = await spent(p.find([say(2)]))
  ok(a.r.names.includes('당현서') && p.made.length === 2, `끝낸 뒤에는 새 일꾼으로 찾음 (${p.made.length}번째)`)

  console.log('\n4. 늦게 온 옛 일꾼의 소식')
  p = load((w, m, n) => { if (n > 1) setImmediate(() => w.emit('message', { id: m.id, names: ['당현서'] })) })
  await p.find([say(1)])
  await new Promise((r) => setTimeout(r, 35000 / FAST))
  await p.find([say(2)])
  p.made[0].emit('error', new Error('늦은 오류'))
  a = await spent(p.find([say(3)]))
  ok(a.r.names.includes('당현서') && !p.made[1].dead, '옛 일꾼의 오류가 새 일꾼을 끄지 않음')

  console.log('\n5. 느린 일꾼 — 답이 오면 다시 기다림')
  p = load((w, m) => setTimeout(() => w.emit('message', { id: m.id, names: ['당현서'] }), (m.id === 1 ? 9000 : 500) / FAST))
  await p.find([say(1)])
  await new Promise((r) => setTimeout(r, 6000 / FAST))
  a = await spent(p.find([say(2)]))
  ok(a.r.names.includes('당현서') && !p.made[0].dead, '모델을 늦게 읽었을 뿐이면 그 일꾼을 이어 씀')
  if (fails) { console.log(`\n실패 ${fails}`); process.exit(1) }
  console.log('\n모두 통과')
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
