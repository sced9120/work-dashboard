/**
 * 학교 서버(캠퍼스뷰, CampusView) 연결 — 기한 알림과 연수 이수증 (3.9.11~).
 *
 * 캠퍼스뷰의 알림 프로그램(CampusTray)이 쓰는 통로(/api/agent/*)를 그대로 쓴다. 서버가 보낸 값은
 * 모두 여기서 다듬어 받는다. 오르빗의 업무 · 학생 자료는 서버로 보내지 않는다.
 */

import type { OwnTimetable } from './timetable'

export interface CampusPerson {
  id: string
  name: string
  dept: string
  position: string
}

export interface CampusItem {
  id: string
  title: string
  note: string
  /** YYYY-MM-DD */
  date: string
  /** HH:MM, 하루 끝까지면 빈 글자 */
  time: string
  /** 'd3' = 3일 전 아침 · 'm60' = 60분 전 */
  leads: string[]
  owner: string
  /** 내가 만든 것 */
  own: boolean
  /** 내가 받는 것 */
  receiving: boolean
  done: boolean
  closed: boolean
  total: number
  doneCount: number
  /** 내가 만든 것에만 온다 */
  people: { id: string; name: string; done: boolean; seen: boolean }[]
}

export interface CampusAlert {
  key: string
  id: string
  title: string
  /** 새 소식의 내용 ('내일 3교시 …') */
  note: string
  /** 서버가 알려 주는 소식(시간표 바뀜 · 곧 수업). 할 일이 아니라서 items 에 없고, [확인] 하면 끝난다 */
  news: boolean
  owner: string
  dateText: string
  when: string
  over: boolean
  acked: boolean
}

export interface CampusView {
  me: string
  name: string
  items: CampusItem[]
  alerts: CampusAlert[]
  people: CampusPerson[]
}

export interface CampusState extends CampusView {
  /** 내 시간표. 학교가 캠퍼스뷰 시간표를 쓰지 않거나 맡은 수업이 없으면 null */
  tt: OwnTimetable | null
  connected: boolean
  server: string
  /** 마지막으로 받은 때 (ms). 0 이면 아직 */
  at: number
  /** 지금 서버에 닿지 않는 까닭 · 연결이 끊긴 까닭 */
  error: string
}

export interface CampusCollection {
  id: string
  title: string
  note: string
  target: string
  hours: number
  start: string
  end: string
  createdBy: string
  closed: boolean
  courses: { id: string; name: string }[]
  files: { id: string; name: string; courses: string[]; at: string }[]
}

export interface CampusDraft {
  id?: string
  title: string
  note: string
  date: string
  time: string
  leads: string[]
  people: string[]
}

export type CampusResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string }

export const EMPTY_VIEW: CampusView = { me: '', name: '', items: [], alerts: [], people: [] }

/** 서버가 받는 한도와 같다 (app/server/reminders.py) */
export const CAMPUS_LIMITS = { title: 80, note: 500, leads: 6 }

export const CAMPUS_LEADS: { id: string; label: string; timed?: boolean }[] = [
  { id: 'd7', label: '7일 전' },
  { id: 'd3', label: '3일 전' },
  { id: 'd1', label: '하루 전' },
  { id: 'd0', label: '당일 아침' },
  { id: 'm180', label: '3시간 전', timed: true },
  { id: 'm60', label: '1시간 전', timed: true },
  { id: 'm10', label: '10분 전', timed: true }
]

export function leadLabel(id: string): string {
  const known = CAMPUS_LEADS.find((l) => l.id === id)
  if (known) return known.label
  const n = Number(id.slice(1))
  return id[0] === 'd' ? `${n}일 전` : n ? `${n}분 전` : '기한 시각'
}

/* ---------- 연결 글자 ---------- */

/** 학교 안 주소가 아닌 숫자 주소 — 암호화되지 않은 http 로는 열쇠를 보내지 않는다 */
function publicIp(host: string): boolean {
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return !(a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127))
}

/** 캠퍼스뷰에서 [복사] 한 '주소#번호' 를 읽는다 */
export function parseConnect(text: string): { server: string; code: string } | { error: string } {
  const raw = text.trim()
  const cut = raw.lastIndexOf('#')
  if (cut < 0) return { error: '캠퍼스뷰에서 [복사] 를 누른 연결 글자를 그대로 붙여 넣어 주세요. (예: http://192.168.0.10:8766#ABCD2345)' }
  const code = raw.slice(cut + 1).replace(/[\s-]/g, '').toUpperCase()
  if (!/^[A-Z0-9]{8}$/.test(code)) return { error: '연결 번호는 여덟 글자입니다. 캠퍼스뷰에서 다시 복사해 주세요.' }
  const addr = raw.slice(0, cut).trim()
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(addr) ? addr : `http://${addr}`)
  } catch {
    return { error: '주소를 알아볼 수 없습니다. 연결 글자를 다시 복사해 주세요.' }
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password) return { error: '주소를 알아볼 수 없습니다. 연결 글자를 다시 복사해 주세요.' }
  if (url.protocol === 'http:' && publicIp(url.hostname)) return { error: '학교 안 주소가 아닙니다. 학교에서 캠퍼스뷰를 열어 연결 글자를 다시 복사해 주세요.' }
  return { server: url.origin, code }
}

