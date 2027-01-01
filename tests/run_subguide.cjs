// 구독 연결 안내 팝업이 기대는 것 (3.9.15~) — 켜 둔 채로 설치 → 로그인 → 켜기. 빌드된 앱의 IPC 로, agy 는 가짜(진짜 구독을 쓰지 않는다).
const path = require('path')
const fs = require('fs')
const { handlers, USER_DATA } = global.__it
const { loadShared } = require('./tsload.cjs')
const G = loadShared('subguide')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
if (process.platform !== 'win32') { console.log('윈도우에서만 봅니다'); process.exit(0) }

// 이 PC 에 진짜로 깔린 프로그램이 잡히지 않게 집 · PATH 를 모두 임시 폴더로
const home = path.join(USER_DATA, 'home')
const local = path.join(home, 'AppData', 'Local')
const dir = path.join(local, 'agy', 'bin')
const IN = path.join(home, 'signed-in')
fs.mkdirSync(home, { recursive: true })
Object.assign(process.env, { USERPROFILE: home, HOME: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: local, PATH: 'C:\\Windows\\System32;C:\\Windows', FAKE_IN: IN })
delete process.env.NODE_OPTIONS
let web = 0
global.fetch = async () => { web++; throw new Error('막음') }

const install = () => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'agy.js'), `const fs=require('fs');const a=process.argv.slice(2);const inn=fs.existsSync(process.env.FAKE_IN)
if(a[0]==='usage'){if(!inn){console.error('not logged in');process.exit(1)}console.log('Gemini Five Hour Limit 80%');process.exit(0)}
if(a[0]==='models'){console.log('Gemini Carbon (Medium)');process.exit(0)}
let b='';process.stdin.on('data',(x)=>{b+=x;if(b.includes('\\n'))console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:'연결 확인'}}))});process.stdin.on('end',()=>process.exit(0))`)
  fs.writeFileSync(path.join(dir, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 200 && !handlers.has('sub:status'); i++) await new Promise((r) => setTimeout(r, 50))

  console.log('1. 프로그램이 없을 때')
  let all = await Promise.all(['gemini', 'openai', 'claude'].map((p) => call('sub:status', p)))
  ok(all.every((s) => !s.installed && G.needsGuide(s) && G.startStep(s, false) === 'ready'), '세 서비스 모두 안내가 저절로 열리고 준비부터')
  ok((await call('sub:login', 'gemini')).ok === false, '없는 프로그램의 로그인 창은 열지 않음')

  console.log('\n2. 켜 둔 채로 설치하면')
  install()
  let s = await call('sub:status', 'gemini')
  ok(s.installed && s.path.toLowerCase().startsWith(dir.toLowerCase()), '다시 켜지 않아도 AppData\\Local\\agy\\bin 에서 찾음')
  ok(s.loggedIn === false && G.startStep(s, false) === 'login', '로그인 단계가 열림')

  console.log('\n3. 로그인하고 켜기')
  fs.writeFileSync(IN, '')
  s = await call('sub:status', 'gemini')
  ok(s.loggedIn === true && G.startStep(s, false) === 'on' && !G.needsGuide(s), '켜기 단계가 열리고 저절로 열리지는 않음')
  const l = await call('local:load')
  await call('local:save', { ...l, provider: 'openai', sub_login: { ...(l.sub_login ?? {}), gemini: true }, sub_use_model: false })
  const r = await call('ai:test', 'gemini')
  ok(r.ok && /구독 로그인/.test(r.message), `기본 서비스가 아니어도 그 구독으로 연결 확인 — ${r.message}`)
  ok((await call('local:load')).provider === 'openai', '연결 확인이 기본 서비스를 바꾸지 않음')
  ok(web === 0, '인터넷 주소를 부르지 않음')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})()
