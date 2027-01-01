// Gemini 구독(agy)으로 사진 · 스캔 PDF 보내기 — 업무 도우미 · 문서 작업실 · 문서 스캔 · 폴더째 정리. 빌드된 앱의 IPC 로, agy 는 가짜(진짜 구독을 쓰지 않는다).
const path = require('path')
const fs = require('fs')
const { PDFDocument } = require(path.join(__dirname, '../node_modules/pdf-lib'))
const { handlers, next, calls, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const RULES = require('./tsload.cjs').loadShared('ocrPrompt').OCR_OPENAI_RULES
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// 가짜 agy — 질문에 적힌 [첨부 n: 경로] 를 여는 시늉을 하고(FAKE_AGY 에 따라), 본 것을 모두 적는다
const bin = path.join(USER_DATA, 'fakebin')
const LOG = path.join(USER_DATA, 'agy.log')
const BASE = path.join(USER_DATA, 'sub-files')
const SECRET = path.join(USER_DATA, 'secret.txt')
fs.mkdirSync(bin, { recursive: true })
fs.writeFileSync(SECRET, '비밀')
fs.writeFileSync(
  path.join(bin, 'agy.js'),
  `const fs = require('fs')
const a = process.argv.slice(2)
const mode = process.env.FAKE_AGY
const say = (o) => fs.writeSync(1, JSON.stringify(o) + '\\n')
const log = (o) => fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify(o) + '\\n')
const read = (state, Path, D) => say({ event: 'step_update', step_update: { step_index: 2, state, step_type: 'tool', tool_name: 'read_file', tool_info: { parameters: { Path, ...(D ? { DocumentOptions: D } : {}) } } } })
const done = (t) => { log({ end: Date.now() }); say({ event: 'result', result: { status: 'SUCCESS', response: t } }) }
let buf = ''
process.stdin.on('data', (b) => {
  buf += b
  if (!buf.includes('\\n')) return
  const q = JSON.parse(buf).message.content
  const paths = [...q.matchAll(/\\[첨부 \\d+: ([^\\]]+)\\]/g)].map((m) => m[1])
  const nth = fs.readFileSync(process.env.FAKE_AGY_LOG, 'utf8').split('\\n').filter((l) => l.includes('"q"')).length + 1
  log({ q, paths, start: Date.now(), cwd: process.cwd(), ls: fs.readdirSync('.'), tmp: process.env.TEMP, tmpLs: fs.existsSync(process.env.TEMP) ? fs.readdirSync(process.env.TEMP).length : -1, same: paths.map((p) => fs.readFileSync(p).length), settings: fs.readFileSync(a[a.indexOf('--settings') + 1], 'utf8'), agent: fs.readFileSync('.agents/agents/' + a[a.indexOf('--agent') + 1] + '.md', 'utf8'), args: a })
  if (mode === 'hang') return
  if (mode === 'quota2' && nth >= 2) { say({ event: 'result', result: { status: 'ERROR', response: '', error: 'model quota exhausted (429)' } }); return }
  if (mode === 'stray') { read('ACTIVE', process.env.FAKE_SECRET); return }
  if (mode === 'denied') { for (const p of paths) read('ERROR', p); return done('사진에는 나무가 있습니다') }
  if (mode === 'blind') return done('사진에는 나무가 있습니다')
  for (const p of mode === 'last' ? paths.slice(-1) : paths) { read('ACTIVE', p); if (mode === 'guess') read('DONE', '/workspace/x.png'); read('DONE', p, p.endsWith('.pdf') ? (mode === 'half' ? { StartPage: 1, EndPage: 2 } : mode === 'endonly' ? { EndPage: 12 } : { StartPage: 1, EndPage: 10 }) : undefined) }
  const answer = () => {
    if (q.includes('JSON 으로만')) return done(JSON.stringify({ items: { 제목: '읽음' + nth }, note: '' }))
    const m = /전체 \\d+쪽 문서 가운데 (\\d+)~(\\d+)쪽/.exec(q)
    if (/출력해주세요/.test(q)) { let t = '| 페이지 | 이름 | 내용 |\\n|---|---|---|'; for (let i = m ? +m[1] : 1; i <= (m ? +m[2] : 1); i++) t += '\\n| ' + i + ' | 학생' + i + ' | 글' + i + ' |'; return done(t) }
    done('본 답 ' + paths.length)
  }
  // hold — 시험이 놓아 줄 때까지 답하지 않는다 (시간에 기대지 않게)
  if (mode === 'hold') { const t = setInterval(() => { if (fs.existsSync(process.env.FAKE_HOLD)) { clearInterval(t); answer() } }, 30); return }
  setTimeout(answer, +process.env.FAKE_MS || 0)
})
process.stdin.on('end', () => process.exit(0))
`
)
if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
else fs.writeFileSync(path.join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'agy.js')}" "$@"\n`, { mode: 0o755 })
process.env.PATH = bin + path.delimiter + process.env.PATH
process.env.FAKE_AGY_LOG = LOG
process.env.FAKE_SECRET = SECRET
process.env.FAKE_HOLD = path.join(USER_DATA, 'hold-go')
delete process.env.NODE_OPTIONS

