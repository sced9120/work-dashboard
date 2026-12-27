/**
 * 학교 서버(캠퍼스뷰) 연결 — 1분마다 기한 알림을 받아 윈도우 알림으로 띄운다.
 *
 * 연결 열쇠와 받은 내용은 userData/campus.json 에 암호화해 둔다. DB 에 넣지 않으므로 인수인계 파일 · 백업으로
 * 넘어가지 않는다. 서버로 보내는 것은 연결할 때의 PC 이름과, 선생님이 누른 확인 · 완료 · 만들기 · 이수증 제출 ·
 * 수업 교체(바꿀 수업, 사유, 수락 · 거절)뿐이다.
 */

import { app, dialog, safeStorage, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { CampusCollection, CampusResult, CampusState, CampusSwapLesson, CampusSwapPick, CampusSwaps, CampusView } from '../../shared/campus'
import type { OwnTimetable } from '../../shared/timetable'
import { readOwn } from '../../shared/timetable'
import { EMPTY_VIEW, campusNews, campusNotice, parseConnect, readCollections, readPicks, readSwaps, readView, swapItem } from '../../shared/campus'
import type { CampusSchool } from '../../shared/campusSchool'
import { readClassWeeks, readSchool } from '../../shared/campusSchool'
import type { NeisLesson } from '../../shared/neis'
import { httpFetch } from './http'
import { showNotice } from './notify'
import { encryptionAvailable } from './secrets'

const EVERY_MS = 60_000
/** 시간표는 자주 바뀌지 않는다 — 10분마다, 그리고 새 소식이 오면 바로 */
const TT_EVERY_MS = 600_000
const TIMEOUT = 15_000
const UPLOAD_TIMEOUT = 180_000
const MAX_PDF = 20 * 1024 * 1024
/** 선생님이 누를 수 있는 일 (서버의 /api/agent/<이름>) */
const ACTIONS = ['ack', 'done', 'save', 'close', 'delete']

interface Saved {
  server: string
  token: string
  at: number
  view: CampusView
  /** 내 수업만 있는 시간표 (서버가 다른 선생님 것은 보내지 않는다) */
  tt: OwnTimetable | null
}

let saved: Saved | null = null
let error = ''
let ttAt = 0
let ttNews = ''
let timer: NodeJS.Timeout | null = null
let emit: (s: CampusState) => void = () => undefined
/** 연결이 바뀌면 오른다 — 앞 연결의 늦은 답이 새 연결을 덮지 않게 */
let gen = 0
/* 학교 자료(누구나 보는 것)는 따로 둔다 — 1분마다 새로 쓰는 campus.json 이 커지지 않게 */
interface SchoolFile extends CampusSchool {
  at: number
  server: string
  /** 학급 시간표: 반 → 이번 주와 다음 주 */
  classes: Record<string, { at: number; from: string; to: string; rows: NeisLesson[] }>
}
let school: SchoolFile | null = null
/** 다음에 물을 때 */
let schoolNext = 0
let onSchool: () => void = () => undefined
/** 고친 때마다 오른다 — 고치기 전에 물어 둔 답이 고친 것을 되돌리지 않게 */
let edits = 0
const shown = new Set<string>()

class CampusError extends Error {
  constructor(
    message: string,
    readonly status = 0
  ) {
    super(message)
  }
}

const file = (): string => path.join(app.getPath('userData'), 'campus.json')

/** 다듬어 저장한 것이라 모양만 확인한다 */
const ownSaved = (t: OwnTimetable | null | undefined): OwnTimetable | null => (t && Array.isArray(t.week) && Array.isArray(t.dates) && Array.isArray(t.times) ? t : null)

function readFile(): Saved | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf-8')) as { enc?: string; plain?: Saved }
    const v = raw.enc ? (JSON.parse(safeStorage.decryptString(Buffer.from(raw.enc, 'base64'))) as Saved) : raw.plain
    return v?.server && v.token ? { server: v.server, token: v.token, at: Number(v.at) || 0, view: readView(v.view), tt: ownSaved(v.tt) } : null
  } catch {
    return null
  }
}

