// 날짜가 있는 단계 — 화면 · 알림에 무엇이 드는지, 도우미가 단계를 넣을 업무 찾기, 단계에서 문서 만들기 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const W = loadShared('work')
const A = loadShared('agent')
const G = loadShared('gianmun')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const T = '2026-05-20'
const st = (id, due_date, more = {}) => ({ id, task_id: 1, task_title: '방과후', title: `단계${id}`, due_date, form_note: '', done: 0, task_done: 0, ...more })
const ids = (l) => l.map((s) => s.id).join()

console.log('1. 화면 · 알림')
const list = [st(1, '2026-05-25'), st(2, '2026-05-20'), st(3, '2026-05-18'), st(4, '2026-05-01'), st(5, '2025-05-20'), st(6, '2026-05-20', { done: 1 }), st(7, '2026-05-21', { task_done: 1 }), st(8, ''), st(9, '2026-05-23'), st(10, '2026-05-16')]
ok(ids(W.pendingSteps(list, T)) === '4,10,3,2,9,1', '화면 — 끝난 것 · 완료한 업무 · 날짜 없는 것 · 한 달 넘게 지난 것은 뺌')
ok(ids(W.alertSteps(list, T, 3)) === '3,2,9', '알림 — 사흘 안에 닥치는 것과 막 지난 것만')
ok(ids(W.alertSteps(Array.from({ length: 300 }, (_, i) => st(i + 1, '2025-03-10')), T, 30)) === '', '옛 날짜 300건이 있어도 알리지 않음')

console.log('\n2. 도우미 — 단계 넣기')
const tasks = [{ id: 1, title: '2026학년도 방과후학교 운영 계획 제출', is_completed: 0 }, { id: 2, title: '과학의 날 행사', is_completed: 0 }, { id: 3, title: '과학의 달 행사 보고', is_completed: 0 }, { id: 4, title: '체육대회', is_completed: 1 }]
const plan = (...a) => A.placeSteps(A.buildPlan(A.parseActions({ 할일: a.map((x) => ({ 종류: '단계', ...x })) })), tasks)
let p = plan({ 업무번호: 1, 업무: '방과후학교 운영 계획 제출', 제목: '수요 조사', 날짜: '2026-06-01', 서식: '[붙임 1] 조사표' })
ok(p.length === 1 && !p[0].bad && p[0].step.taskId === 1 && p[0].step.due === '2026-06-01' && p[0].step.note.includes('조사표') && p[0].label.includes('6. 1.(월) · 수요 조사') && p[0].label.includes('2026학년도 방과후'), `번호로 찾음: ${p[0].label}`)
ok(plan({ 업무번호: 2, 업무: '방과후학교 운영 계획 제출', 제목: 'ㄱ' })[0].step.taskId === 1, '번호와 이름이 어긋나면 이름을 따름')
ok(plan({ 업무: '과학의 날 행사', 제목: 'ㄱ' })[0].step.taskId === 2, '이름만으로')
ok(!!plan({ 업무: '과학', 제목: 'ㄱ' })[0].bad && !!plan({ 업무번호: 77, 업무: '급식', 제목: 'ㄱ' })[0].bad && !!plan({ 업무번호: 77, 제목: 'ㄱ' })[0].bad, '여럿이거나 없으면 넣지 못하게 표시')
ok(plan({ 업무번호: 1, 제목: 'ㄱ', 날짜: '6월 1일' })[0].step.due === '' && !plan({ 업무번호: 1, 제목: '' }).length && !plan({ 제목: 'ㄱ' }).length, '틀린 날짜는 비우고, 제목 · 업무가 없으면 버림')
ok(A.actionGuide(T).includes('"종류":"단계"'), '안내에 단계 넣는 법')
const line = W.stepForAi({ title: '계획서', due_date: '', ref_date: '2025-03-05', done: 0, form_note: '' }, 0)
ok(line.includes('지난번') && !line.includes('기한 2025'), `참고 날짜는 기한으로 적지 않음: ${line}`)
ok(['이번 주 할 일 알려 줘', '방과후 업무에 단계 추가해 줘', '마감 언제야'].every(W.asksDue) && !W.asksDue('안녕'), '기한을 묻는 질문')

console.log('\n3. 단계에서 문서 만들기')
const title = (t, title, form_note = '') => W.docTitleOf(t, { title, form_note })
ok(title('방과후학교 운영', '운영 계획서 작성') === '방과후학교 운영 계획서', title('방과후학교 운영', '운영 계획서 작성'))
ok(title('방과후학교', '내부결재', '[붙임 1] 운영 계획서 서식') === '방과후학교 운영 계획서', '서식 이름이 있으면 그것으로')
ok(title('방과후학교 결과 보고', '결과 보고') === '방과후학교 결과 보고', '이미 든 말은 되풀이하지 않음')
ok(['결과 보고', '운영 계획 세우기', '참가 신청', '자료 제출', '내부결재'].map(G.guessGianmunKind).join() === 'report,plan,apply,reply,notify', '기안 종류 짐작')
console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
