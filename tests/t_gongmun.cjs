// 공문 · 기안문에서 날짜 · 마감 · 붙임 · 단계 뽑기, AI 가 적은 날짜를 문서와 맞춰 보기 (빌드 없이). 글은 모두 지어낸 것
const fs = require('fs')
const path = require('path')
const ts = require('../node_modules/typescript')

const cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file).exports
  const m = { exports: {} }
  cache.set(file, m)
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  new Function('module', 'exports', 'require', code)(m, m.exports, (r) => (r.startsWith('.') ? load(path.join(path.dirname(file), `${r}.ts`)) : require(r)))
  return m.exports
}
const G = load(path.join(__dirname, '../shared/gongmun.ts'))
const W = load(path.join(__dirname, '../shared/work.ts'))

let fails = 0
const ok = (c, m, got) => { console.log(c ? '  ✓' : '  ✗', m, c || got === undefined ? '' : `→ ${JSON.stringify(got)}`); if (!c) fails++ }
const TODAY = '2026-12-24'
const ctx = (base = '', year = 0, today = TODAY) => ({ base, year, today })
const days = (text, c = ctx('2027-03-02', 2027)) => G.findDates(text, c).map((f) => (f.start ? `${f.start}~${f.ymd}` : f.ymd) + (f.deadline ? '!' : '')).join(' ')
const eq = (got, want, m) => ok(got === want, m, got)

console.log('1. 날짜 적는 꼴')
for (const [t, want] of [
  ['제출기한: 2027. 3. 12.(금)까지', '2027-03-12!'],
  ['2027.3.12.(금) 17:00까지 제출', '2027-03-12!'],
  ['2027년 3월 12일(금)까지 공문으로 제출', '2027-03-12!'],
  ['2027-03-12 까지', '2027-03-12!'],
  ['2027/3/12까지', '2027-03-12!'],
  ['초·중·고 해당 교육지원청 26. 9. 11.(금)까지', '2026-09-11!'],
  ["'27. 3. 12.(금)한 제출 마감", '2027-03-12!'],
  ['3. 12.(금)까지 제출', '2027-03-12!'],
  ['3.12.(금)까지', '2027-03-12!'],
  ['3월 12일까지 제출', '2027-03-12!'],
  ['3/12(금)까지 회신', '2027-03-12!'],
  ['3. 12. 전까지', '2027-03-12!'],
  ['3. 12.(금), 14:00 시청각실에서 연수', '2027-03-12'],
  ['신청 기간: 2027. 3. 2.(화) ~ 3. 12.(금)', '2027-03-02~2027-03-12!'],
  ['운영 기간: 2027. 12. 20. ~ 1. 14.', '2027-12-20~2028-01-14'],
  ['수요조사 3. 2.(화)~5.(금)', '2027-03-02~2027-03-05'],
  ['3월 2일 ~ 5일 접수', '2027-03-02~2027-03-05'],
  ['1. 3. 12.(금)까지 제출', '2027-03-12!'],
  ['신청 3. 5.까지, 결과 제출 4. 9.까지', '2027-03-05! 2027-04-09!']
]) eq(days(t), want, t)

console.log('2. 날짜가 아닌 것')
for (const t of ['평균 3.5점 이상', '1. 2. 가. 나.', '3.1운동 기념', '제2.3판', '예산 1.5배', '전화 055-210-5123', '2/3 이상 찬성', '1/2학기', '3월 중 제출', '3월 말까지', '1. 관련: 가나다교육청 정책과-123(2027. 2. 20.)', '시행 가나과-77 (2027. 3. 2.)', '「가나다 법률」(2016. 12. 20. 개정)에 따라', '2027. 3. 1. 기준 학생 수', '2027. 13. 40.까지', '교육과-2027 문서', '회의 14:30~15:20', '2. 30.까지'])
  eq(days(t), '', t)

