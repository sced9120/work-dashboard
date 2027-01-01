/**
 * 공통 가명처리(anonymize.ts 의 Veil)에 이 앱의 명단 · 사용자가 정한 말을 이어 준다 (3.9.15~).
 *
 * AI 로 글을 보내는 길은 모두 여기서 연 Veil 로 가리고, 받은 답을 같은 Veil 로 되돌린다.
 * 대응표는 Veil 안(메모리)에만 있다 — 디스크 · 로그 · 인수인계 파일에 적지 않는다.
 */

import { ATT_ROSTER_KEY, readRoster } from '../../shared/attendance'
import { SETEUK_MODES, readStudents, seteukRosterKey } from '../../shared/seteuk'
import { TT_ME_KEY, TT_SCHOOL_KEY } from '../../shared/timetable'
import type { VeilPeek } from '../../shared/privacy'
import { Veil, isNameLike, type VeilOptions } from './anonymize'
import * as db from './db'
import { schoolInfoForDocs } from './neis'
import { findNames } from './pii'
import { loadLocalSettings } from './secrets'

export { VEIL_NOTE, Veil } from './anonymize'

/* ---------- 앱의 명단 ---------- */

let kept: { key: string; list: { name: string; role: string }[] } | null = null

/** 출결 · 세특(세 명단) · 시간표에 저장된 이름. 학생이 먼저라 같은 이름이면 '학생' 이 된다 */
export function appRoster(): { name: string; role: string }[] {
  const att = db.getSetting(ATT_ROSTER_KEY, '')
  const ses = SETEUK_MODES.map((m) => db.getSetting(seteukRosterKey(m.key), ''))
  const tt = db.getSetting(TT_SCHOOL_KEY, '')
  const me = db.getSetting(TT_ME_KEY, '')
  const key = [att, ...ses, tt, me].join('\u0000')
  if (kept?.key === key) return kept.list
  const list: { name: string; role: string }[] = []
  const seen = new Set<string>()
  const add = (raw: unknown, role: string): void => {
    const name = String(raw ?? '').trim()
    if (name.length < 2 || name.length > 30 || seen.has(name) || /["\\\n]/.test(name)) return
    seen.add(name)
    list.push({ name, role })
  }
  for (const s of readRoster(att).students) add(s.name, '학생')
  for (const raw of ses) for (const s of readStudents(raw)) add(s.name, '학생')
  // 시간표의 교사 칸에는 '강사', '3학년부' 같은 말도 있다 — 이름 꼴인 것만
  let teachers: unknown[] = []
  try {
    const v = JSON.parse(tt || 'null') as { teachers?: unknown[] } | null
    if (Array.isArray(v?.teachers)) teachers = v.teachers
  } catch {
    // 깨진 시간표 — 이름을 얻지 못할 뿐
  }
  for (const t of [...teachers, me]) if (isNameLike(String(t ?? '').trim())) add(t, '선생님')
  kept = { key, list }
  return list
}

/* ---------- 사용자가 정한 말 ---------- */

/** 더 가릴 말 · 가리지 않을 말 — 이 PC 의 설정 파일에만 있다(인수인계 · 백업 파일에는 없다) */
export function veilWords(): { more: string[]; keep: string[] } {
  const s = loadLocalSettings()
  return { more: s.privacy_more ?? [], keep: s.privacy_keep ?? [] }
}

/** 가리면 답이 나빠지는 공개 정보 — 학교 이름 · 업무 이름 · 학교 주소 · 대표 전화 */
function publicWords(): string[] {
  const info = schoolInfoForDocs()
  return [
    db.getSetting('school_name', ''),
    ...db.getSetting('job_title', '').split(/[\s,·/]+/),
    ...(info.match(/0\d{1,2}[-.\s)]\s?\d{3,4}[-.\s]\d{4}/g) ?? []),
    ...[...info.matchAll(/주소[^\n:：]*[:：]?\s*([^\n]+)/g)].map((m) => m[1].replace(/['"(].*$/, '').trim())
  ].filter((w) => w.trim().length >= 2)
}

const optionsNow = (): Pick<VeilOptions, 'roster' | 'more' | 'keep'> => {
  const w = veilWords()
  return { roster: appRoster(), more: w.more, keep: [...w.keep, ...publicWords()] }
}

/** 새 가명표. extra 로 이 일에만 쓸 가명 · 이름을 더한다 */
export function openVeil(extra: VeilOptions = {}): Veil {
  const now = optionsNow()
  return new Veil({ ...extra, roster: [...now.roster!, ...(extra.roster ?? [])], more: [...now.more!, ...(extra.more ?? [])], keep: [...now.keep!, ...(extra.keep ?? [])] })
}

/* ---------- 대화마다 한 가명표 ---------- */

const chats = new Map<string, Veil>()
const MAX_CHATS = 30

/**
 * 한 대화 안에서는 같은 값이 늘 같은 가명이다. 메모리에만 두고, 프로그램을 다시 켜면
 * 그 대화의 기록을 처음부터 다시 가리며 새로 만든다(지난 답도 되돌린 글로 남아 있어 어긋나지 않는다).
 */
export function chatVeil(id: string): Veil {
  const old = id ? chats.get(id) : undefined
  if (old) {
    chats.delete(id)
    chats.set(id, old)
    old.update(optionsNow())
    old.leaks.clear()
    old.hits.clear()
    return old
  }
  const v = openVeil()
  if (id) {
    chats.set(id, v)
    for (const k of chats.keys()) if (chats.size > MAX_CHATS) chats.delete(k)
  }
  return v
}

export const dropChatVeil = (id: string): void => void chats.delete(id)

/* ---------- 보조 탐지 ---------- */

/** 보낼 글 모두에서 가릴 것을 찾아 둔다 — 명단 · 규칙에, 이 PC 안의 작은 모델까지. 모델이 안 되면 그냥 지나간다 */
export async function scout(veil: Veil, texts: string[], signal?: AbortSignal): Promise<{ partial: boolean }> {
  const r = await findNames(texts, signal)
  veil.addFound(r.names)
  // 뒤 글에서야 이름인 줄 알게 된 말이 앞 글에 남지 않게, 가리기 전에 보낼 글을 모두 먼저 본다
  texts.forEach((t) => veil.learn(t))
  return { partial: r.partial }
}

/** 보내기 전 확인 — 무엇이 어떻게 가려지는지 */
export async function peek(texts: string[], chatId = '', more: string[] = []): Promise<VeilPeek> {
  // 보낼 때와 같은 가명이 보이게 대화의 가명표를 쓴다
  const v = chatId ? chatVeil(chatId) : openVeil({ more })
  const list = texts.map((t) => String(t ?? '').slice(0, 200000))
  const { partial } = await scout(v, list)
  const text = list.map((t) => v.mask(t)).filter((t) => t.trim()).join('\n\n----------\n\n')
  return { items: v.list(), text: text.slice(0, 60000), leaks: [...v.leaks], partial }
}
