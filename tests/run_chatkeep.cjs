// 업무 도우미 대화 — 되묻기에 앞 자료 잇기 · 긴 대화 알림 · 내용으로 찾기 · 캡처 붙여넣기 · 대화 백업 (진짜 키를 쓰지 않는다)
process.env.ORBIT_NO_HANCOM = '1'
const fs = require('fs')
const path = require('path')
const { handlers, calls, USER_DATA } = global.__it
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
let from = 0
const stepsNow = () => calls.sent.slice(from).filter((x) => x.ch === 'ai:chatStep').map((x) => x.payload)
const call = (c, ...a) => handlers.get(c)({}, ...a)
let sent = ''
global.fetch = async (_u, o = {}) => {
  sent = String(o.body || '')
  return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '답' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
const u = (content) => ({ role: 'user', content })
const a = (content) => ({ role: 'assistant', content })
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const rec = (n, title, messages) => ({ id: id(n), title, mode: 'work', instruction: '', created: '2026-03-01T00:00:00Z', updated: `2026-03-0${n}T00:00:00Z`, count: messages.length, messages })
;(async () => {
  require('../out/main/index.js')
  for (let i = 0; i < 100 && !handlers.has('chats:restore'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'T', gemini_key: '', openai_key: '', claude_key: '' })
  const model = { provider: 'exaone', model: 'k-exaone_v2.5' }
  const chat = (history, extra = {}) => ((from = calls.sent.length), call('ai:chatStream', { reqId: 'q' + Math.random(), mode: 'work', jobTitle: '업무', instruction: '', history, model, ...extra }))
  const doc = (filename, content) => ({ filename, doc_kind: '개별 공문', doc_date: '2026-03-05', added_at: '', content, school_year: 2026 })
  await call('docs:addMany', [doc('과학탐구대회 참가 신청 안내.txt', '과학탐구대회 신청 기한: 4월 10일. 표식갑'), doc('학부모 상담 주간 운영.txt', '학부모 상담 주간 기간: 9월 14일. 표식을')])

  console.log('1. 되묻기')
  let r = await chat([u('과학탐구대회 신청에 대해 알려줘'), a('네'), u('그거 기한은?')])
  ok(sent.includes('표식갑') && r.sources.some((x) => x.includes('과학탐구대회')), '앞 질문의 공문을 이어 보냄')
  ok(stepsNow().some((x) => /앞 질문의 자료를 이어 봄/.test(x.detail ?? '')), '과정 줄에 알림')
  await chat([u('과학탐구대회 신청에 대해 알려줘'), a('네'), u('학부모상담은 올해 몇 월 며칠부터 며칠까지 하기로 했는지 알려줘')])
  ok(sent.includes('표식을') && !sent.includes('표식갑'), '새 이야기에는 앞 공문을 싣지 않음')

  console.log('2. 긴 대화')
  const long = Array.from({ length: 30 }, (_, i) => [u(`질문${i}번`), a(`대답${i}번`)]).flat()
  r = await chat([...long, u('마지막')])
  ok(r.dropped === 46 && !sent.includes('질문22번') && sent.includes('질문23번'), `뺀 마디 수를 알림 (${r.dropped})`)
  ok(stepsNow().some((x) => x.id === 'history' && x.state === 'warn') && sent.includes('앞의 46마디는 빠져'), '과정 줄과 AI 에게도 알림')
  r = await chat([...long, u('마지막')], { mode: 'free' })
  ok(r.dropped === 46, '일반 대화에서도')
  r = await chat([u('하나'), a('둘'), u('셋')])
  ok(!r.dropped && !stepsNow().some((x) => x.id === 'history'), '짧으면 알리지 않음')

  console.log('3. 내용으로 찾기')
  await call('chats:save', rec(1, '첫 대화', [u('버스 대절은 어떻게 해?'), a('세 곳에서 비교 견적을 받습니다.')]))
  await call('chats:save', rec(2, '둘째 대화', [u('급식'), a('영양 교사에게')]))
  let f = await call('chats:search', '비교 견적')
  ok(f.length === 1 && f[0].id === id(1) && f[0].snippet.includes('비교 견적'), '답 속의 말로 찾고 그 자리를 보여 줌')
  await call('chats:save', rec(2, '둘째 대화', [u('급식'), a('비교 견적')]))
  ok((await call('chats:search', '견적')).length === 2, '새로 저장한 말도 찾음')
  ok((await call('chats:search', '  ')).length === 0 && (await call('chats:search', '없는말')).length === 0, '빈 말 · 없는 말')

  console.log('4. 캡처 붙여넣기')
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  const p1 = (await call('chat:paste', 'image/png', png)).attachment
  const p2 = (await call('chat:paste', 'image/png', png)).attachment
  ok(p1 && p2 && p1.path !== p2.path && fs.existsSync(p1.path) && p1.kind === 'image', '파일로 적어 두고 올림')
  ok(!!(await call('chat:paste', 'image/svg+xml', png)).error && !!(await call('chat:paste', 'image/png', new Uint8Array(0))).error, '다른 모양 · 빈 것은 거절')
  ok(!!(await call('chat:paste', 'image/png', new Uint8Array(16 * 1024 * 1024))).error, '15MB 넘으면 거절')
  await call('chats:save', rec(3, '캡처', [{ ...u('이거'), attachments: [p1] }]))
  await call('chats:save', rec(4, '캡처 (고치기 전)', [{ ...u('이거'), attachments: [p1] }]))

  console.log('5. 대화 백업')
  await call('chats:savePresets', [{ id: 'mine-1', name: '내 지침', text: '짧게 답해' }])
  const b = await call('backup:now')
  const list = await call('chats:backups')
  ok(b.ok && list.length === 1 && list[0].kind === '직접' && list[0].count === 4, `[지금 백업] 이 대화도 담음 (${list[0]?.count})`)
  await call('chats:delete', id(3))
  ok(fs.existsSync(p1.path), '다른 대화가 쓰는 캡처는 지우지 않음')
  await call('chats:delete', id(4))
  ok(!fs.existsSync(p1.path), '아무도 안 쓰면 캡처도 지움')
  await call('chats:save', rec(1, '첫 대화', [u('바뀐 내용')]))
  await call('chats:savePresets', [])
  r = await call('chats:restore', list[0].file)
  ok(r.ok && /대화 2개/.test(r.message) && /지침 1개/.test(r.message), r.message)
  ok((await call('chats:list')).length === 4 && fs.existsSync(p1.path), '지운 대화와 캡처가 돌아옴')
  ok((await call('chats:get', id(1))).messages[0].content === '바뀐 내용', '지금 있던 대화는 그대로')
  ok(!(await call('chats:restore', '../x.zip')).ok && !(await call('chats:restore', '대화_직접_없음.zip')).ok, '폴더 밖 · 없는 파일은 거절')
  const dir = path.join(USER_DATA, 'backups')
  fs.writeFileSync(path.join(dir, '대화_직접_2020-01-01.zip'), 'x')
  ok(!(await call('chats:restore', '대화_직접_2020-01-01.zip')).ok, '망가진 백업은 열지 않음')
  for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(dir, `대화_날마다_2026-01-0${i}.zip`), 'x')
  for (let i = 0; i < 60 && !fs.readdirSync(dir).some((x) => /^대화_날마다_(?!2026-01-0)/.test(x)); i++) await new Promise((r2) => setTimeout(r2, 500))
  const daily = fs.readdirSync(dir).filter((x) => x.startsWith('대화_날마다_'))
  ok(daily.length === 7 && daily.some((x) => !x.includes('2026-01-0')), `켜면 하루 한 번 저절로 · 최근 7개만 (${daily.length})`)
  ok(!(await call('backup:list')).some((x) => x.file.endsWith('.zip')), '자료 백업 목록에는 섞이지 않음')

  console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