function writeFile(): void {
  if (!saved) return fs.rmSync(file(), { force: true })
  // 교직원 명단은 저장하지 않는다. 필요할 때 서버에서 받는다
  const s: Saved = { ...saved, view: { ...saved.view, people: [] } }
  const out = encryptionAvailable() ? { enc: safeStorage.encryptString(JSON.stringify(s)).toString('base64') } : { plain: s }
  const tmp = `${file()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(out), 'utf-8')
  fs.renameSync(tmp, file())
}

export function campusState(): CampusState {
  return { ...(saved?.view ?? EMPTY_VIEW), tt: saved?.tt ?? null, connected: !!saved, server: saved?.server ?? '', at: saved?.at ?? 0, error }
}

const schoolFile = (): string => path.join(app.getPath('userData'), 'campus-school.json')

function readSchoolFile(server: string): SchoolFile | null {
  try {
    const v = JSON.parse(fs.readFileSync(schoolFile(), 'utf-8')) as SchoolFile
    return v.server === server && Array.isArray(v.events) && Array.isArray(v.meals) && v.classes ? v : null
  } catch {
    return null
  }
}

function setSchool(next: SchoolFile | null): void {
  school = next
  try {
    if (!next) return fs.rmSync(schoolFile(), { force: true })
    fs.writeFileSync(`${schoolFile()}.tmp`, JSON.stringify(next), 'utf-8')
    fs.renameSync(`${schoolFile()}.tmp`, schoolFile())
  } catch {
    /* 저장하지 못해도 켜 있는 동안은 쓴다 */
  }
}

/** 학교 서버에서 받아 둔 학교 자료. live 가 false 면 지금 서버에 닿지 않는다 */
export function campusSchool(): { data: SchoolFile; live: boolean } | null {
  return saved && school ? { data: school, live: !error } : null
}

async function call(server: string, token: string, route: string, body?: unknown, timeout = TIMEOUT): Promise<unknown> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeout)
  let res: Response
  let data: unknown = null
  try {
    res = await httpFetch(`${server}/api/agent/${route}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: server })
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      signal: ctrl.signal
    })
    data = await res.json().catch(() => null)
  } catch {
    throw new CampusError('학교 서버에 닿지 않습니다. 학교 안에서만 연결되며, 서버 PC 가 꺼져 있을 수도 있습니다.')
  } finally {
    clearTimeout(t)
  }
  if (!res.ok) throw new CampusError((data as { error?: string } | null)?.error?.slice(0, 300) || `학교 서버가 요청을 받지 않았습니다. (${res.status})`, res.status)
  if (!data || typeof data !== 'object') throw new CampusError('캠퍼스뷰 서버가 아닌 것 같습니다. 주소를 확인해 주세요.')
  return data
}

/** 서버가 이 PC 의 연결을 끊었으면(웹에서 끊음 · 비밀번호 바뀜) 갖고 있던 것을 지운다 */
function dropIfOut(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (e instanceof CampusError && e.status === 401) {
    gen++
    saved = null
    writeFile()
    dropSchool()
    stop()
    // 조용히 끊기면 알림이 오는 줄 알고 기한을 놓친다
    showNotice('학교 서버 연결이 끊어졌습니다', '이제 학교 기한 알림이 오지 않습니다. [설정 → 학교 서버]에서 다시 연결해 주세요.')
  }
  error = msg
  return msg
}

function take(data: unknown): void {
  if (!saved) return
  saved = { ...saved, at: Date.now(), view: readView(data, saved.view) }
  error = ''
  writeFile()
  const n = campusNotice(saved.view.alerts, shown)
  if (n && showNotice(n.title, n.body)) n.keys.forEach((k) => shown.add(k))
}

/** 내 시간표 받기. 못 받으면 갖고 있던 것을 그대로 쓴다 (예전 캠퍼스뷰에는 이 통로가 없다) */
async function refreshTimetable(): Promise<void> {
  if (!saved) return
  const news = campusNews(saved.view.alerts).map((a) => a.key).join()
  if (news === ttNews && Date.now() - ttAt < TT_EVERY_MS) return
  const [mine, { server, token }] = [gen, saved]
  let tt: OwnTimetable | null
  try {
    tt = readOwn(await call(server, token, 'timetable'))
  } catch (e) {
    if (!(e instanceof CampusError) || e.status !== 404) return
    tt = null
  }
  if (mine !== gen || !saved) return
  ttAt = Date.now()
  ttNews = news
  if (JSON.stringify(tt) === JSON.stringify(saved.tt)) return
  saved = { ...saved, tt }
  writeFile()
}

function dropSchool(): void {
  const had = !!school
  setSchool(null)
  schoolNext = 0
  if (had) onSchool()
}