console.log('3. 연도가 안 적힌 날짜 — 3월에 시작하는 학년도')
const y = (t, c) => G.findDates(t, c).map((f) => f.ymd + (f.check ? '?' : '')).join(' ')
eq(y('3. 12.까지', ctx('2026-12-20')), '2027-03-12', '12월 공문의 3월 기한은 이듬해')
eq(y('12. 30.까지', ctx('2026-12-20', 2027)), '2026-12-30', "'2027학년도' 공문이라도 시행일 바로 뒤의 12월은 올해")
eq(y('2. 10.까지', ctx('2026-11-02', 2026)), '2027-02-10', '2월 기한은 같은 학년도의 이듬해')
eq(y('12. 1. 결과 발표회를 연다', ctx('2027-03-05', 2027)), '2027-12-01', '3월 공문의 12월 행사')
eq(y('3. 12. 실시한 연수', ctx('2026-05-20', 2026)), '2026-03-12', '두 달 전 일은 지난 일로')
eq(y('3. 2. 개학', ctx('2027-02-10', 2027)), '2027-03-02', '2월에 온 새 학년도 문서의 3월')
eq(y('9. 1.에 시작', ctx('2027-02-10', 2027)), '2027-09-01', '2월에 온 새 학년도 문서의 9월')
eq(y('3. 13.(금)까지', ctx('')), '2026-03-13', '시행일을 몰라도 요일로 연도를 안다')
eq(y('3. 12.까지', ctx('')), '2027-03-12?', '기댈 것이 없으면 확인하라는 표시')
eq(y('6. 25.까지', { ...ctx(''), near: '2027-07-21' }), '2027-06-25', '문서의 다른 날짜와 같은 학년도로')
eq(y('4. 9.까지', ctx('', 2024)), '2024-04-09', '묵은 학년도 문서')
ok(/수요일/.test(G.findDates('2027. 3. 12.(수)까지', ctx('2027-03-02'))[0].check), '적힌 요일이 다르면 알린다')
eq(y('3. 12.(금)까지', ctx('2027-03-02')), '2027-03-12', '요일이 맞으면 표시 없음')

console.log('4. 받은 공문 — 빠른 정리')
const NOTICE = `가나다교육지원청

수신  관내 고등학교장
(경유)
제목  2027학년도 방과후학교 운영 계획 제출

1. 관련: 가나다교육청 방과후과-101(2027. 2. 24.)
2. 2027학년도 방과후학교 운영을 위하여 운영 계획서를 다음과 같이 제출하여 주시기 바랍니다.
  가. 제출 자료: 운영 계획서 1부
  나. 제출 기한: 2027. 3. 12.(금)까지
  다. 제출 방법: 공문 제출
3. 담당자 연수를 아래와 같이 실시하오니 참석하여 주시기 바랍니다.
  가. 연수 일시: 2027. 3. 9.(화) 14:00
  나. 장소: 가나다교육지원청 대회의실

구분 제출처 제출기한
초·중·고등학교 가나다교육지원청 3. 12.(금)
교육지원청 방과후과 3. 19.(금)

붙임  1. 2027학년도 방과후학교 운영 계획서 서식(학교 제출용) 1부.
      2. 작성 예시 1부.  끝.

가나다교육지원청교육장

시행 방과후과-1234 (2027. 3. 2.)  접수
전화 055-000-0000`
const file = '방과후 공문.hwp'
eq(G.detectKind(file, NOTICE, '가람고등학교').kind, G.NOTICE, '받은 공문으로 안다')
const q = G.quickFacts([{ name: file, text: NOTICE }], G.NOTICE, TODAY)
eq(q.title, '2027학년도 방과후학교 운영 계획 제출', '제목')
eq(q.docNo, '방과후과-1234', "문서번호는 시행 줄의 것 ('관련' 이 아니라)")
eq(q.docDate, '2027-03-02', '시행일')
eq(q.due, '2027-03-12', '마감')
ok(q.dueSource.includes('2027. 3. 12.(금)까지') || q.dueSource.includes('3. 12.(금)'), '마감이 적힌 문장', q.dueSource)
eq(q.attachments.join('|'), '2027학년도 방과후학교 운영 계획서 서식(학교 제출용)|작성 예시', '붙임')
ok(q.dated.some((s) => s.due_date === '2027-03-09' && /연수/.test(s.title)), '연수 날짜도 단계로', q.dated.map((s) => s.title))
ok(!q.dated.some((s) => s.due_date === '2027-03-19'), '교육지원청이 할 일은 뺀다')
ok(!q.dated.some((s) => ['2027-02-24', '2027-03-02'].includes(s.due_date)), '관련 공문 · 시행일은 빼다')
const tpl = W.STEP_TEMPLATES.find((t) => t.id === G.guessTemplate(G.NOTICE, q.title))
const mixed = G.mixSteps(tpl.steps, q.dated, q.due, q.dueSource, q.dueCheck)
eq(mixed.filter((s) => s.due_date === '2027-03-12').length >= 1 && mixed[mixed.length - 1].title, '공문으로 제출', '마감은 제출 단계에')
ok(mixed.findIndex((s) => s.due_date === '2027-03-09') < mixed.length - 1, '연수는 제출보다 앞')
ok(mixed.filter((s) => !s.due_date).every((s) => !s.source), '문서에 없는 단계에는 날짜도 문장도 없다')

