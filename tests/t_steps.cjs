// 과정 줄 (shared/steps.ts) — 같은 일은 그 자리에서 바뀌고 · 새 일이 오면 앞 일은 끝난 것으로 · 접은 줄 말 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const { applyStep, finishSteps, failSteps, stepsSummary } = loadShared('steps')

let fails = 0
const ok = (c, msg) => {
  console.log(c ? '  ✓' : '  ✗', msg)
  if (!c) fails++
}
const show = (l) => l.map((s) => `${s.id}:${s.state}`).join(' ')

let l = []
l = applyStep(l, { id: 'search', label: '찾는 중', state: 'run' })
ok(show(l) === 'search:run', show(l))
l = applyStep(l, { id: 'search', label: '찾음', state: 'done', detail: '3건' })
ok(show(l) === 'search:done' && l[0].label === '찾음' && l[0].detail === '3건', '같은 id 는 그 자리에서 바뀐다')
l = applyStep(l, { id: 'wait', label: 'AI 기다리는 중', state: 'run' })
l = applyStep(l, { id: 'recv', label: '받는 중', state: 'run' })
ok(show(l) === 'search:done wait:done recv:run', `새 일이 시작되면 앞에서 돌던 일은 끝난 것으로: ${show(l)}`)
l = applyStep(l, { id: 'recv', label: '', state: 'done' })
ok(l[2].label === '받는 중', 'label 을 비워 보내면 처음 label 을 쓴다')
ok(show(finishSteps([...l, { id: 'x', label: 'x', state: 'run' }])) === 'search:done wait:done recv:done x:done', '다 끝나면 run → done')
ok(show(failSteps([...l, { id: 'x', label: 'x', state: 'run' }])) === 'search:done wait:done recv:done x:warn', '오류면 run → warn')
const sum = stepsSummary([...l, { id: 's', label: 's', state: 'skip' }, { id: 'w', label: 'w', state: 'warn' }])
ok(sum === '과정 4단계 · 알림 1', `접은 줄: ${sum}`)
ok(stepsSummary(l) === '과정 3단계', stepsSummary(l))

console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과')
process.exit(fails ? 1 : 0)
