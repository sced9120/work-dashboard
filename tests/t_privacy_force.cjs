// 가명처리 — '하므로' 같은 이음꼴을 이름으로 잡지 않기 · 진짜 이름은 그대로 · 남은 실명은 억지로라도 가리기(3.8.6~) (빌드 없이)
// electron/main/anonymize.ts 는 shared 의 타입만 쓰므로 typescript 로 옮겨 적어 바로 부른다.
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))

const src = fs.readFileSync(path.join(__dirname, '../electron/main/anonymize.ts'), 'utf8')
const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const m = { exports: {} }
new Function('module', 'exports', 'require', code)(m, m.exports, require)
const { findNameCandidates, forceMask, maskStrict, maskText, unmaskText, leakCheck, buildAliases } = m.exports

let fails = 0
const ok = (c, msg) => {
  console.log(c ? '  ✓' : '  ✗', msg)
  if (!c) fails++
}

console.log('1. 이음꼴 · 매김꼴은 이름이 아니다')
const notNames = [
  ['열심히 공부하므로 학생들이 좋아한다', '하므로'],
  ['꾸준히 노력하므로 교사 모두 칭찬함', '하므로'],
  ['수업에 참여하는 교사 명단', '여하는'],
  ['이를 위하여 학생 지도를 강화', '위하여'],
  ['지도하여 학생 스스로 고치게 함', '하여'],
  ['하며 학생 활동을 이끔', '하며'],
  ['하고 학생과 상의함', '하고'],
  ['하기 학생 모두', '하기'],
  ['해야 학생이 안다', '해야'],
  ['하도록 학생에게 알림', '하도록'],
  ['되므로 학생은 출석 인정', '되므로'],
  ['있으며 학생은 늦지 않음', '있으며'],
  ['발표했고 위원 의견을 들음', '표했고'],
  ['함께 학생들이 참여', '함께'],
  ['이므로 학생에게 알린다', '이므로'],
  ['1234 하므로 학생', '하므로']
]
for (const [text, word] of notNames) {
  const got = findNameCandidates(text)
  ok(!got.includes(word), `"${text}" → ${JSON.stringify(got)} ('${word}' 없음)`)
}

console.log('\n2. 진짜 이름은 그대로 잡는다')
const names = [
  ['하은 학생이 발표함', '하은'],
  ['하준 학생', '하준'],
  ['이하늘 학생이 결석함', '이하늘'],
  ['정하영 선생님께 전달', '정하영'],
  ['김하윤 학생', '김하윤'],
  ['하서 학생', '하서'],
  ['이고은 학생', '이고은'],
  ['이해진 학생', '이해진'],
  ['보호자: 홍판서', '홍판서'],
  ['1727 홍길동 학생', '홍길동'],
  ['정문 3명(홍길동, 김철수, 이영희)', '김철수']
]
for (const [text, name] of names) {
  const got = findNameCandidates(text)
  ok(got.includes(name), `"${text}" → ${JSON.stringify(got)} ('${name}' 있음)`)
}

console.log('\n3. 낱말 속에 남은 실명 — 멈추지 않고 억지로 가린다')
// 예전 오탐을 그대로 재현: '하므로' 를 이름으로 잡아 가명을 붙인 상태
const pairs = [
  { real: '하므로', alias: '관련인A' },
  { real: '홍길동', alias: '학생A' }
]
const text = '홍길동 학생은 수업에 성실히 공부하므로 칭찬함. 하므로 학생 기록. 홍길동이 발표함.'
const plain = maskText(text, pairs)
ok(leakCheck(plain, pairs).includes('하므로'), `maskText 만으로는 '공부하므로' 속 '하므로' 가 남는다 (그래서 예전엔 멈췄다): ${plain}`)
const fm = forceMask(plain, pairs)
ok(fm.forced.join() === '하므로', `forced = ${JSON.stringify(fm.forced)}`)
ok(!leakCheck(fm.text, pairs).length && !fm.text.includes('하므로') && !fm.text.includes('홍길동'), `보낼 글에 실명이 하나도 없다: ${fm.text}`)
ok(unmaskText(fm.text, pairs) === text, '돌아온 글은 unmaskText 로 원래대로 (공부하므로 · 홍길동)')

const seen = new Set()
const strict = maskStrict(text, pairs, seen)
ok(strict === fm.text && [...seen].join() === '하므로', 'maskStrict = maskText + forceMask, 억지로 가린 말을 모은다')
const nothing = forceMask('실명이 없는 글', pairs)
ok(nothing.text === '실명이 없는 글' && !nothing.forced.length, '남은 실명이 없으면 그대로')

console.log('\n4. 여러 이름이 낱말 속 · 겹친 자리에 있어도 보낼 글에는 실명이 없다')
const many = buildAliases([
  { name: '김철', role: '관련인' },
  { name: '김철수', role: '학생' },
  { name: '이영희', role: '학생' },
  { name: '하므로', role: '관련인' }
])
const body = '김철수와김철이 만남. 이영희이영희 반복. 성실하므로하므로. 김철수학생 · 이영희씨 · (김철)'
const sent = maskStrict(body, many)
ok(!many.some((p) => sent.includes(p.real)), `실명 없음: ${sent}`)
ok(unmaskText(sent, many) === body, '되돌리면 원문 그대로')

console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과')
process.exit(fails ? 1 : 0)