console.log('5. 내가 쓴 계획서')
const PLAN = `2027학년도 가람 독서 캠프 운영 계획(안)

1. 목적: 함께 읽는 즐거움을 안다.
2. 일시: 2027. 7. 21.(수) ~ 7. 22.(목)
3. 추진 일정
  가. 참가 신청서 배부: 6. 14.(월)
  나. 참가 신청 접수: 6. 14.(월) ~ 6. 18.(금)
  다. 물품 품의: 6. 25.(금)까지
  라. 정산 및 결과 보고: 8. 6.(금)까지
4. 예산: 1,200,000원
위와 같이 독서 캠프를 운영하고자 합니다.`
eq(G.detectKind('독서 캠프 계획.hwp', PLAN, '가람고등학교').kind, G.DRAFT, '계획서로 안다')
const p = G.quickFacts([{ name: '독서 캠프 계획.hwp', text: PLAN }], G.DRAFT, TODAY)
eq(p.title, '2027학년도 가람 독서 캠프 운영 계획(안)', '제목')
eq(p.dated.map((s) => s.due_date.slice(5)).join(' '), '06-14 06-18 06-25 07-22 08-06', '추진 일정이 날짜 차례로')
ok(p.dated.some((s) => s.title === '물품 품의'), '날짜를 뺀 할 일 이름', p.dated.map((s) => s.title))
eq(p.due, '2027-08-06', '마지막 보고가 마감')
eq(G.guessTemplate(G.DRAFT, p.title), 'event', '행사 틀')
const none = G.quickFacts([{ name: '계획.txt', text: '교내 정리 계획(안)\n3월 중 실시하고자 합니다.' }], G.DRAFT, TODAY)
ok(!none.due && !none.dated.length, '날짜가 없으면 비워 둔다', none)
ok(G.mixSteps(tpl.steps, none.dated, none.due, '').every((s) => !s.due_date), '틀에도 날짜를 지어 넣지 않는다')

const table = G.quickFacts([{ name: '체육대회 계획.hwpx', text: `2026학년도 교내 체육대회 운영 계획
 ○ 일시: 2026. 10. 16.(금) 09:00~15:30
| 구분 | 일정 | 담당 |
| --- | --- | --- |
| 학부모 안내 | 9. 21.(월)까지 | 담당자 |
| 물품 구입 품의 | 9월 25일 | 행정실 |
| 결과 보고 | 10. 30.(금) | 담당자 |` }], G.DRAFT, TODAY)
eq(table.dated.map((s) => s.due_date.slice(5) + s.title).join('|'), '09-21학부모 안내|09-25물품 구입 품의|10-16행사 · 운영 진행|10-30결과 보고', '표로 적은 일정')
eq(table.due, '2026-10-30', "중간의 '까지' 가 아니라 마지막 보고가 마감")

