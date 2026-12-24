// 처음 설정 — 어느 단계를 마쳤는지 · 다음에 보일 단계 · 홈의 '이어서 하기' 카드 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const s = loadShared('setup')

let fail = 0
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`)
  if (!c) fail = 1
}
const none = { job: '', roster: '', help: 0, neis: false, tt: false, ai: false }
const all = { job: '정보부장', roster: '방과후', help: 2, neis: true, tt: true, ai: true }
const st = { confirm: [], dismissed: false }

ok(s.SETUP_STEPS.map((x) => x.id).join() === 'me,duty,neis,tt,ai', '다섯 단계 차례')
ok(s.doneSteps(none, st).length === 0 && s.doneSteps(all, st).length === 5, '저장된 값으로 센다')
ok(!s.doneSteps({ ...all, job: s.DEFAULT_JOB }, st).includes('me'), "건너뛰어 '내 업무' 가 된 것은 마친 것이 아니다")
ok(s.doneSteps({ ...none, help: 1 }, st).join() === 'duty', '도움자료만 골라도 맡은 일은 마친 것')
ok(s.doneSteps(all, { ...st, confirm: ['me', 'duty'] }).join() === 'neis,tt,ai', '전임자 파일에서 온 값은 확인할 때까지 안 한 것')

ok(s.stepAfter(0, false, ['duty']) === 1, '처음부터 하면 차례대로')
ok(s.stepAfter(0, true, ['duty', 'neis']) === 3, '이어서 하면 마친 단계는 지나간다')
ok(s.stepAfter(2, true, ['me', 'neis', 'tt', 'ai']) === 5, '뒤에 남은 것이 없으면 끝')
ok(s.firstUndone(['me', 'tt']) === 1 && s.firstUndone(['me', 'duty', 'neis', 'tt', 'ai']) === -1, '처음으로 안 한 단계')

ok(!s.needCard(null, []), '업데이트한 사람(기록 없음)에게는 카드가 없다')
ok(s.needCard(st, ['me']) && !s.needCard({ ...st, dismissed: true }, ['me']) && !s.needCard(st, ['me', 'duty', 'neis', 'tt', 'ai']), '하다 만 사람에게만 · 닫거나 다 하면 없다')
ok(s.readSetup(null) === null && s.readSetup('{깨짐') === null && s.readSetup('3') === null, '기록이 없거나 망가지면 없는 것으로')
ok(s.readSetup('{"confirm":["duty","x"]}').confirm.join() === 'duty', '모르는 단계는 버린다')
process.exit(fail)
