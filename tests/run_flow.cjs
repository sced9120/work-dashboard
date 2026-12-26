// AI 로 나가는 글 — 도우미가 흐름도 그리는 법을 받는지, 보관 공문의 이름 · 연락처가 가려지는지, 긴 글이 잘리면 알리는지 (진짜 키를 쓰지 않는다)
process.env.ORBIT_NO_HANCOM = '1'
const { handlers } = global.__it
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const steps = []
const call = (c, ...a) => handlers.get(c)({ sender: { send() {} } }, ...a)
const log = []
global.fetch = async (_u, o = {}) => {
  const b = String(o.body || '')
  log.push(b)
  return /"stream":true/.test(b)
    ? new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '답' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
    : new Response(JSON.stringify({ choices: [{ message: { content: '제목: 계획\n# 목적\n# 방침' }, finish_reason: 'stop' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}
;(async () => {
  require('../out/main/index.js')
  for (let i = 0; i < 100 && !handlers.has('backup:list'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'T', gemini_key: '', openai_key: '', claude_key: '' })
  const model = { provider: 'exaone', model: 'k-exaone_v2.5' }
  const content = '학교폭력 예방교육 실적을 제출합니다. 담당자: 홍길동 교사, 연락처 010-1234-5678'
  await call('docs:addMany', [{ filename: '학교폭력 예방교육 실적 제출.txt', doc_kind: '개별 공문', doc_date: '2026-03-05', added_at: '', content, school_year: 2026 }, { filename: '급식 안내.txt', doc_kind: '개별 공문', doc_date: '2026-03-06', added_at: '', content: '급식실 안내입니다. ' + '가'.repeat(9000), school_year: 2026 }])
  const clean = (m) => ok(log.length > 0 && log.every((b) => !b.includes('홍길동') && !b.includes('010-1234-5678')), m)
  const chat = (content, extra = {}) => call('ai:chatStream', { reqId: 'q' + Math.random(), mode: 'work', jobTitle: '업무', instruction: '', history: [{ role: 'user', content }], model, ...extra })

  const r = await chat('학교폭력 예방교육 실적 제출하는 방법을 흐름도로 그려 줘')
  clean('도우미: 보관 공문의 이름 · 전화번호를 가려 보냄')
  ok(log[0].includes('예방교육 실적') && r.sources.some((x) => x.includes('예방교육')), '가려도 공문 내용은 실리고, 화면의 출처 이름은 그대로')
  ok(log[0].includes('<<<흐름도') && log[0].includes('등록된 업무가 아니어도'), '흐름도 그리는 법을 받음')
  log.length = 0
  await chat('방금 답을 고쳐 주세요', { query: '예방교육 실적' })
  ok(log[0].includes('예방교육 실적'), '다시 물을 때는 처음 질문으로 자료를 찾음')
  log.length = 0
  await chat('급식실 안내 알려 줘')
  ok(log[0].includes('길어서 질문과 맞는 대목만 실었습니다'), '긴 공문을 줄였으면 AI 도 알게 적음')
  log.length = 0
  await call('ai:answer', { jobTitle: '업무', query: '예방교육', sources: [{ label: '공문: 예방교육', text: content }], model })
  clean('검색 요약: 가려 보냄')

  console.log('\n긴 문서')
  const long = '업무 안내 줄입니다.\n'.repeat(24000)
  const a = await call('ai:analyze', { filename: 'a.txt', text: long, kind: '길라잡이·매뉴얼', jobTitle: '업무', model })
  ok(!a.ok || (a.cut && a.cut.total === long.length && a.cut.read < a.cut.total), `한도를 넘으면 읽은 길이를 알림: ${JSON.stringify(a.cut ?? a.error)}`)
  global.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"tasks":[]}' }, finish_reason: 'stop' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  const b = await call('ai:analyze', { filename: 'a.txt', text: long, kind: '길라잡이·매뉴얼', jobTitle: '업무', model })
  ok(b.ok && b.cut && b.cut.read <= 224000 && b.cut.total === long.length, `읽은 글자 ${b.cut?.read} / ${b.cut?.total}`)
  const c = await call('ai:analyze', { filename: 'a.txt', text: long.slice(0, 50000), kind: '길라잡이·매뉴얼', jobTitle: '업무', model })
  ok(c.ok && !c.cut, '다 읽었으면 알리지 않음')
  console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
