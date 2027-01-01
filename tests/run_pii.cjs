// 이름 보조 탐지(3.9.15~) — 일꾼 스레드에서 · 인터넷 없이 · 안 되면 1단계로. 지어낸 학교 글 40개로 1단계만 / 1+2단계를 견준다.
// 한 번은 모델을 두고, 한 번은 모델 없이(WD_PII_DIR 를 빈 곳으로) 돌려 본다.
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')
const { handlers, USER_DATA } = global.__it
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const C = require('./fixtures/pii_corpus.cjs')

/** 글 하나씩 보내기 전 확인으로 가려 보고 놓침 · 헛짚음을 센다 */
async function measure() {
  const out = {}
  for (const set of ['dev', 'held']) {
    const miss = []
    const extra = []
    let n = 0
    let partial = 0
    for (const d of C[set]) {
      let p = await call('privacy:peek', [d.text])
      for (let i = 0; p.partial && i < 10; i++) { partial++; p = await call('privacy:peek', [d.text]) }
      for (const g of d.gold) { n++; if (p.text.includes(g.value)) miss.push(g.value) }
      for (const x of p.items) if (!d.gold.some((g) => g.value.includes(x.real) || x.real.includes(g.value))) extra.push(x.real)
    }
    out[set] = { n, miss, extra, partial }
  }
  return out
}

async function child() {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 200 && !handlers.has('privacy:peek'); i++) await new Promise((r) => setTimeout(r, 50))
  const r = {}
  let t = Date.now()
  await call('privacy:peek', ['오늘 상담에서 당현서 학생과 이야기했다.'])
  r.first = Date.now() - t
  // 1만 자 — 받는 동안 본 스레드가 멈추지 않는지 20ms 마다 똑딱인다
  const long = C.held.map((d) => d.text).join('\n\n').repeat(5).replace(/2026/g, (_m, i) => String(2026 + (i % 7))).slice(0, 10000)
  let last = Date.now()
  let gap = 0
  const tick = setInterval(() => { gap = Math.max(gap, Date.now() - last); last = Date.now() }, 20)
  t = last = Date.now()
  let p = await call('privacy:peek', [long])
  r.longFirst = Date.now() - t
  r.longPartial = p.partial
  for (let i = 0; p.partial && i < 20; i++) p = await call('privacy:peek', [long])
  r.longAll = Date.now() - t
  clearInterval(tick)
  r.gap = gap
  r.chars = long.length
  t = Date.now()
  await call('privacy:peek', [long])
  r.again = Date.now() - t
  r.score = await measure()
  fs.writeFileSync(process.env.PII_OUT, JSON.stringify(r))
  process.exit(0)
}

function run(name, env) {
  const out = path.join(USER_DATA, `${name}.json`)
  const net = path.join(USER_DATA, `${name}.net`)
  fs.writeFileSync(net, '')
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['-r', path.join(__dirname, 'fixtures/netguard.cjs'), '-r', path.join(__dirname, 'hook.cjs'), __filename], { env: { ...process.env, PII_CHILD: '1', PII_OUT: out, NETGUARD_LOG: net, WD_IT_DATA: fs.mkdtempSync(path.join(USER_DATA, 'd-')), ...env }, stdio: ['ignore', 'ignore', 'inherit'] })
    p.on('exit', () => resolve({ r: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null, net: fs.readFileSync(net, 'utf8').split('\n').filter(Boolean) }))
  })
}

async function main() {
  let fails = 0
  const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
  const [on, off] = await Promise.all([run('on', {}), run('off', { WD_PII_DIR: path.join(USER_DATA, '없는곳') })])
  if (!on.r || !off.r) { console.log('  ✗ 시험이 끝나지 못함'); process.exit(1) }
  console.log('1. 인터넷 없이 · 창을 멈추지 않고')
  ok(on.net.includes('guard worker'), '일꾼 스레드에서 돌았음')
  ok(on.net.every((l) => l.startsWith('guard ')), `모델을 읽고 글을 살피는 동안 밖으로 나가려는 시도 0건 ${on.net.filter((l) => !l.startsWith('guard ')).slice(0, 3)}`)
  ok(on.r.gap < Math.max(1500, on.r.longAll / 3), `1만 자를 살피는 동안 본 스레드가 가장 오래 멈춘 시간 ${on.r.gap}ms`)
  ok(on.r.longFirst < 9000, `보내기 전에 기다리는 시간은 6초 안팎까지만: ${on.r.longFirst}ms${on.r.longPartial ? ' (나머지는 명단 · 규칙으로 가리고 알림)' : ''}`)
  console.log(`  · 첫 실행(모델 읽기 포함) ${on.r.first}ms · ${on.r.chars}자 모두 ${on.r.longAll}ms · 같은 글 다시 ${on.r.again}ms`)

  console.log('\n2. 모델을 못 읽으면 1단계로')
  ok(!off.net.includes('guard worker') && off.r.longFirst < 3000 && !off.r.longPartial, `기다리지 않고 명단 · 규칙으로: ${off.r.longFirst}ms`)

  console.log('\n3. 놓침 · 헛짚음 (지어낸 글 40개)')
  for (const set of ['dev', 'held']) {
    const [a, b] = [off.r.score[set], on.r.score[set]]
    console.log(`  · ${set}: 1단계만 놓침 ${a.miss.length}/${a.n} 헛짚음 ${a.extra.length} → 1+2단계 놓침 ${b.miss.length}/${b.n} 헛짚음 ${b.extra.length}`)
    console.log(`    놓침: ${b.miss.join(', ') || '없음'} / 헛짚음: ${b.extra.join(', ') || '없음'}`)
    ok(b.miss.length < a.miss.length && b.extra.length <= a.extra.length + 3, `${set}: 2단계를 더하면 덜 놓침`)
  }
  if (fails) { console.log(`\n실패 ${fails}`); process.exit(1) }
  console.log('\n모두 통과')
  process.exit(0)
}
;(process.env.PII_CHILD ? child() : main()).catch((e) => { console.error(e); process.exit(1) })
