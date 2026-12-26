// shared/timetable.ts — 학교 서버(캠퍼스뷰)에서 받은 내 시간표: 다듬기 · 교체와 수업 없는 날 · 손으로 고친 것
const { loadShared: load } = require('./tsload.cjs')
const T = load('timetable.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

const c = (period, classes, subject = '수학', block = '') => ({ period, classes, subjects: subject ? [subject] : [], block, changed: false })
// 2026-11-02 은 월요일. 월 1교시 1-1, 월 2교시 3-1·2 이동수업, 화 2교시 1-2
const week = [[c(1, ['1-1']), c(2, ['3-1', '3-2'], '', 'A')], [c(2, ['1-2'])], [], [], []]
const raw = {
  ready: true, days: 5, length: 45, times: ['08:40', '09:40', '엉뚱'], week,
  dates: [
    { date: '2026-11-02', off: false, lessons: [c(2, ['3-1', '3-2'], '', 'A'), c(4, ['1-1'])] },
    { date: '2026-11-03', off: true, lessons: [] },
    { date: '2026-11-09', off: false, lessons: week[0] },
    { date: '잘못', off: false, lessons: [] }
  ]
}

console.log('\n1. 다듬기')
const own = T.readOwn(raw)
ok(own.days === 5 && own.length === 45 && own.times[2] === '' && own.dates.length === 3, '시각 · 날짜가 이상하면 버린다')
ok(own.week[0][1].cls === '3-1·2' && own.week[0][1].subject === 'A' && own.week[0][1].group === 'A', '이동수업은 여러 반을 한 칸으로, 과목이 없으면 블록 이름')
ok([null, {}, { ready: false }, { ready: true, week: [[], []] }, { ready: true, week: 'x' }, { ready: true, week: [[{ period: 'x' }, null]] }].every((v) => T.readOwn(v) === null), '맡은 수업이 없거나 답이 이상하면 쓰지 않는다')
ok(T.readOwn({ ...raw, week: [[{ ...c(1, ['1-1']), teacher: '박다른' }]] }) && !JSON.stringify(T.readOwn({ ...raw, week: [[{ ...c(1, ['1-1']), teacher: '박다른' }]] })).includes('박다른'), '모르는 값은 옮기지 않는다')

console.log('\n2. 내 시간표')
const my = T.myTimetable(null, '', {}, own)
ok(my.days.length === 5 && my.periods[0].start === '08:40' && my.from === '학교 시간표', '엑셀 없이도 만든다')
ok(T.slotText(my.grid[0][0]) === '1-1 수학' && T.hoursOf(my) === 3, '매주 시간표')
const m2 = T.myTimetable(null, '', { '2-2': '창체', '0-0': '1-9 국어' }, own)
ok(T.slotText(m2.grid[2][2]) === '창체' && T.slotText(m2.grid[0][0]) === '1-9 국어', '손으로 고친 칸은 그대로 위에')
const tt = { days: ['월', '화', '수', '목', '금', '토'], periods: Array.from({ length: 8 }, (_, i) => ({ no: i + 1, label: `${i + 1}교시`, start: '' })), dayPeriods: [7, 7, 6, 7, 7, 4], classes: [{ id: '2-1', grid: Array.from({ length: 6 }, () => Array.from({ length: 8 }, () => ({ subject: '국어', teachers: ['가'], group: '' }))) }], teachers: ['가'] }
const both = T.myTimetable(tt, '가', {}, own)
ok(both.days.length === 6 && both.periods.length === 8 && T.hoursOf(both) === 3, '엑셀도 있으면 칸 수는 엑셀에, 수업은 서버에 맞춘다')

console.log('\n3. 교체 · 수업 없는 날')
const d = T.ownDated(own)
ok(JSON.stringify(d) === JSON.stringify({ '2026-11-02': { 0: '', 3: '1-1 수학' } }), '매주와 다른 칸만')
const w = T.withDated(my, '2026-11-02', d, T.ownOff(own))
ok(!w.grid[0][0] && T.slotText(w.grid[0][3]) === '1-1 수학' && Object.keys(w.changes).length === 2, '바뀐 칸을 표시한다')
ok(w.grid[1].every((x) => !x) && !Object.keys(w.changes).some((k) => k.startsWith('1-')), '수업 없는 날은 비우되 바뀐 칸으로 치지 않는다')
ok(!T.withDated(my, '2026-11-09', d, T.ownOff(own)).changes, '다음 주는 그대로')
ok(T.slotText(T.withDated(my, '2026-11-02', T.mergeDated(d, { '2026-11-02': { 3: '1-1 보강' } })).grid[0][3]) === '1-1 보강' && d['2026-11-02'][3] === '1-1 수학', '내가 고친 것이 이긴다. 받은 것은 건드리지 않는다')
ok(T.ownDated(own, { 수학: '공통수학' })['2026-11-02'][3] === '1-1 공통수학', '바꿔 보이는 과목 이름을 따른다')

process.exit(fails ? 1 : 0)
