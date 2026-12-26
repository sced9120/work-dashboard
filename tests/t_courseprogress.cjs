// 교과진도표 — 반마다 수업일을 세어 지금 몇 쪽인지 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const cp = loadShared('coursePlan')
const P = loadShared('courseProgress')
const T = loadShared('timetable')
let fail = 0
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fail = 1 }
const U = (id, name, a, b, h) => ({ id, name, hours: h, standards: '', pageFrom: a, pageTo: b })
// 2027-03-02(화) 개학. 월·수 수업, 한 시간에 5쪽
const base = cp.readPlan({
  id: 'p1', subject: '수학', start: '2027-03-02', end: '2027-04-30', weeklyHours: 2,
  noClass: [{ from: '2027-03-15', to: '2027-03-15', label: '재량휴업일' }],
  units: [U('a', '다항식', 10, 29, 4), U('b', '방정식', 30, 79, 10)],
  classes: [{ id: 'c1', name: '1-3', hours: [1, 0, 1, 0, 0] }]
})
const c = base.classes[0]
const walk = (x, p = base) => P.walkClass(p, x)
const at = (x, today, p = base, done) => P.statusOf(p, walk(x, p), today, done ?? x.done)
const segs = P.segmentsOf(base.units)

console.log('1. 저절로 세기')
let d = walk(c)
ok(d.slice(0, 4).map((x) => x.date).join() === '2027-03-03,2027-03-08,2027-03-10,2027-03-17', '수업 요일만, 쉬는 날(3.15.)은 건너뜀')
let s = at(c, '2027-03-09')
ok(s.place.page === 19 && s.last.date === '2027-03-08' && s.behind === 0, '두 번 수업했으면 19쪽')
ok(s.next.date === '2027-03-10' && P.spanText(segs, s.next.before, s.next.after) === '20~24쪽 (다항식)', '다음 수업은 20~24쪽')
s = at(c, '2027-03-10')
ok(s.today && s.today.date === '2027-03-10' && s.place.page === 19, '오늘 수업은 마치기 전까지 "오늘 할 곳"')
ok(at(c, '2027-03-10', base, '2027-03-10').place.page === 24, '[수업 마침] 을 누르면 바로 셈')
ok(at(c, '2027-03-02').last === null && at(c, '2027-03-02').next.date === '2027-03-03', '개학 전')

console.log('2. 고친 자리부터 이어 세기')
const m = P.setMark(c, P.pageMark(segs, 14, '2027-03-08'))
s = at(m, '2027-03-09')
ok(s.place.page === 14 && Math.round(s.behind) === 1, '14쪽까지였다고 고치면 한 시간 늦음')
ok(at(m, '2027-03-11').place.page === 19 && at(m, '2027-03-18').place.page === 24, '그 뒤 수업은 14쪽에서 이어서 19 → 24쪽')
ok(walk(m)[0].after === 1, '고친 날 앞은 그대로')
const m2 = P.setMark(m, P.pageMark(segs, 33, '2027-03-10'))
ok(at(m2, '2027-03-18').place.page === 38 && at(m2, '2027-03-11').behind < 0, '앞서 나간 것도 다음 단원에서 이어 셈')
ok(at(P.clearMark(m, '2027-03-08'), '2027-03-09').place.page === 19, '되돌리기')
let same = true
for (let p = 10; p <= 79; p++) if (P.placeAt(segs, P.posOfPage(segs, p)).page !== p) same = false
ok(same, '모든 쪽이 자리로 갔다가 같은 쪽으로 돌아옴')
ok(P.posOfPage(segs, 5) === 0 && P.posOfPage(segs, 500) === 14, '교과서 밖의 쪽은 가까운 끝으로')
const far = P.setMark(c, P.pageMark(segs, 20, '2027-04-07'))
const fw = walk(far)
ok(fw.every((x, i) => !i || x.after >= fw[i - 1].after - 1e-9) && fw.find((x) => x.date === '2027-04-07').after === P.posOfPage(segs, 20), '많이 늦게 맞추면 앞 날들도 고르게 다시 나눠 거꾸로 가지 않음')
const near = walk(P.setMark(c, P.pageMark(segs, 12, '2027-03-08')))
ok(near[0].after < 1 && near[0].after === near[1].after, '조금 어긋난 것은 넘친 날만 낮춤')
ok(P.spanText(segs, 3, 4.05) === '25~29쪽 (다항식)', '다음 단원에 한 쪽도 못 들어간 자투리는 적지 않음')
const later = { ...base, units: [U('a', '다항식', 10, 29, 8), base.units[1]] }
ok(at(m, '2027-03-09', later).place.page === 14, '단원 시간을 나중에 바꿔도 맞춘 쪽은 그대로')

