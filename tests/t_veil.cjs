// 공통 가명처리(Veil) — 가명 붙이기 · 되돌리기 · 조사 · 충돌 · 토막 · 시간표 가리기 (빌드 없이, 이름 · 번호는 모두 지어낸 것)
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))
const { loadShared } = require('./tsload.cjs')
const src = fs.readFileSync(path.join(__dirname, '../electron/main/anonymize.ts'), 'utf8')
const m = { exports: {} }
new Function('module', 'exports', 'require', ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(m, m.exports, require)
const { Veil, buildAliases, unmaskText } = m.exports

let fails = 0
const ok = (c, msg) => { console.log(c ? '  ✓' : '  ✗', msg); if (!c) fails++ }
const kids = ['김하늘', '이지우', '박서연'].map((name) => ({ name, role: '학생' }))

console.log('1. 가리고 되돌리기')
const text = `회의록
참석: 정태훈 선생님, 남궁민수 선생님
김하늘이 이지우를 밀었다. 지우 어머니(010-2345-6789, jiwoo@example.com)와 통화.
주소: 한빛시 새봄구 나래로 12, 101동 202호
계좌: 농협 302-1234-5678-91
생년월일: 2011. 5. 6.
학번 20314
주민등록번호 110506-3123456
문의 교무실 051-555-0100, 민주시민교육과-4821(2026. 3. 9.)`
let v = new Veil({ roster: kids, keep: ['한빛중학교'] })
let out = v.mask(text)
const REAL = ['김하늘', '이지우', '지우', '정태훈', '남궁민수', '2345-6789', 'jiwoo@', '나래로', '302-1234', '2011. 5. 6', '20314', '110506']
ok(REAL.every((r) => !out.includes(r)), `원래 값이 남지 않음: ${REAL.filter((r) => out.includes(r)) || ''}`)
ok(out.includes('051-555-0100') && out.includes('민주시민교육과-4821'), '대표전화 · 문서번호는 그대로')
const back = v.unmask(out)
ok(REAL.filter((r) => r !== '110506').every((r) => back.includes(r)) && !back.includes('110506') && back.includes('(주민등록번호 삭제)'), '주민등록번호만 빼고 모두 되돌아옴')
ok(v.mask('이지우는 왔고 010 2345 6789 로 연락') === `${v.mask('이지우')}는 왔고 연락처1 로 연락`, '같은 사람 · 같은 번호(다르게 적어도)는 늘 같은 가명')
ok(!v.leaks.size, '남은 명단 이름 없음')

console.log('\n2. 조사 · 바꿔 쓴 가명')
const a = { h: v.mask('김하늘'), j: v.mask('이지우') }
ok(v.unmask(`${a.h}는 ${a.h}가 ${a.h}를 ${a.h}와 ${a.h}로`) === '김하늘은 김하늘이 김하늘을 김하늘과 김하늘로', '받침 있는 이름의 조사')
ok(v.unmask(`${a.j}은 ${a.j}이 ${a.j}을 ${a.j}과 ${a.j}으로`) === '이지우는 이지우가 이지우를 이지우와 이지우로', '받침 없는 이름의 조사')
const loose = a.h.replace(/(\d+)/, ' $1')
ok(v.unmask(`${loose}은 / **${a.h}**은 / ${a.h.replace(/(\d+)/, '**$1**')} / ${a.h.replace(/\d/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))}`) === '김하늘은 / **김하늘**은 / 김하늘 / 김하늘', '띄어 쓰기 · 굵게 · 전각 숫자도 되돌림')
ok(v.unmask('학생 3명, 학생 1학년, 학생1명') === '학생 3명, 학생 1학년, 학생1명', '사람 수를 센 말은 건드리지 않음')

console.log('\n3. 본디 있던 말과 부딪치지 않기')
v = new Veil({ roster: kids })
out = v.mask('학생1은 예시이고 김하늘은 실제 학생이다.')
ok(!out.includes('김하늘') && v.unmask(out) === '학생1은 예시이고 김하늘은 실제 학생이다.' && v.mask('김하늘') !== '학생1', `글의 학생1 은 비켜 간다: ${out}`)
v = new Veil({ roster: kids })
const first = v.mask('김하늘')
out = v.mask(`${first}은 견본 이름이다`)
ok(out !== `${first}은 견본 이름이다` && v.unmask(out).startsWith(`${first}은`) && v.unmask(first) === '김하늘', `먼저 쓴 가명이 나중 글에 나와도: ${out}`)

console.log('\n4. 27명 넘게')
const many = Array.from({ length: 60 }, (_, i) => `김${String.fromCharCode(0xac00 + i * 28)}${String.fromCharCode(0xb098 + i * 28)}`)
const pairs = buildAliases(many.map((name) => ({ name, role: '학생' })))
ok(new Set(pairs.map((p) => p.alias)).size === 60 && pairs.every((p) => /^학생[A-Z]{1,2}$/.test(p.alias)), `문서 화면 가명도 60명까지 겹치지 않음: ${pairs[26].alias} … ${pairs[59].alias}`)
ok(unmaskText(pairs.map((p) => p.alias).join(', '), pairs) === many.join(', '), '모두 되돌림')
v = new Veil({ roster: many.map((name) => ({ name, role: '학생' })) })
out = v.mask(many.join(', '))
ok(!many.some((n) => out.includes(n)) && v.unmask(out) === many.join(', '), '학생1 과 학생12 를 헷갈리지 않음')

console.log('\n5. 받는 중인 답')
v = new Veil({ roster: kids })
v.mask('김하늘 이지우 박서연 010-2345-6789')
const answer = '**학생1**은 학생 2와 상담했습니다. 연락처1로 전화하고 학생3이 기록했습니다. 학생 3명 모두 좋습니다.'
const want = v.unmask(answer)
let bad = ''
for (let i = 0; i <= answer.length; i++) {
  const s = v.stream(answer.slice(0, i))
  // 보인 글은 늘 마지막 답의 앞부분이어야 한다 — 토막 · 되돌리기 전 가명이 보이지 않는다
  if (!want.startsWith(s)) bad = bad || `${i}: ${s.slice(-20)}`
}
ok(!bad, `한 글자씩 받아도 늘 마지막 답의 앞부분 ${bad}`)

console.log('\n6. JSON · 더 가릴 말 · 가리지 않을 말')
v = new Veil({ roster: kids, more: ['꿈빛센터', '별이'], keep: ['박서연'] })
out = v.mask('김하늘이 꿈빛센터에 갔고 별이도 왔다. 박서연 작가의 책.')
ok(!/김하늘|꿈빛센터|별이/.test(out) && out.includes('박서연 작가'), out)
const deep = v.unmaskDeep({ 학생: [{ 이름: v.mask('김하늘'), 수: 3 }], 곳: `${v.mask('꿈빛센터')}을 감` })
ok(deep.학생[0].이름 === '김하늘' && deep.학생[0].수 === 3 && deep.곳 === '꿈빛센터를 감', JSON.stringify(deep))
v.update({ more: [], keep: ['김하늘'], roster: kids })
ok(v.mask('김하늘') === '김하늘' && !v.leaks.size, '가리지 않을 말로 옮기면 그대로 두고 막지도 않음')
v = new Veil({ roster: kids, force: false })
v.mask('새김하늘빛 공원')
ok(v.leaks.has('김하늘'), '낱말 속에 남은 명단 이름은 알림(보내지 않는 근거)')

console.log('\n7. 표지 없는 주소 · 붙임표 없는 주민등록번호 · 외 N명')
const once = (t, opt = {}) => { const x = new Veil({ roster: kids, ...opt }); const masked = x.mask(t); return { masked, back: x.unmask(masked), x } }
for (const [t, gone] of [
  ['한빛시 새봄구 나래로 12 로 가정방문', '나래로'],
  ['가정방문: 새봄구 나래로12번길 34-5, 101동 202호에 다녀옴', '나래로'],
  ['경기도 한빛시 새봄동 123-4번지에 삽니다', '새봄동'],
  ['한빛군 나래면 솔숲리 77번지로 이사', '솔숲리'],
  ['부산 해운대구 해운대로 210 에 거주', '해운대로']
]) { const o = once(t); ok(!o.masked.includes(gone) && o.back === t, `${t} → ${o.masked}`) }
for (const t of ['학교 정문에서 3로 12 방향', '다시 학교로 3명이 이동', '탐구 진로 12 차시', '조사 연구 방법으로 12 가지', '시범 실시 진로 3회', '우 12345 한빛시 새봄구 나래로 12 / http://school.example', '연수 장소: 한빛시 새봄구 나래로 12 시민회관', '학생활동 12개, 새봄구 선수단 12명', '새봄구 나래로 3개 학교'])
  ok(once(t).masked === t, `헛짚지 않음: ${t}${once(t).masked === t ? '' : ' → ' + once(t).masked}`)
ok(once('한빛시 새봄구 나래로 12 한빛중학교', { keep: ['한빛시 새봄구 나래로 12'] }).masked.includes('나래로 12'), '공개된 학교 주소는 그대로')
for (const t of ['0105064123456', '번호 010506 4123456 입니다', '주민등록번호 9912311234567']) { const o = once(t); ok(!/\d{6}/.test(o.masked) && o.back.includes('(주민등록번호 삭제)'), `${t} → ${o.masked}`) }
for (const t of ['문서번호 0105064123456', '물품 9788936434267', '1399994123456', '바코드: 8801062123456', '3013011234567']) ok(once(t).masked === t, `주민등록번호가 아님: ${t}${once(t).masked === t ? '' : ' → ' + once(t).masked}`)
{ const o = once('농협 0105064123456 으로 입금'); ok(!o.masked.includes('0105064') && o.back === '농협 0105064123456 으로 입금', `계좌는 되돌릴 수 있는 가명으로: ${o.masked}`) }
for (const t of ['강감찬 외 2명', '출장자: 을지문 외 1인', '남궁민수 외 3명 참석']) { const o = once(t); ok(o.back === t && /(?:사람|학생|선생님)\d+ ?외/.test(o.masked), `${t} → ${o.masked}`) }
for (const t of ['조리원 외 3명', '강사진 외 2명', '장학사 외 1명', '실험용 장갑 외 3종', '담당자 외 2명', '보호자 외 1명', '주무관 외 2명', '안내원 외 2명']) ok(once(t).masked === t, `이름이 아님: ${t}${once(t).masked === t ? '' : ' → ' + once(t).masked}`)

for (const t of ['- 08. 나이스 학부모 서비스 온라인 출결 신고 안내', '3번\n오늘(1. 1.(금)): 기록 없음', '질문에 적힌 학생: 없음', '챙길 것: 서류 1건 · 나이스 아직 1건']) ok(once(t).masked === t, `이름이 아님: ${t.replace('\n', ' / ')}${once(t).masked === t ? '' : ' → ' + once(t).masked}`)

console.log('\n7-1. 리뷰에서 나온 것 (가리지 않을 말 · 세는 말 · 미리 정한 가명)')
v = new Veil({ names: false, more: [] })
v.addFound(['김지훈'])
ok(!/지훈/.test(v.mask('김지훈 학생, 지훈에게 안내')), '먼저 가려 둠')
v.update({ roster: [], more: [], keep: ['김지훈'] })
out = v.mask('김지훈 학생, 지훈에게 안내')
ok(out === '김지훈 학생, 지훈에게 안내', `가리지 않을 말로 옮기면 성을 뺀 이름도 그대로: ${out}`)
v.addFound(['도경민'])
out = v.mask('도경민에게 안내')
ok(out === '사람2에게 안내' && v.unmask('사람2에게, 사람1에게') === '도경민에게, 김지훈에게', `쓰던 번호는 다시 쓰지 않음: ${out}`)
v = new Veil({ roster: [{ name: '김가나', role: '학생' }] })
v.mask('김가나')
for (const t of ['학생 1인당 2권', '학생1인당 2권', '학생 1부씩', '학생1부씩', '학생 1인분', '학생 1인 1역할', '학생 1인석', '학생 1인용 책상']) ok(v.unmask(t) === t, `세는 말은 되돌리지 않음: ${t} → ${v.unmask(t)}`)
for (const [t, want] of [['학생 1 부모와 통화', '김가나 부모와 통화'], ['학생1이 인사함', '김가나가 인사함'], ['학생 1은', '김가나는']]) ok(v.unmask(t) === want, `사람은 되돌림: ${t} → ${v.unmask(t)}`)
out = v.mask('김가나인당 학생 1인당')
ok(v.unmask(out).replace(/ /g, '') === '김가나인당학생1인당', out)
v = new Veil({ base: [{ real: '한마음', alias: '사람A' }, { real: '도경민', alias: '사람B' }], keep: ['한마음'] })
out = v.mask('한마음 위원, 도경민 위원')
ok(out === '한마음 위원, 사람B 위원', `미리 정한 가명도 가리지 않을 말을 따름: ${out}`)

console.log('\n8. 시간표')
const T = loadShared('ttai.ts')
const sheet = { name: 's', rows: [['교사', '월1', '비고'], ['정태훈(3)', 'A_수학 2-3', 'th.jung@example.com 010-2345-6789'], ['Johnson', '1-1 영어', '051-555-0100']] }
const masked = T.maskSheet(sheet)
const sent = T.sheetText(masked, [1, 2, 3])
ok(!/정태훈|수학|example|2345|Johnson|0100/.test(sent) && sent.includes('A_') && sent.includes('2-3'), `이름 · 이메일 · 전화 · 영문 이름은 기호로, 반 · 묶음은 그대로: ${sent.split('\n')[2]}`)
ok(T.unmask(masked.rows[1].join('|'), masked.words) === sheet.rows[1].join('|') && T.unmask(masked.rows[2][0], masked.words) === 'Johnson', '되돌림')

if (fails) { console.log(`\n실패 ${fails}`); process.exit(1) }
console.log('\n모두 통과')
