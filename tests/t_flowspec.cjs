// 말로 부탁한 워크플로우 (shared/flowspec.ts) — 읽기 · 검사 · 근거 · 배치
const { loadShared } = require('./tsload.cjs')
const F = loadShared('flowspec'), A = loadShared('agent'), W = loadShared('workflow')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const N = (id, 종류, 글, 근거 = '일반', 누가 = '') => ({ id, 종류, 글, 근거, 누가 })
const L = (에서, 로, 말 = '') => ({ 에서, 로, 말 })
const good = { 제목: '전입 처리', 상자: [N('a', '시작', '전입생 방문'), N('b', '단계', '서류 접수', '1', '교무실'), N('c', '판단', '서류가 맞나?', '[1]'), N('d', '단계', '보완 요청'), N('e', '단계', '학급 배정', '9'), N('f', '끝', '담임에게 알림')], 연결: [L('a', 'b'), L('b', 'c'), L('c', 'e', '예'), L('c', 'd', '아니오'), L('d', 'b'), L('e', 'f')] }
const read = (o) => F.readFlow(JSON.stringify(o))

console.log('1. 읽기 · 검사')
const g = read(good)
ok(g.plan && !g.problems.length, `되돌아가는 길이 있어도 바른 흐름은 그대로: ${g.problems.join(' / ') || '문제 없음'}`)
ok(F.readFlow('```json\n' + JSON.stringify(good).replace(/\]\}$/, ',]}') + '\n```').plan, '코드 표시 · 남는 쉼표가 있어도 읽음')
ok(F.readFlow('{"제목": 깨짐').plan === null && F.readFlow('').problems.length === 1, '깨진 묶음은 읽지 못했다고 알림')
ok(read({ ...good, 연결: good.연결.map((l) => ({ ...l, 말: '' })) }).problems.some((p) => p.includes('서로 다른 말')), '갈림길에 말이 없으면 알림')
ok(read({ ...good, 연결: good.연결.filter((l) => l.로 !== 'd') }).problems.length >= 2, '길이 하나뿐인 판단 · 닿을 수 없는 상자를 알림')
ok(read({ 상자: [N('a', '시작', 'ㄱ'), N('b', '단계', 'ㄴ'), N('c', '단계', 'ㄷ'), N('d', '끝', 'ㄹ')], 연결: [L('a', 'b'), L('b', 'c'), L('c', 'b')] }).problems.some((p) => p.includes('끝으로')), '맴돌기만 하고 끝나지 않는 길을 알림')
ok(read({ ...good, 연결: [...good.연결, L('e', 'zz')] }).problems.some((p) => p.includes('zz')), '없는 상자로 가는 연결을 알림')
const bare = read({ 제목: '간단', 상자: [N('1', '단계', '하나'), N('2', '단계', '둘'), N('3', '단계', '셋')] })
ok(!bare.problems.length && bare.plan.nodes[0].kind === 'start' && bare.plan.nodes.at(-1).kind === 'end', '시작 · 끝 · 연결을 빠뜨렸으면 채움')
ok(read({ 상자: [N('a', '시작', '시작'), N('b', '끝', '끝')] }).plan === null, '할 일이 없는 흐름은 버림')
const many = read({ 상자: Array.from({ length: 60 }, (_, i) => N(`n${i}`, '단계', `일 ${i}`)) })
ok(many.problems.length === 1 && many.plan.nodes.length <= F.FLOW_MAX + 2, `너무 많으면 알리고 자름: ${many.plan.nodes.length}개`)

console.log('\n2. 근거')
const p = F.resolveBasis(g.plan, ['공문: 전입 안내 (2026-03-02 접수)'])
const by = Object.fromEntries(p.nodes.map((n) => [n.id, n.basis]))
ok(by.b.startsWith('공문: 전입') && by.c === by.b, '번호를 자료 이름으로')
ok(by.e === '' && by.d === '', '보낸 적 없는 9번 자료 · 일반은 근거 없음으로')
ok(JSON.stringify(F.basisOf(p)) === JSON.stringify({ names: ['공문: 전입 안내 (2026-03-02 접수)'], general: 2, total: 4 }), '근거와 일반 지식 수를 셈')
const back = F.resolveBasis(A.splitAnswer(F.flowBlock(p)).flow.plan, [], [], F.basisOf(p).names)
ok(back.nodes.find((n) => n.id === 'b').basis === by.b, '고쳐 달라고 해도 앞서 쓴 근거가 이어짐')

