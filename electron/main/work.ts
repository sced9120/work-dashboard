/**
 * 업무 · 단계 · 묶음을 자료 파일에 두는 법 (3.9.6~). 화면 · Electron 과 떨어진 함수만 둔다(시험에서 그대로 부른다).
 *
 * 새 표 셋은 예전 판이 모르는 표라 예전 판은 그냥 지나친다. 기존 표의 칸은 하나도 바꾸지 않는다.
 *  · task_steps  단계
 *  · task_meta   업무마다 한 줄 — 처음 절차 글(orig), 새 판이 마지막으로 본 절차 글(synced), 예전 판이 고치기 전 단계(before)
 *  · task_files  업무 자료(보관 공문 · 파일 · 만든 문서)
 *
 * 묶음은 표를 따로 두지 않는다 — settings 의 topic_pins(업무 id → 묶음 이름)에 모든 업무를 적는다. 예전 판도 읽고 쓰는 표라
 * 한쪽에서 옮긴 것이 다른 쪽에 그대로 보이고, 두 곳의 말이 어긋날 일이 없다.
 *
 * 예전 판과 함께 쓰기: 단계를 고치면 tasks.workflow(절차 글)도 새로 쓴다. 예전 판이 절차 글을 고쳤으면 synced 와
 * 달라지므로, 열 때 단계에 옮겨 담고 바뀌기 전 단계를 before 에 남긴다.
 */
import type { Database } from 'sql.js'
import { schoolYearOf, type Task, type TaskInput } from '../../shared/types'
import type { DatedStep, StepCount, StepInput, StepPatch, TaskFile, TaskStep, WorkMeta } from '../../shared/work'
import { carrySteps, cleanLine, isYmd, matchSteps, renderSteps, shiftTitleYear, splitSteps } from '../../shared/work'
import type { TopicPins, TopicRenames } from '../../shared/topics'
import { assignBundles, freezeBundles, parsePins, parseRenames } from '../../shared/topics'
import { combineWorkflows, parseWorkflow } from '../../shared/workflow'
import { readRepeat, repeatMonthOf, repeatSteps, repeatWhen, type Repeat } from '../../shared/repeat'
import type { SeenBefore } from '../../shared/yearplan'

export const WORK_VERSION_KEY = 'work_schema'
const WORK_VERSION = '1'
/** 인수인계로 내보낸 파일이라는 표시 — 불러올 때 완료 표시를 풀고 날짜를 참고로 돌린다 */
export const HANDOVER_KEY = 'handover_file'
export const PIN_KEY = 'topic_pins'
export const RENAME_KEY = 'topic_renames'

const TABLES = [
  `CREATE TABLE IF NOT EXISTS task_steps (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     task_id INTEGER NOT NULL, sort INTEGER DEFAULT 0, title TEXT DEFAULT '',
     due_date TEXT DEFAULT '', done INTEGER DEFAULT 0, done_at TEXT DEFAULT '',
     form_note TEXT DEFAULT '', source TEXT DEFAULT '', ref_date TEXT DEFAULT '', origin TEXT DEFAULT '')`,
  'CREATE INDEX IF NOT EXISTS task_steps_task ON task_steps (task_id, sort)',
  `CREATE TABLE IF NOT EXISTS task_meta (
     task_id INTEGER PRIMARY KEY, synced TEXT DEFAULT '', orig TEXT DEFAULT '',
     before TEXT DEFAULT '', was_done INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS task_files (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     task_id INTEGER NOT NULL, step_id INTEGER DEFAULT 0, kind TEXT DEFAULT 'file',
     ref_id INTEGER DEFAULT 0, name TEXT DEFAULT '', path TEXT DEFAULT '', added_at TEXT DEFAULT '')`
]

/* ---------- 작은 도구 ---------- */

type Row = Record<string, unknown>

function all<T = Row>(d: Database, sql: string, params: unknown[] = []): T[] {
  const st = d.prepare(sql)
  try {
    st.bind(params as never)
    const out: T[] = []
    while (st.step()) out.push(st.getAsObject() as T)
    return out
  } finally {
    st.free()
  }
}

const run = (d: Database, sql: string, params: unknown[] = []): void => void d.run(sql, params as never)

const newId = (d: Database): number => Number(d.exec('SELECT last_insert_rowid()')[0].values[0][0])

