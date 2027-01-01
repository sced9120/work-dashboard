// 과정 줄(ai:chatStep) · 가명처리가 덜 끝나도 멈추지 않고 가려 보내기 · 한글 양식 저장 기본 .hwpx (3.8.6~)
// 빌드된 앱의 IPC 로. AI 는 가로채 가짜로 답한다(진짜 키 · 진짜 한글을 쓰지 않는다).
// ORBIT_MAIN 을 주면 그 번들을 부른다(기본 out/main/index.js).
process.env.ORBIT_NO_HANCOM = '1'
const path = require('path')
const fs = require('fs')
const { handlers, next, USER_DATA, calls } = global.__it

let fails = 0
const ok = (c, m) => {
  console.log(c ? '  ✓' : '  ✗', m)
  if (!c) fails++
}
const call = (ch, ...args) => handlers.get(ch)({}, ...args)

const log = []
let script = []
const enc = new TextEncoder()
function sse(lines) {
  const all = lines.join('')
  const pieces = []
  for (let i = 0; i < all.length; i += 23) pieces.push(all.slice(i, i + 23))
  return new Response(new ReadableStream({ start(c) { for (const p of pieces) c.enqueue(enc.encode(p)); c.close() } }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const chunks = (text, n = 7) => {
  const out = []
  for (let i = 0; i < text.length; i += n) out.push(text.slice(i, i + n))
  return out
}
const geminiStream = (text) => sse([...chunks(text).map((t) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\r\n\r\n`), `data: ${JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }] })}\r\n\r\n`])
const gemini = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
global.fetch = async (url, opts = {}) => {
  const entry = { url: String(url), body: typeof opts.body === 'string' ? opts.body : '' }
  log.push(entry)
  const step = script.shift()
  if (!step) throw new Error('예상 못 한 요청 ' + url)
  return step(entry)
}
const G = { provider: 'gemini', model: 'gemini-3.8-flash' }
const stepsOf = (reqId, from = 0) => calls.sent.slice(from).filter((x) => x.ch === 'ai:chatStep' && x.payload.reqId === reqId).map((x) => x.payload)
const ids = (list) => list.map((s) => `${s.id}:${s.state}`).join(' ')

;(async () => {
  require(process.env.ORBIT_MAIN ? path.resolve(process.env.ORBIT_MAIN) : path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('ai:chatStream'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'gemini', gemini_key: 'TEST-GEMINI', gemini_model: 'gemini-3.8-flash' })

  console.log('1. 업무 도우미 — 자료 찾기 · AI 기다리기 · 받기를 차례로 알린다')
  let mark = calls.sent.length
  script = [() => geminiStream('올해 놓치면 안 되는 기한은 다음과 같습니다.\n\n- 3월: 계획 수립')]
  const r1 = await call('ai:chatStream', { reqId: 'p1', mode: 'work', jobTitle: '교무', instruction: '', history: [{ role: 'user', content: '이 업무의 기한을 정리해 줘' }], model: G })
  const s1 = stepsOf('p1', mark)
  ok(r1.ok && r1.answer.includes('기한'), '답을 받음')
  const order = s1.map((x) => x.id).filter((id, i, a) => a.indexOf(id) === i)
  ok(order.join() === 'search,help,mask,wait,recv', `차례: ${order.join(' → ')}`)
  ok(s1.find((x) => x.id === 'wait' && x.state === 'run') && s1.find((x) => x.id === 'wait' && x.state === 'done'), 'AI 기다리기: run → done(첫 글이 왔을 때)')
  const recvDone = s1.filter((x) => x.id === 'recv').pop()
  ok(recvDone && recvDone.state === 'done' && /자$/.test(recvDone.detail), `받기 끝: ${recvDone && recvDone.detail}`)
  const firstDelta = calls.sent.slice(mark).findIndex((x) => x.ch === 'ai:chatDelta')
  const waitRun = calls.sent.slice(mark).findIndex((x) => x.ch === 'ai:chatStep' && x.payload.id === 'wait')
  ok(waitRun >= 0 && waitRun < firstDelta, '과정 줄은 받는 글보다 먼저 온다 (꾸민 타이머가 아니라 일하는 자리에서)')

  console.log('\n2. 일반 대화 + 올린 파일 — 파일 싣기를 알리고, 보관 자료 찾기는 없다')
  mark = calls.sent.length
  script = [() => geminiStream('네, 정리했습니다.')]
  const r2 = await call('ai:chatStream', {
    reqId: 'p2',
    mode: 'free',
    jobTitle: '',
    instruction: '',
    history: [{ role: 'user', content: '정리해 줘', attachments: [{ name: '메모.txt', kind: 'text', text: '회의 메모' }] }],
    model: G
  })
  const s2 = stepsOf('p2', mark)
  ok(r2.ok && s2[0].id === 'files' && !s2.some((x) => x.id === 'search'), `free: ${ids(s2)}`)

  console.log('\n3. 한글 양식으로 문서 — 이름으로 잘못 잡힌 \'하므로\' 가 낱말 속에 있어도 멈추지 않는다')
  const formPath = path.join(USER_DATA, '칭찬 통지 양식.hwpx')
  next.save.push(formPath)
  const made = await call('hwp:newDoc', { name: '칭찬 통지 양식', text: '칭찬 통지\n\n학생: ○○○\n내용: 성실하게 생활함' })
  ok(made.ok && fs.existsSync(formPath), '시험용 .hwpx 양식 만듦')
  next.open.push([formPath])
  const added = await call('hwpforms:add')
  const formId = added.added[0] && added.added[0].id
  ok(!!formId, `양식 넣음 (id ${formId})`)
  const frame = await call('hwpforms:frame', { id: formId })
  const pid = (frame.blocks.find((b) => b.kind === 'text') || frame.blocks[0]).id
  // 예전의 오탐을 그대로: '하므로' 에 가명이 붙어 있다
  const aliases = [
    { real: '홍길동', alias: '학생A' },
    { real: '하므로', alias: '관련인A' }
  ]
  mark = calls.sent.length
  log.length = 0
  script = [
    (e) => (e.url.includes(':generateContent') ? gemini(`[${pid}] 학생A 학생은 성실하게 공부관련인A 칭찬함\n메모: 없음`) : new Response('', { status: 500 })),
    () => gemini('## 검사\n- 없음\n## 물을 것\n- 없음\n## 고친 문서\n그대로')
  ]
  const r3 = await call('hwpforms:compose', { ref: { id: formId }, content: '홍길동 학생은 성실하게 공부하므로 칭찬함', aliases, model: G, reqId: 'f1' })
  ok(r3.ok, `오류 없이 문서를 씀${r3.error ? ': ' + r3.error : ''}`)
  ok(Array.isArray(r3.forced) && r3.forced.includes('하므로'), `억지로 가린 말을 알린다: ${JSON.stringify(r3.forced)}`)
  ok(log.length === 2 && log.every((e) => !e.body.includes('하므로') && !e.body.includes('홍길동')), `AI 로 간 글 ${log.length}개 모두 실명 없음 (쓰기 · 검사관)`)
  ok(!/검사를 건너뛰었습니다/.test((r3.review && r3.review.skipped) || ''), '검사관도 건너뛰지 않는다')
  const txt = (r3.items || []).map((it) => (it.kind === 'p' ? it.text : '')).join('\n')
  ok(txt.includes('홍길동') && txt.includes('공부하므로'), `받은 글은 실명으로 되돌림: ${txt}`)
  const s3 = stepsOf('f1', mark)
  ok(ids(s3.filter((x, i, a) => a.map((y) => y.id).lastIndexOf(x.id) === i)) === 'mask:warn write:done inspect:done restore:done', `과정: ${ids(s3)}`)

  console.log('\n4. 학교 문서 만들기(docdraft) — 같은 경우에도 멈추지 않는다')
  log.length = 0
  mark = calls.sent.length
  script = [() => gemini('학생A 학생은 공부관련인A 칭찬합니다.')]
  const r4 = await call('docdraft:generate', {
    form: { id: 'praise', name: '칭찬 통지', fields: [{ key: 'body', label: '내용' }], outline: ['내용'], guide: '' },
    values: { body: '홍길동 학생은 성실하게 공부하므로 칭찬함' },
    exampleIds: [],
    aliases,
    model: G,
    reqId: 'd1'
  })
  ok(r4.ok && r4.text.includes('홍길동') && r4.text.includes('공부하므로'), `되돌린 글: ${r4.text || r4.error}`)
  ok(!r4.sentToAi.includes('하므로') && !r4.sentToAi.includes('홍길동') && log.every((e) => !e.body.includes('하므로')), '보낸 글에 실명 없음')
  ok((r4.forced || []).includes('하므로') && stepsOf('d1', mark).some((x) => x.id === 'mask' && x.state === 'warn'), '억지로 가린 말 · 과정 줄 알림')

  console.log('\n5. 한글 파일로 저장 — 기본 .hwpx, 과정 줄')
  const out = path.join(USER_DATA, '새 문서.hwpx')
  next.save.push(out)
  mark = calls.sent.length
  const b = await call('hwpforms:build', { ref: { id: formId }, items: r3.items, name: '새 문서', reqId: 'b1' })
  ok(b.ok && fs.existsSync(out) && b.path.endsWith('.hwpx'), `저장: ${b.message}`)
  const sb = stepsOf('b1', mark)
  ok(sb.some((x) => x.id === 'build' && x.state === 'done') && sb.some((x) => x.id === 'save' && x.state === 'done') && !sb.some((x) => x.id === 'convert'), `.hwpx 양식은 바꿀 것 없이: ${ids(sb)}`)

  console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