console.log('\n3. 그림')
const wf = F.drawFlow(p)
const at = (t) => wf.nodes.find((n) => n.text.startsWith(t))
ok(wf.nodes.length === 6 && wf.edges.length === 6 && wf.edges.filter((e) => e.label).map((e) => e.label).join() === '예,아니오', '상자 · 화살표 · 갈림길 말이 다 있음')
ok(at('학급 배정').text.includes('확인 필요') && !at('서류 접수').text.includes('확인 필요') && at('서류 접수').text.includes('교무실'), '근거 없는 상자에만 확인 필요')
ok(at('보완 요청').x > at('서류 접수').x && at('학급 배정').x === at('서류 접수').x, '곁가지는 오른쪽 줄로')
const clash = (w) => w.nodes.some((a, i) => w.nodes.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + W.nodeHeight(b) && b.y < a.y + W.nodeHeight(a)))
ok(!clash(wf), '겹치는 상자가 없음')
const none = F.drawFlow(F.resolveBasis(g.plan, []))
ok(none.nodes.filter((n) => n.text.includes('확인 필요')).length === 1 && none.nodes[0].text.includes('일반 지식'), '모두 일반 지식이면 첫 상자에 한 번만')
const line = F.drawFlow(p, true)
ok(line.nodes.length === 6 && line.edges.length === 5 && !line.nodes.some((n) => n.kind === 'decision'), '한 줄로 펴기')
const cutUp = F.drawFlow(read({ ...good, 연결: good.연결.filter((l) => l.로 !== 'd') }).plan, true)
ok(cutUp.nodes.slice(1, -1).map((n) => n.text.split('\n')[0]).join() === '서류 접수,서류가 맞나?,보완 요청,학급 배정' && !clash(cutUp) && cutUp.nodes[1].y - cutUp.nodes[0].y - W.nodeHeight(cutUp.nodes[0]) >= 40, '끊긴 흐름은 적은 차례대로, 화살표 자리도 있음')
// 아무렇게나 만든 흐름 300개 — 멈추지 않고 겹치지 않아야 한다
let seed = 7
const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n
let bad = 0
for (let k = 0; k < 300; k++) {
  const n = 4 + rnd(20)
  const ids = Array.from({ length: n }, (_, i) => `n${i}`)
  const r = read({ 상자: ids.map((id, i) => N(id, i === 0 ? '시작' : i === n - 1 ? '끝' : ['단계', '판단'][rnd(2)], '할 일 '.repeat(1 + rnd(12)))), 연결: Array.from({ length: n + rnd(n) }, () => L(ids[rnd(n)], ids[rnd(n)], ['', '예', '아니오'][rnd(3)])) })
  if (r.plan && (clash(F.drawFlow(r.plan)) || F.drawFlow(r.plan).nodes.some((x) => !(x.x >= 0 && x.y >= 0)))) bad++
}
ok(bad === 0, `아무렇게나 이은 300개도 겹치지 않고 그림: ${bad}개 문제`)

console.log('\n4. 도우미 답 · 부탁 말')
const s = A.splitAnswer(`이렇게 하면 됩니다.\n${F.flowBlock(p)}`)
ok(s.text === '이렇게 하면 됩니다.' && s.flow.plan.title === '전입 처리' && !s.actions.length, '답에서 묶음을 떼어 냄')
ok(A.splitAnswer('쓰는 중 <<<흐름도\n{"제목":').text === '쓰는 중', '받는 중인 묶음은 보이지 않음')
ok(A.splitAnswer('그냥 답').flow === undefined, '묶음이 없으면 없음')
ok(['전입생 처리하는 방법 흐름도로 그려 줘', '워크플로우 만들어줘', '업무 순서도 작성해 줘'].every(F.asksFlow) && !['흐름도가 뭐야?', '워크플로우 어디서 봐?'].some(F.asksFlow), '그려 달라는 말과 묻는 말을 가림')
ok(F.flowSteps(p).split('\n').length === 4 && F.flowSteps(p).startsWith('1. 서류 접수 (교무실)'), '업무로 만들 절차')
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
process.exit(fails ? 1 : 0)
