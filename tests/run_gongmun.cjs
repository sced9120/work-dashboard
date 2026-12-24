// 공문 · 기안문 올리기 (3.9.7~) — 빌드된 앱의 IPC 로. AI 는 가로채 가짜로 답한다. 가짜 공문만 쓴다.
const path = require('path')
const fs = require('fs')
const os = require('os')
const { handlers, next } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)

let sent = ''
let reply = {}
global.fetch = async (url, opts = {}) => {
  if (!/exaone/.test(String(url))) throw new Error('막음 ' + url)
  sent = String(opts.body)
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify(reply) } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

const NOTICE = `수신 가람고등학교장
제목 2027학년도 동아리 운영 계획 제출 안내
1. 연수 일시: 2027. 3. 9.(화) 14:00
2. 제출 기한: 2027. 3. 12.(금)까지 공문으로 제출
붙임 운영 계획서 서식 1부.  끝.
시행 가나과-12 (2027. 3. 2.)`
const task = (단계, 마감) => ({ task: { 제목: '동아리 운영 계획 제출', 마감, 본문: 'b', 단계, 붙임: ['운영 계획서 서식'], 포인트: '' } })

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('work:addPicked'); i++) await new Promise((r) => setTimeout(r, 50))
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST', gemini_key: '', openai_key: '', claude_key: '' })
  const model = { provider: 'exaone', model: 'k-exaone_v2.5' }
  const analyze = (kind, text) => call('ai:analyze', { filename: '가짜.txt', text, kind, jobTitle: '동아리', model })

  console.log('1. 받은 공문 — 문서에 있는 날짜만')
  reply = task([{ 할일: '연수 참석', 날짜: '2027-03-09', 근거: '연수 일시: 2027. 3. 9.(화)', 서식: '' }, { 할일: '초안 쓰기', 날짜: '2027-03-05', 근거: '3월 5일까지', 서식: '운영 계획서 서식' }, { 할일: '공문 제출', 날짜: '2027-03-12', 근거: '제출 기한', 서식: '' }], { 날짜: '2027-03-12', 근거: '제출 기한' })
  const a = await analyze('개별 공문', NOTICE)
  const d = a.drafts[0]
  ok(a.ok && a.drafts.length === 1 && d.kind === '개별 공문', '한 공문은 업무 하나')
  ok(d.due === '2027-03-12' && /제출 기한/.test(d.due_source), `마감 ${d.due} · 근거 ${d.due_source}`)
  ok(d.steps.map((x) => x.due_date).join() === '2027-03-09,,2027-03-12', `지어낸 3월 5일은 비움: ${d.steps.map((x) => x.due_date || '-').join()}`)
  const asNotice = sent

  console.log('\n2. 내가 쓴 기안문 — 묻는 말이 다르다')
  const b = await analyze('기안문/계획서', '동아리 축제 운영 계획(안)\n가. 행사: 2027. 5. 20.(목)')
  ok(b.ok && b.drafts[0].kind === '기안문/계획서', '종류가 남는다')
  ok(sent !== asNotice && /기안문|계획서/.test(sent), '기안문 지시문으로 보냄')
  ok(b.drafts[0].steps.every((x) => !x.due_date) && !b.drafts[0].due, '그 문서에 없는 날짜는 하나도 안 들어감')

  console.log('\n3. 길라잡이 — 예전처럼 여러 건')
  reply = { tasks: [{ 제목: '수요조사', 시기_표시: '3월 2주', 시기_원본: '3월', 본문: '', 절차: '1. 설문\n2. 정리', 포인트: '', 내업무: true }, { 제목: '계약', 시기_표시: '4월 1주', 시기_원본: '4월', 본문: '', 절차: '1. 공고', 포인트: '', 내업무: true }] }
  const g = await analyze('길라잡이/매뉴얼', '3월 수요조사 4월 계약')
  ok(g.drafts.length === 2 && g.drafts.every((x) => !x.steps) && /1\. 설문/.test(g.drafts[0].workflow), '두 건 · 절차 글 그대로')

  console.log('\n4. 올린 파일을 자료로 — 고른 파일만')
  const [id] = await call('tasks:addMany', [{ title: '시험', task_date_display: '', task_date_raw: '', task_type: '개별 공문', workflow: '', draft_full: '', key_points: '', filename: '', is_completed: 0, document_id: 0, school_year: 2027 }])
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-gm-'))
  const [p1, p2] = ['고른 것.txt', '안 고른 것.txt'].map((n) => { const p = path.join(dir, n); fs.writeFileSync(p, 'x'); return p })
  ok((await call('work:addPicked', id, p2)).length === 0, '고르지 않은 경로는 받지 않음')
  next.open.push([p1])
  const picked = await call('files:pick')
  const files = picked.length ? await call('work:addPicked', id, picked[0].path) : []
  ok(files.length === 1 && files[0].kind === 'file' && files[0].name === '고른 것.txt', '고른 파일은 붙음')
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
