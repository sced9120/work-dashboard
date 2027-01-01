// 개인정보 가리기(3.9.15~) — 글을 보내는 모든 길에서 "나간 글에 원래 값 없음 / 답 · 저장 파일에 원래 값 있음". 빌드된 앱의 IPC 로, AI 서버와 agy 는 가짜다.
// 나오는 사람 · 번호 · 주소는 모두 지어낸 것이다.
const path = require('path')
const fs = require('fs')
const AdmZip = require(path.join(__dirname, '../node_modules/adm-zip'))
const { handlers, next, calls, USER_DATA } = global.__it
const { loadShared } = require('./tsload.cjs')
const { splitAnswer } = loadShared('agent.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)

/* ---------- 가짜 AI ---------- */
const log = []
let reply = () => ''
const enc = new TextEncoder()
const sse = (events) => {
  const all = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
  const parts = []
  for (let i = 0; i < all.length; i += 23) parts.push(all.slice(i, i + 23))
  return new Response(new ReadableStream({ async start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close() } }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
global.fetch = async (url, opts = {}) => {
  const raw = opts.body ? String(opts.body) : ''
  log.push({ url: String(url), body: raw })
  const body = raw ? JSON.parse(raw) : {}
  const text = reply(raw)
  if (body.stream && String(url).includes('/responses')) return sse([{ type: 'response.output_text.delta', item_id: 'm', delta: text }, { type: 'response.completed', response: {} }])
  if (body.stream) return sse([...text.match(/[\s\S]{1,3}/g).map((t) => ({ choices: [{ delta: { content: t } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }])
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}
const M = { provider: 'exaone', model: 'k-exaone_v2.5' }

/* ---------- 지어낸 회의록 ---------- */
const MINUTES = `2학년 협의회 회의록
일시: 2026. 4. 15.(수) 15:30
참석: 정태훈 선생님, 남궁민수 선생님
안건: 김하늘 학생 지각 상담. 보호자 연락처 010-2345-6789, haneul.kim@example.com
가정 방문 주소: 한빛시 새봄구 나래로 12, 101동 202호
환불 계좌: 농협 302-1234-5678-91
생년월일: 2010. 5. 6.
주민등록번호: 100506-3123456
문의: 교무실 051-555-0100`
/** 나가면 안 되는 것 */
const REAL = ['김하늘', '정태훈', '남궁민수', '2345-6789', 'haneul.kim', '나래로 12', '302-1234', '2010. 5. 6', '100506', '3123456']
const leaked = (from = 0) => REAL.filter((r) => log.slice(from).some((l) => l.body.includes(r) || l.url.includes(encodeURIComponent(r))))
/** 받은 글에서 가명을 집어 쓰는 가짜 AI — 이름 · 연락처 · 이메일 · 주소 · 계좌 · 생일 */
const picks = (raw) => {
  const g = (re) => re.exec(raw)?.[1] ?? '(못 찾음)'
  return {
    kid: g(/안건: (\S+\d+) 학생/), t1: g(/참석: (\S+?\d+) 선생님/), t2: g(/선생님, (\S+?\d+) 선생님/),
    tel: g(/(연락처\d+)/), mail: g(/(이메일\d+)/), addr: g(/(주소\d+)/), acc: g(/(계좌\d+)/), birth: g(/(생일\d+)/)
  }
}
const HAVE = ['김하늘', '정태훈', '남궁민수', '010-2345-6789', 'haneul.kim@example.com', '나래로 12, 101동 202호', '302-1234-5678-91', '2010. 5. 6']
const missing = (text, list = HAVE) => list.filter((x) => !text.includes(x))
const ALIAS = /(?:학생|사람|선생님|연락처|이메일|주소|계좌|생일|학번|가린말|관련인|보호자)[ ]?(?:\d+|[A-Z]\b)/
const xmlText = (file) => {
  const zip = new AdmZip(file)
  return zip.getEntries().filter((e) => e.entryName.endsWith('.xml')).map((e) => zip.readAsText(e).replace(/<\/(?:hp:p|a:p|si|c)>/g, '\n').replace(/<[^>]+>/g, '')).join('\n').replace(/&amp;/g, '&')
}
const saveTo = (name) => { const p = path.join(USER_DATA, 'out', name); fs.mkdirSync(path.dirname(p), { recursive: true }); next.save.push(p); return p }

let n = 0
const ask = async (history, more = {}) => {
  const reqId = `v${++n}`
  const from = calls.sent.length
  const r = await call('ai:chatStream', { reqId, mode: 'free', jobTitle: '', instruction: '', history: Array.isArray(history) ? history : [{ role: 'user', content: history }], model: M, ...more })
  const mine = calls.sent.slice(from).filter((x) => x.payload?.reqId === reqId)
  return { r, deltas: mine.filter((x) => x.ch === 'ai:chatDelta').map((x) => x.payload.text), steps: mine.filter((x) => x.ch === 'ai:chatStep').map((x) => x.payload) }
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('privacy:peek'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST-EXAONE', openai_key: 'TEST-OPENAI', gemini_key: '', claude_key: '' })
  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 3, name: '김하늘' }, { no: 7, name: '이새봄' }] }))

  console.log('1. 회의록 — 부탁에서 저장한 파일까지')
  const answer = (raw) => {
    const p = picks(raw)
    return `# 회의록\n\n| 구분 | 내용 |\n|---|---|\n| 참석 | ${p.t1}, ${p.t2} |\n| 대상 | **${p.kid}** |\n| 연락 | ${p.tel} / ${p.mail} |\n| 주소 | ${p.addr} |\n| 계좌 | ${p.acc} |\n| 생일 | ${p.birth} |\n\n${p.kid.replace(/(\d)/, ' $1')}은 지각이 잦아 ${p.t1}이 상담함.`
  }
  reply = answer
  let { r, deltas, steps } = await ask([{ role: 'user', content: '이 메모로 회의록을 표로 만들어 줘', attachments: [{ kind: 'text', name: '김하늘 협의회.txt', text: MINUTES }] }], { chatId: 'c1' })
  ok(r.ok && !leaked().length, `나간 글에 원래 값 없음 ${leaked()}`)
  ok(log[0].body.includes('051-555-0100') && log[0].body.includes('주민등록번호 삭제'), '대표전화는 그대로 · 주민등록번호는 지움')
  ok(!missing(r.answer).length && !ALIAS.test(r.answer), `답은 원래 값으로 ${missing(r.answer)}`)
  ok(r.answer.includes('김하늘은 지각이 잦아 정태훈이 상담함'), '띄어 쓴 가명 · 조사도 맞춤')
  ok(deltas.every((d) => !/(?:학생|사람|선생님|연락처|이메일|계좌)\s?\d/.test(d) && !/주소\d|생일\d/.test(d)), `받는 중에도 가명이 보이지 않음 (${deltas.length}번)`)
  const mask = steps.filter((x) => x.id === 'mask').pop()
  ok(/이름 3 · .*연락처 1/.test(mask.detail), `과정 줄에 무엇을 가렸는지: ${mask.detail}`)
  ok(!JSON.stringify(mask).includes('김하늘'), '과정 줄에는 수만')
  const chatAnswer = r.answer

  let f = saveTo('회의록.hwpx')
  await call('hwp:answerDoc', { name: '회의록', markdown: chatAnswer })
  ok(!missing(xmlText(f)).length && !ALIAS.test(xmlText(f)), `.hwpx 에 원래 값 ${missing(xmlText(f))} ${ALIAS.exec(xmlText(f))?.[0] ?? ''}`)
  // 한글이 있으면 .hwp 로도 같은 글을 저장한다 — 글은 여기서 이미 원래 값이다
  f = saveTo('회의록.txt')
  await call('scenario:save', { name: '회의록', text: chatAnswer })
  ok(!missing(fs.readFileSync(f, 'utf8')).length, '.txt 에 원래 값')

  console.log('\n2. 이어 묻기 · 한글 파일 카드 · 같은 가명')
  const firstBody = log[0].body
  log.length = 0
  reply = (raw) => `만들었습니다.\n\n\`\`\`한글문서\n${JSON.stringify({ 파일이름: '상담 기록', 내용: `${picks(raw).kid}는 ${/보호자 연락처 (연락처\d+)/.exec(raw)[1]}로 연락` })}\n\`\`\``
  ;({ r } = await ask([{ role: 'user', content: MINUTES }, { role: 'assistant', content: chatAnswer }, { role: 'user', content: '김하늘 상담 기록을 한글 파일로 만들어 줘' }], { chatId: 'c1', mode: 'work' }))
  const kidAlias = picks(firstBody).kid
  ok(r.ok && !leaked().length && log.some((l) => l.body.includes(kidAlias)), `앞 답(되돌린 글)이 이력으로 다시 나갈 때도 가림 · 같은 가명 ${kidAlias} ${leaked()}`)
  const doc = splitAnswer(r.answer).docs?.[0]
  ok(r.answer.includes('김하늘은 010-2345-6789로'), `파일 묶음도 원래 값: ${r.answer.slice(-60)}`)
  f = saveTo('상담.hwpx')
  await call('hwp:newDoc', { name: '상담 기록', text: doc?.content || r.answer })
  ok(xmlText(f).includes('김하늘은 010-2345-6789로'), '카드에서 저장한 .hwpx 에도')

  console.log('\n3. 늘 기억할 것 · 지시문 · 파일 이름')
  log.length = 0
  reply = () => '네'
  await call('chats:saveMemory', '우리 반 반장은 김하늘, 연락은 010-2345-6789')
  await ask('안녕하세요', { instruction: '정태훈 선생님 말투로', chatId: 'c2' })
  ok(!leaked().length && log[0].body.includes('반장은 학생'), `기억 · 지시문도 가명으로 ${leaked()}`)
  await call('chats:saveMemory', '')

  console.log('\n4. 인터넷 검색')
  log.length = 0
  reply = () => '찾지 않았습니다'
  ;({ r } = await ask('김하늘 학생(010-2345-6789) 일을 인터넷에서 찾아 줘', { model: { provider: 'openai', model: 'gpt-6.1-sol' }, web: true, chatId: 'c3' }))
  ok(r.ok && log[0].body.includes('web_search') && !leaked().length, `검색 도구를 쓰는 요청에도 원래 값 없음 ${leaked()}`)
  log.length = 0
  await ask('김하늘 학생 일을 인터넷에서 찾아 줘', { model: { provider: 'openai', model: 'gpt-6.1-sol' }, web: true, hide: false, chatId: 'c4' })
  ok(log[0].body.includes('김하늘') && !/"type":"web_search/.test(log[0].body), '가리기를 끈 대화는 그대로 보내되 인터넷 검색을 붙이지 않음')

  console.log('\n5. 명단 이름이 남으면 보내지 않음')
  log.length = 0
  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 3, name: '김하늘' }, { no: 9, name: '학생' }] }))
  ;({ r } = await ask('김하늘 이야기', { chatId: 'c5' }))
  ok(!r.ok && !log.length && /보내지 않았습니다/.test(r.error), `가릴 수 없는 명단이면 멈춤: ${r.error}`)
  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 3, name: '김하늘' }, { no: 7, name: '이새봄' }] }))

  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 9, name: '학생' }] }))
  ;({ r } = await ask('학생 일을 자세히 견주어 분석해 줘', { chatId: 'c6', model: { provider: 'openai', model: 'gpt-auto' } }))
  ok(!r.ok && !log.length, '자동 모델: 모델을 고르는 물음도 보내지 않음')
  await call('setting:set', 'att_roster', JSON.stringify({ cls: '2-4', students: [{ no: 3, name: '김하늘' }, { no: 7, name: '이새봄' }] }))
  reply = () => '네'
  await ask([{ role: 'user', content: '구나라가 울었다' }, { role: 'assistant', content: '그렇군요' }, { role: 'user', content: '구나라 학생 이야기를 이어 하자' }], { chatId: 'c7' })
  ok(log.length === 1 && !log[0].body.includes('구나라'), '뒤 글에서야 이름인 줄 안 말도 앞 글에서 함께 가림')

  console.log('\n6. 보내기 전에 보기 · 더 가릴 말 · 가리지 않을 말')
  let p = await call('privacy:peek', [MINUTES], 'c1')
  ok(!REAL.some((x) => p.text.includes(x)) && p.items.some((x) => x.real === '김하늘' && x.alias === kidAlias), `그 대화의 가명 그대로 ${p.items.length}가지`)
  await call('privacy:setWords', { more: ['꿈빛센터'], keep: ['정태훈'] })
  p = await call('privacy:peek', ['꿈빛센터에서 정태훈 선생님과 김하늘'], '')
  ok(!/꿈빛센터|김하늘/.test(p.text) && p.text.includes('정태훈'), p.text)
  log.length = 0
  reply = (raw) => `${/가린말\d+/.exec(raw)?.[0]}에서 만남`
  ;({ r } = await ask('꿈빛센터 약속', { chatId: 'c1' }))
  ok(!log[0].body.includes('꿈빛센터') && r.answer === '꿈빛센터에서 만남', '보낼 때도 같은 말을 씀')
  const shown = await call('local:load')
  ok(!JSON.stringify(shown).includes('꿈빛센터'), '설정 화면에는 넘기지 않음')
  await call('local:save', shown)
  ok((await call('privacy:words')).more[0] === '꿈빛센터', '설정을 저장해도 남음')
  await call('privacy:setWords', { more: [], keep: [] })

  console.log('\n7. 다른 화면들')
  const run = async (name, fn, check) => {
    log.length = 0
    let got
    try { got = await fn() } catch (e) { got = { error: String(e && e.stack) } }
    const bad = leaked()
    ok(log.length > 0 && !bad.length, `${name}: 나간 글에 원래 값 없음 (${log.length}번) ${bad}`)
    const why = check(got)
    ok(!why, `${name}: 답에 원래 값 ${why || ''}`)
    return got
  }
  const need = (t, list = ['김하늘', '010-2345-6789']) => { const x = missing(t, list); return x.length ? `빠짐 ${x} — ${t.slice(0, 200)}` : ALIAS.test(t) ? `가명이 남음 ${ALIAS.exec(t)[0]}` : '' }
  const two = (raw) => ({ kid: picks(raw).kid, tel: picks(raw).tel })
  const id = await call('docs:add', { filename: '김하늘 협의회.txt', doc_kind: '개별 공문', doc_date: '2026. 4. 15.', added_at: '2026-04-15', content: MINUTES })

  reply = (raw) => { const q = two(raw); return `${q.kid}의 보호자 연락처는 ${q.tel}입니다` }
  await run('업무 도우미가 찾은 보관 공문', async () => (await ask('협의회 회의록의 지각 상담 내용 알려 줘', { mode: 'work', chatId: 'c8' })).r, (g) => g.error || (g.sources.length ? need(g.answer) : '자료를 찾지 못함'))

  reply = (raw) => { const q = two(raw); return `상담 협조 요청\n1. 관련: 협의회\n2. ${q.kid} 학생 보호자(${q.tel})에게 안내함.` }
  await run('기안문', () => call('gianmun:draft', { docId: id, kind: 'reply', extra: '정태훈 확인', model: M }), (g) => g.error || need(g.text))

  reply = (raw) => { const q = two(raw); return `${q.kid}의 보호자 연락처는 ${q.tel} 입니다 [1]` }
  await run('검색 요약', () => call('ai:answer', { jobTitle: '담임', query: '김하늘 010-2345-6789', sources: [{ label: '김하늘 협의회.txt', text: MINUTES }], model: M }), (g) => g.error || need(g.answer))

  reply = (raw) => { const q = two(raw); return JSON.stringify({ 업무: [{ 업무명: `${q.kid} 상담`, 설명: `${q.kid} 보호자 ${q.tel}`, 단계: [] }], title: `${q.kid} 상담`, tasks: [{ title: `${q.kid} 상담`, memo: q.tel }] }) }
  await run('공문 분석', () => call('ai:analyze', { filename: '김하늘 협의회.txt', text: MINUTES, kind: '개별 공문', jobTitle: '담임', model: M }), (g) => g.drafts?.length ? (JSON.stringify(g.drafts).includes('김하늘') && !/학생\d/.test(JSON.stringify(g.drafts)) ? '' : JSON.stringify(g.drafts).slice(0, 200)) : `업무 없음 ${g.error}`)

  reply = (raw) => { const q = two(raw); return JSON.stringify({ 제목: `${q.kid} 사례`, 슬라이드: [{ 모양: '목록', 제목: '개요', 내용: [`${q.kid}은 지각이 잦음`, `연락 ${q.tel}`], 메모: '' }] }) }
  const deck = await run('슬라이드', () => call('slides:draft', { input: { topic: '김하늘 사례', audience: '정태훈 선생님', count: 3, minutes: 0, material: MINUTES, notes: false }, model: M }), (g) => g.error || need(JSON.stringify(g.deck)))
  f = saveTo('사례.pptx')
  const theme = loadShared('slides.ts').BUILTIN_DESIGNS?.[0]
  const sl = await call('slides:save', { deck: deck.deck, design: { kind: 'builtin', theme: theme?.theme ?? theme } })
  ok(sl.ok && !need(xmlText(f)), `.pptx 에 원래 값 ${sl.ok ? need(xmlText(f)) : sl.message}`)

  reply = (raw) => JSON.stringify({ 항목: ['개요'], 칸: [{ 이름: '대상 학생', 여러줄: false, 필수: true }], 문체: `${two(raw).kid}처럼 적음, ${two(raw).tel}` })
  await run('서식 뽑기', () => call('docform:extract', { name: '김하늘 상담지', sample: MINUTES, model: M }), (g) => g.error || need(g.guide))

  reply = (raw) => { const q = two(raw); return `${q.kid}은 지각이 잦아 ${q.tel}로 연락함.` }
  await run('학교 문서 초안', () => call('docdraft:generate', { form: { id: 'x', name: '상담 기록', fields: [{ key: 'body', label: '내용' }], outline: ['내용'], guide: '' }, values: { body: MINUTES }, exampleIds: [], aliases: [], model: M, reqId: 'd1' }), (g) => g.error || need(g.text))

  const formFile = path.join(USER_DATA, '양식.hwpx')
  next.save.push(formFile)
  await call('hwp:newDoc', { name: '상담 양식', text: '상담 기록\n1. 내용: 아직 없음\n가나고등학교장' })
  next.open.push([formFile])
  const formId = (await call('hwpforms:add', '')).added[0].id
  const fr = await call('hwpforms:frame', { id: formId })
  const pid = fr.blocks.find((b) => b.kind === 'text' && b.text.includes('내용')).id
  reply = (raw) => { const q = two(raw); return raw.includes('검사관입니다') ? '## 검사\n- 없음\n## 물을 것\n- 없음\n## 고친 문서\n그대로' : `[${pid}] 1. 내용: ${q.kid}은 ${q.tel}로 연락\n메모: 없음` }
  const form = await run('한글 양식(가명 없이 부름)', () => call('hwpforms:compose', { ref: { id: formId }, content: MINUTES, aliases: [], model: M, reqId: 'f1' }), (g) => g.error || need(JSON.stringify(g.items)))
  f = saveTo('양식결과.hwpx')
  const fb = await call('hwpforms:build', { ref: { id: formId }, items: form.items, name: '양식결과' })
  ok(fb.ok !== false && fs.existsSync(f) && !need(xmlText(f)), `양식으로 만든 .hwpx 에 원래 값 ${fs.existsSync(f) ? need(xmlText(f)) : JSON.stringify(fb)}`)

  reply = (raw) => {
    const q = two(raw)
    if (raw.includes('차례를 세워')) return '제목: 상담 기록\n# 개요 — 왜\n붙임 계획: 없음'
    if (raw.includes('이번에 쓸 부분')) return `제목: 상담 기록\n# 개요\n가. ${q.kid}은 ${q.tel}로 연락`
    return '## 검사\n- 없음\n## 물을 것\n- 없음\n## 고칠 줄\n'
  }
  await run('문서 작업실', () => call('studio:draft', { req: { ask: MINUTES, sendImages: false, scanImages: [] }, model: M }), (g) => g.error || need(g.spec))

  reply = (raw) => JSON.stringify({ todos: [{ title: `${/학생3/.exec(raw)?.[0]} 연락`, due: '2026-04-16', time: '', kind: '기한', from: '', note: /연락처\d+/.exec(raw)?.[0] ?? '' }], attendance: [] })
  await run('메신저 정리', () => call('msg:extract', MINUTES, M), (g) => g.error || need(JSON.stringify(g.result)))

  // 폴더째 정리 — 글 파일. 파일 이름의 학생은 명단에 없어도 가린다
  const dir = path.join(USER_DATA, '제출')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, '20399 도라온.txt'), `20399 도라온\n${MINUTES}\n도라온의 탐구: 함수`, 'utf8')
  next.open.push([dir])
  const folder = await call('batch:pick')
  const options = { items: ['제목', '도라온의 생각'], style: 'summary', seteuk: false, seteukLength: 200, seteukGuide: '', grade: false, rubric: '', note: '정태훈 선생님께 보고' }
  const stu = folder.students[0]
  calls.sent.length = 0
  reply = (raw) => {
    const q = two(raw)
    const me = /(\S+\d+)의 탐구/.exec(raw)?.[1] ?? '?'
    return JSON.stringify({ items: { 제목: `${me}의 함수 · ${q.kid} · ${q.tel}`, [`${me}의 생각`]: '좋음' }, note: '' })
  }
  await run('폴더째 정리', async () => {
    await call('batch:run', { job: 'b1', students: [{ key: stu.key, sid: stu.sid, name: stu.name, ids: stu.files.map((x) => x.id) }], options, model: M })
    return calls.sent.filter((c) => c.ch === 'batch:progress').pop()?.payload
  }, (g) => g?.error || need(JSON.stringify(g?.result?.items ?? g), ['도라온', '김하늘', '010-2345-6789', '도라온의 생각']))
  ok(!log.some((l) => l.body.includes('도라온') || l.body.includes('20399')), '폴더째 정리: 파일 이름에만 있는 이름 · 학번도 나가지 않음')
  const res = calls.sent.filter((c) => c.ch === 'batch:progress').pop().payload.result
  f = saveTo('정리.xlsx')
  const bs = await call('batch:save', [{ sid: stu.sid, name: stu.name, files: stu.files.map((x) => x.name), result: res, ...res }], options, '제출', 'xlsx')
  ok(bs.ok && !need(xmlText(f), ['도라온', '김하늘', '010-2345-6789']), `.xlsx 에 원래 값 ${bs.ok ? need(xmlText(f), ['김하늘']) : bs.error || bs.message}`)

  await call('seteuk:roster', 'subject', [{ id: '2-1', cls: '2', no: '1', name: '김하늘' }])
  await call('seteuk:acts', [{ id: 'a1', name: '함수 탐구', rec: '과세특', bytes: 1500 }])
  await call('seteuk:rows', 'a1', { '2-1': { note: '김하늘이 자료를 정리함. 보호자 010-2345-6789 통화. 함수의 기울기를 비교해 발표함.' } })
  reply = (raw) => `${/학생\d+/.exec(raw)?.[0]}은 ${/연락처\d+/.exec(raw)?.[0]} 통화 뒤 발표함.`
  await run('세특 초안', async () => { await call('seteuk:write', { job: 'j1', actId: 'a1', ids: ['2-1'], model: M }); return (await call('seteuk:load')).rows.a1['2-1'].ai }, (g) => need(String(g)))

  console.log('\n8. Gemini 구독(agy)')
  const bin = path.join(USER_DATA, 'fakebin')
  const LOG = path.join(USER_DATA, 'agy.log')
  fs.mkdirSync(bin, { recursive: true })
  fs.writeFileSync(path.join(bin, 'agy.js'), `const fs = require('fs')
let buf = ''
const say = (o) => fs.writeSync(1, JSON.stringify(o) + '\\n')
process.stdin.on('data', (b) => {
  buf += b
  if (!buf.includes('\\n')) return
  const q = JSON.parse(buf).message.content
  fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ q, args: process.argv.slice(2) }) + '\\n')
  const t = '상담 안내\\n1. ' + (/안건: (\\S+\\d+) 학생/.exec(q) || [])[1] + '은 ' + (/연락처\\d+/.exec(q) || [])[0] + '로 연락'
  for (const c of t.match(/[\\s\\S]{1,2}/g)) say({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', text_delta: c } })
  say({ event: 'result', result: { status: 'SUCCESS', response: t } })
})
process.stdin.on('end', () => process.exit(0))
`)
  if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'agy.cmd'), `@"${process.execPath}" "%~dp0agy.js" %*\r\n`)
  else fs.writeFileSync(path.join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'agy.js')}" "$@"\n`, { mode: 0o755 })
  process.env.PATH = bin + path.delimiter + process.env.PATH
  process.env.FAKE_AGY_LOG = LOG
  delete process.env.NODE_OPTIONS
  await call('local:save', { ...(await call('local:load')), provider: 'gemini', sub_login: { gemini: true } })
  const SUB = { provider: 'gemini', model: '', sub: true }
  const agy = () => fs.readFileSync(LOG, 'utf8')
  ;({ r, deltas } = await ask(MINUTES, { model: SUB, chatId: 'c9' }))
  ok(r.ok && fs.existsSync(LOG) && !REAL.some((x) => agy().includes(x)), `대화: agy 로 간 글에 원래 값 없음 ${r.error ?? ''}`)
  ok(r.answer.includes('김하늘은 010-2345-6789로') && deltas.every((d) => !ALIAS.test(d)), `대화: 답 · 받는 중 글에 원래 값 ${r.answer}`)
  fs.writeFileSync(LOG, '')
  const g = await call('gianmun:draft', { docId: id, kind: 'reply', extra: '', model: SUB })
  ok(g.ok && agy().length > 0 && !REAL.some((x) => agy().includes(x)) && g.text.includes('김하늘은 010-2345-6789로'), `기안문: agy 로도 같음 ${g.error ?? ''}`)
  const wire = agy()

  console.log('\n9. 대응표는 남지 않음')
  await call('privacy:setWords', { more: ['꿈빛센터'], keep: [] })
  await new Promise((done) => setTimeout(done, 300))
  const files = []
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) { if (!['out', 'fakebin', '제출'].includes(e.name)) walk(q) } else if (q !== LOG) files.push(q) } }
  walk(USER_DATA)
  const holds = files.filter((q) => { const t = fs.readFileSync(q).toString('utf8'); return /"alias"|연락처1|계좌1|가린말1/.test(t) })
  ok(!holds.length && wire.length > 0, `자료 폴더의 파일 ${files.length}개에 가명 · 대응표 없음 ${holds.map((q) => path.basename(q))}`)
  const dbs = files.filter((q) => /\.db/.test(q) || /backup/i.test(q))
  ok(dbs.length > 0 && !dbs.some((q) => fs.readFileSync(q).toString('utf8').includes('꿈빛센터')), `인수인계로 나가는 DB · 백업(${dbs.length}개)에 [더 가릴 말] 없음`)

  if (fails) { console.log(`\n실패 ${fails}`); process.exit(1) }
  console.log('\n모두 통과')
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