console.log('3. − ＋')
let pos = 0
const seen = []
for (let i = 0; i < 75; i++) { const k = P.stepMark(segs, pos, 1, 'x'); pos = P.posOfMark(segs, k); seen.push(P.placeAt(segs, pos).page) }
ok(seen[0] === 10 && seen[19] === 29 && seen[20] === 30 && seen[69] === 79 && seen[74] === 79, '＋ 는 한 쪽씩, 단원을 넘어가고 끝에서 멈춤')
for (let i = 0; i < 69; i++) pos = P.posOfMark(segs, P.stepMark(segs, pos, -1, 'x'))
ok(P.placeAt(segs, pos).page === 10 && P.posOfMark(segs, P.stepMark(segs, pos, -1, 'x')) === 0, '− 로 처음까지')
const ns = P.segmentsOf([U('a', '듣기', 0, 0, 3), U('b', '쓰기', 0, 0, 2)])
pos = 0
const les = []
for (let i = 0; i < 5; i++) { pos = P.posOfMark(ns, P.stepMark(ns, pos, 1, 'x')); les.push(P.placeText(P.placeAt(ns, pos))) }
ok(les.join() === '듣기 1차시,듣기 2차시,듣기 3차시,쓰기 1차시,쓰기 2차시', '쪽이 없으면 차시로: ' + les.join())
ok(P.spanText(ns, 2, 4) === '듣기 3차시, 쓰기 1차시' && P.spanText(segs, 3, 5) === '25~29쪽 (다항식), 30~34쪽 (방정식)', '단원이 바뀌면 나눠 적음')
const slow = P.segmentsOf([U('a', '시', 10, 11, 10)])
ok(P.spanText(slow, 1, 2) === '10쪽 (시)', '쪽보다 시간이 많아도 거꾸로 적지 않음: ' + P.spanText(slow, 1, 2))

console.log('4. 못 함 · 보강 · 모자람')
const miss = P.setHeld(c, '2027-03-08', 0)
ok(at(miss, '2027-03-09').place.page === 14 && at(miss, '2027-03-09').behind === 1, '못 한 날은 세지 않고 밀림')
const more = P.setHeld(miss, '2027-03-09', 1)
ok(at(more, '2027-03-10').place.page === 19 && at(more, '2027-03-10').behind === 0, '수업 없는 요일에 보강하면 따라잡음')
s = at(c, '2027-03-09')
ok(s.short === 14 - walk(c).length && s.left === walk(c).length - 2, '학기 끝에 남거나 모자라는 시간')
ok(walk({ ...c, hours: [2, 0, 1, 0, 0] })[1].after === 3, '하루 두 시간')
const noUnit = { ...base, units: [] }
ok(walk(c, noUnit).every((x) => x.after === 0) && at(c, '2027-03-09', noUnit).place === null, '단원이 없어도 멈추지 않음')
ok(P.reachedBy(walk(c), '2027-03-08', '2027-03-12').date === '2027-03-10' && P.reachedBy(walk(c), '2027-03-06', '2027-03-07') === null, '그 주 끝에 닿는 곳')

console.log('5. 단원 읽기 · 나누기')
let u = P.fillEnds(P.parseUnits('단원\t시작 쪽\t끝 쪽\t시간\nⅠ. 다항식 10~39쪽 12시간\nⅡ. 방정식 ······ 40\n1-2 도형의 방정식 p.60~p.99\n다항함수\t100\t129\t9\n수열\t130-150\t7'))
ok(u.map((x) => [x.name, x.pageFrom, x.pageTo, x.hours].join('/')).join(' ') === 'Ⅰ. 다항식/10/39/12 Ⅱ. 방정식/40/59/0 1-2 도형의 방정식/60/99/0 다항함수/100/129/9 수열/130/150/7', '여러 꼴: ' + u.map((x) => [x.name, x.pageFrom, x.pageTo, x.hours].join('/')).join(' '))
ok(P.parseUnits('Ⅰ-1\n1-2\n시의 이해').map((x) => x.name + x.pageFrom).join() === 'Ⅰ-10,1-20,시의 이해0', '단원 번호를 쪽으로 읽지 않음')
const sp = P.splitHours([U('a', '', 10, 39, 0), U('b', '', 40, 49, 0), U('c', '', 0, 0, 0)], 31)
ok(sp.reduce((n, x) => n + x.hours, 0) === 31 && sp[0].hours > sp[1].hours && sp.every((x) => x.hours > 0), '쪽수대로 나눠 합이 꼭 맞음 ' + sp.map((x) => x.hours))
ok(P.pageProblems([U('a', 'ㄱ', 10, 30, 1), U('b', 'ㄴ', 30, 40, 1), U('c', 'ㄷ', 50, 0, 1)]).length === 2, '겹치는 쪽 · 빈 끝 쪽을 알림')