const fetched = []
global.fetch = async (url) => {
  fetched.push(String(url))
  return new Response(JSON.stringify({ error: { message: 'x' } }), { status: 400 })
}
const left = () => (fs.existsSync(BASE) ? fs.readdirSync(BASE) : [])
const runs = () => fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const asks = () => runs().filter((x) => x.q)
const mode = (m, ms = 0) => { process.env.FAKE_AGY = m; process.env.FAKE_MS = String(ms); fs.writeFileSync(LOG, '') }
const started = async (n = 1, tries = 200) => { for (let i = 0; i < tries && asks().length < n; i++) await wait(50) }

let n = 0
async function chat(attachments, { text = '이 사진 설명해 줘', during, provider = 'gemini', before = [] } = {}) {
  const reqId = `f${++n}`
  const p = call('ai:chatStream', { reqId, mode: 'free', jobTitle: '', instruction: '', history: [...before, { role: 'user', content: text, attachments }], model: { provider, model: '', sub: true } })
  if (during) await during(reqId)
  const r = await p
  return { r, steps: calls.sent.filter((x) => x.ch === 'ai:chatStep' && x.payload.reqId === reqId).map((x) => x.payload) }
}
/** 첨부가 있는 실행은 이번 폴더의 파일만 열리게 묶였는가 */
function locked(x) {
  const s = JSON.parse(x.settings)
  const d = s.permissions.deny
  return ['command(*)', 'write_file(*)', 'mcp(*)', 'execute_url(*)', 'read_url(*)'].every((v) => d.includes(v)) && !d.includes('read_file(*)') && !s.permissions.allow && s.allowNonWorkspaceAccess === false && /^tools: \[(search_web, )?read_file\]$/m.test(x.agent) && !x.args.some((v) => v.includes('skip-permissions')) && x.args.includes('--sandbox')
}

