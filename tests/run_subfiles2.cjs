// ChatGPT(codex) · Claude(claude) 구독으로 사진 · 스캔 PDF 보내기 (3.9.16~) — 업무 도우미 · 문서 작업실 · 문서 스캔 · 폴더째 정리.
// 빌드된 앱의 IPC 로, codex · claude 는 가짜(진짜 구독을 쓰지 않는다). PDF 쪽 그림은 화면(pdf.js) 대신 시험이 그려 준 셈 친다.
const path = require('path')
const fs = require('fs')
const { PDFDocument } = require(path.join(__dirname, '../node_modules/pdf-lib'))
const { handlers, next, calls, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const bin = path.join(USER_DATA, 'fakebin')
const LOG = path.join(USER_DATA, 'cli.log')
const BASE = path.join(USER_DATA, 'sub-files')
fs.mkdirSync(bin, { recursive: true })
// 가짜 codex · claude — 받은 인수 · 질문 · 그림을 적고, 표(OCR) · JSON(폴더째 정리) · 글로 답한다
const body = (who) => `const fs = require('fs')
const a = process.argv.slice(2)
const log = (o) => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ who: '${who}', ...o }) + '\\n')
let buf = ''
process.stdin.on('data', (b) => (buf += b))
process.stdin.on('end', () => {
  let q = buf, pics = []
  if ('${who}' === 'claude' && a.includes('--input-format')) {
    const m = JSON.parse(buf.trim().split('\\n')[0]).message
    q = m.content.filter((c) => c.type === 'text').map((c) => c.text).join('')
    pics = m.content.filter((c) => c.type === 'image').map((c) => c.source.media_type)
  }
  const images = a.filter((x) => x.startsWith('--image=')).map((x) => x.slice(8))
  if ('${who}' === 'codex') pics = images.map((p) => (fs.existsSync(p) ? p.split('.').pop() : 'missing'))
  log({ args: a, q, pics, cwd: process.cwd() })
  if ('${who}' === 'codex' && process.env.FAKE_MODE === 'oldflags' && a.some((x) => x === '--ephemeral' || x === '--disable')) { process.stderr.write("error: unexpected argument '--ephemeral' found\\n"); process.exit(2) }
  let t = '본 그림 ' + pics.length
  const m = /전체 \\\\d+쪽 문서 가운데 (\\\\d+)~(\\\\d+)쪽/.exec(q)
  if (/출력해주세요/.test(q)) { t = '| 페이지 | 이름 | 내용 |\\n|---|---|---|'; for (let i = m ? +m[1] : 1; i <= (m ? +m[2] : 1); i++) t += '\\n| ' + i + ' | 학생' + i + ' | 글' + i + ' |' }
  else if (/JSON/.test(q)) t = JSON.stringify({ items: { 제목: '읽음' }, note: '' })
  if ('${who}' === 'claude') process.stdout.write(JSON.stringify({ type: 'result', result: t }) + '\\n')
  else process.stdout.write(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: t } }) + '\\n')
})
`
for (const [name, who] of [['codex', 'codex'], ['claude', 'claude']]) {
  fs.writeFileSync(path.join(bin, `${name}.js`), body(who))
  if (process.platform === 'win32') fs.writeFileSync(path.join(bin, `${name}.cmd`), `@"${process.execPath}" "%~dp0${name}.js" %*\r\n`)
  else fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, `${name}.js`)}" "$@"\n`, { mode: 0o755 })
}
process.env.PATH = bin + path.delimiter + process.env.PATH
process.env.FAKE_LOG = LOG
process.env.ORBIT_NO_SAVED_PATH = '1'
delete process.env.NODE_OPTIONS

const fetched = []
global.fetch = async (url) => {
  fetched.push(String(url))
  return new Response(JSON.stringify({ error: { message: 'x' } }), { status: 400 })
}
const runs = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const reset = (m = '') => { process.env.FAKE_MODE = m; fs.writeFileSync(LOG, '') }
const left = () => (fs.existsSync(BASE) ? fs.readdirSync(BASE) : [])