console.log('6. 문서 종류')
const kind = (n, t = '') => G.detectKind(n, t, '가람고등학교').kind
eq(kind('(가람고등학교-2338 (본문)) 개최.pdf', '가람고등학교\n수신 내부결재\n제목 위원회 개최'), G.DRAFT, '내부결재')
eq(kind('(가람고등학교-7562 (본문) 가나다교육지원청 센터) 안내.odt', '안내'), G.NOTICE, '보낸 곳이 있는 이름')
eq(kind('2026 학교폭력 업무 길라잡이.pdf', '가'.repeat(100)), G.GUIDE, '길라잡이')
eq(kind('(가람고등학교-7 (본문) 가나다교육청) 매뉴얼 안내.pdf', '안내'), G.NOTICE, "이름에 '매뉴얼' 이 든 공문")
eq(kind('자료.pdf', '가'.repeat(40000)), G.GUIDE, '아주 긴 문서')
eq(kind('자료집.txt', '가람고등학교\n수신 가나다교육지원청교육장\n제목 계획 제출\n'), G.DRAFT, '우리 학교가 보내는 공문')

console.log('7. AI 가 적은 날짜 — 문서에 있는 것만')
const ai = G.draftFromAi({
  마감: { 날짜: '2027-03-12', 근거: '제출 기한: 2027. 3. 12.(금)까지' },
  단계: [
    { 할일: '1. 담당자 연수 참석', 날짜: '2027-03-09', 근거: '연수 일시: 2027. 3. 9.(화) 14:00', 서식: '' },
    { 할일: '운영 계획서 작성', 날짜: '2027-03-08', 근거: '3월 8일까지 작성', 서식: '운영 계획서 서식' },
    { 할일: '내부결재', 날짜: '', 근거: '', 서식: '' },
    { 할일: '공문 제출', 날짜: '2026-03-12', 근거: '', 서식: '' }
  ],
  붙임: ['작성 예시', '없는 붙임']
}, '', NOTICE, TODAY)
eq(ai.steps.map((s) => s.due_date).join('|'), '2027-03-09|||2027-03-12', '지어낸 날짜는 버리고 틀린 연도는 문서대로')
ok(ai.steps[0].source.includes('연수 일시') && ai.steps[1].source === '', '날짜마다 문서의 문장')
eq(ai.steps[0].title, '담당자 연수 참석', '번호는 뗀다')
eq(ai.due, '2027-03-12', '마감')
eq(ai.attachments.join(), '작성 예시', '없는 붙임은 뺀다')
const bad = G.draftFromAi({ 마감: { 날짜: '2027-04-30', 근거: '4월 30일까지' }, 단계: [{ 할일: '제출', 날짜: '2027-04-30' }] }, '', NOTICE, TODAY)
ok(!bad.due && !bad.steps[0].due_date, '문서에 없는 마감은 비운다')
const ref = G.draftFromAi({ 단계: [{ 할일: '관련 공문 확인', 날짜: '2027-02-24' }] }, '', NOTICE, TODAY)
ok(!ref.steps[0].due_date, '관련 공문의 날짜는 할 일 날짜가 아니다')
const old = G.draftFromAi({ 시기_원본: '2027. 3. 12.(금)까지' }, '1. 연수 참석(3. 9.)\n2. 계획서 작성(3. 5.까지)\n3. 제출(3. 12.까지)', NOTICE, TODAY)
eq(old.steps.map((s) => s.due_date).join('|'), '2027-03-09||2027-03-12', '절차 글만 온 답도 문서와 맞춰 본다')
const odd = G.draftFromAi({ 단계: ['문자만', null, 3, { 할일: '' }], 마감: '2027. 3. 12.' }, '', NOTICE, TODAY)
ok(odd.steps.length >= 2 && odd.due === '2027-03-12', '모양이 어긋난 답도 견딘다', odd.steps.map((s) => s.title))