;(async () => {
  const pdf = async (pages) => {
    const d = await PDFDocument.create()
    for (let i = 0; i < pages; i++) d.addPage([200, 200])
    return Buffer.from(await d.save())
  }
  const dir = path.join(USER_DATA, '김하늘 자료')
  fs.mkdirSync(dir)
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(3000, 2)])
  const P = { png: path.join(dir, '10101 김하늘.png'), heic: path.join(dir, '김하늘.heic'), pdf3: path.join(dir, '김하늘 스캔.pdf'), pdf10: path.join(dir, '김하늘 긴 스캔.pdf'), pdf12: path.join(dir, '김하늘 열두 쪽.pdf') }
  fs.writeFileSync(P.png, png)
  fs.writeFileSync(P.heic, png)
  fs.writeFileSync(P.pdf3, await pdf(3))
  fs.writeFileSync(P.pdf10, await pdf(10))
  fs.writeFileSync(P.pdf12, await pdf(12))
  // 지난번에 갑자기 꺼져 남은 것 — 켤 때 지운다
  fs.mkdirSync(path.join(BASE, 'wd-sub-old', 'work'), { recursive: true })
  fs.writeFileSync(path.join(BASE, 'wd-sub-old', 'work', 'file-1.png'), png)

  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('batch:run'); i++) await wait(50)
  const s = await call('local:load')
  const sub = { ...s, provider: 'gemini', gemini_key: '', openai_key: '', claude_key: '', sub_login: { gemini: true } }
  await call('local:save', sub)
  const [img, scan, heic, scan12] = (await call('chat:attach', [P.png, P.pdf3, P.heic, P.pdf12])).attachments

  console.log('1. 업무 도우미 — 사진 · 스캔 PDF')
  for (let i = 0; i < 40 && left().length; i++) await wait(50)
  ok(!left().length, '지난번에 남은 임시 복사본은 켤 때 지움')
  mode('normal')
  let { r, steps } = await chat([img, scan])
  let x = asks()[0]
  ok(r.ok && r.answer === '본 답 2', `두 파일을 보고 답함: ${r.answer || r.error}`)
  ok(x && x.same.join() === `${png.length},${fs.statSync(P.pdf3).size}` && x.ls.includes('file-1.png') && x.ls.includes('file-2.pdf'), '원본 그대로 · 번호 이름으로 복사')
  ok(x && !x.q.includes('김하늘') && !/전달되지 않았습니다/.test(x.q), '원래 이름(학생 이름)은 넘기지 않음')
  ok(x && locked(x), '읽기만 열고 쓰기 · 명령 · 주소 · MCP 는 막음')
  const deny = x ? JSON.parse(x.settings).permissions.deny : []
  const slash = (p) => p.replace(/\\/g, '/')
  ok([SECRET, dir, path.join(USER_DATA, 'settings.json')].every((p) => deny.includes(`read_file(${slash(p)})`)) && !deny.some((d) => d.startsWith('read_file(') && slash(x.cwd).toLowerCase().startsWith(d.slice(10, -1).toLowerCase() + '/')), '앱 자료 폴더 · 옆 폴더는 막고, 이번 폴더로 가는 길은 막지 않음')
  const mine = x ? path.parse(x.cwd).root[0].toUpperCase() : ''
  ok(process.platform !== 'win32' || ([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].every((d) => deny.includes(`read_file(${d}:/)`) === (d !== mine))), '다른 드라이브는 지금 없는 것까지 통째로 막음')
  ok(x && x.tmp.startsWith(BASE) && x.tmp !== x.cwd && x.tmpLs === 0, 'agy 의 임시 폴더도 이번 실행의 빈 폴더로')
  ok(!left().length, '끝나면 임시 복사본을 지움')
  ok(steps.some((v) => v.id === 'subfiles'), '구독으로 보낸다고 과정 줄에 알림')
  mode('guess')
  ;({ r } = await chat([img]))
  ok(r.ok, '없는 경로를 먼저 짚어 봐도 괜찮음')
  mode('half')
  ;({ r, steps } = await chat([scan]))
  ok(r.ok && steps.some((v) => v.id === 'unread' && v.state === 'warn' && /1쪽/.test(v.detail)), `덜 연 PDF 는 알림: ${steps.find((v) => v.id === 'unread')?.detail}`)
  mode('endonly')
  ;({ r, steps } = await chat([scan12]))
  ok(r.ok && /12쪽\) 가운데 2쪽/.test(steps.find((v) => v.id === 'unread')?.detail ?? ''), `끝 쪽만 적어 열면 그 끝까지의 10쪽만 본 것으로: ${steps.find((v) => v.id === 'unread')?.detail}`)

  console.log('\n1-2. 사진 올린 뒤 이어 묻기')
  const before = [{ role: 'user', content: '이 사진 설명해 줘', attachments: [img] }, { role: 'assistant', content: '나무 사진입니다' }]
  const note = (st) => st.find((v) => v.id === 'unread')?.detail ?? ''
  mode('blind')
  ;({ r, steps } = await chat([], { before, text: '더 짧게' }))
  x = asks()[0]
  ok(r.ok && r.answer && /앞에서 올린 사진 · PDF 1개는/.test(note(steps)), `앞 사진을 다시 열지 않아도 답을 살리고 알림: ${r.answer || r.error}`)
  ok(x.paths.length === 1 && x.same[0] === png.length && /앞 대화에서 올린 첨부\(첨부 1\)는/.test(x.q) && !/이번에 올린 첨부\(/.test(x.q), '앞 사진도 열 수 있게 전하되, 꼭 열라고는 하지 않음')
  mode('normal')
  ;({ r, steps } = await chat([], { before, text: '사진을 다시 보고 알려 줘' }))
  ok(r.ok && !note(steps), '다시 열었으면 알리지 않음')
  mode('blind')
  ;({ r } = await chat([scan], { before, text: '이 PDF 는?' }))
  x = asks()[0]
  ok(!r.ok && /PDF 1개 가운데 1개를 AI 가 열지 못해/.test(r.error) && /이번에 올린 첨부\(첨부 2\)/.test(x.q) && /앞 대화에서 올린 첨부\(첨부 1\)/.test(x.q), `이번에 올린 것을 안 열었으면 거절: ${r.error}`)
  mode('last')
  ;({ r, steps } = await chat([scan], { before, text: '이 PDF 는?' }))
  ok(r.ok && /앞에서 올린 사진 · PDF 1개는/.test(note(steps)), '이번 것만 열어도 답을 살림')
  mode('normal')
  ;({ r } = await chat([heic]))
  ok(r.ok && asks()[0].paths.length === 0 && /JPG · PNG/.test(asks()[0].q) && JSON.parse(asks()[0].settings).permissions.deny.includes('read_file(*)'), 'HEIC 는 빼고 알림 · 첨부가 없으면 읽기 전면 차단')

  console.log('\n2. 전달하지 못했을 때 · 멈추기')
  for (const m of ['blind', 'denied']) {
    mode(m)
    ;({ r } = await chat([img]))
    ok(!r.ok && /열지 못해/.test(r.error) && !left().length, `${m === 'blind' ? '열지 않고 쓴 답' : '막힌 뒤 지어낸 답'}은 버리고 오류: ${r.error}`)
  }
  mode('stray')
  ;({ r } = await chat([img]))
  ok(!r.ok && /다른 파일을 열려고/.test(r.error) && !left().length, `이 PC 의 다른 파일을 열려고 하면 바로 끊음: ${r.error}`)
  mode('quota2')
  fs.writeFileSync(LOG, '{"q":"x"}\n')
  ;({ r } = await chat([img]))
  ok(!r.ok && /한도/.test(r.error) && !left().length, '실패해도 지움')
  mode('hang')
  let seen = 0
  ;({ r } = await chat([img], { during: async (id) => { await started(); seen = left().length; await call('ai:chatStop', id) } }))
  ok(seen === 1 && !left().length && (r.stopped || !r.ok), '멈춰도 지움')
  const write = fs.writeFileSync
  mode('normal')
  fs.writeFileSync = (f, ...a) => { if (/file-1\.png$/.test(String(f))) throw new Error('ENOSPC'); return write(f, ...a) }
  ;({ r } = await chat([img]))
  fs.writeFileSync = write
  ok(!r.ok && /복사본을 만들지 못했습니다/.test(r.error) && !asks().length && !left().length, '복사하지 못하면 부르지 않음')

  console.log('\n3. 문서 작업실 — 쪽 그림 보고 고치기')
  mode('normal')
  let v = await call('studio:visual', { spec: '제목: 계획\n# 목적\n글', pages: [{ mime: 'image/png', data: png.toString('base64') }] })
  ok(v.ok && asks()[0]?.paths.length === 1 && locked(asks()[0]), `쪽 그림을 구독으로: ${v.error || 'ok'}`)
  mode('blind')
  v = await call('studio:visual', { spec: '제목: 계획\n# 목적\n글', pages: [{ mime: 'image/png', data: png.toString('base64') }] })
  ok(!v.ok && /열지 못해/.test(v.error), '보지 못했으면 오류')

  console.log('\n4. 문서 스캔 (세특 스캔 가져오기도 같은 길)')
  const pick = async (p) => (await call('ocr:add', [p])).files[0].id
  mode('normal')
  let a = await call('ocr:run', { tab: 's1', ids: [await pick(P.png)], note: '', model: '' })
  ok(a.ok && /\| 1 \| 학생1 \|/.test(a.text) && asks().length === 1 && locked(asks()[0]), `사진 한 장: ${a.error || '표로 받음'}`)
  mode('normal', 200)
  a = await call('ocr:run', { tab: 's2', ids: [await pick(P.pdf10)], note: '', model: '' })
  let all = runs()
  let over = 0
  let cur = 0
  for (const e of all.flatMap((e) => (e.q ? [[e.start, 1]] : [[e.end, -1]])).sort((p, q) => p[0] - q[0])) over = Math.max(over, (cur += e[1]))
  ok(a.ok && asks().length === 3 && (a.text.match(/학생\d+/g) || []).length === 10, `10쪽은 4쪽씩 세 번: ${asks().length}번 · ${(a.text.match(/학생\d+/g) || []).length}행`)
  ok(over === 1, `한 번에 하나씩 차례로 (함께 ${over})`)
  mode('quota2')
  a = await call('ocr:run', { tab: 's3', ids: [await pick(P.pdf10)], note: '', model: '' })
  ok(a.ok && /학생4/.test(a.text) && /5~8쪽.*한도/.test(a.text) && /9~10쪽 \(아직/.test(a.text) && asks().length === 2, '한도에 걸리면 읽은 데까지 남기고 멈춤')
  mode('hang')
  const job = call('ocr:run', { tab: 's4', ids: [await pick(P.pdf10)], note: '', model: '' })
  await started()
  await call('ocr:cancel', 's4')
  a = await job
  ok(!a.ok && /멈췄습니다/.test(a.error) && asks().length === 1 && !left().length, '멈추기')
  a = await call('ocr:run', { tab: 's5', ids: [await pick(P.heic)], note: '', model: '' })
  ok(!a.ok && /HEIC/.test(a.error), 'HEIC 는 안내')
  mode('normal', 600)
  await Promise.all(['p1', 'p2', 'p3', 'p4'].map(async (t) => call('ocr:run', { tab: t, ids: [await pick(P.png)], note: '', model: '' })))
  over = cur = 0
  for (const e of runs().flatMap((e) => (e.q ? [[e.start, 1]] : [[e.end, -1]])).sort((p, q) => p[0] - q[0])) over = Math.max(over, (cur += e[1]))
  ok(asks().length === 4 && over === 1, `탭 넷을 함께 읽어도 첨부가 있는 agy 는 하나씩 (함께 ${over})`)
  for (const t of ['s1', 's2', 's3', 's4', 'p2', 'p3', 'p4']) await call('ocr:clear', t)
  mode('hold')
  const scanning = call('ocr:run', { tab: 'p1', ids: [await pick(P.png)], note: '', model: '' })
  await started(1, 600)
  const plain = chat([], { text: '안녕' })
  // 둘 다 시작했는데 아직 아무도 답하지 않았으면 함께 도는 것. 그 뒤에 둘 다 놓아 준다
  await started(2, 600)
  const both = asks().length === 2 && !runs().some((e) => e.end)
  fs.writeFileSync(process.env.FAKE_HOLD, '')
  await Promise.all([scanning, plain])
  ok(both, '첨부가 없는 질문은 읽는 동안에도 함께 돈다')
  await call('ocr:clear', 'p1')
  mode('normal')
  a = await call('ocr:run', { tab: 'p1', ids: [await pick(P.png)], note: '', model: 'gpt-6-luna' })
  const plainQ = asks()[0]?.q ?? ''
  await call('ocr:clear', 'p1')
  mode('normal')
  await call('ocr:run', { tab: 'p1', ids: [await pick(P.png)], note: '', model: '' })
  const strip = (q) => q.replace(/\[첨부 1: [^\]]+\]/, '')
  ok(a.ok && !plainQ.includes(RULES) && strip(plainQ) === strip(asks()[0].q), '전에 고른 OpenAI 모델이 남아 있어도 OpenAI 용 지침을 붙이지 않음')

  for (const t of ['s1', 's2', 's3', 's4', 's5', 'p1', 'p2', 'p3', 'p4']) await call('ocr:clear', t)

  console.log('\n5. 폴더째 정리')
  const fold = path.join(USER_DATA, '제출')
  fs.mkdirSync(fold)
  for (const [k, nm] of [['1', '김하늘'], ['2', '이바다'], ['3', '박구름']]) fs.writeFileSync(path.join(fold, `1010${k} ${nm}.png`), png)
  next.open.push([fold])
  const f = await call('batch:pick')
  const students = f.students.map((y) => ({ key: y.key, sid: y.sid, name: y.name, ids: y.files.map((z) => z.id) }))
  const options = { items: ['제목'], style: 'summary', seteuk: false, seteukLength: 200, seteukGuide: '', grade: false, rubric: '', note: '' }
  const batch = async (id, during) => {
    calls.sent.length = 0
    const p = call('batch:run', { job: id, students, options, model: null })
    if (during) await during()
    const res = await p
    const last = {}
    for (const c of calls.sent) if (c.ch === 'batch:progress') last[c.payload.key] = c.payload
    return { res, last: students.map((y) => last[y.key]) }
  }
  mode('normal', 150)
  let b = await batch('b1')
  over = cur = 0
  for (const e of runs().flatMap((e) => (e.q ? [[e.start, 1]] : [[e.end, -1]])).sort((p, q) => p[0] - q[0])) over = Math.max(over, (cur += e[1]))
  ok(b.res.ok && b.last.every((y) => y?.status === 'done') && b.last[0].result.items['제목'].startsWith('읽음'), `세 명 모두: ${b.last.map((y) => y?.status)} ${b.res.error ?? ''}`)
  ok(over === 1 && asks().every((y) => y.paths.length === 1 && locked(y) && !/하늘|바다|구름/.test(y.q)), '한 명씩 차례로 · 이름은 보내지 않음')
  mode('quota2')
  b = await batch('b2')
  ok(!b.res.ok && /한도/.test(b.res.error) && /1명은 그대로/.test(b.res.error) && b.last[0].status === 'done' && b.last[1].status === 'error' && b.last[2].status === 'error' && asks().length === 2, `한도: 읽은 사람은 남기고 멈춤 — ${b.res.error}`)
  mode('hang')
  b = await batch('b3', async () => { await started(); await call('batch:cancel', 'b3') })
  ok(asks().length === 1 && b.last[0].status === 'error' && !b.last[1] && !left().length, '멈추기 · 임시 복사본 지움')

  console.log('\n6. 키가 있으면 지금처럼 키로 · 다른 구독은 그대로 안내')
  ok(!fetched.length, `여기까지 API 로 나간 것 없음 (${fetched.length})`)
  await call('local:save', { ...sub, gemini_key: 'TEST-FAKE-KEY' })
  mode('normal')
  await call('ocr:run', { tab: 'k1', ids: [await pick(P.png)], note: '', model: '' })
  await batch('k2')
  ok(!asks().length && fetched.length >= 2 && fetched.every((u) => u.startsWith('https://generativelanguage.googleapis.com/')), `구독을 켰어도 문서 스캔 · 폴더째 정리는 키로 (${fetched.length}번)`)
  fetched.length = 0
  await call('local:save', { ...sub, openai_key: 'TEST-OA' })
  await call('ocr:run', { tab: 'k3', ids: [await pick(P.png)], note: '', model: '' })
  ok(!asks().length && fetched.length > 0 && fetched.every((u) => u.startsWith('https://api.openai.com/')), 'OpenAI 키만 있어도 키로')
  await call('local:save', { ...sub, sub_login: { claude: true }, provider: 'claude' })
  a = await call('ocr:run', { tab: 'k4', ids: [await pick(P.png)], note: '', model: '' })
  ok(!a.ok && /키가 없습니다/.test(a.error), `Claude 구독만으로는 안 됨: ${a.error}`)
  v = await call('studio:visual', { spec: '제목: 계획', pages: [{ mime: 'image/png', data: png.toString('base64') }], model: { provider: 'claude', model: 'sonnet', sub: true } })
  ok(!v.ok && /Claude 구독 로그인으로는 그림을/.test(v.error), 'Claude 구독의 그림은 지금처럼 안내')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