/** 모두 되거나 하나도 안 되거나 */
export function atomic<T>(d: Database, fn: () => T): T {
  d.run('SAVEPOINT work')
  try {
    const r = fn()
    d.run('RELEASE work')
    return r
  } catch (e) {
    // 디스크 · 메모리 오류로 이미 되돌려졌으면 SAVEPOINT 가 없다
    try {
      d.run('ROLLBACK TO work')
      d.run('RELEASE work')
    } catch {
      /* 이미 되돌려짐 */
    }
    throw e
  }
}

/** 오래된 자료에는 숫자 · 빈 값 · 이진값이 든 칸도 있다 */
const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

const get = (d: Database, key: string): string => text(all(d, 'SELECT value FROM settings WHERE key=?', [key])[0]?.value)
const put = (d: Database, key: string, value: string): void => run(d, 'INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', [key, value])

const pad = (n: number): string => String(n).padStart(2, '0')
function stamp(): string {
  const t = new Date()
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`
}

const taskRows = (d: Database): Task[] =>
  all(d, 'SELECT id, title, task_date_display, workflow, school_year, is_completed FROM tasks ORDER BY id DESC').map(
    (r) => ({ ...r, id: Number(r.id), title: text(r.title), task_date_display: text(r.task_date_display), workflow: text(r.workflow) }) as unknown as Task
  )

/* ---------- 묶음 ---------- */

const CONTENT = ['wf:', 'flow:', 'dochide:'] as const

const namesWith = (d: Database, prefix: string): { name: string; value: string }[] =>
  all(d, "SELECT key, value FROM settings WHERE substr(key, 1, ?) = ? AND value <> ''", [prefix.length, prefix]).map((r) => ({
    name: text(r.key).slice(prefix.length),
    value: text(r.value)
  }))

export interface Orphan {
  name: string
  /** 그림의 상자 수 (없으면 0) */
  boxes: number
  /** 글 흐름도가 있는지 */
  text: boolean
}

/** 묶음 이름으로 저장해 둔 그림 · 글 흐름도 */
function drawnNames(d: Database): Map<string, { boxes: number; text: boolean }> {
  const out = new Map<string, { boxes: number; text: boolean }>()
  for (const r of namesWith(d, 'wf:')) {
    const boxes = parseWorkflow(r.value).nodes.length
    if (boxes) out.set(r.name, { boxes, text: false })
  }
  for (const r of namesWith(d, 'flow:')) if (r.value.trim()) out.set(r.name, { boxes: out.get(r.name)?.boxes ?? 0, text: true })
  return out
}

export const isMigrated = (d: Database): boolean => {
  const has = all(d, "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('task_steps','task_meta','task_files')").length === 3
  return has && get(d, WORK_VERSION_KEY) === WORK_VERSION
}

function sameTable(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

/** 모든 업무가 묶음에 들어 있게 한다. 이미 정해진 것은 그대로 둔다. */
function ensurePins(d: Database, tasks: Task[]): { pins: TopicPins; renames: TopicRenames; changed: boolean } {
  const renames = parseRenames(get(d, RENAME_KEY))
  const now = parsePins(get(d, PIN_KEY))
  const pins = isMigrated(d)
    ? assignBundles(tasks, renames, now)
    : freezeBundles(tasks, renames, now, [...drawnNames(d).keys(), ...namesWith(d, 'dochide:').map((r) => r.name)])
  const changed = !sameTable(now, pins)
  if (changed) put(d, PIN_KEY, JSON.stringify(pins))
  return { pins, renames, changed }
}

export function loadBundles(d: Database): { renames: TopicRenames; pins: TopicPins; orphans: Orphan[]; changed: boolean } {
  return atomic(d, () => {
    const { pins, renames, changed } = ensurePins(d, taskRows(d))
    const names = new Set(Object.values(pins))
    const orphans = [...drawnNames(d)]
      .filter(([name]) => !names.has(name))
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    return { renames, pins, orphans, changed }
  })
}

/** 업무를 묶음에 넣는다. 이름이 비면 제목대로 다시 정한다. */
export function pinTasks(d: Database, ids: number[], name: string): void {
  atomic(d, () => {
    const pins = parsePins(get(d, PIN_KEY))
    const to = cleanLine(name)
    for (const id of ids) {
      if (to) pins[String(id)] = to
      else delete pins[String(id)]
    }
    put(d, PIN_KEY, JSON.stringify(pins))
    if (!to) ensurePins(d, taskRows(d))
  })
}

const ids = (raw: string): number[] => {
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

/** 묶음 이름으로 저장해 둔 것을 다른 이름으로 옮긴다. 옮길 곳에 이미 있으면 덮지 않고 이어 붙인다. */
export function moveContent(d: Database, from: string, to: string): void {
  if (from === to) return
  atomic(d, () => {
    for (const p of CONTENT) {
      const old = get(d, p + from)
      if (!old) continue
      const there = get(d, p + to)
      let next = old
      if (there && p === 'flow:') next = `${there.trimEnd()}\n\n${old}`
      else if (there && p === 'dochide:') next = JSON.stringify([...new Set([...ids(there), ...ids(old)])])
      else if (there) {
        const a = parseWorkflow(there)
        const b = parseWorkflow(old)
        next = a.nodes.length || b.nodes.length ? JSON.stringify(combineWorkflows(a, b)) : there
      }
      put(d, p + to, next)
      put(d, p + from, '')
    }
  })
}

/** 묶음 이름을 바꾼다. 이미 있는 이름이면 합쳐진다. 그림 · 글 흐름도 · 숨긴 공문이 함께 간다. */
export function renameBundle(d: Database, from: string, to: string): void {
  const next = cleanLine(to)
  if (!next || next === from) return
  atomic(d, () => {
    moveContent(d, from, next)
    // 앞으로 같은 낱말로 묶일 업무도 새 이름으로 오게 이름표를 남긴다
    const renames = parseRenames(get(d, RENAME_KEY))
    for (const [k, v] of Object.entries(renames)) {
      if (v !== from) continue
      if (k === next) delete renames[k]
      else renames[k] = next
    }
    renames[from] = next
    delete renames[next]
    put(d, RENAME_KEY, JSON.stringify(renames))
    const pins = parsePins(get(d, PIN_KEY))
    for (const [id, name] of Object.entries(pins)) if (name === from) pins[id] = next
    put(d, PIN_KEY, JSON.stringify(pins))
  })
}

/** 묶음과 거기 든 업무를 지운다. 보관한 공문 원문은 그대로 둔다. */
export function removeBundle(d: Database, name: string): number {
  return atomic(d, () => {
    const { pins } = ensurePins(d, taskRows(d))
    const gone = Object.keys(pins).filter((id) => pins[id] === name)
    for (const id of gone) run(d, 'DELETE FROM tasks WHERE id=?', [Number(id)])
    for (const p of CONTENT) if (get(d, p + name)) put(d, p + name, '')
    const renames = parseRenames(get(d, RENAME_KEY))
    for (const [k, v] of Object.entries(renames)) if (v === name) delete renames[k]
    put(d, RENAME_KEY, JSON.stringify(renames))
    purge(d)
    return gone.length
  })
}

/* ---------- 단계 ---------- */

const STEP_COLS = 'id, task_id, sort, title, due_date, done, done_at, form_note, source, ref_date, origin'

export const listSteps = (d: Database, taskId: number): TaskStep[] =>
  all<TaskStep>(d, `SELECT ${STEP_COLS} FROM task_steps WHERE task_id=? ORDER BY sort, id`, [taskId])

function insertStep(d: Database, taskId: number, sort: number, s: StepInput): number {
  const done = s.done ? 1 : 0
  run(d, 'INSERT INTO task_steps (task_id, sort, title, due_date, done, done_at, form_note, source, ref_date, origin) VALUES (?,?,?,?,?,?,?,?,?,?)', [
    taskId,
    sort,
    cleanLine(s.title),
    isYmd(s.due_date) ? s.due_date : '',
    done,
    done ? stamp() : '',
    cleanLine(s.form_note),
    text(s.source),
    isYmd(s.ref_date) ? s.ref_date : '',
    text(s.origin) || '직접'
  ])
  return newId(d)
}

/** 단계가 바뀐 뒤 — 차례를 다시 매기고 예전 판이 읽는 절차 글을 새로 쓴다 */
function writeBack(d: Database, taskId: number): void {
  const list = listSteps(d, taskId)
  list.forEach((s, i) => {
    if (s.sort !== i) run(d, 'UPDATE task_steps SET sort=? WHERE id=?', [i, s.id])
  })
  const flow = renderSteps(list)
  run(d, 'UPDATE tasks SET workflow=? WHERE id=?', [flow, taskId])
  run(d, 'UPDATE task_meta SET synced=? WHERE task_id=?', [flow, taskId])
}

/**
 * 절차 글과 단계를 맞춘다. 처음 보는 업무면 절차 글을 단계로 나누고(처음 글은 orig 에 남긴다),
 * 새 판이 마지막으로 본 글과 다르면(예전 판에서 고침) 단계에 옮겨 담는다. 같으면 아무것도 하지 않는다.
 * mine 은 새 판에서 직접 고친 글 — 예전 판이 바꿨다는 알림을 남기지 않는다.
 */
function syncTask(d: Database, taskId: number, flow: string, mine = false): boolean {
  const meta = all<{ synced: string; orig: string }>(d, 'SELECT synced, orig FROM task_meta WHERE task_id=?', [taskId])[0]
  if (meta && meta.synced === flow) return false
  const old = listSteps(d, taskId)
  const next = matchSteps(old, splitSteps(flow))
  if (!meta) run(d, 'INSERT INTO task_meta (task_id, synced, orig) VALUES (?,?,?)', [taskId, flow, flow])
  else run(d, 'UPDATE task_meta SET synced=?, orig=? WHERE task_id=?', [flow, meta.orig || flow, taskId])

  const same = next.length === old.length && next.every((n, i) => n.id === old[i].id && n.title === old[i].title)
  if (same) return true
  if (old.length && !mine) run(d, 'UPDATE task_meta SET before=? WHERE task_id=?', [JSON.stringify(old), taskId])
  const keep = new Set(next.map((n) => n.id))
  for (const s of old) if (!keep.has(s.id)) dropStep(d, s.id)
  next.forEach((n, i) => {
    if (n.id) run(d, 'UPDATE task_steps SET title=?, sort=? WHERE id=?', [n.title, i, n.id])
    else insertStep(d, taskId, i, { title: n.title, origin: '절차' })
  })
  return true
}

function dropStep(d: Database, id: number): void {
  run(d, 'DELETE FROM task_steps WHERE id=?', [id])
  run(d, 'UPDATE task_files SET step_id=0 WHERE step_id=?', [id])
}

/** 이 업무의 단계를 고치기 전에 — 자료를 옮기지 못한 채 열린 때에도 절차가 먼저 단계로 들어오게 */
function ready(d: Database, taskId: number): boolean {
  const t = all(d, 'SELECT workflow FROM tasks WHERE id=?', [taskId])[0]
  if (!t) return false
  syncTask(d, taskId, text(t.workflow))
  return true
}

/** 화면에 보일 단계. 절차 글이 아직 단계로 안 옮겨졌으면 이때 옮긴다 (그러면 changed) */
export function openSteps(d: Database, taskId: number): { steps: TaskStep[]; changed: boolean } {
  return atomic(d, () => {
    const t = all(d, 'SELECT workflow FROM tasks WHERE id=?', [taskId])[0]
    const changed = !!t && syncTask(d, taskId, text(t.workflow))
    return { steps: t ? listSteps(d, taskId) : [], changed }
  })
}

/** 단계를 더한다. at 은 끼워 넣을 자리(없으면 맨 끝) */
export function addSteps(d: Database, taskId: number, list: StepInput[], at?: number): TaskStep[] {
  return atomic(d, () => {
    if (!ready(d, taskId)) return []
    const good = list.filter((s) => cleanLine(s?.title))
    const now = listSteps(d, taskId)
    const pos = at === undefined ? now.length : Math.max(0, Math.min(at, now.length))
    now.forEach((s, i) => run(d, 'UPDATE task_steps SET sort=? WHERE id=?', [i < pos ? i : i + good.length, s.id]))
    good.forEach((s, i) => insertStep(d, taskId, pos + i, s))
    if (good.length) writeBack(d, taskId)
    return listSteps(d, taskId)
  })
}

const taskOfStep = (d: Database, id: number): number => Number(all(d, 'SELECT task_id FROM task_steps WHERE id=?', [id])[0]?.task_id ?? 0)

export function updateStep(d: Database, id: number, p: StepPatch): TaskStep[] {
  return atomic(d, () => {
    const taskId = taskOfStep(d, id)
    if (!taskId) return []
    const title = p.title === undefined ? '' : cleanLine(p.title)
    if (title) run(d, 'UPDATE task_steps SET title=? WHERE id=?', [title, id])
    if (p.due_date !== undefined && (p.due_date === '' || isYmd(p.due_date))) run(d, 'UPDATE task_steps SET due_date=? WHERE id=?', [p.due_date, id])
    if (p.ref_date !== undefined && (p.ref_date === '' || isYmd(p.ref_date))) run(d, 'UPDATE task_steps SET ref_date=? WHERE id=?', [p.ref_date, id])
    if (p.form_note !== undefined) run(d, 'UPDATE task_steps SET form_note=? WHERE id=?', [cleanLine(p.form_note), id])
    if (p.done !== undefined) run(d, 'UPDATE task_steps SET done=?, done_at=? WHERE id=?', [p.done ? 1 : 0, p.done ? stamp() : '', id])
    if (title) writeBack(d, taskId)
    return listSteps(d, taskId)
  })
}

export function removeStep(d: Database, id: number): TaskStep[] {
  return atomic(d, () => {
    const taskId = taskOfStep(d, id)
    if (!taskId) return []
    dropStep(d, id)
    writeBack(d, taskId)
    return listSteps(d, taskId)
  })
}

/** 차례 바꾸기. 목록에 없는 단계(그새 생긴 것)는 뒤에 그대로 둔다 */
export function reorderSteps(d: Database, taskId: number, order: number[]): TaskStep[] {
  return atomic(d, () => {
    const at = new Map(order.map((id, i) => [id, i]))
    listSteps(d, taskId).forEach((s, i) => run(d, 'UPDATE task_steps SET sort=? WHERE id=?', [at.get(s.id) ?? order.length + i, s.id]))
    writeBack(d, taskId)
    return listSteps(d, taskId)
  })
}

export function stepCounts(d: Database): StepCount[] {
  const out = new Map<number, StepCount>()
  const rows = all<TaskStep>(d, `SELECT ${STEP_COLS} FROM task_steps ORDER BY task_id, sort, id`)
  for (const s of rows) {
    const c = out.get(s.task_id) ?? { task_id: s.task_id, total: 0, done: 0, next_due: '', next_title: '' }
    c.total++
    if (s.done) c.done++
    else if (s.due_date && (!c.next_due || s.due_date < c.next_due)) {
      c.next_due = s.due_date
      c.next_title = s.title
    } else if (!c.next_title) c.next_title = s.title
    out.set(s.task_id, c)
  }
  return [...out.values()]
}

export function stepsByTask(d: Database): Map<number, TaskStep[]> {
  const out = new Map<number, TaskStep[]>()
  for (const s of all<TaskStep>(d, `SELECT ${STEP_COLS} FROM task_steps ORDER BY task_id, sort, id`)) {
    const list = out.get(s.task_id)
    if (list) list.push(s)
    else out.set(s.task_id, [s])
  }
  return out
}

/** 날짜가 적힌 단계 모두 (끝난 것도) — 참고 날짜(ref_date)만 있는 것은 들지 않는다 */
export const datedSteps = (d: Database): DatedStep[] =>
  all(
    d,
    `SELECT s.id, s.task_id, t.title AS task_title, s.title, s.due_date, s.form_note, s.done, t.is_completed AS task_done
       FROM task_steps s JOIN tasks t ON t.id = s.task_id WHERE s.due_date <> '' ORDER BY s.due_date, s.task_id, s.sort, s.id`
  ).map((r) => ({
    id: Number(r.id),
    task_id: Number(r.task_id),
    task_title: text(r.task_title),
    title: text(r.title),
    due_date: text(r.due_date),
    form_note: text(r.form_note),
    done: r.done ? 1 : 0,
    task_done: Number(r.task_done) === 1 ? 1 : 0
  }))

/** 단계마다의 서식 · 붙임 메모 (통합 검색용) */
export function stepNotes(d: Database): Map<number, string> {
  const out = new Map<number, string>()
  for (const r of all<{ task_id: number; form_note: string }>(d, "SELECT task_id, form_note FROM task_steps WHERE form_note <> ''")) {
    out.set(r.task_id, `${out.get(r.task_id) ?? ''}\n${r.form_note}`)
  }
  return out
}

export function workMeta(d: Database, taskId: number): WorkMeta {
  const m = all<{ orig: string; before: string; was_done: number }>(d, 'SELECT orig, before, was_done FROM task_meta WHERE task_id=?', [taskId])[0]
  return { orig: m?.orig ?? '', changed: !!m?.before, was_done: m?.was_done ?? 0 }
}

/** 예전 판에서 고친 절차를 옮기기 전 단계로. keep 이면 지금 단계를 그대로 두고 알림만 없앤다 */
export function undoMerge(d: Database, taskId: number, keep: boolean): TaskStep[] {
  return atomic(d, () => {
    const raw = text(all(d, 'SELECT before FROM task_meta WHERE task_id=?', [taskId])[0]?.before)
    if (raw && !keep) {
      const old = JSON.parse(raw) as TaskStep[]
      const back = new Set(old.map((s) => s.id))
      for (const s of listSteps(d, taskId)) if (!back.has(s.id)) dropStep(d, s.id)
      old.forEach((s, i) =>
        run(d, `INSERT OR REPLACE INTO task_steps (${STEP_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [
          s.id, taskId, i, s.title, s.due_date, s.done, s.done_at, s.form_note, s.source, s.ref_date, s.origin
        ])
      )
      writeBack(d, taskId)
    }
    run(d, "UPDATE task_meta SET before='' WHERE task_id=?", [taskId])
    return listSteps(d, taskId)
  })
}