console.log('8. 저장할 모양')
eq(G.weekText('2027-03-12'), '3월 2주', '시기')
eq(G.whenOf('', [G.draftStep({ title: 'a', due_date: '2027-05-01' }), G.draftStep({ title: 'b', due_date: '2027-04-01' }, { on: false })]), '5월 1주', '마감이 없으면 켜 둔 첫 날짜')
eq(G.stepsToSave([G.draftStep({ title: ' 가 ' }), G.draftStep({ title: '나' }, { on: false }), G.draftStep({ title: '' })]).map((s) => s.title).join(), '가', '끈 단계 · 빈 단계는 빼고')
eq(G.placeDue([G.draftStep({ title: '모으기' })], '2027-03-12', '문장').map((s) => s.title).join(), '모으기,제출 · 마감', '낼 단계가 없으면 한 줄 더한다')

console.log('9. 기한이 여럿이거나 말로 적힌 공문')
{
  const two = '수신 가나고등학교장\n제목 연구학교 운영 안내\n1. 관련: 정책과-12(2027. 2. 20.)\n2. 계획서는 2027. 4. 9.(금)까지 제출하여 주시기 바랍니다.\n3. 결과 보고서는 2027. 11. 26.(금)까지 제출하여 주시기 바랍니다.\n시행 정책과-345(2027. 3. 5.)'
  const c = G.dueChoicesFor([two], TODAY)
  eq(c.dues.map((d) => d.ymd).join(' '), '2027-04-09 2027-11-26', '기한 둘을 이른 것부터')
  ok(c.dues.every((d) => d.what && d.source.includes('제출')), '무엇인지와 문장도', c.dues)
  eq(G.dueChoicesFor(['2. 신청서를 2027. 4. 9.(금)까지 제출하여 주시기 바랍니다.\n시행 정책과-345(2027. 3. 5.)'], TODAY), undefined, '기한이 하나면 묻지 않는다')
  const say = (s, base = '\n시행 정책과-345(2027. 3. 5.)') => G.dueChoicesFor([`${s}${base}`], TODAY)?.loose.map((l) => l.ymd || '모름').join(' ')
  eq(say('2. 점검 결과를 이번 달 말일까지 제출하여 주시기 바랍니다.'), '2027-03-31', '이번 달 말일 (시행일의 달)')
  eq(G.dueChoicesFor(['4. 점검표는 이번 달 말일까지 회신하여 주시기 바랍니다.'], TODAY).loose[0].what, '점검표는 이번 달 말일까지 회신', '단계 이름은 번호와 맺음말을 뺀다')
  eq(say('2. 실적을 6월 말까지 제출하여 주시기 바랍니다.'), '2027-06-30', '6월 말')
  eq(say('2. 정산서는 행사 종료 후 14일 이내에 제출하여 주시기 바랍니다.'), '모름', '셈할 수 없으면 문장만')
  eq(say('2. 명단은 시행일로부터 10일 이내에 회신하여 주시기 바랍니다.'), '2027-03-15', '시행일로부터 10일')
  eq(say('2. 점검 결과를 이번 달 말일까지 제출하여 주시기 바랍니다.', ''), '모름', '시행일을 모르면 셈하지 않는다')
  eq(say('2. 학기말 고사 이후 자율 활동 운영 자료를 안내합니다.'), undefined, '기한이 아닌 말은 넘긴다')
  eq(say('1. 관련: 3월 말 제출 요청'), undefined, '관련 줄은 보지 않는다')
}

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
