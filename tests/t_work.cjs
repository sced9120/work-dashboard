// 단계 나누기 · 예전 판이 고친 절차와 짝짓기 · 작년 것 찾기 · 날짜 옮기기 · 흐름도 · 옛 메뉴 (빌드 없이)
const fs = require('fs')
const path = require('path')
const ts = require('../node_modules/typescript')
const cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file).exports
  const m = { exports: {} }
  cache.set(file, m)
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('module', 'exports', 'require', code)(m, m.exports, (r) => (r === 'react' ? { useSyncExternalStore: () => null } : r.startsWith('.') ? load(path.join(path.dirname(file), `${r}.ts`)) : require(r)))
  return m.exports
}
const sh = (n) => load(path.join(__dirname, '../shared', `${n}.ts`))
const { splitSteps, renderSteps, matchSteps, pastOf, shiftTitleYear, nextOf, carrySteps, STEP_TEMPLATES, isYmd } = sh('work')
const { drawSteps, nodeHeight } = sh('workflow')
const { titleKey, assignBundles } = sh('topics')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

console.log('1. 절차 글 → 단계')
ok(splitSteps('1. 가나\r\n\r\n2) 다라\n---\n   \n3.').join('|') === '가나|다라', '번호 · 빈 줄 · 줄긋기')
ok(splitSteps('1. 접수 2. 기안 3. 회신').join('|') === '접수|기안|회신' && splitSteps('3. 9. 심의 후 2. 28.까지 제출').length === 1, '한 줄에 이은 번호는 나누고, 날짜는 나누지 않음')
ok(splitSteps('결재는 부장→교감→교장\n제출').length === 2, '여러 줄이면 줄 안의 화살표는 그대로')
ok(!splitSteps('').length && !splitSteps(undefined).length, '빈 값')
for (const t of ['2026학년도 계획', '3.5시간 연수', '[붙임 1] 작성', '- 제출', '1단계 준비', '2. 28.까지 제출', '10:30 회의']) {
  const once = splitSteps(t)
  ok(splitSteps(renderSteps(once.map((title) => ({ title })))).join('|') === once.join('|'), `다시 나눠도 같음 — ${t}`)
}

console.log('\n2. 예전 판이 고친 절차')
const S = (...t) => t.map((title, i) => ({ id: i + 1, title }))
const ids = (a, b) => matchSteps(a, b).map((x) => x.id).join()
ok(ids(S('가', '나', '다'), ['가', '나 고침', '다']) === '1,2,3', '한 줄 고침')
ok(ids(S('가', '나', '다'), ['다', '가', '나']) === '3,1,2', '차례 바꿈')
ok(ids(S('가', '가', '나'), ['가', '가', '나']) === '1,2,3', '같은 글 둘')
ok(ids(S('수요조사 실시', '계획서 작성', '제출'), ['제출', '새 일']) === '3,0', '지운 것 · 더한 것을 섞지 않음')
ok(ids(S('수요조사 실시', '계획서 작성', '제출'), ['수요조사 실시함', '학부모 안내', '계획서를 작성', '새 일', '제출']) === '1,0,2,0,3', '여러 줄이 섞여 바뀌어도 비슷한 줄끼리')
ok(ids([], ['가']) === '0' && ids(S('가'), []) === '', '비었을 때')

console.log('\n3. 작년 것')
const T = (id, title, school_year) => ({ id, title, school_year })
const all = [T(1, '2025학년도 방과후학교 운영 계획 제출', 2025), T(2, '방과후학교 강사 채용', 2025), T(3, '2026학년도 방과후학교 운영 계획 제출', 2026), T(4, '급식', 2025), T(5, '방과후학교 정산', 2026)]
const pins = { 1: '방과후', 2: '방과후', 3: '방과후', 4: '급식', 5: '방과후' }
let p = pastOf(all[2], all, pins, 2026)
ok(p.same.map((t) => t.id).join() === '1' && p.bundle.map((t) => t.id).join() === '2', '같은 업무(연도만 다름) · 같은 묶음')
p = pastOf(all[0], all, pins, 2026)
ok(!p.same.length && !p.bundle.length, '지난 업무에서는 올해 것이 작년 것으로 나오지 않음')
ok(titleKey('2025학년도 「가 나」 제출') === titleKey('2026학년도 「가 나」 제출') && titleKey('1학기 계획') !== titleKey('2학기 계획'), '연도만 빼고 견줌 (학기는 다른 일)')
ok(shiftTitleYear('2025학년도 계획(2025. 3.)', 1) === '2026학년도 계획(2026. 3.)' && shiftTitleYear('제2025-12호', 1) === '제2025-12호', '제목의 연도')
ok(nextOf('2025-03-03', '2026-02-20') === '2026-03-03' && nextOf('2026-01-10', '2026-12-24') === '2027-01-10' && nextOf('2025-12-20', '2026-12-24') === '2026-12-20' && nextOf('2024-02-29', '2027-01-05') === '2027-02-28', '지난 날짜 → 다음에 돌아오는 날')
ok(nextOf('엉뚱', '2026-01-01') === '' && !isYmd('2026-02-31') && !isYmd(null), '이상한 날짜')
ok(carrySteps([{ title: '가', due_date: '2025-03-03', done: 1, form_note: 'ㅅ', ref_date: '' }])[0].ref_date === '2025-03-03' && !('done' in carrySteps([{ title: '가' }])[0]), '가져온 단계에는 완료 · 기한이 없음')

console.log('\n4. 흐름도 · 틀 · 묶음')
const wf = drawSteps(STEP_TEMPLATES[1].steps)
ok(wf.nodes.length === STEP_TEMPLATES[1].steps.length + 2 && wf.edges.length === wf.nodes.length - 1 && wf.nodes.every((n, i) => !i || n.y >= wf.nodes[i - 1].y + nodeHeight(wf.nodes[i - 1])), '단계대로 한 줄, 겹치지 않음')
ok(!drawSteps([]).nodes.length && STEP_TEMPLATES.length === 4, '단계가 없으면 빈 그림 · 틀 넷')
const b = assignBundles([T(1, '방과후학교 계획'), T(2, '도서관 장서 점검')], {}, { 1: '방과후' })
ok(b[1] === '방과후' && b[2] && b[2] !== '방과후', '정해진 묶음은 그대로')
ok(assignBundles([T(1, '방과후학교 계획'), T(2, '방과후학교 정산')], {}, { 1: '미분류' })[2] !== '미분류', '빼 둔 업무 때문에 새 업무가 미분류로 가지 않음')

console.log('\n5. 옛 메뉴')
const nav = load(path.join(__dirname, '../src/lib/nav.ts'))
ok(nav.pageOf('워크플로우') === '로드맵' && nav.pageOf('가이드') === '로드맵', '워크플로우 · 업무 가이드 → 업무 화면')
const app = fs.readFileSync(path.join(__dirname, '../src/App.tsx'), 'utf8')
ok(/p === '워크플로우'\) requestRoadmap/.test(app) && /p === '가이드'\) requestRoadmap/.test(app), '옮긴 곳을 알림')

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
