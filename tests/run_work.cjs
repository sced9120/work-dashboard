// 업무 · 단계 · 묶음 (3.9.6~) — 3.9.5 자료 옮기기 · 다시 켜기 · 도중 실패 · 예전 판과 함께 쓰기 · 인수인계 · 되돌리기
// 자료 파일을 만들어 두고, 빌드된 앱을 자식 프로세스로 껐다 켜며 본다. 가짜 자료만 쓴다.
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawnSync } = require('child_process')
const initSqlJs = require('../node_modules/sql.js')

/* ---------- 자식: 앱을 켜서 시킨 IPC 를 차례로 부르고 답을 적는다 ---------- */
if (process.env.WD_WORK_JOB) {
  const { handlers, next, calls } = global.__it
  const job = JSON.parse(fs.readFileSync(process.env.WD_WORK_JOB, 'utf8'))
  ;(async () => {
    require(path.join(__dirname, '../out/main/index.js'))
    for (let i = 0; i < 100 && !handlers.has('backup:list'); i++) await new Promise((r) => setTimeout(r, 30))
    next.open.push(...(job.open ?? []))
    next.save.push(...(job.save ?? []))
    next.answer.push(...(job.answer ?? []))
    const out = []
    for (const [ch, ...args] of job.calls) {
      try {
        out.push(await handlers.get(ch)({}, ...args))
      } catch (e) {
        out.push({ thrown: String(e && e.message) })
      }
    }
    await new Promise((r) => setTimeout(r, 700)) // 저장 모으기(0.4초)
    fs.writeFileSync(process.env.WD_WORK_JOB, JSON.stringify({ out, asked: calls.asked }))
    process.exit(0)
  })().catch((e) => {
    console.error(e)
    process.exit(1)
  })
  return
}

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-work-'))
const folder = (n) => { const d = path.join(root, n); fs.mkdirSync(d, { recursive: true }); return d }
const dbFile = (dir) => path.join(dir, 'work-dashboard.db')
const run = (dir, calls, more = {}) => {
  const job = path.join(dir, 'job.json')
  fs.writeFileSync(job, JSON.stringify({ calls, ...more }))
  const r = spawnSync(process.execPath, ['-r', path.join(__dirname, 'hook.cjs'), __filename], { env: { ...process.env, WD_IT_DATA: dir, WD_WORK_JOB: job }, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`앱을 켜지 못함: ${r.stderr || r.stdout}`)
  const res = JSON.parse(fs.readFileSync(job, 'utf8'))
  run.asked = res.asked
  return res.out
}
const backups = (dir, kind) => (fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')) : []).filter((f) => f.startsWith(kind))

/** 3.9.5 가 만드는 표 그대로 */
const OLD = `
CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, task_date_display TEXT, task_date_raw TEXT, task_type TEXT, workflow TEXT, draft_full TEXT, key_points TEXT, filename TEXT, is_completed INTEGER DEFAULT 0, document_id INTEGER DEFAULT 0, school_year INTEGER DEFAULT 0);
CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, doc_type TEXT DEFAULT '문서', content TEXT NOT NULL, char_count INTEGER DEFAULT 0, added_at TEXT, content_hash TEXT DEFAULT '', doc_date TEXT DEFAULT '', school_year INTEGER DEFAULT 0);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`

const WF = JSON.stringify({ nodes: [{ id: 'a', x: 0, y: 0, w: 200, text: '손으로 그린 상자', kind: 'step' }], edges: [] })
const T = [
  // id, 제목, 시기, 절차, 요령, 완료, 문서, 학년도
  [1, '방과후학교 운영 계획 제출', '3월 1주', '1. 수요조사(3. 3.까지)\n2) 계획서 작성\n- 내부결재\n\n', '강사 연락 먼저', 1, 1, 2025],
  [2, '방과후학교 운영 위탁업체 선정', '3월 2주', '공고 → 접수 → 심사', '', 0, 0, 2025],
  [3, '방과후학교 강사 채용', '3월 3주', '', '', 0, 0, 2026],
  [4, '학교폭력대책심의위원회 개최', '4월 1주', '① 소집 ② 회의 ③ 회의록', '', 0, 0, 2026],
  [5, '학교폭력 예방교육 실시', '4월 2주', '---\n***\n', '', 0, 0, 2026],
  [6, '과학의 날 행사', '4월 3주', '한 줄로만 적은 절차', '', 0, 0, 2026],
  [7, '과학실 안전 점검', '', '3. 9. 학교운영위원회\n2026학년도 계획', '', 0, 0, 0],
  [8, null, null, null, null, 0, 0, 0],
  [9, '이상한 값', '5월 1주', 12345, 'ㅁ', 0, 999, 0],
  [10, 'constructor', '5월 1주', new Uint8Array([1, 2, 3]), '', 0, 0, 0],
  [11, '급식 만족도 조사', '6월', '1. 계획\n1. 계획\n2. 실시', '', 0, 0, 2026]
]
const SET = {
  topic_renames: JSON.stringify({ 학교폭력: '학폭 업무' }),
  topic_pins: JSON.stringify({ 6: '과학 행사', 999: '지워진 업무' }),
  'wf:방과후학교 운영': WF,
  'flow:학폭 업무': '글 흐름도 내용',
  'wf:없어진 주제': WF,
  'dochide:과학 행사': '[1]',
  duty_roster: '방과후학교'
}

let SQL
const read = (file, sql) => {
  const d = new SQL.Database(fs.readFileSync(file))
  try {
    const st = d.prepare(sql)
    const rows = []
    while (st.step()) rows.push(st.getAsObject())
    st.free()
    return rows
  } finally { d.close() }
}
const write = (file, fn) => {
  const d = new SQL.Database(fs.readFileSync(file))
  fn(d)
  fs.writeFileSync(file, Buffer.from(d.export()))
  d.close()
}
const makeOld = (dir, extra) => {
  const d = new SQL.Database()
  d.exec(OLD)
  for (const [id, title, when, flow, points, done, doc, year] of T) {
    d.run('INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [id, title, when, '', '', flow, '본문', points, '공문.hwp', done, doc, year])
  }
  d.run("INSERT INTO documents (id, name, content) VALUES (1, '계획 제출 공문', '방과후학교 운영 계획을 제출해 주시기 바랍니다.')")
  for (const [k, v] of Object.entries(SET)) d.run('INSERT INTO settings VALUES (?,?)', [k, v])
  extra?.(d)
  fs.writeFileSync(dbFile(dir), Buffer.from(d.export()))
  d.close()
}
const steps = (file, id) => read(file, `SELECT * FROM task_steps WHERE task_id=${id} ORDER BY sort`)
const setting = (file, k) => read(file, `SELECT value FROM settings WHERE key='${k}'`)[0]?.value
const core = (file) => JSON.stringify(read(file, 'SELECT id, title, task_date_display, workflow, draft_full, key_points, filename, is_completed, document_id FROM tasks ORDER BY id').map((r) => ({ ...r, workflow: typeof r.workflow === 'object' && r.workflow ? [...r.workflow] : r.workflow })))
/** 켤 때마다 저절로 바뀌는 것(차례 · 시각)을 뺀 전체 모습 */
const whole = (file) => JSON.stringify([core(file), ...['task_steps', 'task_meta', 'task_files', 'settings'].map((t) => read(file, `SELECT * FROM ${t} ORDER BY 1`))])

;(async () => {
  SQL = await initSqlJs()

  console.log('1. 3.9.5 자료를 처음 열기')
  const a = folder('a')
  makeOld(a)
  const raw = fs.readFileSync(dbFile(a))
  const before = core(dbFile(a))
  let [bundles] = run(a, [['bundles:load']])
  const f = dbFile(a)
  const saved = backups(a, '단계전환전_')
  ok(saved.length === 1 && fs.readFileSync(path.join(a, 'backups', saved[0])).equals(raw), '옮기기 전 파일을 글자 하나 안 바꾸고 백업')
  ok(core(f) === before, '업무 표의 칸(제목 · 절차 · 본문 · 요령 · 완료)은 하나도 안 바뀜')
  ok(steps(f, 1).map((s) => s.title).join('|') === '수요조사(3. 3.까지)|계획서 작성|내부결재', '줄마다 단계 하나')
  ok(steps(f, 2).map((s) => s.title).join('|') === '공고|접수|심사' && steps(f, 4).map((s) => s.title).join('|') === '소집|회의|회의록', '한 줄에 이어 적은 절차(화살표 · 동그라미 숫자)도 나눔')
  ok(!steps(f, 3).length && !steps(f, 5).length && !steps(f, 8).length && !steps(f, 10).length, '빈 절차 · 줄긋기만 · 이진값은 단계 없음')
  ok(steps(f, 6).length === 1 && steps(f, 7).map((s) => s.title).join('|') === '3. 9. 학교운영위원회|2026학년도 계획' && steps(f, 9)[0].title === '12345' && steps(f, 11).length === 3, '한 줄 · 날짜로 시작하는 줄 · 숫자 값 · 같은 줄 둘')
  ok(read(f, "SELECT COUNT(*) n FROM task_steps WHERE due_date<>'' OR done<>0")[0].n === 0, '날짜 · 완료를 멋대로 넣지 않음')
  ok(read(f, 'SELECT orig FROM task_meta WHERE task_id=1')[0].orig === T[0][3], '처음 절차 글을 그대로 따로 보관')
  const pins = JSON.parse(setting(f, 'topic_pins'))
  ok(T.every(([id]) => pins[id]) && !pins[999], '모든 업무에 묶음이 정해지고, 없는 업무의 자리는 치움')
  ok(pins[1] === '방과후학교 운영' && pins[2] === '방과후학교 운영' && pins[6] === '과학 행사' && pins[4] === '학교폭력대책심의위원회' && pins[5] === '학폭 업무', '그림이 붙은 이름 · 손으로 넣은 것 · 바꾼 이름 그대로')
  ok(setting(f, 'wf:방과후학교 운영') === WF && setting(f, 'flow:학폭 업무') === '글 흐름도 내용' && setting(f, 'wf:없어진 주제') === WF && setting(f, 'dochide:과학 행사') === '[1]', '그림 · 글 흐름도 · 숨긴 공문 그대로')
  ok(bundles.orphans.length === 1 && bundles.orphans[0].name === '없어진 주제', '떨어진 그림은 붙일 수 있게 남아 있음')

  console.log('\n2. 여러 번 켜기')
  const once = whole(f)
  run(a, [['bundles:load'], ['steps:list', 1], ['steps:counts']])
  run(a, [['bundles:load']])
  ok(whole(f) === once && backups(a, '단계전환전_').length === 1, '다시 켜도 똑같고 백업도 늘지 않음')

  console.log('\n3. 묶음 이름은 저절로 바뀌지 않는다')
  let r = run(a, [
    ['tasks:addMany', [{ title: '방과후학교 수강료 정산', workflow: '1. 정산' }, { title: '방과후학교 만족도 조사', workflow: '' }, { title: '도서관 장서 점검', workflow: '' }]],
    ['bundles:load'],
    ['bundles:rename', '학폭 업무', '학교폭력 업무'],
    ['tasks:add', { title: '학교폭력 실태조사' }],
    ['bundles:load'],
    ['bundles:attach', '없어진 주제', '방과후학교 운영'],
    ['bundles:load']
  ])
  ok([1, 2].every((i) => r[1].pins[i] === '방과후학교 운영') && r[1].pins[r[0][2]] && r[1].pins[r[0][2]] !== '방과후학교 운영', '비슷한 업무가 늘어도 이름 그대로 · 다른 일은 다른 묶음')
  ok(r[4].pins[5] === '학교폭력 업무' && setting(f, 'flow:학교폭력 업무') === '글 흐름도 내용' && r[4].pins[r[3]] === '학교폭력 업무', '이름을 바꾸면 흐름도가 함께 가고, 새 업무도 바꾼 이름으로')
  ok(!r[6].orphans.length && JSON.parse(setting(f, 'wf:방과후학교 운영')).nodes.length === 2, '떨어진 그림을 붙이면 있던 그림에 이어 붙임')

  console.log('\n4. 단계 고치기 — 예전 판이 읽는 절차 글도 함께')
  const [s0] = run(a, [['steps:list', 1]])
  r = run(a, [
    ['steps:update', s0[0].id, { due_date: '2026-03-03', form_note: '[붙임 1] 조사지' }],
    ['steps:update', s0[1].id, { done: 1 }],
    ['steps:add', 1, [{ title: '  교육청 \n 제출 ' }, { title: '   ' }], 1],
    ['steps:reorder', 1, [s0[2].id, s0[0].id]],
    ['steps:update', s0[0].id, { title: '   ' }],
    ['steps:update', s0[0].id, { due_date: '2026-02-31' }],
    ['steps:counts'],
    ['steps:add', 9999, [{ title: '없는 업무' }]]
  ])
  ok(r[2].map((s) => s.title).join('|') === '수요조사(3. 3.까지)|교육청 제출|계획서 작성|내부결재', '끼워 넣기 · 빈 줄은 안 넣음')
  ok(r[3].map((s) => s.title).join('|') === '내부결재|수요조사(3. 3.까지)|교육청 제출|계획서 작성', '차례 바꾸기')
  ok(r[5][1].title === '수요조사(3. 3.까지)' && r[5][1].due_date === '2026-03-03', '빈 이름 · 없는 날짜로는 안 바뀜')
  ok(read(f, 'SELECT workflow w FROM tasks WHERE id=1')[0].w === '1. 내부결재\n2. 수요조사(3. 3.까지)\n3. 교육청 제출\n4. 계획서 작성', '절차 글이 단계대로 새로 써짐')
  const c = r[6].find((x) => x.task_id === 1)
  ok(c.total === 4 && c.done === 1 && c.next_due === '2026-03-03', '완료 수 · 가장 이른 날짜')
  ok(!r[7].length && !read(f, 'SELECT 1 x FROM task_steps WHERE task_id=9999').length, '없는 업무에는 넣지 않음')

  console.log('\n5. 예전 판(3.9.5)이 고친 뒤 다시 열기')
  write(f, (d) => {
    d.run("UPDATE tasks SET workflow='1. 내부결재\n2. 수요조사(3. 5.까지)\n3. 새로 적은 일\n4. 계획서 작성' WHERE id=1")
    d.run("INSERT INTO tasks (id, title, workflow, is_completed) VALUES (100, '방과후학교 개강 안내', '1. 문자 보내기', 0)")
    d.run('DELETE FROM tasks WHERE id=11')
  })
  r = run(a, [['steps:list', 1], ['work:meta', 1], ['bundles:load'], ['steps:list', 100]])
  ok(r[0].map((s) => s.title).join('|') === '내부결재|수요조사(3. 5.까지)|새로 적은 일|계획서 작성', '예전 판에서 고친 절차가 단계로 들어옴')
  ok(r[0][1].due_date === '2026-03-03' && r[0][1].form_note === '[붙임 1] 조사지' && r[0][3].done === 1, '날짜 · 서식 · 완료 표시는 그대로')
  ok(r[1].changed && r[3].length === 1 && r[2].pins[100] === '방과후학교', '바뀐 것을 알리고, 예전 판에서 넣은 업무에도 단계 · 묶음')
  ok(!steps(f, 11).length && !read(f, 'SELECT 1 x FROM task_meta WHERE task_id=11').length, '예전 판에서 지운 업무의 단계는 치움')
  r = run(a, [['work:undo', 1, false], ['work:meta', 1]])
  ok(r[0].map((s) => s.title).join('|') === '내부결재|수요조사(3. 3.까지)|교육청 제출|계획서 작성' && !r[1].changed, '바뀌기 전 단계로 되돌릴 수 있음')

  console.log('\n6. 옮기다가 실패하면')
  const b = folder('b')
  makeOld(b, (d) => d.run("CREATE TRIGGER boom BEFORE INSERT ON settings WHEN NEW.key='work_schema' BEGIN SELECT RAISE(ABORT, '시험 실패'); END"))
  const rawB = core(dbFile(b))
  r = run(b, [['work:problem'], ['tasks:list'], ['steps:list', 1], ['bundles:load']])
  ok(/시험 실패/.test(r[0]) && r[1].length === T.length && r[2].length === 3 && r[3].pins[1], '프로그램은 열리고 업무 · 단계를 볼 수 있음')
  ok(core(dbFile(b)) === rawB && setting(dbFile(b), 'work_schema') === undefined, '업무 자료는 그대로')
  run(b, [['work:problem']])
  for (let i = 0; i < 6; i++) run(b, [['setting:set', 'x', String(i)]])
  const many = backups(b, '단계전환전_')
  ok(many.length <= 5 && JSON.stringify(read(path.join(b, 'backups', many[0]), "SELECT value FROM settings WHERE key='topic_pins'")) === JSON.stringify([{ value: SET.topic_pins }]), `자꾸 실패해도 백업은 다섯까지, 맨 처음 것은 남음 (${many.length})`)
  write(dbFile(b), (d) => d.run('DROP TRIGGER boom'))
  r = run(b, [['work:problem'], ['steps:list', 1]])
  ok(r[0] === '' && r[1].length === 3 && setting(dbFile(b), 'work_schema') === '1' && core(dbFile(b)) === rawB, '까닭이 사라지면 다음에 켤 때 마저 옮김')
  const b2 = folder('b2')
  makeOld(b2)
  fs.writeFileSync(path.join(b2, 'backups'), '') // 백업 폴더를 못 만드는 PC
  const rawB2 = fs.readFileSync(dbFile(b2))
  const blocked = spawnSync(process.execPath, ['-r', path.join(__dirname, 'hook.cjs'), '-e', `require(${JSON.stringify(path.join(__dirname, '../out/main/index.js'))}); setTimeout(() => process.exit(0), 1500)`], { env: { ...process.env, WD_IT_DATA: b2 }, encoding: 'utf8' })
  ok(blocked.status !== null && core(dbFile(b2)) === JSON.stringify(JSON.parse(core(dbFile(b2)))) && setting(dbFile(b2), 'work_schema') === undefined && rawB2.length > 0, '백업을 못 만들면 옮기지 않음')

  console.log('\n7. 인수인계 — 내보내기 → 불러오기')
  const out = path.join(root, '인수인계.db')
  const made = path.join(root, '붙인 파일.hwpx')
  fs.writeFileSync(made, 'x')
  const [st] = run(a, [['steps:list', 1]])
  r = run(a, [
    ['work:addDoc', 1, 1, '계획 제출 공문'], ['work:pickFile', 1], ['setting:set', 'wft:1', WF], ['tasks:update', 1, { key_points: '내 요령' }],
    ['data:export']
  ], { open: [[made]], save: [out] })
  ok(r[1].length === 2 && r[1][1].path === made && r[4].ok, '공문 · 파일을 붙이고 내보냄')
  ok(read(out, 'SELECT path FROM task_files').every((x) => x.path === '') && read(out, 'SELECT name FROM task_files').length === 2 && read(f, "SELECT 1 x FROM task_files WHERE path<>''").length === 1, '내보낸 파일에는 내 PC 의 파일 자리가 없음(이름만) · 내 것은 그대로')
  const n = folder('n')
  r = run(n, [['data:import'], ['tasks:list'], ['steps:list', 1], ['work:meta', 1], ['bundles:load'], ['setting:get', 'wft:1', ''], ['steps:counts'], ['work:files', 1]], { open: [[out]], answer: [0] })
  ok(r[0].ok && r[1].every((t) => t.is_completed === 0) && r[3].was_done === 1, '이어받기 — 완료를 풀고, 전임자가 마친 일은 따로 기억')
  ok(r[2].length === st.length && r[2].every((s) => !s.done && !s.due_date) && r[2].some((s) => s.ref_date === '2026-03-03' && s.form_note === '[붙임 1] 조사지'), '단계 체크를 풀고, 날짜는 참고로만')
  ok(r[4].pins[1] === '방과후학교 운영' && r[5] === WF && r[6].every((x) => !x.next_due) && r[7].length === 2 && r[1].find((t) => t.id === 1).key_points === '내 요령', '묶음 · 흐름도 · 자료 이름 · 요령도 넘어감')
  ok(/이어받기/.test(run.asked.at(-1).buttons[0]) && setting(dbFile(n), 'handover_file') === undefined, '고르는 창 · 표시는 지움')
  const m = folder('m')
  r = run(m, [['data:import'], ['tasks:list'], ['steps:list', 1]], { open: [[out]], answer: [1] })
  ok(r[1].find((t) => t.id === 1).is_completed === 1 && r[2].some((s) => s.done) && r[2].some((s) => s.due_date === '2026-03-03'), '내가 쓰던 자료 그대로 — 완료 · 날짜 유지')
  r = run(m, [['data:import']], { open: [[out]], answer: [2] })
  ok(!r[0].ok, '취소')

  console.log('\n8. 예전 판의 인수인계 파일 · 예전 판에서 불러온 새 파일')
  const old = path.join(root, '옛인수인계.db')
  fs.copyFileSync(path.join(a, 'backups', saved[0]), old)
  r = run(n, [['data:import'], ['steps:list', 1], ['bundles:load']], { open: [[old]], answer: [0] })
  ok(r[0].ok && r[1].length === 3 && r[2].pins[1] === '방과후학교 운영', '3.9.5 가 내보낸 파일도 단계로 옮겨 받음')
  const o = folder('o')
  fs.copyFileSync(out, dbFile(o)) // 3.9.5 가 새 판의 파일을 불러오면 표시가 남은 채 쓰인다
  write(dbFile(o), (d) => d.run('UPDATE tasks SET is_completed=1 WHERE id=2'))
  r = run(o, [['steps:list', 1], ['tasks:list']])
  ok(r[0].every((s) => !s.done && !s.due_date) && r[1].find((t) => t.id === 2).is_completed === 1, '전임자의 단계 체크만 풀고, 그새 내가 한 완료는 둠')

  console.log('\n9. 백업 · 되돌리기 · 지우기')
  r = run(a, [['backup:list'], ['backup:restore', saved[0]], ['steps:list', 1], ['bundles:load']])
  ok(r[0].some((x) => x.kind === '단계로 바꾸기 전') && r[1].ok && r[2].length === 3 && core(f) === before, '옮기기 전 백업으로 되돌리면 그때 자료가 다시 단계로')
  r = run(a, [['steps:list', 2], ['work:addDoc', 2, 1, '공문'], ['setting:set', 'wft:2', WF], ['tasks:delete', 2], ['docs:delete', 1], ['bundles:load'], ['steps:counts']])
  ok(!steps(f, 2).length && !read(f, 'SELECT 1 x FROM task_files WHERE task_id=2').length && setting(f, 'wft:2') === undefined && r[5].pins[2] === undefined, '업무를 지우면 단계 · 자료 · 그림 · 묶음 자리도')
  r = run(a, [['bundles:remove', '방과후학교 운영'], ['tasks:list'], ['setting:get', 'wf:방과후학교 운영', '']])
  ok(r[0] === 1 && !r[1].some((t) => t.id === 1) && r[2] === '', '묶음 지우기')

  console.log('\n10. 업무 고치기 · 지난 업무로 올해 업무')
  r = run(a, [
    ['tasks:update', 4, { workflow: '소집 안내\n회의\n회의록', title: '학교폭력대책심의위원회 개최 (2025학년도)', 'title=1; --': 'x' }],
    ['steps:list', 4],
    ['work:meta', 4]
  ])
  ok(r[1].map((s) => s.title).join('|') === '소집 안내|회의|회의록' && !r[2].changed, '절차 글을 고치면 단계도 따라감 · 모르는 칸은 무시')
  const four = r[1]
  r = run(a, [['steps:update', four[1].id, { due_date: '2025-04-03', done: 1 }], ['tasks:copy', 4, 2026]])
  const copy = r[1]
  r = run(a, [['steps:list', copy], ['tasks:list'], ['bundles:load'], ['steps:list', 4]])
  const nt = r[1].find((t) => t.id === copy)
  ok(nt.title === '학교폭력대책심의위원회 개최 (2026학년도)' && nt.school_year === 2026 && nt.is_completed === 0 && r[2].pins[copy] === r[2].pins[4], '제목의 학년도를 옮기고 같은 묶음에')
  ok(r[0].length === 3 && r[0].every((s) => !s.done && !s.due_date) && r[0][1].ref_date === '2025-04-03' && r[3][1].done === 1, '단계만 이어받고 지난 업무는 그대로')

  console.log('\n11. 새로 설치')
  const e = folder('e')
  r = run(e, [['tasks:add', { title: '새 업무', steps: [{ title: '하나', due_date: '2026-05-01', source: '5월 1일까지 제출' }, { title: '둘' }], bundle: '내 묶음' }], ['bundles:load'], ['work:problem']])
  const id = r[0]
  ok(r[1].pins[id] === '내 묶음' && steps(dbFile(e), id)[0].source === '5월 1일까지 제출' && r[2] === '' && !backups(e, '단계전환전_').length, '단계 · 묶음을 함께 넣기 · 새 자료에는 백업 없음')

  r = run(e, [
    ['tasks:add', { title: '과학실 안전 점검' }], ['bundles:load']
  ])
  const home = r[1].pins[r[0]]
  r = run(e, [['bundles:rename', home, '실험실'], ['tasks:add', { title: '과학실 약품 정리' }], ['bundles:load']])
  ok(r[2].pins[r[1]] === '실험실', '이름을 아주 다르게 바꾼 묶음에도 비슷한 업무가 들어감')

  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  fs.rmSync(root, { recursive: true, force: true })
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
