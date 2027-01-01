import { app } from 'electron'
import { GUIDE, OLD_GUIDE, isOldGuide } from '../../shared/guide'
import { pickSources, type Hay } from '../../shared/kosearch'
import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import type {
  CalEvent,
  CalEventInput,
  CleanupPlan,
  CleanupResult,
  Deadline,
  DeadlineInput,
  Doc,
  DocFull,
  DocInput,
  JournalEntry,
  JournalInput,
  Memo,
  MemoPatch,
  Notice,
  NoticeInput,
  SearchHit,
  Task,
  TaskInput,
  Template,
  TemplateInput,
  YearSummary
} from '../../shared/types'
import { schoolYearOf } from '../../shared/types'
import type { HwpForm, HwpKind } from '../../shared/hwpform'
import type { DatedStep, StepCount, StepInput, StepPatch, TaskFile, TaskStep, WorkMeta } from '../../shared/work'
import { stepForAi } from '../../shared/work'
import type { SeenBefore } from '../../shared/yearplan'
import type { TopicPins, TopicRenames } from '../../shared/topics'
import { logError } from './errlog'
import * as work from './work'

/**
 * 예전 Streamlit 버전(school_admin_v25_final.db)과 같은 스키마를 유지한다.
 * 그래야 그 때 쓰던 .db 파일을 그대로 불러올 수 있고,
 * 여기서 내보낸 파일도 필요하면 예전 도구에서 열린다.
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tasks (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT, task_date_display TEXT, task_date_raw TEXT,
     task_type TEXT, workflow TEXT, draft_full TEXT,
     key_points TEXT, filename TEXT, is_completed INTEGER DEFAULT 0,
     school_year INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS notices (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT, content TEXT, date TEXT, link TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  // 올린 공문·매뉴얼의 원문을 그대로 보관한다. 예전에는 AI가 뽑아낸 업무만 남기고
  // 원문을 버려서, 나중에 "그 공문 어디 갔지" 를 찾을 방법이 없었다.
  `CREATE TABLE IF NOT EXISTS documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     filename TEXT, doc_kind TEXT, doc_date TEXT,
     added_at TEXT, content TEXT, school_year INTEGER DEFAULT 0)`,
  // 올린 원본 파일의 사본이 어디 있는지 (3.9.11~, originals.ts). 글을 못 읽은 첨부는 doc_id 가 0 이다.
  `CREATE TABLE IF NOT EXISTS doc_files (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     head_id INTEGER, doc_id INTEGER DEFAULT 0, name TEXT, stored TEXT, size INTEGER DEFAULT 0, added_at TEXT)`,
  // 문서를 만들 때 본보기로 삼는 예시. 내용이 아니라 '형식'을 담아 두는 곳이다.
  // kind 에는 문서 서식의 id 가 들어간다 (shared/docforms.ts).
  `CREATE TABLE IF NOT EXISTS templates (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT, kind TEXT, content TEXT, added_at TEXT)`,
  // 절차 기한. 사안명에 개인정보가 섞일 수 있어 인수인계 파일에서는 기본으로 뺀다.
  `CREATE TABLE IF NOT EXISTS deadlines (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT, case_ref TEXT, due_date TEXT, note TEXT,
     done INTEGER DEFAULT 0)`,
  // 그날 무슨 일을 했는지 남기는 기록. "작년 이맘때 뭐 했더라" 에 답하기 위한 것이라
  // 인수인계 파일에 함께 넘어간다.
  `CREATE TABLE IF NOT EXISTS journal (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     entry_date TEXT, content TEXT)`,
  // 달력에 직접 넣는 일정. 업무(tasks)의 "3월 1주" 와 달리 실제 날짜를 가진다.
  // remind 를 켜면 기한처럼 D-day 가 붙고 윈도우 알림 대상이 된다.
  `CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     event_date TEXT, end_date TEXT, start_time TEXT,
     title TEXT, content TEXT, color TEXT,
     remind INTEGER DEFAULT 0, done INTEGER DEFAULT 0)`,
  // 학교 한글 양식 파일(.hwp/.hwpx)을 통째로 담아 둔다. 다음 담당자도 같은 양식을 쓰도록
  // 인수인계 파일에 함께 넘어간다.
  // doc_kind 에는 이 양식으로 만드는 문서 종류(shared/docforms.ts 의 id)가 들어간다. 비어 있으면 묶지 않은 양식.
  `CREATE TABLE IF NOT EXISTS hwp_forms (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT, filename TEXT, kind TEXT, data BLOB, added_at TEXT,
     doc_kind TEXT DEFAULT '')`,
  // 자유 메모장 (v3.2.0). kind 는 'memo'(글) · 'flow'(자유 워크플로우, content 에 Workflow JSON).
  // 나 혼자 쓰는 것이 기본이라 share=1 인 것만 인수인계 파일에 남긴다.
  `CREATE TABLE IF NOT EXISTS memos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT DEFAULT 'memo', title TEXT, content TEXT,
     pinned INTEGER DEFAULT 0, share INTEGER DEFAULT 0,
     created_at TEXT, updated_at TEXT)`
]

let SQL: SqlJsStatic | null = null
let db: Database | null = null

/** 자료 파일이 있는 폴더 — 비어 있으면 이 PC 의 기본 폴더(userData). 다른 폴더는 켤 때 setDataDir 로 (datalocation.ts, 3.7.1~) */
let dataDir = ''
export function setDataDir(dir: string): void {
  dataDir = dir
}
export const currentDataDir = (): string => dataDir || app.getPath('userData')

function dbPath(): string {
  return path.join(currentDataDir(), 'work-dashboard.db')
}

/** 지금 자료를 다른 곳에 그대로 쓴다 — 자료 폴더를 옮길 때 */
export function writeCopyTo(file: string): void {
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, Buffer.from(need().export()))
  fs.renameSync(tmp, file)
}

/** 다른 곳의 자료 파일을 백업 폴더로 복사해 둔다 — 덮어쓰기 전에 */
export function backupFile(file: string, label: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const to = path.join(backupDir(), `${label}_${stamp}.db`)
  fs.copyFileSync(file, to)
  return to
}

