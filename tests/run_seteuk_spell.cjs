// 세특 작성실 — 맞춤법 검사 (3.8.2~). 빌드된 앱의 IPC 로. AI 는 가로채 가짜로 답한다(진짜 키를 쓰지 않는다). 이름은 지어낸 것
const path = require('path')
const { handlers } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const log = []
let script = []
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
const answer = (text) => () => json({ choices: [{ message: { role: 'assistant', content: text } }] })
global.fetch = async (url, opts = {}) => {
  log.push({ url: String(url), body: opts.body ? JSON.parse(opts.body) : null })
  const step = script.shift()
  if (!step) throw new Error('예상 못 한 요청 ' + url)
  return step()
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('seteuk:spell'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST-EXAONE', gemini_key: '', openai_key: '', claude_key: '' })
  await call('seteuk:roster', 'subject', [{ id: '1-1', cls: '1', no: '1', name: '가나다' }, { id: '1-2', cls: '1', no: '2', name: '라마바' }, { id: '1-3', cls: '1', no: '3', name: '사아자' }])
  await call('seteuk:acts', [{ id: 'a1', name: '함수 탐구', rec: '과세특', bytes: 1500 }])
  const FINAL = '일차함수 모둠 발표에서 기울기를 비교할수 있다고 설명함. 몇일 동안 자료를 모아 라마바가 정리함.'
  await call('seteuk:rows', 'a1', {
    '1-2': { note: '메모', final: FINAL },
    '1-1': { note: '메모', ai: '초안인데 몇일 걸렸음. 그래프를 그림.' },
    '1-3': { note: '메모', final: '짧음' }
  })

  console.log('1. 검사 받기')
  script = [answer('{"fixes":[{"wrong":"비교할수 있다고","right":"비교할 수 있다고","why":"의존명사 수는 띄어 씀"},{"wrong":"몇일","right":"며칠","why":"며칠이 맞음"},{"wrong":"글에 없는 구절","right":"x","why":"지어낸 것"},{"wrong":"학생2가","right":"학생2는","why":"이름이 든 구절"}]}')]
  let r = await call('seteuk:spell', 'a1', '1-2', null)
  const user = log[0].body.messages[1].content
  ok(r.ok && r.field === 'final' && r.fixes.length === 3 && r.fixes[0].wrong === '비교할수 있다고' && r.fixes[1].right === '며칠', '글에 없는 구절은 빼고 글에 있는 것만 고칠 곳으로')
  ok(r.fixes[2].wrong === '라마바가' && r.fixes[2].right === '라마바는', '가명은 이름으로 되돌려 글과 맞춤')
  ok(!JSON.stringify(log[0].body).includes('라마바') && user.startsWith('# 검사할 글') && /학생\d/.test(user), '이름은 가려 보냄')
  ok(log[0].body.messages[0].content.includes('맞춤법') && log[0].body.messages[0].content.includes('명사형'), '맞춤법 규칙을 시스템 글로')
  ok((await call('seteuk:load')).rows.a1['1-2'].final === FINAL, '글은 바꾸지 않음')

  console.log('\n2. 초안만 있으면 초안을 봄')
  script = [answer('```json\n{"fixes":[{"wrong":"몇일","right":"며칠","why":""}]}\n```')]
  r = await call('seteuk:spell', 'a1', '1-1', null)
  ok(r.ok && r.field === 'ai' && r.text.startsWith('초안인데') && r.fixes.length === 1, '최종본이 없으면 AI 초안')

  console.log('\n3. 잘못이 없을 때 · 보내지 않는 경우')
  script = [answer('{"fixes":[]}')]
  r = await call('seteuk:spell', 'a1', '1-2', null)
  ok(r.ok && r.fixes.length === 0, '없으면 빈 목록')
  const before = log.length
  r = await call('seteuk:spell', 'a1', '1-3', null)
  ok(!r.ok && /짧습니다/.test(r.error) && log.length === before, '너무 짧으면 보내지 않음')
  ok(!(await call('seteuk:spell', 'none', '1-2', null)).ok, '없는 활동')
  await call('seteuk:rows', 'a1', { '1-3': { final: '친구라마바가 발표를 도왔음. 함께 자료를 정리함.' } })
  script = []
  r = await call('seteuk:spell', 'a1', '1-3', null)
  ok(!r.ok && /가리지 못해/.test(r.error) && log.length === before, '이름을 다 가리지 못하면 보내지 않음')


  console.log('\n4. 오류')
  script = [() => json({ error: { message: 'x' } }, 401)]
  r = await call('seteuk:spell', 'a1', '1-2', null)
  ok(!r.ok && r.error, '오류는 까닭과 함께')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
