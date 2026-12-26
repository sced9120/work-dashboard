// 공문 원본 보관 · 묶음 · 첨부까지 묻기 · 기안문에 첨부 싣기 (3.9.11~) — 빌드된 앱의 IPC 로. 가짜 자료만 쓴다.
const path = require('path')
const fs = require('fs')
const { handlers, calls, next, USER_DATA } = global.__it
process.env.ORBIT_NO_HANCOM = '1'
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...a) => handlers.get(ch)({ sender: { send() {} } }, ...a)
const log = []
let reply = '답'
global.fetch = async (url, o = {}) => {
  log.push(o.body ? String(o.body) : '')
  if (/"stream":true/.test(log[log.length - 1])) return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: reply }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}
;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('origin:keep'); i++) await new Promise((r) => setTimeout(r, 50))
  for (let i = 0; i < 100 && !handlers.has('backup:list'); i++) await new Promise((r) => setTimeout(r, 50))
  const src = path.join(USER_DATA, '받은 것')
  fs.mkdirSync(src, { recursive: true })
  const put = (n, t) => { const f = path.join(src, n); fs.writeFileSync(f, t); return f }
  const A = put('(가나고등학교-77 (본문) 가나교육청) 독서 한마당 참가 안내.txt', '제목 독서 한마당 참가 안내\n1. 독서 한마당 참가 신청을 안내합니다.\n시행 독서과-55 (2026. 3. 5.)')
  const B = put('(가나고등학교-77 (첨부)) 붙임1 참가 신청서.txt', '참가 신청서\n담당 교사 성명: 홍길동\n연락처: 010-1234-5678\n책갈피 도안을 3월 20일까지 제출')
  const C = put('붙임2 포스터 스캔.pdf', '%PDF-1.4 가짜')
  const D = put('보내지 않은 파일.txt', '고르지 않은 파일의 글입니다')
  next.open.push([A, B, C])
  await call('files:pick')

  console.log('1. 보관')
  const [a, b] = await call('docs:addMany', await Promise.all([A, B].map(async (f) => ({ filename: path.basename(f), doc_kind: '개별 공문', doc_date: '2026-03-05', added_at: '', content: (await call('files:extract', f)).text, school_year: 2026 }))))
  const lost = await call('origin:keep', a, [{ path: A, docId: a }, { path: B, docId: b }, { path: C, docId: 0 }, { path: D, docId: 0 }])
  ok(lost.length === 0, '못 보관한 것 없음')
  const bun = await call('origin:bundle', b)
  ok(bun.headId === a && bun.parts.length === 3, `첨부에서 물어도 본문부터 세 개: ${bun.parts.map((p) => p.title).join(' / ')}`)
  ok(!bun.parts.some((p) => p.name.includes('보내지 않은')), '고르지 않은 경로는 받지 않음')
  ok(bun.parts[0].part === '본문' && bun.parts.every((p) => p.fileId > 0) && bun.parts[2].chars === 0, '본문이 맨 앞 · 원본 셋 · 스캔은 글 없음')
  await call('origin:keep', a, [{ path: A, docId: a }])
  ok((await call('origin:bundle', a)).parts.length === 3, '같은 파일을 다시 올려도 늘지 않음')
  fs.rmSync(A); fs.rmSync(B); fs.rmSync(C)
  calls.opened.length = 0
  const o = await call('origin:open', bun.parts[1].fileId)
  ok(o.ok && calls.opened[0] && fs.readFileSync(calls.opened[0], 'utf8').includes('책갈피') && path.basename(calls.opened[0]) === path.basename(B), '받은 파일을 지워도 사본이 원래 이름으로 열림')
  let locked = false
  try { fs.writeFileSync(calls.opened[0], 'x') } catch { locked = true }
  ok(locked, '사본은 읽기 전용')

  console.log('2. 보기')
  const pv = await call('origin:preview', bun.parts[2].fileId)
  ok(pv.kind === 'pdf' && Buffer.from(pv.data).toString().startsWith('%PDF'), 'PDF 는 그대로')
  const tv = await call('origin:preview', bun.parts[1].fileId)
  ok(tv.kind === 'text' && tv.text.includes('책갈피'), '글 파일은 읽은 글로')

  console.log('3. 도우미')
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST', gemini_key: '', openai_key: '', claude_key: '' })
  const model = { provider: 'exaone', model: 'k-exaone_v2.5' }
  const r = await call('ai:chatStream', { reqId: 'r1', mode: 'work', jobTitle: '독서', instruction: '', history: [{ role: 'user', content: '독서 한마당 언제까지 내나요?' }], model })
  const sent = log[log.length - 1]
  ok(r.ok, `답: ${r.error || ''}`)
  ok(sent.includes('=== 첨부:') && sent.includes('책갈피 도안을 3월 20일까지'), '본문만 맞아도 첨부 글까지 보냄')
  ok(sent.includes('붙임2 포스터 스캔'), '못 읽은 첨부는 이름을 알림')
  ok(!sent.includes('홍길동') && !sent.includes('010-1234-5678'), '첨부의 이름 · 연락처는 가림')
  ok(r.docs?.length === 1 && r.docs[0].id === a, '답에 원본을 열 공문 번호')
  const cf = await call('origin:chatFiles', a, [path.basename(C)])
  ok(cf.attachments.length === 2 && cf.attachments[1].kind === 'pdf' && fs.existsSync(cf.attachments[1].path), '고른 첨부만 · 스캔은 파일 그대로')

  console.log('4. 기안문')
  reply = '참가 신청\n1. 관련: x\n붙임 1. 참가 신청서 1부.'
  const g = await call('gianmun:draft', { docId: a, kind: 'apply', extra: '', model, with: [path.basename(B)], prev: '앞 계획 기안문' })
  const gs = log[log.length - 1]
  ok(g.ok && gs.includes('책갈피') && gs.includes('앞 계획 기안문') && !gs.includes('홍길동'), '고른 첨부와 앞 기안문을 싣고 이름은 가림')
  ok(!gs.includes('포스터 스캔'), '고르지 않은 첨부는 이름도 안 보냄')
  await call('gianmun:draft', { docId: a, kind: 'apply', model })
  ok(!log[log.length - 1].includes('책갈피'), '첨부를 안 고르면 본문만')
  await call('clipboard:writeRich', '<p>가</p>', '가')
  ok(calls.clip['text/html'] === '<p>가</p>' && calls.clip['text/plain'] === '가', '서식 있는 글과 그냥 글을 함께 복사')
  const st = await call('studio:addDoc', a, [path.basename(B)])
  ok(st.length === 2 && st.every((x) => x.kind === 'text'), `문서 만들기 근거로 본문 + 고른 첨부: ${st.length}`)
  ok((await call('studio:addDoc', 0)).length === 0, '잇지 않기를 누르면 모두 뺌')

  const hx = path.join(USER_DATA, '기안.hwpx')
  next.save.push(hx)
  await call('gianmun:save', { name: '기안', text: '참가 신청\n1. 관련: 가 & 나\n2. 위 호와 관련하여 신청합니다.\n  가. 대상: 1학년\n    1) 희망자\n붙임 1. 신청서 1부.\n     2. 계획서 1부.' })
  next.open.push([hx]); await call('files:pick')
  const back = (await call('files:extract', hx)).text.trim().split('\n').map((x) => x.trim()).filter(Boolean)
  ok(back.length === 7 && back[1] === '1. 관련: 가 & 나' && back[3] === '가. 대상: 1학년' && back[6].startsWith('2. 계획서'), `저장한 한글 파일을 문단마다 줄을 나눠 읽음: ${back.length}줄`)
  const z = require('../node_modules/fflate').unzipSync(new Uint8Array(fs.readFileSync(hx)))
  const xml = Buffer.from(z['Contents/section0.xml']).toString(), hd = Buffer.from(z['Contents/header.xml']).toString()
  const lefts = [...xml.matchAll(/paraPrIDRef="(\d+)"/g)].map((m) => Number(new RegExp(`<hh:paraPr id="${m[1]}"[\\s\\S]*?<hc:left value="(\\d+)"`).exec(hd)[1]))
  ok(lefts.slice(2, 6).join() === '0,0,1200,2400' && lefts[7] > 2000, `단계마다 들여쓰기가 문단 모양으로: ${lefts.join()}`)

  console.log('5. 나중에 넣기 · 인수인계 · 지우기')
  const old = await call('docs:add', { filename: '예전 공문.txt', doc_kind: '개별 공문', doc_date: '', added_at: '', content: '글만 보관한 예전 공문', school_year: 2025 })
  ok((await call('origin:bundle', old)).parts[0].fileId === 0, '예전 공문은 원본 없음')
  next.open.push([put('예전 공문.txt', '글만 보관한 예전 공문'), put('명단.txt', '나중에 넣은 첨부의 글')])
  const add = await call('origin:pick', old)
  const ob = await call('origin:bundle', old)
  ok(add.added === 2 && ob.parts.length === 2 && ob.parts.every((p) => p.fileId && p.docId), '원본과 빠뜨린 첨부를 나중에 넣음')
  const out = path.join(USER_DATA, '인수.db')
  next.save.push(out)
  await call('data:export', false)
  const SQL = await require('../node_modules/sql.js')()
  const h = new SQL.Database(fs.readFileSync(out)).exec("SELECT COUNT(*), SUM(stored<>'') FROM doc_files")[0].values[0]
  ok(h[0] === 5 && h[1] === 0, `인수인계 파일에는 이름만: ${h}`)
  const kept = calls.opened[0]
  await call('docs:delete', b)
  ok(!fs.existsSync(kept) && fs.existsSync(kept.replace('originals', path.join('originals', '_지움'))), '지운 첨부의 원본은 _지움 으로')
  ok((await call('origin:bundle', a)).parts.length === 2, '다른 원본은 그대로')
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