function backupDir(): string {
  const dir = path.join(app.getPath('userData'), 'backups')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function loadWasm(): ArrayBuffer {
  // asar 안에서도 fs로 읽을 수 있다. 패키징 후 경로가 바뀌어도 require.resolve가 찾아 준다.
  const buf = fs.readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'))
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}

/**
 * 스키마를 최신 상태로 맞춘다. 예전 DB를 불러왔을 때 빠진 컬럼을 채우는 용도.
 * 실제로 무언가 바꿨으면 true 를 돌려준다 (바뀐 게 없으면 저장을 건너뛰기 위해).
 */
function migrate(target: Database): boolean {
  for (const stmt of SCHEMA) target.run(stmt)
  let changed = false

  const cols = (table: string): string[] => {
    const res = target.exec(`PRAGMA table_info(${table})`)
    if (!res.length) return []
    return res[0].values.map((row) => String(row[1]))
  }

  if (!cols('notices').includes('link')) {
    target.run('ALTER TABLE notices ADD COLUMN link TEXT')
    changed = true
  }
  if (!cols('tasks').includes('is_completed')) {
    target.run('ALTER TABLE tasks ADD COLUMN is_completed INTEGER DEFAULT 0')
    changed = true
  }
  if (!cols('tasks').includes('document_id')) {
    target.run('ALTER TABLE tasks ADD COLUMN document_id INTEGER DEFAULT 0')
    changed = true
  }
  // 학년도. 예전 자료는 0(미지정)으로 들어오고, 화면에서 한꺼번에 매길 수 있다.
  if (!cols('tasks').includes('school_year')) {
    target.run('ALTER TABLE tasks ADD COLUMN school_year INTEGER DEFAULT 0')
    changed = true
  }
  if (!cols('documents').includes('school_year')) {
    target.run('ALTER TABLE documents ADD COLUMN school_year INTEGER DEFAULT 0')
    changed = true
  }
  // 한글 양식을 문서 종류에 묶는다 (v2.9.0)
  if (!cols('hwp_forms').includes('doc_kind')) {
    target.run("ALTER TABLE hwp_forms ADD COLUMN doc_kind TEXT DEFAULT ''")
    changed = true
  }

  // 예전 버전은 API 키를 DB에 넣어두었다. 인수인계 파일에 남의 키가 섞여
  // 들어가지 않도록, 불러온 시점에 지운다. 키는 이 PC의 안전 저장소에만 둔다.
  target.run("DELETE FROM settings WHERE key IN ('openai_key','gemini_key','vertex_sa','vertex_express_key','model_choice')")
  if (target.getRowsModified() > 0) changed = true

  return changed
}

/** 처음 켰을 때 안내 공지를 하나 넣는다. 넣었으면 true. */
function seedIfEmpty(target: Database): boolean {
  const res = target.exec('SELECT COUNT(*) FROM notices')
  const count = res.length ? Number(res[0].values[0][0]) : 0
  if (count > 0) return false

  target.run('INSERT INTO notices (title, content, date, link) VALUES (?, ?, ?, ?)', [
    GUIDE.title,
    // 줄바꿈을 LF 로 — 소스 파일의 줄바꿈에 따라 글이 달라지지 않게
    GUIDE.content.replace(/\r\n/g, '\n'),
    today(),
    ''
  ])
  return true
}

/** 고치지 않은 옛 안내만 새 안내로 (3.9.15~). 제목이나 본문을 손댄 공지는 그대로 둔다 */
function renewGuide(target: Database): boolean {
  const res = target.exec('SELECT id, title, content FROM notices WHERE title = ?', [OLD_GUIDE.title])
  const ids = (res[0]?.values ?? []).filter((v) => isOldGuide(String(v[1]), String(v[2]))).map((v) => Number(v[0]))
  for (const id of ids) target.run('UPDATE notices SET title = ?, content = ? WHERE id = ?', [GUIDE.title, GUIDE.content.replace(/\r\n/g, '\n'), id])
  return ids.length > 0
}

function today(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * 여러 건을 잇달아 넣는 동안에는 저장을 미룬다.
 * sql.js 는 파일 일부만 고치지 못하고 DB 전체를 내보내 다시 쓰므로,
 * 공문 300건을 한 번에 보관하면 "전체 다시 쓰기" 가 300번 일어난다.
 */
let deferDepth = 0
let dirtyWhileDeferred = false

/**
 * 저장 모으기 (3.8.0~) — 잇달아 바뀌면(세특을 적는 동안 · 여러 건 고치기) 0.4초 동안 모았다가 한 번만 쓴다.
 * 계속 바뀌어도 2초에 한 번은 쓴다. 끌 때 · 내보내기 · 백업 · 불러오기 전에는 flushDb() 로 바로 쓴다.
 * sql.js 는 DB 전체를 다시 써서, 공문이 쌓여 파일이 커질수록 한 번 쓰는 값이 커진다(30MB 에 약 0.1초).
 */
const SAVE_DELAY = 400
const SAVE_MAX_WAIT = 2000
let saveTimer: NodeJS.Timeout | null = null
let pendingSince = 0

function writeNow(sync = false): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  pendingSince = 0
  if (!db) return
  const data = Buffer.from(db.export())
  const target = dbPath()
  const tmp = `${target}.tmp`
  // sync: 구조를 바꾼 뒤에는 디스크에 다 내려간 것을 보고 바꿔치기한다 (바로 뒤에 전원이 나가도 옛 파일이나 새 파일 하나는 온전하게)
  fs.writeFileSync(tmp, data, sync ? { flush: true } : undefined)
  fs.renameSync(tmp, target)
}

function persist(): void {
  if (!db) return
  if (deferDepth > 0) {
    dirtyWhileDeferred = true
    return
  }
  const now = Date.now()
  if (!pendingSince) pendingSince = now
  if (now - pendingSince >= SAVE_MAX_WAIT) return writeNow()
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => writeNow(), SAVE_DELAY)
  saveTimer.unref?.()
}

/** 모아 둔 저장을 바로 쓴다 — 끌 때 · 업데이트 설치 전 · 내보내기 전 */
export function flushDb(): void {
  if (saveTimer || pendingSince) writeNow()
}

/** fn 이 도는 동안 저장을 미루고, 끝날 때 한 번만 저장한다. */
export function batched<T>(fn: () => T): T {
  deferDepth++
  try {
    return fn()
  } finally {
    deferDepth--
    if (deferDepth === 0 && dirtyWhileDeferred) {
      dirtyWhileDeferred = false
      persist()
    }
  }
}

export async function openDb(): Promise<void> {
  if (!SQL) SQL = await initSqlJs({ wasmBinary: loadWasm() })

  const file = dbPath()
  const isNew = !fs.existsSync(file)
  db = isNew ? new SQL.Database() : new SQL.Database(fs.readFileSync(file))

  const migrated = migrate(db)
  const seeded = seedIfEmpty(db) || renewGuide(db)
  const moved = openWork(db, isNew ? '' : file)

  // 바뀐 것이 없으면 다시 쓰지 않는다. 공문 원문이 쌓이면 이 한 번이
  // 수십 MB 를 통째로 다시 쓰는 일이 되어, 켤 때마다 그대로 느려진다.
  if (moved) writeNow(true)
  else if (isNew || migrated || seeded) persist()
}

/** 새 구조(단계 · 묶음)로 옮기지 못했을 때의 까닭. 비어 있으면 잘 된 것 */
let workTrouble = ''
export const workProblem = (): string => workTrouble

const MOVE_PREFIX = '단계전환전_'

/**
 * 단계 구조로 옮기기 전의 자료 파일을 그대로 복사해 둔다. 날마다 백업과 달리 저절로 지워지지 않는다.
 * 옮기기가 자꾸 실패해 켤 때마다 불려도 백업이 끝없이 쌓이지 않게, 같은 내용이면 다시 만들지 않고 다섯 개를 넘기지 않는다(맨 처음 것은 늘 남긴다).
 */