/* ---------- 되풀이 업무 · 전임자 공문에서 넣은 것 (3.9.15~) ---------- */

/** 되풀이 업무의 시기 · 달 · 차례. 예전 판은 모르는 이름이라 지나치고, 달마다의 단계만 보인다 */
const REPEAT = 'rep:'
/** 어느 공문을 이미 넣었는지 — 공문 열쇠 → 업무 id */
const IMPORT_KEY = 'year_import'

/** 업무마다의 되풀이와, 체크한 달 */
export function repeats(d: Database): Map<number, Repeat & { doneMonths: number[] }> {
  const out = new Map<number, Repeat & { doneMonths: number[] }>()
  for (const r of namesWith(d, REPEAT)) {
    const v = readRepeat(r.value)
    if (v) out.set(Number(r.name), { ...v, doneMonths: [] })
  }
  if (out.size) {
    for (const s of all(d, "SELECT task_id, origin FROM task_steps WHERE done=1 AND origin LIKE '반복 %'")) {
      const m = repeatMonthOf(text(s.origin))
      if (m) out.get(Number(s.task_id))?.doneMonths.push(m)
    }
  }
  return out
}

/** 한 번 할 때의 차례만 고친다 — 달마다의 단계 · 날짜 · 체크는 그대로 */
export function setRepeatSteps(d: Database, taskId: number, steps: string[]): void {
  const now = readRepeat(get(d, REPEAT + taskId))
  if (now) put(d, REPEAT + taskId, JSON.stringify(readRepeat({ ...now, steps })))
}

