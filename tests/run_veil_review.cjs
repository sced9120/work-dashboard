// 개인정보 가리기 2(3.9.15~) — 파일 이름 · 활동 이름 · 진로 희망 · 사용자 서식 · 지난해 양식 · 출결 비고처럼 본문 밖의 글도 가려 나가고 되돌아오는지.
// 빌드된 앱의 IPC 로, AI 는 가짜다. 나오는 사람 · 번호는 모두 지어낸 것이다.
const path = require('path')
const fs = require('fs')
const { handlers, next, calls, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
let log = []
let reply = () => ''
global.fetch = async (url, opts = {}) => {
  const raw = opts.body ? String(opts.body) : ''
  log.push(raw)
  const text = reply(raw)
  if (raw.includes('"stream":true')) return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: 'stop' }] })}\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }], output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}
const M = { provider: 'exaone', model: 'k-exaone_v2.5' }
const G = { provider: 'openai', model: 'gpt-6.1-sol' }
const out = () => log.join('\n')
/** 나간 글에 없어야 할 것 */
const gone = (list) => list.filter((x) => out().includes(x))
const NOTE = '가명은 띄우거나 줄이지 말고'

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('privacy:peek'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST-EXAONE', openai_key: 'TEST-OPENAI', gemini_key: '', claude_key: '' })
  let r

  console.log('1. 문서 작업실 — 파일 이름에만 있는 이름 · 지시문')
  const dir = fs.mkdtempSync(path.join(USER_DATA, 'src-'))
  const txt = path.join(dir, '도경민 학생 사안 자료.txt')
  fs.writeFileSync(txt, '출입 지침\n제3조 출입증 패용', 'utf8')
  next.open.push([txt])
  await call('studio:add', false)
  reply = (raw) => {
    if (raw.includes('차례를 세워')) return '제목: 계획\n# 목적 — 왜\n붙임 계획: 없음'
    if (raw.includes('이번에 쓸 부분')) return `제목: 계획\n# 목적\n가. 근거: ${/자료 1: (\S+)/.exec(raw)?.[1]} 학생 자료`
    return '## 검사\n- 없음\n## 물을 것\n- 없음\n## 고칠 줄\n'
  }
  r = await call('studio:draft', { req: { ask: '출입 계획', sendImages: false, scanImages: [] }, model: M })
  ok(r.ok && log.length === 3 && !gone(['도경민']).length, `파일 이름의 이름이 나가지 않음 ${r.error ?? ''}`)
  ok(r.spec.includes('도경민 학생 자료'), `되돌림: ${r.spec.split('\n')[2]}`)
  ok(log.every((b) => b.includes(NOTE)), '지시문에 가명 쓰는 법이 있음')

  console.log('\n2. 눈으로 보고 고치기 — 더 가릴 이름')
  log = []
  reply = (raw) => `## 문제\n- ${/가\. (\S+?) 담당/.exec(raw)?.[1]} 줄이 김\n## 고칠 줄\n`
  const pages = [{ mime: 'image/png', data: 'iVBORw0KGgo=' }]
  r = await call('studio:visual', { spec: '제목: 계획\n# 목적\n가. 꿈돌 담당', pages, names: ['꿈돌'], model: G })
  ok(r.ok && !gone(['꿈돌']).length && out().includes(NOTE), `나간 글에 없음 ${r.error ?? ''}`)
  ok(r.problems.includes('꿈돌') && r.spec.includes('가. 꿈돌 담당'), `되돌림: ${r.problems}`)
  const p = await call('privacy:peek', ['꿈돌 담당'], '', ['꿈돌'])
  ok(!p.text.includes('꿈돌') && p.items.some((x) => x.real === '꿈돌'), `가려진 것 보기에도 보임: ${p.text}`)

  console.log('\n3. 세특 — 활동 이름 · 개요 · 구성 · 요청 · 더할 지침')
  await call('seteuk:roster', 'subject', [{ id: '1', cls: '1', no: '1', name: '가나다' }, { id: '2', cls: '1', no: '2', name: '라마바' }])
  await call('seteuk:acts', [{ id: 'a1', name: '가나다 추모 탐구', rec: '과세특', bytes: 1500, subject: '수학', desc: '라마바 제안, 문의 010-1111-2222', structure: '가나다의 발표', request: '라마바 이야기는 빼기', columns: [], examples: [] }])
  const cfg = (await call('seteuk:load')).config
  await call('seteuk:config', { off: [], mine: [], sections: { avoid: true, frame: true, view: true, judge: true }, ...(cfg ?? {}), extra: '가나다에게 물어 씀' })
  await call('seteuk:rows', 'a1', { 1: { note: '가나다가 기울기를 비교함. 보호자 010-3333-4444 통화.', final: '가나다는 일차함수의 기울기를 비교하여 변화율을 설명하고 모둠의 질문에 답하며 그래프를 다시 그려 확인함. 이후 자료를 정리하여 발표함.' } })
  log = []
  reply = (raw) => { const u = JSON.parse(raw).messages.pop().content; return `학생1은 ${/보호자 (연락처\d+)/.exec(u)?.[1]} 통화 뒤 발표함. ${/문의 (연락처\d+)/.exec(raw)?.[1]} 확인.` }
  await call('seteuk:write', { job: 'j', actId: 'a1', ids: ['1'], model: M })
  const ai = (await call('seteuk:load')).rows.a1['1'].ai
  ok(log.length > 0 && !gone(['가나다', '라마바', '1111-2222', '3333-4444']).length, `초안: 나간 글에 없음 ${gone(['가나다', '라마바', '1111-2222', '3333-4444'])}`)
  ok(ai.includes('가나다는 010-3333-4444') && ai.includes('010-1111-2222 확인'), `규칙과 기록의 번호가 섞이지 않고 되돌아옴: ${ai}`)
  for (const [name, get] of [['요청 글', () => call('seteuk:request', 'a1', '1')], ['AI 앱용 지침', () => call('seteuk:gem', 'a1')], ['이 글 조언', () => call('seteuk:advice', 'a1', '1', M, true)]]) {
    const g = await get()
    ok(g.ok && g.text && !/가나다|라마바|1111-2222|3333-4444/.test(g.text), `${name}: 이름 · 번호 없음 ${g.error ?? /가나다|라마바/.exec(g.text ?? '')?.[0] ?? ''}`)
  }
  const book = '가나다는 수학 시간에 함수의 기울기를 비교하여 설명함. 보호자 010-3333-4444 통화. '.repeat(12)
  for (const ch of ['seteuk:review', 'seteuk:map']) {
    const g = await call(ch, { text: book, grade: '1', career: '라마바처럼 교사, 010-1111-2222', studentName: '', dry: true, model: M })
    const nums = [...new Set((g.text ?? '').match(/연락처\d+/g) ?? [])]
    ok(g.ok && !/가나다|라마바|1111-2222/.test(g.text) && nums.length === 2, `${ch}: 진로 희망 칸도 같은 가명표로 (${nums}) ${g.error ?? ''}`)
  }
  await call('privacy:setWords', { more: [], keep: ['가나다'] })
  r = await call('seteuk:request', 'a1', '1')
  ok(r.ok && !r.text.includes('가나다'), '세특 명단의 학생은 가리지 않을 말에 있어도 가림')

  console.log('\n4. 메신저 — 가리지 않을 말')
  await call('privacy:setWords', { more: [], keep: ['한마음'] })
  log = []
  reply = () => '{"todos":[],"attendance":[]}'
  r = await call('msg:extract', '한마음 위원, 도경민 위원 회의 참석 안내', M)
  ok(out().includes('한마음 위원') && !gone(['도경민']).length, `한마음은 그대로, 다른 이름은 가림: ${r.masked}`)
  await call('privacy:setWords', { more: [], keep: [] })

  console.log('\n5. 직접 만든 서식 · 지난해 양식')
  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 3, name: '차오름' }] }))
  log = []
  reply = (raw) => `${/\*\*(\S+) 상담지/.exec(raw)?.[1]} 상담`
  r = await call('docdraft:generate', { form: { custom: true, id: 'x', name: '도경민 상담지', fields: [{ key: 'body', label: '내용' }], outline: ['개요'], guide: '차오름 학생 것을 본뜸' }, values: { body: '지각 상담' }, exampleIds: [], aliases: [], model: M, reqId: 'd' })
  ok(r.ok && log.length === 1 && !gone(['도경민', '차오름']).length, `서식 이름 · 지침 ${gone(['도경민', '차오름'])} ${r.error ?? ''}`)
  ok(r.text === '도경민 상담', `되돌림: ${r.text}`)
  next.save.push(path.join(USER_DATA, '양식.hwpx'))
  await call('hwp:newDoc', { name: '상담 양식', text: '상담 기록\n차오름\n1. 내용: 아직 없음\n가나고등학교장' })
  next.open.push([path.join(USER_DATA, '양식.hwpx')])
  const id = (await call('hwpforms:add', '')).added[0].id
  const pid = (await call('hwpforms:frame', { id })).blocks.find((b) => b.kind === 'text' && b.text.includes('내용')).id
  log = []
  reply = (raw) => (raw.includes('검사관입니다') ? '## 검사\n- 없음\n## 물을 것\n- 없음\n## 고친 문서\n그대로' : `[${pid}] 1. 내용: 지각\n메모: 없음`)
  r = await call('hwpforms:compose', { ref: { id }, content: '지각 상담', aliases: [], model: M, reqId: 'f' })
  ok(r.ok && log.length > 0 && !gone(['차오름']).length && log[0].includes('○○○'), `양식 칸에 홀로 남은 명단 이름은 ○○○ 로 가리고 보냄 ${r.error ?? ''}`)

  console.log('\n6. 업무 도우미 — 출결 비고')
  const day = new Date()
  const ymd = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  await call('setting:set', 'att_records', JSON.stringify([{ id: 'a', date: ymd, no: 3, type: '지각', reason: '질병', note: '할머니 길다래 님께 전화', proof: '필요', neis: false }]))
  log = []
  reply = (raw) => `${/할머니 (\S+?\d+)/.exec(raw)?.[1]}님께 전화함`
  r = await call('ai:chatStream', { reqId: 'c', mode: 'work', jobTitle: '담임', instruction: '', history: [{ role: 'user', content: '오늘 출결 지각 알려 줘' }], model: M, chatId: 'k' })
  ok(r.ok && out().includes('출결 기록') && !gone(['길다래']).length, `규칙이 못 찾는 이름도 보조 탐지로 가림 ${r.error ?? ''}`)
  ok(r.answer.includes('길다래'), `되돌림: ${r.answer}`)

  if (fails) { console.log(`\n실패 ${fails}`); process.exit(1) }
  console.log('\n모두 통과')
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
