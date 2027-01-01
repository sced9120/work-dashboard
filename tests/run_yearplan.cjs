// 전임자 공문 폴더 · 목록 엑셀 → 한 해 흐름 (3.9.15~) — 빌드된 앱의 IPC 로. 지어낸 공문만 쓴다.
const path = require('path')
const fs = require('fs')
const os = require('os')
const ExcelJS = require('exceljs')
const { loadShared } = require('./tsload.cjs')
const Y = loadShared('yearplan')
const R = loadShared('repeat')
const { handlers, calls, next } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
const p2 = (n) => String(n).padStart(2, '0')
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }

let asked = 0
global.fetch = async (u) => { asked++; throw new Error('막음 ' + u) }

const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wd-year-')), '전임자 공문')
const put = (dir, name, text) => { fs.mkdirSync(path.join(root, dir), { recursive: true }); fs.writeFileSync(path.join(root, dir, name), text) }
const notice = (no, title, ymd, dir = '2025학년도') => put(dir, `(한빛고등학교-${no} (본문)) ${title}.txt`, `수신 내부결재\n제목 ${title}\n1. 위와 같이 처리하고자 합니다.  끝.\n${ymd ? `시행 한빛고등학교-${no} (${ymd.split('-').map(Number).join('. ')}.)` : ''}`)
const PAY = [['3', '2025-03-31'], ['4', '2025-04-30'], ['5', '2025-05-30'], ['6', '2025-06-30'], ['7', '2025-07-31'], ['8', '2025-08-29'], ['9', '2025-09-30'], ['10', '2025-10-31'], ['11', '2025-11-28'], ['12', '2025-12-31']]
PAY.forEach(([m, d], i) => notice(100 + i, `${m}월분 배움터지킴이 봉사비 지급`, d, `2025학년도/${m}월`))
put('2025학년도/3월', '(한빛고등학교-100 (첨부)) 근무 상황부.txt', '근무 상황부 표입니다. 시간과 횟수를 적습니다.')
notice(100, '학생 생활 규정 개정', '2024-05-13', '2024학년도')
notice(41, '학교 축제 운영 계획', '2025-10-02')
notice(42, '날짜 없는 안내', '')
put('2025학년도', '온나라 문서.ozd', 'x')
put('2025학년도', '빈 글.txt', ' ')