function backupBeforeMove(file: string): void {
  const dir = backupDir()
  const have = fs.readdirSync(dir).filter((f) => f.startsWith(MOVE_PREFIX) && f.endsWith('.db')).sort()
  const now = fs.readFileSync(file)
  const last = have[have.length - 1]
  if (last && fs.readFileSync(path.join(dir, last)).equals(now)) return
  const to = path.join(dir, `${MOVE_PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  fs.writeFileSync(`${to}.tmp`, now, { flush: true })
  fs.renameSync(`${to}.tmp`, to)
  if (have.length >= 5) fs.unlinkSync(path.join(dir, last))
}

/**
 * 단계 · 묶음 구조로 맞춘다. 파일이 바뀌어야 하면 true.
 * 실패하면 모두 되돌리고 옛 자료 그대로 연다 — 자료를 못 열어 일을 못 하는 것보다 낫다. 다음에 켤 때 다시 해 본다.
 */
function openWork(target: Database, file: string): boolean {
  workTrouble = ''
  try {
    let changed = false
    if (!work.isMigrated(target)) {
      if (file) backupBeforeMove(file)
      work.migrateWork(target)
      changed = true
    } else changed = work.reconcile(target)
    // 예전 판에서 불러온 새 형식의 인수인계 파일 — 전임자의 단계 체크만 푼다(업무의 완료 표시는 그새 내가 한 것일 수 있다)
    if (work.isHandover(target)) {
      work.startHandover(target, false)
      changed = true
    }
    return changed
  } catch (e) {
    logError('업무 단계로 옮기기', e)
    workTrouble = e instanceof Error ? e.message : String(e)
    work.createTables(target)
    return false
  }
}

function need(): Database {
  if (!db) throw new Error('데이터베이스가 아직 열리지 않았습니다.')
  return db
}

/** exec 결과를 객체 배열로 바꾼다. */
function rows<T>(sql: string, params: unknown[] = []): T[] {
  const stmt = need().prepare(sql)
  stmt.bind(params as never)
  const out: T[] = []
  while (stmt.step()) out.push(stmt.getAsObject() as T)
  stmt.free()
  return out
}

function run(sql: string, params: unknown[] = []): void {
  need().run(sql, params as never)
  persist()
}

function lastId(): number {
  const res = need().exec('SELECT last_insert_rowid()')
  return res.length ? Number(res[0].values[0][0]) : 0
}

/**
 * 넣고 나서 새로 생긴 id 를 돌려준다.
 *
 * **저장하기 전에 id 를 먼저 읽어야 한다.** sql.js 의 export() 는 파일로
 * 내보내려고 데이터베이스를 닫았다 다시 여는데, 그때 last_insert_rowid() 가
 * 0 으로 되돌아간다. 저장한 뒤에 읽으면 언제나 0 이 나온다.
 */
function insert(sql: string, params: unknown[] = []): number {
  need().run(sql, params as never)
  const id = lastId()
  persist()
  return id
}

/** 방금 몇 줄이 바뀌었는지. id 와 같은 이유로 저장 전에 읽는다. */
function changed(sql: string, params: unknown[] = []): number {
  need().run(sql, params as never)
  const n = need().getRowsModified()
  persist()
  return n
}

/* ---------- 업무 ---------- */

export function listTasks(): Task[] {
  const again = work.repeats(need())
  return rows<Task>('SELECT * FROM tasks ORDER BY id DESC').map((t) => (again.has(t.id) ? { ...t, repeat: { ...again.get(t.id)!, title: t.title || again.get(t.id)!.title } } : t))
}

/** 단계 · 묶음을 고친다 — 모두 되거나 하나도 안 되고, 되면 저장한다 */
function edit<T>(fn: (d: Database) => T): T {
  const r = work.atomic(need(), () => fn(need()))
  persist()
  return r
}

export const addTask = (t: TaskInput): number => addTasks([t])[0]
export const addTasks = (list: TaskInput[]): number[] => edit((d) => work.addTasks(d, list))
export const updateTask = (id: number, patch: Partial<TaskInput>): void => edit((d) => work.updateTask(d, id, patch))
export const deleteTask = (id: number): void => edit((d) => work.deleteTask(d, id))
export const seenBefore = (): SeenBefore => work.seenBefore(need())
export const setRepeatSteps = (id: number, steps: string[]): void => edit((d) => work.setRepeatSteps(d, id, steps))
export const copyTask = (id: number, year: number): number => edit((d) => work.copyTask(d, id, year))

/* ---------- 업무의 단계 · 자료 · 묶음 (work.ts) ---------- */

export function listSteps(taskId: number): TaskStep[] {
  const r = work.openSteps(need(), taskId)
  if (r.changed) persist()
  return r.steps
}
export const stepCounts = (): StepCount[] => work.stepCounts(need())
export const datedSteps = (): DatedStep[] => work.datedSteps(need())
export const addSteps = (taskId: number, list: StepInput[], at?: number): TaskStep[] => edit((d) => work.addSteps(d, taskId, list, at))
export const updateStep = (id: number, patch: StepPatch): TaskStep[] => edit((d) => work.updateStep(d, id, patch))
export const removeStep = (id: number): TaskStep[] => edit((d) => work.removeStep(d, id))
export const reorderSteps = (taskId: number, ids: number[]): TaskStep[] => edit((d) => work.reorderSteps(d, taskId, ids))
export const workMeta = (taskId: number): WorkMeta => work.workMeta(need(), taskId)
export const undoMerge = (taskId: number, keep: boolean): TaskStep[] => edit((d) => work.undoMerge(d, taskId, keep))

export const listFiles = (taskId: number): TaskFile[] => work.listFiles(need(), taskId)
export const addFile = (f: Omit<TaskFile, 'id' | 'added_at'>): TaskFile[] => edit((d) => work.addFile(d, f))
export const removeFile = (id: number): void => edit((d) => work.removeFile(d, id))
export const filePath = (id: number): string => work.filePath(need(), id)

export function loadBundles(): { renames: TopicRenames; pins: TopicPins; orphans: work.Orphan[] } {
  const { changed, ...r } = work.loadBundles(need())
  if (changed) persist()
  return r
}
export const pinTasks = (ids: number[], name: string): void => edit((d) => work.pinTasks(d, ids, name))
export const renameBundle = (from: string, to: string): void => edit((d) => work.renameBundle(d, from, to))
export const attachContent = (from: string, to: string): void => edit((d) => work.moveContent(d, from, to))
export const removeBundle = (name: string): number => edit((d) => work.removeBundle(d, name))

/* ---------- 공지 ---------- */

export function listNotices(): Notice[] {
  return rows<Notice>('SELECT * FROM notices ORDER BY id DESC')
}

export function addNotice(n: NoticeInput): number {
  return insert('INSERT INTO notices (title, content, date, link) VALUES (?,?,?,?)', [
    n.title,
    n.content,
    n.date || today(),
    n.link
  ])
}

export function updateNotice(id: number, n: NoticeInput): void {
  run('UPDATE notices SET title=?, content=?, link=?, date=? WHERE id=?', [
    n.title,
    n.content,
    n.link,
    n.date || today(),
    id
  ])
}

export function deleteNotice(id: number): void {
  run('DELETE FROM notices WHERE id=?', [id])
}

/* ---------- DB에 저장되는 설정 ---------- */

export function getSetting(key: string, fallback = ''): string {
  const res = rows<{ value: string }>('SELECT value FROM settings WHERE key=?', [key])
  return res.length ? res[0].value : fallback
}

export function setSetting(key: string, value: string): void {
  run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', [key, value])
}

/**
 * 같은 앞머리를 가진 설정을 한꺼번에 읽는다.
 * 주제별로 흩어 저장한 흐름도(`wf:○○`)를 한자리에 모아 보여 주는 데 쓴다.
 */
export function settingsByPrefix(prefix: string): { key: string; value: string }[] {
  return rows<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key LIKE ? AND value <> '' ORDER BY key",
    [`${prefix}%`]
  )
}

/* ---------- 보관 문서 (공문 원문) ---------- */

/** 목록에서는 본문을 빼고 읽는다. 본문까지 다 읽으면 수십 MB가 오간다. */
export function listDocs(): Doc[] {
  return rows<Doc>(
    `SELECT id, filename, doc_kind, doc_date, added_at, school_year, LENGTH(content) AS chars
       FROM documents ORDER BY id DESC`
  )
}

export function getDoc(id: number): DocFull | null {
  const res = rows<DocFull>(
    `SELECT id, filename, doc_kind, doc_date, added_at, content,
            LENGTH(content) AS chars
       FROM documents WHERE id=?`,
    [id]
  )
  return res.length ? res[0] : null
}

/**
 * 같은 파일을 두 번 올려도 중복 보관하지 않는다.
 * 이미 있으면 그 id를 그대로 돌려준다.
 */
export function addDoc(d: DocInput): number {
  const dup = rows<{ id: number }>(
    'SELECT id FROM documents WHERE filename=? AND LENGTH(content)=?',
    [d.filename, d.content.length]
  )
  if (dup.length) return dup[0].id

  return insert(
    'INSERT INTO documents (filename, doc_kind, doc_date, added_at, content, school_year) VALUES (?,?,?,?,?,?)',
    [d.filename, d.doc_kind, d.doc_date, d.added_at || today(), d.content, d.school_year ?? 0]
  )
}

export function deleteDoc(id: number): void {
  run('DELETE FROM documents WHERE id=?', [id])
  run('UPDATE tasks SET document_id=0 WHERE document_id=?', [id])
  edit(work.purge)
}

/* ---------- 원본 파일 (3.9.11~) ---------- */

export interface DocFile {
  id: number
  /** 어느 공문(본문)의 것인지 */
  head_id: number
  /** 이 파일에서 읽은 글. 못 읽었으면 0 */
  doc_id: number
  name: string
  /** originals/ 아래의 자리. 인수인계로 받은 자료면 비어 있다 */
  stored: string
  size: number
}

const DOC_FILE = 'SELECT id, head_id, doc_id, name, stored, size FROM doc_files'
/** heads 가 비어 있으면 모두 */
export function docFiles(heads: number[]): DocFile[] {
  const all = rows<DocFile>(`${DOC_FILE} ORDER BY id`)
  return heads.length ? all.filter((f) => heads.includes(f.head_id)) : all
}
export const docFile = (id: number): DocFile | null => rows<DocFile>(`${DOC_FILE} WHERE id=?`, [id])[0] ?? null
export const addDocFile = (f: Omit<DocFile, 'id'>): number =>
  insert('INSERT INTO doc_files (head_id, doc_id, name, stored, size, added_at) VALUES (?,?,?,?,?,?)', [f.head_id, f.doc_id, f.name, f.stored, f.size, today()])
export const linkDocFile = (id: number, docId: number): void => run('UPDATE doc_files SET doc_id=? WHERE id=?', [docId, id])
/** 줄을 지우고 치울 파일의 자리를 돌려준다 */
export function removeDocFile(id: number): string[] {
  const f = docFile(id)
  run('DELETE FROM doc_files WHERE id=?', [id])
  return f?.stored ? [f.stored] : []
}
/** 공문이 지워진 원본의 줄을 지우고, 치울 파일의 자리를 돌려준다. 본문만 지워진 첨부는 남긴다 */
export function dropOrphanFiles(): string[] {
  const alive = new Set(rows<{ id: number }>('SELECT id FROM documents').map((d) => d.id))
  const gone: string[] = []
  batched(() => {
    for (const f of docFiles([])) {
      if (f.doc_id ? alive.has(f.doc_id) : alive.has(f.head_id)) {
        if (!alive.has(f.head_id)) run('UPDATE doc_files SET head_id=? WHERE id=?', [f.doc_id, f.id])
      } else gone.push(...removeDocFile(f.id))
    }
  })
  return gone
}
/** 이 공문들로 만든 업무에 붙은 자료 */
export function filesByDocTask(ids: number[]): { kind: string; ref_id: number; name: string; path: string }[] {
  if (!ids.length) return []
  return rows(`SELECT f.kind, f.ref_id, f.name, f.path FROM task_files f JOIN tasks t ON t.id = f.task_id WHERE t.document_id IN (${ids.map(() => '?').join(',')})`, ids)
}

export function docCount(): number {
  const res = need().exec('SELECT COUNT(*) FROM documents')
  return res.length ? Number(res[0].values[0][0]) : 0
}

/**
 * 공문에서 접수일자·시행일자를 찾아 YYYY-MM-DD 로 돌려준다.
 * 공문 서식마다 표기가 달라 완벽하지 않다. 못 찾으면 빈 문자열.
 */
function asDate(y: string, mo: string, d: string): string {
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  if (year < 1990 || year > 2100) return ''
  if (month < 1 || month > 12 || day < 1 || day > 31) return ''
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${year}-${p(month)}-${p(day)}`
}

/**
 * 공문에서 그 문서의 날짜를 찾아낸다.
 *
 * 예전에는 앞부분에서 날짜처럼 보이는 것을 처음 하나 집었는데, 공문에는
 * 근거 법령("학교폭력예방법 2016. 12. 20. 개정")이나 지난 공문 인용이 함께
 * 실려 있어 엉뚱하게 2016년으로 잡히는 일이 있었다.
 *
 * 그래서 두 단계로 본다.
 * 1) "시행 / 접수 / 기안" 처럼 **이름표가 붙은 날짜**가 있으면 그것이 답이다.
 * 2) 없으면 앞부분의 날짜를 모두 모아, 아직 오지 않은 날짜를 뺀 뒤
 *    **가장 최근 것**을 고른다. 인용된 법령·지난 공문은 대개 더 옛날이기 때문이다.
 */
export function guessDocDate(text: string): string {
  const head = text.slice(0, 6000)

  // 1) 이름표가 붙은 날짜
  const labeled =
    /(?:접수|시행|기안|생산|발신|작성)\s*(?:일자|일)?\s*[:：]?\s*(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/
  const m = head.match(labeled)
  if (m) {
    const got = asDate(m[1], m[2], m[3])
    if (got) return got
  }

  // 2) 앞부분의 모든 날짜 중에서 고른다
  const loose = /(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/g
  const now = new Date()
  // 며칠 뒤 날짜까지는 봐준다(발송 예정일 등). 그보다 먼 미래는 기한이지 문서 날짜가 아니다.
  const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30)
    .toISOString()
    .slice(0, 10)

  const found: string[] = []
  for (const hit of head.matchAll(loose)) {
    const got = asDate(hit[1], hit[2], hit[3])
    if (got && got <= limit) found.push(got)
  }
  if (!found.length) return ''

  // 가장 최근 것
  return found.sort()[found.length - 1]
}

/** 잘못 잡힌 날짜를 사람이 고칠 수 있게 한다. */
export function setDocDate(id: number, date: string): void {
  run('UPDATE documents SET doc_date = ? WHERE id = ?', [date, id])
}

/* ---------- 대본 · 회의록 본보기 ---------- */

export function listTemplates(): Template[] {
  return rows<Template>('SELECT * FROM templates ORDER BY id DESC')
}

export function addTemplate(t: TemplateInput): number {
  return insert('INSERT INTO templates (name, kind, content, added_at) VALUES (?,?,?,?)', [
    t.name,
    t.kind,
    t.content,
    t.added_at || today()
  ])
}

export function updateTemplate(id: number, t: TemplateInput): void {
  run('UPDATE templates SET name=?, kind=?, content=? WHERE id=?', [t.name, t.kind, t.content, id])
}

export function deleteTemplate(id: number): void {
  run('DELETE FROM templates WHERE id=?', [id])
}

/* ---------- 학교 한글 양식 ---------- */

export function listHwpForms(): HwpForm[] {
  return rows<HwpForm>(
    "SELECT id, name, filename, kind, length(data) AS size, added_at, COALESCE(doc_kind, '') AS doc_kind FROM hwp_forms ORDER BY id DESC"
  )
}

export function getHwpFormData(id: number): Uint8Array | null {
  const found = rows<{ data: Uint8Array }>('SELECT data FROM hwp_forms WHERE id = ?', [id])
  return found.length && found[0].data ? found[0].data : null
}

export function addHwpForm(name: string, filename: string, kind: HwpKind, data: Uint8Array): number {
  return insert('INSERT INTO hwp_forms (name, filename, kind, data, added_at) VALUES (?,?,?,?,?)', [
    name,
    filename,
    kind,
    data,
    today()
  ])
}

export function renameHwpForm(id: number, name: string): void {
  run('UPDATE hwp_forms SET name = ? WHERE id = ?', [name, id])
}

export function linkHwpForm(id: number, docKind: string): void {
  run('UPDATE hwp_forms SET doc_kind = ? WHERE id = ?', [docKind, id])
}

export function deleteHwpForm(id: number): void {
  run('DELETE FROM hwp_forms WHERE id = ?', [id])
}

/* ---------- 절차 기한 ---------- */

/** 기한이 빠른 것부터. 날짜가 비어 있는 것은 맨 뒤로 보낸다. */
export function listDeadlines(): Deadline[] {
  return rows<Deadline>(
    `SELECT * FROM deadlines
      ORDER BY done ASC,
               CASE WHEN due_date IS NULL OR due_date='' THEN 1 ELSE 0 END,
               due_date ASC`
  )
}

export function addDeadline(d: DeadlineInput): number {
  return insert('INSERT INTO deadlines (title, case_ref, due_date, note, done) VALUES (?,?,?,?,?)', [
    d.title,
    d.case_ref,
    d.due_date,
    d.note,
    d.done ?? 0
  ])
}

export function updateDeadline(id: number, patch: Partial<DeadlineInput>): void {
  const fields = Object.keys(patch) as (keyof DeadlineInput)[]
  if (!fields.length) return
  const set = fields.map((f) => `${f}=?`).join(', ')
  run(`UPDATE deadlines SET ${set} WHERE id=?`, [...fields.map((f) => patch[f] ?? ''), id])
}

export function deleteDeadline(id: number): void {
  run('DELETE FROM deadlines WHERE id=?', [id])
}

/* ---------- 업무 일지 ---------- */

export function listJournal(): JournalEntry[] {
  return rows<JournalEntry>('SELECT * FROM journal ORDER BY entry_date DESC, id DESC')
}

export function addJournal(j: JournalInput): number {
  return insert('INSERT INTO journal (entry_date, content) VALUES (?,?)', [j.entry_date || today(), j.content])
}

export function updateJournal(id: number, j: JournalInput): void {
  run('UPDATE journal SET entry_date=?, content=? WHERE id=?', [j.entry_date, j.content, id])
}

export function deleteJournal(id: number): void {
  run('DELETE FROM journal WHERE id=?', [id])
}

/* ---------- 자유 메모장 ---------- */

function stamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${today()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function listMemos(): Memo[] {
  return rows<Memo>('SELECT * FROM memos ORDER BY pinned DESC, updated_at DESC, id DESC')
}

export function addMemo(kind: Memo['kind'], title: string, content: string): number {
  const now = stamp()
  return insert('INSERT INTO memos (kind, title, content, pinned, share, created_at, updated_at) VALUES (?,?,?,0,0,?,?)', [
    kind === 'flow' ? 'flow' : 'memo',
    title,
    content,
    now,
    now
  ])
}

/** 고친 칸만. 제목 · 내용을 고쳤을 때만 '고친 때' 를 바꾼다(고정 · 넘기기 표시는 차례를 흔들지 않게) */
export function updateMemo(id: number, patch: MemoPatch): void {
  const sets: [string, unknown][] = []
  if (typeof patch.title === 'string') sets.push(['title', patch.title])
  if (typeof patch.content === 'string') sets.push(['content', patch.content])
  if (sets.length) sets.push(['updated_at', stamp()])
  if (patch.pinned !== undefined) sets.push(['pinned', patch.pinned ? 1 : 0])
  if (patch.share !== undefined) sets.push(['share', patch.share ? 1 : 0])
  if (!sets.length) return
  run(`UPDATE memos SET ${sets.map(([k]) => `${k}=?`).join(', ')} WHERE id=?`, [...sets.map(([, v]) => v), id])
}

export function deleteMemo(id: number): void {
  run('DELETE FROM memos WHERE id=?', [id])
}

/** 워크플로우 상자 글자만 이어 붙인다 (찾기용) */
function flowText(content: string): string {
  try {
    const v = JSON.parse(content) as { nodes?: { text?: string }[]; edges?: { label?: string }[] }
    return [...(v.nodes ?? []).map((n) => n.text ?? ''), ...(v.edges ?? []).map((e) => e.label ?? '')].filter(Boolean).join('\n')
  } catch {
    return ''
  }
}

/** 기한이 다가온 것만 골라 낸다. 알림에 쓴다. */
/* ---------- 달력 일정 ---------- */

export function listEvents(): CalEvent[] {
  return rows<CalEvent>(
    `SELECT id, event_date, end_date, start_time, title, content, color, remind, done
     FROM events ORDER BY event_date, start_time, id`
  )
}

/** 달력 한 화면에 필요한 만큼만. from·to 는 YYYY-MM-DD (양 끝 포함). */
export function listEventsBetween(from: string, to: string): CalEvent[] {
  return rows<CalEvent>(
    `SELECT id, event_date, end_date, start_time, title, content, color, remind, done
     FROM events
     WHERE event_date <= ? AND (CASE WHEN end_date = '' THEN event_date ELSE end_date END) >= ?
     ORDER BY event_date, start_time, id`,
    [to, from]
  )
}

/**
 * 일정을 한꺼번에 넣는다(나이스 학사일정 가져오기). 저장은 끝에 한 번만.
 * 같은 날 같은 제목의 일정이 이미 있으면 넣지 않는다 — 두 번 가져와도 겹치지 않게.
 */
export function addEventsMany(list: CalEventInput[]): { added: number; skipped: number } {
  let added = 0
  let skipped = 0
  batched(() => {
    const have = new Set(listEvents().map((e) => `${e.event_date}|${e.title}`))
    for (const e of list) {
      const k = `${e.event_date}|${e.title}`
      if (have.has(k)) {
        skipped++
        continue
      }
      have.add(k)
      addEvent(e)
      added++
    }
  })
  return { added, skipped }
}

export function addEvent(e: CalEventInput): number {
  return insert(
    `INSERT INTO events (event_date, end_date, start_time, title, content, color, remind, done)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      e.event_date,
      e.end_date || e.event_date,
      e.start_time ?? '',
      e.title,
      e.content ?? '',
      e.color || 'blue',
      e.remind ? 1 : 0,
      e.done ? 1 : 0
    ]
  )
}

export function updateEvent(id: number, patch: Partial<CalEventInput>): void {
  const keys = Object.keys(patch) as (keyof CalEventInput)[]
  if (!keys.length) return
  const sets = keys.map((k) => `${k} = ?`).join(', ')
  run(`UPDATE events SET ${sets} WHERE id = ?`, [...keys.map((k) => patch[k] ?? ''), id])
}

export function deleteEvent(id: number): void {
  run('DELETE FROM events WHERE id = ?', [id])
}

/**
 * 기한으로 챙기라고 해 둔 일정 중 곧 닥치는 것.
 * 절차 기한과 같은 규칙으로 본다. 끝난 것과 알림을 끈 것은 뺀다.
 */
export function dueEvents(withinDays: number): CalEvent[] {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return listEvents().filter((e) => {
    if (e.done === 1 || e.remind !== 1 || !e.event_date) return false
    // 여러 날짜에 걸친 일정은 끝나는 날을 기한으로 본다.
    const target = new Date(`${e.end_date || e.event_date}T00:00:00`)
    if (Number.isNaN(target.getTime())) return false
    const left = Math.round((target.getTime() - midnight.getTime()) / 86400000)
    return left <= withinDays
  })
}

export function dueDeadlines(withinDays: number): Deadline[] {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return listDeadlines().filter((d) => {
    if (d.done === 1 || !d.due_date) return false
    const target = new Date(`${d.due_date}T00:00:00`)
    if (Number.isNaN(target.getTime())) return false
    const left = Math.round((target.getTime() - midnight.getTime()) / 86400000)
    return left <= withinDays
  })
}

/* ---------- 통합 검색 ---------- */

/** 검색어 주변을 잘라 미리보기를 만든다. */
function makeSnippets(text: string, terms: string[], max = 2): string[] {
  const lower = text.toLowerCase()
  const out: string[] = []
  for (const term of terms) {
    let from = 0
    while (out.length < max) {
      const at = lower.indexOf(term, from)
      if (at < 0) break
      const start = Math.max(0, at - 50)
      const end = Math.min(text.length, at + term.length + 70)
      const piece = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`
      if (!out.includes(piece)) out.push(piece)
      from = at + term.length
    }
    if (out.length >= max) break
  }
  return out
}

function countOf(haystack: string, term: string): number {
  let n = 0
  let from = 0
  for (;;) {
    const at = haystack.indexOf(term, from)
    if (at < 0) return n
    n++
    from = at + term.length
  }
}

/**
 * 등록된 업무와 보관된 공문 원문을 한꺼번에 찾는다.
 * 띄어쓰기로 나눈 낱말을 모두 포함하는 것만 결과에 넣는다.
 */
export function searchAll(query: string, limit = 60): SearchHit[] {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
  if (!terms.length) return []

  const hits: SearchHit[] = []
  const notes = work.stepNotes(need())

  for (const t of listTasks()) {
    const title = t.title ?? ''
    const body = `${t.draft_full ?? ''}\n${t.key_points ?? ''}\n${t.workflow ?? ''}${notes.get(t.id) ?? ''}`
    const hay = `${title}\n${body}`.toLowerCase()
    if (!terms.every((term) => hay.includes(term))) continue

    // 제목에 걸린 것을 위로 올린다.
    const score = terms.reduce(
      (sum, term) => sum + countOf(hay, term) + countOf(title.toLowerCase(), term) * 5,
      0
    )
    hits.push({
      kind: 'task',
      id: t.id,
      title: title || '(제목 없음)',
      subtitle: t.task_date_display || '수시',
      filename: t.filename ?? '',
      date: '',
      score,
      snippets: makeSnippets(body, terms)
    })
  }

  const docs = rows<{ id: number; filename: string; doc_kind: string; doc_date: string; content: string }>(
    'SELECT id, filename, doc_kind, doc_date, content FROM documents'
  )
  for (const d of docs) {
    const content = d.content ?? ''
    const name = d.filename ?? ''
    const hay = `${name}\n${content}`.toLowerCase()
    if (!terms.every((term) => hay.includes(term))) continue

    const score = terms.reduce(
      (sum, term) => sum + countOf(hay, term) + countOf(name.toLowerCase(), term) * 5,
      0
    )
    hits.push({
      kind: 'document',
      id: d.id,
      title: name,
      subtitle: d.doc_date ? `${d.doc_date} 접수` : d.doc_kind || '문서',
      filename: name,
      date: d.doc_date ?? '',
      score,
      snippets: makeSnippets(content, terms)
    })
  }

  for (const j of listJournal()) {
    const content = j.content ?? ''
    const hay = content.toLowerCase()
    if (!terms.every((term) => hay.includes(term))) continue

    const score = terms.reduce((sum, term) => sum + countOf(hay, term), 0)
    hits.push({
      kind: 'journal',
      id: j.id,
      // 일지는 제목이 없으니 첫 줄을 제목처럼 쓴다.
      title: content.split('\n')[0].slice(0, 60) || '(내용 없음)',
      subtitle: `${j.entry_date} 업무 일지`,
      filename: '',
      date: j.entry_date ?? '',
      score,
      snippets: makeSnippets(content, terms)
    })
  }

  for (const m of listMemos()) {
    const title = m.title ?? ''
    const body = m.kind === 'flow' ? flowText(m.content ?? '') : (m.content ?? '')
    const hay = `${title}\n${body}`.toLowerCase()
    if (!terms.every((term) => hay.includes(term))) continue

    const score = terms.reduce(
      (sum, term) => sum + countOf(hay, term) + countOf(title.toLowerCase(), term) * 5,
      0
    )
    hits.push({
      kind: 'memo',
      id: m.id,
      title: title || body.split('\n')[0].slice(0, 60) || '(내용 없음)',
      subtitle: `${m.kind === 'flow' ? '자유 흐름도' : '자유 메모'} · ${(m.updated_at ?? '').slice(0, 10)}`,
      filename: '',
      date: (m.updated_at ?? '').slice(0, 10),
      score,
      snippets: makeSnippets(body, terms)
    })
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit)
}

/**
 * 업무 도우미용 근거 찾기.
 * 통합 검색과 달리 낱말을 "모두" 포함할 필요는 없다(OR, shared/kosearch). 자연스러운 질문에서
 * 관련 있어 보이는 공문·업무·일지를 점수 순으로 골라, 본문째로 돌려준다.
 */
export interface ChatFound {
  label: string
  text: string
  /** 보관한 공문이면 그 번호 */
  docId?: number
}

export function retrieveForChat(query: string, prior: string[] = [], limit = 6): { found: ChatFound[]; carried: number } {
  const items: { hay: Hay; get: () => ChatFound }[] = []

  const steps = work.stepsByTask(need())
  for (const t of listTasks()) {
    const title = t.title ?? ''
    items.push({
      // 찾는 것은 담당자가 적은 글에서만 — 프로그램이 붙인 말(업무번호 · 이번 기한 …)에 걸려 엉뚱한 업무가 실리지 않게
      hay: { name: title, body: `${t.task_date_display ?? ''}\n${t.draft_full ?? ''}\n${t.key_points ?? ''}\n${t.workflow ?? ''}` },
      get: () => {
        // 단계가 있으면 절차 글 대신 단계(날짜 · 마침 · 서식)를 싣는다
        const flow = steps.get(t.id)?.map(stepForAi).join('\n') ?? t.workflow ?? ''
        return {
          label: `업무: ${title || '(제목 없음)'} (${t.task_date_display || '수시'})`,
          text: `${title}\n업무번호: ${t.id}\n시기: ${t.task_date_display ?? ''}${t.is_completed === 1 ? ' (완료한 업무)' : ''}\n${flow}\n${t.key_points ?? ''}\n${t.draft_full ?? ''}`
        }
      }
    })
  }
  for (const d of rows<{ id: number; filename: string; doc_date: string; content: string }>('SELECT id, filename, doc_date, content FROM documents')) {
    const name = d.filename ?? ''
    const content = d.content ?? ''
    items.push({ hay: { name, body: content }, get: () => ({ label: `공문: ${name}${d.doc_date ? ` (${d.doc_date} 접수)` : ''}`, text: `${name}\n${content}`, docId: d.id }) })
  }
  for (const j of listJournal()) {
    const content = j.content ?? ''
    items.push({ hay: { name: '', body: content }, get: () => ({ label: `업무 일지 (${j.entry_date})`, text: content }) })
  }

  const { picks, carried } = pickSources(items.map((x) => x.hay), query, prior, limit)
  return { found: picks.map((i) => items[i].get()), carried }
}

/* ---------- 학년도 ---------- */

/**
 * 어느 학년도에 자료가 얼마나 있는지.
 * 화면에서 "2025학년도 — 공문 346건 · 업무 400건" 처럼 보여 준다.
 */
export function yearSummary(): YearSummary[] {
  const map = new Map<number, YearSummary>()
  const bump = (year: number, key: 'docs' | 'tasks', n: number): void => {
    const found = map.get(year) ?? { year, docs: 0, tasks: 0 }
    found[key] += n
    map.set(year, found)
  }

  for (const r of rows<{ y: number; n: number }>(
    'SELECT school_year AS y, COUNT(*) AS n FROM documents GROUP BY school_year'
  )) {
    bump(Number(r.y) || 0, 'docs', Number(r.n))
  }
  for (const r of rows<{ y: number; n: number }>(
    'SELECT school_year AS y, COUNT(*) AS n FROM tasks GROUP BY school_year'
  )) {
    bump(Number(r.y) || 0, 'tasks', Number(r.n))
  }

  // 최근 학년도부터. 미지정(0)은 맨 뒤로 보낸다.
  return [...map.values()].sort((a, b) => (b.year || -1) - (a.year || -1))
}

/** 고른 공문에 학년도를 매긴다. 딸린 업무에도 같이 매겨 준다. */
export function setDocYear(ids: number[], year: number): number {
  if (!ids.length) return 0
  return batched(() => {
    const marks = ids.map(() => '?').join(',')
    run(`UPDATE documents SET school_year=? WHERE id IN (${marks})`, [year, ...ids])
    const n = need().getRowsModified()
    // 그 공문에서 뽑아낸 업무도 같은 해로 본다
    run(`UPDATE tasks SET school_year=? WHERE document_id IN (${marks})`, [year, ...ids])
    return n
  })
}

/** 업무에 직접 학년도를 매긴다 (공문 없이 손으로 넣은 업무용) */
export function setTaskYear(ids: number[], year: number): number {
  if (!ids.length) return 0
  const marks = ids.map(() => '?').join(',')
  return changed(`UPDATE tasks SET school_year=? WHERE id IN (${marks})`, [year, ...ids])
}

/**
 * 아직 학년도를 매기지 않은 자료에 문서 날짜를 보고 학년도를 매긴다.
 *
 * 날짜를 못 찾은 공문(약 40%)은 그대로 미지정으로 남는다.
 * 그런 것은 화면에서 골라 한꺼번에 매기면 된다.
 */
export function autoAssignYears(): { docs: number; tasks: number } {
  return batched(() => {
    let docs = 0
    for (const d of rows<{ id: number; doc_date: string }>(
      "SELECT id, doc_date FROM documents WHERE school_year=0 AND doc_date <> ''"
    )) {
      const y = schoolYearOf(d.doc_date)
      if (!y) continue
      run('UPDATE documents SET school_year=? WHERE id=?', [y, d.id])
      docs++
    }
    // 업무는 근거가 된 공문을 따라간다
    run(`UPDATE tasks SET school_year =
           (SELECT school_year FROM documents WHERE documents.id = tasks.document_id)
         WHERE school_year = 0 AND document_id > 0
           AND (SELECT school_year FROM documents WHERE documents.id = tasks.document_id) > 0`)
    const tasks = need().getRowsModified()
    return { docs, tasks }
  })
}

/**
 * 한 학년도의 자료를 지운다.
 *
 * **남기는 것**: 묶음의 흐름도 · 예시와 서식 · 직접 만든 문서 서식 ·
 * 묶음 이름표 · 설정. (업무를 지우면 그 업무의 단계 · 요령도 함께 지워진다) 이런 것은 해가 바뀌어도 그대로
 * 쓰이는 자산이라, 학년도와 상관없이 두어야 한다.
 *
 * 지우기 전에 반드시 백업을 남긴다. 잘못 눌러도 되돌릴 수 있어야 한다.
 */
export function cleanupYear(plan: CleanupPlan): CleanupResult {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const label = plan.year ? `${plan.year}학년도` : '미지정'
  const backup = path.join(backupDir(), `정리전_${label}_${stamp}.db`)
  fs.writeFileSync(backup, Buffer.from(need().export()))

  const counted = { docs: 0, tasks: 0, journal: 0, events: 0 }

  batched(() => {
    if (plan.docs) {
      run('DELETE FROM documents WHERE school_year=?', [plan.year])
      counted.docs = need().getRowsModified()
      // 원문이 사라졌으니 업무에 남은 연결을 끊는다.
      // 업무를 남기기로 했다면 원문 없이 제목과 절차만 남는다.
      run('UPDATE tasks SET document_id=0 WHERE school_year=?', [plan.year])
    }
    if (plan.tasks) {
      run('DELETE FROM tasks WHERE school_year=?', [plan.year])
      counted.tasks = need().getRowsModified()
    }
    // 일지와 달력은 학년도 칸이 없으므로 날짜로 고른다
    if (plan.journal && plan.year) {
      run("DELETE FROM journal WHERE entry_date >= ? AND entry_date < ?", [
        `${plan.year}-03-01`,
        `${plan.year + 1}-03-01`
      ])
      counted.journal = need().getRowsModified()
    }
    if (plan.events && plan.year) {
      run("DELETE FROM events WHERE event_date >= ? AND event_date < ?", [
        `${plan.year}-03-01`,
        `${plan.year + 1}-03-01`
      ])
      counted.events = need().getRowsModified()
    }
    // 지운 업무의 단계 · 자료도 함께
    edit(work.purge)
  })

  const parts: string[] = []
  if (counted.docs) parts.push(`공문 ${counted.docs}건`)
  if (counted.tasks) parts.push(`업무 ${counted.tasks}건`)
  if (counted.journal) parts.push(`일지 ${counted.journal}건`)
  if (counted.events) parts.push(`일정 ${counted.events}건`)

  return {
    ok: true,
    ...counted,
    backup,
    message: parts.length
      ? `${label} ${parts.join(' · ')}을 지웠습니다. 흐름도·서식은 그대로 남았습니다.`
      : `${label}에는 지울 것이 없었습니다.`
  }
}

/* ---------- 백업 / 복구 ---------- */

/**
 * 인수인계 파일로 내보낸다.
 * 기한 목록에는 학생 이름이 섞여 있을 수 있어, 기본으로는 빼고 내보낸다.
 * API 키를 DB에서 분리한 것과 같은 이유다.
 */
/**
 * 업무가 아니라 지금 담당자 한 사람의 것이라 인수인계 파일에 넣지 않는 설정.
 * 학교 시간표에는 선생님들 이름이 들어 있고, 내 이름 · 내 시간표 · 우리 반은 다음 담당자와 다르다.
 */
const PERSONAL_SETTINGS = ['timetable_school', 'timetable_me', 'timetable_manual', 'timetable_alias', 'my_class', 'timetable_peers', 'timetable_dated', 'timetable_swaps', 'course_progress', 'att_roster', 'att_records', 'msg_inbox', 'relay_seen', 'relay_ver']

export async function exportTo(targetPath: string, includePersonal = false): Promise<void> {
  flushDb()
  if (!SQL) SQL = await initSqlJs({ wasmBinary: loadWasm() })
  const copy = new SQL.Database(need().export())
  if (!includePersonal) copy.run('DELETE FROM deadlines')
  // 자유 메모장은 '다음 담당자에게도 넘기기' 를 켠 것만
  copy.run('DELETE FROM memos WHERE share IS NOT 1')
  copy.run(`DELETE FROM settings WHERE key IN (${PERSONAL_SETTINGS.map(() => '?').join(',')})`, PERSONAL_SETTINGS)
  // 세특 작성실의 명단 · 관찰 기록 · 글은 학생 개인정보라 넘기지 않는다
  copy.run("DELETE FROM settings WHERE substr(key, 1, 7) = 'seteuk_'")
  // 상담 기록(counsel_<학년도> · counsel_meta)도 학생 개인정보라 넘기지 않는다. 이 PC 의 백업에는 DB 통째라 들어 있다.
  copy.run("DELETE FROM settings WHERE substr(key, 1, 8) = 'counsel_'")
  // 원본 파일은 이 PC 에만 있다 — 이름만 넘긴다
  copy.run("UPDATE doc_files SET stored=''")
  work.markHandover(copy)
  // 지운 줄은 파일의 빈 쪽에 글자가 그대로 남는다. 다시 짜서 지운 것이 파일에 남지 않게 한다.
  copy.run('VACUUM')
  fs.writeFileSync(targetPath, Buffer.from(copy.export()))
  copy.close()
}

/**
 * 인수인계 파일을 현재 데이터로 불러온다.
 * 덮어쓰기 전에 현재 상태를 backups 폴더에 자동 보관한다.
 */
export async function importFrom(
  sourcePath: string,
  /** 내가 쓰던 자료를 옮겨 오는 것 — 완료 표시와 날짜를 그대로 둔다 */
  mine = false
): Promise<{ tasks: number; notices: number; documents: number }> {
  const buf = fs.readFileSync(sourcePath)
  if (!SQL) SQL = await initSqlJs({ wasmBinary: loadWasm() })

  // 먼저 열어 보고 정상적인 DB인지 확인한다. 깨진 파일이면 여기서 throw.
  const incoming = new SQL.Database(buf)
  incoming.exec('SELECT COUNT(*) FROM sqlite_master')

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  fs.writeFileSync(path.join(backupDir(), `자동백업_${stamp}.db`), Buffer.from(need().export()))

  // 받은 파일을 다 맞춰 본 뒤에 바꾼다 — 도중에 잘못되면 지금 자료가 그대로 남는다
  migrate(incoming)
  seedIfEmpty(incoming)
  if (!work.isMigrated(incoming)) work.migrateWork(incoming)
  if (mine) work.clearHandover(incoming)
  else work.startHandover(incoming, true)
  openWork(incoming, '')
  work.dropPaths(incoming)
  db?.close()
  db = incoming
  writeNow()

  const t = db.exec('SELECT COUNT(*) FROM tasks')
  const n = db.exec('SELECT COUNT(*) FROM notices')
  const d = db.exec('SELECT COUNT(*) FROM documents')
  return {
    tasks: t.length ? Number(t[0].values[0][0]) : 0,
    notices: n.length ? Number(n[0].values[0][0]) : 0,
    documents: d.length ? Number(d[0].values[0][0]) : 0
  }
}

/* ---------- 날마다 자동 백업 (3.8.0~) ---------- */

/** 날마다 백업을 몇 개 둘지 — 오래된 것부터 지운다(정리전 · 초기화전 · 자동백업 같은 다른 백업은 건드리지 않는다) */
export const DAILY_KEEP = 7
const DAILY_PREFIX = '날마다_'

const ymdLocal = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * 오늘 날짜의 백업이 없으면 지금 자료를 backups/날마다_YYYY-MM-DD.db 로 남기고, 날마다 백업은 최근 7개만 둔다.
 * 켤 때와 몇 시간마다 부른다(창을 켜 둔 채 날이 바뀌어도). 이미 있으면 아무것도 하지 않는다.
 */
export function dailyBackup(now = new Date()): { made: boolean; file: string } {
  if (!db) return { made: false, file: '' }
  const dir = backupDir()
  const file = path.join(dir, `${DAILY_PREFIX}${ymdLocal(now)}.db`)
  let made = false
  if (!fs.existsSync(file)) {
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, Buffer.from(db.export()))
    fs.renameSync(tmp, file)
    made = true
  }
  const daily = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(DAILY_PREFIX) && f.endsWith('.db'))
    .sort()
    .reverse()
  for (const old of daily.slice(DAILY_KEEP)) {
    try {
      fs.unlinkSync(path.join(dir, old))
    } catch {
      /* 다른 프로그램이 잡고 있으면 다음에 */
    }
  }
  return { made, file }
}

