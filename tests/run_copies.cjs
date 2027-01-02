// 구독 프로그램 사본 (3.9.16~) — 오르빗이 만든 agy 대화만 적어 두고, 크기를 재고, 기준을 넘으면 알리고, 누르면 그것만 agy 의 명령으로 지운다.
// 사용자 폴더(HOME)는 임시 폴더로 바꾸고, agy 는 가짜다(진짜 사본 · 로그인 정보를 건드리지 않는다).
const path = require('path')
const fs = require('fs')
const { handlers, calls, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const HOME = path.join(USER_DATA, 'home')
const AG = path.join(HOME, '.gemini', 'antigravity-cli')
process.env.HOME = HOME
process.env.USERPROFILE = HOME
fs.mkdirSync(path.join(AG, 'conversations'), { recursive: true })
fs.mkdirSync(path.join(AG, 'brain', 'user-own-conv-1'), { recursive: true })
// 로그인 정보 · 설정 자리 — 재지도 지우지도 않아야 한다
fs.writeFileSync(path.join(HOME, '.gemini', 'oauth_creds.json'), '{"token":"x"}')
fs.writeFileSync(path.join(AG, 'settings.json'), '{}')
// 사용자가 agy 를 직접 쓴 대화
fs.writeFileSync(path.join(AG, 'conversations', 'user-own-conv-1.db'), Buffer.alloc(2000, 1))
fs.writeFileSync(path.join(AG, 'brain', 'user-own-conv-1', 'a.png'), Buffer.alloc(3000, 1))

const bin = path.join(USER_DATA, 'fakebin')
const LOG = path.join(USER_DATA, 'agy.log')
fs.mkdirSync(bin, { recursive: true })
fs.writeFileSync(
  path.join(bin, 'agy.js'),
  `const fs = require('fs'), path = require('path')
const a = process.argv.slice(2)
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(a) + '\\n')
const AG = ${JSON.stringify(AG)}
if (a[0] === 'conversations' && a[1] === 'clean') {
  for (const id of a.slice(2).filter((x) => !x.startsWith('-'))) { fs.rmSync(path.join(AG, 'conversations', id + '.db'), { force: true }); fs.rmSync(path.join(AG, 'brain', id), { recursive: true, force: true }) }
  process.exit(0)
}
let n = 0
process.stdin.on('data', () => {
  n++
  // 대화 하나 — 번호를 답에 적는 판과 적지 않는 판(파일만 새로 생김)을 번갈아
  const id = 'orbit-conv-' + process.env.FAKE_N
  fs.writeFileSync(path.join(AG, 'conversations', id + '.db'), Buffer.alloc(4000, 2))
  fs.mkdirSync(path.join(AG, 'brain', id), { recursive: true })
  fs.writeFileSync(path.join(AG, 'brain', id, 'file.pdf'), Buffer.alloc(5000, 3))
  const res = { status: 'SUCCESS', response: '답' }
  if (process.env.FAKE_SAY === '1') res.conversation_id = id
  process.stdout.write(JSON.stringify({ event: 'result', result: res }) + '\\n')
})
process.stdin.on('end', () => process.exit(0))
`
)
if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
else fs.writeFileSync(path.join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'agy.js')}" "$@"\n`, { mode: 0o755 })
process.env.PATH = bin + path.delimiter + process.env.PATH
process.env.FAKE_LOG = LOG
delete process.env.NODE_OPTIONS
global.fetch = async () => new Response('{}', { status: 400 })

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('copies:info'); i++) await wait(50)
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'gemini', gemini_key: '', openai_key: '', claude_key: '', sub_login: { gemini: true } })
  let k = 0
  const chat = async (say) => {
    process.env.FAKE_N = String(++k)
    process.env.FAKE_SAY = say ? '1' : '0'
    return call('ai:chatStream', { reqId: `q${k}`, mode: 'free', jobTitle: '', instruction: '', history: [{ role: 'user', content: '안녕' }], model: { provider: 'gemini', model: '', sub: true } })
  }

  console.log('1. 오르빗이 만든 대화만 적어 둠')
  let r = await chat(true)
  ok(r.ok, `답을 받음: ${r.error || r.answer}`)
  r = await chat(false)
  ok(r.ok, '대화 번호를 적지 않는 판도')
  let info = await call('copies:info')
  ok(info.count === 2 && info.others === 1, `오르빗 것 2개 · 사용자 것 1개 (${info.count} · ${info.others})`)
  ok(info.mine === 2 * 9000 && info.total === 2 * 9000 + 5000, `크기: 오르빗 ${info.mine} · 전체 ${info.total}`)
  ok(info.limitMb === 1024 && !info.over, '기본 기준 1GB, 아직 넘지 않음')

  console.log('\n2. 기준을 넘으면 한 번 알림')
  fs.truncateSync(path.join(AG, 'conversations', 'orbit-conv-1.db'), 600 * 1024 * 1024)
  await call('local:save', { ...(await call('local:load')), copies_limit_mb: 500 })
  calls.sent.length = 0
  info = await call('copies:check')
  await call('copies:check')
  ok(info.over && calls.sent.filter((c) => c.ch === 'copies:over').length === 1, '넘었다고 한 번만 알림')
  await call('local:save', { ...(await call('local:load')), copies_limit_mb: 12345 })
  ok((await call('copies:info')).limitMb === 1024, '정해 둔 값이 아니면 1GB')
  await call('local:save', { ...(await call('local:load')), copies_limit_mb: 0 })
  ok(!(await call('copies:info')).over, '알리지 않기(0)')

  console.log('\n3. 누르면 오르빗 것만 agy 의 명령으로 비움')
  fs.writeFileSync(LOG, '')
  const c = await call('copies:clean')
  const cleanArgs = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((a) => a[1] === 'clean') ?? []
  ok(c.ok && c.freed > 600 * 1024 * 1024, `비움 (${c.error || c.freed})`)
  ok(cleanArgs.includes('orbit-conv-1') && cleanArgs.includes('orbit-conv-2') && !cleanArgs.includes('user-own-conv-1') && cleanArgs.at(-1) === '--yes', `지운 것: ${cleanArgs.join(' ')}`)
  ok(fs.existsSync(path.join(AG, 'conversations', 'user-own-conv-1.db')) && fs.existsSync(path.join(AG, 'brain', 'user-own-conv-1', 'a.png')), '사용자가 직접 쓴 대화는 그대로')
  ok(fs.existsSync(path.join(HOME, '.gemini', 'oauth_creds.json')) && fs.existsSync(path.join(AG, 'settings.json')), '로그인 정보 · 설정은 그대로')
  info = await call('copies:info')
  ok(info.count === 0 && info.mine === 0 && info.others === 1, '비운 뒤 오르빗 것 0')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
