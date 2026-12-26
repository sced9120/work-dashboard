// 학교 서버 연결 — 가짜 서버로: 연결 · 받기 · 완료 · 끊김 · 저장 파일 · 이수증 (빌드한 main)
const http = require('http')
const fs = require('fs')
const path = require('path')
const os = require('os')
const { USER_DATA, handlers, calls, next } = global.__it
let fail = 0
const ok = (v, m) => {
  console.log(`${v ? '✓' : '✗'} ${m}`)
  if (!v) fail = 1
}
const today = new Date().toLocaleDateString('sv')
const item = { id: 'i1', title: '자료 제출', note: '', date: today, time: '', leads: ['d0'], owner: '김하나', own: false, receiving: true, done: false, closed: false, total: 1, doneCount: 0 }
let out = false
let oldServer = false
const cell = (period, cls, extra) => ({ period, classes: [cls], subjects: ['수학'], block: '', changed: false, ...extra })
const week = { ready: true, days: 5, times: ['08:40', '09:40'], length: 50, week: [[cell(1, '1-1')], [cell(2, '1-2')], [], [], []], dates: [{ date: today, off: false, lessons: [cell(2, '1-3', { teacher: '박다른' })] }] }
const got = []
const server = http.createServer((q, r) => {
  let b = ''
  q.on('data', (x) => (b += x))
  q.on('end', () => {
    const body = b ? JSON.parse(b) : null
    got.push({ url: q.url, method: q.method, auth: q.headers.authorization, origin: q.headers.origin, body })
    const reply = (s, o) => (r.writeHead(s, { 'Content-Type': 'application/json' }), r.end(JSON.stringify(o)))
    const view = { alerts: item.done ? [] : [{ key: 'k1', id: 'i1', title: item.title, owner: item.owner, dateText: '오늘', when: '오늘', over: false, acked: false }], items: [item] }
    if (q.url === '/api/agent/connect') return body.code === 'ABCD2345' ? reply(200, { token: 'T'.repeat(43), name: '이두리' }) : reply(401, { error: '연결 번호가 맞지 않습니다.' })
    if (out || q.headers.authorization !== `Bearer ${'T'.repeat(43)}`) return reply(401, { error: '연결이 끊어졌습니다.' })
    if (q.url === '/api/agent/me') return reply(200, { me: 'T2', name: '이두리', ...view, people: [{ id: 'T1', name: '김하나', dept: '교무부' }] })
    if (q.url === '/api/agent/timetable' && !oldServer) return reply(200, week)
    if (q.url === '/api/agent/done') return (item.done = body.done), reply(200, { id: 'i1', ...view, alerts: [] })
    if (q.url === '/api/agent/training/me') return reply(200, { collections: [{ id: 'c1', title: '안전 연수', courses: [{ id: 'x', name: '가' }], myFiles: [] }] })
    if (q.url === '/api/agent/training/upload') return reply(200, { path: 'a/b.pdf' })
    reply(404, { error: '없음' })
  })
})
const call = (ch, ...a) => handlers.get(ch)({}, ...a)
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  require('../out/main/index.js')
  await new Promise((r) => setTimeout(r, 1200))
  ok((await call('campus:state')).connected === false && !got.length, '연결하지 않으면 아무 데도 묻지 않는다')
  ok((await call('campus:connect', `${base}#WRNG2345`)).error.includes('맞지'), '틀린 번호는 서버의 말을 그대로')
  const r = await call('campus:connect', `${base}#ABCD2345`)
  ok(r.ok && r.data.name === '이두리' && r.data.items.length === 1 && r.data.people.length === 1, '연결하면 바로 받는다')
  ok(r.data.tt.week[0][0].cls === '1-1' && r.data.tt.dates[0].lessons[0].p === 1 && !JSON.stringify(r.data.tt).includes('박다른'), '내 시간표를 받고, 모르는 값은 버린다')
  const con = got.filter((g) => g.url === '/api/agent/connect').pop()
  ok(con.origin === base && Object.keys(con.body).sort().join() === 'code,name', '연결할 때 보내는 것은 번호와 PC 이름뿐')
  ok(calls.notes.some((n) => JSON.stringify(n).includes('자료 제출')), '윈도우 알림을 띄운다')
  const before = calls.notes.length
  await call('campus:refresh')
  ok(got.filter((g) => g.url === '/api/agent/timetable').length === 1, '시간표는 1분마다 묻지 않는다')
  ok(calls.notes.length === before, '같은 알림은 다시 띄우지 않는다')
  const raw = fs.readFileSync(path.join(USER_DATA, 'campus.json'), 'utf8')
  ok(JSON.parse(raw).enc ? !raw.includes('T'.repeat(43)) : true, '열쇠를 그대로 적어 두지 않는다')
  const done = await call('campus:act', 'done', { id: 'i1', done: true })
  ok(done.ok && done.data.items[0].done && done.data.people.length === 1, '완료를 보내고 사람 목록은 남는다')
  ok(!(await call('campus:act', 'training/delete', {})).ok, '정한 일 말고는 보내지 않는다')
  const pdf = path.join(os.tmpdir(), `wd-campus-${process.pid}.pdf`)
  fs.writeFileSync(pdf, '%PDF-1.4 시험')
  next.open.push([pdf])
  const up = await call('campus:submit', 'c1', ['x'])
  ok(up.ok && got.some((g) => g.url.endsWith('/upload') && Buffer.from(g.body.file, 'base64').toString().startsWith('%PDF-')), '이수증을 낸다')
  fs.writeFileSync(pdf, 'PK 아님')
  next.open.push([pdf])
  ok(!(await call('campus:submit', 'c1', ['x'])).ok, 'PDF 가 아니면 보내지 않는다')
  fs.rmSync(pdf)
  oldServer = true
  const older = await call('campus:connect', `${base}#ABCD2345`)
  ok(older.ok && older.data.tt === null && !older.data.error, '시간표 통로가 없는 예전 캠퍼스뷰와도 연결된다')
  oldServer = false
  out = true
  const s = await call('campus:refresh')
  ok(!s.connected && s.error.includes('끊어') && !s.items.length && !fs.existsSync(path.join(USER_DATA, 'campus.json')), '서버가 끊으면 이 PC 에서도 지운다')
  ok(calls.notes.length > before && JSON.stringify(calls.notes.at(-1)).includes('끊어졌습니다'), '끊긴 것을 윈도우 알림으로 알린다')
  out = false
  await call('campus:connect', `${base}#ABCD2345`)
  server.closeAllConnections()
  await new Promise((r2) => server.close(r2))
  const off = await call('campus:refresh')
  ok(off.tt?.week[0].length === 1, '학교 밖에서도 내 시간표가 남는다')
  ok(off.connected && off.items.length === 1 && off.error.includes('닿지'), '학교 밖에서는 마지막으로 받은 내용을 보인다')
  ok((await call('campus:disconnect')).told === false && !(await call('campus:state')).connected, '서버에 닿지 않아도 끊고, 그 사실을 알린다')
  process.exit(fail)
})().catch((e) => {
  console.error('✗', e)
  process.exit(1)
})
