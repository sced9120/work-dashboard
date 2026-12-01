// shared/ttswap.ts — 수업 교체 방법을 내 시간표에 반영 · 되돌리기 · 복사 글
const { loadShared: load } = require('./tsload.cjs')
const T = load('timetable.ts')
const C = load('ttchain.ts')
const S = load('ttswap.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

// 월~금 · 4교시, 가짜 시간표 (선생님 이름도 지어낸 것)
const cell = (subject, teacher) => ({ subject, teachers: [teacher], group: '' })
const empty = () => Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => null))
const a = empty()
a[1][1] = cell('수학', '가') // 1-2 화2 : 나(가)
a[3][2] = cell('국어', '나') // 1-2 목3
const b = empty()
b[0][0] = cell('수학', '가') // 1-6 월1
const tt = {
  days: ['월', '화', '수', '목', '금'],
  periods: [1, 2, 3, 4].map((n) => ({ no: n, label: `${n}교시`, start: '' })),
  dayPeriods: [4, 4, 4, 4, 4],
  classes: [{ id: '1-2', grade: 1, cls: 2, grid: a }, { id: '1-6', grade: 1, cls: 6, grid: b }],
  teachers: ['가', '나'], file: '시험.xlsx', loadedAt: '', layouts: [], warnings: []
}
const alias = { 수학: '공통수학' }
const file = T.myTimetable(tt, '가', {})
const named = (my) => ({ ...my, grid: my.grid.map((col) => col.map((s) => (s && (!s.manual || s.lesson) && alias[s.subject] ? { ...s, subject: alias[s.subject] } : s))) })
const baseOf = (manual) => named(T.myTimetable(tt, '가', manual))
const base = baseOf({})

const options = C.findChains(tt, '가', 1, 1, null)
const o = options.find((x) => x.kind === '맞교체')
const md = (d, p) => `${'월화수목금'[d]} ${p + 1}교시`

console.log('\n1. 복사 글')
ok(!!o, '1:1 맞교체를 찾음')
const text = S.swapText(o, { me: '가', who: '가', head: md(1, 1), cls: '1-2', subject: '수학', at: md })
ok(!text.includes('(나)') && text.includes('(나 선생님)'), '(나) 는 적지 않고, 함께 바꾸는 선생님은 적음')
ok(text.split('\n')[0] === '[1:1 맞교체] 화 2교시 1-2 수학 비우기', '내 수업 머리글에는 괄호가 없음')
ok(text.includes('- 1-2 수학: 화 2교시 → 목 3교시') && text.includes('- 1-2 국어(나 선생님): 목 3교시 → 화 2교시'), '내 수업은 이름 없이, 상대는 선생님 이름')
const other = S.swapText(o, { me: '가', who: '나', head: md(3, 2), cls: '1-2', subject: '국어', at: md })
ok(other.split('\n')[0].includes('1-2 국어(나 선생님) 비우기'), '다른 분 수업을 비울 때는 그분 이름')

console.log('\n2. 내 칸의 달라짐')
const ch = S.myChanges(o.moves, '가')
ok(ch.length === 2 && ch[0].day === 1 && ch[0].out && !ch[0].in && ch[1].day === 3 && ch[1].in && !ch[1].out, '화 2교시에서 나가고 목 3교시로 들어옴')
ok(S.myChanges(o.moves, '다').length === 0 && S.myChanges(o.moves, '').length === 0, '내 수업이 없으면 바꿀 것도 없음')
ok(S.swapProblems(ch, base, alias, (c) => md(c.day, c.period)).length === 0, '처음 시간표에는 그대로 반영할 수 있음 (바꿔 보이는 과목 이름도 같은 수업으로)')

console.log('\n3. 이번 주만')
const opt = { monday: '2026-11-30', today: '2026-12-01', base, file, alias, id: 'x1', title: '시험', day: 1, period: 1 }
const w = S.applySwap({ manual: {}, dated: {} }, ch, { ...opt, scope: 'week' })
const shown = T.withDated(base, '2026-11-30', w.dated)
ok(!shown.grid[1][1] && T.slotText(shown.grid[3][2]) === '1-2 공통수학', '그 주에 수업이 옮겨 감')
ok(!T.withDated(base, '2026-12-07', w.dated).changes && Object.keys(w.manual).length === 0, '다른 주 · 매주 시간표는 그대로')
ok(T.hoursOf(shown) === T.hoursOf(base), '시수는 같음')
ok(S.swapProblems(ch, shown, alias, (c) => md(c.day, c.period)).length === 2, '두 번 반영은 막음')
ok(S.swapActive(w, w.record), '반영한 그대로면 살아 있는 기록')
const wu = S.undoSwap(w, w.record)
ok(Object.keys(wu.dated).length === 0 && wu.kept === 0 && !S.swapActive(wu, w.record), '되돌리면 처음으로')

console.log('\n4. 계속')
const al = S.applySwap({ manual: {}, dated: {} }, ch, { ...opt, scope: 'always' })
ok(al.manual['1-1'] === '' && al.manual['3-2'] === '1-2 수학' && Object.keys(al.dated).length === 0, '매주 고친 칸에 적음')
const after = baseOf(al.manual)
ok(T.slotText(after.grid[3][2]) === '1-2 공통수학' && after.grid[3][2].lesson === true && !after.grid[1][1], '옮긴 수업도 바꿔 보이는 과목 이름')
ok(T.hoursOf(after) === T.hoursOf(base) && T.hoursOf(base) === 2, '옮긴 수업도 시수에 셈')
ok(T.hoursOf(baseOf({ '4-0': '창체', '4-1': '1-2 창체' })) === 2, '손으로 적은 창체는 그대로 안 셈')
const back = S.undoSwap(al, al.record)
ok(Object.keys(back.manual).length === 0, '되돌리면 고친 칸이 없어짐')
const edited = S.undoSwap({ manual: { ...al.manual, '3-2': '1-5 보충' }, dated: {} }, al.record)
ok(edited.kept === 1 && edited.manual['3-2'] === '1-5 보충' && !('1-1' in edited.manual), '그 뒤에 손으로 고친 칸은 두고 나머지만 되돌림')
// 되바꾸면 학교 시간표와 같아져 고친 칸이 남지 않는다
const reverse = ch.map((c) => ({ ...c, out: c.in && { ...c.in }, in: c.out && { ...c.out } }))
const twice = S.applySwap(al, reverse, { ...opt, scope: 'always', base: after, id: 'x2' })
ok(Object.keys(twice.manual).length === 0, '원래 자리로 되바꾸면 고친 칸에서 빠짐')
ok(S.swapActive(S.undoSwap(twice, twice.record), al.record), '뒤의 것을 되돌리면 앞 기록이 다시 살아남')

console.log('\n5. 덮어쓰지 않음 · 기록 읽기')
ok(S.swapProblems(ch, baseOf({ '3-2': '1-5 보충' }), alias, (c) => md(c.day, c.period)).some((p) => p.includes('이미 1-5 보충')), '들어갈 칸에 다른 것이 있으면 막음')
ok(S.parseSwaps(JSON.stringify([w.record, al.record, { id: 'z' }, null, { ...w.record, cells: [{ key: 'bad' }] }])).length === 2, '모양이 맞는 기록만')
ok(S.parseSwaps('깨짐').length === 0 && S.parseSwaps('').length === 0, '읽을 수 없으면 빈 것')
ok(S.addSwap(Array(60).fill(w.record), al.record).length === 40, '기록은 40개까지')

console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
process.exit(fails ? 1 : 0)