async function importAll(year, today) {
  next.open.push([root])
  const got = await call('year:pickFolder')
  const files = []
  const failed = [...got.skipped.map((s) => s.name)]
  for (const f of got.files) {
    const d = await call('files:extract', f.path)
    if (d.error) failed.push(f.name)
    files.push({ ...f, text: d.error ? '' : d.text })
  }
  const { fresh, old } = Y.splitSeen(Y.noticesOf(files).notices, await call('year:seen'))
  return { plan: Y.makePlan(fresh), old, failed, files }
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('year:seen'); i++) await new Promise((r) => setTimeout(r, 50))
  const was = await call('tasks:add', { title: '원래 있던 업무', task_date_display: '4월 1주', task_date_raw: '', task_type: '직접 등록', workflow: '1. 가\n2. 나', draft_full: '', key_points: '', filename: '', is_completed: 0, document_id: 0, school_year: 2026 })
  const before = JSON.stringify((await call('tasks:list')).find((t) => t.id === was))

  console.log('1. 폴더 통째로 — 하위 폴더 · 못 읽은 파일')
  const a = await importAll()
  ok(a.files.length === 15, `하위 폴더까지 ${a.files.length}개`)
  ok(a.failed.includes('온나라 문서.ozd') && a.failed.includes('빈 글.txt'), `못 읽은 파일을 알림: ${a.failed.join(', ')}`)
  ok(a.plan.repeats.length === 1 && a.plan.repeats[0].repeat.months.length === 10, '달마다 되풀이되는 것은 하나로')
  ok(a.plan.repeats[0].notices[0].files.length === 2, '첨부가 본문에 붙음')
  ok(a.plan.ones.map((o) => `${o.month}${o.title}`).join() === '5학생 생활 규정 개정,10학교 축제 운영 계획', `달마다: ${a.plan.ones.map((o) => `${o.month}월 ${o.title}`).join(' · ')}`)
  ok(a.plan.unknown.some((o) => o.title === '날짜 없는 안내') && a.plan.unknown.every((o) => !o.month), '날짜를 모르면 지어내지 않고 따로')

  console.log('\n2. 넣기 — 올해 기한 · 알림')
  // 이번 달이 들어가고 기한이 사흘 안에 오도록 날을 맞춘다
  const near = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(day).find((d) => R.beforeOff(d) === d)
  const sy = loadShared('types').schoolYearOf(near)
  const m = Number(near.slice(5, 7))
  a.plan.repeats[0].repeat = { ...a.plan.repeats[0].repeat, months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2], day: Number(near.slice(8)) }
  const made = Y.planTasks(a.plan, sy)
  const ids = await call('tasks:addMany', made.map((x) => x.task))
  const list = await call('tasks:list')
  const rep = list.find((t) => t.id === ids[0])
  ok(rep.repeat && rep.repeat.months.length === 12 && /^3월~/.test(rep.task_date_display), `되풀이 업무 — ${rep.task_date_display}`)
  const steps = await call('steps:list', rep.id)
  ok(steps.length > 0 && steps.every((s) => s.due_date >= day(0)), `남은 달 ${steps.length}개만 기한이 있음`)
  ok(steps.every((s) => { const d = new Date(`${s.due_date}T00:00:00Z`).getUTCDay(); return d !== 0 && d !== 6 }), '기한은 모두 평일')
  ok(JSON.stringify((await call('tasks:list')).find((t) => t.id === was)) === before, '원래 있던 업무는 그대로')
  const s = await call('local:load')
  await call('local:save', { ...s, notify_deadlines: true, notify_days: 14 })
  ok(steps[0]?.due_date === near && calls.notes.some((n) => `${n.title}${n.body}`.includes(`${m}월분 배움터지킴이 봉사비 지급`)), `이번 것만 알림: ${calls.notes[0]?.title} · ${near}`)

  console.log('\n3. 한 달을 마쳐도 다음 달은 남는다')
  if (steps.length > 1) {
    const left = await call('steps:update', steps[0].id, { done: 1 })
    ok(left.filter((x) => !x.done).length === steps.length - 1, `남은 달 ${steps.length - 1}개`)
    const t = (await call('tasks:list')).find((x) => x.id === rep.id)
    ok(t.is_completed === 0 && t.repeat.doneMonths.length === 1, `마친 달 ${t.repeat.doneMonths}월 · 업무는 그대로 하는 중`)
  } else ok(steps.length === 1, '학년도 끝이라 남은 달이 하나뿐')
  await call('work:repeatSteps', rep.id, ['기록 확인', '', '품의'])
  ok((await call('tasks:list')).find((x) => x.id === rep.id).repeat.steps.join() === '기록 확인,품의' && (await call('steps:list', rep.id)).length === steps.length, '차례를 고쳐도 달마다의 기한은 그대로')

  console.log('\n4. 같은 폴더를 다시 넣어도')
  const b = await importAll()
  ok(!b.plan.repeats.length && !b.plan.ones.length && b.plan.unknown.length === a.plan.unknown.length, `이미 넣은 ${b.old.length}건은 건너뛰고 안 넣은 ${b.plan.unknown.length}건만 다시 물음`)
  const one = ids[1 + made.slice(1).findIndex((x) => /축제/.test(x.task.title))]
  await call('tasks:delete', one)
  const c = await importAll()
  ok(c.plan.ones.length === 1 && /축제/.test(c.plan.ones[0].title), '지운 업무는 다시 넣을 수 있음')

  console.log('\n5. 다음 학년도로 — 날짜를 다시 만든다')
  const copy = await call('tasks:copy', rep.id, sy + 1)
  const cs = await call('steps:list', copy)
  ok(cs.length === rep.repeat.months.length && cs[0].due_date.startsWith(`${sy + 1}-03`) && cs.every((x) => !x.done), `${sy + 1}학년도 ${cs.length}달 · 첫 기한 ${cs[0].due_date}`)
  ok(cs[0].title === '3월분 배움터지킴이 봉사비 지급', `이름을 고치지 않으면 그대로: ${cs[0].title}`)
  await call('tasks:delete', copy)
  const now = (await call('tasks:list')).find((x) => x.id === rep.id)
  await call('tasks:update', rep.id, { title: '지킴이 활동비 지급' })
  const named = await call('tasks:copy', rep.id, sy + 1)
  const ns = await call('steps:list', named)
  ok(ns.length === cs.length && ns.every((x) => /월분 지킴이 활동비 지급$/.test(x.title)), `고친 이름으로 복사하면 달마다의 이름도: ${ns[0].title}`)
  await call('tasks:delete', named)
  await call('tasks:update', rep.id, { title: now.title })
  ok((await call('year:seen')).repeats.length === 1, '업무를 지우면 되풀이 정보도 지움')

  console.log('\n6. 공문 목록 엑셀 — xlsx · 웹 문서로 된 xls · csv')
  const head = ['번호', '문서번호', '제목', '등록일자']
  const rows = [['1', '한빛고등학교-7', '3월 급식비 정산', '2025-03-28'], ['2', '한빛고등학교-8', '4월 급식비 정산', '2025-04-29'], ['3', '한빛고등학교-9', '5월 급식비 정산', '2025-05-29']]
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('대장')
  ws.addRow(['문서등록대장'])
  ws.addRow(head)
  rows.forEach((r) => ws.addRow([...r.slice(0, 3), new Date(`${r[3]}T00:00:00Z`)]))
  const at = (n) => path.join(path.dirname(root), n)
  await wb.xlsx.writeFile(at('목록.xlsx'))
  fs.writeFileSync(at('목록.xls'), `<html><meta charset="utf-8"><table>${[head, ...rows].map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></html>`)
  fs.writeFileSync(at('목록.csv'), [head, ...rows].map((r) => r.map((x) => `"${x}"`).join(',')).join('\r\n'))
  fs.writeFileSync(at('탭섞임.csv'), [head, ...rows].map((r, i) => r.map((x, j) => `"${i === 2 && j === 2 ? x.replace(' ', '\t') : x}"`).join(',')).join('\r\n'))
  fs.writeFileSync(at('탭.csv'), [head, ...rows].map((r) => r.join('\t')).join('\r\n'))
  for (const n of ['목록.xlsx', '목록.xls', '목록.csv', '탭섞임.csv', '탭.csv']) {
    next.open.push([at(n)])
    const got = await call('year:pickList')
    const read = Y.readList(got.sheets, got.name)
    const p = Y.makePlan(read.notices)
    ok(!got.error && read.notices.length === 3 && p.repeats.length === 1 && R.repeatName(p.repeats[0].repeat) === '매월 말 · 급식비 정산 (3~5월)', `${n}: ${p.repeats[0] ? R.repeatName(p.repeats[0].repeat) : read.error}`)
  }
  fs.writeFileSync(at('깨짐.xlsx'), 'zz')
  next.open.push([at('깨짐.xlsx')])
  ok(/다른 이름으로 저장/.test((await call('year:pickList')).error), '깨진 엑셀은 까닭과 할 일을 알림')

  ok(asked === 0, '인터넷 · AI 를 부르지 않음')
  fs.rmSync(path.dirname(root), { recursive: true, force: true })
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
