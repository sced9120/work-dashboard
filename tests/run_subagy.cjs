// Gemini 구독(agy) — 모델 이름을 거절하면 모델 없이 한 번만 다시. 빌드된 앱의 IPC 로, agy 는 가짜 프로그램으로 바꿔 끼운다(진짜 구독을 쓰지 않는다).
const path = require('path')
const fs = require('fs')
const { handlers, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)

// 가짜 agy — PATH 맨 앞에 둔다. 부를 때마다 받은 --model 을 적고, FAKE_AGY 에 따라 답한다
const bin = path.join(USER_DATA, 'fakebin')
const LOG = path.join(USER_DATA, 'agy.log')
fs.mkdirSync(bin, { recursive: true })
fs.writeFileSync(
  path.join(bin, 'agy.js'),
  `const fs = require('fs')
const a = process.argv.slice(2)
const i = a.indexOf('--model')
const model = i < 0 ? '' : a[i + 1]
fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ model }) + '\\n')
const mode = process.env.FAKE_AGY
const say = (o) => fs.writeSync(1, JSON.stringify(o) + '\\n')
const delta = (t) => say({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', text_delta: t } })
const fail = (error) => { say({ event: 'result', result: { status: 'ERROR', response: '', error } }); fs.writeSync(2, 'error: ' + error + '\\n'); process.exit(1) }
const refuse = () => fail('invalid model selection (--model "' + model + '" --effort ""): model ' + model + ' is not recognized as a known model or custom model in settings\\nAvailable models:\\n  Gemini Carbon (Medium)')
if (mode === 'always') refuse()
else if (mode === 'login') fail('not logged in')
else if (mode === 'quota') fail('model quota exhausted (429)')
else if (mode === 'partial') { delta('쓰던 답'); refuse() }
else if (mode === 'hang') setTimeout(refuse, 20000)
else if (mode === 'stderr' && model) { fs.writeSync(2, 'error: invalid model selection (--model "' + model + '")\\n'); process.exit(1) }
else if (model && model !== 'gemini-4-carbon-medium') refuse()
else {
  let buf = ''
  process.stdin.on('data', (b) => {
    buf += b
    if (!buf.includes('\\n')) return
    const q = JSON.parse(buf).message.content
    delta('기본 ')
    delta('답')
    say({ event: 'result', result: { status: 'SUCCESS', response: q.includes('끝표시') ? '기본 답' : '질문이 잘림' } })
  })
  process.stdin.on('end', () => process.exit(0))
}
`
)
if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
else fs.writeFileSync(path.join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'agy.js')}" "$@"\n`, { mode: 0o755 })
process.env.PATH = bin + path.delimiter + process.env.PATH
process.env.FAKE_AGY_LOG = LOG
delete process.env.NODE_OPTIONS

let n = 0
/** 한 번 묻고 { 답, 부른 모델들 } */
async function ask(mode, { model = 'gemini-3.8-flash', text = '안녕 끝표시', during } = {}) {
  process.env.FAKE_AGY = mode
  fs.writeFileSync(LOG, '')
  const reqId = `s${++n}`
  const p = call('ai:chatStream', { reqId, mode: 'free', jobTitle: '', instruction: '', history: [{ role: 'user', content: text }], model: { provider: 'gemini', model, sub: true } })
  if (during) await during(reqId)
  const r = await p
  return { r, models: fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).model) }
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('ai:chatStream'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'gemini', sub_login: { gemini: true }, sub_use_model: true })

  console.log('1. 모델 거절 → 모델 없이 한 번 더')
  let { r, models } = await ask('normal')
  ok(r.ok && r.answer === '기본 답', `답을 받음: ${r.ok ? r.answer : r.error}`)
  ok(models.join('|') === 'gemini-3.8-flash|', `부른 차례: ${JSON.stringify(models)}`)
  ;({ r, models } = await ask('stderr'))
  ok(r.ok && r.answer === '기본 답' && models.length === 2, '거절이 stderr 로만 와도 다시')
  ;({ r, models } = await ask('normal', { text: '가'.repeat(150000) + ' 끝표시' }))
  ok(r.ok && r.answer === '기본 답' && models.length === 2, `긴 질문을 다 읽기 전에 거절해도 이어 받음: ${r.ok ? r.answer : r.error}`)

  console.log('\n2. agy 가 아는 모델은 그대로')
  ;({ r, models } = await ask('normal', { model: 'gemini-4-carbon-medium' }))
  ok(r.ok && r.answer === '기본 답' && models.join('|') === 'gemini-4-carbon-medium', `한 번만: ${JSON.stringify(models)}`)

  console.log('\n3. 다시 하지 않는 경우')
  ;({ r, models } = await ask('login'))
  ok(!r.ok && /로그인되어 있지 않습니다/.test(r.error) && models.length === 1, `미로그인: ${r.error}`)
  ;({ r, models } = await ask('quota'))
  ok(!r.ok && /한도/.test(r.error) && models.length === 1, `한도: ${r.error}`)
  ;({ r, models } = await ask('partial'))
  ok(!r.ok && models.length === 1, '답 글자가 나간 뒤')
  ok(/그대로 넘기기" 를 끄고/.test(r.error) && !/기본값 사용/.test(r.error), `안내는 설정의 체크박스를 끄라고: ${String(r.error).split('\n')[0]}`)
  ;({ r, models } = await ask('hang', {
    during: async (id) => {
      for (let i = 0; i < 200 && !fs.readFileSync(LOG, 'utf8'); i++) await new Promise((f) => setTimeout(f, 50))
      await call('ai:chatStop', id)
    }
  }))
  ok(r.ok && r.stopped && models.length === 1, '사용자가 멈춤')
  ;({ r, models } = await ask('always'))
  ok(!r.ok && models.length === 2, `계속 거절해도 두 번까지만: ${models.length}번`)

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
