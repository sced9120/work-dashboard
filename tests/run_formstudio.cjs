// 학교 문서 만들기 작업 화면 — ② 양식을 등록하면 그 양식을 토대로 (studio:formDraft · formBuild · save), 양식 없이는 작업실 그대로 (studio:draft 의 hint · names).
// 빌드된 앱의 IPC 로. AI 는 가로채 가짜로 답하고, 한글은 켜지 않는다. 이름 · 번호는 지어낸 것.
// 빌드 결과가 다른 곳에 있으면 ORBIT_MAIN=경로 로 준다.
process.env.ORBIT_NO_HANCOM = '1'
const path = require('path')
const fs = require('fs')
const AdmZip = require(path.join(__dirname, '../node_modules/adm-zip'))
const { handlers, next, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const textOf = (file) => new AdmZip(file).getEntries().filter((e) => /Contents\/section\d+\.xml$/.test(e.entryName)).map((e) => e.getData().toString('utf8')).join('')
const MODEL = { provider: 'exaone', model: 'k-exaone_v2.5' }

const log = []
/** 양식으로 쓸 때 돌려줄 새 문서 — 양식 모양(frame)을 읽은 뒤 정한다 */
let composed = ''
function reply(body) {
  if (body.includes('검사관입니다')) return '## 검사\n- [P1] 날짜 꼴을 양식처럼 고침\n## 물을 것\n- 장소가 그대로 교무실인가 | 교무실\n## 고친 문서\n그대로'
  if (body.includes('--- 양식 ---')) {
    // 가명이 보이면 그대로 되돌려 쓴다(되돌리기 시험)
    const aliases = [...new Set(body.match(/관련인[A-Z]/g) ?? [])]
    return composed.replace('{담당}', aliases.join(', ') || '담당자')
  }
  if (body.includes('차례를 세워')) return '제목: 체험학습 안전 계획\n# 목적 — 왜\n# 추진 내용 — 표\n붙임 계획: 없음'
  if (body.includes('이번에 쓸 부분')) return '제목: 체험학습 안전 계획\n# 목적\n가. 학생 안전\n# 추진 내용\n가. 사전 교육'
  if (body.includes('하나하나 맞춰')) return '## 검사\n- 없음\n## 물을 것\n- 없음\n## 고칠 줄\n'
  return '알 수 없음'
}
global.fetch = async (url, opts = {}) => {
  const body = opts.body ? String(opts.body) : ''
  log.push({ url: String(url), body })
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply(body) } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

;(async () => {
  require(process.env.ORBIT_MAIN || path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('studio:formDraft'); i++) await new Promise((r) => setTimeout(r, 50))
  ok(['studio:formDraft', 'studio:formBuild', 'studio:draft', 'studio:save'].every((h) => handlers.has(h)), 'studio:formDraft · formBuild 처리기가 있음')
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST-EXAONE', gemini_key: '', openai_key: '', claude_key: '' })

  console.log('1. 양식 등록')
  const dir = fs.mkdtempSync(path.join(USER_DATA, 'form-'))
  const formFile = path.join(dir, '성적관리위원회양식.hwpx')
  next.save.push(formFile)
  const nd = await call('hwp:newDoc', {
    name: '성적관리위원회양식',
    text: '2025학년도 학업성적관리위원회 개최 계획\n1. 일시: 2025. 3. 5.(수) 16:00\n2. 장소: 교무실\n3. 안건: 지필평가 계획 심의\n위원 여러분의 참석을 부탁드립니다.\n가나고등학교장'
  })
  ok(nd.ok && fs.existsSync(formFile), '시험용 양식(.hwpx) 만듦')
  next.open.push([formFile])
  const added = await call('hwpforms:add', '학업성적관리위원회')
  ok(added.added.length === 1, '양식 보관함에 넣음(문서 종류에 묶음)')
  const formId = added.added[0].id
  const frame = await call('hwpforms:frame', { id: formId })
  const texts = frame.blocks.filter((b) => b.kind === 'text')
  ok(frame.ok && texts.length >= 6, `양식 문단 ${texts.length}개`)
  const id = (t) => texts.find((b) => b.text.includes(t)).id
  composed = [
    `[${id('개최 계획')}] 2026학년도 학업성적관리위원회 개최 계획`,
    `[${id('일시')}] 1. 일시: 2026. 3. 4.(수) 16:00`,
    `[${id('장소')}] 2. 장소: 교무실`,
    `[${id('안건')}] 3. 안건: 2026학년도 지필평가 계획 심의 (담당: {담당})`,
    `[${id('참석')}] 위원 여러분의 참석을 부탁드립니다.`,
    `[${id('학교장')}] 가나고등학교장`,
    '메모: 양식 값을 그대로 둔 것: 장소'
  ].join('\n')

  console.log('\n2. 양식을 토대로 설계도 짜기')
  next.open.push([path.join(dir, '지침.txt')])
  fs.writeFileSync(path.join(dir, '지침.txt'), '지필평가 계획 지침\n담당 교사: 김철수\n연락 010-1234-5678\n평가 비율 60%', 'utf8')
  const src = await call('studio:add', false)
  ok(src.added.length === 1, '근거 자료 넣음')
  log.length = 0
  const r = await call('studio:formDraft', {
    req: { formId, title: '2026학년도 학업성적관리위원회 개최 계획', content: '3월 4일 수요일 16시. 지필평가 계획 심의. 김철수 학생 사례 보고(보고: 길동)', hint: '문서: 학업성적관리위원회 회의록', names: ['길동'] },
    model: MODEL
  })
  ok(r.ok, `성공: ${r.error || ''}`)
  ok(log.length === 2, `쓰기 1 · 검사관 1 = 2번 물음: ${log.length}`)
  const first = log[0].body
  const sent = log.map((l) => l.body).join('\n')
  ok(first.includes('--- 양식 ---') && first.includes('학업성적관리위원회 개최 계획') && first.includes('지필평가 계획 심의'), '양식의 문단을 함께 보냄(양식을 토대로)')
  ok(first.includes('문장과 구성은 그대로') && first.includes('양식에 없던 문단'), '양식 구성 그대로 · 지어내지 말라는 지시')
  ok(first.includes('문서 제목: 2026학년도 학업성적관리위원회 개최 계획'), '① 문서 제목을 넣을 내용에')
  ok(first.includes('지필평가 계획 지침') && first.includes('평가 비율 60%'), '근거 자료 글을 넣을 내용에')
  ok(first.includes('--- 문서 종류 ---') && first.includes('학업성적관리위원회 회의록'), '문서 종류의 쓰는 법을 참고로')
  ok(!sent.includes('김철수') && !sent.includes('010-1234-5678') && !sent.includes('길동'), '이름 · 휴대전화 · 직접 적은 이름은 보내지 않음')
  ok(/관련인[A-Z]/.test(first), '이름은 가명(관련인A …)으로')
  const lines = r.plan.split('\n')
  ok(lines.every((l) => /^\[[PTB]\d+\]|^\|/.test(l)), `설계도는 양식 번호 줄: ${lines[0]}`)
  ok(r.plan.includes('2026학년도 학업성적관리위원회 개최 계획') && r.plan.includes('2. 장소: 교무실') && r.plan.includes('가나고등학교장'), '양식의 제목 · 항목 줄 · 학교장 줄이 남음')
  ok(r.plan.includes('김철수') && r.plan.includes('길동') && !/관련인[A-Z]/.test(r.plan), '돌아온 설계도에서 가명을 되돌림')
  ok(!r.plan.includes('메모'), '메모 줄은 설계도에 없음')
  ok(r.findings.includes('날짜 꼴') && r.findings.includes('AI 메모') && r.questions.includes('장소'), '검사관 결과 · 물을 것')
  ok(!r.sentToAi.includes('김철수') && r.sentToAi.includes('검사관'), 'AI에 보낸 글(가명)을 화면에 줌')

  console.log('\n3. 한글로 짜기 · 저장 (한글 없이)')
  const plan = r.plan.replace('2. 장소: 교무실', '2. 장소: 시청각실')
  const b = await call('studio:formBuild', { formId, plan, title: '2026 성적관리위원회' })
  ok(b.ok && b.formats.join() === 'hwpx' && !b.pdf, `양식과 같은 꼴(.hwpx)만, 미리보기 없음: ${b.formats}`)
  ok(b.notes.some((n) => n.includes('한글')), '한글이 없다는 알림')
  ok(!(await call('studio:save', 'hwp')).ok, '.hwp 는 한글이 있어야')
  const out = path.join(USER_DATA, '결과.hwpx')
  next.save.push(out)
  const sv = await call('studio:save', 'hwpx')
  ok(sv.ok && sv.path === out && fs.existsSync(out), `저장함: ${sv.message}`)
  const xml = textOf(out)
  ok(xml.includes('2026학년도 학업성적관리위원회 개최 계획') && xml.includes('시청각실') && xml.includes('김철수'), '고친 설계도대로 짬')
  ok(!xml.includes('2025. 3. 5.') && !xml.includes('2. 장소: 교무실'), '양식의 지난 값은 남지 않음')
  ok(xml.includes('가나고등학교장'), '양식 문장은 그대로')
  const bad = await call('studio:formBuild', { formId, plan: '  ', title: '' })
  ok(!bad.ok, '빈 설계도는 오류')
  const noForm = await call('studio:formDraft', { req: { formId: 99999, title: 'x', content: 'y' }, model: MODEL })
  ok(!noForm.ok && noForm.error.includes('양식'), '없는 양식은 알림')
  const empty = await call('studio:formDraft', { req: { formId, title: ' ', content: ' ' }, model: MODEL })
  ok(!empty.ok, '제목 · 내용이 다 비면 오류')

  console.log('\n4. 양식 없이 — 작업실 그대로 (문서 종류 안내 · 더 가릴 이름)')
  await call('studio:remove', src.added[0].id)
  log.length = 0
  const d = await call('studio:draft', {
    req: { ask: '문서 제목: 체험학습 안전 계획\n\n인솔 길동 선생님', sendImages: false, scanImages: [], hint: '문서: 현장체험학습 계획서\n쓰는 법: 개조식', names: ['길동'] },
    model: MODEL
  })
  ok(d.ok, `성공: ${d.error || ''}`)
  const all = log.map((l) => l.body).join('\n')
  ok(all.includes('## 문서 종류 안내(참고)') && all.includes('현장체험학습 계획서'), '문서 종류 안내가 근거와 함께')
  ok(!all.includes('길동'), '직접 적은 이름은 가려서 보냄')

  console.log(fails ? `\n✗ ${fails}개 실패` : '\n✓ 모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