/** 지금 바로 백업 — [지금 백업] 단추. 날마다 백업과 따로 '직접_시각.db' 로 남는다 */
export function backupNow(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = path.join(backupDir(), `직접_${stamp}.db`)
  fs.writeFileSync(file, Buffer.from(need().export()))
  return file
}

export interface BackupEntry {
  file: string
  /** 날마다 · 직접 · 불러오기 전 · 초기화 전 · 정리 전 · 되돌리기 전 */
  kind: string
  /** 파일을 쓴 때 (ms) */
  at: number
  sizeKb: number
}

const KINDS: [string, string][] = [
  [DAILY_PREFIX, '날마다'],
  ['직접_', '직접'],
  ['자동백업_', '불러오기 전'],
  ['초기화전_', '초기화 전'],
  ['정리전_', '정리 전'],
  ['되돌리기전_', '되돌리기 전'],
  [MOVE_PREFIX, '단계로 바꾸기 전']
]

export function listBackups(): BackupEntry[] {
  const dir = backupDir()
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const st = fs.statSync(path.join(dir, f))
      return { file: f, kind: KINDS.find(([p]) => f.startsWith(p))?.[1] ?? '그 밖', at: st.mtimeMs, sizeKb: Math.round(st.size / 1024) }
    })
    .sort((a, b) => b.at - a.at)
}

