// 업무 단계의 날짜 (3.9.8~) — 알림 · 구글로 보내기 · 도우미 자료 · 인수인계서 · 문서 만들기 근거. 가짜 자료 · 가짜 AI 만
const path = require('path')
const fs = require('fs')
const { handlers, calls, next, USER_DATA } = global.__it
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...a) => handlers.get(ch)({}, ...a)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const p2 = (n) => String(n).padStart(2, '0')
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
const log = []
global.fetch = async (url, o = {}) => {
  log.push(String(o.body ?? ''))
  if (!String(url).includes('generativelanguage')) throw new Error('막음')
  return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '네' }] } }] })}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
}
const T = (title, more = {}) => ({ title, task_date_display: '3월 1주', task_date_raw: '', task_type: '개별 공문', workflow: '', draft_full: '', key_points: '', filename: '', is_completed: 0, document_id: 0, school_year: 0, ...more })

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('steps:dated'); i++) await wait(50)
  const s = await call('local:load')
  const [a, b] = await call('tasks:addMany', [T('방과후학교 운영', { key_points: '강사 연락 먼저' }), T('옛 업무')])
  await call('steps:add', a, [
    { title: '계획서 제출', due_date: day(2), form_note: '[붙임 1] 계획서' },
    { title: '작년 날짜만', ref_date: day(1) },
    { title: '홍길동 학생 면담', due_date: day(5) },
    { title: '끝난 것', due_date: day(1), done: 1 }
  ])
  await call('steps:add', b, Array.from({ length: 40 }, (_, i) => ({ title: `오래된 단계 ${i}`, due_date: day(-60 - i) })))
  await call('deadlines:add', { title: '심의 결과 통지', case_ref: '김철수 사안', due_date: day(3), note: '', done: 0 })

  console.log('1. 알림')
  await call('local:save', { ...s, notify_deadlines: true, notify_days: 3, provider: 'gemini', gemini_key: 'TEST', openai_key: '', claude_key: '', exaone_key: '' })
  ok(calls.notes.length === 1 && /2건/.test(calls.notes[0].title) && calls.notes[0].body.includes('계획서 제출') && calls.notes[0].body.includes('심의 결과'), `절차 기한과 단계를 한 알림에: ${calls.notes[0]?.title}`)
  ok(!/작년 날짜|끝난 것|오래된/.test(calls.notes.map((n) => n.body).join()), '참고 날짜 · 마친 단계 · 오래 지난 단계 40건은 알리지 않음')
  await call('local:save', { ...(await call('local:load')), notify_days: 5 })
  const one = calls.notes[1]
  ok(calls.notes.length === 2 && one.body.includes('면담') && !one.body.includes('계획서'), '이미 알린 것은 오늘 다시 알리지 않음')
  one.click()
  const go = calls.sent.filter((x) => x.ch === 'notify:open').at(-1)
  ok(go?.payload.page === '로드맵' && go.payload.task === a, '누르면 그 업무를 열라고 알림')
  calls.notes[0].click()
  ok(calls.sent.filter((x) => x.ch === 'notify:open').at(-1).payload.page === '기한', '여럿이면 절차 기한 화면')

  console.log('\n2. 한 자료 — 고치면 모두')
  const dated = await call('steps:dated')
  const one2 = dated.find((x) => x.title === '계획서 제출')
  ok(dated.length === 43 && one2.task_title === '방과후학교 운영' && !dated.some((x) => x.title === '작년 날짜만'), `날짜 있는 단계 ${dated.length}줄`)
  await call('steps:update', one2.id, { due_date: day(4) })
  ok((await call('steps:dated')).find((x) => x.id === one2.id).due_date === day(4) && (await call('steps:list', a))[0].due_date === day(4), '날짜')
  await call('tasks:update', a, { is_completed: 1 })
  ok((await call('steps:dated')).find((x) => x.id === one2.id).task_done === 1, '업무를 완료하면 끝난 것으로')
  await call('tasks:update', a, { is_completed: 0 })

  console.log('\n3. 구글로 보내기 (.ics)')
  const ics = path.join(USER_DATA, 'a.ics')
  let r = await call('gcal:export', { from: day(0), to: day(30), deadlines: false, memo: false })
  ok(!r.ok, '고르지 않으면 단계는 나가지 않음')
  next.save.push(ics)
  r = await call('gcal:export', { from: day(-200), to: day(30), deadlines: false, memo: false, steps: true })
  const text = fs.readFileSync(ics, 'utf8').replace(/\r\n /g, '')
  ok(r.ok && text.includes('[업무] 계획서 제출') && text.includes(`wd-step-${one2.id}@`) && !text.includes('끝난 것') && !text.includes('작년 날짜') && !text.includes('김철수'), '고르면 안 끝난 단계만, 절차 기한은 따로')

  console.log('\n4. 도우미에게 가는 자료')
  const ask = async (q, mode = 'work') => {
    log.length = 0
    await call('ai:chatStream', { reqId: 'r' + Math.random(), mode, jobTitle: '', instruction: '', history: [{ role: 'user', content: q }], model: { provider: 'gemini', model: 'gemini-3.8-flash' } })
    return JSON.parse(log.find((x) => x.includes('contents')) ?? '{}').systemInstruction?.parts[0].text ?? ''
  }
  let sys = await ask('이번 주 할 일 알려 줘')
  ok(sys.includes('업무 단계 · 마감') && sys.includes('계획서 제출') && sys.includes(`업무번호 ${a}`), '다가오는 단계 · 업무번호')
  ok(!sys.includes('홍길동') && !sys.includes('김철수') && !sys.includes('심의 결과'), '이름은 가리고, 절차 기한은 싣지 않음')
  sys = await ask('방과후학교 순서')
  ok(!sys.includes('] 업무 단계 · 마감') && sys.includes('지난번에는') && sys.includes('마침'), '업무를 찾으면 그 단계를 · 참고 날짜는 참고로')
  ok(!(await ask('이번 주 할 일 알려 줘', 'free')).includes('계획서 제출'), '일반 대화에는 싣지 않음')

  console.log('\n5. 인수인계서')
  await call('bundles:pin', [a], '방과후')
  const doc = await call('briefing:build', { year: 0, from: '', to: '' })
  ok(/■ 방과후 \(업무 1건\)[\s\S]*▣ 방과후학교 운영[\s\S]*1\. 계획서 제출 \(.*서식: \[붙임 1\] 계획서\)[\s\S]*지난번[\s\S]*강사 연락 먼저/.test(doc), '묶음 → 업무 → 단계 · 날짜 · 서식 → 요령')
  ok(!doc.includes('김철수') && !doc.includes('심의 결과 통지'), '절차 기한(학생 사안)은 싣지 않음')
  ok([1, 2, 3, 4, 5, 6, 7].every((n) => new RegExp(`^${n}\\. `, 'm').test(doc)), '차례 번호')

  console.log('\n6. 단계에서 문서 만들기 — 근거 공문 · 저장한 파일')
  const d = await call('docs:add', { filename: '원본공문.hwp', doc_kind: '개별 공문', doc_date: '', added_at: '', content: '제목: 방과후학교 운영 계획 제출', school_year: 0 })
  const d2 = await call('docs:add', { filename: '다른공문.hwp', doc_kind: '개별 공문', doc_date: '', added_at: '', content: '다른 글', school_year: 0 })
  await call('studio:addDoc', d)
  ok((await call('studio:addDoc', d)).filter((x) => x.name === '원본공문.hwp').length === 1, '원본 공문을 근거로 한 번만')
  const src = await call('studio:addDoc', d2)
  ok(src.length === 1 && src[0].name === '다른공문.hwp' && (await call('studio:addDoc', 0)).length === 0, '다른 업무로 넘어가면 앞 업무의 공문은 뺌')
  const out = path.join(USER_DATA, '기안.hwpx')
  next.save.push(out)
  const g = await call('gianmun:save', { name: '기안', text: '제목\n1. 관련: 없음' })
  const f = await call('work:addMade', a, g.path, one2.id)
  ok(f.length === 1 && f[0].kind === 'made' && f[0].step_id === one2.id, '저장한 파일이 그 단계의 자료로')
  ok((await call('work:addMade', a, path.join(USER_DATA, 'work-dashboard.db'), one2.id)).length === 1, '여기서 저장하지 않은 경로는 받지 않음')
  const f2 = await call('work:addMade', b, g.path, one2.id)
  ok(f2[0].step_id === 0, '다른 업무의 단계 번호는 무시')
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