console.log('6. 시간표')
const slot = (cls, subject, x = {}) => ({ cls, subject, group: '', ...x })
const grid = [0, 1, 2, 3, 4].map(() => Array(7).fill(null))
grid[0][0] = slot('1-3', '수학'); grid[2][1] = slot('1-3', '수학'); grid[2][2] = slot('1-10', '수학'); grid[1][0] = slot('1-2', '수학', { manual: true }); grid[4][5] = slot('', '동아리', { manual: true }); grid[4][4] = slot('2-1', '창체')
const my = { days: T.DAY_NAMES.slice(0, 5), periods: Array.from({ length: 7 }, (_, i) => ({ no: i + 1, label: '', start: '' })), dayPeriods: [7, 7, 7, 7, 7], grid, from: '학교 시간표' }
const subs = P.subjectsOfTimetable(my)
ok(subs.length === 1 && subs[0].classes.map((x) => x.name + ':' + x.hours.join('')).join() === '1-2:01000,1-3:10100,1-10:00100', '과목마다 반 · 요일 (창체 · 동아리는 뺌)')
const dated = { '2027-03-08': { 0: '' }, '2027-03-09': { 3: '1-3 수학' } }
const ap = P.applyDated(base, my, dated, {}, '2027-01-20')
ok(ap.classes[0].moved['2027-03-08'] === 0 && ap.classes[0].moved['2027-03-09'] === 1, '교체한 수업이 따라옴')
ok(at(ap.classes[0], '2027-03-09', ap).place.page === 14 && at(ap.classes[0], '2027-03-10', ap).place.page === 19, '교체한 날로 셈')
ok(P.applyDated(ap, my, dated, {}, '2027-01-20') === ap, '바뀐 것이 없으면 그대로(저장이 되풀이되지 않음)')
ok(Object.keys(P.applyDated(ap, my, {}, {}, '2027-01-20').classes[0].moved).length === 0, '교체를 취소하면 되돌아감')
ok(P.applyDated(ap, my, {}, {}, '2027-05-20').classes[0].moved['2027-03-08'] === 0, '시간표 기록이 오래돼 지워져도 지난 진도는 그대로')
ok(at(P.setHeld(ap.classes[0], '2027-03-09', 0), '2027-03-10', ap).place.page === 14, '손으로 고친 것이 먼저')

console.log('7. 저장 · 문서')
const back = cp.readPlan(JSON.parse(JSON.stringify({ ...base, classes: [{ ...m2, held: { '2027-03-08': 2, 엉뚱: 3, '2027-03-10': -1 }, done: '2027-03-10' }] })))
ok(back.id === 'p1' && back.classes[0].marks.length === 2 && JSON.stringify(back.classes[0].held) === '{"2027-03-08":2}' && back.classes[0].done === '2027-03-10', '저장했다 읽어도 같고 망가진 값은 버림')
ok(cp.readPlan({ subject: '옛 계획', units: [{ name: 'ㄱ', hours: 3 }] }).units[0].pageFrom === 0, '3.9.11 까지의 계획도 읽힘')
const b = cp.buildPlan(base)
ok(cp.slotText(b.slots[0][0]) === '다항식 (1~2차시, 10~19쪽)' && cp.planMarkdown(base, b).includes('대상: 1-3'), '문서에 쪽과 반: ' + cp.slotText(b.slots[0][0]))
const tsv = cp.planTsv(b, [{ name: '1-3', cells: b.rows.map(() => '19쪽') }]).split('\n')
ok(tsv[0].split('\t').length === 10 && tsv[1].split('\t')[8] === '19쪽', '복사한 표에 반 칸')
process.exit(fail)
