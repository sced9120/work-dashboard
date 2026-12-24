// 흐름도를 저장해 둔 주제는 비슷한 업무가 늘어도 이름 · 업무가 그대로 · 떨어진 그림 되살리기 · 자동 배치의 절차 · 그림 잇기 (빌드 없이)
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
const lib = path.join(__dirname, '../src/lib')
const { groupByTopic, settleTopics } = load(path.join(lib, 'topics.ts'))
const { stepsOf, draftWorkflow, combineWorkflows, nodeHeight } = load(path.join(lib, 'workflow.ts'))

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const task = (id, title, more = {}) => ({ id, title, task_date_display: '3월 1주', workflow: '', ...more })
const names = (l) => l.map((t) => t.name)
const has = (l, name) => (l.find((t) => t.name === name)?.tasks ?? []).map((t) => t.id).sort((a, b) => a - b).join()

const first = [task(1, '방과후학교 운영 계획 제출'), task(2, '방과후학교 운영 위탁업체 선정')]
const more = [...first, task(3, '방과후학교 강사 채용'), task(4, '방과후학교 수강료 정산')]

console.log('1. 저장해 둔 주제 붙들기')
ok(names(groupByTopic(first)).join() === '방과후학교 운영' && !names(groupByTopic(more)).includes('방과후학교 운영'), '붙들지 않으면 업무가 늘 때 이름이 바뀐다 (고치기 전 모습)')
let s = settleTopics(first, {}, {}, ['방과후학교 운영'])
ok(s.changed && s.pins[1] === '방과후학교 운영' && s.pins[2] === '방과후학교 운영' && !s.orphans.length, '업무를 그 이름에 넣어 둔다')
let after = settleTopics(more, {}, s.pins, ['방과후학교 운영'])
ok(!after.changed && !after.orphans.length && has(groupByTopic(more, {}, after.pins), '방과후학교 운영') === '1,2', '업무가 늘어도 이름 · 업무가 그대로')
ok(!settleTopics(first, {}, {}, []).changed, '저장해 둔 것이 없으면 아무것도 넣지 않는다')
ok(Object.keys(settleTopics([first[0]], {}, s.pins, ['방과후학교 운영']).pins).join() === '1', '지워진 업무의 자리는 치운다')

console.log('\n2. 이미 떨어져 나간 그림')
s = settleTopics(more, {}, {}, ['방과후학교 운영'])
ok(!s.orphans.length && has(groupByTopic(more, {}, s.pins), '방과후학교 운영') === '1,2' && !s.pins[3], '원래 업무가 뚜렷하면 되살린다 (다른 업무는 그대로)')
s = settleTopics(more, { '방과후학교 운영': '방과후' }, {}, ['방과후'])
ok(!s.orphans.length && s.pins[1] === '방과후', '이름을 바꿔 둔 주제도')
s = settleTopics(more, {}, { 1: '다른 일', 2: '다른 일' }, ['방과후학교 운영'])
ok(s.orphans.join() === '방과후학교 운영' && s.pins[1] === '다른 일', '사람이 옮겨 둔 업무는 빼앗지 않고 사람에게 묻는다')
s = settleTopics(more, {}, {}, ['방과후학교', '방과후학교 운영'])
ok([1, 2, 3, 4].every((i) => s.pins[i] === '방과후학교') && s.orphans.join() === '방과후학교 운영', '지금 주제에도 그림이 있으면 그 업무를 떼어 가지 않는다')
s = settleTopics(more, {}, {}, ['방과후학교 운영', '운영 위탁업체'])
ok(!s.changed && s.orphans.length === 2, '두 그림이 같은 업무를 가리키면 사람에게 묻는다')
const big = [...Array(6)].map((_, i) => task(10 + i, `학교폭력 업무${i}가나다`)).concat(task(20, '학교폭력 예방교육 강사'))
s = settleTopics(big, {}, {}, ['예방교육'])
ok(s.orphans.join() === '예방교육' && !s.changed, '큰 주제에 낱말만 겹친 한 건은 옮기지 않는다')
ok(settleTopics(more, {}, {}, ['급식 지도']).orphans.join() === '급식 지도', '맞는 업무가 없으면 떨어진 것으로 알린다')

console.log('\n3. 절차 나누기')
ok(stepsOf('1. 수요조사(3. 3.까지)\n2) 계획서 작성\n(3) 심의\n④ 내부결재\n- 제출\n\n').join('|') === '수요조사(3. 3.까지)|계획서 작성|심의|내부결재|제출', '줄 머리 번호 · 기호를 뗀다')
ok(stepsOf('3. 9. 학교운영위원회\n2026학년도 계획\n3.5시간 연수\n1. 3. 12.까지 제출').join('|') === '3. 9. 학교운영위원회|2026학년도 계획|3.5시간 연수|3. 12.까지 제출', '날짜 · 연도 · 숫자는 그대로')

console.log('\n4. 자동 배치')
const overlap = (wf) => wf.nodes.some((a, i) => wf.nodes.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + nodeHeight(b) && b.y < a.y + nodeHeight(a)))
const text = (wf) => wf.nodes.map((n) => n.text)
let wf = draftWorkflow([task(1, '제출', { workflow: '1. 조사\n2. 작성\n3. 결재' })])
ok(text(wf).join('|') === '시작|3월 1주\n제출|조사|작성|결재|끝' && wf.edges.length === 5 && !overlap(wf), '업무 하나 — 절차가 한 줄로 이어진다')
wf = draftWorkflow([task(1, '가', { workflow: '1. 조사\n2. 작성' }), task(2, '나'), task(3, '다', { workflow: [...Array(15)].map((_, i) => `${i + 1}. 단계${i + 1}`).join('\n') })])
ok(text(wf).includes('단계7') && !text(wf).includes('단계8') && text(wf).some((t) => t.startsWith('그 밖의 절차 8단계')) && !overlap(wf), '업무 여럿 — 옆에 붙이고, 넘친 단계 수를 적는다')
wf = draftWorkflow([...Array(15)].map((_, i) => task(i + 1, `일${i}`)))
ok(text(wf).includes('그 밖의 업무 3건') && wf.nodes.length === 15, '12건이 넘으면 나머지 건수를 적는다')

console.log('\n5. 두 그림 잇기')
const both = combineWorkflows(wf, wf)
ok(both.nodes.length === 30 && both.edges.length === wf.edges.length * 2 && new Set(both.nodes.map((n) => n.id)).size === 30 && !overlap(both), '어느 쪽도 잃지 않고 아래에 놓는다')
ok(combineWorkflows({ nodes: [], edges: [] }, wf) === wf, '빈 그림이면 그대로')

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
