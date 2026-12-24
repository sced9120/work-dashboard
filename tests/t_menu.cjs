// 메뉴 정리(3.9.9) — 내 업무 네 화면 · 만들기 세 묶음 · 전에 저장한 메뉴 이어받기 · 옛 이름 (빌드 없이)
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))

const store = {}
global.window = { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) }, dispatchEvent: () => true }
const cache = {}
const load = (name) => {
  if (cache[name]) return cache[name]
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, `../src/lib/${name}.ts`), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = { exports: {} }
  cache[name] = m.exports
  new Function('module', 'exports', 'require', code)(m, m.exports, (r) => (r === 'react' ? { useSyncExternalStore: () => null } : load(r.replace('./', ''))))
  return (cache[name] = m.exports)
}
const fresh = (saved) => {
  for (const k of Object.keys(cache)) delete cache[k]
  if (saved === undefined) delete store.wd_nav
  else store.wd_nav = JSON.stringify(saved)
  return load('nav')
}
let fail = 0
const ok = (c, msg) => {
  console.log(`${c ? '✓' : '✗'} ${msg}`)
  if (!c) fail = 1
}
const work = (nav) => nav.sidebarNav(nav.getNavPrefs()).find((g) => g.section === '내 업무')?.items.map((i) => i.id).join()

let nav = fresh()
ok(nav.TABS.find((t) => t.id === 'work').subs.map((s) => s.label).join() === '업무,한 해 흐름,기한,참고 자료', '내 업무 탭의 네 화면')
ok(work(nav) === '로드맵,한해흐름,기한,참고자료,검색', '왼쪽 메뉴의 내 업무 묶음')
ok(nav.pageOf('도움자료') === '참고자료' && nav.navLabel('데이터') === '자료 · 인수인계' && nav.tabIdOf('데이터') === null, '도움자료 → 참고 자료 · 자료 · 인수인계는 탭 밖')

console.log('\n전에 저장한 메뉴')
nav = fresh({ hidden: ['도움자료', '가이드', '워크플로우'], order: {}, links: [] })
ok(work(nav) === '로드맵,한해흐름,기한,참고자료,검색', '도움자료만 껐으면 참고 자료는 보인다 (묶음 자료 · 흐름도가 들어 있어서)')
nav = fresh({ hidden: ['로드맵', '도움자료', '데이터'], order: {}, links: [] })
ok(work(nav) === '기한,검색' && !nav.isShown(nav.getNavPrefs(), '데이터'), '업무 · 도움자료를 둘 다 껐으면 그 안에서 나온 화면도 꺼진 채')
nav.setNavPrefs({ hidden: ['로드맵'] })
nav = fresh(JSON.parse(store.wd_nav))
ok(nav.isShown(nav.getNavPrefs(), '한해흐름') && nav.isShown(nav.getNavPrefs(), '참고자료'), '옮긴 뒤 다시 켠 것은 다음에 켜도 켜진 채')
nav = fresh({ hidden: ['기한'], order: { '업무 살펴보기': ['검색', '도움자료', '가이드', '로드맵', '워크플로우'], 오늘: ['달력', '기한', '홈', '이번주', '시간표', '메신저', '일지', '메모장'] }, links: [{ id: 'a', name: '나이스', url: 'https://neis.go.kr', icon: '' }] })
ok(work(nav) === '검색,참고자료,로드맵,한해흐름', '바꿔 둔 차례가 새 이름으로 이어지고, 꺼 둔 기한은 꺼진 채')
ok(nav.sidebarNav(nav.getNavPrefs())[0].items[0].id === '달력' && nav.getNavPrefs().links.length === 1, '다른 묶음의 차례와 바로가기는 그대로')
ok(!('업무 살펴보기' in nav.getNavPrefs().order), '옛 묶음 이름은 남지 않음')
for (const bad of [null, 'x', { hidden: 3, order: [], links: {} }, { order: { '업무 살펴보기': 'x' } }]) ok(work(fresh(bad)) === '로드맵,한해흐름,기한,참고자료,검색', `이상한 값도 처음 메뉴로: ${JSON.stringify(bad)}`)

console.log('\n만들기')
nav = fresh()
const make = load('makeMenu')
const pages = (p) => make.makeGroups(p).map((g) => `${g.title}:${g.items.map((i) => i.page).join('/')}`)
ok(pages(nav.EMPTY_NAV).join(' ') === '문서:학습/위원회/발표/진도계획/품의/성취기준 파일 도구:OCR/변환/PDF편집/도구 기록:메신저/메모장/일지', '세 묶음 · 담임은 없음')
ok(pages({ ...nav.EMPTY_NAV, hidden: ['담임', '일지'] }).at(-1) === '기록:메신저/메모장/담임', '담임 탭을 끄면 기록에 담임')

console.log('\n화면 찾기 · 윗자리')
const tree = load('navTree')
const find = (q) => tree.findScreens(q).map((s) => s.page).join()
ok(find('도움자료').startsWith('참고자료') && find('워크플로우').includes('로드맵') && find('인수인계') === '데이터' && find('백업') === '데이터' && find('절차 기한') === '기한' && find('묶음 자료') === '참고자료', '옛 이름으로 찾아도 옮긴 화면')
ok(tree.parentOf('참고자료') === '로드맵' && tree.parentOf('데이터') === '홈' && tree.parentOf('OCR') === '만들기', '윗자리')

// 메뉴의 화면마다 그리는 곳과 따라 배우기가 있다
const app = fs.readFileSync(path.join(__dirname, '../src/App.tsx'), 'utf8')
const tours = fs.readFileSync(path.join(__dirname, '../src/lib/tours.ts'), 'utf8')
const all = nav.NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id))
ok(all.every((p) => app.includes(`id === '${p}' &&`)), '메뉴마다 화면이 있다')
ok(all.every((p) => new RegExp(`\\n  ${p}: `).test(tours)), '메뉴마다 따라 배우기가 있다')

process.exit(fail)
