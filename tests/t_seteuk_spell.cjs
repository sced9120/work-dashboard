// shared/seteukSpell.ts — AI 맞춤법 검사의 답 읽기 · 걸러내기 · 적용
const { loadShared: load } = require('./tsload.cjs')
const S = load('seteukSpell.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

console.log('\n1. 답 읽기')
const a = S.parseSpell('```json\n{"fixes":[{"wrong":"할수 있다","right":"할 수 있다","why":"의존명사 수는 띄어 씀"},{"wrong":3,"right":"x"},null]}\n```')
ok(a.length === 1 && a[0].wrong === '할수 있다' && a[0].why.startsWith('의존명사'), '코드 울타리 · 모양이 틀린 줄은 버림')
ok(S.parseSpell('앞말 {"fixes":[{"wrong":"몇일","right":"며칠"}]} 뒷말').length === 1, '앞뒤에 말이 붙어도 읽음')
ok(S.parseSpell('깨짐').length === 0 && S.parseSpell('').length === 0 && S.parseSpell('{"fixes":3}').length === 0 && S.parseSpell('{"fixes":[]}').length === 0, '읽을 수 없거나 없으면 빈 목록')

console.log('\n2. 걸러내기')
const text = '탐구를 할수 있다고 보고 몇일 동안 조사함. 몇일 뒤 발표함. 점수는 95점임.'
const raw = [
  { wrong: '할수 있다', right: '할 수 있다', why: '' },
  { wrong: '몇일', right: '며칠', why: '' },
  { wrong: '몇일', right: '며칠', why: '중복' },
  { wrong: '없는 구절', right: '있는 구절', why: '' },
  { wrong: '조사함', right: '조사함', why: '같음' },
  { wrong: '95점', right: '96점', why: '숫자를 바꿈' },
  { wrong: '발표함', right: '발표를 아주 성공적으로 마무리함', why: '글을 새로 씀' },
  { wrong: '', right: 'x', why: '' }
]
const f = S.spellFixesFor(text, raw)
ok(f.map((x) => x.wrong).join('|') === '할수 있다|몇일', '글에 있고 알맞은 것만, 한 번씩')
ok(S.spellFixesFor(text, Array(60).fill(0).map((_, i) => ({ wrong: '탐구', right: '탐굴' + '가나다라마바사아자차'[i % 10], why: '' }))).length === 1, '같은 구절은 하나로')

console.log('\n3. 적용')
const r1 = S.applySpellFix(text, f[1])
ok(r1.count === 2 && !r1.text.includes('몇일') && r1.text.includes('며칠 동안') && r1.text.includes('며칠 뒤'), '같은 틀린 구절이 여러 번이면 함께 고침')
ok(S.applySpellFix(text, { wrong: '없는 구절', right: 'x' }).count === 0, '없는 구절은 그대로')
const all = S.applySpellFixes(text, f)
ok(all.applied === 2 && all.text === '탐구를 할 수 있다고 보고 며칠 동안 조사함. 며칠 뒤 발표함. 점수는 95점임.', '모두 고치기')
const nested = S.applySpellFixes('가나다', [{ wrong: '가나', right: '라마' }, { wrong: '가나', right: '바사' }])
ok(nested.applied === 1 && nested.text === '라마다', '앞의 고침이 구절을 없앴으면 뒤의 것은 건너뜀')

console.log('\n4. 글 속 지시문과 보내는 글')
ok(S.SETEUK_SPELL_SYSTEM.includes('{"fixes":[]}') && S.SETEUK_SPELL_SYSTEM.includes('명사형'), '명사형 끝맺음은 잘못이 아니라고 알림')
ok(S.buildSpellUser('  글 ').endsWith('글') && S.buildSpellUser('가'.repeat(9000)).length < 6100, '보낼 글 길이 제한')

console.log('\n5. 다른 후보')
const parsed = S.parseSpell(JSON.stringify({ fixes: [{ wrong: '낳아서', right: '나아서', why: '병', alts: ['낫아서', '나아서', '낳아서', '낫아서', 'x'.repeat(60), 3] }] }))
ok(parsed[0].alts.length === 5, '답에서 후보를 읽음(문자열만)')
const withAlt = S.spellFixesFor('감기가 낳아서 갔다', parsed)
ok(withAlt.length === 1 && withAlt[0].alts.join('|') === '낫아서', '같은 것 · 중복 · 너무 긴 것은 걸러 후보 1개만')
ok(S.applySpellFix('감기가 낳아서 갔다', { wrong: '낳아서', right: withAlt[0].alts[0] }).text === '감기가 낫아서 갔다', '고른 후보로 바뀜')
ok(S.spellFixesFor('가나다 가나다', [{ wrong: '가나다', right: '가나닭', why: '', alts: ['가나다1'] }])[0].alts === undefined, '숫자가 바뀌는 후보는 뺌')
ok(S.SETEUK_SPELL_SYSTEM.includes('alts'), '후보를 낼 수 있다고 알림')

console.log(fails ? `\n${fails}개 실패` : '\n모두 통과')
process.exit(fails ? 1 : 0)