/** 학교 정보 · 학사일정 · 급식 받기. 예전 캠퍼스뷰(404)면 이 PC 의 나이스 설정을 그대로 쓴다 */
async function refreshSchool(): Promise<void> {
  if (!saved || Date.now() < schoolNext) return
  const [mine, { server, token }] = [gen, saved]
  let next: CampusSchool | null
  try {
    next = readSchool(await call(server, token, 'school'))
  } catch (e) {
    if (!(e instanceof CampusError) || e.status !== 404) return
    next = null
  }
  if (mine !== gen || !saved) return
  // 서버가 급식을 받는 중이면 다음 번(1분 뒤)에 다시 묻는다
  schoolNext = next?.pending ? 0 : Date.now() + TT_EVERY_MS
  if (!next) return dropSchool()
  const { at: _at, server: _server, classes: _classes, ...old } = school ?? ({} as Partial<SchoolFile>)
  const changed = JSON.stringify(old) !== JSON.stringify(next)
  setSchool({ ...next, at: Date.now(), server, classes: school?.classes ?? {} })
  if (changed) onSchool()
}

/** 한 반의 이번 주와 다음 주. 받지 못하면 받아 둔 것, 그것도 없으면 null */
export async function campusClass(cls: string): Promise<{ rows: NeisLesson[]; from: string; to: string; at: number; live: boolean } | null> {
  if (!saved || !school) return null
  const [mine, { server, token }] = [gen, saved]
  const hit = school.classes[cls]
  if (hit && Date.now() - hit.at < TT_EVERY_MS) return { ...hit, live: true }
  try {
    const got = readClassWeeks(await call(server, token, `school/class?${new URLSearchParams({ cls })}`))
    if (mine !== gen || !school) return null
    const { [cls]: _old, ...rest } = school.classes
    setSchool({ ...school, classes: got ? { ...rest, [cls]: { at: Date.now(), ...got } } : rest })
    return got && { ...got, at: Date.now(), live: true }
  } catch {
    return hit ? { ...hit, live: false } : null
  }
}

export async function campusRefresh(): Promise<CampusState> {
  if (!saved) return campusState()
  const [mine, before, { server, token }] = [gen, edits, saved]
  try {
    const data = await call(server, token, 'me')
    if (mine === gen && before === edits) take(data)
    if (mine === gen) await refreshTimetable()
    if (mine === gen) await refreshSchool()
  } catch (e) {
    if (mine === gen) dropIfOut(e)
  }
  if (mine === gen || !saved) emit(campusState())
  return campusState()
}

function stop(): void {
  if (timer) clearInterval(timer)
  timer = null
}

function start(): void {
  stop()
  timer = setInterval(() => void campusRefresh(), EVERY_MS)
  timer.unref?.()
}

export function startCampus(onChange: (s: CampusState) => void, onSchoolChange: () => void = () => undefined): void {
  emit = onChange
  onSchool = onSchoolChange
  saved = readFile()
  if (!saved) return
  school = readSchoolFile(saved.server)
  start()
  void campusRefresh()
}

