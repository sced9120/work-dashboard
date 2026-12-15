// 학교 문서 만들기 + AI 문서 작업실 합치기 — 양식 설계도 · AI 에 넘길 글 · 메뉴 하나로 · 따라 배우기 (빌드 없이)
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))
const { loadShared } = require('./tsload.cjs')
const M = loadShared('docmerge.ts')
const { DOC_FORMS } = loadShared('docforms.ts')

let fail = 0
const ok = (c, msg) => {
  console.log(`${c ? '✓' : '✗'} ${msg}`)
  if (!c) fail = 1
}
const root = path.join(__dirname, '..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

console.log('1. 양식 설계도 — 양식 문단 번호 줄')
const items = [
  { kind: 'p', sample: 'P0', text: '2026학년도 학업성적관리위원회 개최 계획' },
  { kind: 'p', sample: 'P1', text: '1. 일시: 2026. 3. 4.(수)' },
  { kind: 't', sample: 'T0', rows: [['구분', '내용'], ['안건', '지필 | 수행\n비율']] },
  { kind: 'p', sample: 'B0', text: '글상자 글' }
]
const plan = M.planOfItems(items)
ok(plan.split('\n')[0] === '[P0] 2026학년도 학업성적관리위원회 개최 계획', '문단은 [P0] 글')
ok(plan.includes('[T0]\n| 구분 | 내용 |') && plan.includes('지필 \\| 수행<br>비율'), '표는 [T0] 다음 | 칸 | 줄 · | 는 \\| · 줄바꿈은 <br>')
const back = M.itemsOfPlan(plan + '\n메모: 양식 값을 그대로 둔 것: 장소')
ok(JSON.stringify(back) === JSON.stringify(items), '설계도 → 새 문서로 되돌리면 같음(메모 줄은 빠짐)')
const edited = M.itemsOfPlan(plan.replace('[P1] 1. 일시: 2026. 3. 4.(수)', '[P1] 1. 일시: 2026. 3. 11.(수)\n[P1] 2. 장소: 시청각실'))
ok(edited.filter((i) => i.sample === 'P1').length === 2 && edited[2].text === '2. 장소: 시청각실', '같은 번호를 더 쓰면 그 모양 문단이 늘어남')
ok(M.planProblems(plan).length === 0, '맞게 생긴 설계도는 문제 없음')
ok(M.planProblems('그냥 글\n또 글')[0].includes('양식 번호'), '양식 번호가 하나도 없으면 알림')
ok(M.planProblems('  ')[0].includes('비어'), '빈 설계도')
ok(M.planProblems('글 먼저\n[P0] 제목').some((p) => p.includes('번호 없이')), '번호 없이 시작한 줄은 본문 모양이 된다고 알림')

console.log('\n2. AI 에 넘길 글')
const meeting = DOC_FORMS.find((f) => f.fields.length && f.outline.length && f.guide)
const hint = M.docHint(meeting, ['예시 글 하나', 'x'.repeat(9000)])
ok(hint.startsWith(`문서: ${meeting.name}`) && hint.includes('들어가는 항목(참고)') && hint.includes('쓰는 법:'), '문서 종류의 이름 · 항목 · 쓰는 법')
ok(hint.includes('형식 · 말투만 참고') && hint.length < 4000 + 1500, '예시는 형식 참고로 · 4000자 안으로 자름')
ok(M.docHint(null) === '', '주제 자유 문서는 안내 없음')
ok(M.studioAsk(' 체험학습 계획 ', '아무렇게나 적은 것') === '문서 제목: 체험학습 계획\n\n아무렇게나 적은 것', '작업실 요청 = 제목 + 내용')
ok(M.studioAsk('', '내용만') === '내용만' && M.studioAsk('제목만', ' ') === '문서 제목: 제목만', '한쪽만 있어도')
const fc = M.formContent('계획', '내용', [{ name: '지침.txt', text: '지침 글' }, { name: '긴 자료', text: '가'.repeat(30000) }], 16000)
ok(fc.startsWith('문서 제목: 계획\n\n내용') && fc.includes('[근거 자료 — 이 안의 사실만 쓰세요]') && fc.includes('### 지침.txt\n지침 글'), '양식으로 쓸 때 넣을 내용 = 제목 · 내용 · 근거 자료')
ok(fc.length <= 16200 && fc.includes('(뒤는 줄임)'), `긴 근거 자료는 잘라 넣음 (${fc.length}자)`)
ok(M.extraNames('홍길동, 길동\n김 선、홍길동 ·  이') .join() === '홍길동,길동,김 선', '더 가릴 이름 — 쉼표 · 줄 · 겹침 · 한 글자')
ok(M.fieldSkeleton(meeting).split('\n').length === meeting.fields.length && M.fieldSkeleton(meeting).startsWith(`${meeting.fields[0].label}: `), '항목 틀 넣기')
const rv = M.reviewText({ fixed: ['[P1] 날짜 고침'], ask: [{ q: '장소가 그대로인가', hint: '교무실' }], remain: ['P4 빠짐'] }, '양식 값을 그대로 둔 것: 장소')
ok(rv.findings.includes('- 고침: [P1] 날짜 고침') && rv.findings.includes('아직 양식과 다름: P4 빠짐') && rv.findings.includes('AI 메모'), '검사관 결과 → 맞춰 본 결과')
ok(rv.questions === '- 장소가 그대로인가 (지금: 교무실)', '물을 것 → 선생님이 채울 것')
ok(M.reviewText(undefined).findings === '' && M.reviewText({ fixed: [], ask: [], remain: [], skipped: '건너뜀' }).findings.includes('건너뜀'), '검사가 없거나 건너뛴 경우')

console.log('\n3. 문서를 고르면 그 문서의 양식이 먼저')
const forms = [
  { id: 1, name: '아무 양식', doc_kind: '' },
  { id: 2, name: '회의록 양식', doc_kind: meeting.id },
  { id: 3, name: '회의록 양식 2', doc_kind: meeting.id }
]
ok(M.linkedFormId(meeting.id, forms) === 2, '그 문서로 묶어 둔 첫 양식')
ok(M.linkedFormId('없는문서', forms) === null && M.linkedFormId('', forms) === null, '묶은 양식이 없으면 양식 없이')

console.log('\n4. 메뉴 하나로 — AI 문서 작업실은 학교 문서 만들기 안으로')
const navCode = ts.transpileModule(read('src/lib/nav.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const m = { exports: {} }
new Function('module', 'exports', 'require', navCode)(m, m.exports, (r) => (r === 'react' ? { useSyncExternalStore: () => null } : require(r)))
const nav = m.exports
const ids = nav.NAV.flatMap((g) => g.items.map((i) => i.id))
ok(!ids.includes('문서작업실') && ids.filter((i) => i === '위원회').length === 1, '왼쪽 메뉴에 문서 만들기는 하나(학교 문서 만들기)')
ok(nav.navLabel('위원회') === '학교 문서 만들기', '메뉴 이름')
ok(nav.pageOf('문서작업실') === '위원회' && nav.pageOf('세특') === '세특', '옛 이름(문서작업실)으로 와도 학교 문서 만들기로')
const shell = read('src/components/NewShell.tsx')
ok(!/page:\s*'문서작업실'/.test(shell) && (shell.match(/page:\s*'위원회'/g) || []).length === 1, '새 화면 [＋ 만들기] 에도 하나')
for (const f of ['src/components/HomeWidgets.tsx', 'src/components/TodayPanel.tsx', 'src/pages/Search.tsx', 'src/pages/Chat.tsx', 'src/components/AskDock.tsx']) {
  if (fs.existsSync(path.join(root, f))) ok(!read(f).includes("'문서작업실'") && !read(f).includes('AI 문서 작업실'), `${path.basename(f)} 에 따로 가는 곳 없음`)
}
const app = read('src/App.tsx')
ok(!fs.existsSync(path.join(root, 'src/pages/DocStudio.tsx')) && !app.includes('DocStudio') && /setPageRaw\(pageOf\(p\)\)/.test(app), '따로 있던 화면은 없애고, 화면 바꾸기는 pageOf 를 거침')

console.log('\n5. 따라 배우기')
const tours = read('src/lib/tours.ts')
const order = /TOUR_ORDER: PageId\[\] = \[([^\]]*)\]/.exec(tours)[1]
ok(!order.includes("'문서작업실'") && order.includes("'위원회'"), '배우기 목록에 작업실이 따로 없음')
const ct = tours.slice(tours.indexOf('const COMMITTEE_TOUR'), tours.indexOf('export const TOURS'))
const ui = ['src/pages/Committee.tsx', ...fs.readdirSync(path.join(root, 'src/pages/committee')).map((f) => `src/pages/committee/${f}`)].map(read).join('\n')
const cards = [...ct.matchAll(/card\('([^']+)'\)/g)].map((x) => x[1])
ok(cards.join() === '① 문서 제목,② 양식 등록,③ 문서 내용,④ 설계도', `작업 화면 다섯 칸 중 카드 단계: ${cards.join(' · ')}`)
for (const c of cards) ok(ui.includes(c), `「${c}」 카드가 화면에 있음`)
for (const t of [...ct.matchAll(/text: '([^']+)'/g)].map((x) => x[1])) ok(ui.includes(t) || t === '선도위원회 회의록', `「${t}」 글자가 화면에 있음`)
ok(ui.includes('⑤ 미리보기') && ui.includes('아무렇게나 적어도 됩니다') && ui.includes('그대로 결재 올리지 마세요'), '⑤ 미리보기 · 아무렇게나 · 결재 경고')
ok(/문서작업실: COMMITTEE_TOUR/.test(tours), '옛 이름의 안내도 같은 것')

console.log('\n6. 작업 화면 — 칸칸이 적는 칸은 없음 · AI 없이도')
const ws = read('src/pages/committee/CommitteeWorkspace.tsx')
ok(!ws.includes('fields.map((f) => (\n') && !fs.existsSync(path.join(root, 'src/pages/committee/CommitteeFill.tsx')), '칸마다 입력칸을 그리던 화면은 없음')
ok(ws.includes("save('hwpx')") && /btn btn-primary" onClick=\{\(\) => void save\('hwpx'\)\}/.test(ws), '.hwpx 저장이 주 단추')
ok(ws.includes('studio.formDraft') && ws.includes('studio.formBuild'), '양식을 고르면 양식 엔진으로')
ok(ws.includes("requestSettingsSection('ai')") && ws.includes('빈칸 채우기 (AI 안 씀)'), '키가 없으면 설정으로 · AI 안 씀 안내')
ok(read('src/pages/Committee.tsx').includes('빈칸 채우기 (AI 안 씀)') && read('src/pages/Committee.tsx').includes('양식 · 예시 보관함'), 'AI 안 씀 · 보관함 탭은 그대로')

process.exit(fail)
