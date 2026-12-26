// 업무 도우미의 인터넷 검색 — 빌드된 앱의 IPC 로. AI 서버는 가짜(진짜 키 · 요금을 쓰지 않는다).
const path = require('path')
const { handlers, calls } = global.__it
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...a) => handlers.get(ch)({}, ...a)
const log = []
let script = []
const enc = new TextEncoder()
const sse = (evs) => {
  const all = evs.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
  const parts = []
  for (let i = 0; i < all.length; i += 41) parts.push(all.slice(i, i + 41))
  return new Response(new ReadableStream({ start(c) { parts.forEach((p) => c.enqueue(enc.encode(p))); c.close() } }), { status: 200 })
}
const bad = (status, msg) => new Response(JSON.stringify({ error: { message: msg } }), { status })
global.fetch = async (url, o = {}) => {
  log.push({ url: String(url), body: o.body ? JSON.parse(o.body) : null })
  const s = script.shift()
  if (!s) throw new Error('예상 못 한 요청 ' + url)
  return s()
}
const last = () => log[log.length - 1]
let n = 0
const ask = async (model, more = {}) => {
  const from = calls.sent.length
  const reqId = `w${++n}`
  const r = await call('ai:chatStream', { reqId, mode: 'free', jobTitle: '', instruction: '', history: [{ role: 'user', content: '올해 개정된 고시 찾아 줘' }], model, web: true, ...more })
  return { r, steps: calls.sent.slice(from).filter((x) => x.ch === 'ai:chatStep' && x.payload.id === 'web').map((x) => x.payload) }
}
const O = { provider: 'openai', model: 'gpt-6.1-sol' }
const G = { provider: 'gemini', model: 'gemini-3.8-flash' }
const C = { provider: 'claude', model: 'claude-sonnet-5-5' }
const U = 'https://www.moe.go.kr/n?id=1'

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('ai:chatStream'); i++) await new Promise((r) => setTimeout(r, 50))
  await call('local:save', { ...(await call('local:load')), provider: 'gemini', gemini_key: 'TEST-GEMINI', openai_key: 'TEST-OPENAI', claude_key: 'TEST-CLAUDE', exaone_key: 'TEST-EXAONE' })

  console.log('1. OpenAI — Responses API')
  const t1 = '😀 고시가 바뀌었습니다.'
  script = [() => sse([
    { type: 'response.created', response: {} },
    { type: 'response.web_search_call.searching', item_id: 'ws1' },
    { type: 'response.output_item.done', item: { type: 'web_search_call', action: { type: 'search', queries: ['2026 고시 개정'] } } },
    { type: 'response.output_text.delta', item_id: 'm1', content_index: 0, delta: '😀 고시가 ' },
    { type: 'response.output_text.delta', item_id: 'm1', content_index: 0, delta: '바뀌었습니다. 끝.' },
    { type: 'response.output_text.annotation.added', item_id: 'm1', content_index: 0, annotation: { type: 'url_citation', start_index: 0, end_index: [...t1].length, url: U, title: '교육부 고시' } },
    { type: 'response.completed', response: {} }
  ])]
  let { r, steps } = await ask(O)
  let b = last().body
  ok(last().url === 'https://api.openai.com/v1/responses' && b.tools[0].type === 'web_search' && b.store === false && b.stream === true && b.instructions.includes('인터넷 검색을 쓸 수 있습니다') && b.instructions.includes('이름, 연락처'), '검색 도구를 붙이고 서버에 남기지 않음(store:false) · 검색어에 개인정보 금지 지시')
  ok(r.ok && r.answer === `${t1}[웹1](${U}) 끝.` && r.web.sources[0].title === '교육부 고시' && r.web.queries[0] === '2026 고시 개정', `문장 뒤에 출처: ${r.answer}`)
  ok(steps[0]?.state === 'run' && steps[steps.length - 1].state === 'done' && steps[steps.length - 1].detail === '2026 고시 개정', '과정 줄: 찾는 중 → 찾아봄')

  script = [() => sse([{ type: 'response.output_text.delta', item_id: 'm', delta: '안녕하세요' }, { type: 'response.completed', response: {} }])]
  ;({ r, steps } = await ask(O))
  ok(r.answer === '안녕하세요' && !r.web && !steps.length, 'AI 가 찾지 않으면 출처 · 과정 줄도 없음')
  script = [() => sse([{ type: 'response.output_text.delta', item_id: 'm', delta: '반쪽' }])]
  ;({ r } = await ask(O))
  ok(!r.ok && r.error.includes('끊겼습니다'), '끝 표시 없이 끊기면 다 받은 것처럼 보이지 않음')

  console.log('2. 못 쓰는 모델 · 키 — 검색 없이 다시')
  const chat = (t) => () => sse([{ choices: [{ delta: { content: t }, finish_reason: 'stop' }] }])
  script = [() => bad(400, 'Hosted tool web_search is not supported with this model'), chat('검색 없이 답')]
  ;({ r, steps } = await ask({ provider: 'openai', model: 'gpt-old' }))
  ok(r.ok && r.answer === '검색 없이 답' && last().url.endsWith('/chat/completions') && last().body.messages[0].content.includes('인터넷 검색을 할 수 없습니다') && steps[0].state === 'warn', 'OpenAI: 예전 주소로 답하고 못 찾았다고 알림 (AI 에게도)')
  script = [chat('또')]
  const before = log.length
  ;({ r } = await ask({ provider: 'openai', model: 'gpt-old' }))
  ok(r.ok && log.length === before + 1, '한 번 거절당한 모델은 잠시 두 번씩 보내지 않음')
  const gem = (t, meta) => () => sse([{ candidates: [{ content: { parts: [{ text: t }] } }] }, { candidates: [{ content: { parts: [] }, finishReason: 'STOP', ...(meta ? { groundingMetadata: meta } : {}) }] }])
  script = [() => bad(429, 'You exceeded your current quota'), gem('무료 키 답')]
  const t0 = Date.now()
  ;({ r, steps } = await ask({ provider: 'gemini', model: 'gemini-free' }))
  ok(r.ok && r.answer === '무료 키 답' && !last().body.tools && Date.now() - t0 < 1500 && steps[0].detail.includes('무료 키'), 'Gemini 무료 키(429): 기다리지 않고 바로 검색 없이')
  script = [() => bad(401, 'bad key'), () => bad(401, 'bad key')]
  ;({ r } = await ask({ provider: 'claude', model: 'claude-haiku-5-5' }))
  ok(!r.ok && r.error.includes('키가 올바르지 않거나'), '키가 틀린 것은 그대로 알림')

  console.log('3. Gemini')
  script = [gem('고시가 바뀌었습니다. 끝.', { webSearchQueries: ['고시'], searchEntryPoint: { renderedContent: '<div>칩</div>' }, groundingChunks: [{ web: { uri: U, title: 'moe.go.kr' } }], groundingSupports: [{ segment: { endIndex: 30, text: '고시가 바뀌었습니다.' }, groundingChunkIndices: [0] }] })]
  ;({ r, steps } = await ask(G))
  ok(last().body.tools[0].google_search && r.answer === `고시가 바뀌었습니다.[웹1](${U}) 끝.` && r.web.suggest === '<div>칩</div>' && steps[0].state === 'done', '근거를 문장에 · 추천 검색어도 화면으로')

  console.log('4. Claude — 멈췄다 이어 받기')
  const start = (i, content_block) => ({ type: 'content_block_start', index: i, content_block })
  const stop = (i) => ({ type: 'content_block_stop', index: i })
  const d = (i, delta) => ({ type: 'content_block_delta', index: i, delta })
  const result = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: U, title: 't', encrypted_content: 'ENC' }] }
  script = [
    () => sse([
      start(0, { type: 'thinking', thinking: '', signature: '' }), d(0, { type: 'signature_delta', signature: 'SIG' }), stop(0),
      start(1, { type: 'text', text: '' }), d(1, { type: 'text_delta', text: '찾아보겠습니다.' }), stop(1),
      start(2, { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }), d(2, { type: 'input_json_delta', partial_json: '{"query":' }), d(2, { type: 'input_json_delta', partial_json: '"고시 2026"}' }), stop(2),
      start(3, result), stop(3), { type: 'message_delta', delta: { stop_reason: 'pause_turn' } }
    ]),
    () => sse([
      start(0, { type: 'text', text: '' }), d(0, { type: 'text_delta', text: '고시가 바뀌었습니다.' }), d(0, { type: 'citations_delta', citation: { type: 'web_search_result_location', url: U, title: '교육부' } }), stop(0),
      start(1, { type: 'text', text: '' }), d(1, { type: 'text_delta', text: ' 끝.' }), stop(1), { type: 'message_delta', delta: { stop_reason: 'end_turn' } }
    ])
  ]
  ;({ r, steps } = await ask(C, { mode: 'work' }))
  b = last().body
  const back = b.messages[b.messages.length - 1]
  ok(back.role === 'assistant' && back.content[0].signature === 'SIG' && back.content[2].input.query === '고시 2026' && back.content[3].content[0].encrypted_content === 'ENC', '받은 덩어리를 그대로 돌려보내 이어 받음')
  ok(b.tools[0].type === 'web_search_20250305' && b.tools[0].max_uses === 5 && !('temperature' in b), '횟수 상한 · Claude 5 세대에는 temperature 를 보내지 않음')
  ok(r.ok && r.answer.includes(`찾아보겠습니다.\n\n고시가 바뀌었습니다.[웹1](${U}) 끝.`) && r.web.sources[0].title === '교육부' && steps.some((s) => s.detail?.includes('고시 2026')), `답: ${JSON.stringify(r.answer)}`)

  console.log('5. 끄기 · 못 하는 AI')
  script = [gem('끔')]
  ;({ r, steps } = await ask(G, { web: false }))
  ok(!last().body.tools && last().body.systemInstruction.parts[0].text.includes('꺼 두었습니다') && !steps.length, '끄면 검색 도구를 붙이지 않고, AI 가 켜는 곳을 안내')
  script = [chat('엑사원')]
  ;({ r, steps } = await ask({ provider: 'exaone', model: 'k-exaone_v2.5' }))
  ok(r.ok && !last().body.tools && steps[0].detail.includes('K-EXAONE'), 'K-EXAONE 은 못 한다고 알림')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