export async function campusConnect(text: string): Promise<CampusResult<CampusState>> {
  const p = parseConnect(text)
  if ('error' in p) return { ok: false, error: p.error }
  try {
    const r = (await call(p.server, '', 'connect', { code: p.code, name: os.hostname().slice(0, 40) })) as { token?: string }
    if (typeof r.token !== 'string' || !r.token) return { ok: false, error: '캠퍼스뷰 서버가 아닌 것 같습니다. 주소를 확인해 주세요.' }
    const old = saved
    gen++
    shown.clear()
    ttAt = 0
    dropSchool()
    saved = { server: p.server, token: r.token, at: 0, view: EMPTY_VIEW, tt: null }
    writeFile()
    start()
    if (old) void call(old.server, old.token, 'disconnect', {}).catch(() => undefined)
    return { ok: true, data: await campusRefresh() }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** 서버에 닿지 않아도 이 PC 에서는 끊는다. told 가 false 면 서버의 PC 목록에는 남아 있다 */
export async function campusDisconnect(): Promise<{ told: boolean }> {
  const old = saved
  gen++
  saved = null
  error = ''
  stop()
  writeFile()
  dropSchool()
  emit(campusState())
  if (!old) return { told: true }
  return call(old.server, old.token, 'disconnect', {}).then(
    () => ({ told: true }),
    (e: unknown) => ({ told: e instanceof CampusError && e.status === 401 })
  )
}

export async function campusAct(action: string, body: unknown): Promise<CampusResult<CampusState>> {
  if (!saved) return { ok: false, error: '학교 서버에 연결되어 있지 않습니다.' }
  if (!ACTIONS.includes(action)) return { ok: false, error: '할 수 없는 일입니다.' }
  const mine = gen
  edits++
  try {
    const data = await call(saved.server, saved.token, action, body ?? {})
    edits++
    if (mine === gen) take(data)
    emit(campusState())
    return { ok: true, data: campusState() }
  } catch (e) {
    const out = e instanceof CampusError && e.status === 401
    const msg = mine === gen && (out || !(e instanceof CampusError) || !e.status) ? dropIfOut(e) : (e as Error).message
    emit(campusState())
    return { ok: false, error: msg }
  }
}

/* ---------- 물어서 바로 보여 주는 것 (저장하지 않는다) ---------- */

async function ask<T>(run: (s: Saved) => Promise<T>): Promise<CampusResult<T>> {
  if (!saved) return { ok: false, error: '학교 서버에 연결되어 있지 않습니다.' }
  const mine = gen
  try {
    return { ok: true, data: await run(saved) }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (mine === gen && e instanceof CampusError && e.status === 401) {
      dropIfOut(e)
      emit(campusState())
    }
    return { ok: false, error: msg }
  }
}

/* ---------- 연수 이수증 ---------- */

const collections = async (s: Saved): Promise<CampusCollection[]> => readCollections(await call(s.server, s.token, 'training/me'))

export const campusTraining = (): Promise<CampusResult<CampusCollection[]>> => ask(collections)

/** 이수증 PDF 를 골라 낸다. 고르기를 그만두면 null */
export function campusSubmit(win: BrowserWindow | null, id: string, courses: string[]): Promise<CampusResult<CampusCollection[] | null>> {
  return ask(async (s) => {
    if (!courses.length) throw new Error('이수한 연수를 하나 이상 체크해 주세요.')
    const opts = { title: '이수증 PDF 고르기', properties: ['openFile' as const], filters: [{ name: 'PDF', extensions: ['pdf'] }] }
    const pick = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (pick.canceled || !pick.filePaths[0]) return null
    if (fs.statSync(pick.filePaths[0]).size > MAX_PDF) throw new Error('20MB 이하의 PDF 만 낼 수 있습니다.')
    const blob = fs.readFileSync(pick.filePaths[0])
    if (blob.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('PDF 파일이 아닙니다.')
    await call(s.server, s.token, 'training/upload', { id, courses, file: blob.toString('base64') }, UPLOAD_TIMEOUT)
    return collections(s)
  })
}

export const campusUnsubmit = (fileId: string): Promise<CampusResult<CampusCollection[]>> =>
  ask(async (s) => {
    await call(s.server, s.token, 'training/delete', { fileId })
    return collections(s)
  })

/* ---------- 수업 교체 (캠퍼스뷰 1.2.12~). 수락 · 승인 규칙은 모두 서버가 맡는다 ---------- */

const SWAP_ACTIONS = ['item/add', 'item/remove', 'send', 'discard', 'cancel', 'answer']

const swaps = async (s: Saved): Promise<CampusSwaps> => readSwaps(await call(s.server, s.token, 'swaps/me'))

/** 이 통로가 없는 예전 캠퍼스뷰나 시간표를 쓰지 않는 학교면 null */
export const campusSwaps = (): Promise<CampusResult<CampusSwaps | null>> =>
  ask((s) =>
    swaps(s).catch((e: unknown) => {
      if (e instanceof CampusError && e.status === 404) return null
      throw e
    })
  )

const lessonOf = (v: unknown): CampusSwapLesson => {
  const l = (v ?? {}) as Partial<CampusSwapLesson>
  if (typeof l.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || typeof l.cls !== 'string' || l.cls.length > 10 || !Number.isInteger(l.period)) throw new Error('바꿀 수업을 다시 골라 주세요.')
  return { date: l.date, period: l.period as number, cls: l.cls }
}

/** 그 수업을 맞바꿀 수 있는 수업과 그 시간에 비는 분 */
export const campusSwapPicks = (lesson: unknown): Promise<CampusResult<CampusSwapPick[]>> =>
  ask(async (s) => {
    const l = lessonOf(lesson)
    const q = new URLSearchParams({ date: l.date, period: String(l.period), cls: l.cls, teacher: s.view.me })
    return readPicks(await call(s.server, s.token, `swaps/candidates?${q}`))
  })

/** 담는 것만 화면에서 고른 것을 서버의 모양으로 바꾼다. 다른 분의 수업을 내 이름으로 담지 못하게 teacher 는 늘 나다 */
export const campusSwapAct = (action: unknown, body: unknown): Promise<CampusResult<CampusSwaps>> =>
  ask(async (s) => {
    if (typeof action !== 'string' || !SWAP_ACTIONS.includes(action)) throw new Error('할 수 없는 일입니다.')
    const b = (body ?? {}) as { lesson?: unknown; pick?: CampusSwapPick }
    await call(s.server, s.token, `swaps/${action}`, action === 'item/add' ? { item: swapItem(s.view.me, lessonOf(b.lesson), b.pick as CampusSwapPick) } : (body ?? {}))
    const out = await swaps(s)
    void campusRefresh() // 답한 부탁은 새 소식에서도 바로 빠진다
    return out
  })
