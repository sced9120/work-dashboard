// 전임자 공문 저장(3.9.15~) — 중간에 실패해도 · 다시 눌러도 두 번 들어가지 않고, 나중에 켠 원문 보관이 첨부를 빠뜨리지 않는지
const { loadSrc } = require('./tsload.cjs')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

/** 지어낸 메인 — 넣은 것을 세고, boom 에 적힌 곳에서 실패한다 */
function world() {
  const w = { docs: [], tasks: [], links: [], kept: [], boom: {} }
  const hit = (k) => { if (w.boom[k]) { const late = w.boom[k] === 'late'; if (!late) { w.boom[k]--; throw new Error(k + ' 실패') } return true } return false }
  global.window = { api: {
    year: {
      pickFolder: async () => ({ folder: '공문', skipped: [], more: false, files: [
        { path: 'a', name: '(한빛고등학교-1 (본문)) 학교 축제 계획.hwp', dir: '공문' },
        { path: 'b', name: '(한빛고등학교-1 (첨부)) 배치도.hwp', dir: '공문' },
        { path: 'c', name: '(한빛고등학교-2 (본문)) 학생회 선거 계획.hwp', dir: '공문' }] }),
      seen: async () => ({ keys: w.tasks.flatMap((t) => t.import_keys ?? []), repeats: [], files: [] })
    },
    files: { extract: async (p) => (p === 'b' ? { text: '배치도 표' } : { text: `수신 내부결재\n제목 ${p === 'a' ? '학교 축제 계획' : '학생회 선거 계획'}\n시행 한빛고등학교-${p === 'a' ? 1 : 2} (2025. 5. 2.)` }) },
    docs: { addMany: async (l) => { hit('docs'); return l.map((d) => { const at = w.docs.findIndex((x) => x.filename === d.filename && x.content.length === d.content.length); return at >= 0 ? at + 1 : w.docs.push(d) }) } },
    tasks: { addMany: async (l) => { const late = hit('tasks'); const ids = l.map((t) => w.tasks.push(t)); if (late) { w.boom.tasks = 0; throw new Error('저장했지만 답을 못 받음') } return ids } },
    origin: { keep: async (h, f) => { hit('keep'); w.kept.push(...f); return w.bad ? ['원본이 너무 큽니다'] : [] } },
    work: { addDoc: async (t, d) => { hit('link'); w.links.push([t, d]) } }
  } }
  return w
}
const job = () => loadSrc('src/lib/yearJob.ts', { react: { useSyncExternalStore: () => null } })
const press = async (J) => { try { return await J.saveYear(2026) } catch (e) { return e.message } }

;(async () => {
  console.log('1. 업무를 넣은 뒤의 실패')
  for (const [k, name] of [['keep', '원본 보관'], ['link', '자료 잇기']]) {
    const w = world(); const J = job()
    await J.addFolder()
    w.boom[k] = 1
    const r = await press(J)
    if (J.getYearJob().phase === '확인') await press(J)
    ok(w.tasks.length === 2 && w.docs.length === 3, `${name} 실패 → 업무 ${w.tasks.length}개 · 문서 ${w.docs.length}건`)
    ok(r.ids?.length === 2 && r.missed > 0 && r.lost.length === 1 && J.getYearJob().phase === '고르기', `${name}: 넣었다고 알리고 못 한 것 ${r.missed}개`)
  }
  { const w = world(); const J = job(); await J.addFolder(); w.bad = true; const r = await press(J); ok(r.missed === 2 && r.lost.length === 1, `보관하지 못한 원본 ${r.missed}개를 셈`) }

  console.log('\n2. 업무를 넣기 전 · 넣는 중의 실패 → 다시 누르기')
  for (const k of ['docs', 'tasks']) {
    const w = world(); const J = job()
    await J.addFolder()
    w.boom[k] = 1
    const first = await press(J)
    const r = await press(J)
    ok(/실패/.test(first) && r.ids?.length === 2 && w.tasks.length === 2 && w.docs.length === 3, `${k}: 다시 눌러 업무 ${w.tasks.length}개 · 문서 ${w.docs.length}건`)
  }
  { const w = world(); const J = job(); await J.addFolder(); w.boom.tasks = 'late'; await press(J); await press(J); ok(w.tasks.length === 2, `들어갔는데 답을 못 받은 뒤 다시 눌러도 업무 ${w.tasks.length}개`) }

  console.log('\n3. 원문 보관을 끄고 읽은 뒤 켜고 넣기')
  { const w = world(); const J = job(); J.setYearKeep(false); await J.addFolder(); J.setYearKeep(true); const r = await press(J); ok(w.docs.some((d) => /배치도/.test(d.filename)) && r.docs === 3, `첨부까지 ${w.docs.length}건 보관`) }
  { const w = world(); const J = job(); J.setYearKeep(false); await J.addFolder(); await press(J); ok(!w.docs.length && !w.kept.length && w.tasks.length === 2, '끈 채로 넣으면 보관하지 않음') }

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})()
