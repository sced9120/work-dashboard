// 구독용 모델 목록(sub:models) · 구독용 이름이 API 로 새지 않음 · 3.9.14 모델 올리기 — 빌드된 앱의 IPC 로. agy 는 가짜, 바깥 요청은 가로챈다.
const path = require('path')
const fs = require('fs')
const { handlers, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const sfile = path.join(USER_DATA, 'settings.json')

// 가짜 agy — models 는 FAKE_MODELS 에 따라, 물으면 받은 --model 을 답으로
const bin = path.join(USER_DATA, 'fakebin')
const LOG = path.join(USER_DATA, 'agy.log')
fs.mkdirSync(bin, { recursive: true })
fs.writeFileSync(
  path.join(bin, 'agy.js'),
  `const fs = require('fs')
const a = process.argv.slice(2)
fs.appendFileSync(process.env.FAKE_AGY_LOG, a[0] + '\\n')
if (a[0] === 'models') {
  if (process.env.FAKE_MODELS === 'fail') { console.error('not logged in'); process.exit(1) }
  for (const m of ['gemini-5-xenon', 'gemini-4-neon', 'gemini-4-carbon', 'claude-opus-5-5']) for (const e of ['high', 'low']) console.log(m + '-' + e + '\\tName (' + e + ')')
  process.exit(0)
}
const i = a.indexOf('--model')
process.stdin.once('data', () => {
  console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'model=' + (i < 0 ? '' : a[i + 1]) } }))
})
process.stdin.on('end', () => process.exit(0))
`
)
if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
else fs.writeFileSync(path.join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'agy.js')}" "$@"\n`, { mode: 0o755 })
process.env.PATH = bin + path.delimiter + process.env.PATH
process.env.FAKE_AGY_LOG = LOG
delete process.env.NODE_OPTIONS
const asked = () => fs.readFileSync(LOG, 'utf8').split('\n').filter((l) => l === 'models').length

const log = []
global.fetch = async (url, opts = {}) => {
  const body = JSON.parse(opts.body)
  log.push({ url: String(url), model: body.model })
  const sse = String(url).includes('anthropic')
    ? 'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"답"}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n'
    : 'data: {"candidates":[{"content":{"parts":[{"text":"답"}]},"finishReason":"STOP"}]}\n\n'
  return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
let n = 0
const ask = (model) => call('ai:chatStream', { reqId: `m${++n}`, mode: 'free', jobTitle: '', instruction: '', history: [{ role: 'user', content: '안녕' }], ...(model ? { model } : {}) })

;(async () => {
  fs.writeFileSync(LOG, '')
  fs.writeFileSync(sfile, JSON.stringify({ models_rev: 3, provider: 'gemini', openai_model: 'gpt-6.1-sol', gemini_model: 'gemini-4-argon', claude_model: 'claude-opus-5-5', exaone_model: 'k-exaone_v2.5', feature_models: { chat: { provider: 'gemini', model: 'gemini-4-argon' }, summary: { provider: 'exaone', model: 'k-exaone_v2.5' } } }))
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('sub:models'); i++) await new Promise((r) => setTimeout(r, 50))

  console.log('1. 3.9.13 설정을 한 번 올림')
  let s = await call('local:load')
  ok(s.openai_model === 'gpt-6.2-sol' && s.gemini_model === 'gemini-3.8-flash' && s.claude_model === 'claude-opus-5-6' && s.exaone_model === 'k-exaone', `${s.openai_model} · ${s.gemini_model} · ${s.claude_model} · ${s.exaone_model}`)
  ok(s.feature_models.chat.model === 'gemini-3.8-flash' && s.feature_models.summary.model === 'k-exaone', '화면별 선택도')

  console.log('\n2. 목록')
  process.env.FAKE_MODELS = 'fail'
  ok((await call('sub:models', 'gemini')).join() === 'gemini-4-neon,gemini-helium,gemini-4-hydrogen', 'agy 가 실패하면 내장 목록')
  ok((await call('sub:models', 'gemini')).length === 3 && asked() === 1, '실패한 뒤 잠시는 다시 묻지 않음')
  process.env.FAKE_MODELS = ''
  const now = Date.now
  Date.now = () => now() + 6 * 60 * 1000
  const two = await Promise.all([call('sub:models', 'gemini'), call('sub:models', 'gemini')])
  ok(two.every((l) => l.join() === 'gemini-5-xenon,gemini-4-neon') && asked() === 2, `agy 목록을 따라감 · 함께 물어도 한 번: ${two[0]}`)
  await call('sub:models', 'gemini')
  ok(asked() === 2, '받은 목록은 들고 있음')
  Date.now = now
  ok((await call('sub:models', 'claude')).join() === 'opus,sonnet,haiku,fable' && (await call('sub:models', 'openai')).length === 0, 'Claude 별칭 · Codex 는 없음')

  console.log('\n3. 구독용 선택은 따로')
  await call('local:save', { ...s, gemini_key: 'TEST-GEM', claude_key: 'TEST-CLA', sub_login: { gemini: true }, sub_use_model: true, sub_models: { gemini: 'gemini-4-hydrogen' }, sub_feature_models: { chat: { provider: 'gemini', model: 'gemini-5-xenon' } } })
  s = await call('local:load')
  ok(s.gemini_model === 'gemini-3.8-flash' && s.feature_models.chat.model === 'gemini-3.8-flash' && s.sub_models.gemini === 'gemini-4-hydrogen' && s.gemini_key === 'TEST-GEM', 'API 용 모델과 키는 그대로')
  let r = await ask()
  ok(r.ok && r.answer === 'model=gemini-5-xenon' && log.length === 0, `구독에서 고른 모델로: ${r.answer || r.error}`)
  r = await ask({ provider: 'gemini', model: 'gemini-3.8-flash' })
  ok(r.answer === 'model=gemini-4-hydrogen', `열려 있던 화면의 API 이름은 구독용 기본으로: ${r.answer}`)
  await call('local:save', { ...s, sub_use_model: false })
  r = await ask()
  ok(r.answer === 'model=', '넘기기를 끄면 모델을 넘기지 않음')

  console.log('\n4. 구독을 끄면 API 로 새지 않음')
  await call('local:save', { ...s, sub_login: {} })
  await ask()
  ok(log.at(-1).url.includes('/models/gemini-3.8-flash:'), '저장된 선택 → API 용')
  await ask({ provider: 'gemini', model: 'gemini-5-xenon', sub: true })
  ok(log.at(-1).url.includes('/models/gemini-3.8-flash:'), '화면이 들고 있던 구독 이름 → API 용')
  await ask({ provider: 'claude', model: 'sonnet' })
  ok(log.at(-1).model === 'claude-opus-5-6', `Claude 별칭 → ${log.at(-1).model}`)

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
