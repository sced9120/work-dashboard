// 인터넷 검색 출처 달기 (shared/websearch.ts) · Claude 의 temperature (shared/claude.ts)
const { loadShared } = require('./tsload.cjs')
const W = loadShared('websearch')
const { claudeTakesTemperature } = loadShared('claude')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const U = 'https://a.go.kr/x'
const V = 'https://b.kr/y'
const mk = (srcs, marks, more = {}) => { const w = W.newWebCollect(); srcs.forEach((s) => W.addSource(w, s, '')); w.marks.push(...marks); return Object.assign(w, more) }

console.log('1. 자리 세기')
const t = '가나😀다. 라마'
ok(W.byteToIndex(t, Buffer.byteLength('가나😀다.')) === '가나😀다.'.length && W.pointToIndex(t, 5) === '가나😀다.'.length, '바이트 · 코드 포인트 자리를 글자 자리로 (이모지 포함)')
ok(W.segmentEnd('같은 말. 다른 말. 같은 말.', { text: '같은 말.', endIndex: Buffer.byteLength('같은 말. 다른 말. 같은 말.') }) === '같은 말. 다른 말. 같은 말.'.length, '같은 문장이 둘이면 가까운 쪽')

console.log('2. 표시 달기')
let r = W.applyCites('첫 문장.\n둘째 문장.\n', mk([U, V], [{ at: 6, refs: [1] }, { at: 13, refs: [0, 1] }]))
ok(r.text === `첫 문장.[웹1](${V})\n둘째 문장.[웹2](${U})[웹1](${V})\n` || r.text === `첫 문장.[웹1](${V})\n둘째 문장.[웹1](${V})[웹2](${U})\n`, '줄 끝으로 당기고 나오는 차례로 번호: ' + JSON.stringify(r.text))
ok(r.web.sources[0].url === V && r.web.sources[1].url === U, '출처 차례도 같음')
r = W.applyCites('답.', mk([U, V], [{ at: 2, refs: [1] }]))
ok(r.web.sources.length === 1 && r.web.sources[0].url === V, '쓰지 않은 출처는 뺌')
const code = '글.\n```js\nlet a = 1\n```\n끝.'
r = W.applyCites(code, mk([U], [{ at: code.indexOf('= 1'), refs: [0] }]))
ok(r.text === code, '코드 칸에는 달지 않음')
const act = '넣을게요.\n<<<할일\n[{"제목":"가"}]\n할일>>>'
r = W.applyCites(act, mk([U], [{ at: act.indexOf('"가"') + 2, refs: [0] }, { at: 5, refs: [0] }]))
ok(r.text.includes('[{"제목":"가"}]') && r.text.startsWith(`넣을게요.[웹1](${U})\n`), '도우미 묶음은 건드리지 않음')
r = W.applyCites('| 가 | 나 |\n|---|---|\n| 1 | 2 |', mk([U], [{ at: '| 가 | 나 |\n|---|---|\n| 1 | 2 |'.length, refs: [0] }]))
ok(r.text.endsWith(`2[웹1](${U}) |`), '표에서는 칸 안에')
const own = `바뀌었습니다. ([a.go.kr](${U})) 다음 글.`
r = W.applyCites(own, mk([U], [{ at: own.indexOf(' 다음'), refs: [0] }]))
ok(r.text === `바뀌었습니다.[웹1](${U}) 다음 글.`, 'AI 가 적은 링크는 표시 하나로: ' + r.text)
r = W.applyCites('본다 [내 링크](https://c.kr/z) 끝', mk([U], []))
ok(r.text.includes('[내 링크](https://c.kr/z)'), '출처가 아닌 링크는 그대로')
const w = W.newWebCollect()
ok(W.addSource(w, 'javascript:alert(1)', 'x') === -1 && W.addSource(w, 'https://ko.wikipedia.org/wiki/가_(나)', '') === 0 && !/[()]/.test(w.sources[0].url), 'http(s) 만 · 주소의 괄호는 바꿔 링크가 끊기지 않게')

console.log('3. Gemini 근거')
const g = W.newWebCollect()
const ans = '개정 고시는 3월에 나왔습니다. 시행은 새 학기부터입니다.'
W.takeGrounding(g, { webSearchQueries: ['고시 개정', '고시 개정'], searchEntryPoint: { renderedContent: '<div>칩</div>' }, groundingChunks: [{ web: { uri: V, title: 'b.kr' } }, { web: { uri: U, title: 'a.go.kr' } }], groundingSupports: [{ segment: { endIndex: Buffer.byteLength('개정 고시는 3월에 나왔습니다.'), text: '개정 고시는 3월에 나왔습니다.' }, groundingChunkIndices: [1, 9] }] }, ans)
r = W.applyCites(ans, g)
ok(r.text.startsWith(`개정 고시는 3월에 나왔습니다.[웹1](${U}) 시행`) && r.web.queries.length === 1 && r.web.suggest === '<div>칩</div>', '문장 뒤에 · 없는 번호는 무시 · 추천 검색어 그대로')
W.takeGrounding(g, null, ans); W.takeGrounding(g, { groundingChunks: 'x', groundingSupports: 3 }, ans)
ok(true, '모양이 이상해도 멈추지 않음')

console.log('4. 떼기 · 목록으로')
ok(W.stripCites(r.text) === ans, '표시를 떼면 처음 글')
ok(W.citesToList(r.text, r.web).endsWith(`## 출처(인터넷)\n\n- a.go.kr ${U}`) && W.citesToList('글', undefined) === '글', '복사 · 한글 저장은 끝에 출처 목록')

console.log('5. Claude temperature')
const no = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-sonnet-5', 'claude-opus-4-7', 'claude-opus-4-8']
const yes = ['claude-haiku-4-5', 'claude-haiku-4-5-20251001', 'claude-opus-4-20250514', 'claude-sonnet-4-6', 'claude-3-5-sonnet-20241022', 'claude-test']
ok(no.every((m) => !claudeTakesTemperature(m)) && yes.every(claudeTakesTemperature), '5 세대 · Opus 4.7 이후에는 보내지 않음')
console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
