// shared/campusSchool.ts — 학교 서버의 학교 정보 · 학사일정 · 급식: 다듬기 · 나이스 모양으로 · 달력에 얹기 (빌드 없이)
const { loadShared: load } = require('./tsload.cjs')
const S = load('campusSchool.ts')
const N = load('neis.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

const ev = (start, title, category = '행사', end = '', note = '') => ({ start, end, title, category, note })
const raw = {
  school: { atpt: 'Z99', atptName: '가상교육청', code: '9999999', name: '샘플고등학교', kind: '고등학교', address: '가상시', tel: 1, homepage: '' },
  from: '2026-03-01', to: '2027-04-01',
  events: [
    ev('2026-12-08', '기말고사', '시험', '2026-12-11', '대상: 1·2학년 · 오전만'), ev('2026-12-25', '성탄절', '공휴일'), ev('2026-12-30', '겨울방학식', '방학'),
    ev('2026-12-31', '겨울방학', '방학', '2027-01-02'), ev('잘못', 'x'), ev('2026-12-03', '뒤집힘', '', '2026-12-01'), ev('2026-10-02', '재량휴업일', '휴업일')
  ],
  meals: { pending: false, error: '', from: '2026-12-01', to: '2026-12-31', days: [{ date: '2026-12-08', meals: [{ kind: '석식', dishes: '국', cal: '' }, { kind: '중식', dishes: '밥 (1.5)<br/>깍두기 (9)', cal: ' 800 Kcal ' }] }, { date: '??', meals: [] }] }
}

console.log('\n1. 다듬기')
const s = S.readSchool(raw)
ok(s.events.length === 5 && s.school.name === '샘플고등학교' && s.school.tel === '', '날짜가 이상하거나 거꾸로인 일정은 버린다')
ok(s.meals.length === 1 && s.meals[0].meals.map((m) => m.kind).join() === '중식,석식' && s.meals[0].meals[0].dishes[0].allergy === '1.5', '급식은 중식 · 석식 차례로, 알레르기 번호까지')
ok([null, {}, { events: [] }, { events: 'x', from: '2026-03-01', to: '2027-01-01' }].every((v) => S.readSchool(v) === null), '답이 이상하면 쓰지 않는다')
ok(S.readSchool({ ...raw, school: null, meals: null }).school === null, '나이스 학교를 정하지 않은 서버도 학사일정은 준다')
ok(S.readClassWeeks({ ready: false }) === null && S.readClassWeeks({ ready: true, from: '2026-12-07', to: '2026-12-20', rows: [{ date: '2026-12-08', period: 1, subject: '수학' }, { date: 'x', period: 1, subject: 'y' }] }).rows.length === 1, '학급 시간표')

console.log('\n2. 나이스와 같은 모양')
const days = S.schoolDays(s.events, '2026-12-01', '2027-01-01')
const evs = N.scheduleToEvents(days, { skipSaturdayOff: true, skipHolidays: true, color: '' })
const exam = evs.find((e) => e.title.startsWith('기말고사'))
ok(exam.title === '기말고사 (1·2학년)' && exam.event_date === '2026-12-08' && exam.end_date === '2026-12-11' && exam.content.startsWith('오전만'), '여러 날짜리는 다시 하나로, 학년은 제목 뒤로')
ok(!evs.some((e) => e.title === '성탄절') && days.find((d) => d.name === '성탄절').off === '공휴일', '공휴일은 표시해 두고 뺄 수 있다')
ok(days.find((d) => d.name === '겨울방학').off === '휴업일' && days.find((d) => d.name === '겨울방학식').off === '', '방학은 쉬고 방학식 날은 수업이 있다')
ok(days.at(-1).date === '2027-01-01', '물은 기간 밖은 자른다')

console.log('\n3. 달력에 얹기')
const mine = (id, event_date, title, content = '', extra = {}) => ({ id, event_date, end_date: event_date, start_time: '', title, content, color: 'blue', remind: 0, done: 0, ...extra })
const M = N.NEIS_MARK
const list = [mine(1, '2026-12-08', '기말고사 (1·2학년)', M, { end_date: '2026-12-10' }), mine(2, '2026-10-02', '재량휴업일', M, { remind: 1 }), mine(3, '2026-12-08', '내 약속'), mine(4, '2025-12-08', '작년 행사', M), mine(5, '2026-12-31', '겨울방학', '내가 적음')]
const out = S.withSchool(list, s)
const ids = out.map((e) => e.id)
ok(!ids.includes(1) && out.filter((e) => e.title.startsWith('기말고사')).length === 1 && out.find((e) => e.title.startsWith('기말고사')).end_date === '2026-12-11', '손대지 않은 나이스 일정 대신 서버의 새 날짜')
ok(ids.includes(2) && out.filter((e) => e.title === '재량휴업일').length === 1, '내가 알림을 켠 것은 그대로 두고 서버 것을 뺀다')
ok(ids.includes(3) && ids.includes(4) && ids.includes(5) && out.filter((e) => e.title === '겨울방학').length === 1, '직접 적은 것 · 지난 학년도 것은 건드리지 않는다')
ok(!out.some((e) => e.title === '성탄절') && out.filter(S.fromServer).every((e) => S.isSchoolEvent(e)), '공휴일은 달력에 이미 있다')
ok(S.withSchool(list, null) === list && S.withSchool(list, { ...s, events: [] }) === list, '서버가 없거나 학사일정이 비었으면 그대로')
ok(S.withSchool([], s, '2026-12-09', '2026-12-09').length === 1, '하루만 물으면 그날에 걸친 것만')
ok(JSON.stringify(S.withSchool(list, s)) === JSON.stringify(out), '몇 번을 그려도 번호가 같다')

console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
process.exit(fails ? 1 : 0)