/* ---------- 서버가 보낸 값 다듬기 ---------- */

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : [])
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** 사람 목록은 전체를 물었을 때만 온다 — 없으면 갖고 있던 것을 그대로 */
export function readView(v: unknown, prev: CampusView = EMPTY_VIEW): CampusView {
  const r = obj(v)
  return {
    me: str(r.me) || prev.me,
    name: str(r.name) || prev.name,
    items: arr(r.items)
      .map((i) => ({
        id: str(i.id),
        title: str(i.title),
        note: str(i.note, 1000),
        date: str(i.date),
        time: str(i.time),
        leads: strs(i.leads),
        owner: str(i.owner),
        own: i.own === true,
        receiving: i.receiving === true,
        done: i.done === true,
        closed: i.closed === true,
        total: num(i.total),
        doneCount: num(i.doneCount),
        people: arr(i.people).map((p) => ({ id: str(p.id), name: str(p.name), done: p.done === true, seen: p.seen === true }))
      }))
      .filter((i) => i.id && i.title && /^\d{4}-\d{2}-\d{2}$/.test(i.date)),
    alerts: arr(r.alerts)
      .map((a) => ({ key: str(a.key), id: str(a.id), title: str(a.title), note: str(a.note, 1000), news: a.news === true, owner: str(a.owner), dateText: str(a.dateText), when: str(a.when), over: a.over === true, acked: a.acked === true }))
      .filter((a) => a.key && a.title),
    people: Array.isArray(r.people)
      ? arr(r.people)
          .map((p) => ({ id: str(p.id), name: str(p.name), dept: str(p.dept), position: str(p.position) }))
          .filter((p) => p.id && p.name)
      : prev.people
  }
}

export function readCollections(v: unknown): CampusCollection[] {
  return arr(obj(v).collections)
    .map((c) => ({
      id: str(c.id),
      title: str(c.title),
      note: str(c.note, 1000),
      target: str(c.target),
      hours: num(c.hours),
      start: str(c.start),
      end: str(c.end),
      createdBy: str(c.createdBy),
      closed: c.closed === true,
      courses: arr(c.courses).map((x) => ({ id: str(x.id), name: str(x.name) })),
      files: arr(c.myFiles).map((f) => ({
        id: str(f.fileId),
        name: str(f.path, 400).split(/[\\/]/).pop() || '이수증.pdf',
        courses: (Array.isArray(f.courses) ? f.courses : []).map((x) => (typeof x === 'string' ? x : str(obj(x).name))).filter(Boolean),
        at: str(f.uploadedAt)
      }))
    }))
    .filter((c) => c.id && c.title)
}

/* ---------- 화면에 쓰는 것 ---------- */

/** 오늘 할 일에 넣을 것 — 오늘까지인 것(마친 것도)과, 지났는데 아직 안 마친 것 */
export const campusToday = (items: CampusItem[], today: string): CampusItem[] =>
  items.filter((i) => i.receiving && !i.closed && (i.date === today || (i.date < today && !i.done))).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'))

/** 달력 · 다가올 일에 넣을 것 — 내가 할 것과 내가 만든 것 가운데 안 끝난 것 */
export const campusOpen = (items: CampusItem[]): CampusItem[] => items.filter((i) => !i.closed && !(i.receiving && i.done) && (i.receiving || i.own))

/** 아직 확인하지 않은 새 소식 */
export const campusNews = (alerts: CampusAlert[]): CampusAlert[] => alerts.filter((a) => a.news && !a.acked)

/** 알림 글. 이미 보인 것(shown)과 [확인] 한 것은 뺀다 */
export function campusNotice(alerts: CampusAlert[], shown: Set<string>): { keys: string[]; title: string; body: string } | null {
  const fresh = alerts.filter((a) => !a.acked && !shown.has(a.key))
  if (!fresh.length) return null
  const keys = fresh.map((a) => a.key)
  const what = fresh.every((a) => a.news) ? '학교 새 소식' : fresh.some((a) => a.news) ? '학교 알림' : '학교 기한 알림'
  if (fresh.length === 1 && fresh[0].news) return { keys, title: `${what} — ${fresh[0].title}`, body: fresh[0].note || fresh[0].dateText }
  if (fresh.length === 1) return { keys, title: `학교 기한 알림 — ${fresh[0].when}`, body: `${fresh[0].title}\n${fresh[0].dateText} · ${fresh[0].owner}` }
  const lines = fresh.slice(0, 4).map((a) => `· ${a.title} (${a.when})`)
  if (fresh.length > 4) lines.push(`· 그 밖에 ${fresh.length - 4}건`)
  return { keys, title: `${what} ${fresh.length}건`, body: lines.join('\n') }
}

/** 보내기 전에 살핀다 (서버도 다시 살핀다) */
export function draftError(d: CampusDraft): string {
  if (!d.title.trim()) return '제목을 적어 주세요.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return '기한 날짜를 골라 주세요.'
  if (!d.leads.length) return '언제 알릴지 하나 이상 골라 주세요.'
  if (d.leads.length > CAMPUS_LIMITS.leads) return `언제 알릴지는 ${CAMPUS_LIMITS.leads}개까지 고를 수 있습니다.`
  if (!d.time && d.leads.some((l) => l[0] === 'm')) return '몇 시간 · 몇 분 전에 알리려면 기한 시각도 정해 주세요.'
  if (!d.people.length) return '받을 선생님을 한 명 이상 골라 주세요.'
  return ''
}