function imported(d: Database): Record<string, number> {
  try {
    const v = JSON.parse(get(d, IMPORT_KEY) || '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, number>) : {}
  } catch {
    return {}
  }
}

/** 이미 넣은 공문 — 그 업무를 지웠으면 다시 넣을 수 있다 */
export function seenBefore(d: Database): SeenBefore {
  const ids = new Set(all(d, 'SELECT id FROM tasks').map((r) => Number(r.id)))
  return {
    keys: Object.entries(imported(d)).filter(([, id]) => ids.has(id)).map(([k]) => k),
    repeats: [...repeats(d)].filter(([id]) => ids.has(id)).map(([, r]) => ({ key: r.key, title: r.title })),
    files: [...new Set(all(d, "SELECT filename FROM tasks WHERE filename<>''").map((r) => text(r.filename)))]
  }
}

/* ---------- 업무 ---------- */

const TASK_COLS = ['title', 'task_date_display', 'task_date_raw', 'task_type', 'workflow', 'draft_full', 'key_points', 'filename', 'is_completed', 'document_id', 'school_year'] as const

/** 업무를 넣는다. 단계를 함께 주면 그 단계로, 아니면 절차 글을 나눠 단계를 만든다. 묶음은 모두 넣은 뒤 한꺼번에 정한다. */
export function addTasks(d: Database, list: TaskInput[]): number[] {
  return atomic(d, () => {
    const from: Record<string, number> = {}
    const made = list.map((t) => {
      const repeat = readRepeat(t.repeat)
      const given = repeat ? repeatSteps(repeat, t.school_year || schoolYearOf(stamp().slice(0, 10)), stamp().slice(0, 10)) : (t.steps ?? [])
      const steps = given.filter((s) => cleanLine(s?.title))
      const flow = steps.length ? renderSteps(steps) : (t.workflow ?? '')
      const row: Row = { ...t, workflow: flow, is_completed: t.is_completed ?? 0, document_id: t.document_id ?? 0, school_year: t.school_year ?? 0 }
      run(d, `INSERT INTO tasks (${TASK_COLS.join(', ')}) VALUES (${TASK_COLS.map(() => '?').join(',')})`, TASK_COLS.map((c) => row[c] ?? ''))
      const id = newId(d)
      if (steps.length) {
        run(d, 'INSERT OR REPLACE INTO task_meta (task_id, synced, orig) VALUES (?,?,?)', [id, flow, t.workflow ?? ''])
        steps.forEach((s, i) => insertStep(d, id, i, s))
      } else syncTask(d, id, flow)
      if (repeat) put(d, REPEAT + id, JSON.stringify(repeat))
      for (const k of t.import_keys ?? []) from[k] = id
      return id
    })
    if (Object.keys(from).length) put(d, IMPORT_KEY, JSON.stringify({ ...imported(d), ...from }))
    const pins = parsePins(get(d, PIN_KEY))
    list.forEach((t, i) => {
      const b = cleanLine(t.bundle)
      if (b) pins[String(made[i])] = b
    })
    put(d, PIN_KEY, JSON.stringify(pins))
    ensurePins(d, taskRows(d))
    return made
  })
}

export function updateTask(d: Database, id: number, patch: Partial<TaskInput>): void {
  const cols = TASK_COLS.filter((c) => c in patch)
  if (!cols.length) return
  atomic(d, () => {
    run(d, `UPDATE tasks SET ${cols.map((c) => `${c}=?`).join(', ')} WHERE id=?`, [...cols.map((c) => patch[c] ?? ''), id])
    if (cols.includes('workflow') && all(d, 'SELECT 1 FROM tasks WHERE id=?', [id]).length) syncTask(d, id, text(patch.workflow), true)
  })
}

export function deleteTask(d: Database, id: number): void {
  atomic(d, () => {
    run(d, 'DELETE FROM tasks WHERE id=?', [id])
    purge(d)
  })
}

/** 지난 업무로 올해 업무를 만든다 — 단계 · 요령은 이어받고, 완료 표시는 풀고, 날짜는 참고로만 */
export function copyTask(d: Database, id: number, year: number): number {
  return atomic(d, () => {
    const t = all<Task>(d, 'SELECT * FROM tasks WHERE id=?', [id])[0]
    if (!t) return 0
    const { pins } = ensurePins(d, taskRows(d))
    const inTitle = Number(/(20\d{2})\s*학년도/.exec(text(t.title))?.[1] ?? 0)
    const by = year - (inTitle || t.school_year || year)
    const old = readRepeat(get(d, REPEAT + id))
    const title = shiftTitleYear(text(t.title), by)
    // 이름을 고친 업무면 달마다의 이름도 고친 이름으로
    const repeat = old && cleanLine(t.title) !== old.title ? { ...old, title: title.replace(/^\s*20\d{2}\s*학년도\s*/, '').trim() || old.title } : old
    return addTasks(d, [
      {
        title,
        task_date_display: repeat ? repeatWhen(repeat) : text(t.task_date_display),
        task_date_raw: '',
        task_type: '지난 업무에서',
        workflow: '',
        draft_full: '',
        key_points: text(t.key_points),
        filename: '',
        is_completed: 0,
        document_id: 0,
        school_year: year,
        bundle: pins[String(id)],
        // 되풀이 업무는 새 학년도의 날짜로 달마다 다시 만든다
        ...(repeat ? { repeat } : { steps: carrySteps(openSteps(d, id).steps) })
      }
    ])[0]
  })
}

/* ---------- 자료 ---------- */

export const listFiles = (d: Database, taskId: number): TaskFile[] =>
  all<TaskFile>(d, 'SELECT id, task_id, step_id, kind, ref_id, name, path, added_at FROM task_files WHERE task_id=? ORDER BY id', [taskId])

export function addFile(d: Database, f: Omit<TaskFile, 'id' | 'added_at'>): TaskFile[] {
  const same = listFiles(d, f.task_id).some((x) => (f.kind === 'doc' ? x.kind === 'doc' && x.ref_id === f.ref_id : x.path === f.path && !!f.path))
  if (!same) {
    run(d, 'INSERT INTO task_files (task_id, step_id, kind, ref_id, name, path, added_at) VALUES (?,?,?,?,?,?,?)', [
      f.task_id, f.step_id || 0, f.kind, f.ref_id || 0, f.name, f.path, stamp()
    ])
  }
  return listFiles(d, f.task_id)
}

export const removeFile = (d: Database, id: number): void => run(d, 'DELETE FROM task_files WHERE id=?', [id])
export const filePath = (d: Database, id: number): string => text(all(d, 'SELECT path FROM task_files WHERE id=?', [id])[0]?.path)

/* ---------- 옮기기 · 맞추기 ---------- */

/** 업무가 지워졌는데 남은 단계 · 자료 · 그림을 치운다 (예전 판에서 업무를 지운 경우도). 바뀐 줄 수를 돌려준다 */
export function purge(d: Database): number {
  let n = 0
  const del = (sql: string): void => {
    d.run(sql)
    n += d.getRowsModified()
  }
  for (const t of ['task_steps', 'task_meta', 'task_files']) del(`DELETE FROM ${t} WHERE task_id NOT IN (SELECT id FROM tasks)`)
  del("UPDATE task_files SET ref_id=0 WHERE kind='doc' AND ref_id<>0 AND ref_id NOT IN (SELECT id FROM documents)")
  del("DELETE FROM settings WHERE substr(key,1,4) IN ('wft:','rep:') AND CAST(substr(key,5) AS INTEGER) NOT IN (SELECT id FROM tasks)")
  return n
}

/** 표만 만든다 — 자료를 옮기지 못했을 때도 프로그램은 열려야 하므로 */
export const createTables = (d: Database): void => TABLES.forEach((s) => void d.run(s))

/**
 * 3.9.5 까지의 자료를 새 구조로 옮긴다. 모두 되거나 하나도 안 된다. 여러 번 불러도 결과가 같다.
 *  · 지금 보이는 묶음 이름을 그대로 못박는다 (이름표 · 손으로 넣은 것 · 그림이 붙든 것 존중)
 *  · 절차 글을 단계로 나눈다. 절차 글 칸은 그대로 두고, 처음 글을 따로 남긴다. 날짜는 넣지 않는다
 */
export function migrateWork(d: Database): void {
  atomic(d, () => {
    createTables(d)
    const tasks = taskRows(d)
    ensurePins(d, tasks)
    for (const t of tasks) syncTask(d, t.id, t.workflow)
    purge(d)
    put(d, WORK_VERSION_KEY, WORK_VERSION)
  })
}

/** 열 때마다 — 그새 예전 판이 고친 것을 받아들인다. 바뀐 것이 있으면 true */
export function reconcile(d: Database): boolean {
  return atomic(d, () => {
    let changed = purge(d) > 0
    const tasks = taskRows(d)
    for (const t of tasks) if (syncTask(d, t.id, t.workflow)) changed = true
    return ensurePins(d, tasks).changed || changed
  })
}

/* ---------- 인수인계 ---------- */

/** 내보낼 사본에 — 이 PC 의 파일 자리는 빼고(이름만 남긴다), 인수인계 파일이라는 표시를 남긴다 */
export function markHandover(d: Database): void {
  run(d, "UPDATE task_files SET path=''")
  run(d, "UPDATE task_meta SET before=''")
  put(d, HANDOVER_KEY, JSON.stringify({ at: stamp() }))
}

export const isHandover = (d: Database): boolean => get(d, HANDOVER_KEY) !== ''

/**
 * 받은 인수인계 파일을 새 담당자의 자료로 — 완료 표시를 풀고, 날짜는 '작년 날짜'(참고)로 돌린다.
 * tasks 가 false 면 업무의 완료 표시는 두고 단계만 (예전 판에서 불러와 이미 쓰던 자료를 새 판이 처음 열 때).
 */
export function startHandover(d: Database, tasks: boolean): void {
  atomic(d, () => {
    run(d, "UPDATE task_steps SET ref_date = CASE WHEN due_date <> '' THEN due_date ELSE ref_date END")
    run(d, "UPDATE task_steps SET due_date='', done=0, done_at=''")
    if (tasks) {
      run(d, 'UPDATE task_meta SET was_done = CASE WHEN (SELECT is_completed FROM tasks WHERE tasks.id = task_meta.task_id) = 1 THEN 1 ELSE was_done END')
      run(d, 'UPDATE tasks SET is_completed=0')
    }
    clearHandover(d)
  })
}

export const clearHandover = (d: Database): void => run(d, 'DELETE FROM settings WHERE key=?', [HANDOVER_KEY])

/** 불러온 파일에 적힌 파일 자리는 다른 PC 의 것이라 지운다 */
export const dropPaths = (d: Database): void => run(d, "UPDATE task_files SET path=''")
