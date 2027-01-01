// 첫 안내문 (3.9.15~) — 새로 설치하면 새 글, 쓰던 자료는 손대지 않은 옛 글만 새 글로. 빌드된 앱을 임시 자료 폴더로 껐다 켠다.
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawnSync } = require('child_process')
const { handlers } = global.__it
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const boot = async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 200 && !handlers.has('notices:list'); i++) await new Promise((r) => setTimeout(r, 50))
}

if (process.env.GUIDE_STEP) {
  // 켜서 시키는 대로 하고 목록을 적어 준다
  ;(async () => {
    await boot()
    const job = JSON.parse(process.env.GUIDE_STEP)
    const list = await call('notices:list')
    if (job.set) await call('notices:update', list[0].id, { ...list[0], ...job.set })
    if (job.add) await call('notices:add', job.add)
    fs.writeFileSync(job.out, JSON.stringify(await call('notices:list')))
    await new Promise((r) => setTimeout(r, 900))
    process.exit(0)
  })()
} else {
  const { loadShared } = require('./tsload.cjs')
  const { GUIDE, OLD_GUIDE } = loadShared('guide')
  let fails = 0
  const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
  const lf = (s) => String(s).replace(/\r\n/g, '\n')
  const dirs = []
  const run = (data, job = {}) => {
    const out = path.join(data, 'got.json')
    const r = spawnSync(process.execPath, ['-r', path.join(__dirname, 'hook.cjs'), __filename], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', WD_IT_DATA: data, GUIDE_STEP: JSON.stringify({ ...job, out }) }, encoding: 'utf8' })
    if (r.status !== 0) console.log(r.stdout, r.stderr)
    return JSON.parse(fs.readFileSync(out, 'utf8'))
  }
  const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-guide-')); dirs.push(d); return d }
  const isNew = (n) => n.title === GUIDE.title && lf(n.content) === lf(GUIDE.content)

  console.log('1. 새 설치')
  let d = fresh()
  let got = run(d)
  ok(got.length === 1 && isNew(got[0]), '새 안내문 하나')
  ok(/업무데스크 오르빗/.test(got[0].title + got[0].content) && !/다음 담당자에게 넘겨주기 위한 도구/.test(got[0].content), '업무를 넘기는 도구라는 옛 설명이 없음')
  ok(!/기준안|3\.9\.14/.test(got[0].content), '[기준안] 표시 · 3.9.14 주의 문장이 없음')

  console.log('\n2. 손대지 않은 옛 안내문 → 새 글')
  run(d, { set: { ...OLD_GUIDE } })
  const old = run(d, {})
  ok(old.length === 1 && isNew(old[0]), '다시 켜면 새 글로 바뀜')
  run(d, { set: { title: OLD_GUIDE.title, content: lf(OLD_GUIDE.content).replace(/\n/g, '\r\n') } })
  ok(isNew(run(d)[0]), '줄바꿈만 다른 것도 바뀜')
  ok(run(d).length === 1, '여러 번 켜도 하나')

  console.log('\n3. 고친 안내문 · 직접 쓴 공지는 그대로')
  const mine = { title: OLD_GUIDE.title, content: lf(OLD_GUIDE.content) + '\n\n4. 우리 부서는 금요일에 정리합니다.' }
  run(d, { set: mine })
  got = run(d)
  ok(lf(got[0].content) === mine.content && got[0].title === mine.title, '본문을 고친 것은 그대로')
  run(d, { set: { title: '[필독] 우리 부서 안내', content: OLD_GUIDE.content } })
  got = run(d)
  ok(got[0].title === '[필독] 우리 부서 안내' && lf(got[0].content) === lf(OLD_GUIDE.content), '제목을 고친 것은 그대로')

  for (const x of dirs) fs.rmSync(x, { recursive: true, force: true })
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
}
