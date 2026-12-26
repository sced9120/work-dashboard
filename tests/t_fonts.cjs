// 화면 글꼴 — 모르는 값은 기본으로 · 이름 다듬기 · 받침 글꼴 · 목록 나누기 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const f = loadShared('fonts')
let fail = 0
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`)
  if (!c) fail = 1
}
ok(f.okFont('malgun') === 'malgun' && f.okFont('custom') === 'custom' && f.okFont('x') === 'keris' && f.okFont(undefined) === 'keris', '모르는 글꼴은 기본으로')
ok(f.fontStack('keris') === null, '기본 글꼴은 스타일 파일 그대로')
ok(f.numStack('keris') === null && f.numStack('santteut').startsWith("'Orbit Digits', ") && f.numStack('malgun') === f.fontStack('malgun'), '자릿수를 맞출 숫자 글꼴')
ok(f.fontStack('malgun').startsWith("'Malgun Gothic', 'Pretendard Variable'"), '없는 글자는 프리텐다드가 받친다')
ok(f.fontStack('custom', '나눔고딕').startsWith("'나눔고딕', "), '이 PC 글꼴')
ok(f.fontStack('custom', '') === null && f.fontStack('custom', '";{}') === null, '이름이 비면 기본으로')
ok(!/[;{}"()]/.test(f.fontStack('custom', `a'; } body{x:url(b)} "`)), '스타일을 깨는 글자는 뺀다')
const r = f.sortFamilies(['Arial', '맑은 고딕', '맑은 고딕', '@맑은 고딕', 'Nanum Gothic', '', 'Batang', 'Century Gothic'])
ok(r.korean.length === 3 && r.korean.includes('Nanum Gothic') && r.other.join() === 'Arial,Century Gothic', '한글 글꼴을 앞에 · 겹친 것과 세로쓰기(@)는 뺀다')
process.exit(fail)
