// 전임자 공문 → 한 해 흐름 (3.9.15~): 묶기 · 달 정하기 · 반복 찾기 · 기한 · 흐름도. 지어낸 공문만 쓴다.
const { loadShared } = require('./tsload.cjs')
const Y = loadShared('yearplan')
const R = loadShared('repeat')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : ` — ${JSON.stringify(a)}`}`)

const footer = (no, ymd) => `시행 한빛고등학교-${no} (${ymd.replace(/-/g, '. ').replace(/\. 0/g, '. ')}.)  접수`
const body = (no, title, ymd) => ({ path: `C:/f/${no}-${ymd}.hwp`, name: `(한빛고등학교-${no} (본문)) ${title}.hwp`, dir: '공문', text: `수신 내부결재\n제목 ${title}\n1. 관련: 어느과-9(2020. 1. 2.)\n2. 위와 같이 지급하고자 합니다.  끝.\n${footer(no, ymd)}` })
const att = (no, title, more = {}) => ({ path: `C:/f/${no}-${title}.hwp`, name: `(한빛고등학교-${no} (첨부)) ${title}.hwp`, dir: '공문', text: '표', ...more })

console.log('1. 날짜 — 시행 줄 · 폴더 · 파일 이름. 모르면 비운다')
eq(Y.docDay(body(1, '가', '2025-03-31').text), '2025-03-31', '시행 줄의 날짜')
eq(Y.docDay('1. 관련: 학교-12(2025. 3. 4.)\n2. 행사일 2025. 5. 1.'), '', '관련 공문 · 행사 날짜는 쓰지 않음')
eq(Y.pathDay('2025학년도/03월', 'a.hwp'), { ymd: '', month: 3, year: 2025, why: '폴더 이름의 달' }, '2025학년도/03월')
eq(Y.pathDay('2026년/1월', 'a.hwp').year, 2025, '2026년 1월은 2025학년도')
eq(Y.pathDay('2025.11', 'a.hwp').month, 11, '2025.11 폴더')
eq(Y.pathDay('', '20250402_안내.hwp').ymd, '2025-04-02', '파일 이름 앞 날짜')
eq(Y.pathDay('', '체육대회(2025.5.3.) 안내.hwp').ymd, '', '제목 속 행사 날짜는 아님')
eq(Y.pathDay('3학년', 'a.hwp').month, 0, '"3학년" 은 3월이 아님')
eq(Y.pathDay('12월분 지급', 'a.hwp').month, 0, '"12월분" 은 그 달 폴더가 아님')

for (const [n, m, y] of [['2025.12 봉사비.hwp', 12, 2025], ['2025-11 월말보고.hwp', 11, 2025], ['202512 봉사비.hwp', 12, 2025], ['2026.1 봉사비.hwp', 1, 2025], ['2025 1-2학년 체험학습.hwp', 0, 0], ['2025-1-2학년 체험학습.hwp', 0, 0], ['2025-1학기 계획.hwp', 0, 0], ['2025.1.2학년 안내.hwp', 0, 0], ['2025 12 학급 안내.hwp', 0, 0]]) { const d = Y.pathDay('', n); eq([d.ymd, d.month, d.year], ['', m, y], n) }
for (const [n, d] of [['20250305 안내.hwp', '2025-03-05'], ['2025.3.5. 안내.hwp', '2025-03-05'], ['2025-03-05_안내.hwp', '2025-03-05'], ['(2025.12.01) 안내.hwp', '2025-12-01'], ['2025 03 05 안내.hwp', '2025-03-05']]) eq(Y.pathDay('', n).ymd, d, n)
eq([Y.pathDay('2025년 공문/2025학년도/1월', 'a.hwp').year, Y.pathDay('2025학년도/2026년 1월', 'a.hwp').year, Y.pathDay('2025학년도/2026.1', 'a.hwp').year, Y.pathDay('2026학년도', '202601 가.hwp').year], [2025, 2025, 2025, 2026], '적혀 있는 학년도가 이김')
eq([Y.pathDay('2025 1-2학년', 'a.hwp').ymd, Y.pathDay('2025.11', 'a.hwp').ymd, Y.pathDay('2025.11.03', 'a.hwp').ymd], ['', '', '2025-11-03'], '폴더 이름도 같은 규칙')

console.log('\n2. 묶기 — 번호 · 학년도')
let g = Y.noticesOf([body(12, '현장체험학습 계획', '2024-04-02'), body(12, '배움터지킴이 위촉', '2025-03-05'), att(12, '현장체험학습 계획 안전 점검표'), att(12, '배움터지킴이 위촉 동의서')])
eq(g.notices.map((n) => [n.title, n.year, n.files.length]).sort((a, b) => a[1] - b[1]), [['현장체험학습 계획', 2024, 2], ['배움터지킴이 위촉', 2025, 2]], '한 폴더에 섞인 같은 번호(해가 다름)를 가름')
g = Y.noticesOf([{ ...body(7, '가정통신문 발송', '2025-05-02'), dir: '공문/본문' }, att(7, '설문지', { dir: '공문/첨부' })])
eq(g.notices.map((n) => n.files.length), [2], '본문 · 첨부를 다른 폴더에 나눠 둬도 묶음')
g = Y.noticesOf([{ ...body(7, '가나다 안내', '2024-05-02'), dir: '2024학년도' }, { ...body(7, '라마바 안내', '2025-05-02'), dir: '2025학년도' }, att(7, '서식', { dir: '2025학년도' })])
eq(g.notices.map((n) => [n.year, n.files.length]), [[2024, 1], [2025, 2]], '학년도 폴더마다 따로')
g = Y.noticesOf([body(3, '같은 공문', '2025-05-02'), { ...body(3, '같은 공문', '2025-05-02'), dir: '백업', path: 'C:/b/3.hwp' }])
eq(g.notices.length, 1, '두 폴더에 복사해 둔 같은 공문은 하나')
g = Y.noticesOf([{ path: 'x', name: '붙임1 서식.hwp', dir: 'a', text: '' }, { path: 'y', name: '운영 계획.hwp', dir: 'a', text: '' }, { path: 'z', name: '운영 결과.hwp', dir: 'a', text: '' }])
eq([g.notices.length, g.loose], [2, ['붙임1 서식.hwp']], '어느 공문의 붙임인지 모르면 따로 알림')

g = Y.noticesOf([body(5, '축제 계획', '2025-05-02'), att(5, '점검표', { text: footer(5, '2024-05-02') }), att(5, '배치도')])
eq(g.notices.map((n) => [n.year, n.files.length]).sort(), [[2024, 1], [2025, 2]], '본문이 하나여도 시행 줄이 다른 해인 첨부는 붙이지 않음')
g = Y.noticesOf([body(5, '축제 계획', '2025-05-02'), att(5, '지난해 결과', { text: '작성일 2024. 5. 2.' })])
eq(g.notices.map((n) => n.files.length), [2], '첨부 속의 지난해 날짜만으로는 가르지 않음')

console.log('\n3. 반복 찾기')
{
  const p0 = Y.makePlan(Y.noticesOf([['3', '2025-03-28'], ['4', '2025-04-28'], ['10', '2025-10-28']].map(([m, d], i) => body(300 + i, `${m}월 급식비 정산`, d))).notices)
  const r0 = p0.repeats[0]
  const oct = r0.notices.find((n) => n.month === 10).id
  const p1 = Y.dropFromRepeat(p0, r0.id, oct)
  eq([p1.repeats[0].repeat.months, p1.ones.map((o) => o.month)], [[3, 4], [10]], '10월 공문을 빼면 되풀이에서 10월도 빠짐')
  const hand = Y.toggleMonth ? Y.toggleMonth(Y.toggleMonth(r0, 10), 10) : r0
  eq(Y.dropFromRepeat({ ...p0, repeats: [hand] }, r0.id, oct).repeats[0].repeat.months, [3, 4, 10], '손으로 켠 달은 지킴')
  const two = { ...p0, repeats: [Y.makeRepeat(r0.id, [...r0.notices, { ...r0.notices.find((n) => n.month === 10), id: 'z' }])] }
  eq(Y.dropFromRepeat(two, r0.id, oct).repeats[0].repeat.months, [3, 4, 10], '그 달의 다른 공문이 있으면 그대로')
}
for (const [t, k] of [['2025학년도 3월분 배움터지킴이 봉사비 지급', '배움터지킴이봉사비지급'], ['배움터지킴이 봉사비 지급(4월)', '배움터지킴이봉사비지급'], ['제3회 학교운영위원회 개최', '학교운영위원회개최'], ['2025. 5월 급식비 정산의 건', '급식비정산'], ['3학년 진로 체험 안내', '3학년진로체험안내'], ['안전 점검 결과 제출(3.1.~3.31.)', '안전점검결과제출']]) eq(Y.plainKey(t), k, t)
const pay = [['3', '2025-03-31'], ['4', '2025-04-30'], ['5', '2025-05-30'], ['6', '2025-07-01'], ['7', '2025-07-31'], ['9', '2025-09-30'], ['10', '2025-10-31'], ['11', '2025-11-28'], ['12', '2025-12-30']].map(([m, d], i) => body(100 + i, `${m}월분 배움터지킴이 봉사비 지급`, d))
const files = [...pay, body(20, '학생회 임원 선거 계획', '2024-03-12'), body(21, '학생회 임원 선거 계획', '2025-03-10'), body(30, '학교 축제 계획', '2025-10-02'), { path: 'u', name: '제목만 있는 문서.hwp', dir: '공문', text: '내용' }, { path: 'v', name: '5월 안전교육 자료.hwp', dir: '공문', text: '내용' }]
let plan = Y.makePlan(Y.noticesOf(files).notices)
eq(plan.repeats.length, 1, '석 달 이상 나온 것만 반복 후보')
const r = plan.repeats[0].repeat
eq([r.title, r.when, r.day, r.months, r.share, r.lag], ['배움터지킴이 봉사비 지급', '말', 0, [3, 4, 5, 6, 7, 9, 10, 11, 12], true, 0], '월말 · 대상 달(6월분을 7월 1일에 낸 것은 6월로)')
eq(R.repeatName(r), '매월 말 · 배움터지킴이 봉사비 지급 (3~7월, 9~12월)', '이름')
eq(plan.ones.map((o) => [o.month, o.title, o.notices.length]), [[3, '학생회 임원 선거 계획', 2], [10, '학교 축제 계획', 1]], '해마다 같은 달의 같은 일은 한 줄 · 반복으로 보지 않음')
eq(plan.unknown.map((o) => [o.title, o.notices[0].hint?.month ?? 0]), [['제목만 있는 문서', 0], ['5월 안전교육 자료', 5]], '날짜를 모르면 따로 모음(짐작은 보여만 준다)')
const late = Y.makeRepeat('x', [['3', '2025-04-03'], ['4', '2025-05-07'], ['5', '2025-06-04']].map(([m, d], i) => Y.noticesOf([body(i, `${m}월분 강사비 지급`, d)]).notices[0])).repeat
eq([late.when, late.day, late.months, late.lag, R.monthTitle(late, 4)], ['초', 4, [4, 5, 6], 1, '3월분 강사비 지급'], '다음 달 초에 내는 일')
eq([[3, 6, 9, 12], [3, 9], [3, 4, 5], [3, 5, 10]].map(R.cycleOf), ['분기마다', '학기마다', '매월', '해마다'], '분기 · 학기 · 매월')
eq([R.monthsText([3, 5, 10]), R.monthsText([12, 1, 2, 3]), R.monthsText([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], ['3·5·10월', '3월, 12~2월', '3~12월'], '대상 달 적기')

console.log('\n4. 묶기 · 풀기 · 달 고치기')
let p2 = Y.breakRepeat(plan, plan.repeats[0].id)
eq([p2.repeats.length, p2.ones.length], [0, 11], '풀면 낱낱의 업무로')
p2 = Y.joinOnes(p2, p2.ones.filter((o) => /봉사비/.test(o.title)).map((o) => o.id))
eq([p2.repeats.length, p2.ones.length, p2.repeats[0].repeat.months.length], [1, 2, 9], '다시 묶기')
p2 = Y.setMonth(plan, plan.unknown[1].id, 5)
eq([p2.unknown.length, p2.ones.filter((o) => o.month === 5).length], [1, 1], '달을 정해 주면 그 달로')
p2 = Y.dropFromRepeat(plan, plan.repeats[0].id, plan.repeats[0].notices[0].id)
eq([p2.repeats[0].notices.length, p2.ones.length], [8, 3], '공문 하나만 빼기')

console.log('\n5. 올해 기한 — 주말 · 공휴일이면 앞 평일')
eq(R.dueOf({ day: 0 }, 2026, 5), { ymd: '2026-05-29', plain: '2026-05-31' }, '5월 31일(일) → 29일(금)')
eq(R.dueOf({ day: 0 }, 2026, 2).ymd, '2027-02-26', '2월은 이듬해 · 28일(일) → 26일(금)')
eq(R.dueOf({ day: 5 }, 2026, 5).ymd, '2026-05-04', '어린이날 → 4일(월)')
eq(R.dueOf({ day: 31 }, 2026, 4).ymd, '2026-04-30', '30일까지인 달')
let st = R.repeatSteps({ ...r, months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, 2026, '2026-06-10')
eq([st.length, st[0]], [7, { title: '6월분 배움터지킴이 봉사비 지급', due_date: '2026-06-30', origin: '반복 6' }], '이미 지난 달은 단계로 넣지 않음')

console.log('\n6. 흐름도 — 달마다 늘어놓지 않고 하나로')
const wf = R.drawRepeat({ ...r, months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] })
eq(wf.nodes[0].text, '매월 말 · 배움터지킴이 봉사비 지급 (3~12월)', '첫 상자')
eq(wf.nodes.length, 1 + r.steps.length, '상자는 이름 + 한 번 할 때의 단계만')
const back = wf.edges[wf.edges.length - 1]
ok(back.to === wf.nodes[0].id && back.from === wf.nodes[wf.nodes.length - 1].id && back.label === '다음 달 말에 되풀이', `되돌아가는 화살표 — ${back.label}`)
const { draftWorkflow } = loadShared('workflow')
const many = draftWorkflow([{ id: 1, title: r.title, task_date_display: '3월', workflow: '1. 3월분\n2. 4월분', repeat: r }, { id: 2, title: '축제', task_date_display: '10월 1주', workflow: '' }])
ok(many.nodes.some((n) => /^매월 말 ·/.test(n.text)) && !many.nodes.some((n) => /4월분/.test(n.text)) && many.edges.some((e) => /되풀이/.test(e.label)), '묶음 흐름도의 자동 배치에서도 하나로')

console.log('\n7. 엑셀 목록 — 칸 찾기')
let L = Y.readList([{ name: '2025', rows: [['문서등록대장'], [], ['순번', '등록번호', '제목', '등록일자', '기안자'], ['1', '한빛고등학교-11', '3월분 강사비 지급', '2025-03-31 10:20', '김아무'], ['2', '한빛고등학교-50', '4월분 강사비 지급', '45777', '김아무'], ['순번', '등록번호', '제목', '등록일자', '기안자'], ['3', '한빛고등학교-90', '5월분 강사비 지급', '20250530', '김아무'], ['4', '한빛고등학교-91', '날짜 없는 공문', '', '김아무'], ['', '', '합계', '4', '']] }])
eq(L.used, { title: '제목', date: '등록일자', number: '등록번호' }, '머리글로 찾음')
eq(L.notices.map((n) => n.ymd), ['2025-03-31', '2025-04-30', '2025-05-30', ''], '날짜 모양 셋 · 빈 칸')
ok(!JSON.stringify(L.notices).includes('김아무'), '기안자 이름은 담지 않음')
eq(Y.makePlan(L.notices).repeats.map((x) => R.cycleText(x.repeat)), ['매월 말'], '목록만으로도 반복 찾기')
L = Y.readList([{ name: 'Sheet1', rows: [['2025.3.4', '학생 생활 규정 개정 안내', '한빛고-3'], ['2025.4.9', '봄 체험학습 계획 수립 보고', '한빛고-9']] }])
eq([L.used.title, L.notices.map((n) => [n.month, n.number])], ['2번째 칸', [[3, '한빛고-3'], [4, '한빛고-9']]], '머리글이 없어도 찾음')
ok(Y.readList([{ name: 'a', rows: [['1', '2'], ['3', '4']] }]).error, '제목이 없으면 까닭을 알림')
eq(Y.readList([{ name: '2025학년도', rows: [['월', '업무명'], ['3월', '입학식 준비'], ['1월', '졸업식 준비']] }]).notices.map((n) => [n.month, n.year]), [[3, 2025], [1, 2025]], '달만 적힌 목록')

console.log('\n8. 다시 넣기 · 폴더와 목록 함께')
const first = Y.noticesOf(files).notices
const tasks = Y.planTasks(plan, 2026)
eq([tasks.length, tasks[0].task.repeat.title, tasks[1].task.title, tasks[1].task.task_date_display], [3, '배움터지킴이 봉사비 지급', '학생회 임원 선거 계획', '3월 2주'], '업무로')
ok(tasks.every((t) => t.task.school_year === 2026 && t.task.is_completed === 0), '고른 학년도로')
const seen = { keys: tasks.flatMap((t) => t.task.import_keys), repeats: [{ key: r.key, title: r.title }], files: [] }
let s = Y.splitSeen(first, seen)
eq(s.fresh.map((n) => n.title), ['제목만 있는 문서', '5월 안전교육 자료'], '다시 넣으면 안 넣었던 것만 남음')
const listRow = Y.readList([{ name: '', rows: [['문서번호', '제목', '시행일'], ['한빛고등학교-30', '학교 축제 계획', '2025-10-02'], ['한빛고등학교-31', '새 공문 안내', '2025-10-05']] }]).notices
eq(Y.splitSeen(listRow, seen).fresh.map((n) => n.title), ['새 공문 안내'], '폴더로 넣은 것을 목록으로 다시 넣어도')
const merged = Y.mergeNotices([{ ...first[0], ymd: '', month: 0, year: 0, number: '한빛고등학교-5', title: '안전 계획' }], Y.readList([{ name: '', rows: [['번호', '문서번호', '제목', '시행일'], ['1', '5', '안전 계획', '2025-06-02']] }]).notices)
eq([merged.length, merged[0].ymd], [1, '2025-06-02'], '폴더에 없던 날짜를 목록에서 채움')

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
