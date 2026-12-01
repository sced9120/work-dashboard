// shared/heroModules.ts — 홈 '지금 · 오늘 수업' 칸의 모듈 차례 · 폭
const { loadShared: load } = require('./tsload.cjs')
const H = load('heroModules.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const shape = (l) => l.map((m) => `${m.id}${m.on ? '' : '(끔)'}:${m.wide ? '전체' : '절반'}`).join(' ')
const first = 'now:절반 clock:절반 track:전체 todo:전체'

console.log('\n1. 처음 모양')
ok(shape(H.defaultHero()) === first, '지금 수업 · 시각은 절반씩, 아래에 교시 띠 · 오늘 할 일')
ok(shape(H.parseHero('')) === first && shape(H.parseHero('깨짐')) === first && shape(H.parseHero('{"items":3}')) === first, '저장한 것이 없거나 깨졌으면 처음 모양')

console.log('\n2. 저장한 것 읽기')
const saved = JSON.stringify({ v: 1, items: [{ id: 'todo', on: true, wide: false }, { id: 'now', on: false, wide: true }, { id: 'todo', on: false, wide: true }, { id: '모름', on: true, wide: true }, null] })
ok(shape(H.parseHero(saved)) === 'todo:절반 now(끔):전체 clock:절반 track:전체', '차례를 따르고, 겹친 것 · 모르는 것은 버리고, 빠진 것은 뒤에')

console.log('\n3. 차례 바꾸기')
const d = H.defaultHero()
ok(H.moveModule(d, 'todo', -1).map((m) => m.id).join() === 'now,clock,todo,track', '앞으로')
ok(H.moveModule(d, 'now', -1) === d && H.moveModule(d, 'todo', 1) === d, '끝에서는 그대로')
ok(shape(d) === first, '원래 목록은 바꾸지 않음')

console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
process.exit(fails ? 1 : 0)