// 화면 대신 — 쪽 그림 부탁(sub:raster)에 가짜 JPG 로 답한다
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, 1)])
const answered = new Set()
let rasterAsks = 0
const painter = setInterval(async () => {
  for (const c of calls.sent) {
    if (c.ch !== 'sub:raster' || answered.has(c.payload.id)) continue
    answered.add(c.payload.id)
    rasterAsks++
    const pages = (await PDFDocument.load(Buffer.from(c.payload.data))).getPageCount()
    await call('sub:rasterDone', c.payload.id, { images: Array.from({ length: Math.min(pages, c.payload.max) }, () => new Uint8Array(jpg)), pages })
  }
}, 20)

;(async () => {
  const pdf = async (pages) => {
    const d = await PDFDocument.create()
    for (let i = 0; i < pages; i++) d.addPage([200, 200])
    return Buffer.from(await d.save())
  }
  const dir = path.join(USER_DATA, '김하늘 자료')
  fs.mkdirSync(dir)
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(3000, 2)])
  const P = { png: path.join(dir, '10101 김하늘.png'), pdf3: path.join(dir, '김하늘 스캔.pdf'), pdf25: path.join(dir, '김하늘 긴 스캔.pdf') }
  fs.writeFileSync(P.png, png)
  fs.writeFileSync(P.pdf3, await pdf(3))
  fs.writeFileSync(P.pdf25, await pdf(25))

  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('batch:run'); i++) await wait(50)
  const s = await call('local:load')
  const base = { ...s, gemini_key: '', openai_key: '', claude_key: '' }
  const [img, scan, long] = (await call('chat:attach', [P.png, P.pdf3, P.pdf25])).attachments
  let n = 0
  const chat = async (attachments, provider) => {
    const reqId = `c${++n}`
    const r = await call('ai:chatStream', { reqId, mode: 'free', jobTitle: '', instruction: '', history: [{ role: 'user', content: '이 자료 설명해 줘', attachments }], model: { provider, model: '', sub: true } })
    return { r, steps: calls.sent.filter((x) => x.ch === 'ai:chatStep' && x.payload.reqId === reqId).map((x) => x.payload) }
  }

  console.log('1. 업무 도우미 — ChatGPT 구독(codex)')
  await call('local:save', { ...base, provider: 'openai', sub_login: { openai: true } })
  reset()
  let { r, steps } = await chat([img, scan], 'openai')
  let x = runs()[0]
  ok(r.ok && r.answer === '본 그림 4', `사진 1장 + PDF 3쪽 = 그림 4장: ${r.answer || r.error}`)
  ok(x && x.pics.join() === 'png,jpg,jpg,jpg', `그림은 --image 로, 도는 동안 파일이 있음 (${x?.pics})`)
  ok(x && x.args.includes('--ephemeral') && x.args.join(' ').includes('--disable shell_tool') && x.args.join(' ').includes('--disable unified_exec'), '기록을 남기지 않고 명령 실행 도구를 끔')
  ok(x && x.args.slice(-2).join(' ') === '-- -', '질문은 표준입력으로 (그림 인수가 질문을 삼키지 않게 -- 뒤에)')
  ok(x && x.q.includes('[첨부 1: 그림 1]') && x.q.includes('[첨부 2: 그림 2~4 (PDF 3쪽 가운데 1~3쪽)]') && !x.q.includes('read_file'), '질문에 어느 첨부가 몇 번째 그림인지 적음')
  ok(x && !x.q.includes('김하늘'), '원래 이름(학생 이름)은 넘기지 않음')
  ok(!left().length, '끝나면 그림 임시 복사본을 지움')
  ok(steps.some((v) => v.id === 'subfiles' && /Codex/.test(v.label)), `과정 줄에 알림: ${steps.find((v) => v.id === 'subfiles')?.label}`)
  reset()
  ;({ r } = await chat([], 'openai'))
  ok(r.ok && runs().length === 1 && runs()[0].args.includes('--ephemeral') && !runs()[0].args.includes('--disable') && !runs()[0].pics.length, '글만 물을 때도 기록은 남기지 않음 (도구는 그대로)')
  reset('oldflags')
  ;({ r } = await chat([img], 'openai'))
  ok(r.ok && runs().length === 2 && !runs()[1].args.includes('--ephemeral') && runs()[1].pics.join() === 'png', '예전 codex 가 새 선택을 모르면 빼고 한 번 더')
  reset()
  ;({ r, steps } = await chat([long], 'openai'))
  ok(r.ok && r.answer === '본 그림 20' && steps.some((v) => v.id === 'unread' && /21~25쪽/.test(v.detail)), `그림 20장까지, 못 보낸 쪽은 알림: ${steps.find((v) => v.id === 'unread')?.detail}`)

  console.log('\n2. 업무 도우미 — Claude 구독(claude)')
  await call('local:save', { ...base, provider: 'claude', sub_login: { claude: true } })
  reset()
  ;({ r, steps } = await chat([img, scan], 'claude'))
  x = runs()[0]
  ok(r.ok && r.answer === '본 그림 4', `그림 4장을 질문에 실음: ${r.answer || r.error}`)
  ok(x && x.pics.join() === 'image/png,image/jpeg,image/jpeg,image/jpeg', `그림 형식 (${x?.pics})`)
  ok(x && x.args.includes('--no-session-persistence') && x.args.some((v) => v.startsWith('--disallowedTools=') && v.includes('Read')) && x.args.join(' ').includes('--input-format stream-json'), '기록을 남기지 않고 파일 읽기 도구는 막은 채로 stream-json 으로')
  ok(!left().length && !fs.existsSync(path.join(x?.cwd ?? '', 'file-1.png')), 'Claude 는 그림을 파일로 두지 않음')
  reset()
  let v = await call('studio:visual', { spec: '제목: 계획\n# 목적\n글', pages: [{ mime: 'image/png', data: png.toString('base64') }], model: { provider: 'claude', model: 'sonnet', sub: true } })
  ok(v.ok && runs()[0]?.pics.length === 1, `문서 작업실 쪽 그림도 Claude 구독으로: ${v.error || 'ok'}`)

  console.log('\n3. 문서 스캔 — 키 없이 Claude 구독만')
  const pick = async (p) => (await call('ocr:add', [p])).files[0].id
  reset()
  let a = await call('ocr:run', { tab: 'o1', ids: [await pick(P.png)], note: '', model: '' })
  ok(a.ok && /\| 1 \| 학생1 \|/.test(a.text) && runs()[0]?.who === 'claude', `사진 한 장: ${a.error || '표로 받음'}`)
  reset()
  a = await call('ocr:run', { tab: 'o2', ids: [await pick(P.pdf3)], note: '', model: 'sub:claude' })
  ok(a.ok && runs().every((y) => y.who === 'claude' && y.pics.every((m) => m === 'image/jpeg')), `PDF 는 쪽 그림으로: ${a.error || 'ok'}`)
  await call('local:save', { ...base, provider: 'gemini', sub_login: { claude: true, openai: true } })
  reset()
  a = await call('ocr:run', { tab: 'o3', ids: [await pick(P.png)], note: '', model: 'sub:openai' })
  ok(a.ok && runs()[0]?.who === 'codex', '고른 구독(ChatGPT)으로')
  for (const t of ['o1', 'o2', 'o3']) await call('ocr:clear', t)

  console.log('\n4. 폴더째 정리 — 키 없이 ChatGPT 구독만')
  await call('local:save', { ...base, provider: 'openai', sub_login: { openai: true } })
  const fold = path.join(USER_DATA, '제출')
  fs.mkdirSync(fold)
  for (const [k, nm] of [['1', '김하늘'], ['2', '이바다']]) fs.writeFileSync(path.join(fold, `1010${k} ${nm}.png`), png)
  next.open.push([fold])
  const f = await call('batch:pick')
  const students = f.students.map((y) => ({ key: y.key, sid: y.sid, name: y.name, ids: y.files.map((z) => z.id) }))
  const options = { items: ['제목'], style: 'summary', seteuk: false, seteukLength: 200, seteukGuide: '', grade: false, rubric: '', note: '' }
  reset()
  calls.sent.length = 0
  const res = await call('batch:run', { job: 'b1', students, options, model: null })
  const last = {}
  for (const c of calls.sent) if (c.ch === 'batch:progress') last[c.payload.key] = c.payload
  ok(res.ok && students.every((y) => last[y.key]?.status === 'done') && runs().length === 2 && runs().every((y) => y.who === 'codex' && y.pics.length === 1 && !/하늘|바다/.test(y.q)), `두 명 모두 codex 로: ${students.map((y) => last[y.key]?.status)} ${res.error ?? ''}`)

  ok(!fetched.length, `API 로 나간 것 없음 (${fetched.length})`)
  ok(rasterAsks > 0, `PDF 쪽 그림은 화면에 부탁함 (${rasterAsks}번)`)
  clearInterval(painter)
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