/**
 * 백업 하나로 되돌린다. 백업 폴더 안의 .db 파일만 받는다(경로를 섞어 보내도 폴더 밖은 열지 않는다).
 * 되돌리기 전 지금 상태는 '되돌리기전_시각.db' 로 남겨 되돌린 것도 다시 되돌릴 수 있다.
 */
export async function restoreBackup(name: string): Promise<{ ok: boolean; message: string }> {
  const base = path.basename(String(name ?? ''))
  if (!base.endsWith('.db') || base !== name) return { ok: false, message: '백업 파일 이름이 맞지 않습니다.' }
  const file = path.join(backupDir(), base)
  if (!fs.existsSync(file)) return { ok: false, message: '그 백업 파일이 없습니다.' }
  if (!SQL) SQL = await initSqlJs({ wasmBinary: loadWasm() })
  let incoming: Database
  try {
    incoming = new SQL.Database(fs.readFileSync(file))
    incoming.exec('SELECT COUNT(*) FROM sqlite_master')
  } catch {
    return { ok: false, message: '백업 파일이 망가져 열 수 없습니다. 다른 날짜를 골라 주세요.' }
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  fs.writeFileSync(path.join(backupDir(), `되돌리기전_${stamp}.db`), Buffer.from(need().export()))
  migrate(incoming)
  seedIfEmpty(incoming)
  openWork(incoming, '')
  db?.close()
  db = incoming
  writeNow()
  return { ok: true, message: `${base} 의 상태로 되돌렸습니다. 되돌리기 전 상태는 백업 폴더에 '되돌리기전_' 으로 남겼습니다.` }
}

export function clearAll(): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  fs.writeFileSync(path.join(backupDir(), `초기화전_${stamp}.db`), Buffer.from(need().export()))
  need().run('DELETE FROM tasks')
  need().run('DELETE FROM notices')
  need().run('DELETE FROM documents')
  need().run('DELETE FROM journal')
  need().run('DELETE FROM events')
  need().run('DELETE FROM memos')
  work.purge(need())
  seedIfEmpty(need())
  writeNow()
}

export function dbInfo(): { path: string; backups: string; sizeKb: number } {
  flushDb()
  const file = dbPath()
  return {
    path: file,
    backups: backupDir(),
    sizeKb: fs.existsSync(file) ? Math.round(fs.statSync(file).size / 1024) : 0
  }
}
